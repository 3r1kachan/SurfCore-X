#!/usr/bin/env node
/**
 * W1-10 QQ 运行时本地服务壳（src/qq-runtime/server.js）安全自测。
 *
 *   node scripts/test-qq-server-security.mjs
 *
 * 纯离线：只在 127.0.0.1 的临时端口起 server，用 fake runtime 代替真实 QQ 后端，
 * 不启动真实服务 / 真实 QQ，结束时必定 close。测试里的 token 全是假的字面量，
 * 不读取、不打印任何真实凭据。
 *
 * 覆盖：
 *   1. GET_READONLY_ACTIONS 只读白名单自检
 *   2. /health 最小化：只含白名单字段；健康/降级都不泄露账号、昵称、内部错误、token
 *   3. 无 token / 错误 token 行为（管理面 401、动作面 401、POST 写 401 且不触达 runtime）
 *   4. GET/HEAD 不接受写 action：405 + code/error/hint + Allow: POST，runtime.request 零调用
 *   5. GET 只读白名单仍可用（query 作 params，access_token/echo 被剔除）；POST 写正常放行
 *   6. 管理面/动作面 token 分离（adminToken）：管理面只认 admin token，动作面（HTTP + WS）只认动作 token
 */
import { createQqRuntimeServer, GET_READONLY_ACTIONS, isGetReadonlyAction, QQ_SERVER_CODES } from '../src/qq-runtime/server.js';
import { QQ_RUNTIME_CODES as C } from '../src/qq-runtime/adapter.js';

let passed = 0;
const failures = [];
let currentSection = '';

function section(title) {
  currentSection = title;
  console.log(`\n── ${title} ──`);
}

function ok(cond, name, detail) {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    let suffix = '';
    if (detail !== undefined) {
      let text;
      try { text = typeof detail === 'string' ? detail : JSON.stringify(detail); } catch { text = String(detail); }
      suffix = ` | 实际: ${String(text).slice(0, 400)}`;
    }
    failures.push(`${currentSection} / ${name}${suffix}`);
    console.log(`  ✗ ${name}${suffix}`);
  }
}

function eq(actual, expected, name) {
  ok(actual === expected, name, `expected=${JSON.stringify(expected)} actual=${JSON.stringify(actual)}`);
}

function nonEmpty(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isFailure(result, name, code) {
  ok(result && result.ok === false && result.code === code && nonEmpty(result.error) && nonEmpty(result.hint), name, result);
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitFor(fn, timeoutMs = 2000) {
  const start = Date.now();
  for (;;) {
    if (fn()) return true;
    if (Date.now() - start > timeoutMs) return false;
    await sleep(20);
  }
}

/** 发起一次 HTTP 请求，返回 {status, json, text, headers}。token 可放 Bearer / X-Access-Token 头。 */
async function httpCall(url, { method = 'GET', token, tokenHeader = 'authorization', body, headers = {} } = {}) {
  const h = { ...headers };
  if (token !== undefined) {
    if (tokenHeader === 'authorization') h.authorization = `Bearer ${token}`;
    else h[tokenHeader] = token;
  }
  let payload;
  if (body !== undefined) {
    if (!h['content-type']) h['content-type'] = 'application/json';
    payload = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch(url, { method, headers: h, body: payload });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* 非 JSON（HEAD / 204） */ }
  return { status: res.status, json, text, headers: res.headers };
}

/** 尝试建立 WS；成功 open 即 resolve opened:true，失败/超时 resolve opened:false。messages 持续收集。 */
function connectWs(url, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const messages = [];
    let ws;
    let settled = false;
    let timer;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ opened: false, ws, messages, ...result });
    };
    timer = setTimeout(() => finish({ opened: false, timedOut: true }), timeoutMs);
    try { ws = new WebSocket(url); } catch { finish({ opened: false }); return; }
    ws.addEventListener('message', (ev) => {
      try { messages.push(JSON.parse(String(ev.data))); } catch { /* ignore non-JSON */ }
    });
    ws.addEventListener('open', () => finish({ opened: true }));
    ws.addEventListener('error', () => finish({ opened: false }));
    ws.addEventListener('close', () => finish({ opened: false }));
  });
}

const SENSITIVE = Object.freeze({
  nickname: 'SENSITIVE-NICKNAME-ZZZ',
  selfId: 'SELF-ID-SENSITIVE-987654',
  lastError: 'SECRET-ERROR-DETAIL: internal stack at qq-runtime/private.js:42',
  downReason: 'SECRET-DOWN-REASON: upstream refused (internal detail)'
});

const HEALTH_KEYS = Object.freeze(['connected', 'healthy', 'loggedIn', 'ok', 'service', 'status', 'time']);

/** fake runtime：绝不碰真实 QQ/SnowLuma；calls 记录每次到达 runtime.request 的调用。 */
function createFakeRuntime() {
  const calls = [];
  let state = {
    running: true,
    connected: true,
    loggedIn: true,
    online: true,
    state: 'running',
    kind: 'mock',
    wsConnected: true,
    selfId: SENSITIVE.selfId,
    nickname: SENSITIVE.nickname,
    eventCount: 7,
    uptimeMs: 98765,
    lastError: SENSITIVE.lastError,
    downReason: SENSITIVE.downReason
  };
  return {
    calls,
    request: async (action, params) => {
      calls.push({ action, params: JSON.parse(JSON.stringify(params ?? {})) });
      if (action === 'get_login_info') return { ok: true, data: { user_id: 10086, nickname: '壳后账号' } };
      if (action === 'get_friend_list') return { ok: true, data: [{ user_id: 30001, remark: '示例好友' }] };
      if (action === 'get_status') return { ok: true, data: { online: true, good: true } };
      return { ok: true, data: { action, params: params ?? {} } };
    },
    status: () => ({ ...state }),
    patchStatus: (patch) => { state = { ...state, ...patch }; }
  };
}

/** 断言响应文本里不出现任何敏感哨兵（昵称/账号/内部错误/token）。 */
function assertNoSecrets(text, label, extraTokens = []) {
  const body = String(text ?? '');
  const needles = [SENSITIVE.nickname, SENSITIVE.selfId, 'SECRET-ERROR-DETAIL', 'SECRET-DOWN-REASON', ...extraTokens];
  for (const needle of needles) {
    ok(!body.includes(needle), `${label} 不泄露敏感串 ${needle}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 1~5：单 token 兼容模式（未传 adminToken）
// ─────────────────────────────────────────────────────────────────────────────
async function testLegacySingleToken() {
  section('1. GET 只读白名单自检');
  ok(Array.isArray(GET_READONLY_ACTIONS) && GET_READONLY_ACTIONS.length > 0, 'GET_READONLY_ACTIONS 非空');
  eq(new Set(GET_READONLY_ACTIONS).size, GET_READONLY_ACTIONS.length, 'GET_READONLY_ACTIONS 无重复');
  for (const a of ['get_login_info', 'get_friend_list', 'get_group_list', 'get_msg', 'get_status']) {
    ok(isGetReadonlyAction(a), `白名单含只读 action ${a}`);
  }
  for (const a of ['send_private_msg', 'send_group_msg', 'delete_msg', 'set_group_ban', 'send_like', 'upload_group_file', 'set_qq_profile', 'add_custom_face', 'send_qzone_msg', 'like_qzone', 'get_cookies', 'get_credentials', 'SEND_GROUP_MSG', '', null, undefined, 123]) {
    ok(!isGetReadonlyAction(a), `白名单拒绝非只读/非字符串 ${JSON.stringify(a)}`);
  }
  ok(GET_READONLY_ACTIONS.every((a) => isGetReadonlyAction(a)), '白名单每一项均被 isGetReadonlyAction 接受');

  section('2. /health 最小化（单 token 兼容模式）');
  const runtime = createFakeRuntime();
  const token = 'fake-legacy-action-token';
  const server = await createQqRuntimeServer({ runtime, port: 0, token });
  ok(server.ok === true, 'createQqRuntimeServer 启动临时 loopback 端口', server.ok ? undefined : server);
  if (!server.ok) return;
  try {
    eq(server.tokenSeparated, false, '未传 adminToken → tokenSeparated=false（单 token 兼容模式）');
    eq(server.adminToken, token, '单 token 模式 adminToken===token');
    eq(server.token, token, '返回的动作 token 即传入值');
    eq(server.tokenGenerated, false, '传入 token 时 tokenGenerated=false');
    ok(typeof server.httpUrl === 'string' && server.httpUrl.startsWith('http://127.0.0.1:'), '只监听回环地址（127.0.0.1 临时端口）');

    // 把 token 也塞进内部错误里：/health 即使降级也不能把它带出去
    runtime.patchStatus({ lastError: `SECRET-ERROR-DETAIL token=${token}`, downReason: 'SECRET-DOWN-REASON: upstream said no (internal detail)' });
    const h = await httpCall(`${server.httpUrl}/health`);
    eq(h.status, 200, 'GET /health 免鉴权 → 200');
    eq(h.headers.get('cache-control'), 'no-store', '/health 带 cache-control: no-store');
    ok(h.json && h.json.ok === true && h.json.service === 'surfcore-qq-runtime', '/health 保留 ok/service');
    ok(h.json && h.json.healthy === true && h.json.connected === true && h.json.loggedIn === true && h.json.status === 'ok', '健康时 healthy/connected/loggedIn=true、status=ok');
    eq(JSON.stringify(Object.keys(h.json || {}).sort()), JSON.stringify(HEALTH_KEYS), '/health 只返回最小字段白名单');
    ok(h.json && Object.values(h.json).every((v) => typeof v === 'string' || typeof v === 'boolean'), '/health 所有字段均为原始值（无嵌套对象/数组）');
    ok(h.json && typeof h.json.time === 'string' && !Number.isNaN(Date.parse(h.json.time)), '/health time 是合法 ISO 时间');
    assertNoSecrets(h.text, '/health', [token]);
    eq(h.json?.selfId, undefined, '/health 无 selfId 字段');
    eq(h.json?.nickname, undefined, '/health 无 nickname 字段');
    eq(h.json?.lastError, undefined, '/health 无 lastError 字段');
    eq(h.json?.downReason, undefined, '/health 无 downReason 字段');

    const hHead = await httpCall(`${server.httpUrl}/health`, { method: 'HEAD' });
    eq(hHead.status, 200, 'HEAD /health → 200');
    eq(hHead.text, '', 'HEAD /health 无响应体');

    runtime.patchStatus({ running: false, connected: false, loggedIn: false, state: 'stopped' });
    const hd = await httpCall(`${server.httpUrl}/health`);
    eq(hd.status, 200, '降级时 GET /health 仍 200（探活成功）');
    ok(hd.json && hd.json.ok === true && hd.json.healthy === false && hd.json.status === 'degraded' && hd.json.connected === false && hd.json.loggedIn === false, '降级时 healthy=false/status=degraded/connected=false/loggedIn=false');
    eq(JSON.stringify(Object.keys(hd.json || {}).sort()), JSON.stringify(HEALTH_KEYS), '降级 /health 仍只返回最小字段白名单');
    assertNoSecrets(hd.text, '降级 /health', [token]);
    runtime.patchStatus({ running: true, connected: true, loggedIn: true, state: 'running' });

    section('3. 无 token / 错误 token 行为（单 token 兼容模式）');
    const statusUrl = `${server.httpUrl}/api/qq-runtime/status`;
    const stNone = await httpCall(statusUrl);
    eq(stNone.status, 401, '管理面无 token → 401');
    eq(stNone.json?.code, C.AUTH_FAILED, '管理面无 token → code=QQ_RUNTIME_AUTH_FAILED');
    eq(stNone.json?.retcode, 1401, '管理面无 token → retcode=1401');
    ok(stNone.json?.status === 'failed' && nonEmpty(stNone.json?.error) && nonEmpty(stNone.json?.hint), '管理面 401 带 status=failed + error/hint');
    const wrongToken = 'fake-wrong-token-zzz';
    const stWrong = await httpCall(statusUrl, { token: wrongToken });
    eq(stWrong.status, 401, '管理面错误 token → 401');
    eq(stWrong.json?.code, C.AUTH_FAILED, '管理面错误 token → code=QQ_RUNTIME_AUTH_FAILED');
    ok(!stWrong.text.includes(wrongToken) && !stWrong.text.includes(token), '管理面 401 不回显任何 token');
    ok(nonEmpty(stWrong.json?.error) && nonEmpty(stWrong.json?.hint), '管理面 401 带 error/hint');
    const stOk = await httpCall(statusUrl, { token });
    eq(stOk.status, 200, '单 token 模式：动作 token 可访问管理面（兼容）');
    ok(stOk.json?.ok === true && stOk.json?.running === true && stOk.json?.selfId === SENSITIVE.selfId, '管理面 status 返回完整运行态（含 selfId）');
    const stQuery = await httpCall(`${statusUrl}?access_token=${encodeURIComponent(token)}`);
    eq(stQuery.status, 200, '管理面 ?access_token= 查询鉴权可用（兼容）');
    const stHeader = await httpCall(statusUrl, { token, tokenHeader: 'x-access-token' });
    eq(stHeader.status, 200, '管理面 X-Access-Token 头鉴权可用');

    const actNone = await httpCall(`${server.httpUrl}/get_status`);
    eq(actNone.status, 401, '动作面 GET 无 token → 401');
    eq(actNone.json?.code, C.AUTH_FAILED, '动作面 GET 无 token → code=QQ_RUNTIME_AUTH_FAILED');
    ok(nonEmpty(actNone.json?.error) && nonEmpty(actNone.json?.hint), '动作面 401 带 error/hint');
    const actWrong = await httpCall(`${server.httpUrl}/get_status`, { token: wrongToken });
    eq(actWrong.status, 401, '动作面 GET 错误 token → 401');
    ok(!actWrong.text.includes(wrongToken) && !actWrong.text.includes(token), '动作面 401 不回显任何 token');
    eq(runtime.calls.length, 0, '被拒的 GET 请求未触达 runtime.request');

    section('4. GET/HEAD 不接受写 action（fail-closed）');
    const writeActions = [
      'send_private_msg', 'send_group_msg', 'send_msg', 'send_like', 'delete_msg',
      'set_group_ban', 'set_group_kick', 'set_group_card', 'set_group_leave', 'set_group_whole_ban', 'set_group_admin',
      'set_friend_add_request', 'set_group_add_request', 'delete_friend', 'set_friend_remark',
      'upload_group_file', 'upload_private_file', 'set_qq_profile', 'send_poke', 'group_poke', 'friend_poke',
      'add_custom_face', 'modify_custom_face', 'send_qzone_msg', 'delete_qzone_msg', 'like_qzone', 'comment_qzone'
    ];
    const callsBefore = runtime.calls.length;
    for (const a of writeActions) {
      const r = await httpCall(`${server.httpUrl}/action/${a}?access_token=${encodeURIComponent(token)}&group_id=20001&message=hi`);
      const rejected = r.status === 405
        && r.json && r.json.status === 'failed'
        && r.json.code === QQ_SERVER_CODES.METHOD_NOT_ALLOWED
        && r.json.retcode === 1403
        && nonEmpty(r.json.error) && nonEmpty(r.json.hint)
        && (r.headers.get('allow') || '').includes('POST');
      ok(rejected, `GET /action/${a}（写）→ 405 + code/error/hint + Allow: POST`, { status: r.status, code: r.json?.code, retcode: r.json?.retcode, allow: r.headers.get('allow'), error: r.json?.error, hint: r.json?.hint });
    }
    eq(QQ_SERVER_CODES.METHOD_NOT_ALLOWED, 'QQ_RUNTIME_METHOD_NOT_ALLOWED', 'QQ_SERVER_CODES.METHOD_NOT_ALLOWED 常量值');
    eq(runtime.calls.length, callsBefore, '全部 GET 写请求均未触达 runtime.request（calls 不增）');

    const detail = await httpCall(`${server.httpUrl}/action/send_group_msg?access_token=${encodeURIComponent(token)}&group_id=20001&message=hi`);
    eq(detail.status, 405, '代表性写 action（GET send_group_msg）→ 405');
    eq(detail.json?.code, QQ_SERVER_CODES.METHOD_NOT_ALLOWED, 'GET 写拒绝 code=QQ_RUNTIME_METHOD_NOT_ALLOWED');
    ok(detail.json?.status === 'failed' && detail.json?.retcode === 1403 && nonEmpty(detail.json?.error) && nonEmpty(detail.json?.hint), 'GET 写拒绝带 status=failed/retcode=1403/error/hint');
    eq((detail.headers.get('allow') || '').trim(), 'POST, OPTIONS', 'GET 写拒绝 Allow: POST, OPTIONS');

    const rootStyle = await httpCall(`${server.httpUrl}/send_group_msg?access_token=${encodeURIComponent(token)}&group_id=20001`);
    ok(rootStyle.status === 405 && rootStyle.json?.code === QQ_SERVER_CODES.METHOD_NOT_ALLOWED, 'GET /send_group_msg（根路径风格）→ 405 拒绝');
    const headWrite = await httpCall(`${server.httpUrl}/action/send_group_msg?access_token=${encodeURIComponent(token)}`, { method: 'HEAD' });
    eq(headWrite.status, 405, 'HEAD /action/send_group_msg → 405（HEAD 同受 GET 限制）');
    ok((headWrite.headers.get('allow') || '').includes('POST'), 'HEAD 写拒绝带 Allow: POST');
    const upper = await httpCall(`${server.httpUrl}/action/SEND_GROUP_MSG?access_token=${encodeURIComponent(token)}`);
    ok(upper.status === 405 && upper.json?.code === QQ_SERVER_CODES.METHOD_NOT_ALLOWED, 'GET 大写 SEND_GROUP_MSG → 405（白名单精确匹配、不做大小写折叠）');
    const unknown = await httpCall(`${server.httpUrl}/action/not_in_allowlist_abc?access_token=${encodeURIComponent(token)}`);
    eq(unknown.status, 405, 'GET 未知 action → 405（fail-closed）');
    eq(unknown.json?.code, QQ_SERVER_CODES.METHOD_NOT_ALLOWED, 'GET 未知 action → code=METHOD_NOT_ALLOWED');
    ok(nonEmpty(unknown.json?.error) && nonEmpty(unknown.json?.hint), 'GET 未知 action → error/hint 非空');
    const cookies = await httpCall(`${server.httpUrl}/action/get_cookies?access_token=${encodeURIComponent(token)}`);
    eq(cookies.status, 405, 'GET get_cookies（返回凭据的 action）→ 405（刻意不在只读白名单）');
    eq(runtime.calls.length, callsBefore, '变体请求也全部未触达 runtime.request');
    ok(runtime.calls.every((c) => !writeActions.includes(c.action)), 'runtime 未收到任何写 action');

    section('5. GET 只读白名单放行 + POST 写放行');
    runtime.calls.length = 0;
    const friends = await httpCall(`${server.httpUrl}/action/get_friend_list?access_token=${encodeURIComponent(token)}&echo=gf-1&group_id=20001`);
    eq(friends.status, 200, 'GET /action/get_friend_list（只读白名单）→ 200');
    ok(friends.json?.status === 'ok' && friends.json?.retcode === 0 && Array.isArray(friends.json?.data), 'GET 只读 action 正常返回 status=ok/retcode=0/data');
    eq(friends.json?.echo, 'gf-1', 'GET 只读 action 回传 echo');
    const lastCall = runtime.calls.at(-1) || {};
    eq(lastCall.action, 'get_friend_list', '只读 GET 正确路由到 runtime.request(action=get_friend_list)');
    eq(JSON.stringify(lastCall.params), JSON.stringify({ group_id: '20001' }), 'GET query 作 params：access_token/echo 被剔除');
    const rootGet = await httpCall(`${server.httpUrl}/get_status?access_token=${encodeURIComponent(token)}`);
    eq(rootGet.status, 200, 'GET /get_status（根路径风格只读）→ 200');
    const loginByHeader = await httpCall(`${server.httpUrl}/action/get_login_info`, { token, tokenHeader: 'x-access-token' });
    eq(loginByHeader.status, 200, 'GET /action/get_login_info + X-Access-Token 头 → 200');
    const allReadonly = await Promise.all(GET_READONLY_ACTIONS.map((a) => httpCall(`${server.httpUrl}/action/${a}?access_token=${encodeURIComponent(token)}`)));
    ok(allReadonly.every((r) => r.status === 200 && r.json?.status === 'ok'), `白名单内 ${GET_READONLY_ACTIONS.length} 个只读 action 经 GET 全部放行`);

    runtime.calls.length = 0;
    const postWrite = await httpCall(`${server.httpUrl}/action/send_group_msg`, { method: 'POST', token, body: { group_id: 20001, message: '安全自测（fake runtime，不会真发）' } });
    eq(postWrite.status, 200, 'POST /action/send_group_msg（带动作 token）→ 200（写操作只经 POST 放行）');
    ok(postWrite.json?.status === 'ok' && runtime.calls.some((c) => c.action === 'send_group_msg'), 'POST 写动作正常到达 runtime.request');
    const callsAfterPost = runtime.calls.length;
    const postNone = await httpCall(`${server.httpUrl}/action/send_group_msg`, { method: 'POST', body: { group_id: 20001 } });
    eq(postNone.status, 401, 'POST 写动作无 token → 401');
    eq(postNone.json?.code, C.AUTH_FAILED, 'POST 写动作无 token → code=QQ_RUNTIME_AUTH_FAILED');
    const postWrong = await httpCall(`${server.httpUrl}/action/send_group_msg`, { method: 'POST', token: 'fake-wrong-token-post', body: { group_id: 20001 } });
    eq(postWrong.status, 401, 'POST 写动作错误 token → 401');
    eq(runtime.calls.length, callsAfterPost, '被拒的 POST 写动作未触达 runtime.request');
  } finally {
    await server.close();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 6~8：管理面/动作面 token 分离（传 adminToken）
// ─────────────────────────────────────────────────────────────────────────────
async function testTokenSeparation() {
  section('6. 管理面/动作面 token 分离（adminToken）参数与启动');
  const runtime = createFakeRuntime();
  const actionToken = 'fake-action-token-AAA';
  const adminToken = 'fake-admin-token-BBB';

  const same = await createQqRuntimeServer({ runtime, port: 0, token: actionToken, adminToken: actionToken });
  isFailure(same, 'adminToken 与 token 相同 → 拒绝（必须不同 token）', C.INVALID_ARGUMENT);
  if (same.ok) await same.close();

  const badType = await createQqRuntimeServer({ runtime, port: 0, token: actionToken, adminToken: 12345 });
  isFailure(badType, 'adminToken 非字符串 → 拒绝', C.INVALID_ARGUMENT);
  if (badType.ok) await badType.close();

  const autoAdmin = await createQqRuntimeServer({ runtime, port: 0, adminToken });
  ok(autoAdmin.ok === true && autoAdmin.tokenGenerated === true && autoAdmin.tokenSeparated === true && autoAdmin.adminToken === adminToken && autoAdmin.token !== adminToken, '只传 adminToken → 自动生成不同的动作 token，tokenSeparated=true');
  if (autoAdmin.ok) await autoAdmin.close();

  const server = await createQqRuntimeServer({ runtime, port: 0, token: actionToken, adminToken });
  ok(server.ok === true, 'createQqRuntimeServer 启动分离模式临时 loopback 端口', server.ok ? undefined : server);
  if (!server.ok) return;
  let ws = null;
  try {
    eq(server.tokenSeparated, true, '传了不同 adminToken → tokenSeparated=true');
    eq(server.adminToken, adminToken, '返回 adminToken=调用方传入的管理面 token');
    eq(server.token, actionToken, '返回 token=动作面 token');

    runtime.patchStatus({ lastError: `SECRET-ERROR-DETAIL leaked=${adminToken} ${actionToken}`, downReason: 'SECRET-DOWN-REASON ...' });
    const health = await httpCall(`${server.httpUrl}/health`);
    eq(health.status, 200, '分离模式 /health 仍免鉴权 → 200');
    eq(JSON.stringify(Object.keys(health.json || {}).sort()), JSON.stringify(HEALTH_KEYS), '分离模式 /health 仍只返回最小字段');
    assertNoSecrets(health.text, '分离模式 /health', [actionToken, adminToken]);

    section('7. 分离模式：管理面只认 adminToken');
    const statusUrl = `${server.httpUrl}/api/qq-runtime/status`;
    const stNone = await httpCall(statusUrl);
    eq(stNone.status, 401, '管理面无 token → 401');
    const stWrong = await httpCall(statusUrl, { token: 'fake-wrong-token-split' });
    eq(stWrong.status, 401, '管理面错误 token → 401');
    const stByAction = await httpCall(statusUrl, { token: actionToken });
    eq(stByAction.status, 401, '管理面用动作面 token → 401（token 分离）');
    eq(stByAction.json?.code, C.AUTH_FAILED, '管理面拒动作 token → code=QQ_RUNTIME_AUTH_FAILED');
    ok(stByAction.json?.status === 'failed' && nonEmpty(stByAction.json?.error) && nonEmpty(stByAction.json?.hint), '管理面拒动作 token → status=failed + error/hint');
    ok(!stByAction.text.includes(actionToken) && !stByAction.text.includes(adminToken), '管理面 401 不回显任何 token');
    const stByAdmin = await httpCall(statusUrl, { token: adminToken });
    eq(stByAdmin.status, 200, '管理面用 adminToken（Bearer）→ 200');
    ok(stByAdmin.json?.ok === true && stByAdmin.json?.running === true && stByAdmin.json?.selfId === SENSITIVE.selfId, '管理面 status 用 adminToken 返回完整运行态');
    const stByAdminQuery = await httpCall(`${statusUrl}?access_token=${encodeURIComponent(adminToken)}`);
    eq(stByAdminQuery.status, 200, '管理面 adminToken 经 ?access_token= → 200（兼容）');
    const stByAdminHeader = await httpCall(statusUrl, { token: adminToken, tokenHeader: 'x-access-token' });
    eq(stByAdminHeader.status, 200, '管理面 adminToken 经 X-Access-Token 头 → 200（兼容）');

    section('8. 分离模式：动作面（HTTP + WS）只认动作 token');
    const writeBody = { group_id: 20001, message: [{ type: 'text', data: { text: 'security test (fake runtime)' } }] };
    const postNone = await httpCall(`${server.httpUrl}/send_group_msg`, { method: 'POST', body: writeBody });
    eq(postNone.status, 401, '动作面 POST 无 token → 401');
    const postWrong = await httpCall(`${server.httpUrl}/send_group_msg`, { method: 'POST', token: 'fake-wrong-token-split', body: writeBody });
    eq(postWrong.status, 401, '动作面 POST 错误 token → 401');
    const postByAdmin = await httpCall(`${server.httpUrl}/send_group_msg`, { method: 'POST', token: adminToken, body: writeBody });
    eq(postByAdmin.status, 401, '动作面 POST 用管理面 token → 401（分离生效）');
    eq(postByAdmin.json?.code, C.AUTH_FAILED, '动作面拒 adminToken → code=QQ_RUNTIME_AUTH_FAILED');
    ok(postByAdmin.json?.status === 'failed' && nonEmpty(postByAdmin.json?.error) && nonEmpty(postByAdmin.json?.hint), '动作面拒 adminToken → status=failed + error/hint');
    ok(!postByAdmin.text.includes(adminToken) && !postByAdmin.text.includes(actionToken), '动作面 401 不回显任何 token');
    const getByAdmin = await httpCall(`${server.httpUrl}/get_status`, { token: adminToken });
    eq(getByAdmin.status, 401, '动作面 GET 只读用管理面 token → 401');
    eq(runtime.calls.length, 0, '被拒的写/读动作全部未触达 runtime.request');
    const getByAction = await httpCall(`${server.httpUrl}/get_status`, { token: actionToken });
    eq(getByAction.status, 200, '动作面 GET 只读用动作面 token → 200');
    const postByAction = await httpCall(`${server.httpUrl}/action/send_group_msg`, { method: 'POST', token: actionToken, body: writeBody });
    eq(postByAction.status, 200, '动作面 POST 写用动作面 token → 200');
    ok(postByAction.json?.status === 'ok' && runtime.calls.some((c) => c.action === 'send_group_msg'), '动作面写正常到达 runtime.request');
    const callsBefore = runtime.calls.length;
    const getWrite = await httpCall(`${server.httpUrl}/action/send_group_msg?access_token=${encodeURIComponent(actionToken)}&group_id=20001`, {});
    eq(getWrite.status, 405, '分离模式下 GET 写仍 → 405');
    eq(getWrite.json?.code, QQ_SERVER_CODES.METHOD_NOT_ALLOWED, '分离模式 GET 写仍 → code=QQ_RUNTIME_METHOD_NOT_ALLOWED');
    ok(nonEmpty(getWrite.json?.error) && nonEmpty(getWrite.json?.hint), '分离模式 GET 写仍 → error/hint 非空');
    eq(runtime.calls.length, callsBefore, '分离模式 GET 写仍未触达 runtime.request');

    // WS 属于动作面：只认动作 token
    const wsAdmin = await connectWs(`${server.wsUrl}?access_token=${encodeURIComponent(adminToken)}`, 1200);
    if (wsAdmin.opened) { try { wsAdmin.ws.close(); } catch { /* ignore */ } }
    eq(wsAdmin.opened, false, 'WS 用管理面 token → 拒绝握手（不能 open）');
    ok(await waitFor(() => server.hub.clients.size === 0, 1000), '被拒 WS 未加入 hub.clients（clients.size===0）');

    const wsGood = await connectWs(`${server.wsUrl}?access_token=${encodeURIComponent(actionToken)}`, 1500);
    ws = wsGood.ws;
    ok(wsGood.opened === true, 'WS 用动作面 token → 握手成功');
    ok(await waitFor(() => wsGood.messages.some((m) => m.post_type === 'meta_event' && m.meta_event_type === 'lifecycle' && m.sub_type === 'connect'), 2000), 'WS 连接后收到 lifecycle connect 事件');
    eq(server.hub.clients.size, 1, 'WS 连接计入 hub.clients（1）');
    try { ws.close(); } catch { /* ignore */ }
    ws = null;
    ok(await waitFor(() => server.hub.clients.size === 0, 2000), '关闭 WS 后 hub.clients 清空');
  } finally {
    try { ws?.close(); } catch { /* ignore */ }
    await server.close();
  }
}

async function main() {
  console.log('QQ 运行时服务壳安全自测（W1-10，离线 loopback + fake runtime）');
  await testLegacySingleToken();
  await testTokenSeparation();
  console.log(`\n===== QQ server 安全自测结果：${passed} 通过 / ${failures.length} 失败 =====`);
  if (failures.length) {
    for (const f of failures) console.log(`  - ${f}`);
    process.exitCode = 1;
  }
}

await main().catch((err) => {
  console.error('测试异常中止：', err);
  process.exitCode = 1;
});
