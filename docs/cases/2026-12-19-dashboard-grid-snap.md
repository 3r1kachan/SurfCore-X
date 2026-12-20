# 2026-12-19 主页面仪表盘：网格吸附（80px 网格，拖动/缩放结束后磁吸 + 拖动时显示网格）

> 状态：**待发布**（未提交工作区改动；版本仍为 `3.0.0`，未 bump、未 commit）。
> 范围：`desktop/renderer/layout-grid.js`（新增）、`desktop/renderer/dashboard.jsx`、`desktop/renderer/index.html`、`scripts/test-renderer-grid-snap.mjs`（新增）、重建的 `desktop/renderer/bundle.js` 与便携包。
> 行号快照：2026-12-19 21:29 左右。
> 用户后续调整（21:22）：「呃，格子太小了，把格子边长增大五倍」→ 网格边长 16px × 5 = **80px**，其余规则沿用。
> 构建：`node desktop/scripts/build-renderer.mjs` → `desktop/renderer/bundle.js` 661,555 字节（sha16 `27B552973B55F2C2`）、`index.html` 26,003 字节（sha16 `2D87118B2AD68DD8`）；`node scripts/build-portable.mjs` exit 0（2026-12-19 21:29:11）：`dist/SurfCore-X-3.0.0-win-x64.zip` 202,695,676 字节 / 5,689 条目；E 应用 `resources/app/renderer/{bundle.js,bundle.css,index.html}` 已同步（哈希一致，用户 `config.json` mtime 19:48:43、`state/` 保留）；`bundle.js` 已内联 `layout-grid.js`（dist 只带 bundle.js/index.html，不单独保留 layout-grid.js）。

## 现象

用户反馈（原话）：「把主页面的各个分区的大小和位置的改成有隐藏的网格，大小和位置都是在拖动完毕后自动磁吸到最近的网格上，这样方便对齐，提升整体美观性」；随后（21:22）：「呃，格子太小了，把格子边长增大五倍」。
此前仪表盘卡片用像素级自由坐标（`Math.round`），拖动/缩放松手后停在任何整数像素；各卡片的 x/y/w/h 互相错开，没有对齐基准。自动排布虽用「最短列优先」，但列宽和卡片高度本身也不是 80 的倍数，一上车就不齐。

## 环境

| 项 | 值 |
| --- | --- |
| 仓库 | `E:\项目（DeepSeek Harness）\SurfCore-X\_dev\surfcore`（3.0.0 独立桌面版） |
| 渲染层 | React 19 + esbuild，`desktop/scripts/build-renderer.mjs` 产出 `desktop/renderer/bundle.js`；布局样式在 `desktop/renderer/index.html` |
| 布局存储 | `localStorage['surfcore.desktop.dashboard.layout.v1']`，值 `{ [cardId]: {x,y,w,h,hidden?} }` |

## 根因

1. `dashboard.jsx` 的拖动/缩放只写自由像素坐标（`onMove` / `onResizeMove` 直接 `Math.round`），松手没有任何对齐步骤，也没有网格概念。
2. `gridMetrics` 的列宽 `Math.floor((W - GAP*(cols-1)) / cols)` 与 `computeAutoLayout` 的卡片高度 `def.defaultH` 都不是 80 的倍数，初始布局就不具备网格基准；间距 `GAP=16` 也不是格点倍数，列起点会落在格线之间。
3. 画布 `.sc-grid` 没有网格背景，拖动时没有可参照的格线。

## 完整逻辑

### 1. 链路

- `desktop/renderer/dashboard.jsx` 导入 `desktop/renderer/layout-grid.js` 的 `GRID=80`、`MIN_W=280`、`MIN_H=140`、`snapRect()`；`GAP = GRID`（80），使自动排布的列起点/行间距都落在 80 格点上。
- 拖动/缩放进行中保持原有跟手自由坐标；`onMoveEnd` / `onMoveLostCapture` / `onResizeEnd` / `onResizeLostCapture` 在清除指针状态前调用 `snapCard(id)`，对布局表中的该卡执行 `snapRect(cur, widthRef.current)` 并写回 `setLayout`。
- `computeAutoLayout`、`reconcileLayout`（缺卡补位）、`addSection` 同样输出吸附后的矩形；`gridMetrics` 把列宽向下取整到 80 的倍数，吸附后不足最小卡宽（280）就再减一列，避免出现非网格起点的列。
- `.sc-grid` 在 `active`（拖动或缩放中）时加上 `is-layout-active` 类，由 `index.html` 的 CSS 画出 80px 淡网格；空闲时该类移除，网格隐藏。
- 写入 localStorage 的仍是吸附后的 x/y/w/h，因此刷新/重启后保持对齐。

### 2. 机制

`layout-grid.js` 的 `snapRect(rec, containerW)`：
- `x/y/w/h` 各自 `Math.round(v / 80) * 80` 取最近格点；
- `w` 下限为 `ceil(280/80)*80 = 320`，`h` 下限为 `ceil(140/80)*80 = 160`；`w` 上限为 `floor(rawW/80)*80`（容器不足 320 时退回 `max(280, min(rawW, 320))`，避免溢出）；
- `x` 吸附后 clamp 到 `[0, floor((rawW-w)/80)*80]`，`y` `>= 0`；`hidden` 原样保留；
- 容器宽度 `rawW = max(280, containerW)`，与 `clampRect` 口径一致。

CSS 网格：`.sc-grid` 固定 `background-size: 80px 80px`，仅 `.sc-grid.is-layout-active` 挂两条 1px 淡蓝色线性渐变（右下方向），保证与坐标原点 (0,0) 对齐。

### 3. 爆炸半径

单渲染进程内的纯前端布局逻辑；不改后端 API、不写用户配置与 state、不涉及密钥与花钱调用。唯一数据变化是 localStorage 里的布局 JSON 被吸附到格点。旧布局（未对齐）在下次拖动/缩放结束后自动对齐；窗口缩放时仍走 `reconcileLayout` → `clampRect`，不强制重排已对齐的卡（仅越界才修）。静默错误面：`snapCard` 只在尺寸/坐标确实变化时写 state，不触发无谓持久化；`setLayout` 失败仍走既有 `saveError` 提示条。

### 4. 取舍

- 路线 A（选中）：新增独立 `layout-grid.js` 纯函数做吸附，仅松手时吸附（拖动中跟手），网格仅在拖动/缩放时显示。可单测、改动局部、视觉不抢内容。
- 路线 B（弃）：拖动过程中实时磁吸（每步都取整）。跨过格点会抖动、手感差，且每帧重排开销大。
- 路线 C（弃）：把所有位置改成 CSS Grid 自动布局（不再绝对定位）。会丢掉现有可自由拖动/缩放的交互与持久化格式，改动面大，回退难。
- 网格边长选 80px（16×5，用户指定）：格线与吸附步长同源，避免 CSS 网格和吸附各用一套数；代价是卡片最小宽高随之取整到 320×160，自动排布间距由 16 变 80（保持所有列起点/间距都在 80 格点上）。

### 5. 生效与重启

`desktop/scripts/build-renderer.mjs` 重建 `desktop/renderer/bundle.js` 后，用户重启 `SurfCore-X.exe`（桌面壳加载新 bundle）生效；D 运行副本在重启插件/宿主后生效（本轮已同步并重建便携包/E 盘应用）。

### 6. 验证

- `node scripts/test-renderer-grid-snap.mjs` → 7 项检查全部通过（80 吸附取整、最小 320×160、右边界 clamp、超宽、窄容器 280、hidden 保留）。
- `node plugins/SurfCore-X/scripts/test-client-parts.mjs` → 22 片 / 拼接一致（本轮未改客户端分片，通过）。
- `node scripts/test-audit.mjs` → `Audit suite: 94/94 scripts passed.`（新测试为独立脚本，不改变既有 94 套）。
- `node desktop/scripts/build-renderer.mjs` → exit 0，bundle 内含 `snapRect` 与 `is-layout-active`。
- 构建与同步：`node scripts/build-portable.mjs` → exit 0，zip 202,695,676 字节 / 5,689 条目 / 2026-12-19 21:29:11；源码 `bundle.js`（sha16 `27B552973B55F2C2`）= dist portable = E 一致；`index.html`（sha16 `2D87118B2AD68DD8`）源码/dist/E 一致；E 用户 `config.json` 未动、`state/` 保留；D 运行副本 `docs/` 已同步（D 无 desktop 目录，本轮只同步文档 + 保留插件副本）。
- 未实测：无头 Edge+CDP 的真实指针拖动后落点是否恰为 80 倍数（需本机桌面图形环境；本轮以纯函数 + 构建验证为主）。

### 7. 回滚与残余

- 回滚代码：删除 `desktop/renderer/layout-grid.js`，还原 `dashboard.jsx` / `index.html` 改动（`snapCard` 调用、`gridMetrics` 对齐、`sc-grid` 类、CSS 三行），重新 `build-renderer` 并重启桌面应用即可；localStorage 旧布局仍可读（宽松解析，坐标不必是 80 倍数）。
- 残余：
  - `computeAutoLayout` 的卡片高度现在会吸附（如 290→320、220→240、600→640），默认布局整体高度与 16px 初版/旧构建略有差异；
  - 拖动时显示 80px 网格线，空闲隐藏；
  - 列宽间距 `GAP=GRID=80`：自动排布三列之间的空隙为 80px，容器宽度扣除间距后若不足网格倍数会留出右侧余量；
  - 未改 `clampRect` 的最小尺寸常量 280/140，吸附只是在其之上再对齐（最窄容器 280 时宽度允许非 80 倍数）。

## 交接块（可直接转发）

```text
批次：2026-12-19 21:22 · 仪表盘布局 80px 网格吸附（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree；在 20:35 仪表盘批次之上）
改了哪些文件：
  - 新增 desktop/renderer/layout-grid.js（GRID=80、MIN_W=280、MIN_H=140、snapRect(rec,containerW)：x/y/w/h 最近 80 格点；w≥320、h≥160；w 上限 floor(rawW/80)*80；不越界；保留 hidden）
  - desktop/renderer/dashboard.jsx：import layout-grid；GAP=GRID=80；onMoveEnd/onMoveLostCapture/onResizeEnd/onResizeLostCapture 调 snapCard(id)；gridMetrics 列宽取 80 倍数（不足最小宽再减列）；computeAutoLayout/reconcileLayout/addSection 输出吸附矩形；sc-grid 拖动时加 is-layout-active
  - desktop/renderer/index.html：.sc-grid background-size 80px；.sc-grid.is-layout-active 画 80px 淡网格（空闲隐藏）
  - 新增 scripts/test-renderer-grid-snap.mjs（7 项检查）
  - 重建 desktop/renderer/bundle.js；重建便携包 dist/SurfCore-X-3.0.0-win-x64.zip 并同步 D 运行副本与 E 应用（保留用户 config.json/state）
测过什么：node scripts/test-renderer-grid-snap.mjs 7/7；node scripts/test-audit.mjs 94/94；node plugins/SurfCore-X/scripts/test-client-parts.mjs 通过；node desktop/scripts/build-renderer.mjs exit 0
构建与同步：build-renderer → desktop/renderer/bundle.js 661,555 字节（sha16 27B552973B55F2C2）、index.html 26,003 字节（sha16 2D87118B2AD68DD8）；build-portable exit 0（2026-12-19 21:29:11）：dist/SurfCore-X-3.0.0-win-x64.zip 202,695,676 字节 / 5,689 条目；源码=dist=zip 内 bundle 一致，index.html 源码=dist=E 一致；E 用户 config.json mtime 19:48:43 与 state/ 保留；D docs/ 已同步
建议层级：实现层（纯前端桌面渲染）
改动层级：实现层（无 API、无配置结构变更）
case 文档路径：docs/cases/2026-12-19-dashboard-grid-snap.md
完整逻辑与爆炸半径：见 case 七步；仅渲染进程 localStorage 布局数据被吸附对齐，不动后端/state/密钥/花钱
失败路径：布局保存失败仍走既有 saveError 警告条；snapRect 纯函数对非数字输入回落默认值，不抛异常
还没验证：真实无头 CDP 拖动落点目视；npm run test:regressions 全量
回滚：删 layout-grid.js + 还原 dashboard.jsx/index.html 三处 + 重建 bundle 并重启桌面应用；localStorage 旧布局仍可读
```
