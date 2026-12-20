// W1-01 QQ Runtime 统一契约底座自测（contract.js + capabilities.js / adapter.js 兼容层）。
// 全离线、零外部依赖、不启动任何服务、不触碰真实 QQ / SnowLuma / 外网。
// 运行：node scripts/test-qq-native-contract.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as C from '../src/qq-runtime/contract.js';
import * as CAP from '../src/qq-runtime/capabilities.js';
import * as AD from '../src/qq-runtime/adapter.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const RUNTIME_DIR = path.join(REPO_ROOT, 'src', 'qq-runtime');

let passed = 0;
const failures = [];
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ok   ' + name);
  } catch (err) {
    failures.push({ name, err });
    console.log('  FAIL ' + name + ' — ' + (err && err.message ? err.message : String(err)));
  }
}
function section(title) {
  console.log('\n== ' + title + ' ==');
}
const NOW = Date.UTC(2026, 0, 2, 3, 4, 5);
const NOW_ISO = new Date(NOW).toISOString();
const isIso = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;
const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
const issueShape = (it) => nonEmpty(it.path) && nonEmpty(it.code) && nonEmpty(it.message) && nonEmpty(it.hint);
const codesOf = (issues) => issues.map((x) => x.code);
const pathsOf = (issues) => issues.map((x) => x.path);
const CODES = C.QQ_RUNTIME_CODES;

/* -------------------------------------------------------------------------- */
section('A. 模块边界：contract.js 零依赖，兼容层保留旧导出');
/* -------------------------------------------------------------------------- */

check('contract.js 没有任何 import / require / 动态 import（不依赖 @snowluma）', () => {
  const src = fs.readFileSync(path.join(RUNTIME_DIR, 'contract.js'), 'utf8');
  assert.ok(!/^\s*import\s/m.test(src), 'contract.js 不应有静态 import');
  assert.ok(!/\brequire\s*\(/.test(src), 'contract.js 不应 require()');
  assert.ok(!/\bimport\s*\(/.test(src), 'contract.js 不应动态 import()');
  assert.ok(src.includes("QQ_CONTRACT_VERSION = '1'"));
});

check('adapter.js / capabilities.js 没有顶层 @snowluma 必需 import', () => {
  for (const f of ['adapter.js', 'capabilities.js']) {
    const src = fs.readFileSync(path.join(RUNTIME_DIR, f), 'utf8');
    assert.ok(!/from\s*['"]@snowluma/.test(src), `${f} 不应静态 import @snowluma`);
    assert.ok(!/import\s*\(\s*['"]@snowluma/.test(src), `${f} 不应动态 import @snowluma`);
    assert.ok(!/require\s*\(\s*['"]@snowluma/.test(src), `${f} 不应 require @snowluma`);
  }
});

check('QQ_CONTRACT_VERSION = "1" 且 QQ_CONTRACT_CAPABILITIES 自述完整', () => {
  assert.equal(C.QQ_CONTRACT_VERSION, '1');
  assert.equal(C.QQ_DEFAULT_REQUEST_TIMEOUT_MS, 20000);
  assert.equal(C.QQ_CONTRACT_CAPABILITIES.contractVersion, '1');
  for (const k of ['errorCodes', 'resultBuilders', 'outcomeEnum', 'healthBuilder', 'capabilitySnapshot', 'actionMetadata', 'configValidation']) {
    assert.equal(C.QQ_CONTRACT_CAPABILITIES.has[k], true, `has.${k}`);
  }
  assert.ok(Object.isFrozen(C.QQ_CONTRACT_CAPABILITIES));
});

check('adapter.js 兼容再导出与 contract.js 同一引用（旧调用方不换 import 也拿到新 API）', () => {
  for (const name of [
    'QQ_RUNTIME_CODES', 'QQ_RUNTIME_ERROR_CATALOG', 'QQ_RUNTIME_CODE_VALUES', 'QQ_CONTRACT_VERSION',
    'fail', 'okResult', 'successResult', 'errorResult', 'disabledResult', 'legacySdkMissingResult', 'nativeBackendMissingResult',
    'QQEngineError', 'normalizeError', 'normalizeRuntimeCode', 'isKnownRuntimeCode',
    'QQ_RUNTIME_OUTCOMES', 'OUTCOMES', 'SIDE_EFFECTS', 'makeSideEffect', 'isOutcome',
    'CAPABILITY_STATUS', 'CAPABILITY_SOURCES', 'CAPABILITY_LEVELS', 'PROBE_SAFE_ACTIONS', 'isProbeSafeAction',
    'ONE_BOT_CORE_ACTIONS', 'ONE_BOT_COMMON_ACTIONS', 'SNOWLUMA_EXTENSION_ACTIONS', 'ACTION_CAPABILITY_TABLE',
    'capabilityLevelOf', 'isConclusiveUnsupported', 'ACTION_METADATA', 'actionMetadata', 'riskLevelOf', 'isReadOnlyAction',
    'withCapabilityReportMeta', 'CAPABILITY_SUPPORTS', 'capabilityAction', 'capabilitySnapshot', 'capabilitySnapshotFromReport',
    'createHealthReport', 'healthEvidence', 'validateQQConfig', 'normalizeQQConfig', 'diffQQConfigKeys', 'isRestartRequiredQQConfigKey',
    'QQ_CONFIG_DEFAULTS', 'QQ_CONFIG_ERROR_CODES'
  ]) {
    assert.equal(AD[name], C[name], `adapter.js 应再导出 contract.js 的 ${name}（同一引用）`);
  }
  assert.equal(AD.DEFAULT_REQUEST_TIMEOUT_MS, C.QQ_DEFAULT_REQUEST_TIMEOUT_MS);
  assert.equal(AD.CapabilityLedger, CAP.CapabilityLedger);
  assert.equal(typeof AD.BackendAdapter, 'function');
});

check('capabilities.js 保留旧导出名且与 contract.js 同源（同一引用）', () => {
  for (const name of [
    'CAPABILITY_LEVELS', 'CAPABILITY_STATUS', 'CAPABILITY_SOURCES', 'PROBE_SAFE_ACTIONS', 'isProbeSafeAction',
    'ONE_BOT_CORE_ACTIONS', 'ONE_BOT_COMMON_ACTIONS', 'SNOWLUMA_EXTENSION_ACTIONS', 'ACTION_CAPABILITY_TABLE',
    'capabilityLevelOf', 'isConclusiveUnsupported', 'ACTION_METADATA', 'actionMetadata', 'capabilitySnapshotFromReport',
    'withCapabilityReportMeta', 'QQ_CONTRACT_VERSION', 'ACTION_RISK_LEVELS', 'riskLevelOf', 'isReadOnlyAction',
    'CAPABILITY_SUPPORTS', 'CAPABILITY_SNAPSHOT_SOURCES', 'capabilityAction', 'capabilitySnapshot'
  ]) {
    assert.equal(CAP[name], C[name], `capabilities.js 的 ${name} 应与 contract.js 同一引用`);
  }
  for (const name of ['CapabilityLedger', 'CAPABILITY_LEVELS', 'CAPABILITY_STATUS', 'CAPABILITY_SOURCES', 'PROBE_SAFE_ACTIONS', 'ACTION_METADATA', 'capabilitySnapshotFromReport']) {
    assert.ok(CAP.default && CAP.default[name] !== undefined, `capabilities.js default 导出缺 ${name}`);
  }
});

check('adapter.js 新版 capabilitiesReport(meta) 带 contractVersion / generatedAt / 版本信息', () => {
  const ba = new AD.BackendAdapter({ kind: 'contract-test', version: '1.2.3' });
  const rep = ba.capabilitiesReport({ now: NOW, accountId: 'primary', warnings: ['w1'] });
  assert.equal(rep.contractVersion, '1');
  assert.equal(rep.generatedAt, NOW_ISO);
  assert.equal(rep.backend.kind, 'contract-test');
  assert.equal(rep.backend.version, '1.2.3');
  assert.equal(rep.backendId, 'contract-test');
  assert.equal(rep.backendVersion, '1.2.3');
  assert.equal(rep.accountId, 'primary');
  assert.deepEqual(rep.warnings, ['w1']);
  assert.ok(Array.isArray(rep.actions));
  assert.equal(rep.summary.total, rep.actions.length);
  assert.equal(typeof rep.generation, 'number');
  assert.equal(typeof rep.updatedAt, 'number');
  const snap = C.capabilitySnapshotFromReport(rep, { now: NOW, accountId: 'primary' });
  assert.equal(snap.contractVersion, '1');
  assert.equal(snap.backendId, 'contract-test');
  assert.equal(snap.backendVersion, '1.2.3');
  assert.equal(snap.accountId, 'primary');
  assert.ok(isIso(snap.generatedAt));
});

/* -------------------------------------------------------------------------- */
section('B. 错误码全集 / 目录 / 别名归一化');
/* -------------------------------------------------------------------------- */

check('关键错误码：DISABLED / LEGACY_SDK_MISSING / NATIVE_BACKEND_MISSING 与既有 runtime/backend 码', () => {
  assert.equal(CODES.DISABLED, 'QQ_RUNTIME_DISABLED');
  assert.equal(CODES.LEGACY_SDK_MISSING, 'QQ_RUNTIME_LEGACY_SDK_MISSING');
  assert.equal(CODES.NATIVE_BACKEND_MISSING, 'QQ_RUNTIME_NATIVE_BACKEND_MISSING');
  for (const k of [
    'BACKEND_NOT_FOUND', 'BACKEND_START_FAILED', 'AUTH_FAILED', 'LOGIN_REQUIRED', 'UNSUPPORTED_CAPABILITY',
    'BACKEND_DISCONNECTED', 'TIMEOUT', 'ABORTED', 'NOT_STARTED', 'INVALID_ARGUMENT', 'INVALID_RESPONSE',
    'WRONG_ENDPOINT', 'REQUEST_FAILED', 'LAUNCH_NOT_ALLOWED', 'SERVER_START_FAILED', 'ALREADY_RUNNING',
    'STOP_TIMEOUT', 'BACKEND_UNAVAILABLE', 'CONFIG_INVALID', 'HEALTH_UNKNOWN', 'ACCOUNT_REQUIRED', 'ACCOUNT_NOT_FOUND',
    'QR_EXPIRED', 'LOGIN_FAILED', 'SESSION_EXPIRED', 'PROTOCOL_UNSUPPORTED', 'PERMISSION_DENIED', 'ROLE_REQUIRED',
    'RATE_LIMITED', 'UPSTREAM_ERROR', 'CANCELLED', 'RESULT_UNKNOWN', 'COMMIT_TIMEOUT',
    'CONFIRM_REQUIRED', 'CONFIRM_INVALID', 'POLICY_BLOCKED', 'INTERNAL_ERROR'
  ]) {
    assert.equal(CODES[k], `QQ_RUNTIME_${k}`, `缺错误码 ${k}`);
  }
});

check('错误目录自洽：每个 code 都有非空 error/hint/category 与布尔 retryable，值唯一且冻结', () => {
  const entries = Object.entries(C.QQ_RUNTIME_ERROR_CATALOG);
  assert.ok(entries.length >= 50, `目录条目过少：${entries.length}`);
  const seen = new Set();
  for (const [code, e] of entries) {
    assert.ok(!seen.has(code), `重复 code ${code}`);
    seen.add(code);
    assert.equal(e.code, code);
    assert.ok(Object.prototype.hasOwnProperty.call(CODES, e.key), `${code} 的 key ${e.key} 必须存在于 CODES`);
    assert.equal(CODES[e.key], code);
    assert.ok(nonEmpty(e.category), `${code} category`);
    assert.equal(typeof e.retryable, 'boolean');
    assert.ok(nonEmpty(e.error), `${code} error`);
    assert.ok(nonEmpty(e.hint), `${code} hint`);
    assert.ok(Object.isFrozen(e));
  }
  assert.deepEqual([...C.QQ_RUNTIME_CODE_VALUES].sort(), [...seen].sort());
  assert.equal(C.QQ_RUNTIME_CODE_VALUES.length, seen.size);
  assert.ok(Object.isFrozen(C.QQ_RUNTIME_CODES));
  assert.ok(Object.isFrozen(C.QQ_RUNTIME_ERROR_CATALOG));
  assert.ok(Object.isFrozen(C.QQ_RUNTIME_CODE_VALUES));
  for (const k of ['DISABLED', 'LEGACY_SDK_MISSING', 'NATIVE_BACKEND_MISSING', 'RESULT_UNKNOWN', 'COMMIT_TIMEOUT']) {
    assert.equal(CODES[k], `QQ_RUNTIME_${k}`);
  }
});

check('retryable 默认值：只读/传输类可重试，写不确定/鉴权/能力类不可重试', () => {
  assert.equal(C.QQ_RUNTIME_ERROR_CATALOG[CODES.TIMEOUT].retryable, true);
  assert.equal(C.QQ_RUNTIME_ERROR_CATALOG[CODES.BACKEND_DISCONNECTED].retryable, true);
  assert.equal(C.QQ_RUNTIME_ERROR_CATALOG[CODES.RATE_LIMITED].retryable, true);
  for (const k of ['AUTH_FAILED', 'UNSUPPORTED_CAPABILITY', 'RESULT_UNKNOWN', 'COMMIT_TIMEOUT', 'INVALID_ARGUMENT', 'DISABLED', 'POLICY_BLOCKED']) {
    assert.equal(C.QQ_RUNTIME_ERROR_CATALOG[CODES[k]].retryable, false, `${k} 不应默认可重试`);
  }
  assert.equal(C.QQ_RUNTIME_ERROR_CATALOG[CODES.DISABLED].category, 'config');
  assert.equal(C.QQ_RUNTIME_ERROR_CATALOG[CODES.RESULT_UNKNOWN].category, 'unknown');
});

check('normalizeRuntimeCode：完整值 / key / 别名 / 未知值原样；isKnownRuntimeCode 只认目录内', () => {
  assert.equal(C.normalizeRuntimeCode('QQ_RUNTIME_TIMEOUT'), 'QQ_RUNTIME_TIMEOUT');
  assert.equal(C.normalizeRuntimeCode('TIMEOUT'), 'QQ_RUNTIME_TIMEOUT');
  assert.equal(C.normalizeRuntimeCode('  QQ_RUNTIME_DISABLED  '), 'QQ_RUNTIME_DISABLED');
  assert.equal(C.normalizeRuntimeCode('QQ_RUNTIME_BACKEND_DISABLED'), CODES.DISABLED);
  assert.equal(C.normalizeRuntimeCode('QQ_RUNTIME_UNSUPPORTED_PROTOCOL'), CODES.PROTOCOL_UNSUPPORTED);
  assert.equal(C.normalizeRuntimeCode('QQ_RUNTIME_PARAM_UNSUPPORTED'), CODES.UNSUPPORTED_PARAM);
  assert.equal(C.normalizeRuntimeCode('QQ_RUNTIME_INVALID_PARAM'), CODES.INVALID_PARAMS);
  assert.equal(C.normalizeRuntimeCode('QQ_RUNTIME_WHATEVER'), 'QQ_RUNTIME_WHATEVER');
  assert.equal(C.normalizeRuntimeCode(''), '');
  assert.equal(C.normalizeRuntimeCode(null), '');
  assert.equal(C.normalizeRuntimeCode(123), '');
  assert.equal(C.isKnownRuntimeCode('QQ_RUNTIME_DISABLED'), true);
  assert.equal(C.isKnownRuntimeCode('DISABLED'), true);
  assert.equal(C.isKnownRuntimeCode('QQ_RUNTIME_BACKEND_DISABLED'), true);
  assert.equal(C.isKnownRuntimeCode('QQ_RUNTIME_WHATEVER'), false);
  assert.equal(C.isKnownRuntimeCode(''), false);
  assert.ok(Object.isFrozen(C.QQ_RUNTIME_CODE_ALIASES));
});

/* -------------------------------------------------------------------------- */
section('C. Result 构造器 / outcome / sideEffect / 异常归一化');
/* -------------------------------------------------------------------------- */

check('旧兼容 fail / okResult 形状不变：fail 永不缺 error/hint，okResult 不注入新字段', () => {
  const f = C.fail('QQ_RUNTIME_TIMEOUT');
  assert.equal(f.ok, false);
  assert.equal(f.code, 'QQ_RUNTIME_TIMEOUT');
  assert.equal(f.error, C.QQ_RUNTIME_ERROR_CATALOG[CODES.TIMEOUT].error);
  assert.equal(f.hint, C.QQ_RUNTIME_ERROR_CATALOG[CODES.TIMEOUT].hint);
  assert.equal(f.contractVersion, undefined);
  assert.equal(f.at, undefined);
  assert.equal(f.outcome, undefined);
  const f2 = C.fail('TIMEOUT', '', '', { requestId: 'r1', extraField: 1 });
  assert.equal(f2.code, 'QQ_RUNTIME_TIMEOUT');
  assert.ok(nonEmpty(f2.error));
  assert.ok(nonEmpty(f2.hint));
  assert.equal(f2.requestId, 'r1');
  assert.equal(f2.extraField, 1);
  const f3 = C.fail('QQ_RUNTIME_TIMEOUT', '自定义错误', '自定义下一步');
  assert.equal(f3.error, '自定义错误');
  assert.equal(f3.hint, '自定义下一步');
  const f4 = C.fail(undefined);
  assert.equal(f4.code, 'QQ_RUNTIME_REQUEST_FAILED');
  assert.ok(nonEmpty(f4.error) && nonEmpty(f4.hint));

  const ok = C.okResult({ a: 1 });
  assert.deepEqual(ok, { ok: true, data: { a: 1 } });
  assert.equal(ok.contractVersion, undefined);
  assert.equal(ok.at, undefined);
  const ok2 = C.okResult('x', { action: 'get_status' });
  assert.deepEqual(ok2, { ok: true, data: 'x', action: 'get_status' });
  assert.equal(C.okResult(undefined).data, undefined);
  assert.equal(C.okResult(1).ok, true);
});

check('successResult：contractVersion / warnings / at(ISO) + 透传字段且不可被 extra 篡改成功语义', () => {
  const r = C.successResult({ hello: 'world' }, { at: NOW, warnings: ['only-a-warning'], action: 'get_status', accountId: 'primary' });
  assert.equal(r.contractVersion, '1');
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, { hello: 'world' });
  assert.deepEqual(r.warnings, ['only-a-warning']);
  assert.equal(r.at, NOW_ISO);
  assert.equal(r.action, 'get_status');
  assert.equal(r.accountId, 'primary');
  assert.deepEqual(C.successResult('d').warnings, []);
  assert.ok(isIso(C.successResult('d').at));
  const r2 = C.successResult('d', { ok: false, data: 'bad', warnings: 'nope', contractVersion: '9', at: '2026-01-02T03:04:05Z' });
  assert.equal(r2.ok, true);
  assert.equal(r2.data, 'd');
  assert.equal(r2.contractVersion, '1');
  assert.deepEqual(r2.warnings, []);
  assert.equal(r2.at, '2026-01-02T03:04:05.000Z');
});

check('errorResult 默认：failed-before-effect、retryable 取目录、error/hint 非空、at ISO、无多余 sideEffect', () => {
  const t = C.errorResult(CODES.TIMEOUT);
  assert.equal(t.contractVersion, '1');
  assert.equal(t.ok, false);
  assert.equal(t.code, 'QQ_RUNTIME_TIMEOUT');
  assert.equal(t.error, C.QQ_RUNTIME_ERROR_CATALOG[CODES.TIMEOUT].error);
  assert.equal(t.hint, C.QQ_RUNTIME_ERROR_CATALOG[CODES.TIMEOUT].hint);
  assert.equal(t.retryable, true);
  assert.equal(t.outcome, 'failed-before-effect');
  assert.equal(t.sideEffect, undefined);
  assert.ok(isIso(t.at));
  const arg = C.errorResult(CODES.INVALID_ARGUMENT, '', '', { at: NOW, action: 'send_group_msg', actionId: 'a1' });
  assert.equal(arg.retryable, false);
  assert.equal(arg.error, C.QQ_RUNTIME_ERROR_CATALOG[CODES.INVALID_ARGUMENT].error);
  assert.ok(nonEmpty(arg.hint));
  assert.equal(arg.at, NOW_ISO);
  assert.equal(arg.action, 'send_group_msg');
  assert.equal(arg.actionId, 'a1');
  const custom = C.errorResult(CODES.TIMEOUT, 'my err', 'my hint', { retryable: false, outcome: 'failed-before-effect' });
  assert.equal(custom.error, 'my err');
  assert.equal(custom.hint, 'my hint');
  assert.equal(custom.retryable, false);
  const unknownCode = C.errorResult('X_NOT_A_REAL_CODE');
  assert.equal(unknownCode.code, 'X_NOT_A_REAL_CODE');
  assert.equal(unknownCode.error, C.QQ_RUNTIME_FALLBACK_ERROR);
  assert.equal(unknownCode.hint, C.QQ_RUNTIME_FALLBACK_HINT);
  assert.equal(unknownCode.outcome, 'failed-before-effect');
  assert.equal(unknownCode.retryable, false);
  const unknownInput = C.errorResult('X_NOT_A_REAL_CODE', 'e', 'h', { outcome: 'bogus-outcome', retryable: 'yes' });
  assert.equal(unknownInput.outcome, 'failed-before-effect');
  assert.equal(unknownInput.retryable, false);
});

check('RESULT_UNKNOWN / COMMIT_TIMEOUT：outcome=unknown、强制 retryable=false、sideEffect.unknown', () => {
  for (const k of ['RESULT_UNKNOWN', 'COMMIT_TIMEOUT']) {
    const r = C.errorResult(CODES[k], '', '', { retryable: true });
    assert.equal(r.outcome, 'unknown', k);
    assert.equal(r.retryable, false, `${k} 不可自动重试`);
    assert.deepEqual(r.sideEffect, { attempted: true, known: false, committed: null });
    assert.ok(nonEmpty(r.error) && nonEmpty(r.hint));
  }
  const forced = C.errorResult(CODES.TIMEOUT, '', '', { outcome: 'unknown', retryable: true });
  assert.equal(forced.outcome, 'unknown');
  assert.equal(forced.retryable, false);
  const se = C.errorResult(CODES.UPSTREAM_ERROR, '', '', { outcome: 'unknown', sideEffect: { attempted: true, known: true, committed: true } });
  assert.equal(se.retryable, false);
  assert.deepEqual(se.sideEffect, { attempted: true, known: true, committed: true });
});

check('errorResult 显式 sideEffect 经 makeSideEffect 归一化；extra 其他字段透传', () => {
  const r = C.errorResult(CODES.TIMEOUT, '', '', { sideEffect: { attempted: true, known: true, committed: false }, accountId: 'primary', details: { x: 1 } });
  assert.deepEqual(r.sideEffect, { attempted: true, known: true, committed: false });
  assert.equal(r.accountId, 'primary');
  assert.deepEqual(r.details, { x: 1 });
  const r2 = C.errorResult(CODES.TIMEOUT, '', '', { sideEffect: { attempted: false, known: true, committed: true } });
  assert.deepEqual(r2.sideEffect, { attempted: false, known: true, committed: false });
  const r3 = C.errorResult(CODES.TIMEOUT, '', '', { sideEffect: { attempted: true, known: false, committed: true } });
  assert.deepEqual(r3.sideEffect, { attempted: true, known: false, committed: null });
  const r4 = C.errorResult(CODES.TIMEOUT, '', '', { sideEffect: null });
  assert.deepEqual(r4.sideEffect, { attempted: false, known: false, committed: null });
});

check('outcome 枚举有限且与策略层 TERMINAL_OUTCOMES 一致；isOutcome 拒绝未知值', () => {
  assert.deepEqual({ ...C.QQ_RUNTIME_OUTCOMES }, { CONFIRMED: 'confirmed', FAILED_BEFORE_EFFECT: 'failed-before-effect', UNKNOWN: 'unknown' });
  assert.deepEqual([...C.QQ_RUNTIME_OUTCOME_VALUES], ['confirmed', 'failed-before-effect', 'unknown']);
  assert.equal(C.OUTCOMES, C.QQ_RUNTIME_OUTCOMES);
  assert.equal(C.OUTCOME_VALUES, C.QQ_RUNTIME_OUTCOME_VALUES);
  assert.equal(C.QQ_RUNTIME_TERMINAL_OUTCOMES, C.QQ_RUNTIME_OUTCOME_VALUES);
  for (const v of ['confirmed', 'failed-before-effect', 'unknown']) assert.equal(C.isOutcome(v), true);
  for (const v of ['sent', 'failed', 'not_sent', '', null, undefined, 'UNKNOWN', 1]) assert.equal(C.isOutcome(v), false, String(v));
  assert.ok(Object.isFrozen(C.QQ_RUNTIME_OUTCOMES));
  assert.ok(Object.isFrozen(C.QQ_RUNTIME_OUTCOME_VALUES));
});

check('makeSideEffect 一致化；SIDE_EFFECTS 每次返回新对象', () => {
  assert.deepEqual(C.makeSideEffect(), { attempted: false, known: false, committed: null });
  assert.deepEqual(C.makeSideEffect({ attempted: false, known: true, committed: true }), { attempted: false, known: true, committed: false });
  assert.deepEqual(C.makeSideEffect({ attempted: true, known: true, committed: true }), { attempted: true, known: true, committed: true });
  assert.deepEqual(C.makeSideEffect({ attempted: true, known: true, committed: 'yes' }), { attempted: true, known: true, committed: null });
  assert.deepEqual(C.makeSideEffect({ attempted: true, known: false, committed: true }), { attempted: true, known: false, committed: null });
  assert.deepEqual(C.makeSideEffect(null), { attempted: false, known: false, committed: null });
  assert.deepEqual(C.SIDE_EFFECTS.none(), { attempted: false, known: true, committed: false });
  assert.deepEqual(C.SIDE_EFFECTS.committed(), { attempted: true, known: true, committed: true });
  assert.deepEqual(C.SIDE_EFFECTS.failed(), { attempted: true, known: true, committed: false });
  assert.deepEqual(C.SIDE_EFFECTS.unknown(), { attempted: true, known: false, committed: null });
  assert.notEqual(C.SIDE_EFFECTS.none(), C.SIDE_EFFECTS.none());
  const a = C.SIDE_EFFECTS.unknown(); a.attempted = false;
  assert.deepEqual(C.SIDE_EFFECTS.unknown(), { attempted: true, known: false, committed: null });
  assert.ok(Object.isFrozen(C.SIDE_EFFECTS));
});

check('快捷工厂：disabledResult / legacySdkMissingResult / nativeBackendMissingResult', () => {
  const d = C.disabledResult({ action: 'request' });
  assert.equal(d.code, CODES.DISABLED);
  assert.equal(d.ok, false);
  assert.equal(d.outcome, 'failed-before-effect');
  assert.equal(d.retryable, false);
  assert.ok(nonEmpty(d.error) && nonEmpty(d.hint));
  assert.equal(d.action, 'request');
  assert.equal(d.contractVersion, '1');
  assert.ok(isIso(d.at));
  const l = C.legacySdkMissingResult();
  assert.equal(l.code, CODES.LEGACY_SDK_MISSING);
  assert.ok(nonEmpty(l.error) && nonEmpty(l.hint));
  const n = C.nativeBackendMissingResult();
  assert.equal(n.code, CODES.NATIVE_BACKEND_MISSING);
  assert.ok(nonEmpty(n.error) && nonEmpty(n.hint));
});

check('QQEngineError：带 code/hint/extra，toResult() 转旧形状 fail', () => {
  const e = new C.QQEngineError('TIMEOUT', '', '', { requestId: 'r9' });
  assert.ok(e instanceof Error);
  assert.equal(e.name, 'QQEngineError');
  assert.equal(e.code, 'QQ_RUNTIME_TIMEOUT');
  assert.equal(e.message, C.QQ_RUNTIME_ERROR_CATALOG[CODES.TIMEOUT].error);
  assert.equal(e.hint, C.QQ_RUNTIME_ERROR_CATALOG[CODES.TIMEOUT].hint);
  assert.equal(e.requestId, 'r9');
  const r = e.toResult();
  assert.equal(r.ok, false);
  assert.equal(r.code, 'QQ_RUNTIME_TIMEOUT');
  assert.equal(r.error, e.message);
  assert.equal(r.hint, e.hint);
  assert.equal(r.requestId, 'r9');
  const e2 = new C.QQEngineError('QQ_RUNTIME_DISABLED', 'm', 'h', { x: 1 });
  assert.equal(e2.message, 'm');
  assert.equal(e2.hint, 'h');
  assert.equal(e2.x, 1);
});

check('normalizeError：Error / QQEngineError / 已结构化失败 / 普通值 都得到非空 code+error+hint', () => {
  const a = C.normalizeError(new Error('boom'), 'QQ_RUNTIME_TIMEOUT');
  assert.equal(a.ok, false);
  assert.equal(a.code, 'QQ_RUNTIME_TIMEOUT');
  assert.equal(a.error, 'boom');
  assert.ok(nonEmpty(a.hint));
  const b = C.normalizeError(new C.QQEngineError('QQ_RUNTIME_DISABLED'));
  assert.equal(b.code, 'QQ_RUNTIME_DISABLED');
  assert.ok(nonEmpty(b.error) && nonEmpty(b.hint));
  const c = C.normalizeError(C.fail('QQ_RUNTIME_DISABLED', '自定义', 'hint1', { x: 5 }));
  assert.equal(c.code, 'QQ_RUNTIME_DISABLED');
  assert.equal(c.error, '自定义');
  assert.equal(c.hint, 'hint1');
  assert.equal(c.x, 5);
  const d = C.normalizeError({ ok: false, code: 'QQ_RUNTIME_TIMEOUT', message: 'slow' });
  assert.equal(d.code, 'QQ_RUNTIME_TIMEOUT');
  assert.equal(d.error, 'slow');
  assert.ok(nonEmpty(d.hint));
  const e = C.normalizeError('plain string');
  assert.equal(e.ok, false);
  assert.ok(nonEmpty(e.code) && nonEmpty(e.error) && nonEmpty(e.hint));
});

/* -------------------------------------------------------------------------- */
section('D. 动作元数据 / 风险分级 / 能力快照');
/* -------------------------------------------------------------------------- */

check('PROBE_SAFE_ACTIONS 只有三个只读探针；全部 R0 / readOnly / probeSafe', () => {
  assert.deepEqual([...C.PROBE_SAFE_ACTIONS], ['get_login_info', 'get_status', 'get_version_info']);
  for (const a of C.PROBE_SAFE_ACTIONS) {
    assert.equal(C.isProbeSafeAction(a), true);
    assert.equal(C.isReadOnlyAction(a), true);
    const m = C.actionMetadata(a);
    assert.equal(m.probeSafe, true);
    assert.equal(m.readOnly, true);
    assert.equal(m.mutating, false);
    assert.equal(m.riskLevel, 'R0');
    assert.equal(m.known, true);
  }
  for (const a of ['send_group_msg', 'delete_msg', 'send_like', 'set_group_kick']) {
    assert.equal(C.isProbeSafeAction(a), false, `${a} 是写操作，不能是探针`);
    assert.equal(C.isReadOnlyAction(a), false);
    assert.equal(C.actionMetadata(a).probeSafe, false);
    assert.equal(C.actionMetadata(a).mutating, true);
  }
  assert.equal(C.isProbeSafeAction(undefined), false);
  assert.equal(C.isProbeSafeAction('get_status '), false);
});

check('动作目录自洽：三档分级无重复、ACTION_METADATA 全覆盖、条目不变量成立', () => {
  const all = [...C.ONE_BOT_CORE_ACTIONS, ...C.ONE_BOT_COMMON_ACTIONS, ...C.SNOWLUMA_EXTENSION_ACTIONS];
  assert.equal(new Set(all).size, all.length, '动作目录不应重复');
  assert.equal(Object.keys(C.ACTION_METADATA).length, all.length);
  assert.equal(Object.keys(C.ACTION_CAPABILITY_TABLE).length, all.length);
  for (const a of all) {
    const m = C.ACTION_METADATA[a];
    const t = C.ACTION_CAPABILITY_TABLE[a];
    assert.ok(m && t, `缺元数据 ${a}`);
    assert.equal(m.action, a);
    assert.equal(m.level, t.level);
    assert.equal(m.snowlumaOnly, t.snowlumaOnly === true);
    assert.equal(m.known, true);
    assert.equal(m.readOnly, !m.mutating);
    assert.equal(m.readOnly, m.riskLevel === 'R0');
    assert.ok(['R0', 'R1', 'R2', 'R3'].includes(m.riskLevel));
    assert.equal(m.probeSafe, C.PROBE_SAFE_ACTIONS.includes(a));
    assert.ok(Object.isFrozen(m));
  }
  assert.ok(Object.isFrozen(C.ACTION_METADATA));
  assert.ok(Object.isFrozen(C.ONE_BOT_CORE_ACTIONS));
  assert.ok(Object.isFrozen(C.ONE_BOT_COMMON_ACTIONS));
  assert.ok(Object.isFrozen(C.SNOWLUMA_EXTENSION_ACTIONS));
});

check('风险分级 R0–R3 代表动作', () => {
  const r0 = ['get_login_info', 'get_status', 'get_group_list', 'get_friend_list', 'get_msg', 'get_image', 'get_record', 'get_profile_like'];
  const r1 = ['send_private_msg', 'send_group_msg', 'send_msg', 'send_like', 'set_friend_remark', 'set_qq_profile', 'send_poke', 'group_poke', 'friend_poke', 'add_custom_face', 'modify_custom_face'];
  const r2 = ['delete_msg', 'set_group_ban', 'set_group_admin', 'set_group_card', 'set_friend_add_request', 'set_group_add_request', 'upload_group_file', 'upload_private_file', 'send_qzone_msg', 'like_qzone', 'comment_qzone'];
  const r3 = ['set_group_kick', 'set_group_leave', 'set_group_whole_ban', 'delete_friend', 'delete_qzone_msg'];
  for (const a of r0) { assert.equal(C.actionMetadata(a).riskLevel, 'R0', a); assert.equal(C.actionMetadata(a).readOnly, true, a); }
  for (const a of r1) { assert.equal(C.actionMetadata(a).riskLevel, 'R1', a); assert.equal(C.actionMetadata(a).mutating, true, a); }
  for (const a of r2) { assert.equal(C.actionMetadata(a).riskLevel, 'R2', a); assert.equal(C.actionMetadata(a).mutating, true, a); }
  for (const a of r3) { assert.equal(C.actionMetadata(a).riskLevel, 'R3', a); assert.equal(C.actionMetadata(a).mutating, true, a); }
  assert.equal(C.riskLevelOf('send_group_msg'), 'R1');
  assert.equal(C.riskLevelOf('no_such_action'), 'R2');
  assert.equal(C.capabilityLevelOf('get_login_info'), 'core');
  assert.equal(C.capabilityLevelOf('send_group_msg'), 'core');
  assert.equal(C.capabilityLevelOf('set_friend_remark'), 'common');
  assert.equal(C.capabilityLevelOf('send_qzone_msg'), 'snowluma');
  assert.equal(C.capabilityLevelOf('nope'), 'unknown');
  assert.equal(C.isConclusiveUnsupported(CODES.UNSUPPORTED_CAPABILITY), true);
  assert.equal(C.isConclusiveUnsupported('UNSUPPORTED_CAPABILITY'), true);
  assert.equal(C.isConclusiveUnsupported(CODES.TIMEOUT), false);
  assert.equal(C.isConclusiveUnsupported('QQ_RUNTIME_UPSTREAM_ERROR'), false);
});

check('未知动作按保守默认：known:false / 可写 / R2 / 不可探测 / 非 SnowLuma 专有', () => {
  const m = C.actionMetadata('no_such_action');
  assert.deepEqual({ ...m }, {
    action: 'no_such_action', level: 'unknown', snowlumaOnly: false, probeSafe: false,
    readOnly: false, mutating: true, riskLevel: 'R2', known: false
  });
  assert.ok(Object.isFrozen(m));
  const m2 = C.actionMetadata(undefined);
  assert.equal(m2.action, '');
  assert.equal(m2.known, false);
  assert.equal(C.actionMetadata(null).action, '');
  assert.equal(C.isReadOnlyAction('no_such_action'), false);
  assert.equal(C.riskLevelOf('no_such_action'), 'R2');
});

check('withCapabilityReportMeta：补版本/生成时间，不丢旧字段、不改入参、meta 可覆盖', () => {
  const base = {
    backend: { kind: 'mock', version: '1.2.3' },
    generation: 2,
    updatedAt: 1234,
    summary: { supported: 1, unknown: 2, unsupported: 0, total: 3 },
    actions: [{ action: 'get_status', status: 'supported', source: 'probe' }]
  };
  const rep = C.withCapabilityReportMeta(base, {
    now: NOW, accountId: 'primary', warnings: ['w'], probedAt: '2026-01-01T00:00:00Z', buildId: 'b1', protocol: 'v11'
  });
  assert.equal(rep.contractVersion, '1');
  assert.equal(rep.generatedAt, NOW_ISO);
  assert.equal(rep.backendId, 'mock');
  assert.equal(rep.backendVersion, '1.2.3');
  assert.equal(rep.accountId, 'primary');
  assert.deepEqual(rep.warnings, ['w']);
  assert.equal(rep.probedAt, '2026-01-01T00:00:00.000Z');
  assert.equal(rep.expiresAt, null);
  assert.equal(rep.buildId, 'b1');
  assert.equal(rep.protocol, 'v11');
  assert.equal(rep.generation, 2);
  assert.equal(rep.updatedAt, 1234);
  assert.equal(rep.actions, base.actions);
  assert.equal(base.contractVersion, undefined, '不应修改入参');
  assert.equal(base.generatedAt, undefined);

  const override = C.withCapabilityReportMeta(rep, { now: NOW + 1000, backendVersion: '9.9.9', generatedAt: '2026-01-03T00:00:00Z' });
  assert.equal(override.backendVersion, '9.9.9');
  assert.equal(override.generatedAt, '2026-01-03T00:00:00.000Z');
  assert.equal(override.accountId, 'primary', '未传的 meta 字段沿用报告原值');

  const empty = C.withCapabilityReportMeta(null);
  assert.equal(empty.contractVersion, '1');
  assert.ok(isIso(empty.generatedAt));
  assert.deepEqual(empty.backend, { kind: 'unknown', version: '0.0.0' });
  assert.deepEqual(empty.warnings, []);
  assert.equal(empty.probedAt, null);
  assert.equal(empty.buildId, null);
});

check('capabilityAction / capabilitySnapshot：support/source 有限值归一化，Map 与对象入参，缺省字段保守', () => {
  const a = C.capabilityAction({ support: 'yes', source: 'probe', requires: ['login', '', 7], evidence: { k: 1 }, limits: 0, reason: 'r', hint: 'h' });
  assert.deepEqual(a, { support: 'yes', source: 'probe', requires: ['login'], evidence: { k: 1 }, limits: 0, reason: 'r', hint: 'h' });
  assert.deepEqual(C.capabilityAction({}), { support: 'unknown', source: 'config', requires: [] });
  assert.deepEqual(C.capabilityAction({ support: 'bogus', source: 'bogus', requires: 'x' }), { support: 'unknown', source: 'config', requires: [] });
  assert.deepEqual(C.capabilityAction(null), { support: 'unknown', source: 'config', requires: [] });
  assert.deepEqual(Object.keys(C.capabilityAction({ evidence: null, limits: null, reason: '', hint: '' })).sort(), ['requires', 'source', 'support']);

  const snap = C.capabilitySnapshot({
    now: NOW, accountId: 'primary', backendId: 'native', backendVersion: '0.1.0', warnings: ['w'],
    probedAt: '2026-01-01T00:00:00Z', expiresAt: '2026-01-02T00:00:00Z',
    actions: new Map([
      ['get_status', { support: 'yes', source: 'probe', requires: ['login'] }],
      ['send_group_msg', { support: 'bogus', source: 'bogus' }]
    ])
  });
  assert.equal(snap.ok, true);
  assert.equal(snap.contractVersion, '1');
  assert.equal(snap.generatedAt, NOW_ISO);
  assert.equal(snap.accountId, 'primary');
  assert.equal(snap.backendId, 'native');
  assert.equal(snap.backendVersion, '0.1.0');
  assert.equal(snap.probedAt, '2026-01-01T00:00:00.000Z');
  assert.equal(snap.expiresAt, '2026-01-02T00:00:00.000Z');
  assert.deepEqual(snap.warnings, ['w']);
  assert.deepEqual(Object.keys(snap.actions).sort(), ['get_status', 'send_group_msg']);
  assert.deepEqual(snap.actions.get_status, { support: 'yes', source: 'probe', requires: ['login'] });
  assert.equal(snap.actions.send_group_msg.support, 'unknown');
  assert.equal(snap.actions.send_group_msg.source, 'config');

  const snap2 = C.capabilitySnapshot({ actions: { get_login_info: { support: 'yes', source: 'advertised' } }, now: NOW });
  assert.equal(snap2.actions.get_login_info.support, 'yes');
  assert.equal(snap2.actions.get_login_info.source, 'advertised');
  assert.equal(snap2.accountId, null);
  assert.equal(snap2.probedAt, null);
  assert.deepEqual(snap2.warnings, []);
  const snap3 = C.capabilitySnapshot({ now: NOW, actions: new Map([['bogus', {}]]) });
  assert.equal(snap3.actions.bogus.support, 'unknown');
  assert.equal(snap3.actions.bogus.source, 'config');
  assert.equal(C.capabilitySnapshot().ok, true);
  assert.equal(C.capabilitySnapshot(null).contractVersion, '1');
  assert.ok(C.CAPABILITY_SUPPORTS && C.CAPABILITY_SNAPSHOT_SOURCES.ADVERTISED === 'advertised');
});

check('capabilitySnapshotFromReport：三态/来源映射、evidence 摘要、unknown 带 hint、unsupported 带 reason', () => {
  const report = {
    backend: { kind: 'mock', version: '2.0.0' },
    actions: [
      { action: 'get_login_info', status: 'supported', source: 'probe', version: 3, evidence: { kind: 'probe', at: NOW, detail: 'ok' } },
      { action: 'get_group_list', status: 'supported', source: 'declared', version: 1, evidence: null },
      { action: 'send_group_msg', status: 'unknown', source: 'default', version: 0, evidence: null },
      { action: 'send_like', status: 'unsupported', source: 'negative', version: 2, evidence: { kind: 'negative', at: NOW } },
      { action: 'get_status', status: 'weird', source: 'weird', evidence: null },
      { action: '', status: 'supported' },
      null
    ]
  };
  const snap = C.capabilitySnapshotFromReport(report, { now: NOW, accountId: 'primary' });
  assert.equal(snap.contractVersion, '1');
  assert.equal(snap.generatedAt, NOW_ISO);
  assert.equal(snap.accountId, 'primary');
  assert.equal(snap.backendId, 'mock');
  assert.equal(snap.backendVersion, '2.0.0');
  const a = snap.actions.get_login_info;
  assert.equal(a.support, 'yes');
  assert.equal(a.source, 'probe');
  assert.equal(a.evidence.probe, 'probe');
  assert.equal(a.evidence.at, NOW_ISO);
  assert.equal(a.evidence.resultVersion, 3);
  assert.deepEqual(a.evidence.detail, { kind: 'probe', at: NOW, detail: 'ok' });
  assert.equal(snap.actions.get_group_list.support, 'yes');
  assert.equal(snap.actions.get_group_list.source, 'advertised');
  assert.equal(snap.actions.get_group_list.evidence, undefined);
  const u = snap.actions.send_group_msg;
  assert.equal(u.support, 'unknown');
  assert.equal(u.source, 'config');
  assert.ok(nonEmpty(u.hint));
  const n = snap.actions.send_like;
  assert.equal(n.support, 'no');
  assert.equal(n.source, 'probe');
  assert.ok(nonEmpty(n.reason));
  assert.equal(snap.actions.get_status.support, 'unknown');
  assert.equal(snap.actions.get_status.source, 'config');
  assert.equal(Object.keys(snap.actions).includes(''), false);
  const snap2 = C.capabilitySnapshotFromReport(null, { now: NOW });
  assert.equal(snap2.contractVersion, '1');
  assert.deepEqual(snap2.actions, {});
  assert.equal(snap2.generatedAt, NOW_ISO);
});

/* -------------------------------------------------------------------------- */
section('E. health 构造器 / 生命周期枚举');
/* -------------------------------------------------------------------------- */

check('枚举值齐全且冻结：lifecycle / loginState / transport', () => {
  assert.deepEqual({ ...C.QQ_RUNTIME_LIFECYCLES }, { STOPPED: 'stopped', STARTING: 'starting', RUNNING: 'running', STOPPING: 'stopping', FAULTED: 'faulted' });
  assert.deepEqual(C.QQ_RUNTIME_LIFECYCLE_VALUES, ['stopped', 'starting', 'running', 'stopping', 'faulted']);
  assert.deepEqual([...C.QQ_RUNTIME_LOGIN_STATE_VALUES], ['idle', 'qr-ready', 'scanned', 'confirmed', 'expired', 'failed', 'logged-in', 'logged-out']);
  assert.deepEqual([...C.QQ_RUNTIME_TRANSPORT_VALUES], ['offline', 'connecting', 'connected', 'reconnecting', 'stalled']);
  for (const k of ['QQ_RUNTIME_LIFECYCLES', 'QQ_RUNTIME_LOGIN_STATES', 'QQ_RUNTIME_TRANSPORTS', 'QQ_RUNTIME_LIFECYCLE_VALUES', 'QQ_RUNTIME_LOGIN_STATE_VALUES', 'QQ_RUNTIME_TRANSPORT_VALUES']) {
    assert.ok(Object.isFrozen(C[k]), `${k} 应冻结`);
  }
});

check('createHealthReport 缺省：不健康但结构化，code=NOT_STARTED + 非空 error/hint + ISO at + 空证据', () => {
  const h = C.createHealthReport();
  assert.equal(h.contractVersion, '1');
  assert.equal(h.ok, false);
  assert.equal(h.healthy, false);
  assert.equal(h.code, CODES.NOT_STARTED);
  assert.ok(nonEmpty(h.error) && nonEmpty(h.hint));
  assert.equal(h.error, C.QQ_RUNTIME_ERROR_CATALOG[CODES.NOT_STARTED].error);
  assert.equal(h.accountId, null);
  assert.equal(h.backend, null);
  assert.equal(h.lifecycle, 'stopped');
  assert.equal(h.loginState, 'idle');
  assert.equal(h.transport, 'offline');
  assert.equal(h.connected, false);
  assert.equal(h.loggedIn, false);
  assert.equal(h.selfId, null);
  assert.equal(h.nickname, null);
  assert.equal(h.receiveHealthy, null);
  assert.equal(h.heartbeatStalled, false);
  assert.equal(h.lastHeartbeatAt, null);
  assert.equal(h.lastEventAt, null);
  assert.equal(h.lastProbeAt, null);
  assert.equal(h.lastProbeOk, null);
  assert.deepEqual(h.evidence, []);
  assert.ok(isIso(h.at));
});

check('健康路径：healthy:true → ok:true 且不强行塞 code；透传字段保留；evidence 归一化', () => {
  const h = C.createHealthReport({
    now: NOW, healthy: true, lifecycle: 'running', loginState: 'logged-in', transport: 'connected',
    connected: true, loggedIn: true, selfId: '10001', nickname: 'tester', accountId: 'primary',
    backend: { kind: 'mock', version: '1.0.0' }, receiveHealthy: true, lastHeartbeatAt: NOW - 1000,
    lastEventAt: '2026-01-02T03:03:00Z', lastProbeAt: NOW, lastProbeOk: true, attrs: { n: 1 },
    evidence: [{ source: 'probe', ok: true, at: NOW, detail: { x: 1 } }, { source: '', ok: 'yes' }]
  });
  assert.equal(h.ok, true);
  assert.equal(h.healthy, true);
  assert.equal(h.contractVersion, '1');
  assert.equal(h.code, undefined);
  assert.equal(h.at, NOW_ISO);
  assert.equal(h.lifecycle, 'running');
  assert.equal(h.loginState, 'logged-in');
  assert.equal(h.transport, 'connected');
  assert.equal(h.connected, true);
  assert.equal(h.loggedIn, true);
  assert.equal(h.selfId, '10001');
  assert.equal(h.nickname, 'tester');
  assert.equal(h.accountId, 'primary');
  assert.deepEqual(h.backend, { kind: 'mock', version: '1.0.0' });
  assert.equal(h.receiveHealthy, true);
  assert.equal(h.heartbeatStalled, false);
  assert.equal(h.lastHeartbeatAt, new Date(NOW - 1000).toISOString());
  assert.equal(h.lastEventAt, '2026-01-02T03:03:00.000Z');
  assert.equal(h.lastProbeAt, NOW_ISO);
  assert.equal(h.lastProbeOk, true);
  assert.deepEqual(h.attrs, { n: 1 });
  assert.equal(h.evidence.length, 2);
  assert.equal(h.evidence[0].source, 'probe');
  assert.equal(h.evidence[0].ok, true);
  assert.equal(h.evidence[0].at, NOW_ISO);
  assert.deepEqual(h.evidence[0].detail, { x: 1 });
  assert.equal(h.evidence[1].source, 'unknown');
  assert.equal(h.evidence[1].ok, false);
  assert.equal(h.evidence[1].detail, null);
  assert.ok(isIso(h.evidence[1].at));
});

check('不健康时未给 code 的推断：断线 / 未登录 / 心跳或收包不健康 / 已停止', () => {
  const base = { lifecycle: 'running', transport: 'connected', loginState: 'logged-in', connected: true, loggedIn: true, now: NOW };
  const disc = C.createHealthReport({ ...base, transport: 'offline', connected: false });
  assert.equal(disc.ok, false);
  assert.equal(disc.code, CODES.BACKEND_DISCONNECTED);
  assert.ok(nonEmpty(disc.error) && nonEmpty(disc.hint));
  const notLogin = C.createHealthReport({ ...base, loggedIn: false });
  assert.equal(notLogin.code, CODES.LOGIN_REQUIRED);
  assert.ok(nonEmpty(notLogin.error) && nonEmpty(notLogin.hint));
  const stalled = C.createHealthReport({ ...base, heartbeatStalled: true });
  assert.equal(stalled.code, CODES.HEALTH_UNKNOWN);
  assert.ok(nonEmpty(stalled.error) && nonEmpty(stalled.hint));
  const recv = C.createHealthReport({ ...base, receiveHealthy: false });
  assert.equal(recv.code, CODES.HEALTH_UNKNOWN);
  const stopped = C.createHealthReport({ ...base, lifecycle: 'stopped' });
  assert.equal(stopped.code, CODES.NOT_STARTED);
  const stopping = C.createHealthReport({ ...base, lifecycle: 'stopping' });
  assert.equal(stopping.code, CODES.NOT_STARTED);
  const stillOk = C.createHealthReport({ ...base, receiveHealthy: false, healthy: true });
  assert.equal(stillOk.ok, true);
  assert.equal(stillOk.healthy, true);
});

check('createHealthReport：显式 code 覆盖推断；显式 {ok:true, healthy:false} = 探针成功但业务不可用', () => {
  const a = C.createHealthReport({ healthy: false, code: 'QQ_RUNTIME_TIMEOUT', now: NOW });
  assert.equal(a.code, 'QQ_RUNTIME_TIMEOUT');
  assert.equal(a.ok, false);
  assert.equal(a.error, C.QQ_RUNTIME_ERROR_CATALOG[CODES.TIMEOUT].error);
  assert.ok(nonEmpty(a.hint));
  const b = C.createHealthReport({ healthy: false, code: 'TIMEOUT', error: 'custom', hint: 'next step', now: NOW });
  assert.equal(b.code, CODES.TIMEOUT);
  assert.equal(b.error, 'custom');
  assert.equal(b.hint, 'next step');
  const c = C.createHealthReport({ ok: true, healthy: false, code: 'QQ_RUNTIME_HEALTH_UNKNOWN', error: 'e', hint: 'h', now: NOW });
  assert.equal(c.ok, true);
  assert.equal(c.healthy, false);
  assert.equal(c.code, CODES.HEALTH_UNKNOWN);
  assert.equal(c.error, 'e');
  assert.equal(c.hint, 'h');
  assert.ok(isIso(c.at));
  const d = C.createHealthReport({ ok: true, healthy: false, code: 'QQ_RUNTIME_HEALTH_UNKNOWN', now: NOW });
  assert.equal(d.ok, true);
  assert.equal(d.code, CODES.HEALTH_UNKNOWN);
  assert.equal(d.error, undefined);
  assert.equal(d.hint, undefined);
});

check('healthEvidence 归一化：缺省 source unknown / ok false / detail null / at ISO', () => {
  const e = C.healthEvidence();
  assert.equal(e.source, 'unknown');
  assert.equal(e.ok, false);
  assert.equal(e.detail, null);
  assert.ok(isIso(e.at));
  const e2 = C.healthEvidence({ source: 'heartbeat', at: NOW, ok: true, detail: 'pong' });
  assert.deepEqual(e2, { source: 'heartbeat', at: NOW_ISO, ok: true, detail: 'pong' });
  const e3 = C.healthEvidence({ ok: 1, source: '' });
  assert.equal(e3.ok, false);
  assert.equal(e3.source, 'unknown');
});

/* -------------------------------------------------------------------------- */
section('F. 配置 schema 校验（含 qq.native.* / changedKeys / restartRequired）');
/* -------------------------------------------------------------------------- */

check('缺省 qq 配置：全部默认值 + 默认消息较温和（旧后端 legacy-snowluma / native 关闭）', () => {
  const r = C.validateQQConfig(undefined);
  assert.equal(r.ok, true);
  assert.equal(r.applied, false);
  assert.equal(r.restartRequired, false);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.changedKeys, []);
  assert.deepEqual(r.value, {
    enabled: true,
    backend: 'legacy-snowluma',
    defaultAccountId: null,
    timeoutMs: 20000,
    retry: { read: 1, write: 0, maxBackoffMs: 5000 },
    policy: { requireConfirm: ['R2', 'R3'], allowAtAll: false },
    media: { dir: 'media', maxDownloadBytes: 104857600 },
    accounts: [],
    native: { experimental: false, accountRefs: [], autoStart: false, profileChannel: 'stable', maxRestarts: 3, logLevel: 'info' }
  });
  assert.equal(C.QQ_CONFIG_DEFAULTS.native.experimental, false);
  assert.equal(C.QQ_CONFIG_DEFAULTS.native.autoStart, false);
  assert.equal(C.QQ_CONFIG_DEFAULTS.enabled, true);
  assert.equal(C.QQ_CONFIG_DEFAULTS.backend, 'legacy-snowluma');
  assert.ok(Object.isFrozen(C.QQ_CONFIG_DEFAULTS));
  assert.ok(Object.isFrozen(C.QQ_CONFIG_DEFAULTS.native));
  assert.ok(Object.isFrozen(C.QQ_CONFIG_DEFAULTS.retry));
  assert.ok(Object.isFrozen(C.QQ_CONFIG_DEFAULTS.policy));
  assert.ok(Object.isFrozen(C.QQ_CONFIG_DEFAULTS.media));
  assert.deepEqual(C.validateQQConfig(null).value, C.QQ_CONFIG_DEFAULTS);
});

check('validateQQConfig 是纯函数：不改入参、返回副本（改结果不影响再校验）', () => {
  const input = { backend: 'native', accounts: [{ id: 'primary', enabled: true }], native: { experimental: true, accountRefs: ['cred:qq/primary'] } };
  const frozenCopy = JSON.stringify(input);
  const r = C.validateQQConfig(input);
  assert.equal(r.ok, true);
  assert.equal(JSON.stringify(input), frozenCopy);
  r.value.native.experimental = false;
  r.value.accounts[0].enabled = false;
  assert.equal(input.native.experimental, true);
  assert.equal(input.accounts[0].enabled, true);
  const again = C.validateQQConfig(input);
  assert.equal(again.value.native.experimental, true);
  assert.equal(again.value.accounts[0].enabled, true);
  const r2 = C.validateQQConfig({ backend: 'native', native: { experimental: true } });
  assert.deepEqual(r2.value.native, { experimental: true, accountRefs: [], autoStart: false, profileChannel: 'stable', maxRestarts: 3, logLevel: 'info' });
  assert.equal(C.QQ_CONFIG_DEFAULTS.native.experimental, false);
});

check('顶层 / enabled / backend / timeoutMs 校验：错误带 path + code + message + hint', () => {
  const bad = C.validateQQConfig('nope');
  assert.equal(bad.ok, false);
  assert.equal(bad.applied, false);
  assert.equal(bad.errors.length, 1);
  assert.equal(bad.errors[0].path, 'qq');
  assert.equal(bad.errors[0].code, C.QQ_CONFIG_ERROR_CODES.INVALID_TYPE);
  assert.ok(issueShape(bad.errors[0]));
  assert.deepEqual(bad.value, {});

  const en = C.validateQQConfig({ enabled: 'yes' });
  assert.equal(en.ok, false);
  assert.deepEqual(codesOf(en.errors), ['QQ_CONFIG_INVALID_TYPE']);
  assert.deepEqual(pathsOf(en.errors), ['qq.enabled']);
  assert.ok(issueShape(en.errors[0]));
  assert.equal(C.validateQQConfig({ enabled: false }).value.enabled, false);

  const be = C.validateQQConfig({ backend: 'snowluma' });
  assert.equal(be.ok, false);
  assert.equal(be.errors[0].code, C.QQ_CONFIG_ERROR_CODES.UNKNOWN_BACKEND);
  assert.equal(be.errors[0].path, 'qq.backend');
  assert.ok(issueShape(be.errors[0]));
  for (const b of ['native', 'legacy-snowluma', 'external-onebot', 'llbot', 'mock']) {
    assert.equal(C.validateQQConfig({ backend: b }).ok, true, `backend ${b} 应合法`);
  }

  const t0 = C.validateQQConfig({ timeoutMs: 0 });
  assert.equal(t0.errors[0].code, 'QQ_CONFIG_OUT_OF_RANGE');
  assert.equal(t0.errors[0].path, 'qq.timeoutMs');
  assert.ok(issueShape(t0.errors[0]));
  assert.equal(C.validateQQConfig({ timeoutMs: 600001 }).errors[0].code, 'QQ_CONFIG_OUT_OF_RANGE');
  assert.equal(C.validateQQConfig({ timeoutMs: 1.5 }).errors[0].code, 'QQ_CONFIG_OUT_OF_RANGE');
  assert.equal(C.validateQQConfig({ timeoutMs: '100' }).errors[0].code, 'QQ_CONFIG_INVALID_TYPE');
  assert.equal(C.validateQQConfig({ timeoutMs: 1 }).ok, true);
  assert.equal(C.validateQQConfig({ timeoutMs: 600000 }).ok, true);
});

check('retry 校验：范围/类型/write>0 仅 warning（ok 仍为 true）', () => {
  const w = C.validateQQConfig({ retry: { write: 1 } });
  assert.equal(w.ok, true);
  assert.equal(w.warnings.length, 1);
  assert.equal(w.warnings[0].code, C.QQ_CONFIG_ERROR_CODES.WRITE_RETRY_ENABLED);
  assert.equal(w.warnings[0].path, 'qq.retry.write');
  assert.ok(issueShape(w.warnings[0]));
  assert.equal(w.value.retry.write, 1);
  assert.equal(C.validateQQConfig({ retry: { write: 0 } }).warnings.length, 0);
  const r1 = C.validateQQConfig({ retry: { read: 11 } });
  assert.equal(r1.ok, false);
  assert.deepEqual(codesOf(r1.errors), ['QQ_CONFIG_OUT_OF_RANGE']);
  assert.deepEqual(pathsOf(r1.errors), ['qq.retry.read']);
  assert.equal(C.validateQQConfig({ retry: { read: -1 } }).ok, false);
  assert.equal(C.validateQQConfig({ retry: { read: 1.5 } }).errors[0].code, 'QQ_CONFIG_INVALID_TYPE');
  assert.equal(C.validateQQConfig({ retry: { maxBackoffMs: 60001 } }).errors[0].code, 'QQ_CONFIG_OUT_OF_RANGE');
  assert.equal(C.validateQQConfig({ retry: 'x' }).errors[0].path, 'qq.retry');
  assert.equal(C.validateQQConfig({ retry: { read: '1' } }).errors[0].path, 'qq.retry.read');
  assert.deepEqual(C.validateQQConfig({ retry: { read: 2 } }).value.retry, { read: 2, write: 0, maxBackoffMs: 5000 });
});

check('policy 校验：requireConfirm 必含 R3 / 仅 R0–R3 字符串数组；allowAtAll 布尔', () => {
  const p = C.validateQQConfig({ policy: { requireConfirm: ['R1', 'R2'] } });
  assert.equal(p.ok, false);
  assert.equal(p.errors[0].code, 'QQ_CONFIG_INVALID_VALUE');
  assert.equal(p.errors[0].path, 'qq.policy.requireConfirm');
  assert.ok(issueShape(p.errors[0]));
  assert.equal(C.validateQQConfig({ policy: { requireConfirm: ['R3'] } }).ok, true);
  assert.equal(C.validateQQConfig({ policy: { requireConfirm: ['R0', 'R1', 'R2', 'R3'] } }).ok, true);
  assert.equal(C.validateQQConfig({ policy: { requireConfirm: ['R2', 'R3', 'R9'] } }).ok, false);
  assert.equal(C.validateQQConfig({ policy: { requireConfirm: 'R3' } }).ok, false);
  assert.equal(C.validateQQConfig({ policy: { allowAtAll: 'true' } }).errors[0].code, 'QQ_CONFIG_INVALID_TYPE');
  assert.equal(C.validateQQConfig({ policy: { allowAtAll: true } }).value.policy.allowAtAll, true);
  assert.equal(C.validateQQConfig({ policy: 'x' }).errors[0].path, 'qq.policy');
  assert.deepEqual(C.validateQQConfig({ policy: {} }).value.policy, { requireConfirm: ['R2', 'R3'], allowAtAll: false });
});

check('media 校验：dir 只能是相对目录（禁绝对路径/盘符/..）；maxDownloadBytes 范围与整数', () => {
  for (const dir of ['../x', 'a/../b', 'C:\\temp', '/tmp', '\\\\server\\share', 'a\u0000b', '', '  ']) {
    const r = C.validateQQConfig({ media: { dir } });
    assert.equal(r.ok, false, `dir ${JSON.stringify(dir)} 应被拒`);
    assert.equal(r.errors[0].path, 'qq.media.dir', JSON.stringify(dir));
    assert.equal(r.errors[0].code, 'QQ_CONFIG_INVALID_VALUE');
    assert.ok(issueShape(r.errors[0]));
  }
  for (const dir of ['media', 'media/sub', 'cache\\qq']) {
    assert.equal(C.validateQQConfig({ media: { dir } }).ok, true, `dir ${dir} 应合法`);
  }
  const n0 = C.validateQQConfig({ media: { maxDownloadBytes: 0 } });
  assert.equal(n0.errors[0].code, 'QQ_CONFIG_OUT_OF_RANGE');
  assert.equal(n0.errors[0].path, 'qq.media.maxDownloadBytes');
  assert.equal(C.validateQQConfig({ media: { maxDownloadBytes: 1.5 } }).errors[0].code, 'QQ_CONFIG_INVALID_TYPE');
  assert.equal(C.validateQQConfig({ media: { maxDownloadBytes: 2147483648 } }).errors[0].code, 'QQ_CONFIG_OUT_OF_RANGE');
  assert.equal(C.validateQQConfig({ media: 'x' }).errors[0].path, 'qq.media');
  assert.equal(C.validateQQConfig({ media: { maxDownloadBytes: 1 } }).ok, true);
});

check('accounts 校验：id 规则 / 重复 / enabled / label / credentialRef / network（不落凭据）', () => {
  assert.equal(C.validateQQConfig({ accounts: 'x' }).errors[0].path, 'qq.accounts');
  const dup = C.validateQQConfig({ accounts: [{ id: 'primary' }, { id: 'primary' }] });
  assert.equal(dup.ok, false);
  assert.deepEqual(codesOf(dup.errors), ['QQ_CONFIG_DUPLICATE_ACCOUNT']);
  assert.equal(dup.errors[0].path, 'qq.accounts[1].id');
  const badId = C.validateQQConfig({ accounts: [{ id: 'bad id' }] });
  assert.equal(badId.errors[0].code, 'QQ_CONFIG_INVALID_ACCOUNT_ID');
  assert.equal(badId.errors[0].path, 'qq.accounts[0].id');
  assert.ok(issueShape(badId.errors[0]));
  assert.equal(C.validateQQConfig({ accounts: [{ id: '../evil' }] }).ok, false);
  assert.equal(C.validateQQConfig({ accounts: [{}] }).ok, false);
  assert.equal(C.validateQQConfig({ accounts: [{ id: 'primary', enabled: 'yes' }] }).errors[0].path, 'qq.accounts[0].enabled');
  assert.equal(C.validateQQConfig({ accounts: [{ id: 'primary', label: 'x'.repeat(81) }] }).errors[0].code, 'QQ_CONFIG_INVALID_VALUE');
  assert.equal(C.validateQQConfig({ accounts: [{ id: 'primary', selfIdHint: 'abc' }] }).errors[0].path, 'qq.accounts[0].selfIdHint');
  assert.equal(C.validateQQConfig({ accounts: [{ id: 'primary', selfIdHint: '12345678' }] }).ok, true);

  const cred = C.validateQQConfig({ accounts: [{ id: 'primary', credentialRef: 'Bearer abcdef' }] });
  assert.equal(cred.ok, false);
  assert.equal(cred.errors[0].code, 'QQ_CONFIG_UNSAFE_VALUE');
  assert.equal(cred.errors[0].path, 'qq.accounts[0].credentialRef');
  assert.equal(C.validateQQConfig({ accounts: [{ id: 'primary', credentialRef: 'cred:qq/primary' }] }).ok, true);
  assert.equal(C.validateQQConfig({ accounts: [{ id: 'primary', credentialRef: '' }] }).ok, false);

  const proxy = C.validateQQConfig({ accounts: [{ id: 'primary', network: { proxy: 'http://user:pass@127.0.0.1:7890' } }] });
  assert.equal(proxy.ok, false);
  assert.equal(proxy.errors[0].code, 'QQ_CONFIG_UNSAFE_VALUE');
  assert.equal(proxy.errors[0].path, 'qq.accounts[0].network.proxy');
  assert.equal(C.validateQQConfig({ accounts: [{ id: 'primary', network: { proxy: 'http://127.0.0.1:7890', requestTimeoutMs: 1000 } }] }).ok, true);
  assert.equal(C.validateQQConfig({ accounts: [{ id: 'primary', network: { requestTimeoutMs: 0 } }] }).errors[0].code, 'QQ_CONFIG_OUT_OF_RANGE');
  assert.equal(C.validateQQConfig({ accounts: [{ id: 'primary', network: 'x' }] }).errors[0].path, 'qq.accounts[0].network');
  assert.equal(C.validateQQConfig({ accounts: [1] }).errors[0].code, 'QQ_CONFIG_INVALID_TYPE');
});

check('defaultAccountId 校验：存在性 / 类型；只读警告不阻断', () => {
  const miss = C.validateQQConfig({ accounts: [{ id: 'primary' }], defaultAccountId: 'ghost' });
  assert.equal(miss.ok, false);
  assert.equal(miss.errors[0].code, 'QQ_CONFIG_DEFAULT_ACCOUNT_MISSING');
  assert.equal(miss.errors[0].path, 'qq.defaultAccountId');
  assert.ok(issueShape(miss.errors[0]));
  assert.equal(C.validateQQConfig({ accounts: [{ id: 'primary' }], defaultAccountId: 'primary' }).ok, true);
  assert.equal(C.validateQQConfig({ defaultAccountId: '' }).errors[0].code, 'QQ_CONFIG_INVALID_TYPE');
  assert.equal(C.validateQQConfig({ defaultAccountId: 123 }).errors[0].code, 'QQ_CONFIG_INVALID_TYPE');
  assert.equal(C.validateQQConfig({ defaultAccountId: 'primary' }).ok, true, '无 accounts 时保留旧单账号默认引用');

  const numeric = C.validateQQConfig({ accounts: [{ id: '12345678' }] });
  assert.equal(numeric.ok, true);
  assert.equal(numeric.warnings.length, 1);
  assert.equal(numeric.warnings[0].code, 'QQ_CONFIG_WARNING_NUMERIC_ACCOUNT_REF');
  assert.equal(numeric.warnings[0].path, 'qq.accounts[0].id');
  assert.ok(issueShape(numeric.warnings[0]));
});

check('qq.native 默认值与合法配置：experimental / autoStart / profileChannel / maxRestarts / logLevel / accountRefs', () => {
  const r = C.validateQQConfig({ backend: 'native', native: {} });
  assert.equal(r.ok, true);
  assert.deepEqual(r.value.native, { experimental: false, accountRefs: [], autoStart: false, profileChannel: 'stable', maxRestarts: 3, logLevel: 'info' });
  const ok = C.validateQQConfig({
    backend: 'native',
    native: { experimental: true, autoStart: true, profileChannel: 'canary', maxRestarts: 0, logLevel: 'debug', accountRefs: ['cred:qq/primary', 'acct-secondary'] }
  });
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.equal(ok.value.native.experimental, true);
  assert.equal(ok.value.native.autoStart, true);
  assert.equal(ok.value.native.profileChannel, 'canary');
  assert.equal(ok.value.native.maxRestarts, 0);
  assert.equal(ok.value.native.logLevel, 'debug');
  assert.deepEqual(ok.value.native.accountRefs, ['cred:qq/primary', 'acct-secondary']);
  assert.equal(C.validateQQConfig({ native: { maxRestarts: 20, logLevel: 'error' } }).ok, true);
  assert.equal(C.validateQQConfig({ native: { maxRestarts: 3, profileChannel: 'stable', logLevel: 'warn' } }).ok, true);
});

check('qq.native 校验失败路径：类型 / 枚举 / 范围 / 未知字段保留；错误均带 path+code+message+hint', () => {
  const badNative = C.validateQQConfig({ native: 'x' });
  assert.equal(badNative.ok, false);
  assert.equal(badNative.errors[0].path, 'qq.native');
  assert.equal(badNative.errors[0].code, 'QQ_CONFIG_INVALID_TYPE');
  assert.ok(issueShape(badNative.errors[0]));

  const cases = [
    [{ experimental: 'yes' }, 'qq.native.experimental', 'QQ_CONFIG_INVALID_TYPE'],
    [{ autoStart: 1 }, 'qq.native.autoStart', 'QQ_CONFIG_INVALID_TYPE'],
    [{ profileChannel: 'beta' }, 'qq.native.profileChannel', 'QQ_CONFIG_INVALID_VALUE'],
    [{ maxRestarts: 21 }, 'qq.native.maxRestarts', 'QQ_CONFIG_OUT_OF_RANGE'],
    [{ maxRestarts: -1 }, 'qq.native.maxRestarts', 'QQ_CONFIG_OUT_OF_RANGE'],
    [{ maxRestarts: 1.5 }, 'qq.native.maxRestarts', 'QQ_CONFIG_OUT_OF_RANGE'],
    [{ maxRestarts: '3' }, 'qq.native.maxRestarts', 'QQ_CONFIG_OUT_OF_RANGE'],
    [{ logLevel: 'trace' }, 'qq.native.logLevel', 'QQ_CONFIG_INVALID_VALUE'],
    [{ accountRefs: 'cred:qq/primary' }, 'qq.native.accountRefs', 'QQ_CONFIG_INVALID_TYPE']
  ];
  for (const [native, path, code] of cases) {
    const r = C.validateQQConfig({ native });
    assert.equal(r.ok, false, JSON.stringify(native));
    const hit = r.errors.find((e) => e.path === path);
    assert.ok(hit, `缺 ${path}：${JSON.stringify(r.errors)}`);
    assert.equal(hit.code, code, path);
    assert.ok(issueShape(hit), path);
  }
  const unknown = C.validateQQConfig({ native: { myFutureFlag: 'keep-me' } });
  assert.equal(unknown.ok, true);
  assert.equal(unknown.value.native.myFutureFlag, 'keep-me');
  assert.equal(unknown.value.native.logLevel, 'info');
});

check('qq.native 凭据红线：疑似 token/cookie/password/secret 字段 → UNSAFE_VALUE 且提示去 SecretStore', () => {
  for (const key of ['accessToken', 'token', 'cookie', 'password', 'clientSecret', 'authorization', 'credential', 'passwd']) {
    const r = C.validateQQConfig({ native: { [key]: 'dummy-not-a-real-secret' } });
    assert.equal(r.ok, false, `qq.native.${key} 应被拒`);
    const hit = r.errors.find((e) => e.path === `qq.native.${key}`);
    assert.ok(hit, `缺 qq.native.${key}`);
    assert.equal(hit.code, 'QQ_CONFIG_UNSAFE_VALUE');
    assert.ok(issueShape(hit));
    assert.ok(/SecretStore|凭据/.test(hit.hint));
  }
  const refs = C.validateQQConfig({ native: { accountRefs: ['cred:qq/primary'] } });
  assert.equal(refs.ok, true);
  assert.equal(refs.errors.length, 0);
});

check('qq.native.accountRefs 格式：不透明引用（允许 cred:qq/primary 单斜杠），拒绝路径/URL/空白/重复', () => {
  for (const ref of ['cred:qq/primary', 'credential-1', 'qq.primary']) {
    const r = C.validateQQConfig({ native: { accountRefs: [ref] } });
    assert.equal(r.ok, true, `${ref} 应合法：${JSON.stringify(r.errors)}`);
  }
  for (const ref of ['', '   ', 'has space', '../escape', 'a/../b', '/abs/path', 'C:\\qq', 'C:/qq', '\\\\server', 'http://x/y', 'a\\b', 'x'.repeat(129)]) {
    const r = C.validateQQConfig({ native: { accountRefs: [ref] } });
    assert.equal(r.ok, false, `accountRef ${JSON.stringify(ref).slice(0, 30)} 应被拒`);
    assert.equal(r.errors[0].path, 'qq.native.accountRefs[0]');
    assert.equal(r.errors[0].code, 'QQ_CONFIG_INVALID_VALUE');
    assert.ok(issueShape(r.errors[0]));
  }
  const dup = C.validateQQConfig({ native: { accountRefs: ['cred:qq/primary', 'cred:qq/primary'] } });
  assert.equal(dup.ok, false);
  assert.equal(dup.errors[0].code, 'QQ_CONFIG_DUPLICATE_ACCOUNT');
  assert.equal(dup.errors[0].path, 'qq.native.accountRefs[1]');
  const numeric = C.validateQQConfig({ native: { accountRefs: ['12345678'] } });
  assert.equal(numeric.ok, true);
  assert.equal(numeric.warnings.length, 1);
  assert.equal(numeric.warnings[0].code, 'QQ_CONFIG_WARNING_NUMERIC_ACCOUNT_REF');
  assert.equal(numeric.warnings[0].path, 'qq.native.accountRefs[0]');
});

check('changedKeys / restartRequired：backend、accounts、defaultAccountId、native.* 需重启；热生效项不需重启', () => {
  assert.equal(C.isRestartRequiredQQConfigKey('qq.backend'), true);
  assert.equal(C.isRestartRequiredQQConfigKey('qq.accounts'), true);
  assert.equal(C.isRestartRequiredQQConfigKey('qq.accounts.0.enabled'), true);
  assert.equal(C.isRestartRequiredQQConfigKey('qq.defaultAccountId'), true);
  assert.equal(C.isRestartRequiredQQConfigKey('qq.native.experimental'), true);
  for (const k of ['qq.enabled', 'qq.timeoutMs', 'qq.retry.write', 'qq.policy.allowAtAll', 'qq.media.dir', 'other.key', '', null, 5]) {
    assert.equal(C.isRestartRequiredQQConfigKey(k), false, String(k));
  }

  const b = C.validateQQConfig({ backend: 'native' }, { current: { backend: 'legacy-snowluma' } });
  assert.equal(b.ok, true);
  assert.deepEqual(b.changedKeys, ['qq.backend']);
  assert.equal(b.restartRequired, true);

  const n = C.validateQQConfig({ native: { experimental: true } }, { current: {} });
  assert.deepEqual(n.changedKeys, ['qq.native.experimental']);
  assert.equal(n.restartRequired, true);

  const t = C.validateQQConfig({ timeoutMs: 30000 }, { current: {} });
  assert.deepEqual(t.changedKeys, ['qq.timeoutMs']);
  assert.equal(t.restartRequired, false);

  const e = C.validateQQConfig({ enabled: false }, { current: {} });
  assert.deepEqual(e.changedKeys, ['qq.enabled']);
  assert.equal(e.restartRequired, false);

  const same = C.validateQQConfig({}, { current: {} });
  assert.deepEqual(same.changedKeys, []);
  assert.equal(same.restartRequired, false);

  const acc = C.validateQQConfig({ accounts: [{ id: 'primary' }] }, { current: {} });
  assert.equal(acc.restartRequired, true);
  assert.ok(acc.changedKeys.some((k) => k === 'qq.accounts' || k.startsWith('qq.accounts')));
});

check('diffQQConfigKeys / normalizeQQConfig：点分路径排序、数组整体比较、默认值补全', () => {
  assert.deepEqual(C.diffQQConfigKeys({ a: 1, b: { c: 2, d: 3 } }, { a: 1, b: { c: 4, d: 3 }, e: 5 }), ['b.c', 'e']);
  assert.deepEqual(C.diffQQConfigKeys({ list: [1, 2] }, { list: [1, 2] }), []);
  assert.deepEqual(C.diffQQConfigKeys({ list: [1, 2] }, { list: [2, 1] }), ['list']);
  assert.deepEqual(C.diffQQConfigKeys({}, {}), []);
  assert.deepEqual(C.diffQQConfigKeys({ x: null }, {}), ['x']);
  assert.deepEqual(C.diffQQConfigKeys({ a: { b: 1 } }, { a: { b: 1, c: 2 } }), ['a.c']);
  assert.deepEqual(C.diffQQConfigKeys({}, { a: {} }), ['a']);

  const norm = C.normalizeQQConfig({ backend: 'native', native: { experimental: true } });
  assert.equal(norm.backend, 'native');
  assert.equal(norm.enabled, true);
  assert.equal(norm.native.experimental, true);
  assert.equal(norm.native.logLevel, 'info');
  assert.equal(C.normalizeQQConfig(undefined).backend, 'legacy-snowluma');
});

/* -------------------------------------------------------------------------- */
console.log(`\n===== QQ Native 统一契约自测结果：${passed} 通过 / ${failures.length} 失败 =====`);
if (failures.length > 0) {
  for (const f of failures) {
    console.log(`\n--- FAIL: ${f.name}`);
    console.log(f.err && f.err.stack ? f.err.stack : String(f.err));
  }
  console.log('\n契约测试未通过。');
  process.exit(1);
}
console.log('全部通过（纯内存断言：未启动服务、未联网、未读写用户配置/凭据）。');
