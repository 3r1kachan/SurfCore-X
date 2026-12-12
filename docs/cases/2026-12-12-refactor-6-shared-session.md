# 共享会话每次重启都失忆：启动审计把合法共用的映射当重复删掉（阶段 6.1–6.5）

> 日期：2026-12-12 10:20 · 作者：lead（refactor 阶段 6）
> 关联：`docs/REFACTOR.md` 阶段 6、`docs/guides/SHARED-SESSION.md`

## 现象

用户把 `socialV2.sessions.shared` 打开（六个群共用一个 DSH 会话）。表现：

- 每次重启 QQ 桥接，群里都像"刚认识"——上下文没了；
- `bridge.log` 里每次启动都有一行 `检测到 N 个 sessionId 被多个 QQ 会话共用，已删除 …`；
- 闸门事件里记 `session-map-duplicate`，`action: repaired`；
- 重启越勤，记忆丢得越快（3 次重启 = 3 轮删除）。

## 链路

```
启动 → main() → 读 state.sessions
     → dedupeSessionMappings(state.sessions)          ← 无条件执行
     → state.sessions 里"同一 sid 的多条"被删
     → saveState()
     → 下次消息：state.sessions[key] 不存在 → 新建独立会话 → 上下文从零
```

关键点：`sharedMode` 的判定（`cfg.socialV2?.sessions?.shared === true`）原本声明在审计**之后**（`src/runtime/main.js:1304`），所以审计跑的时候根本不知道"这是故意共享的"。

## 机制

`dedupeSessionMappings` 的前提是"一个 DSH 会话只能被一个 QQ 会话拥有"，这在 `per-key` 模式成立、在 `shared` 模式不成立。两种模式共用同一段启动代码，等于把 `per-key` 的约束硬套到 `shared` 上。

它不是"漏了一个 if"，而是**判定函数与被判定对象的存在顺序错了**：先判再审计，还是先审计再判，结果相反。

## 爆炸半径

3（静默）+ 数据不可逆：删掉的映射不会自己长回来，每个群下一轮都新建会话；token 账本随之被重置（新的 sid 从 0 开始算）。受影响的是**所有群同时**，不是单个。

## 修法

1. `src/runtime/main.js`：
   - 把 `const sharedMode = () => cfg.socialV2?.sessions?.shared === true;` 提到启动审计之前（`:1269`）；
   - 审计改成 `const sessionAudit = sharedMode() ? { duplicates: [], removed: [] } : dedupeSessionMappings(state.sessions);`（`:1272`）；
   - 删掉原来 `:1304` 的重复声明（留注释指明"已提前"）。
2. `src/context-snapshot.js`：`buildContextSnapshot` 增加 `scope = 'per-key'` 参数，输出 `scope` + `scopeNote`（仅 shared 给）。
3. `src/bridge/console.js:2177`：快照调用点传 `scope: sharedMode() ? 'shared' : 'per-key'`。
4. 新增 `plugins/SurfCore-X/scripts/test-shared-session.mjs`（6.1 顺序/守卫、6.2 快照行为、6.3 收尾不动映射、6.3 解绑完整）。
5. `scripts/verify-refactor.mjs` 的 `TESTS` 增到 20 项；`docs/guides/SHARED-SESSION.md` 写清"哪些变、哪些不变、为什么配额不切全局"。

## 为什么不做"配额切全局"

`REFACTOR.md` 原本写"6.4 配额/记账：shared 下切全局"。实读代码后改成**记账全局、配额按 key**：

- token 记账本来就按 sessionId，共享时天然合并，无需改；
- 唤醒配额（`maxWakesPerDay`/`minWakeGapMs`）如果全局，一个活跃群能把其他群的额度吃光——那比"群间串味"更糟；
- 改成全局还要动 `wake-prompt.js` 的 `st.wakeTimes` 记录点（每个 key 一份），收益不抵风险。

所以验收口径改成"记账已按 sid 全局；配额按 key 保留并在 UI/文档说明"，并写进 `SHARED-SESSION.md` §3。

## 验证

```powershell
node plugins/SurfCore-X/scripts/test-shared-session.mjs   # ✅ 共享会话契约通过
node scripts/verify-refactor.mjs                          # 测试：20 通过 / 0 失败
node --check src/runtime/main.js                          # exit 0
node --check src/context-snapshot.js                      # exit 0
node --check src/bridge/console.js                        # exit 0
```

闸门 G6（真机）：`shared:true` 连续重启 3 次 → 无 `session-map-duplicate`、`state.sessions` 条数不减、每群回复回到本群。

## 回滚

`git revert` 本提交即可；三处改动互不依赖别的阶段产物。回滚后 `shared` 模式会恢复"每次重启掉映射"，但 `per-key` 模式行为与改造前完全一致。

## 残余

- 共享模式下 `reverse` 仍是"最后写入的 key"兜底，极窄竞态下消息可能投错群（要彻底解决需把 key 写进 turn metadata，属 DSH 协议改动，阶段 6 不做）。
- `pre-release` 真机 3 次重启的验证需要用户重启桥接配合，本轮只做到静态 + 行为契约。
