/**
 * W1-05 Native worker —— RPC 路由器（worker 进程内）。
 *
 * 职责：把宿主发来的方法名映射到显式注册的 handler；拒绝未知方法；保证 handler 抛异常
 * 也变成结构化失败（{ok:false,code,error,hint}）而不是把 worker 掀翻。
 * 它不做传输/帧校验/握手门禁（在 ipc-server.js），也不碰网络。
 *
 * W1-05 只接离线 MockNativeProtocolDriver：复用 src/qq-native/backend.js 的 in-process
 * NativeQQBackend（由 w1-qr-session 维护），本文件不修改它。
 */

import {
  NATIVE_IPC_VERSION, NATIVE_IPC_METHODS as M, NATIVE_IPC_LIMITS, NATIVE_WORKER_CODES as W,
  NATIVE_WORKER_NAME, NATIVE_WORKER_MODE, NATIVE_WORKER_SUPPORTED_ACTIONS,
  isPlainObject, shortText, nativeFailure,
} from '../../qq-runtime/native/action-map.js';
import { QQ_RUNTIME_CODES as C } from '../../qq-runtime/adapter.js';
import { NATIVE_BACKEND_VERSION, NATIVE_PROTOCOL_VERSION } from '../capabilities.js';
import { NativeQQBackend } from '../backend.js';

function normalizeHandlerResult(raw) {
  if (isPlainObject(raw) && raw.ok === true) {
    return { ok: true, data: raw.data === undefined ? null : raw.data };
  }
  if (isPlainObject(raw) && raw.ok === false) {
    const code = typeof raw.code === 'string' && raw.code.length > 0 ? raw.code.slice(0, 128) : W.WORKER_HANDLER_FAILED;
    return nativeFailure(code, raw.error, raw.hint);
  }
  return nativeFailure(
    W.WORKER_INVALID_RESPONSE,
    'worker handler 返回了无法识别的结果（既不是 ok:true 也不是结构化失败）',
    '这是 native worker 内部缺陷；请重启 native worker，若仍失败请附诊断日志反馈。',
  );
}

/** 通用 RPC 路由器：方法名 → handler 的显式白名单。 */
export class RpcRouter {
  constructor({ limits = {}, now = () => Date.now() } = {}) {
    this.limits = { ...NATIVE_IPC_LIMITS, ...limits };
    this.now = typeof now === 'function' ? now : () => Date.now();
    this._handlers = new Map();
  }

  register(method, handler) {
    if (typeof method !== 'string' || method.length === 0 || method.length > 128) {
      throw new TypeError('RpcRouter.register: method 必须是 1–128 字符的字符串');
    }
    if (typeof handler !== 'function') throw new TypeError('RpcRouter.register: handler 必须是函数');
    this._handlers.set(method, handler);
    return this;
  }

  has(method) {
    return typeof method === 'string' && this._handlers.has(method);
  }

  list() {
    return [...this._handlers.keys()];
  }

  /**
   * 执行一次 RPC。context: {method, params, deadlineAt, generation}。
   * 永不 throw；返回 {ok:true,data} | {ok:false,code,error,hint}。
   */
  async dispatch({ method, params = {}, deadlineAt, generation } = {}) {
    if (typeof method !== 'string' || !this._handlers.has(method)) {
      return nativeFailure(
        W.IPC_UNKNOWN_METHOD,
        `native worker 不支持方法：${shortText(method, 80)}`,
        '请确认宿主与 worker 来自同一份 SurfCore-X；未知方法不会被执行。',
      );
    }
    if (!isPlainObject(params)) {
      return nativeFailure(W.WORKER_HANDLER_FAILED, `方法 ${shortText(method, 80)} 的参数必须是普通对象`, '请检查请求参数后重试。');
    }
    if (Number.isFinite(deadlineAt) && this.now() > deadlineAt) {
      return nativeFailure(
        W.IPC_TIMEOUT,
        `worker 收到 ${shortText(method, 80)} 时已超过 deadline（排队/传输耗时过长），未执行`,
        'worker 可能过载或系统时间漂移；请稍后重试。',
      );
    }
    let raw;
    try {
      raw = await this._handlers.get(method)(params, { generation, deadlineAt, now: this.now });
    } catch (err) {
      return nativeFailure(
        W.WORKER_HANDLER_FAILED,
        `worker 处理 ${shortText(method, 80)} 时抛出异常：${shortText(err, 240)}`,
        'native worker 内部错误；请停止并重试启动；若仍失败请查看 worker 诊断日志。',
      );
    }
    return normalizeHandlerResult(raw);
  }
}

const ACCOUNT_ID_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

function workerPid() {
  return typeof process !== 'undefined' && Number.isFinite(process.pid) ? process.pid : null;
}

/**
 * 构造 W1-05 的离线 worker 路由器。所有方法显式注册：
 *   worker.handshake / worker.ping / worker.shutdown
 *   backend.start / backend.stop / backend.state / backend.getStatus / backend.getVersionInfo
 *
 * createBackend 可注入（测试用假后端）；默认 new NativeQQBackend({accountId})——
 * 它内部固定用 MockNativeProtocolDriver，离线、无网络、无真实 QQ。
 */
export function createWorkerRouter({
  createBackend = (options) => new NativeQQBackend(options),
  limits = {},
  now = () => Date.now(),
  onBackend = null,
} = {}) {
  const mergedLimits = { ...NATIVE_IPC_LIMITS, ...limits };
  let backend = null;
  let handshake = null;

  const stateSnapshot = () => {
    if (!backend) return null;
    const s = backend.getState() || {};
    return {
      sessionState: typeof s.sessionState === 'string' ? s.sessionState : null,
      online: s.online === true,
      loggedIn: s.loggedIn === true,
      connected: s.connected === true,
      accountId: typeof s.accountId === 'string' ? s.accountId : null,
      eventCount: Number.isFinite(s.eventCount) ? s.eventCount : 0,
      lastEventAt: Number.isFinite(s.lastEventAt) ? s.lastEventAt : null,
    };
  };

  const needBackend = () => {
    if (backend) return null;
    return nativeFailure(
      W.IPC_PROTOCOL_VIOLATION,
      'native worker 尚未完成握手，后端尚未创建',
      '请先发送 worker.handshake（携带 ipcVersion 与 accountId），再调用后端方法。',
    );
  };

  const router = new RpcRouter({ limits: mergedLimits, now });

  router.register(M.HANDSHAKE, (params) => {
    const requested = params.ipcVersion;
    if (requested !== NATIVE_IPC_VERSION) {
      return nativeFailure(
        W.IPC_VERSION_MISMATCH,
        `IPC 版本不匹配：宿主请求 ipcVersion=${shortText(requested, 24)}，native worker 仅支持 ${NATIVE_IPC_VERSION}`,
        '宿主与 worker 必须来自同一份 SurfCore-X；请整体升级/重装 SurfCore-X（不要混用不同版本的 worker 文件），然后重试启动。',
      );
    }
    const accountId = params.accountId === undefined ? 'default' : params.accountId;
    if (typeof accountId !== 'string' || !ACCOUNT_ID_PATTERN.test(accountId)) {
      return nativeFailure(
        C.INVALID_ARGUMENT,
        '握手参数 accountId 非法（只允许 1–64 位字母/数字/下划线/点/连字符）',
        '请传入合法的 QQ 账号标识（离线模式下仅作为会话标签），然后重试启动。',
      );
    }
    if (handshake && (handshake.accountId !== accountId || handshake.ipcVersion !== requested)) {
      return nativeFailure(
        W.IPC_PROTOCOL_VIOLATION,
        'native worker 已完成握手，不能在同一个 worker 上切换 accountId 或 ipcVersion',
        '请先停止当前 worker，再以目标账号重新启动（每次启动都会是新 generation）。',
      );
    }
    if (!backend) {
      backend = createBackend({ accountId });
      try { onBackend?.(backend); } catch { /* 事件订阅失败不影响握手 */ }
    }
    handshake = { ipcVersion: requested, accountId, at: now() };
    return {
      ok: true,
      data: {
        ipcVersion: NATIVE_IPC_VERSION,
        ready: true,
        worker: NATIVE_WORKER_NAME,
        mode: NATIVE_WORKER_MODE,
        pid: workerPid(),
        protocolVersion: NATIVE_PROTOCOL_VERSION,
        backendVersion: NATIVE_BACKEND_VERSION,
        supportedActions: [...NATIVE_WORKER_SUPPORTED_ACTIONS],
        maxMessageBytes: mergedLimits.maxMessageBytes,
        handshakeAt: handshake.at,
      },
    };
  });

  router.register(M.PING, (_params, ctx) => ({
    ok: true,
    data: {
      pong: true,
      pid: workerPid(),
      now: now(),
      handshaked: Boolean(handshake),
      generation: Number.isFinite(ctx?.generation) ? ctx.generation : null,
    },
  }));

  router.register(M.SHUTDOWN, () => ({
    ok: true,
    data: { shuttingDown: true, pid: workerPid() },
  }));

  router.register(M.BACKEND_START, async () => {
    const missing = needBackend();
    if (missing) return missing;
    const started = await backend.start();
    if (!started || started.ok !== true) return normalizeHandlerResult(started);
    return { ok: true, data: { started: true, state: stateSnapshot() } };
  });

  router.register(M.BACKEND_STOP, async () => {
    const missing = needBackend();
    if (missing) return missing;
    const stopped = await backend.stop();
    if (!stopped || stopped.ok !== true) return normalizeHandlerResult(stopped);
    return { ok: true, data: { stopped: true, state: stateSnapshot() } };
  });

  router.register(M.BACKEND_STATE, () => {
    const missing = needBackend();
    if (missing) return missing;
    return { ok: true, data: stateSnapshot() };
  });

  router.register(M.BACKEND_GET_STATUS, async () => {
    const missing = needBackend();
    if (missing) return missing;
    const r = await backend.request('get_status', {});
    if (!r || r.ok !== true) return normalizeHandlerResult(r);
    const d = r.data || {};
    return {
      ok: true,
      data: {
        online: d.online === true,
        good: d.good === true,
        state: typeof d.state === 'string' ? d.state : 'unknown',
      },
    };
  });

  router.register(M.BACKEND_GET_VERSION_INFO, async () => {
    const missing = needBackend();
    if (missing) return missing;
    const r = await backend.request('get_version_info', {});
    if (!r || r.ok !== true) return normalizeHandlerResult(r);
    return { ok: true, data: r.data };
  });

  return router;
}
