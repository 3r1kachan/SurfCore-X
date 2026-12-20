// 桌面渲染层「四页签 + 人格页 + 主页面 Pills + QQ 桥接页」静态契约校验（不依赖 Playwright / 浏览器）。
// 只读文件，不启动服务、不写用户数据；构建产物新鲜度只做 mtime 比较。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const main = read('desktop/renderer/main.jsx');
const html = read('desktop/renderer/index.html');
const cssOnly = html.replace(/\/\*[\s\S]*?\*\//g, ''); // 去掉注释再断言，避免注释里的旧写法干扰
const bridge = read('desktop/renderer/qq-bridge.jsx');
const bundlePath = path.join(ROOT, 'desktop/renderer/bundle.js');

let bad = 0;
const ok = (cond, name, extra = '') => {
  if (cond) console.log(`  OK   ${name}${extra ? ' — ' + extra : ''}`);
  else { bad++; console.log(`  FAIL ${name}${extra ? ' — ' + extra : ''}`); }
};

console.log('## 四页签（主页面 / 人格 / QQ 桥接 / 设置）');
const tabs = [...main.matchAll(/\{\s*id:\s*'([a-z]+)',\s*label:\s*'([^']+)'\s*\}/g)].map((m) => m[1] + ':' + m[2]);
ok(JSON.stringify(tabs) === JSON.stringify(['dashboard:主页面', 'persona:人格', 'qqbridge:QQ 桥接', 'settings:设置']), 'TABS 顺序与文案（人格在主页面与 QQ 桥接之间）', tabs.join(' | '));
ok(/className="sc-tabs"[^>]*data-active=\{tab\}/.test(main), 'tablist 带 data-active={tab}');
ok(/aria-selected=\{tab === t\.id\}/.test(main), '页签带 aria-selected');
ok(/useState\('dashboard'\)/.test(main), '默认页签是 dashboard');

console.log('## Pills 搬到主页面顶部');
const bar = main.indexOf('className="sc-pills-bar"');
const pillsUse = main.indexOf('<Pills refreshTick={refreshTick} />');
const dashUse = main.indexOf('<Dashboard refreshTick={refreshTick} ');
ok(bar > 0 && pillsUse > bar && dashUse > pillsUse, 'Pills 在主页面分支、Dashboard 之前', `bar@${bar} pills@${pillsUse} dash@${dashUse}`);
ok(/aria-label="快捷开关"/.test(main), 'Pills 容器带 aria-label="快捷开关"');
const settingsFn = main.slice(main.indexOf('function SettingsView('), main.indexOf('class RenderBoundary'));
ok(settingsFn.length > 0 && !/<Pills/.test(settingsFn), 'SettingsView 内不再渲染 Pills');
ok(settingsFn.includes('QQBIliWhaleSection'), 'SettingsView 仍渲染插件 QQBIliWhaleSection（设置页原内容保留）');
ok(/function SettingsView\(\{ kind = '设置页', initialTab, tabIds, hideNav = false \}\)/.test(settingsFn), 'SettingsView 接受 kind / initialTab / tabIds / hideNav 并按入口透传');
ok(/function Pills\(\{ refreshTick = 0 \}\)/.test(main) && /tickRef\.current === refreshTick/.test(main), 'Pills 仍响应 refreshTick');
ok(/getJson\(`\$\{API\}\/services`\)/.test(main) && /getJson\(`\$\{API\}\/mc\/status`\)/.test(main) && /getJson\(`\$\{API\}\/app\/modules`\)/.test(main),
  'Pills 数据来源 /services + /mc/status + /app/modules（不硬编码开关）');
ok(/postJson\(`\$\{API\}\/desktop\/snowluma\/\$\{action\}`/.test(main)
  && /postJson\(`\$\{API\}\/services`, \{ id, action \}\)/.test(main)
  && /postJson\(`\$\{API\}\/mc\/\$\{action\}`/.test(main),
  'Pills SnowLuma 走宿主端点，其余服务走 /services 与 /mc');
ok(/className="sc-err"/.test(main) && /setLoadErr/.test(main) && /setErr/.test(main), 'Pills 失败可见（.sc-err，加载失败与操作失败都显示）');

console.log('## 设置页保持挂载 + 新页响应 refreshTick');
ok(/className="sc-settings-wrap"[^>]*display:\s*tab === 'settings' \? 'flex' : 'none'/.test(main), '设置页 display:none 切换（不卸载）');
ok(/settingsVisited/.test(main) && /if \(next === 'settings'\) setSettingsVisited\(true\)/.test(main), '设置页首次打开后才挂载（之前不挂）');
ok(/setTab\(next\)/.test(main) && !/setSettingsVisited\(false\)/.test(main), '离开设置页不重置 visited（未保存修改保留）');
ok(/<QqBridgePage refreshTick=\{refreshTick\} \/>/.test(main), 'QQ 桥接页收到 refreshTick');
ok(/setRefreshTick\(\(n\) => n \+ 1\)/.test(main), '刷新按钮只递增 refreshTick（不卸载页面）');
ok(/主页面（含顶部快捷开关）与 QQ 桥接页立即重新拉取状态/.test(main), '刷新按钮 title 覆盖新页语义');

console.log('## 人格页（角色 / 目的）复用插件 CharactersTab / PurposeTab');
ok(/const \[personaVisited, setPersonaVisited\] = useState\(false\)/.test(main)
  && /if \(next === 'persona'\) setPersonaVisited\(true\)/.test(main)
  && !/setPersonaVisited\(false\)/.test(main), '人格页首次打开后才挂载，离开不重置 visited（保留未保存修改）');
ok(/className="sc-settings-wrap" data-page="persona" style=\{\{ display: tab === 'persona' \? 'flex' : 'none' \}\}/.test(main), '人格页 display:none 切换（不卸载）');
ok(/<SettingsView kind="人格页" initialTab=\{personaTab\} tabIds=\{\['characters', 'purpose'\]\} hideNav \/>/.test(main), '人格页只显示 characters / purpose 两个插件页签');
ok(/aria-label="人格分类"/.test(main) && /setPersonaTab\('characters'\)/.test(main) && /setPersonaTab\('purpose'\)/.test(main), '人格页顶部子导航只有 角色 / 目的');
ok(/const \[personaTab, setPersonaTab\] = useState\('characters'\)/.test(main), '人格页默认子页是 角色');
const shellPart = read('plugins/SurfCore-X/lib/client/parts/90-shell.js');
ok(/function QQBIliWhaleSection\(\{ initialTab, tabIds, hideNav \} = \{\}\)/.test(shellPart), '插件 QQBIliWhaleSection 接受 initialTab / tabIds / hideNav');
ok(/const SETTINGS_HIDDEN_TABS = \["characters", "purpose", "companion"\];/.test(shellPart)
  && /const DEFAULT_SETTINGS_TABS = TABS\.filter\(\(\[id\]\) => !SETTINGS_HIDDEN_TABS\.includes\(id\)\);/.test(shellPart), '设置页默认可见页签 = TABS 去掉 角色/目的/陪伴（不删 TABS 条目）');
ok((shellPart.match(/tabs: visibleTabs/g) ?? []).length === 2 && /visibleIds\.includes\(initialTab\)/.test(shellPart), '两处 SettingsNavigation 都只传可见页签；非法 initialTab 回退到首个可见页');
ok(/hideNav \? null : h\(SettingsNavigation/.test(shellPart), '人格页隐藏插件内部标签条（避免与顶部 角色/目的 子导航重复）');
const purposePart = read('plugins/SurfCore-X/lib/client/parts/07-ui-purpose.js');
ok(!purposePart.includes('设置页「陪伴」页可试一句') && purposePart.includes('顶部「人格」页'), '过时的「陪伴」文案已改为指向顶部人格页');

console.log('## index.html：4 段滑块 / 样式 / 降级');
ok(/\.sc-tabs\[data-active="dashboard"\]\s*\{\s*--sc-tab-index:\s*0;\s*\}/.test(html)
  && /\.sc-tabs\[data-active="persona"\]\s*\{\s*--sc-tab-index:\s*1;\s*\}/.test(html)
  && /\.sc-tabs\[data-active="qqbridge"\]\s*\{\s*--sc-tab-index:\s*2;\s*\}/.test(html)
  && /\.sc-tabs\[data-active="settings"\]\s*\{\s*--sc-tab-index:\s*3;\s*\}/.test(html), 'data-active 四段映射到 --sc-tab-index 0/1/2/3');
ok(/width:\s*calc\(\(100% - 15px\) \/ 4\)/.test(html), '滑块宽度按 4 列百分比计算（随容器宽度变化）');
ok(/translateX\(calc\(var\(--sc-tab-index, 0\) \* \(100% \+ 3px\)\)\)/.test(html), '滑块位移按索引与自身宽度计算');
ok(!/translateX\((81|162)px\)/.test(cssOnly), '已移除写死的 2 页签 translateX(81px/162px)');
ok(/grid-auto-flow:\s*column;\s*grid-auto-columns:\s*1fr/.test(html), '页签容器等宽四列网格');
ok(/width:\s*360px;\s*box-sizing:\s*border-box/.test(html) && /@media \(max-width: 860px\) \{\s*\.sc-tabs \{ width: 300px; \}/.test(html) && /@media \(max-width: 650px\)[\s\S]*?\.sc-tabs \{ width: min\(300px, 100%\); \}/.test(html),
  '四页签容器宽屏 360px、窄屏 300px / min(300px,100%) 不溢出');
ok(/\.sc-settings-wrap \.qbw-app \.qbw-tabs \{ gap: 6px; padding: 6px 12px 0; scroll-padding-inline: 12px; \}/.test(html)
  && /\.sc-settings-wrap \.qbw-app \.qbw-body \{ padding-inline: 12px; \}/.test(html), '设置页标签条：左右 12px 留白与内容左对齐、间距 6px（选择器覆盖窄屏容器查询）');
ok(!/\.qbw-tabs\s*\{[^}]*padding:\s*0/.test(html), 'index.html 没有把设置页标签条内边距重置为 0');
ok(/\.sc-pills-bar\s*\{/.test(html), '主页面 Pills 容器样式存在');
ok(/\.sc-qqbridge\s*\{/.test(html) && /\.sc-qqbridge-grid\s*\{/.test(html), 'QQ 桥接页样式存在（卡片 / 网格）');
ok(/\.sc-qqbridge-console-note/.test(html) && /\.sc-qqbridge-roadmap/.test(html), 'QQ 桥接页控制台说明 / 预留分区样式存在');
ok(/@media \(prefers-reduced-motion: reduce\)/.test(html) && /transition-duration: 0\.001ms !important/.test(html), 'prefers-reduced-motion 降级保留');
ok(/\.sc-tabs::before[\s\S]*?transition:\s*transform calc\(0\.32s \* var\(--sc-motion-speed/.test(html), '滑块过渡动效保留（并跟随动画程度）');
ok(html.includes('button[title^="点击停止 SnowLuma 网关"]') && html.includes('.sc-settings-wrap div:has('),
  '桌面设置页隐藏旧版 BridgePills（限定在 .sc-settings-wrap 内，不改 plugins/）');
const htmlOpen = (html.match(/<div\b/g) ?? []).length;
const htmlClose = (html.match(/<\/div>/g) ?? []).length;
ok(htmlClose >= htmlOpen, 'index.html 静态 div 标签大致配平', `open ${htmlOpen} / close ${htmlClose}`);
const styleOpen = (html.match(/<style\b/g) ?? []).length;
const styleClose = (html.match(/<\/style>/g) ?? []).length;
ok(styleOpen === 1 && styleClose === 1, 'index.html 只有 1 个 <style> 块（未被补丁截断）');

console.log('## qq-bridge：SnowLuma 整合页（入口 + 纯逻辑 + 组件 + 分区面板）');
const qqDir = path.join(ROOT, 'desktop/renderer/qq-bridge');
const qqFiles = ['model.js', 'widgets.jsx', 'backend-model.js', 'backend.jsx', 'panels-overview.jsx', 'panels-config.jsx', 'panels-ops.jsx', 'panels-system.jsx'];
const qqSrc = Object.fromEntries(qqFiles.map((f) => [f, fs.readFileSync(path.join(qqDir, f), 'utf8')]));
const allUi = [bridge, qqSrc['backend-model.js'], qqSrc['backend.jsx'], qqSrc['widgets.jsx'], qqSrc['panels-overview.jsx'], qqSrc['panels-config.jsx'], qqSrc['panels-ops.jsx'], qqSrc['panels-system.jsx']].join('\n');
const model = qqSrc['model.js'];
ok(/export function QqBridgePage\(\{ refreshTick = 0 \}\)/.test(bridge), '导出 QqBridgePage({ refreshTick })');
ok(/data-qqbridge-page="1"/.test(bridge), '页面根节点带 data-qqbridge-page（可被静态/集成测试定位）');
ok(bridge.includes('callGet(getJson, `${API}/desktop/snowluma/status`)') && bridge.includes("slGet('/status')") && bridge.includes("callGet(getJson, `${API}/services`)") && bridge.includes("callGet(getJson, `${API}/dashboard`)"),
  '状态来自宿主 SnowLuma 状态 + /snowluma/status + /services + /dashboard');
ok(bridge.includes("title: '读取 SnowLuma 状态失败'") && bridge.includes('setActionError(') && bridge.includes('<ErrorBlock error={actionError.error} />'),
  '读取/启动失败都进入错误面板（宿主要求的字面锚点保留）');
ok(/role="alert"/.test(qqSrc['widgets.jsx']) && /className="sc-error-panel sc-qqbr-error"/.test(qqSrc['widgets.jsx']) && /hint/.test(qqSrc['widgets.jsx']), '失败可见：统一错误面板（标题 + code + hint + 下一步）');
ok(/export function errInfo/.test(qqSrc['widgets.jsx']) && /describeError\(cause/.test(qqSrc['widgets.jsx']) && /describeError/.test(model), '异常经 describeError 转成 {code,title,error,hint,next} 展示（不吞异常）');
const subIds = [...model.matchAll(/\{\s*id:\s*'([a-z]+)',\s*label:\s*'([^']+)'\s*\}/g)].map((m) => m[1]);
ok(JSON.stringify(subIds) === JSON.stringify(['overview', 'accounts', 'processes', 'logs', 'debug', 'settings', 'updates', 'webui']), 'QQ 桥接 8 个子页签（总览/账号配置/进程注入/日志/调试/系统设置/更新与备份/官方 WebUI）', subIds.join(' | '));
ok(/GATED_TABS = \['accounts', 'processes', 'logs', 'debug', 'settings', 'updates'\]/.test(model), '受保护分区在未认证时显示登录引导而非隐藏（AuthGate）');
ok(qqFiles.every((f) => f === 'model.js' || !/import .*from '\.\.\//.test(qqSrc[f]) || /from '\.\.\/api\.js'/.test(qqSrc[f])) && !/from '\.\.\/\.\.\//.test(allUi), '新组件只依赖 renderer/api.js 与同目录模块');
ok(bridge.includes("slGet('/status')") && /SL_API = '\/dsh-surfcore\/api\/snowluma'/.test(qqSrc['widgets.jsx']), 'SnowLuma 管理接口统一走 /dsh-surfcore/api/snowluma/*');
ok(!/api\/qqbridge|\/qqbridge\//.test(allUi), '不引用 /qqbridge/* 旧规划路径');
ok(!/扫码/.test(allUi), '没有虚假 QQ 扫码引导（QQ 登录走官方客户端，SnowLuma 管理员登录是密码 + 可选 TOTP）');
ok(!/<iframe\b/i.test(allUi), '不嵌入 iframe（SnowLuma WebUI X-Frame-Options: DENY）；官方 WebUI 走 WebContentsView 内嵌接口或系统浏览器');
ok(/window\.open\(url, '_blank', 'noopener,noreferrer'\)/.test(qqSrc['panels-overview.jsx']) && /openExternal\(\)/.test(qqSrc['panels-overview.jsx']), '官方 WebUI 兜底：openExternal / window.open（系统浏览器）');
ok(!/https?:\/\/(127\.0\.0\.1|localhost):\d+/.test(allUi), 'QQ 桥接前端无硬编码主机:端口');
ok(/pickEmbedApi/.test(qqSrc['panels-system.jsx']) && /setBounds\(/.test(qqSrc['panels-system.jsx']) && /ResizeObserver/.test(qqSrc['panels-system.jsx']) && /addEventListener\('scroll', schedule, true\)/.test(qqSrc['panels-system.jsx']), '内嵌官方 WebUI：只用 preload 暴露的 snowlumaEmbed（open/setBounds/hide/reload/onState），滚动与尺寸变化同步位置');
ok(/SnowLuma 管理员登录/.test(qqSrc['widgets.jsx']) && /不是 QQ 登录/.test(qqSrc['widgets.jsx']) && /SNOWLUMA_TOTP_REQUIRED/.test(qqSrc['widgets.jsx']) && /SNOWLUMA_LOCKED/.test(qqSrc['widgets.jsx']) && /formatCountdown/.test(qqSrc['widgets.jsx']), '管理员登录：密码 + TOTP/恢复码 + 锁定倒计时，并明确 ≠ QQ 登录');
ok(/export function AuthGate/.test(qqSrc['widgets.jsx']) && /data-qqbr-gate="auth"/.test(qqSrc['widgets.jsx']) && /去登录 SnowLuma 管理员/.test(qqSrc['widgets.jsx']), 'AuthGate：未登录分区可见且有登录引导');
ok(/export function ConfirmButton/.test(qqSrc['widgets.jsx']) && /role="alertdialog"/.test(qqSrc['widgets.jsx']) && /buildConfigPatch/.test(qqSrc['panels-config.jsx']) && /verifySavedPatch/.test(qqSrc['panels-config.jsx']), '写操作二次确认（ConfirmButton）；配置只提交改动字段并回读校验');
ok(/visibilityState === 'hidden'/.test(qqSrc['widgets.jsx']) && /setInterval/.test(qqSrc['widgets.jsx']) && /seq !== seqRef\.current/.test(qqSrc['widgets.jsx']), '轮询：页面隐藏时跳过 + 序号防竞态');
ok(/normalizeActions/.test(qqSrc['panels-ops.jsx']) && /type === 'write'/.test(model) && /confirm = true/.test(qqSrc['panels-ops.jsx']) && /类型未知/.test(qqSrc['panels-ops.jsx']), '调试：写动作高风险 + confirm:true；类型未知禁用');
ok(/OFFICIAL_ONLY/.test(qqSrc['panels-system.jsx']) && /修改管理员密码/.test(qqSrc['panels-system.jsx']) && /TOTP/.test(qqSrc['panels-system.jsx']) && /备份导出 \/ 导入/.test(qqSrc['panels-system.jsx']), '改密/TOTP/备份导入导出/更新重启只读引导官方 WebUI');

console.log('## 构建产物');
ok(fs.existsSync(bundlePath), 'desktop/renderer/bundle.js 已生成');
const bundle = fs.existsSync(bundlePath) ? fs.readFileSync(bundlePath, 'utf8') : '';
// esbuild 会把 JSX 里的中文转成 \uXXXX，用 ASCII 标记确认新页在 bundle 里。
ok(bundle.includes('data-qqbridge-page') && bundle.includes('sc-qqbr-bands') && bundle.includes('sc-qqbr-embed-frame'),
  'bundle.js 含新的 QQ 桥接页（data-qqbridge-page / sc-qqbr-bands / sc-qqbr-embed-frame）');
ok(bundle.includes('sc-pills-bar') && bundle.includes('sc-tabs') && bundle.includes('data-page'), 'bundle.js 含主页面 Pills 容器、四页签与人格页代码');
const bt = fs.statSync(bundlePath).mtimeMs;
for (const rel of ['desktop/renderer/main.jsx', 'desktop/renderer/qq-bridge.jsx', 'desktop/renderer/dashboard.jsx', 'desktop/renderer/layout-grid.js', 'desktop/renderer/api.js', ...qqFiles.map((f) => 'desktop/renderer/qq-bridge/' + f)]) {
  ok(bt >= fs.statSync(path.join(ROOT, rel)).mtimeMs, `bundle.js 比 ${path.basename(rel)} 新（先跑构建再跑本测试）`);
}

console.log(bad === 0 ? '\n全部通过' : `\n${bad} 项失败`);
if (bad > 0) process.exit(1);
