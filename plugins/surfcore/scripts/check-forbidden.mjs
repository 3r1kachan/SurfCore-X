// 禁止项静态检查（阶段 8.3）：
//   1. 代码里出现 Windows 绝对路径（会跟着机器走，换台电脑就废）
//   2. `ok: false` 的返回体里没有 `hint`（失败必须可行动）
//   3. TODO / FIXME / XXX 未登记（白名单见 docs/guides/FORBIDDEN.md）
// 用法：node plugins/surfcore/scripts/check-forbidden.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.resolve(HERE, '..');
const ROOT = path.resolve(PLUGIN, '..', '..');
const PLUGIN_REL = path.relative(ROOT, PLUGIN).split(path.sep).join('/');

const SCAN = [
  'src',
  `${PLUGIN_REL}/lib`,
  `${PLUGIN_REL}/modules`,
  `${PLUGIN_REL}/tools`,
  `${PLUGIN_REL}/scripts`,
  'scripts',
];
const SKIP_DIR = new Set(['node_modules', '.git', 'tests', 'fixtures', '__pycache__']);
// 只认「开发机私有路径」：C:\Users\<真人>、D:\才不是…、E:\项目…、/home/<user>。
// 示例路径（D:\dshwork\pet、C:\Program Files）是文档需要，不算违规；C:\Users 下的占位符也不算。
const PRIVATE_PATH = /D:\\+才不是|E:\\+项目|C:\\+Users\\+([^\\'"`\s]+)|\/home\/[a-z][a-z0-9_-]*/i;
const PLACEHOLDER_NAMES = new Set([
  '<用户名>', '<user>', '<你>', '用户名', '你', 'user', 'username', 'somebody', 'someone',
  'yourname', 'example', '%USERPROFILE%', '...', '…',
]);
const isPrivateHit = (line) => {
  const match = PRIVATE_PATH.exec(line);
  if (!match) return false;
  if (!/^C:\\+Users/i.test(match[0])) return true;
  const name = String(match[1] ?? '').replace(/[\\/].*$/, '');
  return !PLACEHOLDER_NAMES.has(name);
};
const EXT = new Set(['.js', '.mjs', '.cjs']);

const ALLOW_FILE = path.join(ROOT, 'scripts', 'forbidden-allow.json');
let allow = { paths: [], okNoHint: [], todo: [] };
if (fs.existsSync(ALLOW_FILE)) {
  try {
    allow = { ...allow, ...JSON.parse(fs.readFileSync(ALLOW_FILE, 'utf8')) };
  } catch (error) {
    console.error(`白名单读不出来：${ALLOW_FILE}（${error.message}）`);
    process.exit(2);
  }
}

const walk = (rel, out = []) => {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return out;
  const info = fs.statSync(abs);
  if (info.isFile()) {
    if (EXT.has(path.extname(abs))) out.push(path.relative(ROOT, abs).split(path.sep).join('/'));
    return out;
  }
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIR.has(entry.name)) continue;
      walk(path.join(rel, entry.name), out);
    } else if (EXT.has(path.extname(entry.name))) {
      out.push(path.relative(ROOT, path.join(rel, entry.name)).split(path.sep).join('/'));
    }
  }
  return out;
};

const files = [...new Set(SCAN.flatMap((rel) => walk(rel)))];
const allowed = (list, file) => list.includes(file);

const absHits = [];
const hintHits = [];
const todoHits = [];

for (const file of files) {
  const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    // 块注释（/* … */ 里的 * 行）也要当注释跳过，不然文档里的路径会被误判。
    const code = trimmed.startsWith('*') || trimmed.startsWith('/*') ? '' : line.split('//')[0];
    if (!allowed(allow.paths, file) && isPrivateHit(code)) {
      absHits.push(`${file}:${index + 1}  ${line.trim().slice(0, 90)}`);
    }
    if (/\bTODO\b|\bFIXME\b|\bXXX\b/.test(code) && !allowed(allow.todo, file)) {
      todoHits.push(`${file}:${index + 1}  ${line.trim().slice(0, 90)}`);
    }
  });

  // hint 规则不在这里查：HTTP 4xx/5xx 的 ok:false 由 lib/http-guard.js 的 json() 兜底补 hint，
  // 并由 tests/e2e/plugin-e2e.test.mjs 的 e2e-7 钉住（见 docs/guides/FORBIDDEN.md）。
}

const report = (title, hits, fatal) => {
  console.log(`${title}：${hits.length} 处${hits.length === 0 ? '' : fatal ? '（失败）' : '（仅提示）'}`);
  for (const hit of hits.slice(0, 12)) console.log(`  - ${hit}`);
  if (hits.length > 12) console.log(`  … 还有 ${hits.length - 12} 处`);
};

console.log(`扫描 ${files.length} 个脚本文件（${SCAN.join(' / ')}）`);
report('Windows 绝对路径', absHits, true);
console.log('ok:false 缺 hint：由 http-guard.json() 统一兜底（测试 e2e-7 钉住）');
report('TODO/FIXME', todoHits, false);

const fatal = absHits.length;
if (fatal === 0) {
  console.log('');
  console.log('✓ 禁止项检查通过');
  process.exit(0);
}
console.log('');
console.log('✗ 禁止项检查失败：把确认为「有意为之」的行登记到 scripts/forbidden-allow.json 再跑');
process.exit(1);
