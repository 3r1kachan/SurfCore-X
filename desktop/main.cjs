// Electron 主进程：起独立宿主（host/server.mjs，进程内 HTTP）→ 开窗口加载它。
// 关闭窗口 = 退出应用；退出时 host.close() 会跑插件的清理函数（停模块、关调度）。
const { app, BrowserWindow, shell, dialog, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createSnowLumaEmbed, isAllowedHostNavigation } = require('./embed-snowluma.cjs');

let win = null;
let host = null;
let closing = false;
let dataRoot = null;
let snowLuma = null;
let snowLumaAbort = null;
let snowLumaStartPromise = null;
let snowLumaEmbed = null;
// 内置 LLBot（vendor/llbot/cli，LLBot v9.0.13 CLI）：管理器模块 + 自动拉起 Promise。
let llbot = null;
let llbotStartPromise = null;
// 应用图标：开发态 desktop/branding，打包态 resources/app/branding（由 build-portable 复制）。
const windowIconPath = path.join(__dirname, 'branding', process.platform === 'win32' ? 'icon.ico' : 'icon-256.png');
const windowIcon = fs.existsSync(windowIconPath) ? windowIconPath : undefined;

// SnowLuma 自动启动失败也要留痕：状态文件给仪表盘读，console.error 给日志；绝不抛到主流程。
const SNOWLUMA_FAILURE_HINT = '检查 SnowLuma 安装目录是否完整（index.mjs / node.exe）和端口 3000/3001 是否被占用；也可手动运行安装目录里的 launcher.bat，或重启 SurfCore 重试。';
function reportSnowLumaFailure(error) {
  const message = String(error?.message ?? error);
  const errorText = 'SnowLuma 自动启动失败：' + message;
  try {
    if (snowLuma && typeof snowLuma.writeSnowLumaStatus === 'function') {
      snowLuma.writeSnowLumaStatus(dataRoot, { state: 'failed', owned: false, pid: null, error: errorText, hint: SNOWLUMA_FAILURE_HINT });
    } else if (dataRoot) {
      // 管理器模块自身加载失败（例如便携包漏拷 host/snowluma.mjs）时，直接用原子写兜底，
      // 在仪表盘上留下可行动的错误，而不是只剩一行控制台日志。
      const dir = path.join(dataRoot, 'state');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'snowluma-desktop.json');
      const tmp = file + '.' + process.pid + '.tmp';
      try {
        fs.writeFileSync(tmp, JSON.stringify({
          state: 'failed', owned: false, pid: null, homeDir: null, webuiUrl: null,
          error: errorText, hint: SNOWLUMA_FAILURE_HINT, updatedAt: new Date().toISOString(),
        }, null, 2), 'utf8');
        fs.renameSync(tmp, file);
      } catch (writeError) {
        try { fs.rmSync(tmp, { force: true }); } catch { /* 忽略 */ }
        throw writeError;
      }
    }
  } catch { /* 写状态文件失败也不能崩应用 */ }
  console.error('[main] SnowLuma 自动启动失败：', error);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

function createWindow(hostUrl) {
  win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    title: 'SurfCore-X',
    icon: windowIcon,
    backgroundColor: '#12141a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    try { if (/^https?:/i.test(url)) shell.openExternal(url); } catch { /* 忽略 */ }
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedHostNavigation(url, hostUrl)) event.preventDefault();
  });
  win.webContents.on('will-redirect', (event, url) => {
    if (!isAllowedHostNavigation(url, hostUrl)) event.preventDefault();
  });
  snowLumaEmbed = createSnowLumaEmbed({
    ipcMain,
    getWindow: () => win,
    dataDir: dataRoot,
    onError: (error) => console.error('[main] SnowLuma 嵌入操作失败：', error),
  });
  win.on('closed', () => {
    try { snowLumaEmbed?.destroy(); } catch (error) { console.error('[main] 清理 SnowLuma 嵌入失败：', error); }
    snowLumaEmbed = null;
    win = null;
  });
}

app.whenReady().then(async () => {
  // app.getAppPath()：开发态是 desktop/，打包态是 resources/app（里面有 src/bridge.js）。
  // 便携整包要求「代码根 = 数据根」，所以 appRoot 直接作为 SURFCORE_ROOT/SURFCORE_DATA_DIR。
  const appPath = app.getAppPath();
  const appRoot = fs.existsSync(path.join(appPath, 'src', 'bridge.js'))
    ? appPath
    : path.resolve(appPath, '..');
  dataRoot = appRoot;
  // 告诉 src/runtime/helpers.js 这是桌面宿主：未配置 qq.llbot.dataDir 时默认用 <数据根>/state/llbot/data。
  process.env.SURFCORE_DESKTOP = '1';
  if (!process.env.SURFCORE_ROOT) process.env.SURFCORE_ROOT = appRoot;
  if (!process.env.SURFCORE_DATA_DIR) process.env.SURFCORE_DATA_DIR = appRoot;
  // 独立模式：不连 DSH（桌面应用没有 DSH 可连）
  if (!process.env.SURFCORE_AGENT_LOCAL) process.env.SURFCORE_AGENT_LOCAL = '1';
  // 桥接（src/bridge.js）与其它子进程必须由真正的 node.exe 启动；
  // Electron 的 process.execPath 是 electron.exe，插件会拒绝，所以这里显式给 DSH_NODE。
  if (!process.env.DSH_NODE) {
    const nodeCandidates = [
      path.join(appRoot, 'runtime', 'node', 'node.exe'),
      'C:\\Program Files\\nodejs\\node.exe',
    ];
    const found = nodeCandidates.find((p) => { try { return fs.existsSync(p); } catch { return false; } });
    if (found) process.env.DSH_NODE = found;
    else {
      // 失败必须可见可行动：没有真 node.exe 时桥接根本起不来，只在控制台 warn 用户看不到（standalone-audit P0-3/P3）。
      dialog.showErrorBox('SurfCore 缺少 Node 运行时',
        '没有找到 node.exe。\n\n已查找：\n  ' + path.join(appRoot, 'runtime', 'node', 'node.exe') +
        '\n  C:\\Program Files\\nodejs\\node.exe\n\n请重新解压完整的安装包（不要只拷 exe），或安装 Node.js 22 后重启 SurfCore。\nQQ 桥接在找到 node.exe 之前无法启动。');
      console.warn('[main] 没找到 node.exe（runtime/node/node.exe 或 C:\\Program Files\\nodejs\\node.exe）：QQ 桥接将无法启动');
    }
  }
  const { startHost } = await import(pathToFileURL(path.resolve(__dirname, 'host', 'server.mjs')).href);
  host = await startHost({
    log: (...args) => console.log(...args),
  });
  createWindow(host.url);
  await win.loadURL(host.url);

  // ── QQ 后端自动拉起（放在窗口加载之后的**后台任务**，不阻塞首屏）────────────────
  // 只读一次 config.json 决定拉起谁（不写/不改用户配置）：
  //   · qq.backend === 'llbot'（新安装经 config.example 的默认）→ 内置 LLBot 自动拉起；
  //   · 既有配置是 legacy-snowluma → 保持原有 SnowLuma 自动拉起（不静默迁移）；
  //   · 已选内置 LLBot 时，除非用户显式写了 snowluma.autoStart === true，否则不再同时拉起 SnowLuma，
  //     避免两套 QQ 后端无意义并跑；显式写入的 autoStart 优先；
  //   · SURFCORE_SKIP_AUTOSTART=1 → 两者都跳过，只做只读探测。
  let config = {};
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(appRoot, 'config.json'), 'utf8'));
    if (raw && typeof raw === 'object') config = raw;
  } catch { /* 配置不存在/损坏时保留桌面自动启动默认值 */ }
  const qqBackend = String(config?.qq?.backend ?? 'legacy-snowluma').trim().toLowerCase();
  const builtinBackendSelected = qqBackend === 'llbot' || qqBackend === 'builtin-llbot' || qqBackend === 'builtin';
  const skipAllAutoStart = process.env.SURFCORE_SKIP_AUTOSTART === '1';

  // SnowLuma 自动发现/拉起：后台任务（最多等 40 秒）。时序依据（已核实 src/runtime/main.js）：
  //   · 8002-8007：SnowLumaWebSocketClient 构造时传了 reconnect:true —— SDK 自带后台重连；
  //   · 8256-8266：首连失败只记日志、不退出，等 SnowLuma 起来后自动连上；
  //   · on('open') 会补历史/登录信息（8071-8100 一带）。
  // 所以插件先拉起 QQ 桥接也没关系：桥接先连不上 SnowLuma，等这里拉起来后自己重连。
  try {
    snowLuma = await import(pathToFileURL(path.resolve(__dirname, 'host', 'snowluma.mjs')).href);
  } catch (error) {
    console.error('[main] 加载 SnowLuma 管理器失败：', error);
  }
  // 桌面版保留自动管理的默认体验；snowluma.autoStart 是桌面专用退出开关。
  // 旧插件 snowluma.allowLaunch 默认 false 是插件服务的策略，不覆盖桌面原有自动拉起。
  let autoStart = true;
  if (config?.snowluma?.autoStart === false) autoStart = false;
  if (builtinBackendSelected && config?.snowluma?.autoStart !== true) autoStart = false;
  const skipAutoStart = skipAllAutoStart || !autoStart;
  if (skipAutoStart) {
    // 只读取/探测生命周期快照，不调用 ensureSnowLuma，不 spawn/停止任何 SnowLuma 进程。
    try {
      if (snowLuma?.getSnowLumaSnapshot) await snowLuma.getSnowLumaSnapshot({ dataDir: appRoot });
    } catch (error) {
      console.error('[main] 读取 SnowLuma 初始状态失败：', error);
    }
  } else {
    snowLumaAbort = new AbortController();
    if (snowLuma) {
      // 记录 Promise 防重复：窗口加载只走一次，退出时也不会再发起第二次 ensure。
      snowLumaStartPromise = Promise.resolve()
        .then(() => snowLuma.ensureSnowLuma({
          dataDir: appRoot,
          log: (...args) => console.log(...args),
          signal: snowLumaAbort.signal,
        }))
        .catch(reportSnowLumaFailure);
    }
  }

  // 内置 LLBot：自带 CLI（vendor/llbot/cli）+ 自带 node（runtime/node/node.exe），数据落 state/llbot/。
  // 自动拉起失败不弹窗（窗口随后仍可正常用）：失败会持久化进 state/llbot-desktop.json 的 lastFailure，
  // 由宿主 GET /dsh-surfcore/api/desktop/llbot/status 展示在 QQ 桥接页；控制台也留一行结构化日志。
  try {
    llbot = await import(pathToFileURL(path.resolve(__dirname, 'host', 'llbot.mjs')).href);
  } catch (error) {
    console.error('[main] 加载内置 LLBot 管理器失败：', error);
  }
  const llbotAutoStart = config?.qq?.llbot?.autoStart !== false;
  const skipLLBotAutoStart = skipAllAutoStart || !builtinBackendSelected || !llbotAutoStart;
  if (skipLLBotAutoStart) {
    // 只读状态（不 spawn/停止）：让 QQ 桥接页首次加载时能直接拿到 owned 状态。
    try {
      if (llbot?.getLLBotStatus) await llbot.getLLBotStatus({ dataDir: appRoot });
    } catch (error) {
      console.error('[main] 读取内置 LLBot 初始状态失败：', error);
    }
  } else if (llbot) {
    llbotStartPromise = Promise.resolve()
      .then(() => llbot.ensureLLBot({ dataDir: appRoot, log: (...args) => console.log(...args) }))
      .then((result) => {
        // 不 await：只留痕；下一次 UI 轮询 status 会读到同样的 failed/code/hint（持久化在 state 文件里）。
        if (result && result.ok === false) {
          console.error('[main] 内置 LLBot 自动启动失败：', JSON.stringify({ code: result.code || '', error: result.error || '', hint: result.hint || '' }));
        } else if (result && result.state === 'running' && result.pluginsReady === false) {
          console.warn('[main] 内置 LLBot 已启动，但插件未就绪：' + (result.pluginsMessage || '插件未安装'));
        }
      })
      .catch((error) => {
        console.error('[main] 内置 LLBot 自动启动异常：', error);
      });
  }
}).catch((error) => {
  try { dialog.showErrorBox('SurfCore 启动失败', String(error?.stack || error?.message || error)); } catch { /* 忽略 */ }
  console.error('[main] 启动失败：', error);
  app.quit();
});

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && host) createWindow(host.url);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', (event) => {
  try { snowLumaEmbed?.destroy(); } catch (error) { console.error('[main] 退出时清理 SnowLuma 嵌入失败：', error); }
  snowLumaEmbed = null;
  if (!host || closing) return;
  event.preventDefault();
  closing = true;
  const h = host;
  host = null;
  // 顺序：① 清插件资源（ctx.effect 的清理函数；standalone 清理会 stopBridge 停 QQ 桥接；host.close 里也会
  //           停一次 owned 的内置 LLBot，最多等 4 秒），
  //       ② 再停掉本应用自己拉起的 SnowLuma（只动状态文件里 owned:true、PID 仍存活且目录一致的），
  //       ③ 再兜底停一次内置 LLBot（只动 owned:true 且命令行指向本 CLI 的），
  //       ④ 退出。每段都限时（2 秒），绝不卡住退出。
  Promise.resolve().then(() => h.close()).catch(() => {}).finally(async () => {
    try {
      // 先拦掉还在等待/即将 spawn 的 ensureSnowLuma；已 spawn 的由 stopSnowLuma 按状态文件收尾。
      if (snowLumaAbort) snowLumaAbort.abort();
      if (snowLuma && dataRoot) {
        const stop = Promise.resolve()
          .then(() => snowLuma.stopSnowLuma({
            dataDir: dataRoot,
            log: (...args) => console.log(...args),
          }))
          .catch((error) => { console.error('[main] 停止 SnowLuma 失败：', error); });
        let timer = null;
        const timeout = new Promise((resolve) => { timer = setTimeout(resolve, 2000); });
        try { await Promise.race([stop, timeout]); } finally { try { clearTimeout(timer); } catch { /* 忽略 */ } }
      }
    } catch (error) {
      console.error('[main] 退出时停止 SnowLuma 失败：', error);
    }
    try {
      // 兜底停内置 LLBot：只动状态文件 owned:true 且命令行校验通过（指向内置 CLI）的进程；
      // 没选内置后端/没拉起过时没有 owned 状态，这里是空操作。stopLLBot 也会取消还在等待的 ensure。
      if (llbot && dataRoot) {
        const stop = Promise.resolve()
          .then(() => llbot.stopLLBot({ dataDir: dataRoot, log: (...args) => console.log(...args) }))
          .catch((error) => { console.error('[main] 停止内置 LLBot 失败：', error); });
        let timer = null;
        const timeout = new Promise((resolve) => { timer = setTimeout(resolve, 2000); });
        try { await Promise.race([stop, timeout]); } finally { try { clearTimeout(timer); } catch { /* 忽略 */ } }
      }
    } catch (error) {
      console.error('[main] 退出时停止内置 LLBot 失败：', error);
    }
    try { app.quit(); } catch { /* 忽略 */ }
  });
});
