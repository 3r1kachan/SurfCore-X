#!/usr/bin/env node
/**
 * 把 lib/client.js 切成 lib/client/parts/*.js（可重复执行，结果稳定）。
 *
 * 为什么要有它：`lib/client.js` 是 DSH 加载器唯一认识的单文件，但它 6900 行没法读。
 * 老的切法是「按 ── 分节全切」，结果切出 46 片、有的只有 3 行；后来又手工改名成
 * 00-core-base / 90-shell 这种语义名 —— 但**没有留下生成脚本**，谁重跑一次分片就会
 * 把语义名冲成 000.js，`test-client-parts.mjs` 立刻红（2026-12-12 真踩了）。
 *
 * 这里的规则（和门禁一一对应）：
 *   1. 只在 `// ──` 分节注释处切，切点不动一行代码；
 *   2. 相邻小节贪心合并到 ≤400 行（门禁上限），过大的小节在空行处再切；
 *   3. 含 `const TABS` 的那片永远排在最后，命名 `90-shell.js`（主组件所在片）；
 *   4. 其余按顺序命名 `00-…` 到 `19-…`；
 *   5. 写完 `manifest.json`，`build-client.mjs --check` 必须直接通过。
 *
 * 用法：
 *   node scripts/split-client-parts.mjs          # 重新生成 parts/
 *   node scripts/split-client-parts.mjs --check  # 只校验 parts 与 client.js 是否等价（不写盘）
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const MAX_LINES = 400;
const NAMES = [
  '00-core-base', '01-ui-widgets', '02-ui-allowlist', '03-ui-fields', '04-ui-schedule',
  '05-ui-updater', '06-ui-fishguard', '07-ui-purpose', '08-ui-fishguard-status', '09-ui-pref-weights',
  '10-ui-persona', '11-ui-voice', '12-ui-voice-2', '13-ui-memory', '14-ui-align',
  '15-ui-diagnostics', '16-ui-tokens', '17-ui-voice-3', '18-ui-modules', '19-ui-statusbar',
];
const SHELL = '90-shell';

const here = path.dirname(fileURLToPath(import.meta.url));
const lib = path.resolve(here, '..', 'lib');
const clientPath = path.join(lib, 'client.js');
const partsDir = path.join(lib, 'client', 'parts');
const manifestPath = path.join(partsDir, 'manifest.json');
// 6.2astra 在 2026-12-12 重排过壳层：新分片 89-settings-layout.js 是手工维护的语义片，
// 本脚本的自动切法不认它 —— 一旦跑起来会把它冲掉、client.js 直接缺组件。
// 检测到就退出，让改的人手动维护 parts（build-client.mjs 走 manifest，不受影响）。
{
  const mp = manifestPath;
  if (fs.existsSync(mp)) {
    const files = (JSON.parse(fs.readFileSync(mp, 'utf8')).parts || []).map((p) => p.file);
    if (files.includes('89-settings-layout.js')) {
      console.error('检测到手工维护的 89-settings-layout.js：本脚本的自动切分会冲掉语义分片，已拒绝执行。');
      console.error('改完 client.js 后请手动同步对应 parts，再运行 node scripts/build-client.mjs --check。');
      process.exit(2);
    }
  }
}
const check = process.argv.includes('--check');

const lines = fs.readFileSync(clientPath, 'utf8').split('\n');

// 1. 分节
const cuts = [];
lines.forEach((line, index) => {
  if (/^\s*\/\/\s*─{2,}/.test(line)) cuts.push(index);
});
let bounds = [0, ...cuts.filter((n) => n > 0), lines.length];

// 2. 过大的一节在空行处再切（保持 ≤MAX_LINES）
const pieces = [];
for (let k = 0; k < bounds.length - 1; k += 1) {
  const from = bounds[k];
  const to = bounds[k + 1];
  if (to - from <= MAX_LINES) { pieces.push([from, to]); continue; }
  let start = from;
  while (to - start > MAX_LINES) {
    let cut = start + MAX_LINES;
    // 往回找空行，切在空行之后
    while (cut > start + 60 && lines[cut].trim() !== '') cut -= 1;
    if (lines[cut].trim() !== '') cut = start + MAX_LINES;
    pieces.push([start, cut]);
    start = cut;
  }
  if (to > start) pieces.push([start, to]);
}

// 3. 贪心合并
const chunks = [];
for (const piece of pieces) {
  const last = chunks[chunks.length - 1];
  if (last && piece[1] - last[0] <= MAX_LINES) { last[1] = piece[1]; continue; }
  chunks.push([piece[0], piece[1]]);
}

// 4. 含 TABS 的那片挪到最后
const shellIndex = chunks.findIndex(([from, to]) => lines.slice(from, to).some((l) => l.includes('const TABS')));
if (shellIndex < 0) {
  console.error('lib/client.js 里找不到 `const TABS`：主组件片无法确定，先确认前端结构没被拆走');
  process.exit(1);
}
const shell = chunks.splice(shellIndex, 1)[0];
chunks.push(shell);

// 5. 写盘
if (!check) fs.mkdirSync(partsDir, { recursive: true });
const parts = [];
chunks.forEach(([from, to], index) => {
  const isShell = index === chunks.length - 1;
  const name = `${isShell ? SHELL : (NAMES[index] ?? String(index).padStart(2, '0'))}.js`;
  const body = lines.slice(from, to).join('\n');
  parts.push({ file: name, from: from + 1, to, lines: to - from });
  if (!check) fs.writeFileSync(path.join(partsDir, name), body, 'utf8');
});

const built = parts.map((p) => lines.slice(p.from - 1, p.to).join('\n'));
const joined = built.join('\n');
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);

if (check) {
  const disk = parts.map((p) => {
    try { return fs.readFileSync(path.join(partsDir, p.file), 'utf8'); } catch { return null; }
  });
  const bad = parts.filter((p, i) => disk[i] === null);
  if (bad.length) {
    console.error(`缺少 ${bad.length} 片：${bad.map((p) => p.file).join(', ')}`);
    process.exit(1);
  }
  const same = disk.join('\n') === joined;
  console.log(same
    ? `前端分片与 client.js 一致：${parts.length} 片，sha=${sha(joined)}`
    : `前端分片与 client.js 不一致：parts sha=${sha(disk.join('\n'))} client sha=${sha(joined)}`);
  process.exit(same ? 0 : 1);
}

const manifest = { source: 'lib/client.js', generator: 'scripts/split-client-parts.mjs', parts };
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 1)}\n`, 'utf8');

// 清掉旧的多余分片（只删本目录里未登记的 .js）
for (const entry of fs.readdirSync(partsDir)) {
  if (!entry.endsWith('.js')) continue;
  if (parts.some((p) => p.file === entry)) continue;
  fs.rmSync(path.join(partsDir, entry), { force: true });
}

console.log(`切成 ${parts.length} 片（每片 ≤${MAX_LINES} 行），client.js ${lines.length} 行，sha=${sha(joined)}`);
console.log(parts.map((p) => `${p.file}:${p.lines}`).join('  '), );
