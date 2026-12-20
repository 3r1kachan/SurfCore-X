// W1-09 Native QQ 写策略最小模型测试：全离线、无真实账号/token、不发任何网络请求。
// 运行：node scripts/test-qq-native-policy.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  POLICY_CODES as CODES,
  WRITE_OUTCOMES as OUT,
  TERMINAL_OUTCOMES,
  UNKNOWN_HINT,
  FAILED_BEFORE_EFFECT_HINT,
  failResult,
  sideEffectForOutcome,
  classifyDispatchResult,
  classifyDispatchError,
  isUnknownOutcome,
  normalizeOutcome,
  isTerminalOutcome,
  LEDGER_VERSION,
  LEDGER_PHASES,
  SendLedger,
  MemoryLedgerStore,
  createSendLedger,
  recordToResult,
  runLedgeredWrite,
  createFaultyDispatch,
  FAULT_TYPES,
  RateLimiter,
  RATE_LIMIT_KINDS,
  DEFAULT_RATE_LIMIT_CONFIG,
  normalizeRateLimitConfig,
  RETRY_KINDS,
  DEFAULT_RETRY_POLICY,
  resolveRetryPolicy,
  computeBackoffDelay,
  decideRetry,
  withRetry,
  createManualClock,
} from '../src/qq-native/policy/index.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const POLICY_DIR = path.join(REPO_ROOT, 'src', 'qq-native', 'policy');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`ok ${passed + failed} - ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`not ok ${passed + failed} - ${name}`);
    console.error(err && err.stack ? err.stack : err);
  }
}

const flush = async (n = 6) => {
  for (let i = 0; i < n; i += 1) await Promise.resolve();
};

/** 断言失败对象具备非空 code/error/hint；可选断言 code。 */
function assertFailure(result, code, label = '') {
  const p = label ? `[${label}] ` : '';
  assert.ok(result && typeof result === 'object', `${p}失败结果必须是对象`);
  assert.equal(result.ok, false, `${p}ok 必须为 false`);
  assert.equal(typeof result.code, 'string', `${p}code 必须是字符串`);
  assert.ok(result.code.trim().length > 0, `${p}code 不能为空`);
  assert.equal(typeof result.error, 'string', `${p}error 必须是字符串`);
  assert.ok(result.error.trim().length > 0, `${p}error 不能为空`);
  assert.equal(typeof result.hint, 'string', `${p}hint 必须是字符串`);
  assert.ok(result.hint.trim().length > 0, `${p}hint 不能为空`);
  if (code !== undefined) assert.equal(result.code, code, `${p}code 应为 ${code}（实际 ${result.code}）`);
}

await test('策略文件齐全，源码离线（无网络/子进程/环境变量/真实账号）', () => {
  const files = ['index.js', 'send-ledger.js', 'outcome.js', 'rate-limit.js', 'retry.js'];
  for (const f of files) assert.ok(fs.existsSync(path.join(POLICY_DIR, f)), `缺少 src/qq-native/policy/${f}`);
  const actual = fs.readdirSync(POLICY_DIR).filter((f) => f.endsWith('.js'));
  for (const f of files) assert.ok(actual.includes(f), `目录里找不到 ${f}`);
  const forbidden = [
    /node:(?:https?|net|tls|dgram|child_process|dns|worker_threads)\b/,
    /\bfetch\s*\(/,
    /XMLHttpRequest/,
    /WebSocket/,
    /process\.env/,
    /snowluma/i,
    /require\s*\(/,
    /\beval\s*\(/,
  ];
  for (const f of files) {
    const src = fs.readFileSync(path.join(POLICY_DIR, f), 'utf8');
    for (const bad of forbidden) assert.ok(!bad.test(src), `${f} 命中离线卫兵规则 ${bad}`);
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const spec of imports) {
      assert.ok(spec === 'node:crypto' || /^\.\/[a-z-]+\.js$/.test(spec), `${f} 导入了策略目录之外的模块：${spec}`);
    }
  }
  // 本测试文件本身不得发起真实请求
  const selfSrc = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
  assert.ok(!/node:(?:https?|net|tls|dgram|child_process)\b/.test(selfSrc));
  assert.ok(!/\bfetch\s*\(/.test(selfSrc));
});

await test('outcome 三态 / sideEffect / 结构化失败兜底', () => {
  assert.deepEqual([...TERMINAL_OUTCOMES], ['confirmed', 'failed-before-effect', 'unknown']);
  assert.equal(OUT.CONFIRMED, 'confirmed');
  assert.equal(OUT.FAILED_BEFORE_EFFECT, 'failed-before-effect');
  assert.equal(OUT.UNKNOWN, 'unknown');
  assert.deepEqual(sideEffectForOutcome(OUT.CONFIRMED), { attempted: true, known: true, committed: true });
  assert.deepEqual(sideEffectForOutcome(OUT.FAILED_BEFORE_EFFECT), { attempted: false, known: true, committed: false });
  assert.deepEqual(sideEffectForOutcome(OUT.UNKNOWN), { attempted: true, known: false, committed: null });
  assert.deepEqual(sideEffectForOutcome('???'), { attempted: false, known: false, committed: null });
  assert.equal(isTerminalOutcome('unknown'), true);
  assert.equal(isTerminalOutcome('sent'), false, 'UI 别名 sent 不是 canonical outcome');
  assert.equal(normalizeOutcome('sent'), null);
  assert.equal(normalizeOutcome('confirmed'), 'confirmed');
  assert.equal(isUnknownOutcome({ outcome: 'unknown' }), true);
  assert.equal(isUnknownOutcome({ code: CODES.RESULT_UNKNOWN }), true);
  assert.equal(isUnknownOutcome({ outcome: 'confirmed' }), false);
  assert.equal(isUnknownOutcome(null), false);
  assert.ok(UNKNOWN_HINT.includes('核对') && UNKNOWN_HINT.includes('不要自动重试'));
  assert.ok(FAILED_BEFORE_EFFECT_HINT.length > 0);

  const f = failResult('', '  ', null, { ok: true, code: 'HACK', error: '', hint: '', retryable: true });
  assert.equal(f.ok, false);
  assert.equal(f.code, CODES.REQUEST_FAILED);
  assert.ok(f.error.trim().length > 0);
  assert.ok(f.hint.trim().length > 0);
  assert.equal(f.retryable, true);
  const f2 = failResult('X_CODE', undefined, undefined, { extra: 1 });
  assert.equal(f2.code, 'X_CODE');
  assert.ok(f2.error.trim().length > 0 && f2.hint.trim().length > 0);
  assert.equal(f2.extra, 1);
  const f3 = failResult('C', 'e', 'h', { ok: true });
  assert.equal(f3.ok, false);
});

await test('classifyDispatchResult / classifyDispatchError：只有明确成功或明确未生效才离开 unknown', () => {
  const action = 'send_group_msg';
  let d = classifyDispatchResult({ ok: true, data: { message_id: 11 } }, { action });
  assert.equal(d.outcome, OUT.CONFIRMED);
  assert.equal(d.receipt.message_id, 11);
  assert.equal(d.retryable, false);
  d = classifyDispatchResult({ ok: true, receipt: { message_id: 12 } }, { action });
  assert.equal(d.receipt.message_id, 12);
  d = classifyDispatchResult({ ok: true, data: { message_id: 13 }, sideEffect: { attempted: true, known: true, committed: true } }, { action });
  assert.equal(d.outcome, OUT.CONFIRMED);
  d = classifyDispatchResult({ ok: false, outcome: 'failed-before-effect', code: 'QQ_RUNTIME_PERMISSION_DENIED', error: 'e', hint: 'h', retryable: false }, { action });
  assert.equal(d.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(d.retryable, false);
  d = classifyDispatchResult({ ok: false, code: 'QQ_RUNTIME_PERMISSION_DENIED', error: 'e', hint: 'h' }, { action });
  assert.equal(d.outcome, OUT.FAILED_BEFORE_EFFECT);
  d = classifyDispatchResult({ ok: false, outcome: 'unknown', retryable: true }, { action });
  assert.equal(d.outcome, OUT.UNKNOWN);
  assert.equal(d.retryable, false);
  assert.ok(d.error.length > 0 && d.hint.length > 0);
  d = classifyDispatchResult({ ok: false, code: CODES.RESULT_UNKNOWN, retryable: true, hint: 'h' }, { action });
  assert.equal(d.outcome, OUT.UNKNOWN);
  assert.equal(d.retryable, false);
  d = classifyDispatchResult({ ok: false, code: CODES.TIMEOUT, error: 'timeout' }, { action });
  assert.equal(d.outcome, OUT.UNKNOWN);
  d = classifyDispatchResult({ ok: false, code: CODES.COMMIT_TIMEOUT }, { action });
  assert.equal(d.outcome, OUT.UNKNOWN);
  d = classifyDispatchResult({ ok: false, code: CODES.BACKEND_DISCONNECTED, retryable: true }, { action });
  assert.equal(d.outcome, OUT.UNKNOWN);
  d = classifyDispatchResult({ ok: false, code: CODES.UPSTREAM_ERROR, retryable: true }, { action });
  assert.equal(d.outcome, OUT.UNKNOWN);
  d = classifyDispatchResult({ ok: false, sideEffect: { attempted: true, known: false, committed: null }, retryable: true }, { action });
  assert.equal(d.outcome, OUT.UNKNOWN);
  d = classifyDispatchResult(null, { action });
  assert.equal(d.outcome, OUT.UNKNOWN);
  assert.ok(d.code.length > 0 && d.error.length > 0 && d.hint.length > 0);
  d = classifyDispatchResult('not-a-result', { action });
  assert.equal(d.outcome, OUT.UNKNOWN);
  d = classifyDispatchResult(undefined, { action });
  assert.equal(d.outcome, OUT.UNKNOWN);

  const e = classifyDispatchError(new Error('socket reset'), { action });
  assert.equal(e.outcome, OUT.UNKNOWN);
  assert.equal(e.retryable, false);
  assert.equal(e.code, CODES.RESULT_UNKNOWN);
  assert.ok(e.error.includes('socket reset'));
  assert.ok(e.hint.trim().length > 0);
  const e2 = classifyDispatchError(null, { action });
  assert.equal(e2.outcome, OUT.UNKNOWN);
  assert.ok(e2.error.trim().length > 0 && e2.hint.trim().length > 0);
});

await test('正常回执：prepared → dispatch-committed → settled(confirmed)，带 receipt 且不再未决', async () => {
  const clock = createManualClock({ start: 1000 });
  const ledger = createSendLedger({ now: clock.now });
  const fault = createFaultyDispatch({ plan: ['ok'], receiptBase: 5000 });
  const result = await runLedgeredWrite(ledger, {
    accountId: 'acc-normal',
    operationId: 'op-normal-1',
    action: 'send_private_msg',
    payload: { user_id: 30001, message: ' mock 正常回执 ' },
    dispatch: fault,
    timeoutMs: 1000,
    clock,
  });
  assert.equal(result.ok, true);
  assert.equal(result.outcome, OUT.CONFIRMED);
  assert.equal(result.accountId, 'acc-normal');
  assert.equal(result.operationId, 'op-normal-1');
  assert.equal(result.data.message_id, 5001);
  assert.equal(result.receipt.message_id, 5001);
  assert.equal(result.retryable, false);
  assert.deepEqual(result.sideEffect, { attempted: true, known: true, committed: true });
  assert.equal(result.fromLedger, true);
  assert.equal(fault.calls, 1);
  assert.equal(fault.delivered, 1);
  const rec = ledger.get('acc-normal', 'op-normal-1');
  assert.equal(rec.phase, LEDGER_PHASES.SETTLED);
  assert.equal(rec.outcome, OUT.CONFIRMED);
  assert.deepEqual(rec.history.map((h) => h.phase), [LEDGER_PHASES.PREPARED, LEDGER_PHASES.DISPATCH_COMMITTED, LEDGER_PHASES.SETTLED]);
  assert.ok(rec.history[0].at <= rec.history[1].at && rec.history[1].at <= rec.history[2].at);
  assert.equal(rec.createdAt, 1000);
  assert.equal(rec.dispatchCommittedAt, 1000);
  assert.equal(rec.settledAt, 1000);
  assert.equal(rec.attempts, 1);
  assert.equal(typeof rec.payloadFingerprint, 'string');
  assert.equal(rec.payloadFingerprint.length, 64);
  assert.equal(JSON.stringify(rec).includes('mock 正常回执'), false, '账本不应保存明文 payload');
  assert.equal(ledger.pendingWrites('acc-normal').length, 0);
  assert.equal(ledger.assertAccountWritable('acc-normal').ok, true);
  assert.equal(clock.pendingTimers(), 0);
  assert.equal(LEDGER_VERSION, 1);
  // 直接 recordToResult 投影一致
  const view = recordToResult(rec);
  assert.equal(view.ok, true);
  assert.equal(view.outcome, OUT.CONFIRMED);
});

await test('operationId 幂等：同载荷重复请求只回账本；不同载荷/动作拒绝；账号间隔离', async () => {
  const clock = createManualClock();
  const ledger = createSendLedger({ now: clock.now });
  const fault = createFaultyDispatch({ plan: ['ok', 'ok'], receiptBase: 2000 });
  const req = { accountId: 'acc-i', operationId: 'op-i-1', action: 'send_group_msg', payload: { group_id: 7001, message: 'hello' } };
  const first = await runLedgeredWrite(ledger, { ...req, dispatch: fault, timeoutMs: 500, clock });
  assert.equal(first.ok, true);
  // 键顺序不同但载荷等价 → 同一指纹 → 返回账本记录，不再派发
  const again = await runLedgeredWrite(ledger, { ...req, payload: { message: 'hello', group_id: 7001 }, dispatch: fault, timeoutMs: 500, clock });
  assert.equal(again.ok, true);
  assert.equal(again.outcome, OUT.CONFIRMED);
  assert.deepEqual(again.receipt, first.receipt);
  assert.equal(again.fromLedger, true);
  assert.equal(fault.calls, 1);

  const conflict = await runLedgeredWrite(ledger, { ...req, payload: { group_id: 7001, message: 'changed' }, dispatch: fault, timeoutMs: 500, clock });
  assertFailure(conflict, CODES.OPERATION_CONFLICT, '不同载荷');
  assert.equal(fault.calls, 1);
  const conflict2 = await runLedgeredWrite(ledger, { ...req, action: 'send_private_msg', dispatch: fault, timeoutMs: 500, clock });
  assertFailure(conflict2, CODES.OPERATION_CONFLICT, '不同动作');
  assert.equal(fault.calls, 1);
  assert.equal(ledger.list('acc-i').length, 1);

  // 另一个账号使用同一个 operationId 是独立操作
  const other = await runLedgeredWrite(ledger, { ...req, accountId: 'acc-i-2', dispatch: fault, timeoutMs: 500, clock });
  assert.equal(other.ok, true);
  assert.equal(fault.calls, 2);
  assert.equal(ledger.list('acc-i-2').length, 1);

  // 直接 prepare 重复同载荷返回 duplicate 记录，不落新记录
  const prep = ledger.prepare({ ...req, payload: { message: 'hello', group_id: 7001 } });
  assert.equal(prep.ok, true);
  assert.equal(prep.duplicate, true);
  assert.equal(ledger.list('acc-i').length, 1);

  // 非法 operationId（空白）拒绝
  const bad = ledger.prepare({ ...req, operationId: '   ' });
  assertFailure(bad, CODES.INVALID_PARAMS, '空白 operationId');
  assert.equal(ledger.list('acc-i').length, 1);
});

await test('派发前失败可安全重试：preflight 拒绝/抛错 → failed-before-effect，不调 dispatch；新 operationId 重试成功', async () => {
  const clock = createManualClock();
  const ledger = createSendLedger({ now: clock.now });
  const fault = createFaultyDispatch({ plan: ['ok'], receiptBase: 6000 });
  let preflightCalls = 0;
  const sleeps = [];
  const result = await withRetry(
    async ({ attempt }) => {
      preflightCalls += 1;
      return runLedgeredWrite(ledger, {
        accountId: 'acc-pre',
        operationId: `op-pre#${attempt}`,
        action: 'send_group_msg',
        payload: { group_id: 8001, message: 'retry-safe' },
        dispatch: fault,
        timeoutMs: 500,
        clock,
        preflight: async () =>
          attempt === 1
            ? { ok: false, code: CODES.INVALID_PARAMS, error: 'mock：派发前参数校验失败（未发出）', hint: 'mock：修正参数后重试', retryable: true }
            : { ok: true },
      });
    },
    { kind: 'write', policy: { write: { maxAttempts: 2, baseDelayMs: 5, maxDelayMs: 10, jitterRatio: 0 } }, sleep: async (ms) => { sleeps.push(ms); } },
  );
  assert.equal(preflightCalls, 2);
  assert.equal(result.ok, true);
  assert.equal(result.outcome, OUT.CONFIRMED);
  assert.equal(result.operationId, 'op-pre#2');
  assert.equal(fault.calls, 1);
  assert.equal(fault.delivered, 1);
  assert.deepEqual(sleeps, [5]);
  const records = ledger.list('acc-pre');
  assert.equal(records.length, 2);
  const failedRec = records.find((r) => r.operationId === 'op-pre#1');
  const okRec = records.find((r) => r.operationId === 'op-pre#2');
  assert.equal(failedRec.phase, LEDGER_PHASES.SETTLED);
  assert.equal(failedRec.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(failedRec.retryable, true);
  assert.equal(failedRec.attempts, 0);
  assert.equal(failedRec.settledAt, 0);
  assert.deepEqual(failedRec.history.map((h) => h.phase), [LEDGER_PHASES.PREPARED, LEDGER_PHASES.SETTLED]);
  assert.equal(okRec.outcome, OUT.CONFIRMED);
  assert.equal(okRec.attempts, 1);
  assert.equal(ledger.pendingWrites('acc-pre').length, 0);

  // 重试旧 operationId 只返回它已记录的 failed-before-effect，不会派发
  const old = await runLedgeredWrite(ledger, {
    accountId: 'acc-pre',
    operationId: 'op-pre#1',
    action: 'send_group_msg',
    payload: { group_id: 8001, message: 'retry-safe' },
    dispatch: fault,
    timeoutMs: 500,
    clock,
  });
  assertFailure(old, CODES.INVALID_PARAMS, '旧 operationId 重放');
  assert.equal(old.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(old.retryable, true);
  assert.equal(old.fromLedger, true);
  assert.equal(fault.calls, 1);

  // 派发前 preflight 抛错同样按 failed-before-effect / retryable:true 处理，不调 dispatch
  const fault2 = createFaultyDispatch({ plan: ['ok'], receiptBase: 6100 });
  const thrownPre = await runLedgeredWrite(ledger, {
    accountId: 'acc-pre-2',
    operationId: 'op-pre-throw',
    action: 'send_group_msg',
    payload: { group_id: 8002, message: 'x' },
    dispatch: fault2,
    timeoutMs: 500,
    clock,
    preflight: async () => {
      throw new Error('mock preflight exploded');
    },
  });
  assertFailure(thrownPre, CODES.POLICY_BLOCKED, 'preflight 抛错');
  assert.equal(thrownPre.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(thrownPre.retryable, true);
  assert.ok(thrownPre.error.includes('mock preflight exploded'));
  assert.equal(fault2.calls, 0);
  assert.equal(ledger.pendingWrites('acc-pre-2').length, 0);
});

await test('故障注入：prepared 落盘失败 / 「可能已派发」落盘失败 → 都不调用 dispatch，可安全重试', async () => {
  // (a) prepare 落盘失败：内存回滚，无记录，可复用同 operationId
  {
    const clock = createManualClock();
    const store = new MemoryLedgerStore();
    const ledger = createSendLedger({ store, now: clock.now });
    const fault = createFaultyDispatch({ plan: ['ok'] });
    store.failAtSaveAttempt(1, 'mock：磁盘已满（prepared）');
    const r1 = await runLedgeredWrite(ledger, {
      accountId: 'acc-persist',
      operationId: 'op-prepare-fail',
      action: 'send_private_msg',
      payload: { user_id: 1, message: 'x' },
      dispatch: fault,
      timeoutMs: 500,
      clock,
    });
    assertFailure(r1, CODES.LEDGER_PERSIST_FAILED, 'prepare 持久化失败');
    assert.equal(r1.outcome, OUT.FAILED_BEFORE_EFFECT);
    assert.equal(r1.retryable, true);
    assert.equal(fault.calls, 0);
    assert.equal(ledger.get('acc-persist', 'op-prepare-fail'), null);
    assert.equal(ledger.pendingWrites('acc-persist').length, 0);
    const r2 = await runLedgeredWrite(ledger, {
      accountId: 'acc-persist',
      operationId: 'op-prepare-fail',
      action: 'send_private_msg',
      payload: { user_id: 1, message: 'x' },
      dispatch: fault,
      timeoutMs: 500,
      clock,
    });
    assert.equal(r2.ok, true);
    assert.equal(fault.calls, 1);
    assert.equal(store.load().records.length, 1);
  }
  // (b) commitDispatch 落盘失败：回滚到 prepared → 结算为 failed-before-effect，不调 dispatch
  {
    const clock = createManualClock();
    const store = new MemoryLedgerStore();
    const ledger = createSendLedger({ store, now: clock.now });
    const fault = createFaultyDispatch({ plan: ['ok'], receiptBase: 7000 });
    store.failAtSaveAttempt(2, 'mock：磁盘已满（可能已派发）');
    const r1 = await runLedgeredWrite(ledger, {
      accountId: 'acc-persist-2',
      operationId: 'op-commit-fail',
      action: 'send_group_msg',
      payload: { group_id: 9001, message: 'x' },
      dispatch: fault,
      timeoutMs: 500,
      clock,
    });
    assertFailure(r1, CODES.LEDGER_PERSIST_FAILED, 'commitDispatch 持久化失败');
    assert.equal(r1.outcome, OUT.FAILED_BEFORE_EFFECT);
    assert.equal(r1.retryable, true);
    assert.ok(r1.error.includes('可能已派发'));
    assert.equal(fault.calls, 0);
    const rec = ledger.get('acc-persist-2', 'op-commit-fail');
    assert.equal(rec.phase, LEDGER_PHASES.SETTLED);
    assert.equal(rec.outcome, OUT.FAILED_BEFORE_EFFECT);
    assert.equal(rec.attempts, 0);
    assert.equal(ledger.pendingWrites('acc-persist-2').length, 0);
    const persisted = store.load();
    const pr = persisted.records.find((r) => r.operationId === 'op-commit-fail');
    assert.equal(pr.outcome, OUT.FAILED_BEFORE_EFFECT);
    const r2 = await runLedgeredWrite(ledger, {
      accountId: 'acc-persist-2',
      operationId: 'op-commit-fail-2',
      action: 'send_group_msg',
      payload: { group_id: 9001, message: 'x' },
      dispatch: fault,
      timeoutMs: 500,
      clock,
    });
    assert.equal(r2.ok, true);
    assert.equal(fault.calls, 1);
  }
});

await test('结算持久化失败：不丢内存结果但告警；重启恢复按 unknown 处理（不自动重放）', async () => {
  const clock = createManualClock();
  const store = new MemoryLedgerStore();
  const ledger = createSendLedger({ store, now: clock.now });
  const fault = createFaultyDispatch({ plan: ['ok'] });
  store.failAtSaveAttempt(3, 'mock：结算落盘失败'); // 1 prepare, 2 commit, 3 settle
  const r = await runLedgeredWrite(ledger, {
    accountId: 'acc-settle-persist',
    operationId: 'op-sp',
    action: 'send_group_msg',
    payload: { group_id: 3, message: 'persist-settle' },
    dispatch: fault,
    timeoutMs: 100,
    clock,
  });
  assert.equal(r.ok, true);
  assert.equal(r.outcome, OUT.CONFIRMED);
  assert.ok(Array.isArray(r.warnings) && r.warnings.length === 1);
  assert.ok(r.warnings[0].includes('未能持久化'));
  assert.equal(ledger.get('acc-settle-persist', 'op-sp').outcome, OUT.CONFIRMED);
  // 磁盘上仍停在 dispatch-committed → 重启后 recover 必须得到 unknown，旧 operationId 不会重放
  const onDisk = store.load().records.find((x) => x.operationId === 'op-sp');
  assert.equal(onDisk.phase, LEDGER_PHASES.DISPATCH_COMMITTED);
  const reloaded = createSendLedger({ store, now: clock.now });
  reloaded.recover();
  assert.equal(reloaded.get('acc-settle-persist', 'op-sp').outcome, OUT.UNKNOWN);
  const fault2 = createFaultyDispatch({ plan: ['ok'] });
  const replay = await runLedgeredWrite(reloaded, {
    accountId: 'acc-settle-persist',
    operationId: 'op-sp',
    action: 'send_group_msg',
    payload: { group_id: 3, message: 'persist-settle' },
    dispatch: fault2,
    timeoutMs: 100,
    clock,
  });
  assertFailure(replay, CODES.RESULT_UNKNOWN, '恢复后重放');
  assert.equal(fault2.calls, 0);
});

await test('派发后超时（服务端已接受、回执丢失）→ unknown：不自动重放、同账号新写被阻断', async () => {
  const clock = createManualClock({ start: 100 });
  const ledger = createSendLedger({ now: clock.now });
  const fault = createFaultyDispatch({ plan: ['timeout-after-accept', 'ok'], receiptBase: 8000 });
  const payload = { group_id: 20001, message: 'timeout-after-accept' };
  const pending = runLedgeredWrite(ledger, {
    accountId: 'acc-timeout',
    operationId: 'op-timeout-1',
    action: 'send_group_msg',
    payload,
    dispatch: fault,
    timeoutMs: 1000,
    clock,
  });
  await flush();
  assert.equal(fault.calls, 1);
  assert.equal(fault.delivered, 1);
  const recWhilePending = ledger.get('acc-timeout', 'op-timeout-1');
  assert.equal(recWhilePending.phase, LEDGER_PHASES.DISPATCH_COMMITTED);
  assert.equal(recWhilePending.outcome, null);

  // 派发中，同账号另一笔写也被阻断
  const mid = await runLedgeredWrite(ledger, {
    accountId: 'acc-timeout',
    operationId: 'op-mid',
    action: 'send_group_msg',
    payload: { group_id: 20002, message: 'mid' },
    dispatch: fault,
    timeoutMs: 1000,
    clock,
  });
  assertFailure(mid, CODES.WRITE_BLOCKED, '派发中阻断');
  assert.equal(mid.blocked, true);
  assert.deepEqual(mid.pendingOperationIds, ['op-timeout-1']);
  assert.equal(fault.calls, 1);

  // 手动时钟推进到 timeoutMs → 超时 → unknown
  clock.advance(1000);
  const r = await pending;
  assertFailure(r, CODES.RESULT_UNKNOWN, '超时结果');
  assert.equal(r.outcome, OUT.UNKNOWN);
  assert.equal(r.retryable, false);
  assert.deepEqual(r.sideEffect, { attempted: true, known: false, committed: null });
  assert.ok(r.hint.includes('核对'), 'unknown 的 hint 应引导用户先核对');
  assert.equal(r.operationId, 'op-timeout-1');
  assert.equal(r.accountId, 'acc-timeout');
  assert.equal(r.fromLedger, true);
  assert.equal(r.pending, true);
  assert.equal(fault.calls, 1);
  assert.equal(fault.delivered, 1);
  const rec = ledger.get('acc-timeout', 'op-timeout-1');
  assert.equal(rec.phase, LEDGER_PHASES.SETTLED);
  assert.equal(rec.outcome, OUT.UNKNOWN);
  assert.equal(rec.wasUnknown, true);
  assert.equal(rec.retryable, false);
  assert.equal(rec.attempts, 1);
  assert.equal(rec.settledAt, 1100);
  assert.deepEqual(rec.history.map((h) => h.phase), [LEDGER_PHASES.PREPARED, LEDGER_PHASES.DISPATCH_COMMITTED, LEDGER_PHASES.SETTLED]);
  assert.equal(clock.pendingTimers(), 0);

  // 同 operationId 同载荷再次请求：只返回账本里的 unknown，不调 dispatch
  const replay = await runLedgeredWrite(ledger, {
    accountId: 'acc-timeout',
    operationId: 'op-timeout-1',
    action: 'send_group_msg',
    payload,
    dispatch: fault,
    timeoutMs: 1000,
    clock,
  });
  assertFailure(replay, CODES.RESULT_UNKNOWN, 'unknown 重放');
  assert.equal(replay.outcome, OUT.UNKNOWN);
  assert.equal(replay.fromLedger, true);
  assert.equal(fault.calls, 1);
  assert.equal(fault.delivered, 1);

  // 同账号新 operationId → 阻断
  const blocked = await runLedgeredWrite(ledger, {
    accountId: 'acc-timeout',
    operationId: 'op-timeout-2',
    action: 'send_group_msg',
    payload: { group_id: 20001, message: 'new' },
    dispatch: fault,
    timeoutMs: 1000,
    clock,
  });
  assertFailure(blocked, CODES.WRITE_BLOCKED, '未决写阻断');
  assert.equal(blocked.blocked, true);
  assert.deepEqual(blocked.pendingOperationIds, ['op-timeout-1']);
  assert.equal(fault.calls, 1);
  assert.equal(ledger.get('acc-timeout', 'op-timeout-2'), null);
  assert.equal(ledger.list('acc-timeout').length, 1);

  const chk = ledger.assertAccountWritable('acc-timeout');
  assertFailure(chk, CODES.WRITE_BLOCKED, 'assertAccountWritable');
  assert.deepEqual(chk.pendingOperationIds, ['op-timeout-1']);
  const pend = ledger.pendingWrites('acc-timeout');
  assert.equal(pend.length, 1);
  assert.equal(pend[0].operationId, 'op-timeout-1');

  // 其它账号不受影响
  const other = await runLedgeredWrite(ledger, {
    accountId: 'acc-other',
    operationId: 'op-other-1',
    action: 'send_private_msg',
    payload: { user_id: 2, message: 'other' },
    dispatch: fault,
    timeoutMs: 1000,
    clock,
  });
  assert.equal(other.ok, true);
  assert.equal(other.outcome, OUT.CONFIRMED);
  assert.equal(fault.calls, 2);

  // 已结算记录不能被再次 settle 覆盖（迟到的回执）→ LEDGER_STATE，账本保持 unknown
  const late = ledger.settle({ accountId: 'acc-timeout', operationId: 'op-timeout-1', outcome: OUT.CONFIRMED, receipt: { message_id: 999999 } });
  assertFailure(late, CODES.LEDGER_STATE, '迟到回执不得覆盖 unknown');
  const still = ledger.get('acc-timeout', 'op-timeout-1');
  assert.equal(still.outcome, OUT.UNKNOWN);
  assert.equal(still.receipt, null);
  assert.equal(ledger.pendingWrites('acc-timeout').length, 1);
});

await test('派发后超时（请求未到达，但调用方无从得知）→ 仍为 unknown；withRetry 对 unknown 零重试', async () => {
  const clock = createManualClock();
  const ledger = createSendLedger({ now: clock.now });
  const fault = createFaultyDispatch({ plan: ['timeout-before-accept', 'ok'], receiptBase: 8100 });
  const sleeps = [];
  const pending = withRetry(
    ({ attempt }) =>
      runLedgeredWrite(ledger, {
        accountId: 'acc-retry-unknown',
        operationId: `op-retry-unknown#${attempt}`,
        action: 'send_group_msg',
        payload: { group_id: 20003, message: 'unknown' },
        dispatch: fault,
        timeoutMs: 500,
        clock,
      }),
    { kind: 'write', policy: { write: { maxAttempts: 4, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } }, sleep: async (ms) => { sleeps.push(ms); } },
  );
  clock.advance(500);
  const r = await pending;
  assertFailure(r, CODES.RESULT_UNKNOWN, 'timeout-before-accept');
  assert.equal(r.outcome, OUT.UNKNOWN);
  assert.equal(r.retryable, false);
  assert.equal(fault.calls, 1);
  assert.equal(fault.delivered, 0);
  assert.deepEqual(sleeps, []);
  assert.equal(ledger.list('acc-retry-unknown').length, 1);
  assert.equal(ledger.pendingWrites('acc-retry-unknown').length, 1);
  // 即便伪造 retryable:true，decideRetry 也拒绝重试 unknown
  const forced = decideRetry({ ...r, retryable: true }, { kind: 'write', policy: { write: { maxAttempts: 5, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } } });
  assert.equal(forced.retry, false);
  assert.equal(forced.reason, 'unknown-never-retried');
});

await test('用户显式处理 unknown：未处理前重发仍被阻断；not-sent 后须新 operationId + userConfirmed 才可重发', async () => {
  const clock = createManualClock();
  const ledger = createSendLedger({ now: clock.now });
  const fault = createFaultyDispatch({ plan: ['timeout-before-accept', 'ok', 'ok'], receiptBase: 8200 });
  const payload = { group_id: 20010, message: 'resend-me' };
  const firstPending = runLedgeredWrite(ledger, {
    accountId: 'acc-resend',
    operationId: 'op-resend-1',
    action: 'send_group_msg',
    payload,
    dispatch: fault,
    timeoutMs: 200,
    clock,
  });
  clock.advance(200);
  const first = await firstPending;
  assertFailure(first, CODES.RESULT_UNKNOWN, '首次 unknown');
  assert.equal(fault.calls, 1);
  assert.equal(fault.delivered, 0);

  // 未经用户确认的新 opId + resendOf → 仍被未决写阻断
  const early = await runLedgeredWrite(ledger, {
    accountId: 'acc-resend',
    operationId: 'op-resend-early',
    action: 'send_group_msg',
    payload,
    resendOf: 'op-resend-1',
    userConfirmed: true,
    dispatch: fault,
    timeoutMs: 200,
    clock,
  });
  assertFailure(early, CODES.WRITE_BLOCKED, '未处理 unknown 时重发被阻断');
  assert.equal(fault.calls, 1);
  assert.equal(ledger.get('acc-resend', 'op-resend-early'), null);

  // 非 user 不能解除
  const notUser = ledger.resolveUnknown({ accountId: 'acc-resend', operationId: 'op-resend-1', resolution: 'not-sent', resolvedBy: 'service' });
  assertFailure(notUser, CODES.POLICY_BLOCKED, '非用户处理');
  assert.equal(ledger.get('acc-resend', 'op-resend-1').outcome, OUT.UNKNOWN);

  // 非法 resolution
  const badRes = ledger.resolveUnknown({ accountId: 'acc-resend', operationId: 'op-resend-1', resolution: 'retry' });
  assertFailure(badRes, CODES.INVALID_PARAMS, '非法 resolution');
  assert.equal(ledger.pendingWrites('acc-resend').length, 1);

  // 用户核对后确认未生效
  const resolved = ledger.resolveUnknown({ accountId: 'acc-resend', operationId: 'op-resend-1', resolution: 'not-sent', resolvedBy: 'user' });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.record.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(resolved.record.retryable, true);
  assert.equal(resolved.record.userResolved, true);
  assert.equal(resolved.record.resolution, 'not-sent');
  assert.equal(resolved.record.code, CODES.LEDGER_USER_VERIFIED_NOT_SENT);
  assert.equal(ledger.pendingWrites('acc-resend').length, 0);
  assert.equal(ledger.assertAccountWritable('acc-resend').ok, true);
  const resolvedView = ledger.resultFor('acc-resend', 'op-resend-1');
  assertFailure(resolvedView, CODES.LEDGER_USER_VERIFIED_NOT_SENT, 'not-sent 结果');
  assert.equal(resolvedView.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(resolvedView.retryable, true);
  assert.equal(resolvedView.userResolved, true);
  assert.equal(resolvedView.resolution, 'not-sent');
  const againResolve = ledger.resolveUnknown({ accountId: 'acc-resend', operationId: 'op-resend-1', resolution: 'not-sent' });
  assertFailure(againResolve, CODES.LEDGER_STATE, '重复 resolve');

  // 重发缺 userConfirmed → CONFIRM_REQUIRED，且不创建新记录、不派发
  const noConfirm = await runLedgeredWrite(ledger, {
    accountId: 'acc-resend',
    operationId: 'op-resend-2',
    action: 'send_group_msg',
    payload,
    resendOf: 'op-resend-1',
    dispatch: fault,
    timeoutMs: 200,
    clock,
  });
  assertFailure(noConfirm, CODES.CONFIRM_REQUIRED, '重发缺确认');
  assert.equal(fault.calls, 1);
  assert.equal(ledger.get('acc-resend', 'op-resend-2'), null);

  // 复用旧 operationId → 只回旧记录（用户核对未生效），不派发
  const reuseOld = await runLedgeredWrite(ledger, {
    accountId: 'acc-resend',
    operationId: 'op-resend-1',
    action: 'send_group_msg',
    payload,
    dispatch: fault,
    timeoutMs: 200,
    clock,
  });
  assertFailure(reuseOld, CODES.LEDGER_USER_VERIFIED_NOT_SENT, '旧 opId 重放');
  assert.equal(reuseOld.userResolved, true);
  assert.equal(fault.calls, 1);

  // resendOf === operationId（新 opId 不可能等于原 opId）→ INVALID_PARAMS
  const selfResend = ledger.prepare({ accountId: 'acc-resend', operationId: 'op-self', action: 'send_group_msg', payload, resendOf: 'op-self', userConfirmed: true });
  assertFailure(selfResend, CODES.INVALID_PARAMS, 'resendOf === operationId');
  assert.equal(ledger.get('acc-resend', 'op-self'), null);
  // 指向不存在的记录 → LEDGER_NOT_FOUND
  const missingResend = ledger.prepare({ accountId: 'acc-resend', operationId: 'op-missing-resend', action: 'send_group_msg', payload, resendOf: 'op-nope', userConfirmed: true });
  assertFailure(missingResend, CODES.LEDGER_NOT_FOUND, 'resendOf 不存在');
  // 指向从未 unknown 的已确认记录 → INVALID_PARAMS
  const okFault = createFaultyDispatch({ plan: ['ok'] });
  const settled = await runLedgeredWrite(ledger, {
    accountId: 'acc-resend-other',
    operationId: 'op-ok-1',
    action: 'send_group_msg',
    payload: { group_id: 1, message: 'ok' },
    dispatch: okFault,
    timeoutMs: 200,
    clock,
  });
  assert.equal(settled.ok, true);
  const nonUnknownResend = ledger.prepare({ accountId: 'acc-resend-other', operationId: 'op-ok-2', action: 'send_group_msg', payload: { group_id: 1, message: 'ok' }, resendOf: 'op-ok-1', userConfirmed: true });
  assertFailure(nonUnknownResend, CODES.INVALID_PARAMS, 'resendOf 非 unknown');

  // 新 operationId + resendOf + userConfirmed:true → 真正重发（用户确认后的新操作）
  const resent = await runLedgeredWrite(ledger, {
    accountId: 'acc-resend',
    operationId: 'op-resend-2',
    action: 'send_group_msg',
    payload,
    resendOf: 'op-resend-1',
    userConfirmed: true,
    dispatch: fault,
    timeoutMs: 200,
    clock,
  });
  assert.equal(resent.ok, true);
  assert.equal(resent.outcome, OUT.CONFIRMED);
  assert.equal(resent.operationId, 'op-resend-2');
  assert.equal(fault.calls, 2);
  assert.equal(fault.delivered, 1);
  const newRec = ledger.get('acc-resend', 'op-resend-2');
  assert.equal(newRec.resendOf, 'op-resend-1');
  assert.equal(newRec.resendConfirmed, true);
  assert.equal(newRec.outcome, OUT.CONFIRMED);
  // 旧记录保持「用户核对未生效」，不被重发改写
  const oldRec = ledger.get('acc-resend', 'op-resend-1');
  assert.equal(oldRec.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(oldRec.resolution, 'not-sent');
});

await test('用户核对“已发送”→ resolveUnknown(confirmed) 解除阻断但保留 userResolved 标记，不伪造 receipt', async () => {
  const clock = createManualClock();
  const ledger = createSendLedger({ now: clock.now });
  const fault = createFaultyDispatch({ plan: ['timeout-after-accept'] });
  const pending = runLedgeredWrite(ledger, {
    accountId: 'acc-verified',
    operationId: 'op-verified-1',
    action: 'send_private_msg',
    payload: { user_id: 55, message: 'hi' },
    dispatch: fault,
    timeoutMs: 300,
    clock,
  });
  clock.advance(300);
  const r = await pending;
  assert.equal(r.outcome, OUT.UNKNOWN);
  assert.equal(fault.delivered, 1);
  const res = ledger.resolveUnknown({ accountId: 'acc-verified', operationId: 'op-verified-1', resolution: 'confirmed', resolvedBy: 'user' });
  assert.equal(res.ok, true);
  assert.equal(res.record.outcome, OUT.CONFIRMED);
  assert.equal(res.record.userResolved, true);
  assert.equal(res.record.resolution, 'confirmed');
  assert.equal(res.record.receipt, null);
  assert.equal(ledger.pendingWrites('acc-verified').length, 0);
  const view = ledger.resultFor('acc-verified', 'op-verified-1');
  assert.equal(view.ok, true);
  assert.equal(view.outcome, OUT.CONFIRMED);
  assert.equal(view.userResolved, true);
  assert.equal(view.resolution, 'confirmed');
  assert.equal(view.receipt, null);
  // 同一 operationId 再请求只回记录（confirmed），不调 dispatch
  const again = await runLedgeredWrite(ledger, {
    accountId: 'acc-verified',
    operationId: 'op-verified-1',
    action: 'send_private_msg',
    payload: { user_id: 55, message: 'hi' },
    dispatch: fault,
    timeoutMs: 300,
    clock,
  });
  assert.equal(again.ok, true);
  assert.equal(again.outcome, OUT.CONFIRMED);
  assert.equal(again.userResolved, true);
  assert.equal(fault.calls, 1);
  assert.equal(fault.delivered, 1);
});

await test('崩溃恢复：prepared → failed-before-effect；dispatch-committed 无回执 → unknown（阻断；旧 opId 不重放）', async () => {
  const clock = createManualClock({ start: 5000 });
  const store = new MemoryLedgerStore();
  const ledger1 = createSendLedger({ store, now: clock.now });
  assert.equal(ledger1.prepare({ accountId: 'acc-crash-a', operationId: 'op-crash-a', action: 'send_group_msg', payload: { group_id: 1, message: 'a' } }).ok, true);
  assert.equal(ledger1.commitDispatch({ accountId: 'acc-crash-a', operationId: 'op-crash-a' }).ok, true);
  assert.equal(ledger1.prepare({ accountId: 'acc-crash-b', operationId: 'op-crash-b', action: 'send_group_msg', payload: { group_id: 2, message: 'b' } }).ok, true);

  // 模拟 worker 进程崩溃：ledger1 不再使用，从持久化快照新建账本
  const snapBefore = store.load();
  assert.equal(snapBefore.records.length, 2);
  assert.equal(snapBefore.records.find((r) => r.operationId === 'op-crash-a').phase, LEDGER_PHASES.DISPATCH_COMMITTED);
  assert.equal(snapBefore.records.find((r) => r.operationId === 'op-crash-b').phase, LEDGER_PHASES.PREPARED);
  const ledger2 = createSendLedger({ store, now: clock.now });
  assert.equal(ledger2.list().length, 2);
  assert.deepEqual(ledger2.pendingWrites().map((r) => r.operationId).sort(), ['op-crash-a', 'op-crash-b']);
  // 恢复前投影：a 已像 unknown（pending），b 是 prepared 进行中
  const aBefore = ledger2.resultFor('acc-crash-a', 'op-crash-a');
  assert.equal(aBefore.outcome, OUT.UNKNOWN);
  assert.equal(aBefore.retryable, false);
  const bBefore = ledger2.resultFor('acc-crash-b', 'op-crash-b');
  assertFailure(bBefore, CODES.OPERATION_IN_PROGRESS, 'prepared 投影');
  assert.equal(bBefore.blocked, true);

  // recover：a → unknown；b → failed-before-effect(retryable)
  const recovered = ledger2.recover();
  assert.equal(recovered.ok, true);
  assert.equal(recovered.recovered.length, 2);
  const afterA = ledger2.get('acc-crash-a', 'op-crash-a');
  const afterB = ledger2.get('acc-crash-b', 'op-crash-b');
  assert.equal(afterA.phase, LEDGER_PHASES.SETTLED);
  assert.equal(afterA.outcome, OUT.UNKNOWN);
  assert.equal(afterA.retryable, false);
  assert.equal(afterA.recovered, true);
  assert.deepEqual(afterA.history.map((h) => h.phase), [LEDGER_PHASES.PREPARED, LEDGER_PHASES.DISPATCH_COMMITTED, LEDGER_PHASES.SETTLED]);
  assert.equal(afterB.phase, LEDGER_PHASES.SETTLED);
  assert.equal(afterB.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(afterB.code, CODES.LEDGER_RECOVERED_PREPARED);
  assert.equal(afterB.retryable, true);
  assert.equal(afterB.recovered, true);

  // 只有 a（unknown 未处理）仍阻断；b 的账号已可写
  const chk = ledger2.assertAccountWritable('acc-crash-a');
  assertFailure(chk, CODES.WRITE_BLOCKED, '恢复后未决 unknown 阻断');
  assert.deepEqual(chk.pendingOperationIds, ['op-crash-a']);
  assert.equal(ledger2.assertAccountWritable('acc-crash-b').ok, true);
  assert.equal(ledger2.pendingWrites('acc-crash-a').length, 1);
  assert.equal(ledger2.pendingWrites('acc-crash-b').length, 0);

  // 再加载一次快照，确认恢复结果已持久化；二次 recover 不再改动
  const ledger3 = createSendLedger({ store, now: clock.now });
  assert.equal(ledger3.get('acc-crash-a', 'op-crash-a').outcome, OUT.UNKNOWN);
  assert.equal(ledger3.get('acc-crash-b', 'op-crash-b').outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(ledger3.recover().recovered.length, 0);

  // 旧 opId 重放 a 不会 dispatch；新 opId 仍被阻断
  const fault = createFaultyDispatch({ plan: ['ok', 'ok'] });
  const replayA = await runLedgeredWrite(ledger3, {
    accountId: 'acc-crash-a',
    operationId: 'op-crash-a',
    action: 'send_group_msg',
    payload: { group_id: 1, message: 'a' },
    dispatch: fault,
    timeoutMs: 100,
    clock,
  });
  assertFailure(replayA, CODES.RESULT_UNKNOWN, '恢复后的 unknown 重放');
  assert.equal(fault.calls, 0);
  const newWhileBlocked = await runLedgeredWrite(ledger3, {
    accountId: 'acc-crash-a',
    operationId: 'op-crash-a-new',
    action: 'send_group_msg',
    payload: { group_id: 3, message: 'c' },
    dispatch: fault,
    timeoutMs: 100,
    clock,
  });
  assertFailure(newWhileBlocked, CODES.WRITE_BLOCKED, '未处理 unknown 仍阻断');
  assert.equal(fault.calls, 0);

  // b 账号恢复为 failed-before-effect，可直接用新 operationId 写
  const bNew = await runLedgeredWrite(ledger3, {
    accountId: 'acc-crash-b',
    operationId: 'op-crash-b-2',
    action: 'send_group_msg',
    payload: { group_id: 22, message: 'b2' },
    dispatch: fault,
    timeoutMs: 100,
    clock,
  });
  assert.equal(bNew.ok, true);
  assert.equal(fault.calls, 1);

  // 用户核对 a 未生效后解除；a 可用新 operationId 写
  assert.equal(ledger3.resolveUnknown({ accountId: 'acc-crash-a', operationId: 'op-crash-a', resolution: 'not-sent' }).ok, true);
  assert.equal(ledger3.assertAccountWritable('acc-crash-a').ok, true);
  const aNew = await runLedgeredWrite(ledger3, {
    accountId: 'acc-crash-a',
    operationId: 'op-crash-a-2',
    action: 'send_group_msg',
    payload: { group_id: 11, message: 'a2' },
    dispatch: fault,
    timeoutMs: 100,
    clock,
  });
  assert.equal(aNew.ok, true);
  assert.equal(fault.calls, 2);
  const ledger4 = createSendLedger({ store, now: clock.now });
  assert.equal(ledger4.get('acc-crash-a', 'op-crash-a').outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(ledger4.get('acc-crash-a', 'op-crash-a').resolution, 'not-sent');
});

await test('限流：令牌桶按账号 × 类型 × scope 隔离，容量/补充可配置，拒绝带 retryAfterMs', () => {
  const clock = createManualClock({ start: 0 });
  const limiter = new RateLimiter({
    now: clock.now,
    config: { login: { capacity: 1, refillPerSecond: 1 }, read: { capacity: 2, refillPerSecond: 2 }, write: { capacity: 1, refillPerSecond: 0.5 } },
  });
  assert.deepEqual([...RATE_LIMIT_KINDS], ['login', 'read', 'write']);
  let p = limiter.peek({ accountId: 'acc-r', kind: 'write' });
  assert.equal(p.ok, true);
  assert.equal(p.allowed, true);
  assert.equal(p.remaining, 0);
  assert.equal(p.capacity, 1);
  assert.equal(p.cost, 1);
  // peek 不消费
  p = limiter.peek({ accountId: 'acc-r', kind: 'write' });
  assert.equal(p.ok, true);
  let w = limiter.acquire({ accountId: 'acc-r', kind: 'write' });
  assert.equal(w.ok, true);
  assert.equal(w.allowed, true);
  assert.equal(w.remaining, 0);
  const wReject = limiter.acquire({ accountId: 'acc-r', kind: 'write' });
  assertFailure(wReject, CODES.RATE_LIMITED, 'write 限流');
  assert.equal(wReject.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(wReject.allowed, false);
  assert.equal(wReject.retryable, true);
  assert.equal(wReject.retryAfterMs, 2000);
  assert.ok(wReject.hint.includes('2000'));
  assert.deepEqual(wReject.sideEffect, { attempted: false, known: true, committed: false });
  assert.equal(wReject.remaining, 0);

  // read 桶不受影响（容量 2）
  assert.equal(limiter.acquire({ accountId: 'acc-r', kind: 'read' }).ok, true);
  assert.equal(limiter.acquire({ accountId: 'acc-r', kind: 'read' }).ok, true);
  const rReject = limiter.acquire({ accountId: 'acc-r', kind: 'read' });
  assertFailure(rReject, CODES.RATE_LIMITED, 'read 限流');
  assert.equal(rReject.retryAfterMs, 500);
  assert.ok(rReject.hint.includes('500'));

  // login 桶独立（容量 1、1/s）
  assert.equal(limiter.acquire({ accountId: 'acc-r', kind: 'login' }).ok, true);
  const lReject = limiter.acquire({ accountId: 'acc-r', kind: 'login' });
  assertFailure(lReject, CODES.RATE_LIMITED, 'login 限流');
  assert.equal(lReject.retryAfterMs, 1000);

  // 其他账号独立；同账号不同 scope 独立
  assert.equal(limiter.acquire({ accountId: 'acc-r2', kind: 'write' }).ok, true);
  assert.equal(limiter.acquire({ accountId: 'acc-r', kind: 'write', scope: 'group:1' }).ok, true);
  assertFailure(limiter.acquire({ accountId: 'acc-r', kind: 'write', scope: 'group:1' }), CODES.RATE_LIMITED, 'scope 限流');

  // 经过 1500ms：write 补 0.75 枚，仍不够；再等 500ms 足够
  clock.advance(1500);
  let wait = limiter.acquire({ accountId: 'acc-r', kind: 'write' });
  assertFailure(wait, CODES.RATE_LIMITED, '部分补充仍拒');
  assert.equal(wait.retryAfterMs, 500);
  clock.advance(500);
  w = limiter.acquire({ accountId: 'acc-r', kind: 'write' });
  assert.equal(w.ok, true);
  assert.equal(w.remaining, 0);

  // peek 反映余额但不消费
  assert.equal(limiter.peek({ accountId: 'acc-r', kind: 'write', scope: 'peek-scope' }).ok, true);
  const peeked = limiter.peek({ accountId: 'acc-r', kind: 'write', scope: 'peek-scope' });
  assert.equal(peeked.ok, true);
  assert.equal(peeked.remaining, 0);
  assert.equal(peeked.tokens, 1);
  assert.equal(limiter.acquire({ accountId: 'acc-r', kind: 'write', scope: 'peek-scope' }).ok, true);

  // reset：按账号清空
  const cleared = limiter.reset({ accountId: 'acc-r' });
  assert.ok(cleared >= 3);
  assert.equal(limiter.acquire({ accountId: 'acc-r', kind: 'write' }).ok, true);

  // refillPerSecond=0：拒绝但不建议重试
  const zero = new RateLimiter({ now: clock.now, config: { write: { capacity: 1, refillPerSecond: 0 } } });
  assert.equal(zero.acquire({ accountId: 'acc-z', kind: 'write' }).ok, true);
  const zeroReject = zero.acquire({ accountId: 'acc-z', kind: 'write' });
  assertFailure(zeroReject, CODES.RATE_LIMITED, '不补充桶');
  assert.equal(zeroReject.retryable, false);
  assert.equal(zeroReject.retryAfterMs, null);

  // 非法参数
  assertFailure(limiter.acquire({ accountId: 'acc-r', kind: 'media' }), CODES.INVALID_PARAMS, '非法 kind');
  assertFailure(limiter.acquire({ accountId: '', kind: 'read' }), CODES.INVALID_PARAMS, '空 accountId');
  assertFailure(limiter.acquire({ accountId: 'acc-r', kind: 'read', cost: 0 }), CODES.INVALID_PARAMS, 'cost=0');
  const tooBig = limiter.acquire({ accountId: 'acc-r', kind: 'read', cost: 3 });
  assertFailure(tooBig, CODES.RATE_LIMITED, 'cost>capacity');
  assert.equal(tooBig.retryable, false);

  // 默认可部分覆盖：保留其余默认
  const def = normalizeRateLimitConfig({ write: { capacity: 2 } });
  assert.equal(def.write.capacity, 2);
  assert.equal(def.write.refillPerSecond, DEFAULT_RATE_LIMIT_CONFIG.write.refillPerSecond);
  assert.equal(def.read.capacity, DEFAULT_RATE_LIMIT_CONFIG.read.capacity);
  assert.throws(() => new RateLimiter({ config: { write: { capacity: 0 } } }), /capacity/);
  assert.throws(() => new RateLimiter({ config: { write: { refillPerSecond: -1 } } }), /refillPerSecond/);
  assert.throws(() => normalizeRateLimitConfig({ media: { capacity: 1 } }), /未知的限流桶类型/);
});

await test('runLedgeredWrite 集成限流：被限流不派发、落 failed-before-effect 且不阻断；补充后新 opId 成功', async () => {
  const clock = createManualClock({ start: 1000 });
  const ledger = createSendLedger({ now: clock.now });
  const limiter = new RateLimiter({ now: clock.now, config: { write: { capacity: 1, refillPerSecond: 1 } } });
  const fault = createFaultyDispatch({ plan: ['ok', 'ok'], receiptBase: 9000 });
  const base = {
    accountId: 'acc-limit',
    action: 'send_group_msg',
    payload: { group_id: 30001, message: 'limit' },
    dispatch: fault,
    timeoutMs: 500,
    clock,
    rateLimiter: limiter,
  };
  const r1 = await runLedgeredWrite(ledger, { ...base, operationId: 'op-limit-1' });
  assert.equal(r1.ok, true);
  assert.equal(fault.calls, 1);
  const r2 = await runLedgeredWrite(ledger, { ...base, operationId: 'op-limit-2' });
  assertFailure(r2, CODES.RATE_LIMITED, '第 2 笔被限流');
  assert.equal(r2.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(r2.retryable, true);
  assert.equal(r2.retryAfterMs, 1000);
  assert.equal(fault.calls, 1);
  const rec2 = ledger.get('acc-limit', 'op-limit-2');
  assert.equal(rec2.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(rec2.code, CODES.RATE_LIMITED);
  assert.equal(rec2.attempts, 0);
  assert.equal(rec2.retryAfterMs, 1000);
  assert.equal(ledger.pendingWrites('acc-limit').length, 0);

  // 被限流的记录不阻断同账号新写；令牌补充后新 opId 成功
  clock.advance(1000);
  const r3 = await runLedgeredWrite(ledger, { ...base, operationId: 'op-limit-3' });
  assert.equal(r3.ok, true);
  assert.equal(r3.outcome, OUT.CONFIRMED);
  assert.equal(fault.calls, 2);
  assert.equal(ledger.list('acc-limit').length, 3);

  // 重试已被限流的旧 opId 只回限流失败记录，不重新消耗令牌也不派发
  const replay = await runLedgeredWrite(ledger, { ...base, operationId: 'op-limit-2' });
  assertFailure(replay, CODES.RATE_LIMITED, '旧 opId 重放限流记录');
  assert.equal(replay.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(fault.calls, 2);
});

await test('retry 纯判定：unknown 永不重试；写默认 0 次重试；读默认 1 次重试；退避/抖动可注入', () => {
  assert.deepEqual([...RETRY_KINDS], ['read', 'write']);
  assert.equal(DEFAULT_RETRY_POLICY.read.maxAttempts, 2);
  assert.equal(DEFAULT_RETRY_POLICY.write.maxAttempts, 1);
  const rp = resolveRetryPolicy('write', { write: { maxAttempts: 3 } });
  assert.equal(rp.maxAttempts, 3);
  assert.equal(rp.baseDelayMs, DEFAULT_RETRY_POLICY.write.baseDelayMs);
  assert.throws(() => resolveRetryPolicy('media'), /未知的重试类别/);
  assert.throws(() => resolveRetryPolicy('read', { read: { maxAttempts: 0 } }), /maxAttempts/);
  assert.throws(() => resolveRetryPolicy('read', { read: { jitterRatio: 2 } }), /jitterRatio/);

  // 退避：无抖动时 attempt1=base、attempt2=2*base、封顶 maxDelayMs
  const pol = { baseDelayMs: 100, maxDelayMs: 250, jitterRatio: 0 };
  assert.equal(computeBackoffDelay(1, pol, () => 0.5), 100);
  assert.equal(computeBackoffDelay(2, pol, () => 0.5), 200);
  assert.equal(computeBackoffDelay(3, pol, () => 0.5), 250);
  // 抖动：random=0 → base*(1-ratio)，random=1 → base*(1+ratio)
  assert.equal(computeBackoffDelay(1, { baseDelayMs: 100, maxDelayMs: 1000, jitterRatio: 0.2 }, () => 0), 80);
  assert.equal(computeBackoffDelay(1, { baseDelayMs: 100, maxDelayMs: 1000, jitterRatio: 0.2 }, () => 1), 120);
  assert.equal(computeBackoffDelay(1, { baseDelayMs: 100, maxDelayMs: 1000, jitterRatio: 0.2 }, () => 0.5), 100);
  assert.ok(computeBackoffDelay(5, { baseDelayMs: 100, maxDelayMs: 150, jitterRatio: 0.5 }, () => 1) <= 150);

  // unknown：即便 retryable:true 且 maxAttempts 很大也不重试
  const unknown = { ok: false, outcome: OUT.UNKNOWN, code: CODES.RESULT_UNKNOWN, retryable: true, error: 'e', hint: 'h' };
  let d = decideRetry(unknown, { kind: 'write', policy: { write: { maxAttempts: 5, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } } });
  assert.equal(d.retry, false);
  assert.equal(d.reason, 'unknown-never-retried');
  assert.equal(d.delayMs, 0);
  d = decideRetry(unknown, { kind: 'read', policy: { read: { maxAttempts: 5, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } } });
  assert.equal(d.retry, false);
  // 只靠 code 也会被识别为 unknown
  d = decideRetry({ ok: false, code: CODES.RESULT_UNKNOWN, retryable: true }, { kind: 'read', policy: { read: { maxAttempts: 5, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } } });
  assert.equal(d.retry, false);

  // blocked / 不可重试 / 次数上限
  const failed = { ok: false, outcome: OUT.FAILED_BEFORE_EFFECT, retryable: true, error: 'e', hint: 'h' };
  assert.equal(decideRetry({ ...failed, blocked: true }, { kind: 'write', policy: { write: { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } }, attempt: 1 }).reason, 'blocked');
  assert.equal(decideRetry({ ...failed, retryable: false }, { kind: 'read', policy: { read: { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } }, attempt: 1 }).reason, 'not-retryable');
  assert.equal(decideRetry(failed, { kind: 'write', attempt: 1 }).reason, 'max-attempts');
  assert.equal(decideRetry(failed, { kind: 'write', attempt: 2, policy: { write: { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } } }).reason, 'max-attempts');
  d = decideRetry(failed, { kind: 'write', attempt: 1, policy: { write: { maxAttempts: 2, baseDelayMs: 10, maxDelayMs: 5, jitterRatio: 0 } }, random: () => 0.5 });
  assert.equal(d.retry, true);
  assert.equal(d.delayMs, 5);
  assert.equal(d.reason, 'failed-before-effect-retryable');

  // read 默认允许 1 次（attempt 1 < maxAttempts 2）
  d = decideRetry({ ok: false, outcome: OUT.FAILED_BEFORE_EFFECT, retryable: true }, { kind: 'read', attempt: 1, random: () => 0.5 });
  assert.equal(d.retry, true);
  assert.equal(d.delayMs, 200);
  assert.equal(d.reason, 'retryable');
  assert.equal(decideRetry({ ok: false, outcome: OUT.FAILED_BEFORE_EFFECT, retryable: true }, { kind: 'read', attempt: 2, random: () => 0.5 }).reason, 'max-attempts');

  // 写操作非 failed-before-effect 不重试
  d = decideRetry({ ok: false, outcome: 'other', retryable: true }, { kind: 'write', attempt: 1, policy: { write: { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } } });
  assert.equal(d.reason, 'write-needs-failed-before-effect');

  // 尊重服务端 retryAfterMs（大于退避时取它）
  d = decideRetry({ ...failed, retryAfterMs: 250 }, { kind: 'read', attempt: 1, random: () => 0.5 });
  assert.equal(d.retry, true);
  assert.equal(d.delayMs, 250);
});

await test('withRetry：只重试 retryable 的 failed-before-effect（写显式放开）/ 读失败；unknown、blocked、默认写立即停止', async () => {
  const sleeps = [];
  const sleep = async (ms) => {
    sleeps.push(ms);
  };

  // 写：显式放开 2 次，第一次 failed-before-effect retryable → 重试成功
  let calls = 0;
  const r1 = await withRetry(
    async ({ attempt }) => {
      calls += 1;
      if (attempt === 1) return { ok: false, outcome: OUT.FAILED_BEFORE_EFFECT, retryable: true, code: 'QQ_RUNTIME_PERMISSION_DENIED', error: 'e', hint: 'h' };
      return { ok: true, outcome: OUT.CONFIRMED, retryable: false, receipt: { message_id: 1 } };
    },
    { kind: 'write', policy: { write: { maxAttempts: 2, baseDelayMs: 7, maxDelayMs: 10, jitterRatio: 0 } }, sleep },
  );
  assert.equal(calls, 2);
  assert.equal(r1.ok, true);
  assert.deepEqual(sleeps, [7]);

  // 写：默认策略下 failed-before-effect retryable 也不重试
  calls = 0;
  sleeps.length = 0;
  const r2 = await withRetry(async () => {
    calls += 1;
    return { ok: false, outcome: OUT.FAILED_BEFORE_EFFECT, code: 'QQ_RUNTIME_PERMISSION_DENIED', retryable: true, error: 'e', hint: 'h' };
  }, { kind: 'write', sleep });
  assertFailure(r2, 'QQ_RUNTIME_PERMISSION_DENIED', '写默认不重试');
  assert.equal(calls, 1);
  assert.deepEqual(sleeps, []);

  // 写：unknown 即便 retryable:true + maxAttempts 4 → 1 次
  calls = 0;
  const r3 = await withRetry(async () => {
    calls += 1;
    return { ok: false, outcome: OUT.UNKNOWN, code: CODES.RESULT_UNKNOWN, retryable: true, error: 'e', hint: 'h' };
  }, { kind: 'write', policy: { write: { maxAttempts: 4, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } }, sleep });
  assert.equal(calls, 1);
  assert.equal(r3.outcome, OUT.UNKNOWN);

  // 读：unknown 同样 1 次
  calls = 0;
  await withRetry(async () => {
    calls += 1;
    return { ok: false, outcome: OUT.UNKNOWN, retryable: true, error: 'e', hint: 'h' };
  }, { kind: 'read', policy: { read: { maxAttempts: 4, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } }, sleep });
  assert.equal(calls, 1);

  // blocked 不重试
  calls = 0;
  sleeps.length = 0;
  await withRetry(async () => {
    calls += 1;
    return { ok: false, code: CODES.WRITE_BLOCKED, blocked: true, retryable: true, outcome: OUT.FAILED_BEFORE_EFFECT, error: 'e', hint: 'h' };
  }, { kind: 'write', policy: { write: { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } }, sleep });
  assert.equal(calls, 1);
  assert.deepEqual(sleeps, []);

  // 读：默认 maxAttempts=2，第一次 retryable 失败 → 第二次成功
  calls = 0;
  sleeps.length = 0;
  const seen = [];
  const r4 = await withRetry(
    async ({ attempt }) => {
      calls += 1;
      seen.push(attempt);
      if (attempt === 1) return { ok: false, retryable: true, retryAfterMs: 30, error: 'e', hint: 'h' };
      return { ok: true, data: { x: 1 } };
    },
    {
      kind: 'read',
      random: () => 0.5,
      sleep,
      onAttempt: ({ attempt, result }) => {
        assert.equal(typeof result.ok, 'boolean');
        assert.equal(attempt, calls);
      },
    },
  );
  assert.equal(calls, 2);
  assert.deepEqual(seen, [1, 2]);
  assert.equal(r4.ok, true);
  assert.equal(sleeps.length, 1);
  assert.equal(sleeps[0], 200); // backoff 200 > retryAfterMs 30

  // 读：两次都失败 → 仅 2 次尝试
  calls = 0;
  const r5 = await withRetry(async () => {
    calls += 1;
    return { ok: false, code: 'QQ_RUNTIME_UPSTREAM', retryable: true, error: 'e', hint: 'h' };
  }, { kind: 'read', sleep, random: () => 0.5 });
  assert.equal(calls, 2);
  assertFailure(r5, 'QQ_RUNTIME_UPSTREAM', '读重试耗尽');

  // 写：包装层内抛出异常 → unknown、不重试、hint 引导核对
  calls = 0;
  const r6 = await withRetry(async () => {
    calls += 1;
    throw new Error('boom in wrapper');
  }, { kind: 'write', policy: { write: { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } }, sleep });
  assertFailure(r6, CODES.REQUEST_FAILED, '写包装层异常');
  assert.equal(r6.outcome, OUT.UNKNOWN);
  assert.equal(r6.retryable, false);
  assert.equal(calls, 1);
  assert.ok(r6.hint.includes('核对'));

  // 读：异常不重试
  calls = 0;
  const r7 = await withRetry(async () => {
    calls += 1;
    throw new Error('read exploded');
  }, { kind: 'read', policy: { read: { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 5, jitterRatio: 0 } }, sleep });
  assertFailure(r7, CODES.REQUEST_FAILED, '读异常');
  assert.equal(calls, 1);
  assert.ok(r7.error.includes('read exploded'));
});

await test('输入校验：失败对象 code/error/hint 非空，且不创建账本记录', async () => {
  const clock = createManualClock();
  const ledger = createSendLedger({ now: clock.now });
  const fault = createFaultyDispatch({ plan: ['ok'] });
  const base = { accountId: 'acc-validate', operationId: 'op-validate', action: 'send_group_msg', payload: { group_id: 1, message: 'v' }, dispatch: fault, timeoutMs: 100, clock };
  const cases = [
    ['缺 dispatch', { ...base, dispatch: undefined }, CODES.INVALID_PARAMS],
    ['timeoutMs=0', { ...base, timeoutMs: 0 }, CODES.INVALID_PARAMS],
    ['timeoutMs 非数字', { ...base, timeoutMs: '100' }, CODES.INVALID_PARAMS],
    ['空 accountId', { ...base, accountId: '  ' }, CODES.INVALID_PARAMS],
    ['缺 action', { ...base, action: '' }, CODES.INVALID_PARAMS],
    ['缺 operationId', { ...base, operationId: '' }, CODES.INVALID_PARAMS],
    [
      '循环引用 payload',
      {
        ...base,
        payload: (() => {
          const p = {};
          p.self = p;
          return p;
        })(),
      },
      CODES.INVALID_PARAMS,
    ],
    ['函数 payload', { ...base, payload: { fn: () => {} } }, CODES.INVALID_PARAMS],
    ['NaN payload', { ...base, payload: { n: NaN } }, CODES.INVALID_PARAMS],
    ['非法 rateLimiter', { ...base, rateLimiter: {} }, CODES.INVALID_PARAMS],
    ['非法 signal', { ...base, signal: {} }, CODES.INVALID_PARAMS],
  ];
  for (const [label, req, code] of cases) {
    const r = await runLedgeredWrite(ledger, req);
    assertFailure(r, code, label);
  }
  assert.equal(ledger.list().length, 0);
  assert.equal(fault.calls, 0);
  const nullLedger = await runLedgeredWrite(null, base);
  assertFailure(nullLedger, CODES.INVALID_PARAMS, '空 ledger');
  const nullReq = await runLedgeredWrite(ledger, null);
  assertFailure(nullReq, CODES.INVALID_PARAMS, '空 request');
  assert.equal(clock.pendingTimers(), 0);

  // settle 不存在的记录
  const nf = ledger.settle({ accountId: 'a', operationId: 'nope', outcome: 'confirmed' });
  assertFailure(nf, CODES.LEDGER_NOT_FOUND, 'settle 不存在');
  // 非法 outcome 拒绝，且不结算记录
  assert.equal(ledger.prepare({ accountId: 'acc-v2', operationId: 'op-v2', action: 'send_group_msg', payload: { group_id: 2 } }).ok, true);
  const badSettle = ledger.settle({ accountId: 'acc-v2', operationId: 'op-v2', outcome: 'sent' });
  assertFailure(badSettle, CODES.INVALID_PARAMS, 'settle 非法 outcome');
  assert.equal(ledger.get('acc-v2', 'op-v2').outcome, null);
  // 未 commitDispatch 的记录不能派发：重复 op 返回 prepared 投影（blocked），不调 dispatch
  const preparedDup = await runLedgeredWrite(ledger, {
    accountId: 'acc-v2',
    operationId: 'op-v2',
    action: 'send_group_msg',
    payload: { group_id: 2 },
    dispatch: fault,
    timeoutMs: 100,
    clock,
  });
  assertFailure(preparedDup, CODES.OPERATION_IN_PROGRESS, 'prepared 投影');
  assert.equal(preparedDup.blocked, true);
  assert.equal(fault.calls, 0);
});

await test('取消边界：派发前取消 → failed-before-effect(retryable)；派发后取消 → unknown', async () => {
  const clock = createManualClock();
  const ledger = createSendLedger({ now: clock.now });
  const fault = createFaultyDispatch({ plan: ['ok', 'ok'] });
  const ac1 = new AbortController();
  ac1.abort();
  const r1 = await runLedgeredWrite(ledger, {
    accountId: 'acc-cancel',
    operationId: 'op-cancel-before',
    action: 'send_group_msg',
    payload: { group_id: 1, message: 'c1' },
    dispatch: fault,
    timeoutMs: 200,
    clock,
    signal: ac1.signal,
  });
  assertFailure(r1, CODES.CANCELLED, '派发前取消');
  assert.equal(r1.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(r1.retryable, true);
  assert.equal(fault.calls, 0);
  assert.equal(ledger.pendingWrites('acc-cancel').length, 0);

  // 派发后取消：永不回执的故障 + 外部 AbortController 触发 abort → unknown
  const ac2 = new AbortController();
  const fault2 = createFaultyDispatch({ plan: ['timeout-after-accept'] });
  const pending = runLedgeredWrite(ledger, {
    accountId: 'acc-cancel',
    operationId: 'op-cancel-after',
    action: 'send_group_msg',
    payload: { group_id: 2, message: 'c2' },
    dispatch: fault2,
    timeoutMs: 5000,
    clock,
    signal: ac2.signal,
  });
  await flush();
  assert.equal(fault2.calls, 1);
  assert.equal(fault2.delivered, 1);
  ac2.abort();
  const r2 = await pending;
  assertFailure(r2, CODES.RESULT_UNKNOWN, '派发后取消');
  assert.equal(r2.outcome, OUT.UNKNOWN);
  assert.equal(r2.retryable, false);
  assert.equal(fault2.calls, 1);
  assert.equal(clock.pendingTimers(), 0);
  assert.equal(ledger.pendingWrites('acc-cancel').length, 1);
});

await test('故障夹具：ok / reject / network-error-after-accept / throw / invalid-response 的判定与统计', async () => {
  const clock = createManualClock();
  const ledger = createSendLedger({ now: clock.now });
  const make = (plan) => createFaultyDispatch({ plan });
  const req = (accountId, operationId, payload, fault) =>
    runLedgeredWrite(ledger, { accountId, operationId, action: 'send_group_msg', payload, dispatch: fault, timeoutMs: 100, clock });

  // 自定义回执的明确成功
  let f = make([{ type: 'ok', receipt: { message_id: 424242 } }]);
  let r = await req('acc-f-ok', 'op-f-ok', { group_id: 1 }, f);
  assert.equal(r.ok, true);
  assert.equal(r.receipt.message_id, 424242);
  assert.equal(f.calls, 1);
  assert.equal(f.delivered, 1);

  // 远端明确拒绝 → failed-before-effect（不重试）
  f = make(['reject']);
  r = await req('acc-f-reject', 'op-f-reject', { group_id: 2 }, f);
  assertFailure(r, 'QQ_RUNTIME_PERMISSION_DENIED', 'reject');
  assert.equal(r.outcome, OUT.FAILED_BEFORE_EFFECT);
  assert.equal(r.retryable, false);
  assert.equal(f.calls, 1);
  assert.equal(f.delivered, 0);
  assert.equal(ledger.pendingWrites('acc-f-reject').length, 0);

  // 派发后网络异常 → unknown
  f = make(['network-error-after-accept', 'ok']);
  r = await req('acc-f-net', 'op-f-net', { group_id: 3 }, f);
  assertFailure(r, CODES.RESULT_UNKNOWN, 'network-error-after-accept');
  assert.equal(r.outcome, OUT.UNKNOWN);
  assert.equal(r.retryable, false);
  assert.ok(r.error.includes('ECONNRESET'));
  assert.equal(f.calls, 1);
  assert.equal(f.delivered, 1);
  assert.equal(f.events.length, 1);
  assert.equal(f.events[0].delivered, true);
  assert.equal(ledger.pendingWrites('acc-f-net').length, 1);

  // dispatch 内抛异常 → unknown
  f = make(['throw']);
  r = await req('acc-f-throw', 'op-f-throw', { group_id: 4 }, f);
  assertFailure(r, CODES.RESULT_UNKNOWN, 'throw');
  assert.equal(r.outcome, OUT.UNKNOWN);
  assert.equal(f.calls, 1);
  assert.equal(f.delivered, 0);

  // 畸形响应（字符串）→ unknown（INVALID_RESPONSE 属于模糊码）
  f = make(['invalid-response', 'invalid-response']);
  r = await req('acc-f-bad', 'op-f-bad', { group_id: 5 }, f);
  assertFailure(r, CODES.INVALID_RESPONSE, 'invalid-response');
  assert.equal(r.outcome, OUT.UNKNOWN);

  // 永不 resolve 的 timeout-before-accept 由手动时钟触发后仍是 unknown
  f = make(['timeout-before-accept']);
  const pending = req('acc-f-hang', 'op-f-hang', { group_id: 6 }, f);
  clock.advance(100);
  r = await pending;
  assert.equal(r.outcome, OUT.UNKNOWN);
  assert.ok(r.error.includes('timeoutMs=100'));
  assert.equal(f.calls, 1);
  assert.equal(f.delivered, 0);
  // 夹具统计默认值
  assert.deepEqual(f.plan, ['timeout-before-accept']);
  assert.ok(FAULT_TYPES.includes('timeout-after-accept'));
});

console.log(`\n# qq-native policy: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
