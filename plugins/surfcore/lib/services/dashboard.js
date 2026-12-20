/**
 * 桌面主页面「仪表盘」数据服务。
 *
 * GET  /dsh-surfcore/api/dashboard                → 聚合 core / modules / qq / notices
 * POST /dsh-surfcore/api/dashboard/notices/ack    → 确认通知 { ids?:[], all?:true }
 *
 * 设计约束：
 *  - 只读用户配置与 state（不写 config.json / social-v2.json 等），唯一写入是 acks 文件本身；
 *  - 失败不静默：HTTP 层返回 { ok:false, code, error, hint }；子数据失败在响应里用 error 描述；
 *  - 密钥红线：agent.apiKey 只输出 apiKeyMasked + apiKeySet；qq-overview 缓存本就不含 token；
 *  - 依赖全部注入（readUnified / bridgeStatus / callBridge / currentDshUrl / stateDir / readJson /
 *    writeJsonAtomic / json / readBody / VERSION / moduleHost），便于单测用假 deps + 临时目录。
 */
import path from 'node:path';
import { resolveAgentEndpointConfig } from '../../../../src/agent/provider.js';

const NOTICE_TTL_MS = 24 * 60 * 60 * 1000;
const NOTICE_LIMIT = 50;
const RECENT_MESSAGE_LIMIT = 50;
const NOTICES_FILE = 'dashboard-notices.json';
const NOTICES_ACK_FILE = 'dashboard-notices-ack.json';
const QQ_OVERVIEW_FILE = 'qq-overview.json';
const SOCIAL_V2_FILE = 'social-v2.json';
const SELF_IDENTITY_FILE = 'self-identity.json';
const SNOWLUMA_DESKTOP_FILE = 'snowluma-desktop.json';

/** 主程序内置的 MCP 服务（src/ 下的单文件脚本）。config.mcp.servers 可覆盖。 */
const DEFAULT_MCP_SERVERS = [
  { name: 'snowluma', script: 'src/mcp-snowluma-safe.js' },
  { name: 'social', script: 'src/mcp-social.js' },
  { name: 'fs', script: 'src/mcp-fs.js' },
  { name: 'web-search-safe', script: 'src/mcp-web-search-safe.js' },
  { name: 'modules', script: 'src/mcp-modules.js' },
];

function fail(code, error, hint) {
  return { ok: false, code, error, hint };
}

function asString(value) {
  if (value === undefined || value === null) return '';
  return String(value);
}

function errMessage(error) {
  if (!error) return '未知错误';
  if (typeof error === 'string') return error;
  return String(error.message || error.code || error);
}

/** apiKey 只给蒙版：空 → ''；太短不给尾号 → '********'；否则 '****' + 后 4 位。 */
export function maskApiKey(value) {
  const key = asString(value).trim();
  if (!key) return '';
  if (key.length <= 4) return '********';
  return `****${key.slice(-4)}`;
}

function portFromUrl(value, fallback = null) {
  try {
    const u = new URL(asString(value));
    if (u.port) {
      const n = Number(u.port);
      if (Number.isFinite(n) && n > 0) return n;
    }
  } catch { /* 非法 URL 用 fallback */ }
  return fallback;
}

function positivePort(value, fallback = null) {
  const n = Number(value);
  if (Number.isFinite(n) && n > 0) return Math.trunc(n);
  return fallback;
}

function normalizeRole(value) {
  if (value === 'owner' || value === 'admin' || value === 'member') return value;
  return null;
}

function normalizeMcpServers(list) {
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (typeof item === 'string' && item.trim()) { out.push({ name: item.trim() }); continue; }
    if (!item || typeof item !== 'object' || !item.name) continue;
    const entry = { name: asString(item.name) };
    if (item.script) entry.script = asString(item.script);
    out.push(entry);
  }
  return out;
}

function buildSnowlumaDesktopView(raw, fallbackWebuiUrl = '') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const pid = positivePort(src.pid, null);
  const view = {
    state: typeof src.state === 'string' && src.state ? src.state : 'unknown',
    owned: src.owned === true,
    pid,
    homeDir: src.homeDir != null ? asString(src.homeDir) : '',
    webuiUrl: src.webuiUrl ? asString(src.webuiUrl) : asString(fallbackWebuiUrl),
  };
  if (src.error) view.error = asString(src.error);
  if (src.hint) view.hint = asString(src.hint);
  return view;
}

function friendName(friend) {
  return asString(friend?.remark).trim() || asString(friend?.nickname).trim();
}

/**
 * 把 social-v2.json / qq-overview.json 里的一条消息映射成仪表盘字段。
 * 群聊：role（owner/admin/member）+ isAdmin（管理员/群主/ownerQQ 都算）；私聊 role 可为 null。
 */
export function mapQqMessage(raw, options = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const roles = options.roles && typeof options.roles === 'object' ? options.roles : {};
  const ownerQQ = asString(options.ownerQQ).trim();
  const isGroup = options.group !== false;
  const uid = raw.userId !== undefined && raw.userId !== null ? asString(raw.userId) : '';
  const isOwnerFlag = raw.isOwner === true;
  const isOwnerQQ = Boolean(ownerQQ) && uid !== '' && uid === ownerQQ;
  let role = normalizeRole(roles[uid]);
  if (!role) {
    if (isOwnerFlag || isOwnerQQ) role = 'owner';
    else if (isGroup) role = 'member';
  }
  if (isOwnerFlag || isOwnerQQ) {
    // 主人（ownerQQ）在群里按管理员展示；真群主/管理员角色优先保留 admin 也无所谓
    if (role !== 'admin' && role !== 'owner') role = 'owner';
  }
  const isAdmin = role === 'admin' || role === 'owner' || isOwnerFlag || isOwnerQQ;
  const text = raw.text !== undefined && raw.text !== null ? asString(raw.text) : asString(raw.plain);
  const plain = raw.plain !== undefined && raw.plain !== null ? asString(raw.plain) : text;
  const seq = Number(raw.seq);
  return {
    seq: raw.seq !== undefined && raw.seq !== null && Number.isFinite(seq) ? seq : null,
    messageId: raw.messageId !== undefined && raw.messageId !== null ? raw.messageId : null,
    sender: asString(raw.sender),
    userId: uid || null,
    text,
    plain,
    time: Number(raw.time) ? Number(raw.time) : 0,
    isSelf: raw.isSelf === true,
    isOwner: isOwnerFlag,
    ownerLabel: asString(raw.ownerLabel),
    role,
    isAdmin,
  };
}

function lastActivityOf(rawList, state, mapped, fallback) {
  let t = 0;
  for (const m of Array.isArray(rawList) ? rawList : []) {
    const n = Number(m?.time);
    if (Number.isFinite(n) && n > t) t = n;
  }
  const li = Number(state?.lastIncomingAt);
  if (Number.isFinite(li) && li > t) t = li;
  for (const m of mapped) {
    const n = Number(m.time);
    if (Number.isFinite(n) && n > t) t = n;
  }
  // 概览缓存里由桥接算好的 lastMessageAt（没有消息列表时也能显示最近活跃时间）。
  const fb = Number(fallback);
  if (Number.isFinite(fb) && fb > t) t = fb;
  return t > 0 ? t : null;
}

function pickRawList(stateList, overviewList) {
  if (Array.isArray(stateList) && stateList.length) return stateList;
  if (Array.isArray(overviewList) && overviewList.length) return overviewList;
  if (Array.isArray(stateList)) return stateList;
  return Array.isArray(overviewList) ? overviewList : [];
}

/** 读 notices 状态：通知文件 + 已确认集合。 */
function readNoticeFiles(readJson, stateDir) {
  const noticesRaw = readJson(path.join(stateDir, NOTICES_FILE), null);
  const items = Array.isArray(noticesRaw)
    ? noticesRaw
    : (noticesRaw && Array.isArray(noticesRaw.items) ? noticesRaw.items : []);
  const ackRaw = readJson(path.join(stateDir, NOTICES_ACK_FILE), null);
  const ackIds = new Set();
  if (ackRaw && Array.isArray(ackRaw.ids)) {
    for (const id of ackRaw.ids) if (id !== null && id !== undefined && String(id)) ackIds.add(String(id));
  }
  const until = Number(ackRaw?.until);
  return { items, ackIds, until: Number.isFinite(until) ? until : 0 };
}

function normalizeNotice(raw) {
  const n = {
    id: asString(raw.id),
    type: asString(raw.type) || 'other',
    groupId: raw.groupId !== undefined && raw.groupId !== null ? asString(raw.groupId) : '',
    groupName: asString(raw.groupName),
    userId: raw.userId !== undefined && raw.userId !== null ? asString(raw.userId) : '',
    name: asString(raw.name),
    operatorId: raw.operatorId !== undefined && raw.operatorId !== null ? asString(raw.operatorId) : '',
    operatorName: asString(raw.operatorName),
    time: Number(raw.time) ? Number(raw.time) : 0,
    text: asString(raw.text),
  };
  const dur = Number(raw.durationSec);
  if (raw.durationSec !== undefined && raw.durationSec !== null && Number.isFinite(dur)) n.durationSec = dur;
  return n;
}

/** 未确认 + 24h 内 + 按 time 升序（同一时间按 id 稳定排序）。 */
function activeNotices(state, now) {
  const since = now - NOTICE_TTL_MS;
  const out = [];
  const seen = new Set();
  for (const raw of state.items) {
    if (!raw || typeof raw !== 'object') continue;
    const time = Number(raw.time);
    if (!Number.isFinite(time) || time < since) continue;
    const id = asString(raw.id);
    if (!id || seen.has(id)) continue;
    if (state.ackIds.has(id)) continue;
    if (state.until > 0 && time <= state.until) continue;
    seen.add(id);
    out.push(normalizeNotice(raw));
  }
  out.sort((a, b) => (a.time - b.time) || a.id.localeCompare(b.id));
  return out;
}

export function createDashboardService(deps = {}) {
  const required = ['readUnified', 'bridgeStatus', 'callBridge', 'currentDshUrl', 'stateDir', 'readJson', 'writeJsonAtomic', 'json', 'readBody'];
  const missing = required.filter((key) => typeof deps[key] !== 'function' && !(key === 'stateDir' && deps[key]));
  if (missing.length) throw new Error(`dashboard 服务缺少依赖：${missing.join(', ')}`);

  const {
    readUnified, bridgeStatus, callBridge, currentDshUrl, stateDir,
    readJson, writeJsonAtomic, json, readBody,
    VERSION = '', moduleHost = null, env = process.env,
    now = () => Date.now(),
  } = deps;

  function safeUnifiedConfig() {
    try {
      const unified = readUnified();
      return unified && typeof unified.config === 'object' && unified.config ? unified.config : {};
    } catch {
      return {};
    }
  }

  function buildCore(cfg, bridge, snowlumaDesktop, hostUrl) {
    const agentCfg = cfg.agent && typeof cfg.agent === 'object' ? cfg.agent : {};
    const dshCfg = cfg.dsh && typeof cfg.dsh === 'object' ? cfg.dsh : {};
    const snowCfg = cfg.snowluma && typeof cfg.snowluma === 'object' ? cfg.snowluma : {};

    let resolved = null;
    try { resolved = resolveAgentEndpointConfig(cfg); } catch { resolved = null; }
    const apiKey = asString(resolved?.apiKey ?? agentCfg.apiKey).trim();
    const agent = {
      enabled: agentCfg.enabled === true,
      provider: asString(resolved?.provider ?? agentCfg.provider),
      model: asString(resolved?.model ?? agentCfg.model),
      reasoningEffort: asString(resolved?.reasoningEffort ?? agentCfg.reasoningEffort),
      baseUrl: asString(resolved?.baseUrl ?? agentCfg.baseUrl),
      chatUrl: asString(resolved?.chatUrl ?? agentCfg.chatUrl),
      apiKeyMasked: maskApiKey(apiKey),
      apiKeySet: apiKey !== '',
    };
    const dsh = {
      baseUrl: asString(dshCfg.baseUrl),
      provider: asString(dshCfg.provider),
      model: asString(dshCfg.model),
      reasoningEffort: asString(dshCfg.reasoningEffort),
    };
    const standalone = env.SURFCORE_AGENT_LOCAL === '1' || env.SURFCORE_AGENT_LOCAL === 'true';
    const mode = standalone ? 'standalone' : 'dsh';
    const localMode = agent.enabled === true || standalone;

    const snowHttp = asString(snowCfg.httpUrl) || 'http://127.0.0.1:3000';
    const snowWs = asString(snowCfg.wsUrl) || 'ws://127.0.0.1:3001';
    const ports = {
      host: portFromUrl(hostUrl, null),
      bridgeConsole: positivePort(bridge?.port, null) ?? positivePort(cfg.consolePort, 3100),
      snowlumaHttp: portFromUrl(snowHttp, 3000),
      snowlumaWs: portFromUrl(snowWs, 3001),
      snowlumaWebui: portFromUrl(snowlumaDesktop.webuiUrl, 5100),
    };

    const mcpList = Array.isArray(deps.mcpServers)
      ? deps.mcpServers
      : (Array.isArray(cfg.mcp?.servers) ? cfg.mcp.servers : DEFAULT_MCP_SERVERS);
    const servers = normalizeMcpServers(mcpList);

    return {
      version: asString(VERSION),
      mode,
      localMode,
      hostUrl: asString(hostUrl),
      dshBaseUrl: asString(hostUrl),
      agent,
      dsh,
      mcp: { servers, count: servers.length },
      ports,
      snowlumaDesktop,
    };
  }

  async function buildModules() {
    const apps = [];
    try {
      if (moduleHost && typeof moduleHost.appModules === 'function') {
        const list = moduleHost.appModules();
        if (Array.isArray(list)) for (const m of list) if (m && typeof m === 'object') apps.push(m);
      }
    } catch { /* 基础模块状态拿不到：返回空数组，不让整个 dashboard 挂掉 */ }

    let sections = [];
    try {
      if (moduleHost && typeof moduleHost.collectDashboardSections === 'function') {
        const list = await moduleHost.collectDashboardSections();
        if (Array.isArray(list)) sections = list;
      }
    } catch { sections = []; }

    const byModule = new Map();
    for (const s of sections) {
      if (!s || typeof s !== 'object') continue;
      const mid = asString(s.moduleId);
      if (!mid) continue;
      if (!byModule.has(mid)) byModule.set(mid, []);
      const entry = {
        id: asString(s.id),
        title: asString(s.title),
        order: Number.isFinite(Number(s.order)) ? Number(s.order) : 0,
        icon: asString(s.icon),
        kind: asString(s.kind) || 'status',
      };
      if (s.data !== undefined) entry.data = s.data;
      if (s.error !== undefined) entry.error = s.error;
      byModule.get(mid).push(entry);
    }

    return apps.map((m) => {
      const app = m.app && typeof m.app === 'object' ? m.app : {};
      return {
        id: asString(m.id),
        name: asString(m.name ?? m.id),
        enabled: m.enabled === true,
        running: m.running === true,
        version: asString(m.version),
        description: asString(m.description),
        icon: asString(app.icon ?? m.icon),
        order: Number.isFinite(Number(app.order ?? m.order)) ? Number(app.order ?? m.order) : 0,
        appTitle: asString(app.title ?? m.name ?? m.id),
        sections: byModule.get(asString(m.id)) ?? [],
      };
    });
  }

  function buildQqSection({ cfg, bridge, snowlumaDesktop, overview, degraded, qqError, selfIdentity, socialV2, ownerQQ: ownerQQIn }) {
    const snowCfg = cfg.snowluma && typeof cfg.snowluma === 'object' ? cfg.snowluma : {};
    const bridgeRunning = bridge?.running === true;
    const ov = overview && typeof overview === 'object' ? overview : null;
    const loginOv = ov?.login && typeof ov.login === 'object' ? ov.login : {};
    const bridgeSnow = bridge?.snowluma && typeof bridge.snowluma === 'object' ? bridge.snowluma : {};
    const self = selfIdentity && typeof selfIdentity === 'object' ? selfIdentity : {};
    const ownerQQ = asString(ownerQQIn ?? cfg.admin?.qq ?? cfg.ownerQQ).trim();

    const selfUserId = asString(self.userId || loginOv.userId);
    const selfNickname = asString(self.nickname || loginOv.nickname);

    const login = {
      connected: bridgeRunning && (bridgeSnow.connected === true || loginOv.connected === true),
      online: bridgeRunning && (bridgeSnow.accountOnline === true || loginOv.accountOnline === true || loginOv.online === true),
      userId: selfUserId,
      nickname: selfNickname,
      snowlumaUrl: asString(snowCfg.httpUrl) || 'http://127.0.0.1:3000',
      webuiUrl: snowlumaDesktop.webuiUrl,
      owned: snowlumaDesktop.owned === true,
    };

    const account = {
      userId: selfUserId,
      nickname: selfNickname,
      updatedAt: self.updatedAt !== undefined && self.updatedAt !== null ? self.updatedAt : null,
    };

    const friendsList = [];
    const friendByUserId = new Map();
    for (const f of Array.isArray(ov?.friends) ? ov.friends : []) {
      if (!f || typeof f !== 'object') continue;
      const uid = asString(f.userId).trim();
      if (!uid) continue;
      const friend = { userId: uid, nickname: asString(f.nickname), remark: asString(f.remark) };
      friendsList.push(friend);
      if (!friendByUserId.has(uid)) friendByUserId.set(uid, friend);
    }

    // social-v2.json：{ conversations: { "group:123": { recentMessages:[], lastIncomingAt } } }
    const conversations = {};
    const convRaw = socialV2?.conversations;
    if (convRaw instanceof Map) {
      for (const [key, st] of convRaw) conversations[asString(key)] = st || {};
    } else if (convRaw && typeof convRaw === 'object') {
      for (const [key, st] of Object.entries(convRaw)) conversations[asString(key)] = st || {};
    }
    const convOf = (kind, id) => conversations[`${kind}:${id}`] || null;

    const overviewRoles = ov && ov.roles && typeof ov.roles === 'object' ? ov.roles : {};
    const ovGroups = Array.isArray(ov?.groups) ? ov.groups : [];
    const groups = [];
    const seenGroups = new Set();

    const addGroup = (meta, st, ovMessages) => {
      const gid = asString(meta.id).trim();
      if (!gid) return;
      const roleMap = {};
      const srcRoles = meta.roles && typeof meta.roles === 'object' ? meta.roles : (overviewRoles[gid] && typeof overviewRoles[gid] === 'object' ? overviewRoles[gid] : {});
      for (const [uid, r] of Object.entries(srcRoles)) {
        const nr = normalizeRole(r);
        if (nr) roleMap[asString(uid)] = nr;
      }
      const admins = Array.isArray(meta.admins) ? meta.admins : [];
      for (const a of admins) {
        if (!a || typeof a !== 'object') continue;
        const uid = asString(a.userId).trim();
        if (!uid) continue;
        const r = normalizeRole(a.role) || 'admin';
        if (!roleMap[uid] || (roleMap[uid] === 'member' && r !== 'member')) roleMap[uid] = r;
      }
      const rawList = pickRawList(st?.recentMessages, ovMessages);
      const mapped = [];
      for (const m of rawList.slice(-RECENT_MESSAGE_LIMIT)) {
        const mm = mapQqMessage(m, { roles: roleMap, ownerQQ, group: true });
        if (mm) mapped.push(mm);
      }
      let botRole = normalizeRole(meta.botRole);
      if (!botRole && selfUserId && roleMap[selfUserId]) botRole = roleMap[selfUserId];
      const botIsAdmin = meta.botIsAdmin === true || botRole === 'owner' || botRole === 'admin';
      groups.push({
        id: gid,
        name: asString(meta.name),
        memberCount: Math.max(0, Math.trunc(Number(meta.memberCount) || 0)),
        botRole,
        botIsAdmin,
        lastMessageAt: lastActivityOf(rawList, st, mapped, meta.lastMessageAt),
        recentMessages: mapped,
        admins: admins
          .filter((a) => a && typeof a === 'object' && asString(a.userId).trim())
          .map((a) => ({ userId: asString(a.userId), role: normalizeRole(a.role) || 'admin', name: asString(a.name) })),
      });
    };

    for (const g of ovGroups) {
      if (!g || typeof g !== 'object') continue;
      const gid = asString(g.id ?? g.groupId ?? g.group_id).trim();
      if (!gid || seenGroups.has(gid)) continue;
      seenGroups.add(gid);
      addGroup({ ...g, id: gid }, convOf('group', gid), g.recentMessages);
    }
    for (const [key, st] of Object.entries(conversations)) {
      const m = /^group:(\d+)$/.exec(key);
      if (!m || seenGroups.has(m[1])) continue;
      seenGroups.add(m[1]);
      addGroup({ id: m[1], name: '', memberCount: 0, botRole: null, botIsAdmin: false }, st, null);
    }

    const ovPrivates = Array.isArray(ov?.privates) ? ov.privates : [];
    const privates = [];
    const seenPrivates = new Set();
    const addPrivate = (meta, st) => {
      const pid = asString(meta.id).trim();
      if (!pid) return;
      const uid = asString(meta.userId ?? pid).trim() || pid;
      const friend = friendByUserId.get(uid) || friendByUserId.get(pid) || null;
      const rawList = pickRawList(st?.recentMessages, meta.recentMessages);
      const mapped = [];
      for (const m of rawList.slice(-RECENT_MESSAGE_LIMIT)) {
        const mm = mapQqMessage(m, { roles: {}, ownerQQ, group: false });
        if (mm) mapped.push(mm);
      }
      let name = asString(meta.name).trim();
      if (!name && friend) name = friendName(friend);
      if (!name) {
        for (let i = mapped.length - 1; i >= 0; i -= 1) {
          if (!mapped[i].isSelf && mapped[i].sender) { name = mapped[i].sender; break; }
        }
      }
      privates.push({
        id: pid,
        userId: uid,
        name: name || uid,
        lastMessageAt: lastActivityOf(rawList, st, mapped, meta.lastMessageAt),
        recentMessages: mapped,
      });
    };
    for (const p of ovPrivates) {
      if (!p || typeof p !== 'object') continue;
      const pid = asString(p.id ?? p.userId).trim();
      if (!pid || seenPrivates.has(pid)) continue;
      seenPrivates.add(pid);
      addPrivate({ ...p, id: pid }, convOf('private', pid));
    }
    for (const [key, st] of Object.entries(conversations)) {
      const m = /^private:(\d+)$/.exec(key);
      if (!m || seenPrivates.has(m[1])) continue;
      seenPrivates.add(m[1]);
      addPrivate({ id: m[1], userId: m[1], name: '' }, st);
    }
    privates.sort((a, b) => (Number(b.lastMessageAt) || 0) - (Number(a.lastMessageAt) || 0));

    return {
      available: Boolean(ov),
      degraded: degraded === true,
      ...(qqError ? { error: qqError } : {}),
      login,
      bridge: {
        running: bridgeRunning,
        port: positivePort(bridge?.port, positivePort(cfg.consolePort, 3100)),
        dshReady: bridge?.dshReady === true,
        root: asString(bridge?.root),
        snowluma: {
          connected: bridgeSnow.connected === true,
          accountOnline: bridgeSnow.accountOnline === true,
        },
      },
      account,
      groups,
      privates,
    };
  }

  async function buildQq({ cfg, bridge, snowlumaDesktop, selfIdentity, socialV2, ownerQQ }) {
    const cache = readJson(path.join(stateDir, QQ_OVERVIEW_FILE), null);
    const cachedOverview = cache && typeof cache === 'object' ? cache : null;
    const bridgeRunning = bridge?.running === true;
    let degraded = true;
    let overview = cachedOverview;
    let qqError = null;

    if (!bridgeRunning) {
      qqError = {
        code: 'qq.bridge.not-running',
        error: 'QQ 桥接没有运行，只能用缓存数据',
        hint: '点「启动 QQ 桥接」；没运行过就看不到最新 QQ 数据',
      };
    } else {
      let res = null;
      let thrown = null;
      try { res = await callBridge('/api/dashboard/qq', { timeoutMs: 8000 }); } catch (error) { thrown = error; }
      const data = res && typeof res === 'object' ? res.data : null;
      if (!thrown && res?.ok && data && data.ok === true && data.degraded !== true) {
        degraded = false;
        overview = data;
        qqError = null;
      } else if (!thrown && res?.ok && data && data.ok === true && data.degraded === true) {
        degraded = true;
        qqError = data.error && typeof data.error === 'object'
          ? { code: asString(data.error.code) || 'qq.overview.degraded', error: asString(data.error.error || data.error), hint: asString(data.error.hint) }
          : { code: 'qq.overview.degraded', error: 'QQ 在线状态不可用（桥接返回降级）', hint: '看桥接控制台 /api/dashboard/qq 的错误与 SnowLuma 连接状态' };
        if (data.cached && typeof data.cached === 'object') overview = data.cached;
      } else if (data && data.ok === true && data.cached && typeof data.cached === 'object') {
        degraded = true;
        overview = data.cached;
        qqError = data.error && typeof data.error === 'object'
          ? { code: asString(data.error.code) || 'qq.overview.degraded', error: asString(data.error.error), hint: asString(data.error.hint) }
          : { code: 'qq.overview.degraded', error: 'QQ 概览接口降级', hint: '看桥接控制台日志' };
      } else {
        degraded = true;
        qqError = {
          code: 'qq.overview.unavailable',
          error: `读取 QQ 概览失败：${asString(thrown?.message) || asString(res?.error) || asString(data?.error) || '桥接 /api/dashboard/qq 不可用'}`,
          hint: '已退回本地缓存；确认桥接控制台可访问、consoleToken 一致后重试',
        };
      }
    }

    return buildQqSection({ cfg, bridge, snowlumaDesktop, overview, degraded, qqError, selfIdentity, socialV2, ownerQQ });
  }

  async function buildDashboard() {
    const time = now();
    const cfg = safeUnifiedConfig();
    const hostUrl = asString(typeof currentDshUrl === 'function' ? currentDshUrl() : currentDshUrl).trim();

    let bridge = null;
    try { bridge = await bridgeStatus(); } catch (error) { bridge = { ok: false, running: false, error: errMessage(error) }; }
    if (!bridge || typeof bridge !== 'object') bridge = { ok: false, running: false };

    const snowRaw = readJson(path.join(stateDir, SNOWLUMA_DESKTOP_FILE), null);
    const snowlumaDesktop = buildSnowlumaDesktopView(snowRaw, '');

    const core = buildCore(cfg, bridge, snowlumaDesktop, hostUrl);
    const modules = await buildModules();

    const selfIdentity = readJson(path.join(stateDir, SELF_IDENTITY_FILE), null);
    const socialV2 = readJson(path.join(stateDir, SOCIAL_V2_FILE), null);
    // ownerQQ 的真实来源是 QQ 自己的 config.json（桥接读取的那份）；unified 的 admin.qq 作为兜底。
    let qqOwnerConfig = null;
    try {
      const readQq = deps.readQqConfig;
      const loaded = typeof readQq === 'function' ? readQq() : null;
      qqOwnerConfig = loaded && typeof loaded.config === 'object' ? loaded.config : null;
    } catch { qqOwnerConfig = null; }
    const ownerQQ = asString(qqOwnerConfig?.ownerQQ ?? cfg.admin?.qq ?? cfg.ownerQQ).trim();
    const qq = await buildQq({ cfg, bridge, snowlumaDesktop, selfIdentity, socialV2, ownerQQ });

    const noticeState = readNoticeFiles(readJson, stateDir);
    const notices = activeNotices(noticeState, time).slice(-NOTICE_LIMIT);

    return { ok: true, time, core, modules, qq, notices };
  }

  async function handleDashboard(req, res) {
    if (req.method !== 'GET') {
      json(res, 405, fail('dashboard.method', '只支持 GET', '用 GET /dsh-surfcore/api/dashboard 读取仪表盘数据'));
      return;
    }
    try {
      const data = await buildDashboard();
      json(res, 200, data);
    } catch (error) {
      json(res, 500, fail('dashboard.build.failed', `仪表盘数据生成失败：${errMessage(error)}`, '看插件日志里 dashboard 服务的报错；确认 state 目录可读'));
    }
  }

  async function handleNoticesAck(req, res) {
    if (req.method !== 'POST') {
      json(res, 405, fail('dashboard.ack.method', '只支持 POST', '用 POST /dsh-surfcore/api/dashboard/notices/ack，body 传 { "ids": [...] } 或 { "all": true }'));
      return;
    }
    let body = null;
    try {
      const raw = await readBody(req);
      if (raw && typeof raw === 'object') body = raw;
      else body = JSON.parse(asString(raw) || '{}');
    } catch {
      json(res, 400, fail('dashboard.ack.invalid_json', '请求体不是合法的 JSON', '发送 JSON：{ "ids": ["通知 id"] } 或 { "all": true }'));
      return;
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      json(res, 400, fail('dashboard.ack.invalid_body', '请求体必须是 JSON 对象', '发送 JSON：{ "ids": ["通知 id"] } 或 { "all": true }'));
      return;
    }
    const all = body.all === true;
    const ids = Array.isArray(body.ids)
      ? [...new Set(body.ids.filter((x) => x !== null && x !== undefined && String(x) !== '').map((x) => String(x)))]
      : [];
    if (!all && ids.length === 0) {
      json(res, 400, fail('dashboard.ack.empty', '没有可确认的通知 id', '传 { "ids": [...] }（至少一个）或 { "all": true } 确认全部未确认通知'));
      return;
    }
    try {
      const ts = now();
      const state = readNoticeFiles(readJson, stateDir);
      const active = activeNotices(state, ts);
      const nextIds = new Set(state.ackIds);
      let acked = 0;
      let until = state.until;
      if (all) {
        for (const n of active) nextIds.add(n.id);
        acked = active.length;
        until = ts;
      } else {
        const want = new Set(ids);
        for (const n of active) if (want.has(n.id)) acked += 1;
        for (const id of ids) nextIds.add(id);
      }
      const ack = { ids: [...nextIds], until, updatedAt: ts };
      writeJsonAtomic(path.join(stateDir, NOTICES_ACK_FILE), ack);
      json(res, 200, { ok: true, acked });
    } catch (error) {
      json(res, 500, fail('dashboard.ack.write_failed', `保存通知确认状态失败：${errMessage(error)}`, '检查 state 目录是否可写（磁盘空间/权限），然后重试'));
    }
  }

  return { handleDashboard, handleNoticesAck, buildDashboard };
}

export const __test__ = { NOTICE_TTL_MS, NOTICE_LIMIT, RECENT_MESSAGE_LIMIT, DEFAULT_MCP_SERVERS, activeNotices, normalizeNotice, buildSnowlumaDesktopView, normalizeMcpServers };
