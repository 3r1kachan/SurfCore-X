# 2026-12-19 桌面控制台动态视觉交互增强（主页面 + 设置页 + 插件设置 CSS）

> 状态：**待发布**（未提交工作区改动；版本仍为 `3.0.0`，未 bump、未 commit）。
> 范围：`desktop/renderer/index.html`、`desktop/renderer/main.jsx`、`desktop/renderer/dashboard.jsx`、`plugins/SurfCore-X/lib/client/parts/00-core-base.js`（→ `lib/client.js`）、`plugins/SurfCore-X/lib/client/parts/manifest.json`、重建的 `desktop/renderer/bundle.js` 与便携包。
> 用户需求（原话，m19684）：「增强页面的动态视觉交互效果」。
> 行号快照：2026-12-19 21:45 左右。

## 现象 / 需求

桌面应用（独立 3.0.0）在完成「主页面仪表盘 + 设置页 + 80px 网格吸附」后，界面功能齐全但视觉交互偏静态：
标签切换是瞬间跳变、卡片/列表/弹窗出现无过渡、悬停无反馈、按钮无按压感、顶栏无层次。
用户要求在不改动任何功能与布局逻辑的前提下，增强页面的动态视觉交互效果（更有质感、更顺手）。

## 环境

| 项 | 值 |
| --- | --- |
| 仓库 | `E:\项目（DeepSeek Harness）\SurfCore-X\_dev\surfcore`（3.0.0 独立桌面版） |
| 渲染层 | React 19 + esbuild；`node desktop/scripts/build-renderer.mjs` → `desktop/renderer/bundle.js`；`desktop/renderer/bundle.css` 为空（样式写在 `index.html` 与插件 `client.js` 注入的 `<style>`） |
| 插件前端 | 分片源在 `plugins/SurfCore-X/lib/client/parts/*.js`，`node plugins/SurfCore-X/scripts/build-client.mjs` 拼成 `lib/client.js`（DSH/桌面插件 UI 共用） |
| 存储 | 无新增存储；不读写 `config.json` / `state/` |

## 根因

1. `desktop/renderer/index.html` 的 CSS 只有静态 layout（背景色块、直角/微圆角），没有 `transition`/`animation`/`keyframes`；顶栏是不透明纯色，缺少毛玻璃与滚动层次。
2. 主页面 tabs 用 `.sc-tab.active` 直接换背景（`main.jsx` 无 `data-active`），没有滑块过渡。
3. `dashboard.jsx` 的卡片、会话行、消息行、通知项都是直接挂载，没有出入场动画，列表出现生硬。
4. 插件设置页（`client.js` 的 `qbw-*` 样式）同样只有静态样式，按钮/卡片/弹窗/进度条无过渡，状态点无呼吸。

## 完整逻辑

### 1. 链路

- `desktop/renderer/index.html`：在 `<style>` 末尾追加动态样式块（CSS 变量 `--sc-ease`/`--sc-ease-out`、`@keyframes`、hover/focus/active、tabs 滑块、网格覆盖层、弹窗/卡片/消息/通知入场、`prefers-reduced-motion` 降级）。仅改样式，不改 DOM 骨架结构（除 `.sc-grid` 原有类名保留）。
- `desktop/renderer/main.jsx`：`.sc-tabs` 容器加 `data-active={tab}`，供 CSS 的 `::before` 滑块在「主页面/设置」之间位移；其余逻辑（刷新、Pills、条件挂载）不变。
- `desktop/renderer/dashboard.jsx`：只加 `style={{ animationDelay }}` 做错峰入场：卡片（`Math.min(idx,10)*28ms`）、会话行（`Math.min(idx,8)*18ms`）、消息行（`Math.min(i,12)*14ms`）+ `NoticeItem`（`Math.min(index,6)*35ms`）；布局/拖动/吸附逻辑一字未改。
- `plugins/SurfCore-X/lib/client/parts/00-core-base.js` 的 `CSS` 模板末尾追加 `qbw-*` 动态样式（view 入场、卡片/行/按钮/输入框/标签/状态点/进度条/弹窗过渡、reduced-motion 降级）；`node plugins/SurfCore-X/scripts/build-client.mjs` 拼回 `lib/client.js` 供设置页与 DSH 插件 UI 共用。
- 构建：`node desktop/scripts/build-renderer.mjs` 把 `main.jsx`/`dashboard.jsx` 与 `index.html` 打进 `bundle.js` + 复制 `index.html`；`node scripts/build-portable.mjs` 再打进便携包 `dist/SurfCore-X-3.0.0-win-x64.zip`。

### 2. 机制

- **tabs 滑块**：`.sc-tabs` 相对定位，`::before` 绝对定位在 `left:3px;width:78px;transform:translateX(0)`；`[data-active="settings"]::before{transform:translateX(81px)}`（78 宽 + 3px 间距）。`.sc-tab` 改为透明背景，`.sc-tab.active` 只加亮文字/字重，滑块 `.32s var(--sc-ease-out)` 过渡。
- **顶栏**：`.sc-topbar` 变半透明 + `backdrop-filter: blur(14px) saturate(130%)`；`.sc-brand` 前加 8px 呼吸圆点（`sc-beacon` 2.8s）；`.sc-dash-bar` 做负边距通栏 + 渐变 + `blur(10px)`，滚动时下方内容隐约透出。
- **卡片/列表/弹窗入场**：`sc-card-in`（opacity + translateY + scale，`animation-fill-mode: backwards`，避免 `both` 把 hover 的 transform 锁死）、`sc-row-in`、`sc-msg-in`、`sc-notice-in`、`sc-modal-in`、`sc-panel-in`、`sc-fade-in`；React 只传 `animationDelay` 做错峰（同一帧渲染，CSS 负责动画）。
- **悬停/按压反馈**：`.sc-btn` hover 上浮 + active 回弹；`.sc-pill` hover 上浮 + `.dot` 变 inline-block（`on` 时 `sc-dot-pulse` 呼吸）；`.sc-select/.sc-input` hover 边框、focus 双环；`.sc-search-icon` 在 `:focus-within` 放大、`.sc-search-clear` hover 放大；`.sc-card` hover 上浮 + 阴影，`.is-active` 上浮 + 蓝色光晕；卡片头部/抓柄/删除/缩放手柄同步过渡；滚动条 thumb hover 加亮。
- **主页面网格**：`.sc-grid::before` 成为绝对定位覆盖层（`pointer-events:none`），默认 `opacity:0`；拖动/缩放时 `.sc-grid.is-layout-active` 才 `opacity:1` 显示 80px 淡网格，`.sc-grid.is-layout-active{background-image:none}` 避免和底色重复。卡片 `z-index:1` 叠在网格之上。
- **设置页**：`.qbw-app` 入场 `qbw-view-in`；`.qbw-card/.qbw-item/.qbw-rec/.qbw-btn/.qbw-tab/.qbw-input/.qbw-select/.qbw-textarea/.qbw-chip/.qbw-group-toggle` 过渡；`.qbw-btn` hover 上浮/active 缩放；`.qbw-card/.qbw-item/.qbw-rec` hover 蓝边/卡片阴影；`.qbw-tab.on` 内阴影；`.qbw-dot.ok i` 呼吸；`.qbw-meter>i,.qbw-progress>i` width `.4s` 平滑；`.qbw-modal-backdrop` 加 `blur(4px)` 淡入、`.qbw-modal` 弹入。
- **降级**：`@media (prefers-reduced-motion: reduce)` 把动画/过渡压到近乎瞬时，不影响可读性。

### 3. 爆炸半径

- 进程：仅桌面渲染进程（`desktop/renderer/bundle.js` + `index.html`）；插件 `client.js` 只被设置页的注入面板与 DSH 插件 UI 消费。
- 数据：零新增/修改用户数据；不读不写 `config.json`/`state/`/localStorage 键结构；无密钥、无网络、无花钱路径。
- 失败模式：旧版 Electron/不支持 `backdrop-filter` 的引擎只少毛玻璃，布局不受影响；`prefers-reduced-motion` 自动降级；`animation-fill-mode: backwards` 保证动画结束后 hover 仍生效。
- 时间线/像素：所有过渡只作用于 `opacity/transform/background/border/box-shadow/width`，不触发重排关键路径；网格覆盖层 `pointer-events:none`，不阻挡拖动/点击。

### 4. 取舍

- **方案 A（选用）纯 CSS + 少量 React `animationDelay`**：零依赖、零运行时开销、不需要改布局逻辑；回滚只撤 CSS/JSX；缺点是错峰依赖内联 style。
- **方案 B 引入动画库（framer-motion 等）**：表达力更强，但给便携包增加体积与依赖、并且要改组件结构，收益低；放弃。
- **`animation-fill-mode`**：`both` 会永久保留 `transform` 初始值，压住 hover 的 transform；改用 `backwards` 只保留延迟期间的初态。
- **设置页 `sc-fade-in`**：设置页始终挂载仅切 `display`，首次渲染在隐藏态即可播放入场；切回时不重播（可接受，避免每次切换闪一下）。

### 5. 生效与重启

- 修改源码后必须 `node plugins/SurfCore-X/scripts/build-client.mjs`（拼 `client.js`）+ `node desktop/scripts/build-renderer.mjs`（拼 `bundle.js`、复制 `index.html`），再 `node scripts/build-portable.mjs` 重打便携包；同步 `E:\SurfCore-X-3.0.0-win-x64\resources\app` 与 `D:\才不是大肥鱼\surfcore`（保留用户 `config.json`/`state/`）。
- 桌面端：关闭并重新打开 SurfCore-X 即可看到新界面（Electron 加载磁盘 `resources/app/renderer`）。
- DSH 插件端：`client.js` 热重载/重开 DSH 设置页生效。

### 6. 验证

| 命令 / 动作 | 预期 |
| --- | --- |
| `node plugins/SurfCore-X/scripts/build-client.mjs` | `已重建 lib/client.js：7134 行，22 段，sha=80351ffa2ff7` |
| `node plugins/SurfCore-X/scripts/build-client.mjs --check` | `client.js 与 parts 一致（7134 行，22 段）` |
| `node desktop/scripts/build-renderer.mjs` | exit 0，`desktop\renderer\bundle.js 648.4kb` |
| `node plugins/SurfCore-X/scripts/test-client-parts.mjs` | `✓ 前端分片契约通过：22 片，每片 ≤400 行，拼接与 client.js 一致，tab 表与分支一一对应` |
| `node scripts/test-console-static.mjs` | `全部通过` |
| `node scripts/test-renderer-grid-snap.mjs` | `test-renderer-grid-snap passed: 7 checks` |
| `node scripts/test-audit.mjs` | `Audit suite: 94/94 scripts passed.` |
| 无头 Edge+CDP 冒烟（`C:\Users\18136\AppData\Local\Temp\sc-ui-check.mjs`，隔离临时 dataDir + `config.example.json`，临时 host 55014） | 实际输出：11 张卡、`cardAnim=sc-card-in`、`barBackdrop=blur(10px)`、`topbarBackdrop=blur(14px) saturate(1.3)`、`titleClip=text`、`root::before anim=sc-ambient`；加 `.is-layout-active` 后网格 `::before opacity=1`、`size="80px 80px, 80px 80px"`；切设置后 `tabs::before transform=matrix(1,0,0,1,81,0)`、`data-active=settings`、`qbwAnim=qbw-view-in`、`cardZ=1`、`exceptions=[]` |

**未实测**：真实 Electron 窗口目视与 60fps 体感；`prefers-reduced-motion` 降级目视；真实用户数据下长列表滚动性能；`npm run test:regressions` 全量。

### 7. 回滚与残余

- 回滚：`git checkout -- desktop/renderer/index.html desktop/renderer/main.jsx desktop/renderer/dashboard.jsx plugins/SurfCore-X/lib/client/parts/00-core-base.js plugins/SurfCore-X/lib/client/parts/manifest.json`，再重跑上述两个构建与便携包（或直接从 `E:\SurfCore-X-3.0.0-win-x64\resources\app\renderer` 还原旧 bundle/index.html）。
- 残余：`qbw-dot.ok` 呼吸只在状态为 ok 的圆点上生效（截图里 QQ 是待检查，故 `qbwDotAnim=null` 属预期）；`sc-fade-in` 只在首次挂载播放；标题流光依赖 `background-clip:text`（`@supports` 包裹）。

## 失败路径与处理（1.7）

1. **构建后分片契约失败（真实遇到并修复）**：`node plugins/SurfCore-X/scripts/test-client-parts.mjs` 报 `[parts.line-drift] 00-core-base.js 登记 312 行，实际 334 行 → 重跑 node scripts/build-client.mjs 让 manifest 与实际一致`。
   - 根因：`build-client.mjs` 用 `manifest` 登记的行数做契约，但**不会自动改 manifest**；本次给 `00-core-base.js` 的 CSS 模板加了 22 行，其余 21 片 `from/to` 也整体 +22，总行数 7112 → 7134。
   - 处置：手改 `manifest.json`（`00-core-base.js` lines 334；其余片 `from/to` +22；`lines` 7134）。不能用 `split-client-parts.mjs` 自动重切：脚本检测到手工片 `89-settings-layout.js` 会 `exit 2` 拒绝执行。
   - 复验：`test-client-parts.mjs` 通过；`build-client --check` 通过。
2. **PowerShell 写 manifest 带 BOM（真实遇到并修复）**：PowerShell 5.1 `Set-Content -Encoding UTF8` 会写 UTF-8 BOM，导致 `JSON.parse` 报 `Unexpected token '﻿'`；改用 `[IO.File]::WriteAllText(path, text, New-Object UTF8Encoding($false))` 重写无 BOM 后通过。
3. **无头冒烟里的预期噪声**：临时隔离数据目录下 `autoStartBridge 重启结果：找不到 ...stop-qq-bot.ps1`、`QQ 拓展巡检入群申请失败：OneBot get_login_info HTTP 401`，均为隔离数据目录没有桥接脚本/未授权令牌导致，与本次视觉改动无关，未触碰用户数据；测试结束确认无残留 node/msedge 进程。
4. **前端失败可见性**：本次是纯视觉层，无新增接口；JS 异常由 `RenderBoundary` 与冒烟脚本的 `exceptions` 收集（实测 `[]`）体现，不新增静默失败。
