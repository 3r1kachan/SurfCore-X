/**
 * 桌面端 SnowLuma 生命周期管理（纯 Node，不依赖 Electron）。
 *
 * 背景：SnowLuma 是第三方专有运行时，不随仓库分发、不打包（EULA §5.4）。
 * 桌面版只做四件事：发现本机已有安装 → 按需拉起 → 写状态文件供仪表盘读 →
 * 应用退出时停掉「自己拉起且仍属于同一安装目录」的那个进程。
 *
 * 状态文件：<dataDir>/state/snowluma-desktop.json（原子写：临时文件 + rename）
 *   字段：{ state, owned, pid, homeDir, webuiUrl, error, hint, updatedAt }
 *   state ∈ starting | running | external | needs-login | not-installed | failed | stopped
 *     running      OneBot 端口在听，且是本应用托管的进程（owned:true）或可沿用的自身记录
 *     external     OneBot 端口在听，但不是本应用拉起的（退出时不会杀）
 *     needs-login  WebUI 端口在听但 OneBot 端口未开（停在登录页；不重复启动）
 *     starting     已 spawn，正在等 OneBot 端口（400ms 轮询，最多 40 秒）
 *     not-installed / failed / stopped 见下
 *
 * 发现规则复用 plugins/SurfCore-X/lib/snowluma-install.js 的 findSnowLumaInstall 与
 * normalizeSnowLumaInstall（动态 import，路径相对本文件解析，host 是 ESM）。
 */

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 两种布局同 desktop/host/server.mjs：
//   开发态 desktop/host → 上两级是仓库根；便携包 app/host → 上一级 app（plugins 在 app/plugins）。
const REPO_ROOT = fs.existsSync(path.join(__dirname, '..', 'src', 'bridge.js'))
  ? path.resolve(__dirname, '..')
  : path.resolve(__dirname, '..', '..');

export const SNOWLUMA_STATE_FILE = 'snowluma-desktop.json';
export const SNOWLUMA_STATES = Object.freeze([
  'starting', 'running', 'external', 'needs-login', 'not-installed', 'failed', 'stopped',
]);
export const DEFAULT_HTTP_PORT = 3000;
export const DEFAULT_WS_PORT = 3001;
export const DEFAULT_WEBUI_PORT = 5100;
export const SNOWLUMA_START_TIMEOUT_MS = 40_000;
export const SNOWLUMA_START_POLL_MS = 400;

/** 本进程拉起、尚未结束的 child 引用（按 pid 保存，避免只有状态文件里的数字）。 */
const ownedChildren = new Map();

const nowMs = (now) => (typeof now === 'function' ? now() : Number(now));

function safeLog(log, message) {
  try { log(message); } catch { /* 日志失败不影响流程 */ }
}

function defaultSleep(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

function safeBool(fn) {
  try { return Boolean(fn()); } catch { return false; }
}

// ── 路径 / 状态文件 ────────────────────────────────────────────────────────

/** 状态文件绝对路径：<dataDir>/state/snowluma-desktop.json */
export function snowLumaStatePath(dataDir) {
  return path.join(String(dataDir), 'state', SNOWLUMA_STATE_FILE);
}

/**
 * 组装状态（保证字段齐全）。updatedAt 总是取「当前」时间。
 * @param {object} fields
 * @param {(() => number) | number} [now]
 */
export function buildSnowLumaStatus(fields = {}, now = Date.now) {
  const state = SNOWLUMA_STATES.includes(fields.state) ? fields.state : 'failed';
  const pid = Number.isInteger(fields.pid) && fields.pid > 0 ? fields.pid : null;
  return {
    state,
    owned: fields.owned === true,
    pid,
    homeDir: fields.homeDir ? String(fields.homeDir) : null,
    webuiUrl: fields.webuiUrl ? String(fields.webuiUrl) : null,
    error: String(fields.error ?? ''),
    hint: String(fields.hint ?? ''),
    updatedAt: new Date(nowMs(now)).toISOString(),
  };
}

/** 读状态文件；不存在或坏 JSON 返回 null。 */
export function readSnowLumaStatus(dataDir, { fsImpl = fs } = {}) {
  try {
    const raw = JSON.parse(fsImpl.readFileSync(snowLumaStatePath(dataDir), 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * 原子写状态文件：先写 <文件>.<pid>.tmp，再 rename 覆盖目标。
 * rename 在同一目录内是原子的，仪表盘不会读到半截 JSON。
 */
export function writeSnowLumaStatus(dataDir, fields = {}, { now = Date.now, fsImpl = fs } = {}) {
  const file = snowLumaStatePath(dataDir);
  const status = buildSnowLumaStatus(fields, now);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fsImpl.mkdirSync(path.dirname(file), { recursive: true });
    fsImpl.writeFileSync(tmp, JSON.stringify(status, null, 2) + '\n', 'utf8');
    fsImpl.renameSync(tmp, file);
  } catch (error) {
    try { fsImpl.unlinkSync?.(tmp); } catch { /* 清理失败不掩盖原错误 */ }
    throw error;
  }
  return status;
}

/** 读 <dataDir>/config.json 的 snowluma 段；缺失/坏 JSON 当作无配置。 */
export function readSnowLumaConfig(dataDir, { fsImpl = fs } = {}) {
  try {
    const raw = JSON.parse(fsImpl.readFileSync(path.join(String(dataDir), 'config.json'), 'utf8'));
    const section = raw?.snowluma;
    return section && typeof section === 'object' && !Array.isArray(section) ? section : {};
  } catch {
    return {};
  }
}

// ── 端口 / WebUI 解析 ─────────────────────────────────────────────────────

/** 从 URL 取端口；取不到返回 fallback。 */
export function portFromUrl(value, fallback) {
  try {
    const text = String(value ?? '').trim();
    if (!text) return fallback;
    const u = new URL(text);
    if (!u.port) return fallback;
    const port = Number(u.port);
    return Number.isInteger(port) && port > 0 && port < 65536 ? port : fallback;
  } catch {
    return fallback;
  }
}

/** OneBot 两个端口：snowluma.httpUrl / snowluma.wsUrl，默认 3000 / 3001。 */
export function resolveSnowLumaPorts(snowluma = {}) {
  const section = snowluma && typeof snowluma === 'object' ? snowluma : {};
  return {
    httpPort: portFromUrl(section.httpUrl, DEFAULT_HTTP_PORT),
    wsPort: portFromUrl(section.wsUrl, DEFAULT_WS_PORT),
  };
}

/**
 * WebUI 端口 / 地址。
 *
 * 与插件 snowLumaWebui() 同一套规则（plugins/SurfCore-X/lib/index.js:1655）：
 *   默认 5100；读 SnowLuma 的 runtime.json 里的 webuiPort；地址固定 http://127.0.0.1:<port>。
 * 插件只拼了 <launcherPath>/app/config/runtime.json 一条路径；实际安装有两种布局：
 *   · SnowLuma2：<home>/app/config/runtime.json
 *   · 本机 D:\SnowLuma：<home>/config/runtime.json（且 launcherPath 是 launcher.bat 文件）
 * 所以这里按「插件原路径 → home/app/config → home/config → launcher 目录」依次找，命中的
 * 第一个 webuiPort 生效，都找不到回退 5100。另外支持 snowluma.webuiPort 显式覆盖。
 *
 * @returns {{ port:number, url:string, source:string }}
 */
export function resolveSnowLumaWebui({
  homeDir = '', launcherPath = '', snowluma = {},
  existsSync = fs.existsSync, readFileSync = fs.readFileSync,
} = {}) {
  const section = snowluma && typeof snowluma === 'object' ? snowluma : {};
  const explicitPort = Number(section.webuiPort);
  if (Number.isInteger(explicitPort) && explicitPort > 0 && explicitPort < 65536) {
    return { port: explicitPort, url: `http://127.0.0.1:${explicitPort}`, source: 'config.snowluma.webuiPort' };
  }
  const home = String(homeDir ?? '').trim();
  const launcher = String(launcherPath ?? '').trim();
  const launcherDir = launcher ? path.dirname(launcher) : '';
  const candidates = [];
  const add = (p) => { if (p && !candidates.includes(p)) candidates.push(p); };
  // 插件 snowLumaWebui() 原路径（launcherPath 指向安装根目录时成立）
  if (launcher) add(path.join(launcher, 'app', 'config', 'runtime.json'));
  if (home) {
    add(path.join(home, 'app', 'config', 'runtime.json'));
    add(path.join(home, 'config', 'runtime.json'));
  }
  if (launcherDir) {
    add(path.join(launcherDir, 'app', 'config', 'runtime.json'));
    add(path.join(launcherDir, 'config', 'runtime.json'));
  }
  for (const file of candidates) {
    let exists = false;
    try { exists = Boolean(existsSync(file)); } catch { exists = false; }
    if (!exists) continue;
    try {
      const runtime = JSON.parse(String(readFileSync(file, 'utf8')));
      const port = Number(runtime?.webuiPort);
      if (Number.isInteger(port) && port > 0 && port < 65536) {
        return { port, url: `http://127.0.0.1:${port}`, source: file };
      }
    } catch { /* 坏 runtime.json 继续看下一个候选 */ }
  }
  return { port: DEFAULT_WEBUI_PORT, url: `http://127.0.0.1:${DEFAULT_WEBUI_PORT}`, source: 'default' };
}

// ── SnowLuma 安装发现（复用插件 helper） ───────────────────────────────────

let installHelpersPromise = null;

/** 动态 import 插件的 snowluma-install.js（只用它的纯函数；失败会清缓存以便重试）。 */
export function loadSnowLumaInstallHelpers() {
  if (!installHelpersPromise) {
    const helperPath = path.join(REPO_ROOT, 'plugins', 'SurfCore-X', 'lib', 'snowluma-install.js');
    installHelpersPromise = import(pathToFileURL(helperPath).href).catch((error) => {
      installHelpersPromise = null;
      throw error;
    });
  }
  return installHelpersPromise;
}

/**
 * 默认发现实现：调用插件的 findSnowLumaInstall({ snowluma })。
 * 候选顺序由 helper 决定：launcherPath → homeDir → SNOWLUMA_HOME / SNOWLUMA_DIR → 常见目录。
 * 返回统一形状 { ok, homeDir?, launcher?, tried }。
 */
export async function discoverSnowLumaInstall({ snowluma = {} } = {}) {
  const helpers = await loadSnowLumaInstallHelpers();
  const found = helpers.findSnowLumaInstall({ snowluma: snowluma ?? {} });
  if (found?.ok) {
    return { ok: true, homeDir: found.root, launcher: found.launcher, tried: found.tried ?? [] };
  }
  return { ok: false, tried: found?.tried ?? [] };
}

/** 用插件的 normalizeSnowLumaInstall 归一一个路径；认不出返回 null。 */
export async function normalizeSnowLumaHomePath(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  try {
    const helpers = await loadSnowLumaInstallHelpers();
    const hit = helpers.normalizeSnowLumaInstall(text);
    if (hit?.root) return hit.root;
  } catch { /* helper 加载失败时退回 path.resolve */ }
  return path.resolve(text);
}

// ── 启动规格 ───────────────────────────────────────────────────────────────

/**
 * 解析启动方式：<home>/node.exe（存在则用）→ DSH_NODE → 'node'；
 * 入口是 index.mjs 的绝对路径，cwd=<home>（见 D:\SnowLuma 与 tools/launch-services.mjs）。
 */
export function resolveSnowLumaLaunchSpec({
  homeDir = '', launcher = '', env = process.env, existsSync = fs.existsSync,
} = {}) {
  const home = String(homeDir ?? '').trim();
  if (!home) {
    return { ok: false, error: '没有 SnowLuma 安装目录', hint: '在 config.json 的 snowluma.homeDir / snowluma.launcherPath 填写安装目录后重启 SurfCore。' };
  }
  const root = path.resolve(home);
  const exists = (p) => { try { return Boolean(p) && Boolean(existsSync(p)); } catch { return false; } };
  const launcherDir = launcher ? path.dirname(String(launcher)) : '';
  const entryCandidates = [path.join(root, 'index.mjs')];
  if (launcherDir) entryCandidates.push(path.join(launcherDir, 'index.mjs'));
  entryCandidates.push(path.join(root, 'app', 'index.mjs'));
  const entry = [...new Set(entryCandidates)].find(exists);
  if (!entry) {
    return {
      ok: false,
      error: `SnowLuma 安装目录里没有 index.mjs：${root}`,
      hint: '确认 SnowLuma 解压完整（index.mjs 与 node.exe 应在安装根目录），或在 config.json 里修正 snowluma.homeDir / launcherPath。',
    };
  }
  const nodeCandidates = [path.join(root, 'node.exe')];
  if (launcherDir) nodeCandidates.push(path.join(launcherDir, 'node.exe'));
  nodeCandidates.push(path.join(root, 'app', 'node.exe'));
  const bundledNode = [...new Set(nodeCandidates)].find(exists);
  const dshNode = String(env?.DSH_NODE ?? '').trim();
  const command = bundledNode || dshNode || 'node';
  return {
    ok: true,
    command,
    args: [entry],
    cwd: root,
    entry,
    homeDir: root,
    source: bundledNode ? 'bundled-node' : dshNode ? 'dsh-node' : 'path-node',
  };
}

// ── 默认系统实现（测试全部注入假函数） ─────────────────────────────────────

/** 默认端口探测：127.0.0.1:port 能否 TCP 连接。 */
export function probeSnowLumaPort(port, timeoutMs = 600) {
  return new Promise((resolve) => {
    let settled = false;
    const socket = net.connect({ port, host: '127.0.0.1' });
    const done = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

/** 默认 spawn：windowsHide + stdio:'ignore' + detached:false（不弹窗口，保存 child）。 */
export function defaultSnowLumaSpawn({ command, args, cwd } = {}) {
  return spawn(command, args, {
    cwd,
    windowsHide: true,
    stdio: 'ignore',
    detached: false,
  });
}

/** pid 是否存活（仅发信号 0 探测，不结束进程）。 */
export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error?.code === 'EPERM'; }
}

function processIdentityMatchesSnowLuma(pid, homeDir) {
  if (process.platform !== 'win32') return true;
  try {
    const escapedPid = String(Number(pid));
    const script = `$p=Get-CimInstance Win32_Process -Filter 'ProcessId=${escapedPid}'; if ($p) { $p.ExecutablePath; $p.CommandLine }`;
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000,
    });
    if (result?.status !== 0 || result?.error) return false;
    const identity = `${result.stdout ?? ''}`.toLowerCase().replaceAll('/', '\\');
    const home = path.resolve(String(homeDir ?? '')).toLowerCase().replaceAll('/', '\\');
    return Boolean(home && identity.includes(home) && identity.includes('index.mjs'));
  } catch { return false; }
}

/**
 * 默认结束进程：win32 用 taskkill /PID <pid> /T /F（连带子进程），其它平台 process.kill(SIGTERM)。
 * @param {{pid:number, homeDir?:string}} target
 * @returns {boolean} 是否成功发出终止
 */
export function killSnowLumaProcess({ pid } = {}) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (process.platform === 'win32') {
    const result = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    if (result?.error) throw result.error;
    return result?.status === 0;
  }
  process.kill(pid, 'SIGTERM');
  return true;
}

/** Attach a stable public failure contract to lifecycle results. */
export function withSnowLumaCode(result = {}, operation = 'start') {
  const state = String(result.state ?? 'failed');
  const external = operation !== 'start' && (state === 'external'
    || (['running', 'needs-login'].includes(state) && result.owned !== true && result.managed !== true));
  const failed = external || ['failed', 'not-installed'].includes(state) || result.ok === false;
  return {
    ...result,
    ok: !failed,
    ...(failed ? {
      code: result.code || (external ? 'SNOWLUMA_EXTERNAL_RUNNING' : state === 'not-installed' ? 'SNOWLUMA_NOT_INSTALLED' : 'SNOWLUMA_OPERATION_FAILED'),
      error: result.error || (external ? '检测到外部 SnowLuma，未操作它' : state === 'not-installed' ? '未发现 SnowLuma 安装' : 'SnowLuma 操作失败'),
      hint: result.hint || (external ? '外部实例不会由 SurfCore 关闭；请在其所属程序中操作。' : '检查 SnowLuma 安装和宿主日志后重试。'),
    } : {}),
  };
}

/** 两个路径是否指向同一位置（win32 不区分大小写）。 */
export function sameSnowLumaPath(a, b) {
  if (!a || !b) return false;
  let left = path.resolve(String(a));
  let right = path.resolve(String(b));
  if (process.platform === 'win32') {
    left = left.toLowerCase();
    right = right.toLowerCase();
  }
  return left === right;
}

function startFailureHint(httpPort, wsPort) {
  return `检查 SnowLuma 安装目录是否完整（index.mjs / node.exe）以及端口 ${httpPort}/${wsPort} 是否被占用；也可以手动运行安装目录里的 launcher.bat，或重启 SurfCore 重试。`;
}

// ── 对外主流程 ─────────────────────────────────────────────────────────────

/**
 * 确保本机 SnowLuma 就绪（不抛异常：失败写状态文件并返回 failed 状态）。
 *
 * 依赖注入（默认真实实现）：
 *   portOpen(port) -> Promise<boolean>
 *   spawnProcess({command,args,cwd,windowsHide,stdio,detached}) -> child-like {pid, once?}
 *   killProcess({pid,homeDir}) -> boolean | Promise<boolean>
 *   isPidAlive(pid) -> boolean
 *   discoverInstall({snowluma}) -> Promise<{ok, homeDir?, launcher?, tried?}>
 *   sleep(ms), now() -> number, env, fsImpl, signal(AbortSignal), pollMs, timeoutMs, log
 *
 * @returns {Promise<object>} 写入状态文件的完整状态对象
 */
async function ensureSnowLumaUnlocked(options = {}) {
  const {
    dataDir,
    log = () => {},
    portOpen = probeSnowLumaPort,
    spawnProcess = defaultSnowLumaSpawn,
    killProcess = killSnowLumaProcess,
    isPidAlive = isProcessAlive,
    discoverInstall = discoverSnowLumaInstall,
    verifyProcessIdentity = processIdentityMatchesSnowLuma,
    now = Date.now,
    sleep = defaultSleep,
    pollMs = SNOWLUMA_START_POLL_MS,
    timeoutMs = SNOWLUMA_START_TIMEOUT_MS,
    signal,
    env = process.env,
    fsImpl = fs,
  } = options;

  const rawDir = String(dataDir ?? '').trim();
  if (!rawDir) {
    safeLog(log, '[snowluma] ensureSnowLuma 缺少 dataDir');
    return buildSnowLumaStatus({ state: 'failed', error: '缺少 dataDir', hint: '调用 ensureSnowLuma 时必须传入数据目录' }, now);
  }
  const rootDir = path.resolve(rawDir);
  const write = (fields) => {
    try {
      return writeSnowLumaStatus(rootDir, fields, { now, fsImpl });
    } catch (error) {
      safeLog(log, `[snowluma] 写状态文件失败：${String(error?.message ?? error)}`);
      return buildSnowLumaStatus(fields, now);
    }
  };
  const readPrev = () => readSnowLumaStatus(rootDir, { fsImpl });
  const aborted = () => Boolean(signal?.aborted);
  const abortedReturn = (fallbackWebuiUrl) => readPrev() ?? buildSnowLumaStatus({ state: 'stopped', webuiUrl: fallbackWebuiUrl }, now);

  const previous = readPrev();
  const config = readSnowLumaConfig(rootDir, { fsImpl });
  const { httpPort, wsPort } = resolveSnowLumaPorts(config);
  const prevOwnedAlive = previous?.owned === true
    && Number.isInteger(previous?.pid) && previous.pid > 0
    && safeBool(() => isPidAlive(previous.pid));

  // 发现安装（只读、快）：先拿到它，才能按实际安装目录解析 runtime.json 的 WebUI 端口。
  let found = { ok: false, tried: [] };
  try {
    const got = await discoverInstall({ snowluma: config });
    found = got?.ok
      ? { ok: true, homeDir: got.homeDir, launcher: got.launcher || '', tried: got.tried ?? [] }
      : { ok: false, tried: got?.tried ?? [] };
  } catch (error) {
    safeLog(log, `[snowluma] 发现 SnowLuma 安装失败：${String(error?.message ?? error)}`);
  }
  const webui = resolveSnowLumaWebui({
    homeDir: found.ok ? found.homeDir : (config.homeDir || ''),
    launcherPath: found.ok ? (found.launcher || config.launcherPath || '') : (config.launcherPath || ''),
    snowluma: config,
  });
  const webuiUrl = webui.url;

  if (aborted()) return abortedReturn(webuiUrl);

  const readPort = async (port) => {
    try { return Boolean(await portOpen(port)); } catch { return false; }
  };

  try {
    // ① OneBot 端口（HTTP 3000 / WS 3001，可由 config 的 httpUrl/wsUrl 覆盖）已有监听：
    //    不重复启动。属于自己的（状态文件里 owned:true 且 PID 仍存活）沿用记录，否则算 external。
    let onebotOpen = await readPort(httpPort);
    if (!onebotOpen) onebotOpen = await readPort(wsPort);
    if (onebotOpen) {
      const owned = prevOwnedAlive;
      const status = write({
        state: owned ? 'running' : 'external',
        owned,
        pid: owned ? previous.pid : null,
        homeDir: owned ? (previous.homeDir || null) : (found.ok ? found.homeDir : (config.homeDir || null)),
        webuiUrl,
        error: '',
        hint: owned ? '' : 'SnowLuma 已在运行（不是本应用拉起的），退出 SurfCore 时不会关闭它。',
      });
      safeLog(log, owned
        ? `[snowluma] OneBot 端口 ${httpPort}/${wsPort} 在听，沿用本应用托管的 SnowLuma（PID ${previous.pid}）`
        : `[snowluma] OneBot 端口 ${httpPort}/${wsPort} 在听：外部 SnowLuma，不重复启动`);
      return status;
    }

    // ② WebUI 在听但 OneBot 未开 → 停在登录页：给地址，不启动重复进程。
    if (await readPort(webui.port)) {
      const owned = prevOwnedAlive;
      const status = write({
        state: 'needs-login',
        owned,
        pid: owned ? previous.pid : null,
        homeDir: owned ? (previous.homeDir || null) : (found.ok ? found.homeDir : (config.homeDir || null)),
        webuiUrl,
        error: '',
        hint: `SnowLuma 已启动但 OneBot 还没就绪（可能停留在登录页）：打开 ${webuiUrl} 扫码/登录，登录后 ${httpPort}/${wsPort} 端口会自动开放。`,
      });
      safeLog(log, `[snowluma] WebUI（${webuiUrl}）在听但 OneBot 端口未开：needs-login`);
      return status;
    }

    if (aborted()) return abortedReturn(webuiUrl);

    // ③ 没找到安装 → not-installed
    if (!found.ok) {
      const status = write({
        state: 'not-installed',
        owned: false,
        pid: null,
        homeDir: config.homeDir ? String(config.homeDir) : null,
        webuiUrl,
        error: '没找到已安装的 SnowLuma',
        hint: '把 SnowLuma 解压到本机后，在 config.json 的 snowluma.homeDir / snowluma.launcherPath 填写安装目录（也可设置环境变量 SNOWLUMA_HOME）再重启 SurfCore；还没安装可在设置页打开官方下载页。',
      });
      safeLog(log, '[snowluma] 没找到 SnowLuma（已查配置路径、SNOWLUMA_HOME 与常见目录）');
      return status;
    }

    // ④ 校验启动方式：<home>/node.exe + <home>/index.mjs（cwd=home）
    const homeDir = path.resolve(String(found.homeDir));
    const spec = resolveSnowLumaLaunchSpec({ homeDir, launcher: found.launcher || '', env });
    if (!spec.ok) {
      const status = write({ state: 'failed', owned: false, pid: null, homeDir, webuiUrl, error: spec.error, hint: spec.hint });
      safeLog(log, `[snowluma] ${spec.error}`);
      return status;
    }
    if (aborted()) return abortedReturn(webuiUrl);

    write({ state: 'starting', owned: false, pid: null, homeDir, webuiUrl, error: '', hint: '正在启动 SnowLuma…' });
    safeLog(log, `[snowluma] 启动 SnowLuma：${spec.command} ${spec.entry}（cwd=${spec.cwd}）`);

    let child = null;
    try {
      child = spawnProcess({
        command: spec.command,
        args: spec.args,
        cwd: spec.cwd,
        windowsHide: true,
        stdio: 'ignore',
        detached: false,
      });
    } catch (error) {
      const message = String(error?.message ?? error);
      const status = write({
        state: 'failed', owned: false, pid: null, homeDir, webuiUrl,
        error: `启动 SnowLuma 失败：${message}`,
        hint: startFailureHint(httpPort, wsPort),
      });
      safeLog(log, `[snowluma] 启动 SnowLuma 失败：${message}`);
      return status;
    }

    const pid = Number.isInteger(child?.pid) && child.pid > 0 ? child.pid : null;
    let exited = null;
    let spawnError = null;
    if (child && typeof child.once === 'function') {
      try {
        child.once('exit', (code, exitSignal) => {
          exited = { code, signal: exitSignal };
          if (pid && ownedChildren.get(pid) === child) ownedChildren.delete(pid);
        });
      } catch { /* 假子进程可没有事件 */ }
      try { child.once('error', (error) => { spawnError = error; }); } catch { /* 同上 */ }
    }
    if (!child) spawnError = spawnError || new Error('spawnProcess 没有返回子进程');
    if (pid && child) ownedChildren.set(pid, child);
    if (pid) {
      write({
        state: 'starting', owned: true, pid, homeDir, webuiUrl, error: '',
        hint: `正在等待 SnowLuma 就绪（PID ${pid}）…`,
      });
    }
    safeLog(log, `[snowluma] SnowLuma 进程已启动（PID ${pid ?? '未知'}），等待 OneBot 端口 ${httpPort}/${wsPort}（最多 ${Math.round(Number(timeoutMs) / 1000)} 秒）`);

    // ⑤ 等待 http 或 ws 端口（默认 400ms 轮询，最多 40 秒），期间状态文件是 starting。
    const waitMs = Math.max(0, Number(timeoutMs) || 0);
    const stepMs = Math.max(1, Number(pollMs) || SNOWLUMA_START_POLL_MS);
    const deadline = nowMs(now) + waitMs;
    let ready = false;
    let timedOut = false;
    for (;;) {
      if (aborted()) return abortedReturn(webuiUrl);
      if (spawnError || exited) break;
      let open = await readPort(httpPort);
      if (!open) open = await readPort(wsPort);
      if (aborted()) return abortedReturn(webuiUrl);
      if (spawnError || exited) break;
      if (open) { ready = true; break; }
      if (nowMs(now) >= deadline) { timedOut = true; break; }
      const remain = deadline - nowMs(now);
      await sleep(Math.max(1, Math.min(stepMs, remain > 0 ? remain : 1)));
    }

    if (ready) {
      if (aborted()) return abortedReturn(webuiUrl);
      const owned = Boolean(pid);
      const status = write({
        state: 'running', owned, pid: owned ? pid : null, homeDir, webuiUrl, error: '', hint: '',
      });
      safeLog(log, `[snowluma] SnowLuma 已就绪（PID ${pid ?? '未知'}），WebUI：${webuiUrl}`);
      return status;
    }

    // 启动失败：若是超时且我们 spawn 了进程，只清理自己刚拉起的 PID，避免留下无主进程。
    if (timedOut && pid) {
      try {
        const killed = await killProcess({ pid, homeDir });
        safeLog(log, `[snowluma] 启动超时，已尝试结束自己拉起的 PID ${pid}（${killed === false ? 'killProcess 返回 false' : '已发送终止'}）`);
      } catch (error) {
        safeLog(log, `[snowluma] 启动超时，结束 PID ${pid} 失败：${String(error?.message ?? error)}`);
      }
      if (!safeBool(() => isPidAlive(pid))) ownedChildren.delete(pid);
    }

    let error;
    let hint;
    if (timedOut) {
      error = `等待 SnowLuma 就绪超时（${Math.round(waitMs / 1000)} 秒）：OneBot 端口 ${httpPort}/${wsPort} 未开放`;
      hint = `检查 SnowLuma 安装目录（${homeDir}）是否完整、端口 ${httpPort}/${wsPort} 是否被占用；可先手动运行安装目录里的 launcher.bat 再重启 SurfCore。`;
    } else if (spawnError) {
      error = `启动 SnowLuma 进程失败：${String(spawnError?.message ?? spawnError)}`;
      hint = startFailureHint(httpPort, wsPort);
    } else if (exited) {
      error = `SnowLuma 进程启动后提前退出（code=${exited.code ?? '?'}${exited.signal ? `, signal=${exited.signal}` : ''}）`;
      hint = startFailureHint(httpPort, wsPort);
    } else {
      error = '启动 SnowLuma 失败：未知原因';
      hint = startFailureHint(httpPort, wsPort);
    }
    const stillAlive = Boolean(pid && safeBool(() => isPidAlive(pid)));
    if (pid && !stillAlive) ownedChildren.delete(pid);
    const status = write({
      state: 'failed', owned: stillAlive, pid: stillAlive ? pid : null, homeDir, webuiUrl, error,
      hint: stillAlive ? `${hint} 进程仍存活（PID ${pid}），可再次点「停止」重试，或在任务管理器中结束该 PID。` : hint,
    });
    safeLog(log, `[snowluma] ${error}`);
    return status;
  } catch (error) {
    const message = String(error?.message ?? error);
    safeLog(log, `[snowluma] 自动启动异常：${String(error?.stack || message)}`);
    const previous = readPrev();
    const pid = Number.isInteger(previous?.pid) && previous.pid > 0 ? previous.pid : null;
    const alive = Boolean(previous?.owned === true && pid && safeBool(() => isPidAlive(pid)));
    return write({
      state: 'failed', owned: alive, pid: alive ? pid : null,
      homeDir: found.ok ? found.homeDir : previous?.homeDir ?? null,
      webuiUrl: webuiUrl || previous?.webuiUrl || null,
      error: `SnowLuma 自动启动异常：${message}`,
      hint: alive ? `进程仍存活（PID ${pid}），请再次点「停止」重试，或在任务管理器中结束该 PID。` : startFailureHint(httpPort, wsPort),
    });
  }
}

/**
 * 停止「本应用拉起的」SnowLuma（退出时调用）。不抛异常。
 *
 * 只动状态文件里 owned:true 且 pid 仍存活、且当前安装目录仍等于记录的 homeDir 的进程；
 * external / needs-login(非自有) / 已停止 等一律不杀。taskkill 可能阻塞几百毫秒，
 * 调用方（desktop/main.cjs）再套一层 2 秒超时。
 *
 * 依赖注入同 ensureSnowLuma：killProcess({pid,homeDir})、isPidAlive(pid)、
 * discoverInstall({snowluma})、now、fsImpl、log。
 *
 * @returns {Promise<object>} 当前状态对象（无记录时不会凭空写文件）
 */
async function stopSnowLumaUnlocked(options = {}) {
  const {
    dataDir,
    log = () => {},
    killProcess = killSnowLumaProcess,
    isPidAlive = isProcessAlive,
    verifyProcessIdentity = processIdentityMatchesSnowLuma,
    discoverInstall = discoverSnowLumaInstall,
    now = Date.now,
    fsImpl = fs,
  } = options;
  const rawDir = String(dataDir ?? '').trim();
  if (!rawDir) {
    safeLog(log, '[snowluma] stopSnowLuma 缺少 dataDir');
    return buildSnowLumaStatus({ state: 'stopped' }, now);
  }
  const rootDir = path.resolve(rawDir);
  const write = (fields) => {
    try {
      return writeSnowLumaStatus(rootDir, fields, { now, fsImpl });
    } catch (error) {
      safeLog(log, `[snowluma] 写状态文件失败：${String(error?.message ?? error)}`);
      return buildSnowLumaStatus(fields, now);
    }
  };
  const config = readSnowLumaConfig(rootDir, { fsImpl });
  const { httpPort, wsPort } = resolveSnowLumaPorts(config);
  const webui = resolveSnowLumaWebui({
    homeDir: config.homeDir || '', launcherPath: config.launcherPath || '', snowluma: config,
  });
  const previous = readSnowLumaStatus(rootDir, { fsImpl });
  if (!previous) {
    safeLog(log, '[snowluma] 没有状态记录：无需停止');
    return buildSnowLumaStatus({ state: 'stopped', webuiUrl: webui.url }, now);
  }
  if (previous.owned !== true) {
    safeLog(log, `[snowluma] 状态为 ${previous.state}/owned:false：不是本应用拉起的，不结束任何进程`);
    return previous;
  }

  const pid = Number.isInteger(previous.pid) && previous.pid > 0 ? previous.pid : null;
  const recordedHome = previous.homeDir ? String(previous.homeDir) : '';
  const base = {
    homeDir: recordedHome || null,
    webuiUrl: previous.webuiUrl || webui.url,
  };

  // 记录的 PID 已不在 → 只把过期的 owned 记录清成 stopped，不杀任何东西。
  if (!pid || !safeBool(() => isPidAlive(pid))) {
    safeLog(log, `[snowluma] 记录的 SnowLuma 进程（PID ${pid ?? '未知'}）已不在，状态改为 stopped`);
    return write({ ...base, state: 'stopped', owned: false, pid: null, error: '', hint: '' });
  }

  // 仍等于记录的 homeDir 才允许杀：当前配置/发现到的安装目录必须与记录一致。
  let currentHome = '';
  try {
    const found = await discoverInstall({ snowluma: config });
    if (found?.ok && found.homeDir) currentHome = String(found.homeDir);
  } catch (error) {
    safeLog(log, `[snowluma] 停止前发现 SnowLuma 失败：${String(error?.message ?? error)}`);
  }
  if (!currentHome && config.homeDir) {
    currentHome = (await normalizeSnowLumaHomePath(config.homeDir)) || path.resolve(String(config.homeDir));
  }
  const homeMatches = recordedHome && currentHome && sameSnowLumaPath(recordedHome, currentHome);
  if (!homeMatches) {
    const error = `记录的 SnowLuma 目录（${recordedHome || '未知'}）与当前安装目录（${currentHome || '未知'}）不一致，未结束 PID ${pid}`;
    const status = write({
      ...base, state: 'external', owned: false, pid: null, error,
      hint: `为避免误杀已不再结束该进程；如果旧 SnowLuma 仍在运行，请手动结束 PID ${pid}，或重启电脑后重试。`,
    });
    safeLog(log, `[snowluma] ${error}`);
    return status;
  }

  if (!safeBool(() => verifyProcessIdentity(pid, recordedHome))) {
    const status = write({
      ...base, state: 'failed', owned: true, pid,
      error: `无法确认 PID ${pid} 仍是当前 SnowLuma 安装目录的进程，未结束它`,
      hint: `为避免 PID 复用误杀，请在任务管理器核对进程命令行与目录（${recordedHome}）；确认后再重试停止。`,
    });
    safeLog(log, `[snowluma] ${status.error}`);
    return status;
  }

  let killed = false;
  let killError = '';
  try {
    killed = await killProcess({ pid, homeDir: recordedHome });
  } catch (error) {
    killError = String(error?.message ?? error);
  }
  const stillAlive = safeBool(() => isPidAlive(pid));
  if (!stillAlive) ownedChildren.delete(pid);

  if (stillAlive) {
    const detail = killError || 'killProcess 返回 false';
    const status = write({
      ...base, state: 'failed', owned: true, pid,
      error: `停止 SnowLuma 进程失败（PID ${pid}）：${detail}`,
      hint: `请在任务管理器结束 PID ${pid}，并确认端口 ${httpPort}/${wsPort} 是否仍被占用。`,
    });
    safeLog(log, `[snowluma] ${status.error}`);
    return status;
  }

  const status = write({ ...base, state: 'stopped', owned: false, pid: null, error: '', hint: '' });
  safeLog(log, `[snowluma] 已停止本应用拉起的 SnowLuma（PID ${pid}）`);
  return status;
}

// 同一 Electron/host 进程内，自动启动、UI 按钮与退出清理必须共用一把锁。
// 同类操作返回相同 Promise；异类操作排队，避免 stop 在 spawn 前检查完后 ensure 又启动。
let operationChain = Promise.resolve();
const inFlightOperations = new Map();

function enqueueSnowLumaOperation(kind, operation) {
  const options = operation.options || {};
  const dataDir = path.resolve(String(options.dataDir ?? ''));
  const operationKey = `${kind}:${dataDir}`;
  const pending = inFlightOperations.get(operationKey);
  if (pending) return pending;
  const job = operationChain.catch(() => {}).then(operation);
  operationChain = job.catch(() => {});
  inFlightOperations.set(operationKey, job);
  job.finally(() => { if (inFlightOperations.get(operationKey) === job) inFlightOperations.delete(operationKey); }).catch(() => {});
  return job;
}

/** Ensures at most one start/stop runs in this process; concurrent starts coalesce. */
export function ensureSnowLuma(options = {}) {
  const operation = () => ensureSnowLumaUnlocked(options);
  operation.options = options;
  return enqueueSnowLumaOperation('start', operation);
}

/** Stop is serialized with ensure and repeated stop requests coalesce. */
export function stopSnowLuma(options = {}) {
  const operation = () => stopSnowLumaUnlocked(options);
  operation.options = options;
  return enqueueSnowLumaOperation('stop', operation);
}

async function restartSnowLumaUnlocked(options = {}) {
  const snapshot = await getSnowLumaSnapshot({ dataDir: options.dataDir, discoverInstall: options.discoverInstall });
  const external = snapshot.state === 'external'
    || (['running', 'needs-login'].includes(snapshot.state) && snapshot.owned !== true && snapshot.managed !== true);
  if (external) return withSnowLumaCode({
    ...snapshot,
    error: '检测到外部 SnowLuma，未停止或重启它',
    hint: '外部实例不会被 SurfCore 关闭；如需重启，请先在其所属程序中手动停止。',
  }, 'restart');
  const stopped = await stopSnowLumaUnlocked(options);
  const stopResult = withSnowLumaCode(stopped, 'stop');
  if (!stopResult.ok) return stopResult;
  return withSnowLumaCode(await ensureSnowLumaUnlocked(options), 'restart');
}

/** Restart only an owned instance; a stop failure prevents a second process from starting. */
export function restartSnowLuma(options = {}) {
  const operation = () => restartSnowLumaUnlocked(options);
  operation.options = options;
  return enqueueSnowLumaOperation('restart', operation);
}

/** Safe UI snapshot: only lifecycle metadata, never config/token/password fields. */
export async function getSnowLumaSnapshot({ dataDir, discoverInstall = discoverSnowLumaInstall } = {}) {
  const status = readSnowLumaStatus(dataDir) ?? buildSnowLumaStatus({ state: 'stopped' });
  let install = null;
  let found = false;
  try {
    const result = await discoverInstall({ snowluma: readSnowLumaConfig(dataDir) });
    found = result?.ok === true;
    if (found) install = { homeDir: String(result.homeDir ?? ''), launcher: String(result.launcher ?? '') };
  } catch { /* discovery failure does not expose config or fail status read */ }
  return {
    state: SNOWLUMA_STATES.includes(status.state) ? status.state : 'failed',
    owned: status.owned === true,
    pid: Number.isInteger(status.pid) && status.pid > 0 ? status.pid : null,
    homeDir: status.homeDir ? String(status.homeDir) : (install?.homeDir || null),
    webuiUrl: status.webuiUrl ? String(status.webuiUrl) : null,
    found,
    install,
    managed: status.owned === true,
    error: String(status.error ?? ''),
    hint: String(status.hint ?? ''),
    updatedAt: String(status.updatedAt ?? ''),
  };
}
