// QQ 桥接页服务端渲染冒烟测试（esbuild 打包 → react-dom/server renderToStaticMarkup）。
// 目的：证明管理员未登录时所有分区都能渲染、受保护分区显示登录引导、页面没有虚假 QQ 登录入口。
// 不启动服务、不联网、不写用户数据（只在系统临时目录写一个打包产物，结束即删）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rendererDir = path.join(ROOT, 'desktop/renderer');
const esbuild = await import(pathToFileURL(path.join(ROOT, 'desktop/node_modules/esbuild/lib/main.js')).href);

let bad = 0;
const ok = (cond, name, extra = '') => {
  if (cond) console.log(`  OK   ${name}`);
  else { bad++; console.log(`  FAIL ${name}${extra ? ' — ' + extra : ''}`); }
};

const entry = `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QqBridgePage } from './qq-bridge.jsx';
import { SnowLumaLogin, ConfirmButton, AuthGate, ErrorBlock } from './qq-bridge/widgets.jsx';
import { AccountsPanel } from './qq-bridge/panels-config.jsx';
import { ProcessesPanel, LogsPanel, DebugPanel } from './qq-bridge/panels-ops.jsx';
import { SettingsPanel, UpdatesPanel, WebuiPanel } from './qq-bridge/panels-system.jsx';
import { describeError } from './qq-bridge/model.js';
import { NativeMode, NativeCapabilities } from './qq-bridge/native/state.jsx';
import { normalizeNativeCapabilities } from './qq-bridge/backend-model.js';

const r = (el) => renderToStaticMarkup(el);
const noop = () => {};
const out = {};
out.page = r(<QqBridgePage refreshTick={0} />);
out.login = r(<SnowLumaLogin sl={{ installed: true, running: true }} onSuccess={noop} submit={async () => ({ ok: true, data: {} })} />);
out.passwordChangeError = r(<ErrorBlock error={describeError({ code: 'SNOWLUMA_PASSWORD_CHANGE_REQUIRED', error: 'must change', hint: '' }, '登录失败')} />);
out.lockedError = r(<ErrorBlock error={describeError({ code: 'SNOWLUMA_LOCKED', error: 'too many attempts', hint: '' }, '登录失败')} />);
out.accountsGate = r(<AccountsPanel authed={false} onGoLogin={noop} />);
out.processesGate = r(<ProcessesPanel authed={false} onGoLogin={noop} />);
out.logsGate = r(<LogsPanel authed={false} onGoLogin={noop} />);
out.debugGate = r(<DebugPanel authed={false} onGoLogin={noop} />);
out.settingsGate = r(<SettingsPanel authed={false} onGoLogin={noop} onGoTab={noop} embedApi={null} webuiUrl="" />);
out.updatesGate = r(<UpdatesPanel authed={false} onGoLogin={noop} onGoTab={noop} embedApi={null} webuiUrl="" />);
out.settingsAuthed = r(<SettingsPanel authed={true} onGoLogin={noop} onGoTab={noop} embedApi={null} webuiUrl="" />);
out.webuiNoApi = r(<WebuiPanel host={{ state: 'running', owned: true, webuiUrl: 'http://127.0.0.1:5099' }} webuiUrl="http://127.0.0.1:5099" onGoTab={noop} />);
out.webuiStopped = r(<WebuiPanel host={{ state: 'stopped' }} webuiUrl="" onGoTab={noop} />);
out.confirm = r(<ConfirmButton label="卸载注入" title="确认卸载？" body="会断开 OneBot" danger onConfirm={async () => {}} />);
out.error = r(<ErrorBlock error={describeError({ code: 'SNOWLUMA_LOCKED', error: 'too many attempts', hint: '' }, '登录失败')} />);
out.gate = r(<AuthGate authed={false} title="测试分区" onGoLogin={noop}><div>SECRET-BODY</div></AuthGate>);

// ── native 后端空态投影（不请求任何后端，只喂静态快照）────────────────────────
const nativeBase = { ok: true, backend: 'native', runtime: { backendEffective: 'native' } };
const nativeOnline = { ...nativeBase, runtime: { backendEffective: 'native', running: true, connectionState: 'connected', login: { online: true, userId: '10001', nickname: '测试号' } } };
out.nativeDeclaredOnly = r(<NativeMode snapshot={{ ...nativeBase, supportedBackends: [{ id: 'llbot', available: true }, { id: 'native', available: true }] }} onRefresh={noop} />);
out.nativeUnconfigured = r(<NativeMode snapshot={nativeBase} onRefresh={noop} />);
out.nativeLoading = r(<NativeMode snapshot={null} onRefresh={noop} />);
out.nativeOffline = r(<NativeMode snapshot={{ ...nativeBase, runtime: { ...nativeBase.runtime, running: true, connectionState: 'connected', login: { online: false, nickname: '测试号' } } }} onRefresh={noop} />);
out.nativeLoggedOut = r(<NativeMode snapshot={{ ...nativeBase, runtime: { ...nativeBase.runtime, running: true, login: { state: 'logged_out' } } }} onRefresh={noop} />);
out.nativeOnline = r(<NativeMode snapshot={nativeOnline} onRefresh={noop} />);
out.nativeConnOnly = r(<NativeMode snapshot={{ ...nativeBase, runtime: { ...nativeBase.runtime, running: true, connected: true } }} onRefresh={noop} />);
out.nativeNotApplied = r(<NativeMode snapshot={{ ok: true, backend: 'native', runtime: { backendEffective: 'legacy-snowluma' } }} onRefresh={noop} />);
out.nativeError = r(<NativeMode snapshot={{ ...nativeBase, runtime: { ...nativeBase.runtime, running: true, error: { code: 'QQ_RUNTIME_BACKEND_DISCONNECTED', error: '连接断开', hint: '检查网络后点刷新' } } }} onRefresh={noop} />);
out.nativeStatusNotInstalled = r(<NativeMode snapshot={nativeBase} nativeStatus={{ installed: false, reason: '未包含原生引擎' }} onRefresh={noop} />);
out.nativeCapsPartial = r(<NativeMode snapshot={nativeOnline} capabilities={{ groups: [{ id: 'messaging', label: '消息', items: [{ id: 'send_text', label: '发送文本', status: 'supported', availableNow: true }, { id: 'send_image', label: '发送图片', status: 'supported' }] }] }} onRefresh={noop} />);
out.nativeCapsMissing = r(<NativeCapabilities capabilities={null} />);
out.nativeCapsKnown = r(<NativeCapabilities capabilities={normalizeNativeCapabilities({ ok: true, data: { groups: [{ id: 'messaging', label: '消息', items: [{ id: 'send_text', label: '发送文本', status: 'supported', availableNow: true }, { id: 'send_image', label: '发送图片', status: 'supported', availableNow: false }] }] } })} />);
globalThis.__QQBR_HTML__ = out;
export default out;
`;

// 打包产物落在仓库的 desktop/ 下（系统临时目录在受限沙箱里可能不可写），结束即删。
const outfile = path.join(ROOT, 'desktop', `.qqbr-ui-render-${process.pid}.mjs`);
try {
  await esbuild.build({
    stdin: { contents: entry, resolveDir: rendererDir, loader: 'jsx', sourcefile: 'qqbr-render-entry.jsx' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react-dom/server', 'react/jsx-runtime'],
    outfile,
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  await import(pathToFileURL(outfile).href + '?t=' + Date.now());
  const o = globalThis.__QQBR_HTML__;

  console.log('## 未登录时的 QQ 桥接整页');
  ok(o.page.includes('data-qqbridge-page="1"'), '整页渲染成功（根节点 data-qqbridge-page）');
  const tabs = ['总览', '账号配置', '进程注入', '日志', '调试', '系统设置', '更新与备份', '官方 WebUI'];
  for (const t of tabs) ok(o.page.includes(`>${t}`), `子页签可见：${t}`);
  ok((o.page.match(/data-band="/g) || []).length === 4, '四段状态带全部渲染');
  for (const b of ['installed', 'webui', 'admin', 'qq']) ok(o.page.includes(`data-band="${b}"`), `状态带含 ${b}`);
  ok(o.page.includes('这是 SnowLuma') && o.page.includes('管理员登录'), '未认证时总览显示 SnowLuma 管理员登录卡');
  ok(o.page.includes('type="password"'), '管理员登录卡有密码输入框');
  ok(o.page.includes('SnowLuma 管理员登录') && o.page.includes('不是 QQ 登录'), '明确管理员登录 ≠ QQ 登录');
  ok(!/扫码|二维码/.test(o.page), '整页没有“扫码/二维码”入口（不提供虚假 QQ 登录）');
  ok(o.page.includes('第三方独立软件') && o.page.includes('不附带、不打包'), '页脚说明第三方与不打包事实');
  ok(o.page.includes('启动') && o.page.includes('刷新'), '顶栏有启动/刷新兜底');
  ok(!/<iframe/i.test(o.page), '无 iframe');

  console.log('## 管理员登录卡变体');
  ok(o.login.includes('type="password"') && o.login.includes('autoComplete="current-password"') && o.login.includes('登录 SnowLuma 管理员'), '密码登录表单');
  ok(o.login.includes('不是 QQ 登录') && !/扫码|二维码/.test(o.login), '登录卡说明不是 QQ 登录');
  ok(o.login.includes('恢复码') && o.login.includes('双重验证'), '提到双重验证（TOTP）/恢复码二步');
  ok(o.passwordChangeError.includes('修改管理员密码') && o.passwordChangeError.includes('官方 WebUI'), 'SNOWLUMA_PASSWORD_CHANGE_REQUIRED → 引导先到官方 WebUI 改密');
  ok(o.lockedError.includes('锁定') && o.lockedError.includes('15 分钟'), 'SNOWLUMA_LOCKED → 可见锁定与等待时长');

  console.log('## 未登录时受保护分区：可见 + 有引导，不泄露内容');
  const gated = { accountsGate: '账号配置', processesGate: '进程注入', logsGate: '日志', debugGate: '调试', settingsGate: '系统设置', updatesGate: '更新与备份' };
  for (const [key, label] of Object.entries(gated)) {
    ok(o[key].includes('data-qqbr-gate="auth"'), `${label}：未认证显示 AuthGate`);
    ok(o[key].includes('去登录 SnowLuma 管理员'), `${label}：有去登录按钮`);
    ok(!o[key].includes('SECRET-BODY'), `${label}：不渲染受保护正文`);
  }
  ok(o.gate.includes('测试分区') && !o.gate.includes('SECRET-BODY'), 'AuthGate 不渲染 children');
  ok(o.settingsAuthed.includes('data-qqbr-gate="auth"') === false, '已认证时系统设置不再显示门禁');

  console.log('## 官方 WebUI 内嵌兜底 / 确认 / 错误面板');
  ok(o.webuiNoApi.includes('data-qqbr-embed="official-webui"'), '内嵌容器存在');
  ok(o.webuiNoApi.includes('系统浏览器') || o.webuiNoApi.includes('window.open'), '无内嵌能力时提示系统浏览器打开');
  ok(o.webuiStopped.includes('没有可用的内嵌能力') && o.webuiStopped.includes('系统浏览器'), '非 Electron / 无内嵌能力时提示改用系统浏览器（运行状态检查仅在 apiReady 时显示）');
  ok(o.confirm.includes('卸载注入') && o.confirm.includes('sc-qqbr-danger') && !o.confirm.includes('role="alertdialog"'), 'ConfirmButton 初始只渲染按钮（点击后才展开确认面板，静态渲染不可点击）');
  ok(o.error.includes('role="alert"') && o.error.includes('data-error-code="SNOWLUMA_LOCKED"') && o.error.includes('sc-error-panel sc-qqbr-error'), 'ErrorBlock：role=alert + 错误码');
  ok(o.error.includes('下一步') || o.error.includes('请等待锁定窗口'), 'ErrorBlock 展示下一步');

  console.log('## 原生后端空态投影（native）：只投影，不伪造在线');
  ok(o.nativeUnconfigured.includes('data-qqbr-native-mode="1"') && o.nativeUnconfigured.includes('data-native-state="unconfigured"') && o.nativeUnconfigured.includes('data-native-tone="muted"'), '未配置：native 区块 data-native-state=unconfigured / tone=muted');
  ok(o.nativeUnconfigured.includes('尚未配置原生 QQ 后端') && o.nativeUnconfigured.includes('下一步') && o.nativeUnconfigured.includes('data-native-action="refresh"'), '未配置：标题 + 下一步 + 刷新动作');
  ok(!o.nativeUnconfigured.includes('sc-badge ok') && !o.nativeUnconfigured.includes('>QQ 在线<'), '未配置：没有绿色徽标，也不写“QQ 在线”');
  ok(o.nativeUnconfigured.includes('data-qqbr-native-login-note="1"') && o.nativeUnconfigured.includes('data-qqbr-native-footer="1"'), '未配置：登录说明与脚注可见');
  ok(!/<img|<canvas|<svg|type="password"/i.test(o.nativeUnconfigured) && !/<button[^>]*>[^<]*(登录|扫码)/.test(o.nativeUnconfigured), '未配置：无二维码图/画布/密码框/假登录按钮');
  ok(o.nativeLoading.includes('data-native-state="loading"') && o.nativeLoading.includes('data-native-tone="muted"') && !o.nativeLoading.includes('sc-badge ok'), '加载中：loading / muted，不绿');
  ok(o.nativeDeclaredOnly.includes('data-native-state="unknown"') && o.nativeDeclaredOnly.includes('data-native-tone="muted"') && !o.nativeDeclaredOnly.includes('data-native-state="online"') && !o.nativeDeclaredOnly.includes('QQ 在线'), '宿主只声明支持原生但无运行时数据：unknown / muted，不判在线');
  ok(o.nativeOffline.includes('data-native-state="offline"') && o.nativeOffline.includes('data-native-tone="warn"') && o.nativeOffline.includes('QQ 离线'), '离线：offline / warn / 标题“QQ 离线”');
  ok(!o.nativeOffline.includes('sc-badge ok') && /data-native-check="login"[^>]*data-native-check-tone="warn"/.test(o.nativeOffline), '离线：无绿色徽标，登录检查卡是 warn');
  ok(o.nativeLoggedOut.includes('data-native-state="logged-out"') && o.nativeLoggedOut.includes('尚未登录 QQ'), '未登录：logged-out 空态文案');
  ok(o.nativeOnline.includes('data-native-state="online"') && o.nativeOnline.includes('data-native-tone="ok"') && o.nativeOnline.includes('QQ 在线') && o.nativeOnline.includes('测试号'), '在线：仅显式 online + connected + running + 账号才 online/ok');
  ok(/data-native-check="login"[^>]*data-native-check-tone="ok"/.test(o.nativeOnline) && /data-native-check="capabilities"[^>]*data-native-check-tone="muted"/.test(o.nativeOnline), '在线：登录卡 ok、能力卡 muted（未探测不借绿）');
  ok(!o.nativeOnline.includes('data-native-action="refresh"') && !/<button/.test(o.nativeOnline), '在线：没有多余的刷新动作按钮');
  ok(o.nativeConnOnly.includes('data-native-state="degraded"') && o.nativeConnOnly.includes('data-native-tone="warn"') && !o.nativeConnOnly.includes('sc-badge ok'), '只有 connected:true：degraded / warn / 无任何 ok 徽标');
  ok(o.nativeConnOnly.includes('登录状态未确认'), '只有 connected:true：标题提示登录状态未确认');
  ok(o.nativeNotApplied.includes('data-native-state="not-applied"') && o.nativeNotApplied.includes('data-native-tone="warn"') && o.nativeNotApplied.includes('已保存的后端配置为') && o.nativeNotApplied.includes('sc-qqbr-notice-warn') && !o.nativeNotApplied.includes('sc-badge ok'), '已保存 native 未重启：not-applied / warn / 重启提示、无绿色');
  ok(o.nativeError.includes('data-native-state="error"') && o.nativeError.includes('data-native-tone="bad"') && o.nativeError.includes('role="alert"') && o.nativeError.includes('data-error-code="QQ_RUNTIME_BACKEND_DISCONNECTED"') && o.nativeError.includes('连接断开') && o.nativeError.includes('检查网络后点刷新'), 'runtime.error：error / bad / ErrorBlock 展示可读错误与下一步');
  ok(o.nativeStatusNotInstalled.includes('data-native-state="not-installed"') && o.nativeStatusNotInstalled.includes('data-native-tone="bad"') && o.nativeStatusNotInstalled.includes('未包含原生引擎'), '引擎未安装：not-installed / bad / 显示后端给出的原因');
  ok(o.nativeCapsPartial.includes('data-native-state="degraded"') && o.nativeCapsPartial.includes('部分能力可用') && o.nativeCapsPartial.includes('data-native-caps-availability="partial"'), '能力账本 partial：在线降级为 degraded + “部分能力可用”');
  ok(/data-native-capability="send_image"[^>]*data-native-capability-status="supported"[^>]*data-native-capability-available="false"/.test(o.nativeCapsPartial) && o.nativeCapsPartial.includes('已声明支持（当前不可用）'), '能力条目：声明支持但当前不可用 → 不标可用');
  ok(/data-native-capability="send_text"[^>]*data-native-capability-available="true"/.test(o.nativeCapsPartial) && o.nativeCapsPartial.includes('当前可用'), '能力条目：显式 availableNow → 当前可用');
  ok(o.nativeCapsMissing.includes('尚未探测') && o.nativeCapsMissing.includes('尚未读取能力账本') && !o.nativeCapsMissing.includes('sc-badge ok'), '能力账本缺席：尚未探测，不绿');
  ok(o.nativeCapsKnown.includes('部分可用 1/2') && o.nativeCapsKnown.includes('已声明 2 项：支持 2 · 未知 0 · 不支持 0 · 当前可用 1'), '能力账本摘要与徽标一致（已声明 2 / 可用 1）');

  console.log('## 原生接入的源码锚点：旧后端不受影响、native 无真实请求与硬编码颜色');
  const src = (rel) => fs.readFileSync(path.join(rendererDir, rel), 'utf8');
  const pageSrc = src('qq-bridge.jsx');
  const backendSrc = src('qq-bridge/backend.jsx');
  const nativeSrc = src('qq-bridge/native/state.jsx');
  const html = src('index.html');
  ok(pageSrc.includes("import { NativeMode } from './qq-bridge/native/state.jsx';") && pageSrc.includes('{nativeActive ? <NativeMode snapshot={backendData} onRefresh={backend.reload} /> : null}'), '整页在 nativeActive 时渲染 NativeMode 并接既有 backend 快照');
  ok(pageSrc.includes('const legacyEnabled = backendMode.known && !backendMode.externalActive;'), '旧 legacyEnabled 锚点保持原样');
  ok((pageSrc.match(/enabled: legacyEnabled && !nativeActive/g) || []).length === 4, '4 个 SnowLuma 资源请求在 native 生效时被停用（legacyEnabled && !nativeActive）');
  ok(backendSrc.includes('if (mode.nativeActive) return null;'), 'SnowLumaMode 在 native 生效时返回 null（不渲染 SnowLuma 管理界面）');
  ok(!/fetch\s*\(|slPost|slGet|callPost|callGet/.test(nativeSrc), 'native/state.jsx 不直接请求任何后端');
  ok(!/type="password"|<img|<canvas|扫码登录|二维码登录/.test(nativeSrc), 'native/state.jsx 不含假登录输入框 / 二维码渲染');
  const cssStart = html.indexOf('.sc-qqbr-native {');
  const cssEnd = html.indexOf('/* 共用材质', cssStart);
  ok(cssStart > 0 && cssEnd > cssStart, 'index.html 含 native 样式区');
  const nativeCss = cssStart > 0 && cssEnd > cssStart ? html.slice(cssStart, cssEnd) : '';
  ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(nativeCss), 'native 样式只用语义 token，不含 #hex / rgb() / hsl() 硬编码颜色');
  ok(nativeCss.includes('var(--sc-warn)') && nativeCss.includes('var(--sc-bad)') && nativeCss.includes('var(--sc-ok)') && nativeCss.includes('data-native-tone="warn"'), 'native 样式用 --sc-warn/--sc-bad/--sc-ok 语义 token 区分 tone');
} finally {
  try { fs.rmSync(outfile, { force: true }); } catch { /* 清理失败不影响结论 */ }
}

console.log(bad === 0 ? '\n全部通过' : `\n${bad} 项失败`);
if (bad > 0) process.exit(1);
