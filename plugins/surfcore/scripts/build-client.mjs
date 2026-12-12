// 前端客户端的「源码分片 → 单文件」构建。
//
// 为什么要构建：DSH 的模块加载器只加载插件 exports["./client"] 指向的**单个文件**，
// 不支持相对 require。所以源码按 parts 分片维护，构建时按 manifest 顺序拼回
// lib/client.js（加载器只认这一个文件）。
//
// 用法：
//   node scripts/build-client.mjs          # 拼出 lib/client.js
//   node scripts/build-client.mjs --check  # 只校验 parts 与 client.js 是否一致（CI/门禁）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', 'lib');
const partsDir = path.join(root, 'client', 'parts');
const manifestPath = path.join(partsDir, 'manifest.json');
const target = path.join(root, 'client.js');

const check = process.argv.includes('--check');
if (!fs.existsSync(manifestPath)) {
  console.error('缺少 lib/client/parts/manifest.json');
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const chunks = manifest.parts.map((p) => fs.readFileSync(path.join(partsDir, p.file), 'utf8'));
const built = chunks.join('\n');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;

if (check) {
  if (current === built) {
    console.log(`client.js 与 parts 一致（${built.split('\n').length} 行，${manifest.parts.length} 段）`);
    process.exit(0);
  }
  console.error(`client.js 与 parts 不一致：parts=${sha(built).slice(0, 12)} client=${sha(current ?? '').slice(0, 12)}`);
  console.error('请运行 node scripts/build-client.mjs 重新生成');
  process.exit(1);
}

fs.writeFileSync(target, built, 'utf8');
console.log(`已重建 lib/client.js：${built.split('\n').length} 行，${manifest.parts.length} 段，sha=${sha(built).slice(0, 12)}`);
