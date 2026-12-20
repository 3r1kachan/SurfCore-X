// QQ 桥接页的纯逻辑层：状态派生 / 错误映射 / 数据规整 / 配置差异 / 登录校验。
// 不依赖 React 与 DOM，可在 Node 里直接 import 做单测（scripts/test-qqbridge-model.mjs）。

export const MASK = '********';
export const POLL_MS = 5000;
export const LOCK_MS = 15 * 60 * 1000;
export const LOG_POLL_MS = 5000;
export const LIST_POLL_MS = 5000;

/** QQ 桥接页的 8 个子页签（永远全部可见；未登录时受保护分区显示登录引导，而不是消失）。 */
export const SUBTABS = [
  { id: 'overview', label: '总览' },
  { id: 'accounts', label: '账号配置' },
  { id: 'processes', label: '进程注入' },
  { id: 'logs', label: '日志' },
  { id: 'debug', label: '调试' },
  { id: 'settings', label: '系统设置' },
  { id: 'updates', label: '更新与备份' },
  { id: 'webui', label: '官方 WebUI' },
];

/** 需要 SnowLuma 管理员会话的子页签（后端 /snowluma/* 除 status/login/logout 外都要 token）。 */
export const GATED_TABS = ['accounts', 'processes', 'logs', 'debug', 'settings', 'updates'];

export const SNOWLUMA_STATE_LABELS = {
  starting: '启动中',
  running: '运行中（OneBot 就绪）',
  external: '外部运行（非本应用托管）',
  'needs-login': '等待 QQ 登录（OneBot 端口未就绪）',
  'not-installed': '未发现安装',
  failed: '启动失败',
  stopped: '已停止',
  unknown: '未知',
};

/** SnowLuma 桌面端状态 → 文案（未知值原样显示，不吞信息）。 */
export function snowlumaStateLabel(state) {
  const key = String(state ?? '').toLowerCase();
  return SNOWLUMA_STATE_LABELS[key] || (state === undefined || state === null || state === '' ? '未知' : String(state));
}

/** SnowLuma 桌面端状态 → 状态点色调（复用 .sc-badge 的 ok/warn/bad/info/muted）。 */
export function snowlumaStateTone(state) {
  const key = String(state ?? '').toLowerCase();
  if (key === 'needs-login') return 'warn';
  if (key === 'starting') return 'info';
  if (key === 'failed' || key === 'not-installed') return 'bad';
  if (key === 'running' || key === 'external') return 'ok';
  return 'muted';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isPlainObjectValue(value) {
  return isPlainObject(value);
}

// ── 四段状态带：安装 → WebUI 可达 → 管理员已认证 → QQ 已加载 ──────────────────

/**
 * 四段状态派生。数据缺失一律「未知」，不猜；starting 时各段只显示「启动中」，
 * 绝不显示「未启动/未加载」。
 * @param {{svc?:object, dash?:object, host?:object, sl?:object}} sources 上次成功的响应
 */
export function deriveBands({ svc, dash, host, sl } = {}) {
  const h = isPlainObject(host) && host.ok !== false ? host : null;
  const s = isPlainObject(sl) && sl.ok !== false ? sl : null;
  const state = h ? String(h.state ?? '').toLowerCase() : '';
  const login = isPlainObject(dash) && isPlainObject(dash.qq) && isPlainObject(dash.qq.login) ? dash.qq.login : null;

  // ① 安装
  let installed;
  if (s && typeof s.installed === 'boolean') installed = s.installed;
  else if (h && typeof h.found === 'boolean') installed = h.found;
  else if (isPlainObject(svc?.snowluma) && typeof svc.snowluma.found === 'boolean') installed = svc.snowluma.found;
  let b1;
  if (installed === true) {
    const root = (isPlainObject(s?.install) && s.install.root) || (isPlainObject(h?.install) && h.install.homeDir) || h?.homeDir || '';
    b1 = { tone: 'ok', label: '已安装', detail: root ? `安装目录：${root}` : '已发现本机 SnowLuma 安装' };
  } else if (installed === false) {
    b1 = { tone: 'bad', label: '未安装', detail: '未发现 SnowLuma：请在「设置」里填写安装目录，或先安装官方版本。' };
  } else {
    b1 = { tone: 'muted', label: '未知', detail: '安装状态尚未返回' };
  }

  // ② WebUI 可达
  let b2;
  if (state === 'starting') b2 = { tone: 'info', label: '启动中', detail: '正在启动 SnowLuma，请稍候…' };
  else if (state === 'running') b2 = { tone: 'ok', label: '可达', detail: '由本应用启动（owned）' };
  else if (state === 'external') b2 = { tone: 'ok', label: '可达', detail: '外部实例（非本应用启动，本页不会停止/重启它）' };
  else if (state === 'needs-login') b2 = { tone: 'ok', label: '可达（等待 QQ 登录）', detail: 'WebUI 已启动，OneBot 端口尚未就绪' };
  else if (state === 'failed') b2 = { tone: 'bad', label: '不可达（启动失败）', detail: String(h?.error || '启动失败，查看总览里的错误与提示') };
  else if (state === 'stopped') b2 = { tone: 'muted', label: '不可达（未启动）', detail: '到「总览」启动 SnowLuma' };
  else if (state === 'not-installed') b2 = { tone: 'muted', label: '不可达（未安装）', detail: '安装 SnowLuma 后再启动' };
  else if (s && typeof s.running === 'boolean') b2 = s.running ? { tone: 'ok', label: '可达', detail: 'SnowLuma WebUI 端口在线' } : { tone: 'muted', label: '不可达', detail: 'SnowLuma WebUI 端口离线' };
  else if (Array.isArray(svc?.items)) {
    const item = svc.items.find((x) => x && x.id === 'snowluma');
    if (item && typeof item.alive === 'boolean') b2 = item.alive ? { tone: 'ok', label: '可达', detail: 'SnowLuma 端口在线' } : { tone: 'muted', label: '不可达', detail: 'SnowLuma 端口离线' };
    else b2 = { tone: 'muted', label: '未知', detail: 'WebUI 状态尚未返回' };
  } else b2 = { tone: 'muted', label: '未知', detail: 'WebUI 状态尚未返回' };

  // ③ 管理员已认证（SnowLuma 管理员会话，不是 QQ 登录）
  const auth = isPlainObject(s?.auth) ? s.auth : null;
  let b3;
  if (!auth || typeof auth.authenticated !== 'boolean') b3 = { tone: 'muted', label: '未知', detail: 'SnowLuma 管理状态尚未返回' };
  else if (auth.authenticated === true) b3 = { tone: 'ok', label: '已认证', detail: '管理员会话有效（令牌只保存在后端内存）' };
  else if (b2.tone !== 'ok') b3 = { tone: 'muted', label: '等待 WebUI 可达', detail: 'SnowLuma WebUI 可达后再登录管理员' };
  else b3 = { tone: 'warn', label: '未登录', detail: '在「总览」的管理员登录卡登录（≠ QQ 登录）' };

  // ④ QQ / OneBot 已加载
  const acct = login ? [login.nickname, login.userId].filter((x) => x !== null && x !== undefined && x !== '').join(' · ') : '';
  let b4;
  if (state === 'running') b4 = { tone: 'ok', label: '已加载（OneBot 就绪）', detail: acct || (login?.online === true ? 'QQ 账号在线' : 'OneBot 端口就绪') };
  else if (state === 'external') b4 = { tone: 'ok', label: '外部实例已就绪', detail: '外部实例的 OneBot 状态不由本应用管理' };
  else if (state === 'needs-login') b4 = { tone: 'warn', label: '等待 QQ 登录/加载', detail: '请在官方 QQ 客户端登录；SnowLuma 加载该进程后 OneBot 端口才会就绪' };
  else if (state === 'starting') b4 = { tone: 'info', label: '启动中', detail: 'SnowLuma 启动中，尚未加载 QQ' };
  else if (state === 'stopped' || state === 'failed' || state === 'not-installed') b4 = { tone: 'muted', label: '未加载', detail: state === 'stopped' ? 'SnowLuma 尚未启动' : state === 'failed' ? 'SnowLuma 启动失败，QQ 未加载' : 'SnowLuma 未安装' };
  else if (login && login.online === true) b4 = { tone: 'ok', label: '已加载（QQ 在线）', detail: acct };
  else if (login && login.connected === true) b4 = { tone: 'warn', label: 'OneBot 已连接（QQ 离线）', detail: acct };
  else if (dash) b4 = { tone: 'muted', label: '未加载', detail: 'QQ 未连接' };
  else b4 = { tone: 'muted', label: '未知', detail: 'QQ 加载状态尚未返回' };

  return [
    { key: 'installed', step: 1, title: '安装', ...b1 },
    { key: 'webui', step: 2, title: 'WebUI 可达', ...b2 },
    { key: 'admin', step: 3, title: '管理员已认证', ...b3 },
    { key: 'qq', step: 4, title: 'QQ 已加载', ...b4 },
  ];
}

/** 生命周期按钮可用性：外部实例不能停止/重启；starting 不能再次启动。 */
export function lifecycleAbilities(host) {
  const h = isPlainObject(host) ? host : null;
  const state = h ? String(h.state ?? '').toLowerCase() : '';
  const owned = h?.owned === true;
  return {
    state,
    known: Boolean(h && typeof h.state === 'string'),
    owned,
    external: state === 'external',
    starting: state === 'starting',
    canStart: state === 'stopped' || state === 'failed',
    canStop: owned && (state === 'running' || state === 'needs-login'),
    canRestart: owned && (state === 'running' || state === 'needs-login'),
  };
}

/** 顶栏主行动按钮：随生命周期与管理登录状态变化。 */
export function headerAction({ host, authenticated } = {}) {
  const state = isPlainObject(host) ? String(host.state ?? '').toLowerCase() : '';
  if (!isPlainObject(host)) return { kind: 'refresh', label: '刷新状态' };
  if (state === 'not-installed') return { kind: 'goto', target: 'overview', label: '查看安装说明' };
  if (state === 'starting') return { kind: 'wait', label: 'SnowLuma 启动中…' };
  if (state === 'stopped' || state === 'failed') return { kind: 'start', label: '启动 SnowLuma' };
  if (state === 'running' || state === 'external' || state === 'needs-login') {
    if (state === 'running' && authenticated !== true) return { kind: 'goto', target: 'overview', label: '登录 SnowLuma 管理员' };
    return { kind: 'goto', target: 'webui', label: '打开官方 WebUI' };
  }
  return { kind: 'refresh', label: '刷新状态' };
}

// ── 错误映射：上游 401/403/429/超时/success:false → 界面可见错误 + 下一步 ──────

const ERROR_MAP = {
  LLBOT_CONFIG_NOT_FOUND: { title: '未找到 LLBot 配置', next: '请检查 LLBot 安装目录、数据目录，或手动填写 HTTP 地址后点击「重试测试」。' },
  LLBOT_HTTP_URL_MISSING: { title: '缺少 LLBot HTTP 地址', next: '请填写 LLBot OneBot 11 的 HTTP 地址，或点击「重新发现/刷新」后再试。' },
  LLBOT_CONNECT_FAILED: { title: '无法连接 LLBot', next: '请确认 LLBot 已由你手动启动且 OneBot 11 的 HTTP 服务可访问，然后点击「重试测试」。' },
  LLBOT_TIMEOUT: { title: 'LLBot 响应超时', next: '请确认 LLBot 与 OneBot 11 正在运行、地址正确，然后点击「重试测试」。' },
  LLBOT_AUTH_REQUIRED: { title: 'LLBot 需要访问令牌', next: '请在 auth.luckylillia.com 获取 Auth Token，填入访问令牌后点击「重试测试」。' },
  LLBOT_BAD_RESPONSE: { title: 'LLBot 返回了无法识别的响应', next: '请确认 LLBot 已启用 OneBot 11 插件且地址指向其接口，然后点击「重试测试」。' },
  QQ_BACKEND_BAD_RESPONSE: { title: 'QQ 后端接口返回了无法识别的响应', next: '请确认桌面宿主已更新并正在运行，然后点击「重试」。' },
  // 原生（Native）后端：错误与下一步必须可读，且不能把「安装 SnowLuma」当作唯一出路。
  QQ_RUNTIME_DISABLED: { title: 'QQ 桥接已在配置中停用', next: '在 QQ 配置里启用 qq.enabled 后重启 QQ 桥接，再回到本页点击「刷新状态」。' },
  QQ_RUNTIME_BACKEND_DISABLED: { title: '当前 QQ 后端已被停用', next: '在上方「QQ 后端 / 接入方式」重新选择并启用后端，重启 QQ 桥接后点击「刷新状态」。' },
  QQ_RUNTIME_BACKEND_NOT_FOUND: { title: '没有可用的 QQ 后端', next: '在上方「QQ 后端 / 接入方式」选择并保存一个可用后端，然后重启 QQ 桥接。' },
  QQ_RUNTIME_BACKEND_START_FAILED: { title: 'QQ 后端启动失败', next: '查看本页错误面板里的原因，修复后到「设置」页重新启动 QQ 桥接。' },
  QQ_RUNTIME_BACKEND_DISCONNECTED: { title: 'QQ 后端连接已断开', next: '确认 QQ 仍在线且网络可用，稍候点击「刷新状态」；持续断开时查看桌面宿主日志。' },
  QQ_RUNTIME_LOGIN_REQUIRED: { title: '需要登录 QQ', next: '完成 QQ 登录后点击「刷新状态」；登录确认前本页不会显示在线。' },
  QQ_RUNTIME_NOT_STARTED: { title: 'QQ 桥接运行时尚未启动', next: '到「设置」页启动 QQ 桥接，然后回到本页点击「刷新状态」。' },
  QQ_RUNTIME_HEALTH_UNKNOWN: { title: 'QQ 运行时健康状态未知', next: '点击「刷新状态」重新读取；仍未知时查看日志确认运行时是否就绪，不要把未知当作在线。' },
  QQ_RUNTIME_UNSUPPORTED_CAPABILITY: { title: '该能力当前不受支持', next: '在下方能力账本查看不可用或未验证的项，改用已确认可用的能力。' },
  QQ_RUNTIME_RATE_LIMITED: { title: '操作被限频', next: '请等待片刻再点击「刷新状态」；不要连续快速重试。' },
  QQ_RUNTIME_AUTH_FAILED: { title: 'QQ 登录态已失效', next: '重新登录 QQ 后点击「刷新状态」。' },
  QQ_RUNTIME_PROTOCOL_UNSUPPORTED: { title: '当前 QQ 协议版本不受支持', next: '请更新 SurfCore 后重试，或查看日志中的协议版本说明。' },
  QQ_RUNTIME_LEGACY_SDK_MISSING: { title: 'SnowLuma 兼容运行所需的 SDK 缺失', next: '该问题只影响 SnowLuma 兼容后端；可在上方切换到原生 QQ 后端，或重新安装包含兼容组件的 SurfCore。' },
  QQ_NATIVE_NOT_IMPLEMENTED: { title: '原生 QQ 尚未实现该功能', next: '这是原生后端的占位能力；当前请改用已确认可用的能力，或暂时切回兼容后端。' },
  QQ_NATIVE_DISCONNECTED: { title: '原生 QQ 未连接', next: '确认原生运行时已启动并已登录 QQ，然后点击「刷新状态」。' },
  QQ_NATIVE_LOGIN_FAILED: { title: '原生 QQ 登录失败', next: '查看本页错误面板里的原因后重试登录。' },
  QQ_NATIVE_LOGIN_REJECTED: { title: '原生 QQ 登录被拒绝', next: '按提示核对登录环境/风控原因后重试，不要连续快速重试。' },
  QQ_NATIVE_QR_EXPIRED: { title: '原生 QQ 登录请求已过期', next: '重新发起登录以获取新的登录请求。' },
  QQ_NATIVE_DRIVER_FAILED: { title: '原生 QQ 协议驱动异常', next: '查看日志确认驱动错误后重启 QQ 桥接；仍失败请更新 SurfCore。' },
  QQ_CONFIG_CONFLICT: { title: '配置已被其他操作修改（版本冲突）', next: '重新读取配置后再保存你的修改。' },
  SNOWLUMA_AUTH_REQUIRED: { title: '需要 SnowLuma 管理员登录', next: '请在本页的 SnowLuma 管理员登录卡重新登录（密码 + 可选 TOTP / 恢复码）。', authLost: true },
  SNOWLUMA_TOTP_REQUIRED: { title: '需要双重验证', next: '请输入验证器当前的 6 位验证码，或改用恢复码完成登录。' },
  SNOWLUMA_LOCKED: { title: '登录尝试已锁定', next: '请等待锁定窗口结束（15 分钟）后再登录；期间不要连续重试。', locked: true },
  SNOWLUMA_CONSENT_REQUIRED: { title: 'SnowLuma 拒绝了该操作（需要授权或确认）', next: '请到「官方 WebUI」子页或系统浏览器完成授权/确认后，再回到本页重试。' },
  SNOWLUMA_PASSWORD_CHANGE_REQUIRED: { title: '需要先修改管理员密码', next: '请到官方 WebUI 修改管理员密码，然后回到本页重新登录。' },
  SNOWLUMA_UPSTREAM_TIMEOUT: { title: 'SnowLuma 响应超时', next: '确认 SnowLuma 进程状态后点击「重试」。' },
  SNOWLUMA_NOT_RUNNING: { title: '无法连接 SnowLuma WebUI', next: '请先到「总览」启动 SnowLuma，等待 WebUI 可达后重试。' },
  SNOWLUMA_NOT_INSTALLED: { title: '未发现 SnowLuma 安装', next: '请在「设置」里填写 SnowLuma 安装目录，并确认已安装官方 WebUI。' },
  SNOWLUMA_UPSTREAM_BAD_RESPONSE: { title: 'SnowLuma 返回了无法识别的响应', next: '检查 SnowLuma 版本与官方 WebUI 是否正常，必要时到官方 WebUI 重试。' },
  SNOWLUMA_UPSTREAM_ERROR: { title: 'SnowLuma 返回失败（success:false）', next: '查看官方 WebUI 或日志了解原因后重试。' },
  SNOWLUMA_INVALID_REQUEST: { title: '请求参数无效', next: '检查输入后重试。' },
  SNOWLUMA_NOT_FOUND: { title: '该功能当前未由 SurfCore 后端提供', next: '请到「官方 WebUI」子页或用系统浏览器操作。', notFound: true },
  SNOWLUMA_ORIGIN_REJECTED: { title: '请求被本机安全策略拒绝（来源校验失败）', next: '请从 SurfCore 桌面窗口内重试。' },
  SNOWLUMA_JSON_REQUIRED: { title: '请求格式被拒绝', next: '请重试；若仍失败请查看桌面宿主日志。' },
  'client.network': { title: '无法连接 SurfCore 接口', next: '确认 SurfCore 桌面宿主正在运行，然后点击「重试」。' },
};

function statusFallback(status) {
  if (status === 401) return ERROR_MAP.SNOWLUMA_AUTH_REQUIRED;
  if (status === 403) return ERROR_MAP.SNOWLUMA_CONSENT_REQUIRED;
  if (status === 429) return ERROR_MAP.SNOWLUMA_LOCKED;
  if (status === 408 || status === 504) return ERROR_MAP.SNOWLUMA_UPSTREAM_TIMEOUT;
  if (status === 404) return ERROR_MAP.SNOWLUMA_NOT_FOUND;
  return null;
}

/**
 * 任意异常（ApiError / 后端 {ok:false,code,error,hint} / Error / 字符串）→
 * { code, title, error, hint, next, authLost, locked, notFound, status }。
 * hint 永远非空（界面必须给出下一步）。
 */
export function describeError(cause, fallback = '操作失败') {
  let code = '';
  let error = '';
  let hint = '';
  let status = 0;
  if (typeof cause === 'string') error = cause;
  else if (isPlainObject(cause) || cause instanceof Error) {
    code = cause.code ? String(cause.code) : '';
    error = String(cause.detail ?? cause.error ?? cause.message ?? '');
    hint = cause.hint ? String(cause.hint) : '';
    status = Number(cause.status) || 0;
  }
  if (!error) error = fallback;
  const mapped = ERROR_MAP[code] || statusFallback(status) || {};
  const title = mapped.title || `${fallback}`;
  const next = mapped.next || '点击「重试」；若仍失败，请到「官方 WebUI」子页操作或查看桌面宿主日志。';
  return {
    code,
    title,
    error,
    hint: hint || next,
    next,
    authLost: mapped.authLost === true,
    locked: mapped.locked === true,
    notFound: mapped.notFound === true,
    status,
  };
}

/** 登录失败返回 SNOWLUMA_LOCKED 时，前端从此刻起倒计时 15 分钟（后端窗口 15 分钟 / 5 次）。 */
export function computeLockedUntil(code, now = Date.now()) {
  return code === 'SNOWLUMA_LOCKED' ? now + LOCK_MS : 0;
}

/** 毫秒 → mm:ss。 */
export function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function validatePasswordStep(password) {
  if (typeof password !== 'string' || password.length === 0) {
    return { code: 'qqbr.password-empty', error: '请输入 SnowLuma 管理员密码', hint: '管理员密码在首次打开官方 WebUI 时设置；SurfCore 不保存密码。' };
  }
  if (password.length > 256) {
    return { code: 'qqbr.password-too-long', error: '管理员密码过长（最多 256 个字符）', hint: '请检查是否误粘贴了其他内容后重试。' };
  }
  return null;
}

export function validateSecondStep(mode, totp, recoveryCode) {
  if (mode === 'recovery') {
    const c = String(recoveryCode ?? '').trim();
    if (!c) return { code: 'qqbr.recovery-empty', error: '请输入恢复码', hint: '恢复码是绑定验证器时保存的一次性备用码；没有可切回「验证器验证码」。' };
    if (c.length > 128) return { code: 'qqbr.recovery-too-long', error: '恢复码过长（最多 128 个字符）', hint: '请检查是否多粘贴了内容后重试。' };
    return null;
  }
  const t = String(totp ?? '').replace(/\s+/g, '');
  if (!t) return { code: 'qqbr.totp-empty', error: '请输入验证器当前的 6 位验证码', hint: '打开管理员绑定的验证器 App 查看；没有验证器可改用恢复码。' };
  if (!/^\d{6}$/.test(t)) return { code: 'qqbr.totp-format', error: '验证码应为 6 位数字', hint: '请检查是否输错或混入字母；要使用恢复码请切换到「使用恢复码」。' };
  return null;
}

// ── 数据规整（上游响应字段名不确定时容错；拿不到就返回空列表，不猜） ──────────

export function listOf(data, keys = []) {
  if (Array.isArray(data)) return data;
  if (isPlainObject(data)) {
    for (const key of [...keys, 'items', 'list', 'records', 'rows', 'result']) {
      if (Array.isArray(data[key])) return data[key];
    }
  }
  return [];
}

function boolOrUndefined(value) {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === 'true' || value === 'online') return true;
  if (value === 0 || value === 'false' || value === 'offline') return false;
  return undefined;
}

export function normalizeQqAccounts(data) {
  return listOf(data, ['qqList', 'qqs', 'accounts'])
    .map((entry, i) => {
      if (entry === null || entry === undefined) return null;
      if (typeof entry === 'string' || typeof entry === 'number') return { uin: String(entry), nickname: '', online: undefined, key: `acct-${i}`, raw: entry };
      if (!isPlainObject(entry)) return null;
      const uinRaw = entry.uin ?? entry.qq ?? entry.account ?? entry.userId ?? entry.user_id ?? entry.selfId ?? entry.self_id ?? entry.id;
      const uin = uinRaw === undefined || uinRaw === null ? '' : String(uinRaw);
      const nickname = String(entry.nickname ?? entry.nick ?? entry.nickName ?? entry.name ?? '');
      let online = boolOrUndefined(entry.online ?? entry.isOnline ?? entry.connected);
      if (online === undefined && typeof entry.status === 'string') {
        const st = entry.status.toLowerCase();
        if (['online', 'connected', 'ok'].includes(st)) online = true;
        else if (['offline', 'disconnected', 'error'].includes(st)) online = false;
      }
      return { uin, nickname, online, key: uin || `acct-${i}`, raw: entry };
    })
    .filter(Boolean);
}

export function normalizeProcesses(data) {
  return listOf(data, ['processes']).map((entry, i) => {
    if (!isPlainObject(entry)) {
      const pid = /^\d{1,12}$/.test(String(entry ?? '')) ? String(entry) : '';
      return { key: `proc-${i}`, pid, name: '', loaded: undefined, account: '', raw: entry };
    }
    const pidRaw = entry.pid ?? entry.processId ?? entry.process_id ?? entry.id;
    const pid = /^\d{1,12}$/.test(String(pidRaw ?? '')) ? String(pidRaw) : '';
    const name = String(entry.name ?? entry.processName ?? entry.process_name ?? entry.title ?? entry.exe ?? entry.path ?? '');
    let loaded = boolOrUndefined(entry.loaded ?? entry.injected ?? entry.hooked ?? entry.inLoad ?? entry.injectedSnowLuma);
    if (loaded === undefined && typeof entry.state === 'string') {
      const st = entry.state.toLowerCase();
      if (['loaded', 'injected', 'ready', 'ok'].includes(st)) loaded = true;
      else if (['unloaded', 'not-loaded', 'idle', 'none'].includes(st)) loaded = false;
    }
    const accountRaw = entry.qq ?? entry.uin ?? entry.account ?? entry.userId ?? entry.user_id;
    const account = accountRaw === undefined || accountRaw === null || accountRaw === '' ? '' : String(accountRaw);
    return { key: pid || `proc-${i}`, pid, name, loaded, account, raw: entry };
  });
}

export function normalizeActions(data) {
  const list = listOf(data, ['actions']);
  const seen = new Set();
  const out = [];
  for (const entry of list) {
    if (!isPlainObject(entry)) continue;
    const id = String(entry.id ?? entry.name ?? entry.action ?? entry.key ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    let type = 'unknown';
    if (entry.type === 'read' || entry.readOnly === true || entry.readonly === true) type = 'read';
    else if (entry.type === 'write' || entry.write === true || entry.mutating === true) type = 'write';
    const description = String(entry.description ?? entry.desc ?? entry.label ?? entry.title ?? '');
    const params = isPlainObject(entry.params) ? entry.params : isPlainObject(entry.parameters) ? entry.parameters : null;
    out.push({ id, type, description, params, raw: entry });
  }
  return out;
}

export function normalizeLogs(data) {
  let list;
  if (typeof data === 'string') list = data.split(/\r?\n/).filter((line) => line.trim() !== '');
  else list = listOf(data, ['logs', 'lines', 'entries']);
  return list.map((entry, i) => {
    if (typeof entry === 'string') return { key: `log-${i}`, text: entry, level: '', time: '', account: '' };
    if (!isPlainObject(entry)) return { key: `log-${i}`, text: String(entry ?? ''), level: '', time: '', account: '' };
    const raw = entry.message ?? entry.msg ?? entry.text ?? entry.line ?? entry.content ?? entry.data;
    const text = typeof raw === 'string' ? raw : raw === undefined ? JSON.stringify(entry) : JSON.stringify(raw);
    const level = String(entry.level ?? entry.severity ?? '').toLowerCase();
    const time = entry.time ?? entry.timestamp ?? entry.ts ?? entry.at ?? entry.date ?? '';
    const accountRaw = entry.account ?? entry.uin ?? entry.qq ?? entry.userId ?? '';
    return { key: `log-${i}`, text, level, time, account: accountRaw === '' || accountRaw === null || accountRaw === undefined ? '' : String(accountRaw) };
  });
}

export function normalizeConnections(data) {
  return listOf(data, ['connections', 'endpoints', 'clients']).map((entry, i) => {
    if (!isPlainObject(entry)) return { key: `conn-${i}`, label: String(entry ?? ''), connected: undefined, raw: entry };
    const label = String(entry.name ?? entry.label ?? entry.endpoint ?? entry.url ?? entry.type ?? entry.kind ?? entry.id ?? `连接 ${i + 1}`);
    const connected = boolOrUndefined(entry.connected ?? entry.online ?? entry.wsConnected ?? entry.ok);
    return { key: `conn-${i}`, label, connected, raw: entry };
  });
}

export function normalizeLogFilters(input = {}) {
  const level = String(input.level ?? '').trim().toLowerCase();
  const account = String(input.account ?? '').trim();
  const limitRaw = Number(input.limit);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(500, Math.floor(limitRaw)) : 100;
  return { level, account, limit };
}

/** 日志查询串：只带非空筛选，limit 总是带上。 */
export function buildLogQuery(input = {}) {
  const { level, account, limit } = normalizeLogFilters(input);
  const q = new URLSearchParams();
  if (level) q.set('level', level);
  if (account) q.set('account', account);
  q.set('limit', String(limit));
  return q.toString();
}

// ── 配置编辑：只提交用户真正改过的字段；掩码值永不覆盖原值 ──────────────────────

/** 与后端 ALLOWED_CONFIG_KEYS 对齐（snowluma-api.js）：不在表内的字段只读，由官方 WebUI 管理。 */
export const CONFIG_FIELD_LABELS = {
  enabled: '启用',
  name: '名称',
  nickname: '昵称',
  groupPolicy: '群聊策略',
  privatePolicy: '私聊策略',
  allowGroups: '允许的群',
  denyGroups: '拒绝的群',
  allowUsers: '允许的用户',
  denyUsers: '拒绝的用户',
  replyPrefix: '回复前缀',
  systemPrompt: '系统提示词',
  model: '模型',
  temperature: '温度',
  maxTokens: '最大 Token 数',
  autoReply: '自动回复',
  atOnly: '仅 @ 时回复',
  quoteReply: '引用回复',
  voice: '语音',
  image: '图片',
  file: '文件',
  schedule: '定时',
  features: '功能开关',
};

export const EDITABLE_CONFIG_KEYS = new Set(Object.keys(CONFIG_FIELD_LABELS));

export function isMaskedValue(value) {
  return value === MASK;
}

/** 按实际值类型决定控件：bool / number / text / json；null/undefined → null（只读）。 */
export function fieldKind(value) {
  if (typeof value === 'boolean') return 'bool';
  if (typeof value === 'number' && Number.isFinite(value)) return 'number';
  if (typeof value === 'string') return 'text';
  if (Array.isArray(value) || isPlainObject(value)) return 'json';
  return null;
}

export function isFieldEditable(key, value) {
  return EDITABLE_CONFIG_KEYS.has(key) && !isMaskedValue(value) && fieldKind(value) !== null;
}

/** GET config 的真实字段 → 可编辑草稿（bool 保持布尔；其余存字符串，保存时再解析校验）。 */
export function buildConfigForm(original) {
  const drafts = {};
  if (!isPlainObject(original)) return drafts;
  for (const [key, value] of Object.entries(original)) {
    if (!isFieldEditable(key, value)) continue;
    const kind = fieldKind(value);
    drafts[key] = kind === 'bool' ? value : kind === 'number' ? String(value) : kind === 'text' ? value : JSON.stringify(value, null, 2);
  }
  return drafts;
}

export function sameJson(a, b) {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * 对比原始 GET 结果与草稿，产出「只含用户修改字段」的 patch 与逐字段错误。
 * 规则：掩码 ******** / 空文本 / 空数字 / 非法 JSON 一律不提交并给出字段错误；
 * 非白名单字段、掩码字段、未修改字段不进入 patch。
 */
export function buildConfigPatch(original, drafts) {
  const patch = {};
  const errors = {};
  if (!isPlainObject(original) || !isPlainObject(drafts)) return { patch, errors, count: 0, errorCount: 0 };
  for (const [key, draft] of Object.entries(drafts)) {
    if (!EDITABLE_CONFIG_KEYS.has(key) || !Object.hasOwn(original, key)) continue;
    const prev = original[key];
    const kind = fieldKind(prev);
    if (!kind || isMaskedValue(prev)) continue;
    if (kind === 'bool') {
      if (typeof draft !== 'boolean') {
        errors[key] = '应为布尔值';
        continue;
      }
      if (draft !== prev) patch[key] = draft;
      continue;
    }
    if (kind === 'number') {
      const text = String(draft ?? '').trim();
      if (text === '') {
        errors[key] = '数字不能为空；如需修改请填写有效数字';
        continue;
      }
      const n = Number(text);
      if (!Number.isFinite(n)) {
        errors[key] = '请输入有效数字';
        continue;
      }
      if (n !== prev) patch[key] = n;
      continue;
    }
    if (kind === 'text') {
      const text = typeof draft === 'string' ? draft : String(draft ?? '');
      if (text === prev) continue;
      if (text === MASK) {
        errors[key] = '不能提交掩码值 ********；掩码字段不会覆盖原值';
        continue;
      }
      if (text.trim() === '') {
        errors[key] = '不能清空字段（后端会忽略空值）；如需清空请到官方 WebUI';
        continue;
      }
      patch[key] = text;
      continue;
    }
    // json（对象/数组）
    const text = String(draft ?? '').trim();
    if (text === '') {
      errors[key] = 'JSON 不能为空';
      continue;
    }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      errors[key] = 'JSON 格式无效，请检查括号、引号与逗号';
      continue;
    }
    if (!sameJson(parsed, prev)) patch[key] = parsed;
  }
  const count = Object.keys(patch).length;
  const errorCount = Object.keys(errors).length;
  return { patch, errors, count, errorCount };
}

/** 确认框里展示的值预览（长文本截断；不隐藏非密钥字段）。 */
export function previewValue(value, max = 80) {
  let text;
  if (typeof value === 'string') text = value;
  else {
    try {
      text = JSON.stringify(value);
    } catch {
      text = String(value);
    }
  }
  text = String(text ?? '');
  return text.length > max ? `${text.slice(0, max)}…（共 ${text.length} 字符）` : text;
}

/** 保存后回读校验：提交过的键是否与回读值一致；返回不一致的键名数组。 */
export function verifySavedPatch(patch, fresh) {
  if (!isPlainObject(patch) || !isPlainObject(fresh)) return Object.keys(patch || {});
  const bad = [];
  for (const [key, value] of Object.entries(patch)) {
    const got = fresh[key];
    const same = typeof value === 'object' && value !== null ? sameJson(got, value) : got === value;
    if (!same) bad.push(key);
  }
  return bad;
}

// ── 内嵌官方 WebUI 的状态视图 ────────────────────────────────────────────────

/** 只接受 preload 暴露的完整 snowlumaEmbed 契约；缺任一方法视为不可用（降级为系统浏览器）。 */
export function pickEmbedApi(host) {
  try {
    const api = host?.surfcoreDesktop?.snowlumaEmbed;
    if (!api || typeof api !== 'object') return null;
    const required = ['open', 'setBounds', 'show', 'hide', 'reload', 'openExternal', 'getState', 'onState'];
    return required.every((key) => typeof api[key] === 'function') ? api : null;
  } catch {
    return null;
  }
}

/** 把主进程返回的嵌入状态规整成界面视图；错误状态带 code/error/hint。 */
export function embedView(state) {
  if (!isPlainObject(state)) return { state: 'idle', tone: 'muted', label: '尚未打开', error: null };
  const st = String(state.state ?? '').toLowerCase();
  const failure = state.ok === false || state.error || state.code
    ? { code: String(state.code ?? ''), error: String(state.error ?? '内嵌 WebUI 不可用'), hint: String(state.hint ?? '请改用系统浏览器打开官方 WebUI。') }
    : null;
  if (st === 'ready') return { state: 'ready', tone: 'ok', label: '官方 WebUI 已加载', error: null };
  if (st === 'loading') return { state: 'loading', tone: 'info', label: '正在载入官方 WebUI…', error: null };
  if (st === 'unavailable') return { state: 'unavailable', tone: 'bad', label: '内嵌 WebUI 不可用', error: failure || { code: 'SNOWLUMA_EMBED_UNAVAILABLE', error: '内嵌 WebUI 不可用', hint: '请改用系统浏览器打开官方 WebUI。' } };
  if (st === 'error') return { state: 'error', tone: 'bad', label: '内嵌 WebUI 加载失败', error: failure || { code: 'SNOWLUMA_EMBED_ERROR', error: '内嵌 WebUI 加载失败', hint: '点击「重试」，或改用系统浏览器打开官方 WebUI。' } };
  if (st === 'idle') return { state: 'idle', tone: 'muted', label: '尚未打开', error: null };
  return { state: st || 'idle', tone: 'muted', label: '状态未知', error: failure };
}
