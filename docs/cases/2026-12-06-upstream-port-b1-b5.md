# 上游移植 B1–B5：把 v0.8.9 的判定/出站/快照接进 bridge

- 日期：2026-12-06
- 范围：`D:\SurfCore-X\surfcore`（已同步）、副本 `E:\项目（DeepSeek Harness）\001\_dev\surfcore`
- 上游基准：`%TEMP%\sfc-gh\up\surfcore-0.8.9`

## 1. 现象

上游 0.8.0–0.8.9 有一批「判定层」功能（群分层、短指令过滤、出站补发、模型回落、上下文快照…），
代码已经从上游拷进仓库，但**没接线**：测试脚本能读到文件，跑起来全红在「bridge 必须接…」这类断言上。
表现是：功能看起来「有」，实际一条都不会触发。

## 2. 机制（为什么不接线就不生效）

这些模块都是纯函数库（`group-policy` / `wake-policy` / `command-spam` / `outbox` / `model-options` /
`context-snapshot` / `session-map` / `action-planner`），上游把「什么时候调用」全放在 `src/bridge.js`。
本地 `bridge.js` 与上游各自长过（930KB vs 979KB），不能整段覆盖，只能逐点插。
所以「有文件」和「有行为」是两件事：判定点没插，纯函数永远不会被调用。

## 3. 改动清单

| 批次 | 落点 | 行为 |
| --- | --- | --- |
| B1 群分层 | `bridge.js` `groupProfile()`/`ensureGroupMeta()`/`readGroupPolicy()`；`evaluateWakeTriggerV2` 的 `large` 分支；`scheduleWakeV2` 的 `directWake` 双分支；`/api/socialV2/group-policy`；`lib/index.js` `handleGroupPolicy`；`lib/client.js` `GroupPolicyPanel` | 大群不再被 anyMessage/question 吵醒；覆盖项「选择即保存」 |
| B1 短指令 | `handleIncoming` 在 `appendSocialV2Message` 之前早退 | 群里 `#sl` 这类刷屏指令不入未读、不唤醒；开关 `socialV2.ignoreSpamCommands`（默认开） |
| B1 唤醒策略 | `wake-policy.js` 的 `isHardDirectWakeReason`/`hasStrictDirectUnread`、`isSmallGroupDirectWake` | direct 判定分「大群严格」「小群宽松」两套 |
| B3 outbox | `bridge.js` `createOutbox()` + `setAccountOnline` 的 `flush` + `probeOneBotSendable()` | 连接类发送失败落 `state/outbox.json`，账号上线边沿补发；早上打招呼前先探活 |
| B4 模型回落 | `ensureChatModel` 的 catch 分支 | 选定模型不可用 → 读真实目录挑 fallback，而不是直接报错 |
| B4 跟随默认 | `dsh-model-follow.js` + `POST /api/dsh/follow-default` + 设置页/控制台开关 | 跟随 DSH 当前默认模型；`does not support reasoning effort` 自动去强度重试 |
| B5 schema 拆包 | `settingFromDshNamespace(ns,key)` 拆 volatile；`lib/index.js` `unwrapSchemaValue()` | DSH 仓储对象不再显示成 `[object Object]` |
| B5 会话审计 | `dedupeSessionMappings(state.sessions)` + `session-map-duplicate` 事件 | 启动时修掉重复映射，而不是让两条会话抢同一个 conversation |
| B5 收尾规划 | `planClose({ st, sendFailed })` 进 `closeConversationV2` | 「刚发失败」时禁止收尾（`CLOSE_AFTER_SEND_FAILED`，409） |
| B5 上下文快照 | `/api/socialV2/snapshot` + MCP `qq_get_context_snapshot` | 一次拿齐未读/最近/社交/活跃成员，截断如实标记 |
| B5 唤醒人格卡 | `personaWakeBlockV2(key)`，唤醒与「还没收尾」提醒都走它；`roleHintForMode` 支持 `personaOnly` | 醒来第一句就带着「我是谁」，而不是先调一次工具才知道 |
| 工具面 | `mcp-snowluma-safe.js` `TOOL_PROFILE`/`PROFILE_HIDDEN` | balanced 藏 5 个只读工具、compact 藏 9 个，省上下文 |

## 4. 验证

在**原仓库**（非副本）跑，cwd = 仓库根：

```
node scripts/test-safe-text.mjs              PASS
node scripts/test-qq-at.mjs                  PASS
node scripts/test-group-policy.mjs           PASS
node scripts/test-command-spam.mjs           PASS
node scripts/test-wake-policy.mjs            PASS
node scripts/test-outbox.mjs                 PASS
node scripts/test-model-options.mjs          PASS
node scripts/test-dsh-model-follow.mjs       PASS
node scripts/test-schema-volatile.mjs        PASS
node scripts/test-session-map.mjs            PASS
node scripts/test-action-planner.mjs         PASS
node scripts/test-context-snapshot.mjs       PASS
node scripts/test-persona-wake-injection.mjs FAIL（缺身份底座，见 §6）
node scripts/test-dsh-health.mjs             FAIL（B7 未接线）
```

`node --check` 覆盖 `src/bridge.js`、`src/mcp-snowluma-safe.js`、`plugins/surfcore/lib/{index,client}.js` 全部通过。
同步脚本 `_dev\_sync-b5.cjs` 备份在 `_backups\upstream-port-b1-b5-2026-12-06T05-30-29`。

## 5. 回滚

`_backups\upstream-port-b1-b5-2026-12-06T05-30-29\` 里是覆盖前的原文件（按相对路径存），
整份拷回即可回到接线前状态；本批没有删任何文件。

## 6. 未做 / 残余

1. `test-persona-wake-injection` 第三条：`full` 模式要注入「身份底座」（我是谁/主人是谁）。属 0.8.1 `persona-identity` 的接线，需改 `composePersonaLayers` 的层级合并顺序。
2. `test-dsh-health` 10 项：B7 只搬了检测模块，`/api/dsh/health`、L2 事件、`manualOnly`、设置页「去 DSH 设置」都还没接。
3. B2 `wake-filter`/`wake-batch`、B8 `vector-memory`、B9 `billing-report` 未开始。
4. `test-session-rollover.mjs`（27KB）仍未拷进来，等 B5 的 rollover 接线后再跑。
