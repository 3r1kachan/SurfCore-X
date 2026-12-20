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
// 插件目录在发布树里叫 surfcore，所以用相对 HERE 的路径，别写死目录名。
const PLUGIN_REL = path.relative(ROOT, PLUGIN).split(path.sep).join('/');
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
const registry = read(`${PLUGIN_REL}/lib/modules/registry.js`);
const mcpModules = read('src/mcp-modules.js');
const kernel = read(`${PLUGIN_REL}/lib/index.js`);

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

// ── 5.1 权限对齐 + sharedSafe（行为断言，不只是字符串）────────────
// registry 读了 DSH_HOME，所以必须先设环境变量再动态 import。
const tmpHome = fs.mkdtempSync(path.join(process.env.TEMP ?? '/tmp', 'sfc-perm-'));
process.env.DSH_HOME = tmpHome;
const reg = await import(`file://${path.join(PLUGIN, 'lib', 'modules', 'registry.js').replace(/\\/g, '/')}`);

const CAPS = ['qq', 'bili', 'llm', 'fs', 'shell', 'net'];
const capsDeclared = [...(reg.CAPABILITIES ?? [])];
if (capsDeclared.join(',') !== CAPS.join(',')) {
  fail('perm.capabilities-drift', `CAPABILITIES = ${JSON.stringify(capsDeclared)}，预期 ${JSON.stringify(CAPS)}`,
    '加能力要同时改 scopedCore 的 wrap 分支，否则模块拿到 undefined');
}
for (const c of CAPS) {
  if (!reg.PERMISSIONS?.has?.(c)) fail('perm.missing-capability', `PERMISSIONS 里没有能力 "${c}"`, '能力清单与 PERMISSIONS 必须对齐');
}
for (const f of ['state', 'sharedSafe']) {
  if (!reg.PERMISSIONS?.has?.(f)) fail('perm.missing-flag', `PERMISSIONS 里没有标记 "${f}"`, '标记类权限也要登记，否则 manifest 写了会被算成 unknownPermissions');
  if (!(reg.FLAG_PERMISSIONS ?? []).includes(f)) fail('perm.flag-list', `FLAG_PERMISSIONS 里没有 "${f}"`, '标记权限清单要与 PERMISSIONS 一致');
}
const capSet = new Set(CAPS);
const flagSet = new Set(reg.FLAG_PERMISSIONS ?? []);
if ([...capSet].some((x) => flagSet.has(x))) {
  fail('perm.overlap', 'CAPABILITIES 与 FLAG_PERMISSIONS 有重叠', '能力与标记不能同名，否则模块分不清是「拿到函数」还是「只是标记」');
}

const host = reg.createModuleHost({ getConfig: () => ({}) });
const scopedKeys = Object.keys(host.scopedCore({ id: 'probe', permissions: [] }) ?? {});
if (scopedKeys.sort().join(',') !== [...CAPS].sort().join(',')) {
  fail('perm.scoped-keys', `scopedCore 暴露的键 = ${JSON.stringify(scopedKeys)}，预期能力清单`, 'scopedCore 的返回键必须与 CAPABILITIES 一致');
}

const manifestWith = host.normalizeManifest({ id: 'probe-a', permissions: ['sharedSafe'] }, 'probe-a', path.join(tmpHome, 'a'), 'user');
const manifestWithout = host.normalizeManifest({ id: 'probe-b', permissions: [] }, 'probe-b', path.join(tmpHome, 'b'), 'user');
const manifestFlag = host.normalizeManifest({ id: 'probe-c', sharedSafe: true }, 'probe-c', path.join(tmpHome, 'c'), 'user');
if (manifestWith.sharedSafe !== true) fail('perm.shared-flag', 'permissions 里的 sharedSafe 没算出 sharedSafe:true', 'normalizeManifest 要兼容两种写法');
if (manifestWithout.sharedSafe !== false) fail('perm.shared-default', '没声明 sharedSafe 时默认值应为 false', '默认不安全才对（共享模式不串群）');
if (manifestFlag.sharedSafe !== true) fail('perm.shared-explicit', 'manifest.sharedSafe:true 没生效', '显式写法也要支持');

// ── 5.2 内置模块：能力提供者 + 面板描述 ─────────────────────────
const builtinDir = path.join(PLUGIN, 'modules', 'builtin');
if (!fs.existsSync(builtinDir)) {
  fail('builtin.dir-missing', '找不到 modules/builtin', '内置模块目录被挪走了？');
} else {
  const ids = fs.readdirSync(builtinDir).filter((d) => fs.existsSync(path.join(builtinDir, d, 'manifest.json')));
  if (ids.length < 4) fail('builtin.too-few', `内置模块只有 ${ids.length} 个（预期 ≥4）`, 'voice / bili / pet / memory 至少要齐');
  for (const id of ids) {
    const m = JSON.parse(fs.readFileSync(path.join(builtinDir, id, 'manifest.json'), 'utf8'));
    const where = `modules/builtin/${id}/manifest.json`;
    if (m.id !== id) fail('builtin.id-mismatch', `${where} 的 id 是 "${m.id}"，与目录名不一致`, 'id 必须等于目录名');
    if (Number(m.apiVersion) !== 1) fail('builtin.api-version', `${where} apiVersion 不是 1`, '模块 API 版本目前只支持 1');
    if (!Array.isArray(m.provides) || m.provides.length === 0) {
      fail('builtin.no-provides', `${where} 没声明 provides`, '内置模块要当「能力提供者」：写 provides: ["voice.tools"] 这类名字');
    }
    const sections = Array.isArray(m.panel?.sections) ? m.panel.sections : [];
    if (sections.length === 0) {
      fail('builtin.no-panel', `${where} 没有 panel.sections`, '面板描述决定设置页怎么分组展示配置项');
    }
    const perms = Array.isArray(m.permissions) ? m.permissions : [];
    const bad = perms.filter((p) => !reg.PERMISSIONS.has(p));
    if (bad.length) fail('builtin.unknown-permission', `${where} 用了不存在的权限 ${JSON.stringify(bad)}`, '权限只能是 registry.PERMISSIONS 里登记的');
    if (typeof m.sharedSafe !== 'boolean' && !perms.includes('sharedSafe')) {
      // 允许缺省（默认 false），但写错了类型要抓出来
      if (m.sharedSafe !== undefined) fail('builtin.shared-type', `${where} 的 sharedSafe 不是布尔`, '要么不写，要么写 true/false');
    }
  }
}

// ── 5.1b 共享模式的「允许跑」判定（G5 的 shared 覆盖）────────────
{
  // STATE_DIR = $DSH_HOME/surfcore，用户模块目录在它下面的 modules.user
  const userDir = path.join(tmpHome, 'surfcore', 'modules.user');
  const write = (id, manifest) => {
    fs.mkdirSync(path.join(userDir, id), { recursive: true });
    fs.writeFileSync(path.join(userDir, id, 'manifest.json'), JSON.stringify({ id, name: id, version: '1.0.0', apiVersion: 1, provides: ['probe.thing'], defaultEnabled: true, ...manifest }));
  };
  write('probe-safe', { permissions: ['sharedSafe'] });
  write('probe-unsafe', { permissions: [] });
  const h2 = reg.createModuleHost({ getConfig: () => ({}) });
  if (typeof h2.sharedEligible !== 'function') {
    fail('shared.no-method', 'ModuleHost 没有 sharedEligible()', '共享会话模式要靠它决定哪些模块能跑');
  } else {
    const res = h2.sharedEligible();
    if (!Array.isArray(res.eligible) || !Array.isArray(res.skipped)) {
      fail('shared.shape', `sharedEligible() 返回 ${JSON.stringify(res)}`, '必须返回 {eligible, skipped}');
    } else {
      if (!res.eligible.includes('probe-safe')) {
        fail('shared.missing-safe', `声明了 sharedSafe 的模块没进 eligible：${JSON.stringify(res.eligible)}`, 'sharedSafe 的判定要认 permissions 里的写法');
      }
      const unsafe = res.skipped.find((s) => s.id === 'probe-unsafe');
      if (!unsafe || unsafe.reason !== 'not-shared-safe') {
        fail('shared.lets-unsafe', `没声明 sharedSafe 的模块被放行或没记录原因：${JSON.stringify(res.skipped)}`, '默认不安全——未声明的模块不能被共享模式选中');
      }
    }
  }
}

// ── 输出 ───────────────────────────────────────────────────────
if (fails.length) {
  console.error(`✗ 阶段 5 契约失败：${fails.length} 项`);
  for (const f of fails) console.error(`  - [${f.code}] ${f.error}\n      → ${f.hint}`);
  process.exit(1);
}
console.log('✓ 阶段 5 契约通过：5.1 权限/能力对齐 + sharedSafe；5.2 内置模块 provides+panel；5.3 registerTool → tools.json → mcp-modules → /modules/_tool；5.4 selfcheck 9 项 + summary');
