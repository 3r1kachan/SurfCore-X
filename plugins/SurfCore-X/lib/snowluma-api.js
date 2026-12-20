const MASK = '********';
const SECRET_KEY = /(token|password|secret|credential|recovery.?code|api.?key|authorization)/i;
const ALLOWED_CONFIG_KEYS = new Set([
  'enabled', 'name', 'nickname', 'groupPolicy', 'privatePolicy', 'allowGroups', 'denyGroups',
  'allowUsers', 'denyUsers', 'replyPrefix', 'systemPrompt', 'model', 'temperature', 'maxTokens',
  'autoReply', 'atOnly', 'quoteReply', 'voice', 'image', 'file', 'schedule', 'features',
]);
const TOTP_CHALLENGE_CODES = new Set(['TOTP_REQUIRED', 'TOTP_INVALID', 'NEEDS_TOTP', 'OTP_REQUIRED']);

function isTotpChallenge(payload) {
  return payload?.needsTotp === true || TOTP_CHALLENGE_CODES.has(String(payload?.code ?? payload?.errorCode ?? '').toUpperCase());
}

export function sanitizeSnowLuma(value, secretValues = []) {
  if (typeof value === 'string') {
    let text = value
      .replace(/(authorization\s*[:=]\s*)(?:bearer\s+)?[^\s,;]+/ig, `$1${MASK}`)
      .replace(/(bearer\s+)[A-Za-z0-9._~+/-]+=*/ig, `$1${MASK}`)
      .replace(/(x-snowluma-token\s*[:=]\s*)[^\s,;]+/ig, `$1${MASK}`)
      .replace(/((?:password|token|secret|api[_-]?key|credential)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&]+)/ig, `$1${MASK}`);
    for (const secret of secretValues) if (typeof secret === 'string' && secret.length >= 3) text = text.split(secret).join(MASK);
    return text;
  }
  if (Array.isArray(value)) return value.map((item) => sanitizeSnowLuma(item, secretValues));
  if (!value || typeof value !== 'object') return value;
  const result = {};
  for (const [key, item] of Object.entries(value)) result[key] = SECRET_KEY.test(key) ? MASK : sanitizeSnowLuma(item, secretValues);
  return result;
}

export function snowLumaError(code, error, hint) {
  return { ok: false, code, error, hint };
}

const HINTS = {
  SNOWLUMA_NOT_INSTALLED: '请在设置中填写 SnowLuma 安装目录，并确认已安装官方 WebUI。',
  SNOWLUMA_NOT_RUNNING: '请先启动已安装的 SnowLuma，然后刷新状态。',
  SNOWLUMA_AUTH_REQUIRED: '请使用 SnowLuma 管理员密码登录；登录状态失效后不会自动重试。',
  SNOWLUMA_TOTP_REQUIRED: '请输入管理员验证器当前生成的一次性验证码。',
  SNOWLUMA_LOCKED: '登录尝试已触发限流，请等待锁定窗口结束后再操作。',
  SNOWLUMA_CONSENT_REQUIRED: '请登录 SnowLuma WebUI 并在其界面完成所需授权。',
  SNOWLUMA_PASSWORD_CHANGE_REQUIRED: '请先在 SnowLuma WebUI 完成管理员密码修改。',
  SNOWLUMA_UPSTREAM_TIMEOUT: 'SnowLuma WebUI 响应超时；确认进程状态后再手动重试。',
  SNOWLUMA_UPSTREAM_BAD_RESPONSE: 'SnowLuma WebUI 返回了无法识别的响应，请检查其版本。',
  SNOWLUMA_UPSTREAM_ERROR: '检查 SnowLuma WebUI 状态与日志后再重试。',
  SNOWLUMA_INVALID_REQUEST: '检查请求参数后重试。',
};

function mappedError(status, payload) {
  const code = String(payload?.code ?? payload?.errorCode ?? '').toUpperCase();
  const text = String(payload?.error ?? payload?.message ?? '').toUpperCase();
  if (status === 401 || /UNAUTH|AUTH_REQUIRED|TOKEN/.test(code)) return 'SNOWLUMA_AUTH_REQUIRED';
  if (status === 429) return 'SNOWLUMA_LOCKED';
  if (/LOCK|RATE_LIMIT/.test(code)) return 'SNOWLUMA_LOCKED';
  if (status === 403 || /FORBIDDEN|CONSENT/.test(code)) return /PASSWORD|CHANGE/.test(`${code} ${text}`) ? 'SNOWLUMA_PASSWORD_CHANGE_REQUIRED' : 'SNOWLUMA_CONSENT_REQUIRED';
  if (isTotpChallenge(payload)) return 'SNOWLUMA_TOTP_REQUIRED';
  return 'SNOWLUMA_UPSTREAM_ERROR';
}

/** WebUI client; credentials remain only in this instance's memory. */
export function createSnowLumaApi({ getBaseUrl, timeoutMs = 5000, fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  let token = null;
  let authRequired = true;
  const failuresByIp = new Map();

  const result = (ok, data, code, error) => ok
    ? { ok: true, data: sanitizeSnowLuma(data, token ? [token] : []) }
    : snowLumaError(code, error, HINTS[code] ?? HINTS.SNOWLUMA_UPSTREAM_ERROR);

  async function request(method, endpoint, body, { allowAnonymous = false, query = '', preserveSecrets = false } = {}) {
    let base;
    try { base = String(await getBaseUrl?.() ?? '').replace(/\/$/, ''); } catch { base = ''; }
    if (!/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(base)) return result(false, null, 'SNOWLUMA_NOT_INSTALLED', 'SnowLuma WebUI 地址不可用');
    if (!allowAnonymous && !token) return result(false, null, 'SNOWLUMA_AUTH_REQUIRED', '需要管理员登录');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (token && !(method === 'POST' && endpoint === '/api/login')) headers['x-snowluma-token'] = token;
      const response = await fetchImpl(`${base}${endpoint}${query}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal,
      });
      let payload;
      const type = String(response.headers?.get?.('content-type') ?? '');
      if (!type.includes('application/json')) return result(false, null, 'SNOWLUMA_UPSTREAM_BAD_RESPONSE', 'SnowLuma WebUI 返回非 JSON 响应');
      try { payload = await response.json(); } catch { return result(false, null, 'SNOWLUMA_UPSTREAM_BAD_RESPONSE', 'SnowLuma WebUI JSON 响应无效'); }
      if (endpoint === '/api/login' && isTotpChallenge(payload)) {
        return { ok: false, code: 'SNOWLUMA_TOTP_REQUIRED', error: '需要双重验证', hint: HINTS.SNOWLUMA_TOTP_REQUIRED, needsTotp: true };
      }
      if (response.status === 401) { token = null; authRequired = true; return result(false, null, 'SNOWLUMA_AUTH_REQUIRED', '管理员登录已失效'); }
      if (!response.ok || payload?.success === false) {
        const code = mappedError(response.status, payload);
        if (code === 'SNOWLUMA_AUTH_REQUIRED') { token = null; authRequired = true; }
        return result(false, null, code, 'SnowLuma WebUI 请求失败');
      }
      if (payload?.success === true && Object.hasOwn(payload, 'data')) payload = payload.data;
      return preserveSecrets ? { ok: true, data: payload } : result(true, payload);
    } catch (error) {
      if (error?.name === 'AbortError') return result(false, null, 'SNOWLUMA_UPSTREAM_TIMEOUT', 'SnowLuma WebUI 请求超时');
      return result(false, null, 'SNOWLUMA_NOT_RUNNING', '无法连接 SnowLuma WebUI');
    } finally { clearTimeout(timer); }
  }

  async function login(input, ip = 'local') {
    const time = now();
    const key = String(ip || 'local');
    const attempts = (failuresByIp.get(key) ?? []).filter((attempt) => time - attempt.at < 15 * 60_000);
    if (attempts.length >= 5) return result(false, null, 'SNOWLUMA_LOCKED', '登录尝试暂时锁定');
    if (!input || typeof input.password !== 'string' || input.password.length < 1 || input.password.length > 256 || (input.totp != null && (typeof input.totp !== 'string' || input.totp.length > 32)) || (input.recoveryCode != null && (typeof input.recoveryCode !== 'string' || input.recoveryCode.length > 128))) return result(false, null, 'SNOWLUMA_INVALID_REQUEST', '登录参数无效');
    const reservation = { at: time, id: Symbol('login-attempt') };
    attempts.push(reservation);
    failuresByIp.set(key, attempts);
    const releaseReservation = () => {
      const current = failuresByIp.get(key) ?? [];
      const index = current.findIndex((attempt) => attempt.id === reservation.id);
      if (index >= 0) current.splice(index, 1);
      if (current.length) failuresByIp.set(key, current); else failuresByIp.delete(key);
    };
    if (typeof input.totp === 'string' && input.totp.trim()) {
      const totpResult = await request('POST', '/api/login', input, { allowAnonymous: true, preserveSecrets: true });
      if (!totpResult.ok) {
        if (totpResult.code === 'SNOWLUMA_TOTP_REQUIRED') releaseReservation();
        return totpResult;
      }
      if (typeof totpResult.data?.token !== 'string' || !totpResult.data.token) return result(false, null, 'SNOWLUMA_UPSTREAM_BAD_RESPONSE', '登录响应缺少会话令牌');
      token = totpResult.data.token; authRequired = false; releaseReservation();
      return { ok: true, data: { mustChangePassword: totpResult.data.mustChangePassword === true } };
    }
    const r = await request('POST', '/api/login', input, { allowAnonymous: true, preserveSecrets: true });
    if (!r.ok) {
      if (r.code === 'SNOWLUMA_TOTP_REQUIRED') releaseReservation();
      if (r.code === 'SNOWLUMA_AUTH_REQUIRED') return result(false, null, 'SNOWLUMA_UPSTREAM_ERROR', '管理员登录失败');
      if (r.code === 'SNOWLUMA_TOTP_REQUIRED') return { ...r, needsTotp: true };
      return r;
    }
    const data = r.data ?? {};
    if (isTotpChallenge(data)) { releaseReservation(); return { ok: false, code: 'SNOWLUMA_TOTP_REQUIRED', error: '需要双重验证', hint: HINTS.SNOWLUMA_TOTP_REQUIRED, needsTotp: true }; }
    if (typeof data.token !== 'string' || !data.token) return result(false, null, 'SNOWLUMA_UPSTREAM_BAD_RESPONSE', '登录响应缺少会话令牌');
    token = data.token;
    authRequired = false;
    releaseReservation();
    return { ok: true, data: { mustChangePassword: data.mustChangePassword === true } };
  }

  async function logout() {
    const upstream = token ? await request('POST', '/api/logout', {}) : { ok: true, data: { loggedOut: true } };
    token = null; authRequired = true;
    if (!upstream.ok) return { ...upstream, loggedOut: true };
    return { ok: true, data: { loggedOut: true } };
  }

  const get = (route, query = '') => request('GET', route, undefined, { allowAnonymous: route === '/api/auth/state', query });
  const post = (route, body) => request('POST', route, body);
  async function saveMerged(route, value) {
    const existing = await request('GET', route, undefined, { preserveSecrets: true });
    if (!existing.ok) return existing;
    const previous = existing.data && typeof existing.data === 'object' && !Array.isArray(existing.data) ? existing.data : {};
    const updates = pickAllowed(value);
    const merged = { ...previous };
    for (const [key, val] of Object.entries(updates)) merged[key] = mergeConfig(previous[key], val);
    return post(route, merged);
  }
  function mergeConfig(oldValue, newValue) {
    if (newValue && typeof newValue === 'object' && !Array.isArray(newValue)) {
      const merged = oldValue && typeof oldValue === 'object' && !Array.isArray(oldValue) ? { ...oldValue } : {};
      for (const [key, value] of Object.entries(newValue)) merged[key] = mergeConfig(merged[key], value);
      return merged;
    }
    return newValue;
  }
  const methods = {
    status: () => get('/api/status'), system: () => get('/api/system'), qqList: () => get('/api/qq-list'),
    connections: () => get('/api/connections'), processes: () => get('/api/processes'),
    updateCheck: () => get('/api/update/check'), settings: () => get('/api/system/settings'), storage: () => get('/api/system/storage'),
    notifications: () => get('/api/notifications/recent'), debugActions: () => get('/api/debug/actions'),
    logs: (params = {}) => {
      const rawLimit = params.limit == null || params.limit === '' ? 100 : Number(params.limit);
      if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 500) return result(false, null, 'SNOWLUMA_INVALID_REQUEST', '日志条数无效');
      const q = new URLSearchParams({ limit: String(rawLimit) });
      for (const key of ['level', 'account']) if (params[key] != null) q.set(key, String(params[key]).slice(0, 100));
      return get('/api/logs', `?${q}`);
    },
    config: (uin) => get(`/api/config/${encodeURIComponent(uin)}`),
    saveConfig: (uin, value) => saveMerged(`/api/config/${encodeURIComponent(uin)}`, value),
    globalConfig: () => get('/api/global-config'),
    saveGlobalConfig: (value) => saveMerged('/api/global-config', value),
    processAction: (pid, action) => ['load', 'unload', 'refresh'].includes(action) && /^\d{1,12}$/.test(String(pid))
      ? post(`/api/processes/${pid}/${action}`, {}) : result(false, null, 'SNOWLUMA_INVALID_REQUEST', '进程动作或 PID 无效'),
    debugInvoke: (body) => post('/api/debug/invoke', body),
    authState: () => get('/api/auth/state'),
  };
  function pickAllowed(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (!ALLOWED_CONFIG_KEYS.has(key) || SECRET_KEY.test(key)) continue;
      if (val === MASK) continue;
      const clean = cleanConfigValue(val, 0, SECRET_KEY.test(key));
      if (clean !== undefined) out[key] = clean;
    }
    return out;
  }
  function cleanConfigValue(value, depth, secretField = false) {
    if (depth > 8 || value === MASK) return undefined;
    if (secretField && (value === '' || value === null)) return undefined;
    if (value === '' || value === null) return value;
    if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
    if (Array.isArray(value)) return value.slice(0, 500).map((item) => cleanConfigValue(item, depth + 1)).filter((item) => item !== undefined);
    if (value && typeof value === 'object') {
      const out = {};
      for (const [key, item] of Object.entries(value).slice(0, 200)) {
        if (SECRET_KEY.test(key)) continue;
        if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
        const clean = cleanConfigValue(item, depth + 1);
        if (clean !== undefined) out[key] = clean;
      }
      return out;
    }
    return undefined;
  }
  return { login, logout, request, ...methods, get authStateLocal() { return { authenticated: Boolean(token), authRequired }; } };
}
