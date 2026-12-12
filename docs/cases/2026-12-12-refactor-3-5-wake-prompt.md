# 2026-12-12 阶段 3-5：唤醒投递域搬出 main()（sendWakePromptV2）

## 1. 现象/需求

`src/bridge.js` 的 `main()` 里，`sendWakePromptV2` 是唤醒链路的最后一跳（通道闸 → 鱼群 → Token → 防重入 → 限频 → 投递 → 回滚），
和调度（`scheduleWakeV2`）、闸门（`gateShouldWake`）贴在一起。阶段 3 要求按域切分，把「投递」从 15380 行的 `main()` 里搬走。

## 2. 环境

- 真源：`E:\项目（DeepSeek Harness）\001\_dev\surfcore`（git）
- 发布副本：`D:\SurfCore-X\surfcore`（插件目录 `plugins/SurfCore-X` + 联接 `plugins/surfcore`）
- 工具：`E:\项目（DeepSeek Harness）\001\_dev\_move-wake-prompt.cjs`、`_fix-wake-prompt.cjs`、`_drop-dup-reminder.cjs`、`_feature-probe.mjs`

## 3. 根因/机制

`sendWakePromptV2` 有 29 个自由变量，其中 4 个是**活变量**（`cfg` / `currentMode` / `socialV2` / `dshReady` 一类的快照），
另有一批是「装配点之后才声明」的（`pendingWakeKeys`、`armPendingWakeLease`）。直接搬会踩两枪：

1. **TDZ**：`const pendingWakeKeys` 声明在 2775 行，而唤醒投递域的装配点在 2344 行 → 启动即
   `ReferenceError: Cannot access 'pendingWakeKeys' before initialization`。
2. **语义漂移**：把 `cfg` 直接按值传进去，重启桥接或热更新配置后模块仍读旧对象。

所以：活变量一律传 getter；`pendingWakeKeys` 声明上移到装配点之前。

## 4. 取舍

- 方案 A（采用）：`src/bridge/wake-prompt.js` 导出 `createWakePrompter(deps)`，29 项依赖按名注入，缺一项就抛
  `唤醒投递缺少依赖：xxx`（启动即失败，不会半死不活）。`cfg/currentMode/socialV2` 走 getter 闭包。
- 方案 B（否）：把 4 个活变量改成模块私有 + 提供 setter 同步。多一份状态，容易漏同步。
- 方案 C（否）：整段 `copy-paste` 到新文件并清空原处。自由变量会被静默解析成 `undefined`，只在真机上炸。

`buildWakeReminderPromptV2`（8 行）**故意留在 `main()`**：它必须直接在源码里调用 `personaWakeBlockV2(key)`，
`scripts/test-persona-wake-injection.mjs` 就是按源码文本断言「提醒必须带人格卡」的；搬进模块会绕开这条门禁。

## 5. 改动

- 新增 `src/bridge/wake-prompt.js`：`createWakePrompter({...})` → `{ sendWakePromptV2 }`（链路：通道闸 → 唤醒暂停闸 → 会话模式闸 → 鱼群保护 → Token 防爆破（带延后重试）→ 防重入暂存 → 限频延后重试 → 落状态 → `deliverPrompt` → 失败回滚唤醒次数与有限潜水定时器）。
- `src/bridge.js`：删掉 `sendWakePromptV2`（152 行），装配块插在唤醒调度域之前（调度依赖投递）；
  `const { sendWakePromptV2 } = wakePrompter;`；`buildWakeReminderPromptV2` 保留并改为用 `personaWakeBlockV2`。
- `scripts/audit-bridge-harness.mjs`：import + vm context 注入 `createWakePrompter`（否则 `test-command-spam` 报 `createWakePrompter is not defined`）。

## 6. 验证

| 检查 | 结果 |
|---|---|
| `node --check src/bridge.js` | 0 |
| `node scripts/verify-refactor.mjs` | 语法/JSON 0、体积门禁过、**17/17** |
| `node _feature-probe.mjs <repo>` | 全部通过 |
| 双库 `src/bridge.js` SHA256 | 一致 |
| 主仓库 `verify-refactor` | 17/17 |

`src/bridge.js`：16172 → **16019 行**（阶段 3 累计 −1330）。

## 7. 回滚与残余

- 回滚：`git revert` 本提交，或把 `wake-prompt.js` 的函数体贴回 `main()` 并删装配块 + harness 注入。
- 残余：`scheduleReplyCheckV2` / `deliverPrompt` 仍在 `main()`（下一批 3-7 会话记忆域）；`docs/refactor/bridge-domains.md` 的进度账已同步。
