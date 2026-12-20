'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { shell, WebContentsView } = require('electron');

const CHANNELS = Object.freeze({
  open: 'surfcore:snowluma-embed:open',
  bounds: 'surfcore:snowluma-embed:set-bounds',
  show: 'surfcore:snowluma-embed:show',
  hide: 'surfcore:snowluma-embed:hide',
  reload: 'surfcore:snowluma-embed:reload',
  external: 'surfcore:snowluma-embed:open-external',
  state: 'surfcore:snowluma-embed:get-state',
  changed: 'surfcore:snowluma-embed:state',
});

const MAX_BOUNDS = 100_000;
const HINT = '确认 SnowLuma 已安装并启动后重试；也可用「在浏览器打开」检查官方 WebUI。';

function errorState(code, error, hint = HINT) {
  return { ok: false, state: 'error', code: String(code), error: String(error), hint: String(hint) };
}

function unavailableState(code, error, hint = HINT) {
  return { ...errorState(code, error, hint), state: 'unavailable' };
}

function parseLoopbackWebuiUrl(raw) {
  let url;
  try {
    url = new URL(String(raw ?? ''));
  } catch {
    return { ok: false, ...errorState('SNOWLUMA_URL_INVALID', 'SnowLuma WebUI 地址无效') };
  }
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname.toLowerCase())
      || url.username || url.password || !url.port) {
    return { ok: false, ...errorState('SNOWLUMA_URL_FORBIDDEN', 'SnowLuma WebUI 地址必须是带端口的本机 HTTP 地址') };
  }
  const port = Number(url.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { ok: false, ...errorState('SNOWLUMA_URL_PORT', 'SnowLuma WebUI 端口无效') };
  }
  url.hash = '';
  return { ok: true, url: url.toString(), origin: url.origin, port };
}

function validateBounds(input, contentBounds) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: errorState('SNOWLUMA_BOUNDS_INVALID', '嵌入区域坐标无效') };
  }
  const values = ['x', 'y', 'width', 'height'].map((key) => input[key]);
  if (!values.every((value) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_BOUNDS)
      || input.x < 0 || input.y < 0 || input.width < 0 || input.height < 0) {
    return { ok: false, error: errorState('SNOWLUMA_BOUNDS_INVALID', '嵌入区域坐标必须是非负的有限 CSS 像素值') };
  }
  const maxWidth = Math.max(0, Math.floor(contentBounds.width));
  const maxHeight = Math.max(0, Math.floor(contentBounds.height));
  const x = Math.min(maxWidth, Math.floor(input.x));
  const y = Math.min(maxHeight, Math.floor(input.y));
  return {
    ok: true,
    bounds: {
      x, y,
      width: Math.min(Math.floor(input.width), maxWidth - x),
      height: Math.min(Math.floor(input.height), maxHeight - y),
    },
  };
}

function navigationDecision(raw, origin) {
  let url;
  try { url = new URL(String(raw)); } catch { return { allow: false, external: false }; }
  if (url.origin === origin && (url.protocol === 'http:' || url.protocol === 'https:')) {
    return { allow: true, external: false };
  }
  return { allow: false, external: url.protocol === 'https:' };
}

function sameOriginUrl(raw, origin) {
  try { return new URL(String(raw)).origin === origin; } catch { return false; }
}

function isAllowedHostNavigation(rawUrl, hostUrl) {
  try { return new URL(String(rawUrl)).origin === new URL(String(hostUrl)).origin; } catch { return false; }
}

function createSnowLumaEmbed({ ipcMain, getWindow, dataDir, onError = () => {}, WebContentsViewClass = WebContentsView, shellApi = shell, readStatus } = {}) {
  let view = null;
  let current = { ok: true, state: 'idle' };
  let target = null;
  let visible = false;
  let destroyed = false;

  const win = () => (typeof getWindow === 'function' ? getWindow() : null);
  const publish = (next) => {
    current = next;
    const w = win();
    if (w && !w.isDestroyed() && !w.webContents.isDestroyed()) {
      w.webContents.send(CHANNELS.changed, current);
    }
    return current;
  };
  const readTarget = () => {
    let status;
    try {
      if (typeof readStatus === 'function') status = readStatus();
      else {
        const file = path.join(String(dataDir || ''), 'state', 'snowluma-desktop.json');
        status = JSON.parse(fs.readFileSync(file, 'utf8'));
      }
    } catch (error) {
      return { ok: false, state: unavailableState('SNOWLUMA_STATUS_UNAVAILABLE', `无法读取 SnowLuma 状态：${error.message}`) };
    }
    const parsed = parseLoopbackWebuiUrl(status?.webuiUrl);
    if (!parsed.ok) return { ok: false, state: unavailableState(parsed.code, parsed.error, parsed.hint) };
    if (['not-installed', 'stopped', 'failed'].includes(status?.state)) {
      return { ok: false, state: unavailableState('SNOWLUMA_NOT_READY', 'SnowLuma WebUI 尚未就绪') };
    }
    return { ok: true, parsed };
  };
  const clampBounds = (rect) => {
    const w = win();
    if (!w || w.isDestroyed()) return { ok: false, error: errorState('SNOWLUMA_WINDOW_GONE', 'SurfCore 主窗口已关闭') };
    return validateBounds(rect, w.getContentBounds());
  };
  const guard = (event) => event.sender === win()?.webContents && !destroyed;
  const reportLoadFailure = (code, description) => {
    if (destroyed) return;
    publish(errorState(code, `SnowLuma WebUI 加载失败：${description}`));
  };
  let downloadDeny = null;
  let permissionRequestDeny = null;
  let permissionCheckDeny = null;
  const attachView = (parsed) => {
    const w = win();
    if (!w || w.isDestroyed()) return { ok: false, state: errorState('SNOWLUMA_WINDOW_GONE', 'SurfCore 主窗口已关闭') };
    if (view && target?.origin === parsed.origin) return { ok: true, state: current };
    if (view) {
      try { w.contentView.removeChildView(view); } catch { /* already detached */ }
      try {
        const session = view.webContents.session;
        session.removeListener('will-download', downloadDeny);
        session.setPermissionRequestHandler(null);
        session.setPermissionCheckHandler(null);
      } catch { /* ignore */ }
      downloadDeny = null;
      permissionRequestDeny = null;
      permissionCheckDeny = null;
      try { view.webContents.close(); } catch { /* already closed */ }
      view = null;
    }
    target = parsed;
    view = new WebContentsViewClass({
      webPreferences: {
        partition: 'persist:snowluma-webui',
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    downloadDeny = (event, _item, contents) => {
      if (contents === view?.webContents) event.preventDefault();
    };
    view.setVisible(false);
    view.webContents.setWindowOpenHandler(({ url }) => {
      const decision = navigationDecision(url, target.origin);
      if (decision.external) void shellApi.openExternal(url).catch((error) => onError(error));
      return { action: 'deny' };
    });
    view.webContents.on('will-navigate', (event, url) => {
      const decision = navigationDecision(url, target.origin);
      if (decision.allow) return;
      event.preventDefault();
      if (decision.external) void shellApi.openExternal(url).catch((error) => onError(error));
    });
    view.webContents.on('will-redirect', (event, url) => {
      const decision = navigationDecision(url, target.origin);
      if (!decision.allow) {
        event.preventDefault();
        if (decision.external) void shellApi.openExternal(url).catch((error) => onError(error));
      }
    });
    const session = view.webContents.session;
    session.removeListener('will-download', downloadDeny);
    session.on('will-download', downloadDeny);
    permissionRequestDeny = (_contents, _permission, callback) => callback(false);
    permissionCheckDeny = () => false;
    session.setPermissionRequestHandler(permissionRequestDeny);
    session.setPermissionCheckHandler(permissionCheckDeny);
    view.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      if (isMainFrame && !String(url).startsWith('devtools://')) reportLoadFailure('SNOWLUMA_LOAD_FAILED', `${description} (${code})`);
    });
    view.webContents.on('did-finish-load', () => {
      if (!destroyed && sameOriginUrl(view?.webContents.getURL(), target.origin)) {
        publish({ ok: true, state: 'ready', url: target.url });
        view.setVisible(visible);
      }
    });
    w.contentView.addChildView(view);
    return { ok: true, state: publish({ ok: true, state: 'loading', url: parsed.url }) };
  };

  const open = (rect) => {
    const checked = clampBounds(rect);
    if (!checked.ok) return checked.error;
    const resolved = readTarget();
    if (!resolved.ok) return publish(resolved.state);
    const attached = attachView(resolved.parsed);
    if (!attached.ok) return publish(attached.state);
    view.setBounds(checked.bounds);
    visible = true;
    view.setVisible(true);
    if (view.webContents.getURL() !== resolved.parsed.url && current.state !== 'loading') {
      publish({ ok: true, state: 'loading', url: resolved.parsed.url });
      void view.webContents.loadURL(resolved.parsed.url).catch((error) => reportLoadFailure('SNOWLUMA_LOAD_FAILED', error.message));
    } else if (view.webContents.getURL() !== resolved.parsed.url && current.state === 'loading' && !view.webContents.isLoading()) {
      void view.webContents.loadURL(resolved.parsed.url).catch((error) => reportLoadFailure('SNOWLUMA_LOAD_FAILED', error.message));
    }
    return current;
  };
  const setBounds = (rect) => {
    const checked = clampBounds(rect);
    if (!checked.ok) return checked.error;
    if (view) view.setBounds(checked.bounds);
    return current;
  };
  const show = () => { visible = true; if (view) view.setVisible(true); return current; };
  const hide = () => { visible = false; if (view) view.setVisible(false); return current; };
  const reload = () => {
    if (!view) return publish(unavailableState('SNOWLUMA_EMBED_NOT_OPEN', 'SnowLuma WebUI 尚未打开'));
    publish({ ok: true, state: 'loading', url: target.url });
    view.webContents.reload();
    return current;
  };
  const openExternal = async () => {
    const resolved = readTarget();
    if (!resolved.ok) return publish(resolved.state);
    try {
      await shellApi.openExternal(resolved.parsed.url);
      return current;
    } catch (error) {
      return publish(errorState('SNOWLUMA_EXTERNAL_OPEN_FAILED', `无法在系统浏览器打开 SnowLuma：${error.message}`));
    }
  };
  const getState = () => {
    if (!view && current.state === 'idle') {
      const resolved = readTarget();
      if (!resolved.ok) return resolved.state;
    }
    return current;
  };
  const destroy = () => {
    destroyed = true;
    const w = win();
    if (view) {
      try { if (w && !w.isDestroyed()) w.contentView.removeChildView(view); } catch { /* ignore */ }
      try {
        const session = view.webContents.session;
        session.removeListener('will-download', downloadDeny);
        session.setPermissionRequestHandler(null);
        session.setPermissionCheckHandler(null);
      } catch { /* ignore */ }
      downloadDeny = null;
      permissionRequestDeny = null;
      permissionCheckDeny = null;
      try { view.webContents.close(); } catch { /* ignore */ }
      view = null;
    }
    target = null;
    for (const channel of Object.values(CHANNELS)) {
      if (channel !== CHANNELS.changed) ipcMain.removeHandler(channel);
    }
  };

  ipcMain.handle(CHANNELS.open, (event, rect) => guard(event) ? open(rect) : errorState('SNOWLUMA_IPC_FORBIDDEN', '不允许的 SnowLuma 嵌入调用'));
  ipcMain.handle(CHANNELS.bounds, (event, rect) => guard(event) ? setBounds(rect) : errorState('SNOWLUMA_IPC_FORBIDDEN', '不允许的 SnowLuma 嵌入调用'));
  ipcMain.handle(CHANNELS.show, (event) => guard(event) ? show() : errorState('SNOWLUMA_IPC_FORBIDDEN', '不允许的 SnowLuma 嵌入调用'));
  ipcMain.handle(CHANNELS.hide, (event) => guard(event) ? hide() : errorState('SNOWLUMA_IPC_FORBIDDEN', '不允许的 SnowLuma 嵌入调用'));
  ipcMain.handle(CHANNELS.reload, (event) => guard(event) ? reload() : errorState('SNOWLUMA_IPC_FORBIDDEN', '不允许的 SnowLuma 嵌入调用'));
  ipcMain.handle(CHANNELS.external, (event) => guard(event) ? openExternal() : errorState('SNOWLUMA_IPC_FORBIDDEN', '不允许的 SnowLuma 嵌入调用'));
  ipcMain.handle(CHANNELS.state, (event) => guard(event) ? getState() : errorState('SNOWLUMA_IPC_FORBIDDEN', '不允许的 SnowLuma 嵌入调用'));

  return { destroy, channels: CHANNELS, helpers: { parseLoopbackWebuiUrl, validateBounds, navigationDecision, sameOriginUrl, errorState, unavailableState } };
}

module.exports = { CHANNELS, createSnowLumaEmbed, errorState, isAllowedHostNavigation, navigationDecision, parseLoopbackWebuiUrl, sameOriginUrl, unavailableState, validateBounds };
