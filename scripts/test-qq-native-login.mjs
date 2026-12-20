/**
 * W1-08 — Native QQ 登录状态机契约测试（全离线，只用 MockNativeProtocolDriver）。
 *
 * 覆盖：idle → qr-ready → scanned → confirmed → logged-in 全轨迹、单次消费、
 * 提前登录成功/重复 confirm/旧码事件、过期定时器（自动过期 + 事件竞态）、
 * 取消/拒绝/登录失败/踢线、ACCOUNT_MISMATCH 不覆盖旧凭据、confirmAccountSwitch、
 * 重启/取消/刷新后无残留定时器、late event 不复活、logout 撤销、凭据/二维码不泄露。
 *
 * 运行：node scripts/test-qq-native-login.mjs
 */
import assert from 'node:assert/strict';

import {
  MockNativeProtocolDriver,
  NativeQQSession,
  MemoryCredentialStore,
  createNativeQQBackend,
  NATIVE_CODES as N,
} from '../src/qq-native/index.js';
import { QQ_RUNTIME_CODES as C } from '../src/qq-runtime/adapter.js';
import {
  AUTH_ERROR_CODES as A,
  AUTH_FAILURE_DEFAULTS,
  AUTH_LIFECYCLE_STATES,
  AUTH_LOGIN_STATES,
  AUTH_LOGIN_STATE_EVENT,
  AUTH_LOGIN_TRANSITIONS,
  authFail,
  canAuthLoginTransition,
  createLoginStateEvent,
  identityExpectation,
  legacySessionStateToLoginState,
  sameAuthError,
  toAuthError,
  toAuthFailure,
} from '../src/qq-native/auth/state.js';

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

// ── 断言辅助 ──────────────────────────────────────────────────────────────

/** 规范失败对象：strict {ok:false, code, error, hint}，三个可读字段非空。 */
function assertAuthFailure(result, expectedCode, label = '') {
  const prefix = label ? `[${label}] ` : '';
  assert.ok(result && typeof result === 'object', `${prefix}失败结果必须是对象`);
  assert.deepEqual(Object.keys(result).sort(), ['code', 'error', 'hint', 'ok'], `${prefix}失败对象必须严格四字段`);
  assert.equal(result.ok, false, `${prefix}ok 必须为 false`);
  assert.equal(result.code, expectedCode, `${prefix}code 应为 ${expectedCode}`);
  assert.equal(typeof result.error, 'string', `${prefix}error 必须是字符串`);
  assert.ok(result.error.trim().length > 0, `${prefix}error 不能为空`);
  assert.equal(typeof result.hint, 'string', `${prefix}hint 必须是字符串`);
  assert.ok(result.hint.trim().length > 0, `${prefix}hint 不能为空`);
}

/** 快照里的 lastAuthError：strict {code,error,hint}。 */
function assertAuthErrorShape(err, expectedCode, label = '') {
  const prefix = label ? `[${label}] ` : '';
  assert.ok(err && typeof err === 'object', `${prefix}lastAuthError 必须是对象`);
  assert.deepEqual(Object.keys(err).sort(), ['code', 'error', 'hint'], `${prefix}lastAuthError 必须严格三字段`);
  assert.equal(err.code, expectedCode, `${prefix}lastAuthError.code 应为 ${expectedCode}`);
  assert.ok(typeof err.error === 'string' && err.error.trim().length > 0, `${prefix}lastAuthError.error 不能为空`);
  assert.ok(typeof err.hint === 'string' && err.hint.trim().length > 0, `${prefix}lastAuthError.hint 不能为空`);
}

/**
 * 旧 native 失败对象：driver 返回/poll 返回是四字段 {ok:false,code,error,hint}；
 * session.lastError 只是三字段 {code,error,hint}（skeleton 要求严格这个形状）。
 */
function assertLegacyFailure(result, expectedCode, label = '') {
  const prefix = label ? `[${label}] ` : '';
  if (result && typeof result === 'object' && Object.prototype.hasOwnProperty.call(result, 'ok')) {
    assertAuthFailure(result, expectedCode, label);
    return;
  }
  assert.ok(result && typeof result === 'object', `${prefix}lastError 必须是对象`);
  assert.deepEqual(Object.keys(result).sort(), ['code', 'error', 'hint'], `${prefix}lastError 必须严格三字段`);
  assert.equal(result.code, expectedCode, `${prefix}lastError.code 应为 ${expectedCode}`);
  assert.ok(typeof result.error === 'string' && result.error.trim().length > 0, `${prefix}lastError.error 不能为空`);
  assert.ok(typeof result.hint === 'string' && result.hint.trim().length > 0, `${prefix}lastError.hint 不能为空`);
}

function assertNoSecrets(value, secrets, label) {
  const text = JSON.stringify(value);
  for (const secret of secrets) {
    assert.ok(typeof secret === 'string' && secret.length > 0, `${label}: 测试密钥必须非空`);
    assert.ok(!text.includes(secret), `${label}: 不得泄露凭据（token/refreshToken）`);
  }
}

function readToken(store, accountId) {
  let token = null;
  const r = store.withCredential(accountId, (cred) => { token = cred && typeof cred.token === 'string' ? cred.token : null; });
  assert.equal(r.used, true, '凭据仓里应存在凭据');
  assert.equal(typeof token, 'string', '凭据里应有 token');
  return token;
}

function spyStore(store) {
  const calls = { save: 0, remove: 0 };
  const originalSave = store.save.bind(store);
  const originalRemove = store.remove.bind(store);
  store.save = (...args) => { calls.save += 1; return originalSave(...args); };
  store.remove = (...args) => { calls.remove += 1; return originalRemove(...args); };
  return calls;
}

// ── 假时钟（同时供驱动与会话使用，保证 #clockCoherent 为真） ────────────────

function makeClock(start = 10_000_000) {
  let now = start;
  let seq = 0;
  const timers = new Map();
  const clock = {
    now: () => now,
    setTimeout(fn, ms) {
      seq += 1;
      timers.set(seq, { at: now + Math.max(0, Number(ms) || 0), fn, seq });
      return seq;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    pending: () => timers.size,
    /** 只拨快时钟，不触发到期 timer（模拟事件先于 timer 到达的竞态）。 */
    add(ms) {
      assert.ok(Number.isFinite(ms) && ms >= 0, 'clock.add(ms) 需要非负有限数');
      now += ms;
    },
    /** 运行所有 at <= now 的 timer，按注册顺序重试直到没有到期项。 */
    runDue() {
      let guard = 0;
      for (;;) {
        guard += 1;
        assert.ok(guard < 1000, 'runDue 迭代过多，疑似 timer 自我重排死循环');
        const due = [...timers.values()].filter((t) => t.at <= now).sort((a, b) => a.at - b.at || a.seq - b.seq);
        if (due.length === 0) break;
        for (const t of due) {
          if (!timers.has(t.seq)) continue;
          timers.delete(t.seq);
          t.fn();
        }
      }
    },
    /** 拨快并运行。 */
    advance(ms) {
      clock.add(ms);
      clock.runDue();
    },
  };
  return clock;
}

/**
 * 用真实 backend 外壳 + 注入时钟的 session/driver，覆盖 backend 的事件接线。
 * 不传 expectedSelfId 时不绑定显式期望（首次成功登录后 boundSelfId 才生效）。
 */
function makeRig(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const clock = opts.clock ?? makeClock();
  const accountId = opts.accountId ?? 'acct';
  const store = opts.credentialStore ?? new MemoryCredentialStore({ now: clock.now });
  const driver = opts.driver ?? new MockNativeProtocolDriver({
    accountId,
    selfId: opts.selfId ?? 10001,
    nickname: opts.nickname ?? 'FakeNick',
    now: clock.now,
    qrTtlMs: opts.qrTtlMs ?? 1000,
    autoLogin: false,
  });
  const session = new NativeQQSession({
    accountId,
    driver,
    now: clock.now,
    credentialStore: store,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    expectedSelfId: opts.expectedSelfId,
  });
  const backend = createNativeQQBackend({ session });
  const loginEvents = [];
  const snapshots = [];
  const off1 = session.onLoginState((evt) => { loginEvents.push(evt); });
  const off2 = session.onChange((snap) => { snapshots.push(snap); });
  const rig = {
    clock, store, driver, session, backend, loginEvents, snapshots,
    async dispose() {
      off1();
      off2();
      try { await backend.stop(); } catch { /* 清理失败不影响测试结论 */ }
      backend.dispose();
      session.dispose();
    },
  };
  return rig;
}

async function startRig(rig) {
  const r = await rig.backend.start();
  assert.equal(r.ok, true, 'backend.start 应成功');
  return r;
}

/** 用驱动事件把当前二维码推进到 confirmed（不登录）。 */
function scanAndConfirm(rig) {
  const scan = rig.driver.simulateScan();
  assert.equal(scan.ok, true, 'simulateScan 应成功');
  const confirm = rig.driver.simulateConfirm();
  assert.equal(confirm.ok, true, 'simulateConfirm 应成功');
  assert.equal(rig.session.state, 'confirmed');
}

/** 从 qr-ready 一路登录到 logged-in，返回成功后的快照。 */
function loginWithDriver(rig) {
  scanAndConfirm(rig);
  const success = rig.driver.simulateLoginSuccess();
  assert.equal(success.ok, true, 'simulateLoginSuccess（驱动侧）应成功');
  return rig.session.getState();
}

function eventPath(events) {
  return events.map((e) => `${e.from}>${e.to}`);
}

// ── 1. 契约词汇 / 迁移表 / 纯函数 ───────────────────────────────────────────

await test('auth/state.js：8 态迁移表、错误码命名空间、authFail/toAuthFailure/identityExpectation', () => {
  assert.deepEqual([...AUTH_LOGIN_STATES].sort(), ['confirmed', 'expired', 'failed', 'idle', 'logged-in', 'logged-out', 'qr-ready', 'scanned']);
  assert.ok(Array.isArray(AUTH_LIFECYCLE_STATES) && AUTH_LIFECYCLE_STATES.includes('running') && AUTH_LIFECYCLE_STATES.includes('stopped'));
  assert.equal(AUTH_LOGIN_STATE_EVENT, 'x.surfcore.login_state');

  // 正向路径
  for (const [from, to] of [['idle', 'qr-ready'], ['qr-ready', 'scanned'], ['scanned', 'confirmed'], ['confirmed', 'logged-in'], ['logged-in', 'logged-out'], ['expired', 'qr-ready'], ['failed', 'qr-ready']]) {
    assert.equal(canAuthLoginTransition(from, to), true, `${from} → ${to} 应合法`);
  }
  // 禁止跳步/回退/在途升级
  for (const [from, to] of [['idle', 'logged-in'], ['idle', 'scanned'], ['qr-ready', 'confirmed'], ['scanned', 'logged-in'], ['confirmed', 'scanned'], ['logged-in', 'qr-ready'], ['logged-in', 'logged-in-nowhere'], ['expired', 'scanned'], ['expired', 'confirmed'], ['failed', 'logged-in'], ['logged-out', 'logged-in'], ['stopped', 'idle']]) {
    assert.equal(canAuthLoginTransition(from, to), false, `${from} → ${to} 应非法`);
  }
  // 每个状态都允许幂等自迁移 + 任意态 → logged-out（stop/logout 收口）
  for (const state of AUTH_LOGIN_STATES) {
    assert.equal(canAuthLoginTransition(state, state), true, `${state} 自迁移应合法`);
    assert.ok(AUTH_LOGIN_TRANSITIONS[state].includes('logged-out'), `${state} 应允许收口到 logged-out`);
  }
  // 旧 state → 新 loginState 映射
  assert.equal(legacySessionStateToLoginState('idle'), 'idle');
  assert.equal(legacySessionStateToLoginState('qr-ready'), 'qr-ready');
  assert.equal(legacySessionStateToLoginState('scanned'), 'scanned');
  assert.equal(legacySessionStateToLoginState('confirmed'), 'confirmed');
  assert.equal(legacySessionStateToLoginState('rejected'), 'failed');
  assert.equal(legacySessionStateToLoginState('expired'), 'expired');
  assert.equal(legacySessionStateToLoginState('online'), 'logged-in');
  assert.equal(legacySessionStateToLoginState('stopped'), 'logged-out');
  assert.equal(legacySessionStateToLoginState('failed'), 'failed');
  assert.equal(legacySessionStateToLoginState('nonsense'), 'failed');

  // 所有规范错误码 QQ_RUNTIME_ 前缀 + 默认文案非空
  for (const [key, code] of Object.entries(A)) {
    assert.ok(code.startsWith('QQ_RUNTIME_'), `${key} 必须是 QQ_RUNTIME_* 错误码`);
    const defaults = AUTH_FAILURE_DEFAULTS[code];
    assert.ok(defaults && defaults.error && defaults.hint, `${key} 应有默认可读 error/hint`);
  }
  // 与运行时 adapter 的契约码表对齐（w1-contract）
  for (const key of ['QR_EXPIRED', 'QR_CANCELLED', 'LOGIN_FAILED', 'SESSION_EXPIRED', 'ACCOUNT_MISMATCH', 'LOGIN_REQUIRED', 'VERIFICATION_REQUIRED', 'OFFLINE']) {
    assert.ok(C[key], `adapter.QQ_RUNTIME_CODES 缺少 ${key}`);
    assert.equal(C[key], A[key], `adapter 错误码 ${key} 应与 auth/state.js 一致`);
  }

  // authFail
  const f1 = authFail(A.QR_EXPIRED);
  assertAuthFailure(f1, A.QR_EXPIRED, 'authFail default');
  const f2 = authFail(A.QR_CANCELLED, '  自定义取消文案  ', '  自定义下一步  ');
  assert.equal(f2.error, '自定义取消文案');
  assert.equal(f2.hint, '自定义下一步');
  const f3 = authFail('BOGUS', '', '   ');
  assertAuthFailure(f3, A.LOGIN_FAILED, 'authFail unknown → LOGIN_FAILED');
  assert.ok(authFail(A.QR_EXPIRED, 'x'.repeat(5000)).error.length < 1000, '超长文案应截断');

  // toAuthFailure / toAuthError
  assertAuthFailure(toAuthFailure({ code: N.QR_EXPIRED, error: '旧码过期', hint: '重新扫码' }), A.QR_EXPIRED, 'legacy QR_EXPIRED');
  assert.equal(toAuthFailure({ code: N.QR_EXPIRED, error: '旧码过期' }).error, '旧码过期');
  assertAuthFailure(toAuthFailure({ code: N.LOGIN_REJECTED, error: '拒绝', hint: 'h' }), A.LOGIN_FAILED, 'rejected → LOGIN_FAILED');
  assertAuthFailure(toAuthFailure({ code: N.DISCONNECTED }), A.SESSION_EXPIRED, 'disconnected → SESSION_EXPIRED');
  assertAuthFailure(toAuthFailure({ code: N.NOT_STARTED }), A.NOT_STARTED, 'not started passthrough');
  assertAuthFailure(toAuthFailure({ code: N.DRIVER_FAILED }), A.UPSTREAM_ERROR, 'driver failed → UPSTREAM_ERROR');
  assertAuthFailure(toAuthFailure({ code: N.PROTOCOL_VIOLATION }), A.INVALID_RESPONSE, 'protocol violation → INVALID_RESPONSE');
  assertAuthFailure(toAuthFailure({ code: 'SOMETHING_ELSE' }), A.UPSTREAM_ERROR, 'fallback');
  assertAuthFailure(toAuthFailure(null), A.UPSTREAM_ERROR, 'null fallback');
  assertAuthFailure(toAuthFailure({ code: A.ACCOUNT_MISMATCH, error: '账号不一致', hint: '确认切换' }), A.ACCOUNT_MISMATCH, 'canonical passthrough');
  const e1 = toAuthError({ code: N.QR_EXPIRED, error: '旧码过期', hint: '重新扫码' });
  assert.deepEqual(Object.keys(e1).sort(), ['code', 'error', 'hint']);
  assert.equal(e1.code, A.QR_EXPIRED);
  assert.equal(sameAuthError(e1, { ...e1 }), true);
  assert.equal(sameAuthError(e1, { ...e1, error: '不同' }), false);
  assert.equal(sameAuthError(null, null), true);
  assert.equal(sameAuthError(null, e1), false);

  // identityExpectation
  assert.deepEqual(identityExpectation({ expectedSelfId: '10001', actualSelfId: 10001 }), {
    ok: true, expectedSelfId: '10001', actualSelfId: '10001', boundSelfId: null, hasExpectation: true,
  });
  const mism = identityExpectation({ boundSelfId: '10001', actualSelfId: '20002' });
  assert.equal(mism.ok, false);
  assert.equal(mism.expectedSelfId, '10001');
  assert.equal(mism.actualSelfId, '20002');
  assert.equal(identityExpectation({ expectedSelfId: 30003, boundSelfId: '10001', actualSelfId: 30003 }).ok, true, '显式 expectedSelfId 优先于 boundSelfId');
  assert.equal(identityExpectation({ actualSelfId: 10001 }).ok, true, '无期望时首次登录允许任意合法 QQ 号');
  assert.equal(identityExpectation({ expectedSelfId: '10001', actualSelfId: null }).ok, false, '非法 actual 不得通过');
  assert.equal(identityExpectation({ expectedSelfId: 'abc', actualSelfId: 10001 }).ok, false, '非法 expected 不得通过');

  // createLoginStateEvent
  const ev = createLoginStateEvent({ from: 'idle', to: 'qr-ready', qrId: 'qr-1', reason: 'test', at: 123, accountId: 'acct', attempt: 1, secret: 'MUST_NOT_PASS' });
  assert.equal(Object.isFrozen(ev), true);
  assert.deepEqual(Object.keys(ev).sort(), ['accountId', 'at', 'attempt', 'from', 'qrId', 'reason', 'to', 'type']);
  assert.equal(ev.type, AUTH_LOGIN_STATE_EVENT);
  assert.equal(JSON.stringify(ev).includes('MUST_NOT_PASS'), false, '事件只保留白名单字段');
});

// ── 2. 全流程 + 事件契约 + 凭据不泄露 ────────────────────────────────────────

await test('完整状态轨迹 idle→qr-ready→scanned→confirmed→logged-in；事件字段、attempt 与凭据不泄露', async () => {
  const rig = makeRig({ accountId: 'acct', selfId: 10001, qrTtlMs: 1000 });
  const { session, driver, backend, clock, loginEvents, snapshots } = rig;
  const saves = spyStore(rig.store);
  assert.equal(session.getState().loginState, 'idle');
  assert.equal(session.getState().lifecycle, 'stopped');
  assert.equal(session.getState().attempt, 0);
  await startRig(rig);
  assert.equal(session.getState().lifecycle, 'running');
  assert.equal(session.getState().loginState, 'idle');
  assert.equal(session.getState().expectedSelfId, null);
  assert.equal(session.getState().boundSelfId, null);
  assert.equal(clock.pending(), 0);

  const begin = await backend.beginQrLogin();
  assert.equal(begin.ok, true);
  const qrId = begin.data.qr.qrId;
  assert.equal(begin.data.loginState, 'qr-ready');
  assert.equal(begin.data.state, 'qr-ready');
  assert.equal(begin.data.attempt, 1);
  assert.equal(begin.data.qr.attempt, 1);
  assert.equal(begin.data.qr.expiresAt, clock.now() + 1000);
  assert.equal(clock.pending(), 1, 'qr-ready 应有一个过期定时器');

  // 幂等 begin 不换码、不递增 attempt、不重排事件
  const again = await backend.beginQrLogin();
  assert.equal(again.data.qr.qrId, qrId);
  assert.equal(again.data.attempt, 1);
  assert.equal(clock.pending(), 1);

  assert.equal(driver.simulateScan().ok, true);
  const poll1 = await backend.pollQrLogin();
  assert.equal(poll1.ok, true);
  assert.equal(poll1.data.loginState, 'scanned');
  assert.equal(poll1.data.state, 'scanned');
  assert.equal(clock.pending(), 1, 'scanned 后仍需保留过期定时器');

  assert.equal(driver.simulateConfirm().ok, true);
  const poll2 = await backend.pollQrLogin();
  assert.equal(poll2.ok, true);
  assert.equal(poll2.data.loginState, 'confirmed');
  assert.equal(poll2.data.qr.attempt, 1);
  assert.equal(clock.pending(), 1);
  // confirmed 只是“手机端已确认”，必须等 login success 才 logged-in
  assert.equal(session.state, 'confirmed');
  assert.equal(session.getState().loggedIn, false);
  assert.equal(session.getState().credential.present, false);
  assert.equal(saves.save, 0, 'confirmed 前不得写凭据');

  // 模拟一次提前/伪造的 login success（qr-ready/scanned/confirmed 之外的时机）不应生效
  assert.equal(session.handleDriverEvent({
    type: 'login', status: 'success',
    user: { user_id: 10001, nickname: 'Early' },
    credential: { kind: 'mock-token', token: 'early-secret-token-value', refreshToken: 'early-secret-refresh-value' },
  }), true, 'confirmed 状态下合法 login success 应被消费并转为 online');
  assert.equal(session.state, 'online');
  assert.equal(saves.save, 1, '仅成功登录写一次凭据');

  const st = session.getState();
  assert.equal(st.loginState, 'logged-in');
  assert.equal(st.lifecycle, 'running');
  assert.equal(st.selfId, '10001');
  assert.equal(st.boundSelfId, '10001');
  assert.equal(st.attempt, 1);
  assert.equal(st.lastAuthError, null);
  assert.equal(st.lastError, null);
  assert.equal(st.qr, null);
  assert.equal(st.credential.present, true);
  assert.equal(st.accountMismatch, null);
  assert.equal(clock.pending(), 0, 'online 后不应残留过期定时器');

  // 事件序列严格遵循契约
  assert.deepEqual(eventPath(loginEvents), ['idle>qr-ready', 'qr-ready>scanned', 'scanned>confirmed', 'confirmed>logged-in']);
  for (const evt of loginEvents) {
    assert.equal(evt.type, AUTH_LOGIN_STATE_EVENT);
    assert.equal(evt.accountId, 'acct');
    assert.equal(evt.qrId, qrId, '事件携带触发本次变化的 qrId');
    assert.equal(evt.attempt, 1);
    assert.equal(typeof evt.reason, 'string');
    assert.ok(evt.reason.length > 0, 'reason 不能为空');
    assert.ok(Number.isFinite(evt.at) && evt.at === clock.now(), '事件 at 来自注入时钟');
    assert.equal(Object.isFrozen(evt), true);
  }
  assert.equal(loginEvents[0].reason, 'qr-ready');
  assert.equal(loginEvents[1].reason, 'qr-scanned');
  assert.equal(loginEvents[2].reason, 'qr-confirmed');
  assert.equal(loginEvents[3].reason, 'login-success');
  assert.equal(st.lastLoginEvent.to, 'logged-in');

  // 凭据绝不进入快照/事件
  const token = readToken(rig.store, 'acct');
  let refresh = null;
  rig.store.withCredential('acct', (cred) => { refresh = cred.refreshToken; });
  assert.ok(token.length > 10);
  assert.ok(refresh.length > 10);
  const secrets = [token, refresh, 'early-secret-token-value', 'early-secret-refresh-value'];
  assertNoSecrets(st, secrets, 'session.getState');
  assertNoSecrets(backend.getState(), secrets, 'backend.getState');
  assertNoSecrets(loginEvents, secrets, 'login_state events');
  assertNoSecrets(snapshots, secrets, 'session onChange snapshots');
  // 快照的 qr 字段已清空，且不含 base64 图像
  assert.equal(JSON.stringify(st).includes('data:image'), false, '快照不得包含二维码图像数据');

  // 单次消费：上线后再来一条 login success 事件不改变状态、不再写凭据
  const late = {
    type: 'login', status: 'success', user: { user_id: 10001, nickname: 'Late' },
    credential: { kind: 'mock-token', token: 'late-secret-token-value', refreshToken: 'late-secret-refresh-value' },
  };
  assert.equal(session.handleDriverEvent(late), false, 'online 后重复 login success 必须被忽略');
  assert.equal(session.handleDriverEvent(late), false);
  assert.equal(saves.save, 1, '重复 success 不得重写凭据');
  assert.equal(session.state, 'online');
  assert.ok(readToken(rig.store, 'acct') === token, '旧凭据不被迟到事件覆盖');
  assertNoSecrets(st, [token, refresh, 'late-secret-token-value'], 'after duplicate');
  assert.equal(loginEvents.length, 4, '重复事件不产生新登录态事件');

  await rig.dispose();
  assert.equal(clock.pending(), 0);
});

// ── 3. 提前 success / 旧 qrId success / 单次消费 ─────────────────────────────

await test('提前到达的 login success（qr-ready/scanned/过期）被忽略；旧 qrId 的 success 被忽略', async () => {
  const rig = makeRig({ accountId: 'early', selfId: 10001 });
  const { session, driver, backend } = rig;
  const saves = spyStore(rig.store);
  await startRig(rig);
  assert.equal((await backend.beginQrLogin()).ok, true);
  const qr1 = session.getState().qr.qrId;
  const forged = (qrId, token) => ({
    type: 'login', status: 'success',
    ...(qrId !== undefined ? { qrId } : {}),
    user: { user_id: 10001, nickname: 'Forged' },
    credential: { kind: 'mock-token', token, refreshToken: `${token}-refresh` },
  });

  // 驱动本身也不允许 qr-ready 直接 success
  const direct = driver.simulateLoginSuccess();
  assertLegacyFailure(direct, N.QR_STATE, 'driver rejects login at qr-ready');
  // 即使有 rogue 事件直接打进 session，也不得推进
  assert.equal(session.handleDriverEvent(forged(undefined, 'early-secret-token-a')), false, 'qr-ready 不能直接 logged-in');
  assert.equal(session.state, 'qr-ready');
  assert.equal(session.getState().loginState, 'qr-ready');

  assert.equal(driver.simulateScan().ok, true);
  await backend.pollQrLogin();
  assert.equal(session.handleDriverEvent(forged(undefined, 'early-secret-token-b')), false, 'scanned 不能直接 logged-in');
  assert.equal(session.state, 'scanned');
  assert.equal(session.getState().loginState, 'scanned');

  assert.equal(driver.simulateConfirm().ok, true);
  await backend.pollQrLogin();
  // 错 qrId 的 success 不得消费
  assert.equal(session.handleDriverEvent(forged('qr-other-attempt', 'stale-secret-token-c')), false, 'qrId 不匹配的 success 必须忽略');
  assert.equal(session.state, 'confirmed');
  assert.equal(saves.save, 0, '以上所有被忽略的 success 都不得写凭据');
  assert.equal(session.getState().credential.present, false);
  assert.equal(rig.clock.pending(), 1, 'confirmed 的过期定时器仍在');

  // 正确 qrId + 合法状态才消费
  assert.equal(session.handleDriverEvent(forged(qr1, 'valid-secret-token-d')), true, 'confirmed + 正确 qrId 的 success 应被消费');
  assert.equal(session.state, 'online');
  assert.equal(saves.save, 1);
  assert.ok(readToken(rig.store, 'early') === 'valid-secret-token-d', '凭据应为本次登录返回的凭据');
  assert.equal(rig.clock.pending(), 0);
  assert.deepEqual(eventPath(rig.loginEvents), ['idle>qr-ready', 'qr-ready>scanned', 'scanned>confirmed', 'confirmed>logged-in']);
  assertNoSecrets(rig.loginEvents, ['early-secret-token-a', 'early-secret-token-b', 'stale-secret-token-c', 'valid-secret-token-d'], 'events');
  await rig.dispose();
});

// ── 4. 重复 confirm / 乱序事件幂等 ──────────────────────────────────────────

await test('重复 confirm 幂等；confirmed 后 scanned/ready 降级事件被忽略；不产生重复登录态事件', async () => {
  const rig = makeRig({ accountId: 'dup', selfId: 10001 });
  const { session, driver, backend } = rig;
  await startRig(rig);
  await backend.beginQrLogin();
  const qrId = session.getState().qr.qrId;
  assert.equal(driver.simulateScan().ok, true);
  await backend.pollQrLogin();
  assert.equal(driver.simulateConfirm().ok, true);
  await backend.pollQrLogin();
  const before = rig.loginEvents.length;
  assert.equal(before, 3);

  // 驱动第二次 confirm 自身失败（状态不对）
  assertLegacyFailure(driver.simulateConfirm(), N.QR_STATE, 'driver duplicate confirm');
  // 同一个 confirm 事件重复投递 → _applyQrStatus 幂等：状态仍 confirmed、attempt 不变、无新事件
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'dup', qrId, status: 'confirmed', expiresAt: rig.clock.now() + 1000 }), true, '重复 confirm 事件幂等接受');
  assert.equal(session.state, 'confirmed');
  assert.equal(session.getState().loginState, 'confirmed');
  assert.equal(session.getState().attempt, 1);
  assert.equal(rig.loginEvents.length, before, '同态重复事件不得再发 login_state');

  // 乱序的 scanned / ready 不得把 confirmed 降级
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'dup', qrId, status: 'scanned', expiresAt: rig.clock.now() + 1000 }), false, 'confirmed → scanned 必须拒绝');
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'dup', qrId, status: 'ready', expiresAt: rig.clock.now() + 1000 }), false, 'confirmed 上 ready 必须忽略');
  assert.equal(session.state, 'confirmed');
  assert.equal(session.getState().loginState, 'confirmed');
  assert.equal(rig.loginEvents.length, before);

  // 旧码事件（已不在活动态）不匹配 qrId 也不推进
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'dup', qrId: 'stale-qr-id', status: 'expired' }), false);
  assert.equal(session.state, 'confirmed');

  // 正常消费一次后，再来一次 success 的事件被忽略（单次消费）
  assert.equal(driver.simulateLoginSuccess().ok, true);
  assert.equal(session.state, 'online');
  const after = rig.loginEvents.length;
  assert.equal(after, before + 1);
  assert.equal(session.handleDriverEvent({ type: 'login', status: 'success', qrId, user: { user_id: 10001, nickname: 'Dup' }, credential: { token: 'dup-secret-token-x' } }), false);
  assert.equal(rig.loginEvents.length, after);
  assert.equal(readToken(rig.store, 'dup').startsWith('mock-secret-'), true, '凭据仍来自首次正常登录');
  await rig.dispose();
});

// ── 5. 过期定时器：自动过期、过期后 confirm / success 不接受、重新取码 ──────

await test('过期定时器自动把 qr-ready/scanned/confirmed 收口为 expired；过期后 confirm/success 不接受；重取新码 attempt+1', async () => {
  const rig = makeRig({ accountId: 'ttl', selfId: 10001, qrTtlMs: 1000 });
  const { session, driver, backend, clock } = rig;
  const saves = spyStore(rig.store);
  await startRig(rig);
  await backend.beginQrLogin();
  const qr1 = session.getState().qr.qrId;
  assert.equal(clock.pending(), 1);
  assert.equal(driver.simulateScan().ok, true);
  await backend.pollQrLogin();
  assert.equal(driver.simulateConfirm().ok, true);
  await backend.pollQrLogin();
  assert.equal(session.state, 'confirmed');

  clock.advance(1000);
  assert.equal(clock.pending(), 0, '过期 timer 触发后应自行清空');
  assert.equal(session.state, 'expired');
  assert.equal(session.getState().loginState, 'expired');
  assertLegacyFailure(session.lastError, N.QR_EXPIRED, 'legacy lastError');
  assertAuthErrorShape(session.getState().lastAuthError, A.QR_EXPIRED, 'canonical lastAuthError');
  assert.equal(session.getState().lastAuthError.hint.includes('beginQrLogin'), true);
  assert.equal(session.getState().qr.status, 'expired');
  assert.equal(session.getState().qr.qrId, qr1);
  assert.equal(session.getState().attempt, 1);
  assert.equal(session.lastError.hint.includes('beginQrLogin'), true);
  assert.equal(rig.loginEvents.at(-1).from, 'confirmed');
  assert.equal(rig.loginEvents.at(-1).to, 'expired');
  assert.equal(rig.loginEvents.at(-1).reason, 'qr-expired');
  assert.equal(session.getState().loggedIn, false);
  assert.equal(saves.save, 0);

  // 过期后旧码 confirm 事件不得复活
  const staleConfirm = { type: 'qr', accountId: 'ttl', qrId: qr1, status: 'confirmed', expiresAt: clock.now() };
  assert.equal(session.handleDriverEvent(staleConfirm), false, '过期后旧码 confirm 应被忽略');
  assert.equal(session.state, 'expired');
  assert.equal(session.getState().loginState, 'expired');
  // 过期后驱动器仍发 login success（rogue）也不接受
  assert.equal(session.handleDriverEvent({
    type: 'login', status: 'success', user: { user_id: 10001, nickname: 'Late' },
    credential: { kind: 'mock-token', token: 'late-after-expiry-secret', refreshToken: 'late-after-expiry-refresh' },
  }), false, '过期后 login success 必须拒绝');
  assert.equal(session.state, 'expired');
  assert.equal(saves.save, 0);
  await rig.dispose();

  // 新 rig：过期后通过 beginQrLogin 重新取码，attempt 递增、新 expiry 重新计时
  const rig2 = makeRig({ accountId: 'ttl2', selfId: 10001, qrTtlMs: 1000 });
  await startRig(rig2);
  await rig2.backend.beginQrLogin();
  const first = rig2.session.getState().qr.qrId;
  rig2.clock.advance(1000);
  assert.equal(rig2.session.state, 'expired');
  assert.equal(rig2.clock.pending(), 0);
  const fresh = await rig2.backend.beginQrLogin();
  assert.equal(fresh.ok, true);
  assert.equal(fresh.data.loginState, 'qr-ready');
  assert.notEqual(fresh.data.qr.qrId, first);
  assert.equal(fresh.data.attempt, 2);
  assert.equal(fresh.data.qr.attempt, 2);
  assert.equal(fresh.data.qr.expiresAt, rig2.clock.now() + 1000);
  assert.equal(fresh.data.lastError, null);
  assert.equal(fresh.data.lastAuthError, null);
  assert.equal(rig2.clock.pending(), 1, '新码应有一个新的过期定时器');
  rig2.clock.advance(500);
  assert.equal(rig2.session.state, 'qr-ready', '新 TTL 未到不得过期');
  rig2.clock.advance(500);
  assert.equal(rig2.session.state, 'expired', '新 TTL 到了应过期');
  assert.equal(rig2.clock.pending(), 0);
  assert.equal(rig2.session.getState().attempt, 2);
  await rig2.dispose();
});

// ── 6. 过期竞态：timer 未运行/未注册时，confirm 或 login success 先到 ──────

await test('竞态：时钟越过 TTL 但定时器尚未触发时，confirm 事件与 login success 都按过期收口（不写凭据）', async () => {
  // 场景 A：scanned 后时钟越过 TTL，旧码 confirm 事件先到（绕过驱动前置检查）
  const rig = makeRig({ accountId: 'raceA', selfId: 10001, qrTtlMs: 1000 });
  const { session, driver, backend, clock } = rig;
  const saves = spyStore(rig.store);
  await startRig(rig);
  await backend.beginQrLogin();
  const qr1 = session.getState().qr.qrId;
  assert.equal(driver.simulateScan().ok, true);
  await backend.pollQrLogin();
  assert.equal(session.state, 'scanned');
  assert.equal(clock.pending(), 1);
  clock.add(1500); // 不 runDue：模拟事件先于 timer 回调到达
  assert.equal(session.state, 'scanned', '未跑 timer 前仍是 scanned');
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'raceA', qrId: qr1, status: 'confirmed', expiresAt: clock.now() }), true, '事件会触发过期收口');
  assert.equal(session.state, 'expired');
  assert.equal(session.getState().loginState, 'expired');
  assertLegacyFailure(session.lastError, N.QR_EXPIRED, 'raceA lastError');
  assertAuthErrorShape(session.getState().lastAuthError, A.QR_EXPIRED, 'raceA lastAuthError');
  assert.equal(rig.loginEvents.at(-1).from, 'scanned');
  assert.equal(rig.loginEvents.at(-1).to, 'expired');
  assert.equal(clock.pending(), 0, '过期收口必须清掉旧 timer');
  assert.equal(saves.save, 0);
  await rig.dispose();

  // 场景 B：confirmed 后时钟越过 TTL，login success 事件先到
  const rig2 = makeRig({ accountId: 'raceB', selfId: 10001, qrTtlMs: 1000 });
  const { session: s2, driver: d2, backend: b2, clock: c2 } = rig2;
  const saves2 = spyStore(rig2.store);
  await startRig(rig2);
  await b2.beginQrLogin();
  scanAndConfirm(rig2);
  assert.equal(s2.state, 'confirmed');
  assert.equal(c2.pending(), 1);
  c2.add(1500);
  const emitted = d2.simulateLoginSuccess();
  assert.equal(emitted.ok, true, '驱动自身不做过期前置检查，会发出 success 事件');
  assert.equal(s2.state, 'expired', '会话必须在 success 到达前发现已过期并拒绝上线');
  assert.equal(s2.getState().loginState, 'expired');
  assertLegacyFailure(s2.lastError, N.QR_EXPIRED, 'raceB lastError');
  assertAuthErrorShape(s2.getState().lastAuthError, A.QR_EXPIRED, 'raceB lastAuthError');
  assert.equal(saves2.save, 0, '过期竞态下不得写凭据');
  assert.equal(s2.getState().credential.present, false);
  assert.equal(s2.getState().selfId, null);
  assert.equal(s2.getState().loggedIn, false);
  assert.equal(c2.pending(), 0, '过期收口后应清掉待触发的旧 timer');
  assert.equal(rig2.loginEvents.at(-1).from, 'confirmed');
  assert.equal(rig2.loginEvents.at(-1).to, 'expired');
  await rig2.dispose();
});

// ── 7. 取消（cancel）与拒绝（reject） ───────────────────────────────────────

await test('取消二维码：legacy idle + 规范 failed/QR_CANCELLED，清 timer，旧码事件不复活，重取新码清 authError', async () => {
  const rig = makeRig({ accountId: 'canc', selfId: 10001 });
  const { session, driver, backend, clock, loginEvents } = rig;
  await startRig(rig);
  await backend.beginQrLogin();
  const qr1 = session.getState().qr.qrId;
  assert.equal(driver.simulateScan().ok, true);
  await backend.pollQrLogin();
  assert.equal(session.state, 'scanned');
  assert.equal(clock.pending(), 1);

  const c1 = await backend.cancelQrLogin();
  assert.equal(c1.ok, true);
  assert.equal(c1.data.state, 'idle');
  assert.equal(c1.data.qr, null);
  assert.equal(session.state, 'idle');
  assert.equal(session.getState().loginState, 'failed');
  assertAuthErrorShape(session.getState().lastAuthError, A.QR_CANCELLED, 'after cancel');
  assert.equal(session.getState().lastAuthError.error.length > 0, true);
  assert.equal(session.getState().lastAuthError.hint.includes('beginQrLogin'), true);
  assert.equal(session.lastError, null, 'legacy lastError 保持 null（兼容旧接口）');
  assert.equal(clock.pending(), 0, '取消后不得残留 timer');
  assert.equal(loginEvents.at(-1).from, 'scanned');
  assert.equal(loginEvents.at(-1).to, 'failed');
  assert.equal(loginEvents.at(-1).reason, 'qr-cancelled');
  assert.equal(loginEvents.at(-1).qrId, qr1);
  const afterCancel = loginEvents.length;

  // 再次 cancel 幂等：不换错、不重发事件、不覆盖 lastAuthError
  const c2 = await backend.cancelQrLogin();
  assert.equal(c2.ok, true);
  assert.equal(c2.data.state, 'idle');
  assert.equal(session.getState().loginState, 'failed');
  assertAuthErrorShape(session.getState().lastAuthError, A.QR_CANCELLED);
  assert.equal(loginEvents.length, afterCancel, '重复 cancel 不得再发 login_state');
  assert.equal(clock.pending(), 0);

  // 取消后旧码事件/旧 success 均不能复活
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'canc', qrId: qr1, status: 'scanned', expiresAt: clock.now() + 1000 }), false);
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'canc', qrId: qr1, status: 'confirmed', expiresAt: clock.now() + 1000 }), false);
  assert.equal(session.handleDriverEvent({ type: 'login', status: 'success', user: { user_id: 10001, nickname: 'Ghost' }, credential: { token: 'ghost-secret-token' } }), false);
  assert.equal(session.state, 'idle');
  assert.equal(session.getState().loginState, 'failed');
  assert.equal(session.getState().credential.present, false);
  const pollAfter = await backend.pollQrLogin();
  assertLegacyFailure(pollAfter, N.QR_STATE, 'poll after cancel');

  // 取消后可重新获取新码：canonical 从 failed → qr-ready，lastAuthError 清空，新 attempt
  const again = await backend.beginQrLogin();
  assert.equal(again.ok, true);
  assert.equal(again.data.state, 'qr-ready');
  assert.equal(again.data.loginState, 'qr-ready');
  assert.equal(again.data.attempt, 2);
  assert.notEqual(again.data.qr.qrId, qr1);
  assert.equal(again.data.lastError, null);
  assert.equal(again.data.lastAuthError, null);
  assert.equal(clock.pending(), 1);
  assert.equal(loginEvents.at(-1).from, 'failed');
  assert.equal(loginEvents.at(-1).to, 'qr-ready');
  assert.equal(again.data.accountMismatch, null);

  // 在 confirmed 时也能取消（qr 仍存在、timer 仍挂）
  assert.equal(driver.simulateScan().ok, true);
  await backend.pollQrLogin();
  assert.equal(driver.simulateConfirm().ok, true);
  await backend.pollQrLogin();
  assert.equal(session.state, 'confirmed');
  assert.equal(clock.pending(), 1);
  const c3 = await backend.cancelQrLogin();
  assert.equal(c3.ok, true);
  assert.equal(session.state, 'idle');
  assert.equal(session.getState().loginState, 'failed');
  assertAuthErrorShape(session.getState().lastAuthError, A.QR_CANCELLED, 'cancel at confirmed');
  assert.equal(loginEvents.at(-1).from, 'confirmed');
  assert.equal(loginEvents.at(-1).to, 'failed');
  assert.equal(clock.pending(), 0);
  await rig.dispose();
});

await test('拒绝（revoke/reject）：failed + LOGIN_FAILED 可读错误，confirm/success 不再推进，可重取新码', async () => {
  const rig = makeRig({ accountId: 'rej', selfId: 10001 });
  const { session, driver, backend, clock } = rig;
  const saves = spyStore(rig.store);
  await startRig(rig);
  await backend.beginQrLogin();
  const qr1 = session.getState().qr.qrId;
  assert.equal(driver.simulateScan().ok, true);
  await backend.pollQrLogin();
  const rej = driver.simulateReject();
  assert.equal(rej.ok, true);
  assert.equal(session.state, 'rejected');
  assert.equal(session.getState().loginState, 'failed');
  assert.equal(session.getState().qr.status, 'rejected');
  assert.equal(session.getState().attempt, 1);
  assert.equal(clock.pending(), 0, 'reject 后不得残留 timer');
  assertLegacyFailure(session.lastError, N.LOGIN_REJECTED, 'legacy rejected');
  assertAuthErrorShape(session.getState().lastAuthError, A.LOGIN_FAILED, 'canonical rejected');
  assert.equal(session.getState().lastAuthError.error.includes('拒绝'), true);
  assert.equal(session.getState().lastAuthError.hint.length > 0, true);
  assert.equal(rig.loginEvents.at(-1).from, 'scanned');
  assert.equal(rig.loginEvents.at(-1).to, 'failed');
  assert.equal(rig.loginEvents.at(-1).reason, 'qr-rejected');

  // 被拒后驱动动作本身失败；session 直接收的 success/confirm 也必须忽略
  assertLegacyFailure(driver.simulateConfirm(), N.QR_STATE, 'confirm after reject');
  assertLegacyFailure(driver.simulateLoginSuccess(), N.QR_STATE, 'login after reject');
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'rej', qrId: qr1, status: 'confirmed', expiresAt: clock.now() + 1000 }), false);
  assert.equal(session.handleDriverEvent({ type: 'login', status: 'success', user: { user_id: 10001, nickname: 'X' }, credential: { token: 'after-reject-secret' } }), false);
  assert.equal(session.state, 'rejected');
  assert.equal(session.getState().loginState, 'failed');
  assert.equal(saves.save, 0);

  // 重取新码 → 新 attempt，normal flow → online
  const again = await backend.beginQrLogin();
  assert.equal(again.ok, true);
  assert.equal(again.data.loginState, 'qr-ready');
  assert.equal(again.data.attempt, 2);
  assert.notEqual(again.data.qr.qrId, qr1);
  assert.equal(again.data.lastError, null);
  assert.equal(again.data.lastAuthError, null);
  loginWithDriver(rig);
  assert.equal(session.state, 'online');
  assert.equal(session.getState().loginState, 'logged-in');
  assert.equal(session.getState().attempt, 2);
  assert.equal(saves.save, 1);
  await rig.dispose();
});

// ── 8. 登录失败 / 踢下线 ────────────────────────────────────────────────────

await test('登录失败事件：failed + LOGIN_FAILED（保留自定义文案）；踢下线：logged-out + SESSION_EXPIRED 并保留 boundSelfId', async () => {
  const rig = makeRig({ accountId: 'fail', selfId: 10001 });
  const { session, driver, backend, clock } = rig;
  await startRig(rig);
  await backend.beginQrLogin();
  assert.equal(driver.simulateScan().ok, true);
  await backend.pollQrLogin();
  assert.equal(driver.simulateConfirm().ok, true);
  await backend.pollQrLogin();
  const failedStep = driver.simulateLoginFailure({ error: '模拟风控拦截', hint: '请稍后再试或重新扫码。' });
  assert.equal(failedStep.ok, true);
  assert.equal(session.state, 'failed');
  assert.equal(session.getState().loginState, 'failed');
  assert.equal(session.lastError.code, N.LOGIN_FAILED);
  assert.equal(session.lastError.error, '模拟风控拦截');
  assert.equal(session.lastError.hint, '请稍后再试或重新扫码。');
  assertAuthErrorShape(session.getState().lastAuthError, A.LOGIN_FAILED, 'login failure');
  assert.equal(session.getState().lastAuthError.error, '模拟风控拦截');
  assert.equal(session.getState().lastAuthError.hint, '请稍后再试或重新扫码。');
  assert.equal(clock.pending(), 0);
  assert.equal(session.getState().credential.present, false);
  assert.equal(rig.loginEvents.at(-1).from, 'confirmed');
  assert.equal(rig.loginEvents.at(-1).to, 'failed');
  assert.equal(rig.loginEvents.at(-1).reason, 'login-failed');

  // 从 failed 重取新码 → 登录成功 → 踢下线
  await backend.beginQrLogin();
  const attempt2 = session.getState().attempt;
  assert.equal(attempt2, 2);
  loginWithDriver(rig);
  assert.equal(session.state, 'online');
  assert.equal(session.getState().boundSelfId, '10001');
  const kick = driver.simulateKick({ error: '测试踢线', hint: '请重新登录。' });
  assert.equal(kick.ok, true);
  assert.equal(session.state, 'failed');
  assert.equal(session.getState().loginState, 'logged-out');
  assert.equal(session.lastError.code, N.DISCONNECTED);
  assert.equal(session.lastError.error, '测试踢线');
  assert.equal(session.lastError.hint, '请重新登录。');
  assertAuthErrorShape(session.getState().lastAuthError, A.SESSION_EXPIRED, 'kicked');
  assert.equal(session.getState().lastAuthError.error, '测试踢线');
  assert.equal(session.getState().lastAuthError.hint, '请重新登录。');
  assert.equal(session.getState().loggedIn, false);
  assert.equal(session.getState().selfId, null);
  assert.equal(session.getState().boundSelfId, '10001', '踢下线后仍保留绑定账号用于再次自检');
  assert.equal(session.getState().attempt, 2);
  assert.equal(clock.pending(), 0);
  assert.equal(rig.loginEvents.at(-1).from, 'logged-in');
  assert.equal(rig.loginEvents.at(-1).to, 'logged-out');
  assert.equal(rig.loginEvents.at(-1).reason, 'disconnected');
  // 踢下线后重复/迟到 success 不行
  assert.equal(session.handleDriverEvent({ type: 'login', status: 'success', user: { user_id: 10001, nickname: 'X' }, credential: { token: 'late-after-kick-secret' } }), false);
  assert.equal(session.state, 'failed');
  // 再次登录同账号（boundSelfId）成功
  await backend.beginQrLogin();
  assert.equal(session.getState().attempt, 3);
  loginWithDriver(rig);
  assert.equal(session.state, 'online');
  assert.equal(session.getState().boundSelfId, '10001');
  await rig.dispose();
});

// ── 9. ACCOUNT_MISMATCH：拒绝且不覆盖旧凭据，确认切换后重启才可登录 ─────────

await test('ACCOUNT_MISMATCH：拒绝上线、不覆盖旧凭据、记录待确认切换；确认后重新登录新账号才写新凭据', async () => {
  const clock = makeClock(20_000_000);
  const store = new MemoryCredentialStore({ now: clock.now });
  const oldCredential = { kind: 'mock-token', token: 'old-account-secret-token-abc', refreshToken: 'old-account-secret-refresh-abc' };
  store.save('acct', oldCredential);
  const rig = makeRig({ accountId: 'acct', selfId: 20002, expectedSelfId: 10001, clock, credentialStore: store });
  const { session, driver, backend } = rig;
  const saves = spyStore(store);
  await startRig(rig);
  assert.equal(session.getState().expectedSelfId, '10001');
  assert.equal(session.getState().boundSelfId, null);

  // 没有待确认切换时调用 confirmAccountSwitch → 可读结构化失败
  assertAuthFailure(session.confirmAccountSwitch(), A.LOGIN_REQUIRED, 'no pending switch');
  assert.equal(session.getState().expectedSelfId, '10001');

  const begin = await backend.beginQrLogin();
  assert.equal(begin.ok, true);
  const qr1 = session.getState().qr.qrId;
  assert.equal(driver.simulateScan().ok, true);
  await backend.pollQrLogin();
  assert.equal(driver.simulateConfirm().ok, true);
  await backend.pollQrLogin();
  assert.equal(session.state, 'confirmed');
  assert.equal(saves.save, 0);

  const successStep = driver.simulateLoginSuccess();
  assert.equal(successStep.ok, true, '驱动侧成功；身份自检由 session 负责拒绝');

  assert.equal(session.state, 'failed');
  assert.equal(session.getState().loginState, 'failed');
  assert.equal(session.getState().loggedIn, false);
  assert.equal(session.getState().selfId, null);
  assertLegacyFailure(session.lastError, A.ACCOUNT_MISMATCH, 'legacy lastError is canonical');
  assertAuthErrorShape(session.getState().lastAuthError, A.ACCOUNT_MISMATCH, 'lastAuthError');
  assert.equal(session.lastError.error.includes('10001'), true);
  assert.equal(session.lastError.error.includes('20002'), true);
  assert.equal(session.lastError.hint.includes('confirmAccountSwitch'), true);
  assert.equal(rig.loginEvents.at(-1).from, 'confirmed');
  assert.equal(rig.loginEvents.at(-1).to, 'failed');
  assert.equal(rig.loginEvents.at(-1).reason, 'account-mismatch');
  assert.equal(rig.clock.pending(), 0);

  // 旧凭据原样保留，save 一次都没发生
  assert.equal(saves.save, 0, 'ACCOUNT_MISMATCH 不得写入新凭据');
  assert.equal(session.getState().credential.present, true);
  let currentTok = null;
  store.withCredential('acct', (cred) => { currentTok = cred.token; });
  assert.ok(currentTok === oldCredential.token, '旧凭据不得被覆盖');

  // 待确认的切换记录（脱敏快照）
  const mismatch = session.getState().accountMismatch;
  assert.equal(mismatch.expectedSelfId, '10001');
  assert.equal(mismatch.actualSelfId, '20002');
  assert.equal(mismatch.attempt, 1);
  assert.equal(mismatch.qrId, qr1);
  assert.equal(mismatch.nickname, 'FakeNick');
  assert.ok(Number.isFinite(mismatch.at));
  assert.equal(session.pendingMismatch.expectedSelfId, '10001');

  // 未确认切换前重启再试一次：仍是 mismatch，旧凭据仍不变
  await backend.stop();
  assert.equal(session.state, 'stopped');
  assert.equal(session.getState().loginState, 'logged-out');
  assert.equal(session.getState().accountMismatch.actualSelfId, '20002', 'stop 不清待确认切换（以便用户之后确认）');
  await backend.start();
  assert.equal(session.state, 'idle');
  assert.equal(session.getState().loginState, 'idle');
  assert.equal(session.getState().expectedSelfId, '10001', '显式期望在重启后保留');
  await backend.beginQrLogin();
  loginWithDriver(rig);
  assert.equal(session.state, 'failed');
  assertAuthErrorShape(session.getState().lastAuthError, A.ACCOUNT_MISMATCH, 'second mismatch');
  assert.equal(saves.save, 0, '确认切换前再次 mismatch 仍不得写凭据');
  assert.ok(readToken(store, 'acct') === oldCredential.token, '旧账号凭据不得被新账号覆盖');

  // 用户确认切换 → expectedSelfId 变为扫码账号；不自动上线
  const confirm = session.confirmAccountSwitch();
  assert.equal(confirm.ok, true);
  assert.equal(confirm.data.expectedSelfId, '20002');
  assert.equal(confirm.data.accountMismatch, null);
  assert.equal(confirm.data.loginState, 'failed');
  assert.equal(session.pendingMismatch, null);
  assert.equal(session.confirmAccountSwitch().ok, false, '确认后不再有待确认切换');
  assert.equal(session.state, 'failed');

  // 重启后重新扫码登录，这次通过自检并写入新凭据
  await backend.stop();
  await backend.start();
  assert.equal(session.getState().expectedSelfId, '20002');
  await backend.beginQrLogin();
  loginWithDriver(rig);
  assert.equal(session.state, 'online');
  assert.equal(session.getState().loginState, 'logged-in');
  assert.equal(session.getState().selfId, '20002');
  assert.equal(session.getState().boundSelfId, '20002');
  assert.equal(session.getState().lastAuthError, null);
  assert.equal(saves.save, 1, '确认切换后成功登录写一次新凭据');
  assert.equal(session.getState().credential.present, true);
  const newToken = readToken(store, 'acct');
  assert.ok(newToken !== oldCredential.token, '确认切换后应写入新凭据');
  assertNoSecrets(rig.loginEvents, [oldCredential.token, oldCredential.refreshToken, newToken], 'mismatch events/snapshots');
  assertNoSecrets(rig.snapshots, [oldCredential.token, oldCredential.refreshToken, newToken], 'mismatch snapshots');
  await rig.dispose();
});

// ── 10. boundSelfId：首次登录后换号（重启）被拒绝 ───────────────────────────

await test('首次登录绑定 selfId；重启后换成另一个 QQ 号被 ACCOUNT_MISMATCH 拒绝，确认切换后可改绑', async () => {
  const rig = makeRig({ accountId: 'bound', selfId: 10001 });
  const { session, driver, backend, clock } = rig;
  await startRig(rig);
  await backend.beginQrLogin();
  loginWithDriver(rig);
  assert.equal(session.state, 'online');
  assert.equal(session.getState().boundSelfId, '10001');
  assert.equal(session.getState().expectedSelfId, null, '未显式配置时 expectedSelfId 保持 null');
  const oldToken = readToken(rig.store, 'bound');

  // 重启后换成另一个账号的驱动身份
  await backend.stop();
  assert.equal(session.getState().boundSelfId, '10001', 'stop 不清 boundSelfId');
  driver.self = Object.freeze({ user_id: 20002, nickname: 'Another' });
  await backend.start();
  await backend.beginQrLogin();
  scanAndConfirm(rig);
  const step = driver.simulateLoginSuccess();
  assert.equal(step.ok, true);
  assert.equal(session.state, 'failed');
  assertAuthErrorShape(session.getState().lastAuthError, A.ACCOUNT_MISMATCH, 'bound mismatch');
  assert.equal(session.lastError.error.includes('10001'), true);
  assert.equal(session.lastError.error.includes('20002'), true);
  assert.equal(session.getState().accountMismatch.expectedSelfId, '10001');
  assert.equal(session.getState().accountMismatch.actualSelfId, '20002');
  assert.ok(readToken(rig.store, 'bound') === oldToken, '旧账号凭据不得被新账号覆盖');
  assert.equal(clock.pending(), 0);

  // 用户确认切换 → 重启 → 新账号登录成功并绑定新账号
  assert.equal(session.confirmAccountSwitch().ok, true);
  assert.equal(session.getState().expectedSelfId, '20002');
  await backend.stop();
  await backend.start();
  await backend.beginQrLogin();
  loginWithDriver(rig);
  assert.equal(session.state, 'online');
  assert.equal(session.getState().selfId, '20002');
  assert.equal(session.getState().boundSelfId, '20002');
  assert.equal(session.getState().expectedSelfId, '20002');
  const newToken = readToken(rig.store, 'bound');
  assert.ok(newToken !== oldToken, '新账号登录后凭据应更新');
  assert.equal(rig.loginEvents.at(-1).from, 'confirmed');
  assert.equal(rig.loginEvents.at(-1).to, 'logged-in');
  await rig.dispose();
});

// ── 11. 定时器不残留：刷新 / 取消 / stop / restart / 登录成功 ────────────────

await test('定时器账本：begin 1 个 → refresh 换新只留 1 个 → 取消/停止归零 → 重启无旧 timer 复活', async () => {
  const rig = makeRig({ accountId: 'timers', selfId: 10001, qrTtlMs: 1000 });
  const { session, driver, backend, clock } = rig;
  await startRig(rig);
  assert.equal(clock.pending(), 0, 'start 后无 timer');
  const b1 = await backend.beginQrLogin();
  const qr1 = b1.data.qr.qrId;
  assert.equal(b1.data.attempt, 1);
  assert.equal(clock.pending(), 1);

  // 距第一次过期还剩 600ms 时强制刷新。
  // 说明：MockNativeProtocolDriver 的 qr.create 没有实现 refresh 参数（活动码未过期就返回当前码），
  // 所以这里把驱动侧当前码作废，模拟上游换发了一张新码。
  clock.add(400);
  driver._qr = null;
  const b2 = await backend.beginQrLogin({ refresh: true });
  assert.equal(b2.ok, true);
  assert.equal(b2.data.state, 'qr-ready');
  assert.notEqual(b2.data.qr.qrId, qr1);
  assert.equal(b2.data.attempt, 2);
  assert.equal(b2.data.qr.expiresAt, clock.now() + 1000);
  assert.equal(clock.pending(), 1, 'refresh 后旧 timer 必须被清掉，只留新码的 1 个');

  // 走到旧码本来会过期的时间点：新码仍有效
  clock.advance(700);
  assert.equal(session.state, 'qr-ready', '旧码的 timer 不得把新码过期');
  assert.equal(clock.pending(), 1);
  clock.advance(300);
  assert.equal(session.state, 'expired', '新码到期后应过期');
  assert.equal(clock.pending(), 0);

  // 刷新后的旧 qrId 事件不能推进新码
  const freshBegin = await backend.beginQrLogin();
  assert.equal(freshBegin.data.attempt, 3);
  const qr3 = freshBegin.data.qr.qrId;
  assert.equal(clock.pending(), 1);
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'timers', qrId: qr1, status: 'confirmed', expiresAt: clock.now() + 999 }), false);
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'timers', qrId: b2.data.qr.qrId, status: 'confirmed', expiresAt: clock.now() + 999 }), false);
  assert.equal(session.state, 'qr-ready');

  // 取消 → 0
  const c = await backend.cancelQrLogin();
  assert.equal(c.ok, true);
  assert.equal(clock.pending(), 0);
  assert.equal(c.data.loginState, 'failed');
  assert.equal(c.data.lastAuthError.code, A.QR_CANCELLED);

  // 重新 begin（1）→ stop（0）→ 拨快过期 → 不复活
  const b4 = await backend.beginQrLogin();
  assert.equal(b4.data.attempt, 4);
  assert.equal(clock.pending(), 1);
  const stop = await backend.stop();
  assert.equal(stop.ok, true);
  assert.equal(clock.pending(), 0, 'stop 必须清掉过期 timer');
  assert.equal(session.state, 'stopped');
  assert.equal(session.getState().loginState, 'logged-out');
  assert.equal(session.getState().lastAuthError, null);
  assert.equal(session.getState().lifecycle, 'stopped');
  const evCountBefore = rig.loginEvents.length;
  clock.advance(5000);
  assert.equal(session.state, 'stopped', '停止后旧 timer 不得复活状态');
  assert.equal(rig.loginEvents.length, evCountBefore);

  // 重启：state idle/loginState idle；旧码事件被忽略；新码正常计时
  await backend.start();
  assert.equal(session.state, 'idle');
  assert.equal(session.getState().loginState, 'idle');
  assert.equal(session.getState().lifecycle, 'running');
  assert.equal(clock.pending(), 0);
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'timers', qrId: qr3, status: 'scanned', expiresAt: clock.now() + 1000 }), false);
  assert.equal(session.state, 'idle');
  const b5 = await backend.beginQrLogin();
  assert.equal(b5.data.attempt, 5);
  assert.equal(clock.pending(), 1);
  loginWithDriver(rig);
  assert.equal(session.state, 'online');
  assert.equal(clock.pending(), 0, '登录成功后过期 timer 必须清掉');
  assert.equal(session.getState().lifecycle, 'running');
  await rig.dispose();
  assert.equal(clock.pending(), 0);
});

// ── 12. 停止/重启后的迟到事件 ────────────────────────────────────────────────

await test('stop 后（含重启）迟到 qr / login success 事件不复活会话；旧码不污染新码', async () => {
  const rig = makeRig({ accountId: 'late', selfId: 10001 });
  const { session, driver, backend, clock } = rig;
  const saves = spyStore(rig.store);
  await startRig(rig);
  await backend.beginQrLogin();
  const qr1 = session.getState().qr.qrId;
  assert.equal(driver.simulateScan().ok, true);
  await backend.pollQrLogin();
  assert.equal(session.state, 'scanned');
  await backend.stop();
  assert.equal(session.state, 'stopped');
  assert.equal(session.getState().loginState, 'logged-out');
  assert.equal(clock.pending(), 0);

  // 停止后旧事件不能把状态拉回去
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'late', qrId: qr1, status: 'confirmed', expiresAt: clock.now() + 1000 }), false);
  assert.equal(session.handleDriverEvent({ type: 'login', status: 'success', user: { user_id: 10001, nickname: 'Ghost' }, credential: { token: 'ghost-after-stop-secret' } }), false);
  assert.equal(session.state, 'stopped');
  assert.equal(session.getState().loginState, 'logged-out');
  assert.equal(saves.save, 0);
  clock.advance(10_000);
  assert.equal(session.state, 'stopped');

  // 重启后旧码事件仍不能再推进；新码可正常走完
  await backend.start();
  assert.equal(session.state, 'idle');
  assert.equal(session.getState().loginState, 'idle');
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'late', qrId: qr1, status: 'scanned', expiresAt: clock.now() + 1000 }), false);
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'late', qrId: qr1, status: 'confirmed', expiresAt: clock.now() + 1000 }), false);
  assert.equal(session.state, 'idle');
  const b2 = await backend.beginQrLogin();
  assert.equal(b2.ok, true);
  const qr2 = b2.data.qr.qrId;
  assert.notEqual(qr2, qr1);
  assert.equal(b2.data.attempt, 2);
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'late', qrId: qr1, status: 'scanned', expiresAt: clock.now() + 1000 }), false, '重启后旧码 scanned 不得推进');
  assert.equal(session.state, 'qr-ready');
  assert.equal(session.handleDriverEvent({ type: 'qr', accountId: 'late', qrId: qr1, status: 'confirmed', expiresAt: clock.now() + 1000 }), false, '重启后旧码 confirmed 不得推进');
  scanAndConfirm(rig);
  assert.equal(driver.simulateLoginSuccess().ok, true);
  assert.equal(session.state, 'online');
  assert.equal(session.getState().loginState, 'logged-in');
  assert.equal(saves.save, 1);
  await rig.dispose();
});

// ── 13. logout 主动撤销 ─────────────────────────────────────────────────────

await test('logout：撤销本地登录，清凭据/timer/绑定，迟到 success 不写回；再次 stop→start 后可重新登录', async () => {
  const rig = makeRig({ accountId: 'out', selfId: 10001 });
  const { session, driver, backend, clock } = rig;
  const saves = spyStore(rig.store);
  await startRig(rig);
  await backend.beginQrLogin();
  loginWithDriver(rig);
  assert.equal(session.state, 'online');
  const oldToken = readToken(rig.store, 'out');
  assert.equal(saves.save, 1);
  const before = rig.loginEvents.length;

  const out = await session.logout();
  assert.equal(out.ok, true);
  assert.equal(out.data.state, 'idle');
  assert.equal(out.data.loginState, 'logged-out');
  assert.equal(out.data.loggedIn, false);
  assert.equal(out.data.selfId, null);
  assert.equal(out.data.boundSelfId, null);
  assert.equal(out.data.expectedSelfId, null);
  assert.equal(out.data.lastAuthError, null);
  assert.equal(out.data.lastError, null);
  assert.equal(out.data.qr, null);
  assert.equal(out.data.credential.present, false);
  assert.equal(saves.remove, 1);
  assert.equal(clock.pending(), 0);
  assert.equal(session.state, 'idle');
  assert.equal(rig.loginEvents.length, before + 1);
  assert.equal(rig.loginEvents.at(-1).from, 'logged-in');
  assert.equal(rig.loginEvents.at(-1).to, 'logged-out');
  assert.equal(rig.loginEvents.at(-1).reason, 'logout');

  // 撤销后迟到 success（含旧 token/refresh）不能写回凭据或上线
  const late = {
    type: 'login', status: 'success', user: { user_id: 10001, nickname: 'Late' },
    credential: { kind: 'mock-token', token: oldToken, refreshToken: `${oldToken}-refresh` },
  };
  assert.equal(session.handleDriverEvent(late), false);
  assert.equal(session.handleDriverEvent(late), false);
  assert.equal(session.state, 'idle');
  assert.equal(session.getState().credential.present, false);
  assert.equal(saves.save, 1, 'logout 后迟到 success 不得再 save');
  assert.equal(rig.loginEvents.length, before + 1);

  // 停止/启动（重置 mock 驱动登录记忆）后可重新扫码登录
  await backend.stop();
  await backend.start();
  assert.equal(session.state, 'idle');
  assert.equal(session.getState().loginState, 'idle');
  await backend.beginQrLogin();
  loginWithDriver(rig);
  assert.equal(session.state, 'online');
  assert.equal(session.getState().loginState, 'logged-in');
  assert.equal(saves.save, 2);
  assert.equal(saves.remove, 1);
  const newToken = readToken(rig.store, 'out');
  assert.ok(newToken !== oldToken, '重新登录后凭据应更新');
  assertNoSecrets(rig.loginEvents, [oldToken, newToken], 'logout events');
  await rig.dispose();
});

// ── 14. 回调异常隔离 / 订阅退订 / 构造校验 ───────────────────────────────────

await test('onLoginState 订阅：回调抛错不破坏状态机、退订生效；构造参数与非法 expectedSelfId 校验', async () => {
  const rig = makeRig({ accountId: 'sub', selfId: 10001 });
  const { session, backend, clock } = rig;
  const seen = [];
  let badCalls = 0;
  const offBad = session.onLoginState(() => { badCalls += 1; throw new Error('订阅者异常应被隔离'); });
  const offGood = session.onLoginState((evt) => { seen.push(`${evt.from}>${evt.to}`); });
  await startRig(rig);
  await backend.beginQrLogin();
  assert.equal(session.state, 'qr-ready');
  assert.ok(badCalls >= 1, '坏订阅者应被调用且异常被吞');
  assert.deepEqual(seen, ['idle>qr-ready']);
  offBad();
  offGood();
  loginWithDriver(rig);
  assert.equal(session.state, 'online');
  assert.deepEqual(seen, ['idle>qr-ready'], '退订后不再收到事件');
  const callsAfterOff = badCalls;
  await session.logout();
  assert.equal(badCalls, callsAfterOff, '退订后坏订阅者不再被调用');
  await rig.dispose();

  // 构造校验
  const plainDriver = new MockNativeProtocolDriver({ accountId: 'v', selfId: 10001 });
  assert.throws(() => new NativeQQSession({ accountId: 'v', driver: plainDriver, expectedSelfId: 'not-a-qq' }), /expectedSelfId/);
  assert.throws(() => new NativeQQSession({ accountId: 'v', driver: plainDriver, expectedSelfId: 0 }), /expectedSelfId/);
  const okExp = new NativeQQSession({ accountId: 'v', driver: plainDriver, expectedSelfId: 10001 });
  assert.equal(okExp.getState().expectedSelfId, '10001');
  assert.equal(okExp.getState().lifecycle, 'stopped');
  assert.throws(() => new NativeQQSession({ accountId: 'v', driver: plainDriver, setTimeout: () => 1 }), /成对/);
  assert.throws(() => new NativeQQSession({ accountId: 'v', driver: plainDriver, timers: { setTimeout: () => 1 } }), /成对|timers/);
  assert.throws(() => okExp.onLoginState('nope'), /函数/);
  const c2 = makeClock();
  // 注入 clock 的计时器状态初始为空；dispose 保证没有任何残留
  const s2 = new NativeQQSession({ accountId: 'v', driver: plainDriver, now: c2.now, timers: { setTimeout: c2.setTimeout, clearTimeout: c2.clearTimeout } });
  s2.markStarted();
  assert.equal(s2.getState().lifecycle, 'running');
  s2.dispose();
  assert.equal(c2.pending(), 0);
  // lifecycle 状态值属于契约集合
  assert.ok(AUTH_LIFECYCLE_STATES.includes(s2.getState().lifecycle));
});

await test('过期后 beginQrLogin 不静默换码：先返回 QQ_NATIVE_QR_EXPIRED 并收口 expired，第二次调用才换新码', async () => {
  const rig = makeRig({ accountId: 'ttlbegin', selfId: 10001, qrTtlMs: 1000 });
  const { session, backend, clock } = rig;
  await startRig(rig);
  await backend.beginQrLogin();
  const qr1 = session.getState().qr.qrId;
  clock.add(1000); // 越过 TTL，但 timer 还没跑
  assert.equal(clock.pending(), 1, 'timer 尚未触发');
  const beforeEvents = rig.loginEvents.length;

  const r = await backend.beginQrLogin();
  assertLegacyFailure(r, N.QR_EXPIRED, 'begin on past-due');
  assert.equal(session.state, 'expired');
  assert.equal(session.getState().loginState, 'expired');
  assertAuthErrorShape(session.getState().lastAuthError, A.QR_EXPIRED, 'begin past-due');
  assert.equal(session.getState().qr.qrId, qr1, '返回 QR_EXPIRED 时必须仍是旧码，不能静默换码');
  assert.equal(session.getState().attempt, 1);
  assert.equal(clock.pending(), 0, '收口过期后清掉旧 timer');
  assert.equal(rig.loginEvents.length, beforeEvents + 1);

  const poll = await backend.pollQrLogin();
  assertLegacyFailure(poll, N.QR_STATE, 'poll after expiry');
  assert.equal(session.state, 'expired');

  const r2 = await backend.beginQrLogin();
  assert.equal(r2.ok, true);
  assert.notEqual(r2.data.qr.qrId, qr1);
  assert.equal(r2.data.attempt, 2);
  assert.equal(r2.data.lastAuthError, null);
  assert.equal(r2.data.loginState, 'qr-ready');
  assert.equal(clock.pending(), 1);
  await rig.dispose();
});

// ── 汇总 ────────────────────────────────────────────────────────────────────

console.log(`\n# native QQ login: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
