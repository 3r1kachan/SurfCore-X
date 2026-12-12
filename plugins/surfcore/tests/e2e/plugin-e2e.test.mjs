// 端到端（e2e）用例：不碰真 DSH、不连真 QQ，但在临时 DSH_HOME 里把「真模块」跑起来。
// 覆盖：配置迁移 → 存储落地 → 模块发现 → 启动 → 旧路径接管 → 停用后拒绝。
// 跑法：node plugins/surfcore/tests/e2e/plugin-e2e.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.resolve(HERE, '..', '..');
const ROOT = path.resolve(PLUGIN, '..', '..');

// 必须在 import 任何读 paths.js 的模块之前改 DSH_HOME
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-e2e-'));
process.env.DSH_HOME = TMP;

const cases = [];
const test = async (name, fn) => {
  try {
    await fn();
    cases.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    cases.push({ name, ok: false, error });
    console.log(`  ✗ ${name}`);
    console.log(`    ${String(error?.message ?? error).split('\n').slice(0, 4).join('\n    ')}`);
  }
};

const fakeRes = () => {
  const out = { code: 0, body: null };
  return {
    out,
    setHeader() {},
    writeHead(code) { out.code = code; return this; },
    end(text) { try { out.body = JSON.parse(text); } catch { out.body = text; } return this; },
  };
};
const fakeReq = (method = 'GET', body = null) => ({
  method,
  headers: { cookie: 'x=y', 'content-type': 'application/json' },
  on() {},
  resume() {},
  async *[Symbol.asyncIterator]() { if (body) yield Buffer.from(JSON.stringify(body)); },
});

const migrate = await import(pathToFileURL(path.join(PLUGIN, 'lib', 'config', 'migrate.js')).href);
const store = await import(pathToFileURL(path.join(PLUGIN, 'lib', 'store.js')).href);
const paths = await import(pathToFileURL(path.join(PLUGIN, 'lib', 'paths.js')).href);
const { createModuleHost } = await import(pathToFileURL(path.join(PLUGIN, 'lib', 'modules', 'registry.js')).href);

console.log(`临时 DSH_HOME: ${TMP}`);

let host = null;

await test('e2e-1 配置迁移：v1 → v2 只跑一次，第二次 no-op', () => {
  const first = migrate.migrateConfig({ dsh: { model: 'm' }, admin: { qq: '1000100001' } });
  assert.deepEqual(first.applied, ['config.v2-modules-and-shared']);
  assert.equal(first.config.schemaVersion, 2);
  const second = migrate.migrateConfig(first.config);
  assert.deepEqual(second.applied, []);
  assert.equal(second.config.schemaVersion, 2);
});

await test('e2e-2 存储：真 readUnified() 落盘补 schemaVersion，且保留管理员 QQ', () => {
  paths.ensureDirs();
  const raw = { dsh: { model: 'm' }, admin: { qq: '1000100001' }, socialV2: {} };
  fs.writeFileSync(paths.UNIFIED_FILE, JSON.stringify(raw), 'utf8');
  const unified = store.readUnified();
  assert.equal(unified.config.schemaVersion, 2);
  assert.equal(unified.config.admin.qq, '1000100001');
  const onDisk = JSON.parse(fs.readFileSync(paths.UNIFIED_FILE, 'utf8'));
  assert.equal(onDisk.schemaVersion, 2, '迁移结果必须写回磁盘');
  const backups = fs.readdirSync(paths.BACKUP_DIR).filter((n) => n.startsWith('pre-migrate-'));
  assert.ok(backups.length >= 1, `迁移前应留备份，实际：${backups.join(',')}`);
});

await test('e2e-3 模块发现：内置模块一个不少，voice 默认启用', () => {
  host = createModuleHost({ pluginVersion: 'e2e', getConfig: () => store.readUnified().config });
  host.discover();
  const info = host.describe();
  const ids = info.modules.map((m) => m.id).sort();
  // 以磁盘上的内置模块目录为准：发布版会砍掉 minecraft，仓库版保留，
  // 两边都必须「发现多少个目录就认识多少个模块」，不能漏。
  const onDisk = fs
    .readdirSync(path.join(PLUGIN, 'modules', 'builtin'), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  for (const id of onDisk) assert.ok(ids.includes(id), `磁盘上有 ${id}，但模块系统没发现它`);
  for (const id of ['voice', 'bili', 'pet', 'memory']) assert.ok(ids.includes(id), `少了 ${id}`);
  assert.equal(host.isEnabled('voice'), true);
  if (onDisk.includes('minecraft')) assert.equal(host.isEnabled('minecraft'), false, 'minecraft 默认关');
});

await test('e2e-4 启动 voice：自带工具进快照，能被 callTool 执行', async () => {
  await host.start('voice');
  assert.equal(host.isRunning('voice'), true);
  const snap = host.toolsSnapshot();
  assert.ok(snap.definitions.some((d) => d.name === 'surfcore_voice_status'), 'definitions 里应有 voice 的工具');
  const r = await host.callTool('surfcore_voice_status', {});
  assert.equal(r.ok, true);
  assert.match(String(r.text), /引擎|edge|breeze/);
});

await test('e2e-5 旧路径接管：GET /voice/settings 走模块路由返回 200', async () => {
  const route = host.matchTopRoute('GET', '/dsh-surfcore/api/voice/settings');
  assert.ok(route, 'matchTopRoute 应命中 /voice/settings');
  const res = fakeRes();
  await route.handler(fakeReq('GET'), res, new URL('http://x/dsh-surfcore/api/voice/settings'));
  assert.equal(res.out.code, 200);
  assert.equal(res.out.body.ok, true);
});

await test('e2e-6 停用后立刻拒绝：路由不再接管、工具报 module.tool-not-found', async () => {
  await host.stop('voice');
  assert.equal(host.isRunning('voice'), false);
  assert.equal(host.matchTopRoute('GET', '/dsh-surfcore/api/voice/settings'), null);
  await assert.rejects(() => host.callTool('surfcore_voice_status', {}), (error) => {
    assert.equal(error.code, 'module.tool-not-found');
    assert.ok(error.hint, '拒绝时必须带 hint');
    return true;
  });
});

await test('e2e-7 失败响应自动补 hint：json(res, 400, {ok:false}) 出门必带 hint', async () => {
  const guard = await import(pathToFileURL(path.join(PLUGIN, 'lib', 'http-guard.js')).href);
  const res = fakeRes();
  guard.json(res, 400, { ok: false, error: '请求体不是合法 JSON' });
  assert.equal(res.out.code, 400);
  assert.equal(res.out.body.ok, false);
  assert.ok(res.out.body.hint && res.out.body.hint.length > 10, '4xx 的 ok:false 必须带可行动的 hint');
  const okRes = fakeRes();
  guard.json(okRes, 200, { ok: true });
  assert.equal(okRes.out.body.hint, undefined, '成功响应不该被塞 hint');
});
try {
  fs.rmSync(TMP, { recursive: true, force: true });
} catch {
  // 临时目录清不掉不影响结论
}

const failed = cases.filter((c) => !c.ok);
console.log('');
if (failed.length === 0) {
  console.log(`✓ e2e 通过：${cases.length} 条`);
  process.exit(0);
}
console.log(`✗ e2e 失败：${failed.length}/${cases.length} 条`);
process.exit(1);
