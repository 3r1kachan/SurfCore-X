// QQ 运行时 —— LuckyLilliaBot（LLBot）外部 OneBot 11 后端的配置解析、发现与只读探测。
//
// 定位（Phase 1）：
//   - LLBot 是用户自行安装并启动的第三方后端；SurfCore-X 不打包、不下载、不自动启动它。
//   - 协议复用 ExternalOneBotBackend（HTTP 动作 + 正向 WS 事件），本文件只做：
//       discoverLLBot()       显式配置 > 环境变量 > 常见目录 / LLBot 插件配置（instances/<实例>/plugins.json）
//       publicLLBotView()     脱敏后的对外视图（绝不带 token，只给 tokenConfigured）
//       testLLBotConnection() 只读探测（get_login_info / get_status / get_version_info），不落盘、不写动作
//   - 任何 notes / error / hint 都经过 redactSecrets()，token 不会出现在日志、返回值或错误信息里。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  normalizeConnectHost, normalizeHttpUrl, normalizeWsUrl, oneBotRequest
} from './transport.js';
import { QQ_RUNTIME_CODES as C } from './adapter.js';

export const LLBOT_BACKEND_ID = 'llbot';
export const LLBOT_BACKEND_ALIASES = Object.freeze(['llbot', 'lucky-lillia']);

/** 只读探测默认超时（单次 action，约 5s）。 */
export const LLBOT_TEST_TIMEOUT_MS = 5000;

/**
 * LLBot 后端的显式能力声明。
 *
 * 依据：docs/reviews/oss-qq-engine-parity-matrix.md §2.1/§2.2/§2.4 中「LLBot 9.x → 插件 L」
 * 有同用途动作级证据的项（共 37 个）；Phase 1 只读审计 §5.1 的完整生产清单与之一致。
 * `supportedActions` 是排他白名单（不是增量）：一旦提供，assumeCore/assumeCommon 不再生效。
 * 刻意不声明：send_msg（直通名未证）、can_send_image / can_send_record（自写按已核能力报）、
 * fetch_ptt_text / fetch_custom_face_detail / fetch_face_entity / get_mini_app_ark（证据不足）。
 * 明确不支持的动作进 LLBOT_DISABLED_ACTIONS（allowUnknown 也越不过）。
 */
export const LLBOT_SUPPORTED_ACTIONS = Object.freeze([
  // 只读：登录态 / 状态 / 版本
  'get_login_info',
  'get_status',
  'get_version_info',
  // 只读：好友 / 群 / 成员 / 陌生人
  'get_friend_list',
  'get_group_list',
  'get_group_info',
  'get_group_member_info',
  'get_group_member_list',
  'get_stranger_info',
  // 只读：消息 / 转发 / 图片 / 历史
  'get_msg',
  'get_forward_msg',
  'get_image',
  'get_group_msg_history',
  'get_friend_msg_history',
  'get_group_system_msg',
  // 发送 / 互动
  'send_private_msg',
  'send_group_msg',
  'send_like',
  'send_poke',
  'group_poke',
  'friend_poke',
  // 群管理
  'set_group_ban',
  'set_group_kick',
  'set_group_card',
  'set_group_leave',
  'set_group_whole_ban',
  'set_group_admin',
  // 请求处理
  'set_friend_add_request',
  'set_group_add_request',
  // 好友 / 资料 / 文件
  'delete_friend',
  'upload_group_file',
  'upload_private_file',
  'set_qq_profile',
  'get_profile_like',
  'set_friend_remark',
  // 其它
  'get_record',
  'delete_msg'
]);

/**
 * LLBot 明确不支持 / 绝不允许自动尝试的动作：QZone×6（无证据，需另立 Web provider）
 * 与 QQ 云端收藏表情写入（add_custom_face / modify_custom_face，LLBot 无此接口）。
 * 写进 disabledActions → 能力状态为 unsupported，即使调用方传 allowUnknown 也被拒绝。
 */
export const LLBOT_DISABLED_ACTIONS = Object.freeze([
  'add_custom_face',
  'modify_custom_face',
  'get_qzone_msg_list',
  'get_qzone_msg_detail',
  'send_qzone_msg',
  'delete_qzone_msg',
  'like_qzone',
  'comment_qzone'
]);

/** 结构化错误码（testLLBotConnection 与 API 共用）。 */
export const LLBOT_ERROR_CODES = Object.freeze({
  CONFIG_NOT_FOUND: 'LLBOT_CONFIG_NOT_FOUND',
  HTTP_URL_MISSING: 'LLBOT_HTTP_URL_MISSING',
  CONNECT_FAILED: 'LLBOT_CONNECT_FAILED',
  TIMEOUT: 'LLBOT_TIMEOUT',
  AUTH_REQUIRED: 'LLBOT_AUTH_REQUIRED',
  BAD_RESPONSE: 'LLBOT_BAD_RESPONSE'
});

/** qq.llbot 可持久化字段（与插件 API 的可编辑字段一致）。 */
export const LLBOT_CONFIG_FIELDS = Object.freeze([
  'installDir', 'dataDir', 'httpUrl', 'wsUrl',
  'accessToken', 'httpToken', 'wsToken',
  'instance', 'uin', 'allowLaunch', 'launcherPath'
]);

export const LLBOT_TOKEN_FIELDS = Object.freeze(['accessToken', 'httpToken', 'wsToken']);

const ONEBOT_PLUGIN_SUFFIX = 'plugin-onebot11';
const HTTP_PROTOCOLS = new Set(['http:', 'https:']);
const WS_PROTOCOLS = new Set(['ws:', 'wss:']);

const text = (value) => (value === undefined || value === null ? '' : String(value).trim());

/** token 原样保留（只去掉纯空白）；非字符串/数字视为未设置。 */
function tokenValue(value) {
  if (typeof value === 'string') return value.trim() ? value : '';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/** 取 env 变量（真实 process.env 在 Windows 大小写不敏感；注入的普通对象则逐个尝试）。 */
function envPick(env, ...names) {
  if (!env || typeof env !== 'object') return '';
  for (const name of names) {
    const v = env[name];
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

function isDir(p) {
  if (!p) return false;
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function readJsonSafe(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    return { ok: true, value: JSON.parse(raw.replace(/^\uFEFF/, '')) };
  } catch (err) {
    return { ok: false, missing: Boolean(err && err.code === 'ENOENT'), error: String(err && (err.code || err.name) || 'ERROR') };
  }
}

/**
 * 把文本里的已知 token 与 `token=...` 形态抹掉。导出给插件 API 与测试使用。
 */
export function redactSecrets(input, secrets = []) {
  let out = String(input ?? '');
  const list = [...new Set((Array.isArray(secrets) ? secrets : [secrets])
    .filter((s) => typeof s === 'string' && s.length > 0))].sort((a, b) => b.length - a.length);
  for (const secret of list) out = out.split(secret).join('***');
  out = out.replace(/(access_token|accessToken|httpToken|wsToken|token)=([^&\s"'<>]+)/gi, '$1=***');
  return out;
}

function collectSecrets(resolved, rawConfig, env) {
  const list = [];
  for (const v of [resolved?.httpToken, resolved?.wsToken, rawConfig?.accessToken, rawConfig?.httpToken, rawConfig?.wsToken]) {
    if (typeof v === 'string' && v) list.push(v);
  }
  for (const name of ['LLBOT_ACCESS_TOKEN', 'LLBOT_HTTP_TOKEN', 'LLBOT_WS_TOKEN']) {
    const v = tokenValue(envPick(env, name));
    if (v) list.push(v);
  }
  return [...new Set(list)];
}

/** 规整 URL，并把 0.0.0.0 / :: 这类监听地址换成可连接的回环地址。 */
function toConnectableUrl(raw, kind) {
  const s = text(raw);
  if (!s) return '';
  const norm = kind === 'ws' ? normalizeWsUrl(s) : normalizeHttpUrl(s);
  if (!norm) return '';
  try {
    const u = new URL(norm);
    if (kind === 'ws' ? !WS_PROTOCOLS.has(u.protocol) : !HTTP_PROTOCOLS.has(u.protocol)) return '';
    if (u.hostname === '0.0.0.0') u.hostname = '127.0.0.1';
    else if (u.hostname === '[::]' || u.hostname === '::') u.hostname = '[::1]';
    const p = u.pathname.replace(/\/+$/, '');
    return `${u.protocol}//${u.host}${p}`;
  } catch {
    return '';
  }
}

function endpointFromConn(conn, kind) {
  const url = toConnectableUrl(conn.url ?? conn.baseUrl ?? '', kind);
  if (url) return url;
  const rawPort = Number(conn.port);
  if (!Number.isInteger(rawPort) || rawPort <= 0 || rawPort > 65535) return '';
  const host = normalizeConnectHost(conn.host ?? conn.hostname ?? '127.0.0.1');
  return `${kind === 'ws' ? 'ws' : 'http'}://${host}:${rawPort}`;
}

function findUinIn(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 3) return '';
  const keys = ['uin', 'qq', 'qqNumber', 'qq_number', 'user_id', 'userId', 'selfId', 'self_id', 'account'];
  for (const key of keys) {
    const v = value[key];
    if ((typeof v === 'string' || typeof v === 'number') && /^\d{4,20}$/.test(String(v).trim())) return String(v).trim();
  }
  for (const v of Object.values(value)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const got = findUinIn(v, depth + 1);
      if (got) return got;
    }
  }
  return '';
}

/** 扫描 `<dataDir>/instances/*`、`<dataDir>/data/instances/*`（以及 dataDir 本身就是 instances 目录）。 */
function listInstanceDirs(dataDir) {
  const set = new Set();
  const addInstancesRoot = (instancesDir) => {
    if (!isDir(instancesDir)) return;
    let entries = [];
    try { entries = fs.readdirSync(instancesDir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (ent && ent.isDirectory()) set.add(path.join(instancesDir, ent.name));
    }
  };
  if (!dataDir) return [];
  if (path.basename(dataDir).toLowerCase() === 'instances') addInstancesRoot(dataDir);
  addInstancesRoot(path.join(dataDir, 'instances'));
  addInstancesRoot(path.join(dataDir, 'data', 'instances'));
  return [...set];
}

/**
 * 读取一个 LLBot 实例目录，提取 OneBot 11 插件连接配置与 WebUI 地址。
 * 返回候选对象（找不到 plugin-onebot11 时返回 null）；不抛出、不记录 token。
 */
function analyzeInstance(instanceDir, addNote) {
  const name = path.basename(instanceDir);
  const pluginsFile = path.join(instanceDir, 'plugins.json');
  const settingsFile = path.join(instanceDir, 'settings.json');
  const pj = readJsonSafe(pluginsFile);
  if (!pj.ok) {
    if (!pj.missing) addNote(`实例「${name}」的 plugins.json 无法解析（${pj.error}），已跳过该实例。`);
    return null;
  }
  const entries = Array.isArray(pj.value?.entries) ? pj.value.entries : null;
  if (!entries) {
    addNote(`实例「${name}」的 plugins.json 结构无法识别（缺少 entries 数组），已跳过该实例。`);
    return null;
  }
  const onebotEntries = entries.filter((entry) => entry && typeof entry === 'object'
    && typeof entry.name === 'string'
    && entry.name.trim().toLowerCase().replace(/\\/g, '/').endsWith(ONEBOT_PLUGIN_SUFFIX));
  if (onebotEntries.length === 0) return null;

  const enabledEntries = onebotEntries.filter((entry) => entry.disabled !== true && entry.enabled !== false);
  const httpList = [];
  const wsList = [];
  const ignoredTypes = new Set();
  for (const entry of enabledEntries) {
    const config = entry.config && typeof entry.config === 'object' && !Array.isArray(entry.config) ? entry.config : {};
    let connect = config.connect;
    if (connect && !Array.isArray(connect) && typeof connect === 'object') connect = Object.values(connect);
    if (!Array.isArray(connect)) continue;
    for (const raw of connect) {
      if (!raw || typeof raw !== 'object') continue;
      const type = text(raw.type).toLowerCase();
      if (!type) continue;
      if (raw.enable === false || raw.disabled === true) continue;
      if (type === 'http' || type === 'ws') {
        const url = endpointFromConn(raw, type);
        const token = tokenValue(raw.token ?? raw.accessToken ?? raw.access_token);
        if (url) {
          (type === 'http' ? httpList : wsList).push({ url, token });
        } else {
          addNote(`实例「${name}」有一条启用的 ${type.toUpperCase()} 连接缺少可用的 host/port，已忽略。`);
        }
      } else if (type === 'ws-reverse' || type === 'http-post') {
        ignoredTypes.add(type);
      }
    }
  }

  let webuiUrl = '';
  let uin = '';
  const sj = readJsonSafe(settingsFile);
  if (sj.ok && sj.value && typeof sj.value === 'object') {
    uin = findUinIn(sj.value);
    const webui = sj.value.webui;
    if (webui && typeof webui === 'object' && webui.enable !== false) {
      webuiUrl = toConnectableUrl(webui.url ?? '', 'http');
      if (!webuiUrl) {
        const port = Number(webui.port);
        if (Number.isInteger(port) && port > 0 && port <= 65535) webuiUrl = `http://${normalizeConnectHost(webui.host)}:${port}`;
      }
    }
  }
  if (!uin) {
    const dataRoot = path.dirname(path.dirname(instanceDir));
    for (const file of [
      path.join(dataRoot, 'state', 'instances', `${name}.json`),
      path.join(dataRoot, 'data', 'state', 'instances', `${name}.json`)
    ]) {
      const r = readJsonSafe(file);
      if (r.ok) {
        const got = findUinIn(r.value);
        if (got) { uin = got; break; }
      }
    }
  }
  const mtimeOf = (file) => { try { return fs.statSync(file).mtimeMs || 0; } catch { return 0; } };
  const mtimeMs = Math.max(mtimeOf(pluginsFile), mtimeOf(settingsFile), mtimeOf(instanceDir));

  return {
    instance: name,
    dir: instanceDir,
    pluginsFile,
    mtimeMs,
    uin,
    webuiUrl,
    enabled: enabledEntries.length > 0,
    http: httpList[0] ?? null,
    ws: wsList[0] ?? null,
    httpCount: httpList.length,
    wsCount: wsList.length,
    ignoredTypes: [...ignoredTypes]
  };
}

function defaultPlatformDirs(env, platform, home) {
  const dataDirs = [];
  const installDirs = [];
  if (platform === 'win32') {
    const appData = envPick(env, 'APPDATA') || path.join(home, 'AppData', 'Roaming');
    const localAppData = envPick(env, 'LOCALAPPDATA') || path.join(home, 'AppData', 'Local');
    dataDirs.push(path.join(appData, 'LuckyLilliaBot'), path.join(localAppData, 'LuckyLilliaBot'));
    installDirs.push(path.join(localAppData, 'Programs', 'LuckyLilliaBot'));
    for (const pf of [envPick(env, 'ProgramFiles', 'PROGRAMFILES', 'programFiles'), envPick(env, 'ProgramFiles(x86)', 'PROGRAMFILES(X86)', 'programFiles(x86)')]) {
      if (pf) installDirs.push(path.join(pf, 'LuckyLilliaBot'));
    }
    installDirs.push(path.join(appData, 'LuckyLilliaBot'));
  } else if (platform === 'darwin') {
    dataDirs.push(path.join(home, 'Library', 'Application Support', 'LuckyLilliaBot'));
    installDirs.push(path.join(home, 'Applications', 'LuckyLilliaBot.app'));
  } else {
    const xdgConfig = envPick(env, 'XDG_CONFIG_HOME') || path.join(home, '.config');
    const xdgData = envPick(env, 'XDG_DATA_HOME') || path.join(home, '.local', 'share');
    dataDirs.push(path.join(xdgConfig, 'LuckyLilliaBot'), path.join(xdgData, 'LuckyLilliaBot'), path.join(home, '.LuckyLilliaBot'));
    installDirs.push(path.join(home, 'LuckyLilliaBot'));
  }
  return { dataDirs, installDirs };
}

/**
 * 解析 LLBot 后端的有效配置（含内部 token 字段——对外必须走 publicLLBotView / 选择性取字段）。
 *
 * 优先级：qq.llbot 显式字段 > 环境变量（LLBOT_DATA_DIR / LLBOT_HOME / LLBOT_INSTALL_DIR /
 * LLBOT_HTTP_URL / LLBOT_WS_URL / LLBOT_ACCESS_TOKEN / LLBOT_HTTP_TOKEN / LLBOT_WS_TOKEN /
 * LLBOT_INSTANCE / LLBOT_UIN）> LLBot 插件配置（dataDir 下 instances/<实例>/plugins.json）。
 *
 * 返回对象含 httpToken / wsToken（内部用，绝不直接写日志或响应）；对外字段见 publicLLBotView。
 */
export function discoverLLBot(options = {}) {
  const env = options.env && typeof options.env === 'object' ? options.env : process.env;
  const platform = options.platform || process.platform;
  const home = options.homeDir || os.homedir();
  const rawConfig = options.config && typeof options.config === 'object' ? options.config : {};
  const cfg = {};
  for (const key of LLBOT_CONFIG_FIELDS) cfg[key] = rawConfig[key];

  const notes = [];
  const addNote = (message) => {
    const m = text(message);
    if (m && !notes.includes(m)) notes.push(m);
  };

  /* ---------- 安装目录 / 数据目录 ---------- */
  const { dataDirs: defaultDataDirs, installDirs: defaultInstallDirs } = defaultPlatformDirs(env, platform, home);

  let installDir = text(cfg.installDir);
  let installSource = installDir ? 'explicit' : 'none';
  if (!installDir) {
    const envInstall = envPick(env, 'LLBOT_INSTALL_DIR');
    if (envInstall) { installDir = envInstall; installSource = 'env'; } else {
      const found = defaultInstallDirs.find(isDir);
      if (found) { installDir = found; installSource = 'default'; }
    }
  }
  const installed = isDir(installDir);
  if (installSource === 'explicit' && !installed) {
    addNote(`qq.llbot.installDir 指向的目录不存在：${installDir}（仅影响 installed 标记，不影响手动填写的端点）。`);
  }

  let dataDir = text(cfg.dataDir);
  let dataSource = dataDir ? 'explicit' : 'none';
  if (!dataDir) {
    const envData = envPick(env, 'LLBOT_DATA_DIR') || envPick(env, 'LLBOT_HOME');
    if (envData) { dataDir = envData; dataSource = 'env'; } else {
      const found = defaultDataDirs.find((d) => isDir(d) || isDir(path.join(d, 'data')) || isDir(path.join(d, 'instances')));
      if (found) { dataDir = found; dataSource = 'default'; }
    }
  }
  if (dataDir && !isDir(dataDir)) {
    addNote(`qq.llbot.dataDir 指向的目录不存在：${dataDir}；请确认 LLBot 已安装并至少启动过一次，或手动填写正确的数据目录。`);
  }

  /* ---------- 扫描实例 ---------- */
  const instanceDirs = dataDir ? listInstanceDirs(dataDir) : [];
  let candidates = [];
  for (const dir of instanceDirs) {
    const c = analyzeInstance(dir, addNote);
    if (c) candidates.push(c);
  }
  candidates.sort((a, b) => (b.mtimeMs - a.mtimeMs) || a.instance.localeCompare(b.instance));

  if (!dataDir) {
    addNote(`未找到 LLBot 数据目录（常见位置：${defaultDataDirs[0] || '未知'}）：可手动填写 qq.llbot.dataDir，或先自行安装并启动 LLBot。`);
  } else if (isDir(dataDir) && instanceDirs.length === 0) {
    addNote(`数据目录 ${dataDir} 下没有 LLBot 实例（instances/<实例>/plugins.json）：请先启动一次 LLBot，或确认 dataDir 指向正确。`);
  } else if (instanceDirs.length > 0 && candidates.length === 0) {
    addNote(`在 ${dataDir} 下没有找到任何启用的 OneBot 11 插件配置（plugin-onebot11）：请在 LLBot WebUI 的插件页启用 OneBot 11 后重试。`);
  }

  /* ---------- 按 instance / uin 过滤 ---------- */
  const wantInstance = text(cfg.instance) || envPick(env, 'LLBOT_INSTANCE');
  const wantUin = text(cfg.uin) || envPick(env, 'LLBOT_UIN');
  let pool = candidates;
  if (wantInstance) {
    const hit = candidates.filter((c) => c.instance === wantInstance);
    if (hit.length > 0) pool = hit;
    else if (candidates.length > 0) addNote(`未找到指定实例「${wantInstance}」，已改用自动选择。`);
  }
  if (wantUin) {
    const hit = pool.filter((c) => c.uin === wantUin);
    if (hit.length > 0) pool = hit;
    else if (pool.length > 0) addNote(`指定的 uin「${wantUin}」没有对应到任何 LLBot 实例，已改用自动选择。`);
  }
  const httpPool = pool.filter((c) => c.http);
  const selected = httpPool[0] ?? pool[0] ?? null;

  if (candidates.length > 1) {
    const names = candidates.slice(0, 5).map((c) => c.instance).join('、') + (candidates.length > 5 ? ' 等' : '');
    addNote(`发现 ${candidates.length} 个 LLBot 实例（${names}）：已${wantInstance ? '按 qq.llbot.instance ' : '按最近修改'}选择「${selected?.instance ?? ''}」；可在 qq.llbot.instance / uin 中指定其它实例。`);
  }
  if (selected) {
    if (!selected.enabled) {
      addNote(`实例「${selected.instance}」的 OneBot 11 插件已被禁用：请在 LLBot WebUI 中启用它。`);
    } else if (!selected.http) {
      addNote(`实例「${selected.instance}」的 OneBot 11 插件没有启用 HTTP 服务（${selected.ws ? '仅启用了 WS 事件' : 'connect 中没有启用的 HTTP 连接'}）：请在 LLBot WebUI → 插件 → OneBot 11 里启用 HTTP 服务并保存。`);
    } else {
      if (selected.httpCount > 1) addNote(`实例「${selected.instance}」启用了 ${selected.httpCount} 个 HTTP 连接：已使用第一个（${selected.http.url}）。`);
      if (selected.wsCount === 0) addNote(`实例「${selected.instance}」没有启用正向 WS 事件（wsUrl）：能发送动作，但收不到消息事件；如需事件请在 OneBot 11 插件里启用 WS 服务。`);
      else if (selected.wsCount > 1) addNote(`实例「${selected.instance}」启用了 ${selected.wsCount} 个 WS 连接：已使用第一个（${selected.ws.url}）。`);
    }
    const ignored = (selected.ignoredTypes || []).filter((t) => t !== 'http-post');
    if (ignored.length > 0) {
      addNote(`实例「${selected.instance}」启用了 ${ignored.join('/')} 连接：Phase 1 只使用 HTTP 动作 + 正向 WS 事件，未使用该连接；如需事件请在 OneBot 11 插件里启用正向 WS（ws）。`);
    }
  }

  /* ---------- HTTP / WS 地址：显式 > 环境变量 > 发现的插件配置 ---------- */
  const explainNoHttp = () => {
    const hasGuidance = notes.some((n) => n.includes('httpUrl') || n.includes('HTTP 服务') || n.includes('HTTP 动作') || n.includes('数据目录') || n.includes('LLBot 实例'));
    if (!hasGuidance) addNote('尚未解析到 LLBot 的 OneBot HTTP 地址（httpUrl）：请在 LLBot WebUI → 插件 → OneBot 11 中启用 HTTP 服务后保存，或手动填写 qq.llbot.httpUrl。');
  };

  let httpUrl = '';
  let httpOrigin = 'none';
  const explicitHttpRaw = text(cfg.httpUrl);
  let invalidHttpUrl = false;
  if (explicitHttpRaw) {
    const n = normalizeHttpUrl(explicitHttpRaw);
    if (n) { httpUrl = n; httpOrigin = 'explicit'; } else {
      invalidHttpUrl = true;
      addNote('qq.llbot.httpUrl 不是合法的 http(s) 地址，已忽略；请填写形如 http://127.0.0.1:3000 的 OneBot HTTP 动作地址。');
    }
  }
  if (!httpUrl) {
    const envHttpRaw = envPick(env, 'LLBOT_HTTP_URL');
    if (envHttpRaw) {
      const n = normalizeHttpUrl(envHttpRaw);
      if (n) { httpUrl = n; httpOrigin = 'env'; } else addNote('环境变量 LLBOT_HTTP_URL 不是合法的 http(s) 地址，已忽略。');
    }
  }
  if (!httpUrl && selected?.http?.url) { httpUrl = selected.http.url; httpOrigin = 'llbot-config'; }
  if (!httpUrl) explainNoHttp();

  let wsUrl = '';
  let wsOrigin = 'none';
  const explicitWsRaw = text(cfg.wsUrl);
  if (explicitWsRaw) {
    const n = normalizeWsUrl(explicitWsRaw);
    if (n) { wsUrl = n; wsOrigin = 'explicit'; } else addNote('qq.llbot.wsUrl 不是合法的 ws(s) 地址，已忽略；请填写形如 ws://127.0.0.1:3001 的地址。');
  }
  if (!wsUrl) {
    const envWsRaw = envPick(env, 'LLBOT_WS_URL');
    if (envWsRaw) {
      const n = normalizeWsUrl(envWsRaw);
      if (n) { wsUrl = n; wsOrigin = 'env'; } else addNote('环境变量 LLBOT_WS_URL 不是合法的 ws(s) 地址，已忽略。');
    }
  }
  if (!wsUrl && selected?.ws?.url) { wsUrl = selected.ws.url; wsOrigin = 'llbot-config'; }

  /* ---------- token：httpToken/wsToken 优先，其次共享 accessToken；显式 > 环境变量 > 发现 ---------- */
  const explicitShared = tokenValue(cfg.accessToken);
  let httpToken = '';
  let httpTokenOrigin = 'none';
  const explicitHttpToken = tokenValue(cfg.httpToken);
  if (explicitHttpToken) { httpToken = explicitHttpToken; httpTokenOrigin = 'explicit'; } else if (explicitShared) { httpToken = explicitShared; httpTokenOrigin = 'explicit'; } else {
    const t = tokenValue(envPick(env, 'LLBOT_HTTP_TOKEN')) || tokenValue(envPick(env, 'LLBOT_ACCESS_TOKEN'));
    if (t) { httpToken = t; httpTokenOrigin = 'env'; } else if (selected?.http?.token) { httpToken = selected.http.token; httpTokenOrigin = 'llbot-config'; }
  }

  let wsToken = '';
  let wsTokenOrigin = 'none';
  const explicitWsToken = tokenValue(cfg.wsToken);
  if (explicitWsToken) { wsToken = explicitWsToken; wsTokenOrigin = 'explicit'; } else if (explicitShared) { wsToken = explicitShared; wsTokenOrigin = 'explicit'; } else {
    const t = tokenValue(envPick(env, 'LLBOT_WS_TOKEN')) || tokenValue(envPick(env, 'LLBOT_ACCESS_TOKEN'));
    if (t) { wsToken = t; wsTokenOrigin = 'env'; } else if (selected?.ws?.token) { wsToken = selected.ws.token; wsTokenOrigin = 'llbot-config'; }
  }

  const instance = wantInstance || selected?.instance || '';
  const uin = wantUin || selected?.uin || '';
  const sources = {
    installDir: installSource,
    dataDir: dataSource,
    httpUrl: httpOrigin,
    wsUrl: wsOrigin,
    httpToken: httpTokenOrigin,
    wsToken: wsTokenOrigin,
    instance: text(cfg.instance) ? 'explicit' : (envPick(env, 'LLBOT_INSTANCE') ? 'env' : (selected ? 'llbot-config' : 'none')),
    uin: text(cfg.uin) ? 'explicit' : (envPick(env, 'LLBOT_UIN') ? 'env' : (selected?.uin ? 'llbot-config' : 'none'))
  };
  const fromConfig = ['httpUrl', 'wsUrl', 'httpToken', 'wsToken'].some((k) => sources[k] === 'llbot-config');
  const fromEnv = ['httpUrl', 'wsUrl', 'httpToken', 'wsToken'].some((k) => sources[k] === 'env');
  const discovered = fromConfig || fromEnv;
  const discoveredFrom = fromConfig ? 'llbot-config' : (fromEnv ? 'env' : 'none');

  if (cfg.allowLaunch === true) {
    addNote('Phase 1 不会自动启动 LLBot：allowLaunch=true 已被忽略，请手动启动 LLBot。');
  }
  if (!installDir) {
    addNote('未检测到 LLBot 安装目录（qq.llbot.installDir）：只影响 installed 标记，不影响已配置的端点。');
  }

  const secrets = collectSecrets({ httpToken, wsToken }, cfg, env);
  const safeNotes = notes.map((n) => redactSecrets(n, secrets));

  return {
    installDir,
    dataDir,
    httpUrl,
    wsUrl,
    httpToken,
    wsToken,
    instance,
    uin,
    allowLaunch: false,
    launcherPath: text(cfg.launcherPath),
    tokenConfigured: Boolean(httpToken || wsToken),
    discovered,
    discoveredFrom,
    installed,
    webuiUrl: selected?.webuiUrl || '',
    notes: safeNotes,
    sources,
    located: candidates.length > 0,
    instanceName: selected?.instance || '',
    invalidHttpUrl
  };
}

/**
 * 对外（GET/POST 响应、日志）使用的 LLBot 视图：只有约定字段，绝不带 token 明文。
 */
export function publicLLBotView(resolved) {
  const r = resolved && typeof resolved === 'object' ? resolved : {};
  return {
    installDir: r.installDir || '',
    dataDir: r.dataDir || '',
    httpUrl: r.httpUrl || '',
    wsUrl: r.wsUrl || '',
    tokenConfigured: Boolean(r.tokenConfigured ?? (r.httpToken || r.wsToken)),
    discovered: r.discovered === true,
    discoveredFrom: r.discoveredFrom || 'none',
    installed: r.installed === true,
    webuiUrl: r.webuiUrl || '',
    notes: Array.isArray(r.notes) ? [...r.notes] : []
  };
}

function probeFailure(code, error, hint, secrets) {
  return { ok: false, code, error: redactSecrets(error, secrets), hint: redactSecrets(hint, secrets) };
}

/**
 * 只读测试 LLBot 连接：依次调用 get_login_info / get_status / get_version_info（均只读）。
 * 不写任何配置、不发送任何写动作、不自动启动 LLBot；返回值的 error/hint 中不含 token。
 *
 * @param {object} options { llbot?, env?, platform?, homeDir?, fetchImpl?, timeoutMs? }
 */
export async function testLLBotConnection(options = {}) {
  const env = options.env && typeof options.env === 'object' ? options.env : process.env;
  const rawConfig = options.llbot && typeof options.llbot === 'object' ? options.llbot : {};
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : LLBOT_TEST_TIMEOUT_MS;
  let resolved;
  try {
    resolved = discoverLLBot({ config: rawConfig, env, platform: options.platform, homeDir: options.homeDir });
  } catch (err) {
    return probeFailure(LLBOT_ERROR_CODES.CONNECT_FAILED, `解析 LLBot 配置失败：${err?.message ?? String(err)}`, '请检查 qq.llbot 配置后重试。', []);
  }
  const secrets = collectSecrets(resolved, rawConfig, env);
  const fail = (code, error, hint) => probeFailure(code, error, hint, secrets);

  if (!resolved.httpUrl) {
    if (resolved.invalidHttpUrl) {
      return fail(LLBOT_ERROR_CODES.HTTP_URL_MISSING, 'qq.llbot.httpUrl 不是合法的 http(s) 地址', '填写形如 http://127.0.0.1:3000 的 LLBot OneBot 11 HTTP 动作地址后重试（不是 WebUI 的 3080 端口）。');
    }
    if (resolved.wsUrl) {
      return fail(LLBOT_ERROR_CODES.HTTP_URL_MISSING, '只配置了 WS 事件地址（wsUrl），缺少 OneBot HTTP 动作地址（httpUrl）', '动作调用必须走 HTTP：请在 LLBot WebUI → 插件 → OneBot 11 启用 HTTP 服务（默认 3000 端口），或手动填写 qq.llbot.httpUrl 后重试。');
    }
    if (resolved.located) {
      return fail(LLBOT_ERROR_CODES.HTTP_URL_MISSING, '找到了 LLBot 实例配置，但没有启用的 OneBot 11 HTTP 服务地址（httpUrl）', '打开 LLBot WebUI → 插件 → OneBot 11，启用 HTTP 服务并保存（默认端口 3000），或手动填写 qq.llbot.httpUrl 后重试。');
    }
    return fail(LLBOT_ERROR_CODES.CONFIG_NOT_FOUND, '没有找到 LLBot 的 OneBot HTTP 配置（httpUrl 为空）', '请先自行安装并启动 LLBot，再填写 qq.llbot.dataDir（包含 instances/<实例>/plugins.json 的目录）或 httpUrl；SurfCore-X 不会下载或自动启动 LLBot。');
  }

  const call = async (action) => {
    try {
      return await oneBotRequest({
        httpUrl: resolved.httpUrl,
        accessToken: resolved.httpToken,
        action,
        params: {},
        timeoutMs,
        fetchImpl: options.fetchImpl
      });
    } catch (err) {
      return { ok: false, code: C.REQUEST_FAILED, error: String(err?.message ?? err), hint: '' };
    }
  };
  const mapProbeError = (res, action) => {
    const code = res && res.code;
    if (code === C.AUTH_FAILED) {
      return fail(LLBOT_ERROR_CODES.AUTH_REQUIRED, `LLBot 的 OneBot HTTP 接口鉴权失败（${action}）`, '请核对 qq.llbot.httpToken / accessToken 是否与 LLBot WebUI → 插件 → OneBot 11 里的 HTTP token 一致；修改后保存并重试。');
    }
    if (code === C.TIMEOUT) {
      return fail(LLBOT_ERROR_CODES.TIMEOUT, `连接 LLBot 的 OneBot HTTP 接口超时（${timeoutMs}ms，${action}）`, '请确认 LLBot 已启动、httpUrl 的 host/port 正确且没有被防火墙拦截，然后重试。');
    }
    if (code === C.UNSUPPORTED_CAPABILITY || code === C.INVALID_RESPONSE || code === C.WRONG_ENDPOINT) {
      return fail(LLBOT_ERROR_CODES.BAD_RESPONSE, `LLBot 的 HTTP 接口返回了不是 OneBot 11 的响应（${action}）`, '请确认 qq.llbot.httpUrl 指向 LLBot 的 OneBot 11 HTTP 动作服务（默认 3000 端口），而不是 WebUI（默认 3080 端口）或其它 HTTP 服务。');
    }
    const detail = res && typeof res.error === 'string' && res.error ? `：${res.error}` : '';
    return fail(LLBOT_ERROR_CODES.CONNECT_FAILED, `连接 LLBot 的 OneBot HTTP 接口失败（${action}）${detail}`, '请确认 LLBot 已自行启动、httpUrl 可达，并已在 LLBot WebUI 的 OneBot 11 插件里启用 HTTP 服务后重试。');
  };

  const loginRes = await call('get_login_info');
  if (!loginRes || loginRes.ok !== true) return mapProbeError(loginRes || {}, 'get_login_info');
  const loginData = loginRes.data;
  if (!loginData || typeof loginData !== 'object' || Array.isArray(loginData)
    || loginData.user_id === undefined || loginData.user_id === null || String(loginData.user_id).trim() === '') {
    return fail(LLBOT_ERROR_CODES.BAD_RESPONSE, 'get_login_info 返回成功但缺少 OneBot 11 的 user_id 字段', '请确认 httpUrl 指向的是 OneBot 11 服务（LLBot 的 OneBot 11 插件），而不是其它 HTTP 服务。');
  }
  const login = {
    userId: redactSecrets(String(loginData.user_id), secrets),
    nickname: redactSecrets(String(loginData.nickname ?? loginData.nick ?? ''), secrets)
  };

  const statusRes = await call('get_status');
  if (!statusRes || statusRes.ok !== true) return mapProbeError(statusRes || {}, 'get_status');
  const statusData = statusRes.data;
  if (!statusData || typeof statusData !== 'object' || Array.isArray(statusData) || (statusData.online === undefined && statusData.good === undefined)) {
    return fail(LLBOT_ERROR_CODES.BAD_RESPONSE, 'get_status 返回成功但缺少 OneBot 11 的 online/good 字段', '请确认 httpUrl 指向的是 OneBot 11 服务（LLBot 的 OneBot 11 插件），而不是其它 HTTP 服务。');
  }
  const status = { online: statusData.online === true, good: statusData.good === true };

  const versionRes = await call('get_version_info');
  if (!versionRes || versionRes.ok !== true) return mapProbeError(versionRes || {}, 'get_version_info');
  const versionData = versionRes.data;
  if (!versionData || typeof versionData !== 'object' || Array.isArray(versionData)) {
    return fail(LLBOT_ERROR_CODES.BAD_RESPONSE, 'get_version_info 返回成功但 data 不是对象', '请确认 httpUrl 指向的是 OneBot 11 服务（LLBot 的 OneBot 11 插件），而不是其它 HTTP 服务。');
  }
  const version = {};
  for (const [key, value] of Object.entries(versionData).slice(0, 24)) {
    if (typeof value === 'string') version[key] = redactSecrets(value.slice(0, 200), secrets);
    else if (typeof value === 'number' && Number.isFinite(value)) version[key] = value;
    else if (typeof value === 'boolean') version[key] = value;
  }

  return { ok: true, connected: true, login, status, version };
}
