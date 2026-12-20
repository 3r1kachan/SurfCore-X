# 2026-12-20 主题切换动态过渡 + 自定义主题色/增强色

## 现象

- 用户看到什么（原话尽量保留）：用户 m21696：「增强切换主题时的动态效果，配色可以色盘自定义主题色和增强色」（并附屏幕录制 `C:\Users\18136\Videos\屏幕录制\屏幕录制 2026-12-20 132945.mp4`，约 10.2 MB）。
- 复现步骤：打开桌面端「设置 → 个性化」→ 切换亮/暗/跟随系统、切换「简约 / 亚克力 / 液态毛玻璃」或更改颜色 → 页面主题立刻跳变，没有过渡动画；除预设自带配色外无法用色盘自定义配色。
- 影响面：桌面端个性化页所有用户；只影响 `desktop/renderer` 前端与 `state/desktop-ui-state.json` 的 `appearance` 字段，不改 QQ/桥接数据，不涉及密钥/花费，可随时恢复默认。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 / DSH 版本 | Windows；DSH 0.2.1-rc.2（本会话） |
| SurfCore-X 版本 | 3.0.0（编辑会话不 bump） |
| 安装方式 | 源码工作区 `E:\项目（DeepSeek Harness）\SurfCore-X\_dev\surfcore`；产物同步 E 盘便携包与 D 盘 junction |
| 其它相关版本 | Electron 45.8.2；React 19；esbuild 渲染层构建 |

## 根因

- 代码位置（文件:行）：`desktop/renderer/appearance.js:131` `themeTokens()` 只从预设的 `theme/tint` 生成颜色，不读取用户覆盖色；`appearance.js:212` `applyAppearance()` 只写 CSS 变量与 `dataset`，不注入任何过渡样式；`desktop/renderer/personalization.jsx` 没有颜色输入控件。
- 问题链条（为什么会导致上面的现象）：主题切换是一次性 DOM/属性重绘，颜色由预设固定驱动；用户没有"主题色/增强色覆盖"状态与 UI 入口，所以既无法自定义，也没有可播放的过渡效果。
- 为什么之前没发现：上一轮视觉重构只验收了模式/预设/网格/缩进的功能与 SSR 标记，测试只断言 `applyAppearance` 写入的 token 和 `data-sc-*`，未包含颜色覆盖与过渡样式。

## 完整逻辑（给用户看的那一遍）

- **链路**：设置页 `desktop/renderer/personalization.jsx` → `appearance.js`（`readAppearance` / `themeTokens` / `applyAppearance`）→ `desktop/renderer/index.html` 的全局主题 CSS 变量与过渡样式 → 主页面 `dashboard.jsx` / `qq-bridge.jsx` 读取同一个 `data-sc-mode`、`data-sc-style` 与变量。保存时由 `desktop/host/server.mjs` 的 `/dsh-surfcore/api/desktop/ui-state` 原子合并到 `state/desktop-ui-state.json` 的 `appearance` v1 字段，`localStorage` 仅作同源兜底。
- **机制**：`appearance.js` 把 `themeColor` / `accentColor` 作为外观配置的一部分：只接受 `#RRGGBB` 或 `null`，统一转小写，非法值直接抛结构化外观错误；`themeTokens(preset, mode, appearance)` 用用户颜色覆盖预设的 `--sc-accent-source` / `--sc-theme-source` / `--sc-enhance-source`；`applyAppearance()` 用 WeakMap 记录上一次签名，签名变化才写 token 并播放过渡——注入一次 `<style id="sc-theme-transition-style">`（`@keyframes sc-theme-wash` 径向光洗 + `sc-theme-sheen` 斜向扫光），创建一个 `pointer-events:none` 的 `.sc-theme-wash` 覆盖层，在 `animationend` 或 900 ms 后回收；同时给 `html.sc-theme-changing` 下的卡片/按钮/页签/面板加 520 ms 颜色、边框、阴影过渡；`prefers-reduced-motion` 下禁用所有动画，无 `ownerDocument` 的假文档跳过动画（SSR 测试安全）。
- **爆炸半径**：进程数 1（渲染层） × 读者 = 所有桌面页面（主页面 / QQ 桥接 / 设置） × 静默=0（配置非法在个性化页可见并给下一步）→ 低；不改用户配置内容以外的数据，不碰密钥/不花钱；写盘仅在用户点「保存」时，失败显示结构化错误；可「恢复默认」。
- **取舍**：A. 只做 CSS 变量瞬时切换（零成本但无法满足"动态效果"）；B. CSS 变量 + 注入式光洗/扫光过渡 + 用户颜色覆盖（本次采用）。选 B：无需额外动画库、用 `prefers-reduced-motion` 可关闭、只在签名变化时触发、可在现有 token 体系内回滚；C. 用 Canvas/WebGL 做全屏转场（成本高、易影响低端机与可访问性，放弃）。
- **生效与重启**：保存后 `applyAppearance()` 立即生效；重新打开桌面端从 `/desktop/ui-state` 读取 `appearance`（`localStorage` 兜底）；渲染层改动需要重新构建 `renderer/bundle.js` 并重启桌面端（打包脚本会自动构建渲染层）。

## 修法

- 改了什么（关键片段）：
  - `desktop/renderer/appearance.js:6` 默认 `themeColor: null, accentColor: null`；`:33-50` 读取/校验/小写化；`:131-186` `themeTokens` 增加用户覆盖色；`:148` `THEME_TOKEN_KEYS` 统一置/清；`:188-227` `playThemeTransition` 与 `applyAppearance`（WeakMap 签名、动态过渡样式、光洗层、减少动态偏好）。
  - `desktop/renderer/personalization.jsx:231-250` 新增「主题配色」fieldset：两个 `<input type="color" aria-label="主题色|增强色">`、hex 显示、「跟随风格/继承风格」按钮与提示；SSR 标记保留并可测试。
  - `desktop/renderer/index.html:981` 起新增 `.sc-prefs-colors` / `.sc-prefs-color-row` / `.sc-prefs-color-label` / `.sc-prefs-color-control` / `.sc-prefs-color-tip` 样式（色块 38×28、hex、按钮）。
  - `scripts/test-desktop-appearance.mjs` 扩展：默认值、大小写归一、非法色值抛错、`themeTokens` 覆盖与清空、`applyAppearance` 播放过渡与 SSR 标记（`主题配色/主题色/增强色/type="color"/aria-label="增强色"`）、bundle 含 `sc-theme-wash`/`sc-theme-changing`。
- 为什么选这个方案：沿用上一轮的 token 校验/预设注册表，自定义色只增加两个字段；过渡是纯 CSS 注入，失败不影响主题生效；不引入新依赖。
- 回滚方式：撤销上述 4 个文件并重建渲染层；已保存的 `appearance` 新字段被旧 `readAppearance` 忽略（不会导致配置损坏），用户可「恢复默认」。

## 验证

- 自动化：`node desktop/scripts/build-renderer.mjs` 成功；`node scripts/test-desktop-appearance.mjs` 通过（含新增颜色/过渡断言）；`node scripts/test-qqbridge-model.mjs`、`test-qqbridge-ui-render.mjs`、`test-desktop-qqbridge-shell.mjs`、`test-desktop-ui-state.mjs`、`test-renderer-grid-snap.mjs`、`test-qqbridge-llbot-ui.mjs` 全部通过；全量 `node scripts/test-audit.mjs` → **`Audit suite: 123/123 scripts passed.`**（exit 0；日志 `%TEMP%\surfcore-audit-w1.log`）。
- 失败路径（用户看到什么 / 下一步 / 失败分支断言）：非法颜色值 `readAppearance` 抛 `appearanceIssue('appearance.invalid-color', ...)`（含中文提示）→ 个性化页错误面板展示并保留原值/可重试；测试覆盖 `#12345`、`red`、`url(x)`、数字等非法输入。
- 手工/集成验证（贴关键输出）：SSR 渲染包含 `主题配色`、`主题色`、`增强色`、`type="color"`、`aria-label="增强色"`；bundle 含 `sc-theme-wash`、`sc-theme-changing`；`test-desktop-appearance` exit 0。
- 没验证到的部分（老实写）：真实 Electron 窗口目视与点击录屏未复验（由前端构建+SSR 断言+源码验证）；未做色弱/对比度自动校验；过渡为 CSS 动画，极低端机帧率未测；第三方 SnowLuma 官方 WebUI 仍不继承主题；`bundle.css` 仍为 75 B 占位（样式在 `index.html`/运行时注入）。

## 遗留 / 后续

- 视觉：等用户真机确认后按反馈调整过渡时长/光效强度；如需「导出/导入主题」可在后续批次加。
- 文档：README/README.en 个性化段落已补"主题切换过渡 + 主题色/增强色色盘"；CHANGELOG 已追加对应条目。
