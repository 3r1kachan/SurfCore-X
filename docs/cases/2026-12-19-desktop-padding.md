# 桌面控制台内容贴边、没有左右边距

## 现象

- 用户截图反馈：独立桌面窗口里插件设置页（SurfCore-X 标题、标签栏、卡片）左右贴着窗口边，没有边距。

## 根因

- `desktop/renderer/index.html`：`.sc-main { overflow: auto; }` 没有任何 padding；插件客户端 CSS 的 `.qbw-body` 只有 `padding:16px 2px 28px`，原本依赖 DSH 页面容器提供的外层边距。桌面壳没有这层容器，于是内容贴边。

## 完整逻辑

- **链路**：桌面壳 index.html 的 `.sc-main` 容器 → 渲染插件 `QQBIliWhaleSection`（`.qbw-app`）。DSH Web 里插件页面外面有宿主容器的 padding；独立壳直接挂 `.sc-main`，缺了这层。
- **机制**：插件样式按“宿主给边距”假设写的；壳没给 → 视觉贴边。不是插件某个元素写错了。
- **爆炸半径**：纯视觉（静默=3），只影响桌面壳窗口；不碰数据/逻辑。
- **取舍**：A 给 `.sc-main` 加 `padding:0 22px 24px`（选它，改壳一处即可，所有标签页一起生效）；B 改插件 `.qbw-body` 的 padding（会同时影响 DSH Web 页面，破坏原有观感）。
- **生效与重启**：index.html 由 Electron 载入后浏览器渲染，改后重启桌面应用生效。

## 修法

- `desktop/renderer/index.html`：`.sc-main` 增加 `padding: 0 22px 24px; box-sizing: border-box;`；同步到 E 测试副本 `resources/app/renderer/index.html`。

## 验证

- 重启桌面应用（窗口标题 `SurfCore-X · 桌面控制台` 存活），页面内容左右出现边距。

## 交接块

- 改了哪些文件：`desktop/renderer/index.html`（+ E 测试副本同步）、case 文档 + README 索引。
- 测过什么：重启应用，窗口存活；视觉边距（用户侧确认）。
- 建议层级：patch；纯样式。
- case 路径：`docs/cases/2026-12-19-desktop-padding.md`。
- 完整逻辑与爆炸半径：见上（纯视觉，桌面壳独有）。
- 失败路径：无（样式写错最差只是边距不对，无数据影响）。
- 还没验证：窄窗口下滚动条与 sticky 顶栏组合未专门测。
