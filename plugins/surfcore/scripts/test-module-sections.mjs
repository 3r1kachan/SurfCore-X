/**
 * 模块主页面分区（app.sections / ctx.dashboard.register / collectDashboardSections）契约测试。
 *
 * 全程只在系统临时目录里造用户模块与数据：DSH_HOME、SURFCORE_DATA_DIR 都指向 mkdtemp 出来的目录，
 * 不读不写用户真实的 state / config.json。
 *
 * 覆盖：
 *  1) manifest app.sections 规范化（合法项保留、非法项丢弃并告警、缺省/非数组、告警去重），
 *     appModules() 每个模块的 app 都带 sections；
 *  2) 两个临时模块：一个只写 manifest sections，一个运行时 ctx.dashboard.register（成功/无 collect/抛错/超时/重复 id/坏参数/dispose）；
 *     校验聚合形状、排序（moduleOrder → order → title）、运行时覆盖 manifest、失败隔离、日志、超时、停用与自动停用后的清理；
 *  3) 五个内置模块在假 ctx 下的 overview collector 数据（不启动模块、不访问网络/真实状态）。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-module-sections-'));
process.env.DSH_HOME = tmpHome;
process.env.SURFCORE_DATA_DIR = path.join(tmpHome, 'surfcore');
// 只让本脚本的聚合超时短一点（1 秒），免得测试等 3 秒；必须赶在 import registry 之前设置。
process.env.SURFCORE_MODULE_DASHBOARD_TIMEOUT_MS = '1000';
delete process.env.SURFCORE_MODULES_DIR;
for (const key of Object.keys(process.env)) {
  if (/^SURFCORE_MODULE_.*_DISABLED$/.test(key)) delete process.env[key];
}

const { createModuleHost } = await import('../lib/modules/registry.js');
const { STATE_DIR } = await import('../lib/paths.js');
assert.equal(STATE_DIR, process.env.SURFCORE_DATA_DIR, 'STATE_DIR 应跟随测试临时数据目录');

const passed = [];
const failed = [];
async function test(name, fn) {
  try {
    await fn();
    passed.push(name);
    console.log(`  ok   ${name}`);
  } catch (error) {
    failed.push({ name, error });
    console.error(`  FAIL ${name}\n${error?.stack ?? error}`);
  }
}

// ── 临时用户模块 ─────────────────────────────────────────────────────────────
function writeModule(id, manifest, code) {
  const dir = path.join(STATE_DIR, 'modules.user', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  fs.writeFileSync(path.join(dir, 'index.js'), code, 'utf8');
}

writeModule('sec-demo', {
  id: 'sec-demo',
  name: '静态分区模块',
  version: '1.2.3',
  apiVersion: 1,
  kind: 'plugin',
  description: '仅声明 app.sections 的测试模块',
  defaultEnabled: true,
  app: {
    title: '静态分区',
    icon: 'layers',
    order: 10,
    ui: 'form',
    sections: [
      { id: 'overview', title: '概览', order: 10, icon: 'home' },
      { id: 'late', title: '后置', order: 30, icon: 'clock' },
      { id: 'early', title: '前置', order: 5, icon: 'star' },
      { id: 'tie-b', title: 'Bravo', order: 20, icon: 'b' },
      { id: 'tie-a', title: 'Alpha', order: 20, icon: 'a' },
    ],
  },
  config: {},
}, 'export async function setup() {}\nexport async function stop() {}\n');

const DASH_DEMO_CODE = [
  'export async function setup(ctx) {',
  '  const state = (globalThis.__dashDemo = { regs: {}, validation: [], tempDisposed: false });',
  '  const reg = (def) => { const dispose = ctx.dashboard.register(def); state.regs[def.id] = dispose; return dispose; };',
  "  reg({ id: 'good', title: '健康数据', order: 10, icon: 'heart', kind: 'status', collect: async () => ({ kpis: [{ label: '状态', value: '正常' }], text: '采集成功' }) });",
  "  reg({ id: 'overview', title: '运行时概览', order: 20, icon: 'sparkles', kind: 'custom', collect: async () => ({ rows: [{ label: '引擎', value: '演示' }] }) });",
  "  reg({ id: 'nocollect', title: '无采集', order: 30, icon: 'inbox' });",
  "  reg({ id: 'extra', title: '额外分区', order: 35, icon: 'plus', kind: 'status', collect: async () => ({ text: 'extra-ok' }) });",
  "  reg({ id: 'failing', title: '失败分区', order: 40, icon: 'alert', kind: 'status', collect: async () => { throw new Error('boom-collect'); } });",
  "  reg({ id: 'slow', title: '超时分区', order: 50, icon: 'timer', kind: 'status', collect: () => new Promise(() => {}) });",
  "  const disposeTemp = reg({ id: 'temp', title: '临时分区', order: 60 });",
  '  disposeTemp();',
  '  state.tempDisposed = true;',
  '  for (const bad of [',
  "    { id: 'Bad Id', title: '坏 id' },",
  "    { id: 'no-title', title: '   ' },",
  "    { id: 'bad-collect', title: '坏 collect', collect: 'nope' },",
  "    { id: 'good', title: '重复' },",
  '  ]) {',
  '    try {',
  '      ctx.dashboard.register(bad);',
  '      state.validation.push({ ok: true });',
  '    } catch (error) {',
  '      state.validation.push({ code: error?.code, message: String(error?.message ?? ""), hint: String(error?.hint ?? "") });',
  '    }',
  '  }',
  '}',
].join('\n');

writeModule('dash-demo', {
  id: 'dash-demo',
  name: '运行时分区演示',
  version: '2.0.0',
  apiVersion: 1,
  kind: 'plugin',
  description: 'ctx.dashboard.register 的测试模块',
  defaultEnabled: true,
  app: {
    title: '运行时分区',
    icon: 'activity',
    order: 15,
    ui: 'form',
    sections: [{ id: 'overview', title: '清单概览', order: 50, icon: 'list' }],
  },
  config: {},
}, DASH_DEMO_CODE);

const hostLogs = [];
const host = createModuleHost({ log: (message) => hostLogs.push(String(message)) });

const keyOf = (item) => `${item.moduleId}:${item.id}`;
const keysOf = (items) => items.map(keyOf);
const byKeyOf = (items) => new Map(items.map((item) => [keyOf(item), item]));

const SEC_MANIFEST_KEYS = [
  'sec-demo:early', 'sec-demo:overview', 'sec-demo:tie-a', 'sec-demo:tie-b', 'sec-demo:late',
];
const BASE_KEYS = [
  ...SEC_MANIFEST_KEYS,
  'dash-demo:overview',
  'qq-extra:overview', 'voice:overview', 'bili:overview', 'memory:overview', 'minecraft:overview',
];
const RUNNING_KEYS = [
  ...SEC_MANIFEST_KEYS,
  'dash-demo:good', 'dash-demo:overview', 'dash-demo:nocollect', 'dash-demo:extra', 'dash-demo:failing', 'dash-demo:slow',
  'qq-extra:overview', 'voice:overview', 'bili:overview', 'memory:overview', 'minecraft:overview',
];

const BUILTIN_SECTIONS = {
  voice: { order: 40, icon: 'mic', sectionTitle: '语音合成', appTitle: 'QQ 语音' },
  bili: { order: 50, icon: 'tv', sectionTitle: 'B站', appTitle: 'B站' },
  'qq-extra': { order: 20, icon: 'puzzle', sectionTitle: 'QQ 扩展', appTitle: 'QQ 拓展' },
  memory: { order: 70, icon: 'book', sectionTitle: '记忆', appTitle: '记忆' },
  minecraft: { order: 80, icon: 'gamepad', sectionTitle: '电脑操控（Minecraft）', appTitle: 'MC 操控' },
};

try {
  // ── 1) manifest 规范化 / appModules ─────────────────────────────────────────
  await test('manifest app.sections 规范化 + appModules 带 sections', async () => {
    const valid = host.normalizeManifest({
      id: 'normalize-valid',
      name: '规范化测试',
      app: {
        title: '规范化',
        sections: [
          { id: 'overview', title: '  概览  ', order: '5', icon: ' home ' },
          { id: 'high', title: '高位', order: 100, icon: '' },
          { id: 'defaulted', title: '默认' },
        ],
      },
    }, 'normalize-valid', '/tmp/normalize-valid', 'user');
    assert.deepEqual(valid.app.sections, [
      { id: 'overview', title: '概览', order: 5, icon: 'home' },
      { id: 'high', title: '高位', order: 100, icon: '' },
      { id: 'defaulted', title: '默认', order: 100, icon: '' },
    ]);
    assert.deepEqual(valid.appWarnings, []);

    const badRaw = {
      id: 'bad-sections',
      name: '坏分区测试',
      app: {
        sections: [
          null,
          { id: 'Bad Id', title: '坏 id' },
          { id: 'no-title' },
          { id: 'overview', title: '第一' },
          { id: 'overview', title: '重复' },
          { id: 'nonnum', title: '非数字', order: 'abc' },
          { id: 'trimmed', title: `  ${'T'.repeat(80)}`, icon: 'i'.repeat(80), order: null },
          'not-an-object',
        ],
      },
    };
    const bad = host.normalizeManifest(badRaw, 'bad-sections', '/tmp/bad-sections', 'user');
    assert.deepEqual(bad.app.sections.map((s) => s.id), ['overview', 'nonnum', 'trimmed']);
    assert.equal(bad.app.sections[1].order, 100, '非数字 order 应回落默认值 100');
    assert.equal(bad.app.sections[2].title.length, 60, 'title 应截断到 60');
    assert.equal(bad.app.sections[2].icon.length, 40, 'icon 应截断到 40');
    assert.equal(bad.appWarnings.length, 6, `应产生 6 条告警，实际：${JSON.stringify(bad.appWarnings)}`);
    const warningText = bad.appWarnings.join('\n');
    for (const needle of ['app.sections[0]', 'id 不合法', '缺少 title', 'id 重复', 'order 不是数字', '应为对象']) {
      assert.ok(warningText.includes(needle), `告警缺少「${needle}」：${warningText}`);
    }

    const nonArray = host.normalizeManifest({
      id: 'nonarray-sections', name: '非数组', app: { sections: { id: 'x' } },
    }, 'nonarray-sections', '/tmp/nonarray-sections', 'user');
    assert.deepEqual(nonArray.app.sections, []);
    assert.equal(nonArray.appWarnings.length, 1);
    assert.ok(nonArray.appWarnings[0].includes('应为数组'));

    const absent = host.normalizeManifest({
      id: 'absent-sections', name: '缺省', app: { title: '没有 sections' },
    }, 'absent-sections', '/tmp/absent-sections', 'user');
    assert.deepEqual(absent.app.sections, []);
    assert.equal(absent.appWarnings.length, 0);

    const countBadLogs = () => hostLogs.filter((line) => line.includes('[mod:bad-sections]') && line.includes('manifest.app 告警')).length;
    assert.equal(countBadLogs(), 1, '非法 sections 应记一条模块日志告警');
    host.normalizeManifest(badRaw, 'bad-sections', '/tmp/bad-sections', 'user');
    assert.equal(countBadLogs(), 1, '同一份告警重复规范化不应重复刷日志');
    assert.ok(hostLogs.some((line) => line.includes('[mod:nonarray-sections]') && line.includes('app.sections 应为数组')));

    const apps = host.appModules();
    const byId = new Map(apps.map((m) => [m.id, m]));
    for (const id of [...Object.keys(BUILTIN_SECTIONS), 'sec-demo', 'dash-demo']) {
      assert.ok(byId.has(id), `appModules 缺少模块 ${id}`);
    }
    for (const [id, expected] of Object.entries(BUILTIN_SECTIONS)) {
      const app = byId.get(id).app;
      assert.deepEqual(app.sections, [{
        id: 'overview', title: expected.sectionTitle, order: expected.order, icon: expected.icon,
      }], `${id} manifest sections`);
      assert.equal(app.order, expected.order, `${id} app.order`);
      assert.equal(app.title, expected.appTitle, `${id} app.title`);
    }
    assert.equal(byId.get('minecraft').enabled, false, 'minecraft 默认停用');
    for (const id of ['voice', 'bili', 'qq-extra', 'memory']) {
      assert.equal(byId.get(id).enabled, true, `${id} 默认启用`);
    }

    const sec = byId.get('sec-demo');
    assert.equal(sec.app.sections.length, 5);
    const secMap = new Map(sec.app.sections.map((s) => [s.id, s]));
    assert.deepEqual(secMap.get('overview'), { id: 'overview', title: '概览', order: 10, icon: 'home' });
    assert.deepEqual(secMap.get('early'), { id: 'early', title: '前置', order: 5, icon: 'star' });
    assert.deepEqual(secMap.get('late'), { id: 'late', title: '后置', order: 30, icon: 'clock' });
    for (const app of apps) {
      assert.ok(Array.isArray(app.app.sections), `${app.id} app.sections 应为数组`);
    }
    assert.equal(byId.get('dash-demo').app.sections[0].title, '清单概览');
  });

  // ── 2) 聚合全链路 ───────────────────────────────────────────────────────────
  await test('collectDashboardSections：manifest + 运行时分区、排序、覆盖、失败隔离、超时、停用清理', async () => {
    // 2.1 启动前：只有 manifest 分区，全部 kind=status，并带 enabled/running/version/description
    const baseline = await host.collectDashboardSections();
    assert.deepEqual(keysOf(baseline), BASE_KEYS, '启动前聚合顺序/集合');
    for (const item of baseline) {
      for (const field of ['moduleId', 'moduleName', 'moduleTitle', 'moduleIcon', 'id', 'title', 'icon', 'kind']) {
        assert.equal(typeof item[field], 'string', `${keyOf(item)} 的 ${field} 应为字符串`);
      }
      assert.equal(typeof item.moduleOrder, 'number', `${keyOf(item)} moduleOrder`);
      assert.equal(typeof item.order, 'number', `${keyOf(item)} order`);
      assert.ok(item.kind.length > 0);
      assert.equal(item.kind, 'status', `${keyOf(item)} 启动前都应为 status`);
      assert.deepEqual(Object.keys(item.data).sort(), ['description', 'enabled', 'running', 'version'], `${keyOf(item)} data 字段`);
      assert.equal(item.error, undefined, `${keyOf(item)} 不应有 error`);
    }
    const baseByKey = byKeyOf(baseline);
    assert.deepEqual(baseByKey.get('sec-demo:early').data, {
      enabled: true, running: false, version: '1.2.3', description: '仅声明 app.sections 的测试模块',
    });
    assert.deepEqual(baseByKey.get('dash-demo:overview').data, {
      enabled: true, running: false, version: '2.0.0', description: 'ctx.dashboard.register 的测试模块',
    });
    const secEarly = baseByKey.get('sec-demo:early');
    assert.equal(secEarly.moduleName, '静态分区模块');
    assert.equal(secEarly.moduleTitle, '静态分区');
    assert.equal(secEarly.moduleIcon, 'layers');
    assert.equal(secEarly.moduleOrder, 10);
    const dashBase = baseByKey.get('dash-demo:overview');
    assert.equal(dashBase.moduleTitle, '运行时分区');
    assert.equal(dashBase.moduleIcon, 'activity');
    assert.equal(dashBase.moduleOrder, 15);
    assert.equal(dashBase.title, '清单概览');
    assert.equal(dashBase.order, 50);
    assert.equal(dashBase.icon, 'list');
    assert.equal(baseByKey.get('minecraft:overview').data.enabled, false, '停用模块也要出现，data.enabled=false');
    assert.equal(baseByKey.get('minecraft:overview').data.running, false);
    for (const id of ['voice', 'bili', 'qq-extra', 'memory']) {
      assert.equal(baseByKey.get(`${id}:overview`).data.enabled, true, `${id} 运行前 enabled=true`);
    }

    // 2.2 启动两个临时模块
    const startedSec = await host.start('sec-demo');
    assert.equal(startedSec.ok, true, `启动 sec-demo 失败：${JSON.stringify(startedSec)}`);
    const startedDash = await host.start('dash-demo');
    assert.equal(startedDash.ok, true, `启动 dash-demo 失败：${JSON.stringify(startedDash)}`);
    assert.equal(host.isRunning('sec-demo'), true);
    assert.equal(host.isRunning('dash-demo'), true);

    const dashRecord = host.records.get('dash-demo');
    assert.equal(dashRecord.dashboardSections.size, 6, '运行时应有 6 个分区（temp 已 dispose）');
    assert.equal(dashRecord.dashboardSections.has('temp'), false, 'register 返回的 dispose 应移除分区');
    assert.equal(globalThis.__dashDemo.tempDisposed, true);

    const validation = globalThis.__dashDemo.validation;
    assert.equal(validation.length, 4);
    assert.ok(validation.every((entry) => !entry.ok), '非法 register 都应抛错');
    assert.deepEqual(validation.map((entry) => entry.code), Array(4).fill('module.dashboard-section'));
    assert.ok(validation.every((entry) => entry.message.length > 0 && entry.hint.length > 0), '错误应含 message + hint');
    for (const needle of ['id 不合法', '缺少 title', 'collect 必须是函数', '已被本模块注册']) {
      assert.ok(validation.some((entry) => entry.message.includes(needle)), `校验错误缺少「${needle}」`);
    }

    // 2.3 运行后聚合
    const startedAt = Date.now();
    const items = await host.collectDashboardSections();
    const elapsed = Date.now() - startedAt;
    assert.deepEqual(keysOf(items), RUNNING_KEYS, '运行后聚合顺序/集合（运行时分区与 manifest 合并 + 覆盖）');
    assert.ok(elapsed >= 900, `超时保护应等满约 1000ms，实际 ${elapsed}ms`);
    assert.ok(elapsed < 4500, `聚合耗时异常：${elapsed}ms`);

    const byKey = byKeyOf(items);
    const base = {
      moduleId: 'dash-demo',
      moduleName: '运行时分区演示',
      moduleTitle: '运行时分区',
      moduleIcon: 'activity',
      moduleOrder: 15,
    };
    assert.deepEqual(byKey.get('dash-demo:good'), {
      ...base,
      id: 'good', title: '健康数据', order: 10, icon: 'heart', kind: 'status',
      data: { kpis: [{ label: '状态', value: '正常' }], text: '采集成功' },
    });
    assert.deepEqual(byKey.get('dash-demo:overview'), {
      ...base,
      id: 'overview', title: '运行时概览', order: 20, icon: 'sparkles', kind: 'custom',
      data: { rows: [{ label: '引擎', value: '演示' }] },
    }, '运行时同 id 分区应覆盖 manifest 的 overview');
    assert.deepEqual(byKey.get('dash-demo:nocollect'), {
      ...base,
      id: 'nocollect', title: '无采集', order: 30, icon: 'inbox', kind: 'custom', data: {},
    }, '无 collect / 无 kind 的注册项：data={}、kind=custom');
    assert.deepEqual(byKey.get('dash-demo:extra'), {
      ...base,
      id: 'extra', title: '额外分区', order: 35, icon: 'plus', kind: 'status', data: { text: 'extra-ok' },
    }, '不同 id 的注册分区应与 manifest 分区合并');
    assert.deepEqual(byKey.get('dash-demo:failing'), {
      ...base,
      id: 'failing', title: '失败分区', order: 40, icon: 'alert', kind: 'status',
      error: {
        code: 'dashboard.section.failed',
        error: 'boom-collect',
        hint: '打开模块日志查看；或在设置页停用该模块',
      },
    }, 'collect 抛错：该分区应带结构化 error，且不拖垮其它分区');
    const slow = byKey.get('dash-demo:slow');
    assert.deepEqual(Object.keys(slow).sort(), [
      'error', 'icon', 'id', 'kind', 'moduleIcon', 'moduleId', 'moduleName', 'moduleOrder', 'moduleTitle', 'order', 'title',
    ], '超时项只应有结构化 error，不应有 data');
    assert.equal(slow.error.code, 'dashboard.section.failed');
    assert.equal(slow.error.hint, '打开模块日志查看；或在设置页停用该模块');
    assert.ok(slow.error.error.includes('dashboard section slow') && slow.error.error.includes('超时'), `超时错误文案：${slow.error.error}`);
    assert.equal(byKey.get('sec-demo:overview').data.enabled, true);
    assert.equal(byKey.get('sec-demo:overview').data.running, true);
    assert.equal(byKey.get('sec-demo:overview').kind, 'status');
    for (const id of ['qq-extra', 'voice', 'bili', 'memory', 'minecraft']) {
      assert.equal(byKey.get(`${id}:overview`).title, BUILTIN_SECTIONS[id].sectionTitle, `${id} 内置分区标题`);
      assert.equal(byKey.get(`${id}:overview`).icon, BUILTIN_SECTIONS[id].icon, `${id} 内置分区图标`);
    }

    const logText = dashRecord.logs.join('\n');
    assert.ok(logText.includes('主页面分区 failing 采集失败：boom-collect'), 'collect 抛错应写进模块日志');
    assert.ok(logText.includes('主页面分区 slow 采集失败：dashboard section slow 超时'), 'collect 超时应写进模块日志');

    // 2.4 手动调用 dispose 只移除自己
    globalThis.__dashDemo.regs.good();
    assert.equal(dashRecord.dashboardSections.has('good'), false);
    const afterDispose = await host.collectDashboardSections();
    assert.ok(!keysOf(afterDispose).includes('dash-demo:good'), 'dispose 后不再出现 good');
    assert.ok(keysOf(afterDispose).includes('dash-demo:overview'), 'dispose 只应移除 good');
    assert.ok(keysOf(afterDispose).includes('dash-demo:slow'));

    // 2.5 停用（stop）→ 运行时注册全部清掉，manifest sections 仍以 data.enabled=false 出现
    const disabled = await host.setEnabled('dash-demo', false);
    assert.equal(disabled.ok, true, JSON.stringify(disabled));
    assert.equal(host.isRunning('dash-demo'), false);
    assert.equal(host.isEnabled('dash-demo'), false);
    assert.equal(dashRecord.dashboardSections.size, 0, 'stop 后运行时分区应清空');
    assert.equal(dashRecord.disposers.length, 0, 'stop 后 disposers 应清空');
    const afterDisable = await host.collectDashboardSections();
    assert.deepEqual(keysOf(afterDisable), BASE_KEYS, '停用后应只剩各模块 manifest 分区');
    const dashAfter = afterDisable.find((item) => keyOf(item) === 'dash-demo:overview');
    assert.deepEqual(dashAfter, {
      ...base,
      id: 'overview', title: '清单概览', order: 50, icon: 'list', kind: 'status',
      data: { enabled: false, running: false, version: '2.0.0', description: 'ctx.dashboard.register 的测试模块' },
    }, '停用后回落到 manifest 分区，data.enabled=false');
    assert.equal(afterDisable.some((item) => item.moduleId === 'dash-demo' && item.kind !== 'status'), false);
    assert.deepEqual(afterDisable.find((item) => keyOf(item) === 'sec-demo:overview').data, {
      enabled: true, running: true, version: '1.2.3', description: '仅声明 app.sections 的测试模块',
    }, '停用 dash-demo 不应影响其它模块');
    const dashApp = host.appModules().find((m) => m.id === 'dash-demo');
    assert.equal(dashApp.enabled, false);
    assert.equal(dashApp.running, false);
    assert.equal(dashApp.app.sections.length, 1, '停用后 app.sections 声明仍在');

    // 2.6 重新启用 → 重新注册；再模拟连续失败自动停用 → 清理并写 autoDisabled
    const reEnabled = await host.setEnabled('dash-demo', true);
    assert.equal(reEnabled.ok, true, JSON.stringify(reEnabled));
    assert.equal(host.isRunning('dash-demo'), true);
    assert.equal(dashRecord.dashboardSections.size, 6, '重新启用应重新注册 6 个分区');
    assert.equal(dashRecord.dashboardSections.has('slow'), true);
    const autoStopped = await host.stop('dash-demo', { reason: 'auto', disable: true });
    assert.equal(autoStopped.ok, true);
    assert.equal(autoStopped.reason, 'auto');
    assert.equal(host.isRunning('dash-demo'), false);
    assert.equal(dashRecord.dashboardSections.size, 0, '自动停用后运行时分区应清空');
    assert.equal(dashRecord.disposers.length, 0, '自动停用后 disposers 应清空');
    const autoState = host.stateOf('dash-demo');
    assert.ok(String(autoState.autoDisabled?.reason ?? '').includes('连续失败自动停用'), '自动停用应写入 autoDisabled 原因');
    const afterAuto = await host.collectDashboardSections();
    assert.deepEqual(keysOf(afterAuto), BASE_KEYS);
    assert.equal(afterAuto.find((item) => keyOf(item) === 'dash-demo:overview').data.enabled, false);
    assert.equal(afterAuto.some((item) => item.kind !== 'status'), false, '自动停用后不应再执行任何运行时 collect');
  });

  // ── 3) 内置模块 collector（假 ctx，全程临时目录） ─────────────────────────────
  await test('内置模块 overview collector 返回结构化数据（假 ctx，无网络/真实状态）', async () => {
    function fakeContext({ config = {}, stateDir = '', dataDir = '', biliStatus = null, shared = {} } = {}) {
      const registrations = new Map();
      const ctx = {
        apiPrefix: '/dsh-surfcore/api',
        shared: { dshUrl: 'http://127.0.0.1:1', ...shared },
        config: { get: () => config },
        core: {
          bili: { status: biliStatus ?? (async () => ({ available: false })) },
          qq: { config: () => ({ config: { ownerQQ: '' } }) },
        },
        manifest: { tools: [] },
        paths: { stateDir: stateDir || path.join(tmpHome, 'fake-state-empty') },
        dataDir: dataDir || path.join(tmpHome, 'fake-data-empty'),
        routeTop() {},
        route() {},
        on() {},
        every() { return () => {}; },
        emit() {},
        registerTool() { return () => {}; },
        log() {},
        dashboard: {
          register(def) {
            registrations.set(def.id, def);
            return () => {
              if (registrations.get(def.id) === def) registrations.delete(def.id);
            };
          },
        },
      };
      return { ctx, registrations };
    }

    const [voiceModule, biliModule, qqExtraModule, memoryModule, minecraftModule] = await Promise.all([
      import('../modules/builtin/voice/index.js'),
      import('../modules/builtin/bili/index.js'),
      import('../modules/builtin/qq-extra/index.js'),
      import('../modules/builtin/memory/index.js'),
      import('../modules/builtin/minecraft/index.js'),
    ]);

    // voice：只探测本机回环端口 9/10（测试不要求在线，只要求布尔值 + 配置回声）
    const v = fakeContext({ config: { engine: 'edge', edgePort: 9, breezePort: 10 } });
    await voiceModule.setup(v.ctx);
    assert.deepEqual([...v.registrations.keys()], ['overview']);
    const voiceDef = v.registrations.get('overview');
    assert.deepEqual(
      { id: voiceDef.id, title: voiceDef.title, order: voiceDef.order, icon: voiceDef.icon, kind: voiceDef.kind },
      { id: 'overview', title: '语音合成', order: 40, icon: 'mic', kind: 'status' },
    );
    const voiceData = await voiceDef.collect();
    assert.deepEqual(Object.keys(voiceData).sort(), ['breezeAlive', 'breezePort', 'edgeAlive', 'edgePort', 'enabled', 'engine']);
    assert.equal(voiceData.enabled, true);
    assert.equal(voiceData.engine, 'edge');
    assert.equal(voiceData.edgePort, 9);
    assert.equal(voiceData.breezePort, 10);
    assert.equal(typeof voiceData.edgeAlive, 'boolean');
    assert.equal(typeof voiceData.breezeAlive, 'boolean');

    // bili：成功读 core.bili.status → bridgeState=ready
    const b = fakeContext({
      config: { defaultPartition: '动画', dailyShare: true, dailyShareTime: '08:30', maxPerDay: 3, searchLimit: 12 },
      shared: { config: {} },
      biliStatus: async () => ({ enabled: true, available: true, blocked: false, generatedAt: '2026-12-19T12:00:00.000Z' }),
    });
    await biliModule.setup(b.ctx);
    const biliDef = b.registrations.get('overview');
    assert.equal(biliDef.title, 'B站');
    assert.equal(biliDef.icon, 'tv');
    assert.equal(biliDef.order, 50);
    assert.deepEqual(await biliDef.collect(), {
      enabled: true,
      running: true,
      defaultPartition: '动画',
      dailyShare: true,
      dailyShareTime: '08:30',
      maxPerDay: 3,
      searchLimit: 12,
      bridgeState: 'ready',
      bridgeAvailable: true,
      bridgeBlocked: false,
      bridgeAt: '2026-12-19T12:00:00.000Z',
    });
    // bili：core.bili.status 抛错 → 捕获为 bridgeError，配置摘要仍返回
    const b2 = fakeContext({ config: {}, biliStatus: async () => { throw new Error('bridge down'); } });
    await biliModule.setup(b2.ctx);
    const biliDown = await b2.registrations.get('overview').collect();
    assert.equal(biliDown.bridgeState, 'unavailable');
    assert.equal(biliDown.bridgeAvailable, false);
    assert.equal(biliDown.bridgeBlocked, false);
    assert.equal(biliDown.bridgeError, 'bridge down');
    assert.equal(biliDown.defaultPartition, '自动');
    assert.equal(biliDown.dailyShare, false);
    assert.equal(biliDown.maxPerDay, null);

    // qq-extra：只读 status 快照，setup 里的 ctx.every 在假 ctx 中不调度，不触发巡检/网络
    const qState = path.join(tmpHome, 'fake-qq-extra-state');
    fs.mkdirSync(qState, { recursive: true });
    const q = fakeContext({
      config: { autoPostDynamic: false, allowGroupAdmin: true, reviewJoinRequests: false, dailyPostLimit: 3, extra: 'x' },
      stateDir: qState,
    });
    await qqExtraModule.setup(q.ctx);
    const qDef = q.registrations.get('overview');
    assert.equal(qDef.title, 'QQ 扩展');
    assert.equal(qDef.icon, 'puzzle');
    assert.equal(qDef.order, 20);
    assert.deepEqual(await qDef.collect(), {
      enabled: true,
      running: true,
      configKeys: 5,
      switches: { autoPostDynamic: false, allowGroupAdmin: true, reviewJoinRequests: false },
      posts: { usedToday: 0, dailyPostLimit: 3, remainingToday: 3, lastPostAt: null },
      joinReview: { adminGroups: 0, pending: 0, lastCheckAt: null, lastError: null },
    });

    // memory：只统计临时 stateDir/memory 与临时 dataDir 下的文件数/字节数
    const mState = path.join(tmpHome, 'fake-memory-state');
    fs.mkdirSync(path.join(mState, 'memory', 'nested'), { recursive: true });
    fs.writeFileSync(path.join(mState, 'memory', 'a.md'), 'abc', 'utf8');
    fs.writeFileSync(path.join(mState, 'memory', 'nested', 'b.md'), 'hello', 'utf8');
    fs.writeFileSync(path.join(mState, 'outside.txt'), 'ignored', 'utf8');
    const mDataDir = path.join(tmpHome, 'fake-memory-data');
    fs.mkdirSync(path.join(mDataDir, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(mDataDir, 'sub', 'c.md'), '1234567', 'utf8');
    const m = fakeContext({
      config: { engine: 'hybrid', scope: 'dept', keepDays: 14 },
      stateDir: mState,
      dataDir: mDataDir,
    });
    await memoryModule.setup(m.ctx);
    const mDef = m.registrations.get('overview');
    assert.equal(mDef.title, '记忆');
    assert.equal(mDef.icon, 'book');
    assert.equal(mDef.order, 70);
    const mData = await mDef.collect();
    assert.deepEqual(
      { enabled: mData.enabled, running: mData.running, files: mData.files, bytes: mData.bytes },
      { enabled: true, running: true, files: 3, bytes: 15 },
    );
    assert.deepEqual(mData.stateDir, { files: 2, bytes: 8, missing: false });
    assert.deepEqual(mData.dataDir, { files: 1, bytes: 7, missing: false });
    assert.equal(mData.engine, 'hybrid');
    assert.equal(mData.scope, 'dept');
    assert.equal(mData.keepDays, 14);
    assert.ok(Number.isFinite(Date.parse(mData.updatedAt)), `updatedAt 应为 ISO 时间：${mData.updatedAt}`);

    // minecraft：只返回配置/启停摘要，不做连接探测
    const mc = fakeContext({
      config: {
        host: '127.0.0.1', port: 25565, username: 'Bot', version: '1.20.4',
        autoConnect: true, allowAttack: false, safeRadius: 4,
      },
    });
    await minecraftModule.setup(mc.ctx);
    const mcDef = mc.registrations.get('overview');
    assert.equal(mcDef.title, '电脑操控（Minecraft）');
    assert.equal(mcDef.icon, 'gamepad');
    assert.equal(mcDef.order, 80);
    assert.deepEqual(await mcDef.collect(), {
      enabled: true,
      running: true,
      host: '127.0.0.1',
      port: 25565,
      username: 'Bot',
      version: '1.20.4',
      target: '127.0.0.1:25565',
      autoConnect: true,
      allowAttack: false,
      safeRadius: 4,
    });
  });
} finally {
  try { await host.stopAll(); } catch {}
  try { fs.rmSync(tmpHome, { recursive: true, force: true }); } catch {}
}

console.log(`\n模块主页面分区测试：通过 ${passed.length} 组，失败 ${failed.length} 组（临时目录已清理：${tmpHome}）`);
if (failed.length) {
  for (const item of failed) console.error(`失败：${item.name}`);
  process.exit(1);
}
