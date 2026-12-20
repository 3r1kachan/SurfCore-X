/**
 * Native QQ 后端 —— 账号/登录状态机 + 凭据仓占位 + 多账号隔离基础。
 *
 * 状态机：
 *   idle → qr-ready → scanned → confirmed → online → stopped / failed
 *                          ↘ rejected / expired ↗（可重新 beginQrLogin）
 * 状态只描述"登录会话"；不保存明文凭据，不直接对外发事件。
 */
import { NATIVE_CODES as N, nativeFail, sanitizeFailure } from './capabilities.js';
import {
  DRIVER_METHODS,
  callProtocolDriver,
  normalizeNativeId,
  validateProtocolDriver,
} from './protocol.js';
import {
  AUTH_ERROR_CODES,
  AUTH_LOGIN_STATES,
  authFail,
  canAuthLoginTransition,
  createLoginStateEvent,
  identityExpectation,
  legacySessionStateToLoginState,
  toAuthError,
} from './auth/state.js';

export const NATIVE_SESSION_STATES = Object.freeze([
  'idle', 'qr-ready', 'scanned', 'confirmed', 'rejected', 'expired', 'online', 'stopped', 'failed',
]);

/** 会话状态机允许的迁移（from === to 视为幂等）。 */
export const NATIVE_SESSION_TRANSITIONS = Object.freeze({
  idle: Object.freeze(['qr-ready', 'stopped', 'failed']),
  'qr-ready': Object.freeze(['scanned', 'rejected', 'expired', 'stopped', 'failed', 'idle']),
  scanned: Object.freeze(['confirmed', 'rejected', 'expired', 'stopped', 'failed', 'idle']),
  confirmed: Object.freeze(['online', 'rejected', 'expired', 'stopped', 'failed', 'idle']),
  rejected: Object.freeze(['qr-ready', 'stopped', 'failed', 'idle']),
  expired: Object.freeze(['qr-ready', 'stopped', 'failed', 'idle']),
  online: Object.freeze(['stopped', 'failed']),
  stopped: Object.freeze(['qr-ready', 'failed', 'idle']),
  failed: Object.freeze(['qr-ready', 'stopped', 'idle']),
});

const QR_STATUS_TO_STATE = Object.freeze({
  ready: 'qr-ready',
  scanned: 'scanned',
  confirmed: 'confirmed',
  rejected: 'rejected',
  expired: 'expired',
});

const ACTIVE_QR_STATES = Object.freeze(['qr-ready', 'scanned', 'confirmed']);
const LOGIN_FLOW_STATES = Object.freeze(['qr-ready', 'scanned', 'confirmed']);

export function canNativeSessionTransition(from, to) {
  if (from === to) return true;
  return Array.isArray(NATIVE_SESSION_TRANSITIONS[from]) && NATIVE_SESSION_TRANSITIONS[from].includes(to);
}

/** 规范化账号 id：去首尾空白、1~128 字符。 */
export function normalizeAccountId(accountId) {
  let raw = accountId;
  if (typeof raw === 'number' && Number.isFinite(raw)) raw = String(raw);
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new TypeError('accountId 必须是非空字符串（例如 QQ 号或本地账号别名）');
  }
  const id = raw.trim();
  if (id.length > 128) throw new RangeError('accountId 过长（最多 128 字符）');
  return id;
}

function cloneSecret(credential) {
  if (credential === undefined || credential === null) {
    throw new TypeError('credential 不能为空');
  }
  try {
    if (typeof structuredClone === 'function') return structuredClone(credential);
    return JSON.parse(JSON.stringify(credential));
  } catch {
    throw new TypeError('credential 必须是可安全克隆的纯数据对象（不得包含函数/凭据句柄）');
  }
}

function absentCredential(accountId, store) {
  return { present: false, kind: null, updatedAt: null, store, accountId };
}

/**
 * 内存凭据仓占位。后续可替换为加密存储（保持同样的 save/describe/withCredential 契约）。
 * 关键约束：
 *  - 公开方法只返回描述符（present/kind/updatedAt/store），绝不返回明文；
 *  - withCredential 只把副本交给内部回调，只返回 {used}，绝不回传回调的返回值。
 */
export class MemoryCredentialStore {
  #secrets = new Map();
  #now;

  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    if (opts.now !== undefined && typeof opts.now !== 'function') throw new TypeError('MemoryCredentialStore.now 必须是函数');
    this.#now = opts.now ?? (() => Date.now());
  }

  save(accountId, credential) {
    const id = normalizeAccountId(accountId);
    const secret = cloneSecret(credential);
    this.#secrets.set(id, { secret, updatedAt: this.#now() });
    return this.#describe(id);
  }

  has(accountId) {
    return this.#secrets.has(normalizeAccountId(accountId));
  }

  remove(accountId) {
    return this.#secrets.delete(normalizeAccountId(accountId));
  }

  clear() {
    const count = this.#secrets.size;
    this.#secrets.clear();
    return count;
  }

  get size() {
    return this.#secrets.size;
  }

  listAccountIds() {
    return [...this.#secrets.keys()];
  }

  describe(accountId) {
    const id = normalizeAccountId(accountId);
    const entry = this.#secrets.get(id);
    if (!entry) return absentCredential(id, 'memory');
    return { present: true, kind: 'opaque', updatedAt: entry.updatedAt, store: 'memory', accountId: id };
  }

  describeAll() {
    return [...this.#secrets.keys()].map((id) => this.describe(id));
  }

  /**
   * 仅供内部流程使用凭据：fn 收到的是副本；返回值固定为 {used:true|false}。
   * 永不把明文或 fn 的返回值交还给调用方。
   */
  withCredential(accountId, fn) {
    const id = normalizeAccountId(accountId);
    if (typeof fn !== 'function') throw new TypeError('withCredential(accountId, fn) 需要回调函数');
    const entry = this.#secrets.get(id);
    if (!entry) return { used: false };
    fn(cloneSecret(entry.secret));
    return { used: true };
  }

  #describe(id) {
    return this.describe(id);
  }
}

/**
 * 回调式凭据仓占位：后续接系统钥匙串 / 加密文件时实现 save/load/remove 即可。
 * handlers.load 只在 withCredential 内部被调用，不作为公开读取接口暴露。
 */
export class CallbackCredentialStore {
  constructor(handlers = {}) {
    const h = handlers && typeof handlers === 'object' ? handlers : {};
    if (typeof h.save !== 'function') throw new TypeError('CallbackCredentialStore 需要 save(accountId, credential)');
    if (typeof h.load !== 'function') throw new TypeError('CallbackCredentialStore 需要 load(accountId)');
    if (h.remove !== undefined && typeof h.remove !== 'function') throw new TypeError('CallbackCredentialStore.remove 必须是函数');
    if (h.has !== undefined && typeof h.has !== 'function') throw new TypeError('CallbackCredentialStore.has 必须是函数');
    this._save = h.save;
    this._load = h.load;
    this._remove = h.remove;
    this._has = h.has;
    this._now = typeof h.now === 'function' ? h.now : () => Date.now();
    this._storeName = typeof h.storeName === 'string' && h.storeName ? h.storeName : 'callback';
  }

  save(accountId, credential) {
    const id = normalizeAccountId(accountId);
    this._save(id, cloneSecret(credential));
    return { present: true, kind: 'opaque', updatedAt: this._now(), store: this._storeName, accountId: id };
  }

  has(accountId) {
    const id = normalizeAccountId(accountId);
    if (this._has) return Boolean(this._has(id));
    try {
      const value = this._load(id);
      return value !== undefined && value !== null;
    } catch {
      return false;
    }
  }

  remove(accountId) {
    const id = normalizeAccountId(accountId);
    if (!this._remove) return false;
    return Boolean(this._remove(id));
  }

  describe(accountId) {
    const id = normalizeAccountId(accountId);
    if (!this.has(id)) return absentCredential(id, this._storeName);
    return { present: true, kind: 'opaque', updatedAt: null, store: this._storeName, accountId: id };
  }

  withCredential(accountId, fn) {
    const id = normalizeAccountId(accountId);
    if (typeof fn !== 'function') throw new TypeError('withCredential(accountId, fn) 需要回调函数');
    if (!this.has(id)) return { used: false };
    const secret = this._load(id);
    if (secret === undefined || secret === null) return { used: false };
    fn(cloneSecret(secret));
    return { used: true };
  }
}

export function createMemoryCredentialStore(options = {}) {
  return new MemoryCredentialStore(options);
}

export function createCallbackCredentialStore(handlers = {}) {
  return new CallbackCredentialStore(handlers);
}

function publicQrFromData(data) {
  if (!data || typeof data !== 'object') return null;
  const qrId = data.qrId ?? data.qr_id;
  const expiresAt = Number(data.expiresAt ?? data.expires_at);
  if (typeof qrId !== 'string' || !qrId) return null;
  if (!Object.prototype.hasOwnProperty.call(QR_STATUS_TO_STATE, data.status)) return null;
  if (!Number.isFinite(expiresAt)) return null;
  return { qrId, status: data.status, expiresAt };
}

/**
 * 单个账号的登录会话状态机。由 NativeQQBackend 订阅 driver 事件后喂给 handleDriverEvent。
 */
export class NativeQQSession {
  #listeners = new Set();
  #loginListeners = new Set();
  #expiryTimer = null;
  #clockCoherent = false;
  #setTimeoutFn = null;
  #clearTimeoutFn = null;

  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.accountId = normalizeAccountId(opts.accountId ?? 'default');
    const problem = validateProtocolDriver(opts.driver);
    if (problem) throw new TypeError(`${problem.error} ${problem.hint}`);
    this.driver = opts.driver;
    this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    this.credentials = opts.credentialStore ?? new MemoryCredentialStore({ now: this.now });
    this.state = 'idle';
    this.qr = null;
    this.self = null;
    this.lastError = null;
    // ── 规范登录状态机（契约 §1.3；与旧版 state 字段并行，旧值保持不变） ──
    this.loginState = 'idle';
    this.lifecycle = 'stopped';
    this.attempt = 0;
    this.lastAuthError = null;
    this.lastLoginEvent = null;
    this.pendingMismatch = null;
    /** 期望的 QQ 号（显式配置优先；否则用首次成功登录后绑定的 selfId）。 */
    const expectedRaw = opts.expectedSelfId ?? opts.selfIdHint ?? opts.expectedUserId ?? null;
    if (expectedRaw === null || expectedRaw === undefined) {
      this.expectedSelfId = null;
    } else {
      const expected = normalizeNativeId(expectedRaw);
      if (expected === null) {
        throw new TypeError('expectedSelfId 必须是合法的 QQ 号（正整数或最多 16 位纯数字字符串）');
      }
      this.expectedSelfId = String(expected);
    }
    this.boundSelfId = null;

    // 可注入定时器（fakes）；成对校验。默认使用全局 setTimeout/clearTimeout。
    const timerOpts = opts.timers && typeof opts.timers === 'object' ? opts.timers : null;
    const setTimeoutFn = timerOpts ? timerOpts.setTimeout : opts.setTimeout;
    const clearTimeoutFn = timerOpts ? timerOpts.clearTimeout : opts.clearTimeout;
    if (timerOpts) {
      if (typeof setTimeoutFn !== 'function' || typeof clearTimeoutFn !== 'function') {
        throw new TypeError('NativeQQSession timers 需要成对的 setTimeout(fn, ms) 与 clearTimeout(handle)');
      }
    } else if ((setTimeoutFn === undefined) !== (clearTimeoutFn === undefined)) {
      throw new TypeError('NativeQQSession 的 setTimeout 与 clearTimeout 必须成对注入');
    } else if (setTimeoutFn !== undefined && (typeof setTimeoutFn !== 'function' || typeof clearTimeoutFn !== 'function')) {
      throw new TypeError('NativeQQSession 的 setTimeout / clearTimeout 必须是函数');
    }
    const setFn = timerOpts ? (fn, ms) => timerOpts.setTimeout(fn, ms)
      : (setTimeoutFn ? (fn, ms) => setTimeoutFn(fn, ms) : (fn, ms) => setTimeout(fn, ms));
    const clearFn = timerOpts ? (handle) => timerOpts.clearTimeout(handle)
      : (clearTimeoutFn ? (handle) => clearTimeoutFn(handle) : (handle) => clearTimeout(handle));
    this.#setTimeoutFn = setFn;
    this.#clearTimeoutFn = clearFn;
  }

  /** 订阅状态快照变化（只含脱敏快照）。返回取消订阅函数。 */
  onChange(handler) {
    if (typeof handler !== 'function') throw new TypeError('onChange(handler) 需要函数');
    this.#listeners.add(handler);
    return () => { this.#listeners.delete(handler); };
  }

  /** 订阅规范登录态变化事件（x.surfcore.login_state）。返回取消订阅函数。 */
  onLoginState(handler) {
    if (typeof handler !== 'function') throw new TypeError('onLoginState(handler) 需要函数');
    this.#loginListeners.add(handler);
    return () => { this.#loginListeners.delete(handler); };
  }

  /** 当前脱敏快照；不含任何 token/refreshToken。 */
  getState() {
    const online = this.state === 'online';
    let credential;
    try {
      const d = this.credentials && typeof this.credentials.describe === 'function'
        ? this.credentials.describe(this.accountId)
        : null;
      credential = {
        present: d ? d.present === true : false,
        kind: d ? d.kind ?? null : null,
        updatedAt: d ? d.updatedAt ?? null : null,
        store: d ? d.store ?? 'unknown' : 'unknown',
      };
    } catch {
      credential = { present: false, kind: null, updatedAt: null, store: 'unknown' };
    }
    const showQr = this.qr && ['qr-ready', 'scanned', 'confirmed', 'rejected', 'expired'].includes(this.state);
    return {
      accountId: this.accountId,
      state: this.state,
      loginState: this.loginState,
      lifecycle: this.lifecycle,
      attempt: this.attempt,
      expectedSelfId: this.expectedSelfId,
      boundSelfId: this.boundSelfId,
      lastAuthError: this.lastAuthError
        ? { code: this.lastAuthError.code, error: this.lastAuthError.error, hint: this.lastAuthError.hint }
        : null,
      lastLoginEvent: this.lastLoginEvent ? { ...this.lastLoginEvent } : null,
      accountMismatch: this.pendingMismatch ? { ...this.pendingMismatch } : null,
      connected: online,
      loggedIn: online,
      selfId: online && this.self ? String(this.self.user_id) : null,
      nickname: online && this.self ? this.self.nickname : null,
      lastError: this.lastError
        ? { code: this.lastError.code, error: this.lastError.error, hint: this.lastError.hint }
        : null,
      qr: showQr ? { qrId: this.qr.qrId, status: this.qr.status, expiresAt: this.qr.expiresAt, attempt: this.attempt } : null,
      credential,
      updatedAt: this.now(),
    };
  }

  credentialStatus() {
    const d = this.credentials && typeof this.credentials.describe === 'function'
      ? this.credentials.describe(this.accountId)
      : null;
    return d
      ? { present: d.present === true, kind: d.kind ?? null, updatedAt: d.updatedAt ?? null, store: d.store ?? 'unknown', accountId: this.accountId }
      : absentCredential(this.accountId, 'unknown');
  }

  #notify(reason) {
    const snapshot = this.getState();
    for (const handler of [...this.#listeners]) {
      try {
        handler(snapshot, { reason });
      } catch {
        /* 订阅者异常不能回滚会话状态 */
      }
    }
  }

  #notifyLoginState(event) {
    for (const handler of [...this.#loginListeners]) {
      try {
        handler(event, this.getState());
      } catch {
        /* 登录态订阅者异常不能回滚会话状态 */
      }
    }
  }

  #clearExpiryTimer() {
    if (this.#expiryTimer !== null) {
      try { this.#clearTimeoutFn(this.#expiryTimer); } catch { /* 定时器清理失败不能阻断状态收敛 */ }
      this.#expiryTimer = null;
    }
  }

  /**
   * 按当前二维码重排过期定时器（先清后设，绝不残留旧码 timer）。
   * 只有驱动/会话时钟一致（expiresAt 晚于 Session.now()）时才武装；旧测试只注入
   * driverOptions.now 而 session 用真实时钟时，不抢跑过期，仍由驱动惰性过期负责。
   */
  #syncExpiryTimer() {
    this.#clearExpiryTimer();
    const active = ACTIVE_QR_STATES.includes(this.state) && this.qr && Number.isFinite(this.qr.expiresAt);
    if (!active) {
      this.#clockCoherent = false;
      return;
    }
    const remaining = this.qr.expiresAt - this.now();
    if (!(remaining > 0)) {
      this.#clockCoherent = false;
      return;
    }
    this.#clockCoherent = true;
    const qrId = this.qr.qrId;
    let handle;
    try {
      handle = this.#setTimeoutFn(() => {
        this.#expiryTimer = null;
        if (!this.qr || this.qr.qrId !== qrId || !ACTIVE_QR_STATES.includes(this.state)) return;
        if (this.now() < this.qr.expiresAt) { this.#syncExpiryTimer(); return; }
        this._applyQrStatus('expired', { qrId, expiresAt: this.qr.expiresAt });
      }, remaining);
    } catch {
      this.#clockCoherent = false;
      return;
    }
    this.#expiryTimer = handle ?? null;
    if (this.#expiryTimer && typeof this.#expiryTimer.unref === 'function') this.#expiryTimer.unref();
  }

  #qrIsPastDue() {
    return this.#clockCoherent && this.qr && Number.isFinite(this.qr.expiresAt) && this.now() >= this.qr.expiresAt;
  }

  /** 接受一个新二维码：换了 qrId 才递增 attempt，并重置旧尝试的错误与过期定时器。 */
  #acceptQr(qr) {
    const isNew = !this.qr || this.qr.qrId !== qr.qrId;
    this.qr = qr;
    if (isNew) {
      this.attempt += 1;
      this.self = null;
      this.lastError = null;
    }
    this.#syncExpiryTimer();
    return isNew;
  }

  /**
   * 唯一的状态写入点。默认严格校验迁移；force 只用于清理/兜底路径。
   * 同时维护规范 loginState / lastAuthError，并在 loginState 变化时发出
   * x.surfcore.login_state 事件（不包含二维码图像、token、refreshToken）。
   */
  _transition(to, patch = {}, reason = '', options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    const force = opts.force === true;
    const targetLogin = opts.loginState !== undefined ? opts.loginState : legacySessionStateToLoginState(to, 'failed');
    if (!AUTH_LOGIN_STATES.includes(targetLogin)) return false;
    const beforeLogin = this.loginState;
    const beforeQrId = this.qr ? this.qr.qrId : null;
    const applies = (key) => Object.prototype.hasOwnProperty.call(patch, key);
    if (this.state === to) {
      if (!force && beforeLogin !== targetLogin && !canAuthLoginTransition(beforeLogin, targetLogin)) return false;
      if (applies('qr')) this.qr = patch.qr ?? null;
      if (applies('self')) this.self = patch.self ?? null;
      if (applies('lastError')) this.lastError = patch.lastError ?? null;
    } else {
      if (!force && !canNativeSessionTransition(this.state, to)) return false;
      if (!force && !canAuthLoginTransition(beforeLogin, targetLogin)) return false;
      this.state = to;
      if (applies('qr')) this.qr = patch.qr ?? null;
      if (applies('self')) this.self = patch.self ?? null;
      if (applies('lastError')) this.lastError = patch.lastError ?? null;
      if (to === 'idle' || to === 'stopped') {
        this.self = null;
        this.lastError = null;
        if (to === 'stopped') this.qr = null;
      }
      if (to === 'failed') {
        this.self = null;
      }
    }
    // 规范错误跟着 legacy lastError 走；活动态/正常终态清空；显式 authError 优先
    // （取消后 legacy state 回到 idle，但规范登录态是 failed + QR_CANCELLED）。
    if (opts.authError !== undefined) {
      this.lastAuthError = opts.authError ? toAuthError(opts.authError, AUTH_ERROR_CODES.LOGIN_FAILED) : null;
    } else if (to === 'failed' || to === 'rejected' || to === 'expired') {
      this.lastAuthError = this.lastError ? toAuthError(this.lastError) : null;
    } else {
      this.lastAuthError = null;
    }
    this.loginState = targetLogin;
    this.#syncExpiryTimer();
    this.#notify(reason || `→${to}`);
    if (beforeLogin !== this.loginState) {
      const qrId = (this.qr && this.qr.qrId) || beforeQrId || null;
      const event = createLoginStateEvent({
        from: beforeLogin,
        to: this.loginState,
        qrId,
        reason: reason || `→${to}`,
        at: this.now(),
        accountId: this.accountId,
        attempt: this.attempt,
      });
      this.lastLoginEvent = event;
      this.#notifyLoginState(event);
    }
    return true;
  }

  /** 后端 start 成功后调用：把上一轮终态重置为 idle。 */
  markStarted() {
    this.lifecycle = 'running';
    if (this.state === 'idle' && !this.qr && !this.self && !this.lastError
      && this.loginState === 'idle' && !this.lastAuthError) return;
    this._transition('idle', { qr: null, self: null, lastError: null }, 'started', {
      force: true, loginState: 'idle', authError: null,
    });
  }

  /** 后端 stop 时调用：无条件收敛到 stopped，清空二维码/自身信息/错误。 */
  markStopped() {
    this.lifecycle = 'stopped';
    this.#clearExpiryTimer();
    this.qr = null;
    this.self = null;
    this.lastError = null;
    if (this.state === 'stopped' && this.loginState === 'logged-out' && !this.lastAuthError) return;
    this._transition('stopped', { qr: null, self: null, lastError: null }, 'stopped', {
      force: true, loginState: 'logged-out', authError: null,
    });
  }

  /** 后端/驱动级失败时调用：进入 failed 并保存结构化错误。 */
  fail(failure) {
    const f = sanitizeFailure(failure, {
      code: N.LOGIN_FAILED,
      error: 'Native QQ 会话失败',
      hint: '请重新调用 beginQrLogin() 获取二维码后重试。',
    });
    const wasOnline = this.state === 'online';
    this._transition('failed', { lastError: f, qr: null, self: null }, 'failed', {
      force: true,
      ...(wasOnline ? { loginState: 'logged-out' } : {}),
    });
    return f;
  }

  // ── 登录动作 ───────────────────────────────────────────────────────────

  /**
   * 获取登录二维码并进入 qr-ready。已有活动二维码时幂等返回当前状态；{refresh:true} 强制换新码。
   * 返回 {ok:true, data:脱敏快照} 或结构化失败。
   */
  async beginQrLogin(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    if (this.state === 'online') {
      return nativeFail(N.QR_STATE, 'Native QQ 当前已登录，无需重复扫码', '如需重新登录，请先调用 stop() 后再 start()。');
    }
    const active = ACTIVE_QR_STATES.includes(this.state);
    if (active && !opts.refresh) {
      if (this.qr && Number.isFinite(this.qr.expiresAt) && this.now() >= this.qr.expiresAt) {
        this._applyQrStatus('expired', { qrId: this.qr.qrId, expiresAt: this.qr.expiresAt });
        return nativeFail(N.QR_EXPIRED, 'QQ 登录二维码已过期', '请重新调用 beginQrLogin() 获取新的二维码并扫码。');
      }
      return { ok: true, data: this.getState() };
    }
    if (active && opts.refresh) {
      // 旧码作废：回到 idle；驱动后续到达的旧码事件会因 qrId 不匹配被忽略
      this._transition('idle', { qr: null, self: null, lastError: null }, 'qr-refresh');
    }

    const r = await callProtocolDriver(this.driver, DRIVER_METHODS.QR_CREATE, {});
    if (!r.ok) {
      const f = sanitizeFailure(r, {
        code: N.DRIVER_FAILED,
        error: '获取 Native 登录二维码失败',
        hint: '请检查 Native 协议驱动后重试。',
      });
      if (this.state === 'online') {
        this.lastError = f;
        this.#notify('qr-create-failed');
      } else {
        this._transition('failed', { qr: null, self: null, lastError: f }, 'qr-create-failed');
      }
      return f;
    }
    const qr = publicQrFromData(r.data);
    if (!qr) {
      return this.fail({
        code: N.PROTOCOL_VIOLATION,
        error: 'Native 协议驱动返回了无效的二维码数据',
        hint: '请检查 qr.create 的返回是否包含 {qrId,status,expiresAt}。',
      });
    }
    // 驱动在 request 期间可能已经发出 qr ready 事件并推进了会话；只有尚未同步时才在这里补齐
    if (!this.qr || this.qr.qrId !== qr.qrId) {
      this.#acceptQr(qr);
      this._transition('qr-ready', { qr, lastError: null, self: null }, 'qr-created', { force: true });
    }
    return { ok: true, data: this.getState() };
  }

  /** 轮询二维码状态（以驱动返回为准）。 */
  async pollQrLogin() {
    if (this.state === 'online') {
      return nativeFail(N.QR_STATE, 'Native QQ 当前已登录，没有可轮询的二维码', '登录成功后无需再轮询二维码。');
    }
    if (!LOGIN_FLOW_STATES.includes(this.state) || !this.qr) {
      return nativeFail(N.QR_STATE, '当前没有进行中的二维码登录', '请先调用 beginQrLogin() 获取二维码并扫码。');
    }
    const qrId = this.qr.qrId;
    const r = await callProtocolDriver(this.driver, DRIVER_METHODS.QR_POLL, { qrId });
    if (!r.ok) return r;
    const qr = publicQrFromData(r.data);
    if (!qr) {
      return nativeFail(N.PROTOCOL_VIOLATION, 'Native 协议驱动返回了无效的二维码状态', '请检查 qr.poll 的返回是否包含 {qrId,status,expiresAt}。');
    }
    if (qr.qrId !== qrId) {
      return nativeFail(N.PROTOCOL_VIOLATION, 'Native 协议驱动返回了不匹配的 qrId', '请检查驱动是否在二维码刷新后仍返回旧码。');
    }
    this._applyQrStatus(qr.status, qr);
    return { ok: true, data: this.getState() };
  }

  /** 取消当前二维码登录（幂等）。返回最新脱敏快照。 */
  async cancelQrLogin() {
    if (this.state === 'online') {
      return nativeFail(N.QR_STATE, '当前已登录，不能取消二维码登录', '如需退出登录，请调用 logout() 或后端 stop()。');
    }
    if (!ACTIVE_QR_STATES.includes(this.state)) return { ok: true, data: this.getState() };
    const r = await callProtocolDriver(this.driver, DRIVER_METHODS.QR_CANCEL, {});
    if (!r.ok) return r;
    const f = authFail(
      AUTH_ERROR_CODES.QR_CANCELLED,
      'QQ 扫码登录已取消',
      '如仍需登录，请重新调用 beginQrLogin() 获取新的二维码并扫码。',
    );
    // 兼容层：旧 state 回到 idle（旧行为）；规范登录态记为 failed + QR_CANCELLED。
    this._transition('idle', { qr: null, self: null, lastError: null }, 'qr-cancelled', {
      loginState: 'failed',
      authError: { code: f.code, error: f.error, hint: f.hint },
    });
    return { ok: true, data: this.getState() };
  }

  // ── 驱动事件入口 ────────────────────────────────────────────────────────

  /** 消费来自 ProtocolDriver 的事件；只处理 qr/login，消息事件由后端转发。返回是否改变了会话。 */
  handleDriverEvent(evt) {
    if (!evt || typeof evt !== 'object') return false;
    if (evt.type === 'qr') return this._handleQrEvent(evt);
    if (evt.type === 'login') {
      if (evt.status === 'success') return this._completeLogin(evt);
      if (evt.status === 'failed') return this._failLogin(evt);
    }
    return false;
  }

  _handleQrEvent(evt) {
    if (this.state === 'online' || this.state === 'stopped' || this.state === 'failed') return false;
    const qr = publicQrFromData(evt);
    if (!qr) return false;
    if (evt.status === 'ready') {
      // 只有 idle（start 后 / 刷新后回到 idle）或已经处于 qr-ready（驱动换新码）接受 ready；
      // 其它状态（scanned/confirmed/expired/rejected…）上的 ready 视为乱序/降级，忽略。
      if (this.state !== 'idle' && this.state !== 'qr-ready') return false;
      if (this.state === 'qr-ready' && this.qr && this.qr.qrId === qr.qrId) return false;
      this.#acceptQr(qr);
      this._transition('qr-ready', { qr, lastError: null, self: null }, 'qr-ready');
      return true;
    }
    if (!this.qr || this.qr.qrId !== qr.qrId) return false;
    return this._applyQrStatus(evt.status, qr);
  }

  /** 将二维码状态映射为会话状态（scanned/confirmed/rejected/expired）。 */
  _applyQrStatus(status, qrData) {
    let target = QR_STATUS_TO_STATE[status];
    let effectiveStatus = status;
    if (!target || target === 'qr-ready') return false;
    const qrId = qrData && qrData.qrId !== undefined ? qrData.qrId : this.qr?.qrId;
    if (!qrId || !this.qr || this.qr.qrId !== qrId) return false;
    const expiresAt = Number.isFinite(Number(qrData?.expiresAt)) ? Number(qrData.expiresAt) : this.qr.expiresAt;
    // 竞态：扫码/确认事件到达时二维码实际已过期 → 按过期处理，绝不进入 scanned/confirmed。
    // 只有计时器成功武装（#clockCoherent）时用 Session.now() 判过期，避免跨时钟误杀。
    if (target !== 'expired' && this.#qrIsPastDue()) {
      target = 'expired';
      effectiveStatus = 'expired';
    }
    const qr = { qrId, status: effectiveStatus, expiresAt };
    if (this.state === target) {
      this.qr = qr;
      this.#syncExpiryTimer();
      return true;
    }
    if (!canNativeSessionTransition(this.state, target)) return false;
    let lastError = null;
    if (target === 'rejected') {
      lastError = {
        code: N.LOGIN_REJECTED,
        error: 'QQ 扫码登录已被手机端拒绝',
        hint: '请在手机 QQ 上重新确认，或调用 beginQrLogin() 获取新的二维码。',
      };
    } else if (target === 'expired') {
      lastError = {
        code: N.QR_EXPIRED,
        error: 'QQ 登录二维码已过期',
        hint: '请重新调用 beginQrLogin() 获取新的二维码并扫码。',
      };
    }
    return this._transition(target, { qr, lastError }, `qr-${effectiveStatus}`);
  }

  /**
   * 登录成功事件：必须处于 confirmed（单次消费；提前到达/重复到达一律忽略）
   * → 校验用户信息 → 身份自检（不匹配则拒绝且不写凭据）→ 写凭据仓 → online。
   * 任何情况下都不把凭据写进会话字段/快照/事件。
   */
  _completeLogin(evt) {
    if (this.state !== 'confirmed' || !this.qr) return false;
    if (evt.qrId !== undefined && evt.qrId !== null && String(evt.qrId) !== this.qr.qrId) return false;
    // 竞态：确认后、登录成功事件到达前已过 TTL → 过期收口，不写凭据、不上线。
    if (this.#qrIsPastDue()) {
      this._applyQrStatus('expired', { qrId: this.qr.qrId, expiresAt: this.qr.expiresAt });
      return false;
    }
    const userRaw = evt.user && typeof evt.user === 'object' ? evt.user : {};
    const uid = normalizeNativeId(userRaw.user_id ?? evt.user_id ?? evt.self_id ?? evt.selfId);
    if (uid === null) {
      this.fail({
        code: N.PROTOCOL_VIOLATION,
        error: '登录成功事件缺少合法的 user.user_id',
        hint: '请检查协议驱动的 login success 事件是否包含 user:{user_id,nickname}。',
      });
      return false;
    }
    const nickname = typeof userRaw.nickname === 'string'
      ? userRaw.nickname
      : (typeof evt.nickname === 'string' ? evt.nickname : '');

    // 身份自检必须在写凭据之前：ACCOUNT_MISMATCH 不允许覆盖本地凭据。
    const expectation = identityExpectation({
      expectedSelfId: this.expectedSelfId,
      boundSelfId: this.boundSelfId,
      actualSelfId: uid,
    });
    if (!expectation.ok) {
      const expected = expectation.expectedSelfId;
      const actual = expectation.actualSelfId;
      this.pendingMismatch = {
        expectedSelfId: expected,
        actualSelfId: actual,
        nickname,
        at: this.now(),
        attempt: this.attempt,
        qrId: this.qr.qrId,
      };
      const f = authFail(
        AUTH_ERROR_CODES.ACCOUNT_MISMATCH,
        `扫码登录的 QQ 账号 ${actual} 与当前会话绑定的账号 ${expected} 不一致`,
        `已拒绝本次登录且未改动本地凭据。如确认要切换到账号 ${actual}，请先调用 confirmAccountSwitch()，再重新 start() 并扫码登录；否则请在手机 QQ 上使用原账号 ${expected} 扫码。`,
      );
      this._transition('failed', { lastError: f, qr: null, self: null }, 'account-mismatch');
      return true;
    }

    if (evt.credential !== undefined && evt.credential !== null) {
      try {
        this.credentials.save(this.accountId, evt.credential);
      } catch {
        this.fail({
          code: N.PROTOCOL_VIOLATION,
          error: '登录凭据无法写入凭据仓',
          hint: '请检查凭据仓实现；凭据必须是可克隆的纯数据对象。',
        });
        return false;
      }
    }
    this.boundSelfId = expectation.actualSelfId;
    this.pendingMismatch = null;
    this.self = { user_id: uid, nickname };
    return this._transition('online', { self: this.self, qr: null, lastError: null }, 'login-success');
  }

  _failLogin(evt) {
    if (!['qr-ready', 'scanned', 'confirmed', 'online', 'failed'].includes(this.state)) return false;
    const wasOnline = this.state === 'online';
    const f = sanitizeFailure(
      { code: evt.code, error: evt.error, hint: evt.hint },
      wasOnline
        ? { code: N.DISCONNECTED, error: 'Native QQ 连接已断开', hint: '请重新调用 beginQrLogin() 完成扫码登录。' }
        : { code: N.LOGIN_FAILED, error: 'Native QQ 登录失败', hint: '请重新调用 beginQrLogin() 获取二维码后重试。' },
    );
    this._transition(
      'failed',
      { lastError: f, qr: null, self: null },
      wasOnline ? 'disconnected' : 'login-failed',
      wasOnline ? { loginState: 'logged-out' } : {},
    );
    return true;
  }

  // ── 账号隔离 / 退出登录 ────────────────────────────────────────────────

  /**
   * 用户在 ACCOUNT_MISMATCH 后显式确认切换到扫码的账号。
   * 只更新期望账号并清掉待确认记录；不会自动上线，需重新 start() + 扫码。
   */
  confirmAccountSwitch() {
    if (!this.pendingMismatch) {
      return authFail(
        AUTH_ERROR_CODES.LOGIN_REQUIRED,
        '当前没有待确认的账号切换',
        '请先完成一次扫码登录并通过身份自检；若提示 ACCOUNT_MISMATCH 再调用 confirmAccountSwitch()。',
      );
    }
    this.expectedSelfId = this.pendingMismatch.actualSelfId;
    this.pendingMismatch = null;
    this.#notify('account-switch-confirmed');
    return { ok: true, data: this.getState() };
  }

  /**
   * 主动注销本地登录：清掉自己保存的凭据 + 二维码/定时器/自身信息，进入规范 logged-out。
   * 不触碰驱动内部状态：如需重新扫码，请由调用方 stop() → start() 后 beginQrLogin()。
   */
  async logout() {
    try {
      if (this.credentials && typeof this.credentials.remove === 'function') {
        this.credentials.remove(this.accountId);
      }
    } catch {
      return authFail(
        AUTH_ERROR_CODES.AUTH_FAILED,
        '清除本地 QQ 登录凭据失败',
        '请检查凭据仓后重试；若仍失败，请重启后端再退出登录。',
      );
    }
    this.#clearExpiryTimer();
    this.qr = null;
    this.self = null;
    this.lastError = null;
    this.pendingMismatch = null;
    this.boundSelfId = null;
    this._transition('idle', { qr: null, self: null, lastError: null }, 'logout', {
      force: true,
      loginState: 'logged-out',
      authError: null,
    });
    return { ok: true, data: this.getState() };
  }

  /** 释放定时器与订阅者（后端 dispose 时可调用；不改变当前登录快照）。 */
  dispose() {
    this.#clearExpiryTimer();
    this.#clockCoherent = false;
    this.#listeners.clear();
    this.#loginListeners.clear();
    return true;
  }
}

/**
 * 多账号隔离基础：每个 accountId 拥有独立的 NativeQQSession + ProtocolDriver，
 * 默认各自一个内存凭据仓（也可注入共享仓；共享仓按 accountId 分 key）。
 * 注意：manager 本身不接线驱动事件；NativeQQBackend 在构造时会把 session.driver 的事件接到会话。
 */
export class NativeQQSessionManager {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    const createDriver = opts.createDriver ?? opts.driverFactory;
    if (typeof createDriver !== 'function') {
      throw new TypeError('NativeQQSessionManager 需要 createDriver(accountId) 或 driverFactory(accountId)');
    }
    if (opts.credentialStore !== undefined && (!opts.credentialStore || typeof opts.credentialStore.describe !== 'function')) {
      throw new TypeError('credentialStore 必须实现 describe(accountId) 等凭据仓方法');
    }
    this._createDriver = createDriver;
    this._credentialStore = opts.credentialStore ?? null;
    this._createCredentialStore = typeof opts.createCredentialStore === 'function'
      ? opts.createCredentialStore
      : () => new MemoryCredentialStore();
    this._entries = new Map();
  }

  /** 取得（不存在则创建）指定账号的 NativeQQSession。 */
  ensureSession(accountId) {
    const id = normalizeAccountId(accountId);
    const existing = this._entries.get(id);
    if (existing) return existing.session;
    const driver = this._createDriver(id);
    const problem = validateProtocolDriver(driver);
    if (problem) throw new TypeError(`账号 ${id} 的 ProtocolDriver 无效：${problem.error}`);
    const credentialStore = this._credentialStore ?? this._createCredentialStore(id);
    const session = new NativeQQSession({ accountId: id, driver, credentialStore });
    this._entries.set(id, { session, driver });
    return session;
  }

  getSession(accountId) {
    let id;
    try { id = normalizeAccountId(accountId); } catch { return null; }
    return this._entries.get(id)?.session ?? null;
  }

  /** 取得该账号的驱动（仅测试/门面接线用；真实协议驱动不应外泄）。 */
  getDriver(accountId) {
    let id;
    try { id = normalizeAccountId(accountId); } catch { return null; }
    return this._entries.get(id)?.driver ?? null;
  }

  listAccounts() {
    return [...this._entries.keys()];
  }

  removeSession(accountId) {
    let id;
    try { id = normalizeAccountId(accountId); } catch { return false; }
    return this._entries.delete(id);
  }

  get size() {
    return this._entries.size;
  }
}
