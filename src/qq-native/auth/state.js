/**
 * Native QQ —— 登录状态机的规范词汇 / 迁移表 / 结构化错误 / 身份自检纯函数。
 *
 * 这里是 auth 状态机的"契约层"：只含声明式常量与纯函数，不读写文件、不发网络、
 * 不注册定时器、不打印日志。`session.js` 在其上叠加旧版 `state` 字段以保持向后兼容；
 * 对外的规范字段是 `loginState`（8 值）与 `lastAuthError`（QQ_RUNTIME_* 错误码）。
 */
import { normalizeNativeId } from '../protocol.js';

/** 契约 §1.3 的登录态（8 个）。lifecycle 与 loginState 正交，不在此表内混用。 */
export const AUTH_LOGIN_STATES = Object.freeze([
  'idle', 'qr-ready', 'scanned', 'confirmed', 'expired', 'failed', 'logged-in', 'logged-out',
]);

/** 与登录态正交的后端生命周期（供 session 快照使用）。 */
export const AUTH_LIFECYCLE_STATES = Object.freeze(['stopped', 'starting', 'running', 'stopping', 'faulted']);

/** 登录态变化事件的类型名（契约：x.surfcore.login_state）。 */
export const AUTH_LOGIN_STATE_EVENT = 'x.surfcore.login_state';

/** 规范化登录态迁移（from === to 幂等；不在此表的迁移一律非法）。 */
export const AUTH_LOGIN_TRANSITIONS = Object.freeze({
  idle: Object.freeze(['qr-ready', 'failed', 'logged-out']),
  'qr-ready': Object.freeze(['qr-ready', 'scanned', 'expired', 'failed', 'logged-out', 'idle']),
  scanned: Object.freeze(['scanned', 'confirmed', 'expired', 'failed', 'logged-out', 'idle']),
  confirmed: Object.freeze(['confirmed', 'logged-in', 'expired', 'failed', 'logged-out', 'idle']),
  expired: Object.freeze(['expired', 'qr-ready', 'failed', 'logged-out', 'idle']),
  failed: Object.freeze(['failed', 'qr-ready', 'logged-out', 'idle']),
  'logged-in': Object.freeze(['logged-in', 'logged-out', 'failed']),
  'logged-out': Object.freeze(['logged-out', 'idle', 'qr-ready', 'failed']),
});

export function canAuthLoginTransition(from, to) {
  if (from === to && AUTH_LOGIN_STATES.includes(from)) return true;
  return Array.isArray(AUTH_LOGIN_TRANSITIONS[from]) && AUTH_LOGIN_TRANSITIONS[from].includes(to);
}

/** 旧版 session.state 到规范 loginState 的映射（仅用于兼容层的默认值）。 */
export const LEGACY_SESSION_TO_LOGIN_STATE = Object.freeze({
  idle: 'idle',
  'qr-ready': 'qr-ready',
  scanned: 'scanned',
  confirmed: 'confirmed',
  rejected: 'failed',
  expired: 'expired',
  online: 'logged-in',
  stopped: 'logged-out',
  failed: 'failed',
});

export function legacySessionStateToLoginState(state, fallback = 'failed') {
  const mapped = LEGACY_SESSION_TO_LOGIN_STATE[state];
  return mapped ?? (AUTH_LOGIN_STATES.includes(fallback) ? fallback : 'failed');
}

/**
 * 规范错误码（QQ_RUNTIME_ 前缀，与契约 §1.3 / qq-runtime/adapter.js 对齐）。
 * 这里用字面量而不是从 adapter.js 导入，避免 auth 状态机被宿主运行时耦合。
 */
export const AUTH_ERROR_CODES = Object.freeze({
  QR_EXPIRED: 'QQ_RUNTIME_QR_EXPIRED',
  QR_CANCELLED: 'QQ_RUNTIME_QR_CANCELLED',
  LOGIN_FAILED: 'QQ_RUNTIME_LOGIN_FAILED',
  SESSION_EXPIRED: 'QQ_RUNTIME_SESSION_EXPIRED',
  ACCOUNT_MISMATCH: 'QQ_RUNTIME_ACCOUNT_MISMATCH',
  LOGIN_REQUIRED: 'QQ_RUNTIME_LOGIN_REQUIRED',
  AUTH_FAILED: 'QQ_RUNTIME_AUTH_FAILED',
  VERIFICATION_REQUIRED: 'QQ_RUNTIME_VERIFICATION_REQUIRED',
  OFFLINE: 'QQ_RUNTIME_OFFLINE',
  NOT_STARTED: 'QQ_RUNTIME_NOT_STARTED',
  INVALID_RESPONSE: 'QQ_RUNTIME_INVALID_RESPONSE',
  TIMEOUT: 'QQ_RUNTIME_TIMEOUT',
  CANCELLED: 'QQ_RUNTIME_CANCELLED',
  UPSTREAM_ERROR: 'QQ_RUNTIME_UPSTREAM_ERROR',
  BACKEND_DISCONNECTED: 'QQ_RUNTIME_BACKEND_DISCONNECTED',
  UNSUPPORTED_CAPABILITY: 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY',
  INVALID_PARAMS: 'QQ_RUNTIME_INVALID_PARAMS',
});

/** 每个规范错误码的默认可读文案（error=哪里失败，hint=下一步）。 */
export const AUTH_FAILURE_DEFAULTS = Object.freeze({
  [AUTH_ERROR_CODES.QR_EXPIRED]: Object.freeze({
    error: 'QQ 登录二维码已过期',
    hint: '请重新调用 beginQrLogin() 获取新的二维码并扫码。',
  }),
  [AUTH_ERROR_CODES.QR_CANCELLED]: Object.freeze({
    error: 'QQ 扫码登录已取消',
    hint: '如仍需登录，请重新调用 beginQrLogin() 获取新的二维码并扫码。',
  }),
  [AUTH_ERROR_CODES.LOGIN_FAILED]: Object.freeze({
    error: 'QQ 扫码登录失败',
    hint: '请重新调用 beginQrLogin() 获取新的二维码后重试；若仍失败，请检查网络或稍后再试。',
  }),
  [AUTH_ERROR_CODES.SESSION_EXPIRED]: Object.freeze({
    error: 'QQ 登录会话已失效',
    hint: '请重新调用 beginQrLogin() 完成扫码登录。',
  }),
  [AUTH_ERROR_CODES.ACCOUNT_MISMATCH]: Object.freeze({
    error: '扫码登录的 QQ 账号与当前会话绑定的账号不一致',
    hint: '已拒绝本次登录且未改动本地凭据。如确认要切换账号，请先调用 confirmAccountSwitch()，再重新 start() 并扫码登录；否则请在手机 QQ 上使用原账号扫码。',
  }),
  [AUTH_ERROR_CODES.LOGIN_REQUIRED]: Object.freeze({
    error: '当前尚未登录 QQ',
    hint: '请先调用 beginQrLogin() 完成扫码登录。',
  }),
  [AUTH_ERROR_CODES.AUTH_FAILED]: Object.freeze({
    error: 'QQ 登录鉴权失败',
    hint: '请重新扫码登录；若仍失败，请检查账号状态或凭据仓后重试。',
  }),
  [AUTH_ERROR_CODES.VERIFICATION_REQUIRED]: Object.freeze({
    error: 'QQ 登录需要完成额外验证',
    hint: '请按手机 QQ 提示完成验证后，重新调用 beginQrLogin() 获取二维码。',
  }),
  [AUTH_ERROR_CODES.OFFLINE]: Object.freeze({
    error: 'QQ 后端当前离线',
    hint: '请先调用 start() 启动 QQ 后端后再进行登录。',
  }),
  [AUTH_ERROR_CODES.NOT_STARTED]: Object.freeze({
    error: 'QQ 后端尚未启动',
    hint: '请先调用 start() 启动后端后再获取登录二维码。',
  }),
  [AUTH_ERROR_CODES.INVALID_RESPONSE]: Object.freeze({
    error: '协议驱动返回了不符合登录契约的数据',
    hint: '请检查协议驱动实现（qr.create / qr.poll / login success 事件）后重试。',
  }),
  [AUTH_ERROR_CODES.TIMEOUT]: Object.freeze({
    error: 'QQ 登录操作超时',
    hint: '请稍后重试；若持续超时，请检查网络或协议驱动状态。',
  }),
  [AUTH_ERROR_CODES.CANCELLED]: Object.freeze({
    error: 'QQ 登录操作已取消',
    hint: '请重新调用 beginQrLogin() 获取二维码后再试。',
  }),
  [AUTH_ERROR_CODES.UPSTREAM_ERROR]: Object.freeze({
    error: 'QQ 登录服务暂时不可用',
    hint: '请稍后重试；若仍失败，请检查协议驱动状态。',
  }),
  [AUTH_ERROR_CODES.BACKEND_DISCONNECTED]: Object.freeze({
    error: 'QQ 后端连接已断开',
    hint: '请重新 start() 后端并完成扫码登录。',
  }),
  [AUTH_ERROR_CODES.UNSUPPORTED_CAPABILITY]: Object.freeze({
    error: '当前协议驱动不支持该登录操作',
    hint: '请更新或更换支持二维码登录的协议驱动后重试。',
  }),
  [AUTH_ERROR_CODES.INVALID_PARAMS]: Object.freeze({
    error: '登录操作参数不合法',
    hint: '请检查调用参数（例如 expectedSelfId 必须是合法的 QQ 号）后重试。',
  }),
});

const MAX_AUTH_TEXT = 600;

function authText(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.length > MAX_AUTH_TEXT ? `${trimmed.slice(0, MAX_AUTH_TEXT)}…` : trimmed;
}

/** 规范失败对象：严格 {ok:false,code,error,hint}，三个可读字段都非空。 */
export function authFail(code, error, hint) {
  const normalized = typeof code === 'string' && code.startsWith('QQ_RUNTIME_') ? code : AUTH_ERROR_CODES.LOGIN_FAILED;
  const defaults = AUTH_FAILURE_DEFAULTS[normalized] ?? AUTH_FAILURE_DEFAULTS[AUTH_ERROR_CODES.LOGIN_FAILED];
  return {
    ok: false,
    code: normalized,
    error: authText(error, defaults.error),
    hint: authText(hint, defaults.hint),
  };
}

/** 旧 native 错误码 → 规范 QQ_RUNTIME_* 错误码。 */
export const LEGACY_NATIVE_ERROR_TO_AUTH = Object.freeze({
  QQ_NATIVE_QR_STATE: AUTH_ERROR_CODES.LOGIN_REQUIRED,
  QQ_NATIVE_QR_EXPIRED: AUTH_ERROR_CODES.QR_EXPIRED,
  QQ_NATIVE_LOGIN_REJECTED: AUTH_ERROR_CODES.LOGIN_FAILED,
  QQ_NATIVE_LOGIN_FAILED: AUTH_ERROR_CODES.LOGIN_FAILED,
  QQ_NATIVE_DISCONNECTED: AUTH_ERROR_CODES.SESSION_EXPIRED,
  QQ_NATIVE_DRIVER_FAILED: AUTH_ERROR_CODES.UPSTREAM_ERROR,
  QQ_NATIVE_PROTOCOL_VIOLATION: AUTH_ERROR_CODES.INVALID_RESPONSE,
  QQ_RUNTIME_NOT_STARTED: AUTH_ERROR_CODES.NOT_STARTED,
  QQ_RUNTIME_LOGIN_REQUIRED: AUTH_ERROR_CODES.LOGIN_REQUIRED,
  QQ_RUNTIME_TIMEOUT: AUTH_ERROR_CODES.TIMEOUT,
  QQ_RUNTIME_ABORTED: AUTH_ERROR_CODES.CANCELLED,
  QQ_RUNTIME_INVALID_ARGUMENT: AUTH_ERROR_CODES.INVALID_PARAMS,
  QQ_RUNTIME_INVALID_RESPONSE: AUTH_ERROR_CODES.INVALID_RESPONSE,
  QQ_RUNTIME_REQUEST_FAILED: AUTH_ERROR_CODES.UPSTREAM_ERROR,
  QQ_RUNTIME_BACKEND_START_FAILED: AUTH_ERROR_CODES.AUTH_FAILED,
  QQ_RUNTIME_BACKEND_DISCONNECTED: AUTH_ERROR_CODES.BACKEND_DISCONNECTED,
  QQ_RUNTIME_UNSUPPORTED_CAPABILITY: AUTH_ERROR_CODES.UNSUPPORTED_CAPABILITY,
});

/**
 * 把旧 native 失败（{ok:false,code,error,hint} 或 lastError）收敛为规范四字段失败对象。
 * 已是 QQ_RUNTIME_*（含 ACCOUNT_MISMATCH / QR_CANCELLED）的错误码原样保留。
 */
export function toAuthFailure(failure, fallback = AUTH_ERROR_CODES.UPSTREAM_ERROR) {
  const f = failure && typeof failure === 'object' ? failure : {};
  const rawCode = typeof f.code === 'string' ? f.code : '';
  let code;
  if (rawCode.startsWith('QQ_RUNTIME_')) code = rawCode;
  else if (LEGACY_NATIVE_ERROR_TO_AUTH[rawCode]) code = LEGACY_NATIVE_ERROR_TO_AUTH[rawCode];
  else if (rawCode.startsWith('QQ_NATIVE_')) code = fallback;
  else code = fallback;
  return authFail(code, f.error, f.hint);
}

/** 仅保留 {code,error,hint}（用于 lastAuthError 快照，不带 ok）。 */
export function toAuthError(failure, fallback = AUTH_ERROR_CODES.UPSTREAM_ERROR) {
  const f = toAuthFailure(failure, fallback);
  return { code: f.code, error: f.error, hint: f.hint };
}

/** 两个错误对象的可见字段是否相同（用于决定是否需要发事件/通知）。 */
export function sameAuthError(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.code === b.code && a.error === b.error && a.hint === b.hint;
}

/** 登录态事件（只含 id/时间/原因，不含二维码图像、token、refreshToken）。 */
export function createLoginStateEvent(input = {}) {
  const p = input && typeof input === 'object' ? input : {};
  return Object.freeze({
    type: AUTH_LOGIN_STATE_EVENT,
    from: typeof p.from === 'string' ? p.from : null,
    to: typeof p.to === 'string' ? p.to : null,
    qrId: typeof p.qrId === 'string' && p.qrId ? p.qrId : null,
    reason: typeof p.reason === 'string' ? p.reason : '',
    at: Number.isFinite(p.at) ? p.at : 0,
    accountId: typeof p.accountId === 'string' ? p.accountId : null,
    attempt: Number.isFinite(p.attempt) ? p.attempt : 0,
  });
}

/**
 * 身份自检纯函数：期望账号 = 显式 expectedSelfId ?? 已绑定 boundSelfId。
 * 两者都没有时视为"首次登录，无期望"，允许任意合法 QQ 号并返回 ok:true。
 * 返回的 expectedSelfId/actualSelfId 都是规范十进制字符串或 null。
 */
export function identityExpectation(input = {}) {
  const p = input && typeof input === 'object' ? input : {};
  const actual = normalizeNativeId(p.actualSelfId);
  const hasExplicit = p.expectedSelfId !== undefined && p.expectedSelfId !== null;
  const hasBound = p.boundSelfId !== undefined && p.boundSelfId !== null;
  const explicit = hasExplicit ? normalizeNativeId(p.expectedSelfId) : null;
  const bound = hasBound ? normalizeNativeId(p.boundSelfId) : null;
  // 显式期望优先；但只要给了期望/绑定，值非法就不能当作"没有期望"而放行。
  const expectationInvalid = (hasExplicit && explicit === null) || (!hasExplicit && hasBound && bound === null);
  const expected = expectationInvalid ? null : (hasExplicit ? explicit : bound);
  const actualSelfId = actual === null ? null : String(actual);
  const expectedSelfId = expected === null ? null : String(expected);
  return {
    ok: actual !== null && !expectationInvalid && (expected === null || actual === expected),
    expectedSelfId,
    actualSelfId,
    boundSelfId: hasBound && bound !== null ? String(bound) : null,
    hasExpectation: expected !== null,
  };
}
