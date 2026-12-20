// desktop/host/snowluma.mjs 的单元测试：全部在临时目录里，用假 portOpen/spawnProcess/killProcess，
// 不实际启动任何进程、不打开任何端口，也不碰仓库里的 config.json / state。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const snow = await import(pathToFileURL(path.resolve(here, '..', 'desktop', 'host', 'snowluma.mjs')).href);
const {
  ensureSnowLuma, stopSnowLuma, restartSnowLuma, writeSnowLumaStatus, readSnowLumaStatus, buildSnowLumaStatus,
  resolveSnowLumaPorts, resolveSnowLumaWebui, resolveSnowLumaLaunchSpec, readSnowLumaConfig,
  portFromUrl, snowLumaStatePath, discoverSnowLumaInstall,
} = snow;

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-snowluma-manager-'));
let passed = 0;
const failures = [];
let seq = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`not ok - ${name}`);
    console.error(error?.stack || error);
  }
}

function dataDir(name) {
  seq += 1;
  const dir = path.join(tmpRoot, `${String(seq).padStart(2, '0')}-${name}`);
  fs.mkdirSync(path.join(dir, 'state'), { recursive: true });
  return dir;
}

function writeConfig(dir, snowluma) {
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ snowluma }, null, 2));
}

/** 假安装目录：index.mjs + node.exe + launcher.bat（让插件 helper 能认出来）+ runtime.json */
function fakeInstall(name, { webuiPort = 5109 } = {}) {
  const dir = path.join(tmpRoot, `install-${name}`);
  fs.mkdirSync(path.join(dir, 'config'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.mjs'), '// fake SnowLuma entry for tests only\n');
  fs.writeFileSync(path.join(dir, 'node.exe'), 'fake node placeholder\n');
  fs.writeFileSync(path.join(dir, 'launcher.bat'), '@echo off\r\n');
  fs.writeFileSync(path.join(dir, 'config', 'runtime.json'), JSON.stringify({ webuiPort }));
  return dir;
}

function readFileStatus(dir) {
  return JSON.parse(fs.readFileSync(snowLumaStatePath(dir), 'utf8'));
}

function assertStatusShape(status, label) {
  for (const key of ['state', 'owned', 'pid', 'homeDir', 'webuiUrl', 'error', 'hint', 'updatedAt']) {
    assert.ok(Object.hasOwn(status, key), `${label}: 缺字段 ${key}`);
  }
  assert.equal(typeof status.state, 'string', `${label}: state 应为 string`);
  assert.equal(typeof status.owned, 'boolean', `${label}: owned 应为 boolean`);
  assert.ok(status.pid === null || (Number.isInteger(status.pid) && status.pid > 0), `${label}: pid 应为 null 或正整数`);
  assert.ok(status.homeDir === null || typeof status.homeDir === 'string', `${label}: homeDir 应为 null/string`);
  assert.ok(status.webuiUrl === null || typeof status.webuiUrl === 'string', `${label}: webuiUrl 应为 null/string`);
  assert.equal(typeof status.error, 'string', `${label}: error 应为 string`);
  assert.equal(typeof status.hint, 'string', `${label}: hint 应为 string`);
  assert.ok(!Number.isNaN(Date.parse(status.updatedAt)), `${label}: updatedAt 应可解析`);
  if (status.state === 'failed' || status.state === 'not-installed') {
    assert.ok(status.error.length > 0, `${label}: ${status.state} 必须有 error（失败可见）`);
    assert.ok(status.hint.length > 0, `${label}: ${status.state} 必须有 hint（下一步）`);
  }
}

function assertFileMatches(dir, expected, label) {
  const file = readFileStatus(dir);
  assertStatusShape(file, `${label}（文件）`);
  for (const [key, value] of Object.entries(expected)) {
    assert.deepEqual(file[key], value, `${label}: 状态文件 ${key}`);
  }
  return file;
}

function fakeChild(pid) {
  const handlers = new Map();
  return {
    pid,
    once(event, fn) {
      const list = handlers.get(event) || [];
      list.push(fn);
      handlers.set(event, list);
      return this;
    },
    emit(event, ...args) {
      for (const fn of handlers.get(event) || []) fn(...args);
    },
  };
}

try {
  await test('纯函数：URL 端口、默认端口、启动规格（node.exe + index.mjs, cwd=home）', async () => {
    assert.equal(portFromUrl('http://127.0.0.1:3000', 3000), 3000);
    assert.equal(portFromUrl('', 3000), 3000);
    assert.equal(portFromUrl('not a url', 3001), 3001);
    assert.equal(portFromUrl('ws://127.0.0.1:4001/path', 3001), 4001);
    assert.equal(portFromUrl('http://127.0.0.1', 3000), 3000);
    assert.deepEqual(resolveSnowLumaPorts({}), { httpPort: 3000, wsPort: 3001 });
    assert.deepEqual(
      resolveSnowLumaPorts({ httpUrl: 'http://127.0.0.1:3100', wsUrl: 'ws://127.0.0.1:3101' }),
      { httpPort: 3100, wsPort: 3101 },
    );

    const missing = dataDir('missing-config');
    assert.deepEqual(readSnowLumaConfig(missing), {}, 'config.json 不存在应视为无配置');

    const install = fakeInstall('pure');
    const spec = resolveSnowLumaLaunchSpec({ homeDir: install, env: { DSH_NODE: 'C:\\should-not-be-used\\node.exe' } });
    assert.equal(spec.ok, true);
    assert.equal(spec.command, path.join(install, 'node.exe'), '有自带 node.exe 时优先它');
    assert.deepEqual(spec.args, [path.join(install, 'index.mjs')]);
    assert.equal(spec.cwd, install);

    const viaDsh = resolveSnowLumaLaunchSpec({ homeDir: install, env: { DSH_NODE: 'C:\\dsh-node.exe' }, existsSync: (p) => !String(p).endsWith('node.exe') && fs.existsSync(p) });
    assert.equal(viaDsh.ok, true);
    assert.equal(viaDsh.command, 'C:\\dsh-node.exe');
    assert.equal(viaDsh.cwd, install);

    const noEntry = path.join(tmpRoot, 'install-empty');
    fs.mkdirSync(noEntry, { recursive: true });
    const bad = resolveSnowLumaLaunchSpec({ homeDir: noEntry });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /index\.mjs/);
    assert.ok(bad.hint.length > 0);
  });

  await test('WebUI 端口：runtime.json（根布局 / app 布局）与默认 5100', async () => {
    const rootLayout = fakeInstall('webui-root', { webuiPort: 5099 });
    const w1 = resolveSnowLumaWebui({ homeDir: rootLayout, launcherPath: path.join(rootLayout, 'launcher.bat') });
    assert.equal(w1.port, 5099);
    assert.equal(w1.url, 'http://127.0.0.1:5099');

    const appLayout = path.join(tmpRoot, 'install-webui-app');
    fs.mkdirSync(path.join(appLayout, 'app', 'config'), { recursive: true });
    fs.writeFileSync(path.join(appLayout, 'app', 'config', 'runtime.json'), JSON.stringify({ webuiPort: 5101 }));
    fs.writeFileSync(path.join(appLayout, 'app', 'launcher.bat'), '');
    const w2 = resolveSnowLumaWebui({ homeDir: appLayout, launcherPath: path.join(appLayout, 'app', 'launcher.bat') });
    assert.equal(w2.port, 5101);

    const empty = path.join(tmpRoot, 'install-webui-none');
    fs.mkdirSync(empty, { recursive: true });
    const w3 = resolveSnowLumaWebui({ homeDir: empty, launcherPath: '' });
    assert.equal(w3.port, 5100);
    assert.equal(w3.url, 'http://127.0.0.1:5100');

    const w4 = resolveSnowLumaWebui({ snowluma: { webuiPort: 5200 } });
    assert.equal(w4.url, 'http://127.0.0.1:5200');
  });

  await test('发现：默认 helper 用 config.homeDir 找到安装（动态 import 插件 helper）', async () => {
    const install = fakeInstall('discover-default');
    const found = await discoverSnowLumaInstall({ snowluma: { homeDir: install } });
    assert.equal(found.ok, true);
    assert.equal(path.resolve(found.homeDir), path.resolve(install));
    assert.ok(String(found.launcher).toLowerCase().endsWith('launcher.bat'));
  });

  await test('not-installed：不 spawn，写全字段状态', async () => {
    const dir = dataDir('not-installed');
    writeConfig(dir, { homeDir: path.join(tmpRoot, 'definitely-not-here') });
    let spawnCalls = 0;
    const logs = [];
    const status = await ensureSnowLuma({
      dataDir: dir,
      log: (message) => logs.push(message),
      discoverInstall: async () => ({ ok: false, tried: [] }),
      portOpen: async () => false,
      spawnProcess: () => { spawnCalls += 1; throw new Error('not-installed 不应 spawn'); },
      killProcess: () => { throw new Error('not-installed 不应 kill'); },
    });
    assert.equal(status.state, 'not-installed');
    assert.equal(status.owned, false);
    assert.equal(status.pid, null);
    assert.equal(spawnCalls, 0);
    assert.ok(status.error.length > 0 && status.hint.length > 0);
    assertStatusShape(status, 'not-installed 返回值');
    assertFileMatches(dir, { state: 'not-installed', owned: false, pid: null, error: status.error, hint: status.hint }, 'not-installed');
    assert.ok(logs.length > 0);
  });

  await test('needs-login：WebUI 在听且 OneBot 未开 → 给地址，不 spawn', async () => {
    const dir = dataDir('needs-login');
    const install = fakeInstall('needs-login', { webuiPort: 5109 });
    writeConfig(dir, { homeDir: install, httpUrl: 'http://127.0.0.1:39991', wsUrl: 'ws://127.0.0.1:39992' });
    let spawnCalls = 0;
    const probed = [];
    const status = await ensureSnowLuma({
      dataDir: dir,
      portOpen: async (port) => { probed.push(port); return port === 5109; },
      spawnProcess: () => { spawnCalls += 1; throw new Error('needs-login 不应 spawn'); },
    });
    assert.equal(status.state, 'needs-login');
    assert.equal(status.owned, false);
    assert.equal(status.pid, null);
    assert.equal(status.webuiUrl, 'http://127.0.0.1:5109');
    assert.ok(status.hint.includes('http://127.0.0.1:5109'), 'hint 要给出扫码地址');
    assert.ok(probed.includes(39991));
    assert.ok(probed.includes(5109));
    assert.equal(spawnCalls, 0);
    assertFileMatches(dir, { state: 'needs-login', owned: false, pid: null, webuiUrl: 'http://127.0.0.1:5109' }, 'needs-login');
  });

  await test('external：OneBot 端口在听但不属本应用 → 不 spawn、owned:false', async () => {
    const dir = dataDir('external');
    const install = fakeInstall('external');
    writeConfig(dir, { homeDir: install, httpUrl: 'http://127.0.0.1:39991', wsUrl: 'ws://127.0.0.1:39992' });
    let spawnCalls = 0;
    let killCalls = 0;
    const status = await ensureSnowLuma({
      dataDir: dir,
      portOpen: async (port) => port === 39991,
      spawnProcess: () => { spawnCalls += 1; throw new Error('external 不应 spawn'); },
      killProcess: () => { killCalls += 1; return true; },
      isPidAlive: () => true,
    });
    assert.equal(status.state, 'external');
    assert.equal(status.owned, false);
    assert.equal(status.pid, null);
    assert.equal(spawnCalls, 0);
    assert.equal(killCalls, 0);
    assertFileMatches(dir, { state: 'external', owned: false, pid: null }, 'external');
  });

  await test('running（沿用自身记录）：owned:true + PID 存活 + OneBot 在听 → 不 spawn、不杀', async () => {
    const dir = dataDir('running-own');
    const install = fakeInstall('running-own');
    writeConfig(dir, { homeDir: install, httpUrl: 'http://127.0.0.1:39991', wsUrl: 'ws://127.0.0.1:39992' });
    writeSnowLumaStatus(dir, { state: 'running', owned: true, pid: 5150, homeDir: install, webuiUrl: 'http://127.0.0.1:5109' });
    let spawnCalls = 0;
    let killCalls = 0;
    const status = await ensureSnowLuma({
      dataDir: dir,
      portOpen: async (port) => port === 39991,
      isPidAlive: (pid) => pid === 5150,
      spawnProcess: () => { spawnCalls += 1; throw new Error('running 不应 spawn'); },
      killProcess: () => { killCalls += 1; return true; },
    });
    assert.equal(status.state, 'running');
    assert.equal(status.owned, true);
    assert.equal(status.pid, 5150);
    assert.equal(spawnCalls, 0);
    assert.equal(killCalls, 0);
    assertFileMatches(dir, { state: 'running', owned: true, pid: 5150 }, 'running-own');
  });

  await test('启动成功：starting → running/owned:true，spawn 参数正确、文件写入', async () => {
    const dir = dataDir('start-ok');
    const install = fakeInstall('start-ok', { webuiPort: 5109 });
    writeConfig(dir, { homeDir: install, httpUrl: 'http://127.0.0.1:39991', wsUrl: 'ws://127.0.0.1:39992' });
    let spawned = false;
    let pollsAfterSpawn = 0;
    const observed = [];
    const spawnSpecs = [];
    let killCalls = 0;
    const child = fakeChild(4242);
    const status = await ensureSnowLuma({
      dataDir: dir,
      pollMs: 2,
      timeoutMs: 1000,
      portOpen: async (port) => {
        if (port !== 39991 && port !== 39992) return false;
        if (!spawned) return false;
        observed.push(readFileStatus(dir));
        pollsAfterSpawn += 1;
        return pollsAfterSpawn >= 2;
      },
      spawnProcess: (spec) => {
        spawnSpecs.push(spec);
        const before = readFileStatus(dir);
        assert.equal(before.state, 'starting', 'spawn 前状态文件应为 starting');
        spawned = true;
        return child;
      },
      killProcess: () => { killCalls += 1; return true; },
      isPidAlive: () => false,
    });
    assert.equal(status.state, 'running');
    assert.equal(status.owned, true);
    assert.equal(status.pid, 4242);
    assert.equal(status.error, '');
    assert.equal(spawnSpecs.length, 1, '只应 spawn 一次');
    const spec = spawnSpecs[0];
    assert.equal(spec.command, path.join(install, 'node.exe'));
    assert.deepEqual(spec.args, [path.join(install, 'index.mjs')]);
    assert.equal(spec.cwd, install);
    assert.equal(spec.windowsHide, true);
    assert.equal(spec.stdio, 'ignore');
    assert.equal(spec.detached, false);
    assert.ok(observed.some((s) => s.state === 'starting' && s.owned === true && s.pid === 4242), '轮询期间状态文件应为 starting/owned:true/pid');
    assert.equal(killCalls, 0);
    assertFileMatches(dir, { state: 'running', owned: true, pid: 4242, homeDir: install, error: '', hint: '' }, 'start-ok');
  });

  await test('启动超时：进程退出后清理 owned/PID', async () => {
    const dir = dataDir('start-timeout');
    const install = fakeInstall('start-timeout', { webuiPort: 5109 });
    writeConfig(dir, { homeDir: install, httpUrl: 'http://127.0.0.1:39991', wsUrl: 'ws://127.0.0.1:39992' });
    const spawnSpecs = [];
    const kills = [];
    const seenStates = new Set();
    let spawned = false;
    const status = await ensureSnowLuma({
      dataDir: dir,
      pollMs: 3,
      timeoutMs: 25,
      portOpen: async (port) => {
        if (spawned && (port === 39991 || port === 39992)) seenStates.add(readFileStatus(dir).state);
        return false;
      },
      spawnProcess: (spec) => { spawnSpecs.push(spec); spawned = true; return fakeChild(7777); },
      killProcess: (target) => { kills.push(target); return true; },
      isPidAlive: () => false,
    });
    assert.equal(spawnSpecs.length, 1);
    assert.ok(seenStates.has('starting'), '轮询时状态文件应为 starting');
    assert.equal(status.state, 'failed');
    assert.equal(status.owned, false);
    assert.equal(status.pid, null);
    assert.match(status.error, /超时/);
    assert.ok(status.hint.length > 0);
    assert.deepEqual(kills, [{ pid: 7777, homeDir: install }], '超时应只清理刚 spawn 的 PID');
    assertFileMatches(dir, { state: 'failed', owned: false, pid: null, error: status.error, hint: status.hint }, 'timeout');
  });

  await test('启动超时 kill 失败保留 owned/PID，之后 stop 可重试', async () => {
    const dir = dataDir('timeout-kill-fail');
    const install = fakeInstall('timeout-kill-fail');
    writeConfig(dir, { homeDir: install, httpUrl: 'http://127.0.0.1:39991', wsUrl: 'ws://127.0.0.1:39992' });
    let alive = true;
    let killCalls = 0;
    const start = await ensureSnowLuma({ dataDir: dir, timeoutMs: 3, pollMs: 1, portOpen: async () => false,
      spawnProcess: () => fakeChild(7788), killProcess: () => { killCalls++; return false; }, isPidAlive: () => alive });
    assert.equal(start.state, 'failed'); assert.equal(start.owned, true); assert.equal(start.pid, 7788);
    assert.match(start.hint, /任务管理器/);
    const stopped = await stopSnowLuma({ dataDir: dir, isPidAlive: () => alive, verifyProcessIdentity: () => true,
      discoverInstall: async () => ({ ok: true, homeDir: install }), killProcess: () => { killCalls++; alive = false; return true; } });
    assert.equal(killCalls, 2, JSON.stringify({ start, stopped })); assert.equal(stopped.state, 'stopped'); assert.equal(stopped.owned, false);
  });

  await test('启动失败：spawn 抛错 / 进程提前退出 → failed + error/hint', async () => {
    const dir = dataDir('spawn-throw');
    const install = fakeInstall('spawn-throw');
    writeConfig(dir, { homeDir: install, httpUrl: 'http://127.0.0.1:39991', wsUrl: 'ws://127.0.0.1:39992' });
    let killCalls = 0;
    const thrown = await ensureSnowLuma({
      dataDir: dir,
      timeoutMs: 100,
      pollMs: 2,
      portOpen: async () => false,
      spawnProcess: () => { throw new Error('boom-spawn'); },
      killProcess: () => { killCalls += 1; return true; },
    });
    assert.equal(thrown.state, 'failed');
    assert.ok(thrown.error.includes('boom-spawn'));
    assert.ok(thrown.hint.length > 0);
    assert.equal(killCalls, 0);
    assertFileMatches(dir, { state: 'failed', owned: false, pid: null, error: thrown.error }, 'spawn-throw');

    const dir2 = dataDir('early-exit');
    const install2 = fakeInstall('early-exit');
    writeConfig(dir2, { homeDir: install2, httpUrl: 'http://127.0.0.1:39991', wsUrl: 'ws://127.0.0.1:39992' });
    let childRef = null;
    let emitted = false;
    const exited = await ensureSnowLuma({
      dataDir: dir2,
      timeoutMs: 500,
      pollMs: 3,
      portOpen: async () => {
        if (childRef && !emitted) { emitted = true; childRef.emit('exit', 1, null); }
        return false;
      },
      spawnProcess: () => { childRef = fakeChild(8888); return childRef; },
      killProcess: () => true,
      isPidAlive: () => false,
    });
    assert.equal(exited.state, 'failed');
    assert.match(exited.error, /提前退出/);
    assert.ok(exited.hint.length > 0);
    assertFileMatches(dir2, { state: 'failed', owned: false, pid: null }, 'early-exit');
  });

  await test('stop 只杀 owned:true、PID 存活且安装目录一致的进程', async () => {
    const dir = dataDir('stop-owned');
    const install = fakeInstall('stop-owned');
    writeConfig(dir, { homeDir: install });
    writeSnowLumaStatus(dir, { state: 'running', owned: true, pid: 4242, homeDir: install, webuiUrl: 'http://127.0.0.1:5109' });
    const kills = [];
    let alive = true;
    const status = await stopSnowLuma({
      dataDir: dir,
      isPidAlive: (pid) => pid === 4242 && alive,
      verifyProcessIdentity: () => true,
      killProcess: (target) => { kills.push(target); alive = false; return true; },
    });
    assert.deepEqual(kills, [{ pid: 4242, homeDir: install }]);
    assert.equal(status.state, 'stopped');
    assert.equal(status.owned, false);
    assert.equal(status.pid, null);
    assertFileMatches(dir, { state: 'stopped', owned: false, pid: null, homeDir: install }, 'stop-owned');
  });

  await test('stop kill 返回 false 或抛错且进程仍存活时保留 owned/PID', async () => {
    for (const killProcess of [() => false, () => { throw new Error('kill denied'); }]) {
      const dir = dataDir('stop-kill-failed');
      const install = fakeInstall('stop-kill-failed');
      writeConfig(dir, { homeDir: install });
      writeSnowLumaStatus(dir, { state: 'running', owned: true, pid: 4343, homeDir: install });
      const status = await stopSnowLuma({ dataDir: dir, isPidAlive: () => true, verifyProcessIdentity: () => true,
        discoverInstall: async () => ({ ok: true, homeDir: install }), killProcess });
      assert.equal(status.state, 'failed'); assert.equal(status.owned, true); assert.equal(status.pid, 4343);
      assert.match(status.hint, /任务管理器/);
      assertFileMatches(dir, { state: 'failed', owned: true, pid: 4343 }, 'stop-kill-failed');
      let retries = 0;
      const retry = await stopSnowLuma({ dataDir: dir, isPidAlive: () => true, verifyProcessIdentity: () => true,
        discoverInstall: async () => ({ ok: true, homeDir: install }), killProcess: () => { retries++; return false; } });
      assert.equal(retries, 1); assert.equal(retry.owned, true); assert.equal(retry.pid, 4343);
    }
  });

  await test('restart 并发去重，stop 失败时不再次 ensure', async () => {
    const missingDir = dataDir('restart-single-flight');
    let discoveries = 0;
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const opts = { dataDir: missingDir, discoverInstall: async () => { discoveries++; await gate; return { ok: false, tried: [] }; } };
    const a = restartSnowLuma(opts);
    const b = restartSnowLuma(opts);
    assert.equal(a, b);
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(discoveries, 1);
    release();
    assert.equal((await a).state, 'external');

    const dir = dataDir('restart-stop-failed');
    const install = fakeInstall('restart-stop-failed');
    writeConfig(dir, { homeDir: install });
    writeSnowLumaStatus(dir, { state: 'running', owned: true, pid: 8787, homeDir: install });
    let spawnCalls = 0;
    const failed = await restartSnowLuma({ dataDir: dir, discoverInstall: async () => ({ ok: true, homeDir: install }),
      isPidAlive: () => true, verifyProcessIdentity: () => true, killProcess: () => false,
      spawnProcess: () => { spawnCalls++; return fakeChild(9999); }, });
    assert.equal(failed.ok, false); assert.equal(failed.state, 'failed'); assert.equal(failed.owned, true); assert.equal(failed.pid, 8787);
    assert.equal(spawnCalls, 0, 'stop failed must not trigger another ensure/spawn');
  });

  await test('stop 不杀外部（owned:false）、不杀已死 PID、无记录时不写文件', async () => {
    const dir = dataDir('stop-external');
    const install = fakeInstall('stop-external');
    writeConfig(dir, { homeDir: install });
    writeSnowLumaStatus(dir, { state: 'external', owned: false, pid: null, homeDir: install, webuiUrl: 'http://127.0.0.1:5109' });
    let killCalls = 0;
    const status = await stopSnowLuma({
      dataDir: dir,
      killProcess: () => { killCalls += 1; return true; },
      isPidAlive: () => true,
    });
    assert.equal(killCalls, 0, '外部 SnowLuma 不能杀');
    assert.equal(status.state, 'external');
    assertFileMatches(dir, { state: 'external', owned: false, pid: null }, 'stop-external');

    const dir2 = dataDir('stop-dead');
    const install2 = fakeInstall('stop-dead');
    writeConfig(dir2, { homeDir: install2 });
    writeSnowLumaStatus(dir2, { state: 'running', owned: true, pid: 6666, homeDir: install2, webuiUrl: 'http://127.0.0.1:5109' });
    let killCalls2 = 0;
    const status2 = await stopSnowLuma({
      dataDir: dir2,
      killProcess: () => { killCalls2 += 1; return true; },
      isPidAlive: () => false,
    });
    assert.equal(killCalls2, 0);
    assert.equal(status2.state, 'stopped');
    assert.equal(status2.owned, false);
    assert.equal(status2.pid, null);
    assertFileMatches(dir2, { state: 'stopped', owned: false, pid: null }, 'stop-dead');

    const dir3 = dataDir('stop-no-record');
    const status3 = await stopSnowLuma({ dataDir: dir3, killProcess: () => { throw new Error('不应 kill'); } });
    assert.equal(status3.state, 'stopped');
    assert.equal(fs.existsSync(snowLumaStatePath(dir3)), false, '没有记录时不应凭空写状态文件');
  });

  await test('stop 目录不一致时不杀（防配置漂移 / PID 复用误杀）', async () => {
    const dir = dataDir('stop-mismatch');
    const install = fakeInstall('stop-mismatch');
    const other = path.join(tmpRoot, 'install-other');
    fs.mkdirSync(other, { recursive: true });
    writeConfig(dir, { homeDir: install });
    writeSnowLumaStatus(dir, { state: 'running', owned: true, pid: 4242, homeDir: other, webuiUrl: 'http://127.0.0.1:5109' });
    let kills = 0;
    const status = await stopSnowLuma({
      dataDir: dir,
      isPidAlive: () => true,
      killProcess: () => { kills += 1; return true; },
    });
    assert.equal(kills, 0);
    assert.equal(status.state, 'external');
    assert.equal(status.owned, false);
    assert.equal(status.pid, null);
    assert.ok(status.error.length > 0 && status.hint.length > 0);
  });

  await test('stop 进程身份与 SnowLuma 安装路径不符时不杀并保留记录', async () => {
    const dir = dataDir('stop-pid-reused');
    const install = fakeInstall('stop-pid-reused');
    writeConfig(dir, { homeDir: install });
    writeSnowLumaStatus(dir, { state: 'running', owned: true, pid: 4545, homeDir: install });
    let kills = 0;
    const status = await stopSnowLuma({ dataDir: dir, isPidAlive: () => true, discoverInstall: async () => ({ ok: true, homeDir: install }),
      verifyProcessIdentity: () => false, killProcess: () => { kills++; return true; } });
    assert.equal(kills, 0); assert.equal(status.state, 'failed'); assert.equal(status.owned, true); assert.equal(status.pid, 4545);
    assert.match(status.hint, /PID 复用/);
    assertFileMatches(dir, { state: 'failed', owned: true, pid: 4545 }, 'stop-pid-reused');
  });

  await test('状态文件原子写：先写 .tmp 再 rename，字段齐全，无残留', async () => {
    const dir = dataDir('atomic');
    const calls = [];
    const fakeFs = {
      mkdirSync: (...args) => fs.mkdirSync(...args),
      writeFileSync: (file, data, enc) => { calls.push(['write', file]); fs.writeFileSync(file, data, enc); },
      renameSync: (from, to) => { calls.push(['rename', from, to]); fs.renameSync(from, to); },
      unlinkSync: (file) => fs.unlinkSync(file),
      readFileSync: (...args) => fs.readFileSync(...args),
    };
    const stamp = Date.parse('2026-12-19T12:00:00.000Z');
    const status = writeSnowLumaStatus(dir, {
      state: 'starting', owned: true, pid: 4242, homeDir: 'D:\\SnowLuma',
      webuiUrl: 'http://127.0.0.1:5099', error: '', hint: '',
    }, { fsImpl: fakeFs, now: () => stamp });
    assert.equal(calls.length, 2, '应只有一次写临时文件 + 一次 rename');
    assert.equal(calls[0][0], 'write');
    assert.ok(calls[0][1].endsWith('.tmp'), '先写临时文件');
    assert.equal(calls[1][0], 'rename');
    assert.equal(calls[1][1], calls[0][1]);
    assert.equal(calls[1][2], snowLumaStatePath(dir));
    assert.equal(status.updatedAt, '2026-12-19T12:00:00.000Z');
    assertStatusShape(status, 'atomic');
    const file = readFileStatus(dir);
    for (const key of ['state', 'owned', 'pid', 'homeDir', 'webuiUrl', 'error', 'hint', 'updatedAt']) {
      assert.ok(Object.hasOwn(file, key), `状态文件缺字段 ${key}`);
    }
    assert.equal(file.state, 'starting');
    assert.equal(file.owned, true);
    assert.equal(file.pid, 4242);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'state')), ['snowluma-desktop.json'], 'state 目录不应残留 .tmp');
    assert.equal(buildSnowLumaStatus({ state: 'living' }, () => stamp).state, 'failed', '未知 state 兜底为 failed');
    assert.equal(readSnowLumaStatus(dataDir('no-state-file')), null);
  });
} finally {
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* 清理失败不影响结果 */ }
}

console.log('');
if (failures.length) {
  console.error(`失败 ${failures.length} 项，通过 ${passed} 项`);
  for (const item of failures) console.error(`  ✗ ${item.name}`);
  process.exitCode = 1;
} else {
  console.log(`全部通过：${passed} 项（临时目录已清理，未启动真实进程、未打开真实端口）`);
}
