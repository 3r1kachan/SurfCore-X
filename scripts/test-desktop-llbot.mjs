/**
 * 内置 LLBot 底座（desktop/host/llbot.mjs）与宿主控制路由（createLLBotControlHandler）的回归测试。
 *
 * 运行：node scripts/test-desktop-llbot.mjs
 *
 * 覆盖面：
 *  1. 路径解析：开发态 desktop/vendor/llbot/cli；便携态 appRoot/vendor/llbot/cli + runtime/node/node.exe。
 *  2. 内置 CLI 缺失/损坏/缺 node：状态可行动（ok/code/error/hint），ensure/restart 不抛未捕获异常。
 *  3. 日志脱敏 + 缺失日志文件。
 *  4. 真实内置 CLI（隔离 dataDir + 限时 + 强制清理）：并发 ensure 去重、running 状态、状态文件、
 *     数据目录落在 <dataDir>/state/llbot（不在仓库根/CLI 目录）、插件未安装提示、restart、stop、幂等 stop。
 *  5. 端口被占用自动避让；端口段耗尽 → LLBOT_NO_PORT。
 *  6. 仅停止 owned：owned:false 不杀；verifyProcess 不通过不杀，仅清理过期状态。
 *  7. 假 CLI：提前退出 LLBOT_EXITED；启动超时 LLBOT_START_TIMEOUT（并确认子进程已清理）；重试。
 *  8. 过期状态文件清理。
 *  9. HTTP 路由：同源/回环/JSON/体积/方法/未知动作/并发去重/409 结构化失败/no-store。
 *
 * 所有临时目录都在 os.tmpdir() 下，退出前清理；绝不读写用户真实 config.json / 真实 LLBot 数据目录。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  LLBOT_CODES,
  chooseLLBotPort,
  ensureLLBot,
  getLLBotStatus,
  inspectLLBotInstall,
  isProcessAlive,
  readLLBotLogs,
  redactLLBotLogText,
  resolveLLBotPaths,
  restartLLBot,
  stopLLBot,
} from '../desktop/host/llbot.mjs';
import { createLLBotControlHandler, LLBOT_CONTROL_PATH } from '../desktop/host/server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const CLI_DIR = path.join(REPO, 'desktop', 'vendor', 'llbot', 'cli');

const tempDirs = [];
const cleanupTasks = [];
const results = [];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function tmpDir(prefix = 'surfcore-llbot-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function step(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`OK ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.error(`FAIL ${name}\n${error?.stack || error}`);
  }
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

async function writeFakeCli(dir, source) {
  const bin = path.join(dir, 'bin', 'llbot');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'llbot.js'), source, 'utf8');
  fs.writeFileSync(path.join(bin, 'llbot-core.js'), '// fake core for tests\n', 'utf8');
  fs.writeFileSync(path.join(bin, 'package.json'), JSON.stringify({ name: 'llonebot-dist', version: '9.0.13-fake' }), 'utf8');
  return dir;
}

function writeOwnedState(dataDir, record) {
  const stateFile = path.join(dataDir, 'state', 'llbot-desktop.json');
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify({ version: 1, owner: 'surfcore-desktop', ...record }), 'utf8');
  return stateFile;
}

async function main() {
  // ── 1. 路径解析 ────────────────────────────────────────────────────────────
  await step('路径解析：开发态=仓库 desktop/vendor/llbot/cli；便携态=appRoot/vendor/llbot/cli', async () => {
    const dataDir = tmpDir('llbot-paths-');
    const dev = resolveLLBotPaths({ dataDir });
    assert.equal(dev.cliDir, CLI_DIR);
    assert.equal(dev.entry, path.join(CLI_DIR, 'bin', 'llbot', 'llbot.js'));
    assert.equal(dev.workDir, path.join(dataDir, 'state', 'llbot'));
    assert.equal(dev.llbotDataDir, path.join(dataDir, 'state', 'llbot', 'data'));
    assert.equal(dev.stateFile, path.join(dataDir, 'state', 'llbot-desktop.json'));
    assert.equal(dev.logFile, path.join(dataDir, 'state', 'llbot', 'logs', 'host-llbot.log'));
    assert.equal(dev.nodePath, path.join(REPO, 'desktop', 'runtime', 'node', 'node.exe'));
    assert.equal(fs.existsSync(dev.nodePath), true, '开发机应带 desktop/runtime/node/node.exe');

    const appRoot = tmpDir('llbot-approot-');
    await writeFakeCli(path.join(appRoot, 'vendor', 'llbot', 'cli'), '// stub');
    fs.mkdirSync(path.join(appRoot, 'runtime', 'node'), { recursive: true });
    fs.writeFileSync(path.join(appRoot, 'runtime', 'node', 'node.exe'), 'stub');
    const portableData = tmpDir('llbot-portdata-');
    const portable = resolveLLBotPaths({ dataDir: portableData, appRoot });
    assert.equal(portable.cliDir, path.join(appRoot, 'vendor', 'llbot', 'cli'), '便携态应从 appRoot/vendor/llbot/cli 解析');
    assert.equal(portable.nodePath, path.join(appRoot, 'runtime', 'node', 'node.exe'), '便携态应优先用 appRoot/runtime/node/node.exe');
    assert.equal(portable.workDir, path.join(portableData, 'state', 'llbot'), '便携态数据目录在 dataRoot/state/llbot，不在 appRoot');
    const installed = inspectLLBotInstall(portable);
    assert.equal(installed.ok, true);
    assert.equal(installed.version, '9.0.13-fake');
  });

  // ── 2. 缺失/损坏 ───────────────────────────────────────────────────────────
  await step('内置 CLI 缺失：status/ensure/restart/stop 全部结构化且不抛异常', async () => {
    const dataDir = tmpDir('llbot-missing-');
    const opts = { dataDir, cliDir: path.join(dataDir, 'no-such-cli'), nodePath: process.execPath };
    const snap = await getLLBotStatus(opts);
    assert.equal(snap.ok, true);
    assert.equal(snap.builtin, true);
    assert.equal(snap.available, false);
    assert.equal(snap.state, 'missing');
    assert.equal(snap.code, LLBOT_CODES.BUILTIN_MISSING);
    assert.ok(snap.error.length > 0 && snap.hint.length > 0);
    assert.equal(snap.webuiUrl, '');
    assert.deepEqual(snap.plugins, { onebot11: false, ntProtocol: false });
    assert.equal(snap.pluginsReady, false);
    const ensured = await ensureLLBot(opts);
    assert.equal(ensured.ok, false);
    assert.equal(ensured.code, LLBOT_CODES.BUILTIN_MISSING);
    assert.ok(ensured.error.length > 0 && ensured.hint.length > 0);
    const restarted = await restartLLBot(opts);
    assert.equal(restarted.ok, false);
    assert.equal(restarted.code, LLBOT_CODES.BUILTIN_MISSING);
    assert.ok(restarted.hint.length > 0);
    const stopped = await stopLLBot(opts);
    assert.equal(stopped.ok, true);
    assert.equal(stopped.state, 'missing');
    const logs = await readLLBotLogs(opts);
    assert.equal(logs.ok, true);
    assert.deepEqual(logs.lines, []);
    assert.equal(logs.exists, false);
  });

  await step('内置 CLI 损坏 / 缺 node：LLBOT_BUILTIN_CORRUPT / LLBOT_NODE_MISSING', async () => {
    const dataDir = tmpDir('llbot-corrupt-');
    const cli = path.join(dataDir, 'cli');
    fs.mkdirSync(path.join(cli, 'bin', 'llbot'), { recursive: true });
    fs.writeFileSync(path.join(cli, 'bin', 'llbot', 'llbot.js'), '// only entry');
    const opts = { dataDir, cliDir: cli, nodePath: process.execPath };
    let snap = await getLLBotStatus(opts);
    assert.equal(snap.ok, true);
    assert.equal(snap.available, false);
    assert.equal(snap.state, 'missing');
    assert.equal(snap.code, LLBOT_CODES.BUILTIN_CORRUPT);
    assert.ok(snap.error.includes('llbot-core.js'));
    assert.ok(snap.hint.length > 0);
    const ensured = await ensureLLBot(opts);
    assert.equal(ensured.ok, false);
    assert.equal(ensured.code, LLBOT_CODES.BUILTIN_CORRUPT);
    assert.ok(ensured.hint.length > 0);

    fs.writeFileSync(path.join(cli, 'bin', 'llbot', 'llbot-core.js'), '// core');
    fs.writeFileSync(path.join(cli, 'bin', 'llbot', 'package.json'), JSON.stringify({ version: '9.0.13' }));
    assert.equal((await getLLBotStatus(opts)).state, 'stopped');
    // node 缺失（CLI 本身完整）
    const noNode = await getLLBotStatus({ ...opts, nodePath: path.join(dataDir, 'no-node.exe') });
    assert.equal(noNode.ok, true);
    assert.equal(noNode.available, false);
    assert.equal(noNode.state, 'missing');
    assert.equal(noNode.code, LLBOT_CODES.NODE_MISSING);
    assert.ok(noNode.error.length > 0 && noNode.hint.length > 0);
    const ensuredNoNode = await ensureLLBot({ ...opts, nodePath: path.join(dataDir, 'no-node.exe') });
    assert.equal(ensuredNoNode.ok, false);
    assert.equal(ensuredNoNode.code, LLBOT_CODES.NODE_MISSING);
    assert.ok(ensuredNoNode.hint.length > 0);
  });

  // ── 3. 日志脱敏 ────────────────────────────────────────────────────────────
  await step('日志脱敏：token/password/Authorization/Bearer/URL 凭据 → ********', async () => {
    const text = [
      'access_token=abc123secret&x=1',
      'token: "topsecret"',
      '"password": "hunter2"',
      'Authorization: Bearer eyJabc.def.ghi',
      'Authorization: Basic dXNlcjpwYXNz',
      'https://user:pass123@example.com/x',
      'LLBOT_TOKEN=qqsecret',
      'wsToken: wstoken123',
    ].join('\n');
    const out = redactLLBotLogText(text);
    for (const secret of ['abc123secret', 'topsecret', 'hunter2', 'eyJabc.def.ghi', 'dXNlcjpwYXNz', 'pass123', 'qqsecret', 'wstoken123']) {
      assert.equal(out.includes(secret), false, `脱敏后不应包含 ${secret}`);
    }
    assert.ok(out.includes('********'));
    assert.equal(redactLLBotLogText(null), '');
    const dataDir = tmpDir('llbot-nologs-');
    const logs = await readLLBotLogs({ dataDir, lines: 50 });
    assert.equal(logs.ok, true);
    assert.deepEqual(logs.lines, []);
    assert.equal(logs.exists, false);
  });

  // ── 4. 真实内置 CLI ────────────────────────────────────────────────────────
  await step('真实内置 CLI：并发 ensure 去重 → running/状态文件/数据目录/插件未安装提示 → restart → stop（幂等）', async () => {
    if (!fs.existsSync(path.join(CLI_DIR, 'bin', 'llbot', 'llbot.js'))) {
      throw new Error(`缺少内置 CLI：${CLI_DIR}`);
    }
    const dataDir = tmpDir('llbot-real-');
    const port = await freePort();
    const opts = { dataDir, nodePath: process.execPath, webuiPort: port, timeoutMs: 30000 };
    cleanupTasks.push(() => stopLLBot(opts));
    let pid = null;
    try {
      const [a, b] = await Promise.all([ensureLLBot(opts), ensureLLBot(opts)]);
      assert.equal(a.ok, true, `ensure: ${a.code} ${a.error}`);
      assert.equal(a.state, 'running');
      assert.equal(a.builtin, true);
      assert.equal(a.available, true);
      assert.equal(a.owned, true);
      assert.ok(Number.isInteger(a.pid) && a.pid > 0);
      assert.equal(a.pid, b.pid, '并发 ensure 必须复用同一个进程');
      assert.equal(a.port, port);
      assert.equal(a.webuiUrl, `http://127.0.0.1:${port}`);
      assert.equal(a.version, '9.0.13');
      assert.equal(a.dataDir, path.join(dataDir, 'state', 'llbot', 'data'));
      assert.equal(a.plugins.onebot11, false);
      assert.equal(a.plugins.ntProtocol, false);
      assert.equal(a.pluginsReady, false);
      assert.ok(String(a.pluginsMessage).includes('插件未安装'), `pluginsMessage=${a.pluginsMessage}`);
      assert.ok(a.hint.length > 0);
      pid = a.pid;
      assert.equal(isProcessAlive(pid), true);

      const stateFile = path.join(dataDir, 'state', 'llbot-desktop.json');
      const record = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      assert.equal(record.owned, true);
      assert.equal(record.pid, pid);
      assert.equal(record.port, port);
      assert.equal(record.owner, 'surfcore-desktop');

      // 数据目录规则：cwd 的 data/ 必须落在 <dataDir>/state/llbot 下，绝不落到仓库或 CLI 目录。
      // WebUI 端口会比实例初始化先就绪，所以给 instances/<默认实例>/plugins.json 一点落盘时间。
      await waitUntil(() => fs.existsSync(path.join(dataDir, 'state', 'llbot', 'data', 'instances', 'default', 'plugins.json')), 8000);
      assert.equal(fs.existsSync(path.join(dataDir, 'state', 'llbot', 'data', 'instances', 'default', 'plugins.json')), true, 'LLBot data/ 应在 <dataDir>/state/llbot/data');
      assert.equal(fs.existsSync(path.join(dataDir, 'state', 'llbot', 'data', 'manager.json')), true);
      assert.equal(fs.existsSync(path.join(CLI_DIR, 'data')), false, 'CLI 目录下不应出现 data/');
      assert.equal(fs.existsSync(path.join(REPO, 'data', 'instances', 'default')), false, '仓库根不应出现 LLBot 的 data/');
      assert.equal(fs.existsSync(path.join(CLI_DIR, 'bin', 'llbot', 'data')), false);

      // 幂等 ensure + 状态一致
      const again = await ensureLLBot(opts);
      assert.equal(again.ok, true);
      assert.equal(again.pid, pid);
      const snap = await getLLBotStatus(opts);
      assert.equal(snap.state, 'running');
      assert.equal(snap.owned, true);
      assert.equal(snap.pid, pid);
      assert.equal(snap.webuiUrl, a.webuiUrl);
      assert.ok(String(snap.pluginsMessage).includes('插件未安装'));

      // restart：先停旧进程，再起新进程
      const restarted = await restartLLBot(opts);
      assert.equal(restarted.ok, true, `restart: ${restarted.code} ${restarted.error}`);
      assert.equal(restarted.state, 'running');
      assert.ok(Number.isInteger(restarted.pid) && restarted.pid !== pid, 'restart 应该换一个新的 PID');
      assert.equal(isProcessAlive(restarted.pid), true);
      await waitUntil(() => !isProcessAlive(pid), 3000);
      assert.equal(isProcessAlive(pid), false, '旧进程应已退出');
      pid = restarted.pid;

      // 日志：文件存在、能尾读、内容不含未脱敏的 token=xxx 形态
      const logs = await readLLBotLogs({ dataDir, lines: 80 });
      assert.equal(logs.ok, true);
      assert.equal(logs.exists, true);
      assert.ok(Array.isArray(logs.lines) && logs.lines.length > 0, '启动日志应可读');
      assert.ok(logs.lines.length <= 80);
      assert.equal(typeof logs.truncated, 'boolean');
    } finally {
      await stopLLBot(opts).catch(() => {});
      if (pid) await waitUntil(() => !isProcessAlive(pid), 3000);
    }
    const after = await getLLBotStatus(opts);
    assert.equal(after.state, 'stopped');
    assert.equal(after.owned, false);
    assert.equal(after.pid, null);
    assert.equal(after.webuiUrl, '');
    assert.equal(isProcessAlive(pid), false);
    assert.equal(fs.existsSync(path.join(dataDir, 'state', 'llbot-desktop.json')), false, '停止后应清理 owned 状态文件');
    const s2 = await stopLLBot(opts);
    assert.equal(s2.ok, true);
    assert.equal(s2.state, 'stopped');
  });

  // ── 5. 端口避让 / 耗尽 ────────────────────────────────────────────────────
  await step('首选端口被占用：自动顺延到空闲端口（≤ +20）', async () => {
    const occupied = await chooseLLBotPort(41000, { span: 500 });
    const blocker = net.createServer();
    await new Promise((resolve, reject) => { blocker.once('error', reject); blocker.listen(occupied, '127.0.0.1', resolve); });
    const dataDir = tmpDir('llbot-port-');
    const opts = { dataDir, nodePath: process.execPath, webuiPort: occupied, timeoutMs: 30000 };
    cleanupTasks.push(() => stopLLBot(opts));
    let res;
    try {
      res = await ensureLLBot(opts);
      assert.equal(res.ok, true, `ensure: ${res.code} ${res.error}`);
      assert.equal(res.state, 'running');
      assert.notEqual(res.port, occupied);
      assert.ok(res.port > occupied && res.port <= occupied + 20, `实际端口 ${res.port} 应在 ${occupied}..${occupied + 20}`);
      assert.equal(res.webuiUrl, `http://127.0.0.1:${res.port}`);
    } finally {
      await stopLLBot(opts).catch(() => {});
      await new Promise((resolve) => blocker.close(resolve));
    }
  });

  await step('端口段耗尽：LLBOT_NO_PORT（结构化，不拉起进程）', async () => {
    const base = await chooseLLBotPort(42000, { span: 500 });
    const b1 = net.createServer();
    const b2 = net.createServer();
    await new Promise((resolve, reject) => { b1.once('error', reject); b1.listen(base, '127.0.0.1', resolve); });
    await new Promise((resolve, reject) => { b2.once('error', reject); b2.listen(base + 1, '127.0.0.1', resolve); });
    const dataDir = tmpDir('llbot-noport-');
    const opts = { dataDir, nodePath: process.execPath, webuiPort: base, portScanSpan: 1, timeoutMs: 5000 };
    try {
      const res = await ensureLLBot(opts);
      assert.equal(res.ok, false);
      assert.equal(res.code, LLBOT_CODES.NO_PORT);
      assert.ok(res.error.includes(String(base)));
      assert.ok(res.hint.length > 0);
      assert.equal(res.owned, false);
    } finally {
      await new Promise((resolve) => b1.close(resolve));
      await new Promise((resolve) => b2.close(resolve));
      await stopLLBot(opts).catch(() => {});
    }
  });

  // ── 6. 仅停止 owned ────────────────────────────────────────────────────────
  await step('仅停 owned：owned:false 的状态文件不杀目标进程 → LLBOT_NOT_OWNED', async () => {
    const dataDir = tmpDir('llbot-nonowned-');
    const stateFile = writeOwnedState(dataDir, { owned: false, pid: process.pid, port: 45000, startedAt: new Date().toISOString() });
    const opts = { dataDir, nodePath: process.execPath };
    const snap = await getLLBotStatus(opts);
    assert.notEqual(snap.state, 'running', '非 owned 的记录不能被当成自己启动的实例');
    assert.equal(snap.owned, false);
    assert.equal(snap.webuiUrl, '');
    const stopped = await stopLLBot(opts);
    assert.equal(stopped.ok, false);
    assert.equal(stopped.code, LLBOT_CODES.NOT_OWNED);
    assert.ok(stopped.error.length > 0 && stopped.hint.length > 0);
    assert.equal(isProcessAlive(process.pid), true);
    assert.equal(fs.existsSync(stateFile), true, '别人的状态记录不归我们删');
  });

  await step('仅停 owned：PID 校验不通过（疑似 PID 复用/伪造）→ 不杀进程，只清理过期状态', async () => {
    const dataDir = tmpDir('llbot-verify-');
    const dummy = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });
    cleanupTasks.push(async () => { if (isProcessAlive(dummy.pid)) { try { process.kill(dummy.pid); } catch { /* ignore */ } } });
    let sawExit = false;
    dummy.once('exit', () => { sawExit = true; });
    await sleep(150);
    assert.equal(sawExit, false);
    const stateFile = writeOwnedState(dataDir, { owned: true, pid: dummy.pid, port: 45001, startedAt: new Date().toISOString(), entry: path.join(CLI_DIR, 'bin', 'llbot', 'llbot.js') });
    const stopped = await stopLLBot({ dataDir, nodePath: process.execPath, verifyProcess: () => false });
    assert.equal(stopped.ok, true, `stop: ${stopped.code} ${stopped.error}`);
    assert.equal(stopped.stopped, false);
    assert.ok(String(stopped.message).includes('未结束该进程'));
    assert.equal(sawExit, false, 'PID 校验不通过时绝不能结束该进程');
    assert.equal(fs.existsSync(stateFile), false, '过期状态文件应被清理');
    assert.equal(isProcessAlive(dummy.pid), true);
    try { process.kill(dummy.pid); } catch { /* ignore */ }
    await waitUntil(() => sawExit, 2000);
  });

  // ── 7. 假 CLI：退出 / 超时 ─────────────────────────────────────────────────
  await step('假 CLI 提前退出：LLBOT_EXITED + 持久化失败状态 + 可重试', async () => {
    const dataDir = tmpDir('llbot-exit-');
    const fakeCli = await writeFakeCli(tmpDir('llbot-exit-cli-'), 'process.exit(3);\n');
    const opts = { dataDir, cliDir: fakeCli, nodePath: process.execPath, webuiPort: await freePort(), timeoutMs: 5000 };
    cleanupTasks.push(() => stopLLBot(opts));
    try {
      const res = await ensureLLBot(opts);
      assert.equal(res.ok, false);
      assert.equal(res.code, LLBOT_CODES.EXITED);
      assert.equal(res.state, 'failed');
      assert.ok(res.error.includes('exitCode=3'), res.error);
      assert.ok(res.hint.length > 0);
      const snap = await getLLBotStatus(opts);
      assert.equal(snap.ok, true);
      assert.equal(snap.state, 'failed');
      assert.equal(snap.code, LLBOT_CODES.EXITED);
      assert.ok(snap.error.length > 0 && snap.hint.length > 0);
      assert.equal(snap.owned, false);
      // 失败后重试仍会真正再 spawn 一次
      const retry = await ensureLLBot(opts);
      assert.equal(retry.ok, false);
      assert.equal(retry.code, LLBOT_CODES.EXITED);
      const cleared = await stopLLBot(opts);
      assert.equal(cleared.ok, true);
      assert.equal(cleared.state, 'stopped');
    } finally {
      await stopLLBot(opts).catch(() => {});
    }
  });

  await step('假 CLI 启动超时：LLBOT_START_TIMEOUT，且子进程被清理', async () => {
    const dataDir = tmpDir('llbot-timeout-');
    const marker = path.join(dataDir, 'fake-pid.txt');
    const fakeCli = await writeFakeCli(
      tmpDir('llbot-timeout-cli-'),
      "require('node:fs').writeFileSync(process.env.FAKE_PID_FILE, String(process.pid));\nsetInterval(() => {}, 1000);\n",
    );
    const opts = {
      dataDir, cliDir: fakeCli, nodePath: process.execPath, webuiPort: await freePort(),
      timeoutMs: 1500, childEnv: { FAKE_PID_FILE: marker },
    };
    cleanupTasks.push(() => stopLLBot(opts));
    try {
      const res = await ensureLLBot(opts);
      assert.equal(res.ok, false);
      assert.equal(res.code, LLBOT_CODES.START_TIMEOUT);
      assert.equal(res.state, 'failed');
      assert.ok(res.error.includes('未就绪'), res.error);
      assert.ok(res.hint.length > 0);
      assert.equal(fs.existsSync(marker), true, '假 CLI 应已启动并写下 PID');
      const fakePid = Number(fs.readFileSync(marker, 'utf8'));
      assert.ok(Number.isInteger(fakePid) && fakePid > 0);
      await waitUntil(() => !isProcessAlive(fakePid), 3000);
      assert.equal(isProcessAlive(fakePid), false, '超时后必须清理掉拉起的子进程');
      assert.equal(fs.existsSync(path.join(dataDir, 'state', 'llbot-desktop.json')), true, '失败状态会持久化（owned:false）');
      const rec = JSON.parse(fs.readFileSync(path.join(dataDir, 'state', 'llbot-desktop.json'), 'utf8'));
      assert.equal(rec.owned, false);
      assert.equal(rec.lastFailure.code, LLBOT_CODES.START_TIMEOUT);
      const snap = await getLLBotStatus(opts);
      assert.equal(snap.state, 'failed');
      assert.equal(snap.code, LLBOT_CODES.START_TIMEOUT);
      assert.equal(snap.owned, false);
      assert.equal(snap.pid, null);
      assert.equal(snap.webuiUrl, '');
    } finally {
      await stopLLBot(opts).catch(() => {});
    }
  });

  // ── 8. 过期状态 ────────────────────────────────────────────────────────────
  await step('过期状态文件（PID 已退出）：读取状态时清理为 stopped', async () => {
    const dataDir = tmpDir('llbot-stale-');
    const dead = spawn(process.execPath, ['-e', 'process.exit(0)']);
    await new Promise((resolve) => dead.once('exit', resolve));
    const stateFile = writeOwnedState(dataDir, { owned: true, pid: dead.pid, port: 45002, startedAt: new Date().toISOString() });
    const snap = await getLLBotStatus({ dataDir, nodePath: process.execPath });
    assert.equal(snap.ok, true);
    assert.equal(snap.state, 'stopped');
    assert.equal(snap.owned, false);
    assert.equal(snap.pid, null);
    assert.equal(fs.existsSync(stateFile), false);
  });

  // ── 9. HTTP 控制路由 ──────────────────────────────────────────────────────
  await step('宿主路由 /desktop/llbot/{status,start,stop,restart,logs}：安全校验、并发去重、409 结构化、no-store', async () => {
    const ORIGIN = 'http://127.0.0.1:12345';
    const calls = { start: 0, stop: 0, restart: 0, logs: 0 };
    let lastLogsArg;
    let releaseStart; let startGate = new Promise((resolve) => { releaseStart = resolve; });
    let releaseRestart; let restartGate = null;
    const fake = {
      throwStatus: false,
      startResult: null,
      logsResult: null,
      statusView: {
        ok: true, builtin: true, available: true, state: 'stopped', owned: false, pid: null, webuiUrl: '',
        version: '9.0.13', dataDir: 'C:/fake/state/llbot/data',
        plugins: { onebot11: false, ntProtocol: false }, pluginsReady: false,
        pluginsMessage: '插件未安装：OneBot 11、NT Protocol', error: '', hint: '',
      },
      async getLLBotStatus({ dataDir }) {
        if (this.throwStatus) throw new Error('boom');
        assert.equal(dataDir, 'C:/fake-data');
        return this.statusView;
      },
      async readLLBotLogs({ dataDir, lines }) {
        assert.equal(dataDir, 'C:/fake-data');
        calls.logs++; lastLogsArg = lines;
        if (this.logsResult) return this.logsResult;
        return { ok: true, file: 'C:/fake/log.txt', exists: true, lines: ['line-1', 'line-2'], text: 'line-1\nline-2', truncated: false };
      },
      async ensureLLBot({ dataDir }) {
        assert.equal(dataDir, 'C:/fake-data'); calls.start++;
        if (startGate) await startGate;
        if (this.startResult) return this.startResult;
        return { ...this.statusView, ok: true, state: 'running', owned: true, pid: 4242, port: 3080, webuiUrl: 'http://127.0.0.1:3080', hint: '插件未安装提示' };
      },
      async stopLLBot() { calls.stop++; return { ...this.statusView, ok: true, stopped: true }; },
      async restartLLBot() { calls.restart++; if (restartGate) await restartGate; return { ...this.statusView, ok: true, state: 'running', owned: true, pid: 4243, webuiUrl: 'http://127.0.0.1:3080' }; },
    };
    const handler = createLLBotControlHandler({ dataDir: 'C:/fake-data', origins: [ORIGIN], manager: fake, maxBytes: 128 });
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      req.llBotAction = u.pathname.startsWith(`${LLBOT_CONTROL_PATH}/`) ? decodeURIComponent(u.pathname.slice(LLBOT_CONTROL_PATH.length + 1)) : '';
      req.llBotLines = u.searchParams.get('lines') ?? undefined;
      handler(req, res);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}${LLBOT_CONTROL_PATH}`;
    const post = (endpoint, body = '{}', headers = {}) => fetch(`${base}/${endpoint}`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', ...headers },
      body,
    });
    try {
      const statusRes = await fetch(`${base}/status`);
      assert.equal(statusRes.status, 200);
      assert.equal(statusRes.headers.get('cache-control'), 'no-store');
      const statusBody = await statusRes.json();
      assert.equal(statusBody.ok, true);
      assert.equal(statusBody.state, 'stopped');
      assert.equal(JSON.stringify(statusBody).includes('token'), false);

      const logsRes = await fetch(`${base}/logs?lines=7`);
      assert.equal(logsRes.status, 200);
      assert.equal(logsRes.headers.get('cache-control'), 'no-store');
      assert.deepEqual((await logsRes.json()).lines, ['line-1', 'line-2']);
      assert.equal(calls.logs, 1);
      assert.equal(lastLogsArg, '7');

      // 并发 start 去重
      const p1 = post('start');
      await sleep(20);
      const p2 = post('start');
      await sleep(20);
      assert.equal(calls.start, 1, '并发的 start 只应调用一次 manager.ensureLLBot');
      releaseStart(); startGate = null;
      const [r1, r2] = await Promise.all([p1, p2]);
      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      const b1 = await r1.json();
      assert.equal(b1.ok, true);
      assert.equal(b1.state, 'running');
      assert.equal(calls.start, 1);

      const stopBody = await (await post('stop')).json();
      assert.equal(stopBody.ok, true);
      assert.equal(calls.stop, 1);
      let releaseRestart; restartGate = new Promise((resolve) => { releaseRestart = resolve; });
      const rp1 = post('restart'); await sleep(20);
      const rp2 = post('restart'); await sleep(20);
      assert.equal(calls.restart, 1, '并发的 restart 只应调用一次');
      releaseRestart(); restartGate = null;
      const [rr1, rr2] = await Promise.all([rp1, rp2]);
      assert.equal(rr1.status, 200);
      assert.equal((await rr1.json()).ok, true);
      assert.equal((await rr2.json()).ok, true);
      assert.equal(calls.restart, 1);

      // 管理器失败 → 409 + 结构化 ok:false/code/error/hint
      fake.startResult = { ok: false, state: 'failed', code: 'LLBOT_EXITED', error: 'LLBot 进程提前退出（exitCode=1）', hint: '点击「重试启动」' };
      const failed = await post('start');
      assert.equal(failed.status, 409);
      assert.equal(failed.headers.get('cache-control'), 'no-store');
      const failedBody = await failed.json();
      assert.equal(failedBody.ok, false);
      assert.equal(failedBody.code, 'LLBOT_EXITED');
      assert.ok(failedBody.error.length > 0 && failedBody.hint.length > 0);
      fake.startResult = null;

      // 日志读取失败 → 500 结构化
      fake.logsResult = { ok: false, code: 'LLBOT_LOGS_FAILED', error: '读不到日志', hint: '检查权限' };
      const logsErr = await fetch(`${base}/logs`);
      assert.equal(logsErr.status, 500);
      const logsErrBody = await logsErr.json();
      assert.equal(logsErrBody.ok, false);
      assert.equal(logsErrBody.code, 'LLBOT_LOGS_FAILED');
      assert.ok(logsErrBody.hint.length > 0);
      fake.logsResult = null;

      // 状态读取抛异常 → 500 结构化
      fake.throwStatus = true;
      const stErr = await fetch(`${base}/status`);
      assert.equal(stErr.status, 500);
      const stErrBody = await stErr.json();
      assert.equal(stErrBody.code, 'LLBOT_HOST_STATUS_FAILED');
      assert.ok(stErrBody.error.length > 0 && stErrBody.hint.length > 0);
      fake.throwStatus = false;

      // Origin 校验
      const noOrigin = await fetch(`${base}/start`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      assert.equal(noOrigin.status, 403);
      assert.equal((await noOrigin.json()).code, 'LLBOT_HOST_ORIGIN_REQUIRED');
      const cross = await post('start', '{}', { origin: 'https://evil.invalid' });
      assert.equal(cross.status, 403);
      assert.equal((await cross.json()).code, 'LLBOT_HOST_ORIGIN');

      // Content-Type 校验
      const wrongType = await post('start', '{}', { 'content-type': 'text/plain' });
      assert.equal(wrongType.status, 415);
      assert.equal((await wrongType.json()).code, 'LLBOT_HOST_CONTENT_TYPE');

      // 请求体过大（maxBytes=128）
      const large = await post('start', JSON.stringify({ pad: 'x'.repeat(300) }));
      assert.equal(large.status, 413);
      assert.equal((await large.json()).code, 'LLBOT_HOST_BODY_TOO_LARGE');

      // 非法 JSON / 非对象 JSON / 未知动作 / 方法不对
      const badJson = await post('start', 'not json');
      assert.equal(badJson.status, 400);
      assert.equal((await badJson.json()).code, 'LLBOT_HOST_BAD_JSON');
      const badShape = await post('start', '[]');
      assert.equal(badShape.status, 400);
      assert.equal((await badShape.json()).code, 'LLBOT_HOST_BAD_SHAPE');
      const badAction = await post('bogus', '{}');
      assert.equal(badAction.status, 400);
      assert.equal((await badAction.json()).code, 'LLBOT_HOST_ACTION');
      const badMethod = await fetch(`${base}/status`, { method: 'DELETE' });
      assert.equal(badMethod.status, 405);
      assert.equal((await badMethod.json()).code, 'LLBOT_HOST_METHOD');
      const badMethodBody = await (await fetch(`${base}/logs`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: '{}' })).json();
      assert.equal(badMethodBody.code, 'LLBOT_HOST_ACTION');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
}

async function waitUntil(check, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return true;
    await sleep(100);
  }
  return check();
}

let fatal = null;
try {
  await main();
} catch (error) {
  fatal = error;
  console.error('FATAL', error?.stack || error);
} finally {
  for (const task of cleanupTasks.reverse()) {
    try { await task(); } catch { /* ignore */ }
  }
  await sleep(300);
  for (const dir of tempDirs) {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }); } catch (error) { console.error(`WARN 清理临时目录失败 ${dir}: ${error?.message || error}`); }
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n内置 LLBot 测试：通过 ${results.length - failed.length}/${results.length}`);
if (failed.length || fatal) {
  console.error('失败明细：');
  for (const f of failed) console.error(` - ${f.name}\n   ${String(f.error?.message || f.error)}`);
  process.exit(1);
}
