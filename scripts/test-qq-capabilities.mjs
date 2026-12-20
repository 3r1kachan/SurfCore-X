// scripts/test-qq-capabilities.mjs
// QQ 运行时能力契约（三态：supported / unknown / unsupported）与本地 OneBot 夹具故障注入自测。
// 全程离线：只用 127.0.0.1:0 的本地夹具，不访问外网 / 真实 QQ / SnowLuma。测试结束必须关闭夹具与 runtime。
//
// 覆盖：
//   A. 能力分级/登记齐全（含补齐的 delete_msg / can_send_image / can_send_record / set_friend_remark）与旧 getter 兼容
//   B. 三处 assume* 默认不再为 true（BackendAdapter / ExternalOneBotBackend / MockOneBotBackend 只声明真实能力）
//   C. 未知/未确认 action 默认拒绝（带 hint 且不打到后端）；W1 起 allowUnknown 只对只读探针生效，写操作传 allowUnknown 也被拒且不打到后端；失败不缓存支持
//   D. refreshCapabilities 三态：成功 supported / 明确 1404 unsupported / 超时·401·畸形·超大·限流 → unknown；
//      非只读拒绝；并发探测合并；版本变化与断线清空证据；随后可重新探测
//   E. 心跳停但 TCP 在 → health 不健康（BACKEND_DISCONNECTED + hint）、wsConnected 仍 true、证据作废；恢复心跳后恢复健康
//   F. 夹具本身：401 / 限流 / 超时 / 畸形 / 超大 / 重复与乱序事件 / 断线重连

import { MockOneBotBackend, ExternalOneBotBackend, BackendAdapter, QqRuntimeCore } from '../src/qq-runtime/index.js';
import {
  QQ_RUNTIME_CODES as C,
  CAPABILITY_STATUS as ST,
  CAPABILITY_SOURCES as SRC,
  CAPABILITY_LEVELS as LV,
  ACTION_CAPABILITY_TABLE,
  ONE_BOT_CORE_ACTIONS,
  ONE_BOT_COMMON_ACTIONS,
  SNOWLUMA_EXTENSION_ACTIONS,
  PROBE_SAFE_ACTIONS,
  capabilityLevelOf,
  isProbeSafeAction
} from '../src/qq-runtime/index.js';
import { createOneBotFixture } from './fixtures/onebot-server.mjs';

let passed = 0;
const failures = [];
function ok(cond, name, detail) {
  if (cond) { passed += 1; console.log(`  ok   ${name}`); return true; }
  failures.push(name);
  console.log(`  FAIL ${name}${detail !== undefined ? ' — ' + (() => { try { return typeof detail === 'string' ? detail : JSON.stringify(detail); } catch { return String(detail); } })().slice(0, 300) : ''}`);
  return false;
}
function eq(actual, expected, name) { return ok(actual === expected, `${name}`, `actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`); }
function isFailure(r, label, expectCode) {
  const good = Boolean(r) && r.ok === false && typeof r.code === 'string' && r.code.length > 0 && typeof r.error === 'string' && r.error.length > 0 && typeof r.hint === 'string' && r.hint.trim().length > 0;
  ok(good, `${label} → ok:false 且 code/error/hint 非空`, r);
  if (good && expectCode) eq(r.code, expectCode, `${label} → code=${expectCode}`);
  return good;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeoutMs = 2000, stepMs = 20) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) { try { if (await fn()) return true; } catch { /* retry */ } await sleep(stepMs); }
  return false;
}
const repOf = (report, action) => (report.actions || []).find((a) => a.action === action) || null;
const countReq = (fx, action) => fx.requests.filter((r) => r.action === action).length;

function section(t) { console.log(`\n== ${t} ==`); }

/* ------------------------------- A. 分级与兼容 ------------------------------- */
section('A. 能力分级登记 / 旧 getter 兼容 / 结构化报告形状');
eq(typeof capabilityLevelOf, 'function', 'capabilityLevelOf 导出');
for (const [name, lv] of [['get_login_info', LV.CORE], ['send_group_msg', LV.CORE], ['delete_msg', LV.CORE], ['can_send_image', LV.CORE], ['can_send_record', LV.CORE], ['set_friend_remark', LV.COMMON], ['fetch_ptt_text', LV.SNOWLUMA], ['send_private_msg', LV.CORE]]) {
  eq(capabilityLevelOf(name), lv, `capabilityLevelOf(${name}) = ${lv}`);
}
ok(ONE_BOT_COMMON_ACTIONS.every((a) => capabilityLevelOf(a) === LV.COMMON), 'COMMON 表全部映射到 level=common');
ok(ONE_BOT_CORE_ACTIONS.every((a) => capabilityLevelOf(a) === LV.CORE), 'CORE 表全部映射到 level=core');
ok(ONE_BOT_CORE_ACTIONS.includes('delete_msg') && ONE_BOT_CORE_ACTIONS.includes('can_send_image') && ONE_BOT_CORE_ACTIONS.includes('can_send_record'), 'CORE 补齐 delete_msg / can_send_image / can_send_record');
ok(ONE_BOT_COMMON_ACTIONS.includes('set_friend_remark'), 'COMMON 补齐 set_friend_remark');
eq(new Set([...ONE_BOT_CORE_ACTIONS, ...ONE_BOT_COMMON_ACTIONS, ...SNOWLUMA_EXTENSION_ACTIONS]).size, ONE_BOT_CORE_ACTIONS.length + ONE_BOT_COMMON_ACTIONS.length + SNOWLUMA_EXTENSION_ACTIONS.length, 'CORE/COMMON/SNOWLUMA 三级不重叠');
for (const a of ['delete_msg', 'can_send_image', 'can_send_record', 'set_friend_remark']) {
  ok(Object.prototype.hasOwnProperty.call(ACTION_CAPABILITY_TABLE, a), `ACTION_CAPABILITY_TABLE 含 ${a}`);
  eq(ACTION_CAPABILITY_TABLE[a].snowlumaOnly, false, `${a} 不是 SnowLuma 专有（OneBot v11 标准 action）`);
  eq(typeof ACTION_CAPABILITY_TABLE[a].level, 'string', `${a} 有 level`);
}
for (const a of SNOWLUMA_EXTENSION_ACTIONS) ok(ACTION_CAPABILITY_TABLE[a] && ACTION_CAPABILITY_TABLE[a].snowlumaOnly === true && ACTION_CAPABILITY_TABLE[a].level === LV.SNOWLUMA, `${a} 标注为 snowluma 专有/不可假设`);
ok(Object.keys(ACTION_CAPABILITY_TABLE).length === ONE_BOT_CORE_ACTIONS.length + ONE_BOT_COMMON_ACTIONS.length + SNOWLUMA_EXTENSION_ACTIONS.length, '表项数 = CORE + COMMON + SNOWLUMA');
eq(JSON.stringify([...PROBE_SAFE_ACTIONS].sort()), JSON.stringify(['get_login_info', 'get_status', 'get_version_info']), 'PROBE_SAFE_ACTIONS 仅 3 个只读探针');
ok(PROBE_SAFE_ACTIONS.every(isProbeSafeAction) && !isProbeSafeAction('send_group_msg') && !isProbeSafeAction('delete_msg') && !isProbeSafeAction('send_like') && !isProbeSafeAction('set_group_ban') && !isProbeSafeAction('send_group_msg'), 'isProbeSafeAction 拒绝写操作 / 群管 / 点赞');

const mock = new MockOneBotBackend();
ok(Array.isArray(mock.capabilities) && mock.capabilities.every((x) => typeof x === 'string'), 'Mock.capabilities 仍是 string[]');
ok(mock.capabilities.includes('send_group_msg') && mock.capabilities.includes('set_friend_remark') && mock.capabilities.includes('delete_msg'), 'Mock 声明其真实实现的 CORE+COMMON（含补齐项）');
ok(!mock.capabilities.includes('fetch_ptt_text'), 'Mock 不声明 SnowLuma 专有 action');
eq(mock.supportStatus('send_group_msg').status, ST.SUPPORTED, 'Mock send_group_msg = supported');
eq(mock.supportStatus('send_group_msg').source, SRC.DECLARED, 'Mock 声明来源 = declared');
eq(mock.supportStatus('fetch_ptt_text').status, ST.UNKNOWN, 'Mock 对未声明的 SnowLuma 扩展 = unknown（不假设）');
eq(mock.supportStatus('fetch_ptt_text').snowlumaOnly, true, '未声明 SnowLuma 扩展带 snowlumaOnly 标记');
const mockRep = mock.capabilitiesReport();
ok(mockRep && Array.isArray(mockRep.actions) && mockRep.summary && mockRep.summary.total === mockRep.actions.length, 'capabilitiesReport() 形状：actions[] + summary.total');
const it = repOf(mockRep, 'set_friend_remark');
ok(it && it.action === 'set_friend_remark' && it.level === LV.COMMON && it.status === ST.SUPPORTED && it.source === SRC.DECLARED && 'version' in it && 'evidence' in it, '报告项含 {action,level,snowlumaOnly,status,source,version,evidence}', it);

/* ------------------------------- B. assume* 默认不再为 true ------------------------------- */
section('B. 三处 assumeCore/assumeCommon 默认不再为 true');
const bare = new BackendAdapter({ kind: 'bare-probe' });
ok(Array.isArray(bare.capabilities) && bare.capabilities.length === 0, 'BackendAdapter 默认不声明任何 action（capabilities=[]）');
const bareRep = bare.capabilitiesReport();
ok(bareRep.actions.every((a) => a.status === ST.UNKNOWN && a.source === SRC.DEFAULT), 'BackendAdapter 默认全部 unknown/default');
eq(bare.supportStatus('get_login_info').status, ST.UNKNOWN, 'BackendAdapter 构造默认 unknown（不再 assumeCore）');
ok(bare.capabilitiesReport().backend && bare.capabilitiesReport().backend.kind === 'bare-probe', '报告带后端 kind');
const extBare = new ExternalOneBotBackend({ httpUrl: 'http://127.0.0.1:9', wsUrl: 'ws://127.0.0.1:9/ws', accessToken: 't' });
ok(Array.isArray(extBare.capabilities) && extBare.capabilities.length === 0, 'ExternalOneBotBackend 构造默认不声明（capabilities=[]）');
ok(extBare.capabilitiesReport().actions.every((a) => a.status === ST.UNKNOWN), 'ExternalOneBotBackend 构造默认全部 unknown');
eq(new MockOneBotBackend().supportStatus('get_group_info').source, SRC.DECLARED, 'Mock 只用 supportedActions 显式声明，不靠 assume*');
const mockNo = new MockOneBotBackend({ supportedActions: ['get_login_info'] });
eq(JSON.stringify(mockNo.capabilities), JSON.stringify(['get_login_info']), 'Mock supportedActions 可收窄声明面');
const mockOld = new MockOneBotBackend({ assumeCore: true, assumeCommon: true });
ok(mockOld.capabilities.includes('get_login_info') && mockOld.capabilities.includes('send_group_msg'), 'Mock 旧构造参数（assumeCore/assumeCommon）仍被接受，不抛错');

/* ------------------------------- C/D/E/F（async） ------------------------------- */
async function main() {
  const fx = await createOneBotFixture({ token: 'fx-token' });
  const runtime = new QqRuntimeCore({
    backend: new ExternalOneBotBackend({ httpUrl: fx.httpUrl, wsUrl: fx.wsUrl, accessToken: 'fx-token', autoReconnect: false, timeoutMs: 700, reconnectDelayMs: 50 }),
    timeoutMs: 700
  });
  const runtimes = [runtime];
  const fixtures = [fx];
  try {
    section('C. 未确认能力默认拒绝 / allowUnknown 显式一次 / 失败不缓存支持');
    ok(Array.isArray(runtime.status().capabilities) && runtime.status().capabilities.length === 0, '未启动时旧 getter status().capabilities 为 string[] 且为空');
    const pre = await runtime.request('get_login_info');
    isFailure(pre, '未启动时 get_login_info 被拒', C.NOT_STARTED);
    ok(/start/.test(pre.hint), '未启动拒绝 hint 给出下一步（先 start）', pre.hint);
    const preRefresh = await runtime.refreshCapabilities();
    isFailure(preRefresh, '未启动时 refreshCapabilities 被拒', C.NOT_STARTED);

    const started = await runtime.start();
    ok(started.ok === true, 'external runtime.start() 成功（本地夹具）', started.ok ? undefined : started);
    const st0 = runtime.status();
    ok(Array.isArray(st0.capabilities) && st0.capabilities.every((x) => typeof x === 'string'), '旧 getter 仍是 string[]（不破坏 core.status()/server.js/旧测试）');
    ok(st0.capabilities.includes('get_login_info') && st0.capabilities.includes('get_status') && st0.capabilities.includes('get_version_info'), '启动探测后旧 getter 只列出已确认的只读能力', st0.capabilities);
    ok(!st0.capabilities.includes('send_group_msg') && !st0.capabilities.includes('send_like') && !st0.capabilities.includes('set_group_ban'), '写操作/点赞/群管没有被自动探测或缓存为 supported');
    ok(st0.capabilityReport && Array.isArray(st0.capabilityReport.actions), 'status().capabilityReport 提供结构化明细');
    const rep0 = runtime.capabilitiesReport();
    for (const a of ['get_login_info', 'get_status', 'get_version_info']) {
      const r = repOf(rep0, a);
      ok(r && r.status === ST.SUPPORTED && r.source === SRC.PROBE && r.version && r.evidence, `${a} 启动探测 = supported/probe 带 version+evidence`, r);
    }
    const gw = repOf(rep0, 'get_version_info');
    eq(gw.version, '0.0.0-fixture', 'get_version_info 证据 version 采用后端回报的 app_version');
    ok(repOf(rep0, 'send_group_msg').status === ST.UNKNOWN && repOf(rep0, 'send_group_msg').source === SRC.DEFAULT, 'send_group_msg 未探测 = unknown/default');
    ok(fx.requests.every((r) => PROBE_SAFE_ACTIONS.includes(r.action)), '启动阶段只向夹具发了只读探针');

    const beforeSend = countReq(fx, 'send_group_msg');
    const denied = await runtime.request('send_group_msg', { group_id: 20001, message: 'x' });
    isFailure(denied, '未确认写操作 send_group_msg 默认被拒', C.UNSUPPORTED_CAPABILITY);
    eq(denied.capabilityStatus, 'unknown', '拒因标注 capabilityStatus=unknown');
    ok(/写操作永不自动探测/.test(denied.hint), 'unknown 写操作 hint 说明不自动探测');
    ok(/改用当前后端已声明的动作|更换声明支持该动作的后端|capabilitiesReport/.test(denied.hint), 'unknown 写操作 hint 给出可行动的下一步（换动作/换后端/看能力清单）');
    ok(!/allowUnknown/.test(denied.hint), '面向用户的 hint 不暴露 allowUnknown 内部开关');
    eq(countReq(fx, 'send_group_msg'), beforeSend, '被拒请求没有打到后端（夹具无记录）');
    const deniedLike = await runtime.request('send_like', { user_id: 10001 });
    isFailure(deniedLike, '未确认点赞 send_like 默认被拒', C.UNSUPPORTED_CAPABILITY);
    eq(countReq(fx, 'send_like'), 0, '点赞未被自动探测');
    isFailure(await runtime.request('totally_unknown_action_xyz', {}), '表外未知 action 默认被拒', C.UNSUPPORTED_CAPABILITY);
    isFailure(await runtime.request('fetch_ptt_text', {}), 'SnowLuma 专有 fetch_ptt_text 对 external 不假设支持', C.UNSUPPORTED_CAPABILITY);
    eq(countReq(fx, 'fetch_ptt_text'), 0, 'SnowLuma 扩展没有被自动探测');

    const probeWrite = await runtime.request('send_group_msg', { group_id: 20001, message: 'x' }, { probe: true });
    isFailure(probeWrite, '写操作不能被 probe 方式调用', C.INVALID_ARGUMENT);
    ok(/只接受 get_login_info/.test(probeWrite.hint), 'probe 拒绝写操作时 hint 列出只读探针名单');
    eq(countReq(fx, 'send_group_msg'), beforeSend, 'probe 写操作被拒且未触达后端');

    // W1 语义（lead 裁决）：allowUnknown 只对「只读探针」有效；写动作即使传 allowUnknown:true 也不放行、不触达后端。
    const capsBeforeSend = runtime.status().capabilities.slice();
    const sent = await runtime.request('send_group_msg', { group_id: 20001, message: [{ type: 'text', data: { text: '显式一次' } }] }, { allowUnknown: true });
    isFailure(sent, 'unknown 写操作 send_group_msg 即使传 allowUnknown 也被拒', C.UNSUPPORTED_CAPABILITY);
    ok(sent.capabilityStatus === 'unknown', 'allowUnknown 被拒时 capabilityStatus=unknown（不假装支持）', sent.capabilityStatus);
    ok(/写操作永不自动探测/.test(sent.hint) && /已声明的动作/.test(sent.hint), '被拒 hint 指向「改用已声明动作」（不再提示 allowUnknown 绕过）', sent.hint);
    eq(countReq(fx, 'send_group_msg'), beforeSend, 'allowUnknown 写操作被拒且未触达后端');
    const sentCap = repOf(runtime.capabilitiesReport(), 'send_group_msg');
    ok(sentCap.status === ST.UNKNOWN && sentCap.source === SRC.DEFAULT && sentCap.evidence === null, '被拒后 send_group_msg 仍 unknown/default，不写 observed 证据', sentCap);
    ok(JSON.stringify(runtime.status().capabilities) === JSON.stringify(capsBeforeSend), '被拒不改写已确认能力清单（旧 getter 仍是 string[]）');
    const sent2 = await runtime.request('send_group_msg', { group_id: 20001, message: '第二次' });
    isFailure(sent2, 'allowUnknown 被拒后再次调用仍被拒', C.UNSUPPORTED_CAPABILITY);
    eq(countReq(fx, 'send_group_msg'), beforeSend, '两次拒绝均未触达后端');

    // 失败路径：写操作 allowUnknown 不能被用来做「一次性探测」——后端明确 1404 / 限流 / 超时都不应被触发。
    fx.injectFault('delete_msg', { type: 'unknown' });
    const del = await runtime.request('delete_msg', { message_id: 1 }, { allowUnknown: true });
    isFailure(del, 'unknown 写操作 delete_msg 传 allowUnknown 被拒（未进入后端 1404 路径）', C.UNSUPPORTED_CAPABILITY);
    ok(del.capabilityStatus === 'unknown', 'delete_msg 被拒带 capabilityStatus=unknown', del.capabilityStatus);
    const delCap = repOf(runtime.capabilitiesReport(), 'delete_msg');
    ok(delCap.status === ST.UNKNOWN && delCap.source === SRC.DEFAULT, 'delete_msg 被拒后仍 unknown/default', delCap);
    eq(countReq(fx, 'delete_msg'), 0, 'allowUnknown 被拒的 delete_msg 未触达后端');
    const delAgain = await runtime.request('delete_msg', { message_id: 1 });
    isFailure(delAgain, '被拒后默认再调 delete_msg 仍被拒', C.UNSUPPORTED_CAPABILITY);
    eq(countReq(fx, 'delete_msg'), 0, 'unsupported/unknown 的 delete_msg 始终未打到后端');

    // 未知写操作即使后端被注入限流 / 超时，也先在能力门被拒（根本不会发请求）→ 能力仍 unknown。
    fx.injectFault('set_friend_remark', { type: 'rateLimit', status: 429 });
    const rem = await runtime.request('set_friend_remark', { user_id: 10001, remark: 'x' }, { allowUnknown: true });
    isFailure(rem, 'unknown 写操作 set_friend_remark 传 allowUnknown 被拒（限流注入不会被触发）', C.UNSUPPORTED_CAPABILITY);
    ok(rem.code !== C.AUTH_FAILED, '限流注入下被拒也不误判为鉴权失败', rem.code);
    const remCap = repOf(runtime.capabilitiesReport(), 'set_friend_remark');
    ok(remCap.status === ST.UNKNOWN && remCap.source === SRC.DEFAULT, 'set_friend_remark 被拒后仍 unknown（没有缓存 supported）', remCap);
    eq(countReq(fx, 'set_friend_remark'), 0, '被拒的 set_friend_remark 未触达后端（429 未被触发）');
    const remAgain = await runtime.request('set_friend_remark', { user_id: 10001, remark: 'x' });
    isFailure(remAgain, '限流注入场景下默认再调仍被拒', C.UNSUPPORTED_CAPABILITY);

    // 「限流失败不缓存 supported」的覆盖改由只读探测承担（写操作现在到不了后端）。
    fx.injectFault('get_status', { type: 'rateLimit', status: 429 });
    const rRate = await runtime.refreshCapabilities();
    const rateRes = (rRate.results || []).find((x) => x.action === 'get_status');
    ok(rRate.ok === true && rateRes && rateRes.ok === false && rateRes.code !== C.UNSUPPORTED_CAPABILITY && rateRes.code !== C.AUTH_FAILED, '只读探测遇到限流 429 → 单项失败且不误判 unsupported/鉴权失败', rateRes);
    const rateCap = repOf(runtime.capabilitiesReport(), 'get_status');
    ok(rateCap.status === ST.UNKNOWN && rateCap.source !== SRC.PROBE, '限流失败后 get_status 回落 unknown（不缓存 supported）', rateCap);
    const rRateBack = await runtime.refreshCapabilities();
    ok(rRateBack.ok === true && repOf(runtime.capabilitiesReport(), 'get_status').status === ST.SUPPORTED, '限流解除后 refresh 恢复 get_status = supported/probe', rRateBack.ok ? undefined : rRateBack);

    // 超时失败 → 不缓存 supported；写操作被拒（超时语义由只读探针在 D 段验证）。
    fx.injectFault('send_like', { type: 'timeout' });
    const slow = await runtime.request('send_like', { user_id: 10001, times: 1 }, { allowUnknown: true, timeoutMs: 150 });
    isFailure(slow, 'unknown 写操作 send_like 传 allowUnknown 被拒（超时注入不会被触发）', C.UNSUPPORTED_CAPABILITY);
    const slowCap = repOf(runtime.capabilitiesReport(), 'send_like');
    ok(slowCap.status === ST.UNKNOWN, 'send_like 仍 unknown（不算 supported 也不算 unsupported）', slowCap);
    eq(countReq(fx, 'send_like'), 0, '被拒的 send_like 未触达后端（未进入超时路径）');
    fx.releaseHeldResponses();

    section('D. refreshCapabilities 三态 / 并发合并 / 失效 / 重新探测');
    // 并发探测合并
    const nStatus = countReq(fx, 'get_status');
    const nLogin = countReq(fx, 'get_login_info');
    const [r1, r2, r3] = await Promise.all([runtime.refreshCapabilities(), runtime.refreshCapabilities(), runtime.refreshCapabilities()]);
    ok(r1.ok === true && r2.ok === true && r3.ok === true, '并发 refreshCapabilities 全部成功');
    eq(countReq(fx, 'get_status') - nStatus, 1, '三次并发刷新只向后端发了一次 get_status 探测（合并）');
    eq(countReq(fx, 'get_login_info') - nLogin, 1, '三次并发刷新只向后端发了一次 get_login_info 探测（合并）');
    ok(r1.ok && Array.isArray(r1.probed) && r1.probed.includes('get_status') && r1.stale === false, 'refreshCapabilities 返回 {ok,data,probed,stale,results}', r1.ok ? r1.probed : r1);

    // 明确不支持
    fx.setActionSupported('get_status', false);
    const rNeg = await runtime.refreshCapabilities();
    ok(rNeg.ok === true, 'refresh 在后端部分不支持时仍返回报告', rNeg);
    const negRes = (rNeg.results || []).find((x) => x.action === 'get_status');
    ok(negRes && negRes.ok === false && negRes.code === C.UNSUPPORTED_CAPABILITY, 'get_status 明确 1404 → 探测结果 unsupported', negRes);
    const negCap = repOf(runtime.capabilitiesReport(), 'get_status');
    ok(negCap.status === ST.UNSUPPORTED && negCap.source === SRC.NEGATIVE, 'get_status 三态 = unsupported/negative', negCap);
    ok(!runtime.status().capabilities.includes('get_status'), '旧 getter 不再列出 unsupported 的 get_status');
    const negCall = await runtime.request('get_status');
    isFailure(negCall, 'unsupported 的 get_status 调用被拒（即便不传 allowUnknown 也无济）', C.UNSUPPORTED_CAPABILITY);
    ok(/不支持/.test(negCall.error) && negCall.hint.length > 0, 'unsupported 错误文案明说「不支持」且带 hint', negCall.error);
    fx.setActionSupported('get_status', true);
    // 先让明确的 negative 证据被一次成功探测覆盖回 supported；超时场景要验证的是「有支持证据 → 超时 → unknown」。
    const rRestore = await runtime.refreshCapabilities();
    ok(rRestore.ok === true && repOf(runtime.capabilitiesReport(), 'get_status').status === ST.SUPPORTED && repOf(runtime.capabilitiesReport(), 'get_status').source === SRC.PROBE, '后端恢复支持后 refresh 覆盖 negative 证据 → supported/probe');
    // 超时 → unknown
    fx.injectFault('get_status', { type: 'timeout' });
    const rTimeout = await runtime.refreshCapabilities({ timeoutMs: 150 });
    ok(rTimeout.ok === true, 'refresh 单项超时仍返回报告（不抛）', rTimeout);
    const toRes = (rTimeout.results || []).find((x) => x.action === 'get_status');
    ok(toRes && toRes.ok === false && toRes.code === C.TIMEOUT, '注入超时 → get_status 探测结果 TIMEOUT', toRes);
    const toCap = repOf(runtime.capabilitiesReport(), 'get_status');
    ok(toCap.status === ST.UNKNOWN && toCap.source !== SRC.PROBE, '探测超时 → get_status 回落到 unknown（不是 supported）', toCap);
    isFailure(await runtime.request('get_status'), '超时后未确认的 get_status 默认被拒', C.UNSUPPORTED_CAPABILITY);
    fx.releaseHeldResponses();

    // 恢复探测 → supported
    const rBack = await runtime.refreshCapabilities();
    ok(rBack.ok === true && repOf(runtime.capabilitiesReport(), 'get_status').status === ST.SUPPORTED && repOf(runtime.capabilitiesReport(), 'get_status').source === SRC.PROBE, '故障解除后 refresh 恢复 get_status = supported/probe');
    ok(runtime.request && (await runtime.request('get_status')).ok === true, '恢复后 get_status 正常调用');
    ok(fx.requests.every((r) => PROBE_SAFE_ACTIONS.includes(r.action)), '全程只向夹具发过只读探针（写操作即便传 allowUnknown 也从未触达后端）');

    // 畸形回包 → INVALID_RESPONSE，unknown
    fx.injectFault('get_status', { type: 'malformed' });
    const rMal = await runtime.refreshCapabilities();
    const malRes = (rMal.results || []).find((x) => x.action === 'get_status');
    ok(malRes && malRes.ok === false && malRes.code === C.INVALID_RESPONSE && typeof malRes.error === 'string' && malRes.error.length > 0 && typeof malRes.hint === 'string' && malRes.hint.length > 0, '畸形回包失败不吞：探测结果带 code/error/hint', malRes);
    ok(repOf(runtime.capabilitiesReport(), 'get_status').status === ST.UNKNOWN, '畸形回包后 get_status = unknown');

    // 超大回包：夹具确实注入 >2MB；运行时不得崩溃；只有明确成功才算 supported，失败则未知
    const padRes = await (async () => {
      fx.injectFault('get_status', { type: 'oversized', bytes: 2 * 1024 * 1024 });
      return runtime.refreshCapabilities({ timeoutMs: 3000 });
    })();
    ok(padRes && padRes.ok === true, '超大回包后运行时没有崩溃（refresh 返回结构化结果）');
    const padResItem = (padRes.results || []).find((x) => x.action === 'get_status');
    const padCap = repOf(runtime.capabilitiesReport(), 'get_status');
    if (padResItem && padResItem.ok === true) ok(padCap.status === ST.SUPPORTED && padCap.source === SRC.PROBE, '超大但结构合法的 ok 回包被如实记为 probe supported', padCap);
    else ok(padCap.status !== ST.SUPPORTED, '超大回包若被判失败则不得记为 supported', { padResItem, padCap });
    // 注意：transport.js 目前未设响应体上限（不在本次允许改动范围），这里只钉住「失败不缓存支持 / 不崩溃」。

    // 401 → AUTH_FAILED → unknown
    fx.setUnauthorized(true);
    const r401 = await runtime.refreshCapabilities();
    ok(r401.ok === true && (r401.results || []).every((x) => x.ok === false && x.code === C.AUTH_FAILED), '注入 401 → 每个只读探测结果 AUTH_FAILED', r401.results);
    const authRep = runtime.capabilitiesReport();
    ok(['get_login_info', 'get_status', 'get_version_info'].every((a) => repOf(authRep, a).status === ST.UNKNOWN), '401 后只读能力全部回落 unknown（不保留旧 supported）');
    isFailure(await runtime.request('get_login_info'), '401 后未确认的 get_login_info 默认被拒', C.UNSUPPORTED_CAPABILITY);
    fx.setUnauthorized(false);
    const rAuthBack = await runtime.refreshCapabilities();
    ok(rAuthBack.ok === true && repOf(runtime.capabilitiesReport(), 'get_login_info').status === ST.SUPPORTED, '鉴权恢复后 refresh 重新建立 supported');

    // 非只读拒绝
    const nBeforeUnsafe = fx.requests.length;
    const unsafe = await runtime.refreshCapabilities({ actions: ['send_group_msg'] });
    isFailure(unsafe, 'refreshCapabilities 拒绝非只读 action', C.INVALID_ARGUMENT);
    ok(/只读/.test(unsafe.error + unsafe.hint), '非只读拒绝文案说明只读名单');
    eq(fx.requests.length, nBeforeUnsafe, '非只读拒绝没有触达后端');
    const badActions = await runtime.refreshCapabilities({ actions: [] });
    isFailure(badActions, 'actions 为空数组被拒', C.INVALID_ARGUMENT);

    // 版本变化 → 证据失效
    const backendRef = runtime._backend;
    backendRef.setCapabilityVersion('9.9.9-probe');
    ok(repOf(runtime.capabilitiesReport(), 'get_login_info').status === ST.UNKNOWN, '版本变化 → 旧 probe 证据作废（unknown）');
    const rVer = await runtime.refreshCapabilities();
    ok(rVer.ok === true && repOf(runtime.capabilitiesReport(), 'get_status').status === ST.SUPPORTED, '版本变化后可重新探测');
    eq(repOf(runtime.capabilitiesReport(), 'get_status').version, '9.9.9-probe', '新证据带新版本号');

    // W1 语义：写操作没有「显式观测 → observed supported」通道；版本变化 / 断线都不改变「未声明就 unknown」。
    ok(repOf(runtime.capabilitiesReport(), 'send_group_msg').status === ST.UNKNOWN, '版本变化后 send_group_msg 仍 unknown（从未被声明/探测为支持）');
    const resent = await runtime.request('send_group_msg', { group_id: 20001, message: '版本变化后重新确认' }, { allowUnknown: true });
    isFailure(resent, '版本变化后 send_group_msg 传 allowUnknown 仍被拒', C.UNSUPPORTED_CAPABILITY);
    const resentCap = repOf(runtime.capabilitiesReport(), 'send_group_msg');
    ok(resentCap.status === ST.UNKNOWN && resentCap.source === SRC.DEFAULT && resentCap.evidence === null, '被拒不会把 send_group_msg 记为 observed supported', resentCap);
    // 断线 → 连接实例失效（probe/observed/negative 证据全部作废，未声明写操作仍是 unknown）
    fx.terminateAllClients();
    ok(await waitFor(() => runtime.status().wsConnected === false, 1500), '夹具强制断开后 wsConnected=false');
    const dropRep = runtime.capabilitiesReport();
    ok(repOf(dropRep, 'send_group_msg').status === ST.UNKNOWN && repOf(dropRep, 'get_login_info').status === ST.UNKNOWN, '断线 → probe/observed 证据全部作废（unknown）');
    isFailure(await runtime.request('send_group_msg', { group_id: 20001, message: 'x' }), '断线后未重新确认的 send_group_msg 被拒', C.UNSUPPORTED_CAPABILITY);
    ok(dropRep.invalidatedAt && /ws-closed/.test(String(dropRep.invalidationReason)), '报告记录失效原因 ws-closed', dropRep.invalidationReason);

    await runtime.stop();
    ok(Array.isArray(runtime.status().capabilities) && runtime.status().capabilities.length === 0, 'stop 后旧 getter 为空 string[]');

    section('E. 心跳停但 TCP 仍在 → 不健康（未知而非 supported）；恢复后自愈');
    const fx2 = await createOneBotFixture({ token: '' });
    fixtures.push(fx2);
    const ext2 = new ExternalOneBotBackend({ httpUrl: fx2.httpUrl, wsUrl: fx2.wsUrl, autoReconnect: false, timeoutMs: 600, heartbeatTimeoutMs: 180 });
    const rt2 = new QqRuntimeCore({ backend: ext2, timeoutMs: 600 });
    runtimes.push(rt2);
    try {
      const s2 = await rt2.start();
      ok(s2.ok === true && s2.data.wsConnected === true, '心跳场景 start 成功且 WS 已连接', s2.ok ? undefined : s2);
      tx: {
        const evCount = fx2.emitEvent(fx2.heartbeatEvent());
        if (evCount < 1) { ok(false, '夹具心跳事件送达 WS 客户端'); break tx; }
        ok(await waitFor(() => ext2.getState().lastHeartbeatAt !== null, 1000), '收到心跳后 lastHeartbeatAt 被记录');
        fx2.stopHeartbeats(); // 本来就没有自动心跳：不再发任何心跳，但 TCP/WS 连接保持不动
        await sleep(260);
        const st = rt2.status();
        ok(st.wsConnected === true && fx2.activeWsClients >= 1, '心跳停后 WS/TCP 仍然连接（wsConnected=true，夹具仍有客户端）', { ws: st.wsConnected, clients: fx2.activeWsClients });
        const h = await rt2.health();
        isFailure(h, '心跳停但 TCP 在 → health 不健康', C.BACKEND_DISCONNECTED);
        ok(/心跳/.test(h.error) && h.hint && h.hint.length > 0, '心跳停的失败文案说明心跳原因并给出 hint', h.error);
        eq(rt2.status().heartbeatStalled, true, '状态 heartbeatStalled=true（诊断可见）');
        ok(rt2.status().wsConnected === true, 'health 之后 wsConnected 仍为 true（不把 TCP 在说成断线）');
        const hRep = rt2.capabilitiesReport();
        ok(repOf(hRep, 'get_status').status === ST.UNKNOWN, '心跳超时 → 先前探测证据作废，get_status = unknown（不是 supported）');
        ok(repOf(hRep, 'get_login_info').status !== ST.SUPPORTED || hRep.invalidatedAt, '心跳超时后能力报告带失效记录');
        // 恢复心跳
        fx2.emitEvent(fx2.heartbeatEvent());
        ok(await waitFor(() => ext2.getState().heartbeatStalled === false, 1000), '新心跳到达后 heartbeatStalled 复位');
        const h2 = await rt2.health();
        ok(h2.ok === true && h2.healthy === true, '心跳恢复后 health 重新健康', h2.ok ? undefined : h2);
        const rr = await rt2.refreshCapabilities();
        ok(rr.ok === true && repOf(rt2.capabilitiesReport(), 'get_status').status === ST.SUPPORTED, '心跳恢复后 refreshCapabilities 重新确认只读能力', rr.ok ? undefined : rr);
      }
    } finally { await rt2.stop(); await fx2.close(); }

    section('F. 夹具故障面：重复/乱序事件、断线重连、未经授权启动');
    const fx3 = await createOneBotFixture({ token: 'right-token' });
    fixtures.push(fx3);
    const evts = [];
    const ext3 = new ExternalOneBotBackend({ httpUrl: fx3.httpUrl, wsUrl: fx3.wsUrl, accessToken: 'right-token', autoReconnect: true, reconnectDelayMs: 60, maxReconnectDelayMs: 200, timeoutMs: 500 });
    const rt3 = new QqRuntimeCore({ backend: ext3, timeoutMs: 500 });
    runtimes.push(rt3);
    try {
      rt3.on('event', (e) => evts.push(e));
      const s3 = await rt3.start();
      ok(s3.ok === true && s3.data.wsConnected === true, '重连场景 start 成功', s3.ok ? undefined : s3);
      ok(await waitFor(() => evts.some((e) => e.post_type === 'meta_event' && e.meta_event_type === 'lifecycle' && e.sub_type === 'connect'), 1200), '新 WS 连接收到 lifecycle connect');

      // 重复事件：同一事件两次送达，订阅者如实收到两条（运行时不做去重，事件层保真）
      const dup = { time: 1, self_id: 10001, post_type: 'message', message_type: 'group', sub_type: 'normal', message_id: 7001, group_id: 20001, user_id: 30001, message: [{ type: 'text', data: { text: '重复' } }], raw_message: '重复', font: 0 };
      fx3.emitDuplicate(dup, 2);
      ok(await waitFor(() => evts.filter((e) => e.message_id === 7001).length >= 2, 1200), '夹具重复事件：订阅者收到两条相同 message_id（重复可见）');
      eq(evts.filter((e) => e.message_id === 7001).length, 2, '重复事件恰好两条');

      // 乱序事件：按倒序送达，运行时按到达顺序如实交付（不擅自重排/丢弃）
      const mk = (id) => ({ time: 2, self_id: 10001, post_type: 'message', message_type: 'group', sub_type: 'normal', message_id: 7100 + id, group_id: 20001, user_id: 30001, message: [{ type: 'text', data: { text: `乱序${id}` } }], raw_message: `乱序${id}`, font: 0 });
      fx3.emitOutOfOrder([mk(1), mk(2), mk(3)]);
      ok(await waitFor(() => evts.filter((e) => e.message_id >= 7101 && e.message_id <= 7103).length >= 3, 1200), '夹具乱序事件：三条均送达');
      eq(JSON.stringify(evts.filter((e) => e.message_id >= 7101 && e.message_id <= 7103).map((e) => e.message_id)), JSON.stringify([7103, 7102, 7101]), '乱序按倒序到达且全部保留（无静默重排）');

      // 断线重连：强制终止客户端 → wsConnected false → 自动重连 → 只读能力重新探测回 supported
      const connBefore = fx3.connections;
      fx3.terminateAllClients();
      ok(await waitFor(() => rt3.status().wsConnected === false, 1200), '断线后 wsConnected=false');
      ok(await waitFor(() => rt3.status().wsConnected === true && fx3.connections > connBefore, 4000), '自动重连成功（夹具接受新 WS 连接）');
      ok(await waitFor(() => repOf(rt3.capabilitiesReport(), 'get_status').status === ST.SUPPORTED, 2500), '重连后只读能力自动重新探测为 supported（新连接实例证据重建）');
      ok(!rt3.status().capabilities.includes('send_group_msg'), '重连后未观测过的写操作仍为 unknown（证据未跨连接泄漏）');
      const n3 = countReq(fx3, 'get_status');
      fx3.emitEvent(dup);
      ok(await waitFor(() => evts.filter((e) => e.message_id === 7001).length >= 3, 1200), '重连后新连接继续收到事件');
      ok(countReq(fx3, 'get_status') === n3, '重连后事件推送不触发额外探测');
    } finally { await rt3.stop(); await fx3.close(); }

    // 401：错误 token 启动被拒（结构化失败带 hint，不假成功）
    const fx4 = await createOneBotFixture({ token: 'expected-token' });
    fixtures.push(fx4);
    const ext4 = new ExternalOneBotBackend({ httpUrl: fx4.httpUrl, wsUrl: fx4.wsUrl, accessToken: 'wrong-token', autoReconnect: false, timeoutMs: 500 });
    try {
      const badStart = await new QqRuntimeCore({ backend: ext4, timeoutMs: 500 }).start();
      isFailure(badStart, '夹具 401：错误 token 启动被拒', C.AUTH_FAILED);
      ok(!JSON.stringify(badStart).includes('wrong-token'), '失败结果不泄露 token');
      ok(ext4.capabilitiesReport().actions.every((a) => a.status !== ST.SUPPORTED), '401 后没有任何能力被记为 supported');
    } finally { await ext4.stop().catch(() => {}); await fx4.close(); }
  } finally {
    for (const rt of runtimes) { try { await rt.stop(); } catch { /* ignore */ } }
    for (const f of fixtures) { try { await f.close(); } catch { /* ignore */ } }
  }

  console.log(`\n===== QQ 能力契约自测结果：${passed} 通过 / ${failures.length} 失败 =====`);
  if (failures.length) { console.log('失败项：'); for (const f of failures) console.log('  - ' + f); process.exitCode = 1; }
  else console.log('全部通过（离线夹具 127.0.0.1:0，未触达真实 QQ / SnowLuma / 外网）。');
}

main().catch((err) => { console.error('测试异常：', err && err.stack ? err.stack : err); process.exitCode = 1; });
