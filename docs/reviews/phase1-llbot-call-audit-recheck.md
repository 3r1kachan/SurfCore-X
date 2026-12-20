# Phase 1 LLBot 只读复核（第二轮）

- 日期：2026-12-20
- 范围：`llbot-backend` / `llbot-ui` 落地后，复核 [第一轮审计](phase1-llbot-call-audit.md) R1–R8 的关闭情况、插件 API `/dsh-surfcore/api/qq-backend` 的契约与安全、以及 `engine.js` / `engine-bot.js` / `main.js` / legacy 路径回归。
- 方式：只读审查 + 离线单测。**未改代码、未提交、未连接真实网络 / QQ / SnowLuma / LLBot、未启动桥接。**
- 本次为复核，上一轮报告仍作为基线保留（下称"原报告"）。

## 1. 结论速览

| 项 | 结论 | 一句话证据 |
|---|---|---|
| R1 LLBot 显式能力白名单 | **已关闭** | `src/qq-runtime/llbot.js:35-81` 37 个动作写入 `supportedActions`，`engine.js:71` 传给 adapter；`send_msg` / `fetch_ptt_text` 等未声明仍为 unknown |
| R2 `disabledActions`（allowUnknown 也拒） | **已关闭** | `llbot.js:88-97` 8 个动作；`core.js:671-685` 只有 `UNKNOWN` 能走 `allowUnknown/probe`，`DISABLED` 直接失败 |
| R3 `noteSendFailure` 能力拒绝不累计故障 | **部分关闭**：账本逻辑已关闭，**"可见"未关闭** | `main.js:213-252`、`2146-2156`：能力拒绝不增 `sendFailureStreak`、不暂停唤醒；但 `lastCapability*` **全仓无读取方**，不在健康快照 / API / 控制台出现 |
| R4 `timeoutOpts` 透传 | **已关闭** | `src/qq-runtime/engine-bot.js:21-32` 传 `allowUnknown` / `probe` / `__probe`；生产调用方仍无一处传 `allowUnknown` |
| R5 结构化错误到用户可见处 | **未关闭（仍属必须修）** | `main.js:3330-3332` 包装 Error 丢 `code/hint`；`console.js:4758` `/api/send/*` catch 只回 `message` + 500；`1617/2986/4379/4947` 同类；`74-82` 回退丢 `code/hint` |
| R6 消除不一致的静默降级 | **部分**（P2 可留后） | 语音回读 `voice.js:490-511` 仍只 log；`fetchFaceEntity`、`fetchOneBotHistory`、`pruneStaleGroupSessions` 降级仍在；`console.js:108-110` 把 `get_group_list` 能力错误包成普通 Error → `qq.overview_failed` |
| R7 参数语义"另验"项 | **未动（真机另验）** | 本轮无法、也未做真实 QQ/LLBot 验证；仍按原报告 §8 清单逐项验 |
| R8 能力观测 / 自检 | **未关闭** | `core.js:300-325` 的 `capabilityReport` 无任何消费者；`plugins/SurfCore-X/lib/qq-backend-api.js:252-286` 的 `runtime` 只有 `running/backendEffective/connected/login/error` |

**总结**：R1 / R2 / R4 真正关闭；R3 只关了"不误伤通道"，没关"用户看得见"；R5 / R8 仍未关闭，属于唯一必须修的一组（同一根因：能力拒绝在最后一公里被降级成普通失败 / 只进日志）。未发现 capability 被违规放行（越权）、token 泄漏、POST 自动启停桥接 / LLBot 或 legacy 默认路径回归。

## 2. 已关闭项（逐条证据）

### R1 显式白名单 — 已关闭

- `src/qq-runtime/llbot.js:35-81`：`LLBOT_SUPPORTED_ACTIONS` 共 37 项，覆盖原报告 §5.1 的全部"有证据且生产在用"动作：`get_login_info/get_status/get_version_info/get_friend_list/get_group_list/get_group_info/get_group_member_info/get_group_member_list/get_stranger_info/get_msg/get_forward_msg/get_image/get_group_msg_history/get_friend_msg_history/get_group_system_msg/send_private_msg/send_group_msg/send_like/send_poke/group_poke/friend_poke/set_group_ban/set_group_kick/set_group_card/set_group_leave/set_group_whole_ban/set_group_admin/set_friend_add_request/set_group_add_request/delete_friend/upload_group_file/upload_private_file/set_qq_profile/get_profile_like/set_friend_remark/get_record/delete_msg`。
- `src/qq-runtime/engine.js:65-78`：LLBot 分支构造 `supportedActions: [...LLBOT_SUPPORTED_ACTIONS]`、`disabledActions: [...LLBOT_DISABLED_ACTIONS]`，不再走 external-onebot 的默认 unknown / `assumeCore`。
- `src/qq-runtime/engine.js:57-79`：只读 `qq.llbot` 配置、`discoverLLBot` 发现结果；不继承 `qq.assumeCore` / `qq.passthroughUnknown` / `qq.extraActions` 等宽松开关。
- 未声明仍为 unknown、**没有任何生产调用方传 `allowUnknown`**：`grep` 全仓（`src`、`plugins`、`desktop`，排除测试与 `qq-runtime` 注释/实现）无 `allowUnknown` 调用。`send_msg`、`fetch_ptt_text`、`fetch_custom_face_detail`、`fetch_face_entity`、`get_mini_app_ark` 既不在白名单也不在 disabled → unknown（除只读 probe 外被拒）。

### R2 `disabledActions` — 已关闭

- `src/qq-runtime/llbot.js:88-97`：8 项明确禁用：`add_custom_face`、`modify_custom_face`、`get_qzone_msg_list`、`get_qzone_msg_detail`、`send_qzone_msg`、`delete_qzone_msg`、`like_qzone`、`comment_qzone`。
- `src/qq-runtime/core.js:669-686`：门控只在 `cap.status === UNKNOWN` 时才看 `allowUnknown === true || probe === true`；`DISABLED`（即 `unsupported`）落到 `else` → `_capabilityGateFailure` 返回失败，**`allowUnknown` 无法越权**。`probe` 也只对 3 个只读动作开放（`:674-678`）。
- `src/qq-runtime/core.js:611-625`：disabled / unknown 错误分别有可行动 hint（unknown 提示显式 `allowUnknown`；disabled 提示移除禁用配置）。
- 离线测试覆盖：`scripts/test-llbot-backend.mjs` 验证 QZone 动作拒绝、`disabled + allowUnknown` 仍拒。

### R3 发送失败账本 — 账本部分已关闭

- `src/runtime/main.js:213-218` `classifySendFailure`：先按 message 正则把旧的白名单/审计/会话令牌类失败归 `'ignore'`；再识别 `error?.code === 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY' || error?.capabilityStatus` → `'capability'`；其余 `'channel'`。
- `main.js:225-252` `applySendFailureLedger`：`capability` 分支只写 `health.lastCapabilityFailAt/lastCapabilityError/lastCapabilityErrorCode/lastCapabilityErrorHint/lastCapabilityErrorAction`，返回 `{kind:'capability', counted:false, suspend:false, ...}`；**不**写 `lastSendFailAt`、**不**增 `sendFailureStreak`、**不**动 `wakeSuspendedUntil`。`channel` 分支的 `streak + 1` 与 `>= 3` 暂停唤醒与旧逻辑一致（`:242-252`）。
- `main.js:2146-2156` `noteSendFailure`：`capability` 只调 `applySendFailureLedger` + `log('[capability] QQ 发送被能力门控拒绝 ...')` 后 `return`，不再走通道故障分支；`:2572`（withTimeout catch）、`:2765`、`:2809` 是调用点；`:2555-2578` `sendToQQ` 失败仍 `lastSendFailed.set(key,true)`，因此调用方知道"没发出去"。
- 但见 §3 M1：这些 `lastCapability*` 字段**没有任何出口**（只写不读），用户只看到日志。

### R4 `engine-bot` 透传 — 已关闭

- `src/qq-runtime/engine-bot.js:21-32` `timeoutOpts` 已放行 `allowUnknown`、`probe`、`__probe`、`timeoutMs`、`signal`（24-30 行），不再像第一轮那样全丢；`probe` 在 `core.js:674` 仍只允许三个只读动作，安全边界没变。
- `engine-bot.js:133-150` `request` 失败返回带 `code`/`hint` 的 failed 信封；`:152-154` `call` 直接透传；`:239-260` 等 `bot.*` 糖方法接受 `(options)` 并传给 `request`。
- 遗留提示：这些 opts 只在"调用方显式传"时有效；目前生产代码 0 处传 `allowUnknown`（本轮定位为正确，不应在自动路径批量加）。

## 3. 必须修项（P1）

### M1 能力拒绝仍不可见，最后一段错误信封继续丢 `code/hint`（R5 + R8）

**链路（当前行号）：**

1. `src/bridge/console.js:4651` `POST /api/send/group|private|reply` → `:4734` `sendMessagesV2(...)`。
2. `src/runtime/main.js:3295-3332` `sendMessagesV2`：`sendToQQ` 抛出的 `QQEngineError`（有 `code`/`hint`）被 `failed.push(error)`（`:3313`）收集，随后：
   ```js
   const err = new Error(`QQ 发送失败 ${failed.length}/${messages.length} 条：${failed[0]?.message ?? '未知错误'}`);
   throw err; // 无 code / hint
   ```
   （`:3330-3332`）
3. `src/bridge/console.js:4758` catch：`sendJson({ ok: false, error: error?.message ?? String(error) }, 500)` —— **没有 `code`，没有 `hint`，HTTP 500**。
4. 同类丢弃：`console.js:1617`（`/api/test-send`，只 `发送失败: ...` + 500）、`:2986`（拍一拍）、`:4379`（合并转发查询）、`:4947`（记忆卡告警）；`:70-82` `makeConsoleQqRpc` 的 old `bot.request` 回退 `throw new Error(String(res.wording || ...))` 丢 `code/hint`；`:108-110` `buildQqOverview` 把 `get_group_list` 错包成普通 `Error`，随后 `:909-922` 一律降为 `qq.overview_failed`。
5. 用户可见面：`main.js:225-252` 写的 `lastCapabilityError*` 全仓只在 `main.js` 写、**无读取方**；`src/bridge/telemetry.js:49-81` 的 `snowlumaHealthSnapshot()` 字段只有 `connected/accountOnline/good/goodSource/goodError/lastPacket* /silent/degraded/hint`，**不含** `lastSendFailed` 或 `lastCapability*`；`console.js:875` 的 `snowluma:` 即该快照；`/dsh-surfcore/api/qq-backend` 的 `runtime`（`plugins/SurfCore-X/lib/qq-backend-api.js:252-286`）只有 `running/backendEffective/connected/login/error`；`src/qq-runtime/core.js:300-325` 的 `capabilityReport` 也无消费者（grep 全 `src` 仅 qq-runtime 自身）。

**后果：** 用户点发送 → 控制台只看到 `QQ 发送失败 1/1 条：当前 QQ 后端（external-onebot）尚未确认支持 action「...」（能力状态：unknown）` + 500，拿不到 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`、拿不到 hint（"LLBot 后端未声明该 action / 改配置或换动作"），无法自助。发送账本虽没有误伤通道，但"错误可见且可行动"（AGENTS §1.7）未满足；R8 的能力观测也缺出口。

**最小修法：**

- `main.js:3330-3332`：包装 `Error` 时复制 `failed[0]?.code`、`failed[0]?.hint`（建议字段 `code`/`hint`；如保留 `capabilityStatus` 一并复制）。
- `console.js:4758` 及 `1617/2986/4379/4947`：统一 `sendJson({ ok:false, code: error?.code || undefined, error: ..., hint: error?.hint || 默认下一步 }, status)`；能力拒绝用 4xx（400/409）而非 500（保持 `ok:false`）。
- `makeConsoleQqRpc` 回退 `:78`：`const e = new Error(...); e.code = res.code; e.hint = res.hint; throw e;`。
- 为 `lastCapability*` 增加出口：扩展 `snowlumaHealthSnapshot()`（或 `buildQqOverview` 的 health）返回 `lastSendError` / `lastCapabilityError`，或新增只读端点；控制台/仪表盘拿到 `code === 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY'` 时显示"LLBot 后端未声明某动作"并给 hint，不再只看 message。
- 观测：`console.js:875` 已能拿 engine 状态；可在 `/api/qq-backend` 的 runtime 加只读 `capability` 摘要（声明数 / unknown 关键动作），或在健康快照暴露 `capabilityReport` 的计数。**不要**为未证动作放行。
- 测试：见 §6（扩展 T7：假 engine 让 `send_private_msg` 抛 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`，断言 `/api/send/*` 返回 `code` 与 `hint` 且 HTTP 4xx，`sendFailureStreak`/`wakeSuspendedUntil` 不变；`sendMessagesV2` 包装保留 `code`；`/api/test-send`、拍一拍同理；`snowlumaHealthSnapshot()` / 新 API 含能力错误字段）。

## 4. 可留后 / 建议修（P2–P3）

| 项 | 位置 | 说明 | 建议 |
|---|---|---|---|
| P2-a `makeConsoleQqRpc` / `buildQqOverview` 丢结构化错误 | `console.js:74-82`、`:108-110`、`:909-922` | 只有 engine 不在（旧 bot 回退）时触发；但 `/api/dashboard/qq` 能力拒绝仍被显示为 `qq.overview_failed` 缓存态 | 与 M1 一并改：回退 error 复制 `code/hint`；overview 保留原 `code` 并给"LLBot 未声明读取动作"提示 |
| P2-b 静默降级残余（R6） | `src/qq-runtime/voice.js:490-511`；`main.js:3043-3108`；`main.js:1657`；`main.js:2834-2844` | 回读 `fetch_ptt_text` 未声明 → `catch` 只 `log`、readback 仍 `null`；`fetchFaceEntity` 降级 summary；`pruneStaleGroupSessions` 非 ok 直接 return；`get_mini_app_ark` 仅 `share.cardMode === 'miniapp'` 使用（默认不触发） | 保留降级但把 `error.code` 写入节流状态/健康快照；在 LLBot 适配说明写清"语音转写回读 / 表情实体 / ark / 云端表情库不保证" |
| P2-c `publicLLBotView` 与可写字段不对称 | `plugins/SurfCore-X/lib/qq-backend-api.js:38-42`（POST 可写 `instance/uin/allowLaunch/launcherPath`） vs `src/qq-runtime/llbot.js:583-597`（GET 不回显这 4 项） | 当前 UI `LLBOT_FIELDS` 只提交 `installDir/dataDir/httpUrl/wsUrl`，不会误清空；但 API 契约不完整：POST 收的字段 GET 看不到 | 二选一：`publicLLBotView` 补回这 4 个非敏感字段；或 POST 只保留当前 UI 真正使用的字段。补一条 API 往返测试 |
| P3-a 错误文案 kind 与可行动 hint | `core.js:619-624`、`engine.js:433-438`、`adapter.js` | LLBot 的 `kind` 仍是 `external-onebot`，用户看到"当前 QQ 后端（external-onebot）"；unknown hint 引导"显式传 `{allowUnknown:true}`"，而普通用户/控制台无法这样做 | 文案层映射 `external-onebot` → `LLBot`；控制台将残留 unknown 的提示翻成"LLBot适配器未声明该动作，请在 supportedActions 补齐" |
| P3-b 测试缺口 | `scripts/test-llbot-backend.mjs`、`test-qqbridge-llbot-ui.mjs` | 未见 413/请求体过大、405、GET 跨源（设计上 GET 不校验 Origin）、`publicLLBotView` 缺字段往返的显式断言 | 低优先补 413/405 与字段往返；见 §6 |
| P3-c `handle` GET 错误脱敏 | `qq-backend-api.js:472-478`、`:494-495` | GET 分支 catch 中 `cfgForRedact` 仍为 `null`，`collectAllSecrets(null)` 为空，错误文本只做了通用 `redactSecrets` 而无本次配置密钥列表（实际异常文本通常不含 token，风险低） | 可在 GET catch 内读一次配置再脱敏，与 `handleSave` 对齐 |

## 5. 插件 API 复核（`/dsh-surfcore/api/qq-backend`）

文件：`plugins/SurfCore-X/lib/qq-backend-api.js`（506 行；`src/` 下无同名副本）。挂载点 `plugins/SurfCore-X/lib/index.js:3142-3164`。

### 5.1 契约与已核实行为

| 检查项 | 结果 | 证据 |
|---|---|---|
| 路径 / 方法 | 仅 GET、POST `/qq-backend[/]`，POST `/qq-backend/test[/]`；其它方法 405 + `Allow` 头，未知路径 404 | `:444-488` |
| 保存范围 | POST 只接受顶层 `backend`、`llbot`；只调用 `saveQqConfig({ qq: patchQQ })`（deep merge / 原子写），**不**启停桥接、不启动 LLBot、不调 `restartBridge` 等 | `:335-387`、`:363`；`index.js:3143-3148` 注入的只有状态读取与 config 读写 |
| 测试是草稿 | `/test` 只合并 `savedLLBot(cfgBefore)` 与 `draftPatch` 后调 `testLLBotConnection`，**不** save；未提供 `llbot` 时用已存配置 | `:389-425` |
| 测试只读 | `testLLBotConnection` 仅 `get_login_info` → `get_status` → `get_version_info` 三个只读动作 | `src/qq-runtime/llbot.js:609-698` |
| 未知字段 | 顶层白名单校验（`backend,llbot` / `test` 只 `llbot`）；`llbot` 仅 11 个可写字段 + 6 个只读 view 字段（忽略），其它 400 `QQ_BACKEND_BAD_REQUEST` + hint | `:325-333`、`:392`、`:150-199` |
| 后端取值 | 只允许 `llbot` / `legacy-snowluma` / `external-onebot`（`lucky-lillia` 归一为 `llbot`）；否则 400 `QQ_BACKEND_UNKNOWN` | `:35`、`:343-354`、`:52-56` |
| 回环 / 同源 | 所有方法先 `isLoopbackReq`（非回环 403）；POST 保存与 `/test` 先 `requireSameOrigin(req)`（Origin 与 Host 不一致 403） | `:317-323`、`:454-456`、`:336`、`:390` |
| 请求体大小 / 形态 | 读体失败/过大经 `readJsonBody` 统一成 400 `QQ_BACKEND_BAD_REQUEST`（hint 明说 512KB 上限；`http-guard.readBody` 实际大小限制另见其实现）；非 JSON、数组、非对象均 400 + hint；空体视为 `{}` | `:297-315`、`:301-303` |
| 错误信封 | 业务错误统一 `{ok:false, code, error, hint}`；4 个码：`QQ_BACKEND_UNKNOWN/BAD_REQUEST/SAVE_FAILED/READ_FAILED`；测试错误沿用 LLBot 码并按类型映射 404/400/401/504/502 | `:27-32`、`:82-93`、`:423-437`、`:489-502` |
| token 不回显 | GET 的 `llbot` 用 `publicLLBotView`：只返回 `tokenConfigured` 布尔；`accessToken/httpToken/wsToken` 不进响应；notes 经 `redactSecrets`；错误文本经 redact；`qq-backend-api.js` 全文无 `console.log` | `llbot.js:583-597`、`:553-554`、API `:277-284`、`:368`、`:416`、`:476`、`:495` |
| token 不落日志 | 路由附近（`index.js:3142-3164`）不读取/不打印 body；测试注入的 `fetchImpl` 仅内存 | 代码审查（未做运行时日志抓包） |
| token 写入规则 | 非空字符串替换；空串 / 纯 `*` 掩码 = 保留；`null` = 清空（`''`）；其他类型 400 | `:166-173` |
| discovery 误读 / 泄密 | 解析 `instances/*/plugins.json`、`settings.json` 用 `readJsonSafe`（坏 JSON 只 addNote 跳过，不抛）；token 只取显式/`LLBOT_*` env/所选启用的 connect token；notes 全量 `collectSecrets + redactSecrets`；`toConnectableUrl` 丢弃 userinfo/query；WebUI 地址独立归一化 | `llbot.js:370-578`（`:553-554` 脱敏；`:180-195` URL 归一） |
| 前端是否暴露越权 | `desktop` LLBot 表单只提交 `installDir/dataDir/httpUrl/wsUrl` + `backend`；无 `allowUnknown`、无 QZone / 云端表情开关、无"忽略能力"按钮；`allowLaunch`/`launcherPath` 等不在 UI | 全仓 grep `allowUnknown` 仅 `qq-runtime` + 注释/测试；`backend-model.js:42` |

### 5.2 接口契约的残余注意点

- **同源检查放过无 Origin 的请求**（`http-guard.js:68-77`）：符合回环工具脚本的用法，但意味着"同源"不是 CSRF 的充分防线，真正的边界是回环 + 仅本机进程。属设计取舍，不是必须修；如未来暴露非回环监听需重新评估。
- **GET 不做 Origin 校验**（只读、无 token），可以接受。
- **`runtime.error` 也只经 `clip` 后 redact**；若桥接状态里带非本配置密钥的字符串无法识别——残余风险低。
- **GET 与 POST 的 `llbot` 字段集不对称**：见 P2-c。目前 UI 不写那 4 个字段所以不会触发"保存后被清空"；但通过 API 直接写 `instance/uin/allowLaunch/launcherPath` 后，GET 读不到，后续"读-改-写"型客户端会丢失（当前前端是 patch 式提交，不受影响）。
- **`/test` 未经真实 LLBot 验证**：离线断言用 mock fetch。本轮未触网；`testLLBotConnection` 的 HTTP 调用、超时、错误映射只在单测夹具中验证。

## 6. 回归核对

| 检查 | 结果 | 证据 |
|---|---|---|
| 默认后端仍是 `legacy-snowluma` | 未回归 | `config.example.json:23`；`engine.js:40-45` `resolveQQBackend` 缺省 → `legacy-snowluma`，`lucky-lillia` → `llbot` |
| legacy 路径兼容 | 未改：`legacyResolver` 分支仍走原 `legacy-snowluma`；`nonLegacyRequest` 只在 `backendKind === external-onebot | llbot | mock` 生效 | `engine.js:590`；`:474-487` |
| `engine.status()` / 能力账本 | 非 legacy 时 `core.status()` spread（含 `capabilities` + `capabilityReport`）并覆盖 `backend`；legacy status 仍手写无能力字段（旧读取方不受影响）；**无任何消费者读 capabilityReport** → R8 未关 | `core.js:300-325`；`engine.js:491-519`；grep |
| `engine-bot` 调用参数 | 仅新增透传（R4），没有给任何调用方自动加 `allowUnknown`/`probe`；失败信封保留 `code/hint`；`request` 不抛 | `engine-bot.js:21-32`、`:133-154` |
| `main.js` 发送账本类型 | `classifySendFailure` 三态（`ignore`/`capability`/`channel`）；capability 不写 `lastSendFailAt`，channel 旧行为保留；`applySendFailureLedger` 返回值有 `counted/suspend` 字段 | `main.js:213-252`、`:2146-2156` |
| LLBot 未声明动作（`send_msg`/QZone 等）门控 | `send_msg` 不在 supported/disabled → unknown，生产无 `allowUnknown` → 拒绝；QZone 6 项 + `add_custom_face`/`modify_custom_face` → disabled → 拒绝（`allowUnknown` 也拒）；两者错误 `code` 均为 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY` | `llbot.js:35-97`；`core.js:669-686`；`test-llbot-backend.mjs` |
| `allowUnknown` 在生产代码中出现次数 | 0（仅 qq-runtime 实现/注释/测试） | grep `allowUnknown` |
| 崩溃 / 未捕获 Promise | 离线 7 个脚本全过；无数值断言失败、无退出码非 0 | 见下表 |

### 本轮离线测试记录

全部使用临时目录 + mock fetch / mock engine，未触真实网络、QQ、LLBot：

| 脚本 | 结果 |
|---|---|
| `node scripts/test-llbot-backend.mjs` | 53 通过 / 0 失败（discover 优先级、API GET/POST、/test 只读不落盘、QQEngine llbot 白名单/发送/QZone 拒绝/WS 事件、main 失败账本） |
| `node scripts/test-qq-capabilities.mjs` | 191 通过 / 0 失败 |
| `node scripts/test-qqbridge-llbot-ui.mjs` | 317 断言全过 |
| `node scripts/test-qq-engine-bot.mjs` | 5 通过 / 0 失败 |
| `node scripts/test-qq-engine.mjs` | 70 通过 / 0 失败 |
| `node scripts/test-qq-runtime.mjs` | 290 通过 / 0 失败 |
| `node scripts/test-qqbridge-model.mjs` | 114 断言全过 |

> 未跑 `npm run test:audit`（lead 正在重启该 runner）；本轮未跑真实网络 / 真机用例。

## 7. 必须补的测试点（在已有关闭项之外，针对残留）

1. **T7 能力拒绝可见性（P1，对应 M1）**：假 engine 让 `send_private_msg` 抛 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY` → `/api/send/*` 返回 `{ok:false, code, hint}`（非空）且 HTTP 4xx；`sendFailureStreak` 不增、`wakeSuspendedUntil` 不变、`lastSendFailed` 为 true；`sendMessagesV2` 包装后 `err.code/err.hint` 存在；`/api/test-send`、拍一拍同断言。
2. **T8 能力观测**：`snowlumaHealthSnapshot()`（或新只读 API）出现能力错误字段/声明摘要；无能力拒绝时字段为空 / 不影响旧字段。
3. **T9 回退与概览**：`makeConsoleQqRpc` 的 `bot.request` failed 信封（带 `code/hint`）→ 抛出的 Error 带 `code/hint`；`buildQqOverview` 遇能力拒绝 → 错误保留原 `code` 且不变成 `qq.overview_failed` 单一文案。
4. **T10 API 边界**：请求体超限 → 400 + `QQ_BACKEND_BAD_REQUEST`（且无正文回显）；`/test` GET → 405 + `Allow: POST`；GET 非回环 → 403；`GET` 前后 token 不出现在序列化响应中（对 `accessToken/httpToken/wsToken` 各写一段随机串做包含断言）。
5. **T11 往返**：POST 写 `instance/uin/allowLaunch/launcherPath` 后 GET 可读回（或 API 收窄为不接收这些字段，二选一并钉死）。
6. **T12 参数另验**（真实测试群/账号，需用户显式操作，不可自动化探针）：按原报告 §8 R7 表逐项记录结论（`duration:0` 解禁、kick `reject_add_request`、leave 不得解散、`set_qq_profile` 回读、`delete_friend` block、`get_image` 形状、嵌套转发、临时会话、`get_profile_like` 合并、FFmpeg/get_record）。

## 8. 残余风险

- **M1 未修前**：接上 LLBot 后，只要某个生产动作漏声明（或用户触发 `fetch_ptt_text` 回读等），控制台发送 / AI 工具会看到 500 + 纯文本，拿不到 code/hint；发送账本虽正确不计故障，但运营排查只能翻进程日志里的 `[capability] QQ 发送被能力门控拒绝 ...` 一行。
- **R6 静默面仍在**：语音转写回读永远 `null`（LLBot 下 `fetch_ptt_text` 未声明，且无 `allowUnknown`），不报错也不提示；表情实体/自定义表情目录在 LLBot 下按设计降级为纯文本/摘要；`fetch_custom_face_detail` 因未声明被拦，sticker-store 同步不会自动成功。
- **R7 真机语义未验**：白名单只证明"动作名有上游证据"，不证明参数语义在 LLBot 上完全等价（尤其 `set_group_leave` 不得解散、ban duration 0、profile 回读）；接真实 LLBot 前必须按 T12 在测试群逐项确认。
- **API 仍缺真实环境验证**：token 不落日志是代码审查结论；本轮未抓运行时日志、未做渗透测试。`readRuntime` 调 `bridgeStatus` 的超时 1500ms 只会降级为 `error`，不会阻塞页面。
- **`capabilityReport` 无消费者**：R8 仍开；在 M1 修复时一并接出即可，不需要改能力门控核心。
- **观察到代码质量提示（不影响功能）**：`src/qq-runtime/engine.js` 的 `kind` / 错误文案仍显示 `external-onebot`，对 LLBot 用户略混淆；`handle` 的 GET 错误路径未用当次配置的 secret 列表脱敏（见 P3-c）。

---

**一句话交付**：R1/R2/R4 已关闭，R3 只关闭了"不误伤通道"而没关"可见"，必须修 M1（`main.js:3330-3332` + `console.js:4758` 等 + 能力账本/`capabilityReport` 无出口，即 R5+R8）；其余为 P2/P3 可留后；未发现越权、token 泄漏、自动启停桥接或 legacy 默认路径回归。
