// QQ Runtime —— 统一契约底座（W1-01，contractVersion '1'）。
//
// 单一事实源（single source of truth）：
//   - 错误码全集（QQ_RUNTIME_CODES）与默认文案 / 分类 / retryable（QQ_RUNTIME_ERROR_CATALOG）
//   - 旧码别名（QQ_RUNTIME_CODE_ALIASES）与归一化（normalizeRuntimeCode）
//   - Result 构造器：okResult / fail（旧兼容，字段不变）、successResult / errorResult（新契约）
//   - outcome 枚举（QQ_RUNTIME_OUTCOMES）、sideEffect 构造（makeSideEffect / SIDE_EFFECTS）
//   - health 构造器（createHealthReport / healthEvidence）
//   - 能力目录、动作元数据（ACTION_METADATA / actionMetadata / riskLevelOf）、能力报告与快照辅助
//   - QQ 配置 schema 校验（validateQQConfig / normalizeQQConfig / diffQQConfigKeys）
//
// 约束：
//   - 本文件零依赖：不 import 任何模块（尤其不得 import @snowluma）。
//     adapter.js / capabilities.js 从本文件导入并做兼容再导出。
//   - 改这里 = 改契约（记得同步 docs/plans/qq-native-contract-and-acceptance.md）。
//   - 构造器不 throw；时间统一 ISO 8601 UTC 字符串（字段名以 At 结尾，旧数值字段如 updatedAt 原样保留）。

export const QQ_CONTRACT_VERSION = '1';
export const QQ_DEFAULT_REQUEST_TIMEOUT_MS = 20000;

/* -------------------------------------------------------------------------- */
/* 基础小工具                                                                  */
/* -------------------------------------------------------------------------- */

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function textNonEmpty(v) {
  return typeof v === 'string' ? v.trim().length > 0 : v !== undefined && v !== null && String(v).trim().length > 0;
}

/** 任意时间输入 → ISO 8601 UTC 字符串；缺省 / 非法时用 fallback（默认当前时间）。 */
export function toIsoTime(value, fallback = Date.now()) {
  let ms = NaN;
  if (typeof value === 'number' && Number.isFinite(value)) ms = value;
  else if (value instanceof Date && !Number.isNaN(value.getTime())) ms = value.getTime();
  else if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) ms = parsed;
  }
  if (!Number.isFinite(ms)) {
    const fb = typeof fallback === 'number' && Number.isFinite(fallback) ? fallback : Date.now();
    ms = fb;
  }
  return new Date(ms).toISOString();
}

function nullableIso(value) {
  if (value === undefined || value === null || value === '') return null;
  return toIsoTime(value);
}

function cloneConfigValue(value) {
  if (Array.isArray(value)) return value.map((v) => cloneConfigValue(v));
  if (isPlainObject(value)) {
    const out = {};
    for (const k of Object.keys(value)) out[k] = cloneConfigValue(value[k]);
    return out;
  }
  return value;
}

/* -------------------------------------------------------------------------- */
/* 错误码全集                                                                  */
/* -------------------------------------------------------------------------- */

// key 是稳定键名（QQ_RUNTIME_CODES.KEY），线上值为 `QQ_RUNTIME_<KEY>`。
// 每项：[category, retryable, defaultError, defaultHint]
// retryable 是「只读请求在退避后是否值得重试」的默认值；写操作请显式传 retryable:false。
const ERROR_DEFINITIONS = {
  // ---- 现有（值不得变；adapter.js 旧导出兼容） ----
  BACKEND_NOT_FOUND: ['config', false,
    '未找到已安装的 QQ 协议后端（OneBot v11 实现）',
    '请先自行安装 OneBot v11 后端（如 SnowLuma），或用 homeDir / httpUrl 指定已安装后端的位置后重试。'],
  BACKEND_START_FAILED: ['config', true,
    'QQ 协议后端启动失败',
    '请查看后端日志，确认后端已正确安装且版本兼容后重试。'],
  AUTH_FAILED: ['login', false,
    'OneBot 后端鉴权失败（access token 不匹配）',
    '请核对 accessToken（HTTP 与 WebSocket 的 token 可能不同），重新生成并写回后端配置后重试。'],
  LOGIN_REQUIRED: ['login', false,
    'QQ 协议后端已连接，但 QQ 账号尚未登录',
    '请到后端官方登录页完成扫码登录，登录成功后重试。'],
  UNSUPPORTED_CAPABILITY: ['capability', false,
    '当前 QQ 协议后端不支持该能力',
    '该功能需要后端支持对应的 OneBot action；请降级使用其它功能，或切换到声明支持该能力的后端。'],
  BACKEND_DISCONNECTED: ['transport', true,
    'QQ 协议后端连接断开',
    '请确认后端正在运行且端口正确；运行时会自动重连，也可稍后重试。'],
  TIMEOUT: ['transport', true,
    '调用 QQ 协议后端超时',
    '后端可能繁忙或未响应；请稍后重试并确认后端进程仍在正常运行。'],
  ABORTED: ['transport', false,
    '调用 QQ 协议后端已取消',
    '请求已被调用方中止；如需结果请重新发起。'],
  NOT_STARTED: ['config', false,
    'QQ 运行时尚未启动',
    '请先调用 runtime.start()，启动成功后再发起请求。'],
  INVALID_ARGUMENT: ['params', false,
    '调用参数不合法',
    '请检查传入的 action、params 或配置项后重试。'],
  INVALID_RESPONSE: ['transport', true,
    'QQ 协议后端返回了无法识别的响应',
    '请确认 httpUrl 指向 OneBot v11 的 HTTP action 端口（不是 WebSocket / WebUI 端口）。'],
  WRONG_ENDPOINT: ['transport', false,
    'HTTP 端点返回 426，可能连到了 WebSocket 端口',
    '请把 httpUrl 改成 OneBot HTTP 端口（如 3000 系列），不要填 WS 端口（如 3001 系列）。'],
  REQUEST_FAILED: ['transport', false,
    'QQ 协议后端拒绝了该请求',
    '请查看 error 中的后端原始错误（wording），检查 action 参数后重试。'],
  LAUNCH_NOT_ALLOWED: ['config', false,
    '未允许启动已安装的 QQ 协议后端',
    '自动拉起默认关闭；需用户显式开启 allowLaunch（如 autoStart.enabled=true）后重试。'],
  SERVER_START_FAILED: ['config', true,
    'QQ 运行时本地服务启动失败',
    '请检查 host/port 是否可用（默认 127.0.0.1 随机空闲端口）后重试。'],

  // ---- 配置 / 初始化 / 依赖缺口 ----
  DISABLED: ['config', false,
    'QQ 运行时已被配置禁用（qq.enabled=false）',
    '请到「设置 → QQ 桥接」启用 QQ 运行时（把 qq.enabled 设为 true）后重试。'],
  CONFIG_INVALID: ['config', false,
    'QQ 运行时配置不合法',
    '请按配置校验返回的 errors[].path 修正 qq 配置（非法值不会写盘）后重试。'],
  ACCOUNT_REQUIRED: ['config', false,
    '需要指定 QQ 账号（accountId）',
    '请在请求中传入 accountId，或在 qq.defaultAccountId 里设置默认账号后重试。'],
  ACCOUNT_NOT_FOUND: ['config', false,
    '未找到指定的 QQ 账号',
    '请检查 accountId 是否在 qq.accounts 中，或先调用 engine.accounts.list() 查看已配置账号。'],
  ACCOUNT_MISMATCH: ['config', false,
    '登录的 QQ 账号与目标账号不一致',
    '请退出当前登录并在 QQ 官方客户端重新扫码登录正确的账号；不要复用其他账号的登录态。'],
  BACKEND_UNAVAILABLE: ['config', true,
    'QQ 协议后端当前不可用',
    '请在「设置 → QQ 桥接 → 诊断」查看后端进程/端口状态，确认后端已安装且可启动后重试。'],
  ALREADY_RUNNING: ['config', false,
    'QQ 运行时已在该账号上运行',
    '无需重复启动；如需重启请先调用 stop() 再 start()。'],
  STOP_TIMEOUT: ['config', false,
    '停止 QQ 运行时超时',
    '后台仍在停止中；请稍后重试 stop() 或查看诊断，在状态变为 stopped 前不要重新 start()。'],
  LEGACY_SDK_MISSING: ['config', false,
    '未找到可选的 SnowLuma 旧后端 SDK',
    '旧后端（legacy-snowluma）需要用户自行安装的 SnowLuma SDK，本程序不随包分发；请改用 Native 后端（qq.backend="native"），或在已安装 SnowLuma 的机器上重试。'],
  NATIVE_BACKEND_MISSING: ['config', false,
    '未找到 Native QQ 后端或 worker 入口',
    '请确认安装包完整（src/qq-native/worker 入口存在）并重启 SurfCore；如仍失败请导出脱敏诊断。'],
  HEALTH_UNKNOWN: ['health', false,
    'QQ 账号健康状态未知',
    '请在「QQ 桥接 → 诊断」执行健康检查/探测，确认账号已启动并登录后重试。'],

  // ---- 登录 / 会话 ----
  QR_EXPIRED: ['login', false,
    'QQ 登录二维码已过期',
    '请在「QQ 桥接 → 登录」点击刷新二维码后，用手机 QQ 重新扫码。'],
  QR_CANCELLED: ['login', false,
    'QQ 登录二维码流程已取消',
    '如需登录，请重新点击「获取二维码」开始新的登录。'],
  LOGIN_FAILED: ['login', false,
    'QQ 登录失败',
    '请查看登录错误详情后重新获取二维码扫码；连续失败请稍等片刻再试，避免频繁触发风控。'],
  SESSION_EXPIRED: ['login', false,
    'QQ 登录态已过期',
    '请在「QQ 桥接 → 登录」重新扫码登录；登录成功后重试。'],
  VERIFICATION_REQUIRED: ['login', false,
    'QQ 要求完成安全验证',
    '请在手机 QQ 官方客户端按提示完成验证（不绕过验证码），完成后回到这里重试。'],
  OFFLINE: ['login', true,
    'QQ 账号当前离线',
    '请检查网络连接与账号登录状态，待连接恢复（transport=connected、loginState=logged-in）后重试。'],

  // ---- 能力 / 权限 / 风控 ----
  PROTOCOL_UNSUPPORTED: ['capability', false,
    '当前 QQ 后端不支持所需的协议版本或特性',
    '请升级 QQ 后端/SurfCore 到支持该协议版本（见能力报告的 protocol/buildId）后重试。'],
  UNSUPPORTED_PARAM: ['capability', false,
    '该动作不支持传入的参数',
    '请移除或修正不支持的参数，查看 capabilitiesReport() 中该动作的 limits/requires 后重试。'],
  PERMISSION_DENIED: ['capability', false,
    '当前账号没有执行该动作的权限',
    '请确认账号/群权限与目标对象（是否管理员、是否好友/群成员）后重试。'],
  ROLE_REQUIRED: ['capability', false,
    '需要群管理员或群主权限',
    '请用管理员账号在目标群执行，或请群主授予相应角色后重试。'],
  NOT_FRIEND: ['capability', false,
    '目标用户不是当前账号的好友',
    '请先加对方为好友并等待通过，或改为在共同群聊中发送。'],
  NOT_IN_GROUP: ['capability', false,
    '当前账号不在目标群中',
    '请确认群号正确且账号已加入该群后重试。'],
  ACCOUNT_MUTED: ['capability', false,
    '当前 QQ 账号处于禁言状态',
    '请等待禁言解除后再发送；解除时间以 QQ 客户端提示为准。'],
  GROUP_MUTED: ['capability', false,
    '目标群处于全员禁言状态',
    '请等待群禁言解除或由管理员调整；必要时改用私聊发送。'],
  TARGET_NOT_FOUND: ['capability', false,
    '未找到目标（用户/群/消息）',
    '请检查目标 ID 是否正确且仍存在，必要时用 get_group_list / get_friend_list 刷新后重试。'],
  DEVICE_REGISTRATION_REFUSED: ['capability', false,
    'QQ 设备登记被拒绝',
    '该设备/登录流程未获准；请勿更换身份或服务器重试，停止该账号并查看诊断中的风控提示。'],

  // ---- 参数 / 内容 ----
  INVALID_PARAMS: ['params', false,
    '调用参数不合法',
    '请检查传入的 action 与 params（类型/必填项/取值范围）后重试。'],
  INVALID_TARGET: ['params', false,
    '目标不合法',
    '请检查目标 QQ 号/群号是否为正整数，或目标是否满足该动作要求。'],
  EMPTY_MESSAGE: ['params', false,
    '消息内容为空',
    '请填写要发送的文本或消息段后重试。'],
  MESSAGE_TOO_LONG: ['params', false,
    '消息内容超过长度限制',
    '请缩短消息内容或拆分为多条后重试。'],
  MEDIA_TOO_LARGE: ['params', false,
    '媒体文件超过大小限制',
    '请压缩或更换较小的媒体文件（见 qq.media.maxDownloadBytes 配置）后重试。'],
  MEDIA_UNSUPPORTED: ['params', false,
    '不支持的媒体格式或来源',
    '请改用支持的图片/语音/视频格式，或先把媒体下载到本地允许目录后重试。'],
  CONTENT_BLOCKED: ['params', false,
    '内容被平台安全策略拦截',
    '请修改消息内容后重试；不要尝试绕过平台的风控或内容安全检查。'],

  // ---- 传输 / 上游 ----
  RATE_LIMITED: ['transport', true,
    'QQ 运行时调用被限流',
    '请按 retryAfterMs 等待后再重试，避免连续发送。'],
  UPSTREAM_ERROR: ['transport', true,
    'QQ 协议后端返回错误',
    '请查看错误详情与后端日志；如为暂时性错误，稍后重试并避免重复写操作。'],
  CANCELLED: ['transport', false,
    'QQ 运行时调用已取消',
    '请求已被取消；如需结果请重新发起（写操作先核对是否已生效，避免重复发送）。'],

  // ---- 结果不确定 ----
  RESULT_UNKNOWN: ['unknown', false,
    '发送/写入结果未知（可能已生效）',
    '请先在 QQ 客户端或回执/会话记录中核对该操作是否已生效，再决定是否重试；系统不会自动重发。'],
  COMMIT_TIMEOUT: ['unknown', false,
    '提交后等待确认超时，结果未知',
    '请先在 QQ 客户端核对是否已生效；不要自动重发，确认未生效后再发起新请求。'],

  // ---- 策略 / 确认 ----
  CONFIRM_REQUIRED: ['policy', false,
    '该操作需要用户显式确认',
    '请先在界面预览目标与内容并完成二次确认，再携带确认凭证重试。'],
  CONFIRM_INVALID: ['policy', false,
    '确认凭证无效或已过期',
    '请重新预览该操作并生成新的确认后再执行。'],
  POLICY_BLOCKED: ['policy', false,
    '该操作被 QQ 安全策略阻止',
    '请查看阻止原因；如需执行请调整操作或由用户在设置中显式授权允许的操作。'],

  // ---- 兜底 ----
  INTERNAL_ERROR: ['internal', false,
    'QQ 运行时内部错误',
    '请重试；若持续出现，请通过「QQ 桥接 → 诊断」导出脱敏诊断。']
};

/** 错误码全集：key → 完整线上值（`QQ_RUNTIME_<KEY>`）。所有旧 key / 旧值保持不变。 */
export const QQ_RUNTIME_CODES = Object.freeze(Object.fromEntries(
  Object.keys(ERROR_DEFINITIONS).map((key) => [key, `QQ_RUNTIME_${key}`])
));

/** 完整错误目录：完整 code → { code, key, category, retryable, error, hint }。 */
export const QQ_RUNTIME_ERROR_CATALOG = Object.freeze(Object.fromEntries(
  Object.entries(ERROR_DEFINITIONS).map(([key, def]) => {
    const code = `QQ_RUNTIME_${key}`;
    return [code, Object.freeze({
      code,
      key,
      category: def[0],
      retryable: def[1] === true,
      error: def[2],
      hint: def[3]
    })];
  })
));

/** 错误码值列表（去重）。 */
export const QQ_RUNTIME_CODE_VALUES = Object.freeze(Object.values(QQ_RUNTIME_CODES));

/**
 * 旧码 / 别名 → 规范完整码。只做字符串迁移，不丢弃未知码。
 * 契约表写 `UNSUPPORTED_PROTOCOL`，路线图写 `PROTOCOL_UNSUPPORTED`；规范值取后者，前者作别名。
 * 契约表写 `BACKEND_DISABLED`，路线图写 `DISABLED`；规范值取 `QQ_RUNTIME_DISABLED`。
 */
export const QQ_RUNTIME_CODE_ALIASES = Object.freeze({
  QQ_RUNTIME_BACKEND_DISABLED: QQ_RUNTIME_CODES.DISABLED,
  QQ_RUNTIME_UNSUPPORTED_PROTOCOL: QQ_RUNTIME_CODES.PROTOCOL_UNSUPPORTED,
  QQ_RUNTIME_PARAM_UNSUPPORTED: QQ_RUNTIME_CODES.UNSUPPORTED_PARAM,
  QQ_RUNTIME_INVALID_PARAM: QQ_RUNTIME_CODES.INVALID_PARAMS
});

/** 把任意 code（完整值 / 别名 / 键名）归一化为规范完整码；未知值原样返回（空 → ''）。 */
export function normalizeRuntimeCode(code) {
  if (typeof code !== 'string') return '';
  const raw = code.trim();
  if (!raw) return '';
  if (Object.prototype.hasOwnProperty.call(QQ_RUNTIME_ERROR_CATALOG, raw)) return raw;
  if (Object.prototype.hasOwnProperty.call(QQ_RUNTIME_CODE_ALIASES, raw)) return QQ_RUNTIME_CODE_ALIASES[raw];
  if (Object.prototype.hasOwnProperty.call(QQ_RUNTIME_CODES, raw)) return QQ_RUNTIME_CODES[raw];
  return raw;
}

export function isKnownRuntimeCode(code) {
  const c = normalizeRuntimeCode(code);
  return c !== '' && Object.prototype.hasOwnProperty.call(QQ_RUNTIME_ERROR_CATALOG, c);
}

export const QQ_RUNTIME_FALLBACK_ERROR = 'QQ 运行时调用失败';
export const QQ_RUNTIME_FALLBACK_HINT = '请检查 QQ 运行时后端配置（httpUrl / accessToken / 是否已启动）后重试。';

/* -------------------------------------------------------------------------- */
/* outcome 枚举 / sideEffect 构造                                              */
/* -------------------------------------------------------------------------- */

/**
 * 写操作结果（outcome）有限枚举 —— 与 w1-policy 的 `src/qq-native/policy/outcome.js` 同一套规范值
 * （TERMINAL_OUTCOMES）：
 *   confirmed            远端明确成功 / 已提交
 *   failed-before-effect 明确失败，且确定没有产生远端效果
 *   unknown              已可能派发但结果不明 —— 不得自动重试；先核对回执/会话
 * UI 文档里的 sent|failed|unknown 由 UI 投影层做别名映射；`not_sent` 不是第四种 outcome
 * （unknown 经用户核对为未发送 → `failed-before-effect` 且带 resolution:'not-sent'，由策略层负责）。
 * 本模块不提供「静默兜底」的 normalizeOutcome：未知字符串由调用方显式拒绝或按 unknown 处理。
 */
export const QQ_RUNTIME_OUTCOMES = Object.freeze({
  CONFIRMED: 'confirmed',
  FAILED_BEFORE_EFFECT: 'failed-before-effect',
  UNKNOWN: 'unknown'
});
export const OUTCOMES = QQ_RUNTIME_OUTCOMES;
export const QQ_RUNTIME_OUTCOME_VALUES = Object.freeze(['confirmed', 'failed-before-effect', 'unknown']);
export const OUTCOME_VALUES = QQ_RUNTIME_OUTCOME_VALUES;
export const QQ_RUNTIME_TERMINAL_OUTCOMES = QQ_RUNTIME_OUTCOME_VALUES;

export function isOutcome(value) {
  return typeof value === 'string' && QQ_RUNTIME_OUTCOME_VALUES.includes(value);
}

/** sideEffect：已尝试? 结果已知? 已提交? 三者一致化（known=false 时 committed 必为 null）。 */
export function makeSideEffect(input = {}) {
  const i = input && typeof input === 'object' ? input : {};
  const attempted = i.attempted === true;
  const known = i.known === true;
  let committed = null;
  if (known) {
    if (!attempted) committed = false;
    else if (i.committed === true || i.committed === false) committed = i.committed;
  }
  return { attempted, known, committed };
}

/** 常用 sideEffect 预设（工厂函数，每次返回新对象）。 */
export const SIDE_EFFECTS = Object.freeze({
  none: () => makeSideEffect({ attempted: false, known: true, committed: false }),
  committed: () => makeSideEffect({ attempted: true, known: true, committed: true }),
  failed: () => makeSideEffect({ attempted: true, known: true, committed: false }),
  unknown: () => makeSideEffect({ attempted: true, known: false, committed: null })
});

/* -------------------------------------------------------------------------- */
/* Result 构造器                                                               */
/* -------------------------------------------------------------------------- */

/** 旧兼容：构造结构化失败结果（error / hint 永远非空；不注入新字段）。 */
export function fail(code, error, hint, extra = {}) {
  const c = normalizeRuntimeCode(code) || QQ_RUNTIME_CODES.REQUEST_FAILED;
  const d = QQ_RUNTIME_ERROR_CATALOG[c] ?? {};
  const x = extra && typeof extra === 'object' ? extra : {};
  return {
    ...x,
    ok: false,
    code: c,
    error: textNonEmpty(error) ? String(error) : (d.error ?? QQ_RUNTIME_FALLBACK_ERROR),
    hint: textNonEmpty(hint) ? String(hint) : (d.hint ?? QQ_RUNTIME_FALLBACK_HINT)
  };
}

/** 旧兼容：构造结构化成功结果（{ ok:true, data, ...extra }）。 */
export function okResult(data, extra = {}) {
  const x = extra && typeof extra === 'object' ? extra : {};
  return { ok: true, data, ...x };
}

/**
 * 新契约成功 Result（§1.6）：在旧形状上补 contractVersion / warnings / at（ISO）。
 * 其余字段（action、accountId、backend、requestId、sideEffect、meta…）由调用方通过 extra 传入。
 */
export function successResult(data, extra = {}) {
  const x = extra && typeof extra === 'object' ? extra : {};
  const { at: atIn, warnings, ...rest } = x;
  return {
    ...rest,
    contractVersion: QQ_CONTRACT_VERSION,
    ok: true,
    data,
    warnings: Array.isArray(warnings) ? warnings : [],
    at: toIsoTime(atIn)
  };
}

/**
 * 新契约失败 Result（§1.6）：code / error / hint 非空 + retryable 默认值 + outcome + at(ISO)。
 *  - RESULT_UNKNOWN / COMMIT_TIMEOUT → 默认 outcome:'unknown'、retryable:false、sideEffect.unknown()
 *  - outcome === 'unknown' 时强制 retryable:false（界面不得给自动重试按钮）
 *  - 其它 code 默认 outcome:'failed-before-effect'；sideEffect 仅在显式传入或 unknown 时带出
 *  - extra 可覆盖 retryable / outcome / sideEffect / at，以及附加 action、accountId、details…
 */
export function errorResult(code, error, hint, extra = {}) {
  const x = extra && typeof extra === 'object' ? extra : {};
  const c = normalizeRuntimeCode(code) || QQ_RUNTIME_CODES.REQUEST_FAILED;
  const d = QQ_RUNTIME_ERROR_CATALOG[c] ?? {};
  const { at: atIn, retryable: retryableIn, outcome: outcomeIn, sideEffect, ...rest } = x;
  const unknown = c === QQ_RUNTIME_CODES.RESULT_UNKNOWN || c === QQ_RUNTIME_CODES.COMMIT_TIMEOUT;
  const outcome = isOutcome(outcomeIn) ? outcomeIn : (unknown ? QQ_RUNTIME_OUTCOMES.UNKNOWN : QQ_RUNTIME_OUTCOMES.FAILED_BEFORE_EFFECT);
  let retryable = retryableIn !== undefined ? retryableIn === true : d.retryable === true;
  if (outcome === QQ_RUNTIME_OUTCOMES.UNKNOWN) retryable = false;
  const out = {
    ...rest,
    contractVersion: QQ_CONTRACT_VERSION,
    ok: false,
    code: c,
    error: textNonEmpty(error) ? String(error) : (d.error ?? QQ_RUNTIME_FALLBACK_ERROR),
    hint: textNonEmpty(hint) ? String(hint) : (d.hint ?? QQ_RUNTIME_FALLBACK_HINT),
    retryable,
    outcome,
    at: toIsoTime(atIn)
  };
  if (sideEffect !== undefined) out.sideEffect = makeSideEffect(sideEffect);
  else if (unknown) out.sideEffect = SIDE_EFFECTS.unknown();
  return out;
}

/** 快捷工厂：qq.enabled=false 时统一返回。 */
export function disabledResult(extra = {}) {
  return errorResult(QQ_RUNTIME_CODES.DISABLED, undefined, undefined, extra);
}

/**
 * 配置里的 QQ 是否启用（W1-03 单一事实源）：仅显式 `qq.enabled === false` 视为禁用；
 * 缺 qq 段 / 缺 enabled / 非对象（含数组、字符串）一律保持旧行为（启用）。
 * 布尔之外的值由 validateQQConfig 报字段级错误，这里不强制类型转换。
 */
export function isQQEnabled(cfg) {
  const qq = cfg && typeof cfg === 'object' ? cfg.qq : undefined;
  if (!qq || typeof qq !== 'object' || Array.isArray(qq)) return true;
  return qq.enabled !== false;
}

/** 禁用闸门的结构化失败结果（ok:false + code/error/hint 永远非空）。 */
export function qqDisabledResult(extra = {}) {
  return disabledResult(extra);
}

/** 快捷工厂：legacy-snowluma SDK 缺失（可选后端，不是程序崩溃）。 */
export function legacySdkMissingResult(extra = {}) {
  return errorResult(QQ_RUNTIME_CODES.LEGACY_SDK_MISSING, undefined, undefined, extra);
}

/** 快捷工厂：Native 后端 / worker 入口缺失。 */
export function nativeBackendMissingResult(extra = {}) {
  return errorResult(QQ_RUNTIME_CODES.NATIVE_BACKEND_MISSING, undefined, undefined, extra);
}

/** 携带结构化字段的 Error；只在模块内部需要 throw 的边界使用（公开 API 会转成 fail）。 */
export class QQEngineError extends Error {
  constructor(code, message, hint, extra = {}) {
    const c = normalizeRuntimeCode(code) || QQ_RUNTIME_CODES.REQUEST_FAILED;
    const d = QQ_RUNTIME_ERROR_CATALOG[c] ?? {};
    super(message || d.error || QQ_RUNTIME_FALLBACK_ERROR);
    this.name = 'QQEngineError';
    this.code = c;
    this.hint = hint || d.hint || QQ_RUNTIME_FALLBACK_HINT;
    this.extra = extra && typeof extra === 'object' ? extra : {};
    Object.assign(this, this.extra);
  }
  toResult() {
    return fail(this.code, this.message, this.hint, this.extra || {});
  }
}

/**
 * 把任意异常 / 结构化结果归一化成 {ok:false, code, error, hint}（旧兼容）。
 * - 已经是结构化失败（ok:false）→ 保留其 code，但补齐 error / hint
 * - QQEngineError / 带 QQ_RUNTIME_* code 的对象 → 转为结构化失败
 * - 普通 Error / 字符串 → 使用 fallbackCode
 */
export function normalizeError(err, fallbackCode = QQ_RUNTIME_CODES.REQUEST_FAILED) {
  if (err && typeof err === 'object' && err.ok === false) {
    const code = typeof err.code === 'string' && (err.code.startsWith('QQ_RUNTIME_') || Object.prototype.hasOwnProperty.call(QQ_RUNTIME_CODES, err.code))
      ? normalizeRuntimeCode(err.code)
      : normalizeRuntimeCode(fallbackCode) || QQ_RUNTIME_CODES.REQUEST_FAILED;
    const { ok: _ok, code: _code, error: _e, hint: _h, ...rest } = err;
    return fail(code, err.error ?? err.message ?? err.wording, err.hint, rest);
  }
  if (err instanceof QQEngineError || (err && typeof err.code === 'string' && err.code.startsWith('QQ_RUNTIME_'))) {
    return fail(err.code, err.message, err.hint, err.extra ?? {});
  }
  const msg = err && typeof err === 'object' ? (err.message || String(err)) : String(err);
  return fail(fallbackCode, textNonEmpty(msg) ? msg : undefined, undefined);
}

/* -------------------------------------------------------------------------- */
/* 能力目录（原 capabilities.js 常量；单一事实源）                              */
/* -------------------------------------------------------------------------- */

export const CAPABILITY_LEVELS = Object.freeze({
  CORE: 'core',
  COMMON: 'common',
  SNOWLUMA: 'snowluma'
});

/** 三态。 */
export const CAPABILITY_STATUS = Object.freeze({
  SUPPORTED: 'supported',
  UNKNOWN: 'unknown',
  UNSUPPORTED: 'unsupported'
});

/** 证据来源。 */
export const CAPABILITY_SOURCES = Object.freeze({
  DEFAULT: 'default',
  DECLARED: 'declared',
  PROBE: 'probe',
  OBSERVED: 'observed',
  NEGATIVE: 'negative',
  DISABLED: 'disabled'
});

/**
 * 允许被运行时自动探测 / refreshCapabilities() 探测的 action（只读、无副作用）。
 * 写操作（发送 / 点赞 / 群管 / QZone ...）不在此列，永远不会被自动探测。
 */
export const PROBE_SAFE_ACTIONS = Object.freeze(['get_login_info', 'get_status', 'get_version_info']);
const PROBE_SAFE_SET = new Set(PROBE_SAFE_ACTIONS);
export function isProbeSafeAction(action) {
  return typeof action === 'string' && PROBE_SAFE_SET.has(action);
}

/** A. OneBot v11 核心（协议端必须具备）。 */
export const ONE_BOT_CORE_ACTIONS = Object.freeze([
  'get_login_info', 'get_status', 'get_version_info',
  'get_friend_list', 'get_group_list', 'get_group_info', 'get_group_member_info',
  'get_group_member_list', 'get_stranger_info', 'get_msg', 'get_forward_msg', 'get_image',
  'send_private_msg', 'send_group_msg', 'send_msg', 'send_like', 'delete_msg',
  'can_send_image', 'can_send_record',
  'set_group_ban', 'set_group_kick', 'set_group_card', 'set_group_leave',
  'set_group_whole_ban', 'set_group_admin',
  'set_friend_add_request', 'set_group_add_request'
]);

/** B. 常见扩展（go-cqhttp / NapCat / LLOneBot 多数实现）。 */
export const ONE_BOT_COMMON_ACTIONS = Object.freeze([
  'get_group_msg_history', 'get_friend_msg_history', 'get_group_system_msg',
  'delete_friend', 'upload_group_file', 'upload_private_file', 'set_qq_profile',
  'set_friend_remark', 'send_poke', 'group_poke', 'friend_poke', 'get_profile_like', 'get_record'
]);

/** C. SnowLuma 专有 / 高风险扩展（别家大概率没有，必须按能力位降级）。 */
export const SNOWLUMA_EXTENSION_ACTIONS = Object.freeze([
  'fetch_ptt_text', 'fetch_face_entity', 'fetch_custom_face_detail',
  'add_custom_face', 'modify_custom_face', 'get_mini_app_ark',
  'get_qzone_msg_list', 'get_qzone_msg_detail', 'send_qzone_msg',
  'delete_qzone_msg', 'like_qzone', 'comment_qzone'
]);

/** action → { level, snowlumaOnly } 查表。 */
export const ACTION_CAPABILITY_TABLE = Object.freeze(Object.fromEntries([
  ...ONE_BOT_CORE_ACTIONS.map((a) => [a, Object.freeze({ level: CAPABILITY_LEVELS.CORE, snowlumaOnly: false })]),
  ...ONE_BOT_COMMON_ACTIONS.map((a) => [a, Object.freeze({ level: CAPABILITY_LEVELS.COMMON, snowlumaOnly: false })]),
  ...SNOWLUMA_EXTENSION_ACTIONS.map((a) => [a, Object.freeze({ level: CAPABILITY_LEVELS.SNOWLUMA, snowlumaOnly: true })])
]));

export function capabilityLevelOf(action) {
  return ACTION_CAPABILITY_TABLE[action]?.level ?? 'unknown';
}

/** 只有 OneBot 规范里「能确认不支持」的失败码才足以判 unsupported。 */
export function isConclusiveUnsupported(code) {
  return normalizeRuntimeCode(code) === QQ_RUNTIME_CODES.UNSUPPORTED_CAPABILITY;
}

/* -------------------------------------------------------------------------- */
/* 动作元数据（风险分级 R0–R3 / 只读 / 可探测）                                  */
/* -------------------------------------------------------------------------- */

export const ACTION_RISK_LEVELS = Object.freeze({ R0: 'R0', R1: 'R1', R2: 'R2', R3: 'R3' });

// 风险分级（契约 §1.8）：
//   R0 只读/本地   R1 低风险写   R2 有社会影响/难撤销   R3 破坏性/治理权
const RISK_R3_ACTIONS = new Set([
  'set_group_kick', 'set_group_leave', 'set_group_whole_ban', 'delete_friend', 'delete_qzone_msg'
]);
const RISK_R2_ACTIONS = new Set([
  'delete_msg', 'set_group_ban', 'set_group_admin', 'set_group_card',
  'set_friend_add_request', 'set_group_add_request',
  'upload_group_file', 'upload_private_file',
  'send_qzone_msg', 'like_qzone', 'comment_qzone'
]);
const RISK_R1_ACTIONS = new Set([
  'send_private_msg', 'send_group_msg', 'send_msg', 'send_like',
  'set_qq_profile', 'set_friend_remark',
  'send_poke', 'group_poke', 'friend_poke',
  'add_custom_face', 'modify_custom_face'
]);

function riskLevelOfKnownAction(action) {
  if (RISK_R3_ACTIONS.has(action)) return ACTION_RISK_LEVELS.R3;
  if (RISK_R2_ACTIONS.has(action)) return ACTION_RISK_LEVELS.R2;
  if (RISK_R1_ACTIONS.has(action)) return ACTION_RISK_LEVELS.R1;
  return ACTION_RISK_LEVELS.R0;
}

/** 完整动作元数据：action → { action, level, snowlumaOnly, probeSafe, readOnly, mutating, riskLevel, known }。 */
export const ACTION_METADATA = Object.freeze(Object.fromEntries(
  Object.keys(ACTION_CAPABILITY_TABLE).map((action) => {
    const meta = ACTION_CAPABILITY_TABLE[action];
    const riskLevel = riskLevelOfKnownAction(action);
    const readOnly = riskLevel === ACTION_RISK_LEVELS.R0;
    return [action, Object.freeze({
      action,
      level: meta.level,
      snowlumaOnly: meta.snowlumaOnly === true,
      probeSafe: isProbeSafeAction(action),
      readOnly,
      mutating: !readOnly,
      riskLevel,
      known: true
    })];
  })
));

/** 取动作元数据；目录外动作按保守默认（R2、会写、不可探测、known:false）返回。 */
export function actionMetadata(action) {
  const name = typeof action === 'string' ? action : '';
  if (Object.prototype.hasOwnProperty.call(ACTION_METADATA, name)) return ACTION_METADATA[name];
  return Object.freeze({
    action: name,
    level: 'unknown',
    snowlumaOnly: false,
    probeSafe: false,
    readOnly: false,
    mutating: true,
    riskLevel: ACTION_RISK_LEVELS.R2,
    known: false
  });
}

export function riskLevelOf(action) { return actionMetadata(action).riskLevel; }
export function isReadOnlyAction(action) { return actionMetadata(action).readOnly === true; }

/* -------------------------------------------------------------------------- */
/* 能力报告标注 / 能力快照（§1.5）                                              */
/* -------------------------------------------------------------------------- */

/**
 * 给旧能力账本报告补契约元信息（不丢旧字段，不改旧字段值）：
 *   contractVersion, generatedAt(ISO), backendId, backendVersion, buildId, protocol,
 *   probedAt, expiresAt, accountId, warnings
 * meta 可传：accountId / backendId / backendVersion / buildId / protocol / probedAt / expiresAt / warnings / now。
 */
export function withCapabilityReportMeta(report, meta = {}) {
  const r = report && typeof report === 'object' ? report : {};
  const m = meta && typeof meta === 'object' ? meta : {};
  const backend = isPlainObject(r.backend) ? r.backend : { kind: 'unknown', version: '0.0.0' };
  return {
    ...r,
    contractVersion: QQ_CONTRACT_VERSION,
    generatedAt: toIsoTime(m.generatedAt !== undefined ? m.generatedAt : m.now),
    backend,
    backendId: m.backendId !== undefined ? m.backendId : (r.backendId !== undefined ? r.backendId : (backend.kind ?? null)),
    backendVersion: m.backendVersion !== undefined ? m.backendVersion : (r.backendVersion !== undefined ? r.backendVersion : (backend.version ?? null)),
    buildId: m.buildId !== undefined ? m.buildId : (r.buildId ?? null),
    protocol: m.protocol !== undefined ? m.protocol : (r.protocol ?? null),
    accountId: m.accountId !== undefined ? m.accountId : (r.accountId ?? null),
    probedAt: m.probedAt !== undefined ? nullableIso(m.probedAt) : (r.probedAt !== undefined ? nullableIso(r.probedAt) : null),
    expiresAt: m.expiresAt !== undefined ? nullableIso(m.expiresAt) : (r.expiresAt !== undefined ? nullableIso(r.expiresAt) : null),
    warnings: Array.isArray(m.warnings) ? [...m.warnings] : (Array.isArray(r.warnings) ? r.warnings : [])
  };
}

/** 能力快照 support 枚举（§1.5）。 */
export const CAPABILITY_SUPPORTS = Object.freeze({ YES: 'yes', PARTIAL: 'partial', NO: 'no', UNKNOWN: 'unknown' });
export const CAPABILITY_SNAPSHOT_SOURCES = Object.freeze({ ADVERTISED: 'advertised', PROBE: 'probe', OBSERVED: 'observed', CONFIG: 'config' });
const SUPPORT_VALUE_SET = new Set(Object.values(CAPABILITY_SUPPORTS));
const SNAPSHOT_SOURCE_SET = new Set(Object.values(CAPABILITY_SNAPSHOT_SOURCES));

/** 归一化能力快照里的单项：{ support, source, requires[], evidence?, limits?, reason?, hint? }。 */
export function capabilityAction(input = {}) {
  const i = input && typeof input === 'object' ? input : {};
  const out = {
    support: SUPPORT_VALUE_SET.has(i.support) ? i.support : CAPABILITY_SUPPORTS.UNKNOWN,
    source: SNAPSHOT_SOURCE_SET.has(i.source) ? i.source : CAPABILITY_SNAPSHOT_SOURCES.CONFIG,
    requires: Array.isArray(i.requires) ? i.requires.filter((s) => typeof s === 'string' && s) : []
  };
  if (i.evidence !== undefined && i.evidence !== null) out.evidence = i.evidence;
  if (i.limits !== undefined && i.limits !== null) out.limits = i.limits;
  if (typeof i.reason === 'string' && i.reason) out.reason = i.reason;
  if (typeof i.hint === 'string' && i.hint) out.hint = i.hint;
  return out;
}

/** 契约 §1.5 CapabilitySnapshot 构造器（actions 允许传 Map 或普通对象）。 */
export function capabilitySnapshot(input = {}) {
  const i = input && typeof input === 'object' ? input : {};
  const actions = {};
  if (i.actions instanceof Map) {
    for (const [name, item] of i.actions) actions[String(name)] = capabilityAction(item || {});
  } else if (isPlainObject(i.actions)) {
    for (const [name, item] of Object.entries(i.actions)) actions[name] = capabilityAction(item || {});
  }
  return {
    ok: i.ok !== false,
    contractVersion: QQ_CONTRACT_VERSION,
    generatedAt: toIsoTime(i.now !== undefined ? i.now : i.generatedAt),
    accountId: i.accountId ?? null,
    backendId: i.backendId ?? null,
    backendVersion: i.backendVersion ?? null,
    buildId: i.buildId ?? null,
    protocol: i.protocol ?? null,
    probedAt: nullableIso(i.probedAt),
    expiresAt: nullableIso(i.expiresAt),
    actions,
    warnings: Array.isArray(i.warnings) ? [...i.warnings] : []
  };
}

const LEGACY_STATUS_TO_SUPPORT = Object.freeze({
  supported: CAPABILITY_SUPPORTS.YES,
  unsupported: CAPABILITY_SUPPORTS.NO,
  unknown: CAPABILITY_SUPPORTS.UNKNOWN
});
const LEGACY_SOURCE_TO_SNAPSHOT = Object.freeze({
  declared: CAPABILITY_SNAPSHOT_SOURCES.ADVERTISED,
  default: CAPABILITY_SNAPSHOT_SOURCES.CONFIG,
  disabled: CAPABILITY_SNAPSHOT_SOURCES.CONFIG,
  probe: CAPABILITY_SNAPSHOT_SOURCES.PROBE,
  observed: CAPABILITY_SNAPSHOT_SOURCES.OBSERVED,
  negative: CAPABILITY_SNAPSHOT_SOURCES.PROBE
});

/** 把旧 CapabilityLedger.report() 的三态报告映射成 §1.5 CapabilitySnapshot（供 core.capabilities() 用）。 */
export function capabilitySnapshotFromReport(report, meta = {}) {
  const r = report && typeof report === 'object' ? report : {};
  const m = meta && typeof meta === 'object' ? meta : {};
  const actions = {};
  for (const it of Array.isArray(r.actions) ? r.actions : []) {
    if (!it || typeof it.action !== 'string' || !it.action) continue;
    const item = {
      support: LEGACY_STATUS_TO_SUPPORT[it.status] ?? CAPABILITY_SUPPORTS.UNKNOWN,
      source: LEGACY_SOURCE_TO_SNAPSHOT[it.source] ?? CAPABILITY_SNAPSHOT_SOURCES.CONFIG,
      requires: []
    };
    if (it.evidence && typeof it.evidence === 'object') {
      item.evidence = { probe: it.evidence.kind ?? null, at: nullableIso(it.evidence.at), resultVersion: it.version ?? null, detail: it.evidence };
    }
    if (item.support === CAPABILITY_SUPPORTS.NO) item.reason = '后端明确不支持该能力（negative 证据）';
    if (item.support === CAPABILITY_SUPPORTS.UNKNOWN) item.hint = '尚未探测或最近一次结果不确定；请在能力页显式刷新探测（只探测只读动作）。';
    actions[it.action] = capabilityAction(item);
  }
  const backend = isPlainObject(r.backend) ? r.backend : {};
  return capabilitySnapshot({
    accountId: m.accountId !== undefined ? m.accountId : (r.accountId ?? null),
    backendId: m.backendId !== undefined ? m.backendId : (r.backendId ?? backend.kind ?? null),
    backendVersion: m.backendVersion !== undefined ? m.backendVersion : (r.backendVersion ?? backend.version ?? null),
    buildId: m.buildId !== undefined ? m.buildId : (r.buildId ?? null),
    protocol: m.protocol !== undefined ? m.protocol : (r.protocol ?? null),
    probedAt: m.probedAt !== undefined ? m.probedAt : (r.probedAt ?? null),
    expiresAt: m.expiresAt !== undefined ? m.expiresAt : (r.expiresAt ?? null),
    warnings: Array.isArray(m.warnings) ? m.warnings : (Array.isArray(r.warnings) ? r.warnings : []),
    now: m.now !== undefined ? m.now : Date.now(),
    actions
  });
}

/* -------------------------------------------------------------------------- */
/* health 构造器（§1.4）                                                        */
/* -------------------------------------------------------------------------- */

export const QQ_RUNTIME_LIFECYCLES = Object.freeze({
  STOPPED: 'stopped', STARTING: 'starting', RUNNING: 'running', STOPPING: 'stopping', FAULTED: 'faulted'
});
export const QQ_RUNTIME_LOGIN_STATES = Object.freeze({
  IDLE: 'idle', QR_READY: 'qr-ready', SCANNED: 'scanned', CONFIRMED: 'confirmed',
  EXPIRED: 'expired', FAILED: 'failed', LOGGED_IN: 'logged-in', LOGGED_OUT: 'logged-out'
});
export const QQ_RUNTIME_TRANSPORTS = Object.freeze({
  OFFLINE: 'offline', CONNECTING: 'connecting', CONNECTED: 'connected', RECONNECTING: 'reconnecting', STALLED: 'stalled'
});
export const QQ_RUNTIME_LIFECYCLE_VALUES = Object.freeze(Object.values(QQ_RUNTIME_LIFECYCLES));
export const QQ_RUNTIME_LOGIN_STATE_VALUES = Object.freeze(Object.values(QQ_RUNTIME_LOGIN_STATES));
export const QQ_RUNTIME_TRANSPORT_VALUES = Object.freeze(Object.values(QQ_RUNTIME_TRANSPORTS));

/** 一条健康证据：{ source, at(ISO), ok, detail }。缺省 at = 现在。 */
export function healthEvidence(input = {}) {
  const i = input && typeof input === 'object' ? input : {};
  return {
    source: typeof i.source === 'string' && i.source ? i.source : 'unknown',
    at: toIsoTime(i.at),
    ok: i.ok === true,
    detail: i.detail === undefined ? null : i.detail
  };
}

function guessHealthCode(state) {
  if (state.lifecycle === 'stopped' || state.lifecycle === 'stopping') return QQ_RUNTIME_CODES.NOT_STARTED;
  if (state.transport !== 'connected') return QQ_RUNTIME_CODES.BACKEND_DISCONNECTED;
  if (!state.loggedIn) return QQ_RUNTIME_CODES.LOGIN_REQUIRED;
  if (state.receiveHealthy === false || state.heartbeatStalled === true) return QQ_RUNTIME_CODES.HEALTH_UNKNOWN;
  return QQ_RUNTIME_CODES.HEALTH_UNKNOWN;
}

/**
 * 契约 §1.4 HealthReport 构造器（纯函数）。
 *  - 默认值：lifecycle 'stopped'、loginState 'idle'、transport 'offline'、connected/loggedIn false、
 *    receiveHealthy/heartbeatStalled/lastProbe* null、evidence []、其余 time 字段 null（ISO）。
 *  - ok 缺省 = healthy === true；不健康且未给 code 时按状态推断 code，并用错误目录补齐 error/hint。
 *  - 可传 `now` 作缺省时间基准（不会出现在返回对象里）。
 *  - 显式 `{ ok:true, healthy:false, code, error, hint }` 表示「探针成功但业务不可用」。
 */
export function createHealthReport(fields = {}) {
  const f = fields && typeof fields === 'object' ? fields : {};
  const { now, ...rest } = f;
  const baseMs = now !== undefined ? now : Date.now();
  const healthy = f.healthy === true;
  const ok = f.ok !== undefined ? f.ok === true : healthy;
  const evidence = Array.isArray(f.evidence)
    ? f.evidence.map((e) => healthEvidence(e && typeof e === 'object' ? e : {}))
    : [];
  const out = {
    ...rest,
    contractVersion: QQ_CONTRACT_VERSION,
    ok,
    healthy,
    accountId: f.accountId ?? null,
    backend: f.backend ?? null,
    at: toIsoTime(f.at, baseMs),
    lifecycle: typeof f.lifecycle === 'string' && f.lifecycle ? f.lifecycle : QQ_RUNTIME_LIFECYCLES.STOPPED,
    loginState: typeof f.loginState === 'string' && f.loginState ? f.loginState : QQ_RUNTIME_LOGIN_STATES.IDLE,
    transport: typeof f.transport === 'string' && f.transport ? f.transport : QQ_RUNTIME_TRANSPORTS.OFFLINE,
    connected: f.connected === true,
    loggedIn: f.loggedIn === true,
    selfId: f.selfId ?? null,
    nickname: f.nickname ?? null,
    receiveHealthy: f.receiveHealthy === undefined || f.receiveHealthy === null ? null : f.receiveHealthy === true,
    heartbeatStalled: f.heartbeatStalled === true,
    lastHeartbeatAt: nullableIso(f.lastHeartbeatAt),
    lastEventAt: nullableIso(f.lastEventAt),
    lastProbeAt: nullableIso(f.lastProbeAt),
    lastProbeOk: f.lastProbeOk === undefined || f.lastProbeOk === null ? null : f.lastProbeOk === true,
    evidence
  };
  if (!out.ok) {
    const code = normalizeRuntimeCode(f.code) || guessHealthCode(out);
    const fallback = errorResult(code, f.error, f.hint, {});
    out.code = fallback.code;
    out.error = fallback.error;
    out.hint = fallback.hint;
  } else if (f.code !== undefined) {
    out.code = normalizeRuntimeCode(f.code);
    if (f.error !== undefined) out.error = f.error;
    if (f.hint !== undefined) out.hint = f.hint;
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* 配置 schema 校验（§1.10；含 qq.native.*）                                    */
/* -------------------------------------------------------------------------- */

export const QQ_CONFIG_ERROR_CODES = Object.freeze({
  INVALID_TYPE: 'QQ_CONFIG_INVALID_TYPE',
  INVALID_VALUE: 'QQ_CONFIG_INVALID_VALUE',
  OUT_OF_RANGE: 'QQ_CONFIG_OUT_OF_RANGE',
  UNKNOWN_BACKEND: 'QQ_CONFIG_UNKNOWN_BACKEND',
  DUPLICATE_ACCOUNT: 'QQ_CONFIG_DUPLICATE_ACCOUNT',
  INVALID_ACCOUNT_ID: 'QQ_CONFIG_INVALID_ACCOUNT_ID',
  DEFAULT_ACCOUNT_MISSING: 'QQ_CONFIG_DEFAULT_ACCOUNT_MISSING',
  UNSAFE_VALUE: 'QQ_CONFIG_UNSAFE_VALUE',
  // 仅 warnings
  NUMERIC_ACCOUNT_REF: 'QQ_CONFIG_WARNING_NUMERIC_ACCOUNT_REF',
  WRITE_RETRY_ENABLED: 'QQ_CONFIG_WARNING_WRITE_RETRY_ENABLED'
});

export const QQ_RUNTIME_BACKENDS = Object.freeze(['native', 'legacy-snowluma', 'external-onebot', 'llbot', 'mock']);
export const QQ_NATIVE_PROFILE_CHANNELS = Object.freeze(['stable', 'canary']);
export const QQ_NATIVE_LOG_LEVELS = Object.freeze(['debug', 'info', 'warn', 'error']);

/**
 * qq 配置节的安全默认值（纯增量，不改存量行为）：
 *   enabled 缺省 true（旧行为）；backend 缺省 legacy-snowluma（存量保持旧后端，新装默认由配置层决定）。
 */
export const QQ_CONFIG_DEFAULTS = Object.freeze({
  enabled: true,
  backend: 'legacy-snowluma',
  defaultAccountId: null,
  timeoutMs: 20000,
  retry: Object.freeze({ read: 1, write: 0, maxBackoffMs: 5000 }),
  policy: Object.freeze({ requireConfirm: Object.freeze(['R2', 'R3']), allowAtAll: false }),
  media: Object.freeze({ dir: 'media', maxDownloadBytes: 104857600 }),
  accounts: Object.freeze([]),
  native: Object.freeze({
    experimental: false,
    accountRefs: Object.freeze([]),
    autoStart: false,
    profileChannel: 'stable',
    maxRestarts: 3,
    logLevel: 'info'
  })
});

const ACCOUNT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const SECRET_KEY_RE = /(token|secret|password|passwd|cookie|authorization|credential)/i;
const UNSAFE_REF_RE = /^(https?:|file:|data:|bearer\s)/i;

function configError(path, code, message, hint) {
  return { path, code, message, hint };
}

/**
 * 校验 qq 配置节（传入的是 `qq` 对象本身，不是根配置）。
 * 纯函数：不修改入参、不写盘、不启动任何东西。返回：
 *   { ok, applied:false, restartRequired, errors:[{path,code,message,hint}], warnings:[...same], changedKeys, value }
 *  - 不认识的字段原样保留在 value（不静默执行、不丢失）；但 qq.native 下的疑似凭据字段会报 UNSAFE_VALUE。
 *  - options.current（可选）：当前已生效的 qq 配置节；用于计算 changedKeys 与 restartRequired。
 *  - options.now（可选）：测试用时间基准（只影响内部默认值，无时间字段输出）。
 *  - restartRequired：变更命中 qq.backend / qq.accounts / qq.defaultAccountId / qq.native.* 时为 true；
 *    enabled / timeoutMs / retry / policy / media 属热生效（false）。
 */
export function validateQQConfig(qq, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const errors = [];
  const warnings = [];
  const err = (path, code, message, hint) => { errors.push(configError(path, code, message, hint)); };
  const warn = (path, code, message, hint) => { warnings.push(configError(path, code, message, hint)); };

  if (qq !== undefined && qq !== null && !isPlainObject(qq)) {
    err('qq', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq 配置必须是一个对象', '请把 config.json 的 qq 改成 {...} 对象后重试。');
    return { ok: false, applied: false, restartRequired: false, errors, warnings, changedKeys: [], value: {} };
  }
  const src = qq === undefined || qq === null ? {} : qq;
  const value = cloneConfigValue(src);

  // ---- qq.enabled ----
  if (src.enabled === undefined) value.enabled = QQ_CONFIG_DEFAULTS.enabled;
  else if (typeof src.enabled !== 'boolean') {
    err('qq.enabled', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.enabled 必须是布尔值', '将 qq.enabled 设为 true 或 false 后重试（缺省视为启用，保持旧行为）。');
  }

  // ---- qq.backend ----
  if (src.backend === undefined) value.backend = QQ_CONFIG_DEFAULTS.backend;
  else if (typeof src.backend !== 'string' || !QQ_RUNTIME_BACKENDS.includes(src.backend)) {
    err('qq.backend', QQ_CONFIG_ERROR_CODES.UNKNOWN_BACKEND, `未知的 QQ 后端：${JSON.stringify(src.backend)}`, `请把 qq.backend 设为以下之一：${QQ_RUNTIME_BACKENDS.join(' / ')}。存量配置建议保持 legacy-snowluma，不自动切换。`);
  }

  // ---- qq.timeoutMs ----
  if (src.timeoutMs === undefined) value.timeoutMs = QQ_CONFIG_DEFAULTS.timeoutMs;
  else if (typeof src.timeoutMs !== 'number' || !Number.isFinite(src.timeoutMs)) {
    err('qq.timeoutMs', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.timeoutMs 必须是整数毫秒数', '请把 qq.timeoutMs 设为 1–600000 的整数（默认 20000）。');
  } else if (!Number.isInteger(src.timeoutMs) || src.timeoutMs < 1 || src.timeoutMs > 600000) {
    err('qq.timeoutMs', QQ_CONFIG_ERROR_CODES.OUT_OF_RANGE, 'qq.timeoutMs 超出范围（1–600000 的整数）', '请把 qq.timeoutMs 设为 1–600000 的整数毫秒（默认 20000）；0 不合法。');
  }

  // ---- qq.retry ----
  if (src.retry !== undefined && !isPlainObject(src.retry)) {
    err('qq.retry', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.retry 必须是对象', '请把 qq.retry 写成 { read, write, maxBackoffMs } 对象后重试。');
  } else {
    const r = isPlainObject(src.retry) ? src.retry : {};
    value.retry = { ...cloneConfigValue(QQ_CONFIG_DEFAULTS.retry), ...cloneConfigValue(r) };
    const checkInt = (key, min, max) => {
      if (r[key] === undefined) return;
      const path = `qq.retry.${key}`;
      if (typeof r[key] !== 'number' || !Number.isInteger(r[key])) {
        err(path, QQ_CONFIG_ERROR_CODES.INVALID_TYPE, `${path} 必须是整数`, `请把 ${path} 设为 ${min}–${max} 的整数。`);
      } else if (r[key] < min || r[key] > max) {
        err(path, QQ_CONFIG_ERROR_CODES.OUT_OF_RANGE, `${path} 超出范围（${min}–${max}）`, `请把 ${path} 设为 ${min}–${max} 的整数。`);
      }
    };
    checkInt('read', 0, 10);
    checkInt('write', 0, 10);
    checkInt('maxBackoffMs', 0, 60000);
    if (typeof r.write === 'number' && r.write > 0) {
      warn('qq.retry.write', QQ_CONFIG_ERROR_CODES.WRITE_RETRY_ENABLED, '已开启写操作自动重试；发送结果未知时可能造成重复消息/重复操作', '写操作默认不重试（write:0）；只有具备幂等键且服务端已实现去重的动作才可考虑开启。');
    }
  }

  // ---- qq.policy ----
  if (src.policy !== undefined && !isPlainObject(src.policy)) {
    err('qq.policy', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.policy 必须是对象', '请把 qq.policy 写成 { requireConfirm, allowAtAll } 对象后重试。');
  } else {
    const p = isPlainObject(src.policy) ? src.policy : {};
    value.policy = { ...cloneConfigValue(QQ_CONFIG_DEFAULTS.policy), ...cloneConfigValue(p) };
    if (p.requireConfirm !== undefined) {
      const list = p.requireConfirm;
      if (!Array.isArray(list) || list.some((x) => typeof x !== 'string' || !['R0', 'R1', 'R2', 'R3'].includes(x))) {
        err('qq.policy.requireConfirm', QQ_CONFIG_ERROR_CODES.INVALID_VALUE, 'qq.policy.requireConfirm 必须是 R0–R3 的字符串数组', '请把 qq.policy.requireConfirm 设为 ["R2","R3"]（默认）；R3 不允许豁免。');
      } else if (!list.includes('R3')) {
        err('qq.policy.requireConfirm', QQ_CONFIG_ERROR_CODES.INVALID_VALUE, 'R3（破坏性/治理权动作）不允许通过配置豁免确认', '请把 "R3" 加回 qq.policy.requireConfirm（默认 ["R2","R3"]）；每一次 R3 都必须显式确认。');
      }
    }
    if (p.allowAtAll !== undefined && typeof p.allowAtAll !== 'boolean') {
      err('qq.policy.allowAtAll', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.policy.allowAtAll 必须是布尔值（默认 false）', '请把 qq.policy.allowAtAll 设为 true 或 false。');
    }
  }

  // ---- qq.media ----
  if (src.media !== undefined && !isPlainObject(src.media)) {
    err('qq.media', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.media 必须是对象', '请把 qq.media 写成 { dir, maxDownloadBytes } 对象后重试。');
  } else {
    const med = isPlainObject(src.media) ? src.media : {};
    value.media = { ...cloneConfigValue(QQ_CONFIG_DEFAULTS.media), ...cloneConfigValue(med) };
    if (med.dir !== undefined) {
      const dir = med.dir;
      const bad = typeof dir !== 'string' || !dir.trim() || /[\u0000-\u001f]/.test(dir)
        || /^[A-Za-z]:/.test(dir) || dir.startsWith('/') || dir.startsWith('\\')
        || dir.split(/[\\/]+/).some((seg) => seg === '..');
      if (bad) err('qq.media.dir', QQ_CONFIG_ERROR_CODES.INVALID_VALUE, 'qq.media.dir 必须是 state 目录下的相对路径（禁止绝对路径与 ..）', '请把 qq.media.dir 设为相对目录名（如 "media"），不能以 /、\\ 或盘符开头，也不能包含 .. 路径段。');
    }
    if (med.maxDownloadBytes !== undefined) {
      const n = med.maxDownloadBytes;
      if (typeof n !== 'number' || !Number.isInteger(n)) {
        err('qq.media.maxDownloadBytes', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.media.maxDownloadBytes 必须是整数（字节）', '请把 qq.media.maxDownloadBytes 设为 1–2147483647 的整数（默认 104857600）。');
      } else if (n < 1 || n > 2147483647) {
        err('qq.media.maxDownloadBytes', QQ_CONFIG_ERROR_CODES.OUT_OF_RANGE, 'qq.media.maxDownloadBytes 超出范围（1–2147483647）', '请把 qq.media.maxDownloadBytes 设为 1–2147483647 的整数（默认 104857600）。');
      }
    }
  }

  // ---- qq.accounts ----
  const seenAccountIds = new Set();
  if (src.accounts !== undefined && !Array.isArray(src.accounts)) {
    err('qq.accounts', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.accounts 必须是数组', '请把 qq.accounts 写成账号对象数组（可留空 [] 走单账号/旧配置）。');
  } else if (Array.isArray(src.accounts)) {
    const out = [];
    src.accounts.forEach((item, i) => {
      const at = `qq.accounts[${i}]`;
      if (!isPlainObject(item)) {
        err(at, QQ_CONFIG_ERROR_CODES.INVALID_TYPE, '账号项必须是对象', '请把每个账号写成 { id, label?, enabled?, selfIdHint?, credentialRef?, network? }。');
        out.push(cloneConfigValue(item));
        return;
      }
      const acc = cloneConfigValue(item);
      if (typeof item.id !== 'string' || !ACCOUNT_ID_RE.test(item.id)) {
        err(`${at}.id`, QQ_CONFIG_ERROR_CODES.INVALID_ACCOUNT_ID, 'accountId 不合法', 'accountId 须为 1–64 位字母/数字/-/_，以字母或数字开头；它是稳定的本地 ID，不要用路径或带 .. 的名字。');
      } else if (seenAccountIds.has(item.id)) {
        err(`${at}.id`, QQ_CONFIG_ERROR_CODES.DUPLICATE_ACCOUNT, `accountId 重复：${item.id}`, '请给每个账号设置唯一的 id。');
      } else {
        seenAccountIds.add(item.id);
        if (/^\d{5,}$/.test(item.id)) warn(`${at}.id`, QQ_CONFIG_ERROR_CODES.NUMERIC_ACCOUNT_REF, 'accountId 看起来像 QQ 号；建议用稳定本地 ID（如 primary）', 'accountId 会用于本地目录名；请不要直接用 QQ 号明文当路径或唯一主键。');
      }
      if (item.enabled !== undefined && typeof item.enabled !== 'boolean') {
        err(`${at}.enabled`, QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'enabled 必须是布尔值', `请把 ${at}.enabled 设为 true 或 false（缺省 true）。`);
      }
      if (item.label !== undefined && (typeof item.label !== 'string' || item.label.length > 80)) {
        err(`${at}.label`, QQ_CONFIG_ERROR_CODES.INVALID_VALUE, 'label 必须是不超过 80 字的字符串', '请缩短账号显示名或删除 label。');
      }
      if (item.selfIdHint !== undefined && item.selfIdHint !== null) {
        const s = typeof item.selfIdHint === 'number' ? String(item.selfIdHint) : item.selfIdHint;
        if (typeof s !== 'string' || !/^\d{5,15}$/.test(s)) {
          err(`${at}.selfIdHint`, QQ_CONFIG_ERROR_CODES.INVALID_VALUE, 'selfIdHint 必须是 5–15 位数字（QQ 号提示，可选）', '请填写该账号的 QQ 号提示（纯数字），或删除该字段。');
        }
      }
      if (item.credentialRef !== undefined) {
        const ref = item.credentialRef;
        if (typeof ref !== 'string' || !ref.trim() || ref.length > 256 || /[\s\u0000-\u001f]/.test(ref) || UNSAFE_REF_RE.test(ref)) {
          err(`${at}.credentialRef`, QQ_CONFIG_ERROR_CODES.UNSAFE_VALUE, 'credentialRef 必须是凭据引用，不是凭据本身', '只存引用（如 "cred:qq/primary"）；不要把 token、密码、Cookie 或 URL 写进 config.json，它们应保存在系统凭据库。');
        }
      }
      if (item.network !== undefined) {
        if (!isPlainObject(item.network)) {
          err(`${at}.network`, QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'network 必须是对象', '请把 network 写成 { proxy?, requestTimeoutMs? }。');
        } else {
          const net = item.network;
          if (net.proxy !== undefined && net.proxy !== null) {
            if (typeof net.proxy !== 'string' || !net.proxy.trim() || /[\s\u0000-\u001f]/.test(net.proxy) || net.proxy.includes('@') || /^[a-z][a-z0-9+.-]*:\/\/[^/]*:[^/]*@/i.test(net.proxy)) {
              err(`${at}.network.proxy`, QQ_CONFIG_ERROR_CODES.UNSAFE_VALUE, 'network.proxy 必须是不含凭据的代理地址', '请只写代理地址（如 "system" 或 "http://127.0.0.1:7890"）；带用户名/密码的代理凭据请存入系统凭据库。');
            }
          }
          if (net.requestTimeoutMs !== undefined) {
            const n = net.requestTimeoutMs;
            if (typeof n !== 'number' || !Number.isInteger(n)) {
              err(`${at}.network.requestTimeoutMs`, QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'requestTimeoutMs 必须是整数', `请把 ${at}.network.requestTimeoutMs 设为 1–600000 的整数毫秒。`);
            } else if (n < 1 || n > 600000) {
              err(`${at}.network.requestTimeoutMs`, QQ_CONFIG_ERROR_CODES.OUT_OF_RANGE, 'requestTimeoutMs 超出范围（1–600000）', `请把 ${at}.network.requestTimeoutMs 设为 1–600000 的整数毫秒。`);
            }
          }
        }
      }
      out.push(acc);
    });
    value.accounts = out;
  } else {
    value.accounts = [];
  }

  // ---- qq.defaultAccountId ----
  if (src.defaultAccountId === undefined || src.defaultAccountId === null) {
    value.defaultAccountId = QQ_CONFIG_DEFAULTS.defaultAccountId;
  } else if (typeof src.defaultAccountId !== 'string' || !src.defaultAccountId.trim()) {
    err('qq.defaultAccountId', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.defaultAccountId 必须是非空字符串或 null', '请填写 qq.accounts 中某个账号的 id，或删除该字段。');
  } else if (seenAccountIds.size > 0 && !seenAccountIds.has(src.defaultAccountId)) {
    err('qq.defaultAccountId', QQ_CONFIG_ERROR_CODES.DEFAULT_ACCOUNT_MISSING, `qq.defaultAccountId 指向不存在的账号：${src.defaultAccountId}`, `请把 qq.defaultAccountId 设为已配置的账号 id（${[...seenAccountIds].join(' / ')}），或删除该字段。`);
  }

  // ---- qq.native.* ----
  if (src.native !== undefined && !isPlainObject(src.native)) {
    err('qq.native', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.native 必须是对象', '请把 qq.native 写成 { experimental, accountRefs, autoStart, profileChannel, maxRestarts, logLevel } 对象。');
  } else {
    const n = isPlainObject(src.native) ? src.native : {};
    value.native = { ...cloneConfigValue(QQ_CONFIG_DEFAULTS.native), ...cloneConfigValue(n) };
    for (const key of Object.keys(n)) {
      if (SECRET_KEY_RE.test(key)) {
        err(`qq.native.${key}`, QQ_CONFIG_ERROR_CODES.UNSAFE_VALUE, `qq.native.${key} 看起来是凭据；config.json 只允许存开关与不透明 accountRef`, '请删除该字段；token / Cookie / 密码 / 密钥必须存入系统凭据库（SecretStore），不能写入 config.json。');
      }
    }
    if (n.experimental !== undefined && typeof n.experimental !== 'boolean') {
      err('qq.native.experimental', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.native.experimental 必须是布尔值（默认 false）', '请把 qq.native.experimental 设为 true 或 false。');
    }
    if (n.autoStart !== undefined && typeof n.autoStart !== 'boolean') {
      err('qq.native.autoStart', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.native.autoStart 必须是布尔值（默认 false）', '请把 qq.native.autoStart 设为 true 或 false。');
    }
    if (n.profileChannel !== undefined && !QQ_NATIVE_PROFILE_CHANNELS.includes(n.profileChannel)) {
      err('qq.native.profileChannel', QQ_CONFIG_ERROR_CODES.INVALID_VALUE, 'qq.native.profileChannel 只能是 "stable" 或 "canary"', '请把 qq.native.profileChannel 设为 "stable"（默认）或 "canary"。');
    }
    if (n.maxRestarts !== undefined) {
      const v = n.maxRestarts;
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 20) {
        err('qq.native.maxRestarts', QQ_CONFIG_ERROR_CODES.OUT_OF_RANGE, 'qq.native.maxRestarts 必须是 0–20 的整数', '请把 qq.native.maxRestarts 设为 0–20 的整数（默认 3；0 表示不自动重启）。');
      }
    }
    if (n.logLevel !== undefined && !QQ_NATIVE_LOG_LEVELS.includes(n.logLevel)) {
      err('qq.native.logLevel', QQ_CONFIG_ERROR_CODES.INVALID_VALUE, 'qq.native.logLevel 只能是 debug / info / warn / error', '请把 qq.native.logLevel 设为 debug、info（默认）、warn 或 error。');
    }
    if (n.accountRefs !== undefined) {
      if (!Array.isArray(n.accountRefs)) {
        err('qq.native.accountRefs', QQ_CONFIG_ERROR_CODES.INVALID_TYPE, 'qq.native.accountRefs 必须是字符串数组', '请把 qq.native.accountRefs 设为不透明账号引用数组（如 ["cred:qq/primary"]）。');
      } else {
        const seenRefs = new Set();
        n.accountRefs.forEach((ref, i) => {
          const at = `qq.native.accountRefs[${i}]`;
          // 不透明引用允许单斜杠分隔（如 "cred:qq/primary"，与 credentialRef / 错误提示示例一致），
          // 但拒绝绝对路径、盘符、反斜杠、.. 路径段、空白与控制字符。
          if (typeof ref !== 'string' || !ref.trim() || ref.length > 128 || ref.startsWith('/') || ref.includes('\\') || ref.includes('..') || ref.includes('://') || /^[A-Za-z]:/.test(ref) || /[\s\u0000-\u001f]/.test(ref)) {
            err(at, QQ_CONFIG_ERROR_CODES.INVALID_VALUE, 'accountRef 必须是不透明、非路径的短字符串', '请使用如 "cred:qq/primary" 的不透明引用；不要放路径、完整 QQ 号或凭据。');
          } else if (seenRefs.has(ref)) {
            err(at, QQ_CONFIG_ERROR_CODES.DUPLICATE_ACCOUNT, `accountRef 重复：${ref}`, '请移除重复的 accountRef。');
          } else {
            seenRefs.add(ref);
            if (/^\d{5,15}$/.test(ref)) warn(at, QQ_CONFIG_ERROR_CODES.NUMERIC_ACCOUNT_REF, 'accountRef 看起来像 QQ 号；应使用不透明引用', '请用不透明 accountRef（如 "cred:qq/primary"）；QQ 号只应存在加密凭据库/账号记录里。');
          }
        });
      }
    }
  }

  // ---- changedKeys / restartRequired ----
  let changedKeys = [];
  const current = opts.current !== undefined ? opts.current : opts.base;
  if (current !== undefined && current !== null) {
    const prev = validateQQConfig(current, {}).value;
    // 统一成根配置里的完整点分路径（qq.backend / qq.native.experimental …），
    // 这样 changedKeys 与 errors[].path、isRestartRequiredQQConfigKey() 同一种写法。
    changedKeys = diffQQConfigKeys(prev, value).map((key) => `qq.${key}`);
  }
  const restartRequired = changedKeys.some((key) => isRestartRequiredQQConfigKey(key));

  return {
    ok: errors.length === 0,
    applied: false,
    restartRequired,
    errors,
    warnings,
    changedKeys,
    value
  };
}

/** 返回带默认值的 qq 配置节副本（不修改入参；不保证校验通过，仅做归一化）。 */
export function normalizeQQConfig(qq) {
  return validateQQConfig(qq, {}).value;
}

/** 哪些 qq.* 配置键变更需要重启账号/后端（其余为热生效）。 */
export function isRestartRequiredQQConfigKey(key) {
  if (typeof key !== 'string') return false;
  return key === 'qq.backend' || key === 'qq.accounts' || key.startsWith('qq.accounts.')
    || key === 'qq.defaultAccountId' || key.startsWith('qq.native.');
}

function flattenConfig(value, prefix, out) {
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.length === 0 && prefix) out[prefix] = '{}';
    for (const k of keys) flattenConfig(value[k], prefix ? `${prefix}.${k}` : k, out);
  } else if (Array.isArray(value)) {
    out[prefix] = JSON.stringify(value);
  } else {
    out[prefix] = JSON.stringify(value === undefined ? null : value);
  }
  return out;
}

/** 比较两个 qq 配置节（或任意配置对象），返回变化的点分路径列表。 */
export function diffQQConfigKeys(prev, next) {
  const a = flattenConfig(prev === undefined ? {} : prev, '', {});
  const b = flattenConfig(next === undefined ? {} : next, '', {});
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => a[k] !== b[k]).sort();
}

/** 浏览器端 / 文档用：契约清单（用于测试与设置页展示）。 */
export const QQ_CONTRACT_CAPABILITIES = Object.freeze({
  contractVersion: QQ_CONTRACT_VERSION,
  has: Object.freeze({
    errorCodes: true,
    resultBuilders: true,
    outcomeEnum: true,
    healthBuilder: true,
    capabilitySnapshot: true,
    actionMetadata: true,
    configValidation: true
  })
});
