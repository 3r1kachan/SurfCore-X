#!/usr/bin/env node
/** 阶段 0.4：基线快照（路由清单 / 模块清单 / 工具快照 / 关键文件行数） */
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const ROOT = process.cwd();
const out = [];
const p = (s) => out.push(s);

p('# 基线快照（阶段 0.4）');
p('');
p('生成时间：' + new Date().toISOString());
p('');

// 1. 关键文件行数
const KEY = [
  'plugins/surfcore/lib/index.js',
  'plugins/surfcore/lib/client.js',
  'plugins/surfcore/lib/store.js',
  'plugins/surfcore/lib/modules/registry.js',
  'plugins/surfcore/qq-tool-restrict.mjs',
  'src/bridge.js',
  'src/mcp-snowluma-safe.js',
  'src/mcp-modules.js',
  'src/purpose-engine.js',
];
p('## 关键文件行数');
p('');
p('| 文件 | 行数 | 字节 |');
p('| --- | ---: | ---: |');
for (const f of KEY) {
  const full = join(ROOT, f);
  if (!existsSync(full)) { p(`| ${f} | 缺失 | - |`); continue; }
  const t = readFileSync(full, 'utf8');
  p(`| ${f} | ${t.split('\n').length} | ${Buffer.byteLength(t)} |`);
}
p('');

// 2. 路由清单
const idx = readFileSync(join(ROOT, 'plugins/surfcore/lib/index.js'), 'utf8');
const routes = [...idx.matchAll(/pathname\s*===\s*`?\$\{?API_PREFIX\}?([^`'"\s]*)/g)].map((m) => m[1]);
const prefixRoutes = [...idx.matchAll(/pathname\.startsWith\(\s*`\$\{API_PREFIX\}([^`]*)/g)].map((m) => m[1]);
p('## 内核 API 路由（静态扫描 `${API_PREFIX}` 分支）');
p('');
p('精确匹配：' + (routes.length ? '' : '（未扫到）'));
for (const r of [...new Set(routes)].sort()) p('- `' + r + '`');
p('');
p('前缀匹配：');
for (const r of [...new Set(prefixRoutes)].sort()) p('- `' + r + '*`');
p('');

// 3. 模块清单
const modDir = join(ROOT, 'plugins/surfcore/modules/builtin');
p('## 内置模块');
p('');
p('| id | 名称 | 版本 | 默认启用 | 工具数 | 权限 |');
p('| --- | --- | --- | --- | ---: | --- |');
for (const id of readdirSync(modDir)) {
  const mf = join(modDir, id, 'manifest.json');
  if (!existsSync(mf)) continue;
  const m = JSON.parse(readFileSync(mf, 'utf8'));
  p(`| ${m.id} | ${m.name} | ${m.version ?? '-'} | ${m.defaultEnabled !== false} | ${(m.tools ?? []).length} | ${(m.permissions ?? []).join('/')} |`);
}
p('');

// 4. 运行时工具快照
const toolsFile = join(homedir(), '.dsh', 'surfcore', 'modules', 'tools.json');
if (existsSync(toolsFile)) {
  const t = JSON.parse(readFileSync(toolsFile, 'utf8'));
  p('## 运行时工具快照（' + toolsFile + '）');
  p('');
  p('- version: ' + t.version);
  p('- prefixes: ' + (t.prefixes ?? []).join(', '));
  p('- definitions: ' + (t.definitions ?? []).length);
  p('- denied: ' + ((t.denied ?? []).length ? t.denied.join(', ') : '（空）'));
  p('');
}

mkdirSync(join(ROOT, 'docs/refactor'), { recursive: true });
const target = join(ROOT, 'docs/refactor/baseline-20261211.md');
writeFileSync(target, out.join('\n'), 'utf8');
console.log('已写 ' + target + '（' + out.length + ' 行）');
