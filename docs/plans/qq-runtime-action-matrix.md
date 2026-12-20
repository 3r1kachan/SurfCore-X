# QQ 运行时动作 / 事件调用矩阵（WBS T0）

> 依据：`docs/reviews/qq-backend-contract.md`、`docs/plans/self-hosted-qq-protocol.md`（只读参考）+ 对当前源码的静态扫描。
> 扫描对象：`src/qq-runtime/{adapter,core,engine,engine-bot,external-onebot,mock,index,capabilities}.js`、`src/runtime/main.js`、`src/bridge/{console,voice,telemetry,sticker-store}.js`、`src/mcp-snowluma-safe.js`、`src/mcp-social.js`。
> 方法：按 `capabilities.js` 的 `ACTION_CAPABILITY_TABLE` 52 个 action 名逐一正则匹配字面量所在行，再由人工区分「调用点」「能力包装/通用包装」「方法映射」。**不含任何真实 token、消息或账号数据**。行号随源码变动可能漂移，改码后请重扫。

## 0. 分级口径（T1 已落地）

| 级别 | 含义 | 数量 | 默认状态 |
|---|---|---|---|
| `core` (CORE) | OneBot v11 标准动作；自研后端必须实现的部分 | 27 | `unknown`，只能经只读探测 / 显式 `allowUnknown` 成功才 `supported` |
| `common` (COMMON) | OneBot v11 常见扩展（消息历史、上传、群资料、戳一戳等）；多数实现有但非保证 | 13 | `unknown`，同上 |
| `snowluma` (SNOWLUMA) | **SnowLuma 专有扩展**（QQ 空间、收藏表情、自定义 ark、语音转写等），其它后端不得假设存在 | 12 | `unknown`，默认拒绝；`allowUnknown` 成功后可记 `observed supported` |

- 显式 `unsupported` 只来自：已知不支持证据（调用返回 `retcode 1404` / 业务失败「不支持」类）或调用方显式声明 `supportedActions` 的白名单之外。
- 超时 / 401 / 限流 / 畸形回包 / 断线 → 只能是 `unknown`（或无证据时保持原状），**不能算 supported，也不算 unsupported**。
- 写操作（发送、点赞、群管、资料修改、QZone、上传、撤回…）**永不自动探测**；`{probe:true}` 对写操作直接 `INVALID_ARGUMENT` 并提示只读名单；只有用户显式 `allowUnknown` 执行且明确成功才写入 `observed supported` 证据。
- 只读探测名单 `PROBE_SAFE_ACTIONS = ['get_login_info','get_status','get_version_info']`，均由无副作用接口构成；`refreshCapabilities()` 并发调用只发一份探测。
- 旧 `engine.capabilities` / `backend.capabilities` getter 仍是 `string[]`（当前为 supported 的动作名列表），新增结构化 `capabilitiesReport()` / `refreshCapabilities()` 单独提供三态、级别、来源、版本、证据。

## 1. 动作矩阵（按级别）

列说明：**门面归属**＝对外暴露的接口层；`EngineBot.onXxx`/`EngineBot.xxx()` 指 `src/qq-runtime/engine-bot.js` 给 bridge 用的 bot 兼容层，`qqEngine.request()` 指 `src/qq-runtime/engine.js` 的统一入口，`legacy getBot().request()` 指尚未切到 engine 的 SnowLuma SDK 直连路径。**优先级**：P0 = 自研后端首发必须；P1 = 首发后尽快；P2 = 可延后/仅 legacy。

### 1.1 CORE（27）

| 动作 | 门面归属 | 调用方（文件:行） | 优先级 | 备注 |
|---|---|---|---|---|
| `get_login_info` | qqEngine 内部探测 `engine.js:556`；EngineBot `getLoginInfo` `engine-bot.js:233` | `src/bridge/console.js:100`；`src/mcp-snowluma-safe.js:394,1465`；`src/mcp-social.js:229,258` | P0 | 只读探测白名单；启动/重连后用于建立账号证据 |
| `get_status` | EngineBot `getStatus` `engine-bot.js:234` | `src/runtime/main.js:1899,5029`；`src/bridge/telemetry.js:111,132,133`；`src/mcp-snowluma-safe.js:396` | P0 | 只读探测白名单；遥测/健康巡检，须容忍超时与断线 |
| `get_version_info` | EngineBot `getVersionInfo` `engine-bot.js:235` | （仅 engine-bot 映射，内部经 `refreshCapabilities` 探测） | P0 | 只读探测白名单；实现版本变化会使探测证据失效 |
| `get_friend_list` | EngineBot `getFriendList` `:253` | `console.js:113`；`mcp-social.js:311` | P1 | 只读 |
| `get_group_list` | EngineBot `getGroupList` `:256` | `main.js:1657`；`console.js:106`；`mcp-snowluma-safe.js:420`；`mcp-social.js:357` | P0 | 只读；启动发现群 |
| `get_group_info` | EngineBot `getGroupInfo` `:259` | `mcp-social.js:367` | P1 | 只读 |
| `get_group_member_info` | EngineBot `getGroupMemberInfo` `:271` | `console.js:155`；`mcp-snowluma-safe.js:1470` | P1 | 只读 |
| `get_group_member_list` | EngineBot `getGroupMemberList` `:265` | `console.js:139`；`mcp-snowluma-safe.js:449` | P1 | 只读；大群注意数据量 |
| `get_stranger_info` | EngineBot `getStrangerInfo` `:254` | `mcp-social.js:232,259` | P1 | 只读 |
| `get_msg` | EngineBot `getMessage` `:251` | `src/bridge/voice.js:439` | P0 | 只读；按 message_id |
| `get_forward_msg` | EngineBot `getForwardMessage` `:281` | `console.js:4330,4365` | P1 | 只读；合并转发 |
| `get_image` | EngineBot `getImage` `:277` | （仅 engine-bot 映射） | P2 | 只读；取图片文件/URL |
| `send_private_msg` | EngineBot `sendPrivateMessage` `:244`；engine-bot `:241` | `main.js:2738,2756`；`voice.js:353`；`sticker-store.js:155` | P0 | **写**；经通用 `sendAction` 包装（`main.js:2738/2756`，超时 15000/20000ms）；永不自动探测 |
| `send_group_msg` | EngineBot `sendGroupMessage` `:249` | `main.js:2738,2756,5477`；`voice.js:353`（超时 60000）；`sticker-store.js:155` | P0 | **写**；主链路，永不自动探测 |
| `send_msg` | EngineBot `sendMsg` `:239` | （仅 engine-bot 映射） | P1 | **写**；OneBot 通用发送（按 message_type 自动分流） |
| `send_like` | EngineBot `sendLike` `:305` | `mcp-social.js:289` | P1 | **写**；名片点赞，绝不自动探测 |
| `delete_msg` | EngineBot `deleteMessage` `:252` | （仅 engine-bot 映射；曾被旧表漏登记，T1 已补） | P1 | **写**（撤回） |
| `can_send_image` | EngineBot `canSendImage` `:236` | （仅 engine-bot 映射；旧漏登记，已补） | P2 | 只读兼容探测；不替代本地能力声明 |
| `can_send_record` | EngineBot `canSendRecord` `:237` | （仅 engine-bot 映射；旧漏登记，已补） | P2 | 只读兼容探测 |
| `set_group_ban` | EngineBot `setGroupBan` `:292` | `mcp-snowluma-safe.js:1520,1540` | P1 | **写**；群管（禁言单人） |
| `set_group_kick` | EngineBot `setGroupKick` `:295` | `mcp-snowluma-safe.js:1565` | P1 | **写**；群管（踢人） |
| `set_group_card` | qqEngine 直调（`mcp-social.js`） | `mcp-social.js:402` | P1 | **写**；群名片 |
| `set_group_leave` | qqEngine 直调 | `mcp-social.js:381` | P1 | **写**；退群/解散，破坏性，必须用户明确确认 |
| `set_group_whole_ban` | —（仅表中登记） | 当前无字面调用点（检索为 0） | P2 | **写**；群管全禁言，预留 |
| `set_group_admin` | —（仅表中登记） | 当前无字面调用点（检索为 0） | P2 | **写**；设/取消管理员，预留 |
| `set_friend_add_request` | qqEngine 直调 | `mcp-social.js:330` | P1 | **写**；处理好友申请 |
| `set_group_add_request` | qqEngine 直调 | `mcp-snowluma-safe.js:1619` | P1 | **写**；处理加群/邀请 |

### 1.2 COMMON（13）

| 动作 | 门面归属 | 调用方（文件:行） | 优先级 | 备注 |
|---|---|---|---|---|
| `get_group_msg_history` | qqEngine 直调 | `main.js:6619`；`mcp-snowluma-safe.js:478` | P0 | 只读；上下文回填，注意分页/限流 |
| `get_friend_msg_history` | qqEngine 直调 | `main.js:6619`（按会话类型分流） | P1 | 只读 |
| `get_group_system_msg` | qqEngine 直调 | `mcp-snowluma-safe.js:1580` | P2 | 只读；系统消息/通知 |
| `delete_friend` | EngineBot `deleteFriend` `:308` | `mcp-social.js:346` | P2 | **写**；破坏性，用户确认才发 |
| `upload_group_file` | qqEngine 直调 | `mcp-social.js:435` | P1 | **写**；群文件上传 |
| `upload_private_file` | qqEngine 直调 | `mcp-social.js:439` | P1 | **写**；私聊文件上传 |
| `set_qq_profile` | EngineBot `setQqProfile` `:311` | `mcp-social.js:255` | P2 | **写**；改资料 |
| `set_friend_remark` | EngineBot `setFriendRemark` `:302` | （仅 engine-bot 映射；旧漏登记，已补） | P2 | **写**；改备注 |
| `send_poke` | EngineBot `sendPoke` `:288` | `console.js:2946` | P1 | **写** |
| `group_poke` | EngineBot `groupPoke` `:283` | `console.js:2943` | P1 | **写**；与 `send_poke` 二选一按会话类型 |
| `friend_poke` | EngineBot `friendPoke` `:286` | （仅 engine-bot 映射） | P1 | **写** |
| `get_profile_like` | qqEngine 直调 | `mcp-social.js:300` | P2 | 只读 |
| `get_record` | —（表中登记） | 当前无字面调用点（检索为 0） | P2 | 只读；语音获取，预留 |

### 1.3 SNOWLUMA 专有扩展（12）— **不可假设存在，默认拒绝，不在任何自动探测名单**

| 动作 | 门面归属 | 调用方（文件:行） | 优先级 | 备注 |
|---|---|---|---|---|
| `fetch_ptt_text` | console 包装 `makeConsoleQqRpc`（`console.js:70-72`、`:889`）；qqEngine 直调 | `console.js:3399-3400`；`voice.js:493`（voice.js:357-358 为通用 resolveSend 包装，`action` 变量传入，可能含专有上传/发送类 action） | P2 | 语音转文字，SnowLuma 专有；`mcp-social.js`/`mcp-snowluma-safe.js` 亦有 createQQEngine 取数 |
| `fetch_face_entity` | EngineBot `fetchFaceEntity` `:279` | （仅 engine-bot 映射） | P2 | SnowLuma 专有表情实体 |
| `fetch_custom_face_detail` | legacy `getBot().request` 直连 | `sticker-store.js:61` | P2 | SnowLuma 专有；另有通用包装 `sticker-store.js:163-164` 走 qqEngine.request(action, params, {timeoutMs:15000}) |
| `add_custom_face` | legacy `getBot().request` | `sticker-store.js:216` | P2 | **写**；SnowLuma 专有 |
| `modify_custom_face` | legacy `getBot().request` | `sticker-store.js:90,226` | P2 | **写**；SnowLuma 专有 |
| `get_mini_app_ark` | qqEngine 直调 | `main.js:2771` | P2 | SnowLuma 专有 ark 生成；非 QQ 后端无对应 |
| `get_qzone_msg_list` | qqEngine 直调 | `mcp-social.js:90` | P2 | QZone 列表，SnowLuma 专有 |
| `get_qzone_msg_detail` | qqEngine 直调 | `mcp-social.js:107` | P2 | QZone 详情 |
| `send_qzone_msg` | qqEngine 直调（confirm=true 才真发） | `mcp-social.js:141` | P2 | **写**；QZone 发说说 |
| `delete_qzone_msg` | qqEngine 直调 | `mcp-social.js:157` | P2 | **写**；删说说 |
| `like_qzone` | qqEngine 直调 | `mcp-social.js:173` | P2 | **写**；点赞 |
| `comment_qzone` | qqEngine 直调 | `mcp-social.js:193` | P2 | **写**；评论 |

### 1.4 旧表遗漏、本轮 T1 补齐的 4 个 action（engine-bot 直接调用）

`can_send_image`（`engine-bot.js:236`）、`can_send_record`（`:237`）、`delete_msg`（`:252`）、`set_friend_remark`（`:302`）原先未在能力表登记，`engine-bot.js` 却按合法 `call('action')` 发出；未登记时会被 `core.request` 直接以 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY` 拒绝。现分别归入 CORE / CORE / CORE / COMMON（`delete_msg` 为写操作，`can_send_*` 只读但不在自动探测白名单，避免把「兼容探测」误当写许可）。

### 1.5 通用透传包装（不在字面量清单里，但会把任意 action 送进 qqEngine）

| 位置 | 包装 | 超时 | 说明 |
|---|---|---|---|
| `src/bridge/console.js:70-72,889` | `makeConsoleQqRpc({qqEngine,bot})` → `(action,params)=>qqEngine.request(action,params,{timeoutMs:8000})` | 8000ms | 控制台 RPC 入口；`console.js:3399-3400` 的 `fetch_ptt_text` 是已知专有点 |
| `src/bridge/voice.js:357-358` | `qqEngine.request(action, params, {timeoutMs:60000})` | 60000ms | 语音发送/上传通用包装，action 由调用方变量给出 |
| `src/bridge/sticker-store.js:163-164` | `qqEngine.request(action, params, {timeoutMs:15000})` | 15000ms | 表情 store 通用包装 |
| `src/runtime/main.js:2738/2743` | `qqEngine.request(action, params, {timeoutMs:15000})` | 15000ms | 通用发送包装（`send_private_msg`/`send_group_msg`） |
| `src/runtime/main.js:2756/2758` | `qqEngine.request(action, params, {timeoutMs:20000})` | 20000ms | 同上，另一分支 |
| `src/runtime/main.js:6625` | `qqEngine.request(action, params, {timeoutMs:15000})` | 15000ms | 消息历史（`get_group_msg_history`/`get_friend_msg_history`） |
| `src/qq-runtime/engine-bot.js` 的 `call(action,...)` | 统一 `engine.request` | 由 bot 调用方传 options | 所有 EngineBot 方法映射 |

> 这些透传入口意味着：**未在表内登记的未知 action 只能靠调用方 `allowUnknown` 显式放行**，否则一律 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`（带 `hint`）。新增 OneBot/自研方法时请同步在 `src/qq-runtime/capabilities.js` 登记。

## 2. 事件矩阵

| 事件（OneBot `post_type`/子类） | 门面归属 | 消费方 | 优先级 | 备注 |
|---|---|---|---|---|
| `message` + `message_type=private` | EngineBot `dispatchEvent` `engine-bot.js:75-76` → `onPrivateMessage` (`:205`) / `onMessage` (`:226`) | bridge 私聊处理 | P0 | 事件丢失/重复必须由自研后端保证幂等（夹具已测重复/乱序原样透传） |
| `message` + `message_type=group` | `engine-bot.js:77-78` → `onGroupMessage` (`:209`) / `onMessage` | bridge 群聊处理 | P0 | 同上 |
| `notice` 任意 `notice_type` | `engine-bot.js:79,83-84` → `onNotice(typeOrHandler, ...)` (`:213`) | bridge 通知处理（撤回、入群、禁言等） | P1 | 按 `notice_type` 精确或通配 `*` 分发 |
| `notice` 且 `notice_type='bot_status'`（SnowLuma 专有） | `engine-bot.js:80-81` → `onBotStatus` (`:222`) | SnowLuma 专属在线状态驱动 | P2 | **SnowLuma 专有事件，自研后端不得假设** |
| `meta_event` 心跳 / 生命周期 connect | `external-onebot.js`（`emit('event')` 透传 + `lastHeartbeatAt` 记录；连接/lifecycle 处理） | engine/health/`heartbeatStalled` | P0 | 心跳停但 TCP 仍在 → `BACKEND_DISCONNECTED`+`heartbeatStalled`，不计 supported |
| `onEvent` 原始全量事件 | `engine-bot.js:201` | 兜底观察者 | P1 | 对任意对象先分发原始事件（`:73`），再按类型分发 |
| 连接状态 `open`/`close` 边沿 | `engine-bot.js:89-94` `syncConnectedStatus` → `emitLifecycle('open'/'close',{code:1006,...})` | bridge 生命周期 | P0 | `engine.on('status')` 驱动；断线时能力报告作废回 unknown |
| 后端状态事件 `status` / `disconnect` / `reconnect` | `external-onebot.js` 发出 | `engine.js` 状态聚合 / engine-bot | P0 | 重连是新的连接实例：旧 observed 证据不跨连接泄漏，只读探测需重建 |

## 3. `qq.enabled` 现状与建议

- **现状（2026-12-20 静态检索）**：在 `src/**`、`scripts/**`、`plugins/**`（源码）中没有读取 `cfg.qq.enabled` / `qq.enabled` 的位置；唯一命中是 `desktop/renderer/bundle.js`（打包产物里的无关字符串）与 `docs/**` 文档。
- **风险**：配置项名存实亡，用户把它改成 `false` 不会停止 QQ 连接/自动重连/发送，属于「以为关了其实没关」的静默失效。
- **建议（不在本轮范围，交后续 WBS）**：
  1. 在 `createQQEngine` / `main.js` QQ 启动分支统一读取 `cfg.qq.enabled`；采用保守语义：`false` 才禁用，缺省/未设置保持旧行为（兼容现有配置）。
  2. 显式 `false` 时不启动后端、不自动重连、所有 `request` 返回结构化失败（建议码 `QQ_RUNTIME_DISABLED`，带可操作 `hint`：「在 config.json 把 qq.enabled 设为 true 或从设置页启用」），并在 UI 状态点可见。
  3. 不要用 `assumeCore/assumeCommon` 之类的隐式默认掩盖未启用状态；启用状态与能力状态分开报告。

## 4. 复扫方法（源码变动后）

```powershell
# 在 _dev/surfcore 下：按 ACTION_CAPABILITY_TABLE 匹配字面量所在行
node --input-type=module -e "import fs from 'node:fs'; import { ACTION_CAPABILITY_TABLE } from './src/qq-runtime/index.js'; for (const f of ['src/qq-runtime/engine.js','src/qq-runtime/engine-bot.js','src/runtime/main.js','src/bridge/console.js','src/bridge/voice.js','src/bridge/telemetry.js','src/bridge/sticker-store.js','src/mcp-snowluma-safe.js','src/mcp-social.js']) { const lines = fs.readFileSync(f,'utf8').split(/\r?\n/); lines.forEach((line,i)=>{ for (const m of line.matchAll(/['\"]([a-z][a-z0-9_]{3,})['\"]/g)) if (ACTION_CAPABILITY_TABLE[m[1]]) console.log(m[1]+' '+f+':'+(i+1)); }); }"
```

> 口径提醒：扫描结果包含 `call('action')` 的方法映射行、能力声明与通用包装里的字面量，不等于每一次都是真实网络调用；上表已在「门面归属」列区分。
