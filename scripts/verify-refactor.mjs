#!/usr/bin/env node
/**
 * 重构期统一验证：node scripts/verify-refactor.mjs [--fast]
 *  - 语法：src/ plugins/ scripts/ 下所有 .js/.mjs/.cjs
 *  - JSON：全仓（跳过 node_modules/state/backup/dist/release/audio/_backups）
 *  - 测试：上游移植 15 条 + 模块 2 条（--fast 时只跑模块 2 条）
 * 退出码 0 = 全绿。
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
// 插件目录在仓库里叫 SurfCore-X，在发布树里叫 surfcore（发布版保留原名以兼容 121 处相对引用）。
const PLUGIN_DIR_ABS = ['SurfCore-X', 'surfcore']
  .map((name) => join(ROOT, 'plugins', name))
  .find((dir) => existsSync(join(dir, 'scripts', 'build-client.mjs')))
  || join(ROOT, 'plugins', 'SurfCore-X');
const SKIP = new Set(['node_modules', '.git', 'state', 'backup', 'logs', 'audio', 'tmp', 'release', 'dist', '.npm-cache', '_backups', '__pycache__']);
const fast = process.argv.includes('--fast');

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    // 前端源码分片是「同一作用域的片段」，单独 node --check 必然报「Unexpected end of input」，
    // 它们的一致性由 build-client.mjs --check 保证，不走语法门禁。
    if (e.isDirectory()) { if (e.name === 'parts' && p.includes(join('lib', 'client'))) continue; walk(p, out); }
    else out.push(p);
  }
  return out;
}

const files = walk(ROOT);
const js = files.filter((f) => ['.js', '.mjs', '.cjs'].includes(extname(f)));
const json = files.filter((f) => extname(f) === '.json');

let bad = 0;
const problems = [];

for (const f of js) {
  if (f.includes('node_modules')) continue;
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (e) {
    bad++;
    problems.push(`语法 ${relative(ROOT, f)} :: ${String(e.stderr || e.message).split('\n').find((l) => l.includes('Error')) ?? ''}`);
  }
}

for (const f of json) {
  try {
    JSON.parse(readFileSync(f, 'utf8'));
  } catch (e) {
    bad++;
    problems.push(`JSON ${relative(ROOT, f)} :: ${e.message}`);
  }
}

const TESTS = fast
  ? ['plugins/surfcore/scripts/test-modules.mjs', 'plugins/surfcore/scripts/test-modules-route.mjs']
  : [
      'plugins/surfcore/scripts/test-modules.mjs',
      'plugins/surfcore/scripts/test-modules-route.mjs',
      'scripts/test-safe-text.mjs',
      'scripts/test-qq-at.mjs',
      'scripts/test-group-policy.mjs',
      'scripts/test-command-spam.mjs',
      'scripts/test-wake-policy.mjs',
      'scripts/test-outbox.mjs',
      'scripts/test-model-options.mjs',
      'scripts/test-dsh-model-follow.mjs',
      'scripts/test-schema-volatile.mjs',
      'scripts/test-session-map.mjs',
      'scripts/test-action-planner.mjs',
      'scripts/test-context-snapshot.mjs',
      'scripts/test-persona-wake-injection.mjs',
      'scripts/test-dsh-health.mjs',
      'scripts/test-token-budget.mjs',
      'plugins/surfcore/scripts/test-client-parts.mjs',
      'plugins/surfcore/scripts/test-module-selfcheck.mjs',
      // 阶段 6：共享会话（一个 DSH 会话服务多个 QQ 群）的审计守卫 / 快照 scope / 解绑契约。
      'plugins/surfcore/scripts/test-shared-session.mjs',
      // 阶段 7：配置 schemaVersion 迁移 + state version 迁移 + 「全部参数」schema 表单。
      'plugins/surfcore/scripts/test-config-migrate.mjs',
    ];

let passed = 0;
let skipped = 0;
const failed = [];
for (const t of TESTS) {
  try {
    statSync(join(ROOT, t));
  } catch {
    failed.push(`${t}（文件不存在）`);
    continue;
  }
  try {
    execFileSync(process.execPath, [t], { cwd: ROOT, stdio: 'pipe' });
    passed++;
  } catch (e) {
    const out = String(e.stdout || '') + String(e.stderr || '');
    // 发布树不带 node_modules（仓库不提交依赖），需要三方包的测试在那边跑不起来。
    // 这不是代码问题，跳过并说清原因，避免「发布版永远红着一条」误导复核者。
    if (/ERR_MODULE_NOT_FOUND|Cannot find package/.test(out)) {
      skipped++;
      continue;
    }
    failed.push(t);
    const line = out.split('\n').find((l) => /AssertionError|Error:|失败|必须/.test(l));
    if (line) problems.push(`${t} :: ${line.trim().slice(0, 200)}`);
  }
}

console.log(`语法/JSON 问题：${bad}`);

// 内核体积门禁（阶段 2 出口判据；阶段 8 的门禁之一）
let sizeOk = true;
try {
  const out = execFileSync(process.execPath, ['scripts/check-kernel-size.mjs', '--strict'], { cwd: ROOT, stdio: 'pipe' });
  const line = String(out).split('\n').find((l) => l.includes('内核体积门禁'));
  if (line) console.log(line.trim());
} catch (e) {
  sizeOk = false;
  const out = String(e.stdout || '');
  const lines = out.split('\n').filter((l) => l.trim().startsWith('✗')).slice(0, 6);
  problems.push(...lines.map((l) => '内核体积 :: ' + l.trim().slice(0, 200)));
  console.log('内核体积门禁：未通过');
}

// 前端构建一致性门禁（阶段 4 出口判据）：lib/client.js 必须等于 parts 的拼接结果
let clientOk = true;
try {
  execFileSync(process.execPath, ['scripts/build-client.mjs', '--check'], {
    cwd: PLUGIN_DIR_ABS,
    stdio: 'pipe',
  });
  console.log('前端构建一致性：client.js 与 parts 一致');
} catch (e) {
  clientOk = false;
  const out = String(e.stderr || e.stdout || '').split('\n').filter((l) => l.trim()).slice(0, 3);
  problems.push(...out.map((l) => '前端构建 :: ' + l.trim().slice(0, 200)));
  console.log('前端构建一致性：不一致（先跑 node plugins/SurfCore-X/scripts/build-client.mjs）');
}

console.log(
  `测试：${passed} 通过 / ${failed.length} 失败` + (skipped ? ` （${skipped} 条跳过：发布树没有 node_modules，跑不了需要三方包的测试）` : ''),
);
for (const p of problems.slice(0, 25)) console.log('  - ' + p);
if (failed.length) console.log('失败清单：' + failed.join(', '));
process.exit(bad === 0 && sizeOk && clientOk && failed.length === 0 ? 0 : 1);
