/**
 * W1-05 Native worker —— 宿主侧 IPC 客户端 + 换行 JSON 帧解码器（不依赖任何网络/子进程模块）。
 *
 * 传输：stdin/stdout 上的换行分隔 JSON（每帧一行，UTF-8，不含裸换行；JSON.stringify 会转义 \n）。
 * 为什么不用 Node 的 IPC channel：
 *   - Node IPC 的 JSON 序列化没有帧上限，只有反序列化后才知道多大，做不到真正的「消息有界」；
 *   - 换行帧可以在读缓冲阶段就按字节封顶（超限立即判定协议违规），行为一致且便于用脚本 fixture 复现。
 *
 * 本文件负责：帧编码/解码（含超限）、请求 id 匹配、generation 过滤（旧代回包/事件不落地）、
 * deadline、在途上限、取消信号、失败时一次性 settle 所有 pending。
 * 它不负责决定「失败后是否杀 worker」——那是 supervisor 的事（通过 onProtocolViolation 回调）。
 */

import { shortText, isPlainObject, isSafeNonNegativeInteger, isPositiveFiniteNumber } from './action-map.js';
import {
  NATIVE_IPC_VERSION, NATIVE_IPC_KINDS, NATIVE_IPC_LIMITS, NATIVE_WORKER_CODES as W, nativeFailure,
} from './action-map.js';

/** 一帧序列化后的文本（带换行）+ 去掉换行后的字节数。可能 throw（循环引用/BigInt）。 */
export function encodeFrame(frame) {
  const json = JSON.stringify(frame);
  return { text: `${json}\n`, bytes: Buffer.byteLength(json, 'utf8') };
}

/**
 * 增量换行帧解码器：读缓冲超过 maxBytes 仍未见换行 → 立刻违规（不继续无限积累）。
 * onViolation 只调用一次；之后 push 被忽略。
 */
export class JsonLineDecoder {
  constructor({ maxBytes = NATIVE_IPC_LIMITS.maxMessageBytes, onFrame, onViolation } = {}) {
    if (!isPositiveFiniteNumber(maxBytes)) throw new TypeError('JsonLineDecoder: maxBytes 必须是正数');
    if (typeof onFrame !== 'function') throw new TypeError('JsonLineDecoder: onFrame 必须是函数');
    this.maxBytes = maxBytes;
    this.onFrame = onFrame;
    this.onViolation = typeof onViolation === 'function' ? onViolation : null;
    this._buffer = Buffer.alloc(0);
    this._dead = false;
    this.bytesReceived = 0;
    this.framesDecoded = 0;
  }

  _violate(reason, detail) {
    if (this._dead) return;
    this._dead = true;
    this._buffer = Buffer.alloc(0);
    try {
      this.onViolation?.({ reason, detail: shortText(detail, 300) });
    } catch {
      /* 违规回调自己的异常不能把解码循环掀翻 */
    }
  }

  /** 喂入一段 Buffer/string（可跨帧、可一帧被拆成多段）。 */
  push(chunk) {
    if (this._dead) return;
    if (chunk === undefined || chunk === null) return;
    let buf;
    try {
      buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    } catch (err) {
      this._violate('invalid-chunk', err);
      return;
    }
    if (buf.length === 0) return;
    this.bytesReceived += buf.length;
    this._buffer = this._buffer.length === 0 ? Buffer.from(buf) : Buffer.concat([this._buffer, buf]);

    while (!this._dead) {
      const nl = this._buffer.indexOf(0x0a);
      if (nl === -1) {
        if (this._buffer.length > this.maxBytes) {
          this._violate('frame-too-large', `缓冲 ${this._buffer.length} 字节仍未出现换行（上限 ${this.maxBytes}）`);
        }
        return;
      }
      if (nl > this.maxBytes) {
        this._violate('frame-too-large', `单帧 ${nl} 字节，超过上限 ${this.maxBytes}`);
        return;
      }
      const raw = this._buffer.subarray(0, nl).toString('utf8');
      this._buffer = this._buffer.subarray(nl + 1);
      if (raw.length === 0) {
        this._violate('empty-frame', '收到空帧');
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        this._violate('invalid-json', err);
        return;
      }
      this.framesDecoded += 1;
      try {
        this.onFrame(parsed);
      } catch (err) {
        this._violate('frame-handler-error', err);
        return;
      }
    }
  }

  /** 主动放弃缓冲（关闭时调用）。 */
  reset() {
    this._dead = true;
    this._buffer = Buffer.alloc(0);
  }
}

/**
 * 宿主 → worker 的 RPC 客户端。request() 永远 resolve（结构化结果），不 reject。
 */
export class NativeIpcClient {
  constructor({
    generation,
    send,
    limits = {},
    timeoutMs,
    onEvent = null,
    onProtocolViolation = null,
  } = {}) {
    if (!isSafeNonNegativeInteger(generation)) throw new TypeError('NativeIpcClient: generation 必须是非负安全整数');
    if (typeof send !== 'function') throw new TypeError('NativeIpcClient: send 必须是函数');
    this.generation = generation;
    this.send = send;
    this.limits = { ...NATIVE_IPC_LIMITS, ...limits };
    this.timeoutMs = isPositiveFiniteNumber(timeoutMs) ? timeoutMs : this.limits.defaultRequestTimeoutMs;
    this.onEvent = typeof onEvent === 'function' ? onEvent : null;
    this.onProtocolViolation = typeof onProtocolViolation === 'function' ? onProtocolViolation : null;

    this._pending = new Map();
    this._seq = 0;
    this._closed = false;
    this._closedResult = null;
    this.stats = {
      requests: 0, responses: 0, staleDropped: 0, lateDropped: 0, protocolViolations: 0,
      timeouts: 0, aborted: 0, busy: 0, events: 0, eventDropped: 0, sendFailures: 0,
    };
  }

  get pendingCount() {
    return this._pending.size;
  }

  get closed() {
    return this._closed;
  }

  /**
   * 发起一个 RPC。options: { timeoutMs?, signal? }。
   * 返回 {ok:true,data} | {ok:false,code,error,hint} —— 永不 reject。
   */
  request(method, params = {}, options = {}) {
    if (typeof method !== 'string' || method.length === 0 || method.length > 128) {
      return Promise.resolve(nativeFailure(W.WORKER_HANDLER_FAILED, 'native worker 请求方法名非法', '请检查动作映射（action-map.js）后重试。'));
    }
    if (params === undefined) params = {};
    if (!isPlainObject(params)) {
      return Promise.resolve(nativeFailure(W.WORKER_HANDLER_FAILED, 'native worker 请求参数必须是普通对象', '请检查动作参数后重试。'));
    }
    if (options === undefined || options === null) options = {};
    if (!isPlainObject(options)) {
      return Promise.resolve(nativeFailure(W.WORKER_HANDLER_FAILED, 'native worker 请求选项必须是普通对象', '请检查调用参数后重试。'));
    }
    if (this._closed) {
      return Promise.resolve({ ...(this._closedResult || nativeFailure(W.WORKER_UNAVAILABLE, 'native worker IPC 客户端已关闭', '请重新启动 native worker。')) });
    }
    const signal = options.signal;
    if (signal?.aborted) {
      this.stats.aborted += 1;
      return Promise.resolve(nativeFailure(W.IPC_ABORTED, 'native worker 请求已被取消', '如需结果请重新发起请求。'));
    }
    if (this._pending.size >= this.limits.maxPending) {
      this.stats.busy += 1;
      return Promise.resolve(nativeFailure(W.IPC_BUSY, `宿主同时在途的 native worker 请求已达上限（${this.limits.maxPending}）`, '请等待上一个请求返回，或稍后重试。'));
    }

    let requested = options.timeoutMs;
    if (requested === undefined || requested === null) requested = this.timeoutMs;
    if (!isPositiveFiniteNumber(requested)) {
      return Promise.resolve(nativeFailure(W.WORKER_HANDLER_FAILED, 'native worker 请求的 timeoutMs 必须是正数', '请传入有限的正数超时时间后重试。'));
    }
    const timeoutMs = Math.min(Math.max(1, Math.floor(requested)), this.limits.maxTimeoutMs);

    const id = this._seq + 1;
    this._seq = id;
    const frame = {
      v: NATIVE_IPC_VERSION,
      t: NATIVE_IPC_KINDS.REQUEST,
      id,
      gen: this.generation,
      method,
      params,
      deadlineAt: Date.now() + timeoutMs,
    };
    let encoded;
    try {
      encoded = encodeFrame(frame);
    } catch (err) {
      return Promise.resolve(nativeFailure(W.WORKER_HANDLER_FAILED, `native worker 请求无法序列化：${shortText(err)}`, '请检查请求参数是否包含循环引用或不可序列化的值后重试。'));
    }
    if (encoded.bytes > this.limits.maxMessageBytes) {
      return Promise.resolve(nativeFailure(W.IPC_MESSAGE_TOO_LARGE, `native worker 请求消息 ${encoded.bytes} 字节，超过上限 ${this.limits.maxMessageBytes}，已拒绝发送`, '请精简请求参数后重试；控制面不应承载大块数据。'));
    }

    this.stats.requests += 1;
    return new Promise((resolve) => {
      const entry = {
        resolve, timer: null, onAbort: null,
        signal: signal && typeof signal.addEventListener === 'function' ? signal : null,
        method, startedAt: Date.now(), deadlineAt: frame.deadlineAt,
      };
      entry.timer = setTimeout(() => {
        this.stats.timeouts += 1;
        this._settle(id, nativeFailure(W.IPC_TIMEOUT, `native worker 请求 ${method} 超时（${timeoutMs}ms）`, 'worker 可能卡住或已退出；请检查 native 状态后重试启动。'));
      }, timeoutMs);
      if (signal && typeof signal.addEventListener === 'function') {
        entry.onAbort = () => {
          this.stats.aborted += 1;
          this._settle(id, nativeFailure(W.IPC_ABORTED, `native worker 请求 ${method} 已被取消`, '如需结果请重新发起请求。'));
        };
        signal.addEventListener('abort', entry.onAbort, { once: true });
      }
      this._pending.set(id, entry);
      try {
        this.send(encoded.text, (err) => {
          if (err) {
            this.stats.sendFailures += 1;
            this._settle(id, nativeFailure(W.WORKER_UNAVAILABLE, `无法向 native worker 写入请求：${shortText(err)}`, 'worker 可能已经退出；请检查 native 状态后重试启动。'));
          }
        });
      } catch (err) {
        this.stats.sendFailures += 1;
        this._settle(id, nativeFailure(W.WORKER_UNAVAILABLE, `无法向 native worker 写入请求：${shortText(err)}`, 'worker 可能已经退出；请检查 native 状态后重试启动。'));
      }
    });
  }

  /** 处理一条已经 JSON.parse 的 worker→host 帧。任何非法帧都走协议违规路径。 */
  handleMessage(raw) {
    if (this._closed) return;
    let recheckedBytes = 0;
    try {
      recheckedBytes = Buffer.byteLength(JSON.stringify(raw), 'utf8');
    } catch {
      this._violate('unserializable-frame', '收到无法序列化的对象');
      return;
    }
    if (recheckedBytes > this.limits.maxMessageBytes) {
      this._violate('frame-too-large', `消息 ${recheckedBytes} 字节，超过上限 ${this.limits.maxMessageBytes}`);
      return;
    }
    if (!isPlainObject(raw)) {
      this._violate('bad-frame', '帧不是 JSON 对象');
      return;
    }
    if (raw.v !== NATIVE_IPC_VERSION) {
      this._violate('version', `帧版本 ${String(raw.v)} 与宿主 IPC 版本 ${NATIVE_IPC_VERSION} 不一致`);
      return;
    }
    if (raw.t === NATIVE_IPC_KINDS.RESPONSE) {
      if (!isSafeNonNegativeInteger(raw.id) || !isSafeNonNegativeInteger(raw.gen) || typeof raw.ok !== 'boolean') {
        this._violate('bad-response', '响应帧缺少合法的 id/gen/ok');
        return;
      }
      if (raw.gen !== this.generation) {
        this.stats.staleDropped += 1; // 旧 generation 的回包：静默丢弃，不唤醒任何请求
        return;
      }
      if (!this._pending.has(raw.id)) {
        this.stats.lateDropped += 1; // deadline 已过/已取消/重复响应：丢弃
        return;
      }
      this.stats.responses += 1;
      if (raw.ok === true) {
        this._settle(raw.id, { ok: true, data: raw.data === undefined ? null : raw.data });
        return;
      }
      const code = typeof raw.code === 'string' && raw.code.length > 0 && raw.code.length <= 128 ? raw.code : W.WORKER_HANDLER_FAILED;
      const error = typeof raw.error === 'string' && raw.error.length > 0 ? shortText(raw.error, 500) : 'native worker 返回失败但未提供原因';
      const hint = typeof raw.hint === 'string' && raw.hint.length > 0 ? shortText(raw.hint, 400) : '请重试；若仍失败，请查看 SurfCore-X 日志中的 native worker 诊断。';
      this._settle(raw.id, { ok: false, code, error, hint });
      return;
    }
    if (raw.t === NATIVE_IPC_KINDS.EVENT) {
      if (!isSafeNonNegativeInteger(raw.gen) || !isPlainObject(raw.event) || typeof raw.event.type !== 'string') {
        this._violate('bad-event', '事件帧缺少合法的 gen/event');
        return;
      }
      if (raw.gen !== this.generation) {
        this.stats.staleDropped += 1; // 旧 generation 的事件不得影响新宿主状态
        return;
      }
      this.stats.events += 1;
      try {
        this.onEvent?.(raw.event);
      } catch {
        this.stats.eventDropped += 1;
      }
      return;
    }
    this._violate('unknown-kind', `未知帧类型 ${shortText(raw.t, 40)}`);
  }

  _settle(id, result) {
    const entry = this._pending.get(id);
    if (!entry) return false;
    this._pending.delete(id);
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.signal && entry.onAbort) {
      try { entry.signal.removeEventListener('abort', entry.onAbort); } catch { /* noop */ }
    }
    entry.resolve(result);
    return true;
  }

  /** 让所有 pending 立刻以同一失败结束（不关闭客户端，可继续复用；通常随后会 close）。 */
  failAll(failure) {
    const result = failure || nativeFailure(W.WORKER_UNAVAILABLE, 'native worker 连接已中断', '请检查 native 状态后重试启动。');
    for (const id of [...this._pending.keys()]) this._settle(id, { ...result });
  }

  _violate(reason, detail) {
    this.stats.protocolViolations += 1;
    const failure = nativeFailure(W.IPC_PROTOCOL_VIOLATION, `native worker IPC 协议错误（${reason}）：${shortText(detail, 240)}`, 'worker 返回了无法识别的消息；请停止并重试启动 native worker。');
    this.failAll(failure);
    try {
      this.onProtocolViolation?.({ reason, detail: shortText(detail, 240), failure });
    } catch {
      /* 回调异常不影响客户端状态 */
    }
  }

  /** 永久关闭：之后的请求立即失败，所有 pending 以 failure settle。幂等。 */
  close(failure) {
    if (this._closed) return;
    this._closed = true;
    this._closedResult = failure || nativeFailure(W.WORKER_UNAVAILABLE, 'native worker IPC 客户端已关闭', '请重新启动 native worker。');
    this.failAll(this._closedResult);
  }
}
