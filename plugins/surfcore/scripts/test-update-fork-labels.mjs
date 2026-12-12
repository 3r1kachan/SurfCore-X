// 「上游基线 vs 本分支更新」语义自检（2026-12-12）。
// 跑法：node plugins/surfcore/scripts/test-update-fork-labels.mjs
// 全程离线：只读源码断言，不发网络请求。
//
// 背景：用户看到面板写着「本地 v2.0.0 领先发布 v0.8.11-pre-release.1」。
// 根因：本体组件的 versionRepo 指向上游 Mieksido/surfcore，用 2.x 和 0.8.x 比大小。
// 修法：versionRepo 指向本分支仓库，上游降级为 baselineRepo（只显示、不比较）；
//       比不过上游时返回 status='fork-baseline'，永不出现「领先发布」。

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.resolve(HERE, '..');
const UPDATES = path.join(PLUGIN, 'lib', 'updates.js');
const INDEX = path.join(PLUGIN, 'lib', 'index.js');
const CLIENT = path.join(PLUGIN, 'lib', 'client.js');

const updatesSrc = fs.readFileSync(UPDATES, 'utf8');
const indexSrc = fs.readFileSync(INDEX, 'utf8');
const clientSrc = fs.readFileSync(CLIENT, 'utf8');

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (error) {
    failures.push({ name, error });
  }
}

// ── 语义：上游只是基线 ──────────────────────────────────────
test('updates.js 认识 baselineRepo', () => {
  assert.match(updatesSrc, /baselineRepo/);
  assert.match(updatesSrc, /isFork/);
});

test('上游版本单独取一次，只做基线展示', () => {
  assert.match(updatesSrc, /fetchLatestByRedirect\(baselineRepo\)/);
  assert.match(updatesSrc, /baselineVersion = b\?\.tag/);
});

test('分支版不置 ahead（上游更高也不写"领先"）', () => {
  assert.match(updatesSrc, /ahead: cmp < 0 && !isFork/);
  assert.match(updatesSrc, /updateAvailable: cmp > 0,/);
});

test('分支版 reason 明说上游只做基线', () => {
  assert.match(updatesSrc, /上游只做基线展示/);
});

test('不再出现"领先发布版"这种说法', () => {
  assert.ok(!updatesSrc.includes('领先发布版'), 'updates.js 里还残留「领先发布版」');
  assert.ok(!clientSrc.includes('领先发布'), 'client.js 里还残留「领先发布」');
});

// ── 组件登记：更新源是本分支，上游只做基线 ───────────────────
test('本体组件 versionRepo 指向本分支，baselineRepo 指向上游', () => {
  assert.match(indexSrc, /forkRepo = String\(updCfg\.forkRepo \?\? ''\)\.trim\(\) \|\| '3r1kachan\/SurfCore-X'/);
  assert.match(indexSrc, /baselineRepo = String\(updCfg\.baselineRepo \?\? ''\)\.trim\(\) \|\| 'Mieksido\/surfcore'/);
  const line = indexSrc.split('\n').find((l) => l.includes("id: 'surfcore'")) || '';
  assert.match(line, /versionRepo: forkRepo/);
  assert.match(line, /baselineRepo/);
});

test('组件名带上 -X，避免面板看起来像上游', () => {
  assert.match(indexSrc, /name: 'SurfCore-X 本体'/);
});

// ── 前端：说清是分支版 ─────────────────────────────────────
test('前端把上游基线标成"仅参考，不比较"', () => {
  assert.match(clientSrc, /上游基线 v\$\{item\.baselineVersion\}（仅参考，不比较）/);
});

// ── 结果 ───────────────────────────────────────────────────
if (failures.length) {
  console.error(`✗ 更新语义：${failures.length} 项失败 / ${passed + failures.length} 项`);
  for (const f of failures) console.error(`  ✗ ${f.name}\n    ${f.error?.message ?? f.error}`);
  process.exit(1);
}
console.log(`✓ 更新语义测试通过（${passed} 项）`);
