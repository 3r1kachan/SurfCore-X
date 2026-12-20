import assert from 'node:assert/strict';
import { createServicesStatusService } from '../plugins/SurfCore-X/lib/services/services-status.js';
import { createBridgeControlService } from '../plugins/SurfCore-X/lib/services/bridge-control.js';
import { createHostCtx } from '../desktop/host/ctx.mjs';

const hostControl = { ensure: async () => ({ ok: true, state: 'running', owned: true, pid: 88, webuiUrl: 'http://127.0.0.1:5100' }), stop: async () => ({ ok: true, state: 'stopped', owned: false }), snapshot: async () => ({ state: 'running', owned: true, pid: 88, webuiUrl: 'http://127.0.0.1:5100', found: true }), restart: async () => ({ ok: true, state: 'running', owned: true, pid: 99 }) };
const ctxWith = createHostCtx({ root: process.cwd(), snowlumaControl: hostControl }).ctx;
const ctxWithout = createHostCtx({ root: process.cwd() }).ctx;
assert.equal(ctxWith.get('snowlumaControl'), hostControl);
assert.equal(ctxWithout.get('snowlumaControl'), undefined);
const source = await (await import('node:fs/promises')).readFile(new URL('../plugins/SurfCore-X/lib/index.js', import.meta.url), 'utf8');
assert.match(source, /if \(snowlumaControl\) \{/);
assert.match(source, /const cfg = readQqConfig\(\)\.config\?\.snowluma/); // DSH fallback retains allowLaunch path
console.log('OK optional host service and legacy fallback branch');

const calls = [];
let current = { state: 'running', owned: true, pid: 88, webuiUrl: 'http://127.0.0.1:5100', found: true };
const ctl = {
 snapshot: async () => { calls.push('snapshot'); return current; },
 ensure: async () => { calls.push('ensure'); return { ok: true, state: 'running', owned: true, pid: 88 }; },
  stop: async () => { calls.push('stop'); return { ok: true, state: 'stopped' }; },
 restart: async () => { calls.push('restart'); return { ok: true, state: 'running', pid: 99 }; },
};
const replies = [];
const json = (res, status, body) => { replies.push({ status, body }); };
const svc = { id: 'snowluma', label: 'SnowLuma', port: 3000, desc: 'gateway', kind: 'snowluma' };
const service = createServicesStatusService({ json, readBody: async (req) => JSON.stringify(req.body ?? {}), bridgeStatus: async () => ({ ok: true }), startBridge: async () => ({ ok: true }), stopBridge: async () => ({ ok: true }), restartBridge: async () => ({ ok: true }), serviceState: async (item) => ({ id: item.id, alive: false, pid: 0 }), pidAlive: () => false, platformStartEnabled: () => true, currentDshUrl: () => '', startLocalService: async () => ({ ok: true }), stopLocalService: async () => ({ ok: true }), SERVICE_DEFS: [svc], fetchJsonShort: async () => null, readJsonFileSafe: () => null, MC_AGENT_PID_FILE: '', snowlumaLaunchSpec: () => ({ ok: true, command: 'legacy' }), hideServiceWindowsNow: async () => ({ ok: true }), serviceById: () => svc, snowlumaControl: ctl });
const res = {};
await service.handleServices({ method: 'GET' }, res);
 assert.deepEqual(replies.at(-1).body.items[0], { id: 'snowluma', alive: false, pid: 0 }); // service state already reflects process probe
assert.equal(replies.at(-1).body.snowluma.state, 'running');
assert.equal(replies.at(-1).body.snowluma.owned, true);
for (const action of ['start', 'stop', 'restart', 'status']) {
 replies.length = 0;
 await service.handleServices({ method: 'POST', body: { id: 'snowluma', action } }, res);
 assert.equal(replies.length, 1, action);
 assert.equal(replies[0].body.ok, true, action);
}
assert.deepEqual(calls.filter(x => ['ensure','stop','restart'].includes(x)), ['ensure','stop','restart']);
current = { state: 'external', owned: false, found: true };
for (const action of ['stop', 'restart']) {
 replies.length = 0;
 await service.handleServices({ method: 'POST', body: { id: 'snowluma', action } }, res);
 assert.equal(replies[0].status, 409);
 assert.equal(replies[0].body.code, 'SNOWLUMA_EXTERNAL_RUNNING');
 assert.ok(replies[0].body.hint);
}
const throwing = createServicesStatusService({ json, readBody: async () => JSON.stringify({ id: 'snowluma', action: 'start' }), bridgeStatus: async () => ({}), startBridge: async () => ({}), stopBridge: async () => ({}), restartBridge: async () => ({}), serviceState: async () => ({}), pidAlive: () => false, platformStartEnabled: () => true, currentDshUrl: () => '', startLocalService: async () => ({}), stopLocalService: async () => ({}), SERVICE_DEFS: [svc], fetchJsonShort: async () => null, readJsonFileSafe: () => null, MC_AGENT_PID_FILE: '', snowlumaLaunchSpec: () => ({}), hideServiceWindowsNow: async () => ({}), serviceById: () => svc, snowlumaControl: { ...ctl, ensure: async () => { throw new Error('mock boom'); } } });
replies.length = 0; await throwing.handleServices({ method: 'POST' }, res);
assert.equal(replies[0].body.code, 'SNOWLUMA_OPERATION_FAILED'); assert.ok(replies[0].body.error && replies[0].body.hint);
console.log('OK /services GET and start/stop/restart/status, external guard and thrown errors');

// Ensure failures arriving from host controls remain machine-actionable through /services.
const failedCtl = { ...ctl, ensure: async () => ({ ok: false, state: 'not-installed', error: 'missing', hint: 'install manually' }) };
const failedService = createServicesStatusService({ json, readBody: async () => JSON.stringify({ id: 'snowluma', action: 'start' }), bridgeStatus: async () => ({}), startBridge: async () => ({}), stopBridge: async () => ({}), restartBridge: async () => ({}), serviceState: async () => ({}), pidAlive: () => false, platformStartEnabled: () => true, currentDshUrl: () => '', startLocalService: async () => ({}), stopLocalService: async () => ({}), SERVICE_DEFS: [svc], fetchJsonShort: async () => null, readJsonFileSafe: () => null, MC_AGENT_PID_FILE: '', snowlumaLaunchSpec: () => ({}), hideServiceWindowsNow: async () => ({}), serviceById: () => svc, snowlumaControl: failedCtl });
replies.length = 0; await failedService.handleServices({ method: 'POST' }, res);
assert.equal(replies[0].body.code, 'SNOWLUMA_NOT_INSTALLED'); assert.ok(replies[0].body.error && replies[0].body.hint);
console.log('OK /services failure includes code/error/hint');

let launched = 0;
const bridgeDeps = { json, callBridge: async () => ({}), readBody: async () => JSON.stringify({ action: 'start-snowluma' }), bridgeStatus: async () => ({}), startBridge: async () => ({}), stopBridge: async () => ({}), restartBridge: async () => ({}), normalizeSnowLumaInstall: () => null, snowLumaMissingReport: () => ({}), findSnowLumaInstall: () => ({}), saveQqConfig: () => {}, platformStartEnabled: () => true, platformStartState: () => ({ qq: true, bili: false }), currentDshUrl: () => '', launchSnowLuma: async () => { launched++; return { ok: true }; }, startSchedulerNow: () => ({ running: true }), runLaunchAction: async () => ({}), getScheduler: () => null, getSchedulerStatus: () => ({}), idleSchedulerStatus: () => ({}), bridgeStaleReason: () => '', watchStartupCompletion: () => {}, refreshBiliToQq: async () => ({}) };
const bridge = createBridgeControlService(bridgeDeps);
replies.length = 0; await bridge.handleBridge({ method: 'POST' }, res);
assert.equal(launched, 1); assert.equal(replies[0].body.ok, true);
console.log('OK /bridge start-snowluma uses injected launch controller');
