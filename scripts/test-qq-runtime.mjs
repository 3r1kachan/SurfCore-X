#!/usr/bin/env node
/**
 * 独立 QQ 运行时（OneBot v11 壳）离线自测。
 *
 *   node scripts/test-qq-runtime.mjs
 *
 * 纯 Node，不依赖网络 / 真实 QQ / 真实 SnowLuma：
 *   1. Mock 后端 + QqRuntimeCore：状态、health、能力协商、事件、请求
 *   2. transport：成功 / 超时 / 连接失败 / 鉴权失败 / abort / 非 JSON
 *   3. discovery：临时 fixture 的 onebot_<uin>.json 解析 + 探活（不碰 D:\SnowLuma）
 *   4. starter：allowLaunch=false 拒绝；allowLaunch=true 只解析/拉起（注入 spawnImpl，不真起进程）
 *   5. server.js：本地 OneBot v11 壳的 HTTP action、/health、/status、鉴权、WS 事件与 action、端口回退
 *   6. 端到端：ExternalOneBotBackend → 本地壳 → Mock（含 WS 断开自动重连）
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import {
  QqRuntimeCore,
  MockOneBotBackend,
  ExternalOneBotBackend,
  createQqRuntimeServer,
  QQ_RUNTIME_CODES as C,
  oneBotRequest,
  getOneBotConfig,
  createOneBotRequester,
  readOneBotConfigs,
  discoverExternalBackends,
  resolveSnowLumaLauncher,
  planStart,
  startInstalledBackend,
  stopInstalledBackend
} from '../src/qq-runtime/index.js';

/* ------------------------------- 断言与工具 ------------------------------- */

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

function isFailure(result, name, code) {
  const base = Boolean(result) && result.ok === false && nonEmpty(result.error) && nonEmpty(result.hint);
  ok(base, `${name} → ok:false 且 error/hint 非空`, result && { ok: result.ok, code: result.code, error: result.error, hint: result.hint });
  if (code) ok(result && result.code === code, `${name} → code=${code}`, result && result.code);
  return base && (!code || result.code === code);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(fn, timeoutMs = 3000, label = '') {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    let value = false;
    try { value = await fn(); } catch { value = false; }
    if (value) return true;
    if (Date.now() >= deadline) return false;
    await sleep(25);
  }
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', () => resolve(data));
  });
}

function startHttpServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      Promise.resolve(handler(req, res)).catch((err) => {
        try { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: String(err && err.message || err) })); } catch { /* ignore */ }
      });
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        port,
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((res) => {
          try { server.closeAllConnections?.(); } catch { /* ignore */ }
          server.close(() => res());
        })
      });
    });
  });
}

/** 最小 WS 客户端接收器：记录解析后的 JSON 消息。 */
function openWs(url, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    let ws;
    try { ws = new WebSocket(url); } catch (err) { reject(err); return; }
    const messages = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { ws.close(); } catch { /* ignore */ }
      reject(new Error(`WS open timeout: ${url}`));
    }, timeoutMs);
    ws.addEventListener('message', (ev) => {
      try { messages.push(JSON.parse(String(ev.data))); } catch { /* ignore non-JSON */ }
    });
    ws.addEventListener('open', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ws, messages });
    });
    ws.addEventListener('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`WS open failed: ${url}`));
    });
  });
}

async function httpCall(url, { method = 'GET', token, body, headers = {} } = {}) {
  const h = { ...headers };
  if (token !== undefined) h.authorization = `Bearer ${token}`;
  if (body !== undefined && !h['content-type']) h['content-type'] = 'application/json';
  const res = await fetch(url, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* keep null */ }
  return { status: res.status, json, text };
}

/* ------------------------------ 1. Mock + core ------------------------------ */

async function testMockCore() {
  section('1. Mock 后端 + QqRuntimeCore（status / health / 能力 / 事件 / 请求）');
  const mock = new MockOneBotBackend({ nickname: '测试机器人', selfId: 10001 });
  const core = new QqRuntimeCore({ backend: mock, timeoutMs: 2000 });
  const statusEvents = [];
  const events = [];
  core.on('status', (s) => statusEvents.push(s));
  core.on('event', (e) => events.push(e));
  core.on('listener_error', (info) => { core.__listenerErrors = (core.__listenerErrors || 0) + 1; void info; });

  try {
    // —— 未启动 ——
    const st0 = core.status();
    eq(st0.state, 'stopped', '初始 state=stopped');
    eq(st0.running, false, '初始 running=false');
    eq(st0.kind, 'mock', 'kind=mock');
    ok(Array.isArray(st0.capabilities) && st0.capabilities.includes('get_login_info'), '能力表包含 get_login_info');
    ok(!st0.capabilities.includes('fetch_ptt_text'), '能力表默认不含 SnowLuma 专有 fetch_ptt_text');
    ok(!('httpToken' in st0) && !('accessToken' in st0), 'status 不含 token 字段');
    isFailure(await core.request('get_login_info', {}), '未启动时 request', C.NOT_STARTED);
    const h0 = await core.health();
    ok(h0.healthy === false && h0.ok === false, '未启动 health healthy=false ok=false');
    eq(h0.code, C.NOT_STARTED, '未启动 health code=NOT_STARTED');

    // —— 启动 ——
    const started = await core.start();
    ok(started.ok === true && started.data && started.data.running === true, 'start() 成功 running=true', started);
    ok(started.ok && started.data.connected === true, 'start 后 connected=true');
    ok(started.ok && started.data.loggedIn === true, 'start 后 loggedIn=true');
    ok(started.ok && String(started.data.selfId) === '10001', "start 后 selfId='10001'");
    eq(started.data && started.data.nickname, '测试机器人', 'start 后 nickname');
    ok(statusEvents.length > 0, 'on("status") 收到状态推送');
    ok(events.some((e) => e.post_type === 'meta_event' && e.meta_event_type === 'lifecycle'), 'start 时收到 mock 的 lifecycle 事件');

    const h1 = await core.health();
    ok(h1.ok === true && h1.healthy === true, 'health() 健康');
    ok(h1.code === null && h1.error === null && h1.hint === null, '健康时 code/error/hint 为 null');

    // —— 请求成功 ——
    const login = await core.request('get_login_info');
    ok(login.ok === true && login.data && login.data.user_id === 10001, 'get_login_info 成功 user_id=10001', login);
    eq(login.data && login.data.nickname, '测试机器人', 'get_login_info nickname');
    const status = await core.request('get_status');
    ok(status.ok === true && status.data.online === true && status.data.good === true, 'get_status 返回 online/good', status);
    const groups = await core.request('get_group_list');
    ok(groups.ok === true && Array.isArray(groups.data) && groups.data.length === 1 && groups.data[0].group_id === 20001, 'get_group_list 返回 mock 群 20001', groups);

    // —— 未知 action：不假成功、不触达后端 ——
    const sentBefore = mock.sent.length;
    const unknown = await core.request('definitely_not_a_real_action', {});
    isFailure(unknown, '未知 action', C.UNSUPPORTED_CAPABILITY);
    eq(mock.sent.length, sentBefore, '未知 action 未被转发到后端（sent 长度不变）');
    isFailure(await core.request('fetch_ptt_text', {}), 'SnowLuma 专有 fetch_ptt_text 未声明能力', C.UNSUPPORTED_CAPABILITY);
    isFailure(await core.request('', {}), '空 action', C.INVALID_ARGUMENT);

    // —— 事件分发 ——
    const before = core.status().eventCount;
    mock.simulateGroupMessage({ group_id: 20001, user_id: 30001, message: [{ type: 'text', data: { text: '你好' } }] });
    eq(events.filter((e) => e.post_type === 'message').length, 1, '模拟群消息 → core 订阅者收到 1 条 message');
    eq(core.status().eventCount, before + 1, 'eventCount 递增');
    const msgEvt = events.filter((e) => e.post_type === 'message').at(-1);
    ok(msgEvt && msgEvt.group_id === 20001 && msgEvt.self_id === 10001 && typeof msgEvt.message_id === 'number', '事件含 group_id/self_id/message_id');

    // —— 发送 + 记录 ——
    const segments = [
      { type: 'reply', data: { id: '9001' } },
      { type: 'text', data: { text: '收到：' } },
      { type: 'at', data: { qq: '30001' } },
      { type: 'image', data: { file: 'https://example.invalid/a.png' } },
      { type: 'record', data: { file: 'https://example.invalid/a.amr' } }
    ];
    const sentGroup = await core.request('send_group_msg', { group_id: 20001, message: segments });
    ok(sentGroup.ok === true && typeof sentGroup.data.message_id === 'number', 'send_group_msg 成功并返回数字 message_id', sentGroup);
    const rec = mock.getSent('send_group_msg').at(-1);
    ok(rec && rec.params && rec.params.group_id === 20001, 'sent 记录含 group_id=20001');
    ok(rec && Array.isArray(rec.message) && rec.message.length === 5, 'sent 记录保留 5 个消息段', rec && rec.message);
    eq(rec.message[0].type, 'reply', '段[0]=reply');
    eq(rec.message[0].data.id, '9001', 'reply id 保留');
    eq(rec.message[1].data.text, '收到：', '段[1]=text');
    eq(rec.message[2].data.qq, '30001', '段[2]=at qq');
    eq(rec.message[3].data.file, 'https://example.invalid/a.png', '段[3]=image file');
    eq(rec.message[4].data.file, 'https://example.invalid/a.amr', '段[4]=record file');
    eq(rec.message_id, sentGroup.data.message_id, 'sent 记录 message_id 与返回值一致');

    const fetched = await core.request('get_msg', { message_id: sentGroup.data.message_id });
    ok(fetched.ok === true && fetched.data && Array.isArray(fetched.data.message) && fetched.data.message.length === 5, 'get_msg 回读 5 段', fetched);
    isFailure(await core.request('get_msg', { message_id: 99999999 }), 'get_msg 不存在的 message_id', C.REQUEST_FAILED);

    const sentPrivate = await core.request('send_private_msg', { user_id: 30001, message: '私聊测试' });
    ok(sentPrivate.ok === true && typeof sentPrivate.data.message_id === 'number', 'send_private_msg 字符串消息成功', sentPrivate);
    const privRec = mock.getSent('send_private_msg').at(-1);
    ok(privRec && privRec.message[0] && privRec.message[0].type === 'text' && privRec.message[0].data.text === '私聊测试', '字符串被规范为 [{type:"text",...}]');

    // —— on / off / once / 取消函数 / 监听器异常隔离 ——
    const unsub = core.on('event', () => {});
    ok(typeof unsub === 'function', 'on() 返回取消函数');
    unsub();
    const removed = core.off('event', () => {});
    ok(removed === false, 'off() 未注册的 handler 返回 false');
    let onceCount = 0;
    const onceHandler = () => { onceCount += 1; };
    core.once('event', onceHandler);
    mock.simulateGroupMessage({ message: 'once-1' });
    mock.simulateGroupMessage({ message: 'once-2' });
    eq(onceCount, 1, 'once() 只触发一次');
    ok(core.off('event', onceHandler) === false, 'once 触发后已自动移除（off 返回 false）');
    let thrown = 0;
    const badHandler = () => { thrown += 1; throw new Error('订阅者炸了'); };
    core.on('event', badHandler);
    mock.simulateGroupMessage({ message: 'listener-error' });
    eq(thrown, 1, '抛错订阅者被调用一次');
    ok(core.off('event', badHandler) === true, 'off() 已注册 handler 返回 true');
    ok(core.__listenerErrors >= 1, '订阅者异常被隔离并发出 listener_error');

    // —— restart / 重复 start / stop ——
    const restarted = await core.restart();
    ok(restarted.ok === true && restarted.data && restarted.data.running === true, 'restart() 成功运行', restarted);
    const again = await core.start();
    ok(again.ok === true && again.alreadyStarted === true, '已运行时再次 start() → alreadyStarted=true', again);
    const stopped = await core.stop();
    ok(stopped.ok === true && core.status().running === false && core.status().connected === false, 'stop() 后 running/connected=false');
    isFailure(await core.request('get_login_info', {}), 'stop 后 request', C.NOT_STARTED);
  } finally {
    try { await core.stop(); } catch { /* ignore */ }
    try { core.destroy?.(); } catch { /* ignore */ }
  }
}

/* -------------------------------- 2. transport ------------------------------- */

async function testTransport() {
  section('2. transport：本地假 OneBot HTTP（成功 / 超时 / 连接失败 / 鉴权失败 / abort / 非 JSON）');
  const seen = [];
  const backend = await startHttpServer(async (req, res) => {
    const body = await readBody(req);
    seen.push({ method: req.method, url: req.url, headers: req.headers, body });
    let payload = { status: 'ok', retcode: 0, data: { echoed: true } };
    let status = 200;
    let contentType = 'application/json';
    if (req.url === '/get_login_info') {
      if (req.headers.authorization !== 'Bearer secret-token') {
        status = 401;
        payload = { status: 'failed', retcode: 1401, wording: 'bad token', data: null };
      } else {
        payload = { status: 'ok', retcode: 0, data: { user_id: 10001, nickname: 'TransportBot' } };
      }
    } else if (req.url === '/get_group_list') {
      payload = { status: 'failed', retcode: 1404, wording: 'no such action', data: null };
    } else if (req.url === '/get_friend_list') {
      payload = { status: 'failed', retcode: 1401, wording: 'token invalid', data: null };
    } else if (req.url === '/slow_action') {
      await sleep(600);
      payload = { status: 'ok', retcode: 0, data: { slow: true } };
    } else if (req.url === '/html_action') {
      payload = '<html>not onebot</html>';
      contentType = 'text/html';
    } else if (req.url === '/get_status') {
      payload = { status: 'ok', retcode: 0, data: { online: true, good: true } };
    }
    if (res.writableEnded || res.destroyed) return;
    res.writeHead(status, { 'content-type': contentType });
    res.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
  });

  try {
    // 成功
    const r1 = await oneBotRequest({ httpUrl: backend.url, accessToken: 'secret-token', action: 'get_login_info', params: {} });
    ok(r1.ok === true, 'oneBotRequest get_login_info 成功', r1);
    ok(r1.ok === true && r1.data && r1.data.user_id === 10001 && r1.data.nickname === 'TransportBot', '成功 data 解析正确');
    const first = seen[0] || {};
    eq(first.method, 'POST', '请求方法 POST');
    eq(first.url, '/get_login_info', '请求路径 /get_login_info');
    eq(first.headers && first.headers.authorization, 'Bearer secret-token', 'Authorization: Bearer <token> 头正确');
    ok(/application\/json/.test((first.headers && first.headers['content-type']) || ''), 'content-type 为 JSON');
    eq(first.body, '{}', 'body 为空 params 的 JSON');

    // 失败 → 结构化
    isFailure(await oneBotRequest({ httpUrl: backend.url, accessToken: 'secret-token', action: 'get_group_list', params: {} }), 'OneBot failed retcode=1404', C.UNSUPPORTED_CAPABILITY);
    isFailure(await oneBotRequest({ httpUrl: backend.url, accessToken: 'secret-token', action: 'get_friend_list', params: {} }), 'OneBot failed retcode=1401', C.AUTH_FAILED);
    isFailure(await oneBotRequest({ httpUrl: backend.url, accessToken: 'wrong-token', action: 'get_login_info', params: {} }), 'HTTP 401 错误 token', C.AUTH_FAILED);
    isFailure(await oneBotRequest({ httpUrl: backend.url, accessToken: 'secret-token', action: 'html_action', params: {} }), 'HTTP 200 非 JSON 响应', C.INVALID_RESPONSE);

    // 超时
    const t0 = Date.now();
    const timedOut = await oneBotRequest({ httpUrl: backend.url, accessToken: 'secret-token', action: 'slow_action', params: {}, timeoutMs: 80 });
    const elapsed = Date.now() - t0;
    isFailure(timedOut, '慢接口 + timeoutMs=80', C.TIMEOUT);
    ok(elapsed < 1000, `超时及时返回（${elapsed}ms < 1000ms）`);

    // AbortSignal
    const ac = new AbortController();
    const abortTimer = setTimeout(() => ac.abort(), 30);
    const t1 = Date.now();
    const aborted = await oneBotRequest({ httpUrl: backend.url, accessToken: 'secret-token', action: 'slow_action', params: {}, timeoutMs: 3000, signal: ac.signal });
    clearTimeout(abortTimer);
    isFailure(aborted, 'AbortSignal 中途取消', C.ABORTED);
    ok(Date.now() - t1 < 1000, `abort 及时返回（${Date.now() - t1}ms < 1000ms）`);

    // 连接失败（先拿一个空闲端口再关掉）
    const temp = await startHttpServer((_req, res) => { res.writeHead(200); res.end('{}'); });
    const deadPort = temp.port;
    await temp.close();
    const rClosed = await oneBotRequest({ httpUrl: `http://127.0.0.1:${deadPort}`, action: 'get_login_info', params: {}, timeoutMs: 1500 });
    isFailure(rClosed, '端口无人监听（连接失败）', C.BACKEND_DISCONNECTED);

    // 配置解析
    const explicit = getOneBotConfig({ httpUrl: '127.0.0.1:3000/', accessToken: 'abc' });
    ok(explicit.ok === true && explicit.source === 'explicit', 'getOneBotConfig 显式配置 → source=explicit', explicit);
    eq(explicit.httpUrl, 'http://127.0.0.1:3000', '显式配置补全 http:// 并去掉尾斜杠');
    eq(explicit.httpToken, 'abc', '显式 httpToken=accessToken');
    eq(explicit.wsToken, 'abc', '显式 wsToken=accessToken');
    eq(explicit.wsUrl, null, '未传 wsUrl 时为 null');
    isFailure(getOneBotConfig({ httpUrl: 'not a url' }), '非法 httpUrl', C.INVALID_ARGUMENT);
    isFailure(getOneBotConfig({}), '空配置', C.INVALID_ARGUMENT);

    // 绑定 requester
    const requester = createOneBotRequester({ httpUrl: backend.url, accessToken: 'secret-token' });
    const rStatus = await requester.request('get_status', {});
    ok(rStatus.ok === true && rStatus.data && rStatus.data.online === true, 'createOneBotRequester().request(get_status) 成功', rStatus);
    const rReqUnknown = await requester.request('get_group_list', {});
    ok(rReqUnknown.ok === false && rReqUnknown.code === C.UNSUPPORTED_CAPABILITY, 'requester 透传结构化失败');
    const badRequester = createOneBotRequester({ httpUrl: 'bad url' });
    isFailure(await badRequester.request('get_status', {}), 'requester 配置非法时返回结构化失败', C.INVALID_ARGUMENT);
  } finally {
    await backend.close();
  }
}

/* -------------------------------- 3. discovery ------------------------------- */

async function makeDiscoveryFixture(baseTmp, token) {
  const home = path.join(baseTmp, token === 'http-secret' ? 'SnowLuma' : 'SnowLumaBadToken');
  const fake = await startHttpServer(async (req, res) => {
    await readBody(req);
    if (req.method === 'POST' && req.url === '/get_login_info') {
      if (req.headers.authorization === 'Bearer http-secret') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', retcode: 0, data: { user_id: 12345, nickname: 'ProbeBot' } }));
      } else {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ status: 'failed', retcode: 1401, wording: 'bad token', data: null }));
      }
    } else {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'failed', retcode: 1404, wording: 'not found', data: null }));
    }
  });
  fs.mkdirSync(path.join(home, 'config'), { recursive: true });
  const configFile = path.join(home, 'config', 'onebot_12345.json');
  fs.writeFileSync(configFile, JSON.stringify({
    networks: {
      httpServers: [{ host: '127.0.0.1', port: fake.port, path: '/', accessToken: token, enable: true }],
      wsServers: [{ host: '127.0.0.1', port: fake.port, path: '/ws', accessToken: 'ws-secret', enable: true }]
    }
  }, null, 2), 'utf8');
  return { home, configFile, fake };
}

async function testDiscovery(baseTmp) {
  section('3. discovery：onebot_<uin>.json 解析 + 探活（临时 fixture，不碰 D:\\SnowLuma）');
  const { home, configFile, fake } = await makeDiscoveryFixture(baseTmp, 'http-secret');
  try {
    const list = readOneBotConfigs(home);
    eq(list.length, 1, 'readOneBotConfigs(home) 找到 1 个配置');
    const entry = list[0] || {};
    eq(entry.uin, '12345', 'uin 从文件名解析为 "12345"');
    eq(entry.file && path.resolve(entry.file), path.resolve(configFile), 'file 指向 fixture 配置');
    eq(entry.http && entry.http.url, `http://127.0.0.1:${fake.port}`, 'http.url 来自 networks.httpServers[0]');
    eq(entry.http && entry.http.token, 'http-secret', 'http.token 来自 httpServers[0].accessToken');
    eq(entry.ws && entry.ws.url, `ws://127.0.0.1:${fake.port}/ws`, 'ws.url 来自 networks.wsServers[0]');
    eq(entry.ws && entry.ws.token, 'ws-secret', 'ws.token 与 http token 独立');
    ok(entry.http && entry.http.token !== (entry.ws && entry.ws.token), 'HTTP/WS token 不混用');

    const cfg = getOneBotConfig({ homeDir: home, uin: '12345' });
    ok(cfg.ok === true && cfg.source === 'config', 'getOneBotConfig({homeDir,uin}) → source=config', cfg);
    eq(cfg.httpUrl, `http://127.0.0.1:${fake.port}`, 'getOneBotConfig httpUrl');
    eq(cfg.wsUrl, `ws://127.0.0.1:${fake.port}/ws`, 'getOneBotConfig wsUrl');
    eq(cfg.httpToken, 'http-secret', 'getOneBotConfig httpToken');
    eq(cfg.wsToken, 'ws-secret', 'getOneBotConfig wsToken');
    ok(typeof cfg.file === 'string' && cfg.file.endsWith('onebot_12345.json'), 'getOneBotConfig file 指向 onebot_12345.json');
    eq(cfg.accessToken, 'http-secret', 'getOneBotConfig accessToken 与 httpToken 一致（向后兼容）');
    isFailure(getOneBotConfig({ homeDir: home, uin: '99999' }), '不存在的 uin', C.BACKEND_NOT_FOUND);

    // 探活发现
    const d = await discoverExternalBackends({ homeDir: home, probe: true, timeoutMs: 1500 });
    ok(d.ok === true && d.installed === true, 'discoverExternalBackends probe=true → ok installed', d.ok ? { installed: d.installed, candidates: d.candidates } : d);
    const cand = (d.candidates || [])[0] || {};
    eq(cand.uin, '12345', 'candidate.uin');
    eq(cand.httpUrl, `http://127.0.0.1:${fake.port}`, 'candidate.httpUrl');
    eq(cand.wsUrl, `ws://127.0.0.1:${fake.port}/ws`, 'candidate.wsUrl');
    eq(cand.hasHttpToken, true, 'candidate.hasHttpToken=true');
    eq(cand.hasWsToken, true, 'candidate.hasWsToken=true');
    eq(cand.reachable, true, '探活 get_login_info 成功 → reachable=true');
    eq(cand.selfId, '12345', 'probe 得到 selfId="12345"');
    eq(cand.nickname, 'ProbeBot', 'probe 得到 nickname="ProbeBot"');
    ok(Array.isArray(d.reachable) && d.reachable.length === 1, 'discover.reachable 长度 1');
    ok(d.selected && d.selected.uin === '12345', 'discover.selected 命中 uin=12345');
    const dText = JSON.stringify(d);
    ok(!dText.includes('http-secret') && !dText.includes('ws-secret'), 'discover 结果不含任何 token 明文');

    // probe=false：不触达网络
    const dOff = await discoverExternalBackends({ homeDir: home, probe: false });
    ok(dOff.ok === true && dOff.candidates && dOff.candidates[0] && dOff.candidates[0].reachable === null, 'probe=false 时 reachable=null（不探测）');
    eq(dOff.reachable && dOff.reachable.length, 0, 'probe=false 时 reachable 为空数组');

    // 未安装
    const missing = await discoverExternalBackends({ homeDir: path.join(baseTmp, 'missing') });
    isFailure(missing, '未安装（目录不存在）', C.BACKEND_NOT_FOUND);
    eq(missing.installed, false, '未安装时 installed=false');
    ok(Array.isArray(missing.candidates) && missing.candidates.length === 0, '未安装时 candidates=[]');

    // 实例静态 discover（不暴露 connections）
    const staticD = await ExternalOneBotBackend.discover({ homeDir: home, probe: true, timeoutMs: 1500 });
    ok(staticD.ok === true && staticD.selected && staticD.selected.uin === '12345', 'ExternalOneBotBackend.discover() 静态发现成功', staticD.ok ? undefined : staticD);
    ok(!('connections' in staticD), 'discover() 结果不含 connections（token 不泄漏）');
    const inst = new ExternalOneBotBackend({ homeDir: home });
    const instD = await inst.discover({ probe: true });
    ok(instD.ok === true && !('connections' in instD), 'instance.discover() 成功且不含 connections', instD.ok ? undefined : instD);
  } finally {
    await fake.close();
  }

  // 错误 token 的 fixture：探活失败但不崩，probeError 非空
  const bad = await makeDiscoveryFixture(baseTmp, 'wrong-secret');
  try {
    const dBad = await discoverExternalBackends({ homeDir: bad.home, probe: true, timeoutMs: 1500 });
    ok(dBad.ok === true && dBad.candidates && dBad.candidates.length === 1, '错误 token fixture 仍能被解析（installed）');
    const cBad = (dBad.candidates || [])[0] || {};
    eq(cBad.reachable, false, '错误 token → reachable=false');
    ok(nonEmpty(cBad.probeError), `错误 token → probeError 非空（${cBad.probeError}）`);
    eq(cBad.probeError, C.AUTH_FAILED, '错误 token → probeError=AUTH_FAILED');
    eq(dBad.reachable && dBad.reachable.length, 0, '错误 token → reachable 列表为空');
    ok(!JSON.stringify(dBad).includes('wrong-secret'), '错误 token fixture 结果也不泄漏 token');

    // ExternalOneBotBackend.start()：配置错误 token → AUTH_FAILED（不假成功、不泄漏 token）
    const badBackend = new ExternalOneBotBackend({ homeDir: bad.home, uin: '12345', timeoutMs: 800 });
    const badStart = await badBackend.start();
    isFailure(badStart, 'external.start() 配置 token 错误', C.AUTH_FAILED);
    ok(!JSON.stringify(badStart).includes('wrong-secret') && !JSON.stringify(badBackend.getState()).includes('wrong-secret'), 'start 失败结果/state 不含 token 明文');
  } finally {
    await bad.fake.close();
  }

  // 已安装但后端没运行（配置指向无人监听的端口）→ BACKEND_DISCONNECTED，而不是 NOT_FOUND
  const idleHome = path.join(baseTmp, 'SnowLumaIdle');
  fs.mkdirSync(path.join(idleHome, 'config'), { recursive: true });
  const deadPort = await new Promise((resolve) => {
    const probe = http.createServer();
    probe.listen(0, '127.0.0.1', () => { const p = probe.address().port; probe.close(() => resolve(p)); });
  });
  fs.writeFileSync(path.join(idleHome, 'config', 'onebot_12345.json'), JSON.stringify({
    networks: {
      httpServers: [{ host: '127.0.0.1', port: deadPort, path: '/', accessToken: 'idle-secret' }],
      wsServers: [{ host: '127.0.0.1', port: deadPort, path: '/ws', accessToken: 'idle-secret' }]
    }
  }), 'utf8');
  const idle = new ExternalOneBotBackend({ homeDir: idleHome, uin: '12345', timeoutMs: 800 });
  const idleStart = await idle.start();
  isFailure(idleStart, '已安装但后端未运行（allowLaunch 默认 false）', C.BACKEND_DISCONNECTED);
  ok(!JSON.stringify(idleStart).includes('idle-secret'), '未运行失败结果不含 token 明文');
  const idleCore = new QqRuntimeCore({ backend: new ExternalOneBotBackend({ homeDir: idleHome, uin: '12345', timeoutMs: 800 }) });
  const idleCoreStart = await idleCore.start();
  isFailure(idleCoreStart, 'core.start() 后端未运行', C.BACKEND_DISCONNECTED);
  eq(idleCore.status().lastError && idleCore.status().lastError.code, C.BACKEND_DISCONNECTED, 'core.status().lastError 记录原因');
  ok(nonEmpty(idleCore.status().downReason), 'core.status().downReason 非空（界面可显示）');
  isFailure(await idleCore.request('get_login_info', {}), '启动失败后 request', C.NOT_STARTED);

  // 未安装 → start() 返回 BACKEND_NOT_FOUND
  const nothing = new ExternalOneBotBackend({ homeDir: path.join(baseTmp, 'NotInstalled'), timeoutMs: 800 });
  isFailure(await nothing.start(), 'external.start() 未安装', C.BACKEND_NOT_FOUND);
}

/* --------------------------------- 4. starter -------------------------------- */

async function testStarter(baseTmp) {
  section('4. starter：默认拒绝拉起；allowLaunch=true 只走已安装的重启器（注入 spawnImpl，不真起进程）');
  const missingHome = path.join(baseTmp, 'missing');

  isFailure(planStart({ allowLaunch: false }), 'planStart({allowLaunch:false})', C.LAUNCH_NOT_ALLOWED);
  isFailure(planStart({}), 'planStart({}) 默认拒绝', C.LAUNCH_NOT_ALLOWED);
  isFailure(await startInstalledBackend({ homeDir: missingHome, allowLaunch: false }), 'startInstalledBackend allowLaunch=false', C.LAUNCH_NOT_ALLOWED);

  const launcherHome = path.join(baseTmp, 'LauncherHome');
  const appDir = path.join(launcherHome, 'app');
  fs.mkdirSync(appDir, { recursive: true });
  const batPath = path.join(appDir, 'launcher.bat');
  fs.writeFileSync(batPath, '@echo off\r\nrem test fixture only, never executed\r\n', 'utf8');

  const resolved = resolveSnowLumaLauncher({ homeDir: launcherHome });
  ok(resolved.ok === true, 'resolveSnowLumaLauncher 找到 app/launcher.bat', resolved);
  eq(resolved.kind, 'bat', 'launcher kind=bat');
  eq(path.resolve(resolved.launcherPath || ''), path.resolve(batPath), 'launcherPath 指向 app/launcher.bat');
  ok(/cmd(\.exe)?$/i.test(String(resolved.command || '')), 'bat 通过 cmd 执行（不直接 spawn .bat）', resolved.command);
  ok(Array.isArray(resolved.args) && resolved.args.includes(`"${batPath}"`), 'args 含带引号的启动器路径', resolved.args);
  eq(path.resolve(resolved.cwd || ''), path.resolve(appDir), 'cwd 为启动器所在目录');

  isFailure(resolveSnowLumaLauncher({ homeDir: missingHome }), '未安装目录 resolveSnowLumaLauncher', C.BACKEND_NOT_FOUND);
  isFailure(resolveSnowLumaLauncher({ launcherPath: path.join(baseTmp, 'nope', 'launcher.bat') }), '显式不存在的 launcherPath', C.BACKEND_NOT_FOUND);
  isFailure(planStart({ allowLaunch: true, homeDir: missingHome }), 'allowLaunch=true 但未安装', C.BACKEND_NOT_FOUND);

  // 注：allowLaunch=true 的 plan 只能基于已安装目录；下面的 spawnImpl 永远不会真正执行
  let captured = null;
  let killed = false;
  const fakeSpawn = (command, args, opts) => {
    captured = { command, args, opts };
    const child = new EventEmitter();
    child.pid = 424242;
    child.unref = () => {};
    child.kill = () => { killed = true; return true; };
    return child;
  };
  const launched = await startInstalledBackend({ homeDir: launcherHome, allowLaunch: true, spawnImpl: fakeSpawn });
  ok(launched.ok === true, 'startInstalledBackend(allowLaunch=true, spawnImpl=fake) 成功', launched);
  eq(launched.managed, true, 'managed=true');
  eq(launched.pid, 424242, 'pid 透传自 child');
  eq(path.resolve(launched.launcherPath || ''), path.resolve(batPath), '启动的是 fixture 的 launcher.bat，而非下载物');
  ok(captured && captured.command === launched.command, 'spawnImpl 收到的 command 与计划一致');
  ok(captured && captured.args.includes(`"${batPath}"`), 'spawnImpl 收到的 args 含 launcher 路径');
  ok(captured && captured.opts && path.resolve(captured.opts.cwd || '') === path.resolve(appDir), 'spawnImpl 的 cwd=app 目录');
  eq(captured && captured.opts && captured.opts.windowsHide, true, 'windowsHide=true');
  eq(killed, false, '未 stop 前未 kill');
  const stopped = stopInstalledBackend(launched);
  ok(stopped.ok === true && killed === true, 'stopInstalledBackend 只终止自己拉起的句柄（kill 被调用）', stopped);
  isFailure(stopInstalledBackend(null), 'stopInstalledBackend(null)', C.INVALID_ARGUMENT);
}

/* --------------------------------- 5. server --------------------------------- */

async function testServer() {
  section('5. server.js：本地 OneBot v11 壳（HTTP action / health / 鉴权 / WS / 端口回退）');
  const mock = new MockOneBotBackend({ nickname: '壳测试机器人' });
  const runtime = new QqRuntimeCore({ backend: mock });
  await runtime.start();

  // 参数校验
  isFailure(await createQqRuntimeServer({ runtime: null, port: 0 }), 'createQqRuntimeServer 缺 runtime', C.INVALID_ARGUMENT);
  isFailure(await createQqRuntimeServer({ runtime, port: 0, host: '0.0.0.0' }), 'createQqRuntimeServer 非回环 host', C.INVALID_ARGUMENT);
  isFailure(await createQqRuntimeServer({ runtime, port: -1 }), 'createQqRuntimeServer 非法 port', C.INVALID_ARGUMENT);

  const server = await createQqRuntimeServer({ runtime, port: 0, token: 'shell-test-token' });
  ok(server.ok === true, 'createQqRuntimeServer({port:0}) 成功', server.ok ? { port: server.port } : server);
  if (!server.ok) { await runtime.stop(); return; }
  ok(server.port > 0, `实际端口已分配（${server.port}）`);
  eq(server.token, 'shell-test-token', '显式 token 原样保留');
  eq(server.tokenGenerated, false, 'tokenGenerated=false');
  eq(server.fallbackPort, false, 'port=0 不算端口回退');
  eq(server.httpUrl, `http://127.0.0.1:${server.port}`, 'httpUrl 指向实际端口');
  eq(server.wsUrl, `ws://127.0.0.1:${server.port}/ws`, 'wsUrl 指向 /ws');
  eq(server.host, '127.0.0.1', '默认只监听回环 127.0.0.1');

  let wsConn = null;
  let fallbackServer = null;
  try {
    // —— /health 免鉴权且不含 token ——
    const health = await httpCall(`${server.httpUrl}/health`);
    eq(health.status, 200, 'GET /health → 200（免鉴权）');
    ok(health.json && health.json.ok === true && health.json.service === 'surfcore-qq-runtime', '/health 返回 service=surfcore-qq-runtime', health.json);
    ok(health.json && health.json.healthy === true && health.json.connected === true && health.json.loggedIn === true, '/health 反映 connected/loggedIn/healthy');
    ok(!health.text.includes('shell-test-token'), '/health 响应不含 token 明文');

    // —— /api/qq-runtime/status 鉴权 ——
    const unauth = await httpCall(`${server.httpUrl}/api/qq-runtime/status`);
    eq(unauth.status, 401, 'GET /api/qq-runtime/status 无 token → 401');
    eq(unauth.json && unauth.json.code, C.AUTH_FAILED, '401 响应 code=QQ_RUNTIME_AUTH_FAILED');
    eq(unauth.json && unauth.json.retcode, 1401, '401 响应 retcode=1401');
    eq(unauth.json && unauth.json.status, 'failed', '401 响应 status=failed');
    ok(unauth.json && nonEmpty(unauth.json.error) && nonEmpty(unauth.json.hint), '401 响应 error/hint 非空');
    const wrong = await httpCall(`${server.httpUrl}/api/qq-runtime/status`, { token: 'wrong-token' });
    eq(wrong.status, 401, 'GET /api/qq-runtime/status 错误 Bearer token → 401');

    const status = await httpCall(`${server.httpUrl}/api/qq-runtime/status`, { token: 'shell-test-token' });
    eq(status.status, 200, 'GET /api/qq-runtime/status 正确 Bearer token → 200');
    ok(status.json && status.json.ok === true && status.json.running === true && status.json.kind === 'mock', 'status 返回运行态与 kind', status.json && status.json.ok ? undefined : status.json);
    ok(status.json && status.json.selfId === '10001', 'status 返回 selfId="10001"');
    ok(status.json && Array.isArray(status.json.capabilities) && status.json.capabilities.includes('get_group_list'), 'status 返回能力表');
    ok(!status.text.includes('shell-test-token'), 'status 响应不含 token 明文');
    const viaQuery = await httpCall(`${server.httpUrl}/api/qq-runtime/status?access_token=shell-test-token`);
    eq(viaQuery.status, 200, '?access_token= 查询鉴权也接受');

    // —— HTTP action 各路径风格 ——
    const root = await httpCall(`${server.httpUrl}/`, { method: 'POST', token: 'shell-test-token', body: { action: 'get_login_info', params: {}, echo: 'root-1' } });
    eq(root.status, 200, 'POST / {action,params,echo} → 200');
    ok(root.json && root.json.status === 'ok' && root.json.retcode === 0, '/ action 返回 status=ok retcode=0', root.json);
    ok(root.json && root.json.data && root.json.data.user_id === 10001 && root.json.data.nickname === '壳测试机器人', '/ get_login_info 数据来自 mock');
    eq(root.json && root.json.echo, 'root-1', 'echo 原样回传（root-1）');

    const groupList = await httpCall(`${server.httpUrl}/get_group_list`, { method: 'POST', token: 'shell-test-token', body: '{}' });
    eq(groupList.status, 200, 'POST /get_group_list → 200');
    ok(groupList.json && groupList.json.status === 'ok' && groupList.json.retcode === 0 && groupList.json.data && groupList.json.data[0] && groupList.json.data[0].group_id === 20001, '/get_group_list 返回 mock 群 20001');
    eq(groupList.json && groupList.json.data && groupList.json.data.length, 1, '/get_group_list 长度 1');

    const sendGroup = await httpCall(`${server.httpUrl}/send_group_msg`, { method: 'POST', token: 'shell-test-token', body: { group_id: 20001, message: [{ type: 'text', data: { text: '来自壳' } }] } });
    eq(sendGroup.status, 200, 'POST /send_group_msg → 200');
    ok(sendGroup.json && sendGroup.json.status === 'ok' && sendGroup.json.retcode === 0 && typeof sendGroup.json.data.message_id === 'number', '/send_group_msg 返回数字 message_id', sendGroup.json);
    const sentRec = mock.getSent('send_group_msg').at(-1);
    ok(sentRec && sentRec.message && sentRec.message[0] && sentRec.message[0].data && sentRec.message[0].data.text === '来自壳', 'HTTP action 真实写入 mock 发送记录（"来自壳"）');

    const actStatus = await httpCall(`${server.httpUrl}/action/get_status`, { method: 'POST', token: 'shell-test-token', body: { echo: 'act-1' } });
    eq(actStatus.status, 200, 'POST /action/get_status → 200');
    ok(actStatus.json && actStatus.json.status === 'ok' && actStatus.json.data && actStatus.json.data.online === true && actStatus.json.data.good === true, '/action/get_status 返回 online/good');
    eq(actStatus.json && actStatus.json.echo, 'act-1', '/action/:action 回传 echo');

    const friends = await httpCall(`${server.httpUrl}/action/get_friend_list?access_token=shell-test-token`);
    eq(friends.status, 200, 'GET /action/get_friend_list?access_token= → 200');
    ok(friends.json && friends.json.status === 'ok' && friends.json.data && friends.json.data[0] && friends.json.data[0].user_id === 30001, 'GET action 返回 mock 好友 30001', friends.json);
    ok(friends.json && friends.json.data && !('access_token' in friends.json.data[0]), 'query 的 access_token 不会被当作 params 传入后端');

    // —— 失败映射 ——
    const unknown = await httpCall(`${server.httpUrl}/definitely_unknown`, { method: 'POST', token: 'shell-test-token', body: {} });
    eq(unknown.status, 200, '未知 action → HTTP 200（OneBot failed 约定）');
    ok(unknown.json && unknown.json.status === 'failed', '未知 action → status=failed');
    eq(unknown.json && unknown.json.retcode, 1404, '未知 action → retcode=1404');
    eq(unknown.json && unknown.json.code, C.UNSUPPORTED_CAPABILITY, '未知 action → code=QQ_RUNTIME_UNSUPPORTED_CAPABILITY');
    ok(unknown.json && nonEmpty(unknown.json.error) && nonEmpty(unknown.json.hint), '未知 action → error/hint 非空');

    const badJson = await httpCall(`${server.httpUrl}/get_login_info`, { method: 'POST', token: 'shell-test-token', body: '{bad json', headers: { 'content-type': 'application/json' } });
    eq(badJson.status, 400, '非法 JSON body → HTTP 400');
    eq(badJson.json && badJson.json.status, 'failed', '非法 JSON → status=failed');
    eq(badJson.json && badJson.json.retcode, 1400, '非法 JSON → retcode=1400');
    eq(badJson.json && badJson.json.code, C.INVALID_ARGUMENT, '非法 JSON → code=QQ_RUNTIME_INVALID_ARGUMENT');

    const missingAction = await httpCall(`${server.httpUrl}/`, { method: 'POST', token: 'shell-test-token', body: { params: {} } });
    eq(missingAction.json && missingAction.json.status, 'failed', 'POST / 缺 action → status=failed');
    eq(missingAction.json && missingAction.json.code, C.INVALID_ARGUMENT, 'POST / 缺 action → INVALID_ARGUMENT');

    const notFound = await httpCall(`${server.httpUrl}/a/b/c`, { method: 'POST', token: 'shell-test-token', body: {} });
    eq(notFound.status, 404, '未知路由 POST /a/b/c → 404');
    eq(notFound.json && notFound.json.status, 'failed', '未知路由 → status=failed');

    // —— 端口占用自动找空闲端口 ——
    fallbackServer = await createQqRuntimeServer({ runtime, port: server.port, token: 'second-token' });
    ok(fallbackServer.ok === true && fallbackServer.port !== server.port && fallbackServer.port > 0, '端口被占用时自动换空闲端口', fallbackServer.ok ? { port: fallbackServer.port } : fallbackServer);
    eq(fallbackServer.ok === true && fallbackServer.fallbackPort, true, 'fallbackPort=true');
    eq(fallbackServer.ok === true && fallbackServer.requestedPort, server.port, 'requestedPort 保留原请求端口');
    const health2 = await httpCall(`http://127.0.0.1:${fallbackServer.port}/health`);
    eq(health2.status, 200, '回退端口上的 /health 可用');
    await fallbackServer.close();
    fallbackServer = null;

    // —— WebSocket 事件推送 + action ——
    const { ws, messages } = await openWs(`${server.wsUrl}?access_token=shell-test-token`);
    wsConn = ws;
    ok(await waitFor(() => messages.some((m) => m.post_type === 'meta_event' && m.meta_event_type === 'lifecycle' && m.sub_type === 'connect'), 2000), 'WS 连接后收到 lifecycle connect（壳生成）');
    const connectMsg = messages.find((m) => m.post_type === 'meta_event' && m.meta_event_type === 'lifecycle');
    ok(connectMsg && connectMsg.self_id === 10001, 'lifecycle.self_id=10001', connectMsg);

    mock.simulateGroupMessage({ group_id: 20001, user_id: 30001, message: 'WS 推送测试' });
    ok(await waitFor(() => messages.some((m) => m.post_type === 'message' && m.group_id === 20001 && m.self_id === 10001 && m.message && m.message[0] && m.message[0].data && m.message[0].data.text === 'WS 推送测试'), 2000), 'mock.simulateGroupMessage → WS 推送 message 事件（文本 "WS 推送测试"）');
    ok(await waitFor(() => messages.some((m) => m.post_type === 'notice' || m.post_type === 'request' || m.post_type === 'meta_event'), 500), 'WS 推送多种 post_type 事件通道正常');

    ws.send(JSON.stringify({ action: 'get_status', params: {}, echo: 'ws-echo-1' }));
    ok(await waitFor(() => messages.some((m) => m.echo === 'ws-echo-1' && m.status === 'ok'), 2000), 'WS 发 action=get_status → 收到 status=ok echo=ws-echo-1');
    const wsOk = messages.find((m) => m.echo === 'ws-echo-1') || {};
    eq(wsOk.retcode, 0, 'WS action 成功 retcode=0');
    ok(wsOk.data && wsOk.data.online === true && wsOk.data.good === true, 'WS action 响应 data 正确', wsOk.data);

    ws.send(JSON.stringify({ action: 'nope_action', params: {}, echo: 'ws-echo-2' }));
    ok(await waitFor(() => messages.some((m) => m.echo === 'ws-echo-2' && m.status === 'failed'), 2000), 'WS 未知 action → 收到 failed echo=ws-echo-2');
    const wsFail = messages.find((m) => m.echo === 'ws-echo-2') || {};
    eq(wsFail.retcode, 1404, 'WS 未知 action retcode=1404');
    eq(wsFail.code, C.UNSUPPORTED_CAPABILITY, 'WS 未知 action code=UNSUPPORTED_CAPABILITY');
    ok(nonEmpty(wsFail.error) && nonEmpty(wsFail.hint), 'WS 未知 action error/hint 非空');

    const beforeInvalid = messages.length;
    ws.send('this is not json');
    ok(await waitFor(() => messages.slice(beforeInvalid).some((m) => m.status === 'failed' && m.code === C.INVALID_ARGUMENT), 2000), 'WS 非法 JSON → failed code=INVALID_ARGUMENT');
    const invalidMsg = messages.slice(beforeInvalid).find((m) => m.status === 'failed' && m.code === C.INVALID_ARGUMENT) || {};
    ok(nonEmpty(invalidMsg.error) && nonEmpty(invalidMsg.hint), 'WS 非法 JSON error/hint 非空');

    ws.close();
    ok(await waitFor(() => server.hub.clients.size === 0, 2000), '客户端 close 后 hub.clients 清空');
    wsConn = null;

    // —— WS 错误 token 不得升级成功 ——
    const badOpened = await new Promise((resolve) => {
      let opened = false;
      let done = false;
      let bad;
      try { bad = new WebSocket(`${server.wsUrl}?access_token=wrong-token`); } catch { resolve(false); return; }
      const finish = (v) => { if (done) return; done = true; clearTimeout(timer); try { bad.close(); } catch { /* ignore */ } resolve(v); };
      const timer = setTimeout(() => finish(opened), 1500);
      bad.addEventListener('open', () => { opened = true; finish(true); });
      bad.addEventListener('error', () => finish(false));
      bad.addEventListener('close', () => finish(opened));
    });
    eq(badOpened, false, 'WS 错误 token 不能建立连接（无 open）');
    eq(server.hub.clients.size, 0, '错误 token 的 WS 未加入 hub.clients');
  } finally {
    try { if (wsConn) wsConn.close(); } catch { /* ignore */ }
    try { if (fallbackServer && fallbackServer.ok) await fallbackServer.close(); } catch { /* ignore */ }
    await server.close();
    await runtime.stop();
  }
}

/* ------------------------------ 6. 端到端：external ------------------------------ */

async function testEndToEnd() {
  section('6. 端到端：ExternalOneBotBackend → 本地 OneBot 壳 → MockOneBotBackend（含 WS 断开自动重连）');
  const mockA = new MockOneBotBackend({ nickname: '壳后端' });
  const runtimeA = new QqRuntimeCore({ backend: mockA });
  ok((await runtimeA.start()).ok === true, 'runtimeA(mock) 启动');
  const shell = await createQqRuntimeServer({ runtime: runtimeA, port: 0, token: 'ext-token' });
  ok(shell.ok === true, '本地壳 shell 启动', shell.ok ? { port: shell.port } : shell);
  if (!shell.ok) { await runtimeA.stop(); return; }

  const external = new ExternalOneBotBackend({
    httpUrl: shell.httpUrl,
    wsUrl: shell.wsUrl,
    accessToken: 'ext-token',
    reconnectDelayMs: 300,
    maxReconnectDelayMs: 600,
    timeoutMs: 3000
  });
  const runtimeB = new QqRuntimeCore({ backend: external, timeoutMs: 3000 });
  const bEvents = [];
  const bStatus = [];
  runtimeB.on('event', (e) => bEvents.push(e));
  runtimeB.on('status', (s) => bStatus.push({ wsConnected: !!s.wsConnected, connected: !!s.connected }));

  let runtimeBStarted = false;
  try {
    const started = await runtimeB.start();
    runtimeBStarted = started.ok === true;
    if (!started.ok) console.error('    runtimeB.start() 失败：', JSON.stringify(started));
    ok(started.ok === true, 'runtimeB(external).start() 成功', started.ok ? undefined : started);
    ok(started.ok && started.data.connected === true, 'external.start → data.connected=true');
    ok(started.ok && started.data.wsConnected === true, 'external.start → data.wsConnected=true（已连上壳的 /ws）');
    ok(started.ok && started.data.loggedIn === true, 'external.start → data.loggedIn=true');
    ok(started.ok && String(started.data.selfId) === '10001', 'external.start → selfId 来自壳后的 mock（"10001"）');
    eq(started.data && started.data.nickname, '壳后端', 'external.start → nickname="壳后端"');
    ok(!JSON.stringify(started).includes('ext-token'), 'start 返回值不含 token 明文');

    const hB = await runtimeB.health();
    ok(hB.ok === true && hB.healthy === true && hB.code === null, 'runtimeB.health() healthy=true code=null', hB.ok ? undefined : hB);

    const loginB = await runtimeB.request('get_login_info');
    ok(loginB.ok === true && loginB.data && loginB.data.user_id === 10001, 'runtimeB.request(get_login_info) 经壳到达 mock', loginB);

    ok(await waitFor(() => bEvents.some((e) => e.post_type === 'meta_event' && e.meta_event_type === 'lifecycle' && e.sub_type === 'connect'), 2000), 'runtimeB 收到壳 WS 的 lifecycle connect 事件');

    mockA.simulateGroupMessage({ group_id: 20001, user_id: 30001, message: '端到端推送' });
    ok(await waitFor(() => bEvents.some((e) => e.post_type === 'message' && e.message && e.message[0] && e.message[0].data && e.message[0].data.text === '端到端推送'), 2000), 'mock 群消息 → shell WS → external → core 事件订阅者');

    // 三态契约：写操作永不自动探测，也不能用 allowUnknown 绕过能力声明。
    // send_group_msg 对 external 未声明 → 必须返回结构化拒绝，且壳后的 mock 不得收到该写动作。
    const sentBefore = mockA.getSent('send_group_msg').length;
    isFailure(await runtimeB.request('send_group_msg', { group_id: 20001, message: [{ type: 'text', data: { text: '经壳发送' } }] }, { allowUnknown: true, timeoutMs: 3000 }), 'external 未声明写动作（allowUnknown 也不能绕过）', C.UNSUPPORTED_CAPABILITY);
    eq(mockA.getSent('send_group_msg').length, sentBefore, '被拒绝的写动作不会经壳写入 mockA 发送记录');

    isFailure(await runtimeB.request('fetch_ptt_text', {}), 'external 未声明能力 → 不假成功', C.UNSUPPORTED_CAPABILITY);
    isFailure(await runtimeB.request('totally_unknown_action', {}), 'external 未知 action', C.UNSUPPORTED_CAPABILITY);

    // —— 断开 WS：自动重连并继续收事件 ——
    shell.hub.terminateAll();
    ok(await waitFor(() => runtimeB.status().wsConnected === false, 1500), '壳断开 WS 后 runtimeB.status().wsConnected 变为 false（诊断可见）');
    ok(await waitFor(() => runtimeB.status().wsConnected === true, 5000), 'external 自动重连 WS 成功（wsConnected 回到 true）');
    ok(await waitFor(() => bEvents.filter((e) => e.post_type === 'meta_event' && e.meta_event_type === 'lifecycle').length >= 2, 2000), '重连后再次收到 lifecycle connect 事件');

    mockA.simulateGroupMessage({ group_id: 20001, user_id: 30001, message: '重连后推送' });
    ok(await waitFor(() => bEvents.some((e) => e.post_type === 'message' && e.message && e.message[0] && e.message[0].data && e.message[0].data.text === '重连后推送'), 2000), '重连后 mock 群消息仍能推到 runtimeB 订阅者');

    const hAfter = await runtimeB.health();
    ok(hAfter.ok === true && hAfter.healthy === true, '重连后 runtimeB.health() 恢复 healthy', hAfter);
    const statusAfter = await runtimeB.request('get_status');
    ok(statusAfter.ok === true && statusAfter.data.online === true && statusAfter.data.good === true, '重连后 runtimeB.request(get_status) 正常');
    eq(runtimeB.status().lastError, null, '重连恢复后 lastError 被清理（null）');
  } finally {
    if (runtimeBStarted) {
      const stopB = await runtimeB.stop();
      ok(stopB.ok === true && runtimeB.status().running === false, 'runtimeB.stop() 成功且 running=false');
    }
    await shell.close();
    await runtimeA.stop();
  }
}

/* ---------------------------------- main ------------------------------------ */

async function main() {
  const baseTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-runtime-test-'));
  try {
    await testMockCore();
    await testTransport();
    await testDiscovery(baseTmp);
    await testStarter(baseTmp);
    await testServer();
    await testEndToEnd();
  } finally {
    try { fs.rmSync(baseTmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

main()
  .catch((err) => {
    failures.push(`未捕获异常：${err && err.stack ? err.stack : String(err)}`);
    console.error('\n未捕获异常：', err);
  })
  .finally(() => {
    console.log(`\n===== QQ runtime 自测结果：${passed} 通过 / ${failures.length} 失败 =====`);
    if (failures.length > 0) {
      console.log('失败项：');
      for (const f of failures) console.log(`  - ${f}`);
      process.exitCode = 1;
    } else {
      console.log('全部通过（离线，未触达真实 QQ / SnowLuma）。');
      process.exitCode = 0;
    }
    // 所有 server / WS / 定时器都已清理；留一个短兜底，避免残留句柄拖住退出。
    setTimeout(() => process.exit(process.exitCode || 0), 200).unref();
  });
