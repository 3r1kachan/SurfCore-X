/**
 * 内置 LLBot 底座管理器（LLBot v9.0.13 CLI）。
 *
 * 设计要点（改之前先读）：
 * 1. CLI 整包放 `desktop/vendor/llbot/cli`（开发态）/ `resources/app/vendor/llbot/cli`（便携态），
 *    用自带的 node.exe 直接执行 `bin/llbot/llbot.js`，不经过 `LuckyLillia.cmd`（避免弹 cmd 窗口、
 *    也避开 .cmd 的引号/编码坑）。
 * 2. LLBot 的数据目录 = "启动 cwd 下的 data\"。为绝不让它在仓库根/安装根落 data，我们固定
 *    cwd = `<dataRoot>/state/llbot`，于是 LLBot 的 data 落在 `<dataRoot>/state/llbot/data`。
 *    这里传 `--webui-port` 避让端口，`webuiUrl` 只在跑起来且有响应时给出。
 * 3. 所有权：状态文件 `<dataRoot>/state/llbot-desktop.json` 记录 `owned: true` + pid + 端口；只对
 *    `owned === true` 且命令行确实指向本程序 CLI 的进程发停止指令。外部自行启动的 LLBot 一律不接管、
 *    不结束（用户仍可用外部后端配置连它）。
 * 4. 本文件所有导出函数都不抛未捕获异常：失败一律 `{ ok:false, code, error, hint }`，`hint` 可行动。
 * 5. 插件：OneBot 11 / NT Protocol 插件体积大（nt-protocol 解包约 145MB）且有原生依赖，不随包分发；
 *    状态里 `plugins.onebot11 / plugins.ntProtocol` 如实读自数据目录的 instances/<inst>/plugins.json，
 *    缺失时 `pluginsMessage` 报「插件未安装」，`hint` 引导打开内置 WebUI 的插件市场安装。
 *    QQ 登录还需要在官方客户端扫码 + 插件要求的 Auth Token，不存在免登录。
 */
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** 开发态 = <repo>/desktop；便携态 = resources/app（宿主与 main.cjs 都在这一层）。 */
const PACKAGED_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(__dirname, '..', '..');
/** 便携态才有的特征：appRoot 下直接有 src/bridge.js；开发态的仓库根才有 src/。 */
function isPackagedLayout() {
  try {
    return fs.existsSync(path.join(PACKAGED_ROOT, 'src', 'bridge.js'));
  } catch {
    return false;
  }
}

export const LLBOT_DEFAULT_WEBUI_PORT = 3080;
export const LLBOT_PORT_SCAN_SPAN = 20;
export const LLBOT_START_TIMEOUT_MS = 30_000;
export const LLBOT_PROBE_TIMEOUT_MS = 700;
export const LLBOT_START_POLL_MS = 200;
export const LLBOT_STOP_TIMEOUT_MS = 6_000;
export const LLBOT_LOG_MAX_BYTES = 1024 * 1024;
export const LLBOT_LOG_TAIL_BYTES = 64 * 1024;
export const LLBOT_LOG_MAX_LINES = 1000;
export const LLBOT_STATE_VERSION = 1;
export const LLBOT_STATE_FILENAME = 'llbot-desktop.json';
export const LLBOT_OWNER_TAG = 'surfcore-desktop';

export const LLBOT_CODES = Object.freeze({
  BUILTIN_MISSING: 'LLBOT_BUILTIN_MISSING',
  BUILTIN_CORRUPT: 'LLBOT_BUILTIN_CORRUPT',
  NODE_MISSING: 'LLBOT_NODE_MISSING',
  NO_PORT: 'LLBOT_NO_PORT',
  START_FAILED: 'LLBOT_START_FAILED',
  START_ABORTED: 'LLBOT_START_ABORTED',
  START_TIMEOUT: 'LLBOT_START_TIMEOUT',
  EXITED: 'LLBOT_EXITED',
  UNRESPONSIVE: 'LLBOT_UNRESPONSIVE',
  STOP_FAILED: 'LLBOT_STOP_FAILED',
  NOT_OWNED: 'LLBOT_NOT_OWNED',
  STATE_WRITE_FAILED: 'LLBOT_STATE_WRITE_FAILED',
  LOGS_FAILED: 'LLBOT_LOGS_FAILED',
  STATUS_FAILED: 'LLBOT_STATUS_FAILED',
});

export const LLBOT_BUILTIN_HINT = '请重新安装或重新解压完整的 SurfCore 桌面版（安装目录下应有 resources/app/vendor/llbot/cli）；开发者请确认 desktop/vendor/llbot/cli 存在且完整。';
export const LLBOT_NODE_HINT = '请重新解压完整安装包（应带 runtime/node/node.exe），或安装 Node.js 22 后重试。';
export const LLBOT_PLUGIN_HINT = '内置底座已启动，但 OneBot 11 / NT Protocol 插件尚未就绪：点击「打开 WebUI」→ 在插件市场安装并启用缺失插件；QQ 登录需在官方 QQ 客户端完成，并按插件要求填写 Auth Token。';
export const LLBOT_EXITED_HINT = '点击「重试启动」；若仍退出，请查看日志（/dsh-surfcore/api/desktop/llbot/logs）与 WebUI 端口是否被占用；若你在别处手动运行过 LLBot，请先关闭那个实例（本程序不会接管或结束非本程序启动的进程）。';

function errorMessage(error) {
  if (!error) return '未知错误';
  if (typeof error === 'string') return error;
  return error.message || String(error);
}

function validPortNumber(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : null;
}

function positiveNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    let timer = null;
    const done = () => {
      if (timer) clearTimeout(timer);
      if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', done);
      resolve();
    };
    timer = setTimeout(done, ms);
    if (signal && typeof signal.addEventListener === 'function') {
      if (signal.aborted) return done();
      signal.addEventListener('abort', done, { once: true });
    }
  });
}

function firstExisting(candidates, predicate) {
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      if (predicate(candidate)) return candidate;
    } catch { /* 忽略不可访问的候选路径 */ }
  }
  return null;
}

/**
 * 解析内置 CLI 与数据/状态/日志路径。
 * 数据根：options.dataDir → SURFCORE_DATA_DIR → SURFCORE_HOME → 便携态 appRoot / 开发态仓库根。
 * 所有 LLBot 运行数据一律落在 `<dataRoot>/state/llbot` 下，不落仓库根/安装根。
 */
export function resolveLLBotPaths(options = {}) {
  const env = options.env && typeof options.env === 'object' ? options.env : process.env;
  const packaged = isPackagedLayout();
  const dataRoot = path.resolve(String(
    options.dataDir || env.SURFCORE_DATA_DIR || env.SURFCORE_HOME || (packaged ? PACKAGED_ROOT : REPO_ROOT),
  ));
  const workDir = path.join(dataRoot, 'state', 'llbot');
  const llbotDataDir = path.join(workDir, 'data');
  const stateFile = path.join(dataRoot, 'state', LLBOT_STATE_FILENAME);
  const logFile = path.join(workDir, 'logs', 'host-llbot.log');

  const appRoot = options.appRoot ? path.resolve(String(options.appRoot)) : '';
  // 显式传入的 cliDir / nodePath 是权威覆盖：即使不存在也不再回退到其他候选，
  // 这样「内置 CLI 缺失 / node 缺失」才会如实报错，而不是悄悄换一份副本启动。
  const cliCandidates = [];
  if (options.cliDir) {
    cliCandidates.push(path.resolve(String(options.cliDir)));
  } else {
    if (appRoot) {
      cliCandidates.push(path.join(appRoot, 'vendor', 'llbot', 'cli'));
      cliCandidates.push(path.join(appRoot, 'desktop', 'vendor', 'llbot', 'cli'));
    }
    cliCandidates.push(path.join(PACKAGED_ROOT, 'vendor', 'llbot', 'cli'));
    if (!packaged) cliCandidates.push(path.join(REPO_ROOT, 'desktop', 'vendor', 'llbot', 'cli'));
    cliCandidates.push(path.join(dataRoot, 'vendor', 'llbot', 'cli'));
  }
  const cliDir = options.cliDir ? cliCandidates[0] : (firstExisting(cliCandidates, (p) => fs.statSync(p).isDirectory()) || cliCandidates[0]);

  const nodeCandidates = [];
  let nodePath = null;
  if (options.nodePath) {
    const explicitNode = path.resolve(String(options.nodePath));
    try { nodePath = fs.statSync(explicitNode).isFile() ? explicitNode : null; } catch { nodePath = null; }
  } else {
    if (env.SURFCORE_NODE_EXE) nodeCandidates.push(String(env.SURFCORE_NODE_EXE));
    if (env.DSH_NODE) nodeCandidates.push(String(env.DSH_NODE));
    for (const base of [appRoot, dataRoot, PACKAGED_ROOT, ...(packaged ? [] : [REPO_ROOT])]) {
      if (!base) continue;
      nodeCandidates.push(path.join(base, 'runtime', 'node', 'node.exe'));
      nodeCandidates.push(path.join(base, 'desktop', 'runtime', 'node', 'node.exe'));
    }
    // 开发机 / 源码方式直接跑宿主时才回退到当前 node；Electron 主进程里 process.execPath 是 electron.exe，不能当 node 用。
    if (!process.versions.electron) nodeCandidates.push(process.execPath);
    nodePath = firstExisting(nodeCandidates, (p) => fs.statSync(p).isFile());
  }

  const binDir = path.join(cliDir, 'bin', 'llbot');
  return {
    packaged,
    dataRoot,
    workDir,
    llbotDataDir,
    stateFile,
    logFile,
    cliDir,
    nodePath,
    entry: path.join(binDir, 'llbot.js'),
    core: path.join(binDir, 'llbot-core.js'),
    managerEntry: path.join(binDir, 'llbot-manager.js'),
    packageJson: path.join(binDir, 'package.json'),
    webuiDir: path.join(binDir, 'webui'),
  };
}

/** 检查内置 CLI 与 node 是否齐全；不抛异常。 */
export function inspectLLBotInstall(paths) {
  const dirOk = (() => { try { return fs.statSync(paths.cliDir).isDirectory(); } catch { return false; } })();
  if (!dirOk) {
    return { ok: false, code: LLBOT_CODES.BUILTIN_MISSING, version: null, error: `未找到内置 LLBot CLI（${paths.cliDir}）`, hint: LLBOT_BUILTIN_HINT };
  }
  const missing = [];
  for (const [label, file] of [['llbot.js', paths.entry], ['llbot-core.js', paths.core], ['package.json', paths.packageJson]]) {
    let fileOk = false;
    try { fileOk = fs.statSync(file).isFile(); } catch { fileOk = false; }
    if (!fileOk) missing.push(label);
  }
  if (missing.length) {
    return { ok: false, code: LLBOT_CODES.BUILTIN_CORRUPT, version: null, error: `内置 LLBot CLI 不完整，缺少：${missing.join('、')}（${paths.cliDir}）`, hint: LLBOT_BUILTIN_HINT };
  }
  let version = null;
  try {
    const pkg = JSON.parse(fs.readFileSync(paths.packageJson, 'utf8'));
    version = typeof pkg?.version === 'string' && pkg.version ? pkg.version : null;
  } catch {
    version = null;
  }
  if (!version) {
    return { ok: false, code: LLBOT_CODES.BUILTIN_CORRUPT, version: null, error: `内置 LLBot CLI 的 package.json 无法解析或缺少版本号（${paths.packageJson}）`, hint: LLBOT_BUILTIN_HINT };
  }
  let nodeOk = false;
  try { nodeOk = !!paths.nodePath && fs.statSync(paths.nodePath).isFile(); } catch { nodeOk = false; }
  if (!nodeOk) {
    return { ok: false, code: LLBOT_CODES.NODE_MISSING, version, error: '未找到可用于启动内置 LLBot 的 node.exe（runtime/node/node.exe）', hint: LLBOT_NODE_HINT };
  }
  return { ok: true, code: '', version, error: '', hint: '' };
}

/** 读 `<dataDir>/state/llbot/data/instances/<inst>/plugins.json`，判断 OneBot 11 / NT Protocol 插件是否已启用。 */
export function readLLBotPlugins(llbotDataDir, instance) {
  const result = { onebot11: false, ntProtocol: false };
  const inspectDir = (dir) => {
    let raw;
    try { raw = fs.readFileSync(path.join(dir, 'plugins.json'), 'utf8'); } catch { return; }
    let parsed;
    try { parsed = JSON.parse(raw); } catch { return; }
    const entries = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === 'object' && Array.isArray(parsed.plugins) ? parsed.plugins : []);
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const id = String(entry.name || entry.id || entry.package || '').trim().toLowerCase();
      if (!id) continue;
      const enabled = entry.disabled !== true && entry.enabled !== false;
      if (!enabled) continue;
      if (id.endsWith('plugin-onebot11')) result.onebot11 = true;
      if (id.endsWith('plugin-nt-protocol') || id === 'builtin:nt-protocol') result.ntProtocol = true;
    }
  };
  try {
    const instancesDir = path.join(llbotDataDir, 'instances');
    const wanted = path.join(instancesDir, String(instance || 'default'));
    let dirs = [];
    try {
      if (fs.statSync(wanted).isDirectory()) dirs = [wanted];
    } catch { /* 目录还没建 */ }
    if (!dirs.length) {
      try {
        dirs = fs.readdirSync(instancesDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(instancesDir, d.name));
      } catch { dirs = []; }
    }
    for (const dir of dirs) inspectDir(dir);
  } catch { /* 插件状态读不到就当未安装，不抛异常 */ }
  return result;
}

function readStateFile(stateFile) {
  let raw;
  try {
    raw = fs.readFileSync(stateFile, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    return { corrupt: true };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { corrupt: true };
    return parsed;
  } catch {
    return { corrupt: true };
  }
}

function writeStateFile(stateFile, record) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  const tmp = `${stateFile}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, stateFile);
  } catch (error) {
    try { fs.unlinkSync(tmp); } catch { /* 忽略清理失败 */ }
    throw error;
  }
}

/** 只有状态文件里记的 pid 仍等于给定 pid 时才删（防止误删别人刚写的新状态）。 */
function removeStateFileIfPid(stateFile, pid) {
  try {
    const state = readStateFile(stateFile);
    if (!state || state.corrupt) return;
    if (pid != null && Number(state.pid) !== Number(pid)) return;
    fs.unlinkSync(stateFile);
  } catch { /* 状态文件不存在/被占用：下次会按陈旧状态清理 */ }
}

function removeStateFile(stateFile) {
  try { fs.unlinkSync(stateFile); } catch { /* ignore */ }
}

/**
 * 把一次启动失败记进状态文件（owned:false + lastFailure），让之后 GET /status 仍能看到
 * 「上次启动失败」的 code/error/hint，而不是只留在 auto-start 的 console 里。下一次启动/停止会清掉它。
 */
function persistFailure(paths, code, error, hint) {
  try {
    writeStateFile(paths.stateFile, {
      version: LLBOT_STATE_VERSION,
      owner: LLBOT_OWNER_TAG,
      owned: false,
      pid: null,
      port: null,
      lastFailure: { code, error, hint, at: new Date().toISOString() },
    });
  } catch { /* 状态文件都写不了时，调用方仍能拿到本次返回的 code/error/hint */ }
}

export function isProcessAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0);
    return true;
  } catch (error) {
    return !!error && error.code === 'EPERM';
  }
}

/** 探活内置 LLBot 的 WebUI：有 HTTP 响应（任何 2xx-4xx）即算就绪。 */
function probeWebui(port, timeoutMs = LLBOT_PROBE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let done = false;
    let req = null;
    let timer = null;
    const finish = (value) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      try { if (req) req.destroy(); } catch { /* ignore */ }
      resolve(value);
    };
    try {
      req = http.get({ host: '127.0.0.1', port, path: '/', timeout: timeoutMs }, (res) => {
        res.resume();
        finish(true);
      });
      req.on('timeout', () => finish(false));
      req.on('error', () => finish(false));
      timer = setTimeout(() => finish(false), timeoutMs + 60);
    } catch {
      finish(false);
    }
  });
}

/** 检测 127.0.0.1 上某端口当前能否被监听。 */
export function isPortFree(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    let server;
    try {
      server = net.createServer();
      server.unref();
      server.once('error', () => finish(false));
      server.listen({ host, port, exclusive: true }, () => {
        server.close(() => finish(true));
      });
    } catch {
      finish(false);
    }
  });
}

/** 从 preferred 开始向上最多扫描 span 个端口（含 preferred）；找不到返回 null。 */
export async function chooseLLBotPort(preferred, options = {}) {
  const start = validPortNumber(preferred) || LLBOT_DEFAULT_WEBUI_PORT;
  const span = Math.max(0, Math.min(200, Math.trunc(Number(options.span ?? LLBOT_PORT_SCAN_SPAN)) || 0));
  const isFree = typeof options.isFree === 'function' ? options.isFree : isPortFree;
  const max = Math.min(65535, start + span);
  for (let port = start; port <= max; port += 1) {
    let free = false;
    try { free = !!(await isFree(port)); } catch { free = false; }
    if (free) return port;
  }
  return null;
}

function resolvePreferredPort(paths, options) {
  const explicit = validPortNumber(options.webuiPort);
  if (explicit) return explicit;
  // 用户配置：<dataRoot>/config.json 的 qq.llbot.webuiPort（桌面宿主 dataRoot === appRoot）。
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(paths.dataRoot, 'config.json'), 'utf8'));
    const configured = validPortNumber(cfg?.qq?.llbot?.webuiPort);
    if (configured) return configured;
  } catch { /* 未配置 / 损坏时用默认值 */ }
  // 上次运行 LLBot 生成的 manager.json 里的 gateway.port（cwd 数据目录里的相对路径 data/）。
  try {
    const managerJson = JSON.parse(fs.readFileSync(path.join(paths.llbotDataDir, 'manager.json'), 'utf8'));
    const stored = validPortNumber(managerJson?.gateway?.port);
    if (stored) return stored;
  } catch { /* 首次运行还没有 manager.json */ }
  return LLBOT_DEFAULT_WEBUI_PORT;
}

function pluginsMessageFor(plugins) {
  const missing = [];
  if (!plugins.onebot11) missing.push('OneBot 11');
  if (!plugins.ntProtocol) missing.push('NT Protocol');
  return missing.length ? `插件未安装：${missing.join('、')}` : '';
}

function buildBaseSnapshot(paths, options) {
  const install = inspectLLBotInstall(paths);
  const plugins = readLLBotPlugins(paths.llbotDataDir, options.instance);
  const pluginsReady = plugins.onebot11 === true && plugins.ntProtocol === true;
  const snapshot = {
    ok: true,
    builtin: true,
    available: false,
    state: 'missing',
    owned: false,
    pid: null,
    port: null,
    webuiUrl: '',
    webuiPort: resolvePreferredPort(paths, options),
    version: install.version ?? null,
    dataDir: paths.llbotDataDir,
    workDir: paths.workDir,
    cliDir: paths.cliDir,
    nodePath: paths.nodePath ?? '',
    stateFile: paths.stateFile,
    logFile: paths.logFile,
    plugins: { onebot11: plugins.onebot11 === true, ntProtocol: plugins.ntProtocol === true },
    pluginsReady,
    pluginsMessage: pluginsReady ? '' : pluginsMessageFor(plugins),
    code: '',
    error: '',
    hint: '',
    startedAt: null,
    updatedAt: new Date().toISOString(),
  };
  if (!install.ok) {
    snapshot.code = install.code;
    snapshot.error = install.error;
    snapshot.hint = install.hint;
    return snapshot;
  }
  snapshot.available = true;
  snapshot.state = 'stopped';
  return snapshot;
}

async function buildSnapshot(options = {}) {
  const paths = resolveLLBotPaths(options);
  const snapshot = buildBaseSnapshot(paths, options);
  if (!snapshot.available) return snapshot;

  const state = readStateFile(paths.stateFile);
  if (state && state.corrupt) {
    removeStateFile(paths.stateFile);
  } else if (state && state.owned !== true && state.lastFailure && typeof state.lastFailure === 'object') {
    // 上一次启动失败留下的记录（没有存活的 owned 进程）：给 UI 一个可见、可行动的 failed 状态。
    const lf = state.lastFailure;
    snapshot.state = 'failed';
    snapshot.code = typeof lf.code === 'string' && lf.code ? lf.code : LLBOT_CODES.START_FAILED;
    snapshot.error = typeof lf.error === 'string' && lf.error ? lf.error : '内置 LLBot 上次启动失败';
    snapshot.hint = typeof lf.hint === 'string' && lf.hint ? lf.hint : LLBOT_EXITED_HINT;
  } else if (state && state.owned === true && Number.isInteger(state.pid) && state.pid > 0) {
    const pid = state.pid;
    if (!isProcessAlive(pid)) {
      removeStateFileIfPid(paths.stateFile, pid);
    } else {
      const port = validPortNumber(state.port);
      snapshot.owned = true;
      snapshot.pid = pid;
      snapshot.startedAt = typeof state.startedAt === 'string' ? state.startedAt : null;
      if (!port) {
        snapshot.state = 'failed';
        snapshot.code = LLBOT_CODES.UNRESPONSIVE;
        snapshot.error = `内置 LLBot 的状态记录缺少有效端口（PID ${pid}）`;
        snapshot.hint = '点击「重启」重新拉起内置底座；若仍失败，请查看日志（/dsh-surfcore/api/desktop/llbot/logs）。';
      } else if (await probeWebui(port, positiveNumber(options.probeTimeoutMs, LLBOT_PROBE_TIMEOUT_MS))) {
        if (isProcessAlive(pid)) {
          snapshot.state = 'running';
          snapshot.port = port;
          snapshot.webuiUrl = `http://127.0.0.1:${port}`;
        } else {
          removeStateFileIfPid(paths.stateFile, pid);
        }
      } else {
        const startedMs = Date.parse(state.startedAt || '');
        const age = Number.isFinite(startedMs) ? Date.now() - startedMs : Infinity;
        const grace = positiveNumber(options.timeoutMs, LLBOT_START_TIMEOUT_MS);
        snapshot.port = port;
        if (age >= 0 && age < grace) {
          snapshot.state = 'starting';
        } else {
          snapshot.state = 'failed';
          snapshot.code = LLBOT_CODES.UNRESPONSIVE;
          snapshot.error = `内置 LLBot 进程仍在运行（PID ${pid}），但 WebUI 端口 ${port} 未响应`;
          snapshot.hint = '点击「重启」重新拉起内置底座；若仍失败，请查看日志（/dsh-surfcore/api/desktop/llbot/logs）。';
        }
      }
    }
  }

  if (snapshot.state === 'stopped' && ensureInflight.has(paths.stateFile)) snapshot.state = 'starting';
  if (snapshot.state === 'running' || snapshot.state === 'starting') {
    snapshot.hint = snapshot.pluginsReady ? '' : LLBOT_PLUGIN_HINT;
  }
  snapshot.updatedAt = new Date().toISOString();
  return snapshot;
}

async function safeSnapshot(options = {}) {
  try {
    return await buildSnapshot(options);
  } catch (error) {
    let paths = null;
    try { paths = resolveLLBotPaths(options); } catch { /* ignore */ }
    return {
      ok: true,
      builtin: true,
      available: false,
      state: 'failed',
      owned: false,
      pid: null,
      port: null,
      webuiUrl: '',
      webuiPort: LLBOT_DEFAULT_WEBUI_PORT,
      version: null,
      dataDir: paths?.llbotDataDir || '',
      workDir: paths?.workDir || '',
      cliDir: paths?.cliDir || '',
      nodePath: paths?.nodePath || '',
      plugins: { onebot11: false, ntProtocol: false },
      pluginsReady: false,
      pluginsMessage: '插件未安装：OneBot 11、NT Protocol',
      code: LLBOT_CODES.STATUS_FAILED,
      error: `读取内置 LLBot 状态失败：${errorMessage(error)}`,
      hint: '请查看宿主日志后重试；若仍失败，请重启 SurfCore。',
      startedAt: null,
      logFile: paths?.logFile || '',
      updatedAt: new Date().toISOString(),
    };
  }
}

/**
 * 读取状态（只读、永不抛异常）。
 * 返回 ok:true 表示“读取成功”，available/state/code/error/hint 描述底座是否可用/运行。
 */
export async function getLLBotStatus(options = {}) {
  return safeSnapshot(options);
}

/** 与 getLLBotStatus 同义的别名（宿主/测试沿用 snowluma 的 snapshot 命名）。 */
export const getLLBotSnapshot = getLLBotStatus;

/** 进行中的 ensure/stop/restart，按状态文件路径（数据根）去重。 */
const ensureInflight = new Map();
const ensureAborts = new Map();
const stopInflight = new Map();
const restartInflight = new Map();

function failView(snapshot, code, error, hint, state) {
  return {
    ...snapshot,
    ok: false,
    code: code || LLBOT_CODES.START_FAILED,
    error: error || '内置 LLBot 启动失败',
    hint: hint || LLBOT_EXITED_HINT,
    state: state || snapshot.state,
    owned: false,
    pid: null,
    webuiUrl: '',
  };
}

function failAndPersist(paths, snapshot, code, error, hint) {
  persistFailure(paths, code, error, hint);
  return failView(snapshot, code, error, hint, 'failed');
}

function rotateLogIfNeeded(logFile, maxBytes = LLBOT_LOG_MAX_BYTES) {
  try {
    const stat = fs.statSync(logFile);
    if (stat.size > maxBytes) fs.writeFileSync(logFile, '');
  } catch { /* 文件不存在或读不到：后面 openSync 会给出真正的错误 */ }
}

async function stopProcessTree(pid, timeoutMs = LLBOT_STOP_TIMEOUT_MS) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return true;
  if (!isProcessAlive(n)) return true;
  if (process.platform === 'win32') {
    try {
      spawnSync('taskkill', ['/PID', String(n), '/T', '/F'], { windowsHide: true, timeout: Math.min(timeoutMs, 8000), stdio: 'ignore' });
    } catch { /* 后面靠 isProcessAlive 判断 */ }
  } else {
    try { process.kill(n, 'SIGTERM'); } catch { /* ignore */ }
    const softDeadline = Date.now() + Math.min(timeoutMs, 2000);
    while (Date.now() < softDeadline && isProcessAlive(n)) await sleep(100);
    if (isProcessAlive(n)) { try { process.kill(n, 'SIGKILL'); } catch { /* ignore */ } }
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isProcessAlive(n)) return true;
    await sleep(100);
  }
  return !isProcessAlive(n);
}

/**
 * 默认的“这个 pid 是不是我们启动的 LLBot”校验：读该进程命令行，必须指向本程序内置 CLI 的入口脚本。
 * Windows 用 PowerShell/CIM 取 CommandLine（失败则退回 tasklist 的映像名粗校验）；POSIX 读 /proc。
 */
export function defaultVerifyOwnedProcess(pid, state, paths) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  const normalize = (value) => String(value || '').toLowerCase().replace(/\//g, '\\');
  const entry = normalize(state?.entry || paths.entry);
  const cliDir = normalize(paths.cliDir);
  const lowerEntry = entry.toLowerCase();
  if (process.platform === 'win32') {
    let commandLine = '';
    try {
      // windowsHide 下 PowerShell 的 stdout 会退回系统 OEM 代码页（本机是 GBK），Node 按 UTF-8 解码时中文路径会变成乱码，
      // 导致 command line 匹配失败、把自家进程误判成“不是我们启动的”。先强制 stdout 用 UTF-8。
      const script = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ErrorActionPreference='SilentlyContinue'; $p = Get-CimInstance Win32_Process -Filter "ProcessId=${n}"; if ($p) { $p.CommandLine }`;
      commandLine = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', timeout: 5000, windowsHide: true }) || '';
    } catch { commandLine = ''; }
    const normalized = normalize(commandLine).trim();
    if (normalized) return normalized.includes(lowerEntry) || (normalized.includes('llbot.js') && normalized.includes(cliDir.toLowerCase()));
    try {
      const out = execFileSync('tasklist', ['/FI', `PID eq ${n}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', timeout: 3000, windowsHide: true }) || '';
      const match = /^"([^"]+)"/.exec(String(out).trim());
      if (match) return /^(node|llbot|luckylillia)/i.test(match[1]);
    } catch { /* ignore */ }
    return false;
  }
  try {
    const cmd = fs.readFileSync(`/proc/${n}/cmdline`, 'utf8');
    const normalized = normalize(cmd);
    return normalized.includes(lowerEntry) || (normalized.includes('llbot.js') && normalized.includes(cliDir.toLowerCase()));
  } catch {
    return false;
  }
}

async function doEnsureLLBot(options, paths, signal) {
  const before = await buildSnapshot(options);
  if (!before.available) {
    return { ...before, ok: false, code: before.code || LLBOT_CODES.BUILTIN_MISSING, error: before.error, hint: before.hint };
  }
  if (before.state === 'running' || before.state === 'starting') return before;
  if (before.state === 'failed' && before.owned === true) {
    // 进程还活着但 WebUI 不响应：不重复拉起第二个实例，交给「重启」先清掉它。
    return { ...before, ok: false, code: before.code || LLBOT_CODES.UNRESPONSIVE, error: before.error, hint: before.hint };
  }
  if (signal.aborted) {
    return failView(before, LLBOT_CODES.START_ABORTED, '启动被停止请求取消', '已取消本次内置 LLBot 启动；需要时可重新点击「启动」。', 'failed');
  }

  const span = Math.trunc(Number(options.portScanSpan ?? LLBOT_PORT_SCAN_SPAN));
  const port = await chooseLLBotPort(before.webuiPort, { span: Number.isFinite(span) ? span : LLBOT_PORT_SCAN_SPAN });
  if (!port) {
    const range = `${before.webuiPort}–${Math.min(65535, before.webuiPort + Math.max(0, Number.isFinite(span) ? span : LLBOT_PORT_SCAN_SPAN))}`;
    return failAndPersist(paths, before, LLBOT_CODES.NO_PORT, `内置 LLBot 的 WebUI 端口不可用（${range} 全部被占用）`, '请关闭占用这些端口的程序，或在 config.json 的 qq.llbot.webuiPort 换一个端口后重试。');
  }

  try {
    fs.mkdirSync(paths.workDir, { recursive: true });
    fs.mkdirSync(path.dirname(paths.logFile), { recursive: true });
  } catch (error) {
    return failAndPersist(paths, before, LLBOT_CODES.START_FAILED, `无法创建内置 LLBot 数据目录（${paths.workDir}）：${errorMessage(error)}`, '请检查数据目录的写权限（或安全软件拦截）后重试。');
  }

  let logFd;
  try {
    rotateLogIfNeeded(paths.logFile);
    logFd = fs.openSync(paths.logFile, 'a');
  } catch (error) {
    return failAndPersist(paths, before, LLBOT_CODES.START_FAILED, `无法打开内置 LLBot 日志文件（${paths.logFile}）：${errorMessage(error)}`, '请检查数据目录的写权限（或安全软件拦截）后重试。');
  }

  let child;
  let spawnError = null;
  let exited = false;
  let exitCode = null;
  let exitSignal = null;
  const childEnv = { ...process.env, ...(options.childEnv && typeof options.childEnv === 'object' ? options.childEnv : {}), LLBOT_WEBUI_HOST: '127.0.0.1' };
  try {
    // `--parent-pid` 是 LLBot supervisor 自带的孤儿保护：宿主进程意外消失时它会自行退出，
    // 不会留下一个没人管的底座占着端口与数据目录。
    child = spawn(paths.nodePath, [paths.entry, '--webui-port', String(port), `--parent-pid=${process.pid}`], {
      cwd: paths.workDir,
      env: childEnv,
      windowsHide: true,
      stdio: ['ignore', logFd, logFd],
    });
  } catch (error) {
    spawnError = error;
  }
  try { fs.closeSync(logFd); } catch { /* ignore */ }

  if (!child) {
    return failAndPersist(paths, before, LLBOT_CODES.START_FAILED, `无法启动内置 LLBot 进程：${errorMessage(spawnError)}`, '请检查 runtime/node/node.exe 与 vendor/llbot/cli 是否完整，以及安全软件是否拦截了子进程。');
  }

  child.on('error', (error) => { spawnError = error; });
  child.once('exit', (code, sig) => {
    exited = true;
    exitCode = code;
    exitSignal = sig;
    if (child.pid) removeStateFileIfPid(paths.stateFile, child.pid);
  });

  // 等 spawn 成功（有 pid）或失败（error）。
  await new Promise((resolve) => {
    if (child.pid) { resolve(); return; }
    let settled = false;
    const done = () => { if (!settled) { settled = true; resolve(); } };
    child.once('spawn', done);
    child.once('error', done);
    setTimeout(done, 2000);
  });
  if (!child.pid) {
    return failAndPersist(paths, before, LLBOT_CODES.START_FAILED, `无法启动内置 LLBot 进程：${errorMessage(spawnError || new Error('子进程没有 pid'))}`, '请检查 runtime/node/node.exe 与 vendor/llbot/cli 是否完整，以及安全软件是否拦截了子进程。');
  }

  const startedAt = new Date().toISOString();
  const record = {
    version: LLBOT_STATE_VERSION,
    owner: LLBOT_OWNER_TAG,
    owned: true,
    pid: child.pid,
    port,
    host: '127.0.0.1',
    startedAt,
    cliDir: paths.cliDir,
    entry: paths.entry,
    workDir: paths.workDir,
    node: path.basename(paths.nodePath),
    ...(options.instance ? { instance: String(options.instance) } : {}),
  };
  try {
    writeStateFile(paths.stateFile, record);
  } catch (error) {
    await stopProcessTree(child.pid);
    const snapshot = await buildSnapshot(options);
    return failView(snapshot, LLBOT_CODES.STATE_WRITE_FAILED, `写入内置 LLBot 状态文件失败（${paths.stateFile}）：${errorMessage(error)}`, '请检查 state 目录的写权限后重试。', 'failed');
  }

  const timeoutMs = positiveNumber(options.timeoutMs, LLBOT_START_TIMEOUT_MS);
  const probeTimeout = positiveNumber(options.probeTimeoutMs, LLBOT_PROBE_TIMEOUT_MS);
  const pollMs = positiveNumber(options.pollMs, LLBOT_START_POLL_MS);
  const deadline = Date.now() + timeoutMs;
  let ready = false;
  let aborted = false;
  while (Date.now() < deadline) {
    if (signal.aborted) { aborted = true; break; }
    if (exited) break;
    if (await probeWebui(port, probeTimeout)) { ready = true; break; }
    if (exited) break;
    await sleep(Math.min(pollMs, Math.max(10, deadline - Date.now())), signal);
  }

  if (ready && !exited) return buildSnapshot(options);

  if (exited) {
    removeStateFileIfPid(paths.stateFile, child.pid);
    const exitText = `LLBot 进程提前退出（exitCode=${exitCode ?? 'null'}${exitSignal ? `，signal=${exitSignal}` : ''}）`;
    persistFailure(paths, LLBOT_CODES.EXITED, exitText, LLBOT_EXITED_HINT);
    const snapshot = await buildSnapshot(options);
    return failView(snapshot, LLBOT_CODES.EXITED, exitText, LLBOT_EXITED_HINT, 'failed');
  }
  if (aborted) {
    await stopProcessTree(child.pid);
    removeStateFileIfPid(paths.stateFile, child.pid);
    const snapshot = await buildSnapshot(options);
    return failView(snapshot, LLBOT_CODES.START_ABORTED, '启动被停止请求取消', '已取消本次内置 LLBot 启动；需要时可重新点击「启动」。', 'failed');
  }

  await stopProcessTree(child.pid);
  removeStateFileIfPid(paths.stateFile, child.pid);
  const timeoutText = `内置 LLBot 在 ${Math.round(timeoutMs / 1000)} 秒内未就绪（WebUI 端口 ${port} 无响应），已结束该进程`;
  const timeoutHint = '请查看日志（/dsh-surfcore/api/desktop/llbot/logs）确认原因（端口/杀毒拦截/CLI 损坏），然后点击「重试启动」。';
  persistFailure(paths, LLBOT_CODES.START_TIMEOUT, timeoutText, timeoutHint);
  const snapshot = await buildSnapshot(options);
  return failView(snapshot, LLBOT_CODES.START_TIMEOUT, timeoutText, timeoutHint, 'failed');
}

/**
 * 确保内置 LLBot 在运行（幂等、并发去重）：
 * - 已 running/starting → 直接返回当前状态；
 * - 未运行 → 选空闲端口、写状态、异步拉起并轮询 WebUI 就绪，直到超时/子进程退出/被 stop 取消；
 * - CLI 缺失/损坏、端口耗尽、提前退出等 → `{ok:false,code,error,hint}`，不抛异常。
 */
export async function ensureLLBot(options = {}) {
  let paths;
  try {
    paths = resolveLLBotPaths(options);
  } catch (error) {
    return { ok: false, builtin: true, available: false, state: 'failed', owned: false, pid: null, port: null, webuiUrl: '', code: LLBOT_CODES.STATUS_FAILED, error: `无法解析内置 LLBot 路径：${errorMessage(error)}`, hint: LLBOT_BUILTIN_HINT };
  }
  const key = paths.stateFile;
  const existing = ensureInflight.get(key);
  if (existing) return existing;

  const controller = new AbortController();
  let promise;
  promise = (async () => {
    try {
      return await doEnsureLLBot(options, paths, controller.signal);
    } catch (error) {
      const errorText = `启动内置 LLBot 失败：${errorMessage(error)}`;
      const hint = '请查看日志（/dsh-surfcore/api/desktop/llbot/logs）后重试；若仍失败，请重启 SurfCore。';
      persistFailure(paths, LLBOT_CODES.START_FAILED, errorText, hint);
      const snapshot = await safeSnapshot(options);
      return failView(snapshot, LLBOT_CODES.START_FAILED, errorText, hint, 'failed');
    } finally {
      if (ensureAborts.get(key)?.controller === controller) ensureAborts.delete(key);
      if (ensureInflight.get(key) === promise) ensureInflight.delete(key);
    }
  })();
  ensureInflight.set(key, promise);
  ensureAborts.set(key, { controller });
  return promise;
}

/** 兼容命名：start 与 ensure 同义。 */
export const startLLBot = ensureLLBot;

async function doStopLLBot(options, paths) {
  const state = readStateFile(paths.stateFile);
  if (!state) return buildSnapshot(options);
  if (state.corrupt) {
    removeStateFile(paths.stateFile);
    return buildSnapshot(options);
  }
  const pid = Number(state.pid);
  const pidValid = Number.isInteger(pid) && pid > 0;
  if (state.owned !== true) {
    if (pidValid && isProcessAlive(pid)) {
      const snapshot = await buildSnapshot(options);
      return {
        ...snapshot,
        ok: false,
        state: 'failed',
        code: LLBOT_CODES.NOT_OWNED,
        error: `状态文件记录的 LLBot 进程（PID ${pid}）不是由 SurfCore 启动的（owned=false），未停止它`,
        hint: '请到你自行启动 LLBot 的终端/窗口关闭它；本程序只管理自己启动的内置 LLBot。',
      };
    }
    removeStateFileIfPid(paths.stateFile, pidValid ? pid : null);
    return buildSnapshot(options);
  }
  if (!pidValid || !isProcessAlive(pid)) {
    removeStateFileIfPid(paths.stateFile, pidValid ? pid : null);
    return buildSnapshot(options);
  }

  const verify = typeof options.verifyProcess === 'function' ? options.verifyProcess : defaultVerifyOwnedProcess;
  let ours = false;
  try { ours = !!(await verify(pid, state, paths)); } catch { ours = false; }
  if (!ours) {
    // PID 被系统复用，或记录被伪造/移植：绝不结束不是自己 CLI 的进程，只清理过期状态。
    removeStateFileIfPid(paths.stateFile, pid);
    const snapshot = await buildSnapshot(options);
    return { ...snapshot, ok: true, stopped: false, message: `记录的 PID（${pid}）已不是本程序启动的内置 LLBot 进程，未结束该进程，仅清理过期状态` };
  }

  const stopTimeout = positiveNumber(options.stopTimeoutMs, LLBOT_STOP_TIMEOUT_MS);
  const stopped = await stopProcessTree(pid, stopTimeout);
  if (!stopped) {
    const snapshot = await buildSnapshot(options);
    return {
      ...snapshot,
      ok: false,
      code: LLBOT_CODES.STOP_FAILED,
      error: `已发送结束指令，但内置 LLBot 进程（PID ${pid}）仍在运行`,
      hint: '请在任务管理器结束残留的 llbot / node 进程后重试，或重启电脑。',
    };
  }
  removeStateFileIfPid(paths.stateFile, pid);
  const snapshot = await buildSnapshot(options);
  return { ...snapshot, stopped: true };
}

/**
 * 停止本程序启动的内置 LLBot（幂等、并发去重）。
 * 只会停止状态文件 owned:true 且命令行校验通过（默认校验指向内置 CLI）的进程；
 * 外部/非 owned 的进程返回 `{ok:false, code:'LLBOT_NOT_OWNED', error, hint}` 且不会被结束。
 */
export async function stopLLBot(options = {}) {
  let paths;
  try {
    paths = resolveLLBotPaths(options);
  } catch (error) {
    return { ok: false, builtin: true, available: false, state: 'failed', owned: false, pid: null, port: null, webuiUrl: '', code: LLBOT_CODES.STOP_FAILED, error: `无法解析内置 LLBot 路径：${errorMessage(error)}`, hint: '请检查数据目录配置后重试。' };
  }
  const key = paths.stateFile;
  const pendingEnsure = ensureAborts.get(key);
  if (pendingEnsure) {
    try { pendingEnsure.controller.abort(); } catch { /* ignore */ }
    try { await ensureInflight.get(key); } catch { /* ignore */ }
  }
  const existing = stopInflight.get(key);
  if (existing) return existing;
  let promise;
  promise = (async () => {
    try {
      return await doStopLLBot(options, paths);
    } catch (error) {
      const snapshot = await safeSnapshot(options);
      return { ...snapshot, ok: false, code: LLBOT_CODES.STOP_FAILED, error: `停止内置 LLBot 失败：${errorMessage(error)}`, hint: '请在任务管理器结束残留的 llbot / node 进程后重试，或重启电脑。' };
    } finally {
      if (stopInflight.get(key) === promise) stopInflight.delete(key);
    }
  })();
  stopInflight.set(key, promise);
  return promise;
}

/** 重启内置 LLBot：先按“仅停 owned”停止，再 ensure；并发去重。 */
export async function restartLLBot(options = {}) {
  let paths;
  try {
    paths = resolveLLBotPaths(options);
  } catch (error) {
    return { ok: false, builtin: true, available: false, state: 'failed', owned: false, pid: null, port: null, webuiUrl: '', code: LLBOT_CODES.STATUS_FAILED, error: `无法解析内置 LLBot 路径：${errorMessage(error)}`, hint: LLBOT_BUILTIN_HINT };
  }
  const key = paths.stateFile;
  const existing = restartInflight.get(key);
  if (existing) return existing;
  let promise;
  promise = (async () => {
    try {
      const before = await getLLBotStatus(options);
      if (!before.available) return { ...before, ok: false, code: before.code || LLBOT_CODES.BUILTIN_MISSING, error: before.error, hint: before.hint };
      const state = readStateFile(paths.stateFile);
      const needsStop = before.state === 'running' || before.state === 'starting' || before.state === 'failed'
        || (state && state.owned === true);
      if (needsStop) {
        const stopped = await stopLLBot(options);
        if (stopped && stopped.ok === false) {
          if (stopped.code === LLBOT_CODES.NOT_OWNED) return stopped;
          const still = await getLLBotStatus(options);
          if (still.owned === true || still.state === 'running' || still.state === 'starting') return stopped;
        }
      }
      return await ensureLLBot(options);
    } catch (error) {
      const snapshot = await safeSnapshot(options);
      return failView(snapshot, LLBOT_CODES.START_FAILED, `重启内置 LLBot 失败：${errorMessage(error)}`, '请查看日志（/dsh-surfcore/api/desktop/llbot/logs）后重试；若仍失败，请重启 SurfCore。', 'failed');
    } finally {
      if (restartInflight.get(key) === promise) restartInflight.delete(key);
    }
  })();
  restartInflight.set(key, promise);
  return promise;
}

/**
 * 日志脱敏：把 token / password / Authorization 等字段值替换为 ********。
 * 宁可多遮，也不让密钥进接口/界面/诊断。
 */
export function redactLLBotLogText(text) {
  let out = String(text == null ? '' : text);
  out = out.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{4,}/gi, '$1 ********');
  out = out.replace(/\b((?:[A-Za-z0-9_-]*_)?(?:ws[_-]?token|http[_-]?token|access[_-]?token|refresh[_-]?token|auth[_-]?token|token|password|passwd|pwd|secret|api[_-]?key|session[_-]?key|cookie))\b(["']?)(\s*[:=]\s*)("(?:[^"\\]|\\.)*"|'[^']*'|[^\s,;&"'}]+)/gi, '$1$2$3********');
  out = out.replace(/\b(authorization)\b(\s*[:=]\s*)("(?:[^"\\]|\\.)*"|'[^']*'|[^\s,;&"'}]+)/gi, '$1$2********');
  out = out.replace(/([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/gi, '$1$2:********@');
  return out;
}

function readTailFile(file, maxBytes) {
  const stat = fs.statSync(file);
  const size = stat.size;
  const start = Math.max(0, size - maxBytes);
  const length = size - start;
  const buffer = Buffer.alloc(length);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, buffer, 0, length, start);
  } finally {
    fs.closeSync(fd);
  }
  return { text: buffer.toString('utf8'), truncated: start > 0, bytes: size };
}

/**
 * 尾读宿主采集的 LLBot 日志（已脱敏、限行数、限字节）。
 * 返回 `{ok:true,file,lines,text,truncated,bytes,exists}`；失败 `{ok:false,code,error,hint}`。
 */
export async function readLLBotLogs(options = {}) {
  let paths;
  try {
    paths = resolveLLBotPaths(options);
  } catch (error) {
    return { ok: false, code: LLBOT_CODES.LOGS_FAILED, error: `无法解析内置 LLBot 日志路径：${errorMessage(error)}`, hint: '请检查数据目录配置后重试。', lines: [], text: '', file: '' };
  }
  const rawLines = Number(options.lines ?? 200);
  const linesLimit = Math.max(1, Math.min(LLBOT_LOG_MAX_LINES, Number.isFinite(rawLines) ? Math.trunc(rawLines) : 200));
  const maxBytes = Math.max(1024, Math.min(LLBOT_LOG_TAIL_BYTES, positiveNumber(options.maxBytes, LLBOT_LOG_TAIL_BYTES)));
  try {
    if (!fs.existsSync(paths.logFile)) {
      return { ok: true, file: paths.logFile, lines: [], text: '', truncated: false, exists: false, bytes: 0 };
    }
    const tail = readTailFile(paths.logFile, maxBytes);
    let text = redactLLBotLogText(tail.text);
    let lines = text.split(/\r?\n/);
    if (tail.truncated && lines.length > 1) lines = lines.slice(1); // 截断后的第一行可能不完整
    if (lines.length && lines[lines.length - 1] === '') lines = lines.slice(0, -1);
    const limited = lines.slice(-linesLimit);
    const truncated = tail.truncated || limited.length < lines.length;
    text = limited.join('\n');
    return { ok: true, file: paths.logFile, lines: limited, text, truncated, exists: true, bytes: tail.bytes };
  } catch (error) {
    return { ok: false, code: LLBOT_CODES.LOGS_FAILED, error: `读取内置 LLBot 日志失败：${errorMessage(error)}`, hint: '请检查数据目录的读权限后重试；日志文件位于 state/llbot/logs/host-llbot.log。', lines: [], text: '', file: paths.logFile };
  }
}
