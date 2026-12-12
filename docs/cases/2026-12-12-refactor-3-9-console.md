# 阶段 3-9：控制台路由域搬出 main()（bridge 14949 → 10401）

日期：2026-12-12 09:25
范围：`src/bridge.js` 的 `startConsoleServer` 全区（原 `:4174-8955`，4782 行）

## 1. 现象

`src/bridge.js` 在阶段 3-8 之后剩 14949 行，其中 `startConsoleServer` 一个函数占 4782 行（路由注册、请求解析、鉴权、每个 `/api/*` 的处理体全在里面），是 `main()` 里最后一块大石头，也是闸门 G3（`bridge.js` ≤200 行）唯一还挡路的部分。

## 2. 链路

- 上游：`main()` → `startConsoleServer()` → 读 `state/console-token`、建 `http.createServer`、注册 100+ 条路由。
- 下游：路由处理器读 `cfg` / `socialV2` / `state` / 各域实例（`voice`、`memory`、`scheduler`、`updates`…），并直接写 `state/*.json`。
- 读者：DSH 设置页（`plugins/SurfCore-X/lib/client.js`）、桌宠、`tools/*.mjs` 里的脚本、`src/mcp-*.js` 的 MCP server 都打这个 HTTP 面。

## 3. 机制

### 3.1 为什么是「一个 deps 工厂」而不是 12 个参数包

函数体里共享同一个 `st`（会话表）与 `cfg`（配置）快照，硬切会把它们复制成十几份。做法：`createConsoleServer(deps)` 拿到 **297 个 getter**，`startConsoleServer` 内部第一行 `const { … } = deps` 把名字绑进局部作用域，函数体一字不改。

用 getter 而不是传值，是因为配置热改（设置页保存后不重启）与会话表重建（DSH 重启）都必须读到最新值。

### 3.2 代价：getter 在解构那一刻全部求值

`const { a, b, c } = deps` 会**立即**调用三个 getter。任何一个 getter 背后名字在主域不存在，`startConsoleServer()` 第一行就抛 `ReferenceError`，HTTP 面整体起不来——而且是在 `main()` 里、`try/catch` 之外。

### 3.3 依赖是机器算的，机器会算错

用 `_free-vars.cjs`（按缩进切函数块 + 排除局部声明与 import）算出依赖表，仍有 **46 个是函数内部局部变量**被误判成依赖（`bot`、`media`、`card`、`meta`、`title`、`timeout`、`cached`、`ImportError` 等）。它们在 `src/bridge.js` 主域没有声明，getter 必然抛错。

判定手段：在装配点后插入临时探针块，把「求值抛错的名字」写进 `%TEMP%\surfcore-deps-miss.txt`（不能用 `console.error`——harness 的 vm context 里 `console` 是空实现，输出会被吞），跑一条最轻的测试拿到清单，再逐个回查「主域是否有声明」，没有的就是局部变量，删。

### 3.4 顺带暴露的两块孤儿常量

`WAKE_PRIORITY` 与 `TIMER_WAKE_REASONS` 声明在 `src/bridge.js` 主域深处，唯一的读者是 `src/bridge/wake-config.js`（`wakePriorityV2` / `isTimerWakeReason`）——它俩是自阶段 3-5 起就悬空的自由变量，只是没有被任何测试走到。搬迁后暴露成 `ReferenceError: WAKE_PRIORITY is not defined`。修法：把两块常量整体迁进 `wake-config.js` 的模块级（缩进降两级），`bridge.js` 里删掉。

## 4. 爆炸半径

- 进程数：1（桥接进程）。
- 读者数：设置页全部 14 个 tab、桌宠、`tools/*.mjs`、4 个 MCP server —— 全走这层 HTTP 面。
- 数据：读 `state/*.json`、`config.json`；写 `state/*`、备份文件。**不碰密钥**（consoleToken 只做比对）。
- 静默风险：若某个 getter 返回 `undefined`（而不是抛错），路由会静默降级（例如白名单变成空表 = 全放行）。因此本轮**只接受「能解析」或「删掉」两种状态**，不接受 `?? fallback` 兜底。

## 5. 取舍

| 路线 | 收益 | 成本 | 风险 |
| --- | --- | --- | --- |
| A. 整函数搬出 + deps getter（采用） | 一行不改地搬 4782 行；行为等价 | 需要精确的依赖表 | 漏依赖 → 起不来（当场失败，不静默） |
| B. 按路由分组拆成 10 个文件 | 结构更清 | 4782 行要重排、共享局部变量要重新设计 | 高，且本轮无测试覆盖 |
| C. 保留在 bridge.js，只做行数豁免 | 零风险 | 闸门 G3 永远过不了 | 技术债固化 |

选 A：失败模式是「立刻抛错」，可当场发现；B 的失败模式是「某条路由行为变了」，测试抓不到。

## 6. 生效与重启

- 改的是桥接进程的代码 → 需重启 QQ 桥接（设置页「保存并重启 QQ 桥接」或 `stop.bat` + `start.bat`）。
- DSH 侧无需重启（插件只提供 HTTP 面，页面刷新即可）。

## 7. 验证

```
node --check src/bridge.js            # 0
node --check src/bridge/console.js    # 0
node scripts/verify-refactor.mjs      # 17 通过 / 0 失败（含 15 条上游测试 + test-modules + test-modules-route）
node _dev\_feature-probe.mjs          # 五个模块路由全 200，「全部通过」
node scripts/verify-refactor.mjs --fast   # 主仓库 2 通过 / 0 失败
```

行数：`src/bridge.js` 14949 → **10401**；新增 `src/bridge/console.js` **5048 行**。

顺带修：`scripts/test-group-policy.mjs`、`test-dsh-model-follow.mjs`、`test-context-snapshot.mjs`、`test-token-budget.mjs` 原来断言「`src/bridge.js` 里出现某段代码」，搬走后必红但红得对——改成扫 `src/bridge.js` + `src/bridge/*.js` 全量源码。

## 8. 回滚与残余

- 回滚：`git revert <本轮提交>`；文件级回滚用 `_backups/refactor-<时间戳>/`（含被覆盖的 `src/bridge.js` 与 4 个测试脚本）。
- 残余：`main()` 仍约 10400 行（状态声明 + 18 个域的装配）。闸门 G3（≤200 行）要到阶段 3.5「状态对象 + 装配器」才能过：把 `const state/socialV2/cfg/…` 收进一个 `createRuntimeState()`，把 18 个域装配收进 `wireDomains(state)`，`main()` 只留启动顺序。
- 未验证：console 路由的**写路径**（POST/PUT）没有逐条真调，只靠 17 条测试与探针的 GET 覆盖；重启桥接后需手工点一遍设置页的保存（配置 / 唤醒 / 语音 / 记忆）。
