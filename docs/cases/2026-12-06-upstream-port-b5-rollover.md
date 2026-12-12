# 2026-12-06 · B5 会话滚动（session-rollover）接线

## 1. 现象 / 需求

上游 v0.8.9 有一整套「上下文到了就换一个新会话」的机制：`session-rollover.js` 负责算阈值与生成交接块，bridge 负责在**合适的时机**真的换会话。我们之前只搬了模块文件，没有接线——`scripts/test-session-rollover.mjs` 因此长期红着，被挪进 `scripts/pending/`。

## 2. 环境

- 副本：`E:\项目（DeepSeek Harness）\001\_dev\surfcore`
- 原仓库：`D:\SurfCore-X\surfcore`
- 上游参照：`%TEMP%\sfc-gh\up\surfcore-0.8.9\src\bridge.js:15086` 起的 `maybeRollSessionV2`

## 3. 根因（为什么不能"顺手接一下"）

1. **时机错就是丢消息**：`retireSession()` 会轮换 `agentToken`，而模型手里拿到的提示词/工具参数里还是旧 token。如果在「这一轮正要投递」时换会话，这一轮的回复会 403 丢掉。上游的解法是**两段式**：先记 `rolloverPending`，让当前轮正常跑完；下一轮投递开始前（提示词尚未构建）再真正换。
2. **交接块会被正文重建覆盖**：`deliverPromptNow` 里 `promptText` 在会话创建之后才 `buildWakePromptV2()` 生成，交接块必须贴在那之后。
3. **基线不清零会连环滚**：滚动判定用「本会话用了多少」，不是历史累计。换会话后 `sessionBaseTokens` 必须重置。

## 4. 完整逻辑

| 位置 | 改动 |
| --- | --- |
| `src/bridge.js` 顶部 | `import { buildHandoffBlock, handoffIsUseful, normalizeRolloverConfig, shouldRollSession } from './session-rollover.js';` |
| `src/bridge.js`（`retireSession` 之前） | 新增 `consumeHandoffV2(key)`（取一次就清）、`maybeRollSessionV2(key, { forceRoll })` |
| `deliverPromptNow` 的 `ensureSession` 之前 | `if (getSocialV2State(key)?.rolloverPending === true) maybeRollSessionV2(key);` |
| `ensureSession` 之后 | `sessionBaseTokens` 首次置为 `tokenLedger.sessionTotal(sessionId)` |
| `promptText = buildWakePromptV2(...)` 之后 | `const handoffBlock = consumeHandoffV2(key); if (handoffBlock) promptText += "\n\n" + handoffBlock;` |

`maybeRollSessionV2` 的行为：

- 没有会话、`st.rolling`、或 `rollCfg.enabled !== true` 且无 `rolloverPending` → 直接 `null`（**默认关，行为不变**）。
- 用 `tokenLedger.sessionContextTokens(sessionId)`（当前轮上下文）与 `shouldRollSession({ contextTokens, turns, config })` 判定。
- 判定成立且不是「已 pending」→ 记 `rolloverPending = true` + 日志，返回 `{ deferred: true }`，**本轮不换**。
- 下一轮进来时 `rolloverPending === true` → 生成交接块（`buildHandoffBlock`，`handoffIsUseful` 过滤）+ 清零 `sessionTurns/sessionTokens/sessionBaseTokens` + `handoffPending` 落状态 + `retireSession(key)`。

## 5. 验证

```powershell
Push-Location 'E:\项目（DeepSeek Harness）\001\_dev\surfcore'
node --check src/bridge.js                    # exit 0
node scripts/test-token-budget.mjs            # ✅ ¥8 → 8 元
node scripts/test-session-map.mjs             # ✅ 会话映射审计通过
node scripts/test-context-snapshot.mjs        # ✅ 上下文快照通过
node scripts/test-persona-wake-injection.mjs  # ✅ 唤醒人格卡注入（A1）通过
node scripts/test-modules.mjs                 # 22 项全过
node scripts/test-modules-route.mjs           # 9 过 0 败
```

`node _dev/_sync-b5.cjs` → 复制 1 / 未变 26，备份 `_backups/upstream-port-b1-b5-2026-12-06T05-38-57`。

## 6. 回滚

`_backups/upstream-port-b1-b5-2026-12-06T05-38-57/src/bridge.js` 覆盖回去即可；行为上是「默认关」，所以即使不回滚也不会改变现网表现。

## 7. 残余（没做，写清楚）

- `scripts/pending/test-session-rollover.mjs` 里除了滚动，还钉着 6 个不相关功能：分场景合并窗口、表情推荐频率闸门、`per-group-budget`、`【机器模式】`/`【桥接等待】` 提示、`/api/socialV2/local-filter`、`/api/tokens/external`。这些要各自单独做，测试才会整体转绿。
- 机器模式（`engineMode() === 'machine'` → 每轮一新会话）未搬：本地没有 `engineMode()`，需要连 engine 模式一起设计。
- `socialV2.context` 的设置页表单未加（目前只能改 `config.json`）。
