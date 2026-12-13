# 2026-12-13 设置页改整页：去掉卡片框，改顶部标题 + 横向 tab + 吸底页脚

## 现象
- 用户在「设置 → SurfCore-X」看到的是整块空白（只有一条滚动条轨道），左侧导航条目正常。
- 用户明确要求：不要再做一个框，像梗百科 / 注入 / 上下文插件那样直接用整个页面。

## 排查得出的边界（先排除的）
1. 服务端正常：`plugin.log` 有 `已激活 v2.2.0`、5 个模块 `已启动`。
2. 前端产物一致：22 片 / 6874 行，`build-client --check`、`test-client-parts`、`test-client-contract` 全绿。
3. 注册形状与能正常显示的梗百科逐字段相同（`settings.section` + `id/order/label`），`dsh.client` 也相同。
4. `90-shell.js:230` 有「正在读取配置…」兜底，所以「连框都没有的纯空白」不是配置读取失败，只可能是组件没挂载，或异常在 React 边界之外被吞。

## 改动
| 文件 | 改动 |
|---|---|
| `lib/client/parts/00-core-base.js` | `.qbw-app` 去掉 `border / border-radius / background / box-shadow / max-width:1180px / max-height`；`.qbw-tabs` 从左侧竖排（154px 栏）改横向 sticky tablist；`.qbw-tab` 改底部 2px 品牌色下划线；`.qbw-main` 改 flex 列；`.qbw-body` 改 `flex:1 1 auto; min-height:0; padding:16px 2px 76px`（给吸底页脚留空间）；`.qbw-foot` 改 `position:sticky; bottom:0; flex:0 0 auto` + 背景模糊。 |
| `lib/client/parts/89-settings-layout.js` | `SettingsNavigation` 从「分组竖排 + 窄屏下拉」改成一条横向 `role=tablist`（概览在前，其余按 SETTINGS_GROUPS 摊平），`aria-selected` 标记当前页；`SETTINGS_GROUPS` 保留，供顺序与窄屏分组使用。 |
| `scripts/test-client-contract.mjs` | 断言跟随新语义：`role="tablist"` 与 `aria-selected`、`.qbw-tabs` 吸顶、`.qbw-foot` 吸底且内容区留 7x px 底部空间、`.qbw-app` 不许有 `border-radius`（防止卡片框回潮）。 |
| `scripts/sync-parts-manifest.mjs` | 本次改分片导致行号漂移，用它只重算 manifest（2 段更新，22 段 / 6874 行），不整份重切。 |

## 验证
```bash
cd plugins/SurfCore-X
node scripts/sync-parts-manifest.mjs   # manifest 已一致：22 段，6874 行
node scripts/build-client.mjs          # 已重建 lib/client.js：6874 行，sha=17afd2c2dc55
node scripts/test-client-parts.mjs     # ✓ 22 片 ≤400 行，拼接一致
node scripts/test-client-contract.mjs  # client contract tests OK
```
D 与 E 的 `client.js` 指纹一致 `17AFD2C2DC552646`。

## MCP 报错（未定案，下一步）
- 5 个 MCP 入口文件都存在且 `node --check` 全过；逐个试启 3 秒均正常（mcp-modules 暴露 1 个工具、mc-mcp 14 个工具、social/fs ready）。
- 用户描述是「每次进去都要提示 MCP 工具报错」，但没给原文；`~/.dsh/logs` 为空，拿不到宿主侧 toast。
- 待用户给一句原文/截图后按来源修；已知最可能是桥接未连时 `mcp-snowluma-safe` 的工具调用返回 `isError`，需要在工具层返回结构化 `code/hint` 而不是裸异常。

## 回滚
`_backups/client-parts-before-fullpage-<时间戳>/` 覆盖 `00-core-base.js`、`89-settings-layout.js`、`manifest.json`、`client.js`，再 `node scripts/sync-parts-manifest.mjs`。

## 残余
整页是否真的出现，要用户 Ctrl+R 后确认；若仍空白，则按「组件没挂载」分支处理（`package.json` 的 `dsh.client.immediately: true` + `module.exports` 形状对齐梗百科）。

## 追加（用户第二轮反馈，2026-12-13 15:20）
- 「把最底下几个按钮改到标题右边」：删掉 `SettingsFooter` 与 `.qbw-foot`，`保存 / 保存并重启 QQ 桥接 / 撤销改动 / 重新读取` 全部移进标题右侧 `.qbw-head-actions`；保存状态（无未保存改动 / 正在保存… / 配置读取失败）改成标题区一行小字 `role=status`，toast 文案也复用它。
- 「标题和上边栏一起，不因为下划而解体」：新增 `.qbw-topbar{position:sticky;top:0;z-index:3;backdrop-filter}`，把 `SettingsHeader + SettingsNavigation` 包成一个整体吸顶；`.qbw-tabs` 不再单独 sticky；内容区底部 padding 从 76px 收到 28px（不再需要给页脚留位）。
- 过程事故：改布局时把 `settingsIssue` / `SettingsFeedback` 一起切掉了，导致 `settingsIssue is not defined`（`client.js:6883`），已补回并删净旧 `SettingsFooter`。
- 门禁：manifest 22 段 / 6884 行；`build-client` sha=`e1b9b37d24f5`；`node --check lib/client.js` OK；`test-client-parts` ✓；`test-client-contract` ✓ OK；D/E 指纹 `E1B9B37D24F59F85`。
- 结构落地校验：`qbw-topbar` 3 处、`qbw-head-actions` 2 处、`SettingsFooter` 0 处。

## 追加二（用户 2026-12-13 15:31）
- 需求：「设置页新建一个『模块配置』，把所有模块的设置全部放到那里面，页面里也有选择器，选到哪个是哪个的设置，不然模块一多设置页很拥挤」。
- 做法：新增 tab `module-config`（排在「模块」后面），组件 `ModuleConfigTab`：左侧 220px 模块列表（`role=tab` + `aria-selected`），右侧渲染选中模块的 schema 表单（沿用 manifest `panel.sections` 分组与「显示高级项」开关），保存/撤销只作用于当前模块。
- 「模块」页瘦身：卡片里的内嵌配置表单整段删除，只留「去配置」按钮（跳到模块配置并带上该模块 id）；「显示高级项」也随表单一并移到配置页。
- 同时按用户要求删掉内置模块 `pet`（桌宠）：目录删除、README/MODULES.md/config.example 清理、示例代码里 launch 列表去掉桌宠项、`test-modules` 期望列表改成 voice/bili/memory/minecraft/qq-extra。
- 门禁：22 段 / 6992 行；`node --check` OK；`test-client-parts` ✓；`test-client-contract` ✓；`test-modules` ✓ 22 项；`test-audit` 94/94。
