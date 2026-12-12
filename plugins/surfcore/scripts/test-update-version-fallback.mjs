#!/usr/bin/env node
// 检查更新的兜底链路（2026-10-29 事故复盘）：
//   releases/latest（API）→ tags（API）→ github.com/releases/latest 的 302
//   —— 任何一步都拿不到版本号时，必须返回 unknown，绝不能显示"已是最新"。
// 全程不联网：把 globalThis.fetch 换成受控 stub。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const updates = await import(pathToFileURL(path.join(root, 'lib', 'updates.js')).href);

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`✓ ${name}`); }
  catch (e) { console.error(`✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
}
async function testAsync(name, fn) {
  try { await fn(); passed++; console.log(`✓ ${name}`); }
  catch (e) { console.error(`✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
}

// 一个"已安装"的最小目录：只有 version.json，没有 .git、没有安装清单。
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sfc-upd-'));
fs.writeFileSync(path.join(tmp, 'version.json'), JSON.stringify({ version: '1.2.3' }));
const component = { id: 'demo', name: 'Demo', dir: tmp, versionRepo: 'owner/repo', baselineRepo: 'up/repo' };

const realFetch = globalThis.fetch;
function stub(map) {
  globalThis.fetch = async (url) => {
    const u = String(url);
    for (const [needle, make] of Object.entries(map)) {
      if (u.includes(needle)) return make(u);
    }
    throw new Error(`unexpected fetch: ${u}`);
  };
}
const res404 = () => ({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) });
// redirect:'manual' 只暴露 location 头，res.url 拿不到 tag（updates.js:205）
const redirectTo = (tag) => ({
  ok: false,
  status: 302,
  headers: { get: (k) => (String(k).toLowerCase() === 'location' ? '/releases/tag/' + tag : null) },
  json: async () => ({}),
});

await testAsync('API 全挂时退回 302 的 tag，算"有更新"', async () => {
  stub({
    '/commits/main': res404,
    '/contents/package.json': res404,
    '/releases/latest': (u) => (u.startsWith('https://github.com/')
      ? redirectTo('v9.9.9')
      : res404()),
    '/tags': res404,
  });
  const r = await updates.inspectVersionComponent(component);
  assert.equal(r.latestVersion, '9.9.9', `期望从 302 拿到 9.9.9，实得 ${r.latestVersion}`);
  assert.equal(r.status, 'update');
  assert.equal(r.code, 'new-version');
  assert.equal(r.updateAvailable, true);
});

await testAsync('API 与 302 全挂 → unknown，不能说成"最新"', async () => {
  stub({
    '/commits/main': res404,
    '/contents/package.json': res404,
    '/releases/latest': res404,
    '/tags': res404,
  });
  const r = await updates.inspectVersionComponent(component);
  assert.equal(r.latestVersion, null, `取不到版本号时必须为 null，实得 ${r.latestVersion}`);
  assert.equal(r.status, 'unknown', `状态必须是 unknown，实得 ${r.status}`);
  assert.equal(r.code, 'UPDATE_NO_REMOTE');
  assert.equal(r.updateAvailable, false);
  assert.ok(r.hint && r.hint.includes('手动'), 'unknown 必须给出下一步');
  assert.notEqual(r.code, 'up-to-date');
});

await testAsync('本地版本更高时不宣称有更新、不置"领先"（分支版语义）', async () => {
  stub({
    '/commits/main': res404,
    '/contents/package.json': () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ version: '1.0.0' }) }),
    '/releases/latest': (u) => (u.startsWith('https://github.com/')
      ? redirectTo('v1.0.0')
      : res404()),
    '/tags': res404,
  });
  const r = await updates.inspectVersionComponent(component);
  assert.equal(r.updateAvailable, false);
  assert.equal(r.ahead, false, '分支版不该出现「领先发布」');
  assert.equal(r.fork, true);
  assert.equal(r.baselineVersion, '1.0.0', '基线版本要能显示');
});

globalThis.fetch = realFetch;
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${passed} 项通过`);
