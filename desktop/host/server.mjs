/**
 * 独立桌面宿主的 HTTP 服务：
 *   · 宿主页面（desktop/renderer/dist）在 `/`
 *   · SurfCore 插件注册的 /dsh-surfcore/api|ext|health|pet-api 路由按注册顺序分派
 *   · 只监听 127.0.0.1，不暴露到局域网
 *
 * 便携整包布局（分享/打包）：appRoot 就是本包根目录，同时是代码根与数据根——
 * 桥接进程（src/bridge.js）、配置（config.json）、state/、记忆、角色都在同一目录，
 * 插件与 src 里的相对路径（ROOT、QQBOT_ROOT、QQ_CONFIG）因此全部自洽。
 * 开发态（在仓库里直接 electron desktop/）：appRoot = 仓库根 _dev/surfcore。
 * 环境变量在加载插件前设好：SURFCORE_DATA_DIR=数据根、SURFCORE_ROOT=数据根。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHostCtx } from './ctx.mjs';
import * as snowLumaManager from './snowluma.mjs';
import * as llBotManager from './llbot.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 两种布局：仓库里 desktop/host → 上一级 desktop → 再上一级仓库根；
// 打包后 app/host → 上一级 app（里面有 src/bridge.js）。
const REPO_ROOT = fs.existsSync(path.join(__dirname, '..', 'src', 'bridge.js'))
  ? path.resolve(__dirname, '..')
  : path.resolve(__dirname, '..', '..');
const RENDERER_DIR = fs.existsSync(path.join(REPO_ROOT, 'desktop', 'renderer'))
  ? path.resolve(REPO_ROOT, 'desktop', 'renderer')
  : path.resolve(__dirname, '..', 'renderer');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(text);
}

function serveStatic(res, file) {
  let full;
  try {
    full = path.resolve(RENDERER_DIR, file);
    if (full !== RENDERER_DIR && !full.startsWith(RENDERER_DIR + path.sep)) {
      json(res, 403, { ok: false, code: 'static.forbidden', error: '非法路径', hint: '只允许访问桌面页面目录' });
      return;
    }
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      json(res, 404, { ok: false, code: 'static.not-found', error: `找不到 ${file}`, hint: '先在 desktop/ 下执行 npm run build:renderer' });
      return;
    }
  } catch (error) {
    json(res, 500, { ok: false, code: 'static.error', error: String(error?.message ?? error), hint: '检查 desktop/renderer 目录' });
    return;
  }
  const type = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
  fs.createReadStream(full).pipe(res);
}

function matchRoutes(routes, pathname) {
  for (const r of routes) {
    if (r.kind === 'exact') {
      if (pathname === r.path) return r;
    } else if (r.path === '' || pathname === r.path || pathname.startsWith(r.path.endsWith('/') ? r.path : `${r.path}/`)) {
      return r;
    }
  }
  return null;
}

// ── 桌面 UI 状态持久化（/dsh-surfcore/api/desktop/ui-state）──────────────────
// 为什么需要它：桌面宿主每次启动用随机端口（listenPort=0），页面 origin 每次启动都变，
// 而 localStorage 按 origin 隔离 → 单靠 localStorage 在「重启应用/重开窗口」后必丢布局。
// 这里把 UI 状态 { layout, savedAt, appearance?, appearanceSavedAt? } 存到
// <dataDir>/state/desktop-ui-state.json，渲染层启动时 GET 覆盖 localStorage 兜底、保存时同时 POST + 写 localStorage。
export const UI_STATE_PATH = '/dsh-surfcore/api/desktop/ui-state';
export const SNOWLUMA_CONTROL_PATH = '/dsh-surfcore/api/desktop/snowluma';
export const LLBOT_CONTROL_PATH = '/dsh-surfcore/api/desktop/llbot';
export const UI_STATE_MAX_BYTES = 256 * 1024;

function uiStateFail(res, status, code, error, hint) {
  json(res, status, { ok: false, code, error, hint });
}

const UI_STATE_BACKUP_HINT = '把 state/desktop-ui-state.json 改名备份后重试；界面会先按本机缓存或默认值显示。';

function uiStateError(code, message, hint) {
  return Object.assign(new Error(message), { uiStateCode: code, hint });
}

async function readUiState(file, maxBytes) {
  let text;
  try {
    text = await fs.promises.readFile(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw uiStateError('UI_STATE_READ_FAILED', `读取桌面 UI 状态失败：${String(error?.message ?? error)}`,
      '检查宿主数据目录下 state/ 的读权限后重试；不会覆盖已保存状态。');
  }
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw uiStateError('UI_STATE_TOO_LARGE', `已保存的桌面 UI 状态超过 ${Math.round(maxBytes / 1024)} KB 上限`, UI_STATE_BACKUP_HINT);
  }
  let state;
  try {
    state = JSON.parse(text);
  } catch (error) {
    throw uiStateError('UI_STATE_CORRUPT', `已保存的桌面 UI 状态不是合法 JSON：${String(error?.message ?? error)}`, UI_STATE_BACKUP_HINT);
  }
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw uiStateError('UI_STATE_CORRUPT', '已保存的桌面 UI 状态格式不对（期望 JSON 对象）', UI_STATE_BACKUP_HINT);
  }
  return state;
}

/** 读取请求体，超过 maxBytes 立即停止累积并返回 { tooLarge:true }（不把超大 body 全收进内存）。 */
function readBodyLimited(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        settled = true;
        try { req.resume(); } catch { /* ignore */ }
        resolve({ tooLarge: true, text: '' });
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve({ tooLarge: false, text: Buffer.concat(chunks).toString('utf8') });
    });
    req.on('error', (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
  });
}

/**
 * 创建 UI 状态处理器（导出给自测直接起一个 http server 验证，不用启动整个宿主/插件）。
 * · file：状态文件绝对路径（由 startHost 按 dataDir 解析，不硬编码用户目录）
 * · origins：允许的同源 Origin 列表（页面从 http://127.0.0.1:<port> 加载）
 * GET  → {ok:true, state}（文件不存在 state:null）；坏文件/读失败 → 结构化 500，绝不返回空 state 让前端误以为是“没保存过”
 * POST → 浅合并顶层字段；layout / appearance 各自整块替换。串行读-合并-原子写（tmp + rename）。
 */
export function createUiStateHandler({ file, origins = [], maxBytes = UI_STATE_MAX_BYTES } = {}) {
  const allowedOrigins = new Set(origins.map((o) => String(o).replace(/\/$/, '')));
  const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
  // 写盘串行队列：同一文件的并发 POST 若同时在 tmp → rename，Windows 上会互相撞（EPERM/ENOENT）。
  // 每次合并也必须在队列内读取最新状态，否则同时保存布局与外观会把对方字段覆盖掉。
  let writeChain = Promise.resolve();
  return async function handleUiState(req, res) {
    // 只接受本机回环地址来的请求（服务本身只监听 127.0.0.1，这里再兜一层）。
    const remote = String(req.socket?.remoteAddress ?? '');
    if (!loopback.has(remote)) {
      uiStateFail(res, 403, 'UI_STATE_FORBIDDEN', '只接受本机回环地址的 UI 状态请求', '请在 SurfCore 桌面窗口内保存布局。');
      return;
    }
    // 同源校验：浏览器带 Origin 时必须是本宿主页面；Sec-Fetch-Site 不是 same-origin 的跨站请求拒绝。
    const origin = String(req.headers.origin ?? '').replace(/\/$/, '');
    if (origin && !allowedOrigins.has(origin)) {
      uiStateFail(res, 403, 'UI_STATE_ORIGIN', '跨源请求被拒绝：UI 状态只允许 SurfCore 桌面页面读写', '请在 SurfCore 桌面窗口内操作；不需要从其它网页调用这个接口。');
      return;
    }
    const site = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
    if (site && site !== 'same-origin' && site !== 'none') {
      uiStateFail(res, 403, 'UI_STATE_CROSS_SITE', '跨站请求被拒绝：UI 状态只允许 SurfCore 桌面页面读写', '请在 SurfCore 桌面窗口内操作。');
      return;
    }

    if (req.method === 'GET') {
      try {
        json(res, 200, { ok: true, state: await readUiState(file, maxBytes) });
      } catch (error) {
        uiStateFail(res, 500, error.uiStateCode || 'UI_STATE_READ_FAILED', error.message, error.hint || UI_STATE_BACKUP_HINT);
      }
      return;
    }

    if (req.method === 'POST') {
      const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
      if (!contentType.startsWith('application/json')) {
        uiStateFail(res, 415, 'UI_STATE_CONTENT_TYPE', 'UI 状态只接受 application/json', '用 Content-Type: application/json 提交状态对象。');
        return;
      }
      const declared = Number(req.headers['content-length']);
      if (Number.isFinite(declared) && declared > maxBytes) {
        uiStateFail(res, 413, 'UI_STATE_TOO_LARGE', `UI 状态超过 ${Math.round(maxBytes / 1024)} KB 上限（${declared} 字节）`, '布局状态只需要坐标等小数据；请点「重置布局」或清理异常记录后重试。');
        return;
      }
      let raw;
      try {
        raw = await readBodyLimited(req, maxBytes);
      } catch (error) {
        uiStateFail(res, 400, 'UI_STATE_BODY_ABORTED', `读取请求体失败：${String(error?.message ?? error)}`, '重新拖动任意卡片或点「重置布局」重试保存。');
        return;
      }
      if (raw.tooLarge) {
        uiStateFail(res, 413, 'UI_STATE_TOO_LARGE', `UI 状态超过 ${Math.round(maxBytes / 1024)} KB 上限`, '布局状态只需要坐标等小数据；请点「重置布局」或清理异常记录后重试。');
        return;
      }
      let body;
      try {
        body = JSON.parse(raw.text || 'null');
      } catch (error) {
        uiStateFail(res, 400, 'UI_STATE_BAD_JSON', `请求体不是合法 JSON：${String(error?.message ?? error)}`, '渲染层会重新保存完整布局；若反复失败请点「重置布局」后重试。');
        return;
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        uiStateFail(res, 400, 'UI_STATE_BAD_SHAPE', '请求体必须是 JSON 对象（例如 { layout: {...} }）', '渲染层会重新保存完整布局；若反复失败请点「重置布局」后重试。');
        return;
      }
      const dir = path.dirname(file);
      const job = writeChain.then(async () => {
        const previous = await readUiState(file, maxBytes);
        const text = JSON.stringify({ ...previous, ...body });
        if (Buffer.byteLength(text, 'utf8') > maxBytes) {
          const error = uiStateError('UI_STATE_TOO_LARGE', `合并后的 UI 状态超过 ${Math.round(maxBytes / 1024)} KB 上限`,
            '请缩减个性化覆盖项或清理异常布局记录后重试；原数据已保留。');
          error.status = 413;
          throw error;
        }
        const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
        try {
          await fs.promises.mkdir(dir, { recursive: true });
          await fs.promises.writeFile(tmp, text, 'utf8');
          await fs.promises.rename(tmp, file);
        } catch (error) {
          try { await fs.promises.rm(tmp, { force: true }); } catch { /* ignore */ }
          throw error;
        }
      });
      writeChain = job.catch(() => {});
      try {
        await job;
      } catch (error) {
        if (error.uiStateCode && error.uiStateCode !== 'UI_STATE_READ_FAILED') {
          uiStateFail(res, error.status || 500, error.uiStateCode, error.message, error.hint);
        } else {
          uiStateFail(res, 500, 'UI_STATE_WRITE_FAILED', `保存桌面 UI 状态失败：${String(error?.message ?? error)}`, `检查 ${dir} 的读写权限与磁盘空间后重试；原数据未被覆盖。`);
        }
        return;
      }
      json(res, 200, { ok: true });
      return;
    }

    uiStateFail(res, 405, 'UI_STATE_METHOD', '只支持 GET / POST', '用 GET 读取、POST 保存桌面 UI 状态。');
  };
}

/** Host-owned SnowLuma lifecycle API; dependencies are injectable for offline tests. */
export function createSnowLumaControlHandler({
  dataDir, origins = [], manager = snowLumaManager, maxBytes = 16 * 1024,
} = {}) {
  const allowedOrigins = new Set(origins.map((o) => String(o).replace(/\/$/, '')));
  const fail = (res, status, code, error, hint) => json(res, status, { ok: false, code, error, hint });
  const pendingOperations = new Map();
  const once = (kind, operation) => {
    const existing = pendingOperations.get(kind);
    if (existing) return existing;
    const pending = Promise.resolve().then(operation);
    pendingOperations.set(kind, pending);
    pending.finally(() => { if (pendingOperations.get(kind) === pending) pendingOperations.delete(kind); }).catch(() => {});
    return pending;
  };
  return async function handleSnowLuma(req, res) {
    const remote = String(req.socket?.remoteAddress ?? '');
    if (!new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']).has(remote)) {
      fail(res, 403, 'SNOWLUMA_FORBIDDEN', 'SnowLuma 管理接口只接受本机请求', '请在 SurfCore 桌面窗口内操作。'); return;
    }
    const origin = String(req.headers.origin ?? '').replace(/\/$/, '');
    if (req.method === 'POST' && !origin) {
      fail(res, 403, 'SNOWLUMA_ORIGIN_REQUIRED', '缺少 Origin，拒绝 SnowLuma 管理请求', '请从 SurfCore 桌面页面重试。'); return;
    }
    if (origin && !allowedOrigins.has(origin)) {
      fail(res, 403, 'SNOWLUMA_ORIGIN', '跨源 SnowLuma 管理请求被拒绝', '请在 SurfCore 桌面页面内操作。'); return;
    }
    const site = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
    if (site && site !== 'same-origin' && site !== 'none') {
      fail(res, 403, 'SNOWLUMA_CROSS_SITE', '跨站 SnowLuma 管理请求被拒绝', '请在 SurfCore 桌面页面内重试。'); return;
    }
    if (req.method === 'GET') {
      try {
        const snapshot = await manager.getSnowLumaSnapshot({ dataDir });
        json(res, 200, { ok: true, ...snapshot });
      } catch (error) { fail(res, 500, 'SNOWLUMA_STATUS_FAILED', `读取 SnowLuma 状态失败：${String(error?.message ?? error)}`, '检查 SurfCore 数据目录 state/ 权限后重试。'); }
      return;
    }
    if (req.method !== 'POST') {
      fail(res, 405, 'SNOWLUMA_METHOD', '状态只支持 GET，控制操作只支持 POST', '用 GET 查看状态，或 POST 执行 start/stop/restart。'); return;
    }
    const contentType = String(req.headers['content-type'] ?? '');
    if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)
      || (/charset\s*=\s*([^;\s]+)/i.test(contentType) && !/^utf-?8$/i.test(contentType.match(/charset\s*=\s*([^;\s]+)/i)[1]))) {
      fail(res, 415, 'SNOWLUMA_CONTENT_TYPE', 'SnowLuma 控制请求只接受 JSON', '使用 Content-Type: application/json。'); return;
    }
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > maxBytes) { fail(res, 413, 'SNOWLUMA_BODY_TOO_LARGE', 'SnowLuma 控制请求体过大', '请求体应为空 JSON 对象，请重试。'); return; }
    let raw;
    try { raw = await readBodyLimited(req, maxBytes); } catch (error) { fail(res, 400, 'SNOWLUMA_BODY_FAILED', `读取请求体失败：${String(error?.message ?? error)}`, '重新点击操作按钮重试。'); return; }
    if (raw.tooLarge) { fail(res, 413, 'SNOWLUMA_BODY_TOO_LARGE', 'SnowLuma 控制请求体过大', '请求体应为空 JSON 对象，请重试。'); return; }
    let body;
    try { body = JSON.parse(raw.text || '{}'); } catch { fail(res, 400, 'SNOWLUMA_BAD_JSON', '请求体不是合法 JSON', '重新点击操作按钮重试。'); return; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) { fail(res, 400, 'SNOWLUMA_BAD_SHAPE', '请求体必须是 JSON 对象', '提交空对象 {} 后重试。'); return; }
    try {
      let result;
      const action = req.snowLumaAction || body.action;
      if (action === 'start') result = await once('start', () => manager.ensureSnowLuma({ dataDir }));
      else if (action === 'stop') result = await once('stop', () => manager.stopSnowLuma({ dataDir }));
      else if (action === 'restart') result = await once('restart', () => manager.restartSnowLuma
        ? manager.restartSnowLuma({ dataDir })
        : restartSnowLumaFallback(manager, dataDir));
      else { fail(res, 400, 'SNOWLUMA_ACTION', '未知的 SnowLuma 操作', 'action 只能是 start、stop 或 restart。'); return; }
      const view = snowLumaManager.withSnowLumaCode(result, action);
      json(res, view.code === 'SNOWLUMA_EXTERNAL_RUNNING' ? 409 : view.ok ? 200 : 409, view);
    } catch (error) { fail(res, 500, 'SNOWLUMA_OPERATION_FAILED', `SnowLuma 操作失败：${String(error?.message ?? error)}`, '检查宿主日志与 SnowLuma 安装后重试。'); }
  };
}

async function restartSnowLumaFallback(manager, dataDir) {
  const before = await manager.getSnowLumaSnapshot({ dataDir });
  const external = before.state === 'external'
    || (['running', 'needs-login'].includes(before.state) && before.owned !== true && before.managed !== true);
  if (external) return snowLumaManager.withSnowLumaCode({ ...before, error: '检测到外部 SnowLuma，未停止或重启它' }, 'restart');
  const stopped = await manager.stopSnowLuma({ dataDir });
  if (['failed', 'external'].includes(stopped?.state)) return snowLumaManager.withSnowLumaCode(stopped, 'stop');
  return snowLumaManager.withSnowLumaCode(await manager.ensureSnowLuma({ dataDir }), 'restart');
}

/**
 * Host-owned built-in LLBot lifecycle API; dependencies are injectable for offline tests.
 * GET  /desktop/llbot/status       → 状态快照（读取成功恒 ok:true；底座缺失/损坏在 state/code 里）
 * GET  /desktop/llbot/logs?tail=N  → 脱敏后的日志尾（lines 与 tail 都接受，1..1000）
 * POST /desktop/llbot/{start|stop|restart} → 管理器结果（失败 ok:false → HTTP 409，带 code/error/hint）
 */
export function createLLBotControlHandler({
  dataDir, origins = [], manager = llBotManager, maxBytes = 16 * 1024,
} = {}) {
  const allowedOrigins = new Set(origins.map((o) => String(o).replace(/\/$/, '')));
  const fail = (res, status, code, error, hint) => json(res, status, { ok: false, code, error, hint });
  const pendingOperations = new Map();
  const once = (kind, operation) => {
    const existing = pendingOperations.get(kind);
    if (existing) return existing;
    const pending = Promise.resolve().then(operation);
    pendingOperations.set(kind, pending);
    pending.finally(() => { if (pendingOperations.get(kind) === pending) pendingOperations.delete(kind); }).catch(() => {});
    return pending;
  };
  return async function handleLLBot(req, res) {
    const remote = String(req.socket?.remoteAddress ?? '');
    if (!new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']).has(remote)) {
      fail(res, 403, 'LLBOT_HOST_FORBIDDEN', '内置 LLBot 管理接口只接受本机请求', '请在 SurfCore 桌面窗口内操作。'); return;
    }
    const origin = String(req.headers.origin ?? '').replace(/\/$/, '');
    if (req.method === 'POST' && !origin) {
      fail(res, 403, 'LLBOT_HOST_ORIGIN_REQUIRED', '缺少 Origin，拒绝内置 LLBot 管理请求', '请从 SurfCore 桌面页面重试。'); return;
    }
    if (origin && !allowedOrigins.has(origin)) {
      fail(res, 403, 'LLBOT_HOST_ORIGIN', '跨源内置 LLBot 管理请求被拒绝', '请在 SurfCore 桌面页面内操作。'); return;
    }
    const site = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
    if (site && site !== 'same-origin' && site !== 'none') {
      fail(res, 403, 'LLBOT_HOST_CROSS_SITE', '跨站内置 LLBot 管理请求被拒绝', '请在 SurfCore 桌面页面内重试。'); return;
    }
    if (req.method === 'GET') {
      const view = req.llBotAction === 'logs' ? 'logs' : 'status';
      try {
        if (view === 'logs') {
          const result = await manager.readLLBotLogs({ dataDir, lines: req.llBotLines });
          if (!result || result.ok === false) {
            fail(res, 500, result?.code || 'LLBOT_LOGS_FAILED', result?.error || '读取内置 LLBot 日志失败', result?.hint || '检查 SurfCore 数据目录 state/ 权限后重试。');
            return;
          }
          json(res, 200, result);
        } else {
          const snapshot = await manager.getLLBotStatus({ dataDir });
          json(res, 200, { ok: true, ...snapshot });
        }
      } catch (error) {
        fail(res, 500, view === 'logs' ? 'LLBOT_LOGS_FAILED' : 'LLBOT_HOST_STATUS_FAILED', `读取内置 LLBot ${view === 'logs' ? '日志' : '状态'}失败：${String(error?.message ?? error)}`, '检查 SurfCore 数据目录 state/ 的读权限后重试。');
      }
      return;
    }
    if (req.method !== 'POST') {
      fail(res, 405, 'LLBOT_HOST_METHOD', '状态/日志只支持 GET，控制操作只支持 POST', '用 GET 查看状态或日志，或 POST 执行 start/stop/restart。'); return;
    }
    const contentType = String(req.headers['content-type'] ?? '');
    if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)
      || (/charset\s*=\s*([^;\s]+)/i.test(contentType) && !/^utf-?8$/i.test(contentType.match(/charset\s*=\s*([^;\s]+)/i)[1]))) {
      fail(res, 415, 'LLBOT_HOST_CONTENT_TYPE', '内置 LLBot 控制请求只接受 JSON', '使用 Content-Type: application/json。'); return;
    }
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > maxBytes) { fail(res, 413, 'LLBOT_HOST_BODY_TOO_LARGE', '内置 LLBot 控制请求体过大', '请求体应为空 JSON 对象，请重试。'); return; }
    let raw;
    try { raw = await readBodyLimited(req, maxBytes); } catch (error) { fail(res, 400, 'LLBOT_HOST_BODY_FAILED', `读取请求体失败：${String(error?.message ?? error)}`, '重新点击操作按钮重试。'); return; }
    if (raw.tooLarge) { fail(res, 413, 'LLBOT_HOST_BODY_TOO_LARGE', '内置 LLBot 控制请求体过大', '请求体应为空 JSON 对象，请重试。'); return; }
    let body;
    try { body = JSON.parse(raw.text || '{}'); } catch { fail(res, 400, 'LLBOT_HOST_BAD_JSON', '请求体不是合法 JSON', '重新点击操作按钮重试。'); return; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) { fail(res, 400, 'LLBOT_HOST_BAD_SHAPE', '请求体必须是 JSON 对象', '提交空对象 {} 后重试。'); return; }
    try {
      let result;
      const action = req.llBotAction || body.action;
      if (action === 'start') result = await once('start', () => manager.ensureLLBot({ dataDir }));
      else if (action === 'stop') result = await once('stop', () => manager.stopLLBot({ dataDir }));
      else if (action === 'restart') result = await once('restart', () => manager.restartLLBot({ dataDir }));
      else { fail(res, 400, 'LLBOT_HOST_ACTION', '未知的内置 LLBot 操作', 'action 只能是 start、stop 或 restart。'); return; }
      if (!result || typeof result !== 'object') {
        fail(res, 500, 'LLBOT_HOST_BAD_RESULT', '内置 LLBot 管理器没有返回结果', '查看宿主日志后重试；若仍失败，请重启 SurfCore。'); return;
      }
      json(res, result.ok === false ? 409 : 200, result);
    } catch (error) { fail(res, 500, 'LLBOT_HOST_OPERATION_FAILED', `内置 LLBot 操作失败：${String(error?.message ?? error)}`, '检查宿主日志与内置 LLBot 文件后重试。'); }
  };
}

export async function startHost(options = {}) {
  const log = options.log ?? ((...args) => console.log(...args));
  // 数据根优先级：显式 options.dataDir → 环境变量 SURFCORE_DATA_DIR（main.cjs / 用户指定）→ SURFCORE_HOME（旧名）→ 代码根。
  // 便携整包的约定是「代码根 = 数据根」，但用户把数据目录放到别处时不能又被拉回代码根（standalone-audit P0-3）。
  const dataDir = path.resolve(options.dataDir || process.env.SURFCORE_DATA_DIR || process.env.SURFCORE_HOME || REPO_ROOT);
  fs.mkdirSync(dataDir, { recursive: true });

  // 数据根与 QQ 根同一目录：config.json / state / characters / memory / modules.user 都在这。
  process.env.SURFCORE_DATA_DIR = dataDir;
  process.env.SURFCORE_ROOT = dataDir;
  // 桌面宿主就是独立运行环境：不依赖 DSH，模型与 MCP 工具由本地 agent 自己跑。
  if (!process.env.SURFCORE_AGENT_LOCAL) process.env.SURFCORE_AGENT_LOCAL = '1';

  const configPath = path.join(dataDir, 'config.json');
  const examplePath = path.join(dataDir, 'config.example.json');
  const repoExample = path.join(REPO_ROOT, 'config.example.json');
  if (!fs.existsSync(examplePath) && fs.existsSync(repoExample)) {
    try { fs.copyFileSync(repoExample, examplePath); } catch { /* 首次引导失败不挡启动 */ }
  }
  if (!fs.existsSync(configPath)) {
    const seed = fs.existsSync(examplePath) ? examplePath : repoExample;
    try {
      if (fs.existsSync(seed)) fs.copyFileSync(seed, configPath);
      else fs.writeFileSync(configPath, JSON.stringify({ consolePort: 3100, modules: { enabled: {}, config: {} } }, null, 2));
    } catch (error) {
      log('[host] 初始化 config.json 失败：' + String(error?.message ?? error));
    }
  }
  // 角色/桥接状态的空目录：插件与桥接自己会补文件，这里只保证目录在。
  try { fs.mkdirSync(path.join(dataDir, 'state'), { recursive: true }); } catch { /* ignore */ }
  try { fs.mkdirSync(path.join(dataDir, 'roles'), { recursive: true }); } catch { /* ignore */ }

  let host;
  const uiStateFile = path.join(dataDir, 'state', 'desktop-ui-state.json');
  let uiStateHandler = null;
  let snowLumaControlHandler = null;
  let llBotControlHandler = null;

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(url.pathname);

      if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        serveStatic(res, 'index.html');
        return;
      }
      if (req.method === 'GET' && (pathname === '/bundle.js' || pathname === '/bundle.css')) {
        serveStatic(res, pathname.slice(1));
        return;
      }

      // 桌面 UI 状态（仪表盘布局等）：先于插件路由匹配，渲染层用它跨随机端口/重启保留用户布局。
      if (uiStateHandler && pathname === UI_STATE_PATH) {
        await uiStateHandler(req, res);
        return;
      }
      if (snowLumaControlHandler && (pathname === `${SNOWLUMA_CONTROL_PATH}/status`
        || pathname === `${SNOWLUMA_CONTROL_PATH}/start`
        || pathname === `${SNOWLUMA_CONTROL_PATH}/stop`
        || pathname === `${SNOWLUMA_CONTROL_PATH}/restart`)) {
        if (pathname.endsWith('/status')) req.snowLumaAction = 'status';
        else req.snowLumaAction = pathname.slice(SNOWLUMA_CONTROL_PATH.length + 1);
        await snowLumaControlHandler(req, res);
        return;
      }
      // 内置 LLBot 底座（使用自带 CLI 的自动拉起/停止）：与 SnowLuma 控制接口同风格，先于插件路由。
      if (llBotControlHandler && (pathname === `${LLBOT_CONTROL_PATH}/status`
        || pathname === `${LLBOT_CONTROL_PATH}/logs`
        || pathname === `${LLBOT_CONTROL_PATH}/start`
        || pathname === `${LLBOT_CONTROL_PATH}/stop`
        || pathname === `${LLBOT_CONTROL_PATH}/restart`)) {
        if (pathname.endsWith('/status')) {
          req.llBotAction = 'status';
        } else if (pathname.endsWith('/logs')) {
          req.llBotAction = 'logs';
          // 日志尾行数：lines 与 tail 都接受（logger 界面用 tail）；真正的取值/夹取由管理器负责。
          req.llBotLines = url.searchParams.get('lines') ?? url.searchParams.get('tail') ?? undefined;
        } else {
          req.llBotAction = pathname.slice(LLBOT_CONTROL_PATH.length + 1);
        }
        await llBotControlHandler(req, res);
        return;
      }

      const route = matchRoutes(host.routes, pathname);
      if (route) {
        await route.handler(req, res);
        return;
      }
      json(res, 404, { ok: false, code: 'host.not-found', error: `没有这个接口：${req.method} ${pathname}`, hint: '接口由 SurfCore 插件注册；确认插件加载成功' });
    } catch (error) {
      log('[host] 请求失败：' + (error?.stack || error?.message || error));
      try { if (!res.headersSent) json(res, 500, { ok: false, code: 'host.error', error: String(error?.message ?? error), hint: '查看桌面宿主日志' }); else res.end(); } catch { /* ignore */ }
    }
  });

  const listenHost = options.host ?? '127.0.0.1';
  const listenPort = Number.isInteger(options.port) ? options.port : 0;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, listenHost, () => { server.off('error', reject); resolve(); });
  });
  const actualPort = server.address().port;
  const url = `http://${listenHost}:${actualPort}/`;
  uiStateHandler = createUiStateHandler({
    file: uiStateFile,
    origins: [`http://${listenHost}:${actualPort}`, `http://localhost:${actualPort}`],
  });
  snowLumaControlHandler = createSnowLumaControlHandler({
    dataDir,
    origins: [`http://${listenHost}:${actualPort}`, `http://localhost:${actualPort}`],
  });
  llBotControlHandler = createLLBotControlHandler({
    dataDir,
    origins: [`http://${listenHost}:${actualPort}`, `http://localhost:${actualPort}`],
  });
  // 独立模式没有 DSH，但 mcp-modules / 插件自检仍要找到「本宿主里注册 /dsh-surfcore/api 的那个 HTTP 服务」。
  // 环境变量设在加载插件之前，桥接与 MCP 子进程都会继承（本地 agent 起的 MCP 子进程读这个变量）。
  if (!process.env.SURFCORE_DSH_URL) process.env.SURFCORE_DSH_URL = `http://${listenHost}:${actualPort}`;

  // 独立宿主没有 DSH：插件拿 ctx.get('webServer').port 拼 currentDshUrl() 时必须拿到本宿主自己的端口，
  // 否则会拿到 config.json 里 dsh.baseUrl 的旧端口，桥接连一个不存在的 DSH。
  const snowlumaControl = {
    ensure: async () => {
      const result = await snowLumaManager.ensureSnowLuma({ dataDir, log });
      return snowLumaManager.withSnowLumaCode(result, 'start');
    },
    stop: async () => {
      const result = await snowLumaManager.stopSnowLuma({ dataDir, log });
      return snowLumaManager.withSnowLumaCode(result, 'stop');
    },
    snapshot: () => snowLumaManager.getSnowLumaSnapshot({ dataDir }),
    restart: async () => snowLumaManager.withSnowLumaCode(await snowLumaManager.restartSnowLuma({ dataDir, log }), 'restart'),
  };
  // 内置 LLBot 的控制句柄：UI/其他插件经 ctx 调用；只管理本程序拉起的内置底座（见 host/llbot.mjs）。
  const llbotControl = {
    ensure: () => llBotManager.ensureLLBot({ dataDir, log }),
    stop: () => llBotManager.stopLLBot({ dataDir, log }),
    status: () => llBotManager.getLLBotStatus({ dataDir }),
    logs: (lines) => llBotManager.readLLBotLogs({ dataDir, lines }),
    restart: () => llBotManager.restartLLBot({ dataDir, log }),
  };
  host = createHostCtx({ root: dataDir, port: actualPort, log, snowlumaControl, llbotControl });

  // 加载插件（动态 import：环境变量/数据根必须先设好）
  const pluginPath = path.join(REPO_ROOT, 'plugins', 'SurfCore-X', 'lib', 'index.js');
  let pluginModule;
  try {
    pluginModule = await import(pathToFileURL(pluginPath).href);
    const ret = pluginModule.apply(host.ctx);
    if (ret && typeof ret.then === 'function') await ret;
  } catch (error) {
    log('[host] SurfCore 插件加载失败：' + (error?.stack || error?.message || error));
    try { server.close(); } catch { /* ignore */ }
    throw error;
  }

  return {
    url,
    port: actualPort,
    dataDir,
    routes: host.routes,
    async close() {
      try { host.disposeAll(); } catch { /* ignore */ }
      // 只停止本宿主拉起（owned）的内置 LLBot；限时避免退出卡死；外部 LLBot 不会被碰。
      try {
        await Promise.race([
          llBotManager.stopLLBot({ dataDir, log }).catch(() => {}),
          new Promise((resolve) => { setTimeout(resolve, 4000); }),
        ]);
      } catch { /* ignore */ }
      await new Promise((resolve) => { try { server.close(() => resolve()); setTimeout(resolve, 1500); } catch { resolve(); } });
    },
  };
}
