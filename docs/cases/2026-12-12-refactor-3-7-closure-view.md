# 2026-12-12 阶段 3-7：收尾视图域搬出 main()

## 1. 需求

阶段 3 按域切 `src/bridge.js` 的 `main()`。本轮把「收尾判断的读侧 + 重开记账」四件套搬走：
`closureConfigV2` / `assessClosureV2` / `closurePromptLineV2` / `noteClosureReopenV2`（≈40 行），
它们是唤醒 prompt 与会话状态之间的窄接口。

## 2. 机制

- 判定本身是 `src/conversation-closure.js` 的纯函数（`assessConversationClosure` / `closurePromptBlock` / `reopenClosure` / `classifyMessage`），
  这里只做「取状态 → 算评估 → 生成提示行 → 有人接话就重开」。
- 关键边界：**close 不是潜水** —— 不改 `wakeConfig`，也不走 `preSleepWaitBlockedV2`，所以这层不需要碰任何唤醒状态。
- `cfg.socialV2.closure` 可被操作者热改 → 用 `getCfg()` getter，不按值传。

## 3. 改动

- 新增 `src/bridge/closure-view.js`：`createClosureView({ getCfg, getSocialV2State, normalizeClosureConfig, assessConversationClosure, closurePromptBlock, classifyMessage, reopenClosure })`
  → `{ closureConfigV2, assessClosureV2, closurePromptLineV2, noteClosureReopenV2 }`，缺依赖启动即抛。
- `src/bridge.js`：删 4 个函数，插入装配块 + 解构别名（调用点零改动）。
- `scripts/audit-bridge-harness.mjs`：import + vm context 注入 `createClosureView`。

## 4. 验证

| 检查 | 结果 |
|---|---|
| `node --check src/bridge.js` | 0 |
| `node scripts/verify-refactor.mjs` | 语法/JSON 0、门禁过、**17/17** |
| `node _feature-probe.mjs <repo>` | 全部通过 |
| 双库 SHA256 | 一致；主仓库 `--fast` 2/2 |

`src/bridge.js`：15900 → **15877 行**（阶段 3 累计 −1472）。

## 5. 回滚与残余

- 回滚：`git revert`，把 4 个函数贴回 `main()`，删装配块与 harness 注入。
- 残余：真正的会话记忆主体（`loadSocialV2State` / `saveSocialV2State` / `appendSocialV2Message` / 回复检查）仍在 `main()`，是 3-7 的下一批。
