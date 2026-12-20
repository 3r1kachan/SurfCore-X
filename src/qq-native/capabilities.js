/**
 * Native QQ 后端 —— 显式能力表与结构化错误工具。
 *
 * 设计约束：
 *  - 只声明当前真正实现的 P0 能力（纯文本消息收发 + 只读查询）；
 *  - 任何未在表里的 action 一律走结构化 UNSUPPORTED_CAPABILITY，不做猜方法名的 passthrough；
 *  - 对外的失败对象只保留 { ok:false, code, error, hint }，避免把驱动原始异常/凭据带出去。
 */
import { QQ_RUNTIME_CODES as C } from '../qq-runtime/adapter.js';

export const NATIVE_BACKEND_KIND = 'native';
export const NATIVE_BACKEND_VERSION = '0.1.0-p0';
export const NATIVE_PROTOCOL_VERSION = 'native-p0';

/** P0 声明的动作（OneBot v11 语义的子集，全部由 NativeQQBackend 真正实现）。 */
export const NATIVE_P0_ACTIONS = Object.freeze([
  'get_login_info',
  'get_status',
  'get_version_info',
  'get_friend_list',
  'get_group_list',
  'get_group_info',
  'get_group_member_list',
  'send_private_msg',
  'send_group_msg',
  'send_msg',
]);

/** P0 声明的入站事件（只读事件，不含 notice / request / meta 心跳）。 */
export const NATIVE_P0_EVENTS = Object.freeze([
  'message.private',
  'message.group',
  'meta_event.lifecycle.connect',
]);

/** 不是 OneBot action、只存在于 native 门面的登录控制能力（供 UI 展示用）。 */
export const NATIVE_CONTROL_CAPABILITIES = Object.freeze([
  'beginQrLogin',
  'pollQrLogin',
  'cancelQrLogin',
  'credentialStatus',
]);

/**
 * 每个动作的说明。kind=read 可用于只读探测；kind=write 会改变外部状态。
 * 这张表是唯一真源：NativeQQBackend 的 dispatch 只接受这里列出的 action。
 */
export const NATIVE_ACTION_TABLE = Object.freeze({
  get_login_info: Object.freeze({ kind: 'read', summary: '读取当前登录账号（仅在已登录时返回）' }),
  get_status: Object.freeze({ kind: 'read', summary: '读取 Native 会话是否在线（未登录也可用）' }),
  get_version_info: Object.freeze({ kind: 'read', summary: '读取后端名称与协议版本' }),
  get_friend_list: Object.freeze({ kind: 'read', summary: '读取好友列表（Mock 数据）' }),
  get_group_list: Object.freeze({ kind: 'read', summary: '读取群列表（Mock 数据）' }),
  get_group_info: Object.freeze({ kind: 'read', summary: '读取单个群信息' }),
  get_group_member_list: Object.freeze({ kind: 'read', summary: '读取单个群的成员列表' }),
  send_private_msg: Object.freeze({ kind: 'write', summary: '发送纯文本私聊消息' }),
  send_group_msg: Object.freeze({ kind: 'write', summary: '发送纯文本群消息' }),
  send_msg: Object.freeze({ kind: 'write', summary: '按 message_type/group_id 分派纯文本消息' }),
});

export const NATIVE_ACTION_SET = new Set(Object.keys(NATIVE_ACTION_TABLE));

/** 显式能力表（结构化、可序列化）。 */
export const NATIVE_CAPABILITY_TABLE = Object.freeze({
  backend: 'native',
  stage: 'P0',
  protocol: NATIVE_PROTOCOL_VERSION,
  offlineOnly: true,
  textOnly: true,
  actions: NATIVE_P0_ACTIONS,
  actionDetails: NATIVE_ACTION_TABLE,
  events: NATIVE_P0_EVENTS,
  nativeControl: NATIVE_CONTROL_CAPABILITIES,
  notSupported: Object.freeze([
    '图片/表情/语音等非文本消息段',
    '撤回/删除、回复引用、合并转发、戳一戳',
    '群管理、加好友/加群、点赞等写操作',
    '历史消息查询、陌生人信息、心跳/上线等完整 meta_event',
    '真实 QQ 协议与网络登录',
  ]),
});

/** Native 专属错误码；通用生命周期/门禁类继续复用 adapter.js 的 QQ_RUNTIME_* 值。 */
export const NATIVE_CODES = Object.freeze({
  NOT_STARTED: C.NOT_STARTED,
  INVALID_ARGUMENT: C.INVALID_ARGUMENT,
  UNSUPPORTED_CAPABILITY: C.UNSUPPORTED_CAPABILITY,
  LOGIN_REQUIRED: C.LOGIN_REQUIRED,
  TIMEOUT: C.TIMEOUT,
  ABORTED: C.ABORTED,
  REQUEST_FAILED: C.REQUEST_FAILED,
  INVALID_RESPONSE: C.INVALID_RESPONSE,
  BACKEND_START_FAILED: C.BACKEND_START_FAILED,
  BACKEND_DISCONNECTED: C.BACKEND_DISCONNECTED,
  /** 二维码/登录状态机不允许当前操作。 */
  QR_STATE: 'QQ_NATIVE_QR_STATE',
  /** 二维码已过期（包括懒过期触发）。 */
  QR_EXPIRED: 'QQ_NATIVE_QR_EXPIRED',
  /** 扫码被拒绝。 */
  LOGIN_REJECTED: 'QQ_NATIVE_LOGIN_REJECTED',
  /** 确认后登录失败。 */
  LOGIN_FAILED: 'QQ_NATIVE_LOGIN_FAILED',
  /** 在线后被踢/连接断开。 */
  DISCONNECTED: 'QQ_NATIVE_DISCONNECTED',
  /** 协议驱动调用失败（驱动返回失败或抛异常）。 */
  DRIVER_FAILED: 'QQ_NATIVE_DRIVER_FAILED',
  /** 驱动返回了不符合契约的数据。 */
  PROTOCOL_VIOLATION: 'QQ_NATIVE_PROTOCOL_VIOLATION',
  /** 非纯文本消息段。 */
  UNSUPPORTED_MESSAGE_SEGMENT: 'QQ_NATIVE_UNSUPPORTED_MESSAGE_SEGMENT',
  /** Mock 群不存在。 */
  GROUP_NOT_FOUND: 'QQ_NATIVE_GROUP_NOT_FOUND',
  /** 预留：真实协议核心尚未实现的能力。 */
  NOT_IMPLEMENTED: 'QQ_NATIVE_NOT_IMPLEMENTED',
});

const MAX_ERROR_TEXT = 600;

function clipText(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.length > MAX_ERROR_TEXT ? `${trimmed.slice(0, MAX_ERROR_TEXT)}…` : trimmed;
}

/**
 * 统一的 native 失败对象：严格只有 ok/code/error/hint 四个字段。
 * 不接受调用方传入的额外属性（避免把 token 等夹带出去）。
 */
export function nativeFail(code, error, hint, extra = undefined) {
  const out = {
    ok: false,
    code: clipText(code, NATIVE_CODES.REQUEST_FAILED),
    error: clipText(error, 'Native QQ 操作失败'),
    hint: clipText(hint, '请检查 Native 后端状态后重试。'),
  };
  // extra 只允许并入白名单里的可公开字段（例如 err.extra 中的非敏感数字），
  // 这里坚持不合并，保留严格四字段契约；需要附加数据请走 result.data。
  void extra;
  return out;
}

/**
 * 把驱动返回的失败对象/异常收敛成四字段失败对象。
 * 只信任 QQ_* 错误码；error 取 message 或 fallback；绝不带 stack 或其余字段。
 */
export function sanitizeFailure(input, defaults = {}) {
  const dCode = defaults.code || NATIVE_CODES.REQUEST_FAILED;
  const dError = defaults.error || 'Native QQ 操作失败';
  const dHint = defaults.hint || '请检查 Native 后端状态后重试。';
  let code = dCode;
  let error = dError;
  let hint = dHint;
  if (typeof input === 'string') {
    error = clipText(input, dError);
  } else if (input && typeof input === 'object') {
    if (typeof input.code === 'string' && /^QQ_[A-Z0-9_]+$/.test(input.code)) code = input.code;
    error = clipText(input.error, clipText(input.message, dError));
    hint = clipText(input.hint, dHint);
  } else if (input instanceof Error) {
    error = clipText(input.message, dError);
  }
  return { ok: false, code, error, hint };
}

/** 构造"未声明能力"的结构化错误。 */
export function unsupportedNativeAction(action) {
  const name = typeof action === 'string' && action.trim() ? action.trim() : '(空 action)';
  return nativeFail(
    NATIVE_CODES.UNSUPPORTED_CAPABILITY,
    `Native QQ P0 未声明能力「${name}」`,
    '当前仅支持纯文本 P0 动作：get_status、get_login_info、get_version_info、读好友/群/群成员、send_private_msg / send_group_msg / send_msg。请改用已声明动作或等待后续阶段。',
  );
}

/** P0 动作/事件表（对外返回副本，调用方改动不会污染内部真源）。 */
export function describeNativeCapabilities() {
  return {
    backend: NATIVE_BACKEND_KIND,
    version: NATIVE_BACKEND_VERSION,
    stage: NATIVE_CAPABILITY_TABLE.stage,
    protocol: NATIVE_PROTOCOL_VERSION,
    offlineOnly: true,
    textOnly: true,
    actions: [...NATIVE_P0_ACTIONS],
    actionDetails: Object.fromEntries(
      Object.entries(NATIVE_ACTION_TABLE).map(([name, detail]) => [name, { ...detail }]),
    ),
    events: [...NATIVE_P0_EVENTS],
    nativeControl: [...NATIVE_CONTROL_CAPABILITIES],
    notSupported: [...NATIVE_CAPABILITY_TABLE.notSupported],
  };
}

export function isNativeActionDeclared(action) {
  return typeof action === 'string' && NATIVE_ACTION_SET.has(action);
}

export function isNativeEventDeclared(eventType) {
  return typeof eventType === 'string' && NATIVE_P0_EVENTS.includes(eventType);
}
