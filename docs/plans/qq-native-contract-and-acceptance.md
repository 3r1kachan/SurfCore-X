# SurfCore-X 零前置 Native QQ 后端：内部契约与全量功能验收矩阵

> 状态：设计基线 / 2026-12-20  
> 适用范围：`src/qq-runtime/**`、`src/runtime/main.js` 的 QQ 调用面、`plugins/SurfCore-X/lib/*qq*`、SnowLuma MCP / `qq-extra` / 桥接控制台 / 语音 / 贴图，以及 WebUI 的 QQ 设置与诊断。  
> 本文只定义契约和验收清单，不修改生产代码，不执行真实 QQ 操作。文中“现状”均来自当前仓库源码；矩阵里的测试 ID 是**待实现的门禁名**，不代表已经通过。  
> 本轮已读：`src/qq-runtime/{adapter,core,engine,engine-bot,external-onebot,index,llbot}.js`、`src/runtime/{main,helpers}.js`、`plugins/SurfCore-X/lib/{qq-backend-api,snowluma-api}.js`、`desktop/renderer/qq-bridge/{backend-model,backend-controls}.js`、`src/mcp-snowluma-safe.js`、`plugins/SurfCore-X/modules/builtin/qq-extra/**`，以及 `docs/reviews/{snowluma-feature-parity,qq-runtime-action-matrix,oss-qq-engine-parity-matrix,qq-backend-contract}.md`。

## 0. 先给结论

1. **Native 应是一个真正的后端实现，不是一个切流开关。** 它实现统一 `QQEngine` 门面下的后端适配器，直接拥有账号会话、二维码登录、协议事件和媒体下载；不得以 SnowLuma、LuckyLillia、`@snowluma/sdk` 的运行或安装作为前置。LLBot 可以继续作为可选的 OneBot v11 后端保留，但只能声明它已证明的动作。
2. **能力按 (accountId, backendId, buildId) 探测并随结果过期。** “后端实现了 action 名字”不等于“这个账号此刻有权限干这件事”。尤其管理员动作、QZone、群文件、小程序和 OCR 不能靠名字推断。
3. **写操作只承认三种终态：confirmed、failed-before-effect、unknown。** 超时的发消息/删好友/踢人不能自动重试，也不能假装失败后用户没收到。必须返回 `ok:false, code:"QQ_RUNTIME_RESULT_UNKNOWN", sideEffect:{known:false,...}, hint`。
4. **失败必须走到用户眼前。** 所有边界返回 `ok:false` 时都带 `code/error/hint`；UI 弹窗/toast 至少其一展示，不能只记日志或 `console.log`。HTTP 接口也不能用 200 包住业务失败而让前端当成成功。
5. **当前默认仍是旧路。** 新机器未装 SnowLuma 时，默认路径不满足“只装 SurfCore”；`qq.enabled` 目前没有生产读者；`core.health()` 会把只返回 `{ok:true}` 的后端当成健康。这些问题必须先于任何“Native 已上线”的对外文案解决。

---

## 1. 统一 QQEngine 门面契约

### 1.1 边界、术语与依赖方向

```text
WebUI / MCP / qq-extra / 主动消息 / 桥接控制台 / 语音 / 贴图
                    │ 只认 QQEngine 门面
                    ▼
        src/qq-runtime/engine.js（兼容门面）
                    │
                    ▼
        src/qq-runtime/core.js（唯一状态机与策略）
          ├── native 后端（新增）：协议、二维码、媒体、事件映射
          ├── llbot / external-onebot：OneBot v11 适配
          └── legacy-snowluma：仅迁移期兼容，非新装路径
```

- **唯一事实源**：一个进程内由 `main.js` 创建的唯一 `qqEngine` 持有账号连接与状态。MCP、`qq-extra`、桥接、贴图、语音不得各自 new engine 或直连 WebSocket；按调用上下文注入同一个门面。
- **协议与产品分层**：OneBot action 在门面之下；`qq_wait_for_messages`、未读水位、浅表记忆、贴图收藏、鱼群保护、未读合并等是**桥接本地状态**，不伪装成 QQ 协议能力。`snowluma-api.js` 的 `/status`、`/send` 等是桥接 HTTP 接口，不是原生命令集；其实现可以替换为调门面，但接口字段要保持兼容。
- **账户身份**：所有资源用 `accountId`（稳定本地 ID，不以 UIN 当唯一主键；UIN 可重登、可换号）隔离。`selfId` 只表示当前登录 UIN。没有显式 accountId 时仅允许单账号默认或 `defaultAccountId`；多账号未指定必须报 `ACCOUNT_REQUIRED`，不能随机挑最近登录的号。`groupId/userId/messageId` 是外部 ID，不代替 accountId。
- **数据目录**：`<stateDir>/qq/accounts/<accountId>/{session,media,cache,logs}`。媒体缓存文件名不含凭据；下载路径做 realpath 包含检查，禁止 `..`、符号链接逃逸和任意 URL Scheme。备份、诊断、日志均按 accountId 分桶。
- **时间/版本**：时间统一 ISO 8601 UTC 字符串（日志可另带单调时钟毫秒），`timeoutMs` 用整数毫秒。门面带 `contractVersion:"1"`；后端带 `backendId/backendVersion/buildId/protocol`，每次 `capabilities()` 与诊断都回传，不能只报“支持”。

### 1.2 对外方法

门面为异步接口，所有业务错误用 Result 返回，**不把异常当控制流泄露给 UI**；编程错误（参数类型不符）仍转成 `QQ_RUNTIME_INVALID_PARAMS` Result。内部兼容层可保留抛异常的 `request()`，但新调用方一律走 `invoke()`。

```js
engine.start({ accountId?, timeoutMs? })             // Promise<Result<AccountRuntime>>
engine.stop({ accountId?, reason?, timeoutMs? })       // Promise<Result<AccountRuntime>>
engine.status({ accountId? }?)                        // 同步快照；省略参数在单账号时可返回聚合
engine.health({ accountId?, deep? }?)                  // Promise<Result<HealthReport>>
engine.capabilities({ accountId?, refresh? }?)         // Promise<Result<CapabilitySnapshot>>
engine.invoke(action, params = {}, opts = {})          // Promise<Result<ActionResult>>
engine.login.start/refresh/cancel/logout({ accountId? })
engine.accounts.list/add/remove/setDefault(...)        // 仅配置管理；删除前需确认并轮换凭据
engine.on('event', handler) / off(...)                 // 事件推送；不与动作返回混用
engine.diagnostics.collect({ accountId?, includeLogs? })
```

- 兼容旧的 `createQQEngine()`、`start/stop/request/on/off/once/status/loginInfo`。旧 `request()` 必须经同一 core 策略，不允许 legacy 分支绕过；返回旧调用者习惯的 `data`，同时新增 `invoke()` 的完整 Result。不得在迁移期留下第二套发送/重连逻辑。
- `status()` 不发起网络请求、不抛异常、不返回密钥。读取的是内存中带时间戳的只读快照。`health(deep:true)` 才做主动探测；`deep` 不改变连接状态，只产出证据。
- `start()` 幂等（已运行时 `alreadyStarted:true`），同一账号的 start/stop 串行化并按调用顺序生效；并发 start 只产生一次连接。`stop()` 幂等。进程退出时先停生产定时器，再 stop 账号，最后落盘本地状态（不保证 flush 远端）。

### 1.3 账号生命周期与二维码状态机

生命周期与登录态必须是**两个正交维度**，否则“进程在跑但未登录”“二维码过期”会被显示成健康。

| 维度 | 取值 | 含义 |
|---|---|---|
| `lifecycle` | `stopped / starting / running / stopping / faulted` | 本地账号运行时是否已创建并承载任务 |
| `loginState` | `idle / qr-ready / scanned / confirmed / expired / failed / logged-in / logged-out` | 登录流程阶段；`logged-in` 是进入聊天后的稳定态 |
| `transport` | `offline / connecting / connected / reconnecting / stalled` | 与协议端的连接；`connected` 不等于 `logged-in`，也不等于能收发 |

`qr-ready`、`expired` 等沿用任务约定；`scanned` 之后必须等待 `confirmed`，不得提前置为 `logged-in`。状态转换：

```text
idle --login.start--> starting --拿到二维码--> qr-ready
qr-ready --refresh/轮换--> qr-ready（新 qrId、过期时间重算）
qr-ready --用户扫码--> scanned --确认--> confirmed --会话建立+身份校验--> logged-in
qr-ready|scanned --过期--> expired --refresh--> qr-ready
任意等待态 --取消/停止/网络失败--> failed（带 code/hint）或 stopped（用户取消）
logged-in --被踢/注销/连接不可恢复--> logged-out / faulted（保留原因）
```

- 每次二维码返回 `qrId`（非凭据，可放日志/UI）、`imageDataUrl`（只在内存/UI 展示，不写日志）、`expiresAt`、`attempt`。同一个 `qrId` 状态轮询幂等；过期后旧 `qrId` 返回 `QR_EXPIRED`，不能静默换成另一个码。
- `status()` 每次返回一致快照；事件 `x.surfcore.login_state` 带 `from/to/qrId/reason/at/accountId`。UI 的“刷新”是显式 `login.refresh()`；不能每 2 秒自动起新登录，防止触发风控。轮询上限由配置控制，状态查询只是读快照或受控短请求。
- 确认后先做 `get_login_info/身份自检`，再置 `logged-in`。拿到旧账号缓存而新 UIN 不同时，拒绝覆盖账号映射并报 `ACCOUNT_MISMATCH`，要求用户确认账号切换，不能把 A 的消息记到 B 名下。
- `stop()` 在任意状态都要能取消挂起的二维码等待、关闭连接并清理定时器；超时后返回 `STOP_TIMEOUT`，但后台仍保持 `stopping`，不谎报 stopped。

### 1.4 `health`：健康不是一个布尔值

`health` 返回 `ok:true` 仅表示“探针完成且数据可用”，不代表账号健康。**真正健康必须同时满足**：生命周期 running、transport connected 且未 stalled、loginState logged-in、身份探测与 selfId 一致、最近一段窗口内有协议证据（心跳或主动探测成功）、后端自报 `healthy:true`。`ok:false` 由不健康的原因决定；`ok:true, healthy:false` 可用于“探针成功但业务不可用”，不接受把它显示为绿点。

```js
HealthReport = {
  ok, healthy, accountId, backend, at,
  lifecycle, loginState, transport,
  connected, loggedIn, selfId, nickname,
  receiveHealthy, heartbeatStalled,
  lastHeartbeatAt, lastEventAt, lastProbeAt, lastProbeOk,
  evidence: [{ source, at, ok, detail }],  // 脱敏、可判读；不带 token
  code?, error?, hint?
}
```

- `get_status().good`、心跳 `status.good`、`online` 分字段保留，不互相覆盖；`connected` 只由连接/身份证据更新，不能因为心跳 `online:true` 就推断页面可收发。`receiveHealthy:false` 或心跳停滞应使 `healthy:false`，降级为“可发但收不到”的告警。
- 未知一律 `null/unknown`，不是 `true`。未启动为 `NOT_STARTED`；从未探过为 `unknown`；探针超时为 `TIMEOUT`。`core.health()` 的缺省分支必须改成 `healthy:false` / `HEALTH_UNKNOWN`，不能以 `{ok:true}` 默认健康（见 GAP-05）。
- 所有健康证据带时间；超过 TTL（建议心跳 2 个周期，默认 90s；探针 30s）后旧证据标 stale 并降级，不得永久沿用登录成功时的绿点。UI 至少显示“在线可收发 / 仅连接未登录 / 能发不能收（可疑） / 断线重连 / 已停止 / 未知”六种语义。
- 所有动作的时间线上记录 `lastActionAt/lastSuccessAt/lastError{code,error,hint,at}`；诊断导出脱敏后的最近错误和证据，不只给一个状态字符串。

### 1.5 `capabilities`：真实探测、版本绑定、部分支持

```js
CapabilitySnapshot = {
  ok, accountId, backendId, backendVersion, buildId, protocol, probedAt, expiresAt,
  actions: {
    [action]: {
      support: "yes" | "partial" | "no" | "unknown",
      source: "advertised" | "probe" | "observed" | "config",
      requires: ["login:logged-in", "role:admin", "license?"],
      evidence?: { probe, at, resultVersion },
      limits?: { maxBytes?, maxDurationSec?, ratePerMinute? },
      reason?, hint?
    }
  },
  warnings: []
}
```

- **三层门禁**：适配器静态实现表 → 运行时探测/版本匹配 → 账号权限与参数校验。只有第一层为 yes 不构成可用；第二层失败返回 `UNSUPPORTED_CAPABILITY`，第三层失败返回 `PERMISSION_DENIED`/`ROLE_REQUIRED`/`PARAM_UNSUPPORTED`，不能混成一个“不支持”。
- **版本绑定**：探测结果必须键到账号 + 后端 build + 协议版本；升级/重连/切号后标 stale 并重探。静态声明的动作在启动后校验版本；若版本低于最低支持版本，整包降级为 unknown/no，并给“升级到 ≥ X”或“换链路”的 hint。不得把“某旧版存在这个 action 名”当作当前账号的能力。
- **真实探测**：只允许无副作用探针（取自身资料、取会话信息、读取能力目录的版本查询等）或明确标注的只读查询。写动作默认以“静态实现 + 最近一次成功证据”呈现，不能为了填表发测试消息、改名片、点赞或踢人。每个 `yes` 需有可实现且经过契约测试的路径；`partial` 必须写清参数/结果限制。对依赖 QQ 客户端/版本/灰度的小程序 ark、PTT 转写、OCR，默认 `unknown` 或 `partial`，不可无条件承诺。
- **真源唯一**：能力表由后端导出 + core 汇总，engine、MCP、UI 不得各维护一份互相矛盾的列表。`LLBOT_SUPPORTED_ACTIONS` 是 LLBot 的显式上限；core 不能拒绝后端已经声明且已实现的动作（当前 engine-bot 用 `can_send_image`、`can_send_record`、`delete_msg`、`set_friend_remark`，其中若干不在 core 能力表中，见 GAP-03）。反过来，声明了但后端没实现的也必须报 `UNSUPPORTED_CAPABILITY`，不能空成功。
- 返回的快照是不可变拷贝；`refresh:true` 才触发重探并产生新 `probedAt`。UI 展示“上次探测时间/根据哪条证据”，诊断带同一 id，便于比较。

### 1.6 `request(action, params, opts)` / `invoke` 的结果契约

**成功**

```js
{
  ok: true, action, accountId, backend, requestId,
  data, warnings: [], at,
  sideEffect: { attempted: true, known: true, committed: true },
  meta: { durationMs, via, backendVersion }
}
```

**失败**

```js
{
  ok: false, action, accountId, backend, requestId, at,
  code, error, hint, retryable: false,
  sideEffect: { attempted, known, committed: true|false|null },
  cause?: "permission"|"validation"|"network"|"upstream"|"timeout"|"unknown",
  details?: { /* 已脱敏、可序列化；不把 token/Cookie/QR 原图放进来 */ }
}
```

- `error` 人读：说清在什么 action、哪个账号/对象失败；`hint` 必须是可执行的下一步（“在 QQ 客户端扫新码（设置 → 账号 → 重新登录）”“用管理员账号在目标群执行，或换群主”“到 WebUI 的 QQ 诊断页重试探测”），不能只写“请重试”。敏感值不得进 message/details。
- `data` 按动作定义：消息类建议 `{messageId, time, echo?}`；列表类 `{items, nextCursor?}`；状态类为可序列化快照。不得把整个 OneBot 包、原始 WS 帧、内部 Error 对象直接外泄。对于兼容层，旧 `request()` 继续返回 `data`，但必须保留 `code/error/hint` 给包装器，不能在旧分支 throw 一个 UI 无法分类的字符串。
- `params` 先按 action 的 JSON Schema 校验并做类型规范化（QQ 号为安全整数，字符串化仅兼容层；messageId 可负，不得 `Number` 丢精度），未知参数拒绝而不是悄悄忽略。消息段数组须逐段限长/限数量/校验类型；`at all` 默认拒绝，只有显式策略与权限才允许。
- 空值/默认值不产生歧义：`timeoutMs` 取 `opts.timeoutMs → 动作上限 → qq.timeoutMs → 20000`；服务端限流时尊重 `retryAfterMs`，让 `hint` 说还要等多久。
- `opts` 可带 `timeoutMs`、`dryRun`、`confirmToken`、`idempotencyKey`（仅对服务端真正支持的幂等操作有效）、`traceId`。`dryRun` 只做权限/参数/配额预检，返回 `wouldDo`，不承诺远端一定接受。

**错误码空间（统一前缀 `QQ_RUNTIME_`，线上值用完整字符串）**

| 类别 | 码（去掉统一前缀） | 触发与 retryable |
|---|---|---|
| 配置/初始化 | `CONFIG_INVALID`, `ACCOUNT_REQUIRED`, `ACCOUNT_NOT_FOUND`, `ACCOUNT_MISMATCH`, `BACKEND_NOT_FOUND`, `BACKEND_UNAVAILABLE`, `NOT_STARTED`, `ALREADY_RUNNING` | 固定配置/依赖；`BACKEND_UNAVAILABLE` 可重试一次健康检查，其余通常否 |
| 登录/会话 | `LOGIN_REQUIRED`, `QR_EXPIRED`, `QR_CANCELLED`, `LOGIN_FAILED`, `AUTH_FAILED`, `SESSION_EXPIRED`, `VERIFICATION_REQUIRED`, `OFFLINE` | 重新登录/新二维码；`SESSION_EXPIRED` 重连后可能恢复 |
| 能力/权限 | `UNSUPPORTED_CAPABILITY`, `UNSUPPORTED_PROTOCOL`, `UNSUPPORTED_PARAM`, `PERMISSION_DENIED`, `ROLE_REQUIRED`, `NOT_FRIEND`, `NOT_IN_GROUP`, `ACCOUNT_MUTED`, `GROUP_MUTED`, `TARGET_NOT_FOUND` | 换动作/账号/群，通常不要盲目重试 |
| 参数/内容 | `INVALID_PARAMS`, `INVALID_TARGET`, `EMPTY_MESSAGE`, `MESSAGE_TOO_LONG`, `MEDIA_TOO_LARGE`, `MEDIA_UNSUPPORTED`, `CONTENT_BLOCKED` | 修正参数；内容安全拦截不可重试 |
| 传输/上游 | `BACKEND_DISCONNECTED`, `TIMEOUT`, `RATE_LIMITED`, `UPSTREAM_ERROR`, `INVALID_RESPONSE`, `CANCELLED` | 只读请求可在退避后重试；写请求必须看 sideEffect |
| 结果不确定 | `RESULT_UNKNOWN`, `COMMIT_TIMEOUT` | `retryable:false` 除非动作有幂等键且服务端支持；先查询/让用户核对 |
| 策略 | `CONFIRM_REQUIRED`, `CONFIRM_INVALID`, `POLICY_BLOCKED` | 重新确认或换合法操作 |

保留现有 `QQ_RUNTIME_*` 值并做一层旧码别名迁移，不在本次契约里静默改掉调用者依赖的字符串；新代码使用上表。未知异常统一落到 `UPSTREAM_ERROR`（若无法判断是否生效则 `RESULT_UNKNOWN`），并带原始 requestId 供诊断；不要把异常栈当 error 文本。

### 1.7 事件契约（OneBot v11 标准 + SnowLuma 兼容扩展）

统一事件信封：

```js
{
  eventId, accountId, type,                // type 如 "message.private"、"notice.group_increase"
  at, seq, source: "native"|"llbot"|"external"|"legacy"|"bridge",
  adapterVersion, raw?: { /* 默认不落盘，debug 才按脱敏开关保留 */ },
  payload: { /* 标准化字段 */ }
}
```

- **标准面**：入站 `message`（`message_type` private/group，`sub_type` friend/group/other、`message_id`、`user_id`、`group_id?`、`time`、`sender`、`message` 段数组、`raw_message`?、`font`?）；`message_sent`（自身发出的消息，能与入站区分）；`notice`（`friend_add`、`group_increase/decrease`、`group_admin`、`group_recall`、`friend_recall`、`group_upload`、`group_card`、群禁言/解除等，以及 `notify.poke`、`notify.honor` 等）；`request`（`friend`、`group` 的 `add/invite`，`flag/comment`）；`meta_event`（`lifecycle`、`heartbeat` 含 `status.online/good`、`interval`）。字段以 OneBot v11 标准为准，不把 SnowLuma 专有字段塞回标准 payload。
- **兼容面**：若现有 SnowLuma 调用方依赖事件名/字段，由 core 的 compat adapter 生成 `snowluma.*` 或保留旧顶层别名，并在文档写明一一映射；不得让原生适配器直接 `emit` 一堆彼此不兼容的旧名字。至少覆盖：连接/二维码/登录结果、私聊与群消息、自身消息、撤回/禁言/入群/加好友、戳一戳与请求；SnowLuma 桌面桥接另有本地桥接事件，不冒充 QQ 标准事件。
- **序号与乱序**：每账号 `seq` 单调递增（重连不归零，运行期内存计数+诊断中记录起点；持久化由 inbox 的 messageId 幂等兜底）。不承诺跨重启不重放；每个事件带 `eventId`，重复投递由消费方以 `(accountId, eventId)` 去重。对乱序到达不假设“后到就是更新”，以时间戳+seq 记录，发出 `-32002 消息被去重` 的情况保留为诊断，不算新消息。
- **同步/异步**：事件只用于通知与入站处理；动作的返回值只走 Result。事件 handler 抛错被 core 捕获并计数，不能让一个 UI 监听器把协议连接打崩；慢 handler 不得阻塞心跳处理。队列溢出丢事件必须输出 `EVENT_BACKLOG_OVERFLOW` 诊断事件与用户可见降级，不可静默丢消息。
- **撤回/编辑/合并转发**：撤回事件仅表示远端撤回，不代表本地索引已删；删除本地索引是另一步。合并转发解析失败保持原 forward id 和 `partial:true`，不丢来源。
- **标准覆盖检查**：OneBot v11 的 message/notice/request/meta_event 四大类都要有 fixture；原生暂时没有的事件标 `unknown` 并保留原文证据，不能凭空造 `good:true`。

### 1.8 权限、敏感动作确认与限流

| 级别 | 例子 | 默认策略 |
|---|---|---|
| R0 只读/本地 | list、get、status、搜索、读本地缓存 | 已登录+能力允许即可；记录审计 |
| R1 低风险写 | 改备注、点赞、发普通文本、设置临时状态 | 用户配置可豁免二次确认；仍要可撤销/可接受副作用 |
| R2 有社会影响/难撤销 | 发媒体/群通知、评论、发说说、加好友、改群名片、撤回、禁言 | **显式确认**（UI 预览或配置里的明确授权）；确认带作用域、目标、过期时间、nonce |
| R3 破坏性/治理权 | 踢人、退群、删说说、删好友、删消息、全员禁言、解除管理员、改他人身份 | **每次显式确认**；不允许配置一键永远豁免。确认里写明目标账号/群/内容与不可撤销 |

- “管理员能调用”是能力/权限判断，“现在要不要扣下去”是确认判断，两者独立。确认必须在执行前、对解析后的最终参数展示（含 @ 谁、发到哪个群、图片数量/大小）；`dryRun` 不可冒充确认。
- MCP 外部调用者（如 `mcp__social__qzone_delete`、`mcp__snowluma__qq_kick_member`）同样经过门面策略；审批 token 绑定参数摘要，换参数/换账号失效，一次性使用，过期返回 `CONFIRM_INVALID` 且 hint 指向重新预览。不得只有 WebUI 弹窗而 MCP 直通。
- 分级不能靠调用者自报；门面策略表按 action 定义并接受用户显式 allowlist（仍不得降低 R3）。执行结果、被拒原因、确认人/时间写审计（脱敏）。发生风控/验证码时不要循环重试，改为 `VERIFICATION_REQUIRED` 并给出在官方客户端完成验证的建议，不绕过验证码。
- 频率限制按账号+动作+目标聚合（防刷同一人/群），超限 `RATE_LIMITED`，`details.retryAfterMs` 和 hint 都要有；重试带抖动和上限，取消/停止立刻终止等待。

### 1.9 超时、重试、未知结果策略

每次写操作内部状态：`prepared → submitted → acknowledged → committed`。只有“远端明确成功”才 committed；超时/连接中断发生在 submitted 之后即 unknown。

| 情况 | 只读 | 写（发消息/点赞/发说说/管理） |
|---|---|---|
| 未提交前失败/参数不合法 | 适合时重试/退避 | 明确 failed，可重试（修正后） |
| 提交后超时/连接中断/无明确响应 | 可在预算内重试并标重复请求 | **不自动重试**；`RESULT_UNKNOWN`，`sideEffect.known=false`，提示“可能已发/已改，请先在 QQ 客户端核对再决定是否重试” |
| 明确 4xx/权限/风控 | 不重试；更新能力证据 | 不重试；返回对应错误，保留已确认的远端错误 |
| 明确成功但响应解析失败 | `INVALID_RESPONSE` 并重新读取；不伪造成功 | 若上游明确 ack 过，按 committed 记录并告警响应不完整；否则 unknown |

- 重试次数/退避（建议 1 次只读、写 0 次，冷却上限 5s）只是默认值，必须可由策略配置且不能把写重试打开成默认。有 `idempotencyKey` 且已实现去重的操作才可安全重发；普通发消息没有幂等保证。
- `timeoutMs=0` 不合法；超时计时从真正提交前开始，取消信号立刻返回 `CANCELLED`；已经提交后再取消只能返回 unknown 状态，不谎称“已取消”。
- 需要回查的动作（发消息带 echo/返回 messageId）可记录 `receipt`；没有可靠回查的写动作不声称能核对，只给用户下一步。unknown 的审计要持久化到重启后仍可见。
- 消息入库顺序：先记 `outbox pending`，收到明确 result 再写最终状态；unknown 单独状态，UI 区分“失败”和“可能已发”。不要把 unknown 的消息当普通未发送自动重发。

### 1.10 配置 schema 与兼容

建议在 helpers 现有 `qq` 段上做**纯增量**，使用校验器生成安全默认值：

```jsonc
{
  "qq": {
    "enabled": true,                   // 必须是真开关：native 启用且无账号/无登录时报告原因
    "backend": "native",               // native | llbot | legacy-snowluma | external-onebot
    "defaultAccountId": "primary",
    "timeoutMs": 20000,
    "retry": { "read": 1, "write": 0, "maxBackoffMs": 5000 },
    "policy": { "requireConfirm": ["R2", "R3"], "allowAtAll": false },
    "media": { "dir": "media", "maxDownloadBytes": 104857600 },
    "accounts": [
      {
        "id": "primary", "label": "主号", "enabled": true,
        "selfIdHint": "123456789",
        "credentialRef": "cred:qq/primary",   // 只存引用，不把密钥写这
        "network": { "proxy": "system", "requestTimeoutMs": 20000 }
      }
    ]
  }
}
```

- `enabled:false` 必须真的阻止启动并返回 `BACKEND_DISABLED`（或启动时保持 stopped，hint 指向“设置 → QQ → 启用”）；启用但缺账号/未登录是另一种可见状态。保留旧配置能读：无 `accounts` 时把旧 `qq.selfId` 等迁移为单账号；不认识的字段保留但不静默执行。不能同时用两套配置真源。
- `backend` 默认值在 Phase 0 保持兼容并可回退，新机器安装默认必须选 `native`（按“新用户无旧配置”判定）；升级用户的旧值不偷偷改。`legacy-snowluma` 不再作为任何默认路径；插件检测到 SDK 未装时，错误必须说明缺少的是哪个**可选**后端、当前可选后端和下一步，而不是启动崩溃。
- 配置校验返回字段级错误（`path/code/message/hint`），非法值不写盘、不部分生效。保存后热生效范围：UI/策略/超时即时；backend/账号凭据变动需重启账号并显示 `restartRequired`；更新的程序文件仍须重启 DSH。返回 `{ok, applied, restartRequired, errors}`，不可只 toast 成功。
- 代理/证书/环境变量只存非敏感配置，秘密放凭据仓。导出配置（发给别人排障）默认删除 `credentialRef` 指向的秘密与桥接外部凭据；现有 `snowluma`/`llbot` 凭据也照此规则，不能只在原生分支记得脱敏。

### 1.11 加密凭据存储

- 存储：Windows 默认用 DPAPI（`CurrentUser` 作用域）或同等 OS 保护的凭据库；Linux/macOS 用系统 Keyring，不可用时才允许用户口令派生（scrypt/Argon2）+ 本机加盐，禁止自创可逆混淆或硬编码密钥。只写密文到 `state/qq/credentials.<机制>.json`，文件 ACL 限当前用户；配置只留 `credentialRef`。
- 每个账号记录 `{version, mechanism, ciphertext, createdAt, updatedAt, keyId}`；不写明文 token、Cookie、密码、二维码原图、语音缓存内容到日志/诊断/备份。日志统一 redactor，至少覆盖 `token/cookie/password/authorization/qr/code` 以及当前已知秘密值；测试用假 token 验证不出现在字符串化结果里。
- 解锁失败返回 `CREDENTIAL_UNAVAILABLE`（待加码表），hint 为“重新登录该账号，或确认当前 Windows 用户未变”；不静默退回明文读写。凭据轮换后旧密文保留一代用于回滚并标不活动；退出/删除账号时先吊销/清内存，再删除密文（删除前按规则确认）。
- 备份默认**不含**凭据/会话；若用户明确要求可携带的恢复包，须单独加密（用户口令）并显示“包含登录能力”的风险确认。更新程序不得覆盖凭据、账号映射和会话目录。
- `applyHealedTokens` 一类会把内存 token 回写 config 的修复逻辑只适用于 legacy 路径；Native 下必须禁用，不能把明文凭据从旧路径带回来（见 GAP-10）。

### 1.12 日志、诊断、备份、更新

- **日志**：按日轮转（建议单文件 ≤10MB、保留 7 份），JSONL 一行一条；字段 `at/level/module/accountId/requestId/traceId/action/ok/code/durationMs`，自由文本也过脱敏。用户可见日志级别：错误/警告默认展示，调试需显式开启并有“包含详细结构”的提示。启动、登录、重连原因、关键动作成败、未认领错误都必须有日志，但日志不是失败展示的唯一出口。
- **诊断**：`diagnostics.collect` 聚合版本、配置摘要（脱敏）、后端能力快照 id、账号状态、最近 N 条错误、连接/心跳/探针证据、最近升级记录、依赖缺口；一键复制自动生成“请把这段发给维护者”的脱敏 JSON。报告必须包含 `generatedAt/contractVersion/accountId`，不包含隐藏 token/完整 URL query。UI 能直接打开诊断入口并看到失败原因与建议，而不只写文件路径。
- **备份**：覆盖非敏感配置、本地账号偏好、桥接本地状态（如贴图/记忆，按已有边界）、会话关键索引；明确列出备份了哪些文件、位置、时间、大小。恢复前自动备份当前状态，校验版本/完整性，失败保持原状态并可见报错；恢复后重连/重读配置。备份不能包含正在使用的明文登录凭据。
- **更新**：更新包要带 manifest（版本、文件 sha256、签名/来源），校验 staging 后才替换；更新不碰用户配置/凭据/聊天记录。失败/部分安装回到旧版本并报告 `UPDATE_VERIFY_FAILED` + hint，不允许把“仅下载完成”说成“已更新”。升级后首次启动做契约/配置迁移并显示结果；降级风险在不兼容数据迁移时明确提示，保留回滚点。与现有发布门禁一致，文档不替代真实归档校验。

---

## 2. 全量功能清单与验收矩阵

### 2.1 读法与优先级

- **P0**：零前置核心或安全底线；缺一项不能称 Native 可用。**P1**：SnowLuma 对等的重要功能，可明确降级但不静默。**P2**：长尾/平台灰度，允许 `unknown`，但必须可见地告知并给替代路径。  
- 测试名是验收门禁 ID；建议文件见 §5。所有测试用 mock/录制的脱敏 fixture，不联网发真实 QQ 消息。每条失败分支至少断言 `ok:false` 且 `code/error/hint` 非空、UI/HTTP 可见。
- “依赖模块”写的是实现时的归属；表示这一项由哪个模块兑现，不代表它可以绕过门面。“降级”必须是用户能看到的 Result，不是悄悄成功。

### 2.2 A. 核心聊天（13 项，P0 13）

| ID | 优先级 | 功能/动作面 | 依赖模块 | 验收测试名与方式 | 失败时可接受降级 |
|---|---|---|---|---|---|
| A01 | P0 | 私聊文本发送/接收（`send_private_msg`；`message.private`） | native 协议、core、outbox、消息事件桥 | `p0.chat.private_text`：日志注入 mock，入站消息归一化+回执；出站成功/code；不允许丢段 | 不通则明确 `OFFLINE/LOGIN_REQUIRED`，不得改走 legacy 假成功 |
| A02 | P0 | 群聊文本发送/接收（`send_group_msg`；`message.group`） | 同上 + 群/成员解析 | `p0.chat.group_text`：群号/成员/发件人完整；文本转义不被二次 CQ 解码 | 同上；禁止无提示换账号 |
| A03 | P0 | 引用回复（`reply` 段 + 消息 ID，可负） | segment builder、send | `p0.chat.reply`：-123 保真、不存在的 ID 返回上游错；发送预览显示被引内容 | 无法引用时 `UNSUPPORTED_PARAM`，可允许用户去掉引用重发但要显式二次确认 |
| A04 | P0 | @成员（`at` 段；禁止 `all` 默认） | segment builder、权限 | `p0.chat.at`：数字 QQ、非数字/all 拒绝；@ 与文本/mixed 正常 | `INVALID_TARGET/CONTENT_BLOCKED`；不得静默当纯文本 |
| A05 | P0 | 图片发/收、下载、大小与类型校验、缩略图 | native 上传/下载、媒体缓存、安全校验 | `p0.chat.image_send_recv`：jpg/png/gif、超限、下载路径逃逸、撤回后缓存策略 | `MEDIA_TOO_LARGE/MEDIA_UNSUPPORTED`，给限制和替换建议；不能丢图变纯文本 |
| A06 | P0 | 语音：record 发送、PTT 下载、格式适配（silk/amr 等按平台） | native 媒体、语音模块、转写衔接 | `p0.chat.voice_roundtrip`：真实格式/时长/失败重试；不把不兼容音频当成功 | `MEDIA_UNSUPPORTED`；可提示换文字，绝不声称已发语音 |
| A07 | P0 | 视频发送/接收、预览与大小限制 | 媒体上传/下载 | `p0.chat.video_roundtrip`：尺寸/编码校验，超时 unknown 不重发 | 不支持时提示用文件/链接；要显式，不可伪装成视频 |
| A08 | P0 | 文件发送/接收/下载、文件名保留与安全路径 | 媒体、安全存储 | `p0.chat.file_roundtrip`：路径处理、同名、hash 校验、超限 | `MEDIA_TOO_LARGE/MEDIA_UNSUPPORTED`，给大小/替代方式 |
| A09 | P0 | 合并转发：构造/发送/解析转发记录（含嵌套） | forward 编解码、媒体、事件 | `p0.chat.forward_roundtrip`：嵌套深度/循环引用/截断 partial 标记 | 不能解析时保留 raw/id 并标 partial；禁止当普通文本丢结构 |
| A10 | P0 | 系统/收藏表情、图片表情、表情包元数据 | 贴图模块、native 媒体、本地收藏 | `p0.chat.sticker`：发送/接收/收藏/列表/找不到时不伪装；与桥接本地收藏边界 | `UNSUPPORTED_PARAM` 或发普通图（需明确用户可见说明），不虚报表情语义 |
| A11 | P0 | 拍一拍（私聊/群、目标、自己/别人、频率） | native action + 事件映射 | `p0.chat.poke`：发送与 notify/poke 事件、无效目标、限频 | `RATE_LIMITED/UNSUPPORTED_CAPABILITY`，不循环重试 |
| A12 | P0 | 撤回（自己/管理员范围、事件、幂等） | native action、notice 映射、审计 | `p0.chat.recall`：成功撤回、超时 unknown、非本人权限错、撤回事件 | 失败给“请手动撤回”，不得删除本地记录来假装成功 |
| A13 | P0 | 临时会话/陌生人会话（群临时、临时输入等平台允许范围） | native 会话寻址、能力探测 | `p0.chat.temp_session`：能临时发到时正确路由；不可用时 `NOT_FRIEND`/`UNSUPPORTED` | 不支持时明确说明，提示加好友或群内联系，禁止偷偷发给他人 |

### 2.3 B. 好友与群管理（13 项，P0 13）

| ID | 优先级 | 功能/动作面 | 依赖模块 | 验收测试名与方式 | 失败降级 |
|---|---|---|---|---|---|
| B01 | P0 | 好友列表（分页/增量一致） | native friend API、缓存 | `p0.friends.list`：空/多页/重连不重复；显示上次刷新时间 | `OFFLINE` 保留上次缓存并标 stale，不冒充实时 |
| B02 | P0 | 好友/陌生人资料读取（`get_stranger_info` 等） | native profile、隐私边界 | `p0.friends.profile`：存在/不存在/隐私不可见 | `TARGET_NOT_FOUND` 或空字段说明不可见，不编造资料 |
| B03 | P0 | 改备注/分组/删除好友（R2/R3 策略） | native friend 管理、确认策略 | `p0.friends.remark_delete`：备注变更回读；删除需 R3 非豁免确认；超时 unknown | 不支持的备注写操作明确 `UNSUPPORTED_CAPABILITY`；删除失败可核对后重试，不自动重试 |
| B04 | P0 | 群列表（含分页、开启/已退出状态） | native group API | `p0.groups.list`：多页、重连、空列表与失败区分 | 给 stale 缓存与 `OFFLINE`，不把空数组当成功 |
| B05 | P0 | 群资料/设置基项（名称、公告可读、人数等只读优先） | native group API | `p0.groups.info`：存在/无权限/已退群 | `NOT_IN_GROUP/PERMISSION_DENIED`，提示加入或换号，不用旧缓存装实时 |
| B06 | P0 | 群成员列表（分页、角色、在线字段稳定） | native member API | `p0.groups.members`：分页游标、重复成员去重、禁言/角色字段 | 失败保留上次快照+时间戳，明确不完整 `partial:true` |
| B07 | P0 | 群成员资料与角色查询（管理员/群主） | native member API | `p0.groups.member_info`：角色、名片、禁言到期时间；未知权限为未知 | `PERMISSION_DENIED`/`TARGET_NOT_FOUND`，不猜测角色 |
| B08 | P0 | 改群名片（自己/他人，管理员约束） | native group API、确认策略 | `p0.groups.set_card`：成功回读、无权限、超时 unknown | 不支持时明示；改他人失败给“需管理员/群主”，不静默忽略 |
| B09 | P0 | 单人禁言/解除禁言（时长、自己/他人） | native group API、成员角色、R2 | `p0.groups.mute`：单位换算、0/上限、权限不足、解除幂等 | `ROLE_REQUIRED` 并给所需角色；协议不允许时不假装成功 |
| B10 | P0 | 踢人（R3，目标非管理员/群主校验） | native group API、确认策略 | `p0.groups.kick`：确认必须含群+目标；管理员保护；超时 unknown | 明确“请群主手动”，不自动重试或换号绕过 |
| B11 | P0 | 全员禁言开/关（权限、确认、幂等） | native group API、R2 | `p0.groups.whole_ban`：开/关状态回读；无权限；中断 unknown | `ROLE_REQUIRED`，保留旧状态可见 |
| B12 | P0 | 设置/取消管理员（仅群主；R3） | native group API、确认策略 | `p0.groups.admin`：目标已是/不是管理员、无权、确认 | `ROLE_REQUIRED`；不把“已请求”当“已设置” |
| B13 | P0 | 退群（R3，二次确认及影响说明） | native group API、确认策略 | `p0.groups.leave`：确认内容含群名/号；成功后本地群缓存标记；失败 unknown | 提示可手动退群；禁止自动重试避免重复副作用 |

### 2.4 C. 请求、互动与资料（12 项，P0 4）

| ID | 优先级 | 功能/动作面 | 依赖模块 | 验收测试名与方式 | 失败降级 |
|---|---|---|---|---|---|
| C01 | P0 | 加好友请求列表（含未读/来源/验证语） | native request API、缓存、事件 | `p0.requests.friend_list`：分页/重复请求/过期 flag；敏感字段脱敏 | `OFFLINE` 标缓存 stale；不能显示为空“没有请求” |
| C02 | P0 | 处理加好友请求（同意/拒绝、备注；R2） | native request API、确认策略 | `p0.requests.friend_handle`：同意/拒绝幂等边界、flag 失效、超时 unknown | `CONFIRM_REQUIRED`/`REQUEST_EXPIRED`；不把已处理再当成功 |
| C03 | P0 | 入群申请列表（flag/申请人/邀请人/理由） | native request API | `p0.requests.group_list`：多请求、无管理员权限时状态可读但处理不可用 | 明示是无权限还是无请求，保留未知 flag 结构 |
| C04 | P0 | 处理入群申请/邀请（同意/拒绝、原因；R2） | native request API、群权限、确认 | `p0.requests.group_handle`：批准/拒绝/忽略，管理员权限缺失，错误原因回读 | `ROLE_REQUIRED`/`REQUEST_EXPIRED`，不自动循环审批 |
| C05 | P1 | 入群邀请与群系统事件（`group_increase/decrease`、邀请） | 事件映射、成员缓存 | `p1.requests.group_events`：新成员/退群/邀请事件入统一信封，关联正确群 | 事件不可得时明确“实时事件不支持”，提供手动刷新 |
| C06 | P1 | 名片点赞（次数/自赞边界、限频） | native action、限频 | `p1.social.like_profile`：1–10 校验、重复/上限、失败回读 | `RATE_LIMITED`/`UNSUPPORTED_CAPABILITY`；不累计虚报 |
| C07 | P1 | 个人资料读/改（昵称、签名、头像等按协议能力） | native profile、媒体、审计 | `p1.profile.read_write`：改后回读一致、头像大小/格式；只声明实测支持字段 | 分字段 `UNSUPPORTED`，其余字段保留，不做部分静默失败 |
| C08 | P2 | 印象/亲密度/资料扩展 | native 平台适配或扩展 | `p2.profile.impression`：实验性能力标 partial/unknown；无稳定协议时仅展示不支持 | 明示平台未提供，不生成假印象 |
| C09 | P1 | 收藏表情列表/发送/收藏/删除（与本地收藏区分） | 贴图模块、native media、本地 state | `p1.stickers.qq_vs_local`：QQ 收藏与桥接本地收藏各自字段/持久化；跨账号隔离 | 账号协议不支持时本地贴图仍可用且显示“仅本地”，不冒充 QQ 收藏 |
| C10 | P2 | 表情备注/标签/关键词（多为本地产品能力） | sticker-store、social memory | `p2.stickers.note`：新备注重启保留、导出脱敏、不写协议 | 明确“仅本地”，远程不支持不影响本地检索 |
| C11 | P2 | 好感度/社交记忆/鱼群保护（桥接产品层） | bridge state、社交模块 | `p2.social.local_state`：不调 QQ 协议也能给出保护/记忆；与原生事件一致 | 存储失败给 `LOCAL_STATE_FAILED`，不得为保存记忆重发消息 |
| C12 | P2 | 主动发起加好友/加群申请（非处理入站请求） | native platform request API | `p2.requests.outbound`：只有实测可用时才声明；校验验证语/目标/频率；平台不提供该入口时明示 | `UNSUPPORTED_CAPABILITY` + “请在 QQ 客户端搜索添加/申请”；不伪造已发送申请 |

### 2.5 D. QZone（8 项，P0 1）

> QZone 与 QQ 聊天是不同产品面。原生 QQ 后端不做 QQ 云端写操作时，**QZone 仍需独立的 Web/协议提供者**；可以共享账号与凭据服务，但能力分开探测。这是当前 LLBot 明确禁用的 6 个 qzone 动作，必须列为独立依赖（见 GAP-12）。

| ID | 优先级 | 功能/动作面 | 依赖模块 | 验收测试名与方式 | 失败降级 |
|---|---|---|---|---|---|
| D01 | P0 | 说说列表（自己的/指定好友 uin，分页、来源、图片） | QZone provider（Web/协议）、cookie 凭据 | `p0.qzone.list`：两页无重复、私密/仅好友可见不泄露、空列表 vs 失效登录 | 未接 QZone 时 `UNSUPPORTED_CAPABILITY` + 设置入口；不得用聊天能力假装 |
| D02 | P1 | 说说详情与评论/回复（楼中楼、被删除） | QZone provider | `p1.qzone.detail`：楼中楼层级、被删/权限、分页 | `TARGET_NOT_FOUND`/`PERMISSION_DENIED`；不缓存旧内容当现况 |
| D03 | P1 | 发说说（文本/图片/可见范围，R2） | QZone provider、媒体、确认策略 | `p1.qzone.post`：预览确认可见范围；成功返回 tid；超时 unknown 不重复发 | `QZONE_AUTH_EXPIRED` 给重新扫码/登录入口；发失败保留草稿 |
| D04 | P1 | 评论/回复说说（R2） | QZone provider、确认 | `p1.qzone.comment`：目标 tid、@/回复对象正确；重复提交幂等边界 | 失败给内容草稿与错误，不重复刷评论 |
| D05 | P1 | 点赞/取消点赞说说 | QZone provider、限频 | `p1.qzone.like`：已赞/取消幂等、限频、失效 Cookie | `RATE_LIMITED`/`QZONE_AUTH_EXPIRED`；不假装已点 |
| D06 | P1 | 删除自己的说说（R3） | QZone provider、确认 | `p1.qzone.delete`：仅本人、确认含预览、他人/已删拒绝 | 不提供越权删除；失败给手动入口，不自动重试 |
| D07 | P1 | 权限：可见范围/谁能看/评论权限（按接口实测） | QZone provider、隐私策略 | `p1.qzone.permissions`：私密/好友/公开字段完整；未知选项拒绝 | `UNSUPPORTED_PARAM`/`PARTIAL`；默认最保守可见范围 |
| D08 | P2 | QZone 扩展：转发、屏蔽、相册/日志等 | QZone provider | `p2.qzone.extensions`：逐项探测，无证据即 unknown | 明确未支持；不编造等价 action |

### 2.6 E. 群文件、群相册与群公告（6 项，P0 0）

| ID | 优先级 | 功能/动作面 | 依赖模块 | 验收测试名与方式 | 失败降级 |
|---|---|---|---|---|---|
| E01 | P1 | 群文件列表/虚拟目录/分页 | native group file API、缓存 | `p1.group_files.list`：目录层级、空目录与无权限区别 | 无能力则提示到 QQ 客户端查看，保留最近清单标 stale |
| E02 | P1 | 上传群文件（大小/类型/进度/重名） | 媒体上传、native group file | `p1.group_files.upload`：超限、重名、超时 unknown、取消 | `MEDIA_TOO_LARGE` 给大小上限；中断后可重新选择而不是假成功 |
| E03 | P1 | 下载群文件与安全校验（hash/路径） | 下载器、安全检查 | `p1.group_files.download`：分片、断点/重试策略、路径逃逸拒绝 | 无直链/过期给重新获取入口；不把外部下载地址裸露进日志 |
| E04 | P2 | 删除/移动/重命名群文件（权限 R2/R3） | native group file、确认 | `p2.group_files.mutate`：管理员权限、目标存在、失败不明 | 不支持时明示；删除类不自动重试 |
| E05 | P2 | 群相册列表/上传/下载 | 群相册 provider | `p2.group_album`：灰度版本下 partial/unknown；图片格式约束 | 明示该群/版本未开放，转用群文件或提示用户手动上传 |
| E06 | P2 | 群公告读取/编辑、群精华等群扩展 | native group API | `p2.group_extras`：读公告权限/置顶；不支持只读降级 | 能力缺失明示；读取失败标 stale，不把缓存当现公告 |

### 2.7 F. 长尾与平台扩展（10 项，P0 0）

| ID | 优先级 | 功能/动作面 | 依赖模块 | 验收测试名与方式 | 失败降级 |
|---|---|---|---|---|---|
| F01 | P1 | 小程序 ark / 卡片消息（`get_mini_app_ark`、`com.tencent.structmsg`） | native ark 构造、平台 appid 配置、B站卡发送器 | `p1.tail.miniapp_ark`：当前默认 B站分享卡仍走链接卡；显式 miniapp 模式下无能力/小程序下架要报错 | 默认发普通分享卡/链接；`UNSUPPORTED_CAPABILITY` 不阻断正文发链接（main 现有策略保留） |
| F02 | P1 | 语音转写（`fetch_ptt_text`）与原始语音保留 | 语音模块、native PTT、上游转写服务 | `p1.tail.ptt_transcribe`：转写成功/格式不支持/服务超时仍留音频 | 不写“转写成功”；给原文音频与手动听写提示，标 `partial` |
| F03 | P2 | 图片 OCR / 二维码识别（按需） | 媒体、本地或远端 OCR 适配 | `p2.tail.ocr`：仅本地离线时可声明 yes；超时/低置信标未知 | 可让用户手动输入，不把猜测文本当识别结果 |
| F04 | P1 | 语音合成/发送（本地 TTS + Silk 编码，与 F02 不同） | 语音模块 `voice`、native media | `p1.tail.tts_send`：合成失败/编码失败/发送成功分开报；无合适音色不硬发 | 退回文字发送并说明“语音未发送”；不得将 TTS 说成 QQ 原生功能 |
| F05 | P2 | 群待办/群投票/接龙/红包/转账/闪照等平台互动 | native 平台扩展 | `p2.tail.platform_cards`：每项显式 unknown/不支持，安全边界（支付绝不自动确认） | 说明需官方客户端操作；不伪造交易/领取结果 |
| F06 | P2 | QQ 频道/Guild、直播/看点等独立产品面 | 独立 provider | `p2.tail.other_products`：能力表分产品，不混叫群聊 | 未接入即 `UNSUPPORTED_CAPABILITY` + 明确不在本轮范围 |
| F07 | P2 | 验证码/风控挑战/设备锁（用户参与流程） | 登录策略、UI | `p2.tail.verification`：只展示提示与官方解决入口，不绕过 | `VERIFICATION_REQUIRED`，暂停自动重试，不循环扫码 |
| F08 | P2 | 本地贴图收藏/自动收集/关键词（SnowLuma 桥接产品能力） | sticker-store、模型/视觉、社会记忆 | `p2.tail.local_stickers`：不依赖 QQ 收藏接口也可运行；贴图来源/重复/删除 | 本地存储坏掉给可见错误，不影响聊天发送纯文本 |
| F09 | P2 | 未读水位/浅表记忆/唤醒配置/鱼群保护/闭麦等桥接能力 | bridge 本地状态、调度、自动化 | `p2.tail.bridge_automation`：关掉账号或断线不误触发送；重启恢复水位 | 保持本地可读，动作失败明确；不假装桥接仍在线 |
| F10 | P2 | 对外部版本/新协议灰度的前向兼容 | 版本探测、探测 fixture | `p2.tail.forward_compat`：未知字段不崩，未知能力降 unknown，给日志诊断 | 回退到已声明能力；不猜字段、不绕过版本校验 |

### 2.8 G. WebUI / 登录 / 账号 / 进程 / 配置 / 日志 / 调试 / 备份更新（18 项，P0 12）

| ID | 优先级 | 功能/验收面 | 依赖模块 | 验收测试名与方式 | 失败降级与可见性 |
|---|---|---|---|---|---|
| G01 | P0 | 新机自包含：只装 SurfCore 可启动、看到 QQ 设置，无 SnowLuma/SDK/LuckyLillia 也能走 Native | 依赖检查、main、helpers、WebUI | `p0.install.no_prerequisites`：干净 HOME 无 SDK、无旧 token；唯一硬失败是用户主动未安装本程序；启动不 import 缺失的 SDK | `BACKEND_UNAVAILABLE` 指到“可选后端”，不崩溃、不提必装 SnowLuma |
| G02 | P0 | 二维码登录状态机 + UI（qr-ready/scanned/confirmed/expired/failed/idle/logged-in） | native login、core、WebUI、事件 | `p0.login.qr_state_machine`：每次转换、刷新/取消、过期、竞态（旧码/重复事件） | 过期/失败用 `QR_EXPIRED/LOGIN_FAILED` + hint 显示在登录卡片；不能一直转圈 |
| G03 | P0 | 账号列表、启停、设默认、切换；未启用时有明确原因 | core accounts、配置、UI | `p0.accounts.manage`：增/停用/设默认；切换不串号；未选默认 `ACCOUNT_REQUIRED` | 按钮禁用要带原因与修正入口；保存失败保留原账号 |
| G04 | P0 | 多账号隔离（连接、能力、事件、媒体、本地状态、审计） | core 键控、存储分桶 | `p0.accounts.isolation`：A/B 同 action 并发、各码各事件各缓存；`selfIdHint` 变化 `ACCOUNT_MISMATCH` | 冲突拒绝连接并提示选对账号，绝不覆盖另一账号数据 |
| G05 | P0 | start/stop/status/health 语义真实；停止能取消等待；健康不当绿点 | core、backend、UI | `p0.lifecycle.health_truth`：未启动/已启动未登录/connected但无登录/可发不可收/心跳停滞/恢复分别断言 | UI 显示原因+hint；网络探测失败有“重试”而不显示成功 |
| G06 | P0 | 配置校验、保存、热生效边界与迁移（含 `qq.enabled` 真生效） | helpers、配置 API、UI | `p0.config.enabled_schema`：enabled=false 不启动；坏路径/类型拒绝并定位字段；旧配置迁移；重启提示 | 字段级错误+修正入口；非法输入不落盘，不半应用 |
| G07 | P0 | 凭据加密、脱敏、轮换、删除；不含明文日志/诊断/配置 | credential store、redactor、UI | `p0.credentials.at_rest`：假 token 不落 config/日志/诊断/备份；DPAPI 失败可见；换凭据需重登 | `CREDENTIAL_UNAVAILABLE` 给重新登录入口；绝不静默存明文 |
| G08 | P1 | WebUI QQ 设置、登录、诊断入口可通过现有服务访问 | qq-backend-api、renderer、HTTP | `p1.webui.entry`：页面调用同账号 API、无 legacy 才显示的入口；API 错误展示 | API 不可用给重启/日志入口；不以 200 包业务错误 |
| G09 | P1 | 进程守护、掉线重连、退避与不雪崩；非必需扩展不强依赖 | core lifecycle、window.bridge 边界 | `p1.process.reconnect`：断网/退出/重启后自动退避；手动停止不被守护复活 | `OFFLINE/RECONNECTING` 可见，重试次数/下次时间/ui 刷新 |
| G10 | P1 | 日志轮转/级别/脱敏/导出；错误可诊断 | logger、diagnostics、UI | `p1.observability.logs`：关键路径必有事件；debug 不泄密；磁盘满不崩 | `LOG_WRITE_FAILED` 展示在诊断；关键错误不得只依赖写日志 |
| G11 | P1 | 诊断报告收集/复制/最近失败证据/版本关联 | diagnostics | `p1.observability.diagnostics`：报告字段齐全、可读、脱敏、支持离线生成 | 收集失败给 `DIAGNOSTICS_FAILED` + 替代日志/复制入口 |
| G12 | P1 | 备份/恢复：覆盖清单、校验、恢复前备份、加密策略 | backup service、凭证/配置 | `p1.backup.roundtrip`：备份→改动→恢复一致；损坏/版本不兼容不覆盖原状态；不含凭据 | 失败给 `BACKUP_VERIFY_FAILED` + 原状态仍在的提示，提供手动路径 |
| G13 | P1 | 更新/回滚：manifest 校验、重启生效、失败回退、不覆盖用户数据 | updater、release manifest | `p1.updates.safe_apply`：下载≠已应用；篡改/manifest 不符不安装；回滚保留配置 | `UPDATE_VERIFY_FAILED` + 不要重试同一制品的提示；版本不变不称成功 |
| G14 | P0 | 事件兼容桥：标准信封 + legacy/SnowLuma 别名；主进程入站不直连 SDK | core event、main compat | `p0.events.compat`：fixture 覆盖 private/group/message_sent/notice/request/meta；legacy 监听器可收到映射且只一次 | 不支持的扩展事件标 unknown 并可诊断，不让监听器打崩连接 |
| G15 | P0 | 所有 SurfCore 调用面经门面：MCP、qq-extra、桥接控制台、语音、贴图、主动发送无旁路 | main、plugins、bridge、social | `p0.cutover.callers`（详见 §2.9）：无 SDK 新机跑通核心，静态 import/调用图无必需直连 | 缺失扩展给各自明确降级；不能悄悄退回 SnowLuma 或另起连接 |
| G16 | P0 | 敏感动作确认/授权策略覆盖 HTTP、MCP、UI；不可绕过 | policy、API、工具层 | `p0.policy.confirmation`：R2/R3 无 token 拒绝、参数/账号绑定、过期/重放失败、MCP 同样受限 | `CONFIRM_REQUIRED/CONFIRM_INVALID` + 下一步；不得“确认一次所有” |
| G17 | P0 | 超时/未知结果/写不自动重试/幂等/取消语义 | core policy、outbox、审计 | `p0.reliability.unknown_result`：提交前失败可重试；提交后超时 unknown 不重发；取消边界；重启仍可见 | `RESULT_UNKNOWN` + 让用户在 QQ 核对；不显示成“未发送”或“已发送” |
| G18 | P0 | 能力/版本一致性：core、MCP、UI 同源，重探后失效 | capability registry、core、renderer | `p0.capabilities.version_bound`：后端换版本/重连/切号后旧 yes 变 stale；未声明动作拒绝；partial 限制可读 | `UNSUPPORTED_CAPABILITY/UNSUPPORTED_PARAM` 带探测时间与升级建议；绝不虚报 |

### 2.9 SurfCore 调用面逐项落点（G15 展开；不得遗漏的现有调用）

当前 SnowLuma 工具名是兼容 ABI，迁移后名称可以保留，但内部都应经由门面或明确的本地服务。以下映射也是验收时的“找漏”清单。

| 调用面/文件 | 当前功能（工具/事件） | 对应验收项 | 验收要求（含降级） |
|---|---|---|---|
| `src/runtime/main.js` `onebotSend` / `onebotSendSegments` / `probeOneBotSendable` / 入站 handler | 发私聊群聊、回复、@、媒体段、状态探测、旧 SnowLuma 事件 | A01–A13、G14 | 同一 engine 的 invoke；发送前 token 守卫和频率限制保留；`@` 非法/回复 ID 非法结构化失败；主进程无旁路成功 |
| `src/mcp-snowluma-safe.js` 核心 44 个工具 | 见下三行细分 | G15 + 对应功能项 | 不创建第二个 engine；本地工具不伪造成协议；敏感动作走确认/权限；工具失败带 code/hint 且模型能看到 |
| ↳ 状态/读取：`qq_status`, `qq_list_groups`, `qq_get_group_members`, `qq_get_group_history`, `qq_get_unread_messages`, `qq_get_context_snapshot`, `qq_get_recent_messages`, `qq_social_state`, `qq_get_my_recent_messages`, `qq_get_message_detail`, `qq_get_active_members`, `qq_get_forward_msg`, `qq_get_prompt`, `qq_group_admin_status`, `qq_join_requests` | 账号、群、历史、未读、转发、角色、入群请求 | A01/A02/A09、B01/B04/B06/B07、C01/C03、G11 | 只读失败保留缓存并标 stale；本地水位/上下文是桥接服务非协议 |
| ↳ 发送/互动：`qq_send_group_message`, `qq_reply`, `qq_send_private_message`, `qq_send_message`, `qq_send_burst`, `qq_send_poke`, `qq_send_sticker`, `qq_send_voice`, `qq_list_voices`, `qq_list_stickers`, `qq_get_sticker_image` | 文本/引用/私聊/分条、戳、贴图、语音列表和发送 | A01–A04/A06/A10/A11、C09、F04 | 文字仍走 main `sendToQQ` 的守卫；表情 ID 找不到不能当成功；桥接无原生语音/收藏时返回明确降级 |
| ↳ 账号管理/社交本地：`qq_mute_member`, `qq_unmute_member`, `qq_kick_member`, `qq_handle_join_request`, `qq_mark_read`, `qq_set_wake_config`, `qq_wait_for_messages`, `qq_close_conversation`, `qq_memory_*`, `qq_sticker_note`, `qq_set_sticker_remark`, `qq_collect_sticker`, `qq_get_self_image`, `qq_get_message_images`, `qq_report_feedback` | 群管理、审批、未读、唤醒、记忆、贴图收藏、图片读取、反馈 | B09/B10、C02/C04、C10/C11、G16、F08/F09 | 管理动作 R2/R3 确认；未读/记忆/唤醒不依赖登录也可返回本地状态但不得声称远端已读；收藏默认本地并标来源 |
| `plugins/SurfCore-X/modules/builtin/qq-extra/**`（manifest、index、feature、test） | manifest 共 26 个工具。QZone 6：`mcp__social__qzone_{list,detail,post,comment,like,delete}`。社交 11：`mcp__social__qq_{friends,groups,group_info,profile,my_likes,friend_request,delete_friend,send_like,set_card,set_profile,leave_group}`。SnowLuma 9：`mcp__snowluma__qq_{join_requests,handle_join_request,mute_member,unmute_member,kick_member,get_group_members,list_groups,send_poke,group_admin_status}`。另有入群审核提示词、管理员 join-review 日志、配额 | D01–D08、B01/B04/B05/B08–B10/B12/B13、C02/C04/C06/C07；G15/G16 | qq-extra 不维护另一份群/审批结果；审批/踢人/发说说必须经确认策略；配额失败要说明是配额还是 QQ 拒绝；无 QZone 时工具给 `UNSUPPORTED_CAPABILITY`，不是空结果 |
| `src/bridge/console.js`、`src/bridge/voice.js`、`src/bridge/sticker-store.js`、`src/mcp-host-server.js`、`src/mcp-social.js`、`plugins/SurfCore-X/lib/snowluma-api.js`、`src/bridge/qq-bridge.js` | 控制台状态/管理、语音转写兜底、贴图收藏、QQ 桥接 HTTP、social MCP | A05/A06/A10/A12、F02/F04/F08/F09、G09/G15 | 去掉 `@snowluma/sdk` 顶层硬 import 与 `ws://127.0.0.1:3001` 默认直连；桥接控制台状态来自门面服务，不要求 SnowLuma 运行；没有桥接本地数据时明确 `LOCAL_STATE_UNAVAILABLE`；失败不阻断纯聊天 |
| `desktop/renderer/qq-bridge/**`（backend-model/backend-controls 等） | 选择 llbot/legacy/external、检测 SnowLuma、启动/停止桥接、登录状态展示、更新/诊断 | G01–G13 | 原生后端在 catalog 中可选/默认；原 legacy 的 resolve 不得把所有非 LLBot 当 legacy；二维码 UI 纯新装可用；失败展示 code/hint 和下一步，不出现“装 SnowLuma 才能用”硬阻断 |
| `src/runtime/main.js` 主动消息/定时/B站卡片/公告等 | 定时问候、主动发群、`get_mini_app_ark` 卡片、入站处理 | A01/A02/A09/A11、F01、G17 | 主动发送仍受账号、配额、频率与策略；B站无法 miniapp 时默认普通分享卡/链接，不阻断；未登录时任务显示跳过原因并可重试 |

#### 2.9.1 现有测试与验收的继承关系

- 现有 `scripts/test-qq-runtime.mjs`、`test-qq-engine.mjs`、`test-qq-engine-bot.mjs`、`test-qq-capabilities.mjs`、`test-qq-sdk-decouple.mjs`、`test-llbot-backend.mjs`、`test-qqbridge-llbot-ui.mjs`、`plugins/SurfCore-X/scripts/test-qq-extra.mjs` 保留为回归门；它们当前多数测 mock/LLBot/旧前后端的字符串或行为，**不能替代**这里的 Native 门禁，也不应为了让新契约通过而简单删断言。
- 旧 `test-qq-sdk-decouple` 只证明某个 helper 不强依赖；G01 要求真正干净环境无 SDK、无 SnowLuma 运行可启动并登录。能力测试要加入版本不匹配/账号权限/过期证据的负例，不只看 `getCapabilities().list`。
- 所有验收门禁默认离线契约测试；真实 QQ 手工验收单列（不上 CI、不在本任务中执行）。端到端实机验收前需用户明确同意操作账号，测试后清理测试消息/群动作，不能污染真实数据。

---

## 3. 从头到尾的用户旅程验收（新机器只装 SurfCore）

下面每一步都要求：成功有明确可见结果；失败在当前所在界面看得见（登录页/设置页/结果 toast 或弹窗/诊断入口至少其一），且返回值是 `ok:false` 带 `code/error/hint`。旅程测试名 `journey.*` 放 `scripts/test-qq-native-journey.mjs`（mock 浏览器/进程），实机手工清单另附表格。

| 步骤 | 用户动作 | 成功标准 | 失败可见要求（示例，真实码按上下文） |
|---|---|---|---|
| J01 新机首次启动 | 只装 SurfCore，打开设置 → QQ | QQ 页面可打开；默认后端是 native；无 SDK/SnowLuma 的报错；未登录时显示“未启用/待扫码”，不显示假绿点 | 若启动依赖缺失：页面显示 `BACKEND_UNAVAILABLE`/`CONFIG_INVALID` + 具体缺失的可选依赖与“切换到可选后端/重新安装”；进程不崩溃。`enabled:false` 显示“已关闭”并给启用按钮 |
| J02 扫码登录 | 点登录 → 二维码 → 手机扫码 → 确认 | 依次看到 qr-ready → scanned → confirmed → logged-in；昵称/头像/UIN（脱敏）正确；刷新/取消/过期可重走 | 过期 `QR_EXPIRED`（“二维码已过期，请点刷新”）；取消 `QR_CANCELLED`；确认失败 `LOGIN_FAILED/VERIFICATION_REQUIRED`（提示官方客户端完成验证）；不能卡“登录中”或自动无限刷新 |
| J03 私聊收并发 | 给好友发“测试”，收到回复/引用/@ | 自己消息进已发送记录；入站只出现一次；回复/引用/长文本/图片正确；超时不显示已发 | 发件失败 `OFFLINE/SESSION_EXPIRED`；提交后断网 `RESULT_UNKNOWN` + “可能已发送，请在客户端确认后重试”；权限/图片不合规给对应 code 和大小/类型提示 |
| J04 群消息与媒体 | 在群内发文本、@、图片、语音、视频、文件、表情/转发/拍一拍、撤回一条 | 各类型按 A01–A13 成功；群成员/角色正确；看不到他人不应看到的缓存；撤回自己消息成功 | 群禁言 `GROUP_MUTED` + 到期时间；被踢出 `NOT_IN_GROUP` + 刷新入口；大文件 `MEDIA_TOO_LARGE` 给上限；某媒体不支持显示“未发送”不得只本地显示成功；撤回失败给手动入口 |
| J05 群管理 | 群管理员禁言/解除/踢测试账号/改名片/全员禁言/设管理员（用测试群/测试号） | 每个动作先预览影响与对象，确认后执行并回读；系统事件正确；无权限时按钮说明为什么不能用 | 无权限 `ROLE_REQUIRED`/`PERMISSION_DENIED`（“需要群主/管理员，当前角色：成员”）；目标不存在/已退群；超时 `RESULT_UNKNOWN` 不重试；R3 必须重明确认不能一键豁免 |
| J06 请求/互动/收藏 | 处理测试号加好友与入群申请；点名片赞；看/改资料；收藏/发送一个贴图 | flag 一次性；批准后列表更新；失败重放不重复生效；本地收藏与 QQ 收藏标签分开；事件可见 | `REQUEST_EXPIRED`（“申请已失效，请刷新”）；`CONFIRM_REQUIRED` 必须回到确认；`RATE_LIMITED` 给等待时间；协议不支持收藏写操作显示“仅本地可用”的降级 |
| J07 QZone 与扩展 | 在已接通 QZone 的账号查看列表/详情、发测试说说、评论点赞后删除；尝试 ark/PTT 转写/OCR | 文本/图片成功并有可见预览/结果；删除需 R3；不支持的能力明确显示“不支持的版本/未配置 QZone”，不阻断聊天 | 未接 QZone：`UNSUPPORTED_CAPABILITY` + “去设置配置 QZone 账号”；Cookie 失效 `QZONE_AUTH_EXPIRED` + 重新登录；发说说超时 unknown 保留草稿且不重发；OCR partial 标置信度低 |
| J08 重启恢复 | 正常退出 DSH 再打开，登录态仍有效时 | 自动恢复会话不要求重复扫码；离线/过期则清楚显示需重新登录；历史列表、未读水位、本地收藏、贴图/记忆不丢 | 恢复失败 `SESSION_EXPIRED` + “重新扫码”；不因缓存失败清空用户数据；上次更新/恢复状态与版本可见 |
| J09 多账号/切换 | 添加第二账号、扫码、分别收发；停用 A/切到 B；从 A 群管理接口误用 B 群号 | 两个账号各自状态、二维码、消息、媒体缓存、能力、日志不串；UI 明确当前账号；无默认时要求选账号 | 未指定 `ACCOUNT_REQUIRED`；身份不符 `ACCOUNT_MISMATCH` 且拒绝连接；切换失败保留原账号并提示；不能拿 B 的管理员身份操作 A 的群 |
| J10 日志/诊断/调试 | 打开诊断，复制报告；查看失败记录；切日志级别，重启后级别恢复合理 | 诊断含版本/能力时间/心跳/最近错误/账号，无 token/QR 原图；错误在 UI 可找到；可导出但不泄密 | 报告生成失败 `DIAGNOSTICS_FAILED` + 查看本地日志入口；复制失败给可下载文件路径；不把“日志已写入”作为唯一用户反馈 |
| J11 备份与恢复 | 备份 → 改一项设置/删本地贴图 → 恢复 → 重启 | 恢复前有自动快照；恢复清单/大小/时间说明；设置和本地状态恢复且不恢复明文凭据；跨 v 不兼容有明确拒绝或迁移 | `BACKUP_FAILED/BACKUP_VERIFY_FAILED` 显示且原状态未动；恢复后未生效提示重启；不覆盖更新程序 |
| J12 更新、回滚与失败路径 | 触发有更新/无更新/篡改包/断网四种情况；应用后重启核对版本，失败场景回滚 | 正常更新校验 manifest 后才生效，需重启的明示；配置/凭据/会话不丢；失败回滚并说明当前版本 | 篡改/校验失败 `UPDATE_VERIFY_FAILED` 不得真安装；网络失败 `UPDATE_DOWNLOAD_FAILED` 可重试；区分“下载完成≠已更新”；日志可复制、无凭据 |

**旅程总验收**：从 J01 到 J12 全通过且没有一次“调用成功但实际没做/只日志失败”的路径；每一步至少一条失败 fixture 断言 UI 文本/入口和 `ok:false` 三元组。实机验收时使用独立测试群、测试好友/小号，不在主群执行踢人/全员禁言/发说说等副作用。

---

## 4. 现有契约缺口清单（文件/函数级）

| 缺口 ID | 级别 | 证据（当前文件/函数） | 影响 | 修复方向 / 阶段 |
|---|---|---|---|---|
| GAP-01 | P0 | `src/runtime/helpers.js:903–905` 默认 `qq.backend:'legacy-snowluma'`；`src/qq-runtime/engine.js` `resolveQQBackend` 只把 lucky-lillia 映到 llbot，无 native；`plugins/SurfCore-X/lib/qq-backend-api.js:35,59` 后端白名单无 native；`desktop/renderer/qq-bridge/backend-model.js` catalog 只有三个旧后端 | 新机“零前置”直接不成立；UI 也没有可选 native；默认值一改还可能落入 legacy | Phase 0 加 `native` 到后端工厂/catalog/校验，新配置默认 native，旧配置迁移显式且可回退；单测覆盖解析和 UI |
| GAP-02 | P0 | `helpers.js:889–905` 的 `qq.enabled:false`（注释称旧配置无此段行为不变）在全仓库生产代码中无读取点；`qq-backend-api.js` 启停也没把 enabled 当闸门 | 用户关了 QQ 仍能连接/发；开了没账号也没有明确状态，配置是“死开关” | core.start/门面读 enabled；API 返回 `effective.enabled` 与原因；UI 开/关真实生效；负例 `enabled=false` 不创建账号连接。Phase 0 |
| GAP-03 | P0 | `src/qq-runtime/engine.js` 为 LLBot 再套一层 action 白名单（`LLBOT_SUPPORTED_ACTIONS` 37 项）并默认 disabled 自定义表情/QZone 6 项；`src/qq-runtime/engine-bot.js` 仍调用 `can_send_image`、`can_send_record`、`delete_msg`、`set_friend_remark` 等未完全在 core 能力表/LLBot 声明内的 action；`core.request` 拒绝未声明项 | 调用者被“能力表 yes”放行后后端拒绝；或明明实现的能力被重复白名单挡掉；LLBot 被误包装成全功能 | 能力表单源：按后端 build 生成 + account 探测；补全 engine-bot 实际调用面；LLBot 限制逐项写 partial/unsupported，不以假能力补洞。Phase 1 |
| GAP-04 | P0 | `src/qq-runtime/adapter.js:330–340` 能力版本/失效逻辑（`setCapabilityVersion`、失效标记）是适配器全局，不按账号/后端实例键控；`engine.request` 不看账号权限/版本时效；UI/HTTP 读 `bridge.capability` 为布尔摘要 | A 号探测成功后 B 号/升级后的旧版本也被当成可用；能力虚报且无法审计依据 | capability 记录绑定 `(accountId, backendId, buildId, protocol)` + `probedAt/expiresAt/source/evidence`；start/登录/重连/切换重探或标 stale；MCP/UI/diagnostics 同源展示。Phase 1 |
| GAP-05 | P0 | `src/qq-runtime/core.js:336–374` `health()`：行 360 `h.healthy === true \|\| (h.ok === true && h.healthy === undefined)`，随后直接 `{ok:true,healthy:true}`，不看 connected/loggedIn/receiveHealthy；行 348 对没有 health 的后端默认 `{ok:true,healthy:true,...snapshot}`；`engine.js status()` 的 legacy `connected:legacyConnected` 只代表 WS/启动标记非登录；`core.js:378–403` `_probeIdentity` 吞失败 | 未登录/断线/能发不能收都可能显示健康；绿色状态点骗人，自动任务照发然后失败 | 新 health 判定：running + connected + loggedIn + 证据新鲜 + receiveHealthy；未知返回 unknown/ unhealthy 并给 code/hint；legacy connected 不再冒充登录。Phase 1 |
| GAP-06 | P0 | `src/qq-runtime/adapter.js:45–62` `QQ_RUNTIME_CODES` 无 unknown-result/confirm/permission/rate-limit/verification 等；`engine.js request()` 对 legacy 抛错、其他返回 raw data，`core.js` 内部 `{ok,data}` 与 HTTP `{ok:false}` 形态并存；`engine-bot.js`/main 调用混用 | 超时后写操作自动重试/重复发；UI 无法按 code 决策，只看异常字符串；未知状态与明确失败混淆 | 统一 Result + 错误码表 + sideEffect；旧 request() 仅兼容包装；写请求默认不重试，outbox unknown 状态；负例覆盖 `COMMITTED/RESULT_UNKNOWN`。Phase 1（核心） |
| GAP-07 | P0 | `src/qq-runtime/core.js:196–226` runtime 只有一个 `selfId/nickname/online...`；`engine.js` 是单 cfg 一个 engine；`qq-backend-api.js` 运行时只有一个 bridge/overview；`main.js:532` 单例无 account 参数；配置无 `accounts[]` | 第二账号只能重启/改配置覆盖第一账号；事件、未读、贴图、媒体会串；切换 QR 可能把 A 的票据写给 B | 账号配置数组 + accountId 键控 core/runtime/事件/媒体/状态；每账号凭据引用、start/stop；ACCOUNT_REQUIRED/MISMATCH。Phase 1 |
| GAP-08 | P0 | `src/mcp-snowluma-safe.js` 44 工具直接建 engine（约 :94–95）；`src/mcp-social.js:44` 同；`plugins/SurfCore-X/modules/builtin/qq-extra/**` 直接暴露 qzone/踢人/禁言/审批；`src/qq-runtime/llbot.js` 白名单含 `delete_msg`、`delete_friend`、`kick_group_member` 等高影响 action；core 无 confirmToken/风险分级 | MCP/qq-extra 可绕过 UI 确认直接做 R3；多个 engine 各自连接，多账号/状态不一致；审批按钮没有“你确定踢谁”的最终确认 | 全部调用统一注入门面；policy 层 action→R0–R3、确认 nonce 参数/账号绑定、MCP 同限；本地工具与协议工具分类。Phase 1 |
| GAP-09 | P0 | 主进程仍保留旧事件处理分支与 `@snowluma/sdk` 顶层依赖：`src/runtime/main.js:59`、`src/bridge/console.js:13`、`src/bridge/voice.js:11`、`src/runtime/helpers.js:12`（部分可能未用但仍在模块依赖检查面）；review §1.4 记录 main 旧事件处理分支的 legacy 逻辑；QQ 事件在 main 手写分支而非 core 标准事件适配（当前 core 只有通用事件转发） | 新机缺 SDK 时 import 失败；旧/新事件名不一致，入站/撤回/请求漏掉；两套事件翻译越改越分叉 | SDK 动态可选加载只在 legacy 被明确选时；OneBot v11 事件在 core 统一适配并兼容旧别名；main 订阅兼容层。Phase 0（依赖解耦）+ Phase 1（事件） |
| GAP-10 | P0 | `src/bridge/voice.js:357–378,438–450,492–504`、`src/bridge/sticker-store.js:162–182` 有直接 fetch/WS 的 legacy 兜底；`engine.js` request 的 legacy 分支绕开 core 的 action/capability；`applyHealedTokens` 路径可把 token 回写配置（review C10） | 只要旧运行时在，错误时静默回退 SnowLuma，新机/新账号无法预测；凭据可能明文进 config；健康会因旁路假成功 | Native 下移除可达的 legacy 兜底（读取/发送均由门面统一）；旧后端仅显式选择；禁用在 native 下的 token write-back。Phase 0–1 |
| GAP-11 | P0 | `plugins/SurfCore-X/lib/qq-backend-api.js:284–349` `getState/readRuntime` 从多个来源（bridge、overview 文件、`snowluma.connected`）拼 connected/login，错误只写 `runtime.error`，HTTP 仍 200；`handleTest` 只测 LLBot（`testLLBotConnection`）无论当前后端；无二维码/登录动作/停止/重试接口 | 后端选 native 时“测试连接”测错东西；错误被前端当成功；无法从 WebUI 发起/取消扫码；overview 登录态错时可错认账号 | 重做 API 为门面投影：`GET /qq-backend` 返回完整 Result+状态机，新增 login/refresh/cancel/stop/health/capabilities 路由；错误 HTTP 状态/业务判据明确；删除 guessed connected。Phase 1 |
| GAP-12 | P1 | `src/qq-runtime/llbot.js:1–97` 白名单显式禁用 `add_custom_face`、`modify_custom_face` 与六个 qzone action；注释称 LLBot 不支持 QQ 云表情写、QZone 需独立 Web provider；Native 目前没有 QZone/收藏表情 provider 设计落点 | “与 SnowLuma 对等功能”不能只做聊天就宣布完成；QZone 缺省报错或悄悄无错误；表情收藏需求被混同 | 独立 `QZoneProvider`（cookie/登录/可见范围/确认）与媒体/QQ 收藏 provider；能力分别探测，未接时 UI 明示并给配置入口；逐项 D01–D08/C09–C10。Phase 2 |
| GAP-13 | P1 | `src/mcp-snowluma-safe.js` 44 工具注册名与 `qq-extra` 的 MCP 调用；`plugins/SurfCore-X/lib/snowluma-api.js`（桥接 HTTP layer）无统一 action→结果格式；`desktop/renderer/qq-bridge/backend-model.js` `resolveBackendMode` 将非 llbot/external 都当 legacyActive，UI 无原生登录区 | 重命名/改返回会破坏桥接、提示词、插件、MCP ABI；新后端在 UI 被当 legacy 显示；不同的 ok/error 处理造成漏提示 | 保留工具名/HTTP 路由 ABI，做内部适配层；增加 native catalog/二维码 UI/状态投影；契约表覆盖每个现存工具，加 `test-qq-extra`、`test-qqbridge-llbot-ui` 回归。Phase 1–2 |
| GAP-14 | P1 | `src/qq-runtime/engine.js` 的 legacy `status()` 无 health、无登录二维码；`src/qq-runtime/core.js` 的 `stop()`/状态更新在断连路径只清 `_runtime`，无 pending QR 取消/停止中状态；`main.js` 多处定时/主动任务只按发送结果分支 | 过期/停止竞态会留下定时器和旧二维码回调；用户看不到退出原因；停止失败可能继续发主动消息 | core 明确 lifecycle/loginState/transport 与转换事件；stop 取消全部 timers/waiter；定时任务先查 enabled+healthy 再发；UI 展示 `RECONNECTING/STOPPING/EXPIRED` 与原因。Phase 1 |
| GAP-15 | P1 | `src/runtime/helpers.js` 默认配置未包含 accounts/账号凭据引用、确认策略、超时/重试；`plugins/SurfCore-X/lib/store.js:170–176,545–571,595–602` 现有 SECRET_PATHS 仅覆盖旧 token；`qq-backend-api.js` `cfg.snowluma.token` 等仍散落配置；无原生加密凭据实现 | Schema/密钥治理没有落点，后续实现容易把 token 放回 config；备份/诊断可能泄漏；迁移无版本 | Phase 0 定义 schema+版本迁移+redaction 测试；Phase 1 凭据仓（DPAPI/Keychain，失败可见）；备份/诊断/日志统一过滤。 |
| GAP-16 | P1 | 现有测试（`scripts/test-qq-capabilities.mjs`、`test-qq-engine.mjs` 等）以 mock/SnowLuma 行为为主；无 native/health/多账号/确认/unknown-result/Only-SurfCore 旅程契约测试 | 旧测试全绿也可能能力虚报、无 Native、默认 legacy；没有失败路径断言，容易回归 | 按 §5 新增测试文件与 fixture；旧测试保留并改造断言为结构化 Result；把 G01/G02/G05/G15/G16/G17 作为发布阻断门禁。Phase 0 起 |

---

## 5. 给实现者的 Phase 0/1/2 拆分与测试文件建议

### Phase 0：让“零前置”可说真话、建立契约门

目标：不接真实协议也先保证默认/能力/健康/错误码不再骗人，新增模块与测试骨架；可独立回滚。

1. **契约与 schema**：新建 `src/qq-runtime/contract.js`（或 `contract/`）导出错误码、Result/health/capability 构造器、action 元数据与配置 ajv-like 校验；与本文逐项对照。`adapter.js` 保留兼容导出并委托，不破坏旧调用。
2. **配置与依赖**：`helpers.js` 默认 native only for fresh install、旧值保留迁移；`engine.js resolveQQBackend/createQQEngine` 支持 native stub；`backend` 验证/catalog/API 校验同步；`qq.enabled` 接入 start/stop 闸门；把 `@snowluma/sdk` import 改为 legacy 动态加载并给缺失时的结构化错误；`main.js` 注入同一 engine 给 MCP/桥接/贴图/语音。
3. **健康/能力诚实性**：修 `core.health()` 缺省与组合判定（未登录/不连通/无证据不健康）；能力快照加版本和探测时间/证据，core 拒绝未声明动作；把 `engine-bot` 实际 action 列表对齐。
4. **错误与未知结果**：补错误码与 Result 包装；给发送路径加 sideEffect/outbox 状态骨架，写请求不自动重试；把 `qq-backend-api` 的业务错误不再吞成 200 成功语义，并新增最小 `capabilities/health/login` 路由契约（即使 native 未登录返回 `NOT_STARTED/QR_EXPIRED` 也要是真状态）。
5. **门禁**：建下表 Phase 0 测试与 fixture，确保默认/无 SDK/无 enabled/health 负例；更新文档中实现状态，不直接宣布 Native 已上线。

**Phase 0 退出条件**：`p0.install.no_prerequisites`、`p0.config.enabled_schema`、`p0.lifecycle.health_truth`、`p0.capabilities.version_bound` 的 mock 场景通过；代码中无新增顶层必须的 SnowLuma import；测试能证明未登录时不是绿点，`enabled:false` 真阻止启动，无声明 action 被拒。

### Phase 1：原生账号、核心聊天、事件与安全治理

目标：只装 SurfCore 能扫码并完成核心收发；所有 P0 除需要独立产品 provider 的项外可验收。

1. `src/qq-runtime/native/`：协议连接层（按实际可合法实现的协议方案实现，不在契约里假装具体协议）；`login.js` 二维码状态机、会话恢复、心跳；`actions/` 按 A/B/C 组模块化；`events.js` OneBot v11 映射；`media.js` 上传/下载/安全路径；`store.js` 账号凭据（DPAPI/Keyring）+ accountId 分桶。
2. `core.js`：账号表、并发/串行策略、生命周期、health 证据 TTL、能力注册表与探测、确认策略（R0–R3 + nonce）、限流/重试/取消、outbox unknown、事件幂等与审计；`engine.js` 兼容门面保持旧 API。
3. 调用面迁移：`main.js`（onebotSend/segments、入站、主动任务）、`mcp-snowluma-safe.js`、`mcp-social.js`/`mcp-host-server.js`、`bridge/console.js`、`bridge/voice.js`、`bridge/sticker-store.js`、`qq-backend-api.js`、`desktop/renderer/qq-bridge/**`；无旁路，启动/停止由 UI 可见控制。
4. 安全与可观测：redactor、日志轮转、诊断、备份恢复骨架、敏感动作在 HTTP/MCP/UI 一致；R3 确认界面；失败文案有 hint，成功/失败状态存储在适当地点。
5. 验收：A01–A13、B01–B13、C01–C04、G02–G07/G14–G18 的 mock/协议 fixture；实机只在用户同意的测试号上逐项跑，不把模拟通过当真实平台通过。注意 G01 的新机旅程必须真正不装 SnowLuma/SDK。

**Phase 1 退出条件**：J01–J05、J08–J10 的 mock 旅程通过；核心 P0 没有 `UNSUPPORTED` 冒充成功；健康/确认/unknown 结果有端到端证据；旧测试与新门禁都绿。

### Phase 2：对等扩展、QZone、群文件/相册、长尾与发布

1. QZone 独立 provider（登录 Cookie/轮换保存由凭据仓管理、列表/详情/发/评论/赞/删/权限），能力单列；群文件/相册按实测版本逐项 partial/unsupported，不宣称全都可用。
2. 收藏表情的 QQ 端读写与本地收藏分层；语音转写/合成、ark/卡片、OCR/二维码、群扩展长尾逐项 `probe→partial/yes→fixture`；未实现项 UI 给替代路径（链接卡、本地贴图、手动操作）。
3. 生命周期收尾：备份/恢复/更新回滚走真实产品流转；实机验收 J06/J07/J11/J12；补全 `qq-extra`/MCP/桥接控制台/语音/贴图的缺失面与恢复证据。
4. 文档与发布：把实机证据（版本、时间、群/号脱敏、通过/失败）登记到对应 case/发布交接；历史 `legacy-snowluma` 只留**明确迁移说明与回退期**，默认与推荐路径为 native；删除旁路前有回归证据。

**Phase 2 退出条件**：所有 P0 通过（含真实测试号）；P1 每项要么通过，要么有产品可见的降级与能力 `unknown/partial` 证据；P2 至少能力表准确、无假成功；G01–G18 全过，失败路径有 UI 证据；备份/更新/回滚验证，未通过不得宣传“与 SnowLuma 全功能对等”。

### 测试文件建议（均为待新增，不改现有生产文件）

| 文件（建议） | 覆盖门禁 | 重点 |
|---|---|---|
| `scripts/test-qq-native-contract.mjs` | G05/G06/G17/G18、Result/错误码/健康/能力 schema | 纯函数与 core 状态机；`ok:false` 三元组；`health` 不默认 true；版本/账号键控；无副作用 |
| `scripts/test-qq-native-login.mjs` | G02/G03/G04、J02/J09 | 二维码全状态转换/竞态/过期/取消、账号隔离、ACCOUNT_MISMATCH、停止取消 pending waiter |
| `scripts/test-qq-native-chat.mjs` | A01–A13 | 段构造/负数 ID/at all 拒绝/媒体安全路径/超时 unknown/撤回事件；mock 传输 fixture |
| `scripts/test-qq-native-groups-requests.mjs` | B01–B13、C01–C05 | 分页/角色/权限负例/R2-R3 确认/flag 有一次性/审批结果 |
| `scripts/test-qq-native-policy.mjs` | G16/G17、R0–R3、MCP 同限 | 无 token 拒绝、参数/账号绑定、重放过期、写不自动重试、限流退避、取消 |
| `scripts/test-qq-native-credentials.mjs` | G07/G15 | 假 token 不出现在 config/log/diagnostics/backup；DPAPI/Keyring 失败可见；轮换/删除 |
| `scripts/test-qq-native-journey.mjs` | J01–J12、G01/G04/G08–G13 | 进程/配置/HTTP/UI 模拟旅程；失败注入、备份/恢复、更新 manifest 篡改/回滚 |
| `scripts/test-qq-native-extensions.mjs` | D01–D08、E01–E06、F01–F10、C06–C11 | 每项 capability unknown/partial/yes；QZone 独立 provider；不可用可见降级；本地贴图/语音/记忆不冒充协议 |
| `scripts/test-qq-cutover.mjs`（扩展现有或新增） | G14/G15、§2.9 | 静态扫描无必需 SDK 直连/多 engine；MCP 44 工具、qq-extra、桥接/语音/贴图全调用面经门面；ABI 名称回归 |
| `scripts/test-qqbridge-native-ui.mjs` | G02/G05/G08/G11/G13 | backend catalog 默认/选项、二维码/健康/诊断 UI 投影；`resolveBackendMode` 不把 native 当 legacy |
| 沙箱脱敏 fixtures：`scripts/fixtures/qq-native/*.json` | 所有 | 标准 OneBot v11 事件、边界错误、版本/能力快照、假凭据；不放真实 QQ 号/token |

### 建议的执行顺序与回滚点

1. 先落契约/schema/默认值/健康修（一个可独立回滚提交）→ 跑旧回归 + Phase 0 新测试。
2. 再加 native 登录/账号隔离 + 核心消息（prototype 只在显式 native 配置下启用，默认未登录可见）→ 不打开自动发群/主动任务直到确认/health 门禁通过。
3. 迁移调用面：每次一个面（main 发送 → MCP → qq-extra → 桥接/语音/贴图）有各自回归与一键回滚到旧路径的显式配置；旧路径回退不作为默认静默兜底。
4. 最后接 QZone/扩展与更新/备份全链路；任何“通过”都需要 fixture/实机证据，不以模块注册成功或 manifest 有名字代替。

---

## 6. 交接摘要

- **契约核心**：一个门面、`accountId` 隔离；二维码状态与登录/连接/健康分离；能力按账号+版本+探测证据；所有边界 `ok:false, code, error, hint`；写操作超时默认 `RESULT_UNKNOWN` 且不重试；R2/R3 显式确认；凭据只存 OS 加密仓，日志/诊断/备份默认脱敏；事件用 OneBot v11 标准信封并兼容 SnowLuma 旧名。
- **P0 验收数量**：A 13 + B 13 + C 4 + D 1 + E 0 + F 0 + G 12 = **43 个 P0**（总计 80 项：P0 43 / P1 22 / P2 15）。最关键 10 项：G01 零前置，G02 扫码状态机，A01/A02 私聊/群聊，G05 健康真实，G07 凭据安全，G15 全调用面无旁路，G16 敏感动作确认，G17 超时/未知结果，G04 多账号隔离；同级的 A05–A08 媒体与 G06 配置 `enabled` 为发布底线。
- **最严重的现有缺口**：默认 `legacy-snowluma` 与 SDK 前置；`qq.enabled` 死配置；`engine-bot`/LLBot/core 三套能力口径不一致且版本不绑账号；`core.health()` 默认健康/legacy connected 冒充登录；单账号 runtime 与多来源拼接 API；无确认/未知结果策略；MCP/桥接/贴图/语音旁路；QZone 仍无独立 provider。
