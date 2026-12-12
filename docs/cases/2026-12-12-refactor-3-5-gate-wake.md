# 2026-12-12 阶段 3-5：闸门 + 唤醒调度搬出 main()

## 现象

`src/bridge.js` 的 `main()` 里，唤醒判定（`gateCfg`/`gateInstanceFor`/`gateScope`/`gateApplies`/`gateShouldWake`）与唤醒调度（`scheduleWakeV2`）与几百个别的函数挤在一起，且它们各自持有可变状态（`gateInstance`、`gateInFlight`、`gateChain`），改一处要翻整份 1.6 万行文件。

## 机制

- 判定器实例是**惰性构造**的：第一次判定时才读配置、校验 preset、`createWakeGate`；preset 清单 `dshPresetIds` 是 `let`，启动瞬间还可能是空数组，所以要 try 兜住。
- 判定会话**必须串行**：DSH 一次只跑一个 turn，前一条没回来时新判定要排队（`gateChain`），超时还要 `cancelTurn` 把残留 turn 收掉，否则后面的判定永久排队。
- 调度器与判定器的关系：调度器只负责「到点」这件事，到点后把 finalReason 交给判定器复核，判 NO 就不开这一轮（未读保留）。

## 修法

1. 新增 `src/bridge/gate.js`：`createGateDomain({ getCfg, getPresetIds, getNeverReasons, getGateableReasons, normalizeGateConfig, assertJudgePreset, createWakeGate, ensureGateSession, waitLearnerTurn, getApi, log })` → `gateCfg`/`gateInstanceFor`/`gateScope`/`gateApplies`/`gateShouldWake` + `gateInFlightNow()` + `resetGateInstance()`；三份可变状态收为模块私有。
2. 新增 `src/bridge/wake-schedule.js`：`createWakeScheduler({...})` → `scheduleWakeV2`，把合并窗口、繁忙暂存、取消回复检查、`batchWindowFor` 分窗、判定复核、`sendWakePromptV2` 串成一条流水线。
3. `src/bridge.js`：删掉 6 个原函数（5 + 调度），改为两行解构别名；`api`/`dshPresetIds`/`selfNickname` 等后声明量一律 getter 注入。
4. `scripts/audit-bridge-harness.mjs` 注入 `createGateDomain`、`createWakeScheduler`；`scripts/test-wake-policy.mjs` 改多文件读取。

## 验证

| 检查 | 结果 |
|---|---|
| `node --check` bridge / gate / wake-schedule / harness | 0 / 0 / 0 / 0 |
| `verify-refactor`（副本 + 主仓库） | 语法 JSON 0、门禁过、**17/17** |
| `_feature-probe` | 全部通过 |
| 双库 `bridge.js` SHA256 | 一致 |
| 体积 | 16226 → **16172 行** |

## 回滚

`git revert` 对应两个提交（闸门域、唤醒调度域），再 robocopy 回主仓库。

## 残余

`sendWakePromptV2`（178 行）仍在 `main()`，是唤醒域最后一块；之后还有会话记忆域、QQ 收发域、console 路由域。
