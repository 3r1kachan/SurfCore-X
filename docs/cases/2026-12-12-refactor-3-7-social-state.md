# 2026-12-12 阶段 3-7：会话状态读取域搬出 main()

## 1. 需求

`getSocialV2State` 是会话记忆的入口：把外部 key 规范化成 `group:<数字>` / `private:<数字>`，
取出或**就地创建**一份会话状态。它和状态加载/落盘一起，是 3-7 的最小可用单元。

## 2. 机制（新建一份状态必须四件事同时发生）

1. 生成 `agentToken` 并登记（`rememberAgentToken`）—— 否则工具调用鉴权不了；
2. 放进 `socialV2.conversations`；
3. 排主动检查定时器（`scheduleProactiveCheckV2`）；
4. 排有限潜水定时器（`setupSleepTimerV2`）。

少任何一件都会出现「状态在、定时器不在」或「token 不可回收」的鬼。这四条在模块里保持原顺序。

## 3. 这一轮的坑（TDZ 三连，值得记）

装配块的**位置**比依赖清单更容易出事：

| 放法 | 结果 |
|---|---|
| 放在 `getSocialV2State` 原定义处（10005） | `Cannot access 'getSocialV2State' before initialization` —— 启动早期就有调用 |
| 前移到 `canonicalV2Key` 之后（1912） | `defaultWakeConfigV2 is not defined` —— 那里是**模块顶层**，不在 `main()` 里 |
| 放进 `main()` 但仍在 `socialV2` 之前 | 仍是 TDZ —— 说明 `main()` 里第一条用到它的语句更早 |
| **`main()` 第一行之后 + 依赖全部惰性化**（采用） | 通过 |

结论：搬「被早期调用」的函数时，装配点必须放在 `main()` 开头，且 `canonicalV2Key` / `rememberAgentToken` /
`scheduleProactiveCheckV2` / `setupSleepTimerV2` 全部包成箭头（`(k) => f(k)`），避免装配那一刻就解析声明。

## 4. 改动

- 新增 `src/bridge/social-state.js`：`createSocialState({ getConversations, canonicalKey, defaultWakeConfig, randomHex, rememberAgentToken, scheduleProactiveCheck, setupSleepTimer })` → `{ getSocialV2State }`，缺依赖启动即抛。
- `src/bridge.js`：删 `getSocialV2State`（55 行），装配块置于 `main()` 开头，`const { getSocialV2State } = socialStateStore;`，调用点零改动。
- `scripts/audit-bridge-harness.mjs`：import + vm context 注入 `createSocialState`。

## 5. 验证

| 检查 | 结果 |
|---|---|
| `node --check src/bridge.js` | 0 |
| `node scripts/verify-refactor.mjs` | 语法/JSON 0、门禁过、**17/17** |
| `node _feature-probe.mjs <repo>` | 全部通过 |
| 双库 SHA256 | 一致；主仓库 `--fast` 2/2 |

`src/bridge.js`：15877 → **15837 行**（阶段 3 累计 −1512）。

## 6. 回滚与残余

- 回滚：`git revert`，函数贴回原处、删装配块与 harness 注入。
- 残余：`loadSocialV2State`(153) / `saveSocialV2State`(47) 仍是下一批；它们与「文件迁移 + 条数上限 + 落盘锁」耦合，单独一轮做。
