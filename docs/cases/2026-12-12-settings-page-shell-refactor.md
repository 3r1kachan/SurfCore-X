# 设置页壳层重构与可见失败反馈

## 现象

- 用户看到的设置页把 17 个入口挤在一条横向标签栏里，功能分组不明显，窄窗口需要横向滚动，保存和错误状态分散在页面底部。
- 影响面是 SurfCore-X 设置页的发现效率、键盘操作和窄屏可用性。配置接口、字段路径和业务页继续复用原实现，已有配置不会被迁移或覆盖。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 / DSH 版本 | Windows / DSH 0.2.1-rc.2 |
| SurfCore-X 版本 | 2.0.2 工作树 |
| 安装方式 | 工作区源码 |
| 其它相关版本 | React 由 DSH ModuleLoader 注入 |

## 根因

- 代码位置：`plugins/SurfCore-X/lib/client/parts/00-core-base.js`、`01-ui-widgets.js`、`90-shell.js`。原壳层只有一条 flat `.qbw-tabs`，状态通知由父组件字符串控制，通用 `Section` 用可点击标题表达折叠，字段没有统一的 label/id 关联。
- 问题链条：入口数量增长后仍沿用横向导航，信息架构和 viewport 没有共同的布局约束。窄屏下导航、正文和 footer 同时争夺宽度。保存冲突和读取失败虽有异常对象，却缺少页面内稳定的 code、error、hint 出口，用户无法判断下一步。
- 之前没发现：现有测试主要验证字段、API 和生成产物，未钉住壳层的导航分组、窄屏替代入口、Section 可访问性和可见失败路径。

## 完整逻辑（给用户看的那一遍）

- **链路**：DSH 加载 `plugins/SurfCore-X/lib/client.js`，它由 `lib/client/parts/manifest.json` 把分片拼接生成。设置页从 `/dsh-surfcore/api/config`、`/overview`、`/token-budget` 读取数据，字段修改仍由原有 `setPath` 写入本地草稿，底部保存仍提交原有 `/config` 接口。`89-settings-layout.js` 只负责壳层组件和导航，不接管业务 API。
- **机制**：桌面宽度使用侧栏导航，入口按角色与互动、平台接入、运行管理、工具与维护分组。容器宽度不足时切换成原生 select，避免横向标签栏溢出。每个通用 Field 生成稳定 id，并将提示文本通过 `aria-describedby` 关联。Section 使用 button 的 `aria-expanded` 和 `aria-controls` 控制面板。读取、保存、重启失败统一转成 `{ ok:false, code, error, hint }` 并渲染在当前页面。
- **爆炸半径**：1 个 DSH 设置进程 × 1 个设置页读者 × 报错路径权重 1 = 1 分。改动只影响前端布局、状态呈现和可访问性属性，不写密钥、不改变配置字段语义、不产生外部发送或费用。
- **取舍**：路线 A 是继续在横向标签栏上增加滚动和颜色提示，改动小但入口继续平铺，窄屏发现性差。路线 B 是把壳层拆成分组侧栏、窄屏 select、统一 footer 和结构化反馈，改动范围更大但业务页无需重写，回滚也只需恢复这 6 个前端文件。选择路线 B。
- **生效与重启**：`lib/client.js` 是 DSH 设置插槽读取的单文件，修改后运行 `node plugins/SurfCore-X/scripts/build-client.mjs` 生成它。已运行中的 DSH 热重载能力取决于宿主，完整验证建议重新打开设置页，若宿主缓存旧插件则重启 DSH。

## 修法

- 新增 `89-settings-layout.js`，集中管理导航分组、状态头、结构化错误卡和 footer。
- 更新基础 CSS，加入 sidebar/main/compact navigation、container query、窄屏单列、可见 focus ring 和不遮断的 footer 操作区。
- 更新 `Field`、`ListInput`、`JsonCell` 和 `Section`，补齐 label/id、提示关联、键盘可用折叠和受控面板。
- `90-shell.js` 使用 `goTab` 统一切页，切页后把焦点放到页面标题，读取并行化，覆盖未保存改动前要求确认，失败路径展示 code/error/hint。
- 回滚方式：恢复 `00-core-base.js`、`01-ui-widgets.js`、`90-shell.js`、`manifest.json`、`test-client-contract.mjs` 和删除 `89-settings-layout.js`，再运行构建脚本重生成 `lib/client.js`。

## 验证

- 自动化：`node plugins/SurfCore-X/scripts/build-client.mjs --check`、`node plugins/SurfCore-X/scripts/test-client-parts.mjs`、`node plugins/SurfCore-X/scripts/test-client-contract.mjs` 均通过。`npm.cmd run test:audit` 的审计主体结果为 `Audit suite: 95/95 scripts passed`。
- 失败路径：保存冲突使用 `CONFIG_STALE`，页面提示“保存被拒绝”并给出“重新读取”下一步。读取配置失败显示红色 alert 和“重试”按钮。覆盖未保存草稿的重新读取先弹出确认。契约测试固定 `code`、`hint`、`role=alert` 和确认文案。
- 手工/集成验证：已完成源码构建、分片一致性和契约检查。当前会话未能通过浏览器/宿主设置页完成截图级 GUI 验证，因此不把视觉效果写成已实测结论。
- 没验证到的部分：真实 DSH 窗口中的浅色/深色主题、实际容器宽度断点和宿主热重载后的页面截图仍需在运行中的设置页复核。

## 遗留 / 后续

- 如需发布，在发布会话中按 `docs/RELEASE.md` 读取 HEAD 清单并执行真实归档核对。编辑会话不改版本号、不打 tag、不推送。
- `npm run test:audit` 直接调用时会被 Windows ExecutionPolicy 拦截 `npm.ps1`，本次使用等价的 `npm.cmd run test:audit` 完成测试。审计尾部还有工作树基线提示 `release/install-manifest.json` 在磁盘但不在当前 HEAD，这与本次设置页改动无关，发布前需按发布会话清单处理。
