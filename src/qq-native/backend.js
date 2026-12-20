/**
 * NativeQQBackend —— 零前置 Native QQ 后端的 BackendAdapter 兼容实现（P0 离线骨架）。
 *
 * 分层：QQEngine/门面 → NativeQQBackend（请求/参数校验/事件转发/健康）→ NativeQQSession（登录状态机/凭据）
 *       → ProtocolDriver（后续自研协议核心；离线测试用 MockNativeProtocolDriver）。
 *
 * 门面兼容：继承 src/qq-runtime/adapter.js 的 BackendAdapter，可用 core.registerBackend(backend)
 * 注册；不实现真实协议，不读取任何现网配置/状态。
 */
import { BackendAdapter, QQ_RUNTIME_CODES as C, okResult } from '../qq-runtime/adapter.js';
import {
  NATIVE_ACTION_SET,
  NATIVE_BACKEND_KIND,
  NATIVE_BACKEND_VERSION,
  NATIVE_P0_ACTIONS,
  NATIVE_PROTOCOL_VERSION,
  NATIVE_CODES as N,
  nativeFail,
  sanitizeFailure,
  unsupportedNativeAction,
} from './capabilities.js';
import {
  MockNativeProtocolDriver,
  callProtocolDriver,
  normalizeNativeId,
  validateProtocolDriver,
} from './protocol.js';
import { NativeQQSession, normalizeAccountId } from './session.js';

const DEFAULT_HINT = '请检查 Native QQ 后端状态后重试。';

/**
 * 把 OneBot 风格的 message（字符串 / 单段对象 / 段数组）收敛成纯文本。
 * 非 text 段一票否决 → QQ_NATIVE_UNSUPPORTED_MESSAGE_SEGMENT，不做静默降级。
 */
export function extractNativeText(message) {
  if (typeof message === 'string') {
    if (!message.trim()) {
      return nativeFail(N.INVALID_ARGUMENT, '消息文本不能为空', '请传入非空字符串 message。');
    }
    return { ok: true, text: message };
  }
  if (message && typeof message === 'object' && !Array.isArray(message)) {
    if (typeof message.type === 'string' && message.data !== undefined) {
      message = [message];
    } else if (typeof message.text === 'string') {
      message = [{ type: 'text', data: { text: message.text } }];
    } else {
      return nativeFail(
        N.INVALID_ARGUMENT,
        '消息内容格式不受支持',
        '请传入纯文本字符串，或 [{type:"text",data:{text:"..."}}] 形式的文本段数组。',
      );
    }
  }
  if (!Array.isArray(message) || message.length === 0) {
    return nativeFail(
      N.INVALID_ARGUMENT,
      '消息内容为空或格式不受支持',
      '请传入纯文本字符串，或 [{type:"text",data:{text:"..."}}] 形式的文本段数组。',
    );
  }
  let text = '';
  for (const seg of message) {
    if (!seg || typeof seg !== 'object') {
      return nativeFail(N.INVALID_ARGUMENT, '消息段格式非法', '每个消息段必须是 {type:"text",data:{text:"..."}} 对象。');
    }
    if (seg.type !== 'text') {
      return nativeFail(
        N.UNSUPPORTED_MESSAGE_SEGMENT,
        `Native QQ P0 仅支持纯文本消息段，不支持「${String(seg.type ?? 'unknown')}」`,
        '请只发送纯文本；图片/表情/语音/回复引用/合并转发等消息段未在 P0 声明。',
      );
    }
    const t = seg.data && typeof seg.data === 'object' ? seg.data.text : undefined;
    if (typeof t !== 'string') {
      return nativeFail(N.INVALID_ARGUMENT, 'text 消息段缺少字符串 data.text', '请传入 {type:"text",data:{text:"非空文本"}} 消息段。');
    }
    text += t;
  }
  if (!text.trim()) {
    return nativeFail(N.INVALID_ARGUMENT, '消息文本不能为空', '请传入非空字符串 message 或 text 消息段。');
  }
  return { ok: true, text };
}

export class NativeQQBackend extends BackendAdapter {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    if (opts.session !== undefined && !(opts.session instanceof NativeQQSession)) {
      throw new TypeError('options.session 必须是 NativeQQSession 实例');
    }
    const session = opts.session ?? null;
    const accountId = session ? session.accountId : normalizeAccountId(opts.accountId ?? 'default');
    const driver = opts.driver
      ?? (session ? session.driver : new MockNativeProtocolDriver({
        accountId,
        ...(opts.driverOptions && typeof opts.driverOptions === 'object' ? opts.driverOptions : {}),
      }));
    const problem = validateProtocolDriver(driver);
    if (problem) throw new TypeError(`${problem.error} ${problem.hint}`);
    if (session && opts.driver && session.driver !== opts.driver) {
      throw new TypeError('options.session 与 options.driver 必须指向同一个驱动实例');
    }

    super({
      kind: NATIVE_BACKEND_KIND,
      version: opts.version || NATIVE_BACKEND_VERSION,
      supportedActions: [...NATIVE_P0_ACTIONS],
      assumeCore: false,
      assumeCommon: false,
      passthroughUnknown: false,
    });

    this._driver = driver;
    this._unsubs = [];
    this._started = false;
    this._starting = null;
    this._stopping = null;
    this._eventCount = 0;
    this._lastEventAt = null;
    this._lastError = null;
    this._wasOnline = false;
    this._messageSeq = 5000;
    this.accountId = accountId;

    this.session = session ?? new NativeQQSession({
      accountId,
      driver,
      credentialStore: opts.credentialStore,
      now: opts.now,
    });

    // 驱动事件 → 会话状态机（qr/login）或 OneBot 事件转发（message.*）。
    this._unsubs.push(this._driver.onEvent((evt) => this._handleDriverEvent(evt)));
    // 会话快照变化 → 转发为 'session' / 'qr' / 'status'，并在上线时发 lifecycle.connect。
    this._unsubs.push(this.session.onChange((snap) => this._handleSessionChange(snap)));
  }

  get driver() {
    return this._driver;
  }

  // ── 生命周期 ───────────────────────────────────────────────────────────

  async start(options = {}) {
    void options;
    if (this._started) return okResult(this.getState());
    if (this._starting) return this._starting;
    if (this._stopping) { try { await this._stopping; } catch { /* stop 自己会收敛 */ } }
    const run = (async () => {
      if (this._started) return okResult(this.getState());
      const r = await this._callDriverLifecycle('start');
      if (!r.ok) {
        const f = nativeFail(
          C.BACKEND_START_FAILED,
          `Native QQ 后端启动失败：${r.error}`,
          r.hint || '请检查 Native 协议驱动后调用 start() 重试。',
        );
        this._lastError = f;
        this.session.fail(f);
        return f;
      }
      this._started = true;
      this._lastError = null;
      this._wasOnline = false;
      this.session.markStarted();
      return okResult(this.getState());
    })();
    this._starting = run;
    try {
      return await run;
    } finally {
      if (this._starting === run) this._starting = null;
    }
  }

  async stop() {
    if (this._starting) { try { await this._starting; } catch { /* start 自己会收敛 */ } }
    if (this._stopping) return this._stopping;
    if (!this._started) return okResult(this.getState());
    const run = (async () => {
      const r = await this._callDriverLifecycle('stop');
      if (!r.ok) {
        return nativeFail(
          r.code || N.DRIVER_FAILED,
          `Native QQ 后端停止失败：${r.error}`,
          r.hint || '请检查 Native 协议驱动后重试 stop()。',
        );
      }
      this._started = false;
      this._lastError = null;
      this._wasOnline = false;
      this.session.markStopped();
      return okResult(this.getState());
    })();
    this._stopping = run;
    try {
      return await run;
    } finally {
      if (this._stopping === run) this._stopping = null;
    }
  }

  async _callDriverLifecycle(method) {
    try {
      const r = await this._driver[method]();
      if (r && r.ok === true) return { ok: true, data: r.data };
      return sanitizeFailure(r, {
        code: N.DRIVER_FAILED,
        error: `Native 协议驱动 ${method} 失败`,
        hint: `请检查 Native 协议驱动后重试 ${method}。`,
      });
    } catch (err) {
      const reason = err && typeof err.message === 'string' ? err.message.slice(0, 300) : 'unknown error';
      return nativeFail(
        N.DRIVER_FAILED,
        `Native 协议驱动 ${method} 抛出异常：${reason}`,
        `请检查 Native 协议驱动后重试 ${method}。`,
      );
    }
  }

  // ── 能力探测前置 ───────────────────────────────────────────────────────

  _probePrecondition() {
    if (!this._started) {
      return nativeFail(
        C.NOT_STARTED,
        'Native QQ 后端尚未启动，无法探测能力',
        '请先调用 backend.start()，再调用 refreshCapabilities()。',
      );
    }
    return null;
  }

  // ── 会话控制（native 门面专属；不伪装成 OneBot action）────────────────────

  async beginQrLogin(options = {}) {
    if (!this._started) {
      return nativeFail(N.NOT_STARTED, 'Native QQ 后端尚未启动，无法获取登录二维码', '请先调用 backend.start() 后再调用 beginQrLogin()。');
    }
    return this.session.beginQrLogin(options);
  }

  async pollQrLogin() {
    if (!this._started) {
      return nativeFail(N.NOT_STARTED, 'Native QQ 后端尚未启动，无法轮询二维码', '请先调用 backend.start() 后再调用 pollQrLogin()。');
    }
    return this.session.pollQrLogin();
  }

  async cancelQrLogin() {
    if (!this._started) {
      return nativeFail(N.NOT_STARTED, 'Native QQ 后端尚未启动，无法取消二维码登录', '请先调用 backend.start() 后再调用 cancelQrLogin()。');
    }
    return this.session.cancelQrLogin();
  }

  credentialStatus() {
    return this.session.credentialStatus();
  }

  // ── 请求入口 ───────────────────────────────────────────────────────────

  async request(action, params = {}, opts = {}) {
    const r = await this._dispatch(action, params, opts);
    this._recordCapabilityOutcome(typeof action === 'string' ? action : String(action ?? ''), r, opts && opts.__probe === true ? 'probe' : 'observed');
    return r;
  }

  async _dispatch(action, params = {}, opts = {}) {
    void opts;
    if (typeof action !== 'string' || !action.trim()) {
      return nativeFail(
        N.INVALID_ARGUMENT,
        'request() 需要非空的 action 字符串',
        '请传入 Native P0 已声明的 action，例如 get_status / get_login_info / send_private_msg。',
      );
    }
    if (!NATIVE_ACTION_SET.has(action)) return unsupportedNativeAction(action);
    if (!this._started) {
      return nativeFail(
        N.NOT_STARTED,
        `Native QQ 后端尚未启动，无法执行 ${action}`,
        '请先调用 backend.start()（或在 QQEngine 中启动/重连该后端）后重试。',
      );
    }
    if (params !== undefined && params !== null && (typeof params !== 'object' || Array.isArray(params))) {
      return nativeFail(N.INVALID_ARGUMENT, `${action} 的 params 必须是对象`, '请传入对象形式的参数，例如 {user_id: 30001, message: "hi"}。');
    }
    const p = params && typeof params === 'object' ? params : {};
    const s = this.session.getState();

    // get_status / get_version_info 未登录也可用；其余动作都要求 online
    if (action !== 'get_status' && action !== 'get_version_info' && s.state !== 'online') {
      return this._loginRequiredError(action, s);
    }

    switch (action) {
      case 'get_status': {
        const online = s.state === 'online';
        return okResult({ online, good: online, state: s.state });
      }
      case 'get_version_info': {
        return okResult({
          app_name: 'SurfCore-X Native QQ',
          app_version: this.version,
          protocol_version: 'v11',
          backend: NATIVE_BACKEND_KIND,
          stage: 'P0',
          protocol: NATIVE_PROTOCOL_VERSION,
          offlineOnly: true,
        });
      }
      case 'get_login_info': {
        if (s.selfId === null) {
          return nativeFail(N.LOGIN_REQUIRED, 'Native QQ 尚未登录，无法读取登录账号', '请先完成扫码登录后重试。');
        }
        return okResult({
          user_id: normalizeNativeId(s.selfId) ?? 0,
          nickname: s.nickname ?? '',
        });
      }
      case 'get_friend_list': {
        const r = await callProtocolDriver(this._driver, 'friend.list', {});
        if (!r.ok) return r;
        const friends = r.data && Array.isArray(r.data.friends) ? r.data.friends : null;
        if (!friends) return this._badDriverResponse('friend.list', '返回缺少 friends 数组');
        return okResult(friends.map((f) => ({ ...f })));
      }
      case 'get_group_list': {
        const r = await callProtocolDriver(this._driver, 'group.list', {});
        if (!r.ok) return r;
        const groups = r.data && Array.isArray(r.data.groups) ? r.data.groups : null;
        if (!groups) return this._badDriverResponse('group.list', '返回缺少 groups 数组');
        return okResult(groups.map((g) => ({ ...g })));
      }
      case 'get_group_info': {
        const gid = normalizeNativeId(p.group_id);
        if (gid === null) return this._badGroupId('get_group_info');
        const r = await callProtocolDriver(this._driver, 'group.get', { group_id: gid });
        if (!r.ok) return r;
        const group = r.data && r.data.group && typeof r.data.group === 'object' ? r.data.group : r.data;
        if (!group || typeof group !== 'object' || group.group_id === undefined) {
          return this._badDriverResponse('group.get', '返回缺少 group 对象或 group.group_id');
        }
        return okResult({ ...group });
      }
      case 'get_group_member_list': {
        const gid = normalizeNativeId(p.group_id);
        if (gid === null) return this._badGroupId('get_group_member_list');
        const r = await callProtocolDriver(this._driver, 'group.members', { group_id: gid });
        if (!r.ok) return r;
        const members = r.data && Array.isArray(r.data.members) ? r.data.members : null;
        if (!members) return this._badDriverResponse('group.members', '返回缺少 members 数组');
        return okResult(members.map((m) => ({ ...m })));
      }
      case 'send_private_msg': {
        const uid = normalizeNativeId(p.user_id);
        if (uid === null) {
          return nativeFail(
            N.INVALID_ARGUMENT,
            'send_private_msg 需要合法的 user_id',
            '请传入正整数的 user_id（数字或纯数字字符串），例如 {user_id: 30001, message: "你好"}。',
          );
        }
        const textResult = extractNativeText(p.message !== undefined ? p.message : p.text);
        if (!textResult.ok) return textResult;
        const r = await callProtocolDriver(this._driver, 'message.sendPrivate', { user_id: uid, text: textResult.text });
        if (!r.ok) return r;
        if (!r.data || !Number.isFinite(r.data.message_id)) return this._badDriverResponse('message.sendPrivate', '返回缺少数字 message_id');
        return okResult({ message_id: r.data.message_id });
      }
      case 'send_group_msg': {
        const gid = normalizeNativeId(p.group_id);
        if (gid === null) {
          return nativeFail(
            N.INVALID_ARGUMENT,
            'send_group_msg 需要合法的 group_id',
            '请传入正整数的 group_id（数字或纯数字字符串），例如 {group_id: 20001, message: "大家好"}。',
          );
        }
        const textResult = extractNativeText(p.message !== undefined ? p.message : p.text);
        if (!textResult.ok) return textResult;
        const r = await callProtocolDriver(this._driver, 'message.sendGroup', { group_id: gid, text: textResult.text });
        if (!r.ok) return r;
        if (!r.data || !Number.isFinite(r.data.message_id)) return this._badDriverResponse('message.sendGroup', '返回缺少数字 message_id');
        return okResult({ message_id: r.data.message_id });
      }
      case 'send_msg': {
        const type = p.message_type;
        if (type === 'private') return this._dispatch('send_private_msg', p, {});
        if (type === 'group') return this._dispatch('send_group_msg', p, {});
        return nativeFail(
          N.INVALID_ARGUMENT,
          'send_msg 需要 message_type 为 "private" 或 "group"',
          '请传 message_type:"private" 加 user_id，或 message_type:"group" 加 group_id；也可以直接调用 send_private_msg / send_group_msg。',
        );
      }
      default:
        return unsupportedNativeAction(action);
    }
  }

  _loginRequiredError(action, s) {
    let hint = '请先调用 backend.beginQrLogin() 获取二维码并完成扫码登录后重试。';
    if (['qr-ready', 'scanned', 'confirmed'].includes(s.state)) {
      hint = '请先完成扫码登录（模拟流程：driver.simulateScan() → simulateConfirm() → simulateLoginSuccess()），再重试。';
    } else if (s.state === 'failed') {
      hint = '上一次登录失败/断开，请重新调用 backend.beginQrLogin() 获取二维码并完成登录后重试。';
    }
    return nativeFail(N.LOGIN_REQUIRED, `Native QQ 当前未登录（state=${s.state}），无法执行 ${action}`, hint);
  }

  _badGroupId(action) {
    return nativeFail(
      N.INVALID_ARGUMENT,
      `${action} 需要合法的 group_id`,
      '请传入正整数的 group_id（数字或纯数字字符串），例如 20001。',
    );
  }

  _badDriverResponse(method, detail) {
    return nativeFail(
      N.PROTOCOL_VIOLATION,
      `Native 协议驱动对 ${method} 的返回不符合契约：${detail}`,
      '请检查 ProtocolDriver 的返回结构；或更新 ProtocolDriver 以匹配 NativeQQBackend 的契约。',
    );
  }

  // ── 事件转发 ───────────────────────────────────────────────────────────

  _handleDriverEvent(evt) {
    if (!evt || typeof evt !== 'object') return;
    if (evt.type === 'qr' || evt.type === 'login') {
      this.session.handleDriverEvent(evt);
      return;
    }
    if (evt.type === 'message.private' || evt.type === 'message.group') {
      if (!this._started || this.session.state !== 'online') return;
      this._forwardMessageEvent(evt);
    }
  }

  _forwardMessageEvent(evt) {
    const s = this.session.getState();
    const uid = normalizeNativeId(evt.user_id);
    if (uid === null) return;
    const selfNumeric = normalizeNativeId(s.selfId);
    const time = Number.isFinite(evt.time) ? evt.time : Math.floor(Date.now() / 1000);
    const messageId = Number.isFinite(evt.message_id) ? evt.message_id : ++this._messageSeq;
    const text = typeof evt.text === 'string' ? evt.text : '';
    const base = {
      post_type: 'message',
      self_id: selfNumeric ?? s.selfId,
      message_id: messageId,
      user_id: uid,
      message: [{ type: 'text', data: { text } }],
      raw_message: text,
      font: 0,
      time,
    };
    if (evt.type === 'message.private') {
      this._emitOneBot({
        ...base,
        message_type: 'private',
        sub_type: 'friend',
        sender: { user_id: uid, nickname: typeof evt.nickname === 'string' ? evt.nickname : '' },
      });
      return;
    }
    const gid = normalizeNativeId(evt.group_id);
    if (gid === null) return;
    this._emitOneBot({
      ...base,
      message_type: 'group',
      sub_type: 'normal',
      group_id: gid,
      sender: {
        user_id: uid,
        nickname: typeof evt.nickname === 'string' ? evt.nickname : '',
        card: typeof evt.card === 'string' ? evt.card : '',
        role: typeof evt.role === 'string' ? evt.role : 'member',
      },
    });
  }

  _emitOneBot(evt) {
    this._eventCount += 1;
    this._lastEventAt = Date.now();
    this.emit('event', evt);
  }

  _handleSessionChange(snap) {
    const online = snap && snap.state === 'online';
    if (online && !this._wasOnline) {
      const selfNumeric = normalizeNativeId(snap.selfId);
      this._emitOneBot({
        post_type: 'meta_event',
        meta_event_type: 'lifecycle',
        sub_type: 'connect',
        self_id: selfNumeric ?? snap.selfId,
        time: Math.floor(Date.now() / 1000),
      });
    }
    this._wasOnline = online;
    this.emit('session', snap);
    if (snap && snap.qr) this.emit('qr', snap.qr);
    this.emit('status', this.getState());
  }

  // ── 状态与健康检查 ──────────────────────────────────────────────────────

  getState() {
    const s = this.session.getState();
    const online = this._started && s.state === 'online';
    const errors = s.lastError ?? this._lastError;
    return {
      kind: this.kind,
      backend: NATIVE_BACKEND_KIND,
      version: this.version,
      accountId: this.accountId,
      installed: true,
      managed: false,
      path: null,
      connected: this._started,
      wsConnected: this._started,
      loggedIn: online,
      online,
      selfId: online ? (normalizeNativeId(s.selfId) ?? s.selfId) : null,
      nickname: online ? s.nickname : null,
      receiveHealthy: this._started ? online : null,
      sessionState: s.state,
      qr: s.qr,
      credentialPresent: s.credential.present === true,
      credential: s.credential,
      lastError: errors ? { code: errors.code, error: errors.error, hint: errors.hint } : null,
      downReason: errors ? errors.error : null,
      eventCount: this._eventCount,
      lastEventAt: this._lastEventAt,
      capabilities: this.capabilities.slice(),
    };
  }

  async health() {
    const st = this.getState();
    if (st.connected && st.loggedIn) return { ok: true, healthy: true, ...st };
    const e = st.lastError;
    let failure;
    if (e) {
      failure = nativeFail(e.code, e.error, e.hint);
    } else if (st.connected) {
      failure = nativeFail(
        C.LOGIN_REQUIRED,
        'Native QQ 尚未登录',
        '请调用 backend.beginQrLogin() 获取二维码，并完成扫码确认后重试。',
      );
    } else {
      failure = nativeFail(
        C.BACKEND_DISCONNECTED,
        'Native QQ 后端未启动',
        '请调用 backend.start() 启动离线 Native 后端后重试。',
      );
    }
    return { ...st, ...failure, healthy: false };
  }

  /** 取消驱动/会话订阅（后端对象销毁前调用；stop() 不取消，便于 restart）。 */
  dispose() {
    for (const off of this._unsubs.splice(0)) {
      try { if (typeof off === 'function') off(); } catch { /* 已释放 */ }
    }
  }
}

/** 工厂：创建一个离线 Native QQ 后端（默认驱动为 MockNativeProtocolDriver）。 */
export function createNativeQQBackend(options = {}) {
  return new NativeQQBackend(options);
}
