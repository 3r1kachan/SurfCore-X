// QQ 运行时 —— QqRuntimeCore：独立于 DSH 主运行时 / 桥接插件的可复用 OneBot v11 运行时核心。
//
// 职责：
//   - 持有 BackendAdapter（mock / external-onebot / 任意符合鸭子类型的后端）
//   - 维护状态机：backend kind/version/installed/path/managed + connected/wsConnected/loggedIn/
//     selfId/nickname/online/receiveHealthy/lastError/downReason/capabilities/eventCount
//   - 能力协商（三态 supported / unknown / unsupported）：
//       * 默认：未声明/未确认（unknown）action → QQ_RUNTIME_UNSUPPORTED_CAPABILITY（含非空 hint，不调用后端）
//       * 唯一例外：只读探针（get_login_info / get_status / get_version_info）可用 { probe: true } 显式探测；
//         写动作即使传 { allowUnknown: true } 也不能绕过能力声明（不自动探测、不执行）
//       * refreshCapabilities() 只探测只读 action；写操作永不自动探测
//   - 健康报告：health() 只在 running + connected + loggedIn + 身份探针与 selfId 一致 + 新鲜协议证据 +
//       后端自报 healthy:true 时才为健康；缺省/无证据/未知一律 healthy:false（HEALTH_UNKNOWN），绝不虚绿
//   - 结构化错误：所有公开异步 API 不 throw，失败一律 {ok:false, code, error, hint}
//   - 订阅分发：runtime.on('status'|'event'|..., handler) → 返回取消函数
//
// 本文件不依赖 DSH 主运行时、不读写 D:\SnowLuma、不发起任何网络请求。

import { DEFAULT_REQUEST_TIMEOUT_MS, QQ_RUNTIME_CODES as C, fail, normalizeError, ACTION_CAPABILITY_TABLE, capabilityLevelOf, isProbeSafeAction, CAPABILITY_STATUS, CAPABILITY_SOURCES } from './adapter.js';
import { MockOneBotBackend } from './mock.js';
import { ExternalOneBotBackend } from './external-onebot.js';

const INFRA_CODES = new Set([
  C.BACKEND_NOT_FOUND, C.BACKEND_START_FAILED, C.BACKEND_DISCONNECTED, C.AUTH_FAILED,
  C.TIMEOUT, C.INVALID_RESPONSE, C.WRONG_ENDPOINT, C.LOGIN_REQUIRED, C.INVALID_ARGUMENT
]);
const EXTERNAL_KINDS = new Set(['external-onebot', 'external', 'onebot', 'snowluma', 'legacy-snowluma']);
const HEALTH_UNKNOWN = C.HEALTH_UNKNOWN || 'QQ_RUNTIME_HEALTH_UNKNOWN';
const HEALTH_PROBE_TTL_MS = 30_000;
const HEALTH_HEARTBEAT_TTL_MS = 90_000;
const HEALTH_EVIDENCE_MAX = 24;

function now() { return Date.now(); }

/**
 * 由规格创建后端实例（不启动）。
 * @param {string|object|Function} spec `'mock'` | `'external-onebot'`（别名 external / onebot / snowluma / legacy-snowluma）| 后端实例 | 后端类
 * @param {object} [options] 传给后端构造器（mock 用 options.mock，external 用 options.external；其余平铺）
 * @returns {{ok:true, data: BackendAdapter}|{ok:false, code:string, error:string, hint:string}}
 */
export function createBackendFromSpec(spec, options = {}) {
  try {
    if (spec && typeof spec === 'object' && typeof spec.request === 'function') {
      return { ok: true, data: spec };
    }
    if (!spec) {
      return fail(C.INVALID_ARGUMENT, '未指定 QQ 运行时后端类型', '请传入 backend 实例或 kind（mock / external-onebot）。');
    }
    if (typeof spec === 'function') {
      try {
        const inst = new spec(options);
        if (inst && typeof inst.request === 'function') return { ok: true, data: inst };
        return fail(C.INVALID_ARGUMENT, '后端构造器没有返回可用实例', '后端类实例需要实现 request(action, params)；请检查自定义后端。');
      } catch (err) {
        const f = normalizeError(err, C.INVALID_ARGUMENT);
        return fail(C.INVALID_ARGUMENT, `创建自定义 QQ 后端失败：${f.error}`, '请检查传给后端类的选项；或改用 kind: "mock" / "external-onebot"。');
      }
    }
    if (typeof spec !== 'string') {
      return fail(C.INVALID_ARGUMENT, '无效的 QQ 运行时后端规格', 'backend 需为后端实例、后端类，或 "mock" / "external-onebot" 字符串。');
    }
    const kind = spec.trim().toLowerCase();
    if (kind === 'mock') {
      const mockOpts = (options && typeof options.mock === 'object' && options.mock) || options || {};
      return { ok: true, data: new MockOneBotBackend(mockOpts) };
    }
    if (EXTERNAL_KINDS.has(kind)) {
      const extOpts = (options && typeof options.external === 'object' && options.external) || options || {};
      return { ok: true, data: new ExternalOneBotBackend({ ...extOpts, kind: 'external-onebot' }) };
    }
    return fail(C.INVALID_ARGUMENT, `未知的 QQ 运行时后端类型「${spec}」`, '可选：mock（离线）或 external-onebot（连接用户自装 OneBot v11 后端）。');
  } catch (err) {
    const f = normalizeError(err, C.INVALID_ARGUMENT);
    return fail(C.INVALID_ARGUMENT, `创建 QQ 后端失败：${f.error}`, '请检查后端选项；或改用 kind: "mock" / "external-onebot"。');
  }
}

export class QqRuntimeCore {
  /**
   * @param {object} [options]
   * @param {string|object} [options.backend]  后端实例 / 后端规格字符串（等价于 options.kind）
   * @param {string} [options.kind]            `'mock'` | `'external-onebot'` | `'none'`
   * @param {object} [options.backendOptions]  传给后端构造器的选项
   * @param {object} [options.external]        external 后端选项（可与 backendOptions 合并）
   * @param {object} [options.mock]            mock 后端选项
   * @param {number} [options.timeoutMs=20000] 默认请求超时
   * @param {number} [options.healthProbeTtlMs=30000] 探针/请求成功证据的有效期（毫秒）
   * @param {number} [options.healthHeartbeatTtlMs=90000] 心跳证据的有效期（毫秒）
   * @param {object|boolean} [options.autoStart] 传给后端 start() 的默认参数（可选，仅当 start() 没传 options 时使用）
   */
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.options = opts;
    this.timeoutMs = Number.isFinite(Number(opts.timeoutMs)) && Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : DEFAULT_REQUEST_TIMEOUT_MS;
    this._listeners = new Map();
    this._backend = null;
    this._backendSpec = null;
    this._unsubs = [];
    this._started = false;
    this._starting = false;
    this._stopping = false;
    this._startedAt = null;
    this._updatedAt = now();
    this._eventCount = 0;
    this._lastEventAt = null;
    this._lastError = null;
    this._downReason = null;
    this._lastUnsupported = null;
    this._lastRequestError = null;
    this._initError = null;
    this.healthProbeTtlMs = Number.isFinite(Number(opts.healthProbeTtlMs)) && Number(opts.healthProbeTtlMs) > 0 ? Number(opts.healthProbeTtlMs) : HEALTH_PROBE_TTL_MS;
    this.healthHeartbeatTtlMs = Number.isFinite(Number(opts.healthHeartbeatTtlMs)) && Number(opts.healthHeartbeatTtlMs) > 0 ? Number(opts.healthHeartbeatTtlMs) : HEALTH_HEARTBEAT_TTL_MS;
    this._lastProbeAt = null;
    this._lastProbeOk = null;
    this._lastSuccessAt = null;
    this._lastHeartbeatAt = null;
    this._lastHealthAt = null;
    this._lastHealthState = 'unknown';
    this._identityProbe = null;
    this._healthEvidence = [];
    this._backendState = { kind: 'none', version: null, installed: null, path: null, managed: false };
    this._runtime = {
      connected: false, wsConnected: false, loggedIn: false,
      selfId: null, nickname: null, online: null, receiveHealthy: null
    };

    const spec = opts.backend !== undefined && opts.backend !== null ? opts.backend : (opts.backendSpec !== undefined ? opts.backendSpec : opts.kind);
    if (spec !== undefined && spec !== null && spec !== 'none') {
      let built;
      if (typeof spec === 'object' || typeof spec === 'function') built = createBackendFromSpec(spec, opts.backendOptions ?? opts);
      else {
        const merged = { ...(opts.backendOptions || {}), ...(opts.external && typeof opts.external === 'object' ? opts.external : {}), ...(opts.mock && typeof opts.mock === 'object' ? opts.mock : {}) };
        built = createBackendFromSpec(spec, merged);
      }
      if (built.ok) this.setBackend(built.data, { silent: true });
      else {
        this._initError = { code: built.code, error: built.error, hint: built.hint };
        this._lastError = { code: built.code, error: built.error, hint: built.hint, at: now() };
        this._downReason = built.error;
        this._backendSpec = typeof spec === 'string' ? spec : null;
      }
    }
  }

  /* ------------------------------ 事件订阅 ------------------------------ */

  on(event, handler) {
    if (typeof handler !== 'function') throw new TypeError('handler must be a function');
    let set = this._listeners.get(event);
    if (!set) { set = new Set(); this._listeners.set(event, set); }
    set.add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    const set = this._listeners.get(event);
    if (!set) return false;
    if (handler === undefined) { this._listeners.delete(event); return true; }
    const removed = set.delete(handler);
    if (set.size === 0) this._listeners.delete(event);
    return removed;
  }

  once(event, handler) {
    if (typeof handler !== 'function') throw new TypeError('handler must be a function');
    const wrapped = (...args) => { this.off(event, wrapped); handler(...args); };
    return this.on(event, wrapped);
  }

  emit(event, ...args) {
    const set = this._listeners.get(event);
    if (!set) return 0;
    let n = 0;
    for (const handler of [...set]) {
      n += 1;
      try { handler(...args); } catch (err) {
        if (event !== 'listener_error') {
          try { this.emit('listener_error', { event, error: err?.message ?? String(err) }); } catch { /* ignore */ }
        }
      }
    }
    return n;
  }

  listenerCount(event) { return this._listeners.get(event)?.size ?? 0; }

  /* ------------------------------ 后端装配 ------------------------------ */

  /** 替换后端（会先解除旧后端订阅并复位运行状态）。返回 {ok:true, data: status}。 */
  setBackend(backend, options = {}) {
    if (backend === null || backend === undefined) {
      this._detachBackend();
      this._backend = null;
      this._started = false;
      this._updatedAt = now();
      if (!options.silent) this._emitStatus();
      return { ok: true, data: this.status() };
    }
    if (typeof backend.request !== 'function' || typeof backend.on !== 'function') {
      return fail(C.INVALID_ARGUMENT, '无效的后端实例：需要 request() 与 on() 方法', '请传入 BackendAdapter 子类实例（MockOneBotBackend / ExternalOneBotBackend）。');
    }
    this._detachBackend();
    this._backend = backend;
    this._backendSpec = backend.kind ?? null;
    this._started = false;
    this._starting = false;
    this._initError = null;
    this._lastError = null;
    this._downReason = null;
    this._eventCount = 0;
    this._lastEventAt = null;
    this._lastRequestError = null;
    this._lastUnsupported = null;
    this._resetHealthEvidence();
    this._runtime = { connected: false, wsConnected: false, loggedIn: false, selfId: null, nickname: null, online: null, receiveHealthy: null };
    this._backendState = { kind: backend.kind ?? 'unknown', version: backend.version ?? null, installed: null, path: null, managed: false };
    this._attachBackend(backend);
    try { if (typeof backend.getState === 'function') this._applyBackendState(backend.getState(), { fromEvent: false }); } catch { /* ignore */ }
    this._updatedAt = now();
    if (!options.silent) this._emitStatus();
    return { ok: true, data: this.status() };
  }

  _attachBackend(backend) {
    const sub = (event, fn) => {
      try {
        const off = backend.on(event, fn);
        if (typeof off === 'function') this._unsubs.push(off);
        else this._unsubs.push(() => { try { backend.off?.(event, fn); } catch { /* ignore */ } });
      } catch { /* 后端未实现 on 时忽略（前面已校验） */ }
    };
    sub('event', (evt) => this._onBackendEvent(evt));
    sub('status', (state) => this._onBackendStatus(state));
    sub('disconnect', (info) => { this.emit('disconnect', info); this._emitStatus(); });
    sub('reconnect', (info) => { this.emit('reconnect', info); this._emitStatus(); });
  }

  _detachBackend() {
    for (const off of this._unsubs) { try { off(); } catch { /* ignore */ } }
    this._unsubs = [];
  }

  _emitStatus() {
    this._updatedAt = now();
    this.emit('status', this.status());
  }

  _onBackendStatus(state) {
    if (!state || typeof state !== 'object') return;
    this._applyBackendState(state, { fromEvent: true });
    this._emitStatus();
  }

  _onBackendEvent(evt) {
    if (!evt || typeof evt !== 'object') return;
    this._eventCount += 1;
    this._lastEventAt = now();
    let stateChanged = false;
    if (evt.post_type === 'meta_event' && evt.meta_event_type === 'heartbeat' && evt.status && typeof evt.status === 'object') {
      const hbAt = now();
      this._lastHeartbeatAt = hbAt;
      this._recordEvidence('heartbeat', evt.status.online !== false && evt.status.good !== false, `online=${evt.status.online === undefined ? 'unknown' : evt.status.online} good=${evt.status.good === undefined ? 'unknown' : evt.status.good}`, hbAt);
      if (typeof evt.status.online === 'boolean') { this._runtime.online = evt.status.online; if (evt.status.online) this._runtime.connected = true; stateChanged = true; }
      if (typeof evt.status.good === 'boolean') { this._runtime.receiveHealthy = evt.status.good; stateChanged = true; }
    } else if (evt.post_type === 'meta_event' && evt.meta_event_type === 'lifecycle' && evt.sub_type === 'connect') {
      this._runtime.connected = true; stateChanged = true;
    } else if (evt.post_type === 'notice' && evt.notice_type === 'bot_status') {
      if (evt.sub_type === 'online') { this._runtime.online = true; stateChanged = true; }
      else if (evt.sub_type === 'offline') { this._runtime.online = false; stateChanged = true; }
    }
    this._updatedAt = now();
    this.emit('event', evt);
    if (stateChanged) this._emitStatus();
  }

  _applyBackendState(s, opts = {}) {
    if (!s || typeof s !== 'object') return;
    const bs = this._backendState;
    if (s.kind !== undefined && s.kind !== null) bs.kind = s.kind;
    if (s.version !== undefined) bs.version = s.version;
    if (s.installed !== undefined) bs.installed = s.installed;
    if (s.path !== undefined) bs.path = s.path;
    if (s.managed !== undefined) bs.managed = s.managed;

    for (const k of ['connected', 'wsConnected', 'loggedIn', 'selfId', 'nickname', 'online', 'receiveHealthy', 'heartbeatStalled']) {
      if (s[k] !== undefined) this._runtime[k] = s[k];
    }
    if (s.lastError !== undefined) {
      if (s.lastError) this._lastError = s.lastError;
      else if (opts.fromEvent && s.connected === true) this._lastError = null;
    }
    if (s.downReason !== undefined) {
      if (s.downReason) this._downReason = s.downReason;
      else if (opts.fromEvent && s.connected === true) this._downReason = null;
    }
    this._updatedAt = now();
  }

  _syncRuntimeFromBackend() {
    try {
      if (this._backend && typeof this._backend.getState === 'function') {
        const st = this._backend.getState();
        if (st && typeof st === 'object') this._applyBackendState(st, { fromEvent: false });
      }
    } catch { /* ignore */ }
  }

  /* ------------------------------ 健康证据 ------------------------------ */

  _resetHealthEvidence() {
    this._lastProbeAt = null;
    this._lastProbeOk = null;
    this._lastSuccessAt = null;
    this._lastHeartbeatAt = null;
    this._lastHealthAt = null;
    this._lastHealthState = 'unknown';
    this._identityProbe = null;
    this._healthEvidence = [];
  }

  /** 记录脱敏的健康证据（只记 action / code / 心跳字段，不记 params、token）。 */
  _recordEvidence(source, ok, detail, atMs = now()) {
    const entry = {
      source: String(source),
      at: new Date(atMs).toISOString(),
      atMs,
      ok: ok === true,
      detail: detail === undefined || detail === null ? null : String(detail)
    };
    this._healthEvidence.push(entry);
    if (this._healthEvidence.length > HEALTH_EVIDENCE_MAX) this._healthEvidence.splice(0, this._healthEvidence.length - HEALTH_EVIDENCE_MAX);
    return entry;
  }

  _healthEvidenceFresh(atMs = now()) {
    const probeAt = Number.isFinite(this._lastSuccessAt) ? this._lastSuccessAt : null;
    const heartbeatAt = Number.isFinite(this._lastHeartbeatAt) ? this._lastHeartbeatAt : null;
    const probeFresh = probeAt !== null && atMs - probeAt <= this.healthProbeTtlMs;
    const heartbeatFresh = heartbeatAt !== null && atMs - heartbeatAt <= this.healthHeartbeatTtlMs;
    return { fresh: probeFresh || heartbeatFresh, probeFresh, heartbeatFresh, probeAt, heartbeatAt, probeTtlMs: this.healthProbeTtlMs, heartbeatTtlMs: this.healthHeartbeatTtlMs };
  }

  _healthMeta(atMs = now()) {
    const rt = this._runtime;
    const connected = rt.connected === true;
    const loggedIn = rt.loggedIn === true;
    const evidence = (this._healthEvidence || []).map((e) => {
      const ts = Number.isFinite(e.atMs) ? e.atMs : Date.parse(e.at);
      const ttl = e.source === 'heartbeat' ? this.healthHeartbeatTtlMs : this.healthProbeTtlMs;
      const ageMs = Number.isFinite(ts) ? Math.max(0, atMs - ts) : null;
      return { ...e, ageMs, stale: ageMs === null || ageMs > ttl };
    });
    return {
      at: new Date(atMs).toISOString(),
      atMs,
      contractVersion: '1',
      accountId: rt.selfId ?? null,
      backendId: this._backendState.kind ?? null,
      backendVersion: this._backendState.version ?? null,
      lifecycle: this._stateName(),
      loginState: loggedIn ? 'logged-in' : (connected ? 'not-logged-in' : 'offline'),
      transport: { connected, wsConnected: rt.wsConnected === true, heartbeatStalled: rt.heartbeatStalled === true },
      transportState: rt.heartbeatStalled === true ? 'stalled' : (connected ? 'connected' : 'offline'),
      connected,
      loggedIn,
      selfId: rt.selfId ?? null,
      online: rt.online ?? null,
      receiveHealthy: rt.receiveHealthy ?? null,
      heartbeatStalled: rt.heartbeatStalled === true,
      lastHeartbeatAt: this._lastHeartbeatAt ?? null,
      lastProbeAt: this._lastProbeAt ?? null,
      lastProbeOk: this._lastProbeOk ?? null,
      lastSuccessAt: this._lastSuccessAt ?? null,
      lastHealthAt: this._lastHealthAt ?? null,
      evidenceFresh: this._healthEvidenceFresh(atMs),
      evidence
    };
  }

  _noteProbeOutcome(action, result) {
    const at = now();
    const ok = !!(result && result.ok === true);
    this._lastProbeAt = at;
    this._lastProbeOk = ok;
    if (ok) this._lastSuccessAt = at;
    this._recordEvidence('probe', ok, ok ? action : `${action}: ${result && result.code ? result.code : 'failed'}`, at);
    return ok;
  }

  _deriveUnhealthyFailure() {
    const rt = this._runtime;
    if (rt.connected !== true) return fail(C.BACKEND_DISCONNECTED);
    if (rt.loggedIn !== true) return fail(C.LOGIN_REQUIRED);
    if (rt.online === false) return fail(C.BACKEND_DISCONNECTED, 'QQ 账号当前离线，运行时不健康', '请到后端官方登录页重新登录 QQ，待 online 恢复后再检查健康状态。');
    if (rt.heartbeatStalled === true) return fail(C.BACKEND_DISCONNECTED, 'OneBot 后端心跳已停止（WebSocket/TCP 仍然连接），运行时不健康', '后端进程可能卡死或事件流已中断；请检查后端日志，必要时重启后端。心跳恢复后健康会自动恢复。');
    if (rt.receiveHealthy === false) return fail(C.BACKEND_DISCONNECTED, 'QQ 后端能发不能收（receiveHealthy=false），运行时不健康', '请检查后端的事件推送/心跳配置并恢复接收，再重新检查健康状态。');
    return fail(C.BACKEND_DISCONNECTED, 'QQ 运行时当前不健康（后端未提供具体原因）', '请检查后端日志与连接状态，或调用 runtime.refreshCapabilities() 重新探测。');
  }

  _markHealthFailure(f) {
    this._lastError = { code: f.code, error: f.error, hint: f.hint, at: now() };
    this._downReason = f.error;
    this._updatedAt = now();
  }

  /* ------------------------------ 状态 / 健康 ------------------------------ */

  _stateName() {
    if (this._starting) return 'starting';
    if (this._stopping) return 'stopping';
    if (this._started) return 'running';
    return 'stopped';
  }

  /** 同步状态快照（永不 throw，不含任何 token）。 */
  status() {
    const bs = this._backendState;
    const rt = this._runtime;
    let capabilities = [];
    try { if (this._backend) capabilities = Array.isArray(this._backend.capabilities) ? [...this._backend.capabilities] : []; } catch { capabilities = []; }
    const capabilityReport = this._capabilityReport();
    return {
      ok: true,
      state: this._stateName(),
      running: this._started === true,
      starting: this._starting === true,
      kind: bs.kind,
      version: bs.version,
      installed: bs.installed,
      path: bs.path,
      managed: bs.managed === true,
      backend: { ...bs },
      connected: rt.connected === true,
      wsConnected: rt.wsConnected === true,
      loggedIn: rt.loggedIn === true,
      selfId: rt.selfId ?? null,
      nickname: rt.nickname ?? null,
      online: rt.online ?? null,
      receiveHealthy: rt.receiveHealthy ?? null,
      heartbeatStalled: rt.heartbeatStalled === true,
      lastError: this._lastError ?? null,
      downReason: this._downReason ?? null,
      lastRequestError: this._lastRequestError ?? null,
      capabilities,
      capabilityReport,
      eventCount: this._eventCount,
      lastEventAt: this._lastEventAt,
      startedAt: this._startedAt,
      updatedAt: this._updatedAt,
      uptimeMs: this._started && this._startedAt ? Math.max(0, now() - this._startedAt) : 0,
      timeoutMs: this.timeoutMs
    };
  }

  /** 异步健康检查（会真正探活外部后端；mock 依据模拟状态）。不健康/未知一律 healthy:false，绝不虚绿。 */
  async health() {
    const finalize = (outcome) => {
      const atMs = now();
      this._lastHealthAt = atMs;
      this._lastHealthState = outcome.healthState || 'unhealthy';
      const snap = this.status();
      return {
        ...snap,
        ...this._healthMeta(atMs),
        ...(outcome.extra && typeof outcome.extra === 'object' ? outcome.extra : {}),
        ok: outcome.ok === true,
        healthy: outcome.healthy === true,
        healthState: outcome.healthState || 'unhealthy',
        code: outcome.code ?? null,
        error: outcome.error ?? null,
        hint: outcome.hint ?? null
      };
    };
    const failure = (f, healthState) => {
      this._markHealthFailure(f);
      return finalize({ ok: false, healthy: false, healthState, code: f.code, error: f.error, hint: f.hint });
    };

    if (!this._backend) {
      const f = this._initError ? fail(this._initError.code, this._initError.error, this._initError.hint) : fail(C.BACKEND_NOT_FOUND, 'QQ 运行时尚未配置后端', '请先构造 runtime（backend: "mock" 或 external 配置）并调用 start()。');
      return finalize({ ok: false, healthy: false, healthState: 'unhealthy', code: f.code, error: f.error, hint: f.hint });
    }
    if (!this._started) {
      const f = fail(C.NOT_STARTED);
      return finalize({ ok: false, healthy: false, healthState: 'unhealthy', code: f.code, error: f.error, hint: f.hint });
    }

    let h = null;
    if (typeof this._backend.health === 'function') {
      try { h = await this._backend.health(); }
      catch (err) {
        const f = normalizeError(err, C.BACKEND_DISCONNECTED);
        return failure(f, 'unhealthy');
      }
      if (!h || typeof h !== 'object') h = fail(C.INVALID_RESPONSE, '后端 health() 返回了无法识别的结果', '请检查后端适配器的 health() 实现。');
      // 只同步运行时字段，不让 health 的 lastError:null 抹掉 core 刚记下的错误（成功时才清理）。
      for (const k of ['connected', 'wsConnected', 'loggedIn', 'selfId', 'nickname', 'online', 'receiveHealthy', 'heartbeatStalled']) {
        if (h[k] !== undefined) this._runtime[k] = h[k];
      }
    } else {
      // 缺省分支：后端没有 health() 时不能假设健康；未知一律 healthy:false / HEALTH_UNKNOWN。
      const rt = this._runtime;
      const gaps = [];
      if (rt.connected !== true) gaps.push('未连接');
      if (rt.loggedIn !== true) gaps.push('未登录');
      const f = fail(HEALTH_UNKNOWN, `当前 QQ 后端（${this._backendState.kind}）未实现 health()，无法确认健康状态${gaps.length ? `（当前${gaps.join('、')}）` : ''}`, '请让后端实现 health()，并调用 runtime.health() 获取真实健康报告；当前不能显示为健康。');
      return failure(f, 'unknown');
    }

    const rt = this._runtime;
    if (h.healthy !== true || h.ok === false) {
      // 后端没有明确 healthy:true：明确不健康/报错沿用其 code；否则是「不知道」，不是健康。
      const hCode = typeof h.code === 'string' && h.code ? h.code : null;
      const explicit = h.healthy === false || h.ok === false || hCode !== null;
      if (explicit) {
        const f = hCode ? fail(hCode, h.error, h.hint) : this._deriveUnhealthyFailure();
        return failure(f, hCode === HEALTH_UNKNOWN ? 'unknown' : 'unhealthy');
      }
      const f = fail(HEALTH_UNKNOWN, '后端 health() 没有返回明确的 healthy:true，不能判定为健康', '请修正后端 health() 的返回值（必须显式 healthy:true），或调用 runtime.refreshCapabilities() 重新探测后再检查。');
      return failure(f, 'unknown');
    }

    // 后端自报 healthy:true 也不能直接绿：逐项核对契约要求的证据。
    let f = null;
    let healthState = 'unhealthy';
    if (rt.connected !== true) {
      f = fail(C.BACKEND_DISCONNECTED, '后端自报 healthy:true，但连接状态不是已连接（connected≠true），不能判定健康', '请确认后端已连接并重新调用 runtime.health()；仍失败请检查适配器 health() 的 connected 字段。');
    } else if (rt.loggedIn !== true) {
      f = fail(C.LOGIN_REQUIRED, '后端已连接，但 QQ 账号尚未登录，不能判定健康', '请到后端官方登录页完成扫码登录，登录成功后重新调用 runtime.health()。');
    } else if (rt.online === false) {
      f = fail(C.BACKEND_DISCONNECTED, 'QQ 账号当前离线，不能判定健康', '请检查后端登录状态（可能被顶号或掉线），重新登录后再调用 runtime.health()。');
    } else if (rt.heartbeatStalled === true) {
      f = fail(C.BACKEND_DISCONNECTED, 'OneBot 后端心跳已停止（WebSocket/TCP 仍然连接），不能判定健康', '后端进程可能卡死或事件流已中断；请检查后端日志，必要时重启后端。心跳恢复后再检查健康状态。');
    } else if (rt.receiveHealthy === false) {
      f = fail(C.BACKEND_DISCONNECTED, 'QQ 后端能发不能收（receiveHealthy=false），不能判定健康', '请检查后端的事件推送/心跳配置并恢复接收，再调用 runtime.health()。');
    } else if (rt.receiveHealthy !== true) {
      healthState = 'unknown';
      f = fail(HEALTH_UNKNOWN, 'QQ 后端收消息健康状态未知（receiveHealthy 未确认），不能判定健康', '请等待后端心跳/状态上报 receiveHealthy=true，或调用 runtime.refreshCapabilities() 重新探测后再检查。');
    } else if (!this._identityProbe || !rt.selfId || String(this._identityProbe.selfId) !== String(rt.selfId)) {
      healthState = 'unknown';
      f = fail(HEALTH_UNKNOWN, '尚未取得与当前 selfId 一致的身份探测证据，不能判定健康', '请重新调用 runtime.start() 或 runtime.refreshCapabilities() 完成只读身份探测，确认登录账号与 selfId 一致后再检查健康状态。');
    } else {
      const ev = this._healthEvidenceFresh(now());
      if (!ev.fresh) {
        healthState = 'unknown';
        f = fail(HEALTH_UNKNOWN, `缺少最近的成功探针/心跳证据（探针 ${Math.round(this.healthProbeTtlMs / 1000)}s、心跳 ${Math.round(this.healthHeartbeatTtlMs / 1000)}s 内），不能判定健康`, '请调用 runtime.refreshCapabilities() 触发只读探针或等待后端心跳；若仍无证据，请检查后端连接与登录状态。');
      }
    }
    if (f) return failure(f, healthState);

    this._lastError = null;
    this._downReason = null;
    this._updatedAt = now();
    return finalize({ ok: true, healthy: true, healthState: 'healthy', code: null, error: null, hint: null });
  }

  /* ------------------------------ 生命周期 ------------------------------ */

  async _probeIdentity() {
    if (!this._backend) return;
    let loginOk = false;
    this._identityProbe = null;
    const probeOpts = { timeoutMs: this.timeoutMs, __probe: true };
    let login;
    try { login = await this._backend.request('get_login_info', {}, probeOpts); }
    catch (err) { login = normalizeError(err, C.REQUEST_FAILED); }
    this._noteProbeOutcome('get_login_info', login);
    if (login && login.ok === true && login.data && typeof login.data === 'object') {
      const uid = login.data.user_id;
      if (uid !== undefined && uid !== null && String(uid).trim() !== '' && String(uid) !== '0') {
        this._runtime.selfId = String(uid);
        loginOk = true;
        this._runtime.loggedIn = true;
        this._identityProbe = { selfId: String(uid), at: now(), atIso: new Date().toISOString() };
      }
      if (login.data.nickname !== undefined) this._runtime.nickname = String(login.data.nickname);
    }
    let st;
    try { st = await this._backend.request('get_status', {}, probeOpts); }
    catch (err) { st = normalizeError(err, C.REQUEST_FAILED); }
    this._noteProbeOutcome('get_status', st);
    if (st && st.ok === true && st.data && typeof st.data === 'object') {
      if (typeof st.data.online === 'boolean') this._runtime.online = st.data.online;
      if (typeof st.data.good === 'boolean') this._runtime.receiveHealthy = st.data.good;
    }
    // 版本探测：只读、无副作用；回报的 app_version 会写进 get_version_info 的证据 version。
    let ver;
    try { ver = await this._backend.request('get_version_info', {}, probeOpts); }
    catch (err) { ver = normalizeError(err, C.REQUEST_FAILED); }
    this._noteProbeOutcome('get_version_info', ver);
    if (!loginOk) this._syncRuntimeFromBackend();
    // 后端自己的 getState 是登录/连接字段的权威来源（尤其 external 已探活过）
    this._syncRuntimeFromBackend();
  }

  /** 启动后端。成功 → {ok:true, data:status}；失败 → {ok:false, code, error, hint}。 */
  async start(options) {
    if (this._starting) {
      return fail(C.INVALID_ARGUMENT, 'QQ 运行时正在启动中', '请等待当前 start() 完成后再检查状态。');
    }
    if (this._started) {
      return { ok: true, alreadyStarted: true, data: this.status() };
    }
    if (!this._backend) {
      const f = this._initError ? fail(this._initError.code, this._initError.error, this._initError.hint) : fail(C.BACKEND_NOT_FOUND, 'QQ 运行时尚未配置后端', '请先构造 runtime（backend: "mock" 或 external 配置）后再调用 start()。');
      this._lastError = { ...f, at: now() };
      this._downReason = f.error;
      return f;
    }
    this._starting = true;
    this._lastError = null;
    this._downReason = null;
    this._resetHealthEvidence();
    this._updatedAt = now();
    try {
      let r;
      try {
        const startArg = options !== undefined ? options : (this.options.startOptions !== undefined ? this.options.startOptions : undefined);
        if (startArg === undefined) r = await this._backend.start();
        else r = await this._backend.start(startArg);
      } catch (err) {
        r = normalizeError(err, C.BACKEND_START_FAILED);
      }
      if (!r || typeof r !== 'object') {
        r = fail(C.BACKEND_START_FAILED, '后端 start() 返回了无法识别的结果', '请检查后端适配器的 start() 实现。');
      }
      if (r.ok !== true) {
        const f = fail(r.code || C.BACKEND_START_FAILED, r.error || r.message, r.hint);
        this._lastError = { code: f.code, error: f.error, hint: f.hint, at: now() };
        this._downReason = f.error;
        this._started = false;
        try { this._syncRuntimeFromBackend(); } catch { /* ignore */ }
        this._starting = false;
        this._emitStatus();
        return f;
      }
      this._applyBackendState(r.data && typeof r.data === 'object' ? r.data : (typeof this._backend.getState === 'function' ? this._backend.getState() : null), { fromEvent: false });
      this._startedAt = now();
      this._updatedAt = now();
      await this._probeIdentity();
      this._runtime.connected = r.data?.connected !== undefined ? r.data.connected === true : this._runtime.connected === true;
      if (this._lastError) { this._lastError = null; }
      this._downReason = null;
      this._started = true;
      this._starting = false;
      this._emitStatus();
      return { ok: true, data: this.status() };
    } catch (err) {
      const f = normalizeError(err, C.BACKEND_START_FAILED);
      this._starting = false;
      this._started = false;
      this._lastError = { code: f.code, error: f.error, hint: f.hint, at: now() };
      this._downReason = f.error;
      this._emitStatus();
      return f;
    }
  }

  /** 停止运行时（不删除任何东西，不退出用户的后端进程——由后端适配器决定）。 */
  async stop() {
    if (this._stopping) return fail(C.INVALID_ARGUMENT, 'QQ 运行时正在停止中', '请稍后重试。');
    if (!this._backend) {
      this._started = false;
      return { ok: true, data: this.status() };
    }
    this._stopping = true;
    let failure = null;
    try {
      let r;
      try { r = await this._backend.stop(); } catch (err) { r = normalizeError(err, C.REQUEST_FAILED); }
      if (r && r.ok === false) {
        failure = fail(r.code || C.REQUEST_FAILED, r.error, r.hint);
      }
    } finally {
      this._stopping = false;
      this._started = false;
      this._starting = false;
      this._startedAt = null;
      this._runtime.connected = false;
      this._runtime.wsConnected = false;
      this._runtime.loggedIn = false;
      this._runtime.selfId = null;
      this._runtime.nickname = null;
      this._runtime.online = null;
      this._runtime.receiveHealthy = null;
      this._resetHealthEvidence();
      this._updatedAt = now();
      this._emitStatus();
    }
    if (failure) return failure;
    return { ok: true, data: this.status() };
  }

  /** 重启（stop → start）。 */
  async restart(options) {
    const stopped = await this.stop();
    if (stopped && stopped.ok === false) return stopped;
    return this.start(options);
  }

  /* ------------------------------ 请求 ------------------------------ */

  /**
   * 取某个 action 的三态能力视图 { status, source, version, evidence, level?, snowlumaOnly? }。
   *   - BackendAdapter 子类：直接用 supportStatus()（账本解析）；
   *   - 鸭子类型后端：只有 capabilities 数组 / supports() → 视为「声明」；都没有 → unknown（未声明一律不执行）。
   */
  _capabilityOf(action) {
    const b = this._backend;
    const meta = ACTION_CAPABILITY_TABLE[action];
    const base = { action, level: meta?.level ?? 'unknown', snowlumaOnly: meta?.snowlumaOnly === true };
    if (!b) return { ...base, status: CAPABILITY_STATUS.UNSUPPORTED, source: 'no-backend', version: null, evidence: null };
    try {
      if (typeof b.supportStatus === 'function') {
        const s = b.supportStatus(action);
        if (s && typeof s.status === 'string') return { ...base, ...s, action };
      } else if (typeof b.capabilityState === 'function') {
        const s = b.capabilityState(action);
        if (s && typeof s.status === 'string') return { ...base, ...s, action };
      }
      if (typeof b.supports === 'function') {
        return { ...base, status: b.supports(action) === true ? CAPABILITY_STATUS.SUPPORTED : CAPABILITY_STATUS.UNKNOWN, source: 'legacy-supports', version: b.version ?? null, evidence: null };
      }
      if (Array.isArray(b.capabilities)) {
        return { ...base, status: b.capabilities.includes(action) ? CAPABILITY_STATUS.SUPPORTED : CAPABILITY_STATUS.UNKNOWN, source: 'legacy-capabilities', version: b.version ?? null, evidence: null };
      }
    } catch { return { ...base, status: CAPABILITY_STATUS.UNKNOWN, source: 'capability-error', version: null, evidence: null }; }
    return { ...base, status: CAPABILITY_STATUS.UNKNOWN, source: 'legacy-undeclared', version: b.version ?? null, evidence: null };
  }

  _supports(action) {
    return this._capabilityOf(action).status === CAPABILITY_STATUS.SUPPORTED;
  }

  /**
   * 结构化能力报告（同步快照）。BackendAdapter 子类返回账本的完整报告；
   * 鸭子类型后端按 _capabilityOf 合成一份同形状的报告。
   */
  _capabilityReport() {
    const b = this._backend;
    let rep = null;
    if (b && typeof b.capabilitiesReport === 'function') {
      try {
        const r = b.capabilitiesReport();
        if (r && Array.isArray(r.actions)) rep = r;
      } catch { /* ignore */ }
    }
    if (!rep) {
      let listed = [];
      try { listed = b && Array.isArray(b.capabilities) ? b.capabilities : []; } catch { listed = []; }
      const names = new Set([...Object.keys(ACTION_CAPABILITY_TABLE), ...listed]);
      const actions = [...names].map((a) => {
        const c = this._capabilityOf(a);
        return { action: a, level: c.level ?? capabilityLevelOf(a), snowlumaOnly: c.snowlumaOnly === true, status: c.status, source: c.source, version: c.version ?? null, evidence: c.evidence ?? null };
      });
      const summary = { supported: 0, unknown: 0, unsupported: 0, total: actions.length };
      for (const it of actions) summary[it.status] = (summary[it.status] || 0) + 1;
      rep = {
        backend: { kind: this._backendState.kind, version: this._backendState.version },
        generation: null,
        declarationRevision: null,
        updatedAt: this._updatedAt,
        invalidatedAt: null,
        invalidationReason: null,
        summary,
        actions
      };
    }
    return this._decorateCapabilityReport(rep);
  }

  /** 给能力报告补齐版本与生成时间（保留后端账本已有字段，不覆盖）。 */
  _decorateCapabilityReport(rep) {
    const bs = this._backendState;
    const atMs = now();
    const parsedGeneratedAt = rep.generatedAt ? Date.parse(rep.generatedAt) : NaN;
    const generatedAtMs = rep.generatedAtMs ?? (Number.isFinite(parsedGeneratedAt) ? parsedGeneratedAt : atMs);
    const generatedAt = rep.generatedAt ?? new Date(generatedAtMs).toISOString();
    return {
      ...rep,
      contractVersion: rep.contractVersion ?? '1',
      backend: rep.backend ?? { kind: bs.kind, version: bs.version },
      backendId: rep.backendId ?? bs.kind ?? null,
      backendVersion: rep.backendVersion ?? bs.version ?? null,
      version: rep.version ?? rep.backendVersion ?? bs.version ?? null,
      buildId: rep.buildId ?? null,
      protocol: rep.protocol ?? null,
      generatedAt,
      generatedAtMs,
      probedAt: rep.probedAt !== undefined ? rep.probedAt : (rep.updatedAt ?? this._updatedAt ?? null),
      expiresAt: rep.expiresAt ?? null,
      accountId: rep.accountId ?? this._runtime.selfId ?? null,
      updatedAt: rep.updatedAt ?? this._updatedAt
    };
  }

  /** 公开：结构化能力报告（每项 {action, level, snowlumaOnly, status, source, version, evidence}）。 */
  capabilitiesReport() {
    return this._capabilityReport();
  }

  /**
   * 公开：刷新能力（只探测只读 action，默认 get_login_info / get_status / get_version_info）。
   * 返回 { ok:true, data:报告, probed:[成功探测的 action], stale:boolean, results:[...] } 或结构化失败。
   */
  async refreshCapabilities(options = {}) {
    const o = options && typeof options === 'object' ? options : {};
    if (!this._backend) {
      const f = this._initError ? fail(this._initError.code, this._initError.error, this._initError.hint) : fail(C.BACKEND_NOT_FOUND, 'QQ 运行时尚未配置后端', '请先构造 runtime（backend: "mock" 或 external 配置）并调用 start()。');
      return f;
    }
    if (!this._started) {
      return fail(C.NOT_STARTED, 'QQ 运行时尚未启动，不能刷新能力探测', '请先调用 runtime.start()，成功后再调用 refreshCapabilities()。');
    }
    if (typeof this._backend.refreshCapabilities !== 'function') {
      return fail(C.UNSUPPORTED_CAPABILITY, '当前 QQ 后端不支持能力探测（未实现 refreshCapabilities）', '该后端只能使用已声明的能力；请改用 BackendAdapter 子类，或直接调用已声明支持的能力。');
    }
    let r;
    try { r = await this._backend.refreshCapabilities(o); } catch (err) { r = normalizeError(err, C.REQUEST_FAILED); }
    if (!r || r.ok !== true) return normalizeError(r, C.REQUEST_FAILED);
    const probed = Array.isArray(r.probed) ? r.probed : [];
    if (probed.length > 0) {
      const at = now();
      this._lastSuccessAt = at;
      this._lastProbeAt = at;
      this._lastProbeOk = true;
      if (probed.includes('get_login_info') && this._runtime.selfId) {
        this._identityProbe = { selfId: String(this._runtime.selfId), at, atIso: new Date(at).toISOString() };
      }
      this._recordEvidence('probe', true, `refreshCapabilities: ${probed.join(', ')}`, at);
    }
    this._updatedAt = now();
    this._emitStatus();
    return {
      ok: true,
      data: r.data && Array.isArray(r.data.actions) ? this._decorateCapabilityReport(r.data) : this._capabilityReport(),
      probed,
      stale: r.stale === true,
      results: Array.isArray(r.results) ? r.results : []
    };
  }

  /** zh: 组装三态门控失败。unknown 与 unsupported 文案 / hint 不同，二者都带 action 与非空 hint。 */
  _capabilityGateFailure(action, cap) {
    const kind = this._backendState.kind;
    const meta = ACTION_CAPABILITY_TABLE[action];
    if (cap.status === CAPABILITY_STATUS.UNSUPPORTED) {
      let hint;
      if (cap.source === CAPABILITY_SOURCES.DISABLED) hint = '该 action 已被当前后端配置显式禁用（disabledActions）；请移除禁用配置，或改用已声明支持的能力。';
      else if (meta?.snowlumaOnly === true) hint = '该 action 属于 SnowLuma 专有扩展，其它 OneBot 实现通常不提供；请降级使用已声明的基础能力，或切换到声明支持该扩展的后端。';
      else hint = '后端已明确不支持该 action；请降级到后端已支持的能力，或更换声明支持该 action 的后端。';
      return fail(C.UNSUPPORTED_CAPABILITY, `当前 QQ 后端（${kind}）不支持 action「${action}」`, hint, { action, capabilityStatus: 'unsupported', capabilitySource: cap.source });
    }
    const hint = isProbeSafeAction(action)
      ? '该只读动作尚未获得当前 QQ 后端的能力声明或探测确认；请稍后重试或刷新能力清单（runtime.refreshCapabilities()），仍不行则改用当前后端已声明的动作。'
      : '该动作未获当前 QQ 后端的能力声明（写操作永不自动探测）；请改用当前后端已声明的动作，或更换声明支持该动作的后端；可用 runtime.capabilitiesReport() 查看当前能力清单。';
    return fail(C.UNSUPPORTED_CAPABILITY, `当前 QQ 后端（${kind}）尚未确认支持 action「${action}」（能力状态：unknown）`, hint, { action, capabilityStatus: 'unknown', capabilitySource: cap.source });
  }

  _recordRequestFailure(f) {
    this._lastRequestError = { code: f.code, error: f.error, hint: f.hint, at: now() };
    if (INFRA_CODES.has(f.code)) {
      this._lastError = { ...this._lastRequestError };
      if (f.code === C.BACKEND_DISCONNECTED) { this._runtime.connected = false; this._downReason = f.error; }
      else if (f.code === C.TIMEOUT || f.code === C.WRONG_ENDPOINT || f.code === C.INVALID_RESPONSE) this._downReason = f.error;
      this._updatedAt = now();
    }
  }

  /**
   * 统一请求入口。永不 throw。
   * @param {string} action OneBot v11 action
   * @param {object} [params]
   * @param {{timeoutMs?:number, signal?:AbortSignal}} [opts]
   * @returns {Promise<{ok:true,data:any}|{ok:false,code:string,error:string,hint:string}>}
   */
  async request(action, params = {}, opts = {}) {
    const o = opts && typeof opts === 'object' ? opts : {};
    if (!this._backend) {
      const f = this._initError ? fail(this._initError.code, this._initError.error, this._initError.hint) : fail(C.BACKEND_NOT_FOUND, 'QQ 运行时尚未配置后端', '请先构造 runtime 并调用 start()。');
      this._recordRequestFailure(f);
      return f;
    }
    if (!this._started) {
      const f = fail(C.NOT_STARTED);
      this._recordRequestFailure(f);
      return f;
    }
    if (typeof action !== 'string' || !action.trim()) {
      const f = fail(C.INVALID_ARGUMENT, 'request() 需要非空的 action 字符串', '请传入 OneBot v11 action，如 get_login_info / send_group_msg。');
      this._recordRequestFailure(f);
      return f;
    }
    const p = params === undefined || params === null ? {} : params;
    if (typeof p !== 'object' || Array.isArray(p)) {
      const f = fail(C.INVALID_ARGUMENT, 'request() 的 params 必须是对象', '请把 OneBot action 参数包装成对象，如 {group_id, message}。');
      this._recordRequestFailure(f);
      return f;
    }
    // 三态能力门控：supported → 放行；unsupported / 未声明（unknown）→ 拒绝。
    // 唯一例外：只读探针（isProbeSafeAction）且显式 probe:true / allowUnknown:true，可对 unknown 只读动作探测一次；
    // 写动作即使传 allowUnknown:true 也不得绕过能力声明（不自动探测、不执行）。
    const cap = this._capabilityOf(action);
    const probeSafe = isProbeSafeAction(action);
    // probe 是只读探针语义：对写动作无论是否已声明支持都直接无效，不能拿 probe 当写操作开关。
    if (o.probe === true && !probeSafe) {
      const f = fail(C.INVALID_ARGUMENT, `action「${action}」不是只读探测动作，不能用 probe 方式调用`, 'probe 只接受 get_login_info / get_status / get_version_info 等只读动作；写操作（发送 / 点赞 / 群管 / QZone 等）不会被自动探测，需由后端的能力声明确认支持后再调用。', { action });
      this._recordRequestFailure(f);
      return f;
    }
    let probeCall = false;
    if (cap.status !== CAPABILITY_STATUS.SUPPORTED) {
      if (cap.status === CAPABILITY_STATUS.UNKNOWN && probeSafe && (o.probe === true || o.allowUnknown === true)) {
        probeCall = true;
      } else {
        this._lastUnsupported = { action, at: now(), status: cap.status, source: cap.source };
        const f = this._capabilityGateFailure(action, cap);
        this._recordRequestFailure(f);
        return f;
      }
    }
    if (o.signal && o.signal.aborted) {
      const f = fail(C.ABORTED);
      this._recordRequestFailure(f);
      return f;
    }

    const rawTimeout = Number(o.timeoutMs);
    const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : this.timeoutMs;
    const controller = new AbortController();
    let timedOut = false;
    let timer = null;
    let abortResolve;
    const abortedPromise = new Promise((resolve) => { abortResolve = resolve; });
    const onCallerAbort = () => { try { controller.abort(); } catch { /* ignore */ } };
    const onControllerAbort = () => {
      abortResolve(fail(timedOut ? C.TIMEOUT : C.ABORTED, timedOut ? `调用 QQ 后端 action「${action}」超时（${timeoutMs}ms）` : undefined));
    };
    controller.signal.addEventListener('abort', onControllerAbort, { once: true });
    if (o.signal) {
      if (o.signal.aborted) onCallerAbort();
      else { try { o.signal.addEventListener('abort', onCallerAbort, { once: true }); } catch { /* ignore */ } }
    }
    timer = setTimeout(() => { timedOut = true; try { controller.abort(); } catch { /* ignore */ } }, timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();

    let r;
    try {
      const callPromise = Promise.resolve().then(() => this._backend.request(action, p, { timeoutMs, signal: controller.signal, __probe: probeCall }));
      r = await Promise.race([callPromise, abortedPromise]);
    } catch (err) {
      r = normalizeError(err, C.REQUEST_FAILED);
    } finally {
      if (timer) clearTimeout(timer);
      try { controller.signal.removeEventListener('abort', onControllerAbort); } catch { /* ignore */ }
      if (o.signal) { try { o.signal.removeEventListener('abort', onCallerAbort); } catch { /* ignore */ } }
    }

    if (r && r.ok === true) {
      this._lastError = null;
      this._downReason = null;
      const okAt = now();
      this._lastSuccessAt = okAt;
      this._recordEvidence(probeCall ? 'probe' : 'request', true, action, okAt);
      this._updatedAt = okAt;
      const out = { ok: true, data: r.data };
      if (r.wording !== undefined) out.wording = r.wording;
      return out;
    }
    let f;
    if (r && typeof r === 'object') {
      const code = r.code || (timedOut ? C.TIMEOUT : (o.signal?.aborted ? C.ABORTED : C.REQUEST_FAILED));
      f = fail(code, r.error || r.message || r.wording, r.hint);
      if (r.retcode !== undefined) f.retcode = r.retcode;
      if (r.wording !== undefined) f.wording = r.wording;
    } else {
      const code = timedOut ? C.TIMEOUT : (o.signal?.aborted ? C.ABORTED : C.INVALID_RESPONSE);
      f = fail(code, `调用 QQ 后端 action「${action}」${timedOut ? `超时（${timeoutMs}ms）` : '返回了空结果'}`, timedOut ? '后端可能繁忙或未响应；请稍后重试，或检查后端是否仍在运行。' : '请检查后端适配器 request() 的返回值。');
    }
    if (f.code === C.TIMEOUT) f.error = `调用 QQ 后端 action「${action}」超时（${timeoutMs}ms）`;
    this._recordEvidence(probeCall ? 'probe' : 'request', false, `${action}: ${f.code}`, now());
    this._recordRequestFailure(f);
    return f;
  }

  /** 释放：停止并解除所有后端订阅（之后可重新 setBackend）。 */
  async destroy() {
    const r = await this.stop().catch(() => null);
    this._detachBackend();
    this._backend = null;
    this._started = false;
    this._updatedAt = now();
    return r && r.ok ? r : { ok: true, data: this.status() };
  }
}

export default QqRuntimeCore;
