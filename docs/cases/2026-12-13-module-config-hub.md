# 模块自有界面收进「模块配置」页

- 日期：2026-12-13
- 现象：顶部标签行随模块数量增长（语音 / B站 / 观看历史 / 记忆 / Minecraft 各占一个），用户要求「顶部只显示核心 tab，模块自己的设置页放到模块配置里切换」。

## 完整逻辑

1. **链路**：`lib/client/parts/90-shell.js` 的 `TABS` 决定顶部标签；`renderTab` 按 `tab === "x"` 渲染各页。`lib/client/parts/18-ui-modules.js` 的 `ModulesTab` 负责模块卡片。测试 `scripts/test-client-parts.mjs` 断言「每个 `tab ===` 分支都要有 TABS 条目」。
2. **机制**：模块页原本只是卡片列表，模块自己的界面仍是顶层标签——模块多一个就多一个标签，没有上限。
3. **改法**：TABS 删掉 `voice/bili/watch/memory/mc`，把 `modules` 改名「模块配置」；shell 以 `subs` 把 `VoiceTab/BiliTab/WatchTab/MemoryTab/McTab` 懒渲染函数传进 `ModulesTab`；模块页顶部选择器同时列「运行页」和「配置表单」；`ModuleConfigTab` 增加 `embedded` 模式，嵌在模块页里。
4. **取舍**：也可以把模块界面做成独立路由页面，但会绕开设置页的统一布局与保存按钮；收进模块页改动最小、可回滚。
5. **生效**：改完必须重建 `lib/client.js`（`scripts/build-client.mjs`）并**完全退出 DSH** 重开——桌面版 `Ctrl+R` 不会重载插件 bundle。
6. **验证**：`node scripts/test-client-parts.mjs`（22 片，`HIDDEN_TABS` 白名单生效）、`node scripts/test-client-contract.mjs`、`node scripts/test-modules.mjs` 全绿；设置页顶部 11 个标签，模块配置页内可切到各模块。
7. **回滚**：把 `HIDDEN_TABS` 清空、恢复 TABS 五个条目、`ModulesTab` 去掉 `subs` 即可。
