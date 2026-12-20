// QQ 后端（LLBot / SnowLuma 旧版兼容 / external-onebot / native 原生）纯逻辑层。
// 不依赖 React/DOM；只在浏览器或 Node 测试中运行。这里不读取、不保存、不构造回显用的令牌。

import { API, getJson, postJson } from '../api.js';

export const BACKEND_CATALOG = [
  {
    id: 'llbot',
    label: 'LLBot',
    recommended: true,
    available: true,
    shortNote: '推荐 · 需自行安装',
    description:
      '需自行安装 LLBot 并启用 OneBot 11 插件；Auth Token 在 auth.luckylillia.com 获取。SurfCore 不打包、不自动下载、不自动安装或启动 LLBot。',
  },
  {
    id: 'legacy-snowluma',
    label: 'SnowLuma（旧版兼容）',
    recommended: false,
    available: true,
    shortNote: '旧版兼容',
    description:
      '沿用现有 SnowLuma 安装、登录、进程注入与完整管理面板，行为不变；适合已在使用 SnowLuma 的用户。',
  },
  {
    id: 'external-onebot',
    label: 'external-onebot',
    recommended: false,
    available: true,
    shortNote: '其他 OneBot v11 后端',
    description:
      '使用自动发现或拉起的其他 OneBot v11 后端；不显示、也不轮询 SnowLuma 专属管理面板。',
  },
  {
    id: 'native',
    label: '原生 QQ（Native）',
    recommended: false,
    available: true,
    shortNote: '内置 · 实验性 · 当前离线空态',
    description:
      'SurfCore 原生 QQ 后端（实验性）：不依赖 SnowLuma / LLBot。当前阶段只提供状态投影与未登录/离线/未配置空态，不连接真实 QQ，也没有可点的登录入口。',
  },
];

const BACKEND_LABELS = {
  llbot: 'LLBot',
  'legacy-snowluma': 'SnowLuma（旧版兼容）',
  'external-onebot': 'external-onebot',
  native: '原生 QQ（Native）',
};

const LLBOT_FIELDS = ['installDir', 'dataDir', 'httpUrl', 'wsUrl'];

/** 把未知值安全转为表单字符串（不把对象/秘密字符串化进输入框）。 */
function text(value) {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
}

export function isExternalBackendId(id) {
  return id === 'llbot' || id === 'external-onebot';
}

export function isNativeBackendId(id) {
  return id === 'native';
}

/** 归一化到两类：native（原生）/ compat（兼容：SnowLuma、LLBot、external）。空值返回 ''。 */
export function backendKindOf(id) {
  if (id === null || id === undefined || id === '') return '';
  if (isNativeBackendId(id)) return 'native';
  return 'compat';
}

export function formatBackendLabel(id) {
  if (id === null || id === undefined || id === '') return '未设置';
  return BACKEND_LABELS[id] || String(id);
}

/**
 * 合并服务端 supportedBackends（权威的 available / note / label）与界面说明。
 * known=false 时展示默认目录（加载中会由按钮禁用态兜住）；known=true 时未出现在
 * 支持列表里的目录项标记为不可用，并保留服务端额外返回的未知后端。
 */
export function mergeBackendOptions(supportedBackends, { known = false } = {}) {
  const list = known && Array.isArray(supportedBackends) ? supportedBackends.filter((x) => x && typeof x === 'object' && x.id) : null;
  const byId = new Map((list || []).map((x) => [String(x.id), x]));
  const out = [];
  for (const base of BACKEND_CATALOG) {
    // 原生后端只在该版本的宿主 supportedBackends 明确声明可用时才出现：
    // 旧宿主（只有 llbot / legacy-snowluma / external-onebot）不显示原生选项，避免把未交付能力写成可选项。
    if (base.id === 'native' && (!list || !byId.has('native'))) continue;
    if (!list) {
      out.push({ ...base });
      continue;
    }
    const server = byId.get(base.id);
    if (!server) {
      out.push({ ...base, available: false, serverNote: '当前后端支持列表未包含此选项。' });
      continue;
    }
    out.push({
      ...base,
      label: server.label ? String(server.label) : base.label,
      available: server.available !== false,
      serverNote: server.note ? String(server.note) : '',
    });
  }
  if (list) {
    for (const server of list) {
      const id = String(server.id);
      if (out.some((x) => x.id === id)) continue;
      out.push({
        id,
        label: server.label ? String(server.label) : id,
        recommended: false,
        shortNote: '',
        description: '由后端支持的其它 QQ 接入方式；具体能力以服务端说明为准。',
        available: server.available !== false,
        serverNote: server.note ? String(server.note) : '',
      });
    }
  }
  return out;
}

/**
 * backend（当前配置）或 runtime.backendEffective（实际生效）任一是 llbot /
 * external-onebot，就必须进入外部后端分支：不轮询、不展示 SnowLuma 专属面板。
 * 后端尚未读取时 known=false，页面只渲染无请求的旧版占位以保持兼容。
 */
export function resolveBackendMode(snapshot) {
  const data = snapshot && typeof snapshot === 'object' && snapshot.ok !== false ? snapshot : null;
  const runtime = data && data.runtime && typeof data.runtime === 'object' ? data.runtime : {};
  const configured = data && data.backend ? String(data.backend) : '';
  const effectiveRaw = runtime.backendEffective ? String(runtime.backendEffective) : '';
  const effective = effectiveRaw || configured;
  const externalConfigured = isExternalBackendId(configured);
  const externalEffective = isExternalBackendId(effectiveRaw);
  const externalActive = externalConfigured || externalEffective;
  const nativeConfigured = isNativeBackendId(configured);
  const nativeEffective = isNativeBackendId(effectiveRaw);
  const nativeActive = nativeConfigured || nativeEffective;
  const restartRequired = Boolean(configured && effectiveRaw && configured !== effectiveRaw);
  return {
    known: Boolean(data),
    configured,
    effective,
    effectiveRaw,
    configuredLabel: formatBackendLabel(configured),
    effectiveLabel: formatBackendLabel(effective),
    externalConfigured,
    externalEffective,
    externalActive,
    nativeConfigured,
    nativeEffective,
    nativeActive,
    legacyActive: Boolean(data) && !externalActive && !nativeActive,
    restartRequired,
  };
}

/**
 * 从后端快照生成 LLBot 表单草稿：只取非秘密字段，访问令牌/wsToken 永远从空开始。
 * 即使服务端快照错误地夹带了 token 字段，也不会进入 state 或 DOM。
 */
export function createLlbotDraft(llbot) {
  const src = llbot && typeof llbot === 'object' && !Array.isArray(llbot) ? llbot : {};
  const draft = {
    installDir: '',
    dataDir: '',
    httpUrl: '',
    wsUrl: '',
    accessToken: '',
    wsToken: '',
    accessTokenClear: false,
  };
  for (const key of LLBOT_FIELDS) draft[key] = text(src[key]);
  return draft;
}

/**
 * 构造 POST /qq-backend 或 /qq-backend/test 的 llbot 字段。
 * - 保存：accessToken 非空才发送（替换）；勾选清空且未输入新值时发送 null；否则不传（保留）。
 * - 测试/只读探测：只带当前草稿中的明文（用户输入才会存在），清空动作不落盘也不在测试中生效；
 *   留空时不传令牌，让后端沿用已保存的凭据（只读探测不会修改它）。
 */
export function buildLlbotPayload(draft, { forSave = true } = {}) {
  const d = draft && typeof draft === 'object' ? draft : {};
  const out = {};
  for (const key of LLBOT_FIELDS) out[key] = text(d[key]).trim();
  const accessToken = typeof d.accessToken === 'string' ? d.accessToken : '';
  const wsToken = typeof d.wsToken === 'string' ? d.wsToken : '';
  if (accessToken !== '') out.accessToken = accessToken;
  else if (forSave && d.accessTokenClear === true) out.accessToken = null;
  if (wsToken !== '') out.wsToken = wsToken;
  return out;
}

/** 校验后端配置快照（GET / POST /qq-backend 契约）；坏响应转成可展示的结构化错误。 */
export function validateBackendSnapshot(data) {
  if (data && typeof data === 'object' && data.ok !== false && data.llbot && typeof data.llbot === 'object') return data;
  const error = new Error('QQ 后端接口返回成功，但缺少 llbot 配置对象');
  error.code = 'QQ_BACKEND_BAD_RESPONSE';
  error.hint = '点击「重试」；若仍失败，请更新桌面应用或查看桌面宿主日志。';
  throw error;
}

/** 校验测试连接响应；connected 未明确为 true 时不能静默当作成功。 */
export function validateLlbotTestResponse(data) {
  if (data && typeof data === 'object' && data.connected === true) return data;
  const error = new Error('LLBot 测试接口未确认连接成功（connected 不为 true）');
  error.code = 'LLBOT_BAD_RESPONSE';
  error.hint = '确认 LLBot 正在运行并已启用 OneBot 11 插件，然后点击「重试测试」。';
  throw error;
}

export function formatLoginSummary(login) {
  if (login === null || login === undefined || login === '') return '未登录 / 未知';
  if (typeof login === 'string' || typeof login === 'number') return String(login);
  if (typeof login === 'object' && !Array.isArray(login)) {
    const nickname = text(login.nickname);
    const userId = login.userId === null || login.userId === undefined ? '' : text(login.userId);
    if (nickname && userId) return `${nickname}（QQ ${userId}）`;
    if (nickname) return nickname;
    if (userId) return `QQ ${userId}`;
    if (login.online === true) return '在线（未返回账号信息）';
  }
  return '未知（运行时未返回账号）';
}

export function formatRuntimeError(error) {
  if (error === null || error === undefined || error === '') return '';
  if (typeof error === 'string') return error;
  if (typeof error === 'object') {
    const code = error.code ? String(error.code) : '';
    const message = text(error.error ?? error.message);
    const hint = text(error.hint);
    const parts = [];
    if (code) parts.push(`[${code}]`);
    if (message) parts.push(message);
    if (hint) parts.push(`提示：${hint}`);
    if (parts.length) return parts.join(' ');
    return '运行时返回了未说明的错误';
  }
  return String(error);
}

export function formatVersion(version) {
  if (version === null || version === undefined || version === '') return '';
  if (typeof version === 'string' || typeof version === 'number') return String(version);
  if (typeof version === 'object') {
    const entries = Object.entries(version).filter(([, v]) => v !== null && v !== undefined && v !== '');
    if (!entries.length) return '';
    return entries.map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ');
  }
  return String(version);
}

export function llbotTestSuccessSummary(result) {
  if (!result || typeof result !== 'object') return null;
  const login = result.login && typeof result.login === 'object' ? result.login : {};
  const status = result.status && typeof result.status === 'object' ? result.status : {};
  return {
    nickname: text(login.nickname),
    userId: login.userId === null || login.userId === undefined ? '' : text(login.userId),
    online: status.online === true ? '在线' : status.online === false ? '离线' : '未知',
    good: status.good === true ? '良好' : status.good === false ? '异常' : '未知',
    version: formatVersion(result.version),
  };
}

// ── 插件 API 请求（相对同源；测试可注入 get/post，默认走桌面页统一请求层） ──────────

function unwrapEnvelope(res) {
  return res && Object.prototype.hasOwnProperty.call(res, 'data') ? res.data : res;
}

/** GET /dsh-surfcore/api/qq-backend → 校验后的后端快照。 */
export async function fetchBackendConfig({ get = getJson, api = API } = {}) {
  return validateBackendSnapshot(unwrapEnvelope(await get(`${api}/qq-backend`)));
}

/** POST /dsh-surfcore/api/qq-backend/test，请求体只用当前草稿做只读探测（不落盘）。 */
export async function testLlbotBackend(draft, { post = postJson, api = API } = {}) {
  const body = { llbot: buildLlbotPayload(draft, { forSave: false }) };
  return validateLlbotTestResponse(unwrapEnvelope(await post(`${api}/qq-backend/test`, body)));
}

/** POST /dsh-surfcore/api/qq-backend：保存 LLBot 配置并设为当前后端（不自动重启）。 */
export async function saveLlbotBackend(draft, { post = postJson, api = API } = {}) {
  const body = { backend: 'llbot', llbot: buildLlbotPayload(draft, { forSave: true }) };
  // 保存后的返回与 GET 同形；若服务端已切换到 LLBot，配置中不应再有明文令牌，但我们也不读取令牌。
  return validateBackendSnapshot(unwrapEnvelope(await post(`${api}/qq-backend`, body)));
}

/** POST /dsh-surfcore/api/qq-backend：只切换后端选择（不自动重启）。 */
export async function saveBackendChoice(backend, { post = postJson, api = API } = {}) {
  if (typeof backend !== 'string' || backend === '') {
    const error = new Error('未指定要切换的 QQ 后端');
    error.code = 'QQ_BACKEND_INVALID_REQUEST';
    error.hint = '请重新选择后端后点击切换。';
    throw error;
  }
  return validateBackendSnapshot(unwrapEnvelope(await post(`${api}/qq-backend`, { backend })));
}

// ── 原生（Native）后端：纯状态投影（不依赖真实后端、不发起任何网络请求） ──────────────

function plainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** 原生运行时投影后的状态文案。状态值是纯派生结果，不是后端枚举的原样转写。 */
export const NATIVE_STATE_LABELS = {
  loading: '读取中',
  unconfigured: '未配置',
  'not-selected': '未选用',
  'not-applied': '未生效',
  'platform-unsupported': '平台不支持',
  'not-installed': '未安装',
  disabled: '未启用',
  unavailable: '不可用',
  error: '运行错误',
  stopped: '未运行',
  online: '在线',
  degraded: '状态未确认',
  connecting: '连接中',
  offline: '离线',
  'logged-out': '未登录',
  unknown: '未知',
};

/** 与 widgets.jsx 的 Badge 语义色对应：只有 online 是 ok（绿）；未知一律 muted。 */
export const NATIVE_STATE_TONES = {
  loading: 'muted',
  unconfigured: 'muted',
  'not-selected': 'muted',
  'not-applied': 'warn',
  'platform-unsupported': 'bad',
  'not-installed': 'bad',
  disabled: 'warn',
  unavailable: 'bad',
  error: 'bad',
  stopped: 'muted',
  online: 'ok',
  degraded: 'warn',
  connecting: 'warn',
  offline: 'warn',
  'logged-out': 'warn',
  unknown: 'muted',
};

function firstBoolean(...values) {
  for (const value of values) if (typeof value === 'boolean') return value;
  return null;
}

function emptyNativeStatus() {
  return {
    known: false,
    available: null,
    installed: null,
    platformSupported: null,
    enabled: null,
    version: '',
    engine: '',
    processState: '',
    pid: '',
    reason: '',
    hint: '',
    error: null,
    requirements: [],
  };
}

/**
 * 规整原生后端状态响应（GET /qq-backend/native/status 或等价结构）。
 * 未知/缺字段一律保留 null（未知），不把未知当成可用、已安装或已启用。
 */
export function normalizeNativeStatus(raw) {
  if (!plainObject(raw)) return emptyNativeStatus();
  const payload = raw.ok === true && plainObject(raw.data) ? raw.data : raw;
  const failed = raw.ok === false || payload.ok === false;
  const error = failed
    ? {
        code: text(payload.code ?? raw.code),
        error: text(payload.error ?? raw.error ?? payload.message ?? raw.message) || '原生后端状态接口返回失败',
        hint: text(payload.hint ?? raw.hint) || '点击「刷新状态」重试；若仍失败请查看桌面宿主日志。',
      }
    : null;
  const requirements = (Array.isArray(payload.requirements) ? payload.requirements : [])
    .map((entry, index) => {
      if (typeof entry === 'string') {
        const label = entry.trim();
        return label ? { key: `req-${index}`, label, satisfied: null, hint: '' } : null;
      }
      if (!plainObject(entry)) return null;
      const label = text(entry.label ?? entry.name ?? entry.description ?? entry.id).trim();
      if (!label) return null;
      return {
        key: text(entry.id ?? entry.key).trim() || `req-${index}`,
        label,
        satisfied: firstBoolean(entry.satisfied, entry.ok, entry.met, entry.available),
        hint: text(entry.hint ?? entry.detail ?? entry.help).trim(),
      };
    })
    .filter(Boolean);
  const proc = plainObject(payload.process) ? payload.process : {};
  return {
    known: true,
    available: firstBoolean(payload.available, failed ? false : null),
    installed: firstBoolean(payload.installed),
    platformSupported: firstBoolean(payload.platformSupported, payload.platform_supported),
    enabled: firstBoolean(payload.enabled),
    version: formatVersion(payload.version),
    engine: formatVersion(payload.engine),
    processState: text(proc.state ?? payload.processState).trim(),
    pid: proc.pid === null || proc.pid === undefined || proc.pid === '' ? '' : text(proc.pid),
    reason: text(payload.reason).trim(),
    hint: text(payload.hint).trim(),
    error,
    requirements,
  };
}

/**
 * 规整能力账本。status 只认 supported / unsupported，其余一律 unknown；
 * 当前可用（availableNow）必须是后端显式给出的 true，声明支持不等于当前可用。
 */
export function normalizeNativeCapabilities(raw) {
  const empty = {
    known: false,
    backend: '',
    generation: '',
    updatedAt: '',
    probeId: '',
    groups: [],
    summary: { supported: 0, unknown: 0, unsupported: 0, total: 0, availableNow: 0 },
    availability: 'unknown',
  };
  if (!plainObject(raw)) return empty;
  const payload = raw.ok === true && plainObject(raw.data) ? raw.data : raw;
  const groupsRaw = Array.isArray(payload.groups) ? payload.groups : [];
  const groups = [];
  const counts = { supported: 0, unknown: 0, unsupported: 0, total: 0, availableNow: 0 };
  for (let gi = 0; gi < groupsRaw.length; gi++) {
    const g = groupsRaw[gi];
    if (!plainObject(g)) continue;
    const gid = text(g.id).trim() || `group-${gi}`;
    const itemsRaw = Array.isArray(g.items) ? g.items : [];
    const items = [];
    for (let ii = 0; ii < itemsRaw.length; ii++) {
      const it = itemsRaw[ii];
      if (!plainObject(it)) continue;
      const id = text(it.id).trim() || `${gid}-item-${ii}`;
      const statusRaw = text(it.status).trim().toLowerCase();
      const status = statusRaw === 'supported' || statusRaw === 'unsupported' ? statusRaw : 'unknown';
      const availableNow = it.availableNow === true;
      items.push({
        key: id,
        id,
        label: text(it.label).trim() || id,
        description: text(it.description).trim(),
        status,
        availableNow,
        source: text(it.source).trim(),
        reason: text(it.reason).trim(),
        hint: text(it.hint).trim(),
        lastCheckedAt: text(it.lastCheckedAt).trim(),
        gatedBy: text(it.gatedBy).trim(),
      });
      counts[status] += 1;
      counts.total += 1;
      if (availableNow) counts.availableNow += 1;
    }
    if (items.length) groups.push({ key: gid, id: gid, label: text(g.label).trim() || gid, items });
  }
  const serverSummary = plainObject(payload.summary) ? payload.summary : null;
  if (counts.total === 0 && serverSummary) {
    for (const k of ['supported', 'unknown', 'unsupported', 'total', 'availableNow']) {
      const n = Number(serverSummary[k]);
      if (Number.isFinite(n) && n >= 0) counts[k] = Math.floor(n);
    }
  }
  let availability = 'unknown';
  if (counts.total > 0) {
    if (counts.supported === 0 && counts.unknown === counts.total) availability = 'unknown';
    else if (counts.availableNow >= counts.total && counts.supported === counts.total) availability = 'full';
    else if (counts.availableNow > 0) availability = 'partial';
    else availability = 'none';
  }
  return {
    known: true,
    backend: text(payload.backend).trim(),
    generation: payload.generation === null || payload.generation === undefined ? '' : text(payload.generation),
    updatedAt: text(payload.updatedAt).trim(),
    probeId: text(payload.probeId).trim(),
    groups,
    summary: counts,
    availability,
  };
}

function nativeLoginState(login) {
  if (login === null || login === undefined || login === '') return { state: 'unknown', text: '' };
  if (typeof login === 'string') {
    const st = login.trim().toLowerCase();
    if (st === 'online' || st === 'logged_in' || st === 'logged-in') return { state: 'online', text: '' };
    if (st === 'offline') return { state: 'offline', text: '' };
    if (['logged_out', 'logged-out', 'logout', 'none', 'expired'].includes(st)) return { state: 'logged_out', text: '' };
    return { state: 'unknown', text: login.trim() };
  }
  if (!plainObject(login)) return { state: 'unknown', text: '' };
  const nickname = text(login.nickname).trim();
  const userId = login.userId === null || login.userId === undefined ? '' : text(login.userId).trim();
  const masked = text(login.uinMasked).trim();
  const parts = [];
  if (nickname) parts.push(nickname);
  if (userId) parts.push(`QQ ${userId}`);
  else if (masked) parts.push(`QQ ${masked}`);
  const account = parts.join(' · ');
  const st = text(login.loginState ?? login.login_state ?? login.state ?? '').trim().toLowerCase();
  if (login.online === true || st === 'online' || st === 'logged_in' || st === 'logged-in') return { state: 'online', text: account };
  if (login.online === false || st === 'offline') return { state: 'offline', text: account };
  if (['logged_out', 'logged-out', 'logout', 'none', 'expired', 'needs_login', 'needs-relogin'].includes(st)) {
    return { state: 'logged_out', text: account };
  }
  return { state: 'unknown', text: account };
}

function nativeConnectionState(runtime) {
  if (!plainObject(runtime)) return { state: 'unknown', text: '未知' };
  const st = text(runtime.connectionState ?? runtime.connection_state ?? '').trim().toLowerCase();
  if (st === 'connected' || st === 'online') return { state: 'connected', text: '已连接' };
  if (st === 'connecting' || st === 'reconnecting') return { state: 'connecting', text: '连接中' };
  if (st === 'disconnected' || st === 'offline' || st === 'closed') return { state: 'disconnected', text: '未连接' };
  if (typeof runtime.connected === 'boolean') return runtime.connected ? { state: 'connected', text: '已连接' } : { state: 'disconnected', text: '未连接' };
  return { state: 'unknown', text: '未知' };
}

/**
 * 原生后端的唯一状态投影：给定 /qq-backend 快照（可选的原生状态响应与能力账本），
 * 派生一个诚实、可解释的状态。只有「运行时 running===true + 登录态在线 + 连接已建立 + 能力账本不是部分/无可用」
 * 才投影为 online（绿）；其余一律 muted/warn/bad。没有任何真实数据时投影为未配置/未知，绝不冒充在线。
 */
export function projectNativeState(snapshot, { nativeStatus = null, capabilities = null } = {}) {
  const data = plainObject(snapshot) && snapshot.ok !== false ? snapshot : null;
  const runtime = plainObject(data?.runtime) ? data.runtime : {};
  const configured = data?.backend ? String(data.backend) : '';
  const effectiveRaw = runtime.backendEffective ? String(runtime.backendEffective) : '';
  const effective = effectiveRaw || configured;
  const selected = configured === 'native';
  const effectiveNative = effectiveRaw === 'native';
  const nativeActive = selected || effectiveNative;
  const supportedList = Array.isArray(data?.supportedBackends) ? data.supportedBackends : null;
  const supportedEntry = supportedList ? supportedList.find((x) => x && String(x.id) === 'native') || null : null;
  const serverSupportsNative = supportedList ? Boolean(supportedEntry && supportedEntry.available !== false) : null;
  const ns = normalizeNativeStatus(nativeStatus);
  const caps = normalizeNativeCapabilities(capabilities);
  const login = nativeLoginState(runtime.login);
  const connection = nativeConnectionState(runtime);
  const running = typeof runtime.running === 'boolean' ? runtime.running : null;
  const runtimeError = runtime.error ?? null;
  const errorText = formatRuntimeError(runtimeError);
  const nativeCfg = plainObject(data?.native) ? data.native : null;
  const enabled = firstBoolean(ns.enabled, nativeCfg?.enabled);
  let available = firstBoolean(ns.available, supportedEntry ? supportedEntry.available !== false : null);
  if (available === null && nativeCfg && typeof nativeCfg.available === 'boolean') available = nativeCfg.available;
  const version = ns.version || (supportedEntry ? formatVersion(supportedEntry.version) : '');
  const engineLabel = ns.engine || (supportedEntry ? formatVersion(supportedEntry.engine) : '');
  const restartRequired = Boolean(configured && effectiveRaw && configured !== effectiveRaw);
  const accountText = login.text;
  const onlineAccount = accountText || '已登录（未返回账号信息）';
  const serverNote = supportedEntry && supportedEntry.note ? String(supportedEntry.note) : '';

  let state = 'unknown';
  let title = '';
  let detail = '';
  let hint = '';

  if (!data) {
    state = 'loading';
    title = '正在读取 QQ 后端状态';
    detail = '尚未取得后端快照；在读取到之前不会显示任何在线状态。';
    hint = '稍候片刻或点击「刷新状态」。';
  } else if (!nativeActive) {
    if (!configured && !effective) {
      state = 'unconfigured';
      title = '尚未配置 QQ 后端';
      detail = '当前没有已保存或生效的 QQ 后端；原生后端也尚未配置。';
      hint = '在上方「QQ 后端 / 接入方式」中选择并保存一个后端；保存后需重启 QQ 桥接生效。';
    } else {
      state = 'not-selected';
      title = '当前未使用原生后端';
      detail = `当前生效后端为 ${formatBackendLabel(effective)}；原生后端未启用。`;
      hint = '如需使用原生后端，请在上方「QQ 后端 / 接入方式」中切换并重启 QQ 桥接。';
    }
  } else if (selected && effectiveRaw && !effectiveNative) {
    state = 'not-applied';
    title = '已保存原生后端，但尚未生效';
    detail = `配置中选择的是 ${formatBackendLabel(configured)}，运行时实际生效的仍是 ${formatBackendLabel(effective)}；保存的切换还在等待重启 QQ 桥接。`;
    hint = '到「设置」页重启 QQ 桥接（或重启桌面应用）后再回来查看；重启前本页不会按原生在线显示。';
  } else if (supportedList && !serverSupportsNative) {
    state = 'unavailable';
    title = '当前 SurfCore 版本未声明支持原生后端';
    detail = serverNote || '后端支持列表 supportedBackends 中没有可用的 native 项；不能把未声明的后端当作可用。';
    hint = '请更新 SurfCore 桌面端，或在上方切换回可用的兼容后端（SnowLuma / LLBot）。';
  } else if (ns.error) {
    state = 'unavailable';
    title = '无法读取原生后端状态';
    detail = ns.error.error;
    hint = ns.error.hint;
  } else if (ns.platformSupported === false) {
    state = 'platform-unsupported';
    title = '当前平台不支持原生 QQ 后端';
    detail = ns.reason || '原生引擎声明不支持当前平台。';
    hint = ns.hint || '请在受支持的平台使用原生后端，或在上方切换到兼容后端（SnowLuma / LLBot）。';
  } else if (ns.installed === false) {
    state = 'not-installed';
    title = '原生 QQ 引擎未安装';
    detail = ns.reason || '当前安装未包含原生 QQ 引擎组件。';
    hint = ns.hint || '更新或重新安装包含原生引擎的 SurfCore 版本后再试，或先在上方切换到兼容后端。';
  } else if (enabled === false) {
    state = 'disabled';
    title = '原生 QQ 后端未启用';
    detail = ns.reason || '配置中已停用原生后端。';
    hint = ns.hint || '在 QQ 配置中启用原生后端后重启 QQ 桥接，再回到本页点击「刷新状态」。';
  } else if (available === false) {
    state = 'unavailable';
    title = '原生 QQ 后端当前不可用';
    detail = ns.reason || serverNote || '后端报告原生引擎不可用。';
    hint = ns.hint || '查看下方前置条件并修复后点击「刷新状态」；也可以先在上方切换到兼容后端。';
  } else if (errorText) {
    state = 'error';
    title = '原生 QQ 运行时报告错误';
    detail = '运行时报告了错误；请先处理下方错误面板中的原因。';
    hint = '查看下方错误面板与运行检查，修复后点击「刷新状态」。';
  } else if (running === false) {
    state = 'stopped';
    title = '原生 QQ 服务未运行';
    detail = '原生后端已生效，但 QQ 桥接运行时当前未运行。';
    hint = '到「设置」页启动 QQ 桥接；启动后回到本页点击「刷新状态」。';
  } else if (!ns.known && running === null && login.state === 'unknown' && connection.state === 'unknown' && !supportedEntry && !nativeCfg) {
    state = 'unconfigured';
    title = '尚未配置原生 QQ 后端';
    detail = '后端快照中没有原生后端的运行、登录或连接信息。';
    hint = '在上方「QQ 后端 / 接入方式」中选择原生 QQ 并保存；保存后需重启 QQ 桥接生效。';
  } else if (login.state === 'online') {
    if (connection.state === 'connected' && running === true) {
      if (caps.known && (caps.availability === 'partial' || caps.availability === 'none')) {
        state = 'degraded';
        title = 'QQ 在线 · 部分能力可用';
        detail = `账号：${onlineAccount}；登录、连接与运行时均已由后端确认，但能力账本显示只有 ${caps.summary.availableNow}/${caps.summary.total} 项当前可用。`;
        hint = '在下方能力账本查看不可用或未验证的项；未确认的能力不会显示为可用。';
      } else {
        state = 'online';
        title = 'QQ 在线';
        detail = `账号：${onlineAccount}；登录、连接与运行时均已由后端确认。`;
        hint = caps.known ? '' : '能力账本尚未探测：未验证的能力不会显示为可用。';
      }
    } else if (connection.state === 'connected') {
      state = 'degraded';
      title = '已登录并连接 · 运行时状态未确认';
      detail = `账号：${onlineAccount}；后端未确认运行时是否正在运行。`;
      hint = '点击「刷新状态」确认运行时状态；运行时未确认前不会显示为在线。';
    } else if (connection.state === 'connecting') {
      state = 'connecting';
      title = '已登录 · 正在连接';
      detail = `账号：${onlineAccount}；连接尚未建立。`;
      hint = '等待连接建立后点击「刷新状态」；连接确认前不会显示为在线。';
    } else if (connection.state === 'disconnected') {
      state = 'offline';
      title = 'QQ 已登录但连接断开';
      detail = `账号：${onlineAccount}；连接当前未建立。`;
      hint = '检查网络与 QQ 登录状态后点击「刷新状态」。';
    } else {
      state = 'degraded';
      title = '已登录 · 连接状态未确认';
      detail = `账号：${onlineAccount}；后端未返回连接状态。`;
      hint = '点击「刷新状态」；连接状态确认前不会显示为在线。';
    }
  } else if (login.state === 'offline') {
    state = 'offline';
    title = 'QQ 离线';
    detail = accountText ? `登录账号：${accountText}；运行时报告该账号当前离线。` : '运行时报告 QQ 当前离线。';
    hint = '确认 QQ 仍处于登录状态并检查网络，然后点击「刷新状态」；离线期间不会显示为在线。';
  } else if (login.state === 'logged_out') {
    state = 'logged-out';
    title = '尚未登录 QQ';
    detail = running === true ? '原生 QQ 运行时正在运行，但尚未登录任何 QQ 账号。' : '后端报告尚未登录任何 QQ 账号。';
    hint = '完成 QQ 登录后点击「刷新状态」；本页不会把未登录显示为在线。';
  } else if (connection.state === 'connected') {
    state = 'degraded';
    title = '已连接 · 登录状态未确认';
    detail = '运行时报告连接已建立，但没有返回可确认的 QQ 登录状态；不会按在线显示。';
    hint = '点击「刷新状态」重新读取登录状态；确认前不显示为在线。';
  } else if (connection.state === 'connecting') {
    state = 'connecting';
    title = '正在连接 QQ';
    detail = '原生运行时正在建立连接，尚未确认登录状态。';
    hint = '等待连接建立后点击「刷新状态」；连接确认前不会显示为在线。';
  } else if (running === true) {
    state = 'unknown';
    title = '原生 QQ 状态未知';
    detail = '运行时报告已运行，但未返回可确认的登录或连接状态；不会按在线显示。';
    hint = '点击「刷新状态」；仍为空时请检查原生后端的状态上报或查看桌面宿主日志。';
  } else if (connection.state === 'disconnected') {
    state = 'logged-out';
    title = '尚未登录 QQ';
    detail = '运行时报告连接未建立，且未返回登录信息。';
    hint = '完成 QQ 登录后点击「刷新状态」。';
  } else {
    state = 'unknown';
    title = '原生 QQ 状态未知';
    detail = ns.known
      ? '原生引擎信息存在，但后端未返回运行、登录或连接状态；不会按在线显示。'
      : '后端快照未返回原生运行时的运行、登录或连接状态；不会按在线显示。';
    hint = '点击「刷新状态」；若仍为空，请检查原生后端是否已实现状态上报。';
  }

  // 四张诚实检查卡：每张卡的 tone 独立派生（例如登录在线但连接未确认不能是 ok）。
  const engineCheck = (() => {
    if (ns.platformSupported === false) return { key: 'engine', label: '原生引擎', tone: 'bad', value: '平台不支持', detail: ns.reason };
    if (ns.installed === false) return { key: 'engine', label: '原生引擎', tone: 'bad', value: '未安装', detail: ns.reason };
    if (enabled === false) return { key: 'engine', label: '原生引擎', tone: 'warn', value: '未启用', detail: ns.reason };
    if (available === false) return { key: 'engine', label: '原生引擎', tone: 'bad', value: '不可用', detail: ns.reason || serverNote };
    if (available === true) return { key: 'engine', label: '原生引擎', tone: 'ok', value: '可用', detail: [version, engineLabel].filter(Boolean).join(' · ') };
    return {
      key: 'engine',
      label: '原生引擎',
      tone: 'muted',
      value: '未知',
      detail: ns.known ? '原生状态未声明可用性。' : '尚未读取原生引擎状态（后端未返回）。',
    };
  })();

  const loginCheck =
    login.state === 'online'
      ? { key: 'login', label: 'QQ 登录', tone: 'ok', value: '已登录', detail: accountText }
      : login.state === 'offline'
        ? { key: 'login', label: 'QQ 登录', tone: 'warn', value: '已登录 · 离线', detail: accountText }
        : login.state === 'logged_out'
          ? { key: 'login', label: 'QQ 登录', tone: 'warn', value: '未登录', detail: '' }
          : { key: 'login', label: 'QQ 登录', tone: 'muted', value: '未知', detail: accountText || '后端未返回登录状态' };

  const connectionCheck = {
    key: 'connection',
    label: '连接状态',
    tone: connection.state === 'connected' ? (login.state === 'online' ? 'ok' : 'warn') : connection.state === 'unknown' ? 'muted' : 'warn',
    value:
      connection.state === 'connected'
        ? login.state === 'online'
          ? '已连接'
          : '已连接（登录未确认）'
        : connection.state === 'connecting'
          ? '连接中'
          : connection.state === 'disconnected'
            ? '未连接'
            : '未知',
    detail: '',
  };

  let capabilitiesCheck;
  if (!caps.known) {
    capabilitiesCheck = { key: 'capabilities', label: '能力账本', tone: 'muted', value: '尚未探测', detail: '未读取能力账本；未探测不等于可用。' };
  } else if (caps.availability === 'full') {
    capabilitiesCheck = { key: 'capabilities', label: '能力账本', tone: 'ok', value: `可用 ${caps.summary.availableNow}/${caps.summary.total}`, detail: '' };
  } else if (caps.availability === 'partial') {
    capabilitiesCheck = { key: 'capabilities', label: '能力账本', tone: 'warn', value: `部分可用 ${caps.summary.availableNow}/${caps.summary.total}`, detail: '' };
  } else if (caps.availability === 'none') {
    capabilitiesCheck = { key: 'capabilities', label: '能力账本', tone: 'warn', value: `暂无可用项 0/${caps.summary.total}`, detail: '' };
  } else {
    capabilitiesCheck = { key: 'capabilities', label: '能力账本', tone: 'muted', value: '尚未验证', detail: `${caps.summary.total} 项均已声明但未探测。` };
  }

  const blockedState = state === 'loading' || state === 'online' || state === 'platform-unsupported' || state === 'not-installed';
  const nextAction = blockedState ? null : { kind: 'refresh', label: '刷新状态' };

  let error = null;
  if (runtimeError !== null && runtimeError !== undefined && runtimeError !== '') {
    const hintFromError = plainObject(runtimeError) ? text(runtimeError.hint).trim() : '';
    const errorHint = hintFromError || '查看下方运行检查与日志，修复后点击「刷新状态」。';
    error = {
      code: plainObject(runtimeError) ? text(runtimeError.code) : '',
      title: '原生 QQ 运行时报告错误',
      error: errorText,
      hint: errorHint,
      next: hintFromError ? '' : '查看下方运行检查与日志，修复后点击「刷新状态」。',
    };
  } else if (ns.error) {
    error = {
      code: ns.error.code,
      title: '读取原生 QQ 状态失败',
      error: ns.error.error,
      hint: ns.error.hint,
      next: '',
    };
  }

  return {
    state,
    label: NATIVE_STATE_LABELS[state] || '未知',
    tone: NATIVE_STATE_TONES[state] || 'muted',
    title,
    detail,
    hint,
    nextAction,
    known: Boolean(data),
    configured,
    effective,
    selected,
    effectiveNative,
    nativeActive,
    restartRequired,
    running,
    login,
    connection,
    capabilities: caps,
    availability: caps.known ? caps.availability : 'unknown',
    engine: {
      known: ns.known,
      available,
      installed: ns.installed,
      platformSupported: ns.platformSupported,
      enabled,
      version,
      engine: engineLabel,
      processState: ns.processState,
      pid: ns.pid,
      reason: ns.reason,
      hint: ns.hint,
      requirements: ns.requirements,
    },
    checks: [engineCheck, loginCheck, connectionCheck, capabilitiesCheck],
    error,
  };
}

// ── 内置 LLBot 底座（宿主 API：/dsh-surfcore/api/desktop/llbot） ────────────────────
// 宿主契约（与 desktop/host 并行实现，全部字段做防御式读取）：
//   GET  {api}/desktop/llbot/status → {ok,state,builtin,available,owned,pid,webuiUrl,version,dataDir,plugins,error?,hint?,code?}
//   POST {api}/desktop/llbot/{start|stop|restart} → 同上，或仅 {ok:true,...}
//   GET  {api}/desktop/llbot/logs?tail=N（本页不直接使用）
// 失败时宿主可能返回 HTTP 200 + {ok:false,code,error,hint}（getJson 会抛 ApiError），
// 也可能返回 {ok:true,state:'failed',code,error,hint}（这里投影成可见的错误）。

export const LLBOT_BUILTIN_VERSION = '9.0.13';
export const LLBOT_HOST_ACTIONS = ['start', 'stop', 'restart'];
/** 内置 LLBot 状态轮询间隔；页面隐藏时 useResource 会跳过轮询。 */
export const LLBOT_HOST_POLL_INTERVAL_MS = 5000;

/** 内置 LLBot 状态 → 徽标文案/色调。未列出的状态原样标成「未知状态（…）」，绝不猜成运行中。 */
export const LLBOT_HOST_STATE_META = {
  running: { label: '运行中', tone: 'ok' },
  starting: { label: '启动中', tone: 'info' },
  stopping: { label: '停止中', tone: 'info' },
  restarting: { label: '重启中', tone: 'info' },
  preparing: { label: '准备中', tone: 'info' },
  installing: { label: '准备中', tone: 'info' },
  stopped: { label: '已停止', tone: 'muted' },
  failed: { label: '启动失败', tone: 'bad' },
  missing: { label: '缺少底座文件', tone: 'warn' },
  'not-installed': { label: '缺少底座文件', tone: 'warn' },
  unavailable: { label: '不可用', tone: 'warn' },
};

/** 仅允许本机回环的 `http://127.0.0.1…` WebUI 地址；其它协议/主机（含 https、localhost、userinfo）返回 ''。 */
export function safeLlbotWebuiUrl(raw) {
  const value = text(raw).trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:') return '';
    if (parsed.hostname !== '127.0.0.1') return '';
    if (parsed.username || parsed.password) return '';
    return value;
  } catch {
    return '';
  }
}

/**
 * 纯投影内置 LLBot 宿主状态（不发起请求）。缺失的字段保持「未知」，不伪造 owned/插件就绪。
 * @param {unknown} raw 宿主 status 响应（允许 {ok:true,data:{…}} 信封）。
 */
export function projectLlbotHost(raw) {
  const source = unwrapEnvelope(raw);
  const data = plainObject(source) ? source : null;
  const known = Boolean(data);
  const ok = known && data.ok !== false;
  const rawState = data ? text(data.state).trim() : '';
  const state = known ? (ok ? rawState || 'unknown' : rawState || 'failed') : 'unknown';
  const meta = LLBOT_HOST_STATE_META[state] || null;
  const stateLabel = !known
    ? '读取中…'
    : !ok
      ? '读取状态失败'
      : meta
        ? meta.label
        : state === 'unknown'
          ? '未知状态'
          : `未知状态（${state}）`;
  const stateTone = !known ? 'muted' : !ok ? 'bad' : meta ? meta.tone : 'warn';

  const pluginsRaw = ok && plainObject(data.plugins) ? data.plugins : {};
  const flag = (key) => (pluginsRaw[key] === true ? true : pluginsRaw[key] === false ? false : null);
  const plugins = { onebot11: flag('onebot11'), ntProtocol: flag('ntProtocol') };
  const pluginsKnown = ok && (plugins.onebot11 !== null || plugins.ntProtocol !== null);
  const pluginsReady = ok && plugins.onebot11 === true && plugins.ntProtocol === true;

  const owned = ok && data.owned === true;
  const ownedKnown = ok && typeof data.owned === 'boolean';
  const pidValue = ok ? data.pid : null;
  const pid =
    typeof pidValue === 'number' && Number.isFinite(pidValue)
      ? String(pidValue)
      : typeof pidValue === 'string'
        ? pidValue.trim()
        : '';

  const version = (ok && text(data.version).trim()) || LLBOT_BUILTIN_VERSION;
  const webuiRaw = ok ? text(data.webuiUrl).trim() : '';
  const webuiUrl = safeLlbotWebuiUrl(webuiRaw);
  const webuiUnsafe = Boolean(webuiRaw) && !webuiUrl;
  const dataDir = ok ? text(data.dataDir).trim() : '';

  const missing = state === 'missing' || state === 'not-installed' || state === 'unavailable';
  const failed = state === 'failed';
  const busyState =
    state === 'starting' || state === 'stopping' || state === 'restarting' || state === 'preparing' || state === 'installing';
  const running = ok && state === 'running';
  // available 缺失时的保守兜底：只有明确处于「已停止/运行中/启动中」才认为底座可用；
  // 失败 / 缺文件 / 未知都按「尚不可用」展示外部连接字段。
  const available = ok
    ? typeof data.available === 'boolean'
      ? data.available === true
      : state === 'running' || state === 'starting' || state === 'stopped'
    : false;
  // 内置模式生效判定：宿主明确说 available，或当前确实 running / starting。
  const builtinActive = ok && (available || running || state === 'starting');

  let error = null;
  if (ok && (failed || missing)) {
    const codeRaw = text(data.code).trim();
    const errorRaw = text(data.error).trim();
    const hintRaw = text(data.hint).trim();
    // code/error/hint 缺省时给可行动的兜底（宿主返回时优先用宿主的真实字段）。
    const fallbackCode = failed ? 'LLBOT_BUILTIN_FAILED' : 'LLBOT_BUILTIN_MISSING';
    const fallbackError = failed
      ? '内置 LLBot 启动失败（宿主未返回错误详情）。'
      : '内置 LLBot 底座文件缺失（宿主未返回错误详情）。';
    const fallbackHint = failed
      ? '点击「重试启动」重新拉起内置 LLBot；若仍失败，点击「刷新状态」查看最新状态，并查看桌面宿主日志。'
      : '点击「重试启动」让宿主重新检查/释放内置底座文件；若仍缺失，请在桌面宿主日志中确认底座文件是否完整。';
    error = {
      code: codeRaw || fallbackCode,
      title: stateLabel,
      error: errorRaw || fallbackError,
      hint: hintRaw || fallbackHint,
      next: hintRaw ? '' : fallbackHint,
    };
  }

  const busy = Boolean(ok && busyState);
  const canStart = Boolean(ok && known && !busyState && state !== 'running');
  const canStop = Boolean(ok && known && !busyState && (state === 'running' || state === 'starting'));
  const canRestart = Boolean(ok && known && !busyState && state === 'running');
  const retryable = failed || missing;

  return {
    known,
    ok,
    state,
    stateLabel,
    stateTone,
    version,
    builtin: ok && data.builtin !== false,
    available,
    builtinActive,
    missing,
    failed,
    busy,
    running,
    canStart,
    canStop,
    canRestart,
    startLabel: retryable ? '重试启动' : '启动',
    owned,
    ownedKnown,
    pid,
    webuiRaw,
    webuiUrl,
    webuiUnsafe,
    dataDir,
    plugins,
    pluginsKnown,
    pluginsReady,
    error,
  };
}

function llbotHostError(code, error, hint) {
  const cause = new Error(error);
  cause.code = code;
  cause.hint = hint;
  return cause;
}

function validateLlbotHostResponse(raw, fallback) {
  const data = unwrapEnvelope(raw);
  if (!plainObject(data)) {
    throw llbotHostError(
      'LLBOT_HOST_BAD_RESPONSE',
      `${fallback}：桌面宿主返回的数据格式不正确（期望 JSON 对象）。`,
      '请点击「刷新状态」重试；若仍失败，查看桌面宿主日志或确认桌面宿主版本是否支持内置 LLBot。',
    );
  }
  if (data.ok === false) {
    throw llbotHostError(
      text(data.code) || 'LLBOT_HOST_REQUEST_FAILED',
      text(data.error) || fallback,
      text(data.hint) || '请点击「刷新状态」重试；若仍失败，查看桌面宿主日志。',
    );
  }
  return data;
}

/** GET /dsh-surfcore/api/desktop/llbot/status → 原始（结构已校验）状态；展示时交给 projectLlbotHost。 */
export async function fetchLlbotHostStatus({ get = getJson, api = API } = {}) {
  const data = await get(`${api}/desktop/llbot/status`);
  return validateLlbotHostResponse(data, '读取内置 LLBot 状态失败');
}

/** POST /dsh-surfcore/api/desktop/llbot/{start|stop|restart}（空 JSON body）→ 已校验为对象的响应。 */
export async function llbotHostAction(action, { post = postJson, api = API } = {}) {
  if (!LLBOT_HOST_ACTIONS.includes(action)) {
    throw llbotHostError(
      'LLBOT_HOST_INVALID_ACTION',
      `不支持的内置 LLBot 操作：${text(action) || '（空）'}`,
      '仅支持 start / stop / restart；请点击界面上的「启动」「停止」或「重启」按钮。',
    );
  }
  const label = action === 'start' ? '启动' : action === 'stop' ? '停止' : '重启';
  const data = await post(`${api}/desktop/llbot/${action}`, {});
  return validateLlbotHostResponse(data, `${label}内置 LLBot 失败`);
}

/**
 * 打开内置 LLBot WebUI：只允许 http://127.0.0.1… 地址。
 * 优先桌面桥 window.surfcoreDesktop.openExternal(url)（若宿主提供），否则 window.open(url, '_blank', 'noopener,noreferrer')。
 * 失败（缺地址 / 地址不安全 / 两种打开方式都不可用）返回 {ok:false,code,error,hint}，由调用方显示，不静默。
 */
export function openLlbotWebui(rawUrl, options = {}) {
  const href = safeLlbotWebuiUrl(rawUrl);
  if (!href) {
    return {
      ok: false,
      code: 'LLBOT_WEBUI_URL_UNSAFE',
      error: text(rawUrl)
        ? '内置 LLBot WebUI 地址不是允许的 http://127.0.0.1 本机地址，已拒绝打开。'
        : '桌面宿主尚未返回内置 LLBot WebUI 地址。',
      hint: '请先启动内置 LLBot 并点击「刷新状态」；若仍没有安全的 WebUI 地址，请到桌面宿主日志检查内置 LLBot 的 WebUI 是否已监听本机端口。',
    };
  }
  const scope = options.win || (typeof window !== 'undefined' ? window : null);
  const desktop = options.desktop || (scope && scope.surfcoreDesktop) || null;
  if (desktop && typeof desktop.openExternal === 'function') {
    try {
      desktop.openExternal(href);
      return { ok: true, via: 'desktop.openExternal', url: href };
    } catch {
      // 桌面桥抛错时继续尝试 window.open；两者都失败则落到下方错误。
    }
  }
  if (scope && typeof scope.open === 'function') {
    try {
      scope.open(href, '_blank', 'noopener,noreferrer');
      return { ok: true, via: 'window.open', url: href };
    } catch {
      // 落到失败结果。
    }
  }
  return {
    ok: false,
    code: 'LLBOT_WEBUI_OPEN_FAILED',
    error: '当前环境没有可用的桌面 openExternal 桥，也无法调用 window.open。',
    hint: `请手动复制 WebUI 地址到系统浏览器打开：${href}`,
    url: href,
  };
}
