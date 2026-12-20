# bridge 域拆分清单（阶段 3 施工图）

> 真源：`E:\项目（DeepSeek Harness）\001\_dev\surfcore`。开工前先读本文件 + `docs/contracts/kernel.md`。
> 现状：`src/bridge.js` **16628 行**，`main()` 仍包住绝大部分；已完成搬迁：`src/bridge/voice.js`（468 行）、`src/bridge/telemetry.js`（102 行）、`src/bridge/greeting.js`（166 行）。

## 0. 三条硬规矩（踩过坑、写死）

1. **先 grep 边界**：按行号切块前，`node _dev\_scan2.cjs <file> <a> <b>` 列出区间内所有 `^  function`，确认没有把公共函数（`probeOneBotSendable`、`assertOutboundAuditOk`、`captureSendGuard`）一起切走。
2. **活变量走 getter**：`cfg`→`getCfg()`、`dshReady`→`isDshReady()`、`bot`→`getBot()`、`socialV2`→`getSocialV2State()`；其余可变对象（`sendChain`、`stickerEntries`）若只本域用，随域内自持。
3. **harness 必须注入**：`scripts/audit-bridge-harness.mjs` 用 vm 跑 bridge 并剥掉顶层 import，新模块要加进 context（`import { createXDomain } from '../src/bridge/x.js'` + `...ctx`）。

## 1. 域清单与顺序（按「内聚度 ÷ 依赖面」排）

| 顺序 | 域 | 行数（约） | 关键函数（行号） | 依赖面 | 状态 |
|---|---|---|---|---|---|
| ✅3-1 | 语音 | 468 | `sendVoiceV2` 等 16 个 | 0 共享状态 | 已完成 |
| ✅3-2 | 遥测/健康 | 102 | `reportSnowlumaHealth` `startSnowlumaWatch` | 引用传 health | 已完成 |
| ✅3-3 | 早间问候 | 166 | `fireMorningGreeting` 12125 / `scheduleMorningGreeting` 12207 | cfg/dshReady/bot 走 getter | 已完成 |
| 3-4 | 贴纸 | ~330 | `syncStickerLibrary` 2088 `sendStickerV2` 2180 `stickerMatchFor` 2279 `collectStickerV2` 2341 | 需注入 `captureSendGuard` `sendChain` `MAX_MEDIA_BYTES` `fetchOneBotImage`；`stickerEntries/stickerSyncedAt` 随域 | 待做 |
| 3-5 | 唤醒闸门 | ~200 | `gateCfg` 2505 `gateInstanceFor` 2513 `ensureGateSession` 2583 `gateShouldWake` 2672 | 要注入 `wakeGate` 包 + 会话文件工具 | 待做（注意 2505-2702 夹在贴纸/黑话之间，不能整段切） |
| 3-6 | 黑话学习 | ~346 | `saveSlangStore` 2396 `ensureSlangLearnerSession` 2415 `runSlangExtraction` 2704 `runSlangResearch` 2771 | 要 `agentApi`/会话创建 | 待做（两段不连续） |
| 3-7 | 会话记忆/收尾 | ~927 | `getSocialV2State` 10361 `loadSocialV2State` 10417 `saveSocialV2State` 10571 | 全部依赖 `state` 单例；先做「读写单例」再谈搬迁 | 待评估 |
| 3-8 | QQ 收发 | ~1652 | `sendMessagesV2` / `onebotSend` / 消息解析 | 依赖 sendChain、outbox、审计 | 待做 |
| 3-9 | console 路由 | ~4790 | `startConsoleServer` 单函数 | 依赖几十个内部函数 → **最后做**，且要按 route 分组拆成多文件 | 待做 |

## 2. 每步固定动作

```
副本改 → node --check → node scripts/verify-refactor.mjs（17 条 + 模块测试）
      → node _dev\_feature-probe.mjs（模块路由冒烟）→ git commit → robocopy 同步主仓库 → 主仓库再 verify → 写 case
```

## 2.5 贴纸域（3-4）的状态注入设计（下一轮照这个做）

`stickerEntries`（33 处引用，主函数外还有 6045/6046/7688 等）与 `stickerSyncedAt`（9 处，外部 7689/7716/7731）都是 `main()` 里的 `let`，域内会**赋值**，所以不能只传值：

```js
const stickerDomain = createStickerDomain({
  log,
  getCfg: () => cfg,
  getBot: () => bot,
  getStickers: () => stickerEntries,
  setStickers: (next) => { stickerEntries = next; },   // 域内所有 `stickerEntries = …` 改成 setStickers(…)
  getSyncedAt: () => stickerSyncedAt,
  setSyncedAt: (v) => { stickerSyncedAt = v; },
  captureSendGuard, sendChain, MAX_MEDIA_BYTES, fetchOneBotImage,
  assertOutboundAuditOk,                               // 该函数留在 main()，注入进来
});
```

搬 2064–2394 但要**跳过 2158–2166 的 `assertOutboundAuditOk`**（区间扫描发现它夹在中间）。判据：`verify-refactor` 17/17 + `_feature-probe.mjs` 全部通过 + `test-gate-tool-hide`/`test-outbox` 仍绿。

## 3. 目前进度账

- 阶段 2：内核 `lib/index.js` 3856 → **3052 行**（−20.9%），services 目录 10 个文件。
- 阶段 3：`src/bridge.js` 16789 → **16432 行**，`src/bridge/` 下 5 个域文件：
  - `voice.js`（468 行，3-1）、`telemetry.js`（102 行，3-2）、`greeting.js`（166 行，3-3）、`sticker-read.js`（80 行，3-4 读侧）、`sticker-store.js`（≈150 行，3-4 写侧：`saveStickerStoreSafe` / `syncStickerLibrary` / `setStickerRemarkV2` / `applyStickerNoteV2`）。
  - 「贴纸域」已闭合（3-4 完成）：读侧 `sticker-read.js`、写侧 `sticker-store.js`（`saveStickerStoreSafe` / `syncStickerLibrary` / `setStickerRemarkV2` / `applyStickerNoteV2` / `sendStickerV2` / `collectStickerV2`），并发由 `main()` 的 `enqueueSend` 闸门统一。
  - 3-5 唤醒闸门候选切片（已按行数列好）：`pickWakeTriggersV2`@9947(10) / `refreshDefaultWakeConfigV2`@9994(15) / `defaultWakeConfigV2`@9958(33) / `refreshAllDefaultWakeConfigsV2`@10011(8) / `computeWakeSafetyV2`@10101(12) / `ensureWakeableV2`@10116(23) —— 先做这一组「唤醒配置」小域，再动 `scheduleWakeV2`@13879(81) 与 `sendWakePromptV2`@13586(178)。
  - 3-4 期间发现并修掉一个真 bug：`bridge.js` 的 `createStickerReaders` **没有顶层 import**（被插到函数体里），一直被 harness 注入掩盖。

- 每步固定自检口径：`node --check` → `scripts/verify-refactor.mjs`（17 条）→ `_feature-probe.mjs` → 双库 SHA256 一致 → 同步主仓库。


## 3.2 阶段 3 进度快照（2026-12-12）

- `src/bridge.js`：17349 → **16172 行**（−1177）。
- 已拆出 8 个域文件：`voice.js` 468 / `telemetry.js` 102 / `greeting.js` 166 / `sticker-read.js` 80 / `sticker-store.js` ≈290 / `wake-config.js` ≈140 / `gate.js` ≈175 / `wake-schedule.js` ≈110。
- 剩余：`sendWakePromptV2`（≈13387，178 行，唤醒域收口）、会话记忆域、QQ 收发域、console 路由域。
- 新增两条坑：①新域工厂若依赖另一域的实现，装配块必须放在被依赖域解构**之后**（否则 TDZ）；②用 `path.resolve('src/bridge.js')` 读单文件做字符串断言的测试要改成多文件 join，否则代码搬走即红。

## 3.3 唤醒域最后一块的勘察（2026-12-12，下一轮直接用）

`sendWakePromptV2` 及邻近函数的实际行号（`src/bridge.js`，共 16172 行）：

| 函数 | 行号 | 说明 |
|---|---|---|
| `formatInitialPromptV2` | 10365 | 首唤醒注入的初始提示词 |
| `closurePromptLineV2` | 10733 | 收尾参数行 |
| `replyTimingV2` | 13156 | 首回复静默窗口 |
| `buildWakeReminderPromptV2` | 13405 | 9 行，唤醒补充提示 |
| `sendWakePromptV2` | 13414 | 178 行，唤醒主流程（目标） |

搬 `sendWakePromptV2` 时一并搬 `buildWakeReminderPromptV2`（它就贴在前面），其余三个先留在 `main()` 用注入方式传进去。已知引用到的活状态：`cfg` / `st.wakeConfig` / `st.recentMessages` / `st.unread` / `memoryCardPromptBlock()` / `biliMemory.briefBlock|recallBlock` / `stickerMatchFor` / `ensureChatModel` / `sharedSession` 判定。


## 4. 下一轮从这里继续（可照抄）

1. **3-4 写侧剩余两个（闭合贴纸域）**：
   - `sendStickerV2`：除 `getStickers/setStickers/saveStickerStoreSafe` 外，还依赖 `safeFetchBuffer`、`MAX_MEDIA_BYTES`、`sleep`、`randInt`、`captureSendGuard` 与**可变的 `sendChain`**。做法：在 `main()` 里加 `enqueueSend(task)`（内部 `sendChain = sendChain.then(task); return sendChain;`）作为唯一并发闸门传给模块，模块不再直接碰 `sendChain`。
   - `collectStickerV2`：依赖 `captureSendGuard`、`getSocialV2State`、`fetchOneBotImage`、`fetchFaceMedia`、`getBot`。
`syncStickerLibrary` 2088、`saveStickerStoreSafe` 2068、`sendStickerV2` 2180、`applyStickerNoteV2` 2256、`setStickerRemarkV2` 2320、`collectStickerV2` 2341。
   需要三个 `let` 的访问器对：`stickerEntries` / `stickerSyncedAt` / `stickerStoreWritable`（域内所有赋值改成 `setStickers(...)` / `setSyncedAt(...)` / `setStoreWritable(true/false)`）；`assertOutboundAuditOk`（2158–2166）留在 main 并注入。
   判据同上 + `test-gate-tool-hide` / `test-outbox` 仍绿。
2. **3-5 唤醒闸门**（≈200 行，2505–2702）：依赖面大（`api` `gateSessions` `sessionEffort` `ensureChatModel` `gateInstance` `dshPresetIds` `gateInFlight` `gateChain` `resolvePresetName`），建议先做「会话/预设解析」小域，再搬闸门。
3. **3-6 黑话**两段不连续（2396–2488 与 2704–2865），搬之前先把 `slangStore*` 状态与 `learnerSessions` 收成状态对象。

