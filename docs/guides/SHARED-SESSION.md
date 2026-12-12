# 共享会话（`socialV2.sessions.shared`）

> 一个 DSH 会话，服务所有 QQ 群和私聊。
> 打开它，六个群共用一段上下文、一份记忆、一个 token 账本；关掉它，每个群各过各的。
>
> 这个文件回答四件事：**什么时候该开**、**开了以后哪些行为变了**、**哪些不变（以及为什么）**、**怎么确认没坏**。

## 1. 什么时候该开

| 你的情况 | 建议 | 原因 |
| --- | --- | --- |
| 只有 1–2 个群，且都是熟人小群 | 开 | 上下文互通，她记得 A 群说过的话，不用在 B 群复述 |
| 多个群、话题差别大（工作群 + 兴趣群） | 不开 | 群间串味：A 群的事被搬到 B 群说，很像"乱说话" |
| 群很多（>5）且消息量大 | 不开 | 一段上下文里塞进所有群的历史，注意力会被稀释 |
| 只想要"一个她"，不在乎分群 | 开 | 人格、记忆、语气天然统一 |

配置位置：`config.json` → `socialV2.sessions.shared`（布尔，默认 `false`）。
改完要重启 QQ 桥接（设置页「保存并重启 QQ 桥接」），因为会话映射在启动时装配。

## 2. 开了以后变什么

### 2.1 会话映射：所有 key 指向同一个 sessionId

```
state.sessions = {
  "group:1000100006": "sess-abc",
  "group:1000100007": "sess-abc",   ← 故意相同
  "private:1000100001": "sess-abc"
}
state.sharedSessionId = "sess-abc"
```

**启动审计必须跳过**（`src/runtime/main.js` 的 `sessionAudit`）。原来它按"一个 sessionId 只能属于一个 key"去重，共享模式下会把这堆合法映射全当重复删掉——现象是"每次重启六个群一起失忆"，日志里只有一句 `session-map-duplicate`。现在是：

```js
const sharedMode = () => cfg.socialV2?.sessions?.shared === true;   // 必须定义在审计之前
const sessionAudit = sharedMode() ? { duplicates: [], removed: [] } : dedupeSessionMappings(state.sessions);
```

### 2.2 事件回流要知道"这条 turn 属于哪个群"

共享会话下一个 sessionId 对应多个 key，所以投递前会写 `activeKeyBySession.set(sessionId, key)`；事件回来先查它，查不到才退回 `reverse`（最后写入的那个 key）。**这一层是共享模式的命门**：丢了它，A 群的回复会发到 B 群。

### 2.3 快照带 `scope`

`qq_get_context_snapshot` 的返回值里有 `scope`：

- `per-key`（默认）：这份快照只属于这个 key。
- `shared`：这些 key 共用一个会话，但**快照内容仍然只含当前 key 的未读与群画像**，并附一句 `scopeNote` 提醒模型别把它当成全局视图。

共享模式不等于"所有群的未读混在一起"。混在一起的话，她在 A 群会看到 B 群的未读，然后回错人。

### 2.4 收尾（`qq_close_conversation`）只清本群

收尾写的是 `st.closure`（本 key 的状态）+ 清本 key 未读 + 记 `closedAt`，**不动** `state.sessions`。
共享会话里删一条映射等于所有群一起丢上下文，所以这条是硬约束，有测试钉着（`test-shared-session.mjs` 的 `close.touches-session-map`）。

### 2.5 解绑（会话被重置/清空时）

`clearSharedSessionBinding(sessionId)` 同时做三件事：删 `state.sharedSessionId`、删 `activeKeyBySession` 里那条、把绑在这个 sid 上的所有 key 从 `state.sessions` 里删掉（不删 `st`，记忆还在）。DSh 侧会话由调用方归档。

## 3. 哪些故意**不变**

| 项 | 行为 | 为什么不变 |
| --- | --- | --- |
| 唤醒配额（`maxWakesPerDay` / `privateMaxWakesPerDay` / `minWakeGapMs`） | **仍按 key 计** | 共享会话是"上下文共享"，不是"预算共享"。按 key 计才能做到"这个群今天已经吵够 20 次了，别再插嘴"，而别的群照常。若改成全局，一个活跃群会把其他群的唤醒额度吃光。 |
| token 记账 | 按 sessionId（天然全局） | 共享模式下只有一个 sid，记账自动合并；不需要额外代码。 |
| 群画像 / 未读 / 活跃成员 | 按 key | 见 2.3。 |
| 人格与记忆卡 | 全局（本来就是） | 共享与否都只读同一份角色卡。 |

> 结论：**"quota 切全局"是刻意没做的**。REFACTOR.md 阶段 6.4 的验收口径写成"记账已按 sid 全局；配额按 key 保留，并在 UI 文案里说明"，不是漏做。

## 4. 怎么确认没坏

```powershell
# 1) 契约测试（静态 + 快照行为）
node plugins/SurfCore-X/scripts/test-shared-session.mjs
# 期望：✅ 共享会话契约通过（6.1 审计守卫 / 6.2 快照 scope / 6.3 解绑）

# 2) 全量门禁（含上面这条，共 20 项）
node scripts/verify-refactor.mjs
# 期望：测试：20 通过 / 0 失败

# 3) 真机（闸门 G6）
#    打开 shared，重启桥接 3 次，每次重启后看日志：
#    · 不应出现 session-map-duplicate
#    · state.sessions 的条数不应减少
#    · 每个群发一条消息，回复要回到对应的群
```

闸门 G6 = 上面第 3 条跑 3 轮无异常，且 `shared:false` 时行为与改造前一致（`per-key` 模式没有任何代码路径变化）。

## 5. 已知限制

1. **共享模式下 `reverse` 只是兜底**：如果某条 turn 的事件在 `activeKeyBySession` 写入前就回流（极窄的竞态），消息可能投到"最后写入的那个 key"。修法是把 key 写进 turn 的 metadata，需要改 DSH 客户端协议，暂不做。
2. **群间串味是设计取舍**，不是 bug。介意就 `shared:false`。
3. **切换开关不会迁移历史**：`shared:true → false` 后每个群会新建独立会话，之前共享那段上下文不会复制过去（保留在 DSH 会话历史里，可手动查）。
