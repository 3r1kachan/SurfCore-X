/**
 * 发布清单的 CRLF 容错（Windows 检出会把 blob 的 LF 转成 CRLF，旧校验会把这当成"不符"）
 *
 * 覆盖：
 *   1) 清单写的是 LF 内容的 sha256，目录里是 CRLF 的同内容 → 应判"一致"（换行归一类）
 *   2) 内容真的不同 → 仍判"不符"并 exit 1
 *   3) 文件缺失 → 判"缺失"并 exit 1
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 清单脚本在仓库根的 scripts/ 下（插件的 scripts/ 只是测试与构建）
const script = path.resolve(root, '..', '..', 'scripts', 'release-manifest.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sfc-manifest-'));
let failed = 0;

function ok(name) { console.log(`  ✓ ${name}`); }
function bad(name, detail) { console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); failed += 1; }
function sha(text) { return crypto.createHash('sha256').update(text, 'binary').digest('hex'); }

function runVerify(dir, manifestPath) {
  const r = execFileSync(process.execPath, [script, '--verify', dir], {
    encoding: 'utf8',
    env: { ...process.env, SURFCORE_MANIFEST: manifestPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { code: 0, out: r };
}
function runVerifyLoose(dir, manifestPath) {
  try {
    return runVerify(dir, manifestPath);
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}
function writeManifest(files) {
  const p = path.join(tmp, `manifest-${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(p, JSON.stringify({ schemaVersion: 1, version: 'test', source: 'test', generatedAt: new Date().toISOString(), files }, null, 2));
  return p;
}

// 1) CRLF 归一
{
  const dir = path.join(tmp, 'crlf');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'a.js'), 'const a = 1;\r\nconst b = 2;\r\n');
  const manifest = writeManifest({ 'a.js': sha('const a = 1;\nconst b = 2;\n') });
  const r = runVerifyLoose(dir, manifest);
  if (r.code === 0 && /换行归一 1/.test(r.out)) ok('CRLF 检出按 LF 归一后判一致');
  else bad('CRLF 归一应通过', `exit ${r.code} / ${r.out.trim().split('\n').slice(0, 2).join(' | ')}`);
}

// 2) 内容真的不同
{
  const dir = path.join(tmp, 'diff');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'a.js'), 'const a = 999;\n');
  const manifest = writeManifest({ 'a.js': sha('const a = 1;\n') });
  const r = runVerifyLoose(dir, manifest);
  if (r.code === 1 && /不符 1/.test(r.out)) ok('内容不同的文件仍判不符');
  else bad('内容不同应失败', `exit ${r.code} / ${r.out.trim().split('\n')[0]}`);
}

// 3) 文件缺失
{
  const dir = path.join(tmp, 'missing');
  fs.mkdirSync(dir, { recursive: true });
  const manifest = writeManifest({ 'nope.js': sha('x\n') });
  const r = runVerifyLoose(dir, manifest);
  if (r.code === 1 && /缺失 1/.test(r.out)) ok('缺失文件判缺失');
  else bad('缺失应失败', `exit ${r.code} / ${r.out.trim().split('\n')[0]}`);
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `\n✗ 发布清单 CRLF 容错：${failed} 项失败` : '\n✓ 发布清单 CRLF 容错全部通过');
process.exit(failed ? 1 : 0);
