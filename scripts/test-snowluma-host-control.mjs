import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSnowLumaControlHandler, SNOWLUMA_CONTROL_PATH } from '../desktop/host/server.mjs';
import { ensureSnowLuma } from '../desktop/host/snowluma.mjs';

const calls = { starts: 0, stops: 0 };
let releaseStart;
const slowStart = new Promise((resolve) => { releaseStart = resolve; });
const manager = {
  getSnowLumaSnapshot: async () => ({ state: 'external', owned: false, pid: null, homeDir: 'C:/external', webuiUrl: 'http://127.0.0.1:5100', found: true, managed: false, updatedAt: new Date().toISOString() }),
  ensureSnowLuma: async () => { calls.starts++; await slowStart; return { state: 'running', owned: true, pid: 123, homeDir: 'C:/fake', webuiUrl: 'http://127.0.0.1:5100', error: '', hint: '', updatedAt: new Date().toISOString() }; },
  stopSnowLuma: async () => { calls.stops++; return { state: 'stopped', owned: false, pid: null, homeDir: null, webuiUrl: null, error: '', hint: '', updatedAt: new Date().toISOString() }; },
};
const managerData = fs.mkdtempSync(path.join(os.tmpdir(), 'snowluma-lock-'));
let discoverCalls = 0;
let releaseDiscover;
const discoveryGate = new Promise((resolve) => { releaseDiscover = resolve; });
const realStartA = ensureSnowLuma({ dataDir: managerData, portOpen: async () => false, discoverInstall: async () => { discoverCalls++; await discoveryGate; return { ok: false, tried: [] }; } });
const realStartB = ensureSnowLuma({ dataDir: managerData, portOpen: async () => false, discoverInstall: async () => { discoverCalls++; return { ok: false, tried: [] }; } });
assert.equal(realStartA, realStartB);
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(discoverCalls, 1); releaseDiscover();
assert.equal((await realStartA).state, 'not-installed'); assert.equal((await realStartB).state, 'not-installed');
fs.rmSync(managerData, { recursive: true, force: true });
console.log('OK manager coalesces concurrent start operations');
const handler = createSnowLumaControlHandler({ dataDir: 'C:/fake-data', origins: ['http://127.0.0.1:12345'], manager, maxBytes: 256 });
const server = http.createServer((req, res) => {
  if (req.url === `${SNOWLUMA_CONTROL_PATH}/status`) req.snowLumaAction = 'status';
  else req.snowLumaAction = req.url.slice(SNOWLUMA_CONTROL_PATH.length + 1);
  handler(req, res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const post = (endpoint, body = '{}', headers = {}) => fetch(`${base}${SNOWLUMA_CONTROL_PATH}/${endpoint}`, {
  method: 'POST', headers: { origin: 'http://127.0.0.1:12345', 'content-type': 'application/json', ...headers }, body,
});
try {
  const status = await fetch(`${base}${SNOWLUMA_CONTROL_PATH}/status`).then((r) => r.json());
  assert.equal(status.ok, true); assert.equal(status.state, 'external'); assert.equal(status.owned, false);
  assert.equal(JSON.stringify(status).includes('token'), false); console.log('OK GET status external/non-secret');

  const one = post('start');
  await new Promise((resolve) => setTimeout(resolve, 10));
  const two = post('start');
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(calls.starts, 1); releaseStart();
  const [r1, r2] = await Promise.all([one, two]);
  assert.equal(r1.status, 200); assert.equal(r2.status, 200); assert.equal(calls.starts, 1); console.log('OK concurrent start deduplicated');

  const stopped = await post('stop').then((r) => r.json());
  assert.equal(stopped.ok, true); assert.equal(calls.stops, 1); console.log('OK stop calls only manager stop');

  const noOrigin = await fetch(`${base}${SNOWLUMA_CONTROL_PATH}/start`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then((r) => r.json());
  assert.equal(noOrigin.code, 'SNOWLUMA_ORIGIN_REQUIRED');
  const crossOrigin = await post('start', '{}', { origin: 'https://evil.invalid' }).then((r) => r.json());
  assert.equal(crossOrigin.code, 'SNOWLUMA_ORIGIN'); console.log('OK missing/cross Origin refused');

  const nonJson = await post('start', '{}', { 'content-type': 'text/plain' }).then((r) => r.json());
  assert.equal(nonJson.code, 'SNOWLUMA_CONTENT_TYPE'); console.log('OK non-JSON refused');

  const externalRestart = await post('restart').then((r) => r.json());
  assert.equal(externalRestart.code, 'SNOWLUMA_EXTERNAL_RUNNING'); assert.equal(calls.stops, 1); console.log('OK external instance is never stopped on restart');

  let restartCalls = 0;
  let releaseRestart;
  const restartGate = new Promise((resolve) => { releaseRestart = resolve; });
  const restartHandler = createSnowLumaControlHandler({ dataDir: '.', origins: ['http://127.0.0.1:12345'], manager: {
    ...manager,
    restartSnowLuma: async () => { restartCalls++; await restartGate; return { state: 'running', owned: true, pid: 124 }; },
  } });
  const restartServer = http.createServer((req, res) => { req.snowLumaAction = 'restart'; restartHandler(req, res); });
  await new Promise((resolve) => restartServer.listen(0, '127.0.0.1', resolve));
  try {
    const baseRestart = `http://127.0.0.1:${restartServer.address().port}${SNOWLUMA_CONTROL_PATH}/restart`;
    const reqA = fetch(baseRestart, { method: 'POST', headers: { origin: 'http://127.0.0.1:12345', 'content-type': 'application/json' }, body: '{}' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const reqB = fetch(baseRestart, { method: 'POST', headers: { origin: 'http://127.0.0.1:12345', 'content-type': 'application/json' }, body: '{}' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(restartCalls, 1); releaseRestart();
    const [a, b] = await Promise.all([reqA, reqB]);
    assert.equal(a.status, 200); assert.equal(b.status, 200); assert.equal(restartCalls, 1);
    console.log('OK concurrent restart is single-flight');
  } finally { await new Promise((resolve) => restartServer.close(resolve)); }

  let fallbackStarts = 0;
  const stopFailedHandler = createSnowLumaControlHandler({ dataDir: '.', origins: ['http://127.0.0.1:12345'], manager: {
    getSnowLumaSnapshot: async () => ({ state: 'running', owned: true, pid: 555, managed: true }),
    stopSnowLuma: async () => ({ state: 'failed', owned: true, pid: 555, error: 'kill failed', hint: 'retry stop' }),
    ensureSnowLuma: async () => { fallbackStarts++; return { state: 'running', owned: true }; },
  } });
  const stopFailedServer = http.createServer((req, res) => { req.snowLumaAction = 'restart'; stopFailedHandler(req, res); });
  await new Promise((resolve) => stopFailedServer.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${stopFailedServer.address().port}${SNOWLUMA_CONTROL_PATH}/restart`, {
      method: 'POST', headers: { origin: 'http://127.0.0.1:12345', 'content-type': 'application/json' }, body: '{}',
    }).then((r) => r.json());
    assert.equal(response.ok, false); assert.equal(response.code, 'SNOWLUMA_OPERATION_FAILED');
    assert.equal(fallbackStarts, 0); console.log('OK restart does not start after stop failure');
  } finally { await new Promise((resolve) => stopFailedServer.close(resolve)); }

  const tiny = createSnowLumaControlHandler({ dataDir: '.', origins: ['http://127.0.0.1:12345'], manager: { ...manager, ensureSnowLuma: async () => ({ state: 'not-installed', error: 'missing', hint: 'install manually' }) } });
  const failedServer = http.createServer((req, res) => { req.snowLumaAction = 'start'; tiny(req, res); });
  await new Promise((resolve) => failedServer.listen(0, '127.0.0.1', resolve));
  try {
    const failed = await fetch(`http://127.0.0.1:${failedServer.address().port}${SNOWLUMA_CONTROL_PATH}/start`, { method: 'POST', headers: { origin: 'http://127.0.0.1:12345', 'content-type': 'application/json' }, body: '{}' }).then((r) => r.json());
    assert.equal(failed.ok, false); assert.equal(failed.code, 'SNOWLUMA_NOT_INSTALLED'); assert.ok(failed.hint); console.log('OK not-installed has code/hint');
  } finally { await new Promise((resolve) => failedServer.close(resolve)); }
  const failedManager = { ...manager, ensureSnowLuma: async () => ({ state: 'failed', error: 'launch failed', hint: 'check install' }) };
  const failedHandler = createSnowLumaControlHandler({ dataDir: '.', origins: ['http://127.0.0.1:12345'], manager: failedManager });
  const failedOpServer = http.createServer((req, res) => { req.snowLumaAction = 'start'; failedHandler(req, res); });
  await new Promise((resolve) => failedOpServer.listen(0, '127.0.0.1', resolve));
  try {
    const failedOp = await fetch(`http://127.0.0.1:${failedOpServer.address().port}${SNOWLUMA_CONTROL_PATH}/start`, { method: 'POST', headers: { origin: 'http://127.0.0.1:12345', 'content-type': 'application/json' }, body: '{}' }).then((r) => r.json());
    assert.equal(failedOp.ok, false); assert.equal(failedOp.code, 'SNOWLUMA_OPERATION_FAILED'); assert.ok(failedOp.error); assert.ok(failedOp.hint);
  } finally { await new Promise((resolve) => failedOpServer.close(resolve)); }
  const bridgeSource = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../desktop/renderer/qq-bridge.jsx'), 'utf8');
  assert.ok(bridgeSource.includes("title: '读取 SnowLuma 状态失败'") && bridgeSource.includes('setActionError(') && bridgeSource.includes('<ErrorBlock error={actionError.error} />'));
  console.log('OK failed start has code/error/hint; UI refresh/action errors are visible and retryable');
} finally { await new Promise((resolve) => server.close(resolve)); }
