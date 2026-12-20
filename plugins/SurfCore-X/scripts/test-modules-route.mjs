/**
 * 验证「模块接管原路径」（routeTop / matchTopRoute）这条链路：
 *   · memory 模块启动后，/dsh-surfcore/api/memory 由模块提供；
 *   · 停用/停止后该路径不再被接管（内核也不再有 handleMemory，接口就消失了）；
 *   · 还没搬的模块（bili）不应该抢路径。
 *
 * 全程离线：DSH_HOME 指到临时目录，不碰用户数据。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const pass = [];
const fail = [];
async function t(name, fn) {
  try {
    await fn();
    pass.push(name);
    console.log(`✓ ${name}`);
  } catch (error) {
    fail.push({ name, error });
    console.log(`✗ ${name}\n    ${error?.message ?? error}`);
  }
}

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-route-'));
process.env.DSH_HOME = home;

const { createModuleHost } = await import('../lib/modules/registry.js');

function fakeRes() {
  const state = { code: 0, raw: '', body: null };
  return {
    state,
    writeHead(code) { state.code = code; },
    setHeader() {},
    end(chunk) {
      state.raw = String(chunk ?? '');
      try { state.body = JSON.parse(state.raw); } catch { state.body = state.raw; }
    },
  };
}

const host = createModuleHost({
  apiPrefix: '/dsh-surfcore/api',
  core: {},
  shared: {},
  getConfig: () => ({}),
});

await t('memory 模块能启动', async () => {
  const result = await host.start('memory');
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(host.isRunning('memory'), true);
});

await t('memory 模块接管 /api/memory', () => {
  const hit = host.matchTopRoute('GET', '/dsh-surfcore/api/memory');
  assert.ok(hit, '没有命中任何 topRoute');
  assert.equal(hit.module, 'memory');
  assert.equal(hit.path, '/dsh-surfcore/api/memory');
});

await t('memory 模块接管 POST /api/memory', () => {
  assert.ok(host.matchTopRoute('POST', '/dsh-surfcore/api/memory'));
});

await t('子路径不被误接管（/api/memory-card 仍归内核）', () => {
  assert.equal(host.matchTopRoute('GET', '/dsh-surfcore/api/memory-card'), null);
});

await t('近邻前缀不被误接管（/api/memoryx）', () => {
  assert.equal(host.matchTopRoute('GET', '/dsh-surfcore/api/memoryx'), null);
});

await t('还没搬的模块不抢路径（/api/bili/x）', () => {
  assert.equal(host.matchTopRoute('GET', '/dsh-surfcore/api/bili/status'), null);
});

await t('handler 真能跑：GET /api/memory 返回 ok', async () => {
  const hit = host.matchTopRoute('GET', '/dsh-surfcore/api/memory');
  const res = fakeRes();
  const req = { method: 'GET', url: '/dsh-surfcore/api/memory?chars=400' };
  await hit.handler(req, res, new URL(req.url, 'http://127.0.0.1'));
  assert.equal(res.state.code, 200, `实际 ${res.state.code}：${res.state.raw.slice(0, 200)}`);
  assert.equal(res.state.body?.ok, true, res.state.raw.slice(0, 200));
});

await t('停止模块后路径不再被接管', async () => {
  await host.stop('memory');
  assert.equal(host.matchTopRoute('GET', '/dsh-surfcore/api/memory'), null);
});

await t('describe() 能看到 topRoutes', async () => {
  await host.start('memory');
  const snap = host.describe();
  const memory = snap.modules.find((m) => m.id === 'memory');
  assert.ok(memory, '没有 memory 模块');
  assert.deepEqual(memory.topRoutes, ['ANY /dsh-surfcore/api/memory']);
});

await host.stopAll();
fs.rmSync(home, { recursive: true, force: true });

console.log(`\n${fail.length ? '✗' : '✓'} test-modules-route: ${pass.length} 通过 / ${fail.length} 失败`);
if (fail.length) process.exit(1);
