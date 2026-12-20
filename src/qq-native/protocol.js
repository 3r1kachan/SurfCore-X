/**
 * Native QQ 后端 —— 可替换的 ProtocolDriver 接口 + 纯离线 MockNativeProtocolDriver。
 *
 * 这一层不实现任何真实 QQ 协议/网络登录：
 *  - ProtocolDriver 是后续自研协议核心要实现的窄接口；
 *  - MockNativeProtocolDriver 只做内存状态机与事件模拟，供会话层/后端层/门面层测试使用。
 *
 * Driver 契约（全部异步，除 status/onEvent 外）：
 *   start() → {ok:true,data:driverStatus}
 *   stop()  → {ok:true,data:driverStatus}
 *   status() → { accountId, started, online, state, qr:{qrId,status,expiresAt}|null, latencyMs }
 *   onEvent(handler) → unsubscribe()
 *   request(method, params) → {ok:true,data} | {ok:false,code,error,hint}
 *
 * Driver 事件（只通过 onEvent 发出，绝不进入 OneBot 事件总线）：
 *   { type:'qr', status:'ready'|'scanned'|'confirmed'|'rejected'|'expired', qrId, expiresAt }
 *   { type:'login', status:'success', user:{user_id,nickname}, credential:{kind,token,refreshToken} }
 *   { type:'login', status:'failed', code,error,hint }
 *   { type:'message.private', message_id,user_id,nickname,text,time }
 *   { type:'message.group', message_id,group_id,user_id,nickname,card,role,text,time }
 * 其中 credential 只允许会话层写入凭据仓，后端/门面/事件总线不得转发。
 */
import { NATIVE_CODES as N, nativeFail, sanitizeFailure } from './capabilities.js';

export const PROTOCOL_DRIVER_METHODS = Object.freeze(['start', 'stop', 'status', 'onEvent', 'request']);

export const DRIVER_METHODS = Object.freeze({
  QR_CREATE: 'qr.create',
  QR_POLL: 'qr.poll',
  QR_CANCEL: 'qr.cancel',
  FRIEND_LIST: 'friend.list',
  GROUP_LIST: 'group.list',
  GROUP_GET: 'group.get',
  GROUP_MEMBERS: 'group.members',
  SEND_PRIVATE: 'message.sendPrivate',
  SEND_GROUP: 'message.sendGroup',
});

export const DRIVER_METHOD_NAMES = Object.freeze(Object.values(DRIVER_METHODS));

const DRIVER_STATUSES = Object.freeze(['stopped', 'idle', 'ready', 'scanned', 'confirmed', 'rejected', 'expired', 'online']);
const QR_STATUSES = Object.freeze(['ready', 'scanned', 'confirmed', 'rejected', 'expired']);
const ACTIVE_QR_STATUSES = Object.freeze(['ready', 'scanned', 'confirmed']);

/** 把 QQ 号/群号收敛成安全的正整数；非法返回 null。 */
export function normalizeNativeId(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d{1,16}$/.test(trimmed)) return null;
    const num = Number(trimmed);
    return Number.isSafeInteger(num) && num > 0 ? num : null;
  }
  return null;
}

/** 检查一个对象是否具备 ProtocolDriver 的最小方法集；返回结构化失败或 null。 */
export function validateProtocolDriver(driver) {
  const missing = PROTOCOL_DRIVER_METHODS.filter((name) => typeof driver?.[name] !== 'function');
  if (missing.length) {
    return nativeFail(
      N.PROTOCOL_VIOLATION,
      `ProtocolDriver 缺少必需方法：${missing.join(', ')}`,
      '请实现 start/stop/status/onEvent/request 五个方法（可参考 MockNativeProtocolDriver）后再交给 NativeQQBackend。',
    );
  }
  return null;
}

export function assertProtocolDriver(driver) {
  const problem = validateProtocolDriver(driver);
  if (problem) throw new TypeError(`${problem.error} ${problem.hint}`);
  return driver;
}

export function isProtocolDriver(driver) {
  return validateProtocolDriver(driver) === null;
}

/**
 * 统一调用 driver.request：任何异常/非结构化返回都会收敛成四字段失败对象，绝不向外抛。
 */
export async function callProtocolDriver(driver, method, params = {}) {
  if (!driver || typeof driver.request !== 'function') {
    return nativeFail(
      N.PROTOCOL_VIOLATION,
      'ProtocolDriver 无效：缺少 request 方法',
      '请传入实现了 ProtocolDriver 接口的驱动（离线开发可用 MockNativeProtocolDriver）。',
    );
  }
  try {
    const result = await driver.request(method, params ?? {});
    if (!result || typeof result !== 'object') {
      return nativeFail(
        N.INVALID_RESPONSE,
        `Native 协议驱动对 ${method} 返回了空结果`,
        '请检查 ProtocolDriver.request() 是否返回 {ok:true,data} 或 {ok:false,code,error,hint}。',
      );
    }
    if (result.ok === true) return { ok: true, data: result.data };
    return sanitizeFailure(result, {
      code: N.DRIVER_FAILED,
      error: `Native 协议驱动调用 ${method} 失败`,
      hint: '请检查 Native 协议驱动状态后重试。',
    });
  } catch (err) {
    const reason = err && typeof err.message === 'string' ? err.message.slice(0, 300) : 'unknown error';
    return sanitizeFailure(
      { code: err && err.code, error: `Native 协议驱动调用 ${method} 抛出异常：${reason}` },
      {
        code: N.DRIVER_FAILED,
        error: `Native 协议驱动调用 ${method} 抛出异常`,
        hint: '请检查 Native 协议驱动的实现或日志后重试。',
      },
    );
  }
}

function clonePlain(value) {
  if (value === null || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value));
}

/**
 * 纯离线 Mock 驱动。没有任何网络、没有真实 QQ 协议、没有外部依赖。
 * 所有时间都可注入（options.now），便于测试二维码 TTL/懒过期。
 */
export class MockNativeProtocolDriver {
  #listeners = new Set();
  #failures = new Map();
  #sent = [];

  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.accountId = typeof opts.accountId === 'string' && opts.accountId.trim() ? opts.accountId.trim() : 'default';
    this.self = Object.freeze({
      user_id: normalizeNativeId(opts.selfId ?? 10001) ?? 10001,
      nickname: typeof opts.nickname === 'string' && opts.nickname ? opts.nickname : 'NativeMock',
    });
    this.qrTtlMs = Number.isFinite(opts.qrTtlMs) && opts.qrTtlMs > 0 ? opts.qrTtlMs : 60_000;
    this.latencyMs = Number.isFinite(opts.latencyMs) && opts.latencyMs > 0 ? opts.latencyMs : 0;
    this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    this.autoLogin = opts.autoLogin === true;
    this._secretPrefix = typeof opts.secretPrefix === 'string' && opts.secretPrefix ? opts.secretPrefix : 'mock-secret';
    this._started = false;
    this._loggedIn = false;
    this._qr = null;
    this._qrSeq = 0;
    this._messageSeq = 1000;
    this._credSeq = 0;
    this._pendingLoginTimer = null;
    this.startCount = 0;
    this.stopCount = 0;

    this.friends = (Array.isArray(opts.friends) ? opts.friends : [
      { user_id: 30001, nickname: 'Native 好友', remark: '' },
      { user_id: 30002, nickname: 'Native 好友二号', remark: '' },
    ]).map((f) => ({ ...f }));
    this.groups = (Array.isArray(opts.groups) ? opts.groups : [
      { group_id: 20001, group_name: 'Native 测试群', member_count: 2, max_member_count: 200 },
    ]).map((g) => ({ ...g }));
    this.groupMembers = new Map();
    for (const group of this.groups) {
      const gid = normalizeNativeId(group.group_id);
      if (gid === null) continue;
      const explicit = opts.groupMembers && Array.isArray(opts.groupMembers[gid]) ? opts.groupMembers[gid] : null;
      this.groupMembers.set(gid, (explicit ?? [
        { user_id: this.self.user_id, nickname: this.self.nickname, card: '', role: 'member' },
        ...this.friends.map((f) => ({ user_id: f.user_id, nickname: f.nickname, card: '', role: 'member' })),
      ]).map((m) => ({ ...m })));
    }
  }

  // ── ProtocolDriver 接口 ────────────────────────────────────────────────

  onEvent(handler) {
    if (typeof handler !== 'function') throw new TypeError('onEvent(handler) 需要一个函数');
    this.#listeners.add(handler);
    return () => { this.#listeners.delete(handler); };
  }

  #emit(event) {
    let delivered = 0;
    for (const handler of [...this.#listeners]) {
      try {
        handler(event);
        delivered += 1;
      } catch {
        /* 单个监听器抛错不应破坏驱动/其他监听器；这是事件边界，不静默业务错误 */
      }
    }
    return delivered;
  }

  async start() {
    const injected = this.#consumeFailure('start');
    if (injected) return injected;
    if (this._started) return this.#ok(this.status());
    this._started = true;
    this._loggedIn = false;
    this._qr = null;
    this.startCount += 1;
    return this.#ok(this.status());
  }

  async stop() {
    const injected = this.#consumeFailure('stop');
    if (injected) return injected;
    if (this._pendingLoginTimer) {
      clearTimeout(this._pendingLoginTimer);
      this._pendingLoginTimer = null;
    }
    if (!this._started) return this.#ok(this.status());
    this._started = false;
    this._loggedIn = false;
    this._qr = null;
    this.stopCount += 1;
    return this.#ok(this.status());
  }

  status() {
    const qr = this.#publicQr();
    let state;
    if (!this._started) state = 'stopped';
    else if (this._loggedIn) state = 'online';
    else if (this._qr) state = this._qr.status;
    else state = 'idle';
    return {
      accountId: this.accountId,
      started: this._started,
      online: this._started && this._loggedIn,
      state,
      qr,
      latencyMs: this.latencyMs,
      autoLogin: this.autoLogin,
    };
  }

  async request(method, params = {}) {
    await this.#wait();
    const injected = this.#consumeFailure(method);
    if (injected) return injected;
    if (!this._started) {
      return nativeFail(
        N.NOT_STARTED,
        `Mock Native 协议驱动尚未启动，无法调用 ${method}`,
        '请先调用 driver.start()（或通过 NativeQQBackend.start()）后再请求。',
      );
    }
    const p = params && typeof params === 'object' ? params : {};
    switch (method) {
      case DRIVER_METHODS.QR_CREATE: return this.#qrCreate();
      case DRIVER_METHODS.QR_POLL: return this.#qrPoll(p);
      case DRIVER_METHODS.QR_CANCEL: return this.#qrCancel();
      case DRIVER_METHODS.FRIEND_LIST: {
        if (!this._loggedIn) return this.#loginRequired();
        return this.#ok({ friends: this.friends.map((f) => ({ ...f })) });
      }
      case DRIVER_METHODS.GROUP_LIST: {
        if (!this._loggedIn) return this.#loginRequired();
        return this.#ok({ groups: this.groups.map((g) => ({ ...g })) });
      }
      case DRIVER_METHODS.GROUP_GET: {
        if (!this._loggedIn) return this.#loginRequired();
        const gid = normalizeNativeId(p.group_id);
        if (gid === null) return this.#invalidId('group_id');
        const group = this.groups.find((g) => normalizeNativeId(g.group_id) === gid);
        if (!group) return this.#groupNotFound(gid);
        return this.#ok({ group: { ...group } });
      }
      case DRIVER_METHODS.GROUP_MEMBERS: {
        if (!this._loggedIn) return this.#loginRequired();
        const gid = normalizeNativeId(p.group_id);
        if (gid === null) return this.#invalidId('group_id');
        const group = this.groups.find((g) => normalizeNativeId(g.group_id) === gid);
        if (!group) return this.#groupNotFound(gid);
        return this.#ok({ members: (this.groupMembers.get(gid) ?? []).map((m) => ({ ...m })) });
      }
      case DRIVER_METHODS.SEND_PRIVATE: return this.#sendPrivate(p);
      case DRIVER_METHODS.SEND_GROUP: return this.#sendGroup(p);
      default:
        return nativeFail(
          N.NOT_IMPLEMENTED,
          `Mock Native 协议驱动未实现方法：${String(method)}`,
          `请使用 ProtocolDriver 契约声明的方法（${DRIVER_METHOD_NAMES.join(' / ')}）。`,
        );
    }
  }

  // ── 测试/调试辅助（不属于真实协议） ─────────────────────────────────────

  /** 注入失败：method 匹配时按 times 次数返回结构化失败（先于正常逻辑，晚于延迟模拟）。 */
  injectFailure(method, spec = {}) {
    if (typeof method !== 'string' || !method.trim()) throw new TypeError('injectFailure(method, spec) 需要非空 method');
    const s = spec && typeof spec === 'object' ? spec : {};
    let times = s.times === undefined ? 1 : s.times;
    if (times !== Infinity && (!Number.isInteger(times) || times < 1)) {
      throw new TypeError('injectFailure 的 times 必须是 >=1 的整数或 Infinity');
    }
    const code = typeof s.code === 'string' && /^QQ_[A-Z0-9_]+$/.test(s.code) ? s.code : N.DRIVER_FAILED;
    const failure = nativeFail(
      code,
      s.error ?? `Mock 注入失败：${method}`,
      s.hint ?? '这是 Mock 驱动注入的失败，请清除失败注入或稍后重试。',
    );
    const queue = this.#failures.get(method) ?? [];
    queue.push({ remaining: times, failure });
    this.#failures.set(method, queue);
    return this;
  }

  clearFailures() {
    this.#failures.clear();
    return this;
  }

  setLatency(ms) {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('setLatency(ms) 需要 >=0 的有限毫秒数');
    this.latencyMs = ms;
    return this;
  }

  /** 已发出的消息记录（只含纯文本与目标 id，不含任何凭据）。 */
  getSent() {
    return this.#sent.map((r) => ({ ...r }));
  }

  /** 标记已扫码（ready → scanned）。 */
  simulateScan() {
    const problem = this.#precondition('scan', ['ready'], '请先获取有效二维码（beginQrLogin / qr.create），再模拟扫码。');
    if (problem) return problem;
    this._qr.status = 'scanned';
    return this.#emitQrAndOk();
  }

  /** 标记手机端确认（scanned → confirmed）。autoLogin=true 或 opts.login=true 时异步完成登录。 */
  simulateConfirm(opts = {}) {
    const problem = this.#precondition('confirm', ['scanned'], '请先调用 simulateScan()（或让二维码进入 scanned 状态）后再确认。');
    if (problem) return problem;
    this._qr.status = 'confirmed';
    const result = this.#emitQrAndOk();
    const o = opts && typeof opts === 'object' ? opts : {};
    if (o.login === true || (o.login === undefined && this.autoLogin)) this.#scheduleAutoLogin();
    return result;
  }

  /** 模拟手机端拒绝（ready/scanned → rejected）。 */
  simulateReject() {
    const problem = this.#precondition('reject', ['ready', 'scanned'], '当前二维码状态不能模拟拒绝；请先获取有效二维码。');
    if (problem) return problem;
    this._qr.status = 'rejected';
    return this.#emitQrAndOk();
  }

  /** 模拟二维码过期（ready/scanned/confirmed → expired）。 */
  simulateExpire() {
    const problem = this.#precondition('expire', ['ready', 'scanned', 'confirmed'], '当前二维码状态不能模拟过期；请先获取有效二维码。');
    if (problem) return problem;
    this._qr.status = 'expired';
    return this.#emitQrAndOk();
  }

  /** 确认后登录成功（confirmed → online）。凭据只写入 login success 事件，返回值不含凭据。 */
  simulateLoginSuccess() {
    if (!this._started) {
      return nativeFail(N.NOT_STARTED, 'Mock Native 协议驱动尚未启动，无法完成登录', '请先调用 start() 后再模拟登录成功。');
    }
    if (this._loggedIn) return this.#ok({ user: { ...this.self } });
    if (!this._qr || this._qr.status !== 'confirmed') {
      return nativeFail(
        N.QR_STATE,
        `二维码当前状态为 ${this._qr ? this._qr.status : '无'}，尚未确认，不能完成登录`,
        '请先调用 simulateScan()、simulateConfirm()（或轮询到 confirmed）后再调用 simulateLoginSuccess()。',
      );
    }
    this._credSeq += 1;
    const token = `${this._secretPrefix}-${this.accountId}-${this._credSeq}`;
    const credential = Object.freeze({
      kind: 'mock-token',
      token,
      refreshToken: `${token}-refresh`,
    });
    this._qr = null;
    this._loggedIn = true;
    this.#emit({
      type: 'login',
      status: 'success',
      accountId: this.accountId,
      user: { user_id: this.self.user_id, nickname: this.self.nickname },
      credential,
    });
    return this.#ok({ user: { ...this.self } });
  }

  /** confirmed/scanned 后登录失败（→ failed）。 */
  simulateLoginFailure(input = {}) {
    if (!this._started) {
      return nativeFail(N.NOT_STARTED, 'Mock Native 协议驱动尚未启动，无法模拟登录失败', '请先调用 start() 后再模拟登录失败。');
    }
    if (this._loggedIn) return this.simulateKick(input);
    if (!this._qr || !['confirmed', 'scanned'].includes(this._qr.status)) {
      return nativeFail(
        N.QR_STATE,
        `二维码当前状态为 ${this._qr ? this._qr.status : '无'}，不能模拟登录失败`,
        '请先扫码并确认（simulateScan → simulateConfirm）后再注入登录失败。',
      );
    }
    const failure = sanitizeFailure(
      { code: input.code ?? N.LOGIN_FAILED, error: input.error, hint: input.hint },
      { code: N.LOGIN_FAILED, error: 'Mock 登录失败', hint: '请重新调用 beginQrLogin() 获取二维码后重试。' },
    );
    this._qr = null;
    this._loggedIn = false;
    this.#emit({
      type: 'login',
      status: 'failed',
      accountId: this.accountId,
      code: failure.code,
      error: failure.error,
      hint: failure.hint,
    });
    return this.#ok({ status: 'failed', code: failure.code, error: failure.error, hint: failure.hint });
  }

  /** 在线后被踢下线（online → failed）。 */
  simulateKick(input = {}) {
    if (!this._started) {
      return nativeFail(N.NOT_STARTED, 'Mock Native 协议驱动尚未启动，无法模拟踢下线', '请先调用 start() 并完成登录后再模拟。');
    }
    if (!this._loggedIn) {
      return nativeFail(N.LOGIN_REQUIRED, 'Mock Native 当前未登录，无法模拟踢下线', '请先完成扫码登录。');
    }
    const failure = sanitizeFailure(
      { code: input.code ?? N.DISCONNECTED, error: input.error, hint: input.hint },
      { code: N.DISCONNECTED, error: 'Mock 账号已被踢下线', hint: '请重新调用 beginQrLogin() 完成扫码登录。' },
    );
    this._loggedIn = false;
    this._qr = null;
    this.#emit({
      type: 'login',
      status: 'failed',
      accountId: this.accountId,
      code: failure.code,
      error: failure.error,
      hint: failure.hint,
    });
    return this.#ok({ status: 'kicked', code: failure.code, error: failure.error, hint: failure.hint });
  }

  /** 模拟一条私聊入站消息（必须已启动且在线）。 */
  simulatePrivateMessage(input = {}) {
    if (!this._started) return nativeFail(N.NOT_STARTED, 'Mock 驱动尚未启动，无法投递私聊消息', '请先调用 start()。');
    if (!this._loggedIn) return nativeFail(N.LOGIN_REQUIRED, 'Mock 驱动尚未登录，无法投递私聊消息', '请先完成扫码登录。');
    const uid = normalizeNativeId(input.user_id);
    if (uid === null) return nativeFail(N.INVALID_ARGUMENT, '模拟私聊消息需要合法的数字 user_id', '请传入正整数 user_id（例如 30001）。');
    if (typeof input.text !== 'string' || !input.text.trim()) {
      return nativeFail(N.INVALID_ARGUMENT, '模拟私聊消息需要非空文本 text', '请传入非空字符串 text。');
    }
    const friend = this.friends.find((f) => normalizeNativeId(f.user_id) === uid);
    const messageId = Number.isFinite(input.message_id) ? input.message_id : ++this._messageSeq;
    const evt = {
      type: 'message.private',
      accountId: this.accountId,
      message_id: messageId,
      user_id: uid,
      nickname: typeof input.nickname === 'string' ? input.nickname : (friend?.nickname ?? ''),
      text: input.text,
      time: Number.isFinite(input.time) ? input.time : Math.floor(this.now() / 1000),
    };
    this.#emit(evt);
    return this.#ok({ message_id: messageId });
  }

  /** 模拟一条群消息入站消息（群需存在于 Mock 群列表）。 */
  simulateGroupMessage(input = {}) {
    if (!this._started) return nativeFail(N.NOT_STARTED, 'Mock 驱动尚未启动，无法投递群消息', '请先调用 start()。');
    if (!this._loggedIn) return nativeFail(N.LOGIN_REQUIRED, 'Mock 驱动尚未登录，无法投递群消息', '请先完成扫码登录。');
    const gid = normalizeNativeId(input.group_id);
    if (gid === null) return nativeFail(N.INVALID_ARGUMENT, '模拟群消息需要合法的数字 group_id', '请传入正整数 group_id（例如 20001）。');
    if (!this.groups.some((g) => normalizeNativeId(g.group_id) === gid)) return this.#groupNotFound(gid);
    const uid = normalizeNativeId(input.user_id);
    if (uid === null) return nativeFail(N.INVALID_ARGUMENT, '模拟群消息需要合法的数字 user_id', '请传入正整数 user_id（例如 30001）。');
    if (typeof input.text !== 'string' || !input.text.trim()) {
      return nativeFail(N.INVALID_ARGUMENT, '模拟群消息需要非空文本 text', '请传入非空字符串 text。');
    }
    const member = (this.groupMembers.get(gid) ?? []).find((m) => normalizeNativeId(m.user_id) === uid);
    const messageId = Number.isFinite(input.message_id) ? input.message_id : ++this._messageSeq;
    const evt = {
      type: 'message.group',
      accountId: this.accountId,
      message_id: messageId,
      group_id: gid,
      user_id: uid,
      nickname: typeof input.nickname === 'string' ? input.nickname : (member?.nickname ?? ''),
      card: typeof input.card === 'string' ? input.card : (member?.card ?? ''),
      role: typeof input.role === 'string' ? input.role : (member?.role ?? 'member'),
      text: input.text,
      time: Number.isFinite(input.time) ? input.time : Math.floor(this.now() / 1000),
    };
    this.#emit(evt);
    return this.#ok({ message_id: messageId });
  }

  // ── 内部实现 ────────────────────────────────────────────────────────────

  #ok(data) { return { ok: true, data }; }

  #invalidId(field) {
    return nativeFail(N.INVALID_ARGUMENT, `Native 驱动参数 ${field} 非法`, `请传入正整数的 ${field}（数字或纯数字字符串）。`);
  }

  #groupNotFound(gid) {
    return nativeFail(
      N.GROUP_NOT_FOUND,
      `Mock 数据中不存在群 ${String(gid)}`,
      '请检查 group_id，或在 driverOptions.groups 中配置该测试群后重试。',
    );
  }

  #loginRequired() {
    return nativeFail(
      N.LOGIN_REQUIRED,
      'Mock Native 账号尚未登录',
      '请先完成扫码登录（beginQrLogin → simulateScan → simulateConfirm → simulateLoginSuccess）后再重试。',
    );
  }

  #publicQr() {
    if (this._loggedIn || !this._qr) return null;
    return { qrId: this._qr.qrId, status: this._qr.status, expiresAt: this._qr.expiresAt };
  }

  #emitQrAndOk() {
    const qr = this.#publicQr();
    if (qr) {
      this.#emit({ type: 'qr', accountId: this.accountId, qrId: qr.qrId, status: qr.status, expiresAt: qr.expiresAt });
    }
    return this.#ok(qr);
  }

  #expireIfNeeded() {
    if (!this._qr) return false;
    if (!ACTIVE_QR_STATUSES.includes(this._qr.status)) return false;
    if (this.now() < this._qr.expiresAt) return false;
    this._qr.status = 'expired';
    this.#emit({
      type: 'qr',
      accountId: this.accountId,
      qrId: this._qr.qrId,
      status: 'expired',
      expiresAt: this._qr.expiresAt,
    });
    return true;
  }

  #precondition(action, expected, hint) {
    if (!this._started) {
      return nativeFail(N.NOT_STARTED, `Mock Native 协议驱动尚未启动，无法执行 ${action}`, '请先调用 start()（或通过 NativeQQBackend.start()）后再模拟事件。');
    }
    this.#expireIfNeeded();
    if (!this._qr) {
      return nativeFail(N.QR_STATE, `当前没有进行中的二维码，无法执行 ${action}`, hint);
    }
    if (this._qr.status === 'expired') {
      return nativeFail(N.QR_EXPIRED, 'Mock 二维码已过期，无法继续当前操作', '请重新调用 beginQrLogin() / qr.create 获取新的二维码。');
    }
    if (!expected.includes(this._qr.status)) {
      return nativeFail(
        N.QR_STATE,
        `二维码当前状态为 ${this._qr.status}，不能执行 ${action}`,
        hint,
      );
    }
    return null;
  }

  #scheduleAutoLogin() {
    if (this._pendingLoginTimer) return;
    this._pendingLoginTimer = setTimeout(() => {
      this._pendingLoginTimer = null;
      if (this._started && this._qr && this._qr.status === 'confirmed' && !this._loggedIn) {
        this.simulateLoginSuccess();
      }
    }, 0);
    if (typeof this._pendingLoginTimer.unref === 'function') this._pendingLoginTimer.unref();
  }

  #qrCreate() {
    if (this._loggedIn) {
      return nativeFail(N.QR_STATE, 'Mock Native 当前已登录，无需重复扫码', '如需重新登录，请先调用 stop() 后再 start()。');
    }
    this.#expireIfNeeded();
    if (this._qr && ACTIVE_QR_STATUSES.includes(this._qr.status) && this.now() < this._qr.expiresAt) {
      return this.#ok(this.#publicQr());
    }
    this._qrSeq += 1;
    this._qr = {
      qrId: `native-qr-${this.accountId}-${this._qrSeq}`,
      status: 'ready',
      createdAt: this.now(),
      expiresAt: this.now() + this.qrTtlMs,
    };
    return this.#emitQrAndOk();
  }

  #qrPoll(p) {
    if (this._loggedIn) {
      return nativeFail(N.QR_STATE, 'Mock Native 当前已登录，没有可轮询的二维码', '登录成功后不需要再轮询二维码。');
    }
    if (!this._qr) {
      return nativeFail(N.QR_STATE, '当前没有进行中的二维码登录', '请先调用 beginQrLogin() / qr.create 获取二维码。');
    }
    this.#expireIfNeeded();
    const qr = this.#publicQr();
    if (p && p.qrId !== undefined && String(p.qrId) !== qr.qrId) {
      return nativeFail(N.QR_STATE, '轮询的 qrId 与当前二维码不匹配', '请使用 beginQrLogin() 返回的最新 qr.qrId，或重新获取二维码。');
    }
    return this.#ok(qr);
  }

  #qrCancel() {
    if (!this._qr) return this.#ok({ cancelled: false });
    this._qr = null;
    return this.#ok({ cancelled: true });
  }

  #sendPrivate(p) {
    if (!this._loggedIn) return this.#loginRequired();
    const uid = normalizeNativeId(p.user_id);
    if (uid === null) return this.#invalidId('user_id');
    if (typeof p.text !== 'string' || !p.text.trim()) {
      return nativeFail(N.INVALID_ARGUMENT, 'Native 驱动只接受非空文本 text', '请传入非空字符串 text（纯文本）。');
    }
    const messageId = ++this._messageSeq;
    this.#sent.push({ method: DRIVER_METHODS.SEND_PRIVATE, user_id: uid, group_id: null, text: p.text, message_id: messageId, at: this.now() });
    return this.#ok({ message_id: messageId });
  }

  #sendGroup(p) {
    if (!this._loggedIn) return this.#loginRequired();
    const gid = normalizeNativeId(p.group_id);
    if (gid === null) return this.#invalidId('group_id');
    if (!this.groups.some((g) => normalizeNativeId(g.group_id) === gid)) return this.#groupNotFound(gid);
    if (typeof p.text !== 'string' || !p.text.trim()) {
      return nativeFail(N.INVALID_ARGUMENT, 'Native 驱动只接受非空文本 text', '请传入非空字符串 text（纯文本）。');
    }
    const messageId = ++this._messageSeq;
    this.#sent.push({ method: DRIVER_METHODS.SEND_GROUP, user_id: null, group_id: gid, text: p.text, message_id: messageId, at: this.now() });
    return this.#ok({ message_id: messageId });
  }

  #consumeFailure(method) {
    const queue = this.#failures.get(method);
    if (!queue || !queue.length) return null;
    const item = queue[0];
    if (item.remaining !== Infinity) {
      item.remaining -= 1;
      if (item.remaining <= 0) queue.shift();
    }
    if (!queue.length) this.#failures.delete(method);
    return { ...item.failure };
  }

  async #wait() {
    if (!(this.latencyMs > 0)) return;
    await new Promise((resolve) => setTimeout(resolve, this.latencyMs));
  }
}

export { clonePlain as cloneDriverValue };
