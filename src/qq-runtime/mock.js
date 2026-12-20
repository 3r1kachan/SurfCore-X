// QQ 运行时 —— MockOneBotBackend：自包含的内存假后端（离线自测 / UI 演示）。
//
// 不需要网络 / QQ / 真实 SnowLuma。支持：
//   - get_login_info / get_status / get_version_info / get_group_list / get_friend_list /
//     get_group_info / get_group_member_info / get_group_member_list / get_stranger_info /
//     get_msg / get_forward_msg / get_image / send_private_msg / send_group_msg / send_msg /
//     send_like / set_* / upload_* / get_*_msg_history / get_group_system_msg ...（核心 + 常见扩展）
//   - 模拟收到群/私聊消息、拍一拍、心跳、bot_status（simulateGroupMessage / simulatePrivateMessage /
//     simulateEvent / simulateHeartbeat / simulateBotStatus）
//   - 发送记录（this.sent / getSent()）用于断言消息段 text/at/reply/image/record 形态。
//
// SnowLuma 专有扩展默认**不支持**（返回 QQ_RUNTIME_UNSUPPORTED_CAPABILITY），除非构造时显式声明。

import { BackendAdapter, fail, okResult, QQ_RUNTIME_CODES as C, ONE_BOT_CORE_ACTIONS, ONE_BOT_COMMON_ACTIONS } from './adapter.js';

// Mock 是内存里的 OneBot 模拟实现：它不「假定」自己具备核心/常见能力，而是按下面这张
// 「真实实现了的 action 清单」显式声明（supportedActions）。改 request 的 switch 时同步这张表。
const MOCK_IMPLEMENTED_CORE = ONE_BOT_CORE_ACTIONS;
const MOCK_IMPLEMENTED_COMMON = ONE_BOT_COMMON_ACTIONS;

function toId(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const n = Number(v);
  return Number.isFinite(n) && String(v).trim() !== '' ? n : v;
}

/** 把 string / 单个消息段 / 段数组统一成 OneBot v11 的段数组（深拷贝 data）。 */
export function normalizeMessageSegments(message) {
  if (typeof message === 'string') return [{ type: 'text', data: { text: message } }];
  if (Array.isArray(message)) {
    return message.filter((s) => s && typeof s === 'object').map((s) => ({ type: String(s.type ?? 'text'), data: { ...(s.data && typeof s.data === 'object' ? s.data : {}) } }));
  }
  if (message && typeof message === 'object') {
    return [{ type: String(message.type ?? 'text'), data: { ...(message.data && typeof message.data === 'object' ? message.data : {}) } }];
  }
  return [];
}

/** 把消息段数组拼成 raw_message（仅用于模拟事件/回读；文本段之外的用 CQ 码近似）。 */
export function segmentsToRawMessage(segments) {
  return (Array.isArray(segments) ? segments : []).map((s) => {
    if (!s || typeof s !== 'object') return '';
    if (s.type === 'text') return String(s.data?.text ?? '');
    if (s.type === 'at') return `[CQ:at,qq=${s.data?.qq ?? ''}]`;
    if (s.type === 'reply') return `[CQ:reply,id=${s.data?.id ?? ''}]`;
    return `[CQ:${s.type}]`;
  }).join('');
}

const DEFAULT_GROUPS = [{ group_id: 20001, group_name: 'Mock 测试群', member_count: 2, max_member_count: 200 }];
const DEFAULT_FRIENDS = [{ user_id: 30001, nickname: '测试好友', remark: '' }];

export class MockOneBotBackend extends BackendAdapter {
  /**
   * @param {object} [options]
   * @param {number} [options.selfId=10001]
   * @param {string} [options.nickname='MockBot']
   * @param {boolean} [options.online=true]
   * @param {boolean} [options.good=true]              心跳里的 status.good（mock 自己模拟的接收健康）
   * @param {boolean} [options.loggedIn=true]
   * @param {Array} [options.groups]
   * @param {Array} [options.friends]
   * @param {Array} [options.extraActions]              额外声明支持的 action（如 SnowLuma 专有扩展）
   * @param {boolean} [options.assumeCore=true]   默认声明 mock 已实现的全部核心 action；显式 false 则不声明核心
   * @param {boolean} [options.assumeCommon=true] 默认声明 mock 已实现的全部常见扩展 action；显式 false 则不声明
   * @param {string[]} [options.supportedActions] 显式白名单（覆盖默认声明）
   * @param {string[]} [options.disabledActions]  显式禁用
   */
  constructor(options = {}) {
    const extra = options.extraActions ?? options.extensions ?? [];
    // 注意：这里不再向基类传 assumeCore/assumeCommon=true（基类默认 unknown）。
    // mock 改用 supportedActions 显式声明它真实实现的 action —— 这是「声明」而不是「假定」。
    const declared = [...(options.assumeCore === false ? [] : MOCK_IMPLEMENTED_CORE), ...(options.assumeCommon === false ? [] : MOCK_IMPLEMENTED_COMMON), ...(Array.isArray(extra) ? extra : [])];
    super({
      kind: 'mock',
      version: options.version || '1.0.0',
      extraActions: extra,
      supportedActions: Array.isArray(options.supportedActions) ? options.supportedActions : declared,
      disabledActions: options.disabledActions,
      assumeCore: false,
      assumeCommon: false,
      passthroughUnknown: false
    });
    this.self = { user_id: toId(options.selfId ?? 10001), nickname: String(options.nickname ?? 'MockBot') };
    this.groups = Array.isArray(options.groups) ? options.groups.map((g) => ({ ...g })) : DEFAULT_GROUPS.map((g) => ({ ...g }));
    this.friends = Array.isArray(options.friends) ? options.friends.map((f) => ({ ...f })) : DEFAULT_FRIENDS.map((f) => ({ ...f }));
    this.groupMembers = new Map();
    for (const g of this.groups) {
      const gid = String(g.group_id);
      this.groupMembers.set(gid, [
        { group_id: toId(g.group_id), user_id: this.self.user_id, nickname: this.self.nickname, card: '', role: 'owner' },
        { group_id: toId(g.group_id), user_id: 30001, nickname: '测试好友', card: '', role: 'member' }
      ]);
    }
    if (options.groupMembers && typeof options.groupMembers === 'object') {
      for (const [gid, members] of Object.entries(options.groupMembers)) this.groupMembers.set(String(gid), (members || []).map((m) => ({ ...m })));
    }
    this.online = options.online !== false;
    this.good = options.good !== false;
    this.loggedIn = options.loggedIn !== false;
    this._started = false;
    this._nextMessageId = Number.isFinite(Number(options.firstMessageId)) ? Number(options.firstMessageId) : 1000;
    this._messages = new Map();
    this._forward = new Map();
    this._events = [];
    this.sent = []; // [{action, params, message?, message_id?, at}]
    this._lastError = null;
  }

  async start() {
    if (this._started) return okResult(this.getState());
    // 新连接实例：上一次的探测 / 观测证据作废（显式声明保留）。
    this.invalidateCapabilities('backend-started');
    this._started = true;
    this._lastError = null;
    this.emit('status', this.getState());
    this.simulateEvent({
      post_type: 'meta_event', meta_event_type: 'lifecycle', sub_type: 'connect',
      self_id: this.self.user_id, time: Math.floor(Date.now() / 1000)
    });
    return okResult(this.getState());
  }

  async stop() {
    if (this._started) this.invalidateCapabilities('backend-stopped');
    this._started = false;
    this.emit('status', this.getState());
    return okResult(this.getState());
  }

  async restart() {
    await this.stop();
    return this.start();
  }

  getState() {
    return {
      kind: this.kind,
      version: this.version,
      installed: true,
      managed: false,
      path: null,
      connected: this._started,
      wsConnected: this._started,
      loggedIn: this._started && this.loggedIn,
      selfId: this.loggedIn ? String(this.self.user_id) : null,
      nickname: this.loggedIn ? this.self.nickname : null,
      online: this.online,
      receiveHealthy: this.good,
      lastError: this._lastError,
      downReason: null,
      capabilities: this.capabilities.slice()
    };
  }

  async health() {
    const st = this.getState();
    if (!this._started) return { ...st, ...fail(C.NOT_STARTED), healthy: false };
    if (!this.loggedIn) return { ...st, ...fail(C.LOGIN_REQUIRED, 'Mock 后端当前未登录（模拟）'), healthy: false };
    if (!this.online) return { ...st, ...fail(C.BACKEND_DISCONNECTED, 'Mock 后端当前离线（模拟）', '调用 mock.simulateHeartbeat({online:true}) 恢复在线后重试。'), healthy: false };
    return { ok: true, healthy: true, ...st, code: null, error: null, hint: null };
  }

  /* ------------------------------ 请求处理 ------------------------------ */

  async request(action, params = {}, opts = {}) {
    const r = await this._dispatch(action, params, opts);
    // 三态记账：成功 → probe/observed supported；明确不支持 → unsupported；其它失败 → 不确定（可能降级为 unknown）。
    this._recordCapabilityOutcome(action, r, opts && opts.__probe === true ? 'probe' : 'observed');
    return r;
  }

  _probePrecondition() {
    if (!this._started) return fail(C.NOT_STARTED, 'Mock 后端尚未启动，无法探测能力', '请先调用 runtime.start()（或 mock.start()）后再调用 refreshCapabilities()。');
    return null;
  }

  async _dispatch(action, params = {}, opts = {}) {
    if (!this._started) return fail(C.NOT_STARTED, `Mock 后端尚未启动，无法处理 action「${action}」`, '请先调用 runtime.start()（或 mock.start()）后再请求。');
    if (opts && opts.signal && opts.signal.aborted) return fail(C.ABORTED);
    const p = params && typeof params === 'object' ? params : {};
    const rec = (data) => { this.sent.push({ action, params: p, data, at: Date.now() }); return okResult(data); };
    const notFound = (what) => fail(C.REQUEST_FAILED, `${what}不存在`, '请检查参数（如 group_id / user_id / message_id）是否正确后重试。', { retcode: 1404 });

    switch (action) {
      case 'get_login_info':
        return okResult({ user_id: this.self.user_id, nickname: this.self.nickname });
      case 'get_status':
        return okResult({ online: this.online, good: this.good });
      case 'get_version_info':
        return okResult({ app_name: 'surfcore-mock-onebot', app_version: this.version, protocol_version: 'v11' });
      case 'get_group_list':
        return okResult(this.groups.map((g) => ({ ...g })));
      case 'get_friend_list':
        return okResult(this.friends.map((f) => ({ ...f })));
      case 'get_group_info': {
        const g = this.groups.find((x) => String(x.group_id) === String(p.group_id));
        if (!g) return notFound(`群 ${p.group_id} `);
        return okResult({ ...g });
      }
      case 'get_group_member_list': {
        const members = this.groupMembers.get(String(p.group_id)) || [];
        return okResult(members.map((m) => ({ ...m })));
      }
      case 'get_group_member_info': {
        const members = this.groupMembers.get(String(p.group_id)) || [];
        const m = members.find((x) => String(x.user_id) === String(p.user_id));
        if (!m) return notFound(`群成员 ${p.user_id} `);
        return okResult({ ...m, group_id: toId(p.group_id), user_id: toId(p.user_id), sex: 'unknown', age: 0, area: '', join_time: 0, last_sent_time: 0, level: 'member', unfriendly: false, title: '', title_expire_time: 0, card_changeable: false });
      }
      case 'get_stranger_info':
        return okResult({ user_id: toId(p.user_id), nickname: `用户${p.user_id}`, sex: 'unknown', age: 0 });
      case 'get_msg': {
        const m = this._messages.get(String(p.message_id));
        if (!m) return notFound(`消息 ${p.message_id} `);
        return okResult({ ...m, message: normalizeMessageSegments(m.message) });
      }
      case 'get_forward_msg': {
        const id = String(p.id ?? p.message_id ?? '');
        if (!this._forward.has(id)) return okResult({ messages: [] });
        return okResult({ messages: this._forward.get(id) });
      }
      case 'get_image':
        return okResult({ file: String(p.file ?? ''), url: '' });
      case 'get_group_msg_history': {
        const count = Math.max(1, Number(p.count) || 20);
        const list = [...this._messages.values()].filter((m) => m.message_type === 'group' && String(m.group_id) === String(p.group_id));
        return okResult({ messages: list.slice(-count) });
      }
      case 'get_friend_msg_history': {
        const count = Math.max(1, Number(p.count) || 20);
        const list = [...this._messages.values()].filter((m) => m.message_type === 'private' && String(m.user_id) === String(p.user_id));
        return okResult({ messages: list.slice(-count) });
      }
      case 'get_group_system_msg':
        return okResult({ invited_requests: [], join_requests: [] });
      case 'get_profile_like':
        return okResult({ user_likes: 0, times: [] });
      case 'get_record':
        return okResult({ file: String(p.file ?? ''), url: '' });
      case 'can_send_image':
        return okResult({ yes: true });
      case 'can_send_record':
        return okResult({ yes: true });
      case 'delete_msg': {
        const mid = String(p.message_id ?? '');
        const existed = this._messages.delete(mid);
        return rec({ deleted: existed });
      }
      case 'set_friend_remark': {
        const f = this.friends.find((x) => String(x.user_id) === String(p.user_id));
        if (f) f.remark = String(p.remark ?? '');
        return rec({});
      }

      case 'send_private_msg':
      case 'send_group_msg':
      case 'send_msg': {
        let messageType;
        if (action === 'send_private_msg') messageType = 'private';
        else if (action === 'send_group_msg') messageType = 'group';
        else messageType = p.message_type === 'group' || (p.message_type === undefined && p.group_id !== undefined) ? 'group' : 'private';
        if (messageType === 'group' && p.group_id === undefined) return fail(C.INVALID_ARGUMENT, 'send_group_msg / send_msg(group) 缺少 group_id', '请传入 group_id 后重试。');
        if (messageType === 'private' && p.user_id === undefined) return fail(C.INVALID_ARGUMENT, 'send_private_msg / send_msg(private) 缺少 user_id', '请传入 user_id 后重试。');
        const segments = normalizeMessageSegments(p.message ?? p.raw_message ?? '');
        const message_id = this._nextMessageId++;
        const time = Math.floor(Date.now() / 1000);
        const record = {
          time, message_type: messageType, message_id, real_id: message_id, sender: this.self,
          message: segments, raw_message: segmentsToRawMessage(segments), font: 0
        };
        if (messageType === 'group') { record.group_id = toId(p.group_id); record.user_id = this.self.user_id; }
        else { record.user_id = this.self.user_id; record.target_id = toId(p.user_id); }
        this._messages.set(String(message_id), record);
        const sentRecord = { action, params: p, message: segments, message_id, at: Date.now() };
        this.sent.push(sentRecord);
        return okResult({ message_id });
      }

      case 'send_like':
      case 'set_group_ban':
      case 'set_group_kick':
      case 'set_group_card':
      case 'set_group_leave':
      case 'set_group_whole_ban':
      case 'set_group_admin':
      case 'set_friend_add_request':
      case 'set_group_add_request':
      case 'delete_friend':
      case 'set_qq_profile':
      case 'upload_group_file':
      case 'upload_private_file':
      case 'send_poke':
      case 'group_poke':
      case 'friend_poke':
        return rec({});

      default:
        if (this._extraActions.has(action)) {
          if (action === 'fetch_ptt_text') return okResult({ text: '[mock ptt text]' });
          return rec({ mock: true, action });
        }
        return fail(C.UNSUPPORTED_CAPABILITY, `Mock 后端未实现 action「${action}」`, '请检查 action 名称，或在构造 MockOneBotBackend 时通过 extraActions 声明该扩展能力。');
    }
  }

  /* ------------------------------ 模拟入站 ------------------------------ */

  _defaultSender(evt) {
    const uid = evt.user_id;
    if (evt.message_type === 'group') {
      const members = this.groupMembers.get(String(evt.group_id)) || [];
      const m = members.find((x) => String(x.user_id) === String(uid));
      if (m) return { ...m, user_id: toId(uid), group_id: toId(evt.group_id) };
      return { user_id: toId(uid ?? 30001), nickname: `群友${uid ?? 30001}`, card: '', role: 'member' };
    }
    const f = this.friends.find((x) => String(x.user_id) === String(uid));
    return { user_id: toId(uid ?? 30001), nickname: f?.nickname ?? `用户${uid ?? 30001}` };
  }

  /**
   * 往运行时注入一个 OneBot v11 事件（模拟后端推送）。
   * message 事件会自动补全 message 段数组、raw_message、message_id、sender、time、self_id，并记入历史。
   */
  simulateEvent(event = {}) {
    if (!event || typeof event !== 'object') throw new TypeError('simulateEvent(event) 需要事件对象');
    const evt = { time: Math.floor(Date.now() / 1000), self_id: this.self.user_id, ...event };
    if (evt.post_type === undefined || evt.post_type === 'message') {
      evt.post_type = 'message';
      if (!evt.message_type) evt.message_type = evt.group_id !== undefined ? 'group' : 'private';
      if (!evt.sub_type) evt.sub_type = evt.message_type === 'group' ? 'normal' : 'friend';
      evt.message = normalizeMessageSegments(evt.message ?? evt.raw_message ?? '');
      if (evt.raw_message === undefined) evt.raw_message = segmentsToRawMessage(evt.message);
      if (evt.message_id === undefined || evt.message_id === null) evt.message_id = this._nextMessageId++;
      if (evt.font === undefined) evt.font = 0;
      if (!evt.sender) evt.sender = this._defaultSender(evt);
      if (evt.user_id === undefined) evt.user_id = evt.sender.user_id;
      const record = {
        time: evt.time, message_type: evt.message_type, message_id: evt.message_id, real_id: evt.message_id,
        sender: evt.sender, message: evt.message, raw_message: evt.raw_message, font: evt.font
      };
      if (evt.group_id !== undefined) record.group_id = evt.group_id;
      record.user_id = evt.user_id;
      this._messages.set(String(evt.message_id), record);
    }
    this._events.push(evt);
    if (this._events.length > 500) this._events.shift();
    this.emit('event', evt);
    return evt;
  }

  /** 模拟群消息。input: {group_id, user_id, message, nickname, card, role, message_id, time} */
  simulateGroupMessage(input = {}) {
    const group_id = toId(input.group_id ?? this.groups[0]?.group_id ?? 20001);
    const user_id = toId(input.user_id ?? 30001);
    const sender = input.sender ?? { user_id, nickname: input.nickname ?? `群友${user_id}`, card: input.card ?? '', role: input.role ?? 'member' };
    const evt = {
      post_type: 'message', message_type: 'group', sub_type: input.sub_type ?? 'normal',
      group_id, user_id, message: input.message ?? '', sender,
      message_id: input.message_id, time: input.time, font: input.font
    };
    if (input.raw_message !== undefined) evt.raw_message = input.raw_message;
    if (evt.message_id === undefined) delete evt.message_id;
    if (evt.time === undefined) delete evt.time;
    if (evt.font === undefined) delete evt.font;
    return this.simulateEvent(evt);
  }

  /** 模拟私聊消息。input: {user_id, message, nickname, message_id, time} */
  simulatePrivateMessage(input = {}) {
    const user_id = toId(input.user_id ?? this.friends[0]?.user_id ?? 30001);
    const sender = input.sender ?? { user_id, nickname: input.nickname ?? `用户${user_id}` };
    const evt = {
      post_type: 'message', message_type: 'private', sub_type: input.sub_type ?? 'friend',
      user_id, message: input.message ?? '', sender,
      message_id: input.message_id, time: input.time, font: input.font
    };
    if (evt.message_id === undefined) delete evt.message_id;
    if (evt.time === undefined) delete evt.time;
    if (evt.font === undefined) delete evt.font;
    return this.simulateEvent(evt);
  }

  /** 模拟拍一拍 notice（notice_type=notify, sub_type=poke）。 */
  simulatePoke(input = {}) {
    return this.simulateEvent({
      post_type: 'notice', notice_type: 'notify', sub_type: 'poke',
      group_id: input.group_id !== undefined ? toId(input.group_id) : undefined,
      user_id: toId(input.user_id ?? 30001),
      target_id: toId(input.target_id ?? this.self.user_id),
      time: input.time
    });
  }

  /** 模拟 meta_event/heartbeat。status.good 缺失用 input.good=null 模拟（不伪造 true）。 */
  simulateHeartbeat(input = {}) {
    const status = { online: input.online ?? this.online, good: input.good === undefined ? this.good : input.good };
    if (input.good === null) delete status.good;
    if (typeof input.online === 'boolean') this.online = input.online;
    if (typeof input.good === 'boolean') this.good = input.good;
    const evt = { post_type: 'meta_event', meta_event_type: 'heartbeat', status, interval: input.interval ?? 30000, time: input.time };
    if (evt.time === undefined) delete evt.time;
    return this.simulateEvent(evt);
  }

  /** 模拟 SnowLuma 扩展 notice/bot_status。sub_type: 'online' | 'offline'。 */
  simulateBotStatus(subType, time) {
    if (subType !== 'online' && subType !== 'offline') throw new TypeError("simulateBotStatus(subType) 只接受 'online' | 'offline'");
    this.online = subType === 'online';
    return this.simulateEvent({ post_type: 'notice', notice_type: 'bot_status', sub_type: subType, time });
  }

  /* ------------------------------ 断言辅助 ------------------------------ */

  getSent(action) {
    return action ? this.sent.filter((s) => s.action === action) : this.sent.slice();
  }

  clearSent() { this.sent = []; }

  getEvents() { return this._events.map((e) => ({ ...e })); }
}

export default MockOneBotBackend;
