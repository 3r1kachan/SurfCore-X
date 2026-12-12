#!/usr/bin/env node
/**
 * 阶段 5 的契约测试（模块系统升级）：
 *   5.3 `registerTool` ↔ `mcp-modules`：注册的工具必须能出现在 tools.json 的 definitions 里，
 *       并被 src/mcp-modules.js 读出来暴露给模型；调用要回到 `/modules/_tool`。
 *   5.4 统一的自检端点 `/modules/<id>/selfcheck`：每个失败项都要带 code + hint（错误可行动）。
 *
 * 为什么是静态契约：这两条都在「插件进程 ↔ MCP 进程」的边界上，
 * 单测跑不起来一个真的 DSH；但边界上的字段名/路径一旦漂移就会静默失效，
 * 所以钉死「谁写、谁读、走哪个 URL、字段叫什么」。
 *
 * 用法：node plugins/SurfCore-X/scripts/test-module-selfcheck.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.resolve(HERE, '..');
const ROOT = path.resolve(PLUGIN, '..', '..');

const fails = [];
const fail = (code, error, hint) => fails.push({ code, error, hint });
const read = (rel) => {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return null;
  return fs.readFileSync(abs, 'utf8');
};
const need = (text, re, code, error, hint) => {
  if (text == null) return;
  if (!re.test(text)) fail(code, error, hint);
};

// ── 5.3 registerTool ↔ mcp-modules ──────────────────────────────
const registry = read('plugins/SurfCore-X/lib/modules/registry.js');
const mcpModules = read('src/mcp-modules.js');
const kernel = read('plugins/SurfCore-X/lib/index.js');

if (registry == null) fail('files.registry-missing', '找不到 lib/modules/registry.js', '确认插件目录名（SurfCore-X）');
if (mcpModules == null) fail('files.mcp-missing', '找不到 src/mcp-modules.js', 'MCP 侧文件被删了？看 docs/guides/MODULES.md §模块自带工具');
if (kernel == null) fail('files.kernel-missing', '找不到 lib/index.js', '确认插件目录');

// 写端：registry 把模块注册的工具塞进快照
need(registry, /definitions/, 'contract.no-definitions', 'registry.js 的 toolsSnapshot 没有输出 definitions 字段', '模块自带工具靠它传给 MCP 侧');
need(registry, /callTool\s*\(/, 'contract.no-calltool', 'registry.js 没有 callTool 方法', 'MCP 侧调用要回到插件里执行工具');
need(registry, /registerTool/, 'contract.no-registertool', 'registry.js 没有 registerTool', '看 docs/guides/MODULES.md §ctx.registerTool');

// 读端：mcp-modules 读 tools.json、按 definitions 注册、把调用 POST 回插件
need(mcpModules, /definitions/, 'contract.mcp-no-definitions', 'src/mcp-modules.js 没读 tools.json 的 definitions', '模块工具就暴露不出来');
need(mcpModules, /\/modules\/_tool/, 'contract.mcp-no-endpoint', 'src/mcp-modules.js 没把调用发到 /modules/_tool', '检查 MCP_CALL_PATH 之类的常量');
need(mcpModules, /sendToolListChanged/, 'contract.mcp-no-refresh', 'src/mcp-modules.js 没发 tools/list_changed', '工具表热刷新会失效（要重启整个 MCP 才能看到新工具）');
need(mcpModules, /tools\.json/, 'contract.mcp-no-snapshot-file', 'src/mcp-modules.js 没读 tools.json', '快照文件是插件 ↔ MCP 的唯一契约');

// 内核：/_tool 路由存在；错误码由 registry 给（内核只透传 code/hint）
need(kernel, /\/_tool/, 'contract.kernel-no-tool-route', '内核没注册 /modules/_tool 路由', 'MCP 侧调用会 404');
need(kernel, /code:\s*error\?\.code\s*\?\?\s*'module\.tool-failed'/, 'contract.kernel-swallow-code', '内核的 /_tool 没有透传 registry 给的 code', '被吞成通用错误后前端就看不出「工具不存在」');
need(registry, /module\.tool-not-found/, 'contract.no-tool-not-found', 'registry.callTool 没有 module.tool-not-found', '调用不存在工具时必须可行动（带 code/hint）');

// ── 5.4 selfcheck 端点 ─────────────────────────────────────────
if (kernel) {
  need(kernel, /rest === '\/selfcheck'/, 'contract.no-selfcheck', '内核没有 /modules/<id>/selfcheck 分支', '阶段 5.4 要求统一自检端点');
  const CHECKS = [
    'manifest', 'apiVersion', 'enabled', 'running', 'blockers',
    'config', 'customTools', 'routes', 'lastError',
  ];
  for (const name of CHECKS) {
    need(kernel, new RegExp(`add\\('${name}'`), `contract.selfcheck-missing-${name}`, `selfcheck 少了 ${name} 这一项`, '自检项要和阶段 5.4 的清单一致');
  }
  need(kernel, /summary:\s*\{\s*passed/, 'contract.selfcheck-no-summary', 'selfcheck 响应没有 summary.passed/failed/total', '设置页要据此显示「n 项通过 / m 项失败」');
  need(kernel, /checks,/, 'contract.selfcheck-no-checks', 'selfcheck 响应没有 checks 数组', '前端按项渲染');
  // 每一项都要能给出下一步：检查 add(...) 的签名里确实落了 code/hint 参数
  need(kernel, /const add = \(name, ok, detail, code = '', hint = ''\)/, 'contract.selfcheck-add-signature', 'selfcheck 的 add() 没有 code/hint 形参', '失败项必须带 code + hint');
}

// ── 输出 ───────────────────────────────────────────────────────
if (fails.length) {
  console.error(`✗ 阶段 5 契约失败：${fails.length} 项`);
  for (const f of fails) console.error(`  - [${f.code}] ${f.error}\n      → ${f.hint}`);
  process.exit(1);
}
console.log('✓ 阶段 5 契约通过：registerTool → tools.json.definitions → mcp-modules（含 list_changed）→ /modules/_tool；selfcheck 9 项 + summary');
