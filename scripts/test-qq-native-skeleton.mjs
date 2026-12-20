#!/usr/bin/env node
/**
 * 零前置 Native QQ 后端（P0 离线骨架）契约测试。
 * 纯离线：不联网、不读取用户 config/state、不启动 SnowLuma/QQ/桥接服务。
 * 运行：node scripts/test-qq-native-skeleton.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  NATIVE_P0_ACTIONS,
  NATIVE_P0_EVENTS,
  NATIVE_CODES as N,
  NATIVE_ACTION_SET,
  NATIVE_BACKEND_KIND,
  NATIVE_PROTOCOL_VERSION,
  describeNativeCapabilities,
  extractNativeText,
  nativeFail,
  sanitizeFailure,
  unsupportedNativeAction,
  MockNativeProtocolDriver,
  DRIVER_METHODS,
  normalizeNativeId,
  validateProtocolDriver,
  isProtocolDriver,
  callProtocolDriver,
  MemoryCredentialStore,
  CallbackCredentialStore,
  createCallbackCredentialStore,
  NativeQQSession,
  NativeQQSessionManager,
  NATIVE_SESSION_STATES,
  canNativeSessionTransition,
  normalizeAccountId,
  NativeQQBackend,
  createNativeQQBackend,
  createNativeQQCore,
} from '../src/qq-native/index.js';
import { BackendAdapter, QQ_RUNTIME_CODES as C } from '../src/qq-runtime/adapter.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`ok ${passed} - ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`not ok ${passed + failed} - ${name}`);
    console.error(err && err.stack ? err.stack : err);
    throw err;
  }
}

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function assertFailureShape(result, expectedCode, label = '') {
  const prefix = label ? `[${label}] ` : '';
  assert.ok(result && typeof result === 'object', `${prefix}失败结果必须是对象`);
  assert.equal(result.ok, false, `${prefix}ok 必须为 false`);
  assert.equal(typeof result.code, 'string', `${prefix}code 必须是字符串`);
  assert.ok(result.code.length > 0, `${prefix}code 不能为空`);
  assert.equal(typeof result.error, 'string', `${prefix}error 必须是字符串`);
  assert.ok(result.error.trim().length > 0, `${prefix}error 不能为空`);
  assert.equal(typeof result.hint, 'string', `${prefix}hint 必须是字符串`);
  assert.ok(result.hint.trim().length > 0, `${prefix}hint 不能为空`);
  assert.deepEqual(Object.keys(result).sort(), ['code', 'error', 'hint', 'ok'], `${prefix}失败对象只允许 ok/code/error/hint 四字段`);
  if (expectedCode !== undefined) assert.equal(result.code, expectedCode, `${prefix}code 不符：${result.code}`);
}

function assertNoSecrets(value, secrets, label = '') {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  for (const secret of secrets) {
    assert.ok(!text.includes(secret), `${label ? `[${label}] ` : ''}泄露敏感值：${secret.slice(0, 12)}…`);
  }
}

/** 用离线 Mock 驱动把后台登录到 online，返回 { backend, driver, captured }。 */
async function makeOnlineBackend(options = {}) {
  const { accountId = '10001', driverOptions = {}, backend } = options;
  const b = backend ?? createNativeQQBackend({ accountId, driverOptions });
  const drv = b.driver;
  const startRes = await b.start();
  assert.equal(startRes.ok, true, 'start 应成功');
  const qr = await b.beginQrLogin();
  assert.equal(qr.ok, true, 'beginQrLogin 应成功');
  assert.equal(b.session.state, 'qr-ready');
  const scan = drv.simulateScan();
  assert.equal(scan.ok, true);
  const confirm = drv.simulateConfirm();
  assert.equal(confirm.ok, true);
  const login = drv.simulateLoginSuccess();
  assert.equal(login.ok, true);
  assert.equal(b.session.state, 'online');
  return { backend: b, driver: drv };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. 能力表与 BackendAdapter 兼容
// ─────────────────────────────────────────────────────────────────────────────

await test('BackendAdapter 兼容 + 能力表显式、P0 不虚报', async () => {
  const backend = createNativeQQBackend({ accountId: '10001' });
  assert.ok(backend instanceof BackendAdapter);
  assert.ok(backend instanceof NativeQQBackend);
  assert.equal(backend.kind, NATIVE_BACKEND_KIND);
  assert.equal(NATIVE_BACKEND_KIND, 'native');
  const caps = new Set(backend.capabilities);
  for (const action of NATIVE_P0_ACTIONS) assert.ok(caps.has(action), `capabilities 缺少 ${action}`);
  for (const action of NATIVE_P0_ACTIONS) assert.ok(NATIVE_ACTION_SET.has(action));
  for (const notDeclared of ['send_like', 'delete_msg', 'send_poke', 'get_msg', 'get_stranger_info', 'get_forward_msg', 'send_group_kick', 'set_group_ban', 'upload_group_file']) {
    assert.ok(!caps.has(notDeclared), `P0 不应声明 ${notDeclared}`);
  }
  const report = describeNativeCapabilities();
  assert.equal(report.backend, 'native');
  assert.equal(report.offlineOnly, true);
  assert.equal(report.textOnly, true);
  assert.deepEqual(report.events, [...NATIVE_P0_EVENTS]);
  assert.ok(report.notSupported.length > 0);
  assert.ok(report.notSupported.some((s) => s.includes('真实 QQ 协议')));
  // 返回副本：调用方修改不污染内部声明
  report.actions.push('send_like');
  report.actionDetails.get_status.kind = 'hacked';
  const again = describeNativeCapabilities();
  assert.ok(!again.actions.includes('send_like'));
  assert.equal(again.actionDetails.get_status.kind, 'read');
  const unsupported = await backend.request('send_like', { user_id: 30001 });
  assertFailureShape(unsupported, N.UNSUPPORTED_CAPABILITY, 'send_like');
  assert.ok(unsupported.error.includes('send_like'));
  const unknown = await backend.request('definitely_not_an_action_xyz', {});
  assertFailureShape(unknown, N.UNSUPPORTED_CAPABILITY, 'unknown');
  const empty = await backend.request('   ', {});
  assertFailureShape(empty, N.INVALID_ARGUMENT, 'empty action');
  // 未启动时未知能力仍应报"未声明能力"，而不是"未启动"（能力门禁先于生命周期）
  assert.equal(unknown.code, N.UNSUPPORTED_CAPABILITY);
  backend.dispose();
});

await test('能力/错误辅助函数与消息文本提取为纯函数契约', async () => {
  const f = nativeFail('CODE', 'msg', 'hint', { token: 'should-not-leak' });
  assertFailureShape(f, 'CODE');
  assert.ok(!JSON.stringify(f).includes('should-not-leak'));
  const s = sanitizeFailure({ code: 'QQ_NATIVE_DRIVER_FAILED', error: 'x', hint: 'y', token: 'secret' }, { code: 'QQ_X' });
  assertFailureShape(s, 'QQ_NATIVE_DRIVER_FAILED');
  assert.ok(!JSON.stringify(s).includes('secret'));
  const u = unsupportedNativeAction('send_like');
  assertFailureShape(u, N.UNSUPPORTED_CAPABILITY);
  assert.ok(u.error.includes('send_like') && u.hint.length > 0);

  assert.deepEqual(extractNativeText('你好'), { ok: true, text: '你好' });
  assert.deepEqual(extractNativeText([{ type: 'text', data: { text: 'a' } }, { type: 'text', data: { text: 'b' } }]), { ok: true, text: 'ab' });
  assert.equal(extractNativeText({ type: 'text', data: { text: '单段' } }).text, '单段');
  assertFailureShape(extractNativeText(''), N.INVALID_ARGUMENT);
  assertFailureShape(extractNativeText('   '), N.INVALID_ARGUMENT);
  assertFailureShape(extractNativeText([{ type: 'image', data: { file: 'x.png' } }]), N.UNSUPPORTED_MESSAGE_SEGMENT);
  assertFailureShape(extractNativeText([{ type: 'text', data: { text: 'a' } }, { type: 'image', data: {} }]), N.UNSUPPORTED_MESSAGE_SEGMENT);
  assertFailureShape(extractNativeText([{ type: 'text', data: {} }]), N.INVALID_ARGUMENT);

  assert.equal(normalizeNativeId(30001), 30001);
  assert.equal(normalizeNativeId('30001'), 30001);
  assert.equal(normalizeNativeId(' 30001 '), 30001);
  assert.equal(normalizeNativeId(0), null);
  assert.equal(normalizeNativeId(-1), null);
  assert.equal(normalizeNativeId(3.14), null);
  assert.equal(normalizeNativeId('abc'), null);
  assert.equal(normalizeNativeId('30001abc'), null);
  assert.equal(normalizeNativeId(undefined), null);
  assert.equal(normalizeAccountId('  demo  '), 'demo');
  assert.throws(() => normalizeAccountId(''), TypeError);
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. 生命周期幂等与门禁
// ─────────────────────────────────────────────────────────────────────────────

await test('start/stop 重复与并发幂等 + 未启动门禁', async () => {
  const backend = createNativeQQBackend({ accountId: '10001' });
  const driver = backend.driver;
  assert.equal(driver.startCount, 0);
  assert.equal(backend.getState().connected, false);
  assert.equal(backend.getState().sessionState, 'idle');
  const h0 = await backend.health();
  assert.equal(h0.ok, false);
  assert.equal(h0.healthy, false);
  assert.equal(h0.code, C.BACKEND_DISCONNECTED);
  assert.ok(h0.hint.length > 0);

  for (const [action, params] of [
    ['get_status', {}], ['get_version_info', {}], ['get_login_info', {}],
    ['get_friend_list', {}], ['send_private_msg', { user_id: 30001, message: 'hi' }],
  ]) {
    const r = await backend.request(action, params);
    assertFailureShape(r, N.NOT_STARTED, `before-start ${action}`);
  }
  const pollBefore = await backend.pollQrLogin();
  assertFailureShape(pollBefore, N.NOT_STARTED, 'poll before start');
  const beginBefore = await backend.beginQrLogin();
  assertFailureShape(beginBefore, N.NOT_STARTED, 'begin before start');

  const [s1, s2] = await Promise.all([backend.start(), backend.start()]);
  assert.equal(s1.ok, true);
  assert.equal(s2.ok, true);
  assert.equal(driver.startCount, 1, '并发 start 只应驱动一次');
  assert.equal(backend.getState().connected, true);
  assert.equal(backend.getState().wsConnected, true);
  assert.equal(backend.getState().sessionState, 'idle');
  const s3 = await backend.start();
  assert.equal(s3.ok, true);
  assert.equal(driver.startCount, 1, '重复 start 应幂等');
  const hIdle = await backend.health();
  assert.equal(hIdle.ok, false);
  assert.equal(hIdle.healthy, false);
  assert.equal(hIdle.code, C.LOGIN_REQUIRED);
  assert.equal(hIdle.connected, true);
  assert.equal(hIdle.loggedIn, false);

  const st = await backend.request('get_status');
  assert.equal(st.ok, true);
  assert.deepEqual(st.data, { online: false, good: false, state: 'idle' });
  const vi = await backend.request('get_version_info');
  assert.equal(vi.ok, true);
  assert.equal(vi.data.backend, 'native');
  assert.equal(vi.data.offlineOnly, true);
  assert.equal(vi.data.protocol, NATIVE_PROTOCOL_VERSION);
  assert.equal(vi.data.version, undefined);

  for (const [action, params] of [
    ['get_login_info', {}], ['get_friend_list', {}], ['get_group_list', {}],
    ['send_private_msg', { user_id: 30001, message: 'hi' }],
    ['send_group_msg', { group_id: 20001, message: 'hi' }],
    ['send_msg', { message_type: 'private', user_id: 30001, message: 'hi' }],
  ]) {
    const r = await backend.request(action, params);
    assertFailureShape(r, N.LOGIN_REQUIRED, `idle ${action}`);
    assert.ok(r.hint.includes('二维码') || r.hint.includes('扫码'), '应提示先去扫码登录');
  }

  // 故障停止：注入一次 stop 失败 → 仍 connected；重试成功
  driver.injectFailure('stop', { times: 1, code: N.DRIVER_FAILED, error: '模拟停止失败', hint: '请稍后重试停止。' });
  const stopFail = await backend.stop();
  assertFailureShape(stopFail, N.DRIVER_FAILED, 'stop failure');
  assert.ok(stopFail.error.includes('模拟停止失败'));
  assert.equal(stopFail.hint, '请稍后重试停止。');
  assert.equal(backend.getState().connected, true, 'stop 失败后仍应 connected');
  assert.equal(driver.stopCount, 0);

  const [st1, st2] = await Promise.all([backend.stop(), backend.stop()]);
  assert.equal(st1.ok, true);
  assert.equal(st2.ok, true);
  assert.equal(driver.stopCount, 1, '并发 stop 只应驱动一次');
  assert.equal(backend.getState().connected, false);
  assert.equal(backend.getState().loggedIn, false);
  assert.equal(backend.getState().sessionState, 'stopped');
  const st3 = await backend.stop();
  assert.equal(st3.ok, true);
  assert.equal(driver.stopCount, 1, '重复 stop 应幂等');
  const stoppedH = await backend.health();
  assert.equal(stoppedH.ok, false);
  assert.equal(stoppedH.code, C.BACKEND_DISCONNECTED);
  const afterStop = await backend.request('get_status');
  assertFailureShape(afterStop, N.NOT_STARTED, 'after stop');

  // 可重启
  const restart = await backend.start();
  assert.equal(restart.ok, true);
  assert.equal(driver.startCount, 2);
  assert.equal(backend.getState().sessionState, 'idle');
  await backend.stop();
  backend.dispose();
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. 二维码状态机：成功路径
// ─────────────────────────────────────────────────────────────────────────────

await test('二维码流转 ready → scanned → confirmed → online，凭据不泄露', async () => {
  const backend = createNativeQQBackend({ accountId: '10001' });
  const driver = backend.driver;
  const captured = { events: [], sessions: [], qrs: [], statuses: [] };
  const offs = [];
  offs.push(driver.onEvent((evt) => {
    if (evt && evt.type === 'login' && evt.status === 'success') captured.loginEvent = evt;
  }));
  offs.push(backend.on('event', (evt) => captured.events.push(evt)));
  offs.push(backend.on('session', (snap) => captured.sessions.push(snap)));
  offs.push(backend.on('qr', (qr) => captured.qrs.push(qr)));
  offs.push(backend.on('status', (st) => captured.statuses.push(st)));

  assert.equal((await backend.start()).ok, true);
  const b1 = await backend.beginQrLogin();
  assert.equal(b1.ok, true);
  assert.equal(b1.data.state, 'qr-ready');
  assert.equal(b1.data.qr.status, 'ready');
  assert.equal(typeof b1.data.qr.qrId, 'string');
  assert.ok(b1.data.qr.expiresAt > Date.now());
  assert.equal(backend.getState().sessionState, 'qr-ready');
  const firstQrId = b1.data.qr.qrId;
  assert.ok(firstQrId.includes('10001'));

  const b2 = await backend.beginQrLogin();
  assert.equal(b2.ok, true);
  assert.equal(b2.data.qr.qrId, firstQrId, '已有活动二维码时 beginQrLogin 应幂等');
  let poll = await backend.pollQrLogin();
  assert.equal(poll.ok, true);
  assert.equal(poll.data.state, 'qr-ready');
  assert.equal((await backend.request('get_status')).data.online, false);

  assert.equal(driver.simulateScan().ok, true);
  assert.equal((await backend.pollQrLogin()).data.state, 'scanned');
  assert.equal(driver.simulateConfirm().ok, true);
  assert.equal((await backend.pollQrLogin()).data.state, 'confirmed');

  const loginStep = driver.simulateLoginSuccess();
  assert.equal(loginStep.ok, true);
  assert.equal(loginStep.data.user.user_id, 10001);
  assert.ok(!JSON.stringify(loginStep).includes('mock-secret'), 'simulateLoginSuccess 返回值不得包含凭据');
  assert.ok(captured.loginEvent, '应捕获到 driver login success 事件（仅测试用）');
  const credential = captured.loginEvent.credential;
  assert.ok(credential && typeof credential.token === 'string' && credential.token.length > 10);
  assert.ok(typeof credential.refreshToken === 'string' && credential.refreshToken.length > 10);
  const secrets = [credential.token, credential.refreshToken];

  assert.equal(backend.session.state, 'online');
  assert.equal(backend.getState().loggedIn, true);
  assert.equal(backend.getState().online, true);
  assert.equal(backend.getState().selfId, 10001);
  assert.equal(backend.getState().nickname, 'NativeMock');
  assert.equal(backend.getState().sessionState, 'online');
  assert.equal(backend.getState().qr, null);
  assert.equal(backend.getState().credential.present, true);
  assert.equal(backend.getState().credential.kind, 'opaque');
  assert.equal(backend.session.credentialStatus().present, true);
  assert.deepEqual(backend.session.credentialStatus(), { present: true, kind: 'opaque', updatedAt: backend.session.credentialStatus().updatedAt, store: 'memory', accountId: '10001' });
  assert.ok(Number.isFinite(backend.session.credentialStatus().updatedAt));

  const loginInfo = await backend.request('get_login_info');
  assert.equal(loginInfo.ok, true);
  assert.deepEqual(loginInfo.data, { user_id: 10001, nickname: 'NativeMock' });
  const health = await backend.health();
  assert.equal(health.ok, true);
  assert.equal(health.healthy, true);
  assert.equal(health.loggedIn, true);

  // 上线产生一条 lifecycle.connect 元事件
  const meta = captured.events.filter((e) => e.post_type === 'meta_event');
  assert.equal(meta.length, 1);
  assert.deepEqual({ post_type: meta[0].post_type, meta_event_type: meta[0].meta_event_type, sub_type: meta[0].sub_type, self_id: meta[0].self_id }, { post_type: 'meta_event', meta_event_type: 'lifecycle', sub_type: 'connect', self_id: 10001 });
  assert.ok(Number.isFinite(meta[0].time));
  assert.equal(backend.getState().eventCount, 1);

  // 私聊消息事件
  const sent1 = driver.simulatePrivateMessage({ user_id: 30001, text: '在吗' });
  assert.equal(sent1.ok, true);
  assert.equal(captured.events.length, 2);
  const priv = captured.events[1];
  assert.equal(priv.post_type, 'message');
  assert.equal(priv.message_type, 'private');
  assert.equal(priv.sub_type, 'friend');
  assert.equal(priv.self_id, 10001);
  assert.equal(priv.user_id, 30001);
  assert.equal(priv.raw_message, '在吗');
  assert.deepEqual(priv.message, [{ type: 'text', data: { text: '在吗' } }]);
  assert.equal(priv.sender.user_id, 30001);
  assert.equal(priv.sender.nickname, 'Native 好友');
  assert.equal(typeof priv.message_id, 'number');
  assert.ok(Number.isFinite(priv.time));
  assert.equal(backend.getState().eventCount, 2);

  // 群消息事件
  const sent2 = driver.simulateGroupMessage({ group_id: 20001, user_id: 30002, text: '大家好' });
  assert.equal(sent2.ok, true);
  assert.equal(captured.events.length, 3);
  const grp = captured.events[2];
  assert.equal(grp.post_type, 'message');
  assert.equal(grp.message_type, 'group');
  assert.equal(grp.sub_type, 'normal');
  assert.equal(grp.group_id, 20001);
  assert.equal(grp.user_id, 30002);
  assert.equal(grp.self_id, 10001);
  assert.equal(grp.raw_message, '大家好');
  assert.deepEqual(grp.message, [{ type: 'text', data: { text: '大家好' } }]);
  assert.equal(grp.sender.card, '');
  assert.equal(grp.sender.role, 'member');
  assert.equal(grp.sender.nickname, 'Native 好友二号');
  assert.equal(backend.getState().eventCount, 3);

  // 事件/状态/凭据接口绝不泄露 token
  assertNoSecrets(captured.events, secrets, 'OneBot events');
  assertNoSecrets(captured.qrs, secrets, 'qr events');
  assertNoSecrets(captured.statuses, secrets, 'status events');
  assertNoSecrets(captured.sessions, secrets, 'session events');
  assertNoSecrets(backend.getState(), secrets, 'backend.getState');
  assertNoSecrets(backend.session.getState(), secrets, 'session.getState');
  assertNoSecrets(await backend.health(), secrets, 'health');
  assertNoSecrets(backend.session.credentialStatus(), secrets, 'credentialStatus');
  assert.ok(captured.qrs.some((q) => q.status === 'scanned'));
  assert.ok(captured.qrs.some((q) => q.status === 'confirmed'));
  // 二维码被扫/确认后不应再次发出 ready
  assert.equal(captured.qrs.filter((q) => q.status === 'ready').length, 1);

  // 测试结束清理
  for (const off of offs) { if (typeof off === 'function') off(); }
  await backend.stop();
  backend.dispose();
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. 发送与查询
// ─────────────────────────────────────────────────────────────────────────────

await test('收发文本/群消息、好友群查询与参数校验（结构化错误）', async () => {
  const { backend, driver } = await makeOnlineBackend({ accountId: '10001' });

  const friends = await backend.request('get_friend_list');
  assert.equal(friends.ok, true);
  assert.ok(Array.isArray(friends.data) && friends.data.length === 2);
  assert.equal(friends.data[0].user_id, 30001);
  assert.equal(friends.data[0].nickname, 'Native 好友');
  const groups = await backend.request('get_group_list');
  assert.equal(groups.ok, true);
  assert.equal(groups.data[0].group_id, 20001);
  assert.equal(groups.data[0].group_name, 'Native 测试群');
  const ginfo = await backend.request('get_group_info', { group_id: '20001' });
  assert.equal(ginfo.ok, true);
  assert.equal(ginfo.data.group_id, 20001);
  assert.equal(ginfo.data.group_name, 'Native 测试群');
  const members = await backend.request('get_group_member_list', { group_id: 20001 });
  assert.equal(members.ok, true);
  assert.ok(members.data.length >= 2);
  assert.ok(members.data.some((m) => m.user_id === 30001));

  // 私聊：字符串消息
  const p1 = await backend.request('send_private_msg', { user_id: 30001, message: '你好，世界' });
  assert.equal(p1.ok, true);
  assert.ok(Number.isFinite(p1.data.message_id) && p1.data.message_id > 0);
  let sent = driver.getSent();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].method, DRIVER_METHODS.SEND_PRIVATE);
  assert.equal(sent[0].user_id, 30001);
  assert.equal(sent[0].group_id, null);
  assert.equal(sent[0].text, '你好，世界');
  assert.equal(sent[0].message_id, p1.data.message_id);

  // 群：文本段数组（多段纯文本拼接）
  const g1 = await backend.request('send_group_msg', {
    group_id: '20001',
    message: [{ type: 'text', data: { text: '大家' } }, { type: 'text', data: { text: '好' } }],
  });
  assert.equal(g1.ok, true);
  sent = driver.getSent();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].method, DRIVER_METHODS.SEND_GROUP);
  assert.equal(sent[1].group_id, 20001);
  assert.equal(sent[1].user_id, null);
  assert.equal(sent[1].text, '大家好');

  // send_msg 统一入口 → private（message 为单段对象）
  const sm1 = await backend.request('send_msg', { message_type: 'private', user_id: '30002', message: { type: 'text', data: { text: '统一入口' } } });
  assert.equal(sm1.ok, true);
  assert.equal(driver.getSent()[2].user_id, 30002);
  assert.equal(driver.getSent()[2].text, '统一入口');
  // send_msg 统一入口 → group
  const sm2 = await backend.request('send_msg', { message_type: 'group', group_id: 20001, message: '统一群入口' });
  assert.equal(sm2.ok, true);
  assert.equal(driver.getSent()[3].group_id, 20001);
  assert.equal(driver.getSent()[3].text, '统一群入口');

  const before = driver.getSent().length;

  // 非文本段：明确拒绝，不发送任何内容
  const img = await backend.request('send_group_msg', { group_id: 20001, message: [{ type: 'text', data: { text: '看' } }, { type: 'image', data: { file: 'a.png' } }] });
  assertFailureShape(img, N.UNSUPPORTED_MESSAGE_SEGMENT, 'image segment');
  assert.ok(img.error.includes('image'));
  assert.ok(img.hint.includes('纯文本'));
  const face = await backend.request('send_private_msg', { user_id: 30001, message: [{ type: 'face', data: { id: 1 } }] });
  assertFailureShape(face, N.UNSUPPORTED_MESSAGE_SEGMENT, 'face segment');
  assert.equal(driver.getSent().length, before, '被拒绝的消息不得进入驱动');

  // 参数与业务失败
  const cases = [
    ['send_private_msg', { user_id: 30001, message: '' }, N.INVALID_ARGUMENT],
    ['send_private_msg', { user_id: 30001 }, N.INVALID_ARGUMENT],
    ['send_private_msg', { message: 'x' }, N.INVALID_ARGUMENT],
    ['send_private_msg', { user_id: 'abc', message: 'x' }, N.INVALID_ARGUMENT],
    ['send_private_msg', { user_id: -5, message: 'x' }, N.INVALID_ARGUMENT],
    ['send_group_msg', { group_id: 20001, message: '   ' }, N.INVALID_ARGUMENT],
    ['send_group_msg', { message: 'x' }, N.INVALID_ARGUMENT],
    ['send_group_msg', { group_id: 999999, message: 'x' }, N.GROUP_NOT_FOUND],
    ['get_group_info', { group_id: 999999 }, N.GROUP_NOT_FOUND],
    ['get_group_info', { group_id: 'nope' }, N.INVALID_ARGUMENT],
    ['get_group_member_list', { group_id: 0 }, N.INVALID_ARGUMENT],
    ['get_group_member_list', { group_id: 999999 }, N.GROUP_NOT_FOUND],
    ['send_msg', { user_id: 30001, message: 'x' }, N.INVALID_ARGUMENT],
    ['send_msg', { message_type: 'unknown', user_id: 30001, message: 'x' }, N.INVALID_ARGUMENT],
  ];
  for (const [action, params, code] of cases) {
    const r = await backend.request(action, params);
    assertFailureShape(r, code, `${action} ${JSON.stringify(params)}`);
  }
  assert.equal(driver.getSent().length, before, '失败请求不得留下发送记录');
  const rArr = await backend.request('get_friend_list', []);
  assertFailureShape(rArr, N.INVALID_ARGUMENT, 'array params');
  assert.equal(driver.getSent().length, before);

  await backend.stop();
  backend.dispose();
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. 拒绝、过期、登录失败、掉线与重新登录
// ─────────────────────────────────────────────────────────────────────────────

await test('扫码拒绝/二维码过期/登录失败/掉线各自有结构化错误且可重新登录', async () => {
  const backend = createNativeQQBackend({ accountId: '10001' });
  const driver = backend.driver;
  assert.equal((await backend.start()).ok, true);

  // 拒绝
  assert.equal((await backend.beginQrLogin()).ok, true);
  assert.equal(driver.simulateScan().ok, true);
  const rej = driver.simulateReject();
  assert.equal(rej.ok, true);
  assert.equal(backend.session.state, 'rejected');
  assert.equal(backend.getState().qr.status, 'rejected');
  assert.equal(backend.getState().lastError.code, N.LOGIN_REJECTED);
  assert.equal(backend.getState().lastError.error.length > 0, true);
  assert.equal(backend.getState().lastError.hint.length > 0, true);
  assertFailureShape({ ...backend.session.lastError, ok: false }, N.LOGIN_REJECTED);
  const hRej = await backend.health();
  assert.equal(hRej.ok, false);
  assert.equal(hRej.healthy, false);
  assert.equal(hRej.code, N.LOGIN_REJECTED);
  const reqRej = await backend.request('get_status');
  assert.equal(reqRej.ok, true);
  assert.equal(reqRej.data.online, false);
  assert.equal(reqRej.data.state, 'rejected');
  // 拒绝后再次扫码动作必须结构化失败（QR 状态不对）
  assertFailureShape(driver.simulateConfirm(), N.QR_STATE, 'confirm after reject');
  assertFailureShape(driver.simulateLoginSuccess(), N.QR_STATE, 'login after reject');

  // 重新获取新码（旧码被替换）
  const oldQrId = backend.getState().qr.qrId;
  const again = await backend.beginQrLogin();
  assert.equal(again.ok, true);
  assert.equal(again.data.state, 'qr-ready');
  assert.notEqual(again.data.qr.qrId, oldQrId);
  assert.equal(again.data.lastError, null);

  // 过期（显式模拟）
  assert.equal(driver.simulateExpire().ok, true);
  assert.equal(backend.session.state, 'expired');
  assert.equal(backend.getState().lastError.code, N.QR_EXPIRED);
  assertFailureShape({ ...backend.session.lastError, ok: false }, N.QR_EXPIRED);
  assertFailureShape(driver.simulateScan(), N.QR_EXPIRED, 'scan after expire');
  assertFailureShape(await backend.pollQrLogin(), N.QR_STATE, 'poll after expire');
  const hExp = await backend.health();
  assert.equal(hExp.ok, false);
  assert.equal(hExp.code, N.QR_EXPIRED);

  // 重新获取新码后走登录失败
  const third = await backend.beginQrLogin();
  assert.equal(third.ok, true);
  assert.equal(third.data.state, 'qr-ready');
  assert.ok(third.data.qr.qrId.length > 0);
  assert.equal(driver.simulateScan().ok, true);
  assert.equal(driver.simulateConfirm().ok, true);
  const failStep = driver.simulateLoginFailure({ error: '模拟风控拦截', hint: '请稍后再试或重新扫码。' });
  assert.equal(failStep.ok, true);
  assert.equal(backend.session.state, 'failed');
  assert.equal(backend.getState().qr, null);
  assert.equal(backend.getState().lastError.code, N.LOGIN_FAILED);
  assert.equal(backend.getState().lastError.error, '模拟风控拦截');
  assert.equal(backend.getState().lastError.hint, '请稍后再试或重新扫码。');
  assertFailureShape({ ...backend.session.lastError, ok: false }, N.LOGIN_FAILED);
  const hFail = await backend.health();
  assert.equal(hFail.ok, false);
  assert.equal(hFail.code, N.LOGIN_FAILED);
  const afterFail = await backend.request('get_login_info');
  assertFailureShape(afterFail, N.LOGIN_REQUIRED, 'after login failure');
  assert.ok(afterFail.hint.includes('beginQrLogin'));

  // 从 failed 重新开始 → 成功上线
  const fourth = await backend.beginQrLogin();
  assert.equal(fourth.ok, true);
  assert.equal(fourth.data.state, 'qr-ready');
  assert.equal(driver.simulateScan().ok, true);
  assert.equal(driver.simulateConfirm().ok, true);
  assert.equal(driver.simulateLoginSuccess().ok, true);
  assert.equal(backend.session.state, 'online');
  assert.equal((await backend.request('get_login_info')).ok, true);
  assert.equal((await backend.health()).healthy, true);

  // 在线时 beginQrLogin 结构化拒绝，不影响现有登录
  const onlineBegin = await backend.beginQrLogin();
  assertFailureShape(onlineBegin, N.QR_STATE, 'begin while online');
  assert.equal(backend.session.state, 'online');

  // 在线后被踢 / 断线
  const kick = driver.simulateKick();
  assert.equal(kick.ok, true);
  assert.equal(backend.session.state, 'failed');
  assert.equal(backend.getState().lastError.code, N.DISCONNECTED);
  assertFailureShape({ ...backend.session.lastError, ok: false }, N.DISCONNECTED);
  assert.ok(backend.session.lastError.hint.length > 0);
  assert.equal((await backend.getState().loggedIn), false);
  assertFailureShape(await backend.request('get_friend_list'), N.LOGIN_REQUIRED, 'after kick');
  const hKick = await backend.health();
  assert.equal(hKick.ok, false);
  assert.equal(hKick.code, N.DISCONNECTED);

  // 再次重新登录
  const fifth = await backend.beginQrLogin();
  assert.equal(fifth.ok, true);
  assert.equal(driver.simulateScan().ok, true);
  assert.equal(driver.simulateConfirm().ok, true);
  assert.equal(driver.simulateLoginSuccess().ok, true);
  assert.equal(backend.session.state, 'online');
  assert.equal(backend.getState().selfId, 10001);

  await backend.stop();
  assert.equal(backend.getState().lastError, null);
  assert.equal(backend.session.state, 'stopped');
  backend.dispose();
});

await test('二维码惰性过期（注入时钟）：poll 返回 expired 并给出可行动 hint', async () => {
  let clock = 1_000_000;
  const backend = createNativeQQBackend({
    accountId: 'clock',
    driverOptions: { now: () => clock, qrTtlMs: 1000 },
  });
  const driver = backend.driver;
  assert.equal((await backend.start()).ok, true);
  const begin = await backend.beginQrLogin();
  assert.equal(begin.ok, true);
  const firstId = begin.data.qr.qrId;
  assert.equal(begin.data.qr.expiresAt, clock + 1000);
  clock += 1500;
  const poll = await backend.pollQrLogin();
  assert.equal(poll.ok, true);
  assert.equal(poll.data.state, 'expired');
  assert.equal(poll.data.lastError.code, N.QR_EXPIRED);
  assert.ok(poll.data.lastError.hint.includes('beginQrLogin'));
  assert.equal(backend.session.state, 'expired');
  // 轮询之后 session 不应再认为二维码有效
  assert.equal(backend.getState().qr.status, 'expired');
  // 重新获取：新码，TTL 重新计时
  const fresh = await backend.beginQrLogin();
  assert.equal(fresh.ok, true);
  assert.equal(fresh.data.state, 'qr-ready');
  assert.notEqual(fresh.data.qr.qrId, firstId);
  assert.equal(fresh.data.qr.expiresAt, clock + 1000);
  // 时钟未到不会过期
  clock += 500;
  const poll2 = await backend.pollQrLogin();
  assert.equal(poll2.ok, true);
  assert.equal(poll2.data.state, 'qr-ready');
  await backend.stop();
  backend.dispose();
});

await test('自动登录（autoLogin）在 confirm 后异步进入 online', async () => {
  const backend = createNativeQQBackend({ accountId: 'auto', driverOptions: { autoLogin: true } });
  const driver = backend.driver;
  assert.equal((await backend.start()).ok, true);
  assert.equal((await backend.beginQrLogin()).ok, true);
  assert.equal(driver.simulateScan().ok, true);
  assert.equal(driver.simulateConfirm().ok, true);
  assert.equal(backend.session.state, 'confirmed');
  for (let i = 0; i < 40 && backend.session.state !== 'online'; i += 1) await tick(5);
  assert.equal(backend.session.state, 'online');
  assert.equal(backend.getState().loggedIn, true);
  assert.equal((await backend.request('get_login_info')).data.user_id, 10001);
  await backend.stop();
  backend.dispose();
});

await test('取消二维码登录幂等；取消后旧码事件被忽略', async () => {
  const backend = createNativeQQBackend({ accountId: 'cancel' });
  const driver = backend.driver;
  assert.equal((await backend.start()).ok, true);
  assert.equal((await backend.beginQrLogin()).ok, true);
  assert.equal(driver.simulateScan().ok, true);
  const c1 = await backend.cancelQrLogin();
  assert.equal(c1.ok, true);
  assert.equal(c1.data.state, 'idle');
  assert.equal(c1.data.qr, null);
  const c2 = await backend.cancelQrLogin();
  assert.equal(c2.ok, true);
  assert.equal(c2.data.state, 'idle');
  assertFailureShape(await backend.pollQrLogin(), N.QR_STATE, 'poll after cancel');
  // 旧码的扫描事件不能把已取消的会话拉回 scanned
  driver.simulateScan();
  assert.equal(backend.session.state, 'idle');
  assert.equal(backend.getState().qr, null);
  // 取消后可重新获取
  const again = await backend.beginQrLogin();
  assert.equal(again.ok, true);
  assert.equal(again.data.state, 'qr-ready');
  await backend.stop();
  backend.dispose();
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. 失败注入与协议异常
// ─────────────────────────────────────────────────────────────────────────────

await test('Mock 驱动可注入 start/request 失败且不破坏后续恢复', async () => {
  const backend = createNativeQQBackend({ accountId: '10001' });
  const driver = backend.driver;

  driver.injectFailure('start', { times: 1, code: N.DRIVER_FAILED, error: '模拟启动失败', hint: '请重新点击启动。' });
  const badStart = await backend.start();
  assertFailureShape(badStart, C.BACKEND_START_FAILED, 'start failure');
  assert.ok(badStart.error.includes('模拟启动失败'));
  assert.equal(badStart.hint, '请重新点击启动。');
  assert.equal(backend.getState().connected, false);
  assert.equal(backend.getState().sessionState, 'failed');
  assert.equal(backend.getState().lastError.code, C.BACKEND_START_FAILED);
  const hBad = await backend.health();
  assert.equal(hBad.ok, false);
  assert.equal(hBad.healthy, false);
  assert.equal(hBad.code, C.BACKEND_START_FAILED);
  assert.equal(driver.startCount, 0);

  const goodStart = await backend.start();
  assert.equal(goodStart.ok, true);
  assert.equal(driver.startCount, 1);
  assert.equal(backend.getState().sessionState, 'idle');
  assert.equal(backend.getState().lastError, null);

  // 登录后注入一次发送失败
  assert.equal((await backend.beginQrLogin()).ok, true);
  assert.equal(driver.simulateScan().ok, true);
  assert.equal(driver.simulateConfirm().ok, true);
  assert.equal(driver.simulateLoginSuccess().ok, true);
  driver.injectFailure(DRIVER_METHODS.SEND_PRIVATE, { times: 1, code: N.DRIVER_FAILED, error: '模拟网络抖动', hint: '请稍后重试发送。' });
  const failedSend = await backend.request('send_private_msg', { user_id: 30001, message: '第一条会失败' });
  assertFailureShape(failedSend, N.DRIVER_FAILED, 'send failure');
  assert.equal(failedSend.error, '模拟网络抖动');
  assert.equal(failedSend.hint, '请稍后重试发送。');
  assert.equal(driver.getSent().length, 0, '失败的发送不应留下记录');
  assert.equal(backend.getState().sessionState, 'online', '一次请求失败不应踢下线');
  const okSend = await backend.request('send_private_msg', { user_id: 30001, message: '第二条成功' });
  assert.equal(okSend.ok, true);
  assert.equal(driver.getSent().length, 1);
  assert.equal(driver.getSent()[0].text, '第二条成功');

  // 连续两次失败（times:2）后恢复
  driver.injectFailure(DRIVER_METHODS.FRIEND_LIST, { times: 2, error: '模拟列表失败' });
  assertFailureShape(await backend.request('get_friend_list'), N.DRIVER_FAILED, 'friend list fail 1');
  assertFailureShape(await backend.request('get_friend_list'), N.DRIVER_FAILED, 'friend list fail 2');
  const recovered = await backend.request('get_friend_list');
  assert.equal(recovered.ok, true);
  // 默认只注入一次
  driver.injectFailure('group.list', { error: '默认一次' });
  assertFailureShape(await backend.request('get_group_list'), N.DRIVER_FAILED, 'group list fail');
  assert.equal((await backend.request('get_group_list')).ok, true);
  // 清除注入
  driver.injectFailure('group.get', { times: 3 });
  driver.clearFailures();
  assert.equal((await backend.request('get_group_info', { group_id: 20001 })).ok, true);

  await backend.stop();
  backend.dispose();
});

await test('驱动返回畸形数据/抛异常 → 结构化 QQ_NATIVE_PROTOCOL_VIOLATION / DRIVER_FAILED，不外抛', async () => {
  // 1) 畸形返回
  const d1 = new MockNativeProtocolDriver({ accountId: 'bad' });
  d1.request = async (method) => {
    if (method === 'qr.create') return { ok: true, data: { qrId: '', status: 'nonsense' } };
    return { ok: true, data: null };
  };
  const b1 = createNativeQQBackend({ accountId: 'bad', driver: d1 });
  assert.equal((await b1.start()).ok, true);
  const malformed = await b1.beginQrLogin();
  assertFailureShape(malformed, N.PROTOCOL_VIOLATION, 'malformed qr');
  assert.equal(b1.session.state, 'failed');
  assert.equal(b1.getState().lastError.code, N.PROTOCOL_VIOLATION);
  assert.equal(b1.getState().qr, null);
  b1.dispose();

  // 2) 驱动抛异常（必须被收敛，不得把 stack/原始对象透传给调用方）
  const d2 = new MockNativeProtocolDriver({ accountId: 'throw' });
  const origRequest = d2.request.bind(d2);
  d2.request = async (method, params) => {
    if (method === 'qr.create') throw new Error('driver exploded');
    return origRequest(method, params);
  };
  const b2 = createNativeQQBackend({ accountId: 'throw', driver: d2 });
  assert.equal((await b2.start()).ok, true);
  const thrown = await b2.beginQrLogin();
  assertFailureShape(thrown, N.DRIVER_FAILED, 'thrown');
  assert.ok(thrown.error.includes('qr.create'));
  assert.ok(!JSON.stringify(thrown).includes('stack'));
  assert.equal(b2.session.state, 'failed');
  assert.equal(b2.getState().lastError.code, N.DRIVER_FAILED);
  b2.dispose();

  // 3) 驱动返回非对象
  const d3 = new MockNativeProtocolDriver({ accountId: 'nullret' });
  d3.request = async () => 'not-an-object';
  const b3 = createNativeQQBackend({ accountId: 'nullret', driver: d3 });
  assert.equal((await b3.start()).ok, true);
  const nonObj = await b3.beginQrLogin();
  assertFailureShape(nonObj, N.INVALID_RESPONSE, 'non-object');
  assert.equal(b3.session.state, 'failed');
  b3.dispose();

  // 4) ProtocolDriver 契约校验
  assert.equal(isProtocolDriver(d1), true);
  assert.equal(isProtocolDriver({}), false);
  const missing = validateProtocolDriver({ request() {} });
  assertFailureShape(missing, N.PROTOCOL_VIOLATION, 'missing driver methods');
  assert.ok(missing.error.includes('start'));
  assert.throws(() => createNativeQQBackend({ driver: { request() {} } }), TypeError);
  assert.throws(() => new NativeQQSession({ accountId: 'x', driver: null }), TypeError);
  const callBad = await callProtocolDriver(null, 'qr.create', {});
  assertFailureShape(callBad, N.PROTOCOL_VIOLATION, 'null driver');
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. 凭据仓与多账号隔离
// ─────────────────────────────────────────────────────────────────────────────

await test('内存凭据仓：公开接口永不回传明文；withCredential 只给内部回调副本', async () => {
  const store = new MemoryCredentialStore({ now: () => 12345 });
  const secret = { token: 'S3CRET-TOKEN-XYZ', refreshToken: 'REFRESH-XYZ' };
  const saved = store.save('alice', secret);
  assert.deepEqual(saved, { present: true, kind: 'opaque', updatedAt: 12345, store: 'memory', accountId: 'alice' });
  assert.equal(store.has('alice'), true);
  assert.equal(store.size, 1);
  assert.deepEqual(store.listAccountIds(), ['alice']);
  assertNoSecrets(saved, ['S3CRET-TOKEN-XYZ', 'REFRESH-XYZ'], 'save return');
  assertNoSecrets(store.describe('alice'), ['S3CRET-TOKEN-XYZ', 'REFRESH-XYZ'], 'describe');
  assertNoSecrets(store.describeAll(), ['S3CRET-TOKEN-XYZ', 'REFRESH-XYZ'], 'describeAll');
  assert.deepEqual(store.describe('bob'), { present: false, kind: null, updatedAt: null, store: 'memory', accountId: 'bob' });
  let seen = null;
  const used = store.withCredential('alice', (cred) => {
    seen = cred.token;
    cred.token = 'MUTATED-BY-CALLBACK';
    return 'RETURNED-SECRET';
  });
  assert.deepEqual(used, { used: true });
  assert.equal(seen, 'S3CRET-TOKEN-XYZ');
  // 回调修改的是副本，仓内原值不受影响
  let seenAgain = null;
  store.withCredential('alice', (cred) => { seenAgain = cred.token; });
  assert.equal(seenAgain, 'S3CRET-TOKEN-XYZ');
  assert.deepEqual(store.withCredential('bob', () => { throw new Error('不应被调用'); }), { used: false });
  // 覆盖保存，旧值不残留
  store.save('alice', { token: 'NEW-TOKEN' });
  store.withCredential('alice', (cred) => { assert.equal(cred.token, 'NEW-TOKEN'); });
  assert.equal(store.remove('alice'), true);
  assert.equal(store.has('alice'), false);
  assert.equal(store.remove('alice'), false);
  assert.throws(() => store.save('alice', { fn: () => {} }), TypeError);
  assert.equal(store.save('bob', 'opaque-string').present, true);
});

await test('回调凭据仓占位（CallbackCredentialStore）与工厂', async () => {
  const disk = new Map();
  const store = createCallbackCredentialStore({
    storeName: 'test-disk',
    save: (id, cred) => disk.set(id, JSON.stringify(cred)),
    load: (id) => (disk.has(id) ? JSON.parse(disk.get(id)) : null),
    remove: (id) => disk.delete(id),
    now: () => 777,
  });
  assert.ok(store instanceof CallbackCredentialStore);
  const saved = store.save('alice', { token: 'CB-SECRET-1', refreshToken: 'CB-REFRESH-1' });
  assert.equal(saved.present, true);
  assert.equal(saved.store, 'test-disk');
  assert.equal(saved.updatedAt, 777);
  assertNoSecrets(saved, ['CB-SECRET-1', 'CB-REFRESH-1'], 'callback save');
  assert.equal(store.has('alice'), true);
  assert.equal(store.has('bob'), false);
  let seen = null;
  const res = store.withCredential('alice', (cred) => { seen = cred.token; return cred; });
  assert.deepEqual(res, { used: true });
  assert.equal(seen, 'CB-SECRET-1');
  assertNoSecrets(store.describe('alice'), ['CB-SECRET-1'], 'callback describe');
  assert.equal(store.remove('alice'), true);
  assert.equal(store.has('alice'), false);
  assert.deepEqual(store.withCredential('alice', () => { throw new Error('不应被调用'); }), { used: false });
  // 必须有 save/load
  assert.throws(() => new CallbackCredentialStore({ save: () => {} }), TypeError);
  assert.throws(() => new CallbackCredentialStore({ load: () => null }), TypeError);
  assert.throws(() => store.save('alice', { fn: () => {} }), TypeError);
});

await test('多账号隔离：独立会话/二维码/凭据，互不影响', async () => {
  const manager = new NativeQQSessionManager({
    createDriver: (accountId) => new MockNativeProtocolDriver({
      accountId,
      selfId: accountId === 'alice' ? 11001 : 22002,
      nickname: accountId === 'alice' ? 'Alice' : 'Bob',
      secretPrefix: 'acct-secret',
    }),
  });
  assert.equal(manager.size, 0);
  assert.equal(manager.getSession('alice'), null);
  assert.equal(manager.getDriver('alice'), null);
  const s1 = manager.ensureSession('alice');
  const s2 = manager.ensureSession('bob');
  assert.ok(s1 instanceof NativeQQSession);
  assert.equal(manager.ensureSession('alice'), s1, '同一账号应复用会话');
  assert.equal(manager.size, 2);
  assert.deepEqual(manager.listAccounts(), ['alice', 'bob']);
  assert.equal(manager.getSession('alice'), s1);
  assert.equal(manager.getSession('bob'), s2);
  assert.notEqual(s1, s2);
  assert.notEqual(manager.getDriver('alice'), manager.getDriver('bob'));
  assert.equal(manager.getDriver('alice').accountId, 'alice');
  assert.equal(manager.getDriver('bob').accountId, 'bob');
  assert.throws(() => normalizeAccountId(null), TypeError);

  const b1 = createNativeQQBackend({ session: s1 });
  const b2 = createNativeQQBackend({ session: s2 });
  assert.equal(b1.accountId, 'alice');
  assert.equal(b2.accountId, 'bob');
  assert.notEqual(b1.driver, b2.driver);
  const tokens = [];
  b1.driver.onEvent((evt) => {
    if (evt.type === 'login' && evt.status === 'success' && evt.credential) tokens.push(evt.credential.token);
  });
  b2.driver.onEvent((evt) => {
    if (evt.type === 'login' && evt.status === 'success' && evt.credential) tokens.push(evt.credential.token);
  });
  assert.equal((await b1.start()).ok, true);
  assert.equal((await b2.start()).ok, true);

  // 只登录 alice
  assert.equal((await b1.beginQrLogin()).ok, true);
  assert.ok(b1.getState().qr.qrId.includes('alice'));
  assert.equal(b1.driver.simulateScan().ok, true);
  assert.equal(b1.driver.simulateConfirm().ok, true);
  assert.equal(b1.driver.simulateLoginSuccess().ok, true);
  assert.equal(s1.state, 'online');
  assert.equal(s2.state, 'idle', 'bob 会话必须保持独立');
  assert.equal(b1.getState().selfId, 11001);
  assert.equal(b1.getState().nickname, 'Alice');
  assert.equal((await b1.request('get_login_info')).data.nickname, 'Alice');
  assertFailureShape(await b2.request('get_friend_list'), N.LOGIN_REQUIRED, 'bob not logged in');
  assertFailureShape(b2.driver.simulateScan(), N.QR_STATE, 'bob scan without qr');
  assert.equal(s2.state, 'idle');
  assert.equal(s1.credentialStatus().present, true);
  assert.equal(s2.credentialStatus().present, false);

  // 再登录 bob
  assert.equal((await b2.beginQrLogin()).ok, true);
  assert.ok(b2.getState().qr.qrId.includes('bob'));
  assert.equal(s1.state, 'online', 'bob 获取二维码不影响 alice 在线');
  assert.equal(b1.getState().selfId, 11001);
  // alice 已在线，没有待扫码的码：对 alice 驱动再扫码不会影响 bob 的二维码
  assertFailureShape(b1.driver.simulateScan(), N.QR_STATE, 'alice already online');
  assert.equal(s2.state, 'qr-ready');
  assert.equal(s1.state, 'online');
  assert.equal(b2.driver.simulateScan().ok, true);
  assert.equal(s2.state, 'scanned', 'alice 的驱动事件不影响 bob 会话');
  assert.equal(b2.driver.simulateConfirm().ok, true);
  assert.equal(b2.driver.simulateLoginSuccess().ok, true);
  assert.equal(s2.state, 'online');
  assert.equal((await b2.request('get_login_info')).data.nickname, 'Bob');
  assert.equal((await b1.request('get_login_info')).data.nickname, 'Alice');

  // 凭据按账号隔离：token 前缀/账号互不串；公开状态均不含明文
  assert.equal(tokens.length, 2);
  assert.notEqual(tokens[0], tokens[1]);
  assert.ok(tokens[0].includes('alice'));
  assert.ok(tokens[1].includes('bob'));
  assertNoSecrets([b1.getState(), b1.session.getState(), s1.credentialStatus(), await b1.health()], tokens, 'alice public');
  assertNoSecrets([b2.getState(), b2.session.getState(), s2.credentialStatus(), await b2.health()], tokens, 'bob public');

  // 停止 alice 不影响 bob
  assert.equal((await b1.stop()).ok, true);
  assert.equal(s1.state, 'stopped');
  assert.equal(s2.state, 'online');
  assert.equal((await b2.request('get_status')).data.online, true);
  assert.equal(manager.removeSession('alice'), true);
  assert.equal(manager.getSession('alice'), null);
  assert.equal(manager.getSession('bob'), s2);
  b1.dispose();
  b2.dispose();
  await b2.stop();
  b2.dispose();
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. 与现有 QqRuntimeCore / 事件总线的最小接入
// ─────────────────────────────────────────────────────────────────────────────

await test('现有 QqRuntimeCore 可直接承载 NativeQQBackend（createNativeQQCore，不改 engine.js）', async () => {
  const backend = createNativeQQBackend({ accountId: '10001' });
  const core = createNativeQQCore({ backend });
  assert.equal(core.status().running, false);
  assert.equal(core.status().kind, 'native');
  const pre = await core.request('get_status');
  assert.equal(pre.ok, false);
  assert.equal(pre.code, C.NOT_STARTED);

  const started = await core.start();
  assert.equal(started.ok, true, `core.start 应成功：${JSON.stringify(started)}`);
  assert.equal(core.status().running, true);
  const st = await core.request('get_status');
  assert.equal(st.ok, true, `core.request(get_status) 应成功：${JSON.stringify(st)}`);
  assert.equal(st.data.online, false, 'core 放行 get_status，但应如实报告未登录');

  // 未登录：经 core 的声明能力应放行到后端，返回结构化的 LOGIN_REQUIRED
  const li = await core.request('get_login_info');
  assert.equal(li.ok, false);
  assert.equal(li.code, N.LOGIN_REQUIRED);
  assert.equal(typeof li.hint, 'string');

  // 通过 core 调用未声明能力 → core 能力门禁拦截（QQ_RUNTIME_UNSUPPORTED_CAPABILITY）
  const unsupported = await core.request('send_like', { user_id: 30001 }, { allowUnknown: true });
  assert.equal(unsupported.ok, false);
  assert.ok([C.UNSUPPORTED_CAPABILITY, N.UNSUPPORTED_CAPABILITY].includes(unsupported.code), `未声明能力应被门禁拒绝，实际 code=${unsupported.code}`);
  assert.equal(typeof unsupported.hint, 'string');

  // 登录后通过 core 发送消息，事件也从 core 总线流出
  assert.equal((await backend.beginQrLogin()).ok, true);
  assert.equal(backend.driver.simulateScan().ok, true);
  assert.equal(backend.driver.simulateConfirm().ok, true);
  assert.equal(backend.driver.simulateLoginSuccess().ok, true);
  const coreEvents = [];
  core.on('event', (evt) => coreEvents.push(evt));
  assert.equal((await core.request('get_login_info')).data.user_id, 10001);
  const sendRes = await core.request('send_private_msg', { user_id: 30001, message: '经 core 发送' });
  assert.equal(sendRes.ok, true, `经 core 发送应成功：${JSON.stringify(sendRes)}`);
  assert.equal(backend.driver.getSent()[0].text, '经 core 发送');
  backend.driver.simulateGroupMessage({ group_id: 20001, user_id: 30002, text: '经 core 入站' });
  assert.ok(coreEvents.some((e) => e.post_type === 'message' && e.message_type === 'group' && e.raw_message === '经 core 入站'));
  assert.ok(!JSON.stringify(coreEvents).includes('mock-secret'), 'core 事件总线不得出现凭据');
  const stopped = await core.stop();
  assert.equal(stopped.ok, true);
  backend.dispose();
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. Mock 延迟注入
// ─────────────────────────────────────────────────────────────────────────────

await test('Mock 驱动支持延迟注入（latencyMs / setLatency）且不改变结果', async () => {
  const backend = createNativeQQBackend({ accountId: 'slow', driverOptions: { latencyMs: 35 } });
  const driver = backend.driver;
  assert.equal(driver.latencyMs, 35);
  assert.equal((await backend.start()).ok, true);
  const t0 = performance.now();
  const res = await backend.beginQrLogin();
  const elapsed = performance.now() - t0;
  assert.equal(res.ok, true);
  assert.ok(elapsed >= 25, `beginQrLogin 应至少等待约 35ms 的模拟延迟，实测 ${elapsed.toFixed(1)}ms`);
  assert.equal(backend.session.state, 'qr-ready');
  driver.setLatency(0);
  assert.equal(driver.latencyMs, 0);
  const t1 = performance.now();
  for (let i = 0; i < 5; i += 1) assert.equal((await backend.pollQrLogin()).ok, true);
  const fast = performance.now() - t1;
  assert.ok(fast < 200, `setLatency(0) 后应即时返回，实测 ${fast.toFixed(1)}ms`);
  assert.throws(() => driver.setLatency(-1), RangeError);
  assert.throws(() => driver.setLatency(Number.NaN), RangeError);
  await backend.stop();
  backend.dispose();
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. 源码卫生：只新增文件，不引用真实网络/子进程/用户目录
// ─────────────────────────────────────────────────────────────────────────────

await test('native 骨架文件存在且不含真实网络/子进程/用户目录访问', async () => {
  const dir = path.join(REPO, 'src', 'qq-native');
  for (const f of ['index.js', 'capabilities.js', 'protocol.js', 'session.js', 'backend.js']) {
    assert.ok(fs.existsSync(path.join(dir, f)), `缺少 ${f}`);
  }
  assert.ok(fs.existsSync(path.join(REPO, 'scripts', 'test-qq-native-skeleton.mjs')));
  for (const f of ['index.js', 'capabilities.js', 'protocol.js', 'session.js', 'backend.js']) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/node:https?|require\(['"]https?['"]\)|from ['"]https?['"]/.test(src), `${f} 不应包含网络访问`);
    assert.ok(!/node:child_process|execSync|spawnSync|\.spawn\(/.test(src), `${f} 不应启动子进程`);
    assert.ok(!/(from|require\()\s*['"][^'"]*snowluma/i.test(src), `${f} 不应引用 SnowLuma 运行时`);
    assert.ok(!/process\.env\./.test(src), `${f} 不应读取环境凭据`);
  }
  const idx = fs.readFileSync(path.join(dir, 'index.js'), 'utf8');
  assert.ok(!/engine-bot|from '\.\.\/qq-runtime\/engine\.js'/.test(idx), 'native 骨架不应改动/依赖 engine.js 门面');
});

console.log(`\n# native QQ skeleton: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
