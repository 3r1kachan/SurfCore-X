# Phase 1 · LLBot 接入调用面与 T1 能力门控只读审计

> 审计：`phase1-contract-audit`（只读子代理） · 2026-12-20 · 基线：工作树（HEAD `75c6080`；`src/qq-runtime/` 为 T1 新增未跟踪文件，`src/runtime/main.js` 含未提交改动）
> 未改任何代码、未提交、未运行测试、未发起任何真实网络 / QQ / SnowLuma / LLBot 请求。
> **关键前提**：审计时点 `src/qq-runtime/*.js` 中尚无 `llbot` 字样，`src/qq-runtime/engine.js:543-547` 只接受 `legacy-snowluma` / `external-onebot` / `mock`。即 LLBot 后端仍在并行实现，尚未接入。本报告按「LLBot 复用 ExternalOneBotBackend + BackendAdapter 的 `supportedActions` / `disabledActions` 显式声明」评估；若另写后端类，§5、§6 的契约点同样适用。

---

## 0. 结论摘要

1. **几乎全部生产调用点不传 `allowUnknown` / `probe`**：`src/` 中除 `src/qq-runtime/` 外，`allowUnknown` 出现 **0 次**（只有 mcp 工具描述里一个不相干的 `probe: z.boolean()` 参数）。门控只看调用 `core.request` 时的 opts（`core.js:672`）。因此 LLBot 接上后，**未在 LLBot `supportedActions` 白名单里显式声明的动作，全部返回 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`（unknown）**，不会被调用层自动放行。
2. **只有 3 个只读探活动作可能自动变 supported**：`get_login_info` / `get_status` / `get_version_info`（`capabilities.js` `PROBE_SAFE_ACTIONS`；`core.js:381-403` 启动时直接调后端记账）。其余只读动作（`get_group_list`、`get_friend_list`、`get_group_member_list` …）**不会**在启动时被探测，必须显式声明，否则第一次读就被拦。
3. **最小、首选的修复是「LLBot 后端按矩阵逐动作声明」**：`supportedActions` 一旦给出就是**完整白名单**（`adapter.js:241-247`：`_supportedActions` 存在时直接 return，`assumeCore` / `assumeCommon` / `extraActions` 都不再生效）——只写一部分等于把其余全部判 unknown。必须把矩阵里有动作级证据、且生产链路实际用到的动作**全部**列上（清单见 §5.1），且**不得**把未证实动作写进去。
4. **LLBot 本来不支持 / 未证的能力必须挡住**：QZone 6 个动作、云端收藏写入 `add_custom_face` / `modify_custom_face`、`get_mini_app_ark`、`fetch_face_entity` 都没有 LLBot 证据（矩阵 §2.3）。建议 LLBot 后端放进 `disabledActions`（→ `unsupported`，`allowUnknown` 也不能越过），否则保持未声明（`unknown`，可被 `allowUnknown` 放行——危险）。`fetch_ptt_text`、`fetch_custom_face_detail` 只有「插件＋自写」同用途证据，**精确 action 名/字段映射未核**，同样不能声明。
5. **`engine-bot.js` 吞掉了 `allowUnknown` 与 `probe`**：`timeoutOpts()`（`engine-bot.js:20-26`）只保留 `timeoutMs` / `signal`，`request()`（:127-144）与 `call()`（:146-148）都经过它。所以走主链路 `bot.*` / `bot.raw()` / `bot.request()` 时，**调用方显式传 `{ allowUnknown: true }` 或 `{ probe: true }` 也无效**。同时 `allowUnknown` 只在 core 内消费、不回传给后端（`core.js:714`），这是合理的，但意味着「每次显式授权」在这条边界上目前做不到。
6. **错误在契约层是结构化的、可行动的**：门控失败带 `code=QQ_RUNTIME_UNSUPPORTED_CAPABILITY`、`error`、非空 `hint`（`core.js:611-625`）；`engine.js:441-442` 用 `fromFailure` throw 保留；`engine-bot.js:135-142` 的 `failed` 信封也保留 `code` / `hint`（`wording` 仍是 message）。
7. **但丢失发生在调用方**：`main.sendToQQ` / `sendBurstToQQ` 只 log + 设 `lastSendFailed`（`main.js:2507-2511`）；`sendToQQ` 的 catch 会把门控拒绝交给 `noteSendFailure`，当作 SnowLuma 通道故障累计 `sendFailureStreak`，**连续 3 次将暂停自动唤醒**（`main.js:2091-2109`）；`noteSendFailure` 的排除正则（:2093）不认识能力拒绝。console 的拍一拍 / 测试发送 / 语音 / 记忆卡告警、sticker-store、voice 回读、历史拉取、仪表盘概览、好友校验都存在「只取 message 或不报」的降级。
8. **必须补的测试**：见 §8（LLBot 白名单完整性、unknown/unsupported/allowUnknown/probe 矩阵、engine-bot opts 透传、主链路发消息、各静默降级点、参数语义「另验」清单）。

---

## 1. 门控链路（为什么会被拦）

```
main.js:  qqEngine.request(action, params, {timeoutMs})                 (直连)
main.js:  bot.<sugar>() / bot.raw() / bot.request()                     (createQQBot 在非 legacy 时 → engine-bot adapter, main.js:196-205)
console / voice / sticker / telemetry / greeting / mcp-*  →  以上两者或自建 QQEngine.request()

QQEngine.request (engine.js:543-553)
  ├─ backendKind === 'legacy-snowluma' → legacyRequest()  → 不经过 T1 门控
  ├─ 'external-onebot' | 'mock'        → nonLegacyRequest() (engine.js:430-443)
  │     └─ core.request(action, params, opts)  (engine.js:437)
  │           ├─ 能力三态 = supported → 放行
  │           ├─ unknown + (opts.allowUnknown===true || opts.probe===true) → 放行（probe 仅只读 3 项，否则 INVALID_ARGUMENT）
  │           ├─ unknown 且无显式授权 → 拒绝：QQ_RUNTIME_UNSUPPORTED_CAPABILITY (core.js:611-625, 667-686)
  │           ├─ unsupported / disabled → 拒绝（allowUnknown 也不能放行）
  │           └─ 放行后 → this._backend.request(action, p, {timeoutMs, signal, __probe: probeCall})  (core.js:714)
  │                 └─ external-onebot.request (external-onebot.js:548-577) → _recordCapabilityOutcome(..., __probe ? 'probe' : 'observed')
  └─ 其它 backendKind → throw INVALID_ARGUMENT「不支持的 qq.backend」（engine.js:547）← 审计时点还没有 'llbot' 分支

engine-bot adapter (engine-bot.js)
  ├─ request() = call engine.request → 失败转 {status:'failed', retcode, wording, data:null, code, hint}
  ├─ call()    = engine.request 原样抛
  ├─ raw = call; rawResponse = request
  └─ timeoutOpts() 过滤 opts：仅 timeoutMs / signal（allowUnknown / probe / __probe 被丢弃）
```

关键行号与语义：

- `src/qq-runtime/capabilities.js:211-226` `statusOf()` 顺序：`disabled` → 负证据 → `declared` → 正证据 → `unknown`。`recordOutcome()` :165-208：成功 → supported（声明动作保持）；`QQ_RUNTIME_UNSUPPORTED_CAPABILITY` 负证据**可以覆盖声明**；其它失败只清未声明的正证据。`invalidate()` :150-157 只清证据、保留声明。
- `src/qq-runtime/adapter.js:241-252` `supportedActions` 是**排他白名单**；:279-286 `passthroughUnknown` 只对**能力表外** action 生效，不能补表内缺口（矩阵 :104 已写明）。
- `src/qq-runtime/core.js:669-686` 门控；:611-625 失败对象；:714 调后端时**不转发** allowUnknown（只在门控处消费）。
- `src/qq-runtime/external-onebot.js:563` 每次真实请求都记账（`__probe` → probe，否则 observed）；:183-196 `_probeLogin` 记 `get_login_info`；:209-214 重连后只重探 `PROBE_SAFE_ACTIONS`。
- `src/qq-runtime/core.js:378-403` `_probeIdentity` 绕过 core 门控直接 `this._backend.request(...,{__probe:true})`（`get_login_info` / `get_status` / `get_version_info`）。**LLBot 后端若不复用 external-onebot 的 request/记账实现，这 3 个探针成功也不会变 supported。**
- `src/qq-runtime/engine.js:545-547` 后端白名单（无 `llbot`）；`:430-443` `nonLegacyRequest` 抛 `fromFailure(result)`（保留 code/hint）。
- `src/qq-runtime/engine-bot.js:20-26` `timeoutOpts` **丢 allowUnknown / probe / __probe**；:127-144 `request()` 保留 `code` / `hint`；:146-148 `call()` 原样抛。

---

## 2. 调用盘点 — `src/runtime/main.js`

> 「显式授权」列：全部都是 **否**（无 `allowUnknown`、无 `probe`）。opts 只带 `timeoutMs` 或为空。`bot.*` 糖方法的 opts 即便是传了也会被 `timeoutOpts` 过滤。

| # | 文件:行 | 调用 / action | 路由 | 显式授权 | 失败后行为（现状） |
|---|---|---|---|---|---|
| M1 | `main.js:213` | `onebotSend(entry.kind, entry.id, …)`（outbox 补发）→ 见 M4 | qqEngine.request | 否 | 见 M4；outbox 只在连接类错误时入队（`:3250`，`helpers.js:292-295` 正则不匹配能力文案，故门控错误**不会**入队） |
| M2 | `main.js:1657` | `bot.request('get_group_list', {})` | engine-bot → engine → core | 否 | `:1658` `res.status !== 'ok'` 直接 `return`（**静默跳过清理**，不记日志）；catch `:1691-1693` 只 log |
| M3 | `main.js:2503` / `:2504`（`sendToQQ`） | `bot.sendPrivateMessage` → `send_private_msg`；`bot.sendGroupMessage` → `send_group_msg`（`engine-bot.js:241-249`） | engine-bot → core | 否 | catch `:2507-2511`：`lastSendFailed.set` + `noteSendFailure` + log，**不 rethrow**；调用方用 `lastSendSucceeded()`（:2518-2520）判断。门控拒绝被当通道故障，`:2093` 排除正则不含能力码 → `sendFailureStreak` 累加，3 次暂停唤醒 |
| M4 | `main.js:2718-2751`（`onebotSend`；`:2743`） | `action = kind==='private' ? 'send_private_msg' : 'send_group_msg'`（`:2738`）；`qqEngine.request(action, params, {timeoutMs:15000})` | engine → core | 否 | catch `:2744-2746` `noteSendFailure` 后 **throw 原 error**（保留 code/hint）；成功 `noteSendSuccess` |
| M5 | `main.js:2754-2759`（`onebotSendSegments`；`:2758`） | 同上 `send_private_msg` / `send_group_msg`，`{timeoutMs:20000}` | engine → core | 否 | 无 try/catch，原始 error 上抛；供 bili 卡片等发送段使用（`:2778 sendGroupSegments`） |
| M6 | `main.js:2771`（`sendBiliCard` → `createBiliCardSender.requestMiniArk`） | `get_mini_app_ark`（`{type:'bili',…}`，timeout 20000） | engine → core | 否 | `:2772-2776` 校验 payload 异常只 throw Error；`bili-card.js:150-165` catch 后 log 并退回 `sendText`（`send_group_msg`）→ **静默降级纯文本、返回 false**（`bili-card.js:117-168`；该文件默认 `share` 纯文本模式，非 miniapp，所以默认不受影响） |
| M7 | `main.js:2977`（`tryGetImage`） | `bot.getImage({file})` → `get_image` | engine-bot → core | 否 | catch `:3007-3009` 只把 `get_image: <message>` 放进 `failures[]`；全部失败 `:3017-3020` log `[media] …获取失败` 并 `return null`（媒体丢失，聊天继续） |
| M8 | `main.js:3029`（`fetchFaceMedia`） | `bot.fetchFaceEntity(faceId)` → `fetch_face_entity` | engine-bot → core | 否 | catch `:3043-3045` 只 log `fetchFaceEntity 失败`；返回 `{text: fallbackText}`（`[表情#id]` / `[表情:summary]`）→ **表情图片静默退化成文字** |
| M9 | `main.js:3243`（`sendMessagesV2`） | `onebotSend` → 同 M4 | engine → core | 否 | catch `:3247-3258` 记录 `failed.push(error)`（仅连接类入 outbox）；最后 `:3266` `new Error('QQ 发送失败 x/y 条：'+failed[0].message)` 包装 → **原 code/hint 丢失**（只留 message） |
| M10 | `main.js:3794` | `bot.getGroupInfo(Number(gid))` → `get_group_info` | engine-bot → core | 否 | 调用处在会话/群设置上下文；需按调用处降级（见代码 `:3794` 附近 try/catch） |
| M11 | `main.js:5029`（`probeOneBotSendable`） | `qqEngine.request('get_status', {}, {timeoutMs:3000})` | engine → core | 否 | `:5030-5032` `online===false \|\| good===false` → false；catch `:5033-5035` 吞掉 → false。`greeting.js:95-100` 见 false 就**不投递**（返回 `{ok:false,retry:true}`）。`get_status` 是 probe-safe，正常启动后应 supported；若 LLBot 探针未记账则会在这里被拦并被当成「不可发送」 |
| M12 | `main.js:5477`（`sendGroupWithAt`） | `qqEngine.request('send_group_msg', body, {timeoutMs:20000})` | engine → core | 否 | catch `:5478-5488` 重新包装 Error 但**显式保留** `code=error?.code ?? …`、`hint=error?.hint \|\| 默认`、retcode/httpStatus/wording/cause → 结构化 OK |
| M13 | `main.js:5672` / `:5708` | `bot.getGroupMemberList(Number(gid))` → `get_group_member_list` | engine-bot → core | 否 | 调用处读成员列表；被拦时功能返回空的成员视图（需按上层 catch 展示） |
| M14 | `main.js:5699` | `bot.getGroupMemberInfo(groupId, userId)` → `get_group_member_info` | engine-bot → core | 否 | 同上 |
| M15 | `main.js:5750` | `bot.getMessage(numericId)` → `get_msg` | engine-bot → core | 否 | 取原消息（引用/上下文）；被拦时上下文缺失 |
| M16 | `main.js:5995` | `bot.getGroupInfo(Number(gid))` → `get_group_info` | engine-bot → core | 否 | 群信息读取 |
| M17 | `main.js:6625`（`fetchOneBotHistory`） | `qqEngine.request(action, …)`，`action = get_friend_msg_history \| get_group_msg_history`（`:6619`），timeout 15000 | engine → core | 否 | catch `:6627-6648`：**只有** 404/405 或 wording 匹配 `not support/unsupported/unknown action` 才加入 `historyApiUnsupported`；中文门控文案不匹配 → 只做 5 分钟节流 log，最后 `return null`（**静默无历史**），也不会把该能力永久标 unsupported |
| M18 | `main.js:8234` | `bot.getLoginInfo()` → `get_login_info` | engine-bot → core | 否 | `.then(...)` 登录信息展示（probe-safe，正常应 supported） |
| — | `main.js:2697` / `:2698`（`sendBurstToQQ`） | `bot.sendPrivateMessage` / `bot.sendGroupMessage` → `send_private_msg` / `send_group_msg` | engine-bot → core | 否 | catch `:2701-2707` 只 `log` + `lastSendFailed.set`；**未调 `noteSendFailure`**（与 `sendToQQ` 行为不一致，门控失败连健康信号都不产生） |
| — | `main.js:209-214`（outbox）、`:2503-2504`、`:2743` | 同上 | — | — | — |

补充：`src/runtime/main.js:196-205` `createQQBot`：`engine.backend !== 'legacy-snowluma'` → `createEngineBotAdapter`；`:456-461` `createQQEngine({cfg, …, needEvents:false})`。`src/runtime/helpers.js` 仅导出工具（含 `isConnectionSendError` :292-295 的纯文本正则），**无任何 qqEngine / engine / bot 请求调用**；`src/bridge.js` 21 行（实际内容：`import { main } from './runtime/main.js'; export { main }; main().catch(...)`）**无直接调用**。`src/forward.js`、`src/sticker-lib.js`、`src/bili-card.js` 是纯数据/格式化 helper，不直接调 QQ。

---

## 3. 调用盘点 — 桥接 / 控制台 / 语音 / 表情 / 状态 / 问候

| # | 文件:行 | 调用 / action | 路由 | 显式授权 | 失败后行为（现状） |
|---|---|---|---|---|---|
| C1 | `console.js:70-73`（`makeConsoleQqRpc`） | 返回 `(action, params) => qqEngine.request(action, params, {timeoutMs:8000})`；唯一调用点 `:889`（`GET /api/dashboard/qq`）→ `buildQqOverview` 依次：`:100 get_login_info`、`:106 get_group_list`、`:113 get_friend_list`、`:139 get_group_member_list`、`:155 get_group_member_info` | engine → core | 否 | 任一失败被 `:909-922` catch → HTTP 200 `{ok:true, degraded:true, cached:prev, error:{code:'qq.overview_failed', error:'读取 QQ 在线数据失败：…', hint:'确认 SnowLuma / QQ 在线且桥接已连上；下面展示的是上一次缓存（可能过期）'}}`。**能力门控被当成「离线」降级为缓存，原始 code 被替换** |
| C2 | `console.js:74-82` | `bot.request` fallback（无 qqEngine 时） | engine-bot → core | 否 | `res.status==='failed'` 只 `throw new Error(wording)` → **丢 code/hint** |
| C3 | `console.js:1611-1613`（`POST /api/test-send`） | `bot.sendPrivateMessage(id, text(...))` / `bot.sendGroupMessage(...)` → `send_private_msg` / `send_group_msg`（`engine-bot.js:241-249`） | engine-bot → core | 否 | catch `:1616-1618` `{ok:false, error:'发送失败: '+message}` HTTP 500，**丢 code/hint** |
| C4 | `console.js:2943`（`POST /api/socialV2/send-poke`） | `bot.raw('group_poke', {group_id, user_id})` → `group_poke` | engine-bot call → core | 否 | catch `:2981-2986` `{ok:false, error:'拍一拍失败：'+message}`，HTTP `error?.statusCode ?? 500`，**丢 code/hint** |
| C5 | `console.js:2946` | `bot.raw('send_poke', {user_id})` → `send_poke` | engine-bot call → core | 否 | 同上 |
| C6 | `console.js:3400`（`verifyVoiceMessageSent`） | `qqEngine.request('fetch_ptt_text', {message_id:String(sent.messageId)}, {timeoutMs:30000})` | engine → core | 否 | catch `:3417-3419` 只 log「语音转写回读失败（不影响已发送）」；无 qqEngine 时 fetch fallback；LLLBot 未证 `fetch_ptt_text` → 被拦后 = **无转写回读**（发送本身已成功） |
| C7 | `console.js:4330` / `:4365`（合并转发查看） | `bot.raw('get_forward_msg', {id})` → `get_forward_msg`（:4365 用 `{id:fid}`） | engine-bot call → core | 否 | 外层 catch 只 log + `{ok:false, error:'合并转发查询失败：'+message}`（`:~4370-4380`），**丢 code/hint**；嵌套转发失败 push `{id, error}` |
| C8 | `console.js:4929`（`POST /api/memory-card/notify`） | `withTimeout(bot.sendPrivateMessage(Number(cfg.ownerQQ), text(...)), …, '记忆卡告警私聊')` → `send_private_msg` | engine-bot → core | 否 | catch `:4939-4941` `{ok:false, error:'发送失败：'+message}` HTTP 502，**丢 code/hint** |
| C9 | `console.js:3527` → `voice.js:358`（AI 发语音 `/api/socialV2/send-voice`） | `sendVoiceForV2` → `qqEngine.request(action, params, {timeoutMs:60000})`；`action = private ? send_private_msg : send_group_msg`（`voice.js:353`），message 段 `[{type:'record',data:{file}}]` | engine → core | 否 | 发送 catch 经 sendPromise 抛回 console `:3552-3555` `{ok:false, error:message}` 500，**丢 code/hint**；send-voice 里录音/合成失败的 `:3508` 是少数保留 `error.code/hint` 的地方 |
| C10 | `console.js:3622` → `sticker-store.js:164`（`/api/socialV2/send-sticker`） | `qqEngine.request(action, params, {timeoutMs:15000})`，`action = private ? send_private_msg : send_group_msg`（`:155`），message 段含 image；成功后 `markStickerUsed` | engine → core | 否 | console catch `:3658-3665` 归还配额后 `{ok:false, error:message}`（**丢 code/hint**） |
| C11 | `sticker-store.js:61`（`syncStickerLibrary`） | `getBot().request('fetch_custom_face_detail', {count})`（engine-bot `request` → 信封） | engine-bot → core | 否 | `:62-64` 非 ok 抛 `Error('fetch_custom_face_detail 失败: '+ (wording\|\|retcode))`；`:78-81` catch **只 log → return null**（上层拿旧缓存，静默） |
| C12 | `sticker-store.js:90`（`setStickerRemarkV2`） | `getBot().request('modify_custom_face', {emoji_id, desc})` | engine-bot → core | 否 | `:91-93` 非 ok 抛 `Error('modify_custom_face 失败: '+…)` → **只留 wording/retcode，丢 code/hint**（LLBot 本来就不支持） |
| C13 | `sticker-store.js:216` / `:226`（`collectStickerV2`） | `getBot().request('add_custom_face', {file})`；随后 `getBot().request('modify_custom_face', {emoji_id, desc})` | engine-bot → core | 否 | `:216-219` add 非 ok → throw Error（丢 code/hint）；`:226-229` modify 非 ok **只 log**（收藏成功但备注静默失败），随后 `:232` 强制 sync |
| C14 | `voice.js:439`（`verifyVoiceMessageSent`） | `qqEngine.request('get_msg', {message_id:Number(messageId)}, {timeoutMs:30000})` | engine → core | 否 | 有 fetch fallback（无 qqEngine）；捕获失败走下面 C15 的吞掉路径（`voice.js:455-460`/`509-511`） |
| C15 | `voice.js:493`（`readbackText`） | `qqEngine.request('fetch_ptt_text', {message_id:String(sent.messageId)}, {timeoutMs:30000})` | engine → core | 否 | `voice.js:507-511` catch 只 log，不影响已发送；返回 `readback:null`/无转写 |
| C16 | `telemetry.js:111` | `qqEngine.request('get_status', {}, {timeoutMs:8000})` | engine → core | 否 | 遥测容错，不致命（probe-safe，正常 supported） |
| G1 | `greeting.js:40`（`greetingFriendCheck`） | `withTimeout(getBot().raw('get_friend_list', {}), 6000, 'get_friend_list')` | engine-bot call → core | 否 | catch `:43-47` 只 log「好友列表查询失败（按可发送继续）」→ `{checked:false, ok:true}`（**门控失败=好友校验降级放过**） |

---

## 4. 调用盘点 — MCP 工具（`src/mcp-snowluma-safe.js`、`src/mcp-social.js`）

两个文件都**每次调用自建 `createQQEngine`**（使用 `getConfig()`、`needEvents:false`）→ `engine.request(action, params, {timeoutMs})`；**不传 allowUnknown**（`mcp-snowluma-safe.js:93-110` 的 `onebot()`，具体 :97；`mcp-social.js:41-50` 的 `call()`，具体 :46）。失败时两者都有把 `message + 错误码 + 下一步(hint)` 拼进文本再 throw 的包装（`mcp-snowluma-safe.js:98-106`；`mcp-social.js:24-30 fail()`），然后工具 `isError:true` 返回 → 对 AI 来说可行动（前提是 error.code/hint 非空）。

### 4.1 `src/mcp-snowluma-safe.js`（QQ 工具）

| 行 | action | 备注 |
|---|---|---|
| `:394` | `get_login_info` | 查询登录信息 |
| `:396` | `get_status` | 在 try/catch 里被吞（仅作附加状态） |
| `:420` | `get_group_list` | 群列表 |
| `:449` | `get_group_member_list` | 群成员 |
| `:478` | `get_group_msg_history` | 群历史 |
| `:1465` | `get_login_info` | 权限判断前查登录 |
| `:1470` | `get_group_member_info` | 群成员信息 |
| `:1520` | `set_group_ban` | 禁言（duration>0） |
| `:1540` | `set_group_ban`（`duration: 0`） | **解除禁言** —— 矩阵注「`duration:0` 解除另验」|
| `:1565` | `set_group_kick`（`reject_add_request: rejectAddRequest===true`） | 矩阵注「拒绝再加群语义另验」|
| `:1580` | `get_group_system_msg` | 群系统消息（加群请求等） |
| `:1619` | `set_group_add_request`（`type:'add'` 硬编码） | 矩阵注「申请/邀请分型另验」；此处只走 add 分型 |

### 4.2 `src/mcp-social.js`

| 行 | action | LLBot 结论 |
|---|---|---|
| `:90` / `:107` | `get_qzone_msg_list` / `get_qzone_msg_detail` | 未证 / LLBot 无 → 不支持 |
| `:141` / `:157` | `send_qzone_msg` / `delete_qzone_msg` | 未证 → 不支持 |
| `:173` / `:193` | `like_qzone` / `comment_qzone` | 未证 → 不支持 |
| `:229` / `:258` | `get_login_info` | 支持（声明/探针） |
| `:232` / `:259` | `get_stranger_info` | 有证据（扩展资料字段另验） |
| `:255` | `set_qq_profile` | 有证据（昵称/长签名落地另验，需回读） |
| `:289` | `send_like` | 有证据 |
| `:300` | `get_profile_like` | 有证据（列表和计数可能需合并） |
| `:311` | `get_friend_list` | 有证据 |
| `:330` | `set_friend_add_request` | 有证据（flag 不跨引擎复用） |
| `:346` | `delete_friend` | 有证据（拉黑选项另验） |
| `:357` | `get_group_list` | 有证据 |
| `:367` | `get_group_info` | 有证据 |
| `:381` | `set_group_leave`（`is_dismiss:false`） | 有证据（不能误映射成解散） |
| `:402` | `set_group_card` | 有证据 |
| `:435` / `:439` | `upload_group_file` / `upload_private_file` | 有证据 |

> 发送类工具（`mcp__snowluma__qq_send_message` 等）不走 `onebot()`，而是 HTTP 调桥接 `/api/socialV2/send-*`（由 console 承接，见 §3 C1/C3/C9/C10）。所以「工具侧发出」的失败可见性取决于 console 的返回体（当前多数丢 code/hint）。`mcp-snowluma__qq_get_forward_msg` 可能用 `get_forward_msg`（`mcp-snowluma-safe.js:1380` 提到该名，具体调用未在本次 onebot grep 中；如走 HTTP `/api/forward` 则见 console C7）。

---

## 5. 对照 LLBot 支持面（parity matrix）与门控结果

矩阵来源：`docs/reviews/oss-qq-engine-parity-matrix.md` §2.1-2.4（:34-102）。所有上游证据均为静态/文档级，**未实测**（矩阵 :28）。下表「结论」是「LLBot 后端按矩阵证据声明后，T1 门控的结果」。

### 5.1 有动作级证据 → 应写入 LLBot `supportedActions`（生产在用，标注行号）

| 分组 | 动作（矩阵行） | 生产调用点 |
|---|---|---|
| 登录/状态 | `get_login_info`(36) `get_status`(37，`good` 含义待映射) `get_version_info`(38) | M18/M11/C1/C16/mcp:394,396,1465,229,258；三者也是 probe-safe |
| 好友/群读取 | `get_friend_list`(39) `get_group_list`(40) `get_group_info`(41) `get_group_member_info`(42) `get_group_member_list`(43) `get_stranger_info`(44，扩展字段另验) | M2/M10/M13/M14/M16/C1/G1/mcp:420,449,1470,232,259,311,357,367 |
| 消息读取 | `get_msg`(45) `get_forward_msg`(46，嵌套/媒体及 ID 另验) `get_image`(47，返回形状待映射) | M15/M14? /C7/C14/M7 |
| 消息发送 | `send_private_msg`(48，临时会话另验) `send_group_msg`(49) | M3/M4/M5/C3/C9/C10/C8/mcp 发送工具 |
| 互动 | `send_like`(51) `send_poke`(72) `group_poke`(73) `friend_poke`(74，当前无调用) `get_profile_like`(75，列表/计数可能需合并) | mcp:289 / C5 / C4 / — / mcp:300 |
| 群管 | `set_group_ban`(52，duration:0 另验) `set_group_kick`(53，reject_add_request 另验) `set_group_card`(54) `set_group_leave`(55，不能误映射成解散) `set_group_whole_ban`(56，当前 src 无调用) `set_group_admin`(57，当前 src 无调用) `set_group_add_request`(59，申请/邀请分型另验) | mcp:1520,1540 / mcp:1565 / mcp:402 / mcp:381 / — / — / mcp:1619 |
| 好友申请/删除 | `set_friend_add_request`(58，flag 不跨引擎复用) `delete_friend`(68，拉黑选项另验) | mcp:330 / mcp:346 |
| 历史 | `get_group_msg_history`(65) `get_friend_msg_history`(66) `get_group_system_msg`(67) | M17 / M17 / mcp:1580 |
| 文件/资料 | `upload_group_file`(69) `upload_private_file`(70) `set_qq_profile`(71，昵称/长签名落地另验，需回读) | mcp:435 / mcp:439 / mcp:255 |
| 其它有证据但当前 src 无调用 | `get_record`(76，格式转换需 FFmpeg/响应格式待验) `delete_msg`(101) `set_friend_remark`(102) `can_send_image`(99，自写按已核能力报) `can_send_record`(100，自写按就绪状态报) | 仅 `engine-bot.js` 糖方法（:252/:302/:236-237/:239 send_msg）——当前无生产调用 |
| 有证据但 action 形态未证 | `send_msg`(50，自写：L 两条发送接口按目标分派；**直通名未证**) | `engine-bot.js:238-240 sendMsg`，当前 src 无调用；**不要**因为糖方法存在就声明 |

> 提醒：上表「另验」若无法在 LLBot 实现阶段验证，动作**仍可声明（矩阵有动作级证据）**，但不得把参数级功能（解除禁言、踢出并拒绝再加群、邀请分型、长签名）宣称为已可用；至少要在已知限制里写明，并做 §8.4 的「另验」验证。

### 5.2 未证实 / 证据不足 → **不得写入** `supportedActions`（会被拦；多数属正常）

| 动作 | 矩阵结论（行） | 生产调用点 | 被拦后的现状 |
|---|---|---|---|
| `fetch_ptt_text` | 插件＋自写 L:308868025；**精确 action 名未核**，ID/`{text}` 映射未核（82） | C6/C15/voice:493 | 语音转写回读静默没有（只 log），发送不受影响（前提 send_* 已声明） |
| `fetch_custom_face_detail` | 插件＋自写 L:227239885 仅证实收藏读取；**ID/备注/排序/分页/变更未证**（84） | C11/sticker-store:61 | 表情库同步 return null → 用旧缓存（只 log） |
| `fetch_face_entity` | **未证**（矩阵 83；L:226251326/226300088 只证明普通 face 段可发） | M8/main:3029 | catch → 文字 fallback `[表情#id]`（只 log） |
| `get_mini_app_ark` | **未证**（87；L 只证明发 JSON 卡片，文本降级不等价） | M6/main:2771 | bili-card catch → 退纯文本（默认模式本就是纯文本），返回 false |
| `send_msg` / `can_send_image` / `can_send_record` / `get_record` / `delete_msg` / `set_friend_remark` / `set_group_whole_ban` / `set_group_admin` / `friend_poke` | 有证据（见 §5.1 最后两行） | 当前 src 无生产调用 | 若声明则可用；不声明则 unknown（当前无影响） |

### 5.3 LLBot 本来不支持 / 无证据 → **必须挡**，建议 `disabledActions`（`allowUnknown` 也越不过）

| 动作 | 矩阵结论（行） | 生产调用点 | 备注 |
|---|---|---|---|
| `add_custom_face` | 未 L:无；自写本地收藏仅替代（85） | C13/sticker-store:216 | 云端收藏写入。应 unsupported；本地收藏替代不得冒充云端 |
| `modify_custom_face` | 未 L:无；自写本地备注仅替代（86） | C12/C13/sticker-store:90,226 | 云端备注写入；本地备注不等于云端 |
| `get_qzone_msg_list` | 未 L:无（88） | mcp-social:90 | QZone 6 项全部无证据；只能授权 Web provider 自写，需另立项 |
| `get_qzone_msg_detail` | 未（89） | mcp-social:107 | 同上 |
| `send_qzone_msg` | 未（90） | mcp-social:141 | 同上 |
| `delete_qzone_msg` | 未（91） | mcp-social:157 | 同上 |
| `like_qzone` | 未（92） | mcp-social:173 | 同上 |
| `comment_qzone` | 未（93） | mcp-social:193 | 同上 |
| `fetch_face_entity` / `get_mini_app_ark` | 未证（83/87） | M8/M6 | 若按「不支持」处理也合理；至少**不要声明**。当前被拦后是静默降级（见 §6） |

> 若 LLBot 后端只写 `supportedActions` 而不写 `disabledActions`：QZone 等未声明动作呈 `unknown`，调用方若哪天误传 `allowUnknown:true` 就会被真正打到后端；且 `mcp-social` 的错误提示会说「可传 allowUnknown 试一次」——对 LLBot 是误导。**建议 LLBot 后端把 §5.3 的 8 个动作写进 `disabledActions`**，让门控返回 unsupported（`adapter.js:231/243` 支持）。

### 5.4 题目点名项的逐项结论

| 能力 | LLBot 现状（矩阵） | 门控结论 | 证据 / 风险 |
|---|---|---|---|
| **普通消息发送** | `send_private_msg`(48)、`send_group_msg`(49) 插件证据 | **声明后可用**；不声明则全部被拦 | 这是最高危点：main 的 `sendToQQ`(2503-2504)、`sendBurstToQQ`(2697-2698)、`onebotSend`(2743)、`onebotSendSegments`(2758)、`sendGroupWithAt`(5477)、voice(358)、sticker(164)、console 测试发送(1612)、记忆卡告警(4929)、mcp 发送工具全依赖它；`send_msg` 直通名未证→不要用 |
| **撤回** | `delete_msg`(101) 插件证据 | 声明后可用；当前 src 无任何生产调用（仅 `engine-bot.js:252` 糖方法） | 不是 Phase 1 LLBot 的阻塞项；如要宣称「支持撤回」需显式声明 + 测试 |
| **群管** | ban/kick/card/leave/whole_ban/admin/add_request 都有插件证据（52-59） | 声明后可用；不声明则被拦（mcp 工具报错可行动） | `set_group_ban duration:0` 解除另验；`set_group_kick reject_add_request` 另验；`set_group_add_request` 的 add/invite 分型另验；`set_group_leave` 不得映射成解散；`set_group_whole_ban`/`set_group_admin` 当前 src 无调用 |
| **戳 / 赞** | `send_poke`(72)、`group_poke`(73)、`friend_poke`(74)、`send_like`(51)、`get_profile_like`(75) 均有插件证据 | 声明后可用；不声明则被拦 | 控制台拍一拍走 `bot.raw('group_poke'/'send_poke')`（C4/C5）；`mcp-social` 点赞/查赞；`get_profile_like` 列表/计数可能需合并 |
| **表情** | 普通 `face` 段可发（矩阵 120，L:226195014/226300088）；`fetch_face_entity` 未证(83) | 发普通 face 段/图片消息可用（只要 send_* 已声明）；接收方表情实体解析被拦→文字 fallback | 云端收藏：`fetch_custom_face_detail` 仅部分证据（84），`add_custom_face`(85)/`modify_custom_face`(86) 未证 → 不支持；发本地表情包走 send_*_msg + image 段（sticker-store:164）可用；但「收藏/拉取云端表情库」不可用 |
| **语音** | record 段发送：矩阵 121（插件 L:模、§2；转码需 D FFmpeg）；`fetch_ptt_text` 精确 action 名未核(82)；`get_record`(76)有插件证据（当前无调用） | 发语音（send_*_msg + record 段）声明 send_* 后可用（需 LLBot 侧 FFmpeg 就绪）；回读转写 `fetch_ptt_text` 未证→被拦，只影响 `readback`；`get_msg` 回读(45)有证据→可用 | 发送成功判定 `verified` 依赖 `get_msg` 回读（voice:439）；如 `get_msg` 未声明，`verifyVoiceMessageSent` 被拦 → `verified:false` + log，不阻止发送。不要用 `get_record`/`fetch_ptt_text` 做真实发语音探针 |
| **B站 ark / 小程序卡片** | `get_mini_app_ark` 未证(87) | 被拦（预期）；默认 `share` 纯文本不受影响 | `bili-card.js` 默认非 miniapp；miniapp 路径失败后 catch → sendText，用户只看到降级文本（静默） |
| **QZone** | 6 个动作全部未证/无(88-93) | 不支持 → 应被拦 | `mcp-social` 对应 6 个工具会 `isError` 返回（提示中可能误导 allowUnknown）；建议 disabledActions |
| **读取好友 / 群列表** | `get_friend_list`(39)、`get_group_list`(40)、`get_group_info`(41)、`get_group_member_info`(42)、`get_group_member_list`(43)、`get_stranger_info`(44) 均有插件证据 | **必须声明**才可用（它们不在 PROBE_SAFE_ACTIONS 里，启动时不会自动探测！） | 不声明时：`pruneStaleGroupSessions` 静默跳过（M2）；`/api/dashboard/qq` 降级为缓存并报 `qq.overview_failed`（C1）；`greetingFriendCheck` 降级放过（G1）；mcp 好友/群工具报 unknown；`get_group_member_list` 被拦后群成员视图为空 |

---

## 6. `engine-bot` 适配器检查（allowUnknown / probe 传递、错误结构、降级）

### 6.1 opts 传递：**丢失**

- `engine-bot.js:20-26`：
  ```js
  function timeoutOpts(options) {
    const out = {};
    if (!options || typeof options !== 'object') return out;
    if (Number.isFinite(options.timeoutMs)) out.timeoutMs = options.timeoutMs;
    if (options.signal) out.signal = options.signal;
    return out;
  }
  ```
  → `allowUnknown`、`probe`、`__probe` 全部被过滤。
- `engine-bot.js:127-129` `request()` → `engine.request(action, params ?? {}, timeoutOpts(options))`；`:146-148` `call()` 同。所有 `bot.*` 糖方法都调 `call(action, params, options)`（见 §7），所以**通过 `bot` 层永远无法按次授权 unknown**；只有不经 `bot` 的 `qqEngine.request(..., {allowUnknown:true})` 或 MCP 的 `engine.request` 才能生效（前提调用方真的传）。
- 影响示例：主链路发送 `sendToQQ` 走 `bot.sendGroupMessage` → engine-bot → 不透传 → 即使运维在控制台/调用层显式传 allowUnknown 也无效。sticker-store 的部分 `getBot().request(...)` 同样不可能 opt-in。
- `core.js:714` 不向后端转发 `allowUnknown`，这是设计正确（后端没必要也不应理解这个前端门控选项）。审计未发现后端接口需要它。
- `__probe` 记账：正常链路 `core → external-onebot` 不经过 engine-bot，故 `_recordCapabilityOutcome` 的 probe 分类不受影响；但若有人想直接 `bot.request(..., {__probe:true})`，会被过滤并当普通 observed 处理（当前无此调用）。

### 6.2 错误是否可行动（code/error/hint）

- 门控失败对象：`{ok:false, code:'QQ_RUNTIME_UNSUPPORTED_CAPABILITY', error:'当前 QQ 后端（<kind>）尚未确认支持 action「x」（能力状态：unknown）', hint:'…显式传 { allowUnknown: true } 调用一次…' , action, capabilityStatus, capabilitySource}`（`core.js:611-625`；常量值 `adapter.js:50` `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`）。unsupported 分支 hint 说明「后端已明确不支持 / disabledActions / SnowLuma 专有扩展」。
- `engine.js:430-443` `nonLegacyRequest`： `result.ok !== true` → `throw fromFailure(result, C.REQUEST_FAILED)`；`engine.request` catch 再 `toEngineError`。→ 直连 `qqEngine.request` 的调用方拿到带 `.code/.hint` 的异常（M4/M12 等保留）。
- `engine-bot.js:127-143` `request()` 返回 `{status:'failed', retcode, wording, data:null, code: err?.code || 'QQ_ENGINE_REQUEST_FAILED', hint: err?.hint || ''}` → **信封保留 code/hint**；`call()`/`raw()` 直接 throw 原 error（保留）。所以适配器本身**没有**吞结构化错误。
- 但「谁拿到信封」决定可行动性：
  - `main.js:1658` 只看 `status !== 'ok'` → 丢弃；
  - `sticker-store.js:62-64` / `:91-93` / `:217-219` 只把 `wording`/`retcode` 塞进新 `Error` → **code/hint 丢**；
  - `console.js:76-78`（`makeConsoleQqRpc` 的 bot fallback）只 throw `Error(wording)` → 丢；
  - `main.js:5029-5035` / `:6627-6648` / `:3043-3045` catch 只看 message 或 log → 丢。
- `main.js` 的少数「好例子」：`onebotSend` rethrow 原 error（:2744-2746）；`sendGroupWithAt` 包装但显式带 `code/hint`（:5478-5488）；`sendMessagesV2` 的最终 wrapper **没有**带（:3266）→ 不一致。
- 控制台对外响应大多只有 `error.message`：C3/C4/C5/C7/C8/C9/C10 的 `sendJson({ok:false, error})`；`makeConsoleQqRpc` 的 `qq.overview_failed` 是另一套 code，且 HTTP 200 + `ok:true,degraded:true`（C1）。→ 违反仓库 AGENTS §1.7「`ok:false` 同时带 code/error/hint」的路径目前不少。

### 6.3 静默降级 / 吞错清单（按是否影响 LLBot 接入排序）

| 级别 | 位置 | 表现 | 后果 |
|---|---|---|---|
| 高（会把能力拒绝误判为通道故障） | `main.js:2091-2109` `noteSendFailure` + `:2507-2511` sendToQQ catch | 门控错误进入 `sendFailureStreak`；`snowlumaHealth.lastSendError` 设为中文门控文案；3 次后 `wakeSuspendedUntil` | 自动唤醒被误暂停 30 分钟；用户只看到「发送失败」日志；与网络故障混在一起（需要按 `error.code`/`capabilityStatus` 分流） |
| 高（用户不可见） | `main.js:2507-2511` `sendToQQ`；`:2701-2707` `sendBurstToQQ`；`:3017-3020` `tryGetImage`；`:3043-3046` `fetchFaceMedia`；`:6627-6648` `fetchOneBotHistory`；`:1657-1658` `pruneStaleGroupSessions`；`:5033-5035` `probeOneBotSendable`；`greeting.js:43-47`；`sticker-store.js:78-81`；`voice.js:3417-3419`、`:507-511`；`bili-card.js:150-165` | 只 log / return null / fallback / 跳过；不向用户界面传播 | 接上 LLBot 但未声明动作时：消息发不出（只 log）、媒体/表情缺失、历史为空、仪表盘旧缓存、好友校验放过；用户无法知道是 capability 配置问题 |
| 中（丢失结构化） | `sticker-store.js:62-64,91-93,217-219,226-229`；`console.js:76-78,1616-1618,2982-2986,3532?、3554、3658-3665、4370-4380、4939-4941`；`main.js:3266`；`main.js:5478-5488`（这个保留） | code/hint 丢失 | 调用方/AI 只看到自然语言；无法判断该改配置还是重试 |
| 中（错误码被替换） | `console.js:909-922` `/api/dashboard/qq` | 门控失败 → `code:'qq.overview_failed'`、HTTP 200、`ok:true,degraded:true` | 与「离线/缓存降级」混淆；控制台不显示能力配置问题 |
| 低（设计内降级，但需在产品层说明） | `bili-card.js:150-165` 默认纯文本；`fetchFaceMedia` 文本 fallback；`voice.js:493-511` readback 可缺失 | 语义降级 | 用户看到的是「少了卡片/少了表情/没有转写」，需在产品状态/文档中写明 LLBot 限制 |
| 风险点 | `external-onebot.js:563` 记账；`core.js:378-403` `_probeIdentity` | 若 LLBot 后端不复用 external-onebot 的 request 实现（不调用 `_recordCapabilityOutcome`） | 探针/观测永远不记账：只有 `declared` 生效，三个 probe-safe 也变 unknown；需在 LLBot 实现验收里检查 |

另外：`sendBurstToQQ` 的 catch 未调 `noteSendFailure`，而 `sendToQQ` 调了——同一种发送失败对健康度/暂停唤醒的影响不一致，属既有缺陷，建议一并修。

---

## 7. `engine-bot` 暴露的糖方法（全量，行号 → action；「生产调用方」= 本次 grep 到的 `src` 调用点）

| 行 | 方法 → action | 生产调用方 |
|---|---|---|
| 233 | `getLoginInfo` → `get_login_info` | `main.js:8234` |
| 234 | `getStatus` → `get_status` | 无（console/telemetry/mcp 走 qqEngine/engine 直连） |
| 235 | `getVersionInfo` → `get_version_info` | 无 |
| 236 / 237 | `canSendImage` → `can_send_image`；`canSendRecord` → `can_send_record` | 无 |
| 238-240 | `sendMsg` → `send_msg`（**矩阵未证直通名**） | 无 |
| 241-244 | `sendPrivateMessage` → `send_private_msg` | `main.js:2503,2697`；`console.js:1612,4929` |
| 246-249 | `sendGroupMessage` → `send_group_msg` | `main.js:2504,2698`；`console.js:1613` |
| 251 | `getMessage` → `get_msg` | `main.js:5750` |
| 252 | `deleteMessage` → `delete_msg` | 无 |
| 253 | `getFriendList` → `get_friend_list` | 无（greeting 用 `getBot().raw('get_friend_list')`） |
| 254 | `getStrangerInfo` → `get_stranger_info` | 无（mcp 直连） |
| 255-257 | `getGroupList` → `get_group_list` | 无（main 用 `bot.request('get_group_list')` :1657） |
| 258-262 | `getGroupInfo` → `get_group_info` | `main.js:3794,5995` |
| 264-269 | `getGroupMemberList` → `get_group_member_list` | `main.js:5672,5708` |
| 270-276 | `getGroupMemberInfo` → `get_group_member_info` | `main.js:5699` |
| 277 | `getImage` → `get_image` | `main.js:2977` |
| 278-280 | `fetchFaceEntity` → `fetch_face_entity` | `main.js:3029` |
| 281 | `getForwardMessage` → `get_forward_msg` | 无（console 用 `bot.raw('get_forward_msg')`） |
| 282-284 | `groupPoke` → `group_poke` | 无（console 用 `bot.raw('group_poke')`） |
| 285-287 | `friendPoke` → `friend_poke` | 无 |
| 288-290 | `sendPoke` → `send_poke` | 无（console 用 `bot.raw('send_poke')`） |
| 291-293 | `setGroupBan` → `set_group_ban` | 无（mcp 直连） |
| 294-300 | `setGroupKick` → `set_group_kick` | 无（mcp 直连） |
| 301-303 | `setFriendRemark` → `set_friend_remark` | 无 |
| 304-306 | `sendLike` → `send_like` | 无（mcp 直连） |
| 307-309 | `deleteFriend` → `delete_friend` | 无（mcp 直连） |
| 310-312 | `setQqProfile` → `set_qq_profile` | 无（mcp 直连） |

> 结论：糖方法列表**不等于** LLBot 能力声明。只声明「生产用到」不意味着糖方法可以乱调；未证动作（`send_msg`/`can_send_*`）不得声明。全量方法签名见 `engine-bot.js:233-316`。

---

## 8. 修复建议（按风险排序，优先最小改动）

### R1 【P0 · 最小改动】LLBot 后端 `supportedActions` 必须完整且只含已验证动作

- 位置：LLBot 后端工厂（复用 `ExternalOneBotBackend` 的 `supportedActions` 选项，或 `BackendAdapter` 透传；`external-onebot.js:71-72` 已在传 `supportedActions` / `disabledActions`）。
- 内容：至少包含 §5.1 表中「生产在用」的全部动作（切记 `supportedActions` 是完整白名单，**不是增量**：`adapter.js:244-247` 一旦提供就不再叠加 assumeCore/assumeCommon/extraActions）。建议直接在代码里用「`LLBOT_VERIFIED_ACTIONS` 常量 + 每条注释矩阵行号」维护，和矩阵同源。
- 禁止：把 §5.2 未证动作（`fetch_ptt_text`、`fetch_custom_face_detail`、`fetch_face_entity`、`get_mini_app_ark`）和 §5.3 不支持动作（QZone 6 项、`add_custom_face`、`modify_custom_face`）写入；`send_msg` / `can_send_*` 也先不要写。
- 副作用/取舍：写入后门控对该 action 直接放行且不依赖每次探测；`recordOutcome` 中后端明确回 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY` 的负证据仍可覆盖声明（`capabilities.js:184-196`）——这是想要的安全网；若 LLBot 对某声明动作回了标准 OneBot 失败码而非 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`，会保留声明并只报请求失败（不自动降级），需在 LLBot 错误分类里正确产出该 code 或让运维看日志。
- 必须的配套测试：§9 T1/T2。

### R2 【P0 · 最小改动】LLBot 后端把「明确不支持 / 未证但绝不自动尝试」的动作放进 `disabledActions`

- 建议：`['get_qzone_msg_list','get_qzone_msg_detail','send_qzone_msg','delete_qzone_msg','like_qzone','comment_qzone','add_custom_face','modify_custom_face','get_mini_app_ark','fetch_face_entity']`（如产品上希望 `get_mini_app_ark`/`fetch_face_entity` 留作后续验证，则先不放 disabled、保持 unknown，但**禁止**在未验证前声明；QZone 与云端表情写入属明确无证据，建议直接 disabled）。
- 效果：门控返回 `unsupported`（`QQ_RUNTIME_UNSUPPORTED_CAPABILITY`，hint 明确「后端已明确不支持 / SnowLuma 专有扩展」），`allowUnknown:true` 也**不能**越权（`core.js:673` 只放行 unknown）；避免「一次 allowUnknown 成功试点后永久 observed supported」被误用。
- 注意：`disabledActions` 会进 `capabilities.js` 的 `_disabled`；`refreshCapabilities` 不会去探它（adapter 本来也不会自动探非 PROBE_SAFE）。

### R3 【P1】发送失败分类与可见性：别把能力拒绝记成通道故障

- 位置：`main.js:2091-2109` `noteSendFailure`（及 `:2507-2511`、`:2701-2707`）、`main.js:2503-2511`。
- 建议：在 `noteSendFailure` 开头识别 `error?.code === 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY' || error?.capabilityStatus` → **不计入 `snowlumaHealth`/`sendFailureStreak`/暂停唤醒**，只记录一条独立的能力错误（写 `lastSendError` 或新状态字段），并在控制台/主页状态标红 + 给出「LLBot 后端未声明 action X，请在 LLBot 适配器 supportedActions 中加入（或更新后端）」；`lastSendFailed` 仍要置位，保证调用方知道没发出去。
- 同步：`sendBurstToQQ` 的 catch 补上同等的失败记号（现在完全不调 `noteSendFailure`，行为不一致）。
- 取舍：不能因为门控失败就静默；也不能把配置错误当网络故障导致「自动唤醒暂停」的二次伤害。
- 测试：用假 engine 让 `send_private_msg` 抛 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`，断言 `sendFailureStreak` 不增长、`wakeSuspendedUntil` 不变、错误可被查询；断言 `lastSendSucceeded` 为 false。

### R4 【P1】`engine-bot` 透传显式授权 opts（恢复「按次 allowUnknown / probe」能力）

- 位置：`engine-bot.js:20-26` `timeoutOpts`。最小改动：把 `if (options.allowUnknown === true) out.allowUnknown = true; if (options.probe === true) out.probe = true;` 加上（`__probe` 可选透传或明确不接受外部传入；`probe` 仍会被 `core.js:674-678` 限制在 3 个只读动作，安全）。
- 同时修正 `engine-bot.js:7` 的注释（「失败抛 QQEngineError」实际 `request` 不抛）。
- **不要**在自动/后台路径批量加 `allowUnknown`：`allowUnknown` 成功一次会记 observed → 后续同连接都放行（`capabilities.js:170-181`, `external-onebot.js:563`）；只在「用户显式点击/显式指挥 AI 调用的单个动作」与「确认 LLBot 支持但暂未声明」的动作上用。首选仍是 R1 声明，不要用 allowUnknown 补日常链路。
- 测试：`scripts/test-qq-engine-bot.mjs` 加 opts 断言（见 §9 T4）。

### R5 【P1】把结构化错误透传到用户可见处（补齐 AGENTS §1.7）

按影响从高到低：
1. `console.js:1616-1618`（/api/test-send）、`:2982-2986`（拍一拍）、`:3552-3555`（send-voice）、`:3658-3665`（send-sticker）、`:4370-4380`（forward）、`:4939-4941`（记忆卡告警）、`:3400` 的语音回读提示：`sendJson({ok:false, code:error?.code, error:error?.message, hint:error?.hint || '…'}, status)`；不要丢 `error.code/hint`。
2. `console.js:74-82` `makeConsoleQqRpc` 的 bot fallback：抛错时带上 `err.code = res.code; err.hint = res.hint`（信封已经有）。
3. `console.js:909-922` 仪表盘：若 `error?.code === 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY'`（或 `error?.capabilityStatus`）→ 保留原始 code + hint 并把说明改为「LLBot 后端未声明某读取能力，概览无法刷新」；不要替换为 `qq.overview_failed` 单一文案；可继续 `degraded:true` 展示缓存。
4. `sticker-store.js:62-64,91-93,217-219`：抛出的 Error 附 `code = response.code`、`hint = response.hint`；`:78-81` 的 sync catch 应把失败状态存到可查询处并在控制台 `send-sticker`/同步按钮返回或显示（不只是 log）。`voice.js:507-511`、`main.js:3043-3045`、`:6627-6648`：至少把 `error.code` 写进节流日志/状态；`fetchOneBotHistory` 对门控错误也应节流 log 一次带 code。
5. `main.js:3266` `sendMessagesV2` 的包装 Error 带 `code = failed[0]?.code`、`hint = failed[0]?.hint`（现在只有 message）。
- 测试：见 §9 T7。

### R6 【P2】消除不一致的静默降级（在「可见」前提下保留降级）

- `main.js:1657-1658` `pruneStaleGroupSessions`：非 ok 时区分 `failed` 并 log（含 code），不要静默 return；或依赖 R1 声明让它正常 ok。
- `greeting.js:43-47`：好友校验失败已 log，但返回 `ok:true`；建议 `{checked:false, ok:true, degraded:true, code:error.code}` 让上层/日志可见（保持可发送不阻断）。
- `bili-card.js:150-165`、`fetchFaceMedia`、`sticker-store` 同步：保留降级行为，但把降级原因写入状态（控制台/健康快照），并在 LLBot 适配文档写明「LLBot 不支持 ark / 表情实体目录 / 云端表情库」。
- `main.js:5478-5488` 是好例子，其它包装参照它。
- 需要确认 `hint` 文案：对 LLBot + unknown，`core.js:623` 的 hint 说「显式传 { allowUnknown: true } 调用一次」；若调用方是自动流程或用户不能改代码，这个 hint 不可行动。建议 LLBot 启用后：R1+R2 让正常路径不再走到这里；对残留 unknown 的提示由控制台层包装成「LLBot 后端未声明该动作」。

### R7 【P2】参数语义「另验」项（矩阵明确标注，不能只看动作名放行）

| 动作 | 生产参数 | 矩阵注意 | 另验方式 |
|---|---|---|---|
| `set_group_ban` | `mcp-snowluma-safe.js:1540` `duration:0`（解除） | 解除另验（矩阵 52） | 在测试群/测试账号由用户显式操作验证；确认 LLBot 的 `duration:0` 与 SnowLuma 等价；不通过前在工具说明/限制里写明 |
| `set_group_kick` | `:1565` `reject_add_request` | 拒绝再加群语义另验（53） | 单独验证参数是否被 LLBot 落库 |
| `set_group_add_request` | `:1619` `type:'add'` | 申请/邀请分型另验（59） | 邀请分型未覆盖；类型映射验证 |
| `set_group_leave` | `mcp-social.js:381` `is_dismiss:false` | 不能误映射成解散（55） | 确保不会解散群（只退群） |
| `set_qq_profile` | `mcp-social.js:255` | 昵称/长签名落地另验，需回读（71） | 改后用 `get_stranger_info` 回读；注意 SnowLuma 有「空成功」历史 |
| `delete_friend` | `:346` | 拉黑选项另验（68） | block 参数行为另验 |
| `get_image` | `main.js:2977` | 返回文件/URL 形状待映射（47） | 验证 base64/url/file 形状解析到 `acceptImageBuffer` |
| `get_forward_msg` | console `:4330/:4365` | 嵌套/媒体及 ID 另验（46） | 嵌套转发/媒体 |
| `send_private_msg` | `engine-bot.js:241`（临时会话） | 临时会话另验（48） | 群临时会话路径另验（当前只用好友私聊） |
| `get_profile_like` | `mcp-social.js:300` | 列表和计数可能需合并（75） | 字段归一 |
| `get_record` / `can_send_record` | 当前无调用 | FFmpeg 就绪、响应格式待验（76/100） | 不用真语音做探针；只读能力探测之外不自动调 |

- 这些动作本身可以进 `supportedActions`（有动作级证据），但不能在文档/UI 写「全部等价支持」；必须把上表列为已知待验证项并逐项记录结论。

### R8 【P2】观测与自检

- 启动后把 `capabilitiesReport()`（或 `qqEngine.status()` 中的能力三态摘要）写入桥接状态/日志（一次性摘要：declared / probe-supported / unknown 关键动作），便于接上 LLBot 后一眼看见缺声明；控制台仪表盘/系统状态页展示 LLBot 已声明动作数与未声明但生产用到的动作。
- 日志中对 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY` 统一格式：`[capability] action=… status=… source=… code=…`。

---

## 9. 必须补的测试点（全部离线：mock / 本地 fixture，不碰真实 QQ / 网络）

现有可扩展文件：`scripts/test-qq-capabilities.mjs`、`scripts/test-qq-runtime.mjs`、`scripts/test-qq-engine-bot.mjs`、`scripts/test-qq-engine.mjs`（runner 用 `ok()/eq()/isFailure()` 或 `check()`；本次只读审计，未运行它们）。建议 LLBot 落地时加 `scripts/test-qq-llbot-*.mjs` 或并入上述文件。

### T1. LLBot 声明面（P0）
1. 以 LLBot 适配器/假后端 + `supportedActions` 构造 → `capabilityState(a).source === 'declared'`（`CAPABILITY_SOURCES.DECLARED`）对每个 §5.1 生产动作成立；`supports(a) === true`。
2. 断言 `supportedActions` 是排他白名单：给了 `supportedActions: ['send_group_msg']` 后，`get_group_list`（不存在 assumeCore）仍为 `unknown`；`assumeCore:true` 不会让白名单外的动作变 supported（`adapter.js:244-247`）。
3. 未声明的 `add_custom_face` / `modify_custom_face` / 6 个 QZone action：在 LLBot 配置下 `status === 'unknown'` 或（若进 `disabledActions`）`'unsupported'`；调用返回 `ok:false` / throw 的 `code === QQ_RUNTIME_UNSUPPORTED_CAPABILITY`，且**假后端未被调用**（计数器 == 0）。
4. 断言 `disabledActions` 的动作在 `allowUnknown:true` 下依然被拒（不能越权）；`disabled` hint 指明 disabledActions。
5. 负证据：声明动作后后端返回明确 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY` → 之后状态变 unsupported（`recordOutcome` 覆盖声明）。

### T2. 门控矩阵（P0，扩 `test-qq-capabilities.mjs`）
1. unknown 写动作无 allowUnknown → 拒绝，`code/error/hint` 非空且 hint 提到 allowUnknown / 写操作不自动探测；后端未被调。
2. unknown 写动作 `allowUnknown:true` → 成功一次后 `capabilityState(a)` 变 supported（source observed）；失败（非明确不支持）后仍 unknown；再次调用无需 allowUnknown（若这是预期，可加注释测试钉住语义）。
3. `probe:true` 对写动作 → `INVALID_ARGUMENT` 且 hint 列出 3 个只读探针；对 `get_login_info` 等允许。
4. `unsupported` / `disabled` 下 `allowUnknown:true` 仍拒绝。
5. 探针后 only `get_login_info/get_status/get_version_info` 是 supported（如果后端没有声明它们，仅靠 probe 记账）；其它只读动作 `get_group_list` 未被自动探测（断言启动期间后端收到的 action 列表只含 PROBE_SAFE + 声明相关，无写动作）。
6. `invalidate`（断线/版本变化）后声明动作仍 supported、observed 证据清空；重连 `_reprobeReadOnly` 只探 3 个只读。
7. 如果 LLBot 后端不复用 `ExternalOneBotBackend`：加「LLBot request 成功/失败都调用 `_recordCapabilityOutcome`」的单元断言。

### T3. 主链路调用点（P0/P1，fake QQEngine + spy）
1. 构造 LLBot-like `supportedActions`（§5.1 生产在用的集合）+ 假 engine 记录 `(action, params, opts)`：分别走 `sendToQQ`（`bot.sendGroupMessage/sendPrivateMessage`）→ 断言最终 `core.request` 收到 `send_group_msg/send_private_msg`、params 正确、**opts 里没有 allowUnknown 但也不被门控拒绝**（因为已声明）。
2. 未声明时：`sendToQQ` → 断言 `lastSendSucceeded(key)===false`、日志出现门控 message、**`sendFailureStreak` 不增加且 `wakeSuspendedUntil` 不变**（R3 修后）；`onebotSend` → 抛出的 error 有 `code === 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY'` 与 `hint`；`sendMessagesV2` → 包装后的 error 也保留 code/hint（R5.5）。
3. `sendBurstToQQ` 失败与 `sendToQQ` 行为一致（都记失败、都不当通道故障）。
4. 声明 `get_group_list` 后：`pruneStaleGroupSessions` 正常调用一次且不再静默；未声明时至少 log 带 code（R6）。
5. `fetchOneBotHistory` 在 LLBot 门控拒绝时 `return null` 但要区分「能力未确认」与「后端确实不支持」的日志/状态（R5/R6）；断言不会写 `historyApiUnsupported`。
6. `sendGroupWithAt` → `send_group_msg`；门控失败时 error.code/hint 保留。
7. `probeOneBotSendable` → `get_status` 被声明/探针 supported 时按 online/good 判断；`greeting.greetingFriendCheck` 在 `get_friend_list` 被拦时返回检查失败标记但可发送（不阻断）。

### T4. `engine-bot` 适配器（P1，扩 `test-qq-engine-bot.mjs`）
1. spy `engine.request` 记录 opts：`bot.request('x', {}, {allowUnknown:true, probe:true, timeoutMs:1234, signal})` → engine 收到的 opts 含 `allowUnknown:true`、`probe:true`、`timeoutMs:1234`、`signal`（当前会失败 → 修后通过）。
2. `bot.raw('x',{}, {allowUnknown:true})` / `bot.call(...)` 同样透传。
3. `bot.request` 失败信封保留 `code`、`hint`（已有：`test-qq-engine-bot.mjs:87-100`）；`bot.raw`/`bot.call` reject 的 error 保留 `code/hint`（补断言）。
4. 糖方法 action 名/参数回归：`sendGroupMessage`→`send_group_msg`（已有）、`sendPrivateMessage`→`send_private_msg`、`getGroupInfo`→`get_group_info`、`getGroupMemberList`/`getGroupMemberInfo`、`getImage`→`get_image`、`fetchFaceEntity`→`fetch_face_entity`（含 `refresh` 参数）等；断言从未声明动作不会「变名」绕过门控。

### T5. 控制台 / 工具对外契约（P1/P2）
1. `/api/test-send` 门控失败 → HTTP 非 2xx（或 `ok:false`）且响应 JSON 有 `code`、`error`、`hint`（均非空）；拍一拍 `/api/socialV2/send-poke`、发语音 `/api/socialV2/send-voice`、发贴纸 `/api/socialV2/send-sticker`、记忆卡告警同样。
2. `makeConsoleQqRpc` 的 bot fallback：bot 返回 `failed` 信封含 code/hint → 抛出的 error 保留；`/api/dashboard/qq` 门控失败 → `degraded:true` 且 `error.code === 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY'`（或保留的 code），不再一律 `qq.overview_failed`。
3. `mcp-social` QZone 工具在 LLBot（disabledActions）下 → 返回 `isError:true` 文本含 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY` 与 hint「不支持 / SnowLuma 专有扩展」；即使传 `allowUnknown` 也不能调到后端。
4. `mcp-snowluma-safe` `onebot()` 对失败的错误包装仍保留 `错误码：…` 与 `下一步：…`（现有逻辑，加回归测试防丢）。

### T6. 降级 / 静默路径（P2）
1. `sticker-store.syncStickerLibrary` 遇到门控失败：现有 `return null`；断言抛出/记录的 Error 带 code/hint（修后），控制台同步按钮显示错误，而不是 only log。
2. `collectStickerV2`：`add_custom_face` 门控拒绝 → 返回错误带 code/hint（不丢）；`modify_custom_face` 备注失败有可见状态；`fetch_custom_face_detail` 旧缓存回退时标 `fromCache:true` + 错误原因。
3. `fetchFaceMedia` 门控拒绝 → 返回 fallback 文本且在日志/状态里出现 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`；`bili-card` miniapp 门控拒绝 → 仍发纯文本、返回 false、日志带 code；`voice` 回读 `fetch_ptt_text` 门控拒绝 → 发送 ok、`readback` 无值、`verified` 仍由 `get_msg` 决定。
4. `greeting` 的 friend check / `probeOneBotSendable` 的 catch 在门控拒绝时不会把结果伪装成「在线正常」。

### T7. 参数语义验证（不属于离线单测；列为 LLBot 接入验收清单，必须由用户显式操作 / 测试群）
- `set_group_ban(duration=0)` 解除；`set_group_kick(reject_add_request)`；`set_group_add_request(type='add')`；`set_group_leave(is_dismiss:false)`；`set_qq_profile` 改后回读；`get_image` 返回形状；`get_forward_msg` 嵌套/媒体；`get_profile_like` 字段合并；`send_private_msg` 临时会话；`get_record` / `can_send_record` 只需就绪自检（**严禁**用发送真实语音做探针，矩阵 :100）。
- 每项结果记录：action、LLBot 版本、期望/实际、成功/失败/降级；未通过前不写进 `supportedActions` / 文档「已支持」。

### T8. 回归（P0）
- `legacy-snowluma` 路径完全不经 T1 门控（`engine.js:545` 仍直达 legacyRequest），例如 `send_group_msg` 在 legacy 下照常调用后端；`qq.backend='llbot'` 必须走门控（不是 legacy）。
- 现有 `scripts/test-qq-capabilities.mjs` / `test-qq-engine-bot.mjs` / `test-qq-runtime.mjs` / `test-qq-engine.mjs` 全部通过；若改 `timeoutOpts` 或失败信封结构，不漏断言。

---

## 10. 附：其它入口（不在本次调用面，但接入时要对齐）

- `src/qq-runtime/server.js:410` 的 `runtime.request(action, params, opts)`：本机 OneBot-compatible server 透传请求。若 LLBot 接入后有人经它调用，opts 里的 `allowUnknown` 是否透传需确认（它把请求体的 opts 直接转）。非生产主链路（本次未展开）。
- `src/qq-runtime/core.js:378-403` `_probeIdentity` 在 `start()` 前/中调用；LLBot 后端需保证 `start()` 会触发并记录这 3 个探针；`get_version_info` 失败被 catch 只影响能力三态，不阻止 start。
- `qq.backend='llbot'` 的后端路由需在 `engine.js:543-547` 增加分支（当前会 `INVALID_ARGUMENT 不支持的 qq.backend`）；并确保 `main.js:196-199` 的非 legacy 分支自动走 engine-bot 适配器（已有），``:456` `createQQEngine` 从 `cfg.qq.backend` 读到 llbot。

---

**报告完** — 本报告为只读审计，未修改任何代码或配置；所有建议均需由实现方在 LLBot 适配层 + 调用层落地，并补 §9 测试。
