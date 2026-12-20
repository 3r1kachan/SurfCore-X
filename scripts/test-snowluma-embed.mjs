// SnowLuma WebContentsView 的离线安全契约测试；不启动 Electron/SnowLuma，不读写用户状态。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { EventEmitter } from 'node:events';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const embed = require('../desktop/embed-snowluma.cjs');
const preload = fs.readFileSync(path.join(ROOT, 'desktop/preload.cjs'), 'utf8');
const main = fs.readFileSync(path.join(ROOT, 'desktop/main.cjs'), 'utf8');

let passed = 0;
function check(name, fn) {
  try { fn(); passed += 1; console.log(`✓ ${name}`); }
  catch (error) { console.error(`✗ ${name}: ${error.message}`); throw error; }
}

check('preload exposes only the documented narrow API', () => {
  for (const method of ['open', 'setBounds', 'show', 'hide', 'reload', 'openExternal', 'getState', 'onState']) {
    assert.match(preload, new RegExp(`${method}:`));
  }
  assert.match(preload, /contextBridge\.exposeInMainWorld\('surfcoreDesktop'/);
  assert.doesNotMatch(preload, /exposeInMainWorld\([^\n]*ipcRenderer/);
  assert.doesNotMatch(preload, /\b(send|sendSync)\s*:/);
});

check('renderer cannot provide arbitrary URL to any IPC method', () => {
  assert.doesNotMatch(preload, /url\s*\}\s*\)\s*=>\s*invoke/);
  assert.match(main, /createSnowLumaEmbed\(\{[\s\S]*dataDir:\s*dataRoot/);
  const source = fs.readFileSync(path.join(ROOT, 'desktop/embed-snowluma.cjs'), 'utf8');
  assert.match(source, /state',\s*'snowluma-desktop\.json/);
  assert.doesNotMatch(source, /args?\.url|loadURL\(String\(url\)/);
});

check('loopback URL parsing accepts only local HTTP with explicit valid port', () => {
  const good = embed.parseLoopbackWebuiUrl('http://127.0.0.1:5099/admin');
  assert.equal(good.ok, true);
  assert.equal(good.origin, 'http://127.0.0.1:5099');
  for (const value of [
    'https://127.0.0.1:5099/', 'http://example.com:5099/', 'http://localhost/',
    'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,hi',
    'http://127.0.0.1:5099.evil.test/', 'http://user@127.0.0.1:5099/',
  ]) assert.equal(embed.parseLoopbackWebuiUrl(value).ok, false, value);
});

check('navigation permits the configured origin and rejects unsafe schemes', () => {
  const decision = embed.navigationDecision;
  assert.deepEqual(decision('http://127.0.0.1:5099/page', 'http://127.0.0.1:5099'), { allow: true, external: false });
  assert.deepEqual(decision('http://127.0.0.1:5100/', 'http://127.0.0.1:5099'), { allow: false, external: false });
  assert.deepEqual(decision('https://example.org/', 'http://127.0.0.1:5099'), { allow: false, external: true });
  assert.deepEqual(decision('file:///tmp/a', 'http://127.0.0.1:5099'), { allow: false, external: false });
  assert.match(fs.readFileSync(path.join(ROOT, 'desktop/embed-snowluma.cjs'), 'utf8'), /will-download/);
  assert.match(fs.readFileSync(path.join(ROOT, 'desktop/embed-snowluma.cjs'), 'utf8'), /callback\(false\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'desktop/embed-snowluma.cjs'), 'utf8'), /action: 'deny'/);
});

check('host navigation guard allows exact host origin and blocks cross-origin URLs', () => {
  assert.equal(embed.isAllowedHostNavigation('http://127.0.0.1:51001/next', 'http://127.0.0.1:51001'), true);
  assert.equal(embed.isAllowedHostNavigation('http://127.0.0.1:51002/', 'http://127.0.0.1:51001'), false);
  assert.equal(embed.isAllowedHostNavigation('https://example.org/', 'http://127.0.0.1:51001'), false);
  assert.match(main, /will-navigate/);
  assert.match(main, /will-redirect/);
});

check('bounds validation rejects malformed values and clamps to content area', () => {
  const content = { x: 0, y: 0, width: 800, height: 600 };
  assert.equal(embed.validateBounds({ x: NaN, y: 0, width: 50, height: 50 }, content).ok, false);
  assert.equal(embed.validateBounds({ x: -1, y: 0, width: 50, height: 50 }, content).ok, false);
  const result = embed.validateBounds({ x: 760.9, y: 590.7, width: 500, height: 500 }, content);
  assert.deepEqual(result, { ok: true, bounds: { x: 760, y: 590, width: 40, height: 10 } });
});

check('all structured failures include code, error and hint', () => {
  for (const result of [
    embed.errorState('TEST_FAIL', 'failure'),
    embed.unavailableState('TEST_OFFLINE', 'offline'),
    embed.parseLoopbackWebuiUrl('https://example.net').ok ? {} : embed.parseLoopbackWebuiUrl('https://example.net'),
  ]) {
    assert.equal(result.ok, false);
    for (const key of ['code', 'error', 'hint']) assert.ok(typeof result[key] === 'string' && result[key].length > 0, key);
  }
});

check('main process wires preload and destroys embed lifecycle', () => {
  assert.match(main, /preload:\s*path\.join\(__dirname, 'preload\.cjs'\)/);
  assert.match(main, /contextIsolation:\s*true/);
  assert.match(main, /nodeIntegration:\s*false/);
  assert.match(main, /sandbox:\s*true/);
  assert.match(main, /snowLumaEmbed\?\.destroy\(\)/);
  assert.match(main, /config\?\.snowluma\?\.autoStart === false/);
  assert.match(main, /SURFCORE_SKIP_AUTOSTART === '1'/);
  assert.match(main, /getSnowLumaSnapshot\(\{ dataDir: appRoot \}\)/);
});

check('embed session guards are unique, deny permissions and are cleared on destroy', () => {
  const ipcHandlers = new Map();
  const ipcMain = {
    handle: (name, fn) => ipcHandlers.set(name, fn),
    removeHandler: (name) => ipcHandlers.delete(name),
  };
  const session = new EventEmitter();
  session.setPermissionRequestHandler = (fn) => { session.requestHandler = fn; };
  session.setPermissionCheckHandler = (fn) => { session.checkHandler = fn; };
  const mockWebContents = () => {
    const wc = new EventEmitter();
    wc.session = session;
    wc.setWindowOpenHandler = (fn) => { wc.windowOpenHandler = fn; };
    wc.getURL = () => wc.url || '';
    wc.loadURL = async (url) => { wc.url = url; };
    wc.isLoading = () => false;
    wc.reload = () => {};
    wc.close = () => {};
    return wc;
  };
  class MockWebContentsView {
    constructor() { this.webContents = mockWebContents(); }
    setVisible(value) { this.visible = value; }
    setBounds(value) { this.bounds = value; }
  }
  const publishedStates = [];
  const mainWc = { isDestroyed: () => false, send: (_channel, state) => publishedStates.push(state), isLoading: () => false };
  const children = new Set();
  const window = {
    webContents: mainWc,
    contentView: {
      addChildView: (child) => children.add(child),
      removeChildView: (child) => children.delete(child),
    },
    isDestroyed: () => false,
    getContentBounds: () => ({ x: 0, y: 0, width: 1000, height: 700 }),
  };
  let webuiUrl = 'http://127.0.0.1:5099/';
  const controller = embed.createSnowLumaEmbed({
    ipcMain, getWindow: () => window, dataDir: '.', readStatus: () => ({ state: 'running', webuiUrl }),
    WebContentsViewClass: MockWebContentsView, shellApi: { openExternal: async () => {} },
  });
  const rect = { x: 0, y: 0, width: 800, height: 600 };
  const call = (channel, ...args) => ipcHandlers.get(channel)({ sender: mainWc }, ...args);
  call(embed.CHANNELS.open, rect);
  const firstView = [...children][0];
  const downloadListener = session.listeners('will-download')[0];
  assert.equal(session.listenerCount('will-download'), 1);
  call(embed.CHANNELS.open, rect);
  assert.equal(session.listenerCount('will-download'), 1);
  webuiUrl = 'http://127.0.0.1:5100/';
  call(embed.CHANNELS.open, rect);
  assert.equal(session.listenerCount('will-download'), 1);
  assert.equal(session.listeners('will-download').includes(downloadListener), false);
  const currentView = [...children][0];
  let prevented = false;
  session.listeners('will-download')[0]({ preventDefault: () => { prevented = true; } }, {}, currentView.webContents);
  assert.equal(prevented, true);
  currentView.webContents.url = 'http://127.0.0.1:5100.evil/';
  const readyBefore = publishedStates.filter((state) => state.state === 'ready').length;
  currentView.webContents.emit('did-finish-load');
  assert.equal(publishedStates.filter((state) => state.state === 'ready').length, readyBefore);
  assert.equal(embed.sameOriginUrl(currentView.webContents.getURL(), 'http://127.0.0.1:5100'), false);
  let requestResult;
  session.requestHandler(currentView.webContents, 'camera', (allow) => { requestResult = allow; });
  assert.equal(requestResult, false);
  assert.equal(session.checkHandler(currentView.webContents, 'camera'), false);
  controller.destroy();
  assert.equal(session.listenerCount('will-download'), 0);
  assert.equal(session.requestHandler, null);
  assert.equal(session.checkHandler, null);
});

console.log(`SnowLuma embed tests: ${passed}/9 passed.`);
