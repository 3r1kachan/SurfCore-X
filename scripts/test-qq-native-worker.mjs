#!/usr/bin/env node
/**
 * W1-05 验收测试：NativeQQBackend offline 桩 + 真实子进程 worker + IPC 骨架。
 *
 * 运行：node scripts/test-qq-native-worker.mjs
 *
 * 覆盖：
 *   1) 静态契约：BackendAdapter 形状、只声明 get_status/get_version_info、未启动不虚绿。
 *   2) 路径 fail-closed（相对路径/目录/不存在/仓库外）。
 *   3) 宿主 IPC 客户端：deferred 映射、deadline、AbortSignal、busy、超大请求、协议违规、事件过滤、分帧/超限/坏 JSON。
 *   4) worker IpcServer：握手门禁、版本不匹配、旧 generation 不执行、deadline、BUSY、重复 id、未知方法、超大响应降级、shutdown。
 *   5) 真实子进程 E2E：process.execPath 起真实 node，命令行确认是 src/qq-native/worker/entry.js；
 *      握手成功 → get_status 返回 offline（online/good 永远 false）；重复 start 幂等；stop 后 pid 真的消失；
 *      重启 generation+1；dispose 后不可再用；并发 start 只 spawn 一个。
 *   6) 失败路径（fixture）：帧版本错、超大握手、超大响应、忽略 shutdown、握手后崩溃、事件脱敏/旧 generation、
 *      请求超时、IPC 版本不匹配 —— 每条都断言 code/error/hint 非空、进程被清理。
 *
 * 全程离线：不联网、不碰真实 QQ、不读凭据。fixture 里的 token 是固定假串，仅用于断言敏感键被清洗。
 * 如果任何断言失败，结尾会尝试停掉本测试创建过的 worker，并只对本测试记录过的 pid 做兜底 SIGKILL（不按名字杀）。
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { BackendAdapter, QQ_RUNTIME_CODES as C } from '../src/qq-runtime/adapter.js';
import { NATIVE_CODES as N } from '../src/qq-native/capabilities.js';
import { NativeQQBackend, createNativeBackend } from '../src/qq-runtime/native/backend.js';
import { NativeWorkerSupervisor, validateWorkerPath } from '../src/qq-runtime/native/supervisor.js';
import { NativeIpcClient, JsonLineDecoder, encodeFrame } from '../src/qq-runtime/native/ipc-client.js';
import {
  NATIVE_IPC_VERSION, NATIVE_IPC_METHODS as M, NATIVE_WORKER_CODES as W, NATIVE_IPC_LIMITS,
  NATIVE_WORKER_NAME, NATIVE_WORKER_MODE,
} from '../src/qq-runtime/native/action-map.js';
import { sanitizeWorkerEvent } from '../src/qq-runtime/native/events.js';
import { createWorkerRouter } from '../src/qq-native/worker/rpc-router.js';
import { IpcServer } from '../src/qq-native/worker/ipc-server.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const FIXTURE = path.resolve(HERE, 'fixtures', 'qq-native', 'worker', 'fake-worker.mjs');
const WORKER_ENTRY = path.resolve(REPO, 'src', 'qq-native', 'worker', 'entry.js');

// ── 极简测试 harness ────────────────────────────────────────────────────────
const trackedBackends = new Set();
const trackedSupervisors = new Set();
const ownedPids = new Set();
const failures = [];
let total = 0;
let passed = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function rememberPid(pid) {
  if (Number.isInteger(pid) && pid > 0) ownedPids.add(pid);
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (err) { return err?.code === 'EPERM'; }
}

async function waitPidGone(pid, timeoutMs = 3000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (!pidAlive(pid)) return true;
    await sleep(30);
  }
  return !pidAlive(pid);
}

async function waitFor(predicate, timeoutMs = 3000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (predicate()) return true;
    await sleep(25);
  }
  return Boolean(predicate());
}

function makeBackend(options = {}) {
  const b = new NativeQQBackend(options);
  trackedBackends.add(b);
  return b;
}

function makeSup(options = {}) {
  const s = new NativeWorkerSupervisor(options);
  trackedSupervisors.add(s);
  return s;
}

function assertFailure(r, code) {
  assert.ok(r && typeof r === 'object', '失败结果必须是对象');
  assert.equal(r.ok, false, `预期 ok:false，实际：${JSON.stringify(r).slice(0, 300)}`);
  if (code !== undefined) assert.equal(r.code, code, `失败码不符：${r.code}（error=${r.error}）`);
  assert.equal(typeof r.error, 'string', '失败必须带 error 字符串');
  assert.ok(r.error.length > 0, '失败 error 不能为空');
  assert.equal(typeof r.hint, 'string', '失败必须带 hint 字符串');
  assert.ok(r.hint.length > 0, '失败 hint 不能为空');
  return r;
}

async function test(name, fn) {
  total += 1;
  const startedAt = Date.now();
  try {
    await fn();
    passed += 1;
    console.log(`ok ${String(total).padStart(2, '0')} - ${name} (${Date.now() - startedAt}ms)`);
  } catch (err) {
    failures.push({ name, err });
    console.log(`FAIL ${String(total).padStart(2, '0')} - ${name} (${Date.now() - startedAt}ms)`);
    const detail = String(err?.stack || err).split('\n').map((line) => `      ${line}`).join('\n');
    console.log(detail);
  }
}

function section(title) {
  console.log(`\n— ${title} —`);
}

function readCommandLine(pid) {
  try {
    if (process.platform === 'win32') {
      const r = spawnSync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}" | Select-Object -ExpandProperty CommandLine)`,
      ], { encoding: 'utf8', timeout: 10000, windowsHide: true });
      if (r.status === 0 && typeof r.stdout === 'string' && r.stdout.trim()) return r.stdout.trim();
      return null;
    }
    return fs.readFileSync(`/proc/${Number(pid)}/cmdline`, 'utf8').replace(/\0+/g, ' ').trim() || null;
  } catch { return null; }
}

// ── Host IPC client 的单测 helper ───────────────────────────────────────────
function makeClient(overrides = {}) {
  const sent = [];
  const events = [];
  const violations = [];
  const limits = { ...NATIVE_IPC_LIMITS, maxPending: 4, maxMessageBytes: 4096, maxTimeoutMs: 5000, ...(overrides.limits || {}) };
  const send = overrides.send || ((text, cb) => {
    sent.push(JSON.parse(text));
    if (typeof cb === 'function') cb(null);
  });
  const client = new NativeIpcClient({
    generation: overrides.generation === undefined ? 1 : overrides.generation,
    send,
    limits,
    timeoutMs: overrides.timeoutMs === undefined ? 500 : overrides.timeoutMs,
    onEvent: (evt) => events.push(evt),
    onProtocolViolation: (v) => violations.push(v),
  });
  return { client, sent, events, violations };
}

function makeInProcServer(options = {}) {
  const writes = [];
  const violations = [];
  let shutdowns = 0;
  const server = new IpcServer({
    router: options.router || createWorkerRouter(),
    write: (text, cb) => { writes.push(JSON.parse(text)); if (typeof cb === 'function') cb(null); },
    limits: options.limits || {},
    maxInflight: options.maxInflight,
    onViolation: (v) => violations.push(v),
    onShutdown: () => { shutdowns += 1; },
  });
  const req = (fields = {}) => server.push(`${JSON.stringify({
    v: NATIVE_IPC_VERSION, t: 'req', gen: 7, deadlineAt: Date.now() + 5000, params: {}, ...fields,
  })}\n`);
  const last = () => writes[writes.length - 1];
  const settle = async () => { await sleep(20); };
  return { server, writes, violations, last, req, settle, get shutdowns() { return shutdowns; } };
}

// ════════════════════════════════════════════════════════════════════════════
async function main() {
  console.log(`W1-05 native worker test | node ${process.version} | ${process.platform}`);
  console.log(`repo: ${REPO}`);

  // ───────────────────────────── 1. 静态契约 ─────────────────────────────
  section('1. 静态契约（不 spawn、不联网）');

  await test('NativeQQBackend 继承 BackendAdapter、stable export、只声明两条只读动作', async () => {
    assert.equal(typeof createNativeBackend, 'function');
    const b = new NativeQQBackend();
    assert.ok(b instanceof BackendAdapter, 'NativeQQBackend 必须 instanceof BackendAdapter');
    assert.ok(createNativeBackend() instanceof NativeQQBackend);
    assert.equal(b.kind, 'native');
    assert.equal(b.experimental, true);
    assert.equal(b.offlineOnly, true);
    assert.deepEqual([...b.capabilities].sort(), ['get_status', 'get_version_info']);
    assert.equal(b.supportStatus('get_status').status, 'supported');
    assert.equal(b.supportStatus('get_version_info').status, 'supported');
    assert.equal(b.supportStatus('send_group_msg').status, 'unknown');
    assert.equal(b.supportStatus('get_login_info').status, 'unknown');
    assert.equal(typeof b.start, 'function');
    assert.equal(typeof b.stop, 'function');
    assert.equal(typeof b.restart, 'function');
    assert.equal(typeof b.request, 'function');
    assert.equal(typeof b.getState, 'function');
    assert.equal(typeof b.health, 'function');
    assert.equal(typeof b.on, 'function');
    assert.equal(typeof b.off, 'function');
    const st = b.getState();
    assert.equal(st.kind, 'native');
    assert.equal(st.lifecycle, 'stopped');
    assert.equal(st.workerAlive, false);
    assert.equal(st.pid, null);
    assert.equal(st.online, false);
    assert.equal(st.connected, false);
    assert.equal(st.loggedIn, false);
    assert.equal(st.wsConnected, false);
    assert.equal(st.offlineOnly, true);
    assert.equal(st.transport, 'offline');
    assert.equal(st.generation, 0);
  });

  await test('未启动时 request/health/health probe 返回结构化失败，绝不虚绿（不 spawn）', async () => {
    const b = new NativeQQBackend();
    assertFailure(await b.request('get_status'), W.WORKER_NOT_STARTED);
    assertFailure(await b.request('send_group_msg', { group_id: 1, message: 'x' }), W.WORKER_NOT_STARTED);
    const h = await b.health();
    assert.equal(h.ok, false);
    assert.equal(h.healthy, false);
    assertFailure(h, W.WORKER_NOT_STARTED);
    assert.equal(h.lifecycle, 'stopped');
    assert.equal(h.workerAlive, false);
    assert.equal(await b.stop().then((r) => r.ok), true); // 没启动时 stop 幂等成功
    assert.equal(b.getState().lifecycle, 'stopped');
    assert.equal(b.getState().pid, null);
  });

  await test('validateWorkerPath fail-closed：相对路径/目录/不存在/仓库外', async () => {
    const rel = validateWorkerPath('src/qq-native/worker/entry.js');
    assertFailure(rel, W.WORKER_PATH_UNSAFE);
    const missing = validateWorkerPath(path.join(REPO, 'src', 'qq-native', 'worker', 'does-not-exist.js'));
    assertFailure(missing, W.WORKER_PATH_MISSING);
    const dir = validateWorkerPath(path.dirname(WORKER_ENTRY));
    assertFailure(dir, W.WORKER_PATH_UNSAFE);
    const ok = validateWorkerPath(WORKER_ENTRY);
    assert.equal(ok.ok, true);
    assert.equal(ok.data.path, fs.realpathSync(WORKER_ENTRY));
    // 仓库外已存在的普通文件也必须被拒（若父目录里恰好有文件）
    const parent = path.dirname(REPO);
    const outsideName = fs.readdirSync(parent, { withFileTypes: true }).find((d) => d.isFile())?.name;
    if (outsideName) {
      const outside = validateWorkerPath(path.join(parent, outsideName));
      assertFailure(outside, W.WORKER_PATH_UNSAFE);
    }
  });

  await test('坏路径 start：直接 faulted + 结构化失败，没有 spawn', async () => {
    const sup = makeSup({ workerPath: path.join(REPO, 'src', 'qq-native', 'worker', 'nope.js') });
    const r = await sup.start();
    assertFailure(r, W.WORKER_PATH_MISSING);
    assert.equal(sup.state, 'faulted');
    assert.equal(sup.alive, false);
    assert.equal(sup.pid, null);
    assert.equal(sup.getState().exit, null);
    assert.equal(sup.getState().lastError.code, W.WORKER_PATH_MISSING);
    const s = await sup.stop();
    assert.equal(s.ok, true);
    assert.equal(sup.state, 'stopped');
  });

  // ───────────────────────────── 2. 宿主 IPC 客户端 ─────────────────────────────
  section('2. NativeIpcClient / JsonLineDecoder 单测（in-process，不 spawn）');

  await test('request：帧形状正确；成功 data 透传；失败补全 code/error/hint；旧 gen 与晚到回包丢弃不串号', async () => {
    const { client, sent } = makeClient();
    const p = client.request(M.PING, { a: 1 }, { timeoutMs: 300 });
    assert.equal(sent.length, 1);
    const f = sent[0];
    assert.equal(f.v, 1);
    assert.equal(f.t, 'req');
    assert.equal(f.id, 1);
    assert.equal(f.gen, 1);
    assert.equal(f.method, M.PING);
    assert.deepEqual(f.params, { a: 1 });
    assert.equal(typeof f.deadlineAt, 'number');
    assert.ok(f.deadlineAt > Date.now());

    client.handleMessage({ v: 1, t: 'res', id: f.id, gen: 99, ok: true, data: { stale: true } });
    assert.equal(client.pendingCount, 1);
    assert.equal(client.stats.staleDropped, 1);
    client.handleMessage({ v: 1, t: 'res', id: 99, gen: 1, ok: true, data: {} });
    assert.equal(client.pendingCount, 1);
    assert.equal(client.stats.lateDropped, 1);

    client.handleMessage({ v: 1, t: 'res', id: f.id, gen: 1, ok: true, data: { pong: true } });
    assert.deepEqual(await p, { ok: true, data: { pong: true } });
    assert.equal(client.stats.responses, 1);
    assert.equal(client.pendingCount, 0);

    const p2 = client.request(M.PING, {}, { timeoutMs: 300 });
    client.handleMessage({ v: 1, t: 'res', id: sent[1].id, gen: 1, ok: false, code: 'X_CODE' });
    const r2 = await p2;
    assertFailure(r2, 'X_CODE');
    assert.ok(r2.hint.length > 10, '缺省 hint 必须可操作');
    assert.ok(r2.error.length > 5);

    const p3 = client.request(M.PING, {}, { timeoutMs: 300 });
    client.handleMessage({ v: 1, t: 'res', id: sent[2].id, gen: 1, ok: true });
    assert.deepEqual(await p3, { ok: true, data: null });
  });

  await test('request：deadline 超时 settle + 清理 pending，晚到回包只算 lateDropped', async () => {
    const { client, sent } = makeClient();
    const t0 = Date.now();
    const r = await client.request(M.PING, {}, { timeoutMs: 30 });
    assertFailure(r, W.IPC_TIMEOUT);
    assert.ok(Date.now() - t0 >= 25, '必须等满 deadline 后才超时');
    assert.ok(r.error.includes('超时'));
    assert.equal(client.pendingCount, 0);
    assert.equal(client.stats.timeouts, 1);
    client.handleMessage({ v: 1, t: 'res', id: sent[0].id, gen: 1, ok: true, data: {} });
    assert.equal(client.stats.lateDropped, 1);
    assert.equal(client.stats.responses, 0);
  });

  await test('request：AbortSignal（进行中与已取消）都立即返回 IPC_ABORTED 且清 pending', async () => {
    const { client } = makeClient();
    const ac = new AbortController();
    const p = client.request(M.PING, {}, { timeoutMs: 1000, signal: ac.signal });
    ac.abort();
    assertFailure(await p, W.IPC_ABORTED);
    assert.equal(client.pendingCount, 0);
    assert.equal(client.stats.aborted, 1);

    const ac2 = new AbortController();
    ac2.abort();
    assertFailure(await client.request(M.PING, {}, { timeoutMs: 1000, signal: ac2.signal }), W.IPC_ABORTED);
    assert.equal(client.stats.aborted, 2);
    assert.equal(client.stats.requests, 1, '已取消的 signal 不应发出请求');
  });

  await test('request：maxPending 满 → BUSY（不发帧）；超大请求 → MESSAGE_TOO_LARGE（不发帧）；写入失败 → WORKER_UNAVAILABLE', async () => {
    const { client, sent } = makeClient({ limits: { maxPending: 1, maxMessageBytes: 512 } });
    const p = client.request(M.PING, {}, { timeoutMs: 300 });
    assert.equal(sent.length, 1);
    assertFailure(await client.request(M.PING, {}, { timeoutMs: 300 }), W.IPC_BUSY);
    assert.equal(sent.length, 1, 'BUSY 不应发送帧');
    assert.equal(client.stats.busy, 1);
    client.handleMessage({ v: 1, t: 'res', id: sent[0].id, gen: 1, ok: true, data: null });
    assert.equal((await p).ok, true);
    // 注意：maxPending 的检查在大小检查之前 → 超大请求要在 pending 清零后再测
    assertFailure(await client.request(M.PING, { blob: 'x'.repeat(600) }, { timeoutMs: 300 }), W.IPC_MESSAGE_TOO_LARGE);
    assert.equal(sent.length, 1, '超大请求不应发送帧');

    const { client: c2 } = makeClient({ send: (text, cb) => cb(new Error('write-failed')) });
    const r = await c2.request(M.PING, {}, { timeoutMs: 300 });
    assertFailure(r, W.WORKER_UNAVAILABLE);
    assert.equal(c2.stats.sendFailures, 1);
    assert.equal(c2.pendingCount, 0);

    const { client: c3 } = makeClient();
    assertFailure(await c3.request('', {}), W.WORKER_HANDLER_FAILED);
    assertFailure(await c3.request(M.PING, 'not-object'), W.WORKER_HANDLER_FAILED);
    assertFailure(await c3.request(M.PING, {}, { timeoutMs: -1 }), W.WORKER_HANDLER_FAILED);
    assert.equal(c3.stats.requests, 0);
  });

  await test('协议违规：failAll + onProtocolViolation，close 后请求立即得到 close 的失败', async () => {
    const { client, sent, violations } = makeClient();
    const p = client.request(M.PING, {}, { timeoutMs: 300 });
    client.handleMessage({ v: 2, t: 'res', id: sent[0].id, gen: 1, ok: true, data: {} });
    assertFailure(await p, W.IPC_PROTOCOL_VIOLATION);
    assert.equal(violations.length, 1);
    assert.equal(violations[0].reason, 'version');
    assert.equal(violations[0].failure.code, W.IPC_PROTOCOL_VIOLATION);
    assert.equal(client.stats.protocolViolations, 1);
    assert.equal(client.pendingCount, 0);

    const p2 = client.request(M.PING, {}, { timeoutMs: 300 });
    client.close({ ok: false, code: W.WORKER_EXITED, error: 'worker 已退出（单测）', hint: '请重新启动 native worker 后重试。' });
    assertFailure(await p2, W.WORKER_EXITED);
    assert.equal(client.closed, true);
    assertFailure(await client.request(M.PING, {}, { timeoutMs: 300 }), W.WORKER_EXITED);
    assert.equal(client.stats.requests, 2, 'close 之后的请求不再计数/不再发送');

    const { client: c2 } = makeClient();
    c2.close();
    assertFailure(await c2.request(M.PING, {}), W.WORKER_UNAVAILABLE);
  });

  await test('事件帧：gen 不匹配丢弃不触发 onEvent；未知帧类型算违规', async () => {
    const { client, events, violations } = makeClient();
    client.handleMessage({ v: 1, t: 'evt', gen: 9, event: { type: 'status', payload: { x: 1 } } });
    assert.equal(events.length, 0);
    assert.equal(client.stats.staleDropped, 1);
    client.handleMessage({ v: 1, t: 'evt', gen: 1, event: { type: 'status', payload: { sessionState: 'qr' } } });
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { type: 'status', payload: { sessionState: 'qr' } });
    assert.equal(client.stats.events, 1);
    client.handleMessage({ v: 1, t: 'wat', gen: 1 });
    assert.equal(violations.length, 1);
    assert.equal(violations[0].reason, 'unknown-kind');
    assert.equal(client.stats.protocolViolations, 1);
  });

  await test('JsonLineDecoder：分片/粘包、超限、坏 JSON、空帧、handler 抛错都只违规一次并停用', async () => {
    const frames = [];
    const v1 = [];
    const d = new JsonLineDecoder({ maxBytes: 128, onFrame: (f) => frames.push(f), onViolation: (v) => v1.push(v) });
    const t1 = encodeFrame({ a: 1 }).text;
    const t2 = encodeFrame({ b: 2 }).text;
    d.push(t1.slice(0, 3));
    assert.equal(frames.length, 0);
    d.push(t1.slice(3) + t2);
    assert.deepEqual(frames, [{ a: 1 }, { b: 2 }]);
    assert.equal(d.framesDecoded, 2);
    assert.equal(v1.length, 0);

    const v2 = [];
    const d2 = new JsonLineDecoder({ maxBytes: 32, onFrame: () => {}, onViolation: (v) => v2.push(v) });
    d2.push(`${'{"pad":"'}${'x'.repeat(80)}"}`);
    assert.equal(v2.length, 1);
    assert.equal(v2[0].reason, 'frame-too-large');
    d2.push(t1);
    assert.equal(v2.length, 1, '违规后 decoder 必须停用，不再处理后续字节');

    const v3 = [];
    const d3 = new JsonLineDecoder({ maxBytes: 64, onFrame: () => {}, onViolation: (v) => v3.push(v) });
    d3.push('not-json\n');
    const d3b = new JsonLineDecoder({ maxBytes: 64, onFrame: () => {}, onViolation: (v) => v3.push(v) });
    d3b.push('\n');
    assert.equal(v3[0].reason, 'invalid-json');
    assert.equal(v3[1].reason, 'empty-frame');

    const v4 = [];
    const d4 = new JsonLineDecoder({ maxBytes: 64, onFrame: () => { throw new Error('boom'); }, onViolation: (v) => v4.push(v) });
    d4.push(t1);
    assert.equal(v4.length, 1);
    assert.equal(v4[0].reason, 'frame-handler-error');
  });

  // ───────────────────────────── 3. worker IpcServer（in-process router） ─────────────────────────────
  section('3. IpcServer + createWorkerRouter 单测（in-process，不 spawn；后端为离线 mock）');

  await test('握手门禁 / 帧版本 / ipcVersion 协商 / 握手成功 / 旧 gen 不执行 / ping / unknown / deadline', async () => {
    const h = makeInProcServer();
    h.req({ id: 1, method: M.PING });
    await h.settle();
    assertFailure(h.last(), W.IPC_PROTOCOL_VIOLATION);
    assert.equal(h.server.handshaked, false);

    h.req({ id: 2, v: 2, method: M.HANDSHAKE, params: { ipcVersion: 1 } });
    await h.settle();
    const badV = assertFailure(h.last(), W.IPC_VERSION_MISMATCH);
    assert.ok(badV.error.includes('版本') || badV.error.includes('version'));
    assert.equal(h.server.handshaked, false);

    h.req({ id: 3, method: M.HANDSHAKE, params: { ipcVersion: 2 } });
    await h.settle();
    assertFailure(h.last(), W.IPC_VERSION_MISMATCH);
    assert.equal(h.server.handshaked, false);

    h.req({ id: 4, method: M.HANDSHAKE, params: { ipcVersion: 1, accountId: 'inproc-test' } });
    await h.settle();
    const hs = h.last();
    assert.equal(hs.ok, true);
    assert.equal(hs.id, 4);
    assert.equal(hs.gen, 7);
    assert.equal(hs.v, 1);
    assert.equal(hs.data.ipcVersion, 1);
    assert.equal(hs.data.ready, true);
    assert.equal(hs.data.worker, NATIVE_WORKER_NAME);
    assert.equal(hs.data.mode, NATIVE_WORKER_MODE);
    assert.equal(hs.data.pid, process.pid);
    assert.deepEqual(hs.data.supportedActions, ['get_status', 'get_version_info']);
    assert.equal(h.server.handshaked, true);
    assert.equal(h.server.generation, 7);

    const before = h.writes.length;
    h.req({ id: 5, gen: 6, method: M.PING });
    await h.settle();
    assert.equal(h.writes.length, before, '旧 generation 的请求不得执行/回包');
    assert.equal(h.server.stats.staleGenerationDropped, 1);

    h.req({ id: 6, method: M.PING });
    await h.settle();
    const ping = h.last();
    assert.equal(ping.id, 6);
    assert.equal(ping.ok, true);
    assert.equal(ping.data.pong, true);
    assert.equal(ping.data.handshaked, true);
    assert.equal(ping.data.generation, 7);

    h.req({ id: 7, method: 'evil.destroy' });
    await h.settle();
    assertFailure(h.last(), W.IPC_UNKNOWN_METHOD);

    h.req({ id: 8, method: M.PING, deadlineAt: Date.now() - 5 });
    await h.settle();
    assertFailure(h.last(), W.IPC_TIMEOUT);

    const eventOk = h.server.emitEvent('status', { sessionState: 'qr' });
    assert.equal(eventOk, true);
    assert.deepEqual(h.last(), { v: 1, t: 'evt', gen: 7, event: { type: 'status', payload: { sessionState: 'qr' } } });
    assert.equal(h.server.emitEvent('not-in-whitelist', {}), false);

    h.req({ id: 9, method: M.BACKEND_START });
    await h.settle();
    assert.equal(h.last().ok, true, `backend.start 失败：${JSON.stringify(h.last()).slice(0, 200)}`);
    assert.equal(h.last().data.started, true);

    h.req({ id: 10, method: M.BACKEND_GET_STATUS });
    await h.settle();
    const st = h.last();
    assert.equal(st.ok, true);
    assert.equal(st.data.online, false);
    assert.equal(st.data.good, false);
    assert.equal(typeof st.data.state, 'string'); // worker 层给的是 mock 会话状态（idle/qr…），不是宿主对外状态

    h.req({ id: 11, method: M.BACKEND_STATE });
    await h.settle();
    assert.equal(h.last().ok, true);
    assert.equal(h.last().data.online, false);

    h.req({ id: 12, method: M.SHUTDOWN });
    await h.settle();
    assert.equal(h.last().ok, true);
    assert.equal(h.server.closed, true);
    assert.equal(h.shutdowns, 1);
    // 关掉之后不再读帧，也不会重复触发 onShutdown
    h.req({ id: 13, method: M.SHUTDOWN });
    await h.settle();
    assert.equal(h.shutdowns, 1);
    assert.equal(h.last().id, 12, 'closed 之后不能再写帧');
  });

  await test('BUSY(maxInflight) / duplicate-id / handler 抛错 / 超大响应降级为 MESSAGE_TOO_LARGE', async () => {
    const releases = [];
    const seen = [];
    const router = {
      dispatch: ({ method }) => {
        seen.push(method);
        if (method === M.HANDSHAKE) {
          return Promise.resolve({
            ok: true,
            data: { ipcVersion: 1, ready: true, worker: NATIVE_WORKER_NAME, mode: NATIVE_WORKER_MODE, pid: process.pid },
          });
        }
        if (method === M.PING || method === M.SHUTDOWN) return Promise.resolve({ ok: true, data: { pong: true, shuttingDown: true } });
        if (method === 'test.slow') return new Promise((resolve) => { releases.push(() => resolve({ ok: true, data: { slow: true } })); });
        if (method === 'test.throw') return Promise.reject(new Error('boom-handler'));
        if (method === 'test.big') return Promise.resolve({ ok: true, data: { blob: 'x'.repeat(3000) } });
        return Promise.resolve({ ok: false, code: 'X', error: 'nope', hint: 'hint-long' });
      },
    };
    const h = makeInProcServer({ router, maxInflight: 2, limits: { maxMessageBytes: 1200 } });

    h.req({ id: 1, method: M.HANDSHAKE, params: {} });
    await h.settle();
    assert.equal(h.last().ok, true);
    assert.equal(h.server.handshaked, true);

    h.req({ id: 2, method: 'test.slow' });
    await h.settle();
    assert.equal(h.server.inflightCount, 1);

    h.req({ id: 2, method: 'test.slow' }); // 复用仍在执行的 id
    await h.settle();
    assert.equal(h.server.inflightCount, 1);
    assert.equal(h.violations.length, 1);
    assert.equal(h.violations[0].reason, 'duplicate-id');

    h.req({ id: 3, method: 'test.slow' });
    await h.settle();
    assert.equal(h.server.inflightCount, 2);

    const writesBeforeBusy = h.writes.length;
    h.req({ id: 4, method: M.PING });
    await h.settle();
    assert.equal(h.writes.length, writesBeforeBusy + 1);
    assertFailure(h.last(), W.IPC_BUSY);
    assert.equal(h.server.stats.busy, 1);

    for (const release of releases) release();
    await h.settle();
    assert.equal(h.server.inflightCount, 0);
    const slowIds = h.writes.slice(writesBeforeBusy).filter((f) => f.id === 2 || f.id === 3).map((f) => f.id);
    assert.deepEqual(slowIds.sort(), [2, 3]);

    h.req({ id: 5, method: 'test.throw' });
    await h.settle();
    const thrown = assertFailure(h.last(), W.WORKER_HANDLER_FAILED);
    assert.ok(thrown.error.includes('boom-handler'));

    h.req({ id: 6, method: 'test.big' });
    await h.settle();
    const big = assertFailure(h.last(), W.IPC_MESSAGE_TOO_LARGE);
    assert.ok(big.error.includes('超过消息上限'));
    assert.equal(h.last().id, 6);
    assert.equal(h.last().gen, 7);

    h.req({ id: 7, method: M.SHUTDOWN });
    await h.settle();
    assert.equal(h.last().ok, true);
    assert.equal(h.server.closed, true);
    assert.equal(h.shutdowns, 1);
  });

  await test('IpcServer 解码层：超大帧 / 坏 JSON 计数为违规，不再继续解析', async () => {
    const big = makeInProcServer({ limits: { maxMessageBytes: 256 } });
    big.server.push(`${'{"v":1,"t":"req","pad":"'}${'x'.repeat(400)}"}\n`);
    assert.equal(big.violations.length, 1);
    assert.equal(big.violations[0].reason, 'frame-too-large');
    assert.equal(big.server.stats.violations, 1);
    big.req({ id: 1, method: M.HANDSHAKE, params: { ipcVersion: 1 } });
    await big.settle();
    assert.equal(big.server.handshaked, false, '解码器已停用，后续帧不得被处理');
    assert.equal(big.writes.length, 0);

    const bad = makeInProcServer();
    bad.server.push('not-json\n');
    assert.equal(bad.violations.length, 1);
    assert.equal(bad.violations[0].reason, 'invalid-json');
    assert.equal(bad.writes.length, 0);
  });

  await test('事件脱敏：敏感键丢弃、字符串截断、未知类型拒绝', async () => {
    const clean = sanitizeWorkerEvent({
      type: 'status',
      payload: {
        sessionState: 'qr', token: 'fixture-fake-token', password: 'fixture-fake-password',
        nested: { apiKey: 'fixture-fake-key', safe: 'kept', Authorization: 'Bearer nope' }, big: 'z'.repeat(400),
      },
    }, { ...NATIVE_IPC_LIMITS, maxStringLength: 100 });
    assert.equal(clean.type, 'status');
    assert.equal(clean.payload.sessionState, 'qr');
    assert.equal(clean.payload.nested.safe, 'kept');
    assert.equal(clean.payload.token, undefined);
    assert.equal(clean.payload.password, undefined);
    assert.equal(clean.payload.nested.apiKey, undefined);
    assert.equal(clean.payload.nested.Authorization, undefined);
    assert.ok(clean.payload.big.endsWith('…'), '超长字符串应带省略号截断');
    assert.equal(clean.payload.big.length, 101, 'maxStringLength=100 时是 100 个字符 + 1 个省略号');
    assert.equal(clean.payload.big, `${'z'.repeat(100)}…`);
    const raw = JSON.stringify(clean);
    assert.ok(!raw.includes('fixture-fake-token') && !raw.includes('fixture-fake-key') && !raw.includes('fixture-fake-password'));
    assert.equal(sanitizeWorkerEvent({ type: 'not-whitelisted', payload: {} }), null);
    assert.equal(sanitizeWorkerEvent(null), null);
  });

  // ───────────────────────────── 4. 真实子进程 E2E ─────────────────────────────
  section('4. 真实子进程 E2E（process.execPath → src/qq-native/worker/entry.js）');

  await test('E2E：真实 worker 启动 → offline 真状态 → health 不虚绿 → 幂等 start → stop 无残留 → 重启 generation+1', async () => {
    const b = makeBackend({ accountId: 'w1-test' });
    assert.equal(WORKER_ENTRY, path.resolve(REPO, 'src', 'qq-native', 'worker', 'entry.js'));
    assert.ok(fs.existsSync(WORKER_ENTRY), 'worker entry.js 必须存在');

    const r = await b.start();
    assert.equal(r.ok, true, `start 失败：${JSON.stringify(r).slice(0, 300)}`);
    const d = r.data;
    const pid = d.pid;
    rememberPid(pid);
    assert.equal(d.lifecycle, 'running');
    assert.equal(d.worker.state, 'ready');
    assert.equal(d.workerAlive, true);
    assert.equal(Number.isInteger(pid), true);
    assert.notEqual(pid, process.pid, 'worker 必须是另一个真实进程');
    assert.equal(pidAlive(pid), true);
    assert.equal(d.generation, 1);
    assert.equal(d.ipcVersion, 1);
    assert.equal(d.online, false);
    assert.equal(d.connected, false);
    assert.equal(d.loggedIn, false);
    assert.equal(d.wsConnected, false);
    assert.equal(d.offlineOnly, true);
    assert.equal(d.transport, 'offline');
    assert.deepEqual([...d.capabilities].sort(), ['get_status', 'get_version_info']);
    assert.ok(d.worker.stderrTail === '' || typeof d.worker.stderrTail === 'string');

    // 命令行证明真的是 node 在跑 worker entry.js
    const cmd = readCommandLine(pid);
    assert.ok(cmd !== null, '无法读取 worker 命令行（Get-CimInstance 失败）');
    assert.match(cmd, /qq-native[\\/]worker[\\/]entry\.js/i, `命令行不像 worker entry：${cmd}`);
    assert.ok(cmd.toLowerCase().includes(path.basename(process.execPath).toLowerCase()) || /node/i.test(cmd), `命令行不含 node 可执行文件：${cmd}`);

    // 重复 start 幂等：同一 pid / generation / 不新增子进程
    const r2 = await b.start();
    assert.equal(r2.ok, true);
    assert.equal(r2.data.pid, pid);
    assert.equal(r2.data.generation, 1);

    // 真实 get_status：offline，不虚绿
    const st = await b.request('get_status');
    assert.equal(st.ok, true);
    assert.equal(st.data.online, false);
    assert.equal(st.data.good, false);
    assert.equal(st.data.state, 'offline');
    assert.equal(st.data.connected, false);
    assert.equal(st.data.workerAlive, true);
    assert.equal(st.data.workerState, 'ready');
    assert.equal(st.data.workerSessionState, 'idle');
    assert.equal(st.data.sessionState, 'idle');
    assert.equal(st.data.generation, 1);
    assert.equal(st.data.pid, pid);
    assert.equal(st.data.ipcVersion, 1);
    assert.equal(st.data.offlineOnly, true);

    // 版本信息来自真实 worker
    const vi = await b.request('get_version_info');
    assert.equal(vi.ok, true);
    assert.equal(vi.data.via, 'worker');
    assert.equal(vi.data.workerPid, pid);
    assert.equal(vi.data.generation, 1);
    assert.equal(vi.data.ipcVersion, 1);
    assert.equal(typeof vi.data.app_version, 'string');
    assert.equal(vi.data.offlineOnly, true);

    // 登录信息：离线未登录 → LOGIN_REQUIRED（不是 data）
    assertFailure(await b.request('get_login_info'), N.LOGIN_REQUIRED);
    // 未登记动作：UNSUPPORTED_CAPABILITY，结构化失败
    assertFailure(await b.request('send_group_msg', { group_id: 1, message: 'x' }), C.UNSUPPORTED_CAPABILITY);
    // 参数非法（宿主校验）
    assertFailure(await b.request('get_status', 'not-object'), C.INVALID_ARGUMENT);
    assertFailure(await b.request('', {}), C.INVALID_ARGUMENT);

    // health：worker 活着也只能是「未登录」→ ok:false/healthy:false；但 worker 状态如实显示
    const h = await b.health();
    assert.equal(h.ok, false);
    assert.equal(h.healthy, false);
    assertFailure(h, N.LOGIN_REQUIRED);
    assert.equal(h.online, false);
    assert.equal(h.workerAlive, true);
    assert.equal(h.lifecycle, 'running');
    assert.equal(h.worker.state, 'ready');

    // stop：真实杀掉子进程
    const s = await b.stop();
    assert.equal(s.ok, true, `stop 失败：${JSON.stringify(s).slice(0, 300)}`);
    assert.equal(s.data.lifecycle, 'stopped');
    assert.equal(s.data.workerAlive, false);
    assert.equal(s.data.pid, null);
    assert.equal(s.data.worker.state, 'stopped');
    assert.equal(s.data.online, false);
    assert.equal(s.data.generation, 1);
    assert.equal(await waitPidGone(pid, 4000), true, `stop 之后 pid=${pid} 仍存活（孤儿）`);

    // stop 之后：结构化失败，不虚绿
    assertFailure(await b.request('get_status'), W.WORKER_NOT_STARTED);
    const h2 = await b.health();
    assert.equal(h2.ok, false);
    assert.equal(h2.healthy, false);
    assertFailure(h2, W.WORKER_NOT_STARTED);
    // 重复 stop 幂等
    const s2 = await b.stop();
    assert.equal(s2.ok, true);
    assert.equal(s2.data.lifecycle, 'stopped');

    // 再次 start：新 pid、generation+1，旧 worker 不复活
    const r3 = await b.start();
    assert.equal(r3.ok, true);
    rememberPid(r3.data.pid);
    assert.equal(r3.data.generation, 2);
    assert.notEqual(r3.data.pid, pid);
    assert.equal(pidAlive(r3.data.pid), true);
    assert.equal(pidAlive(pid), false);
    const st2 = await b.request('get_status');
    assert.equal(st2.ok, true);
    assert.equal(st2.data.generation, 2);
    assert.equal(st2.data.pid, r3.data.pid);
    assert.equal(st2.data.online, false);
    const s3 = await b.stop();
    assert.equal(s3.ok, true);
    assert.equal(await waitPidGone(r3.data.pid, 4000), true, `第二次 stop 后 pid=${r3.data.pid} 仍存活`);
    await b.dispose();
  });

  await test('E2E：dispose 释放 worker；dispose 后 start 结构化失败；并发 start 只保留一个子进程', async () => {
    const b = makeBackend();
    const [a, c] = await Promise.all([b.start(), b.start()]);
    assert.equal(a.ok, true);
    assert.equal(c.ok, true);
    rememberPid(a.data.pid);
    assert.equal(a.data.pid, c.data.pid, '并发 start 不得 spawn 两个 worker');
    assert.equal(a.data.generation, 1);
    assert.equal(c.data.generation, 1);
    assert.equal(pidAlive(a.data.pid), true);

    const d = await b.dispose();
    assert.equal(d.ok, true);
    assert.equal(await waitPidGone(a.data.pid, 4000), true, 'dispose 后 worker 仍存活');
    const again = await b.start();
    assertFailure(again, W.WORKER_UNAVAILABLE);
    assert.equal(b.getState().workerAlive, false);
    assert.equal(b.getState().lifecycle, 'stopped');
  });

  await test('supervisor 未就绪时 request → WORKER_UNAVAILABLE（不 spawn、不排队）', async () => {
    const sup = makeSup();
    assertFailure(await sup.request(M.PING, {}), W.WORKER_UNAVAILABLE);
    assert.equal(sup.pid, null);
    assert.equal(sup.alive, false);
    const s = await sup.stop();
    assert.equal(s.ok, true);
    assert.equal(s.data.stopped, true);
    assert.equal(s.data.pid, null);
  });

  await test('E2E 版本协商：ipcVersion=2 的宿主被真实 worker 拒 → 失败 W.IPC_VERSION_MISMATCH + 清理子进程', async () => {
    const sup = makeSup({ ipcVersion: 2 });
    const r = await sup.start();
    const f = assertFailure(r, W.IPC_VERSION_MISMATCH);
    assert.ok(f.error.includes('IPC 版本不匹配'));
    assert.equal(sup.state, 'faulted');
    assert.equal(sup.alive, false);
    assert.equal(sup.getState().lastError.code, W.IPC_VERSION_MISMATCH);
    const exitInfo = sup.getState().exit;
    assert.ok(exitInfo && Number.isInteger(exitInfo.pid), '失败后应保留 exit 记录以便核对 pid');
    rememberPid(exitInfo.pid);
    assert.equal(await waitPidGone(exitInfo.pid, 4000), true, '握手失败后 worker 进程没被清理');
    const s = await sup.stop();
    assert.equal(s.ok, true);
    assert.equal(sup.state, 'stopped');
  });

  // ───────────────────────────── 5. 失败路径 fixture ─────────────────────────────
  section('5. 失败路径（fixture 子进程，真实 spawn）');

  await test('fixture: 握手回包帧版本错 → 失败 IPC_PROTOCOL_VIOLATION + faulted + pid 清理', async () => {
    const sup = makeSup({ workerPath: FIXTURE, env: { QQ_TEST_WORKER_MODE: 'wrong-frame-version' }, handshakeTimeoutMs: 2000 });
    const r = await sup.start();
    const f = assertFailure(r, W.IPC_PROTOCOL_VIOLATION);
    assert.ok(f.error.includes('version'));
    assert.equal(sup.state, 'faulted');
    assert.equal(sup.alive, false);
    assert.equal(sup.getState().lastError.code, W.IPC_PROTOCOL_VIOLATION);
    const pid = sup.getState().exit?.pid;
    assert.ok(Number.isInteger(pid));
    rememberPid(pid);
    assert.equal(await waitPidGone(pid, 4000), true, '握手协议违规后子进程未被清理');
    const s = await sup.stop();
    assert.equal(s.ok, true);
    assert.equal(sup.state, 'stopped');
  });

  await test('fixture: 握手回包 5000 字节（maxMessageBytes 2048）→ frame-too-large 违规 + 清理', async () => {
    const sup = makeSup({ workerPath: FIXTURE, env: { QQ_TEST_WORKER_MODE: 'oversize-handshake' }, limits: { maxMessageBytes: 2048 }, handshakeTimeoutMs: 2000 });
    const r = await sup.start();
    const f = assertFailure(r, W.IPC_PROTOCOL_VIOLATION);
    assert.ok(f.error.includes('frame-too-large'), `error 应指明 frame-too-large：${f.error}`);
    assert.equal(sup.state, 'faulted');
    assert.equal(sup.alive, false);
    const pid = sup.getState().exit?.pid;
    assert.ok(Number.isInteger(pid));
    rememberPid(pid);
    assert.equal(await waitPidGone(pid, 4000), true, '超大握手后子进程未被清理');
    assert.equal((await sup.stop()).ok, true);
  });

  await test('fixture: ping 回包 5000 字节 → 请求 IPC_PROTOCOL_VIOLATION + faulted + 清理', async () => {
    const sup = makeSup({ workerPath: FIXTURE, env: { QQ_TEST_WORKER_MODE: 'oversize-ping-reply' }, limits: { maxMessageBytes: 2048 } });
    const r = await sup.start();
    assert.equal(r.ok, true);
    const pid = sup.pid;
    rememberPid(pid);
    const p = await sup.request(M.PING, {}, { timeoutMs: 1500 });
    const f = assertFailure(p, W.IPC_PROTOCOL_VIOLATION);
    assert.ok(f.error.includes('frame-too-large'), `error 应指明 frame-too-large：${f.error}`);
    assert.equal(sup.state, 'faulted');
    assert.ok(await waitFor(() => sup.alive === false, 3000), '协议违规后子进程应被终止');
    assert.equal(await waitPidGone(pid, 4000), true);
    assert.equal(sup.getState().lastError.code, W.IPC_PROTOCOL_VIOLATION);
    const s = await sup.stop();
    assert.equal(s.ok, true);
    assert.equal(sup.state, 'stopped');
  });

  await test('fixture: 忽略 worker.shutdown → stop 走 child.kill 兜底且 exited expected:true，无孤儿', async () => {
    const sup = makeSup({
      workerPath: FIXTURE, env: { QQ_TEST_WORKER_MODE: 'ignore-shutdown' },
      shutdownRpcTimeoutMs: 120, shutdownGraceMs: 120, killGraceMs: 2000, forceKillGraceMs: 600,
    });
    const r = await sup.start();
    assert.equal(r.ok, true, `start 失败：${JSON.stringify(r).slice(0, 200)}`);
    const pid = sup.pid;
    rememberPid(pid);
    const t0 = Date.now();
    const s = await sup.stop();
    assert.equal(s.ok, true, `stop 失败：${JSON.stringify(s).slice(0, 300)}`);
    assert.equal(s.data.stopped, true);
    assert.equal(s.data.state, 'stopped');
    assert.equal(s.data.pid, pid);
    assert.equal(sup.state, 'stopped');
    assert.equal(sup.alive, false);
    const exitInfo = sup.getState().exit;
    assert.equal(exitInfo?.expected, true);
    assert.equal(exitInfo?.pid, pid);
    assert.ok(Date.now() - t0 >= 150, '应当先等 shutdown 超时+grace 才走 kill 兜底（验证不是立刻硬杀）');
    assert.equal(await waitPidGone(pid, 4000), true, '忽略 shutdown 的 worker 没被 kill 兜底清理');
  });

  await test('fixture: 握手后崩溃（exit 42）→ backend faulted/lastError=WORKER_EXITED，exit 事件 expected:false，不虚绿', async () => {
    const b = makeBackend({ workerPath: FIXTURE, env: { QQ_TEST_WORKER_MODE: 'crash-after-handshake' }, requestTimeoutMs: 1500 });
    const exits = [];
    const off = b.on('exit', (info) => exits.push(info));
    const r = await b.start();
    assert.equal(r.ok, true, `start 失败：${JSON.stringify(r).slice(0, 200)}`);
    const pid = r.data.pid;
    rememberPid(pid);
    assert.ok(await waitFor(() => b.getState().lifecycle === 'faulted', 4000), 'worker 崩溃后 backend 应变 faulted');
    const st = b.getState();
    assert.equal(st.lifecycle, 'faulted');
    assert.equal(st.workerAlive, false);
    assert.equal(st.online, false);
    assert.equal(st.worker.state, 'faulted');
    assert.equal(st.lastError?.code, W.WORKER_EXITED);
    assert.equal(st.downReason, W.WORKER_EXITED);
    assert.ok(st.lastError.error.includes('42'), `lastError.error 应包含退出码 42：${st.lastError.error}`);
    assert.ok(await waitFor(() => exits.length >= 1, 1000), '应触发 backend exit 事件');
    const info = exits[exits.length - 1];
    assert.equal(info.expected, false);
    assert.equal(info.code, 42);
    assert.equal(info.pid, pid);
    assert.equal(info.error.code, W.WORKER_EXITED);

    const h = await b.health();
    assert.equal(h.ok, false);
    assert.equal(h.healthy, false);
    assertFailure(h, W.WORKER_EXITED);
    const q = await b.request('get_status');
    assertFailure(q, W.WORKER_EXITED);
    assert.equal(await waitPidGone(pid, 4000), true);

    const s = await b.stop();
    assert.equal(s.ok, true);
    assert.equal(s.data.lifecycle, 'stopped');
    assert.equal(s.data.lastError, null);
    assert.equal(s.data.workerAlive, false);
    off?.();
  });

  await test('fixture: 事件脱敏 + 旧 generation 事件丢弃（supervisor.on("event") 只收到 1 条干净事件）', async () => {
    const sup = makeSup({ workerPath: FIXTURE, env: { QQ_TEST_WORKER_MODE: 'event-sanitize' } });
    const events = [];
    const off = sup.on('event', (evt) => events.push(evt));
    const r = await sup.start();
    assert.equal(r.ok, true, `start 失败：${JSON.stringify(r).slice(0, 200)}`);
    const pid = sup.pid;
    rememberPid(pid);
    await sleep(500);
    assert.equal(events.length, 1, `旧 gen 事件必须丢弃；实际收到 ${events.length} 条`);
    const evt = events[0];
    assert.equal(evt.type, 'status');
    assert.equal(evt.payload.sessionState, 'qr');
    assert.equal(evt.payload.nested.safe, 'kept');
    assert.deepEqual(evt.payload.nested, { safe: 'kept' });
    assert.equal(evt.payload.token, undefined);
    assert.equal(evt.payload.password, undefined);
    assert.equal(evt.payload.nested.apiKey, undefined);
    const raw = JSON.stringify(events);
    assert.ok(!raw.includes('fixture-fake-token') && !raw.includes('fixture-fake-key') && !raw.includes('fixture-fake-password'));
    assert.ok(!raw.includes('stale-gen'), '旧 generation 的事件不该出现');
    assert.equal(sup.getState().handshake?.ipcVersion, 1);
    const s = await sup.stop();
    assert.equal(s.ok, true);
    assert.equal(await waitPidGone(pid, 4000), true);
    off?.();
  });

  await test('fixture: 请求不回包（no-ping-reply）→ 只在 deadline 后返回 IPC_TIMEOUT；worker 仍 ready，stop 正常', async () => {
    const sup = makeSup({ workerPath: FIXTURE, env: { QQ_TEST_WORKER_MODE: 'no-ping-reply' }, requestTimeoutMs: 200, shutdownRpcTimeoutMs: 100, shutdownGraceMs: 200 });
    const r = await sup.start();
    assert.equal(r.ok, true, `start 失败：${JSON.stringify(r).slice(0, 200)}`);
    const pid = sup.pid;
    rememberPid(pid);
    const t0 = Date.now();
    const p = await sup.request(M.PING, {}, { timeoutMs: 80 });
    assertFailure(p, W.IPC_TIMEOUT);
    assert.ok(Date.now() - t0 >= 60, '超时必须等 deadline');
    assert.ok(p.error.includes('超时'));
    assert.equal(sup.state, 'ready', '单次请求超时不应把 worker 判死');
    assert.equal(sup.alive, true);
    assert.equal(pidAlive(pid), true);
    const s = await sup.stop();
    assert.equal(s.ok, true);
    assert.equal(await waitPidGone(pid, 4000), true);
    assert.equal(sup.state, 'stopped');
  });
}

// ── 清理：无论测试成败都停掉本测试创建的后端/worker，并核对 pid 是否消失 ──
async function cleanup() {
  for (const b of trackedBackends) { try { await b.dispose(); } catch { /* ignore */ } }
  for (const s of trackedSupervisors) { try { await s.stop(); } catch { /* ignore */ } }
  const leftovers = [];
  for (const pid of ownedPids) {
    if (!(await waitPidGone(pid, 1500))) {
      leftovers.push(pid);
      try { process.kill(pid, 'SIGKILL'); } catch { /* ignore */ }
    }
  }
  if (leftovers.length > 0) {
    await sleep(300);
    for (const pid of leftovers) {
      if (!(await waitPidGone(pid, 500))) {
        failures.push({ name: `cleanup: pid ${pid} 仍存活`, err: new Error('orphan worker') });
        console.log(`ORPHAN pid=${pid} 未被清理（只对该已知 pid 做了兜底 SIGKILL）`);
      }
    }
  }
  return { leftovers: leftovers.length };
}

let cleanupInfo = { leftovers: 0 };
try {
  await main();
} catch (err) {
  failures.push({ name: 'unexpected main() error', err });
  console.log('UNEXPECTED main() error:', err?.stack || err);
} finally {
  cleanupInfo = await cleanup();
}

console.log(`\n${passed}/${total} passed, ${failures.length} failed`);
console.log(`owned worker pids tracked: ${ownedPids.size ? [...ownedPids].join(', ') : '(none)'} | cleanup kill-fallback: ${cleanupInfo.leftovers}`);
if (failures.length > 0) {
  console.log('failed:');
  for (const f of failures) console.log(`  - ${f.name}: ${String(f.err?.message || f.err).split('\n')[0]}`);
  process.exit(1);
}
console.log('PASS: native worker offline stub + real subprocess + IPC skeleton');
