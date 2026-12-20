# 2026-12-13 设置页整块空白：加渲染护栏让错误可见

## 现象

DSH 重启后打开「设置 → SurfCore-X」，右侧整块区域空白：没有标题、没有状态点、没有卡片边框，只剩一条滚动条轨道。左侧设置导航里 `SurfCore-X` 条目正常显示、可点击。

## 排查（按链路）

1. **服务端**：`~/.dsh/surfcore/plugin.log` 显示 `06:57:08Z 已激活 v2.2.0`，`[boot] 模块已加载 pid=54236`，bili/memory/pet/qq-extra/voice 五个模块全部 `已启动` → 插件本体正常，不是 apply 抛错。
2. **前端文件**：`lib/client.js` 6875 行 / 22 片，`build-client.mjs --check` 与 `test-client-parts.mjs` 均通过 → 分片与产物一致，没有半截文件。
3. **模块加载**：用 `_dev/_client-smoke.mjs`（Node 里按 `window.__ModuleLoader__.load` 格式加载 client.js，桩 React/DOM）跑：factory 正常返回 `apply/QQBIliWhaleSection/...`，`apply()` 正常注册 `settings.section:surfcore` → 模块能加载、能注册。
4. **浏览器专有 API**：`grep process./Buffer/__dirname` 0 命中，`IntersectionObserver/ResizeObserver/crypto.` 0 命中 → 不是 Node 专有全局在浏览器缺失。
5. **结论**：左侧导航能出现说明 `slots.register` 成功，但组件渲染结果为空 → **渲染期抛错被 DSH 的插槽吞掉**，浏览器控制台看不到（Electron 无 remote-debugging-port，取不到 console）。

## 处置

1. **加护栏（本提交）**：`90-shell.js` 新增 `SettingsErrorBoundary`（class 组件 + `getDerivedStateFromError`），把 `QQBIliWhaleSection` 包起来；注册的组件换成 `SurfCoreSection`。出错时面板里直接画出 `error.message` + 前 8 行栈 + 「Ctrl+R 刷新重试」，用户可以把红字复制给助手。
2. **补桩**：`scripts/test-client-contract.mjs` 的 React 桩补 `Component / useId / Fragment / memo / forwardRef`，否则 class 护栏在契约测试里会直接 `Class extends value undefined`。
3. **新增工具**：`scripts/sync-parts-manifest.mjs` —— 只重算 `parts/manifest.json` 的 `lines/from/to`（改分片后行号会漂移，`build-client.mjs` 不写 manifest，之前靠 `split-client-parts.mjs` 整份重切才修好）。
4. **顺带修配置**：`~/.dsh/surfcore/config.json` 的 `qqbotRoot` 还指向已搬走的 `E:\项目（DeepSeek Harness）\001\surfcore`（目录不存在），改成自用仓库 `D:\才不是大肥鱼\surfcore`；旧文件备份为 `config.json.bak-2026-12-13T07-07-47-325Z`。

## 验证

```bash
cd plugins/SurfCore-X
node scripts/build-client.mjs --check        # client.js 与 parts 一致（6875 行，22 段）
node scripts/test-client-parts.mjs           # ✓ 22 片，每片 ≤400 行
node scripts/test-client-contract.mjs        # client contract tests OK
node ../../_dev/_client-smoke.mjs lib/client.js   # ✅ 渲染 settings.section OK
```

## 回滚

`lib/client.js`、`lib/client/parts/90-shell.js`、`lib/client/parts/manifest.json`、`scripts/test-client-contract.mjs` 直接用 `_backups/<时间戳>` 覆盖回去；`sync-parts-manifest.mjs` 可直接删。

## 残余

护栏只保证「错误看得见」，**根因还没锁定**：需要用户刷新一次，把面板里的红字（或仍空白的样子）回传，再按栈定位到具体组件。
