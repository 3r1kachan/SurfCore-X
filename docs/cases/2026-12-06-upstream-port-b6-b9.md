# 2026-12-06 上游 v0.8.9 功能移植：B2 / B7 / B9 / B8

## 1. 现象

SurfCore-X 分叉自上游 `0.7.23`，上游后来在 **`v0.8.9`** 里把这批能力做完了：
群分层唤醒、短指令过滤、硬直唤醒判定、离线补发、模型选择回退、会话映射、
上下文快照、收尾计划、DSH 健康自检、账单导出、向量记忆。

`docs/guides/UPSTREAM-PORT-PLAN.md` 把它们的接线点全部标在 `src/bridge.js` 里，
但本地 `src/bridge.js`（940 KB）与上游（979 KB）各自长过，**整段覆盖会掉功能**，
只能逐处接。本 case 记录 B1 之后的四批：**B2 唤醒过滤与合并窗口、B7 DSH 健康自检、
B9 账单导出、B8 向量记忆（第二引擎，默认关）**。

## 2. 完整逻辑（链路 / 机制 / 爆炸半径）

### 2.1 B2 唤醒过滤与分窗

- 链路：QQ → `handleIncoming` → `evaluateWakeTriggerV2`（决定「这算哪种唤醒」）
  → `scheduleWakeV2`（合并窗口内多次事件并成一次）→ 桥接拉 LLM。
- 机制：上游把「灌水判定」和「按场景分窗」抽成 `src/wake-filter.js`、`src/wake-batch.js`，
  但 **它的 bridge 也没接**（`grep` 结果为空）。我们按可用性最小的方式接：
  - `evaluateWakeTriggerV2` 里 `anyMessage` 分支前加一道 `isJunkMessage(plainContent)`，
    只影响「群里随便说句话就叫醒」这条路；`atMention` / 关键词 / 私聊 / 定时器一律不变。
  - `scheduleWakeV2` 的 `batchMs` 仍默认取 `st.wakeConfig.batchWindowMs`（8000ms），
    **只有**显式打开 `st.wakeConfig.batch.enabled` 才走 `batchWindowFor(key, reason, wake)`。
- 爆炸半径：只改「值不值一次唤醒」，不改消息入站、不碰未读、不花钱；关掉即回到原行为。

### 2.2 B7 DSH 健康自检

- 链路：DSH 就绪（`dshReady` false → true）→ `auditDshHealth('dsh-ready')`。
- 机制：两件事都只**报告**：
  1. `checkProfileMcp(home)` 扫 `~/.dsh/profiles/*/cordis.patch.yml`，缺 `mcp-snowluma` /
     `mcp-web-search-safe` / `mcp-modules` 就写 `gateEvents` 的 `dsh-profile-mcp-missing`（L2），
     建议里写明「**宿主机终端**运行 `node scripts/setup-dsh.mjs`」与「脚本本身不会重启 DSH」，
     并标 `manualOnly: true`（QQ 会话里的模型没有本地工具，点了也跑不了）。
  2. 按 `modePreset(key, currentMode, cfg)` 比对 `state.sessions` 里每个会话的 `agentPreset`，
     不一致时写 `session-preset-rebuilt`（L1）。**默认不重建**，只有
     `socialV2.dsh.autoRebuildSession === true` 才 `retireSession(key)`——
     自动重建会让进行中的对话「失忆」，这条按计划保留为手动开关。
- 另配套 `POST /api/dsh/repair`（`handleDshRepair`）：只由设置页按钮显式触发，
  校验 profile 名、跑 `scripts/setup-dsh.mjs`（Electron 宿主用 `ELECTRON_RUN_AS_NODE=1`，
  没有内置 node 就回退系统 `node`），缺脚本返回 `DSH_REPAIR_SCRIPT_MISSING`。
- 爆炸半径：只读 profile / 只读 DSH 会话列表；除 `repair` 外不写任何配置；
  默认不退役会话，不会打断正在聊的天。

### 2.3 B9 账单导出

- 链路：设置页「Token 额度」→ `GET /api/billing` → 读 `state/token-usage-daily.json`。
- 机制：上游 `src/billing-report.js` 会输出 Markdown 账单，但它的输入是
  `token-usage.jsonl`（**本机还没写这个文件**，`token-ledger` 只在有 usage 时追加）。
  所以这里用 plug-in 侧已有的日聚合：
  - 每次读的时候把「今天」那份快照写进 `state/billing-days.json`（按 day 去重、保留 60 天）；
  - 返回 `today` / `days` / `week`（近 7 天成本与 token 合计）/ `budget`（阈值）；
  - `token-usage-daily.json` 只存当天，跨天后由这份归档续上——**这就是「近 7 天」的来源**。
- 爆炸半径：只读 + 写一个自己的归档文件；不碰 `config.json`、不改额度。

### 2.4 B8 向量记忆（memory 模块第二引擎）

- 链路：`modules/builtin/memory` 的 `GET /api/modules/memory/engine` → `lib/vector-memory.js`
  的 `vectorMemoryStatusNow()` / `vectorMemoryConfig()` / `vectorMemoryPathsNow()`。
- 机制：`engine` 配置（`keyword` 默认 / `vector`）、`embeddingModel`、`topK` 三项进模块
  `config` 与设置页面板；`/engine` 如实返回 `requested` / `effective` / `reason`：
  - 配了 `vector` 但 embedding 服务不可用 → `effective: 'keyword'`，`reason: 'embedding 不可用（…）'`；
  - 服务可用但索引为空 → `effective: 'keyword'`，`reason: '索引为空'`；
  - 都就绪 → `effective: 'vector'`。
  **不假装成功**：界面显示的是回落后的真实引擎。
- 爆炸半径：只影响检索走哪条路；默认 `keyword` 与今天的行为完全一致。

## 3. 修法（文件清单）

| 文件 | 改动 |
| --- | --- |
| `src/bridge.js` | 导入 `isJunkMessage` / `batchWindowFor`；`anyMessage` 前加灌水判定；`batchMs` 支持 `batch.enabled` 分窗；新增 `auditDshHealth()` 并在 `dshReady` 后调用；`closeConversationV2` 接 `planClose`；`/api/socialV2/snapshot`、`/api/socialV2/group-policy`、`/api/socialV2/qq-at`、`/api/socialV2/outbox` 等端点 |
| `src/mcp-snowluma-safe.js` | 工具面 `TOOL_PROFILE` / `PROFILE_HIDDEN`；`qq_get_context_snapshot` 工具 |
| `src/persona-layers.js` | 换成上游 v0.8.9 版（`tone` / `identity` / `personaMode`） |
| `plugins/surfcore/lib/index.js` | `handleDshRepair`、`handleBilling`、`handleGroupPolicy` 与三条路由；`dshMode`/`dshOwnerQQ` 走 `unwrapSchemaValue` |
| `plugins/surfcore/lib/client.js` | `GroupPolicyPanel`（挂进 `WakeTab`）、工具面模式说明、跟随 DSH 默认模型开关 |
| `plugins/surfcore/modules/builtin/memory/*` | `engine` / `embeddingModel` / `topK` 配置与 `/engine` 状态路由 |
| `scripts/test-*.mjs` | 14 条上游测试 + `audit-bridge-harness.mjs`（上游版） |

## 4. 验证

```powershell
cd D:\SurfCore-X\surfcore
# 14 条上游测试
node scripts\test-safe-text.mjs; node scripts\test-group-policy.mjs; node scripts\test-wake-policy.mjs
node scripts\test-command-spam.mjs; node scripts\test-outbox.mjs; node scripts\test-model-options.mjs
node scripts\test-dsh-model-follow.mjs; node scripts\test-schema-volatile.mjs; node scripts\test-session-map.mjs
node scripts\test-action-planner.mjs; node scripts\test-context-snapshot.mjs
node scripts\test-persona-wake-injection.mjs; node scripts\test-dsh-health.mjs; node scripts\test-qq-at.mjs
# 模块系统
node plugins\surfcore\scripts\test-modules.mjs          # 22 项
node plugins\surfcore\scripts\test-modules-route.mjs     # 9 项
```

实测：**14/14、22/22、9/9 全绿**（副本 `E:\项目（DeepSeek Harness）\001\_dev\surfcore`
与原仓库各跑一遍，结果一致）。

手工冒烟：设置页 → 唤醒 → 群分层卡片能读到群列表；Token 额度页 `GET /api/billing`
返回 `week.cost`；模块页 memory 卡片「检索方式」能保存 `vector` 且状态里显示回落原因。

## 5. 回滚

```powershell
# 只回滚本批
Copy-Item D:\SurfCore-X\surfcore\_backups\upstream-port-b1-b5-*\src\bridge.js D:\SurfCore-X\surfcore\src\bridge.js -Force
```

或直接 `git checkout -- src/bridge.js plugins/surfcore/lib/index.js`（仓库有 git 时）。
`state/billing-days.json` 可安全删除，下次读会重建。

## 6. 残余与已知边界

- `session-rollover`（会话滚动）仍未接线：它会按当前轮上下文重置会话，属于「可能失忆」的高风险项，
  按 `UPSTREAM-PORT-PLAN.md` 留到最后单独评估。
- `wake-filter` 的 `evaluateLocalFilter`（更复杂的本地过滤）没接，只用了 `isJunkMessage`。
- `/api/billing` 的 `days` 从本 case 上线那天起才有历史；之前的用量只能看 `token-usage-daily.json` 的当天值。
- 向量记忆的**写入/重建**（`rebuildVectorMemory`）还没挂到界面，目前只做「读状态 + 回落」，
  真要跑索引得先配好 embedding 再用 `vectorMemorySnapshot` 那条链路。
