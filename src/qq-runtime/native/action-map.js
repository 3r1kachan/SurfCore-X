/**
 * W1-05 Native QQ worker —— 宿主与子进程共享的静态契约（仅离线/mock）。
 *
 * 这个文件是「宿主 → worker」唯一的动作真源：
 *   - OneBot 动作名（get_status 等）→ worker RPC 方法（backend.getStatus 等）
 *   - IPC 版本、帧类型、限长常量、结构化错误码
 * 宿主（ipc-client/supervisor/backend）与 worker（ipc-server/rpc-router/entry）都 import 它，
 * 改协议只改这里，避免两边各自维护一份字符串而悄悄漂移。
 *
 * 注意：本文件不 import 任何网络/系统模块；也不得读取 process.env/凭据。
 */

import { QQ_RUNTIME_CODES as C } from '../adapter.js';

/** IPC 信封版本（帧字段 `v`）与握手协商的契约版本。两者同步升级。 */
export const NATIVE_IPC_VERSION = 1;

/** 仅用于握手回包的自我标识，便于诊断哪一类 worker 在应答。 */
export const NATIVE_WORKER_NAME = 'qq-native-worker';
export const NATIVE_WORKER_MODE = 'mock-offline';

/**
 * 所有边界都在这里写死。宿主和 worker 各自还会允许构造参数覆盖（测试用），
 * 但默认值只来自这一份。
 */
export const NATIVE_IPC_LIMITS = Object.freeze({
  /** 单条帧（JSON + 换行）最大字节数。 */
  maxMessageBytes: 128 * 1024,
  /** 任意字符串字段最大字符数（method / action / error 文本等）。 */
  maxStringLength: 16 * 1024,
  /** 对象键名最大字符数。 */
  maxKeyLength: 128,
  /** 帧/参数对象最大嵌套深度。 */
  maxDepth: 6,
  /** 宿主同时在途的 RPC 请求上限。 */
  maxPending: 16,
  /** worker 侧同时在执行的 RPC 上限（超限回 BUSY，不再排队）。 */
  maxInflight: 8,
  /** 单次 RPC 允许的最大 deadline。 */
  maxTimeoutMs: 60 * 1000,
  /** 单次 RPC 默认 deadline。 */
  defaultRequestTimeoutMs: 5 * 1000,
  /** supervisor.stop 的默认总预算（shutdown → terminate → kill）。 */
  defaultStopTimeoutMs: 4 * 1000,
  /** supervisor.start 握手的默认 deadline。 */
  handshakeTimeoutMs: 5 * 1000,
  /** stderr 诊断只保留尾部这些字节。 */
  stderrTailBytes: 2048,
});

/** 帧类型：只有这三类会出现在线上；其它一律视为协议违规。 */
export const NATIVE_IPC_KINDS = Object.freeze({
  REQUEST: 'req',
  RESPONSE: 'res',
  EVENT: 'evt',
});

/** worker RPC 方法名（宿主→worker 的允许清单）。 */
export const NATIVE_IPC_METHODS = Object.freeze({
  HANDSHAKE: 'worker.handshake',
  PING: 'worker.ping',
  SHUTDOWN: 'worker.shutdown',
  BACKEND_START: 'backend.start',
  BACKEND_STOP: 'backend.stop',
  BACKEND_STATE: 'backend.state',
  BACKEND_GET_STATUS: 'backend.getStatus',
  BACKEND_GET_VERSION_INFO: 'backend.getVersionInfo',
});

/** 宿主→worker 的请求方法白名单（握手 + 后端控制/只读探测）。 */
export const NATIVE_IPC_HOST_METHODS = Object.freeze([
  NATIVE_IPC_METHODS.HANDSHAKE,
  NATIVE_IPC_METHODS.PING,
  NATIVE_IPC_METHODS.SHUTDOWN,
  NATIVE_IPC_METHODS.BACKEND_START,
  NATIVE_IPC_METHODS.BACKEND_STOP,
  NATIVE_IPC_METHODS.BACKEND_STATE,
  NATIVE_IPC_METHODS.BACKEND_GET_STATUS,
  NATIVE_IPC_METHODS.BACKEND_GET_VERSION_INFO,
]);

/** worker→宿主 的事件类型白名单（payload 仍需 events.js 二次脱敏）。 */
export const NATIVE_EVENT_TYPES = Object.freeze(['status', 'session', 'qr', 'event', 'log']);

/**
 * Native worker 层专属错误码。旧 runtime 码（TIMEOUT/ABORTED/NOT_STARTED…）继续用 adapter.js 的 C.*，
 * 这里只新增 IPC/子进程专属的。值以 `QQ_NATIVE_` 开头，避免和真实 QQ 的运行时错误混淆。
 */
export const NATIVE_WORKER_CODES = Object.freeze({
  WORKER_START_FAILED: 'QQ_NATIVE_WORKER_START_FAILED',
  WORKER_STOP_FAILED: 'QQ_NATIVE_WORKER_STOP_FAILED',
  WORKER_UNAVAILABLE: 'QQ_NATIVE_WORKER_UNAVAILABLE',
  WORKER_EXITED: 'QQ_NATIVE_WORKER_EXITED',
  WORKER_PATH_UNSAFE: 'QQ_NATIVE_WORKER_PATH_UNSAFE',
  WORKER_PATH_MISSING: 'QQ_NATIVE_WORKER_PATH_MISSING',
  IPC_VERSION_MISMATCH: 'QQ_NATIVE_IPC_VERSION_MISMATCH',
  IPC_MESSAGE_TOO_LARGE: 'QQ_NATIVE_IPC_MESSAGE_TOO_LARGE',
  IPC_PROTOCOL_VIOLATION: 'QQ_NATIVE_IPC_PROTOCOL_VIOLATION',
  IPC_BUSY: 'QQ_NATIVE_IPC_BUSY',
  IPC_UNKNOWN_METHOD: 'QQ_NATIVE_IPC_UNKNOWN_METHOD',
  WORKER_HANDLER_FAILED: 'QQ_NATIVE_WORKER_HANDLER_FAILED',
  WORKER_INVALID_RESPONSE: 'QQ_NATIVE_WORKER_INVALID_RESPONSE',
  // 复用 runtime 已有码，保持核心层对「超时/取消/非支持」的语义识别。
  IPC_TIMEOUT: C.TIMEOUT,
  IPC_ABORTED: C.ABORTED,
  WORKER_NOT_STARTED: C.NOT_STARTED,
  WORKER_LOGIN_REQUIRED: C.LOGIN_REQUIRED,
  WORKER_UNSUPPORTED: C.UNSUPPORTED_CAPABILITY,
});

/**
 * OneBot 动作名 → worker RPC 方法映射（W1-05 只开放两条只读探测）。
 * 这里定的是「宿主 allowlist」；worker 的 RpcRouter 另有自己的方法白名单，
 * 两边都显式声明过才放行。
 */
export const NATIVE_ACTION_MAP = Object.freeze({
  get_status: Object.freeze({ method: NATIVE_IPC_METHODS.BACKEND_GET_STATUS, kind: 'read' }),
  get_version_info: Object.freeze({ method: NATIVE_IPC_METHODS.BACKEND_GET_VERSION_INFO, kind: 'read' }),
});

/** 宿主对 core 声明的 supportedActions（只读，顺序稳定）。 */
export const NATIVE_WORKER_SUPPORTED_ACTIONS = Object.freeze(Object.keys(NATIVE_ACTION_MAP));

/** 解析一个动作名；未登记返回 null（调用方决定给 unsupportedNativeAction 还是别的失败）。 */
export function resolveNativeAction(action) {
  if (typeof action !== 'string' || action.length === 0) return null;
  if (!Object.prototype.hasOwnProperty.call(NATIVE_ACTION_MAP, action)) return null;
  return NATIVE_ACTION_MAP[action];
}

/** 普通对象（不是数组/null/类实例）。帧与 params 都必须是普通对象。 */
export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** 安全整数且 non-negative（用于 id / gen）。 */
export function isSafeNonNegativeInteger(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** 正整数（用于 timeout/limit）。 */
export function isPositiveFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** 把任意未知值压成单行、限长的诊断字符串（不泄露对象内部结构）。 */
export function shortText(value, max = 300) {
  let text;
  if (typeof value === 'string') text = value;
  else if (value instanceof Error) text = value.message || value.name || 'Error';
  else {
    try {
      text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
    } catch {
      text = 'unprintable';
    }
  }
  text = String(text).replace(/\s+/g, ' ').trim();
  if (!text) text = 'unknown error';
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** 结构化失败：永远只包含 {ok:false, code, error, hint} 四个字段（hint 必须非空）。 */
export function nativeFailure(code, error, hint) {
  return {
    ok: false,
    code: typeof code === 'string' && code ? code : NATIVE_WORKER_CODES.WORKER_HANDLER_FAILED,
    error: shortText(error || 'native worker 请求失败', 500),
    hint: shortText(hint || '请稍后重试；若仍失败，请查看 SurfCore-X 日志中的 native worker 诊断。', 400),
  };
}
