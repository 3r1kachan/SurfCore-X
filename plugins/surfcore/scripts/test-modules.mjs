// 模块系统自检：schema / 发现 / 开关 / 依赖 / 配置校验 / 工具白名单快照
// 跑法：node plugins/surfcore/scripts/test-modules.mjs
// 设计原则：全程离线、只动 DSH_HOME 下的临时 state，不碰用户真实配置。

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-modules-test-'));
process.env.DSH_HOME = TMP_HOME;
// 超时/熔断要能被测试，把窗口压到毫秒级（生产默认 20s）
process.env.SURFCORE_MODULE_ROUTE_TIMEOUT_MS = '300';
// 确保没有环境变量干扰（这些会让 isEnabled 走别的分支）
for (const key of Object.keys(process.env)) {
  if (/^SURFCORE_MODULE_.*_DISABLED$/.test(key)) delete process.env[key];
}
if (process.env.SURFCORE_MODULES_DIR) delete process.env.SURFCORE_MODULES_DIR;

// DSH_HOME 必须在 import 之前生效 → 一律动态 import
const { STATE_DIR } = await import('../lib/paths.js');
const schema = await import('../lib/modules/schema.js');
const { createModuleHost, ModuleError, PERMISSIONS } = await import('../lib/modules/registry.js');

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
  } catch (error) {
    failures.push({ name, error });
  }
}

// ── 1. schema ────────────────────────────────────────────────────────────
await test('schema：合法字段被归一化，非法 enum 告警并丢弃', () => {
  const { fields, warnings } = schema.normalizeSchema({
    good: { type: 'string', label: '好的', default: 'x' },
    bad: { type: 'enum', label: '坏的' },
    weird: { type: 'nope' },
    hidden: 'not-an-object',
  });
  assert.deepEqual(Object.keys(fields).sort(), ['good', 'weird'], '未知类型应降级成 string 并保留，enum 缺 options 应丢弃');
  assert.ok(warnings.length >= 3, `应至少 3 条告警，实际 ${warnings.length}`);
  assert.equal(fields.bad, undefined, '缺 options 的 enum 应被丢弃');
  assert.equal(fields.good.default, 'x');
});

await test('schema：各类型校验通过/拒绝并带 code+hint', () => {
  const { fields } = schema.normalizeSchema({
    n: { type: 'integer', label: '整数', default: 5, min: 1, max: 10 },
    e: { type: 'enum', label: '枚举', options: [{ value: 'a', label: 'A' }], default: 'a' },
    b: { type: 'boolean', label: '布尔', default: false },
    p: { type: 'port', label: '端口', default: 8080 },
    t: { type: 'duration', label: '时长', default: 60000 },
  });
  assert.equal(schema.validateValue(fields.n, '7').ok, true);
  const tooBig = schema.validateValue(fields.n, 999);
  assert.equal(tooBig.ok, false);
  assert.equal(typeof tooBig.hint, 'string');
  assert.ok(tooBig.hint.length > 0);
  assert.equal(schema.validateValue(fields.e, 'zzz').ok, false);
  assert.equal(schema.validateValue(fields.b, 'true').ok, true);
  assert.equal(schema.validateValue(fields.p, 70000).ok, false);
  assert.equal(schema.validateValue(fields.t, 0).ok, false);
  assert.equal(schema.validateValue(fields.t, 1500).ok, true);
});

await test('schema：secret 输出掩码、回填时保留旧值', async () => {
  const { MASK } = await import('../lib/store.js');
  const { fields } = schema.normalizeSchema({
    token: { type: 'secret', label: '令牌', default: '' },
    name: { type: 'string', label: '名字', default: '' },
  });
  const masked = schema.maskSecrets(fields, { token: 'real-token', name: 'q' });
  assert.equal(masked.token, MASK);
  assert.notEqual(masked.token, 'real-token');
  const restored = schema.restoreSecrets(fields, { token: masked.token, name: 'q2' }, { token: 'real-token', name: 'q' });
  assert.equal(restored.token, 'real-token');
  assert.equal(restored.name, 'q2');
});

await test('schema：整体校验失败返回 config.invalid 且给首条原因', () => {
  const { fields } = schema.normalizeSchema({
    a: { type: 'integer', label: 'A', default: 1, min: 1, max: 3 },
    b: { type: 'string', label: 'B', required: true, default: '' },
  });
  const bad = schema.validateConfig(fields, { a: 99, b: '' });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'config.invalid');
  assert.ok(bad.error && bad.hint);
  const good = schema.validateConfig(fields, { a: 2, b: 'ok' });
  assert.equal(good.ok, true);
  assert.equal(good.value.a, 2);
});

// ── 2. 发现与开关 ────────────────────────────────────────────────────────
const logs = [];
const host = createModuleHost({
  pluginVersion: '0.7.23',
  log: (...args) => logs.push(args.join(' ')),
  core: {},
  getConfig: () => ({}),
});

await test('发现内置模块：至少 voice/bili/memory/minecraft/qq-extra', () => {
  assert.ok(fs.existsSync(STATE_DIR), 'STATE_DIR 应被创建');
  const ids = host.describe().modules.map((m) => m.id);
  for (const id of ['voice', 'bili', 'memory', 'minecraft', 'qq-extra']) {
    assert.ok(ids.includes(id), `缺少内置模块 ${id}，实际：${ids.join(',')}`);
  }
});

await test('默认开关：voice 开、minecraft 关；未声明则关', () => {
  assert.equal(host.isEnabled('voice'), true);
  assert.equal(host.isEnabled('minecraft'), false);
  assert.equal(host.isEnabled('no-such-module'), false);
});

await test('配置：读取默认值 → 保存合法值 → 保存非法值被拒且不改盘', () => {
  const before = host.configOf('voice');
  assert.equal(typeof before.maxChars, 'number');
  host.setConfig('voice', { maxChars: 200, engine: 'breeze' });
  assert.equal(host.configOf('voice').maxChars, 200);
  assert.equal(host.configOf('voice').engine, 'breeze');

  let threw = null;
  try { host.setConfig('voice', { maxChars: 99999 }); } catch (error) { threw = error; }
  assert.ok(threw instanceof ModuleError, '非法配置应抛 ModuleError');
  assert.equal(threw.code, 'config.invalid');
  assert.ok(threw.hint && threw.hint.length > 0);
  assert.equal(host.configOf('voice').maxChars, 200, '失败后配置不应被改');
});

await test('工具白名单快照：停用的 minecraft 前缀进 denied', () => {
  const snap = host.toolsSnapshot();
  assert.ok(Array.isArray(snap.prefixes) && snap.prefixes.includes('mcp__snowluma__'));
  assert.ok(Array.isArray(snap.denied), 'toolsSnapshot 必须有 denied');
  assert.ok(snap.denied.includes('mcp__minecraft__'), `denied 应含 minecraft，实际：${JSON.stringify(snap.denied)}`);
  assert.ok(!snap.denied.includes('mcp__snowluma__qq_send_voice'), '启用中的 voice 工具不该被拒');
});

await test('工具白名单落盘：tools.json 可被 qq-tool-restrict 读到', () => {
  host.writeToolsSnapshot();
  const file = path.join(STATE_DIR, 'modules', 'tools.json');
  assert.ok(fs.existsSync(file), 'tools.json 未写出');
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(Array.isArray(json.denied));
  assert.equal(typeof json.version, 'number');
});

await test('启停：停 voice 后 denied 增加，重新启用后恢复', () => {
  host.setEnabled('voice', false);
  assert.equal(host.isEnabled('voice'), false);
  const snap = host.toolsSnapshot();
  assert.ok(snap.denied.includes('mcp__snowluma__qq_send_voice'));
  host.setEnabled('voice', true);
  assert.ok(!host.toolsSnapshot().denied.includes('mcp__snowluma__qq_send_voice'));
});

await test('依赖：用户模块声明不存在的依赖 → 启用报 blocker 并拒绝', async () => {
  const userDir = path.join(STATE_DIR, 'modules.user', 'dep-demo');
  fs.mkdirSync(userDir, { recursive: true });
  fs.writeFileSync(path.join(userDir, 'manifest.json'), JSON.stringify({
    id: 'dep-demo', name: '依赖演示', apiVersion: 1, deps: ['missing-module'], defaultEnabled: false,
  }), 'utf8');
  fs.writeFileSync(path.join(userDir, 'index.js'), 'export async function setup() {}\n', 'utf8');

  const fresh = createModuleHost({ pluginVersion: '0.7.23', getConfig: () => ({}) });
  const blockers = fresh.blockers('dep-demo');
  assert.ok(blockers.some((b) => b.code === 'module.missing-dep'), `应报 missing-dep：${JSON.stringify(blockers)}`);
  let threw = null;
  try { await fresh.setEnabled('dep-demo', true); } catch (error) { threw = error; }
  assert.ok(threw instanceof ModuleError, `应抛 ModuleError，实际：${threw}`);
  assert.equal(threw.code, 'module.missing-dep');
});

await test('依赖：被依赖方禁用时拒绝停用', async () => {
  const base = path.join(STATE_DIR, 'modules.user');
  for (const [id, deps] of [['base-mod', []], ['needs-base', ['base-mod']]]) {
    const dir = path.join(base, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ id, name: id, apiVersion: 1, deps, defaultEnabled: true }), 'utf8');
    fs.writeFileSync(path.join(dir, 'index.js'), 'export async function setup() {}\n', 'utf8');
  }
  const fresh = createModuleHost({ pluginVersion: '0.7.23', getConfig: () => ({}) });
  let threw = null;
  try { await fresh.setEnabled('base-mod', false); } catch (error) { threw = error; }
  assert.ok(threw instanceof ModuleError, `应拒绝停用被依赖的模块（dependents=${JSON.stringify(fresh.dependentsOf('base-mod'))}）`);
  assert.equal(threw.code, 'module.has-dependents');
});

await test('权限：未申请的 core 能力调用抛 module.permission', () => {
  const guarded = createModuleHost({
    pluginVersion: '0.7.23',
    getConfig: () => ({}),
    core: { qq: { config: () => ({ ok: true }) } },
  });
  const denied = guarded.scopedCore({ id: 'x', permissions: [] });
  assert.throws(() => denied.qq.config(), /module\.permission|权限/);
  const allowed = guarded.scopedCore({ id: 'y', permissions: ['qq'] });
  assert.deepEqual(allowed.qq.config(), { ok: true });
  // 内核没挂载的能力组返回 null，模块作者必须自己兜底
  assert.equal(guarded.scopedCore({ id: 'z', permissions: ['llm'] }).llm, null);
  assert.ok(PERMISSIONS.has('qq'));
});

// ── 3. 启停生命周期（不依赖 QQ）───────────────────────────────────────────
await test('start/stop：voice 起得来、注册了路由、停得掉', async () => {
  const fresh = createModuleHost({ pluginVersion: '0.7.23', getConfig: () => ({}) });
  await fresh.start('voice');
  assert.equal(fresh.isRunning('voice'), true);
  const status = fresh.describe().modules.find((m) => m.id === 'voice');
  assert.ok(status.routes.includes('GET /health'), `应注册 /health 路由，实际：${JSON.stringify(status.routes)}`);
  await fresh.stop('voice');
  assert.equal(fresh.isRunning('voice'), false);
});

await test('模块路由：未命中的子路径返回 route.not-found（JSON）', async () => {
  const fresh = createModuleHost({ pluginVersion: '0.7.23', getConfig: () => ({}) });
  await fresh.start('voice');
  const res = {
    statusCode: 0,
    headers: {},
    headersSent: false,
    setHeader(k, v) { this.headers[k] = v; },
    end(body) { this.body = body; this.headersSent = true; },
  };
  await fresh.handleRoute({ method: 'GET', headers: {} }, res, 'voice/nope', {
    json: (r, code, body) => { r.statusCode = code; r.end(JSON.stringify(body)); },
  });
  assert.equal(res.statusCode, 404);
  const payload = JSON.parse(res.body);
  assert.equal(payload.ok, false);
  assert.equal(payload.code, 'route.not-found');
  await fresh.stop('voice');
});

// ── 4. describe / 日志 ──────────────────────────────────────────────────
await test('describe：字段齐全，config 已掩码、logs 可读', () => {
  const d = host.describe();
  assert.equal(d.ok, true);
  assert.equal(d.apiVersion, 1);
  assert.ok(Array.isArray(d.modules));
  const voice = d.modules.find((m) => m.id === 'voice');
  for (const key of ['id', 'name', 'enabled', 'running', 'permissions', 'tools', 'schema', 'config', 'blockers', 'logs']) {
    assert.ok(key in voice, `describe 缺字段 ${key}`);
  }
  assert.ok(Array.isArray(voice.logs));
});

await test('registerTool：坏定义给结构化错误，不静默通过', async () => {
  const dir = path.join(STATE_DIR, 'modules.user', 'bad-tool');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ id: 'bad-tool', name: '坏工具模块', apiVersion: 1, defaultEnabled: true }), 'utf8');
  fs.writeFileSync(path.join(dir, 'index.js'), "export async function setup(ctx) { ctx.registerTool({ name: 'X', description: '', handler: async () => 'x' }); }\n", 'utf8');
  const fresh = createModuleHost({ pluginVersion: '0.7.23', getConfig: () => ({}) });
  await fresh.start('bad-tool').catch(() => { /* 有的版本会 rethrow，有的只记 lastError */ });
  assert.equal(fresh.describe().modules.find((m) => m.id === 'bad-tool')?.lastError?.code, 'module.tool-name');
});

await test('registerTool：进 definitions、callTool 能执行、停用后立刻拒绝', async () => {
  const fresh = createModuleHost({ pluginVersion: '0.7.23', getConfig: () => ({}) });
  await fresh.start('voice');
  const defs = fresh.toolsSnapshot().definitions;
  assert.ok(defs.some((d) => d.name === 'surfcore_voice_status' && d.module === 'voice'), 'voice 的示范工具应进 definitions');
  assert.ok(defs.every((d) => typeof d.description === 'string' && d.description.length > 10), '每个工具都要有能被模型读懂的 description');
  const out = await fresh.callTool('surfcore_voice_status', {});
  assert.equal(out.ok, true);
  assert.ok(String(out.text ?? '').includes('引擎'));
  await fresh.stop('voice');
  await assert.rejects(() => fresh.callTool('surfcore_voice_status', {}), (error) => error?.code === 'module.tool-not-found');
});

await test('API_VERSION 不匹配 → blocker 而非崩溃', () => {
  const dir = path.join(STATE_DIR, 'modules.user', 'future-mod');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ id: 'future-mod', name: '未来模块', apiVersion: 99 }), 'utf8');
  const fresh = createModuleHost({ pluginVersion: '0.7.23', getConfig: () => ({}) });
  assert.ok(fresh.blockers('future-mod').some((b) => b.code === 'module.api-version'));
});

await test('安装：从目录装进 modules.user，重复安装默认拒，overwrite 可覆盖', async () => {
  const src = path.join(TMP_HOME, 'incoming', 'install-demo');
  fs.mkdirSync(path.join(src, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(src, 'manifest.json'), JSON.stringify({ id: 'install-demo', name: '安装演示', apiVersion: 1 }), 'utf8');
  fs.writeFileSync(path.join(src, 'index.js'), 'export async function setup() {}\n', 'utf8');
  fs.writeFileSync(path.join(src, 'sub', 'extra.txt'), 'x', 'utf8');
  const fresh = createModuleHost({ pluginVersion: '0.7.23', getConfig: () => ({}) });

  const first = await fresh.installFromDir(src);
  assert.equal(first.ok, true);
  assert.ok(fs.existsSync(path.join(STATE_DIR, 'modules.user', 'install-demo', 'sub', 'extra.txt')), '子目录也要复制过去');
  assert.ok(fresh.manifestOf('install-demo'), '装上后应能被发现');

  await assert.rejects(() => fresh.installFromDir(src), (error) => error?.code === 'module.exists');
  const again = await fresh.installFromDir(src, { overwrite: true });
  assert.equal(again.ok, true);

  // 内置模块不许卸载
  await assert.rejects(() => fresh.uninstall('voice'), (error) => error?.code === 'module.builtin');
  const removed = await fresh.uninstall('install-demo');
  assert.equal(removed.ok, true);
  assert.equal(fresh.manifestOf('install-demo'), null, '卸载后目录应消失');

  // 没有 manifest.json 的目录：给可行动的 code，不是硬崩
  const empty = path.join(TMP_HOME, 'incoming', 'empty-mod');
  fs.mkdirSync(empty, { recursive: true });
  await assert.rejects(() => fresh.installFromDir(empty), (error) => {
    assert.equal(error?.code, 'module.install-manifest');
    assert.ok(error?.hint && error.hint.length > 5, '错误必须带下一步提示');
    return true;
  });
});

await test('熔断：handler 连续抛错到上限 → 自动停用并写进 state', async () => {
  const dir = path.join(STATE_DIR, 'modules.user', 'crash-demo');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ id: 'crash-demo', name: '崩溃演示', apiVersion: 1, defaultEnabled: true }), 'utf8');
  fs.writeFileSync(path.join(dir, 'index.js'), [
    'export async function setup(ctx) {',
    '  ctx.route("GET", "/boom", async () => { throw new Error("故意炸"); });',
    '  ctx.route("GET", "/ok", async (req, res) => { res.statusCode = 200; res.end(JSON.stringify({ ok: true })); });',
    '}',
    '',
  ].join('\n'), 'utf8');

  const fresh = createModuleHost({ pluginVersion: '0.7.23', getConfig: () => ({}) });
  await fresh.start('crash-demo');
  assert.ok(fresh.describe().modules.find((m) => m.id === 'crash-demo')?.routes.includes('GET /boom'), '路由应注册成功');

  const limit = fresh.describe().modules.find((m) => m.id === 'crash-demo').crashLimit;
  const fakeRes = { statusCode: 0, end() {}, writeHead() {} };
  const helpers = { json: (_res, code, body) => { throw new Error(`不该走到 json()：${code} ${JSON.stringify(body)}`); } };
  for (let i = 0; i < limit; i += 1) {
    let threw = null;
    try { await fresh.handleRoute({ method: 'GET', headers: {} }, fakeRes, 'crash-demo/boom', helpers); } catch (error) { threw = error; }
    assert.ok(threw, `第 ${i + 1} 次应抛错`);
  }
  // 熔断是异步触发的（stop 走 Promise），等一拍
  await new Promise((resolve) => setTimeout(resolve, 80));
  const after = fresh.describe().modules.find((m) => m.id === 'crash-demo');
  assert.equal(after.running, false, '连续失败到上限应停止运行');
  assert.equal(after.enabled, false, '熔断后要落盘成禁用，避免下次启动又炸');
  assert.ok(after.autoDisabled?.reason, '要留下"为什么被停"的原因');
  await assert.rejects(() => fresh.handleRoute({ method: 'GET', headers: {} }, fakeRes, 'crash-demo/boom', helpers), /route\.not-found|没有路由/);
});

await test('超时：handler 不返回 → 抛 module.timeout 而不是挂住内核', async () => {
  const dir = path.join(STATE_DIR, 'modules.user', 'slow-demo');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ id: 'slow-demo', name: '慢模块', apiVersion: 1, defaultEnabled: true }), 'utf8');
  fs.writeFileSync(path.join(dir, 'index.js'), [
    'export async function setup(ctx) {',
    '  ctx.route("GET", "/slow", async () => new Promise(() => {}));',
    '}',
    '',
  ].join('\n'), 'utf8');

  const fresh = createModuleHost({ pluginVersion: '0.7.23', getConfig: () => ({}) });
  await fresh.start('slow-demo');
  const startedAt = Date.now();
  let error = null;
  try {
    await fresh.handleRoute({ method: 'GET', headers: {} }, { statusCode: 0, end() {} }, 'slow-demo/slow', { json: () => {} });
  } catch (e) { error = e; }
  const elapsed = Date.now() - startedAt;
  assert.ok(error, '应超时抛错而不是一直等');
  assert.ok(['module.timeout', 'module.crash'].includes(error.code), `超时应是 module.timeout，实际 ${error?.code}`);
  assert.ok(elapsed < 5000, `超时要真的生效（用了 ${elapsed}ms）`);
});

await test('app.switches：声明被规范化，非法项丢弃，服务列表去重', async () => {
  const host = createModuleHost({ pluginVersion: '0.7.23', getConfig: () => ({}) });
  const m = host.normalizeManifest({
    id: 'sw-demo', name: '开关演示', apiVersion: 1,
    app: {
      title: '开关演示',
      switches: [
        { id: 'mc', label: 'MC 操控', kind: 'mc' },
        { id: 'voice', label: 'QQ 语音', kind: 'services', services: ['tts-edge', 'tts-breeze', 'tts-edge', 'bad service!'] },
        { id: 'bad', label: '坏', kind: 'nope' },
        { id: 'nosvc', label: '无服务', kind: 'services' },
        { id: 'mc', label: '重复 id', kind: 'mc' },
      ],
    },
  }, 'sw-demo', 'sw-demo', 'user');
  assert.ok(m, 'manifest 应被接受');
  const list = m.app.switches;
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], { id: 'mc', label: 'MC 操控', kind: 'mc', title: '' });
  assert.deepEqual(list[1], {
    id: 'voice', label: 'QQ 语音', kind: 'services', title: '',
    services: ['tts-edge', 'tts-breeze'],
  });
});


// ── 汇总 ────────────────────────────────────────────────────────────────
try { fs.rmSync(TMP_HOME, { recursive: true, force: true }); } catch {}

if (failures.length) {
  console.error(`\n✗ test-modules: ${failures.length} 项失败 / ${passed} 项通过`);
  for (const { name, error } of failures) {
    console.error(`\n  ✗ ${name}\n    ${String(error?.stack ?? error).split('\n').slice(0, 4).join('\n    ')}`);
  }
  process.exit(1);
}
console.log(`✓ test-modules: ${passed} 项全部通过`);
