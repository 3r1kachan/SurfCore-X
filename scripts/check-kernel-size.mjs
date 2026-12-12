#!/usr/bin/env node
/**
 * 内核体积门禁（阶段 2 出口判据 / 阶段 8 门禁的一部分）
 *
 * 目的：把「内核别再长回去」变成可执行的检查，而不是靠自觉。
 * 用法：
 *   node scripts/check-kernel-size.mjs            # 只报告
 *   node scripts/check-kernel-size.mjs --strict    # 超限即 exit 1（verify-refactor 用这个）
 *
 * 限额来源：docs/REFACTOR.md 阶段 2 出口判据。只允许下调，上调必须在 REFACTOR.md 写理由。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const STRICT = process.argv.includes('--strict');

/** 文件 → 限额（行） */
const LIMITS = [
  ['plugins/surfcore/lib/index.js', 3700, '内核装配层（阶段 2 前 3856 行）'],
  ['plugins/surfcore/lib/client.js', 7000, '设置页前端（大改在阶段 4）'],
  ['src/bridge.js', 17400, 'QQ 桥接（大改在阶段 3）'],
];

/** 单函数行数上限（超过就得进白名单并写理由） */
const FN_LIMIT = 260;
const FN_WHITELIST = new Map([
  ['main', 'bridge 的 main()：阶段 3 才拆，见 docs/REFACTOR.md'],
  ['startConsoleServer', 'bridge 的控制台服务：阶段 3 才拆'],
  ['handleIncoming', 'bridge 的入站主流程：阶段 3 才拆'],
  ['pumpMux', 'bridge 的 mux 泵：阶段 3 才拆'],
  ['loadConfig', 'bridge 的配置装载：阶段 3 才拆'],
  ['apply', '内核装配主体（DSH 只调 apply）：随 handler 外迁自然变短，不单独拆'],
  // 2026-12-12：apply 改名/拆成 applyBody 后名字对不上白名单，门禁开始报红。
  // 现在 applyBody 里已经没有业务 handler（全在 modules/ 与 lib/services/），剩下的是 40+ 个服务的
  // new + 依赖注入。继续拆的计划写在 docs/REFACTOR.md「未完成」，在那之前先按装配层豁免。
  ['applyBody', '内核装配主体：handler 已外迁，剩服务装配；拆分计划见 docs/REFACTOR.md「未完成」'],
  ['OverviewTab', '设置页概览标签：阶段 4 才拆'],
  ['VoiceTab', '设置页语音标签：阶段 4 才拆'],
  ['QQBIliWhaleSection', '设置页外壳：阶段 4 才拆'],
]);

function lineCount(file) {
  return fs.readFileSync(file, 'utf8').split('\n').length;
}

/** 粗粒度函数扫描：只认 `function name(` / `async function name(` 且有花括号块的 */
function scanFunctions(src) {
  const lines = src.split('\n');
  const out = [];
  lines.forEach((l, i) => {
    const m = /^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/.exec(l);
    if (!m) return;
    let depth = 0;
    let end = -1;
    for (let j = i; j < lines.length; j++) {
      for (const ch of lines[j]) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
      }
      if (depth === 0 && j > i) { end = j; break; }
    }
    if (end > 0) out.push({ name: m[1], start: i + 1, lines: end - i + 1 });
  });
  return out;
}

const problems = [];
const report = [];

for (const [rel, limit, why] of LIMITS) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) {
    problems.push(`缺少文件：${rel}`);
    continue;
  }
  const n = lineCount(file);
  const over = n > limit;
  report.push(`${over ? '✗' : '✓'} ${rel}：${n} 行（限额 ${limit}${over ? `，超 ${n - limit}` : ''}）— ${why}`);
  if (over) problems.push(`${rel} 超出限额 ${limit}（当前 ${n}）`);
}

for (const rel of ['plugins/surfcore/lib/index.js', 'src/bridge.js', 'plugins/surfcore/lib/client.js']) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) continue;
  const fns = scanFunctions(fs.readFileSync(file, 'utf8'));
  const big = fns.filter((f) => f.lines > FN_LIMIT).sort((a, b) => b.lines - a.lines);
  for (const f of big) {
    if (FN_WHITELIST.has(f.name)) continue;
    problems.push(`${rel} 的 ${f.name}() 有 ${f.lines} 行（>${FN_LIMIT}），未在白名单——拆分或补理由`);
  }
  const top = [...fns].sort((a, b) => b.lines - a.lines).slice(0, 3)
    .map((f) => `${f.name}(${f.lines})`).join(' ');
  report.push(`· ${rel} 最大函数：${top || '—'}`);
}

console.log(report.join('\n'));
if (problems.length) {
  console.log(`\n问题 ${problems.length} 项：`);
  for (const p of problems) console.log(`  ✗ ${p}`);
  if (STRICT) process.exit(1);
} else {
  console.log('\n内核体积门禁：通过');
}
