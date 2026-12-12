#!/usr/bin/env node
/**
 * 阶段 1.4：待迁清单（静态扫描 → docs/refactor/inventory.md）
 * 用「声明行 + 大括号配平」估算范围；跳过字符串/注释里的括号（粗粒度，够做计划用）。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const read = (f) => readFileSync(join(ROOT, f), 'utf8').split('\n');

function scan(lines) {
  const decl = /^(\s*)(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)|^(\s*)(?:export\s+)?(?:const|let)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?(?:function|\()/;
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = decl.exec(lines[i]);
    if (!m) continue;
    const indent = (m[1] ?? m[3] ?? '').length;
    const name = m[2] ?? m[4];
    let depth = 0, seen = false, end = i;
    for (let j = i; j < lines.length; j++) {
      const line = lines[j];
      for (const ch of line) {
        if (ch === '{') { depth++; seen = true; }
        else if (ch === '}') { depth--; }
      }
      if (seen && depth <= 0) { end = j; break; }
      if (!seen && j > i + 2) { end = j; break; } // 箭头函数无花括号：到空行为止
      end = j;
    }
    out.push({ name, start: i + 1, end: end + 1, size: end - i + 1, indent });
  }
  return out;
}

const PURE = /^(md|escape|normalize|parse|format|clip|slice|fmt|build|pick|to[A-Z]|is[A-Z]|has[A-Z]|safe|split|dedupe|render|calc|compute|hash|uuid|mask|strip|limit|truncate|at[A-Z]|first[A-Z]|segments)/;

function table(items, title, note) {
  const rows = items.slice().sort((a, b) => b.size - a.size);
  const total = rows.reduce((s, r) => s + r.size, 0);
  const hasTag = rows.some((r) => r.tag);
  const head = `| 名称 | 行范围 | 行数 |${hasTag ? ' 备注 |' : ''}`;
  const sep = `| --- | --- | ---: |${hasTag ? ' --- |' : ''}`;
  const body = rows.map((r) => `| ${r.name} | ${r.start}–${r.end} | ${r.size} |${hasTag ? ' ' + r.tag + ' |' : ''}`).join('\n');
  return `## ${title}\n\n${note ?? ''}\n\n共 ${rows.length} 个，合计 ${total} 行。\n\n${head}\n${sep}\n${body}\n`;
}

const out = ['# 待迁清单（阶段 1.4 自动生成）', '', '生成时间：' + new Date().toISOString(), '',
  '> 行范围 = 从声明行到大括号配平处（粗粒度估算，字符串里的括号会被误算，误差 ±几行）。', ''];

const idx = scan(read('plugins/surfcore/lib/index.js'));
out.push(table(idx, '`plugins/surfcore/lib/index.js`', '目标：≤300 行（装配 + 生命周期）。'));
out.push('');

const br = scan(read('src/bridge.js')).map((r) => ({ ...r, tag: PURE.test(r.name) ? '纯函数候选' : '含状态' }));
out.push(table(br, '`src/bridge.js`', '目标：≤200 行装配器。先搬纯函数候选。'));
out.push('');

const cl = scan(read('plugins/surfcore/lib/client.js'));
out.push(table(cl, '`plugins/surfcore/lib/client.js`', '目标：≤200 行（只做 tab 注册）。'));
out.push('');

const pure = br.filter((r) => r.tag === '纯函数候选');
const state = br.filter((r) => r.tag === '含状态');
out.push('## 搬运顺序建议\n');
out.push(`1. 纯函数候选 ${pure.length} 个（${pure.reduce((s, r) => s + r.size, 0)} 行）：无状态，搬了就跑测试。`);
out.push(`2. 有状态但边界清晰：${['loadConfig', 'loadState', 'atomicWriteJson', 'renameWithRetry', 'appendPublicFeed', 'segmentsToText', 'extractMediaFromSegments', 'describeCardJson', 'firstCardUrl'].filter((n) => br.some((r) => r.name === n)).join(' / ')}。`);
out.push(`3. 剩余 ${state.length} 个有状态函数按域归属（inbound / gate / send / wake / prompt / bili / voice）。`);
out.push('');

mkdirSync(join(ROOT, 'docs/refactor'), { recursive: true });
writeFileSync(join(ROOT, 'docs/refactor/inventory.md'), out.join('\n'), 'utf8');
console.log(`index ${idx.length} 项 / bridge ${br.length} 项（纯 ${pure.length}、有状态 ${state.length}）/ client ${cl.length} 项`);
console.log('bridge 最大的 5 个：' + br.sort((a, b) => b.size - a.size).slice(0, 5).map((r) => `${r.name}(${r.size})`).join(', '));
