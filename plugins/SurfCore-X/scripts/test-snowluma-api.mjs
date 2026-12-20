import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import { createSnowLumaApi, sanitizeSnowLuma } from '../lib/snowluma-api.js';

let mode = 'ok';
let calls = [];
let loginDelayMs = 0;
const server = createServer(async (req, res) => {
  calls.push({ url: req.url, headers: req.headers });
  let body = '';
  for await (const chunk of req) body += chunk;
  const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (req.url === '/api/login') {
    const input = JSON.parse(body || '{}');
    if (loginDelayMs) await new Promise((resolve) => setTimeout(resolve, loginDelayMs));
    if (mode === 'totp' && !input.totp) return send(200, { success: false, code: 'TOTP_REQUIRED', needsTotp: true });
    if (mode === 'totp' && input.totp) return send(200, { success: true, data: { token: 'hidden-token', mustChangePassword: false } });
    if (mode === 'unauth') return send(401, { success: false, error: 'invalid credentials' });
    if (mode === 'locked') return send(429, { success: false, error: 'Too many attempts' });
    if (mode === 'consent') return send(403, { success: false, code: 'CONSENT_REQUIRED', error: 'authorization required' });
    if (mode === 'change') return send(403, { success: false, code: 'PASSWORD_CHANGE_REQUIRED' });
    return send(200, { success: true, data: { token: 'hidden-token', mustChangePassword: false } });
  }
  if (mode === 'timeout') return;
  if (mode === 'unauth') return send(401, { success: false, error: 'token invalid' });
  if (mode === 'false') return send(200, { success: false, error: 'secret value', code: 'INTERNAL' });
  if (req.url === '/api/config/u1' && req.method === 'GET') return send(200, { success: true, data: { name: 'old', token: 'original-token', temperature: 0.2, systemPrompt: 'old prompt', allowGroups: ['1'] } });
  if (req.url === '/api/config/u1' && req.method === 'POST') { globalThis.savedPayload = JSON.parse(body); return send(200, { success: true, data: JSON.parse(body) }); }
  if (req.url === '/api/debug/actions') return send(200, { success: true, data: [{ id: 'read-info', type: 'read', params: {} }, { id: 'array-params', type: 'read', params: ['query', 'limit'] }, { id: 'no-params-meta', type: 'read' }, { id: 'delete-user', type: 'write', params: { userId: 'string' } }] });
  if (req.url === '/api/debug/invoke') { globalThis.debugBody = JSON.parse(body); return send(200, { success: true, data: { accepted: true } }); }
  if (req.url.startsWith('/api/logs')) return send(200, { success: true, data: [{ message: 'Authorization: Bearer abcd1234 x-snowluma-token: hidden-token password=secret-password token=hidden-token' }] });
  if (req.url === '/api/logout') return mode === 'logout-fail' ? send(503, { success: false, error: 'logout failed' }) : send(200, { success: true, data: { loggedOut: true } });
  if (req.url === '/api/processes/12/load') return send(200, { success: true, data: { loaded: true } });
  return send(200, { success: true, data: { token: 'hidden-token', password: 'hidden-password', nested: [{ secret: 'hidden-secret' }], value: 1 } });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const api = createSnowLumaApi({ getBaseUrl: () => base, timeoutMs: 200 });
const originalFetch = globalThis.fetch;
try {
  mode = 'totp';
  const totp = await api.login({ password: 'secret-password' });
  assert.equal(totp.code, 'SNOWLUMA_TOTP_REQUIRED'); assert.equal(totp.needsTotp, true);
  assert.equal((await api.login({ password: 'secret-password', totp: '123456' })).ok, true);
  await api.logout();
  for (let i = 0; i < 6; i++) { const challenge = await api.login({ password: 'secret-password' }, 'totp-ip'); assert.equal(challenge.code, 'SNOWLUMA_TOTP_REQUIRED'); }
  mode = 'unauth';
  const totpDoesNotCount = createSnowLumaApi({ getBaseUrl: () => base, timeoutMs: 100 });
  mode = 'totp';
  for (let i = 0; i < 6; i++) assert.equal((await totpDoesNotCount.login({ password: 'x' }, 'totp-ip')).code, 'SNOWLUMA_TOTP_REQUIRED');
  mode = 'unauth';
  for (let i = 0; i < 5; i++) assert.equal((await totpDoesNotCount.login({ password: 'bad' }, 'totp-ip')).code, 'SNOWLUMA_UPSTREAM_ERROR');
  assert.equal((await totpDoesNotCount.login({ password: 'bad' }, 'totp-ip')).code, 'SNOWLUMA_LOCKED');
  mode = 'consent'; assert.equal((await api.login({ password: 'x' })).code, 'SNOWLUMA_CONSENT_REQUIRED');
  mode = 'change'; assert.equal((await api.login({ password: 'x' })).code, 'SNOWLUMA_PASSWORD_CHANGE_REQUIRED');
  mode = 'locked'; assert.equal((await api.login({ password: 'x' })).code, 'SNOWLUMA_LOCKED');
  mode = 'ok';
  const logged = await api.login({ password: 'secret-password' });
  assert.deepEqual(logged, { ok: true, data: { mustChangePassword: false } });
  const read = await api.system();
  assert.equal(read.data.token, '********'); assert.equal(read.data.password, '********'); assert.equal(read.data.nested[0].secret, '********');
  assert.equal(calls.find((c) => c.url === '/api/system')?.headers['x-snowluma-token'], 'hidden-token');
  mode = 'false';
  const failed = await api.system(); assert.equal(failed.code, 'SNOWLUMA_UPSTREAM_ERROR'); assert.ok(failed.hint);
  mode = 'unauth';
  assert.equal((await api.system()).code, 'SNOWLUMA_AUTH_REQUIRED'); assert.equal((await api.system()).code, 'SNOWLUMA_AUTH_REQUIRED');
  const lockApi = createSnowLumaApi({ getBaseUrl: () => base, timeoutMs: 30 });
  mode = 'unauth';
  const loginCallsBefore = calls.filter((call) => call.url === '/api/login').length;
  for (let i = 0; i < 5; i++) {
    const attempt = await lockApi.login({ password: 'wrong-password' }, '198.51.100.7');
    assert.equal(attempt.code, 'SNOWLUMA_UPSTREAM_ERROR'); assert.ok(attempt.hint);
  }
  const locked = await lockApi.login({ password: 'wrong-password' }, '198.51.100.7');
  assert.equal(locked.code, 'SNOWLUMA_LOCKED'); assert.ok(locked.hint);
  assert.equal(calls.filter((call) => call.url === '/api/login').length - loginCallsBefore, 5);
  mode = 'ok'; await api.login({ password: 'secret-password' });
  mode = 'unauth';
  const concurrentApi = createSnowLumaApi({ getBaseUrl: () => base, timeoutMs: 1000 });
  loginDelayMs = 40;
  const concurrentBefore = calls.filter((call) => call.url === '/api/login').length;
  const concurrentResults = await Promise.all(Array.from({ length: 10 }, () => concurrentApi.login({ password: 'wrong' }, 'concurrent-ip')));
  loginDelayMs = 0;
  assert.equal(concurrentResults.filter((item) => item.code === 'SNOWLUMA_LOCKED').length, 5);
  assert.equal(calls.filter((call) => call.url === '/api/login').length - concurrentBefore, 5);
  assert.ok(concurrentResults.every((item) => item.hint));
  mode = 'ok'; await api.login({ password: 'secret-password' });
  mode = 'timeout';
  const timeoutApi = createSnowLumaApi({ getBaseUrl: () => base, timeoutMs: 20 });
  mode = 'ok'; await timeoutApi.login({ password: 'secret-password' });
  mode = 'timeout';
  assert.equal((await timeoutApi.system()).code, 'SNOWLUMA_UPSTREAM_TIMEOUT');
  mode = 'ok'; await api.login({ password: 'secret-password' });
  const saved = await api.saveConfig('u1', { name: 'n', token: '********', password: '', secret: 'bad', temperature: 0.5, systemPrompt: '', allowGroups: [] });
  assert.equal(saved.ok, true);
  assert.equal(globalThis.savedPayload.token, 'original-token');
  assert.equal(globalThis.savedPayload.name, 'n');
  assert.equal(globalThis.savedPayload.temperature, 0.5);
  assert.equal(globalThis.savedPayload.systemPrompt, '');
  assert.deepEqual(globalThis.savedPayload.allowGroups, []);
  assert.equal(globalThis.savedPayload.name, 'n');
  assert.equal(globalThis.savedPayload.secret, undefined);
  const logs = await api.logs();
  const logText = JSON.stringify(logs.data);
  for (const secret of ['hidden-token', 'secret-password', 'abcd1234']) assert.equal(logText.includes(secret), false);
  assert.equal((await api.logs({ limit: 'not-a-number' })).code, 'SNOWLUMA_INVALID_REQUEST');
  mode = 'logout-fail';
  const logoutResult = await api.logout();
  assert.equal(logoutResult.ok, false); assert.ok(logoutResult.code); assert.ok(logoutResult.hint); assert.equal(api.authStateLocal.authenticated, false);
  mode = 'ok';
  await api.login({ password: 'secret-password' });
  assert.equal((await api.processAction('12', 'load')).ok, true);
  assert.equal((await api.processAction('../12', 'load')).code, 'SNOWLUMA_INVALID_REQUEST');
  assert.equal((await api.processAction('12', 'delete')).code, 'SNOWLUMA_INVALID_REQUEST');
  assert.deepEqual(sanitizeSnowLuma({ accessToken: 'x' }), { accessToken: '********' });

  const routes = [];
  const cleanups = [];
  const ctx = { webServer: { register(route) { routes.push(route); return () => {}; } }, get(name) { return name === 'connection' ? { requestRejection: () => false } : null; }, effect(fn) { cleanups.push(fn); return () => {}; }, settings: null };
  process.env.SURFCORE_SKIP_AUTOSTART = '1'; process.env.SURFCORE_DISABLE_CHARACTER_MIGRATION = '1'; process.env.SURFCORE_DISABLE_MEMORY_TIMER = '1';
  globalThis.fetch = async (url, options = {}) => {
    const path = new URL(url).pathname;
    let payload = { success: true, data: {} };
    if (path === '/api/login') payload = { success: true, data: { token: 'route-secret-token' } };
    if (path === '/api/auth/state') payload = { success: true, data: { authenticated: true } };
    if (path === '/api/debug/actions') payload = { success: true, data: [{ id: 'read-info', type: 'read', params: {} }, { id: 'array-params', type: 'read', params: ['query', 'limit'] }, { id: 'no-params-meta', type: 'read' }, { id: 'delete-user', type: 'write', params: { userId: 'string' } }] };
    if (path === '/api/debug/invoke') { globalThis.routeDebugBody = JSON.parse(options.body || '{}'); payload = { success: true, data: { accepted: true } }; }
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => payload };
  };
  const { apply } = await import('../lib/index.js');
  apply(ctx);
  const apiRoute = routes.find((route) => route.path === '/dsh-surfcore/api');
  assert.ok(apiRoute, 'API route registered');
  function fakeReq(method, url, rawBody = '', headers = {}) {
    const req = new EventEmitter(); Object.assign(req, { method, url, headers: { host: '127.0.0.1:3100', ...headers }, socket: { remoteAddress: '127.0.0.1' }, destroy() { this.destroyed = true; } });
    process.nextTick(() => { if (rawBody) req.emit('data', Buffer.from(rawBody)); req.emit('end'); }); return req;
  }
  async function invokeRoute(method, path, rawBody = '', headers = {}) {
    const res = { statusCode: 200, headers: {}, body: '', writeHead(code, values) { this.statusCode = code; this.headers = values ?? {}; }, end(text = '') { this.body += text; } };
    await apiRoute.handler(fakeReq(method, path, rawBody, headers), res); return { ...res, json: JSON.parse(res.body || '{}') };
  }
  const noOrigin = await invokeRoute('POST', '/dsh-surfcore/api/snowluma/logout', '{}', { 'content-type': 'application/json' });
  assert.equal(noOrigin.statusCode, 403); assert.equal(noOrigin.json.code, 'SNOWLUMA_ORIGIN_REJECTED'); assert.ok(noOrigin.json.hint);
  const nonJson = await invokeRoute('POST', '/dsh-surfcore/api/snowluma/logout', '{}', { origin: 'http://127.0.0.1:3100', 'content-type': 'text/plain' });
  assert.equal(nonJson.statusCode, 415); assert.equal(nonJson.json.ok, false);
  const oversized = await invokeRoute('POST', '/dsh-surfcore/api/snowluma/login', JSON.stringify({ password: 'x'.repeat(70 * 1024) }), { origin: 'http://127.0.0.1:3100', 'content-type': 'application/json' });
  assert.equal(oversized.statusCode, 413); assert.equal(oversized.json.code, 'SNOWLUMA_BODY_TOO_LARGE'); assert.ok(oversized.json.hint);
  const routeLogin = await invokeRoute('POST', '/dsh-surfcore/api/snowluma/login', JSON.stringify({ password: 'route-password' }), { origin: 'http://127.0.0.1:3100', 'content-type': 'application/json' });
  assert.equal(routeLogin.json.ok, true); assert.equal(JSON.stringify(routeLogin.json).includes('route-secret-token'), false);
  const readDebug = await invokeRoute('POST', '/dsh-surfcore/api/snowluma/debug/invoke', JSON.stringify({ action: 'read-info', params: {} }), { origin: 'http://127.0.0.1:3100', 'content-type': 'application/json' });
  assert.equal(readDebug.json.ok, true); assert.equal(globalThis.routeDebugBody.confirm, undefined);
  const arrayParams = await invokeRoute('POST', '/dsh-surfcore/api/snowluma/debug/invoke', JSON.stringify({ action: 'array-params', params: { query: 'x', limit: 10 } }), { origin: 'http://127.0.0.1:3100', 'content-type': 'application/json' });
  assert.equal(arrayParams.json.ok, true);
  const missingMeta = await invokeRoute('POST', '/dsh-surfcore/api/snowluma/debug/invoke', JSON.stringify({ action: 'no-params-meta', params: { evil: true } }), { origin: 'http://127.0.0.1:3100', 'content-type': 'application/json' });
  assert.equal(missingMeta.statusCode, 400); assert.equal(missingMeta.json.code, 'SNOWLUMA_INVALID_REQUEST'); assert.ok(missingMeta.json.hint);
  const deepParams = JSON.parse('{"nested":{"a":{"b":{"c":{"d":{"e":{"f":{"g":true}}}}}}}}');
  const nestedRejected = await invokeRoute('POST', '/dsh-surfcore/api/snowluma/debug/invoke', JSON.stringify({ action: 'read-info', params: deepParams }), { origin: 'http://127.0.0.1:3100', 'content-type': 'application/json' });
  assert.equal(nestedRejected.statusCode, 400); assert.equal(nestedRejected.json.code, 'SNOWLUMA_INVALID_REQUEST');
  const polluted = await invokeRoute('POST', '/dsh-surfcore/api/snowluma/debug/invoke', '{"action":"read-info","params":{"__proto__":{"polluted":true}}}', { origin: 'http://127.0.0.1:3100', 'content-type': 'application/json' });
  assert.equal(polluted.statusCode, 400); assert.equal(polluted.json.code, 'SNOWLUMA_INVALID_REQUEST');
  const unconfirmedWrite = await invokeRoute('POST', '/dsh-surfcore/api/snowluma/debug/invoke', JSON.stringify({ action: 'delete-user', params: { userId: '1' } }), { origin: 'http://127.0.0.1:3100', 'content-type': 'application/json' });
  assert.equal(unconfirmedWrite.json.code, 'SNOWLUMA_CONSENT_REQUIRED'); assert.ok(unconfirmedWrite.json.hint);
  const confirmedWrite = await invokeRoute('POST', '/dsh-surfcore/api/snowluma/debug/invoke', JSON.stringify({ action: 'delete-user', params: { userId: '1' }, confirm: true }), { origin: 'http://127.0.0.1:3100', 'content-type': 'application/json' });
  assert.equal(confirmedWrite.json.ok, true); assert.equal(globalThis.routeDebugBody.confirm, true);
  const status = await invokeRoute('GET', '/dsh-surfcore/api/snowluma/status');
  assert.equal(status.json.ok, true); assert.ok(status.json.data.auth); assert.ok(status.json.data.webui); assert.equal(JSON.stringify(status.json).includes('hidden-token'), false);
  for (const cleanup of cleanups.reverse()) { try { cleanup(); } catch {} }
  console.log('SnowLuma API client tests passed');
  globalThis.fetch = originalFetch;
  await new Promise((resolve) => server.close(resolve));
  process.exit(0);
} finally { globalThis.fetch = originalFetch; if (server.listening) server.close(); }
