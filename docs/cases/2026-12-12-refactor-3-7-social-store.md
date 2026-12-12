# 2026-12-12 阶段 3-7：会话落盘域搬出 main()（load/save）

## 1. 需求

`loadSocialV2State`(153) 与 `saveSocialV2State`(47) 一起搬：它们与 `state/social-v2.json` 的兼容性、条数上限、
双进程回写保护绑死，拆开搬比一起搬危险得多。

## 2. 两条不变式（都是事故换来的）

1. **双进程回写保护**：加载前记 `(size:mtimeMs)` 指纹，加载末尾再取一次；两次不同说明别的实例在这期间写过文件
   → **跳过回写**，并在日志里留「是否误开了第二个桥接实例？」的告警。没有这一步，第二个实例启动会把第一个实例
   刚更新的读水位 / 唤醒时间 / 转发 id 全部退回旧值。
2. **黑名单在加载时就清缓存**：`deny.users` 里的消息要从 `unread` 与 `recentMessages` 里摘掉，
   否则「拉黑前堆积的消息」会在下一次唤醒时被当成新消息回应，看起来像黑名单没生效。

## 3. 改动

- 新增 `src/bridge/social-store.js`：`createSocialStore(deps)` → `{ loadSocialV2State, saveSocialV2State }`；
  `socialV2` / `seenForwardIds` / `cfg` 全部 getter，函数类依赖包箭头（沿用 3-7 的教训：装配点必须在 `main()` 开头）。
- `src/bridge.js`：删两个函数（200 行），装配块紧跟 `const { getSocialV2State } = socialStateStore;`。
- `scripts/audit-bridge-harness.mjs`：import + vm context 注入 `createSocialStore`。
- 新增 `scripts/test-social-store.mjs`（3 项，脱离 DSH 与桥接可跑）。

## 4. 阶段专属测试（`node scripts/test-social-store.mjs`）

| 用例 | 钉住的行为 |
|---|---|
| 旧文件兼容 | 缺字段回默认（`bootstrapSent=false` / `lastReadThroughSeq=0`）、非规范 key 丢弃、`memberImpressions` 里的 `__proto__` 被过滤、`triggers` 已有值保留 |
| 落盘白名单与上限 | 上下文截 200、未读截 100、`seenForwardIds` 保留；`pendingWakeTimer` / `sleepTimer` **绝不落盘** |
| 双进程改写保护 | 读完之后文件被别人改写 → 最终文件仍是对方的版本，且日志含「跳过回写」 |

## 5. 验证

`node --check` 0；`verify-refactor` 语法/JSON 0 + 门禁过 + **17/17**；`test-social-store` 3/3；`_feature-probe` 全过；
双库 `src/bridge.js` SHA256 一致，主仓库 `--fast` 2/2。

`src/bridge.js`：15837 → **15662 行**（阶段 3 累计 −1687）。

## 6. 回滚与残余

- 回滚：`git revert`，两函数贴回 `main()`，删装配块 / harness 注入 / 新测试。
- 残余：`appendSocialV2Message`(79) 与 `deliverPromptNow`(142) 是下一批（入站记账 + 投递队列）。
