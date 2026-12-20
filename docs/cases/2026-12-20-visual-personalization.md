# 2026-12-20 桌面视觉个性化（亮/暗/系统、三套预设、模块自定义、网格与分区缩进）

## 现象

- 用户 m21279（paraphrased）：「叫 Astra 去重构一下所有的视觉效果，增加可选的亮色、暗色、跟随系统的模式，设置页增加一个专门的个性化页面，然后预设的界面风格有默认简约风格、默认亚克力风格、默认液态毛玻璃风格，也可以通过模块自定义，然后除了风格其它各项也都可以自定义比如网格大小，主页面每个分区离贴到的边上实际上会有多少百分之多少（1 到 300）格子的缩进……」
- 改造前桌面控制台只有一套暗色主题、固定 80px 网格，主页面只有整页边距，无法按分区控制缩进；设置页没有个性化入口，插件/用户模块也没有声明界面风格的契约。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 | Windows（Electron 45.8.2 桌面壳） |
| SurfCore-X | 3.0.0（未提交工作区，`commits=worktree`） |
| 入口 | `desktop/renderer/main.jsx` → `desktop/renderer/bundle.js` |
| 持久化 | `GET/POST /dsh-surfcore/api/desktop/ui-state`（`state/desktop-ui-state.json`）+ `localStorage` 同源兜底 |

## 根因

- 视觉层：`desktop/renderer/index.html` 的样式为单一暗色值，颜色/材质/边框/阴影没有共享 token，也没有 `data-sc-mode` / `data-sc-style` 之上的主题层。
- 布局层：`desktop/renderer/layout-grid.js` 的 `snapRect()` 把 `GRID=80` 写死，`dashboard.jsx` 只存 `x/y/w/h/hidden`，没有 `gridSize` 与分区缩进字段；旧代码把 80 当成常量，换成变量时还要保证旧坐标不被改写。
- 扩展层：模块只能注册主页面卡片，没有 `kind: 'appearance'` 的贡献通道；如果允许模块直接注入任意 CSS，会带来样式逃逸与注入风险。
- 持久化：外观与布局如果各自写整个 `ui-state` 文件会互相覆盖；如果只靠 `localStorage`，桌面壳随机端口会让 origin 变化丢数据（历史问题，已由宿主文件持久化兜底）。

## 完整逻辑（给用户看的那一遍）

- **链路**：`personalization.jsx`（设置 → 个性化）读取/修改 `appearance` 状态 → `appearance.js` 校验并 `applyAppearance(document, mode, preset)` 写入 `document.documentElement.dataset.scMode/scStyle` 与共享 CSS 变量 → `index.html` 的 `[data-sc-mode="dark"]`、`[data-sc-style="acrylic"]`、`[data-sc-style="liquid"]` 规则消费变量；`dashboard.jsx` 用 `layout-grid.js` 的 `snapRect()` / `insetRect()` 计算几何，`desktop/host/server.mjs` 的 `GET/POST /dsh-surfcore/api/desktop/ui-state` 按顶层字段串行原子合并并写 `state/desktop-ui-state.json`。模块通过 `api.dashboard.register({ kind: 'appearance', ... })` 或 `window.surfcoreAppearance.register(moduleId, payload)` 贡献风格；收集/校验在 `collectAppearancePresets()` / `createAppearanceRegistry()`，非法 token 被拒绝并返回 issues。
- **机制**：主题不是多层覆盖，而是「模式（system/light/dark）× 预设（minimal/acrylic/liquid 或模块预设）」的共享 CSS 变量与材质类切换；失败不会阻断其它预设。网格与缩进是视觉属性，不改变旧 `x/y/w/h/hidden` 的含义：`snapRect(rec, containerW, step=GRID)` 按当前步长吸附，`insetRect(rect, step, percent)` 每侧目标缩进为 `step * percent / 100`（默认 10%），并按卡片尺寸限制 dx/dy 以保留内容空间（宽 ≥240、高 ≥116）；拖动/缩放只在松手时提交，取消不写入。旧坐标在改网格/改缩进时不改写，只在新拖动/缩放或显式重置时更新。
- **爆炸半径**：仅桌面渲染层 + 宿主 `ui-state` 文件 + 配置/状态（新增 `appearance` v1 顶层字段与 `appearanceSavedAt`；不触碰用户 `config.json`、QQ token、记忆、角色）；进程数 1 个桌面窗口，无外部网络请求。若 `appearance` 文件损坏，宿主拒绝覆盖并返回结构化错误，`localStorage` 只作同源兜底；不静默覆盖用户数据。
- **取舍**：① 选项 A 是每个主题各写一份完整 CSS/独立样式表；选项 B 是共享颜色/材质/边框/阴影变量 + `data-sc-*` 属性切换。选 B：模块能用有限、可校验的 token 扩展，避免任意 CSS 注入。② 外观持久化选宿主 `ui-state` 原子合并 + localStorage 兜底，而不是只写 localStorage（随机端口 origin 变化会丢）。③ 缩进选「每侧像素 = 网格 × 百分比 ÷ 100」并在小卡片自动封顶，而不是只设 margins 常量：兼顾可调与不压扁内容。④ 模块风格贡献走注册表校验，不直接接受 `style` 字符串。
- **生效与重启**：修改 `desktop/renderer/*` 后运行 `node desktop/scripts/build-renderer.mjs` 重建 `bundle.js`/`index.html`，重启桌面应用生效；设置页的保存/撤销/恢复默认是即时预览 + 用户确认保存；模块外观贡献取决于模块注册表刷新。

## 修法

- 新增 `desktop/renderer/appearance.js`：`APPEARANCE_KEY`、`BUILTIN_PRESETS`（minimal/acrylic/liquid）、`DEFAULT_APPEARANCE`、`resolveMode()`、`readAppearance()`（校验 version/mode/preset/gridSize 24–240/insetPercent 1–300/sectionInsets）、`applyAppearance()`、`collectAppearancePresets()`、`createAppearanceRegistry()`、`readAppearanceCache()`/`writeAppearanceCache()`。
- 新增 `desktop/renderer/personalization.jsx`：设置 →「个性化」页，支持亮/暗/跟随系统、三套预设卡片、模块预设、保存/撤销/恢复默认、网格大小 24–240px、全局缩进 1–300%、单分区自定义缩进及「恢复继承」；对加载失败、缓存损坏、保存失败显示具体错误与重试。
- 修改 `desktop/renderer/main.jsx` 接入个性化页；`desktop/renderer/layout-grid.js` 增加 `GRID_MIN/GRID_MAX/INSET_MIN/INSET_MAX/DEFAULT_INSET/insetPixels/insetRect`；`desktop/renderer/dashboard.jsx` 接入当前网格与缩进计算、运行时网格覆盖层、松手提交；`desktop/renderer/index.html` 增加共享 token、材质/深色/浅色规则与 `.sc-qqbr-*` 相关样式；`desktop/renderer/env-shim.js` 接入外观状态；`desktop/renderer/bundle.js` 重建。
- 修改 `desktop/host/server.mjs`：`ui-state` 端点支持顶层字段串行原子合并（`appearance` v1 + `appearanceSavedAt`），布局与外观并发保存互不覆盖，损坏文件不覆盖并返回结构化失败。
- 新增 `scripts/test-desktop-appearance.mjs`；扩展/保持 `scripts/test-desktop-ui-state.mjs`（18 checks）、`scripts/test-renderer-grid-snap.mjs`（7 checks）与 `scripts/test-qqbridge-llbot-ui.mjs`。
- 回滚：恢复本批之前的 `desktop/renderer/*`、`desktop/host/server.mjs` 与 `bundle.js`（旧版本备份在同步时另存）；用户删除 `state/desktop-ui-state.json` 的 `appearance` 字段或整个文件即可回到默认外观，不影响旧布局字段；不修改用户 `config.json`。

## 验证

- 自动化：`node scripts/test-desktop-appearance.mjs` 通过（模式/schema/坏缓存/模块注册/安全 token/网格与缩进/SSR/bundle 契约）；`node scripts/test-desktop-ui-state.mjs` 18/18；`node scripts/test-renderer-grid-snap.mjs` 7/7；`node scripts/test-qqbridge-llbot-ui.mjs` 317 断言；新增外观/布局/桥接/Native 套件已登记到 `scripts/test-audit.mjs`，`node scripts/test-audit.mjs` → **112/112 scripts passed**（exit 0）。
- 失败路径：模块贡献无效 token（如 `tint:'url(a)'`、含无效 preset id）被拒并显示 issues；`appearance.cache-read` 等缓存问题显示原因与重试；`ui-state` 写入失败返回 `UI_STATE_*` 结构化 `code/error/hint`；损坏文件不被覆盖。
- 未验证：真实 Electron 窗口目视/鼠标拖拽手感与不同 DPI；真实模块动态注册外观后的逐像素截图；第三方 SnowLuma 官方 WebUI 不继承桌面主题（已知限制）；`npm run test:regressions` 全量未跑。

## 遗留 / 后续

- 需要做真机目视验收（亮/暗/系统、三套材质、24–240px 网格、1–300% 缩进、连续保存/撤销/恢复默认）。
- 文档与测试登记需随本批次同步到 `docs/cases/README.md`、`docs/RELEASE-QUEUE.md`、`docs/HANDOFF.md`、`README.md`、`CHANGELOG.md`。
