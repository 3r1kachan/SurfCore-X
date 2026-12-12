# 2026-12-12 阶段 3-7：入站记账域搬出 main()（appendSocialV2Message）

## 1. 需求

一条入站消息进内存时要同时完成八件事，任何一步顺序错了都会变成线上问题：
分配 seq（未读水位依赖它）→ 归一化媒体 → 登记 forward id → 写 recent/unread 并按上限裁剪 →
清「沉睡前已等待」时间戳 → 主人放行时授予隐私批准 → 刷新话题 lastMentionAt → 落盘。

## 2. 为什么不能顺手简化

- **媒体字段不能只留 `kind/file/url/faceId`**：reserved2 的图片/表情工具只从这里的产物取字段。
  丢了 `emojiId`/`subType`，`fetchOneBotImage` 的 isSticker 判定为假 ⇒ 市场/收藏表情先走必然失败的
  `get_image`，且 `emoji_id` 推出的 CDN 兜底整条失效（「部分表情 20 秒超时」的根因）；丢了 `summary`，
  模型只看到「[图片1]」而不是「[表情:给你糖吃]」；`kind` 被拍平还会让 mface 被当普通图片。
- **`seq` 必须先写回 `st.lastUnreadSeq` 再落盘**：否则未读水位与消息 seq 对不上，`hasStrictDirectUnread`
  会把已读消息当未读。
- **沉睡前三个时间戳清零**：有新消息进来，之前「已等待/已观察」的结论就作废，否则刚醒又会立刻睡。

## 3. 改动

- 新增 `src/bridge/social-append.js`：`createSocialAppend(deps)` → `{ appendSocialV2Message }`；
  `cfg` / `seenForwardIds` / 状态读取 / `OWNER_SHARE_APPROVE_RE` 全部 getter（该正则在 9972 行，晚于装配点）。
- `src/bridge.js`：删 79 行函数，装配块紧跟会话落盘域的别名，调用点零改动。
- `scripts/audit-bridge-harness.mjs`：import + vm context 注入 `createSocialAppend`。

## 4. 验证

`node --check` 0；`verify-refactor` 语法/JSON 0 + 门禁过 + **17/17**；`test-social-store` 3/3；`_feature-probe` 全过；
双库 SHA256 一致，主仓库 `--fast` 2/2。

`src/bridge.js`：15662 → **15602 行**（阶段 3 累计 −1747）。

## 6. 续：拍一拍入站并入同一模块（`appendSocialV2Poke`）

同一份「把某件事写进最近/未读消息流」的逻辑，拍一拍是它的第二个入口：无媒体、无 forward、
多一段 `poke` 元数据（谁拍谁、是否拍到我），但**seq 单调、三个睡前提案时间戳清零、超限裁剪、落盘**四条完全一样。
所以没有再建模块，直接并进 `social-append.js`，`bridge.js` 的别名改成
`const { appendSocialV2Message, appendSocialV2Poke } = socialAppend;`。

验证同上：`node --check` 0、17/17、`_feature-probe` 全过、双库一致；`src/bridge.js` 15602 → **15561 行**。


- 回滚：`git revert`，函数贴回原处、删装配块与 harness 注入。
- 残余：`appendSocialV2Poke`(41) 与 `deliverPromptNow`(142) + `processPromptQueue`(22) + `scheduleReplyCheckV2` 是下一批。
