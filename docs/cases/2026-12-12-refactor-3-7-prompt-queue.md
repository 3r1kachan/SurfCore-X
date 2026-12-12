# 2026-12-12 阶段 3-7：投递队列域搬出 main()（promptQueues）

## 1. 需求

`deliverPrompt` / `processPromptQueue` / `promptQueueKey` / `drainAllPromptQueues` 与它们持有的
`promptQueues` 一起搬。这四条是「回复真的发出去」的最后一公里，顺序与丢弃语义比函数体本身更重要。

## 2. 为什么必须串行（不能图省事并发）

每个 QQ 会话（**共享会话模式下是同一个 DSH 会话**）的 prompt 要按提交顺序完成，
否则 `[SILENT]`、摘要静默、退场标记这些「按 turn 匹配」的标记会错配到别人的回合上。

三条硬边界：

1. 同一个 qk 同时只有一条在跑（`entry.running` 闸）；
2. 队尾跑完必须自己续跑（否则第二条永远排着，表现为「她突然不说话了」）；
3. **丢弃队列必须逐个 `reject`**（否则调用方 `await` 永远挂着，表现为「桥接卡住」）。

## 3. 改动

- 新增 `src/bridge/prompt-queue.js`：模块自己持有 `promptQueues`，导出 `promptQueueKey` / `deliverPrompt` /
  `processPromptQueue` / `drainAllPromptQueues` / `getQueueEntry`（只读）/ `drainQueue`（按会话丢弃）。
- `src/bridge.js`：删 4 个函数 + `const promptQueues = new Map()`；`cleanupSocialForModeChange` 里手写的
  「遍历 + reject + clear」改成 `drainAllPromptQueues('模式切换，已取消排队中的投递')`；
  `drainPromptQueue` 改成调模块的 `drainQueue`；三处 `promptQueues.get(...)` 改成 `getQueueEntry(...)`。
- `scripts/audit-bridge-harness.mjs`：注入 `createPromptQueue`；**暴露清单里的 `promptQueues` 换成 `getQueueEntry`**。

## 4. 两个坑（都已踩过一次）

1. **`sharedMode` 是后声明的**：装配块在 `main()` 开头，直接传 `sharedMode` 会 TDZ，必须 `sharedMode: () => sharedMode()`。
2. **harness 的暴露清单会炸**：它用 `return { …, promptQueues, … }` 把内部符号交给测试，`promptQueues` 一变哑名，
   `test-command-spam` 就报 `promptQueues is not defined` —— 报错点看起来在 `main()`，其实是 harness 注入的那段。

## 5. 验证

`node --check`（bridge + 新模块）0；`verify-refactor` 语法/JSON 0 + 门禁过 + **17/17**；`_feature-probe` 全过；
双库 SHA256 一致，主仓库 `--fast` 2/2。

`src/bridge.js`：15561 → **15518 行**（阶段 3 累计 −1891）。

## 6. 回滚与残余

- 回滚：`git revert`；4 个函数贴回 `main()`，`cleanupSocialForModeChange` 恢复手写清空，harness 暴露清单改回。
- 残余：`deliverPromptNow`(142) 仍在 `main()`，是下一批（真正的发送 + 失败回滚 + 限频延后）。
