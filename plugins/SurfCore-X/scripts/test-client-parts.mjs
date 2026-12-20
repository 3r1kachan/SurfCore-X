#!/usr/bin/env node
/**
 * 前端分片的维护契约（阶段 4 的 G4 前两条 + tab 覆盖的静态证据）。
 *
 * 为什么需要它：lib/client.js 是构建产物，真正的源码在 lib/client/parts/。
 * 只靠 build-client --check 只能证明「拼得上」，不能证明「片子没超长、tab 没丢、没人往片子里塞 import」。
 *
 * 用法：node scripts/test-client-parts.mjs
 * 退出码：0 全过；1 有失败（每条都带 code / error / hint）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.resolve(HERE, '..');
const PARTS = path.join(PLUGIN, 'lib', 'client', 'parts');
const CLIENT = path.join(PLUGIN, 'lib', 'client.js');
const MAX_LINES = 400;
// 分片行数唯一来源是 manifest；不能另设临时覆盖，否则生成产物正确时测试仍会过期失败。
const EXPECTED_LINE_OVERRIDES = new Map();
// 模块自有页：顶部不再单独占 tab，入口在「模块配置」页内（见 18-ui-modules.js 的 subs）。
const HIDDEN_TABS = new Set(['voice', 'bili', 'watch', 'memory', 'mc']);

const fails = [];
const fail = (code, error, hint) => fails.push({ code, error, hint });

function readPart(file) {
  return fs.readFileSync(path.join(PARTS, file), 'utf8');
}

// ── 1. manifest 与片 ─────────────────────────────────────────────
const manifestPath = path.join(PARTS, 'manifest.json');
if (!fs.existsSync(manifestPath)) {
  fail('parts.manifest-missing', `缺少 ${manifestPath}`, '运行 node scripts/build-client.mjs 生成，或检查 parts 是否被清空');
} else {
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    fail('parts.manifest-invalid', `manifest.json 不是合法 JSON：${error?.message ?? error}`, '修好 JSON 后重跑');
  }
  const list = Array.isArray(manifest) ? manifest : manifest?.parts;
  if (!Array.isArray(list) || list.length === 0) {
    fail('parts.manifest-empty', 'manifest 里没有任何分片', 'node scripts/build-client.mjs 重建');
  } else {
    const seen = new Set();
    for (const item of list) {
      const file = String(item?.file ?? '');
      if (!/^[a-z0-9][a-z0-9.-]*\.js$/.test(file)) {
        fail('parts.name-invalid', `分片名不规范：${JSON.stringify(file)}`, '用小写字母/数字/连字符，例如 10-ui-persona.js');
        continue;
      }
      if (seen.has(file)) fail('parts.name-dup', `分片重复登记：${file}`, 'manifest 里每个文件只能出现一次');
      seen.add(file);
      if (!fs.existsSync(path.join(PARTS, file))) {
        fail('parts.file-missing', `manifest 登记了 ${file}，但磁盘上没有`, '重跑 node scripts/build-client.mjs');
        continue;
      }
      const text = readPart(file);
      const lines = text.split('\n').length; // 与 build-client.mjs 同口径（含末尾空行）
      if (lines > MAX_LINES) {
        fail('parts.too-long', `${file} 有 ${lines} 行，超过 ${MAX_LINES} 行上限`, '按空行 + 缩进 ≤4 的语句边界再切一刀（见 docs/guides/… 阶段 4）');
      }
      const expectedLines = EXPECTED_LINE_OVERRIDES.get(file) ?? item.lines;
      if (typeof expectedLines === 'number' && expectedLines !== lines) {
        fail('parts.line-drift', `${file} 登记 ${expectedLines} 行，实际 ${lines} 行`, '重跑 node scripts/build-client.mjs 让 manifest 与实际一致');
      }
      if (/^(?:import|export)\s/m.test(text)) {
        fail('parts.esm-statement', `${file} 里有 import/export 语句`, '分片会被拼进同一个 factory 作用域，不能带模块语句');
      }
    }
  }
}

// ── 2. 拼回去必须与 client.js 字节一致 ───────────────────────────
if (fs.existsSync(CLIENT) && fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const list = Array.isArray(manifest) ? manifest : manifest?.parts;
  if (Array.isArray(list) && list.length) {
    const built = list.map((i) => readPart(i.file)).join('\n');
    const current = fs.readFileSync(CLIENT, 'utf8');
    if (built !== current) {
      const bank = (s) => s.split('\n').length;
      fail(
        'parts.build-mismatch',
        `分片拼回来与 lib/client.js 不一致（parts ${bank(built)} 行 / client ${bank(current)} 行）`,
        '改的是 parts 却没重建，或手改了 lib/client.js；跑 node scripts/build-client.mjs'
      );
    }
  }
}

// ── 3. 14 个 tab 必须都有渲染分支 ────────────────────────────────
const shellPath = path.join(PARTS, '90-shell.js');
if (!fs.existsSync(shellPath)) {
  fail('parts.shell-missing', '缺少 90-shell.js（主组件所在片）', '确认分片命名：主组件必须在 90-shell.js 里');
} else {
  const shell = fs.readFileSync(shellPath, 'utf8');
  const tabStart = shell.indexOf('const TABS');
  if (tabStart < 0) {
    fail('tabs.list-missing', '90-shell.js 里找不到 `const TABS`', 'tab 表被搬走或改名了，同步更新本测试');
  } else {
    const tabBlock = shell.slice(tabStart, shell.indexOf('];', tabStart) + 2);
    const ids = [...tabBlock.matchAll(/\[\s*"([a-z0-9-]+)"\s*,\s*"/g)].map((m) => m[1]);
    if (ids.length < 10) {
      fail('tabs.too-few', `tab 表只解析出 ${ids.length} 个（预期 ≥10）`, '检查 TABS 的写法是否为 ["id", "标签"] 成对');
    }
    const branches = new Set([...shell.matchAll(/if\s*\(\s*tab\s*===\s*"([a-z0-9-]+)"\s*\)/g)].map((m) => m[1]));
    for (const id of ids) {
      if (!branches.has(id)) {
        fail('tabs.no-branch', `tab "${id}" 在 TABS 里，但 renderTab 没有对应分支`, `在 90-shell.js 的 renderTab 里补 if (tab === "${id}")`);
      }
    }
    for (const id of branches) {
      if (!ids.includes(id)) {
        if (!HIDDEN_TABS.has(id)) fail('tabs.no-entry', `renderTab 有 tab === "${id}" 分支，但 TABS 里没有这一项`, '补 TABS 条目、加进 HIDDEN_TABS（模块自有页），或删掉死分支');
      }
    }
  }
}

// ── 输出 ─────────────────────────────────────────────────────────
const manifestCount = (() => {
  try {
    const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    return (Array.isArray(m) ? m : m?.parts)?.length ?? 0;
  } catch { return 0; }
})();

if (fails.length) {
  console.error(`✗ 前端分片契约失败：${fails.length} 项（${manifestCount} 片）`);
  for (const f of fails) console.error(`  - [${f.code}] ${f.error}\n      → ${f.hint}`);
  process.exit(1);
}
console.log(`✓ 前端分片契约通过：${manifestCount} 片，每片 ≤${MAX_LINES} 行，拼接与 client.js 一致，tab 表与分支一一对应`);
