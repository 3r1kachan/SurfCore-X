/**
 * W1-05 NativeQQBackend —— 宿主侧 BackendAdapter 实现（offline 桩，经真实子进程 worker）。
 *
 *   core.js ── BackendAdapter 形状──▶ NativeQQBackend（本文件，宿主进程）
 *                                          │ supervisor：真实 spawn（process.execPath）
 *                                          ▼
 *                                   src/qq-native/worker/entry.js（子进程）
 *                                          │ 复用现有 in-process NativeQQBackend
 *                                          ▼
 *                                   MockNativeProtocolDriver（纯内存，无网络）
 *
 * 诚实状态原则（W1-05 最硬的一条）：
 *   - 只声明 get_status / get_version_info 两个只读动作。
 *   - get_status 永远返回 { online:false, good:false, state:'offline', ... }：
 *     worker 的 Mock 驱动即使内部 session state 变了（idle/qr…），也绝不代表真实 QQ 在线。
 *   - health() 对 worker 做真实 ping；worker 活着也只是「未登录」→ ok:false, healthy:false。
 *   - 没启动 / worker 崩了 → 不虚报 healthy，错误里带 code/error/hint。
 *
 * 不修改 adapter.js / core.js / engine.js；engine 由 lead 用 lazy import('./native/backend.js') 接入。
 */

import { BackendAdapter, QQ_RUNTIME_CODES as C, okResult } from '../adapter.js';
import { NATIVE_CODES as N, NATIVE_BACKEND_VERSION } from '../../qq-native/capabilities.js';
import {
  NATIVE_IPC_METHODS as M, NATIVE_WORKER_CODES as W, NATIVE_WORKER_SUPPORTED_ACTIONS,
  NATIVE_IPC_LIMITS, resolveNativeAction, isPlainObject, shortText, nativeFailure,
} from './action-map.js';
import { NativeWorkerSupervisor } from './supervisor.js';
import { extractSessionState } from './events.js';

const SUPERVISOR_OPTION_KEYS = Object.freeze([
  'workerPath', 'allowedRoot', 'execPath', 'cwd', 'accountId', 'ipcVersion', 'limits',
  'maxMessageBytes', 'maxPending', 'requestTimeoutMs', 'handshakeTimeoutMs', 'stopTimeoutMs',
  'shutdownRpcTimeoutMs', 'shutdownGraceMs', 'killGraceMs', 'forceKillGraceMs', 'env',
]);

const ACCOUNT_ID_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

function supervisorOptionsFrom(options) {
  const out = {};
  for (const key of SUPERVISOR_OPTION_KEYS) {
    if (options[key] !== undefined) out[key] = options[key];
  }
  return out;
}

export class NativeQQBackend extends BackendAdapter {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    super({
      kind: 'native',
      version: opts.version || NATIVE_BACKEND_VERSION,
      supportedActions: [...NATIVE_WORKER_SUPPORTED_ACTIONS],
      assumeCore: false,
      assumeCommon: false,
      passthroughUnknown: false,
    });

    this.accountId = typeof opts.accountId === 'string' && ACCOUNT_ID_PATTERN.test(opts.accountId) ? opts.accountId : 'default';
    this.experimental = true;
    this.offlineOnly = true;
    this.requestTimeoutMs = Number.isFinite(opts.requestTimeoutMs) ? opts.requestTimeoutMs : NATIVE_IPC_LIMITS.defaultRequestTimeoutMs;

    const supOptions = supervisorOptionsFrom(opts);
    supOptions.accountId = this.accountId;
    this._supervisor = opts.supervisor && typeof opts.supervisor.start === 'function' && typeof opts.supervisor.request === 'function'
      ? opts.supervisor
      : new NativeWorkerSupervisor(supOptions);

    this._started = false;
    this._starting = null;
    this._stopping = null;
    this._disposed = false;
    this._sessionState = null;
    this._lastError = null;
    this._downReason = null;
    this._eventCount = 0;
    this._lastEventAt = null;
    this._unsubscribers = [];

    if (typeof this._supervisor.on === 'function') {
      this._unsubscribers.push(this._supervisor.on('state', (s) => this._onSupervisorState(s)));
      this._unsubscribers.push(this._supervisor.on('event', (evt) => this._onWorkerEvent(evt)));
      this._unsubscribers.push(this._supervisor.on('exit', (info) => this._onWorkerExit(info)));
    }
  }

  // ── 状态快照 ────────────────────────────────────────────────────────────

  _workerPath() {
    try {
      const s = this._supervisor.getState?.();
      if (s && typeof s.workerPath === 'string') return s.workerPath;
    } catch { /* ignore */ }
    return null;
  }

  _lifecycle(supState) {
    if (supState === 'starting') return 'starting';
    if (supState === 'stopping') return 'stopping';
    if (supState === 'faulted') return 'faulted';
    if (this._started && supState === 'ready') return 'running';
    if (supState === 'ready') return 'stopped'; // worker 活着但后端未 start（过渡态）
    return 'stopped';
  }

  getState() {
    let sup;
    try { sup = this._supervisor.getState?.() || {}; } catch { sup = {}; }
    const supState = typeof sup.state === 'string' ? sup.state : 'stopped';
    const generation = Number.isFinite(sup.generation) ? sup.generation : 0;
    const pid = Number.isFinite(sup.pid) ? sup.pid : null;
    const alive = sup.alive === true;
    return {
      kind: 'native',
      backend: 'native',
      version: this.version,
      accountId: this.accountId,
      installed: true,
      managed: true,
      path: this._workerPath(),
      lifecycle: this._lifecycle(supState),
      // 离线桩：不连真实 QQ，也没有长连接/登录态。这三个字段永远不是 true。
      connected: false,
      wsConnected: false,
      loggedIn: false,
      online: false,
      selfId: null,
      nickname: null,
      receiveHealthy: null,
      transport: 'offline',
      experimental: true,
      offlineOnly: true,
      sessionState: this._sessionState,
      workerAlive: alive,
      pid,
      generation,
      ipcVersion: Number.isFinite(sup.ipcVersion) ? sup.ipcVersion : null,
      worker: {
        state: supState,
        alive,
        pid,
        generation,
        lastError: sup.lastError ? { ...sup.lastError } : null,
        stderrTail: typeof sup.stderrTail === 'string' ? sup.stderrTail : '',
      },
      lastError: this._lastError ? { ...this._lastError } : null,
      downReason: this._downReason ?? null,
      eventCount: this._eventCount,
      lastEventAt: this._lastEventAt,
      capabilities: this.capabilities.slice(),
    };
  }

  // ── supervisor 事件 → 后端状态 ──────────────────────────────────────────

  _onSupervisorState(s) {
    if (this._disposed) return;
    if (s && s.state === 'faulted') {
      // 进程已死（或协议违规正在收尾）：清掉运行态，保留真实错误。
      const err = s.lastError;
      if (err && typeof err === 'object' && typeof err.code === 'string') {
        this._lastError = { ...err };
        this._downReason = err.code;
      } else if (!s.alive) {
        this._lastError = nativeFailure(W.WORKER_EXITED, 'native worker 已异常退出', '请检查 native 状态后重试启动。');
        this._downReason = W.WORKER_EXITED;
      }
      if (!s.alive) {
        this._started = false;
        this._sessionState = null;
      }
    }
    this.emit('status', this.getState());
  }

  _onWorkerExit(info) {
    if (this._disposed) return;
    if (info && info.expected === true) return; // stop() 自己会收尾并返回
    const err = this._supervisor.lastError || nativeFailure(W.WORKER_EXITED, 'native worker 进程已退出', '请检查 native 状态后重试启动。');
    this._started = false;
    this._sessionState = null;
    this._lastError = { ...err };
    this._downReason = err.code || W.WORKER_EXITED;
    this.emit('status', this.getState());
    this.emit('exit', { ...info, error: { ...err } });
  }

  _onWorkerEvent(evt) {
    if (this._disposed || !evt || typeof evt !== 'object') return;
    this._eventCount += 1;
    this._lastEventAt = Date.now();
    if (evt.type === 'status' || evt.type === 'session') {
      const next = extractSessionState(evt.payload);
      if (next) this._sessionState = next;
      if (evt.type === 'session') this.emit('session', evt.payload);
      this.emit('status', this.getState());
      return;
    }
    // 其它 worker 事件只作为诊断转出，绝不冒充 OneBot 'event' 注入消息管线。
    this.emit('worker_event', evt);
  }

  // ── 生命周期 ────────────────────────────────────────────────────────────

  async start() {
    if (this._disposed) {
      return nativeFailure(W.WORKER_UNAVAILABLE, 'NativeQQBackend 已释放，不能再次启动', '请重新创建 NativeQQBackend 实例后重试。');
    }
    if (this._starting) return this._starting;
    if (this._started && this._supervisor.isReady?.()) return okResult(this.getState());
    const promise = this._doStart().finally(() => {
      if (this._starting === promise) this._starting = null;
    });
    this._starting = promise;
    return promise;
  }

  async _doStart() {
    if (!this._supervisor.isReady?.()) {
      const started = await this._supervisor.start();
      if (!started || started.ok !== true) {
        const failure = started && started.ok === false ? started : nativeFailure(W.WORKER_START_FAILED, 'native worker 启动失败', '请稍后重试启动；若仍失败请查看 worker 诊断日志。');
        this._started = false;
        this._sessionState = null;
        this._lastError = { ...failure };
        this._downReason = failure.code;
        this.emit('status', this.getState());
        return { ...failure };
      }
    }

    const r = await this._supervisor.request(M.BACKEND_START, {}, { timeoutMs: this._requestTimeout() });
    if (!r || r.ok !== true) {
      const failure = r && r.ok === false ? r : nativeFailure(W.WORKER_HANDLER_FAILED, 'native worker backend.start 未返回结构化结果', '请稍后重试启动；若仍失败请查看 worker 诊断日志。');
      this._started = false;
      this._sessionState = null;
      this._lastError = { ...failure };
      this._downReason = failure.code;
      // 后端启动失败 → 停掉刚才的 worker，避免留下半启动子进程。
      try { await this._supervisor.stop(); } catch { /* 失败已由 lastError 记录 */ }
      this.emit('status', this.getState());
      return { ...failure };
    }

    this._started = true;
    const inner = r.data && r.data.state && typeof r.data.state === 'object' ? r.data.state : null;
    this._sessionState = inner && typeof inner.sessionState === 'string' ? inner.sessionState : null;
    this._lastError = null;
    this._downReason = null;
    this.emit('status', this.getState());
    return okResult(this.getState());
  }

  _requestTimeout() {
    const t = this._supervisor?.getState?.() ? this.requestTimeoutMs : this.requestTimeoutMs;
    return Number.isFinite(t) && t > 0 ? t : NATIVE_IPC_LIMITS.defaultRequestTimeoutMs;
  }

  async stop() {
    if (this._stopping) return this._stopping;
    const promise = this._doStop().finally(() => {
      if (this._stopping === promise) this._stopping = null;
    });
    this._stopping = promise;
    return promise;
  }

  async _doStop() {
    if (this._starting) {
      try { await this._starting; } catch { /* ignore */ }
    }
    if (this._started && this._supervisor.isReady?.()) {
      try {
        // 先通知 worker 内的 backend 自己 stop（只影响内存 mock 会话）；失败不阻塞后续强制收尾。
        await this._supervisor.request(M.BACKEND_STOP, {}, { timeoutMs: Math.min(this._requestTimeout(), 2000) });
      } catch { /* ignore */ }
    }
    this._started = false;
    this._sessionState = null;
    const stopped = await this._supervisor.stop();
    if (!stopped || stopped.ok !== true) {
      const failure = stopped && stopped.ok === false ? stopped : nativeFailure(W.WORKER_STOP_FAILED, 'native worker 停止失败', '请稍后重试停止；若仍失败请在任务管理器中结束残留 node 进程并反馈。');
      this._lastError = { ...failure };
      this._downReason = failure.code;
      this.emit('status', this.getState());
      return { ...failure };
    }
    this._lastError = null;
    this._downReason = null;
    this.emit('status', this.getState());
    return okResult(this.getState());
  }

  // ── 请求 ────────────────────────────────────────────────────────────────

  async request(action, params = {}, options = {}) {
    if (typeof action !== 'string' || action.length === 0) {
      return nativeFailure(C.INVALID_ARGUMENT, 'NativeQQBackend.request：动作名必须是非空字符串', '请传入 OneBot 动作名（例如 get_status）后重试。');
    }
    if (params === undefined || params === null) params = {};
    if (!isPlainObject(params)) {
      return nativeFailure(C.INVALID_ARGUMENT, `NativeQQBackend.request：${shortText(action, 60)} 的参数必须是普通对象`, '请检查调用参数（应为对象）后重试。');
    }
    if (options !== undefined && options !== null && !isPlainObject(options)) {
      return nativeFailure(C.INVALID_ARGUMENT, 'NativeQQBackend.request：options 必须是普通对象', '请检查调用选项后重试。');
    }
    if (!this._started) {
      return {
        ...(this._lastError || nativeFailure(
          W.WORKER_NOT_STARTED,
          `Native QQ 后端尚未启动（state=${this.getState().lifecycle}），无法执行 ${shortText(action, 60)}`,
          '请先启动 native 后端（等待 native worker 握手成功）后重试。',
        )),
      };
    }

    // 登录信息：离线 mock 从未登录真实 QQ → 如实返回 LOGIN_REQUIRED（core._probeIdentity 需要这个答案）。
    if (action === 'get_login_info') {
      return nativeFailure(
        N.LOGIN_REQUIRED,
        'Native QQ 处于 offline 模式（仅离线 mock），尚未登录真实 QQ',
        'W1-05 只做离线握手与真实子进程骨架，不提供扫码登录；请等待真实登录能力接入后再试。',
      );
    }

    const entry = resolveNativeAction(action);
    if (!entry) {
      return nativeFailure(
        C.UNSUPPORTED_CAPABILITY,
        `Native QQ 后端尚未支持动作：${shortText(action, 80)}`,
        'W1-05 仅开放 get_status / get_version_info 两个只读动作；请等待对应阶段的 native 能力接入。',
      );
    }

    const timeoutMs = Number.isFinite(options?.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : this._requestTimeout();
    const r = await this._supervisor.request(entry.method, params, { timeoutMs, signal: options?.signal });
    if (!r || r.ok !== true) {
      const failure = r && r.ok === false ? r : nativeFailure(W.WORKER_HANDLER_FAILED, 'native worker 未返回结构化结果', '请重试；若仍失败请查看 worker 诊断日志。');
      return nativeFailure(failure.code, failure.error, failure.hint);
    }

    if (action === 'get_status') {
      const d = isPlainObject(r.data) ? r.data : {};
      const inner = typeof d.state === 'string' ? d.state : null;
      if (inner && /^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(inner)) this._sessionState = inner;
      const sup = this._supervisor.getState?.() || {};
      return okResult({
        // 「offline 真状态」：即便 worker 的 mock 会话内部换状态，宿主对外也绝不能报 online/good。
        online: false,
        good: false,
        state: 'offline',
        sessionState: inner ?? this._sessionState ?? null,
        connected: false,
        transport: 'offline',
        experimental: true,
        offlineOnly: true,
        workerAlive: sup.alive === true,
        workerState: sup.state ?? null,
        workerSessionState: inner,
        generation: Number.isFinite(sup.generation) ? sup.generation : null,
        pid: Number.isFinite(sup.pid) ? sup.pid : null,
        ipcVersion: Number.isFinite(sup.ipcVersion) ? sup.ipcVersion : null,
      });
    }

    if (action === 'get_version_info') {
      const d = isPlainObject(r.data) ? r.data : {};
      const sup = this._supervisor.getState?.() || {};
      return okResult({
        ...d,
        via: 'worker',
        generation: Number.isFinite(sup.generation) ? sup.generation : null,
        workerPid: Number.isFinite(sup.pid) ? sup.pid : null,
        ipcVersion: Number.isFinite(sup.ipcVersion) ? sup.ipcVersion : null,
      });
    }

    return okResult(r.data);
  }

  // ── 健康 ────────────────────────────────────────────────────────────────

  async health() {
    const state = this.getState();
    if (!this._started || !this._supervisor.isReady?.()) {
      const failure = this._lastError || nativeFailure(
        W.WORKER_NOT_STARTED,
        `Native QQ 后端尚未启动或已故障（lifecycle=${state.lifecycle}）`,
        '请启动 native 后端（等待 native worker 握手成功）后重试健康检查。',
      );
      return { ...state, ...failure, healthy: false, ok: false };
    }
    // 真实探活：向子进程发 ping（有 deadline）；失败即 unhealthy，绝不虚报。
    const ping = await this._supervisor.request(M.PING, {}, { timeoutMs: Math.min(1500, this._requestTimeout()) });
    if (!ping || ping.ok !== true) {
      const failure = ping && ping.ok === false
        ? nativeFailure(ping.code, ping.error, ping.hint)
        : nativeFailure(W.WORKER_UNAVAILABLE, 'native worker 健康探测失败', '请稍后重试；若仍失败请停止并重新启动 native 后端。');
      return { ...state, ...failure, healthy: false, ok: false };
    }
    const failure = nativeFailure(
      N.LOGIN_REQUIRED,
      'Native QQ worker 正在运行，但处于 offline（仅离线 mock），尚未登录真实 QQ',
      '请等待真实 QQ 登录能力接入；离线模式下 online/loggedIn 永远为 false。',
    );
    return { ...state, ...failure, healthy: false, ok: false };
  }

  _probePrecondition() {
    if (!this._started) {
      return nativeFailure(W.WORKER_NOT_STARTED, 'Native QQ 后端尚未启动，无法探测能力', '请先启动 native 后端（等待 native worker 握手成功）后重试。');
    }
    return null;
  }

  /** 停止子进程并解除事件订阅。幂等。 */
  async dispose() {
    if (this._disposed) return okResult(this.getState());
    const r = await this.stop();
    this._disposed = true;
    for (const off of this._unsubscribers) {
      try { if (typeof off === 'function') off(); } catch { /* ignore */ }
    }
    this._unsubscribers = [];
    return r;
  }
}

export function createNativeBackend(options = {}) {
  return new NativeQQBackend(options);
}

export default NativeQQBackend;
