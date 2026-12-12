# 2026-12-12 阶段 3-7：初始提示词域搬出 main()

## 1. 现象/需求

阶段 3 把 `src/bridge.js` 的 `main()` 按域切开。本轮处理「操作者预写的会话初始提示词」：
`initialPrompts` map + 加载/保存/读写/注入格式，共 7 个函数、约 130 行，全部挂在 15380 行的 `main()` 里。

## 2. 机制（为什么不能简单 copy）

1. **只读降级口径**：`state/initial-prompts.json` 读不动或读坏时，必须降级「只读不写」，
   否则内存里的空 map 会在下一次保存时把操作者写的内容永久覆盖 —— 这是全仓统一口径（sessions.json / 表情库 / 黑话库同款）。
2. **上限只在两个出口生效**：加载时**不截断**（有人调小上限或手改文件后，截断再回写 = 静默丢数据），只在「保存」与「注入」时截断。
3. **写入失败回滚**：`setPrompts` 返回 `ok:false` 时内存必须回到旧值，否则「接口说失败、内存却变了」。
4. 活变量 `cfg`（上限/开关可能热改）必须用 getter。

## 3. 改动

- 新增 `src/bridge/initial-prompts.js`：`createInitialPrompts({ fs, file, canonicalKey, atomicWriteJson, truncateText, getCfg, log })`
  → `{ loadInitialPrompts, saveInitialPrompts, listInitialPrompts, isInitialPromptsWritable, getInitialPrompt, setInitialPrompt, formatInitialPromptV2, initialPromptMaxChars, normalizeInitialPromptText }`。
  map 与 `writable` 收进模块私有。
- `src/bridge.js`：删掉 `const initialPrompts = new Map()` / `let initialPromptsWritable` 与 7 个函数，插入装配块 + 解构别名；
  控制台 `/api/socialV2/initial-prompt` 的两处直接访问改成 `listInitialPrompts()` / `isInitialPromptsWritable()` / `getInitialPrompt(canonical)`。
- `scripts/audit-bridge-harness.mjs`：注入 `createInitialPrompts`；把内部暴露清单里的 `initialPrompts` 换成 `listInitialPrompts`（旧名已不存在）。

## 4. 验证

| 检查 | 结果 |
|---|---|
| `node --check src/bridge.js` | 0 |
| `node scripts/verify-refactor.mjs` | 语法/JSON 0、门禁过、**17/17** |
| `node _feature-probe.mjs <repo>` | 全部通过 |
| 双库 `src/bridge.js` SHA256 | 一致；主仓库 `--fast` 2/2 |

`src/bridge.js`：16019 → **15900 行**（阶段 3 累计 −1449）。

## 5. 回滚与残余

- 回滚：`git revert` 本提交，把 7 个函数与两个变量贴回 `main()`，删装配块与 harness 注入。
- 残余：`loadSocialV2State` / `saveSocialV2State` / `appendSocialV2Message` 等真正的会话记忆主体仍在 `main()`，是 3-7 的下一个子批。
