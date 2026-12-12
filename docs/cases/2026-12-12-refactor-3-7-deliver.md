# 2026-12-12 阶段 3-7：投递域搬出 main()（deliverPromptNow）

## 1. 需求

`deliverPromptNow`(142) 是「她真的把这句话发出去」的最后一公里。它不能只看代码逻辑，还要看**顺序**：
12 个步骤里任何两步换位，都会出现「用了旧 token」「交接块被覆盖」「退场标记残留」这类只在线上才看得到的错。

## 2. 12 步顺序（为什么不能动）

1. 模式/暂停/启用三闸 —— 排队期间可能已经切模式，必须**投递时重查**；
2. `dshReady` 未就绪 → 进 `queued` 队列（满则丢最旧并记日志）；
3. `rolloverPending` 先落地 → 再 `ensureSession`（此时提示词还没构建，token 一定最新）；
4. 共享会话记 `activeKeyBySession`，并写 `sessionBaseTokens` 基线（滚动看本会话增量）；
5. **唤醒类才构建提示词，且必须在建会话之后** —— 重试可能轮换 token，离线队列可能又收了消息；
6. 交接块贴「正文构建之后」（否则被重建覆盖）；
7. 快照 + 折叠说明 + `history=true` 说明（防止「一被叫到先回老远的消息」）；
8. 遥测（`wakeId` 用递增序号，不撞车）；
9. 自动思考强度用**快照文本**判断 —— 不能拿整段 prompt，里面有角色卡，长度恒爆表；
10. 媒体解析成功后才标退场（解析异常不留残留）；
11. `noteModelMessagesV2` 只在「会话没被重置 + token 没变」时记 —— **接受投递不等于已读**；
12. 非 `silent` 且非 `reserved2` 才真的往 QQ 发。

## 3. 改动

- 新增 `src/bridge/deliver.js`：`createDeliverer(deps)` → `{ deliverPromptNow }`；所有可变状态用 getter，
  两个**常量** `QUEUE_MAX` / `SENSITIVE_RE` 用 `deps.queueMax()` / `deps.sensitiveRe()` 在调用时取。
- `src/bridge.js`：删 142 行函数，装配块放在投递队列域之前；`scripts/audit-bridge-harness.mjs` 注入 `createDeliverer`。

## 4. 本轮的坑：getter 也救不了「解构」

先用了 `get queueMax() { return QUEUE_MAX; }`，照样 `Cannot access 'QUEUE_MAX' before initialization` ——
因为模块里 `const { queueMax } = deps` **解构那一刻就调用了 getter**。结论：**装配点早于声明时，
要么传函数（`() => CONST`），要么让模块在调用时才 `deps.x()`**，属性形态没用。

## 5. 验证

`node --check`（bridge + 新模块）0；`verify-refactor` 语法/JSON 0 + 门禁过 + **17/17**；`_feature-probe` 全过；
双库 SHA256 一致，主仓库 `--fast` 2/2。

`src/bridge.js`：15518 → **15420 行**（阶段 3 累计 −1989，已降 13.6%）。

## 6. 回滚与残余

- 回滚：`git revert`，函数贴回原处、删装配块与 harness 注入。
- 残余：`main()` 里还剩 QQ 收发域（55 函数 / 1652 行）与 console 路由域（4790 行）。这两块搬完，阶段 3 收工。
