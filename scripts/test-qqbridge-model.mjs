// QQ 桥接页纯逻辑单测（不启动服务、不连 SnowLuma、不写用户数据）。
// 运行：node scripts/test-qqbridge-model.mjs
import assert from 'node:assert/strict';
import * as M from '../desktop/renderer/qq-bridge/model.js';
import * as B from '../desktop/renderer/qq-bridge/backend-model.js';

let passed = 0;
const ok = (cond, name) => {
  assert.ok(cond, name);
  passed++;
  console.log('  OK  ' + name);
};
const eq = (a, b, name) => {
  assert.deepEqual(a, b, name);
  passed++;
  console.log('  OK  ' + name);
};

console.log('## 子页签与门控');
eq(M.SUBTABS.map((t) => t.id), ['overview', 'accounts', 'processes', 'logs', 'debug', 'settings', 'updates', 'webui'], '8 个子页签顺序');
eq(M.GATED_TABS, ['accounts', 'processes', 'logs', 'debug', 'settings', 'updates'], '受保护分区');
ok(M.SUBTABS.every((t) => t.label && !/扫码|二维码/.test(t.label)), '子页签没有虚假扫码入口');

console.log('## 四段状态带');
{
  const bands = M.deriveBands({});
  eq(bands.map((b) => b.key), ['installed', 'webui', 'admin', 'qq'], '四段 key');
  ok(bands.every((b) => b.tone === 'muted' && b.label === '未知'), '无数据时全部为未知（不猜）');
  ok(bands.every((b) => typeof b.detail === 'string' && b.detail.length > 0), '每段都有说明文字');

  const sl = { installed: true, install: { root: 'D:\\SnowLuma' }, running: true, webui: { url: 'http://127.0.0.1:5099' }, auth: { authenticated: true } };
  const host = { state: 'running', owned: true, pid: 4321, webuiUrl: 'http://127.0.0.1:5099', found: true, homeDir: 'D:\\SnowLuma', error: '', hint: '' };
  const b2 = M.deriveBands({ sl, host });
  eq(b2.map((b) => b.tone), ['ok', 'ok', 'ok', 'ok'], 'running + 已认证 + 已加载 全绿');
  ok(b2[3].label.includes('已加载'), '第 4 段已加载');

  const starting = M.deriveBands({ sl: { installed: true }, host: { state: 'starting', owned: true } });
  ok(starting[1].tone === 'info' && starting[1].label === '启动中' && starting[2].tone === 'muted' && starting[3].tone === 'info' && starting[3].label === '启动中', 'starting：只显示启动中，绝不显示未启动/未加载');

  const need = M.deriveBands({ sl: { installed: true, auth: { authenticated: false } }, host: { state: 'needs-login', owned: true, webuiUrl: 'http://127.0.0.1:5099' } });
  ok(need[1].tone === 'ok' && need[1].label.includes('等待 QQ 登录'), 'needs-login：WebUI 可达');
  ok(need[2].tone === 'warn' && need[2].label === '未登录', '未认证管理员 → warn 未登录');
  ok(need[3].tone === 'warn' && need[3].label.includes('等待 QQ 登录'), 'needs-login：等待 QQ 登录/加载');

  const ext = M.deriveBands({ host: { state: 'external', owned: false, found: true, webuiUrl: 'http://127.0.0.1:5099' } });
  ok(ext[1].tone === 'ok' && ext[1].detail.includes('外部实例'), 'external：WebUI 可达');
  ok(ext[3].label.includes('外部实例'), 'external：QQ 状态归外部实例');

  const failed = M.deriveBands({ sl: { installed: true }, host: { state: 'failed', owned: false, error: 'boom', hint: 'check' } });
  ok(failed[1].tone === 'bad' && failed[1].detail === 'boom', 'failed：不可达 + 带上游 error');

  const stopped = M.deriveBands({ svc: { items: [{ id: 'snowluma', alive: false }] }, dash: { qq: { login: { connected: false } } } });
  ok(stopped[1].tone === 'muted' && stopped[1].label.includes('不可达'), 'stopped：WebUI 不可达（来自服务探测）');
  ok(stopped[3].tone === 'muted' && stopped[3].label === '未加载', 'OneBot 未连接 → 未加载');

  const onlyDash = M.deriveBands({ dash: { qq: { login: { connected: true, online: true, nickname: '小鲸', userId: '10001' } } } });
  ok(onlyDash[3].tone === 'ok' && onlyDash[3].detail.includes('小鲸'), '仅有 dashboard 数据时按 QQ 在线显示');
  const dashOffline = M.deriveBands({ dash: { qq: { login: { connected: true, online: false } } } });
  ok(dashOffline[3].tone === 'warn' && dashOffline[3].label.includes('QQ 离线'), 'OneBot 已连但 QQ 离线 → warn');
  const notInstalled = M.deriveBands({ sl: { installed: false }, host: { state: 'not-installed', found: false } });
  ok(notInstalled[0].tone === 'bad' && notInstalled[0].label === '未安装' && notInstalled[1].label.includes('未安装'), '未安装');
  const badSl = M.deriveBands({ sl: { ok: false, code: 'X' }, host: null });
  ok(badSl.every((b) => b.tone === 'muted'), '失败响应不当作状态数据');
}

console.log('## 生命周期与顶栏主行动');
{
  const a = M.lifecycleAbilities({ state: 'running', owned: true });
  ok(!a.canStart && a.canStop && a.canRestart, 'running(owned)：可停止/重启，不可再启动');
  const b = M.lifecycleAbilities({ state: 'external', owned: false });
  ok(!b.canStart && !b.canStop && !b.canRestart && b.external, 'external：绝不提供停止/重启');
  const c = M.lifecycleAbilities({ state: 'starting', owned: true });
  ok(!c.canStart && !c.canStop && !c.canRestart && c.starting, 'starting：按钮全部禁用');
  const d = M.lifecycleAbilities({ state: 'stopped', owned: false });
  ok(d.canStart && !d.canStop, 'stopped：可启动');
  const e = M.lifecycleAbilities({ state: 'failed', owned: false });
  ok(e.canStart, 'failed：可重试启动');
  eq(M.headerAction({ host: null }).kind, 'refresh', '无宿主数据 → 刷新');
  eq(M.headerAction({ host: { state: 'stopped' } }).kind, 'start', 'stopped → 启动');
  eq(M.headerAction({ host: { state: 'starting' } }).kind, 'wait', 'starting → 等待');
  eq(M.headerAction({ host: { state: 'running' }, authenticated: false }).target, 'overview', 'running 未认证 → 去总览登录');
  eq(M.headerAction({ host: { state: 'running' }, authenticated: true }).target, 'webui', 'running 已认证 → 打开官方 WebUI');
  eq(M.headerAction({ host: { state: 'not-installed' } }).target, 'overview', '未安装 → 总览安装说明');
}

console.log('## 错误映射（401/403/429/超时/success:false/未知）');
{
  const cases = {
    SNOWLUMA_AUTH_REQUIRED: { authLost: true },
    SNOWLUMA_TOTP_REQUIRED: {},
    SNOWLUMA_LOCKED: { locked: true },
    SNOWLUMA_CONSENT_REQUIRED: {},
    SNOWLUMA_PASSWORD_CHANGE_REQUIRED: {},
    SNOWLUMA_UPSTREAM_TIMEOUT: {},
    SNOWLUMA_NOT_RUNNING: {},
    SNOWLUMA_NOT_INSTALLED: {},
    SNOWLUMA_UPSTREAM_BAD_RESPONSE: {},
    SNOWLUMA_UPSTREAM_ERROR: {},
    SNOWLUMA_INVALID_REQUEST: {},
    SNOWLUMA_NOT_FOUND: { notFound: true },
    SNOWLUMA_ORIGIN_REJECTED: {},
    SNOWLUMA_JSON_REQUIRED: {},
  };
  for (const [code, flags] of Object.entries(cases)) {
    const info = M.describeError({ code, error: '上游信息', hint: '' }, '兜底');
    ok(info.code === code && info.title && info.error === '上游信息' && info.hint && info.next && info.hint.length > 0, `${code} → 有 title/hint/next`);
    for (const [flag, want] of Object.entries(flags)) ok(info[flag] === want, `${code} → ${flag}=${want}`);
  }
  const e401 = M.describeError({ code: '', status: 401, detail: '未登录', hint: '' });
  ok(e401.authLost === true && e401.title.includes('管理员登录'), 'HTTP 401 → 引导重新登录管理员');
  const e403 = M.describeError({ code: '', status: 403, detail: '拒绝', hint: '' });
  ok(e403.title.includes('授权'), 'HTTP 403 → 需要授权/确认');
  const e429 = M.describeError({ code: '', status: 429, detail: '慢点', hint: '' });
  ok(e429.locked === true && e429.title.includes('锁定'), 'HTTP 429 → 锁定');
  const e504 = M.describeError({ code: '', status: 504, detail: '超时', hint: '' });
  ok(e504.title.includes('超时'), 'HTTP 504 → 超时');
  const plain = M.describeError({ code: 'SNOWLUMA_UPSTREAM_ERROR', error: 'success:false', hint: '后端提示' }, '操作失败');
  ok(plain.hint === '后端提示' && plain.next && plain.next !== plain.hint, '后端 hint 保留，另有独立 next');
  const unknown = M.describeError(new Error('boom'), '保存配置失败');
  ok(unknown.title === '保存配置失败' && unknown.error === 'boom' && unknown.hint && unknown.next, '未知异常仍有 title/error/hint/next');
  const str = M.describeError('oops');
  ok(str.error === 'oops' && str.hint, '字符串异常也有 hint');
  ok(M.describeError({ code: 'SNOWLUMA_LOCKED', status: 429, error: 'x', hint: '' }).locked, '带 code 与 status 的锁定');
}

console.log('## 锁定倒计时与输入校验');
{
  const now = 1_000_000;
  eq(M.computeLockedUntil('SNOWLUMA_LOCKED', now), now + 15 * 60 * 1000, '锁定从此刻起 15 分钟');
  eq(M.computeLockedUntil('OTHER', now), 0, '非锁定码不倒计时');
  eq(M.formatCountdown(15 * 60 * 1000), '15:00', '15:00');
  eq(M.formatCountdown(61_000), '01:01', '01:01');
  eq(M.formatCountdown(-5), '00:00', '负值归零');
  ok(M.validatePasswordStep('').code === 'qqbr.password-empty' && M.validatePasswordStep('').hint, '空密码被拦截且有 hint');
  ok(M.validatePasswordStep('x'.repeat(257)).code === 'qqbr.password-too-long', '超长密码被拦截');
  eq(M.validatePasswordStep('secret'), null, '非空密码通过');
  ok(M.validateSecondStep('totp', '', '').code === 'qqbr.totp-empty', '空验证码');
  ok(M.validateSecondStep('totp', '12ab56', '').code === 'qqbr.totp-format', '非 6 位数字验证码');
  eq(M.validateSecondStep('totp', '123 456', ''), null, '带空格 6 位数字通过');
  ok(M.validateSecondStep('recovery', '', '').code === 'qqbr.recovery-empty', '空恢复码');
  eq(M.validateSecondStep('recovery', '', 'ABCD-EFGH'), null, '恢复码通过');
}

console.log('## 数据规整（上游字段名不确定时容错）');
{
  eq(M.normalizeQqAccounts([{ uin: 10001, nickname: 'a', online: true }, '10002', null, { qq: '10003', nick: 'b', status: 'offline' }]).map((x) => [x.uin, x.nickname, x.online]),
    [['10001', 'a', true], ['10002', '', undefined], ['10003', 'b', false]], 'QQ 账号规整');
  eq(M.normalizeQqAccounts({ qqList: [{ account: 42 }] }).map((x) => x.uin), ['42'], 'qqList 包裹');
  eq(M.normalizeProcesses([{ pid: 1234, name: 'QQ.exe', loaded: true, qq: '10001' }, { pid: 'abc' }, 5678]).map((x) => [x.pid, x.loaded]), [['1234', true], ['', undefined], ['5678', undefined]], '进程规整（无效 PID 留空不可操作）');
  eq(M.normalizeActions([{ id: 'read-info', type: 'read', params: {} }, { id: 'delete-user', type: 'write', params: { userId: 'string' } }, { id: 'mystery' }, { id: 'read-info' }, 'bad']).map((x) => [x.id, x.type]),
    [['read-info', 'read'], ['delete-user', 'write'], ['mystery', 'unknown']], '调试动作：read/write/unknown + 去重');
  ok(M.normalizeActions({ actions: [{ id: 'x', readOnly: true }] })[0].type === 'read', 'readOnly:true → read');
  eq(M.normalizeLogs([{ message: 'hi', level: 'ERROR', time: '2026-01-01T00:00:00Z', account: '1' }, 'plain']).map((x) => x.text), ['hi', 'plain'], '日志规整（对象 + 字符串）');
  eq(M.normalizeLogs('a\nb\n').length, 2, '字符串日志按行拆分');
  eq(M.normalizeConnections([{ endpoint: 'ws://127.0.0.1:3001', connected: true }]).map((x) => [x.label, x.connected]), [['ws://127.0.0.1:3001', true]], '连接列表规整');
}

console.log('## 日志查询串');
{
  eq(M.buildLogQuery({ level: 'ERROR', account: ' 10001 ', limit: 9999 }), 'level=error&account=10001&limit=500', '筛选 + limit 上限 500');
  eq(M.buildLogQuery({}), 'limit=100', '默认 limit=100');
  eq(M.buildLogQuery({ level: 'warn', limit: -3 }), 'level=warn&limit=100', '非法 limit 回退 100');
  eq(M.normalizeLogFilters({ level: ' ', account: '', limit: 'abc' }), { level: '', account: '', limit: 100 }, '空筛选归一');
}

console.log('## 配置差异（只提交改动字段；掩码/空值/非法 JSON 不提交）');
{
  const original = { name: 'old', token: 'original-token', temperature: 0.2, autoReply: true, allowGroups: ['1', '2'], voice: M.MASK, unknownField: 'x', nil: null };
  const drafts = M.buildConfigForm(original);
  eq(Object.keys(drafts).sort(), ['allowGroups', 'autoReply', 'name', 'temperature'].sort(), '只有白名单且可编辑字段进入草稿');
  ok(!('token' in drafts) && !('voice' in drafts), '密钥/掩码字段不可编辑');
  ok(drafts.autoReply === true && drafts.temperature === '0.2' && JSON.parse(drafts.allowGroups).length === 2, '草稿类型：bool 保持、number/text 字符串、json 文本');

  let r = M.buildConfigPatch(original, drafts);
  eq(r.count, 0, '未修改 → 空 patch');
  eq(r.errorCount, 0, '未修改 → 无错误');

  r = M.buildConfigPatch(original, { ...drafts, name: 'new', temperature: '0.7', autoReply: false, allowGroups: '["1","2","3"]' });
  eq(r.patch, { name: 'new', temperature: 0.7, autoReply: false, allowGroups: ['1', '2', '3'] }, '只含改动字段且类型还原');
  ok(!('token' in r.patch) && !('voice' in r.patch) && !('unknownField' in r.patch), '密钥/掩码/非白名单字段绝不进入 patch');
  eq(r.errorCount, 0, '无字段错误');

  r = M.buildConfigPatch(original, { ...drafts, name: M.MASK, temperature: ' ', autoReply: 'yes', allowGroups: '{bad' });
  ok(r.count === 0, '非法草稿不提交任何字段');
  ok(r.errors.name && r.errors.temperature && r.errors.autoReply && r.errors.allowGroups, '逐字段错误：掩码 / 空数字 / 非布尔 / 非法 JSON');
  ok(r.errorCount === 4, 'errorCount=4');

  r = M.buildConfigPatch(original, { ...drafts, name: '   ', token: 'hack', voice: 'x', unknownField: 'y' });
  ok(r.errors.name && !('token' in r.patch) && !('voice' in r.patch) && !('unknownField' in r.patch) && r.count === 0, '空文本被拦截；草稿里夹带非白名单键被忽略');

  r = M.buildConfigPatch({ maxTokens: 100, allowGroups: ['a'] }, { maxTokens: '200', allowGroups: '["b"]' });
  eq(r.patch, { maxTokens: 200, allowGroups: ['b'] }, '数字/数组字段类型还原');
  eq(M.buildConfigPatch({ enabled: false }, { enabled: true }).patch, { enabled: true }, '布尔翻转');
  eq(M.buildConfigPatch({ name: 'x' }, { name: 'x' }).count, 0, '相同文本不算修改');
  ok(M.buildConfigPatch({ maxTokens: 1 }, { maxTokens: 'Infinity' }).errors.maxTokens, '非有限数字被拦截');
  ok(M.buildConfigPatch({ model: { a: 1 } }, { model: '[]' }).patch.model !== undefined, '对象改数组可提交');
  eq(M.buildConfigPatch(null, {}).count, 0, '空原始值安全');

  eq(M.verifySavedPatch({ name: 'new', temperature: 0.7 }, { name: 'new', temperature: 0.7, token: 'x' }), [], '回读一致');
  eq(M.verifySavedPatch({ name: 'new', temperature: 0.7 }, { name: 'old', temperature: 0.7 }), ['name'], '回读不一致列出字段');
  eq(M.verifySavedPatch({ allowGroups: ['1'] }, { allowGroups: ['1'] }), [], '数组回读一致');
  eq(M.previewValue({ a: 1 }), '{"a":1}', '预览对象');
  ok(M.previewValue('x'.repeat(200), 80).length < 120 && M.previewValue('x'.repeat(200), 80).includes('共 200 字符'), '长文本预览截断并标注长度');
}

console.log('## 内嵌官方 WebUI 视图');
{
  eq(M.pickEmbedApi(undefined), null, '无 window → 无内嵌能力');
  eq(M.pickEmbedApi({ surfcoreDesktop: { snowlumaEmbed: { open() {} } } }), null, '缺少方法的接口视为不可用');
  const full = { open() {}, setBounds() {}, show() {}, hide() {}, reload() {}, openExternal() {}, getState() {}, onState() {} };
  eq(M.pickEmbedApi({ surfcoreDesktop: { snowlumaEmbed: full } }), full, '完整契约被接受');
  ok(M.embedView(null).state === 'idle' && M.embedView(null).tone === 'muted', 'null → idle');
  ok(M.embedView({ ok: true, state: 'ready' }).tone === 'ok', 'ready → ok');
  ok(M.embedView({ ok: true, state: 'loading' }).tone === 'info', 'loading → info');
  const un = M.embedView({ ok: false, state: 'unavailable', code: 'SNOWLUMA_NOT_READY', error: '还没启动', hint: '先启动' });
  ok(un.tone === 'bad' && un.error.code === 'SNOWLUMA_NOT_READY' && un.error.hint === '先启动', 'unavailable → 带 code/error/hint');
  const er = M.embedView({ ok: false, state: 'error', code: 'SNOWLUMA_LOAD_FAILED', error: 'load fail' });
  ok(er.tone === 'bad' && er.error.hint.length > 0, 'error → 有下一步');
  ok(M.embedView({ ok: true, state: 'weird' }).state === 'weird', '未知状态原样保留');
}

console.log('## 原生后端（native）：选项合并与生效分支');
{
  ok(B.isNativeBackendId('native') && !B.isNativeBackendId('llbot') && !B.isNativeBackendId('legacy-snowluma'), 'isNativeBackendId 只认 native');
  eq(B.backendKindOf('native'), 'native', 'backendKindOf(native) → native');
  eq(B.backendKindOf('llbot'), 'compat', 'backendKindOf(llbot) → compat');
  eq(B.backendKindOf(''), '', 'backendKindOf(空) → 空');
  eq(B.formatBackendLabel('native'), '原生 QQ（Native）', 'native 有中文标签');
  ok(B.BACKEND_CATALOG.some((x) => x.id === 'native' && x.available === true), '目录包含 native');

  const unknownList = B.mergeBackendOptions(undefined, { known: false });
  eq(unknownList.map((x) => x.id), ['llbot', 'legacy-snowluma', 'external-onebot'], '支持列表未知时仍只展示旧三项');
  ok(!unknownList.some((x) => x.id === 'native'), '宿主未声明支持时页面不出现 native 选项');

  const oldHost = B.mergeBackendOptions([{ id: 'llbot', available: true }, { id: 'legacy-snowluma', available: true }, { id: 'external-onebot', available: true }], { known: true });
  ok(!oldHost.some((x) => x.id === 'native') && oldHost.every((x) => x.available === true), '旧宿主（无 native）仍可选旧三项，不出现 native');

  const newHost = B.mergeBackendOptions([{ id: 'llbot', available: true }, { id: 'legacy-snowluma', available: true }, { id: 'external-onebot', available: true }, { id: 'native', available: true }], { known: true });
  eq(newHost.map((x) => x.id), ['llbot', 'legacy-snowluma', 'external-onebot', 'native'], '新宿主返回第四项 native');
  ok(newHost.every((x) => x.available === true), '新宿主四项都可用');
  const offNative = B.mergeBackendOptions([{ id: 'native', available: false, note: '原生开关未打开' }], { known: true });
  ok(offNative.find((x) => x.id === 'native').available === false && offNative.find((x) => x.id === 'native').serverNote === '原生开关未打开', '宿主可把 native 标为不可用并带 note');

  const legacy = B.resolveBackendMode({ ok: true, backend: 'legacy-snowluma', runtime: { backendEffective: 'legacy-snowluma' } });
  ok(legacy.legacyActive && !legacy.externalActive && !legacy.nativeActive, 'SnowLuma 仍走 legacy 分支');
  const llbot = B.resolveBackendMode({ ok: true, backend: 'llbot', runtime: { backendEffective: 'llbot' } });
  ok(llbot.externalActive && !llbot.nativeActive && !llbot.legacyActive, 'LLBot 仍走 external 分支');
  const nativeBoth = B.resolveBackendMode({ ok: true, backend: 'native', runtime: { backendEffective: 'native' } });
  ok(nativeBoth.nativeConfigured && nativeBoth.nativeEffective && nativeBoth.nativeActive && !nativeBoth.externalActive && !nativeBoth.legacyActive, 'native 生效 → 仅 native 分支');
  const pending = B.resolveBackendMode({ ok: true, backend: 'native', runtime: { backendEffective: 'llbot' } });
  ok(pending.nativeConfigured && !pending.nativeEffective && pending.nativeActive && pending.restartRequired && !pending.legacyActive, '已保存 native 未重启 → nativeActive + restartRequired');
  const applied = B.resolveBackendMode({ ok: true, backend: 'llbot', runtime: { backendEffective: 'native' } });
  ok(applied.nativeEffective && applied.nativeActive && applied.restartRequired, '运行时已 native → nativeActive（即使配置还写着 llbot）');
  const empty = B.resolveBackendMode({ ok: false });
  ok(empty.known === false && !empty.nativeActive && !empty.externalActive && !empty.legacyActive, 'ok:false 快照不启用任何业务分支');
  const noBackend = B.resolveBackendMode({ ok: true });
  ok(noBackend.known && !noBackend.nativeActive && !noBackend.externalActive && noBackend.legacyActive, '无 backend 字段的旧快照仍走 legacy 保持兼容');
}

console.log('## 原生后端状态规整（不把未知当成可用）');
{
  const empty = B.normalizeNativeStatus(null);
  ok(empty.known === false && empty.available === null && empty.installed === null && empty.platformSupported === null && empty.enabled === null && empty.requirements.length === 0, '空状态 → 全未知（null），不猜可用');

  const ns = B.normalizeNativeStatus({
    ok: true,
    data: {
      available: true, installed: true, platformSupported: true, enabled: true,
      version: { major: 1, minor: 2 }, engine: 'test-driver',
      process: { state: 'running', pid: 4321 },
      requirements: ['已安装 QQ 客户端', { id: 'qq', label: 'QQ 客户端已安装', ok: false, hint: '请先安装 QQ' }, { label: '未验证项' }],
    },
  });
  ok(ns.known && ns.available === true && ns.version === 'major: 1 · minor: 2' && ns.engine === 'test-driver', '状态字段与版本规整');
  eq(ns.processState, 'running', '进程状态');
  eq(ns.pid, '4321', 'PID 规整为字符串');
  eq(ns.requirements.map((r) => [r.label, r.satisfied]), [['已安装 QQ 客户端', null], ['QQ 客户端已安装', false], ['未验证项', null]], '前置条件：字符串→未知 / ok:false→未满足 / 缺字段→未知');
  eq(ns.requirements[1].hint, '请先安装 QQ', '前置条件带 hint');

  const failed = B.normalizeNativeStatus({ ok: false, code: 'QQ_RUNTIME_DISABLED', error: 'QQ 桥接已停用', hint: '启用后重启' });
  ok(failed.known && failed.available === false && failed.error && failed.error.code === 'QQ_RUNTIME_DISABLED' && failed.error.hint === '启用后重启', 'ok:false 状态响应 → error 且 available=false');

  ok(B.formatRuntimeError({ code: 'QQ_RUNTIME_AUTH_FAILED', message: '登录已过期', hint: '重新登录' }) === '[QQ_RUNTIME_AUTH_FAILED] 登录已过期 提示：重新登录', 'formatRuntimeError 拼 code/message/hint');
  eq(B.formatRuntimeError({}), '运行时返回了未说明的错误', '空错误对象给出可读兜底');
  eq(B.formatRuntimeError(null), '', 'null 错误 → 空串');
}

console.log('## 原生后端能力账本规整');
{
  const caps = B.normalizeNativeCapabilities({
    ok: true,
    data: {
      backend: 'native', generation: 3, updatedAt: '2026-12-20T00:00:00Z',
      groups: [{ id: 'messaging', label: '消息', items: [
        { id: 'send_text', label: '发送文本', status: 'supported', availableNow: true, source: 'probe' },
        { id: 'send_image', label: '发送图片', status: 'supported' },
        { id: 'voice', label: '语音', status: 'weird' },
      ] }],
    },
  });
  ok(caps.known && caps.backend === 'native' && caps.generation === '3', '能力账本已知并保留基础字段');
  eq(caps.summary, { supported: 2, unknown: 1, unsupported: 0, total: 3, availableNow: 1 }, '能力计数');
  eq(caps.availability, 'partial', '部分可用 → partial');
  ok(caps.groups[0].items[0].availableNow === true && caps.groups[0].items[1].availableNow === false, 'availableNow 只认显式 true');
  eq(caps.groups[0].items[2].status, 'unknown', '未知 status 归为 unknown');

  const unknownOnly = B.normalizeNativeCapabilities({ ok: true, data: { groups: [{ id: 'g', items: [{ id: 'a', status: 'unknown' }, { id: 'b' }] }] } });
  eq(unknownOnly.availability, 'unknown', '全未知 → unknown');
  const full = B.normalizeNativeCapabilities({ ok: true, data: { groups: [{ id: 'g', items: [{ id: 'a', status: 'supported', availableNow: true }, { id: 'b', status: 'supported', availableNow: true }] }] } });
  eq(full.availability, 'full', '全部 supported + availableNow → full');
  const none = B.normalizeNativeCapabilities({ ok: true, data: { groups: [{ id: 'g', items: [{ id: 'a', status: 'supported' }] }] } });
  eq(none.availability, 'none', '声明支持但当前不可用 → none');
  eq(B.normalizeNativeCapabilities(null).known, false, '未提供能力账本 → known=false');
  ok(B.normalizeNativeCapabilities(null).availability === 'unknown', '未提供能力账本 → unknown');
}

console.log('## 原生后端状态投影：未配置 / 加载 / 未登录 / 离线 / 停用');
{
  const base = { ok: true, backend: 'native', runtime: { backendEffective: 'native' } };
  const loading = B.projectNativeState(null);
  eq(loading.state, 'loading', '无快照 → loading');
  eq(loading.tone, 'muted', 'loading 不使用绿色');
  ok(loading.title && loading.detail && loading.hint && loading.nextAction === null, 'loading 有可读说明且不需要刷新按钮');

  const unconfigured = B.projectNativeState(base);
  eq(unconfigured.state, 'unconfigured', 'native 生效但没有任何原生状态 → unconfigured 空态');
  eq(unconfigured.tone, 'muted', 'unconfigured 不是绿色');
  ok(unconfigured.title.includes('尚未配置') && unconfigured.hint && unconfigured.nextAction && unconfigured.nextAction.kind === 'refresh', '未配置空态有标题/下一步/刷新动作');

  const notSelected = B.projectNativeState({ ok: true, backend: 'llbot', runtime: { backendEffective: 'llbot' } });
  eq(notSelected.state, 'not-selected', '配置了兼容后端 → 原生 not-selected');
  eq(notSelected.nativeActive, false, 'not-selected 不启用 native 分支');
  eq(notSelected.tone, 'muted', 'not-selected 用 muted');

  const notApplied = B.projectNativeState({ ok: true, backend: 'native', runtime: { backendEffective: 'legacy-snowluma' } });
  eq(notApplied.state, 'not-applied', '已保存 native 但运行时仍是 SnowLuma → not-applied');
  eq(notApplied.tone, 'warn', 'not-applied → warn（不按在线）');
  ok(notApplied.restartRequired === true && notApplied.title.includes('尚未生效'), 'not-applied 明说尚未生效');

  const stopped = B.projectNativeState({ ...base, runtime: { ...base.runtime, running: false } });
  eq(stopped.state, 'stopped', 'running:false → stopped');
  eq(stopped.tone, 'muted', 'stopped → muted');

  const loggedOut = B.projectNativeState({ ...base, runtime: { ...base.runtime, running: true, login: { state: 'logged_out' } } });
  eq(loggedOut.state, 'logged-out', 'login logged_out → logged-out');
  eq(loggedOut.tone, 'warn', 'logged-out → warn');
  ok(loggedOut.title.includes('尚未登录 QQ') && loggedOut.hint.length > 0, '未登录给出可读标题与下一步');

  const offline = B.projectNativeState({ ...base, runtime: { ...base.runtime, running: true, connectionState: 'connected', login: { online: false, userId: '10001', nickname: '测试号' } } });
  eq(offline.state, 'offline', 'login offline → offline');
  eq(offline.tone, 'warn', 'offline → warn');
  ok(offline.title === 'QQ 离线' && offline.detail.includes('测试号'), '离线说明带账号且明确离线');
  const offlineLoginCheck = offline.checks.find((c) => c.key === 'login');
  ok(offlineLoginCheck.tone === 'warn' && offlineLoginCheck.value === '已登录 · 离线', '离线时登录检查卡是 warn 而不是 ok');

  const noState = B.projectNativeState({ ok: true, backend: 'native', runtime: { backendEffective: 'native', running: true } });
  eq(noState.state, 'unknown', '仅 running:true 不足以判在线 → unknown');
  eq(noState.tone, 'muted', 'unknown → muted');
  ok(!noState.checks.some((c) => c.tone === 'ok'), '全未知时没有任何绿色检查卡');
}

console.log('## 原生后端状态投影：只有确认在线才是绿色');
{
  const base = { ok: true, backend: 'native', runtime: { backendEffective: 'native' } };
  const onlineSnap = { ...base, runtime: { ...base.runtime, running: true, connectionState: 'connected', login: { online: true, userId: '10001', nickname: '测试号' } } };
  const online = B.projectNativeState(onlineSnap);
  eq(online.state, 'online', 'running:true + 登录在线 + 连接已建立 → online');
  eq(online.tone, 'ok', 'online 是唯一 ok 状态');
  ok(online.title === 'QQ 在线' && online.detail.includes('测试号') && online.nextAction === null, '在线说明带账号且无需刷新动作');
  eq(online.checks.map((c) => [c.key, c.tone]), [['engine', 'muted'], ['login', 'ok'], ['connection', 'ok'], ['capabilities', 'muted']], '四项检查各自独立，引擎/能力未探测不借绿');

  const connOnly = B.projectNativeState({ ...base, runtime: { ...base.runtime, running: true, connected: true } });
  eq(connOnly.state, 'degraded', '只有 connected:true 没有登录态 → degraded（不判在线）');
  eq(connOnly.tone, 'warn', 'degraded → warn');
  ok(!connOnly.checks.some((c) => c.tone === 'ok'), '只有连接已建立时不能借出绿色登录/连接卡');

  const loginOnly = B.projectNativeState({ ...base, runtime: { ...base.runtime, login: { online: true, nickname: '测试号' } } });
  eq(loginOnly.state, 'degraded', '登录在线但缺连接/运行时 → degraded');
  eq(loginOnly.tone, 'warn', '登录在线不足以免绿');
  const loginOnlyChecks = Object.fromEntries(loginOnly.checks.map((c) => [c.key, c.tone]));
  ok(loginOnlyChecks.login === 'ok' && loginOnlyChecks.connection === 'muted' && loginOnlyChecks.engine === 'muted', '登录卡 ok 但连接卡保持 muted');

  const runningMissing = B.projectNativeState({ ...base, runtime: { ...base.runtime, connectionState: 'connected', login: { online: true } } });
  eq(runningMissing.state, 'degraded', '登录+连接但没有 running:true → degraded');
  ok(runningMissing.title.includes('运行时状态未确认'), '缺运行时确认时标题明说未确认');

  const pendingConn = B.projectNativeState({ ...base, runtime: { ...base.runtime, running: true, connectionState: 'connecting', login: { online: true } } });
  eq(pendingConn.state, 'connecting', '连接中 → connecting');
  eq(pendingConn.tone, 'warn', 'connecting → warn');

  const runtimeErr = B.projectNativeState({ ...base, runtime: { ...base.runtime, running: true, connectionState: 'connected', login: { online: true }, error: { code: 'QQ_RUNTIME_RATE_LIMITED', error: '操作过于频繁', hint: '稍后再试' } } });
  eq(runtimeErr.state, 'error', 'runtime.error → error');
  eq(runtimeErr.tone, 'bad', 'error → bad');
  ok(runtimeErr.error && runtimeErr.error.code === 'QQ_RUNTIME_RATE_LIMITED' && runtimeErr.error.hint === '稍后再试' && runtimeErr.error.error.includes('操作过于频繁'), '运行时错误投影为可读错误对象（code/hint 非空）');

  const bareError = B.projectNativeState({ ...base, runtime: { ...base.runtime, running: true, error: { code: 'QQ_RUNTIME_HEALTH_UNKNOWN' } } });
  ok(bareError.error && bareError.error.hint.length > 0 && bareError.error.error.length > 0, '只有错误码时也给出可读文案与下一步');

  const mapped = M.describeError({ code: 'QQ_RUNTIME_LOGIN_REQUIRED', error: '需要登录 QQ' });
  ok(mapped.title === '需要登录 QQ' && mapped.hint.length > 0 && mapped.next.length > 0, 'QQ_RUNTIME_LOGIN_REQUIRED 有中文标题与下一步');
  const notImpl = M.describeError({ code: 'QQ_NATIVE_NOT_IMPLEMENTED', error: '未实现' });
  ok(notImpl.title.includes('尚未实现') && !/SnowLuma/.test(notImpl.next), 'QQ_NATIVE_NOT_IMPLEMENTED 不把安装 SnowLuma 当唯一出路');
  const conflict = M.describeError({ code: 'QQ_CONFIG_CONFLICT', error: 'conflict' });
  ok(conflict.title.includes('冲突') && conflict.next.includes('重新读取'), 'QQ_CONFIG_CONFLICT 提示重新读取');
}

console.log('## 原生后端状态投影：环境/安装/启用/能力');
{
  const base = { ok: true, backend: 'native', runtime: { backendEffective: 'native' }, supportedBackends: [{ id: 'llbot', available: true }, { id: 'native', available: true }] };
  const unsupported = B.projectNativeState(base, { nativeStatus: { platformSupported: false, reason: '当前系统不是 Windows', hint: '请切回兼容后端' } });
  eq(unsupported.state, 'platform-unsupported', 'platformSupported:false → platform-unsupported');
  eq(unsupported.tone, 'bad', 'platform-unsupported → bad');
  ok(unsupported.detail.includes('当前系统不是 Windows') && unsupported.nextAction === null, '平台不支持不提供刷新并显示原因');
  const unsupportedEngine = unsupported.checks.find((c) => c.key === 'engine');
  ok(unsupportedEngine.tone === 'bad' && unsupportedEngine.value === '平台不支持', '平台不支持时引擎检查卡为 bad');

  const notInstalled = B.projectNativeState(base, { nativeStatus: { installed: false, reason: '安装包不含原生引擎' } });
  eq(notInstalled.state, 'not-installed', 'installed:false → not-installed');
  eq(notInstalled.tone, 'bad', 'not-installed → bad');

  const disabled = B.projectNativeState(base, { nativeStatus: { enabled: false, reason: '配置已停用原生后端' } });
  eq(disabled.state, 'disabled', 'enabled:false → disabled');
  eq(disabled.tone, 'warn', 'disabled → warn');

  const unavailable = B.projectNativeState({ ...base, supportedBackends: [{ id: 'llbot', available: true }] });
  eq(unavailable.state, 'unavailable', '宿主支持列表里没有 native → unavailable');
  eq(unavailable.tone, 'bad', 'unavailable → bad');
  ok(unavailable.title.includes('未声明支持原生后端'), 'unavailable 的标题明确未声明支持');

  const unavail = B.projectNativeState(base, { nativeStatus: { available: false, reason: '驱动加载失败' } });
  eq(unavail.state, 'unavailable', 'available:false → unavailable');
  ok(unavail.detail.includes('驱动加载失败'), 'unavailable 显示后端给出的原因');

  const statusError = B.projectNativeState(base, { nativeStatus: { ok: false, code: 'QQ_RUNTIME_BACKEND_START_FAILED', error: '启动失败', hint: '查看日志后重启' } });
  eq(statusError.state, 'unavailable', '状态接口 ok:false → unavailable');
  ok(statusError.error && statusError.error.code === 'QQ_RUNTIME_BACKEND_START_FAILED' && statusError.error.hint === '查看日志后重启', '状态接口错误带 code/hint 投影为错误面板');

  const onlineSnap = { ...base, runtime: { backendEffective: 'native', running: true, connectionState: 'connected', login: { online: true } } };
  const partial = B.projectNativeState(onlineSnap, { capabilities: { groups: [{ id: 'g', items: [{ id: 'a', status: 'supported', availableNow: true }, { id: 'b', status: 'supported' }, { id: 'c', status: 'unsupported' }] }] } });
  eq(partial.state, 'degraded', '在线但能力账本 partial → degraded（不报纯 online）');
  ok(partial.title.includes('部分能力可用'), '部分能力可用标题');
  const partialCapsCheck = partial.checks.find((c) => c.key === 'capabilities');
  ok(partialCapsCheck.tone === 'warn' && partialCapsCheck.value.includes('1/3'), '能力检查卡显示 1/3 的 warn');
  ok(partial.capabilities && partial.capabilities.availability === 'partial', '能力账本随投影返回部分可用');
  eq(partial.availability, 'partial', 'availability 字段同步为 partial');

  const fullCaps = { groups: [{ id: 'g', items: [{ id: 'a', status: 'supported', availableNow: true }] }] };
  eq(B.projectNativeState(onlineSnap, { capabilities: fullCaps }).state, 'online', '全部能力可用 + 在线确认 → online');

  const capsUnknown = B.projectNativeState(onlineSnap, { capabilities: { groups: [{ id: 'g', items: [{ id: 'a' }] }] } });
  eq(capsUnknown.state, 'online', '能力全未知不降级在线结论（只提示未验证）');
  const capCheckUnknown = capsUnknown.checks.find((c) => c.key === 'capabilities');
  ok(capCheckUnknown.tone === 'muted' && capCheckUnknown.value === '尚未验证', '能力未验证时检查卡 muted 不借绿');

  const onlineNoCaps = B.projectNativeState(onlineSnap);
  ok(onlineNoCaps.state === 'online' && !onlineNoCaps.hint.includes('在线') && onlineNoCaps.hint.includes('能力账本尚未探测'), '在线但未探测能力账本 → 只提示未验证');
}

console.log(`\n全部通过（${passed} 项断言）`);
