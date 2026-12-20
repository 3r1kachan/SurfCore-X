/**
 * W1-05 Native worker —— worker 侧 IPC 服务端（stdio 换行 JSON 帧）。
 *
 * 边界职责（全部只信自己的校验，不假设宿主守规矩）：
 *   1. 读缓冲按字节封顶（复用宿主同一份 JsonLineDecoder）；超限/坏 JSON → 违规回调，不再读。
 *   2. 只接受 t='req'；帧 v 必须等于本 worker 的 IPC 版本；id/gen 必须是安全非负整数。
 *   3. 第一条成功请求必须是 worker.handshake；握手失败前拒绝一切后端方法。
 *   4. 握手后：gen 与握手时不一致的请求静默丢弃（旧 generation 不执行）。
 *   5. 在途请求数封顶（默认 8），超限回 BUSY、不排队；过期 deadline 不再交给 router。
 *   6. 响应按请求 id/gen 回显；超长响应改写为 IPC_MESSAGE_TOO_LARGE 失败帧；写失败只计数。
 *   7. worker.shutdown 的成功响应写出去之后才回调 onShutdown（entry 负责退出进程）。
 *
 * 本文件不 import 任何网络模块，不读取 env。
 */

import { JsonLineDecoder, encodeFrame } from '../../qq-runtime/native/ipc-client.js';
import {
  NATIVE_IPC_VERSION, NATIVE_IPC_KINDS as K, NATIVE_IPC_METHODS as M, NATIVE_IPC_LIMITS,
  NATIVE_EVENT_TYPES, NATIVE_WORKER_CODES as W,
  isPlainObject, isSafeNonNegativeInteger, shortText, nativeFailure,
} from '../../qq-runtime/native/action-map.js';

function validRequestId(value) {
  return isSafeNonNegativeInteger(value) && value > 0 && value <= Number.MAX_SAFE_INTEGER;
}

export class IpcServer {
  /**
   * @param {object} options
   * @param {{dispatch:Function}} options.router  RpcRouter（或形状相同的对象）
   * @param {(text:string, cb?:(err?:Error|null)=>void)=>void} options.write  写出一个完整帧（带换行）
   * @param {object} [options.limits]  覆盖 NATIVE_IPC_LIMITS 的部分字段
   * @param {number} [options.maxInflight]
   * @param {() => number} [options.now]
   * @param {(violation:{reason:string,detail:string})=>void} [options.onViolation]
   * @param {() => void} [options.onShutdown]
   */
  constructor({
    router, write, limits = {}, maxInflight, ipcVersion = NATIVE_IPC_VERSION, now = () => Date.now(),
    onViolation = null, onShutdown = null,
  } = {}) {
    if (!router || typeof router.dispatch !== 'function') throw new TypeError('IpcServer: router.dispatch 必须是函数');
    if (typeof write !== 'function') throw new TypeError('IpcServer: write 必须是函数');
    this.router = router;
    this.write = write;
    this.limits = { ...NATIVE_IPC_LIMITS, ...limits };
    this.ipcVersion = ipcVersion;
    this.now = typeof now === 'function' ? now : () => Date.now();
    this.maxInflight = Number.isSafeInteger(maxInflight) && maxInflight > 0 ? maxInflight : this.limits.maxInflight;
    this.onViolation = typeof onViolation === 'function' ? onViolation : null;
    this.onShutdown = typeof onShutdown === 'function' ? onShutdown : null;

    this._inflight = new Set();
    this._handshaked = false;
    this._generation = null;
    this._closed = false;
    /** 防止 shutdown 成功帧重复触发退出。 */
    this._shutdownFired = false;

    this.stats = {
      frames: 0, requests: 0, responses: 0, writtenFailures: 0, events: 0, droppedEvents: 0,
      violations: 0, busy: 0, staleGenerationDropped: 0, writeErrors: 0, droppedResponses: 0,
    };

    this._decoder = new JsonLineDecoder({
      maxBytes: this.limits.maxMessageBytes,
      onFrame: (frame) => this.handleFrame(frame),
      onViolation: (v) => {
        this.stats.violations += 1;
        try { this.onViolation?.(v); } catch { /* ignore */ }
      },
    });
  }

  get handshaked() { return this._handshaked; }
  get generation() { return this._generation; }
  get inflightCount() { return this._inflight.size; }
  get closed() { return this._closed; }

  /** 喂入 stdin 原始字节（Buffer/string，可任意切分）。 */
  push(chunk) {
    if (this._closed) return;
    this._decoder.push(chunk);
  }

  /** 主动关闭：不再读帧、不再写响应/事件（不负责杀进程）。 */
  close() {
    if (this._closed) return;
    this._closed = true;
    this._decoder.reset();
  }

  _violate(reason, detail) {
    this.stats.violations += 1;
    try { this.onViolation?.({ reason, detail: shortText(detail, 240) }); } catch { /* ignore */ }
  }

  _sendFrame(frame, callback) {
    let encoded;
    try {
      encoded = encodeFrame(frame);
    } catch (err) {
      this.stats.writeErrors += 1;
      callback?.(err instanceof Error ? err : new Error('encode-failed'));
      return;
    }
    if (encoded.bytes > this.limits.maxMessageBytes) {
      callback?.(new Error('frame-too-large'));
      return;
    }
    let called = false;
    const done = (err) => {
      if (called) return;
      called = true;
      callback?.(err || null);
    };
    try {
      this.write(encoded.text, done);
    } catch (err) {
      done(err instanceof Error ? err : new Error('write-failed'));
    }
  }

  /** 回一个失败帧（尽力而为；帧本身非法/过大时只能丢弃）。 */
  _replyFailure(frame, failure, options = {}) {
    if (!frame || typeof frame !== 'object') return;
    if (!validRequestId(frame.id) || !isSafeNonNegativeInteger(frame.gen)) return;
    this._writeResponse(frame, failure, options);
  }

  _writeResponse(frame, result, { shutdown = false } = {}) {
    let response;
    if (result && result.ok === true) {
      response = { v: this.ipcVersion, t: K.RESPONSE, id: frame.id, gen: frame.gen, ok: true, data: result.data === undefined ? null : result.data };
    } else {
      const f = nativeFailure(result?.code, result?.error, result?.hint);
      response = { v: this.ipcVersion, t: K.RESPONSE, id: frame.id, gen: frame.gen, ...f };
      this.stats.writtenFailures += 1;
    }
    let encoded;
    try { encoded = encodeFrame(response); } catch { encoded = null; }
    if (!encoded || encoded.bytes > this.limits.maxMessageBytes) {
      // 响应超过帧上限：不截断数据（可能破坏语义），改写为结构化失败再发一次。
      const fallback = {
        v: this.ipcVersion, t: K.RESPONSE, id: frame.id, gen: frame.gen,
        ...nativeFailure(W.IPC_MESSAGE_TOO_LARGE, `native worker 响应超过消息上限 ${this.limits.maxMessageBytes} 字节，已拒绝发送`, '请减少请求返回的数据量后重试；控制面不应承载大块数据。'),
      };
      try { encoded = encodeFrame(fallback); } catch { encoded = null; }
      if (!encoded || encoded.bytes > this.limits.maxMessageBytes) {
        this.stats.droppedResponses += 1;
        return;
      }
      shutdown = false;
    }
    this.stats.responses += 1;
    this._sendFrameRaw(encoded.text, (err) => {
      if (err) {
        this.stats.writeErrors += 1;
        return;
      }
      if (shutdown) this._fireShutdown();
    });
  }

  _sendFrameRaw(text, callback) {
    let called = false;
    const done = (err) => {
      if (called) return;
      called = true;
      callback?.(err || null);
    };
    try {
      this.write(text, done);
    } catch (err) {
      done(err instanceof Error ? err : new Error('write-failed'));
    }
  }

  _fireShutdown() {
    if (this._shutdownFired) return;
    this._shutdownFired = true;
    this._closed = true;
    try { this.onShutdown?.(); } catch { /* entry 自己决定退出码 */ }
  }

  /** 处理一条已经 JSON.parse 的 host→worker 帧（永不 throw）。 */
  handleFrame(frame) {
    if (this._closed) return;
    this.stats.frames += 1;
    let recheckedBytes = 0;
    try { recheckedBytes = Buffer.byteLength(JSON.stringify(frame), 'utf8'); } catch { recheckedBytes = this.limits.maxMessageBytes + 1; }
    if (recheckedBytes > this.limits.maxMessageBytes) {
      this._violate('frame-too-large', `消息 ${recheckedBytes} 字节，超过上限 ${this.limits.maxMessageBytes}`);
      return;
    }
    if (!isPlainObject(frame)) {
      this._violate('bad-frame', '宿主帧不是 JSON 对象');
      return;
    }
    if (frame.v !== this.ipcVersion) {
      this._violate('version', `宿主帧 v=${shortText(frame.v, 24)}，worker 支持 ${this.ipcVersion}`);
      this._replyFailure(frame, nativeFailure(
        W.IPC_VERSION_MISMATCH,
        `IPC 帧版本不匹配：宿主 v=${shortText(frame.v, 24)}，worker 仅支持 v=${this.ipcVersion}`,
        '宿主与 worker 必须来自同一份 SurfCore-X；请整体升级/重装后重试启动。',
      ));
      return;
    }
    if (frame.t !== K.REQUEST) {
      this._violate('bad-kind', `worker 只接受请求帧，收到 t=${shortText(frame.t, 24)}`);
      return;
    }
    if (!validRequestId(frame.id) || !isSafeNonNegativeInteger(frame.gen)
      || typeof frame.method !== 'string' || frame.method.length === 0 || frame.method.length > 128
      || !isPlainObject(frame.params)
      || (frame.deadlineAt !== undefined && (typeof frame.deadlineAt !== 'number' || !Number.isFinite(frame.deadlineAt)))) {
      this._violate('bad-request', '请求帧缺少合法的 id/gen/method/params/deadlineAt');
      return;
    }
    this.stats.requests += 1;

    // generation：握手后只认握手时的 gen；旧代请求不执行（宿主超时后自行收尾）。
    if (this._handshaked && frame.gen !== this._generation) {
      this.stats.staleGenerationDropped += 1;
      return;
    }
    // 握手门禁：第一条成功请求必须是 worker.handshake。
    if (!this._handshaked && frame.method !== M.HANDSHAKE) {
      this._replyFailure(frame, nativeFailure(
        W.IPC_PROTOCOL_VIOLATION,
        `native worker 尚未完成握手，拒绝执行 ${shortText(frame.method, 80)}`,
        '请先发送 worker.handshake（携带 ipcVersion 与 accountId）并等待成功后，再调用后端方法。',
      ));
      return;
    }
    // 在途上限：超限立即回 BUSY，不继续排队（避免内存无界增长）。
    if (this._inflight.size >= this.maxInflight) {
      this.stats.busy += 1;
      this._replyFailure(frame, nativeFailure(
        W.IPC_BUSY,
        `native worker 同时在途的请求已达上限（${this.maxInflight}）`,
        '请等待当前请求返回后再重试；若持续出现请检查宿主是否并发过高。',
      ));
      return;
    }
    if (this._inflight.has(frame.id)) {
      this._violate('duplicate-id', `请求 id=${frame.id} 仍在执行中又被复用`);
      return;
    }
    // deadline 预检：过期就不再交给 router 执行。
    if (typeof frame.deadlineAt === 'number' && this.now() > frame.deadlineAt) {
      this._replyFailure(frame, nativeFailure(
        W.IPC_TIMEOUT,
        `native worker 收到 ${shortText(frame.method, 80)} 时已超过 deadline（排队/传输耗时过长），未执行`,
        '请稍后重试；若持续超时请检查机器负载或重启 native worker。',
      ));
      return;
    }

    this._inflight.add(frame.id);
    const method = frame.method;
    Promise.resolve()
      .then(() => this.router.dispatch({ method, params: frame.params, deadlineAt: frame.deadlineAt, generation: frame.gen }))
      .catch((err) => nativeFailure(
        W.WORKER_HANDLER_FAILED,
        `worker 处理 ${shortText(method, 80)} 时抛出未捕获异常：${shortText(err, 240)}`,
        'native worker 内部错误；请停止并重试启动；若仍失败请查看 worker 诊断日志。',
      ))
      .then((result) => {
        this._inflight.delete(frame.id);
        if (this._closed) return;
        if (!result || typeof result !== 'object') {
          result = nativeFailure(W.WORKER_INVALID_RESPONSE, 'worker handler 返回了空结果', '请重启 native worker；若仍失败请附诊断日志反馈。');
        }
        if (method === M.HANDSHAKE && result.ok === true && !this._handshaked) {
          this._handshaked = true;
          this._generation = frame.gen;
        }
        const isShutdownOk = method === M.SHUTDOWN && result.ok === true;
        this._writeResponse(frame, result, { shutdown: isShutdownOk });
      });
  }

  /**
   * 发一条 worker→host 事件。只在握手成功后、且 gen 是当前 generation 时可发。
   * 事件不是 RPC 响应，没有 id；超长/非法直接丢弃并计数。
   */
  emitEvent(type, payload = null) {
    if (!this._handshaked || this._closed) return false;
    if (typeof type !== 'string' || !NATIVE_EVENT_TYPES.includes(type)) {
      this.stats.droppedEvents += 1;
      return false;
    }
    let encoded;
    try {
      encoded = encodeFrame({ v: this.ipcVersion, t: K.EVENT, gen: this._generation, event: { type, payload } });
    } catch {
      this.stats.droppedEvents += 1;
      return false;
    }
    if (encoded.bytes > this.limits.maxMessageBytes) {
      this.stats.droppedEvents += 1;
      return false;
    }
    this.stats.events += 1;
    this._sendFrameRaw(encoded.text, (err) => {
      if (err) this.stats.writeErrors += 1;
    });
    return true;
  }
}
