// 测试分层 runner（阶段 8.1 / 8.2）：按 tests/layers.mjs 的分类跑，一条命令出结论。
// 用法：
//   node plugins/surfcore/scripts/run-tests.mjs            // 三层全跑
//   node plugins/surfcore/scripts/run-tests.mjs --layer=unit
//   node plugins/surfcore/scripts/run-tests.mjs --layer=contract,e2e
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.resolve(HERE, '..');
const ROOT = path.resolve(PLUGIN, '..', '..');

const { LAYERS, LAYER_NAMES } = await import(pathToFileURL(path.join(PLUGIN, 'tests', 'layers.mjs')).href);

const arg = process.argv.slice(2).find((a) => a.startsWith('--layer='));
const wanted = arg ? arg.slice('--layer='.length).split(',').map((s) => s.trim()).filter(Boolean) : LAYER_NAMES;
const unknown = wanted.filter((l) => !LAYER_NAMES.includes(l));
if (unknown.length) {
  console.error(`未知层：${unknown.join(', ')}（可选：${LAYER_NAMES.join(' / ')}）`);
  process.exit(2);
}

const results = [];
for (const layer of wanted) {
  for (const rel of LAYERS[layer]) {
    const abs = path.join(ROOT, rel);
    const started = Date.now();
    let ok = true;
    let tail = '';
    try {
      const out = execFileSync(process.execPath, [abs], { cwd: ROOT, stdio: 'pipe', encoding: 'utf8' });
      tail = out;
    } catch (error) {
      ok = false;
      tail = String(error?.stdout ?? '') + String(error?.stderr ?? '');
    }
    const ms = Date.now() - started;
    results.push({ layer, rel, ok, ms });
    const mark = ok ? '✓' : '✗';
    console.log(`${mark} [${layer}] ${rel}  (${ms}ms)`);
    if (!ok) {
      const lines = tail.split('\n').filter((l) => l.trim()).slice(-8);
      for (const line of lines) console.log(`    ${line.trim()}`);
    }
  }
}

const failed = results.filter((r) => !r.ok);
const byLayer = wanted.map((l) => {
  const rows = results.filter((r) => r.layer === l);
  const bad = rows.filter((r) => !r.ok).length;
  return `${l} ${rows.length - bad}/${rows.length}`;
});

console.log('');
console.log(`分层结果：${byLayer.join('   ')}`);
if (failed.length === 0) {
  console.log(`✓ 全部通过：${results.length} 个测试文件`);
  process.exit(0);
}
console.log(`✗ 失败 ${failed.length} 个：${failed.map((f) => f.rel).join(', ')}`);
process.exit(1);
