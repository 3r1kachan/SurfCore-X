// 非 legacy 后端（external-onebot / mock）的 bot 适配器。
//
// 为什么需要：main.js 的历史代码按 @snowluma/sdk 的 SnowLumaWebSocketClient 写法使用
// `bot`（事件订阅 + sendGroupMessage/getGroupInfo 等糖方法）。当 qq.backend 指向外部
// OneBot 或 mock 时，没有 SnowLuma 客户端对象，但仍要有人把同一批事件/动作接起来。
// 本适配器只实现 main.js 与 bridge 实际用到的子集：事件走 engine 的 OneBot 事件流，
// 动作全部走 engine.request()（raw/call 成功返回 OneBot data、失败抛 QQEngineError；
// request 成功返回 data、失败返回 {status:'failed', code, hint} 信封且不抛）。
//
// 只依赖 Node 内置，不引入 @snowluma/sdk。

function normalizeMessage(input) {
  if (typeof input === 'string') return input;
  if (input && typeof input === 'object' && typeof input.toSegments === 'function') {
    try { return input.toSegments(); } catch { /* fall through */ }
  }
  if (Array.isArray(input)) return input;
  return input == null ? [] : [input];
}

function timeoutOpts(options) {
  const out = {};
  if (!options || typeof options !== 'object') return out;
  if (Number.isFinite(options.timeoutMs)) out.timeoutMs = options.timeoutMs;
  if (options.signal) out.signal = options.signal;
  // 按次显式授权必须透传到 engine.request → core.request；否则调用方传了也永远无效。
  // allowUnknown 只在 core 内消费（不会转给后端）；probe 只放行 3 个只读探针；__probe 只用于记账分类。
  if (options.allowUnknown === true) out.allowUnknown = true;
  if (options.probe === true) out.probe = true;
  if (options.__probe === true) out.__probe = true;
  return out;
}

export function createEngineBotAdapter({ engine, config = {}, log = null } = {}) {
  if (!engine || typeof engine.request !== 'function' || typeof engine.on !== 'function') {
    throw new Error('createEngineBotAdapter 需要一个 QQEngine（含 request/on）');
  }
  const logger = typeof log === 'function' ? log : null;
  const backendKind = engine.backend || config?.qq?.backend || 'external-onebot';

  const lifecycle = new Map(); // open | close | error
  const eventHandlers = new Set();
  const privateHandlers = new Set();
  const groupHandlers = new Set();
  const botStatusHandlers = new Set();
  const noticeHandlers = new Set(); // { type: string|null, handler }
  const unsubs = [];
  let connected = false;
  let wiped = false;

  function addLifecycle(name, handler) {
    if (typeof handler !== 'function') return () => {};
    let set = lifecycle.get(name);
    if (!set) { set = new Set(); lifecycle.set(name, set); }
    set.add(handler);
    return () => set.delete(handler);
  }

  function emitLifecycle(name, ...args) {
    const set = lifecycle.get(name);
    if (!set) return;
    for (const handler of [...set]) {
      try {
        const ret = handler(...args);
        if (ret && typeof ret.then === 'function') ret.catch((err) => logger?.(`[engine-bot] ${name} 监听器出错：${err?.message ?? err}`));
      } catch (err) {
        logger?.(`[engine-bot] ${name} 监听器出错：${err?.message ?? err}`);
      }
    }
  }

  function safeCall(handler, arg, label) {
    try {
      const ret = handler(arg);
      if (ret && typeof ret.then === 'function') ret.catch((err) => logger?.(`[engine-bot] ${label} 监听器出错：${err?.message ?? err}`));
    } catch (err) {
      logger?.(`[engine-bot] ${label} 监听器出错：${err?.message ?? err}`);
    }
  }

  function dispatchEvent(evt) {
    if (!evt || typeof evt !== 'object') return;
    for (const h of [...eventHandlers]) safeCall(h, evt, 'event');
    const post = evt.post_type;
    if (post === 'message' && evt.message_type === 'private') {
      for (const h of [...privateHandlers]) safeCall(h, evt, 'private');
    } else if (post === 'message' && evt.message_type === 'group') {
      for (const h of [...groupHandlers]) safeCall(h, evt, 'group');
    } else if (post === 'notice') {
      if (evt.notice_type === 'bot_status') {
        for (const h of [...botStatusHandlers]) safeCall(h, evt, 'bot_status');
      }
      for (const entry of [...noticeHandlers]) {
        if (!entry.type || entry.type === evt.notice_type) safeCall(entry.handler, evt, `notice/${entry.type || '*'}`);
      }
    }
  }

  function syncConnectedStatus(st) {
    const now = st && st.connected === true;
    if (now === connected) return;
    connected = now;
    if (connected) emitLifecycle('open');
    else emitLifecycle('close', { code: 1006, reason: (st && (st.downReason || st.lastError?.error)) || 'backend disconnected' });
  }

  if (typeof engine.on === 'function') {
    const u1 = engine.on('event', (evt) => dispatchEvent(evt));
    if (typeof u1 === 'function') unsubs.push(u1);
    const u2 = engine.on('status', (st) => syncConnectedStatus(st));
    if (typeof u2 === 'function') unsubs.push(u2);
    const u3 = engine.on('disconnect', (info) => {
      if (!connected) return;
      connected = false;
      emitLifecycle('close', { code: info?.code ?? 1006, reason: info?.reason || info?.error || 'disconnect' });
    });
    if (typeof u3 === 'function') unsubs.push(u3);
    const u4 = engine.on('listener_error', (info) => {
      const err = new Error(info?.error || 'QQ 后端监听器出错');
      err.code = info?.event || 'ENGINE_LISTENER_ERROR';
      emitLifecycle('error', err);
    });
    if (typeof u4 === 'function') unsubs.push(u4);
  }

  function syncInitialStatus() {
    try {
      if (typeof engine.status === 'function') syncConnectedStatus(engine.status());
    } catch { /* ignore */ }
  }
  syncInitialStatus();

  async function request(action, params = {}, options = {}) {
    try {
      const data = await engine.request(action, params ?? {}, timeoutOpts(options));
      return { status: 'ok', retcode: 0, data, wording: '' };
    } catch (err) {
      const extra = err && err.extra && typeof err.extra === 'object' ? err.extra : {};
      const retcode = Number.isFinite(extra.retcode) ? extra.retcode
        : (Number.isFinite(err?.retcode) ? err.retcode : 1);
      return {
        status: 'failed',
        retcode,
        wording: err?.message || String(err),
        data: null,
        code: err?.code || 'QQ_ENGINE_REQUEST_FAILED',
        hint: err?.hint || '',
      };
    }
  }

  async function call(action, params = {}, options = {}) {
    return engine.request(action, params ?? {}, timeoutOpts(options));
  }

  const url = config?.qq?.wsUrl || config?.qq?.httpUrl || '';

  return {
    backendKind,
    url,
    accessToken: undefined,
    get isConnected() {
      try {
        const st = typeof engine.status === 'function' ? engine.status() : null;
        return st ? st.connected === true : connected;
      } catch { return connected; }
    },
    connect() {
      if (wiped) { wiped = false; }
      return Promise.resolve()
        .then(() => engine.start())
        .then((st) => { syncConnectedStatus(st); return st; })
        .catch((err) => {
          emitLifecycle('error', err);
          throw err;
        });
    },
    close() {
      wiped = true;
      try {
        const p = engine.stop();
        if (p && typeof p.catch === 'function') p.catch((err) => logger?.(`[engine-bot] 关闭引擎失败：${err?.message ?? err}`));
      } catch (err) {
        logger?.(`[engine-bot] 关闭引擎失败：${err?.message ?? err}`);
      }
    },
    dispose() {
      wiped = true;
      for (const u of unsubs) { try { if (typeof u === 'function') u(); } catch { /* ignore */ } }
      unsubs.length = 0;
    },
    request,
    call,
    raw: call,
    rawResponse: request,

    on(event, handler) { return addLifecycle(String(event), handler); },
    off(event, handler) {
      const set = lifecycle.get(String(event));
      if (set && handler) set.delete(handler);
    },
    once(event, handler) {
      if (typeof handler !== 'function') return () => {};
      const wrapper = (...args) => { this.off(event, wrapper); handler(...args); };
      return addLifecycle(String(event), wrapper);
    },
    onEvent(handler) {
      if (typeof handler === 'function') eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },
    onPrivateMessage(handler) {
      if (typeof handler === 'function') privateHandlers.add(handler);
      return () => privateHandlers.delete(handler);
    },
    onGroupMessage(handler) {
      if (typeof handler === 'function') groupHandlers.add(handler);
      return () => groupHandlers.delete(handler);
    },
    onNotice(typeOrHandler, maybeHandler) {
      let type = null;
      let handler = typeOrHandler;
      if (typeof typeOrHandler === 'string') { type = typeOrHandler; handler = maybeHandler; }
      if (typeof handler !== 'function') return () => {};
      const entry = { type, handler };
      noticeHandlers.add(entry);
      return () => noticeHandlers.delete(entry);
    },
    onBotStatus(handler) {
      if (typeof handler === 'function') botStatusHandlers.add(handler);
      return () => botStatusHandlers.delete(handler);
    },
    onMessage(handler) {
      if (typeof handler !== 'function') return () => {};
      const wrapper = (evt) => { if (evt.post_type === 'message' || evt.post_type === 'message_sent') handler(evt); };
      eventHandlers.add(wrapper);
      return () => eventHandlers.delete(wrapper);
    },

    getLoginInfo(options) { return call('get_login_info', {}, options); },
    getStatus(options) { return call('get_status', {}, options); },
    getVersionInfo(options) { return call('get_version_info', {}, options); },
    canSendImage(options) { return call('can_send_image', {}, options); },
    canSendRecord(options) { return call('can_send_record', {}, options); },
    sendMsg(params, options) {
      return call('send_msg', { ...(params || {}), message: normalizeMessage(params?.message) }, options);
    },
    sendPrivateMessage(userId, message, options) {
      const p = { user_id: userId, message: normalizeMessage(message) };
      if (options && options.autoEscape !== undefined) p.auto_escape = options.autoEscape;
      return call('send_private_msg', p, options);
    },
    sendGroupMessage(groupId, message, options) {
      const p = { group_id: groupId, message: normalizeMessage(message) };
      if (options && options.autoEscape !== undefined) p.auto_escape = options.autoEscape;
      return call('send_group_msg', p, options);
    },
    getMessage(messageId, options) { return call('get_msg', { message_id: messageId }, options); },
    deleteMessage(messageId, options) { return call('delete_msg', { message_id: messageId }, options); },
    getFriendList(options) { return call('get_friend_list', {}, options); },
    getStrangerInfo(userId, options) { return call('get_stranger_info', { user_id: userId }, options); },
    getGroupList(options) {
      return call('get_group_list', options && options.noCache !== undefined ? { no_cache: options.noCache } : {}, options);
    },
    getGroupInfo(groupId, options) {
      return call('get_group_info', {
        group_id: groupId,
        ...(options && options.noCache !== undefined ? { no_cache: options.noCache } : {}),
      }, options);
    },
    getGroupMemberList(groupId, options) {
      return call('get_group_member_list', {
        group_id: groupId,
        ...(options && options.noCache !== undefined ? { no_cache: options.noCache } : {}),
      }, options);
    },
    getGroupMemberInfo(groupId, userId, options) {
      return call('get_group_member_info', {
        group_id: groupId,
        user_id: userId,
        ...(options && options.noCache !== undefined ? { no_cache: options.noCache } : {}),
      }, options);
    },
    getImage(params, options) { return call('get_image', params || {}, options); },
    fetchFaceEntity(faceId, options = {}) {
      return call('fetch_face_entity', { face_id: faceId, refresh: options?.refresh ?? false }, options);
    },
    getForwardMessage(params, options) { return call('get_forward_msg', params || {}, options); },
    groupPoke(groupId, userId, options) {
      return call('group_poke', { group_id: groupId, user_id: userId }, options);
    },
    friendPoke(userId, options) {
      return call('friend_poke', { user_id: userId, ...(options?.targetId !== undefined ? { target_id: options.targetId } : {}) }, options);
    },
    sendPoke(userId, options) {
      return call('send_poke', { user_id: userId, ...(options?.groupId !== undefined ? { group_id: options.groupId } : {}) }, options);
    },
    setGroupBan(groupId, userId, duration, options) {
      return call('set_group_ban', { group_id: groupId, user_id: userId, duration }, options);
    },
    setGroupKick(groupId, userId, options) {
      return call('set_group_kick', {
        group_id: groupId,
        user_id: userId,
        reject_add_request: options?.rejectAddRequest,
      }, options);
    },
    setFriendRemark(userId, remark, options) {
      return call('set_friend_remark', { user_id: userId, remark }, options);
    },
    sendLike(userId, times = 1, options) {
      return call('send_like', { user_id: userId, times }, options);
    },
    deleteFriend(userId, options) {
      return call('delete_friend', { user_id: userId, block: options?.block }, options);
    },
    setQqProfile(params, options) {
      return call('set_qq_profile', {
        nickname: params?.nickname,
        personal_note: params?.personalNote,
        ...(params?.sex !== undefined ? { sex: params.sex } : {}),
      }, options);
    },
  };
}

export default createEngineBotAdapter;
