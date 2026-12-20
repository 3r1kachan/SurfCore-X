/**
 * 构建 SurfCore-X 便携整包（Windows x64）：
 *   dist/portable/SurfCore-X-<version>-win-x64/
 *     SurfCore-X.exe            ← Electron 运行时（把 electron.exe 改名）
 *     resources/app/            ← 应用负载（main.cjs + host + renderer + src + plugins + node_modules + runtime/node/node.exe + vendor/llbot）
 *     resources/app/vendor/llbot/ ← 内置 LLBot v9.0.13 CLI 底座（GPL-2.0，见 vendor/llbot/README.md 与 LICENSE；运行数据不随包）
 *     SurfCore-X.bat            ← 双击启动
 *     使用说明.md
 *   dist/SurfCore-X-<version>-win-x64.zip
 *
 * 独立模式（脱离 DSH）负载：src/agent/、src/qq-runtime/、dsh/agent-presets/、本地 MCP 入口
 * （src/mcp-*.js）都在 src/、dsh/ 整树拷贝里；node_modules 整棵拷贝提供 @modelcontextprotocol/sdk、
 * zod、js-yaml 等依赖。第 5.1 步对它们逐项自检（缺了直接失败，不静默产出残包）。
 *
 * 安全红线：白名单拷贝，绝不带上用户的 config.json / state / 记忆 / 角色 / 人格 / 日志 / 桥接会话。
 * 运行：node scripts/build-portable.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
const VERSION = String(pkg.version || '0.0.0');
const NAME = `SurfCore-X-${VERSION}-win-x64`;
const DIST = path.join(REPO, 'dist');
const OUT = path.join(DIST, 'portable', NAME);
const ZIP = path.join(DIST, `${NAME}.zip`);

function fail(msg, hint = '') {
  console.error(`[build-portable] 失败：${msg}${hint ? `\n  → ${hint}` : ''}`);
  process.exit(1);
}
function exists(p) { try { return fs.existsSync(p); } catch { return false; } }
function copyDir(src, dest, filter) {
  fs.cpSync(src, dest, {
    recursive: true,
    dereference: true,
    filter: (p) => {
      const rel = path.relative(src, p).replace(/\\/g, '/');
      const base = path.basename(p);
      if (base === '.git' || base === 'node_modules' || base === '.DS_Store') return false;
      if (/\.bak(-|\.|$)/i.test(base)) return false;
      if (/(^|\/)(config\.json|config\.local\.json|wake-requester\.json)$/.test(rel)) return false;
      if (/(^|\/)(state|characters|memory)(\/|$)/.test(rel)) return false;
      if (base.endsWith('.log')) return false;
      return filter ? filter(rel, p) : true;
    },
  });
}

// 1) 渲染包（desktop/renderer/bundle.js）
console.log('[build-portable] 构建桌面渲染包…');
try {
  execFileSync(process.execPath, [path.join(REPO, 'desktop', 'scripts', 'build-renderer.mjs')], { cwd: REPO, stdio: 'inherit' });
} catch (error) {
  fail('渲染包构建失败', '先 cd desktop && npm install；再重试', error);
}

// 2) 前置检查
const electronDist = path.join(REPO, 'desktop', 'node_modules', 'electron', 'dist');
if (!exists(path.join(electronDist, 'electron.exe'))) {
  fail('Electron 运行时缺失（desktop/node_modules/electron/dist/electron.exe）', '先 cd desktop && node node_modules/electron/install.js');
}
const bundledNode = path.join(REPO, 'desktop', 'runtime', 'node', 'node.exe');
if (!exists(bundledNode)) {
  fail('随包 Node 运行时缺失（desktop/runtime/node/node.exe）', '下载 Node 22 win-x64 zip 摊平解压到 desktop/runtime/node/');
}
const rendererDir = path.join(REPO, 'desktop', 'renderer');
for (const f of ['index.html', 'bundle.js', 'bundle.css', 'favicon-32.png']) {
  if (!exists(path.join(rendererDir, f))) fail(`渲染产物缺失：desktop/renderer/${f}`);
}
const brandingDir = path.join(REPO, 'desktop', 'branding');
for (const f of ['icon.ico', 'icon-256.png', 'favicon-32.png']) {
  if (!exists(path.join(brandingDir, f))) fail(`品牌图标资产缺失：desktop/branding/${f}`, '运行 node scripts/build-branding.py 重新生成或检查仓库资产是否完整');
}
// 内置 LLBot 底座（desktop/vendor/llbot）：整包进 app/vendor/llbot，宿主 desktop/host/llbot.mjs 按
// appRoot/vendor/llbot/cli 解析。缺件直接失败，不产出「看起来有、实际起不来」的残包。
const vendorLLBotSrc = path.join(REPO, 'desktop', 'vendor', 'llbot');
for (const rel of ['LICENSE', 'README.md', 'cli/LuckyLillia.cmd', 'cli/bin/llbot/llbot.js', 'cli/bin/llbot/llbot-core.js', 'cli/bin/llbot/package.json']) {
  if (!exists(path.join(vendorLLBotSrc, ...rel.split('/')))) {
    fail(`内置 LLBot 底座缺失：desktop/vendor/llbot/${rel}`, '确认 desktop/vendor/llbot 是完整的 v9.0.13 CLI 包（含 LICENSE 与 README.md）');
  }
}
// 运行数据/日志绝不能从开发机误打进发行包（LLBot 的 data/ 只在用户机器上首次启动时生成）。
for (const rel of ['cli/data', 'cli/logs', 'cli/bin/llbot/data', 'cli/bin/llbot/logs']) {
  if (exists(path.join(vendorLLBotSrc, ...rel.split('/')))) {
    fail(`desktop/vendor/llbot/${rel} 是运行期数据，不应存在于待打包的底座目录`, '把该目录移出 desktop/vendor/llbot（运行数据由管理器落在 <数据根>/state/llbot/）后重试');
  }
}

// 3) 全新输出目录
console.log(`[build-portable] 输出目录：${OUT}`);
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'resources', 'app'), { recursive: true });

// 4) Electron 运行时（改名 exe；保留 dist 里除 default_app.asar 之外的东西）
for (const entry of fs.readdirSync(electronDist)) {
  if (entry === 'default_app.asar') continue;
  const src = path.join(electronDist, entry);
  const dest = path.join(OUT, entry === 'electron.exe' ? 'SurfCore-X.exe' : entry);
  if (entry === 'resources') {
    fs.mkdirSync(dest, { recursive: true });
    for (const r of fs.readdirSync(src)) {
      if (r === 'default_app.asar') continue;
      fs.cpSync(path.join(src, r), path.join(dest, r), { recursive: true, dereference: true });
    }
    continue;
  }
  fs.cpSync(src, dest, { recursive: true, dereference: true });
}

// 5) 应用负载
const app = path.join(OUT, 'resources', 'app');
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({
  name: 'surfcore-x-desktop',
  productName: 'SurfCore-X',
  version: VERSION,
  description: 'SurfCore-X 独立桌面控制台',
  main: 'main.cjs',
  private: true,
}, null, 2));
fs.copyFileSync(path.join(REPO, 'desktop', 'main.cjs'), path.join(app, 'main.cjs'));
// main.cjs 直接 require 的同级模块（preload 与 SnowLuma 内嵌宿主）也要进包；
// 漏拷时 Electron 启动即 ERR_MODULE_NOT_FOUND，必须在打包阶段就拦住。
for (const f of ['preload.cjs', 'embed-snowluma.cjs']) {
  if (!exists(path.join(REPO, 'desktop', f))) fail(`桌面主进程依赖缺失：desktop/${f}`, '检查 desktop/ 源码是否完整');
  fs.copyFileSync(path.join(REPO, 'desktop', f), path.join(app, f));
}
fs.cpSync(path.join(REPO, 'desktop', 'host'), path.join(app, 'host'), { recursive: true });
// 内置 LLBot CLI 底座：原样整包（含 LICENSE/README）复制到 app/vendor/llbot/cli。
// 资源路径与宿主解析一致：便携态 appRoot = resources/app → appRoot/vendor/llbot/cli。
// 注意不能走 copyDir（它会过滤 node_modules，而 LLBot CLI 的 bin/llbot/node_modules 是它自带的依赖）。
fs.mkdirSync(path.join(app, 'vendor'), { recursive: true });
fs.cpSync(vendorLLBotSrc, path.join(app, 'vendor', 'llbot'), { recursive: true, dereference: true });
fs.mkdirSync(path.join(app, 'renderer'), { recursive: true });
for (const f of ['index.html', 'bundle.js', 'bundle.css', 'favicon-32.png']) fs.copyFileSync(path.join(rendererDir, f), path.join(app, 'renderer', f));
// 品牌资产（窗口图标 + 界面 logo 来源）随 app 进包，供 main.cjs 的 BrowserWindow.icon 使用。
fs.cpSync(brandingDir, path.join(app, 'branding'), { recursive: true, dereference: true });

for (const dir of ['src', 'tools', 'assets']) {
  if (exists(path.join(REPO, dir))) fs.cpSync(path.join(REPO, dir), path.join(app, dir), { recursive: true, dereference: true });
}
if (exists(path.join(REPO, 'scripts'))) copyDir(path.join(REPO, 'scripts'), path.join(app, 'scripts'));
// dsh/ 含 agent 预设；用带过滤的拷贝，跳过 *.bak* 备份和日志（备份里可能残留个人人设文本）
if (exists(path.join(REPO, 'dsh'))) copyDir(path.join(REPO, 'dsh'), path.join(app, 'dsh'));
// plugins：跳过 docs/ 与 tests/（仓库文档不随分发包走）；配置/状态类文件一律不拷。
// 跳过 junction（plugins/surfcore 只是 SurfCore-X 的别名，dereference 拷贝会重复/递归）。
fs.mkdirSync(path.join(app, 'plugins'), { recursive: true });
for (const ent of fs.readdirSync(path.join(REPO, 'plugins'), { withFileTypes: true })) {
  if (ent.isSymbolicLink()) continue;
  copyDir(path.join(REPO, 'plugins', ent.name), path.join(app, 'plugins', ent.name), (rel) => !/(^|\/)(docs|tests)(\/|$)/.test(rel));
}
// 依赖：生产依赖整棵树
console.log('[build-portable] 拷贝 node_modules…');
fs.cpSync(path.join(REPO, 'node_modules'), path.join(app, 'node_modules'), { recursive: true, dereference: true });
// 随包 node.exe
fs.mkdirSync(path.join(app, 'runtime', 'node'), { recursive: true });
fs.copyFileSync(bundledNode, path.join(app, 'runtime', 'node', 'node.exe'));
// 5.0) 内置 LLBot 底座进包自检：可执行入口、许可证、版本与「不带运行数据」四件事都要核对。
{
  const copiedCli = path.join(app, 'vendor', 'llbot', 'cli');
  for (const rel of ['bin/llbot/llbot.js', 'bin/llbot/llbot-core.js', 'bin/llbot/package.json', 'bin/llbot/webui']) {
    if (!exists(path.join(copiedCli, ...rel.split('/')))) fail(`内置 LLBot 底座没有完整进包：vendor/llbot/cli/${rel}`, '检查 build-portable.mjs 的 vendor/llbot 拷贝逻辑');
  }
  for (const rel of ['LICENSE', 'README.md']) {
    if (!exists(path.join(app, 'vendor', 'llbot', rel))) fail(`内置 LLBot 的 ${rel} 没有进包`, 'desktop/vendor/llbot 必须带 LICENSE 与 README.md（GPL-2.0 合规）');
  }
  let llbotVersion = '';
  try { llbotVersion = String(JSON.parse(fs.readFileSync(path.join(copiedCli, 'bin', 'llbot', 'package.json'), 'utf8')).version || ''); } catch { /* 上面已检查存在性 */ }
  if (!llbotVersion) fail('进包后的内置 LLBot package.json 缺少 version', '重新拉取完整的 desktop/vendor/llbot/cli');
  for (const rel of ['cli/data', 'cli/logs', 'cli/bin/llbot/data', 'cli/bin/llbot/logs']) {
    if (exists(path.join(app, 'vendor', 'llbot', ...rel.split('/')))) fail(`发行包里出现了 LLBot 运行数据：vendor/llbot/${rel}`, '清理 desktop/vendor/llbot 后再打包');
  }
  console.log(`[build-portable] 内置 LLBot ${llbotVersion} 已进包（vendor/llbot/cli，含 LICENSE/README，无运行数据）`);
}
// 首次运行的种子配置（用户真实 config.json 不在白名单里）
fs.copyFileSync(path.join(REPO, 'config.example.json'), path.join(app, 'config.example.json'));
// 空目录：用户数据由首次运行生成
fs.mkdirSync(path.join(app, 'roles'), { recursive: true });
fs.mkdirSync(path.join(app, 'state'), { recursive: true });
// NOTE: 根 package.json 不能拷到 app 根 —— 它会覆盖上面生成的 Electron 壳 package.json
// （根包没有 main 字段，Electron 会去找 index.js → ERR_MODULE_NOT_FOUND）。
// 插件自己的 package.json 在 plugins/<id>/package.json，不受影响。
for (const f of ['README.md', 'README.en.md', 'RULES.md', 'LICENSE', 'package-lock.json']) {
  if (exists(path.join(REPO, f))) fs.copyFileSync(path.join(REPO, f), path.join(app, f));
}

// 5.1) 独立模式（脱离 DSH）负载自检
//   src/、dsh/ 是整树拷贝，src/agent、src/qq-runtime、src/mcp-*.js、dsh/agent-presets 会被自动带上；
//   这里逐项钉住，防止以后把整树拷贝改窄时静默漏包。src/qq-runtime 还在实现中：源码里根本没有该目录时
//   只提示、不算失败；一旦落盘就必须进包。
const optionalDirs = ['src/agent', 'src/qq-runtime', 'dsh/agent-presets'];
for (const rel of optionalDirs) {
  const srcDir = path.join(REPO, ...rel.split('/'));
  const destDir = path.join(app, ...rel.split('/'));
  if (!exists(srcDir)) {
    console.log(`[build-portable] 独立模式：源码暂无 ${rel}/，跳过`);
    continue;
  }
  if (!exists(destDir)) fail(`独立模式目录没有进包：${rel}/`, 'src/、dsh/ 的整树拷贝逻辑被改窄了？');
  if (rel === 'dsh/agent-presets') {
    // copyDir 会过滤 *.bak* / 日志；过滤后必须仍能找到 preset 入口 agent.cordis.yml
    const usable = fs.readdirSync(destDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && exists(path.join(destDir, e.name, 'agent.cordis.yml')));
    if (usable.length === 0) fail('随包 dsh/agent-presets/ 里没有任何可用 preset（agent.cordis.yml）', '检查仓库 dsh/agent-presets 或 build-portable.mjs 的过滤规则');
    console.log(`[build-portable] 独立模式：dsh/agent-presets/ 进包 ${usable.length} 个 preset（${usable.map((e) => e.name).join(', ')}）`);
  } else {
    console.log(`[build-portable] 独立模式：${rel}/ 已进包`);
  }
}
// 本地 MCP 入口：独立模式的 MCP 客户端直接拉起这些脚本，入口及其依赖都要在包内可解析。
// 以源码 src/mcp-*.js 为准（当前含 mcp-snowluma-safe.js、mcp-social.js 等 6 个），逐个核对在不在包里。
const srcMcpDir = path.join(REPO, 'src');
const mcpEntries = exists(srcMcpDir)
  ? fs.readdirSync(srcMcpDir).filter((f) => /^mcp-.*\.js$/.test(f)).map((f) => `src/${f}`)
  : [];
if (mcpEntries.length === 0) console.log('[build-portable] 独立模式：源码暂无 src/mcp-*.js，跳过 MCP 入口自检');
for (const rel of mcpEntries) {
  if (!exists(path.join(app, ...rel.split('/')))) fail(`MCP 入口没有进包：${rel}`, 'src/ 的整树拷贝逻辑被改窄了？');
}
if (mcpEntries.length > 0) console.log(`[build-portable] 独立模式：MCP 入口进包 ${mcpEntries.length} 个（${mcpEntries.join(', ')}）`);
// 随包 node_modules 必须能解析到独立模式用到的 npm 依赖
for (const rel of ['@modelcontextprotocol/sdk/package.json', 'zod/package.json', 'js-yaml/package.json']) {
  if (!exists(path.join(app, 'node_modules', ...rel.split('/')))) {
    fail(`随包 node_modules 缺少依赖：${rel.replace(/\/package\.json$/, '')}`, '在仓库根 npm install（确认 node_modules 是完整安装）后重试');
  }
}
// ws 不是现有依赖：只有 src/qq-runtime 真的 import 'ws' 时才强制要求它（OneBot 后端可能用 WebSocket）。
const qqRuntimeDir = path.join(REPO, 'src', 'qq-runtime');
if (exists(qqRuntimeDir)) {
  const wsImporters = [];
  const scanDir = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) { scanDir(p); continue; }
      if (!/\.(?:m?js|cjs|ts)$/.test(ent.name)) continue;
      const text = fs.readFileSync(p, 'utf8');
      if (/(?:from\s*|import\s*\(?\s*|require\s*\(\s*)['"]ws['"]/.test(text)) wsImporters.push(path.relative(REPO, p).replace(/\\/g, '/'));
    }
  };
  scanDir(qqRuntimeDir);
  if (wsImporters.length > 0) {
    if (!exists(path.join(app, 'node_modules', 'ws', 'package.json'))) {
      fail(`src/qq-runtime 依赖 npm 包 ws（${wsImporters.join(', ')}），但随包 node_modules 里没有 ws`,
        '在仓库根执行 npm install ws（并写入 package.json 的 dependencies），再重跑 node scripts/build-portable.mjs');
    }
    console.log(`[build-portable] 独立模式：src/qq-runtime 使用 ws（${wsImporters.join(', ')}），已随包`);
  }
}

// 6) 启动脚本 + 使用说明
fs.writeFileSync(path.join(OUT, 'SurfCore-X.bat'), [
  '@echo off',
  'chcp 65001 >nul',
  'cd /d "%~dp0"',
  'start "" "%~dp0SurfCore-X.exe" %*',
  '',
].join('\r\n'), 'utf8');
fs.writeFileSync(path.join(OUT, '使用说明.md'), `# SurfCore-X ${VERSION} 便携版

双击 **SurfCore-X.bat**（或 SurfCore-X.exe）启动桌面控制台。

- 这是便携整包：程序、配置、记忆、角色、桥接状态全部在**当前文件夹**里，换电脑把整个文件夹拷走即可。
- 首次启动会把 config.example.json 复制成 config.json。可选 QQ 后端：\`llbot\`（新安装默认，**本包自带 LLBot v9.0.13 CLI 底座并自动拉起**，不需要你另装 LLBot；配置/数据在 \`resources/app/state/llbot/\`）| \`legacy-snowluma\`（需本机自行安装 SnowLuma，不随包分发）| \`external-onebot\`（自装 OneBot 11）| \`mock\`。
- 内置 LLBot 的 **OneBot 11 与 NT Protocol 插件不随包分发**：首次启动后到「QQ 桥接」页点「打开 WebUI」→ 插件市场安装并启用；QQ 登录需在官方 QQ 客户端完成并按插件要求填写 Auth Token（本程序不伪造免登录）。插件未安装时状态会如实显示并给出下一步。
- 内置 LLBot 的自动拉起可在 config.json 的 \`qq.llbot.autoStart\` 关掉（\`false\`），WebUI 首选端口是 \`qq.llbot.webuiPort\`（默认 3080，被占用会自动顺延探测 20 个端口）；运维/测试可设环境变量 \`SURFCORE_SKIP_AUTOSTART=1\` 跳过全部后端自动拉起。既有配置若为 \`legacy-snowluma\` 不会被自动迁移，可在 QQ 桥接页切换后端。
- 不含任何他人的 QQ 配置、记忆、人格或登录凭据；角色/人格由你首次启动后自己建。
- 主页面顶部的快捷开关（Pills）可启停 QQ 桥接 / QQ 语音 / MC 操控等；「QQ 桥接」页签按 \`qq.backend\` 显示：内置 LLBot 生命周期管理（启动/停止/重启/打开 WebUI/查看日志，只管理本程序自己拉起的 LLBot 进程）、SnowLuma 可选后端的管理页（需本机自行安装 SnowLuma），或外部 OneBot 后端横幅；切换后端并保存后需重启 QQ 桥接生效。
- 关闭窗口即退出桌面控制台；QQ 桥接若已启动会在后台继续运行（需要时在界面里停止）。

数据目录：\`resources/app/\`（config.json、state/、roles/、characters/ 等）。
`, 'utf8');

// 6.1) 给打包出的 exe 嵌入品牌图标（纯 Node + Windows 自带 PowerShell P/Invoke，无额外依赖）。
//   patch-exe-icon.mjs 自己会备份/校验/幂等；构建产物每次都是全新的 exe，所以用 --no-backup 避免 dist 里多一份 250MB 备份。
{
  const exePath = path.join(OUT, 'SurfCore-X.exe');
  const iconScript = path.join(REPO, 'scripts', 'patch-exe-icon.mjs');
  const icoPath = path.join(brandingDir, 'icon.ico');
  if (!exists(exePath)) fail('打包产物缺少 SurfCore-X.exe，无法嵌入应用图标');
  try {
    execFileSync(process.execPath, [iconScript, exePath, '--ico', icoPath, '--no-backup'], { cwd: REPO, stdio: 'inherit' });
    execFileSync(process.execPath, [iconScript, exePath, '--check'], { cwd: REPO, stdio: 'inherit' });
  } catch (error) {
    fail('嵌入 exe 图标失败', '检查 scripts/patch-exe-icon.mjs 输出；若 SurfCore-X.exe 正在运行请先完全退出') ;
  }
  console.log('[build-portable] 已嵌入 SurfCore-X.exe 图标（7 帧 ICO，校验通过）');
}

// 7) 自检：禁止夹带用户数据
const banned = [
  path.join(app, 'config.json'),
  path.join(app, 'state', 'bridge.lock'),
  path.join(app, 'state', 'llbot'),
  path.join(app, 'characters'),
  path.join(app, 'roles', 'default'),
  path.join(app, 'vendor', 'llbot', 'cli', 'data'),
  path.join(app, 'vendor', 'llbot', 'cli', 'logs'),
];
for (const b of banned) {
  if (exists(b)) fail(`包里出现了不应分发的东西：${b}`, '检查 build-portable.mjs 白名单');
}

// 8) 打 zip（bsdtar，Win10+ 自带）
console.log('[build-portable] 压缩 zip…');
fs.rmSync(ZIP, { force: true });
try {
  execFileSync('tar.exe', ['-a', '-c', '-f', ZIP, '-C', path.join(DIST, 'portable'), NAME], { cwd: DIST, stdio: 'inherit' });
} catch (error) {
  fail('打包 zip 失败', String(error?.message || error));
}
const sizeMB = (fs.statSync(ZIP).size / 1024 / 1024).toFixed(1);
console.log(`[build-portable] 完成：${ZIP}（${sizeMB} MB）`);
