// scripts/test-qq-core-health.mjs
// W1-04 core.js 自测：未声明 action 默认拒绝（allowUnknown 不能绕过写动作）+ health 不虚绿 + 能力报告带版本/生成时间。
// 全程离线：只用 MockOneBotBackend，不访问网络 / 真实 QQ / SnowLuma，不读取真实 token。

import { QqRuntimeCore, MockOneBotBackend, QQ_RUNTIME_CODES as C, CAPABILITY_STATUS as ST } from '../src/qq-runtime/index.js';

const HEALTH_UNKNOWN = C.HEALTH_UNKNOWN || 'QQ_RUNTIME_HEALTH_UNKNOWN';
let passed = 0;
const failures = [];

function ok(cond, name, detail) {
  if (cond) { passed += 1; console.log(`  ok   ${name}`); return true; }
  failures.push(name);
  let extra = '';
  if (detail !== undefined) {
    try { extra = ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)); } catch { extra = ' — ' + String(detail); }
  }
  console.log(`  FAIL ${name}${extra.slice(0, 400)}`);
  return false;
}
function eq(actual, expected, name) { return ok(actual === expected, name, `actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`); }
function isFailure(r, label, expectCode) {
  const good = Boolean(r) && r.ok === false && typeof r.code === 'string' && r.code.length > 0
    && typeof r.error === 'string' && r.error.trim().length > 0 && typeof r.hint === 'string' && r.hint.trim().length > 0;
  ok(good, `${label} → ok:false 且 code/error/hint 非空`, r);
  if (good && expectCode) eq(r.code, expectCode, `${label} → code=${expectCode}`);
  return good;
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const repOf = (report, action) => (report.actions || []).find((a) => a.action === action) || null;
const isIso = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v));
function section(t) { console.log(`\n== ${t} ==`); }
function spyRequests(backend) {
  const calls = [];
  const original = backend.request.bind(backend);
  backend.request = async (action, params, opts) => { calls.push(action); return original(action, params, opts); };
  return calls;
}

async function main() {
  const runtimes = [];
  const track = (r) => { runtimes.push(r); return r; };

  /* ------------------------------- A. 未声明 action 默认拒绝 ------------------------------- */
  section('A. 未声明 action 默认拒绝；allowUnknown 不能绕过写动作；只读探针例外保留');
  // supportedActions: [] —— 模拟「只实现了核心协议、没有声明写能力」的后端（启动只读探针成功后仍只确认 3 个只读探针）。
  const mockA = new MockOneBotBackend({ supportedActions: [] });
  const rtA = track(new QqRuntimeCore({ backend: mockA }));
  const startedA = await rtA.start();
  ok(startedA.ok === true, 'Mock runtime.start() 成功（离线）', startedA.ok ? undefined : startedA);
  const callsA = spyRequests(mockA);
  callsA.length = 0;

  const denied = await rtA.request('send_group_msg', { group_id: 20001, message: 'x' });
  isFailure(denied, '未声明写操作 send_group_msg 默认被拒', C.UNSUPPORTED_CAPABILITY);
  eq(denied.capabilityStatus, 'unknown', '默认拒绝标注 capabilityStatus=unknown');
  ok(typeof denied.error === 'string' && denied.error.includes('send_group_msg'), '拒绝 error 说明是哪个 action', denied.error);
  ok(typeof denied.hint === 'string' && denied.hint.length > 0, '拒绝 hint 非空（给出下一步）', denied.hint);
  eq(callsA.filter((a) => a === 'send_group_msg').length, 0, '被拒请求没有打到后端 request');
  eq(mockA.getSent('send_group_msg').length, 0, '被拒请求没有产生发送记录');

  const bypass = await rtA.request('send_group_msg', { group_id: 20001, message: '绕过尝试' }, { allowUnknown: true });
  isFailure(bypass, 'allowUnknown:true 也不能绕过写动作能力声明', C.UNSUPPORTED_CAPABILITY);
  eq(bypass.capabilityStatus, 'unknown', 'allowUnknown 拒绝仍标注 capabilityStatus=unknown');
  ok(/写操作永不自动探测|声明/.test(bypass.hint), 'allowUnknown 拒绝 hint 说明写动作需要声明', bypass.hint);
  eq(callsA.filter((a) => a === 'send_group_msg').length, 0, 'allowUnknown 被拒的写请求没有打到后端');
  eq(mockA.getSent('send_group_msg').length, 0, 'allowUnknown 被拒的写请求没有产生任何副作用');

  const bypassDelete = await rtA.request('delete_msg', { message_id: 1 }, { allowUnknown: true });
  isFailure(bypassDelete, 'allowUnknown:true 不能绕过删除动作声明', C.UNSUPPORTED_CAPABILITY);
  eq(callsA.filter((a) => a === 'delete_msg').length, 0, 'allowUnknown 被拒的 delete_msg 没有打到后端');

  const unknownAction = await rtA.request('totally_unknown_action_xyz', {}, { allowUnknown: true });
  isFailure(unknownAction, '表外未知 action 即使 allowUnknown 也被拒', C.UNSUPPORTED_CAPABILITY);
  eq(callsA.filter((a) => a === 'totally_unknown_action_xyz').length, 0, '表外 action 没有打到后端');

  const probeWrite = await rtA.request('send_group_msg', { group_id: 20001, message: 'x' }, { probe: true });
  isFailure(probeWrite, 'probe:true 不能用于写动作（仍为 INVALID_ARGUMENT）', C.INVALID_ARGUMENT);
  ok(/只接受 get_login_info/.test(probeWrite.hint), 'probe 拒绝写动作的 hint 列出只读探针名单', probeWrite.hint);
  eq(callsA.filter((a) => a === 'send_group_msg').length, 0, 'probe 写动作被拒且未触达后端');

  // 版本变化使旧 probe 证据失效 → get_status 变 unknown；只读探针例外仍可显式探测。
  mockA.setCapabilityVersion('2.0.0-read-probe');
  eq(repOf(rtA.capabilitiesReport(), 'get_status').status, ST.UNKNOWN, '版本变化后 get_status 证据失效 = unknown');
  const probeRead = await rtA.request('get_status', {}, { probe: true });
  ok(probeRead.ok === true, 'unknown 的只读探针 get_status 可用 probe:true 显式探测（例外保留）', probeRead.ok ? undefined : probeRead);
  eq(callsA.filter((a) => a === 'get_status').length, 1, '只读 probe 探测到达后端一次');
  ok(repOf(rtA.capabilitiesReport(), 'get_status').status === ST.SUPPORTED, '只读显式探测成功后能力恢复 supported');
  const afterProbeBypass = await rtA.request('send_group_msg', { group_id: 20001, message: 'x' }, { allowUnknown: true });
  isFailure(afterProbeBypass, '版本失效后的写动作仍然不能 allowUnknown 绕过', C.UNSUPPORTED_CAPABILITY);

  // 后端「已声明」的写动作仍正常放行（不能因为收紧 unknown 就误杀声明能力）。
  const mockDeclared = new MockOneBotBackend();
  const rtDeclared = track(new QqRuntimeCore({ backend: mockDeclared }));
  ok((await rtDeclared.start()).ok === true, '已声明写动作的 Mock start 成功');
  ok(repOf(rtDeclared.capabilitiesReport(), 'send_group_msg').status === ST.SUPPORTED, 'Mock 对 send_group_msg 的声明确认 supported');
  const declaredSend = await rtDeclared.request('send_group_msg', { group_id: 20001, message: '已声明动作正常发送' });
  ok(declaredSend.ok === true, '后端已声明的写动作仍正常放行', declaredSend.ok ? undefined : declaredSend);
  eq(mockDeclared.getSent('send_group_msg').length, 1, '已声明写动作恰好到达后端一次并产生发送记录');
  const declaredProbe = await rtDeclared.request('send_group_msg', { group_id: 20001, message: 'x' }, { probe: true });
  isFailure(declaredProbe, 'probe:true 对已声明的写动作同样无效（probe 只读语义）', C.INVALID_ARGUMENT);
  eq(mockDeclared.getSent('send_group_msg').length, 1, 'probe:true 的写请求即使已声明也未被发送');

  /* ------------------------------- B. health 说真话 ------------------------------- */
  section('B. health 缺省不虚绿：未启动 / 无后端 / 未登录 / 离线 / 能发不能收 / 心跳停 / 无 health / 无证据');
  const noBackend = track(new QqRuntimeCore());
  const hNoBackend = await noBackend.health();
  isFailure(hNoBackend, '无后端时 health 不健康', C.BACKEND_NOT_FOUND);
  eq(hNoBackend.healthy, false, '无后端 health.healthy=false');

  const mockB = new MockOneBotBackend();
  const rtB = track(new QqRuntimeCore({ backend: mockB }));
  const hBeforeStart = await rtB.health();
  isFailure(hBeforeStart, '未启动时 health 不健康', C.NOT_STARTED);
  eq(hBeforeStart.healthy, false, '未启动 health.healthy=false');
  const startedB = await rtB.start();
  ok(startedB.ok === true, 'health 场景 runtime.start() 成功', startedB.ok ? undefined : startedB);
  const hHealthy = await rtB.health();
  ok(hHealthy.ok === true && hHealthy.healthy === true, '全部条件满足时 health 才 healthy:true', hHealthy);
  eq(hHealthy.healthState, 'healthy', '健康时 healthState=healthy');
  eq(hHealthy.code, null, '健康时 code=null');
  eq(hHealthy.error, null, '健康时 error=null');
  eq(hHealthy.hint, null, '健康时 hint=null');
  eq(hHealthy.accountId, '10001', '健康报告 accountId=selfId');
  eq(hHealthy.lifecycle, 'running', '健康报告 lifecycle=running');
  eq(hHealthy.loginState, 'logged-in', '健康报告 loginState=logged-in');
  ok(hHealthy.transport && hHealthy.transport.connected === true && hHealthy.transport.wsConnected === true, '健康报告 transport 详细字段 connected/wsConnected', hHealthy.transport);
  ok(isIso(hHealthy.at), '健康报告 at 是 ISO 时间', hHealthy.at);
  ok(Number.isFinite(hHealthy.lastProbeAt) && hHealthy.lastProbeAt > 0 && hHealthy.lastProbeOk === true, '健康报告带 lastProbeAt / lastProbeOk=true');
  ok(Array.isArray(hHealthy.evidence) && hHealthy.evidence.length >= 3, '健康报告带协议证据数组', hHealthy.evidence && hHealthy.evidence.length);
  ok(hHealthy.evidence.every((e) => e && typeof e.source === 'string' && isIso(e.at) && typeof e.ok === 'boolean'), '每条证据带 source / at(ISO) / ok');
  ok(hHealthy.evidence.some((e) => e.source === 'probe' && e.ok === true), '启动只读探针成功留下了 probe 证据');
  ok(!JSON.stringify(hHealthy).includes('accessToken') && !JSON.stringify(hHealthy).includes('fx-token'), '健康报告不含 token/accessToken');

  const mockLogin = new MockOneBotBackend({ loggedIn: false });
  const rtLogin = track(new QqRuntimeCore({ backend: mockLogin }));
  ok((await rtLogin.start()).ok === true, 'loggedIn:false 的 Mock 仍可 start（启动成功不等于登录）');
  const hLogin = await rtLogin.health();
  isFailure(hLogin, '未登录时 health 不健康', C.LOGIN_REQUIRED);
  eq(hLogin.healthy, false, '未登录时 health.healthy=false');
  eq(hLogin.healthState, 'unhealthy', '未登录 healthState=unhealthy');
  ok(hLogin.hint && /登录/.test(hLogin.hint), '未登录 health hint 提示去登录', hLogin.hint);

  const mockOffline = new MockOneBotBackend({ online: false });
  const rtOffline = track(new QqRuntimeCore({ backend: mockOffline }));
  ok((await rtOffline.start()).ok === true, 'online:false 的 Mock 可 start');
  const hOffline = await rtOffline.health();
  isFailure(hOffline, '离线账号 health 不健康', C.BACKEND_DISCONNECTED);
  eq(hOffline.healthy, false, '离线 health.healthy=false');
  ok(/离线/.test(hOffline.error), '离线 health error 说明离线原因', hOffline.error);

  const mockBadGood = new MockOneBotBackend({ good: false });
  const rtBadGood = track(new QqRuntimeCore({ backend: mockBadGood }));
  ok((await rtBadGood.start()).ok === true, 'good:false 的 Mock 可 start');
  const hBadGood = await rtBadGood.health();
  isFailure(hBadGood, '后端自报 healthy:true 但 receiveHealthy=false 时不得虚绿', C.BACKEND_DISCONNECTED);
  eq(hBadGood.healthy, false, 'receiveHealthy=false health.healthy=false');
  eq(hBadGood.receiveHealthy, false, 'receiveHealthy 字段保留为 false');
  ok(/能发不能收|receiveHealthy/.test(hBadGood.error), '能发不能收 health error 说明 receiveHealthy 原因', hBadGood.error);
  ok(typeof hBadGood.hint === 'string' && hBadGood.hint.length > 0, '能发不能收 health 带 hint');

  const mockStall = new MockOneBotBackend();
  const rtStall = track(new QqRuntimeCore({ backend: mockStall }));
  ok((await rtStall.start()).ok === true, '心跳停滞场景 Mock start 成功');
  mockStall.emit('status', { ...mockStall.getState(), heartbeatStalled: true });
  const hStall = await rtStall.health();
  isFailure(hStall, '后端自报 healthy:true 但 heartbeatStalled=true 时不得虚绿', C.BACKEND_DISCONNECTED);
  eq(hStall.healthy, false, 'heartbeatStalled health.healthy=false');
  eq(hStall.heartbeatStalled, true, 'heartbeatStalled 字段保留为 true');
  ok(/心跳/.test(hStall.error), '心跳停滞 health error 说明心跳原因', hStall.error);

  // 缺省分支：后端没有 health() —— 不能再像旧代码一样默认 {ok:true,healthy:true}。
  const mockNoHealth = new MockOneBotBackend();
  mockNoHealth.health = null;
  const rtNoHealth = track(new QqRuntimeCore({ backend: mockNoHealth }));
  ok((await rtNoHealth.start()).ok === true, '无 health() 的后端仍可 start');
  const hNoHealth = await rtNoHealth.health();
  isFailure(hNoHealth, '后端没有 health() 时 health 缺省不得虚绿', HEALTH_UNKNOWN);
  eq(hNoHealth.healthy, false, '无 health() health.healthy=false');
  eq(hNoHealth.healthState, 'unknown', '无 health() healthState=unknown');
  ok(/health/.test(hNoHealth.error), '无 health() error 明确说未实现 health()', hNoHealth.error);
  ok(typeof hNoHealth.hint === 'string' && hNoHealth.hint.length > 0, '无 health() 带可行动 hint');

  // 启动后探针/状态都失败：没有任何成功证据，即使后端自己的 health() 说 healthy:true 也不能绿。
  class NoProbeSuccessMock extends MockOneBotBackend {
    async request() {
      return { ok: false, code: C.REQUEST_FAILED, error: '模拟请求失败：没有成功证据', hint: '检查连接后重试。' };
    }
  }
  const mockNoEvidence = new NoProbeSuccessMock();
  const rtNoEvidence = track(new QqRuntimeCore({ backend: mockNoEvidence }));
  ok((await rtNoEvidence.start()).ok === true, '探针全部失败的后端 start 仍返回 ok（启动不等于健康）');
  const hNoEvidence = await rtNoEvidence.health();
  isFailure(hNoEvidence, '没有任何成功探针证据时 health 不得虚绿', HEALTH_UNKNOWN);
  eq(hNoEvidence.healthy, false, '无成功证据 health.healthy=false');
  eq(hNoEvidence.healthState, 'unknown', '无成功证据 healthState=unknown');
  eq(hNoEvidence.lastSuccessAt, null, '无成功证据 lastSuccessAt=null');
  ok(hNoEvidence.evidence.length > 0 && hNoEvidence.evidence.every((e) => e.ok === false), '无成功证据时 evidence 全部 ok:false');
  ok(/身份|证据/.test(hNoEvidence.error), '无成功证据 error 说明缺失身份/证据', hNoEvidence.error);

  // 身份探针与 selfId 不一致：不得绿。
  const mockId = new MockOneBotBackend();
  const rtId = track(new QqRuntimeCore({ backend: mockId }));
  ok((await rtId.start()).ok === true, '身份探测场景 start 成功');
  rtId._identityProbe = { selfId: '99999', at: Date.now(), atIso: new Date().toISOString() };
  const hMismatch = await rtId.health();
  isFailure(hMismatch, '身份探测 selfId 与当前 selfId 不一致时不得绿', HEALTH_UNKNOWN);
  eq(hMismatch.healthy, false, '身份不一致 health.healthy=false');
  eq(hMismatch.healthState, 'unknown', '身份不一致 healthState=unknown');
  ok(/身份|selfId/.test(hMismatch.error), '身份不一致 error 说明身份探测不一致', hMismatch.error);

  // TTL：成功证据过期后健康降级为 unknown；一次新的成功只读请求后可恢复。
  const mockTtl = new MockOneBotBackend();
  const rtTtl = track(new QqRuntimeCore({ backend: mockTtl, healthProbeTtlMs: 40, healthHeartbeatTtlMs: 60 }));
  ok((await rtTtl.start()).ok === true, 'TTL 场景 start 成功');
  await sleep(80);
  const hStale = await rtTtl.health();
  isFailure(hStale, '探针证据超过 TTL 后 health 降级为不健康', HEALTH_UNKNOWN);
  eq(hStale.healthy, false, 'TTL 过期 health.healthy=false');
  eq(hStale.healthState, 'unknown', 'TTL 过期 healthState=unknown');
  ok(Array.isArray(hStale.evidence) && hStale.evidence.length > 0 && hStale.evidence.every((e) => e.stale === true), 'TTL 过期后所有旧证据标 stale=true');
  ok(hStale.evidenceFresh && hStale.evidenceFresh.fresh === false, 'TTL 过期 evidenceFresh.fresh=false');
  ok(/证据/.test(hStale.error), 'TTL 过期 error 说明缺少最近成功探针/心跳证据', hStale.error);
  const readAfterStale = await rtTtl.request('get_login_info');
  ok(readAfterStale.ok === true, 'TTL 过期后一次成功的只读请求能补充证据');
  const hFresh = await rtTtl.health();
  ok(hFresh.ok === true && hFresh.healthy === true, '补充新证据后 health 恢复 healthy:true', hFresh.ok ? undefined : hFresh);

  /* ------------------------------- C. capabilitiesReport 版本 / 生成时间 ------------------------------- */
  section('C. capabilitiesReport 带版本与生成时间（core 汇总层）');
  const mockC = new MockOneBotBackend({ version: '2.3.4-core-test' });
  const rtC = track(new QqRuntimeCore({ backend: mockC }));
  const t0 = Date.now();
  const repBefore = rtC.capabilitiesReport();
  ok(isIso(repBefore.generatedAt), '未启动时 capabilitiesReport 也带 generatedAt(ISO)', repBefore.generatedAt);
  ok(Math.abs(Date.parse(repBefore.generatedAt) - t0) < 5000, 'generatedAt 是本次生成时间（±5s）', repBefore.generatedAt);
  eq(repBefore.backendVersion, '2.3.4-core-test', 'capabilitiesReport.backendVersion = 后端版本');
  eq(repBefore.version, '2.3.4-core-test', 'capabilitiesReport.version = 后端版本');
  eq(repBefore.backendId, 'mock', 'capabilitiesReport.backendId = 后端 kind');
  eq(repBefore.contractVersion, '1', 'capabilitiesReport.contractVersion=1');
  ok(Object.prototype.hasOwnProperty.call(repBefore, 'probedAt'), 'capabilitiesReport 带 probedAt 字段（未探测可为 null）');
  ok(repBefore.probedAt === null || isIso(repBefore.probedAt), 'probedAt 保持 null 或 ISO（不被数字 updatedAt 污染）', repBefore.probedAt);
  ok(Array.isArray(repBefore.actions) && repBefore.actions.length > 0, 'capabilitiesReport.actions 仍为数组（旧字段不变）');

  ok((await rtC.start()).ok === true, '报告场景 start 成功');
  const rep1 = rtC.capabilitiesReport();
  eq(rep1.backendVersion, '2.3.4-core-test', '启动后 backendVersion 仍等于后端版本');
  ok(isIso(rep1.generatedAt) && Date.parse(rep1.generatedAt) >= t0 - 1000, '启动后 generatedAt 重新生成且可解析', rep1.generatedAt);
  await sleep(8);
  const rep2 = rtC.capabilitiesReport();
  ok(Date.parse(rep2.generatedAt) > Date.parse(rep1.generatedAt), '每次调用 capabilitiesReport 都生成新的时间戳', { first: rep1.generatedAt, second: rep2.generatedAt });
  const statusRep = rtC.status().capabilityReport;
  ok(isIso(statusRep.generatedAt) && statusRep.version === '2.3.4-core-test' && statusRep.backendVersion === '2.3.4-core-test', 'status().capabilityReport 同样带版本与生成时间', { generatedAt: statusRep.generatedAt, version: statusRep.version });
  const refreshed = await rtC.refreshCapabilities();
  ok(refreshed.ok === true, 'refreshCapabilities 成功');
  ok(refreshed.data && isIso(refreshed.data.generatedAt) && refreshed.data.version === '2.3.4-core-test', 'refreshCapabilities().data 也是带版本/生成时间的报告', refreshed.data ? { generatedAt: refreshed.data.generatedAt, version: refreshed.data.version } : refreshed);
  const afterBump = rtC.capabilitiesReport();
  mockC.setCapabilityVersion('3.0.0-core-test');
  const bumped = rtC.capabilitiesReport();
  eq(bumped.backendVersion, '3.0.0-core-test', '后端版本变化后报告 backendVersion 跟随新版本');
  eq(bumped.version, '3.0.0-core-test', '后端版本变化后报告 version 跟随新版本');
  ok(afterBump.generatedAt !== bumped.generatedAt || Date.parse(bumped.generatedAt) >= Date.parse(afterBump.generatedAt), '版本变化后报告仍带时间');

  console.log(`\n===== W1-04 QQ core health/能力报告自测：${passed} 通过 / ${failures.length} 失败 =====`);
  if (failures.length) { console.log('失败项：'); for (const f of failures) console.log('  - ' + f); process.exitCode = 1; }
  else console.log('全部通过（离线 Mock，无网络 / 真实 QQ / SnowLuma / token）。');

  for (const r of runtimes) { try { await r.stop(); } catch { /* ignore */ } }
}

main().catch((err) => {
  console.error('测试异常：', err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
