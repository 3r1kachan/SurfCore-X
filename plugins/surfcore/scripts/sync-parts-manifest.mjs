#!/usr/bin/env node
// 只重算 lib/client/parts/manifest.json 里每段的 lines / from / to，
// 不改分片内容（改内容请用 split-client-parts.mjs 或直接编辑分片）。
// 用法：node scripts/sync-parts-manifest.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const partsDir = path.join(here, '..', 'lib', 'client', 'parts');
const manifestPath = path.join(partsDir, 'manifest.json');
const checkOnly = process.argv.includes('--check');

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
let cursor = 0;
let drift = 0;
for (const part of manifest.parts) {
  const text = fs.readFileSync(path.join(partsDir, part.file), 'utf8');
  const lines = text.split('\n').length;
  const from = cursor + 1;
  const to = cursor + lines;
  if (part.lines !== lines || part.from !== from || part.to !== to) {
    drift += 1;
    part.lines = lines;
    part.from = from;
    part.to = to;
  }
  cursor = to;
}
manifest.lines = cursor;

if (!drift) {
  console.log(`manifest 已一致：${manifest.parts.length} 段，${manifest.lines} 行`);
  process.exit(0);
}
if (checkOnly) {
  console.error(`❌ manifest 有 ${drift} 段行号漂移，运行 node scripts/sync-parts-manifest.mjs 修正`);
  process.exit(1);
}
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`✅ 已重算 manifest：${drift} 段更新，共 ${manifest.parts.length} 段 / ${manifest.lines} 行`);
