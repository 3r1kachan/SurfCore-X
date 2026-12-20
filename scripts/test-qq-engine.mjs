#!/usr/bin/env node
/**
 * QQEngine 统一入口离线自测。
 *
 *   node scripts/test-qq-engine.mjs
 *
 * 纯 Node，不触达真实 QQ / SnowLuma：
 *   1. backend 选择：缺省 → legacy-snowluma；mock / external-onebot 透传；autoStart → allowLaunch
 *   2. mock 后端：start / request 成功（get_login_info/get_status）、未知 action 结构化失败、事件转发
 *   3. legacy 后端：本地假 HTTP 服务验证成功返回 data、失败（status/retcode）抛结构化错误、
 *      HTTP 426 / 非 JSON / 超时 / 连接失败都带非空 code/error/hint，日志与错误不泄露 token
 *   4. legacy 事件订阅失败不阻断 start()（无效 wsUrl / 无 SDK 环境也不应让 start reject）
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createQQEngine, resolveQQBackend, buildQQBackendOptions } from '../src/qq-runtime/engine.js';
import { QQEngineError } from '../src/qq-runtime/index.js';

let passed = 0;
const failures = [];
let currentSection = '';

function section(title) {
  currentSection = title;
  console.log(`\n== ${title} ==`);
}

function ok(cond, name, detail) {
  if (cond) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failures.push(`${currentSection} / ${name}`);
    let extra = '';
    if (detail !== undefined) {
      try { extra = ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`; } catch { extra = ` — ${String(detail)}`; }
      if (extra.length > 500) extra = `${extra.slice(0, 500)}…`;
    }
    console.log(`  FAIL ${name}${extra}`);
  }
  return Boolean(cond);
}

function eq(actual, expected, name) {
  return ok(actual === expected, name, `actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
}

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function structuredError(err, name, expectedCode) {
  const base = err instanceof Error && nonEmpty(err.code) && nonEmpty(err.error) && nonEmpty(err.hint) && err.error === err.message;
  ok(base, `${name} → 抛出带非空 code/error/hint 的 Error`, err && { name: err.name, code: err.code, error: err.error, message: err.message, hint: err.hint });
  if (expectedCode) ok(err?.code === expectedCode, `${name} → code=${expectedCode}`, err?.code);
  return base;
}

async function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', () => resolve(data));
  });
}

async function startServer(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const addr = server.address();
  return {
    server,
    url: `http://127.0.0.1:${addr.port}`,
    async close() {
      try { server.closeAllConnections?.(); } catch { /* ignore */ }
      await new Promise((resolve) => server.close(() => resolve()));
    }
  };
}

async function testBackendSelection() {
  section('1. backend 选择与 qq.* 选项映射');
  eq(resolveQQBackend({}), 'legacy-snowluma', '无 qq 配置 → 默认 legacy-snowluma');
  eq(resolveQQBackend({ qq: {} }), 'legacy-snowluma', 'qq 无 backend → 默认 legacy-snowluma');
  eq(resolveQQBackend({ qq: { backend: '  ' } }), 'legacy-snowluma', '空白 backend → 默认 legacy-snowluma');
  eq(resolveQQBackend({ qq: { backend: 'mock' } }), 'mock', 'qq.backend=mock');
  eq(resolveQQBackend({ qq: { backend: 'external-onebot' } }), 'external-onebot', 'qq.backend=external-onebot');
  eq(createQQEngine({ cfg: {}, needEvents: false, log: null }).backend, 'legacy-snowluma', 'createQQEngine 缺省 backend 为 legacy-snowluma');
  eq(createQQEngine({ cfg: { qq: { backend: 'mock' } }, needEvents: false }).backend, 'mock', 'createQQEngine 尊重 qq.backend=mock');
  eq(createQQEngine({ cfg: { qq: { backend: 'external-onebot' } }, needEvents: false }).backend, 'external-onebot', 'createQQEngine 尊重 qq.backend=external-onebot');

  const ext = buildQQBackendOptions({
    qq: { backend: 'external-onebot', homeDir: 'C:/tmp/home', httpUrl: 'http://127.0.0.1:3000', wsUrl: 'ws://127.0.0.1:3001', accessToken: 'secret-ext', uin: '123456', launcherPath: 'C:/tmp/launcher.exe' }
  });
  eq(ext.homeDir, 'C:/tmp/home', 'qq.homeDir 透传');
  eq(ext.httpUrl, 'http://127.0.0.1:3000', 'qq.httpUrl 透传');
  eq(ext.wsUrl, 'ws://127.0.0.1:3001', 'qq.wsUrl 透传');
  eq(ext.accessToken, 'secret-ext', 'qq.accessToken 透传');
  eq(ext.uin, '123456', 'qq.uin 透传');
  eq(ext.launcherPath, 'C:/tmp/launcher.exe', 'qq.launcherPath 透传');
  eq(ext.allowLaunch, false, 'qq.autoStart 缺省 → allowLaunch=false');
  eq(buildQQBackendOptions({ qq: { backend: 'external-onebot', autoStart: true } }).allowLaunch, true, 'qq.autoStart=true → allowLaunch=true');
  eq(buildQQBackendOptions({ qq: { backend: 'external-onebot', autoStart: 'true' } }).allowLaunch, false, 'qq.autoStart 非布尔 true 不启用自动拉起');
  eq(buildQQBackendOptions({ qq: { backend: 'mock' } }).allowLaunch, undefined, 'mock 不注入 allowLaunch');
}

async function testMock() {
  section('2. mock 后端：request 成功 / 结构化失败 / 事件转发');
  const logs = [];
  const engine = createQQEngine({
    cfg: { qq: { backend: 'mock', selfId: 10086, nickname: '引擎测试号' } },
    log: (line) => logs.push(String(line)),
    needEvents: true
  });
  const statusBefore = engine.status();
  eq(statusBefore.backend, 'mock', 'status().backend=mock');
  eq(statusBefore.started, false, 'start 前 started=false');

  const st = await engine.start();
  eq(st.backend, 'mock', 'start() 后 status().backend=mock');
  eq(engine.status().started, true, 'start() 后 started=true');

  const login = await engine.request('get_login_info');
  ok(login && String(login.user_id) === '10086' && login.nickname === '引擎测试号', 'mock request(get_login_info) resolve 到 data', login);
  const loginViaMethod = await engine.loginInfo();
  eq(loginViaMethod.nickname, '引擎测试号', 'loginInfo() 走 get_login_info');
  const statusData = await engine.request('get_status');
  ok(statusData && statusData.online === true && statusData.good === true, 'mock request(get_status) 返回 data', statusData);

  let caught = null;
  try { await engine.request('definitely_unknown_action_xyz', {}); } catch (err) { caught = err; }
  structuredError(caught, 'mock 未知 action', 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY');
  ok(caught instanceof QQEngineError, '未知 action 抛 QQEngineError', caught?.name);

  // 事件转发：mock 后端通过 core 发出的事件应到达 engine.on('event')。
  // mock 的 send_group_msg 不主动吐 event；这里只验证 on/off 注册与 status 事件。
  const seen = [];
  const off = engine.on('status', (s) => seen.push(s));
  const a = await engine.stop();
  ok(seen.length >= 1 && seen[seen.length - 1].backend === 'mock', 'stop() 触发 engine status 事件', seen.length);
  eq(a.started, false, 'stop() 后 started=false');
  off();
  await engine.stop();
  const stoppedSeen = seen.length;
  eq(stoppedSeen, 1, 'off() 后不再收到 status 事件');
  let offCalled = 0;
  engine.once('ping', () => { offCalled += 1; });
  // 通过内部入口无法直接 emit；仅验证 once/off 返回函数类型。
  ok(typeof engine.off === 'function' && typeof engine.once === 'function' && typeof engine.on === 'function', 'on/off/once 可用');
  ok(!logs.some((line) => /secret|token=/i.test(line)), '日志不包含 token', logs);
  await engine.stop();

  // 未知 backend 必须给出结构化错误
  const bad = createQQEngine({ cfg: { qq: { backend: 'not-a-backend' } }, needEvents: false });
  let badErr = null;
  try { await bad.request('get_status'); } catch (err) { badErr = err; }
  structuredError(badErr, '未知 backend', 'QQ_RUNTIME_INVALID_ARGUMENT');
  ok(/not-a-backend/.test(badErr.message) && /legacy-snowluma/.test(badErr.hint), '未知 backend 错误说明可选值', { message: badErr?.message, hint: badErr?.hint });
}

async function testLegacyHttp() {
  section('3. legacy-snowluma：HTTP 成功 / 失败结构化 / 426 / 超时 / 不泄露 token');
  const token = 'super-secret-legacy-token-123';
  const seen = [];
  let mode = 'ok';
  const srv = await startServer(async (req, res) => {
    const bodyText = await readBody(req);
    seen.push({ url: req.url, method: req.method, headers: req.headers, body: bodyText });
    if (req.url === '/get_login_info' && mode === 'ok') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', retcode: 0, data: { user_id: 10001, nickname: 'LegacyBot' } }));
      return;
    }
    if (req.url === '/send_group_msg' && mode === 'wording') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'failed', retcode: 1200, wording: '群不存在', data: null }));
      return;
    }
    if (req.url === '/send_group_msg' && mode === '426') {
      res.writeHead(426, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ wording: 'Upgrade Required' }));
      return;
    }
    if (req.url === '/send_group_msg' && mode === 'html') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<html>not json</html>');
      return;
    }
    if (req.url === '/slow_action' && mode === 'slow') {
      // 故意不响应，等客户端 timeout 中止
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: 'failed', retcode: 1404, wording: 'not found' }));
  });
  try {
    const logs = [];
    const engine = createQQEngine({
      cfg: { snowluma: { httpUrl: `${srv.url}/`, accessToken: token }, qq: {} },
      log: (line) => logs.push(String(line)),
      needEvents: false
    });

    mode = 'ok';
    const data = await engine.request('get_login_info');
    eq(data.user_id, 10001, 'legacy request(get_login_info) resolve data.user_id');
    eq(data.nickname, 'LegacyBot', 'legacy request resolve data.nickname');
    const first = seen[0];
    eq(first?.url, '/get_login_info', 'legacy 请求路径为 /<action>');
    eq(first?.method, 'POST', 'legacy 请求为 POST');
    eq(first?.headers?.['authorization'], `Bearer ${token}`, 'legacy 请求带 Authorization: Bearer <token>');
    ok(first?.headers?.['content-type']?.includes('application/json'), 'legacy 请求 content-type=application/json', first?.headers?.['content-type']);
    eq(first?.body, '{}', 'legacy 空参数 body 为 {}');

    // 无 token 时不能带 Authorization
    const noTokenEngine = createQQEngine({ cfg: { snowluma: { httpUrl: srv.url } }, needEvents: false });
    mode = 'ok';
    await noTokenEngine.request('get_login_info', { foo: 1 }, {});
    const noTokenReq = seen[seen.length - 1];
    eq(noTokenReq?.headers?.authorization, undefined, '未配置 accessToken 时不带 Authorization 头');
    eq(noTokenReq?.body, '{"foo":1}', 'legacy 参数原样 JSON 序列化');
    await noTokenEngine.stop();

    mode = 'wording';
    let err1 = null;
    try { await engine.request('send_group_msg', { group_id: 1 }); } catch (err) { err1 = err; }
    structuredError(err1, 'legacy status=failed', 'QQ_RUNTIME_REQUEST_FAILED');
    ok(err1?.message.includes('群不存在') && err1?.wording === '群不存在', 'legacy 错误包含 wording', err1?.message);
    eq(err1?.retcode, 1200, 'legacy 错误保留 retcode');
    eq(err1?.httpStatus, 200, 'legacy 错误保留 httpStatus');

    mode = '426';
    let err2 = null;
    try { await engine.request('send_group_msg', { group_id: 1 }); } catch (err) { err2 = err; }
    structuredError(err2, 'legacy HTTP 426', 'QQ_RUNTIME_WRONG_ENDPOINT');
    ok(/426/.test(err2?.message) && /httpUrl/.test(err2?.message), '426 错误文案含 HTTP 426 与 httpUrl', err2?.message);
    ok(/WS|WebSocket|3001/.test(err2?.hint ?? ''), '426 hint 提示 httpUrl 可能是 WS 端口', err2?.hint);
    eq(err2?.httpStatus, 426, '426 错误 httpStatus=426');

    mode = 'html';
    let err3 = null;
    try { await engine.request('send_group_msg', { group_id: 1 }); } catch (err) { err3 = err; }
    structuredError(err3, 'legacy 非 JSON 响应', 'QQ_RUNTIME_INVALID_RESPONSE');
    ok(/非 JSON|HTTP 200/.test(err3?.message), '非 JSON 错误文案', err3?.message);

    mode = 'slow';
    const t0 = Date.now();
    let err4 = null;
    try { await engine.request('slow_action', {}, { timeoutMs: 120 }); } catch (err) { err4 = err; }
    const elapsed = Date.now() - t0;
    structuredError(err4, 'legacy 超时', 'QQ_RUNTIME_TIMEOUT');
    ok(elapsed < 2000, 'legacy opts.timeoutMs 能覆盖默认超时', { elapsed });

    // 连接失败（端口无服务）
    const dead = await startServer((req, res) => { res.end('{}'); });
    const deadUrl = dead.url;
    await dead.close();
    const deadEngine = createQQEngine({ cfg: { snowluma: { httpUrl: deadUrl, accessToken: token } }, needEvents: false });
    let err5 = null;
    try { await deadEngine.request('get_status'); } catch (err) { err5 = err; }
    structuredError(err5, 'legacy 连接失败', 'QQ_RUNTIME_BACKEND_DISCONNECTED');
    ok(![err5?.message, err5?.hint, err5?.stack, ...logs].some((s) => String(s ?? '').includes(token)), '错误/日志不泄露 legacy accessToken', { message: err5?.message });
    await deadEngine.stop();
    await engine.stop();
  } finally {
    await srv.close();
  }
}

async function testLegacyEventsNonBlocking() {
  section('4. legacy 事件订阅失败不阻断 start()');
  const logs = [];
  const engine = createQQEngine({
    // 故意用不可达的 wsUrl；needEvents=true 时 SDK 连接会失败，但 start() 必须成功返回。
    cfg: { snowluma: { httpUrl: 'http://127.0.0.1:1', wsUrl: 'ws://127.0.0.1:1', accessToken: 'ws-secret-token' }, qq: {} },
    log: (line) => logs.push(String(line)),
    needEvents: true
  });
  let startErr = null;
  let st = null;
  try { st = await engine.start(); } catch (err) { startErr = err; }
  ok(!startErr, 'legacy needEvents=true 且 WS 不可达时 start() 不 reject', startErr?.message);
  eq(st?.backend, 'legacy-snowluma', 'start() 返回 legacy 状态');
  eq(st?.started, true, 'start() 后 started=true');
  ok(typeof engine.on('event', () => {}) === 'function', 'on(event) 可注册');
  await engine.stop();
  eq(engine.status().started, false, 'stop() 后 started=false');
  ok(!logs.some((line) => line.includes('ws-secret-token')), 'WS 失败日志不泄露 accessToken', logs);
}

async function main() {
  await testBackendSelection();
  await testMock();
  await testLegacyHttp();
  await testLegacyEventsNonBlocking();
}

main()
  .catch((err) => {
    failures.push(`未捕获异常：${err && err.stack ? err.stack : String(err)}`);
    console.error('\n未捕获异常：', err);
  })
  .finally(() => {
    console.log(`\n===== QQEngine 自测结果：${passed} 通过 / ${failures.length} 失败 =====`);
    if (failures.length > 0) {
      console.log('失败项：');
      for (const f of failures) console.log(`  - ${f}`);
    } else {
      console.log('全部通过（离线，未触达真实 QQ / SnowLuma）。');
    }
    process.exitCode = failures.length > 0 ? 1 : 0;
    setTimeout(() => process.exit(process.exitCode || 0), 300).unref();
  });
