# 上游冲突项移植规划（0.8.9 → SurfCore-X 1.0.0）

> 对象：`D:\SurfCore-X\surfcore`（正文简称「本地」）。上游基准：`Mieksido/surfcore` tag **v0.8.9**（最后一个旧架构正式版）。
> 本文件只写「怎么搬」，不含代码。每批落地后按 §5 验证，再进下一批。
>
> **进度（2026-12-06 13:40）**：B0 测试脚手架、B1 群分层/短指令/硬直唤醒、B2 唤醒过滤与分窗、
> B3 离线补发、B4 模型选择与跟随 DSH、B6 qq-at、B7 dsh-health（只取检测）、B9 账单、B8 记忆第二引擎
> **已完成并同步原仓库**，14 条上游测试 + `test-modules`(22) + `test-modules-route`(9) 全绿。
> B5 的会话映射/上下文快照/收尾计划已完成；**只剩「会话滚动」（session-rollover）**，原因见 §1.1。

## 1. 为什么这些能搬、那批先搁着

`0.8.0–0.8.9` 的功能分两类：

- **新增文件型**（21 个 `src/*.js` + 5 个插件侧文件）——已整包搬入，零冲突（2026-12-06）。
- **接线型**——模块本身是独立的，但**必须在 `src/bridge.js` 里挂上**才有行为。local bridge 940KB / 上游 979KB，两边都在 0.7.23 基线上各自长过，所以只能逐个函数改，不能整段覆盖。

判断「能不能直接搬」的标准：**上游这个模块的每个调用点，本地是否有一模一样的上下文行**。有 → 直接搬（已做完）；没有 → 进本规划。

### 1.1 为什么「会话滚动」单独留着

`scripts/test-session-rollover.mjs`（27 KB）不是只测滚动，它把 **6 个互不相关的 bridge 行为**
钉在同一份文件里：会话滚动、交接块（handoff）注入顺序、分场景合并窗口、表情推荐频率闸门、
按会话当日预算（`per-group-budget`）、机器模式提示（`【机器模式】`/`【桥接等待】`）、
`/api/socialV2/local-filter` 统计接口、`/api/tokens/external` 外部用量上报。

其中**滚动本身**要改动 `deliverPromptNow` 的「建会话前判断 / 正文重建后再贴交接」顺序，
而交接块一旦贴错位置就会被正文覆盖＝真的丢上下文。所以它必须和自己的测试一起做，
不能顺手塞进别的批次。该测试已挪到 `scripts/pending/test-session-rollover.mjs`，
不参与 `scripts/test-*.mjs` 的日常回归，避免整套测试长期挂红。

已完成的铺垫：`src/token-ledger.js` 换成上游 v0.8.9 版（新增 `sessionTotal` / `sessionCost` / `turnRows`，
滚动要靠它算「这个会话用了多少上下文」），本地 `test-token-budget` 与 14 条上游测试仍全绿。

## 2. 分批（按依赖顺序，前一批不做完后一批没有意义）

| 批次 | 内容 | 依赖 | 风险 | 预计改动 |
|---|---|---|---|---|
| **B0** | 上游 26 个测试脚本 | 无 | 零 | 只拷文件 |
| **B1** | `group-policy`、`command-spam`、`wake-policy` | 无 | 低（纯函数判定） | bridge 3 处 ≈40 行 |
| **B2** | `wake-filter`、`wake-batch` | B1 | 中（改变唤醒时序） | bridge 2 处 ≈80 行 |
| **B3** | `outbox`（离线补发） | 无 | **高**（可能重复发消息） | bridge 4 处 ≈120 行 |
| **B4** | `model-options`、`dsh-model-follow` | 无 | 中（可能改错模型/写全局默认） | bridge 4 处 ≈90 行 |
| **B5** | `session-rollover`、`context-snapshot`、`session-map`、`action-planner` | B4 | 中高（换会话会断上下文） | bridge 4 处 ≈150 行 |
| **B6** | `qq-at` | 无 | 低（纯解析） | bridge 2 处 ≈30 行 |
| **B7** | `dsh-health`（**只取检测，不取自动重建**） | 无 | 中（会自动 retire 会话） | bridge 1 处 ≈40 行 |
| **B8** | `vector-memory` + `embedding-packs`（插件侧） | 无 | 中（要装 embedding runtime） | 插件 3 文件 ≈200 行 |
| **B9** | `billing-report`（账单） | 无 | 低 | token-ledger 1 文件 ≈80 行 |

### B0 测试先搬（必须第一步）

上游这些模块都自带测试，本地 `scripts/` 里只有 `test-wake-gate.mjs`。把下列脚本拷进 `scripts/`，先跑绿——**这一步不碰任何生产代码**，能证明模块搬得对：

```
test-group-policy.mjs        test-command-spam.mjs      test-wake-policy.mjs
test-outbox.mjs              test-model-options.mjs     test-dsh-model-follow.mjs
test-session-map.mjs         test-action-planner.mjs    test-qq-at.mjs
test-dsh-health.mjs          test-context-snapshot.mjs  test-safe-text.mjs
test-schema-volatile.mjs     test-persona-wake-injection.mjs
```

跑法：`node scripts/test-group-policy.mjs`（它们只 import `../src/xxx.js`，路径对得上）。
**注意**：`test-session-rollover.mjs`（27KB）会断言 `bridge.js` 里有 `from './session-rollover.js'`，接线前必然红——留到 B5。

### B1 纯判定三件（建议先做）

**① 群分层 `group-policy`**（上游 0.8.0）
- 上游锚点：`bridge.js:6855` `normalizeGroupPolicy({...})`（配置归一化）、`:14548-14558` 缓存、`:14593` `groupTier({key, memberCount, activityCount, policy})`。
- 本地锚点：`gateShouldWake(key, st, reason, overrides)` — `src/bridge.js:3095`；`pickWakeTriggersV2(source, fallback)` — `:10307`；`ensureWakeableV2(st, opts)` — `:10476`。
- 改法：在 `gateShouldWake` 返回 `{wake:true}` 之前插一段 tier 判定——`tier === 'large'` 且 `reason` 不是 `direct/at/owner` → `{wake:false, reason:'group-tier-large'}`。配置读 `cfg.socialV2.groupPolicy`，归一化用 `normalizeGroupPolicy`。
- 风险：会把「大群里的普通消息」压掉。**必须先给 UI 一个"当前判定"回显**，否则用户会以为漏消息。
- 验证：`test-group-policy.mjs` 绿 + 在一个真群发一条普通消息，确认不唤醒且日志有 `group-tier-large`。

**② 短指令过滤 `command-spam`**（上游 0.8.7）
- 上游锚点：`bridge.js:16155` `&& isSpamCommandText(plainContent)`。
- 本地锚点：现成的 `isMustReplyText(textContent)` — `:11487`（同一个位置前后就是"这条要不要理"的判断）。
- 改法：在「非主人 + 纯 `#` 短指令」分支加 `if (!isOwner && isSpamCommandText(text)) return;`，开关 `cfg.socialV2.ignoreSpamCommands`（默认 true，跟上游一致）。
- 风险：低。唯一注意：主人自己发的短指令不能拦。

**③ 硬直唤醒 `wake-policy`**（上游 0.8.x）
- 上游锚点：`:11975`、`:15200`。
- 本地锚点：`isDirectFishGuardWake(reason)` — `:11147`、`computeWakeSafetyV2(wc)` — `:10461`。
- 改法：把「这条 reason 算不算硬直」收敛成一个函数，`isHardDirectWakeReason(reason) || hasStrictDirectUnread(st.unread, {selfNickname})`。
- 风险：低，纯判定。

### B2 有状态的判定（B1 之后）

- `wake-filter`：上游 `:6324`/`:14648-14651`，把「本地先判一遍再烧模型」的逻辑抽出来。本地等价物是 `gateShouldWake` 里那几段条件 → 抽出成 `evaluateLocalFilter({...})`。**要小心**：本地有独立的 `src/wake-gate.js`（门禁），两套不能同时决定，否则一个说唤醒一个说别唤醒。**必须二选一或明确优先级**。
- `wake-batch`：上游 `:10987`/`:15504`，合并窗口。本地对应 `scheduleSocialReply(key, ..., minDelay, maxDelay, ...)` — `:12493` 的延迟合流。改法：把 `minDelay/maxDelay` 换成 `batchWindowFor(key, reason, st.wakeConfig)` 算出的窗口。

### B3 发送链 `outbox`（风险最高，建议放后面）

- 上游锚点：`:9952` `createOutbox({...})`、`:9929` push、`:9670` markSent、`:9676` 失败入队、`:4349` 上线 flush。
- 本地锚点：`sendToQQ(key,msg)` — `:9241`、`onebotSend` — `:9467`、`onebotSendSegments` — `:9519`、`sendMessagesV2` — `:10020`、`auditAndSend` — `:10082`、`noteSendFailure` — `:4348`、`noteSendSuccess` — `:4334`。
- 改法：`onebotSend` 抛「连接类错误」时不要直接失败，交给 `outbox.push()`；连接恢复（`qqSendChannelStatus()` 变 up / 上线事件）时 `outbox.flush()`。
- **风险点**：重复发送。必须有幂等键（`kind:id:part`）+ 发送成功后 `markSent` + 重启后读盘恢复前先核对 `lastSentAt`。
- 验证：断网 → 发 3 条 → 恢复 → 只补发 3 条、不重发已成功的。

### B4 模型选择

- 上游：`model-options` 在 `:5573/5660/10751`，`dsh-model-follow` 在 `:3297/5551/5622/10683`。
- 本地：`fetchModelCatalog` — `:3418`、`rememberModel` — `:3533`。
- 改法：`choices = catalogChoices(catalog, {priceTable})`；`effectiveChatModel({...})` 决定「跟随 DSH 默认还是钉死」；`writesGlobalDefault()` 决定「选模型时要不要写 DSH 全局默认」——**这条要默认 false**，否则桥接选个模型会把用户 DSH 全局默认改掉。

### B5 会话生命周期（最容易伤到"记忆连续性"）

- `session-map`：上游 `:3352` `dedupeSessionMappings(state.sessions)`，本地 `keyForSession` — `:3474`、`recordSessionSnapshot` — `:3562`。
- `context-snapshot`：上游 `:6565`，给 prompt 提供"当前上下文用量"。
- `session-rollover`：上游配置在 `:1147-1152`（`rolloverEnabled` 默认 **false**、`rolloverContextTokens` 500000、`rolloverTurns` 0、`rolloverSummary` true、`rolloverKeepRecent` 24、`rolloverSummaryMaxChars` 700）。本地没有对应字段 → 要加到 `config.json` 的 `socialV2` 下 + 设置页。
- `action-planner`：上游 `:12109` `planClose({st, sendFailed})`，决定"这轮怎么收尾"。
- **顺序**：先 `session-map`（纯去重，安全）→ `context-snapshot`（只读）→ `action-planner`（影响收尾话术）→ 最后 `session-rollover`（真正换会话，默认关闭）。

### B6 `qq-at`

- 上游 `:14605`、`:16406` `atInfo(event.message, [self_id, selfUserId]).atSelf`。
- 本地：搜 `atSelf` / `message.some(seg => seg.type==='at')` 的散落实现，收敛到 `atInfo()`。低风险，可随时做。

### B7 `dsh-health`（只取一半）

- 上游 `:4087` `checkProfileMcp(home)`、`:4114` `presetMismatch(expected, item.agentPreset)` → 不一致就 `retireSession` 重建。
- **建议只搬「检测 + 告警」**：扫 `~/.dsh/profiles/*/cordis.patch.yml` 查 `mcp-snowluma`/`mcp-web-search-safe`/`mcp-modules` 是否注册，缺就写一条 L2 事件给设置页。
- **不要搬「自动 retireSession」**：那会把你正在聊的会话作废。用户的会话是资产，不做自动销毁。

### B8 向量记忆（插件侧，和 bridge 无关）

- 要动 3 个插件文件：`plugins/surfcore/lib/index.js`（记忆 API + 索引维护）、`lib/store.js`（`DEFAULT_VECTOR_MEMORY_CONFIG`）、`lib/scheduler.js`（定时重建索引）。
- 依赖：`src/embedding-packs.js` + 本地 runtime（bge-small 等，几十 MB）或云端 embedding key。
- **建议做成 `memory` 模块的第二引擎**（模块已存在：`plugins/surfcore/modules/builtin/memory/`），开关在模块配置里，默认关。

### B9 账单 `billing-report`

- 上游 `plugins/surfcore/lib/billing.js` + `scripts/billing-report.mjs`，本地 `token-ledger.js` 比上游小 8KB、字段不同。
- 改法：保留本地 ledger 的记账，只在「导出账单」时把字段映射成上游的 A/B 两份 md（`summary.md` + `conversations/<key>.md`）。

## 3. 明确不做

- `dsh-health` 的 `retireSession` 自动重建（会作废会话）。
- `writesGlobalDefault` 默认开启（会改用户 DSH 全局默认模型）。
- `session-rollover` 默认开启（默认 false，沿用上游）。

## 4. 每批的固定动作

1. 在副本 `E:\项目（DeepSeek Harness）\001\_dev\surfcore` 改（m01183 的规矩）。
2. `node --check` 改过的每个文件。
3. 跑：`node scripts/test-<本批>.mjs` + `node plugins/surfcore/scripts/test-modules.mjs`（22 项）+ `test-modules-route.mjs`（9 项）。
4. 手动冒烟：一条私聊 + 一条群聊 + 一次重启，确认不重复发、不丢消息。
5. `node _dev\_sync.cjs`（或本批专用 sync 脚本）同步回原仓库，改动前自动备份到 `_backups/`。
6. 在 `docs/cases/2026-12-06-upstream-port-<批次>.md` 记一段；`docs/RELEASE-QUEUE.md` 追加条目。

## 5. 回滚

每批一个备份目录 `D:\SurfCore-X\surfcore\_backups\upstream-port-<批次>-<ts>`，回滚 = 把目录里的文件拷回去 + 重启 DSH。批次之间不共享状态文件（`state.json` 里的新字段容错读），所以可以单独退一批。

## 6. 建议的开工顺序

**B0 → B1 → B6 → B3 → B2 → B4 → B5 → B7 → B9 → B8**

理由：先把"零风险的判定/解析"做透（B1/B6），把最危险的发送链（B3）单独放在有完整冒烟条件的时候做，会话相关的（B5）放最后，因为它在出问题时最像"她失忆了"，最难定位。
