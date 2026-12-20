# 「自带 QQ 运行时」调研：SnowLuma 依赖面、合法路线对比与分阶段计划

> 调研日期：2026-12-19（Asia/Hong_Kong）。仓库：`_dev/surfcore`。
> 方法：**只读**代码与配置盘点；许可资料来自 `D:\SnowLuma\EULA.md`、GitHub API、NuGet 与公开文档。没有启动/停止任何服务，没有下载或运行任何 QQ 协议实现，没有发消息、没有改代码（本文件是唯一新增物）。
> 相关文档：`docs/plans/qq-tools-integration.md:13` 已确认 SnowLuma 是外部运行时、不是要打包的工具插件；本文只回答「QQ 协议运行时能不能自带、怎么带」。

---

## 0. 结论速览

1. **耦合只有三层**：① `@snowluma/sdk` 的 `SnowLumaWebSocketClient` 传输类（WebSocket 连 3001）；② 散落各处的直连 OneBot HTTP（`POST http://127.0.0.1:3000/{action}`，7 处左右）；③ 一批 OneBot v11 之外的**扩展 action 与扩展事件语义**（QZone、拍一拍、收藏表情、语音转写回读、`get_mini_app_ark`、`fetch_face_entity`、`status.good`、`bot_status` 等）。业务逻辑（社交/桥接/工具体系）本身是协议无关的。
2. **路线 A「打包 SnowLuma」不可行**。`D:\SnowLuma\EULA.md:41` §5.4 明确：未经著作权人**事先书面授权**，不得复制/再分发专有组件、不得并入第三方安装包、不得通过自动化脚本部署；`EULA.md:21` §2.2 规定公开发布修改版/衍生版及任何商业使用都需书面授权；`EULA.md:40` §5.3 禁止逆向/反编译/反汇编/绕过授权。仓库 `AGENTS.md:107` 也写死「SnowLuma：第三方专有运行时，不随仓库分发、不打包」。
3. **路线 B「随包内嵌一个现成开源 QQ 协议实现」目前没有一个可直接拍板的选项**（2026-12-19 核查）：NapCatQQ 主仓库已清空并写「Ending」，GitHub API `license: null`，文档站页脚「All Rights Reserved」；原 LLOneBot 插件仓已是 2024 年的个人 fork 快照（MIT、无 release），上游组织仓库重定向到 `LuckyLilliaDev/LuckyLilliaBot`（GPL-2.0，仍需 QQNT + LiteLoaderQQNT）；Lagrange.Core 是纯 C# 的 NTQQ 协议实现、不依赖 QQ 客户端，但**当前 master（v2）提供的是 Milky 协议而非 OneBot v11**，且仓库与 NuGet 包都**没有声明许可证**（`license: null`，无 LICENSE 文件）。三者还都涉及 QQ 平台条款/账号风控，且部分形态需要 NTQQ 客户端或 native 注入。
4. **推荐路线 C**：桌面**自带的是 OneBot v11 服务端（壳）+ 可插拔的 QQ 协议后端适配器（下称 QQEngine）**，而不是自带 QQ 协议实现本身。P0 把「服务端壳 + 后端适配器接口 + 自动发现/自动拉起用户**已安装**的后端 + 状态页与错误可见」做完；P1 才在拿到明确许可结论与用户拍板后选一个开源后端做打包验证（或维持「官方安装指引 + 一键检测/拉起」不捆绑）；P2 再做登录/二维码/账号管理 UI。
5. **必须说清的边界**：在不复制专有组件、不逆向 native 的前提下，**「免安装 SnowLuma 但直接复用它的 native QQ hook」做不到**；P0 做完也**不等于「什么都不用装」**——协议能力必须有来源：用户机器上已有的 OneBot 实现（SnowLuma / NapCat / LLOneBot / Lagrange 转接等），或将来随包且许可允许的开源后端。想把「QQ 登录 + 收消息」也完全做成我方自带，只有两条合法路：取得 SnowLuma 书面授权，或用许可清晰的开源协议实现（或长期自研协议，风险与成本最高）。

---

## 1. 现状：我方与 SnowLuma 的完整交互面

### 1.1 进程与端口拓扑（本机事实）

```text
DSH 会话 / 独立桌面 / MCP 进程
   ├─ mcp-snowluma-safe.js  (44 个 qq_* 工具) ──┐
   ├─ mcp-social.js         (20 个 QZone/资料/B站工具) ──┤
   │                                                    ├─(A) OneBot HTTP：POST http://127.0.0.1:3000/{action}
   │                                                    │    Authorization: Bearer <snowluma.accessToken>
   │                                                    └─(B) 桥接控制台 Agent API：http://127.0.0.1:3100/api/...
   ▼                                                         x-agent-token / x-console-token
桥接进程 src/runtime/main.js + src/bridge/*.js
   ├─ @snowluma/sdk SnowLumaWebSocketClient ──(C) OneBot WS ws://127.0.0.1:3001/ (Bearer ws accessToken)
   └─ 7 处直连 fetch ───────────────────────────(A) 同上（另一个 accessToken）
        │
        ▼
SnowLuma 运行时（D:\SnowLuma\index.mjs + native/*.dll|*.node，专有）
   ├─ 每账号一份 config/onebot_<QQ号>.json（端口、token 各自独立）
   ├─ WebUI：config/runtime.json → webuiPort 5099（代码默认 5100）
   └─ QQ native hook ── NTQQ
```

本机三个账号实例（端口按账号漂移，不能硬编码）：

| 账号配置文件 | OneBot HTTP | OneBot WS |
|---|---|---|
| `onebot_2015762209.json` | 3011 | 3010 |
| `onebot_2696532690.json` | 3000 | 3001 |
| `onebot_997525742.json` | 3021 | 3020 |

`D:\SnowLuma` 现有内容：`index.mjs`（约 12.2 MB）、`native/snowluma-win32-x64.dll`（414 KB）、`snowluma-win32-x64.node`（344 KB）、`websocket-win32-x64.node`（163 KB）、`ffmpegAddon.win32.x64.node`（6.8 MB）、`node.exe`（93.9 MB）、`launcher.bat`、`client/`、`package.json`（`@snowluma/runtime` 2.2.1，`license: "SEE LICENSE IN LICENSE"`，`engines.node "^24.22.1 || >=26.12.1"`）。目录下只有 `EULA.md`，没有 `LICENSE` 文件。QQ 协议能力来自原生 hook，不是 JS 可搬走的。

### 1.2 主传输：`SnowLumaWebSocketClient`

- `src/runtime/main.js:59`：`import { SnowLumaWebSocketClient, text } from '@snowluma/sdk';`（仓库依赖 `@snowluma/sdk` / `@snowluma/mcp` 均为 `^1.14.20`，`package.json`）。
- `src/runtime/main.js:8040-8044`：构造 `new SnowLumaWebSocketClient({ url: cfg.snowluma.wsUrl, accessToken: cfg.snowluma.accessToken || undefined, reconnect: true })`；`bot` 即主链路单例，向下贯穿 `sendToQQ`、工具、语音、贴纸等。
- 事件订阅（`src/runtime/main.js:8046-8100`）：
  - `bot.onPrivateMessage` / `bot.onGroupMessage`：过滤 `self_id` 回环（`:8049`、`:8053`），转 `handleIncoming('private'|'group', ...)`。
  - `bot.onNotice('notify', ...)`：拍一拍（`:8057-8059` → `handlePokeNotice`）。
  - `bot.onEvent(...)` 旁路：任意事件算上游存活；`meta_event/heartbeat` 读 `status.good`（SnowLuma 自评 `online && receiveHealthy`，`main.js:8064-8067`）、`status.online`，写健康账本 `reportSnowlumaHealth()`（`:8069-8081`）。
  - `bot.onBotStatus(...)`（SnowLuma 1.14.17+ 扩展事件）：`sub_type === 'online' | 'offline'` 更新账号在线态（`:8090-8100`）。
- 重连与**双 token 自愈**（`src/runtime/main.js:8140-8207`）：
  - 现象：SDK 重连用构造时的 token；换 QQ 账号后 token 变了 → 一直 1006。处理：每次重连失败调用 `discoverSnowLumaConnection()`（`:8251`），分别热更新 `bot.url`、`bot.accessToken`（WS，3001）与 `cfg.snowluma.accessToken`（HTTP，3000），不一致就写回 `config.json`（`:8174-8177`、`:8199`、`:8207`）。
  - 断线健康：`:8265-8273` 记录 `snowlumaHealth.downReason`，15 秒内恢复不记 L2、不弹「通道断开」；`:8290-8299` 首次连接失败不阻塞桥接启动，后台重连。
- token 发现（`src/snowluma-conn.js`）：
  - `snowLumaHomeCandidates`（`:27`）解析 `cfg.snowluma.homeDir / launcherPath / SNOWLUMA_HOME`，兼容「根目录」与「app 目录」。
  - `readOneBotTokens(homeDir)`（`:56-85`）：扫描 `<home>/config/onebot_<uin>.json`，取 `networks.httpServers[0]` 与 `networks.wsServers[0]` 的 `accessToken/host/port`，按 uin 排序。**HTTP 与 WS token 不同**。
  - `probe(baseUrl, token, timeoutMs)`（`:95-113`）：`POST {baseUrl}/get_login_info`，要求 `status === 'ok' && retcode === 0`。
  - `discoverSnowLumaConnection`（`:121`）：候选 token 逐个 probe，返回 `{ ok, token, baseUrl, self, source, tried }`；换账号免手改配置。
  - `persistToken(cfgPath, newToken)`（`:195`）与 `persistSnowLumaEndpoint(cfgPath, { accessToken, wsUrl, httpUrl })`（`:208`）：写回 `config.json`。
- 传输类还提供了 `bot.request(action, params)`（WS 请求/响应透传）与语义化方法 `getLoginInfo / getImage / fetchFaceEntity / getMessage / getGroupInfo / getGroupMemberInfo / getGroupMemberList / sendGroupMessage / sendPrivateMessage / onNotice / onBotStatus / onEvent / connect / close`。

### 1.3 出站与查询：所有直连 HTTP 调用点

所有直连都遵循同一约定：`POST {httpUrl}/{action}`，`content-type: application/json`，可选 `Authorization: Bearer <cfg.snowluma.accessToken>`，响应要求 `status === 'ok' && retcode === 0`，取 `data`。`httpUrl` 默认 `http://127.0.0.1:3000`。HTTP 426 时提示「可能指向了 WS 端口」（`sticker-store.js:174`、`voice.js:369`）。

| # | 函数 / 调用点 | 端点 / action | 方向 | 用途与超时 | 失败处理 |
|---|---|---|---|---|---|
| 1 | `onebotSend` `src/runtime/main.js:2712` | `send_private_msg` / `send_group_msg` | 出站发送 | 文本 + reply/at 段（`text` 由 SDK 生成） | HTTP 非 2xx 或 retcode 非 0 → 抛错；`:2727` 给 426 提示 |
| 2 | `onebotSendSegments` `main.js:2743` | 同上 | 出站发送 | 任意消息段（卡片等） | 同上 |
| 3 | `get_mini_app_ark` `main.js:2770` | `get_mini_app_ark` | 出站（生成卡片） | B 站小程序卡片 `{type:'bili',title,desc,picUrl,jumpUrl}` | 读 `body.data.data`；appid 硬编码在 SnowLuma（`:2761` 注释），迁移时需替换/降级 |
| 4 | `probeOneBotSendable` `main.js:5037` | `get_status` | 工具查询/探活 | 早安等定时发送前探活；3 s；`online !== false && good !== false`（`:5049-5052`） | 任何异常 → `false` |
| 5 | `sendGroupWithAt` `main.js:5497` | `send_group_msg` | 出站发送 | 群聊主动搭话 `[at, text]`；20 s | 抛错并记 `lastSendFailed` |
| 6 | `fetchOneBotHistory` `main.js:6647` | `get_friend_msg_history`（`{user_id,count}`） / `get_group_msg_history`（`{group_id,count}`） | 工具查询 | 重连后补历史；15 s；读 `data.messages` | 404/405/unsupported → 记 `historyApiUnsupported` 并**永久跳过**，仅日志不致命（`:6659-6670`） |
| 7 | `sendVoiceV2` `src/bridge/voice.js:358` | `send_private_msg` / `send_group_msg` | 出站发送 | `message:[{type:'record',data:{file:绝对路径}}]`；60 s | 抛错带 426 提示（`:368-370`） |
| 8 | `verifyVoiceMessageSent` `voice.js:433` | `get_msg` | 工具查询 | 回读消息确认 `record` 段落地 | 返回未确认 |
| 9 | 语音转写回读 `voice.js:482`、`src/bridge/console.js:3146` | `fetch_ptt_text` `{message_id:String}` | 工具查询 | `data.text`；30 s；仅 readback 可选 | 只记日志，不影响已发送（`:493-495`） |
| 10 | `sendStickerV2` `src/bridge/sticker-store.js:163` | `send_private_msg` / `send_group_msg` | 出站发送 | `[text?, at?, image{file:'base64://...'}]`；15 s；先本地安全下载再转 base64（`:146-153`） | 抛错带 426 提示 |
| 11 | `telemetry` `src/bridge/telemetry.js:109-123` | `get_status` | 工具查询/健康 | 读 `data.good`、`data.online`，`noteReceiveHealth` | `good` 可为 undefined |
| 12 | `greeting` `src/bridge/greeting.js:40,97` | `get_friend_list` / 探活 | 工具查询 | 早安对象列表；发送前探活 | — |
| 13 | 控制台拍一拍 `src/bridge/console.js:2689,2692` | `group_poke {group_id,user_id}` / `send_poke {user_id}` | 出站 | `/api/socialV2/send-poke` 入口（`:2628`） | 透传结果 |
| 14 | 合并转发 `console.js:4070,4105` | `get_forward_msg {id}` | 工具查询 | 读合并转发内容 | 透传 |
| 15 | 唤醒/告警 `console.js:1358-1359,4669` | `bot.sendGroupMessage/sendPrivateMessage` | 出站发送 | 控制台文本、记忆卡告警 | 透传 |
| 16 | 发现探针 `src/snowluma-conn.js:95-113` | `get_login_info` | 工具查询 | token 试错 | 失败返回 null |

> `onebotSend` / `onebotSendSegments` 的发送前检查（CQ 转义、允许名单、串行队列）在 `src/bridge.js` 调用侧；迁移时必须保留，不要只换底层的 fetch。

### 1.4 通过 `bot.request(...)` / SDK 语义方法使用的 action

| 调用点 | action | 方向 | OneBot 分类 | 缺失影响 |
|---|---|---|---|---|
| `main.js:1627` `pruneStaleGroupSessions` | `get_group_list` | 查询 | v11 标准 | 已退群会话不会被清理（可降级） |
| `mcp-snowluma-safe.js:389,1460` | `get_login_info` | 查询 | v11 标准 | 登录态/账号显示失效（**必须**） |
| `:391` | `get_status` | 查询 | v11 标准 | 健康/在线态（**必须**） |
| `:415,356` | `get_group_list` | 查询 | v11 标准 | 群列表工具不可用（**必须**） |
| `:444` / `bot.getGroupMemberList` | `get_group_member_list` | 查询 | v11 标准 | 成员列表（需要） |
| `:473` / `bot.getGroupMemberInfo` | `get_group_msg_history` / `get_group_member_info` | 查询 | 扩展 / v11 | 历史与外号（可降级） |
| `:1515,:1535` | `set_group_ban` | 出站/管理 | v11 标准 | 禁言工具失败 |
| `:1560` | `set_group_kick` | 出站/管理 | v11 标准 | 踢人工具失败 |
| `:1575` | `get_group_system_msg` | 查询 | 扩展（go-cqhttp 系） | 入群申请列表不可用 |
| `:1614` | `set_group_add_request` | 出站/管理 | v11 标准 | 处理入群申请失败 |
| `mcp-social.js:329,345` | `set_friend_add_request` / `delete_friend` | 出站/管理 | v11 标准 / 扩展 | 好友申请/删好友（可用去重/降级） |
| `mcp-social.js:380,401` | `set_group_leave` / `set_group_card` | 出站/管理 | v11 标准 | 退群/改名片 |
| `mcp-social.js:434,438` | `upload_group_file` / `upload_private_file` | 出站发送 | 扩展（go-cqhttp 系） | 发文件不可用（可降级） |
| `mcp-social.js:228,231,258` | `get_stranger_info` | 查询 | v11 标准 | 查陌生人资料 |
| `mcp-social.js:254` | `set_qq_profile` | 出站/管理 | 扩展 | **SnowLuma 上是空实现**（源码注释 `mcp-social.js:255-269`：返回 ok 不落地），靠回读核对；迁移时应明确 `capabilities:false` |
| `mcp-social.js:172,192` | `like_qzone` / `comment_qzone` 等 QZone | 出站/管理 | **SnowLuma 专有** | 见 §1.6 |
| `mcp-snowluma-safe`/`console`/`voice`/`main` SDK 方法 | `get_msg`、`get_image`、`get_forward_msg`、`get_friend_list`、`get_group_info`、`get_group_member_info`、`send_like` 等 | 查询/发送 | v11 标准 | 按功能 |
| 同上 | `fetch_face_entity`、`fetch_custom_face_detail`、`add_custom_face`、`modify_custom_face`、`fetch_ptt_text`、`get_mini_app_ark`、`group_poke`、`send_poke`、`friend_poke` | 查询/发送 | **SnowLuma 扩展** | 见 §1.6 |

### 1.5 入站事件面（我方实际消费的字段）

| 事件 | 消费点 | 依赖字段 / 语义 |
|---|---|---|
| `message/private` | `main.js:8046-8051` | `post_type=message`, `message_type=private`, `self_id`, `user_id`, `message[]`, `raw_message`, `sender`, `message_id`, `time`；自定义方法 `onPrivateMessage` |
| `message/group` | `main.js:8052-8056` | `post_type=message`, `message_type=group`, `group_id`, `user_id`, `self_id`, `sender.user_id/card/nickname/role`, `message[]`, `raw_message`, `message_id`, `seq`（用于去重/回读） |
| `message_sent` | 配置 `reportSelfMessage:false`，但代码仍自行过滤 `self_id` 回环（`main.js:8049,8053`） | 后端若上报自发消息，必须可被过滤 |
| `notice/notify`（poke） | `main.js:8057-8059` → `handlePokeNotice` | `notice_type=notify`, `sub_type=poke`, `target_id`, `group_id`, `user_id`, `self_id` |
| `meta_event/lifecycle` | 通用 `onEvent` 旁路 | `post_type=meta_event`, `meta_event_type=lifecycle` |
| `meta_event/heartbeat` | `main.js:8070-8081` | `status.online`（bool）、`status.good`（bool；SnowLuma 语义 = QQ→hook→协议端接收链路自评）、`interval` |
| `notice/bot_status` | `main.js:8090-8100` | **SnowLuma 扩展**：`sub_type=online|offline`；无此事件的实现只是加分项缺失 |
| 其余事件 | `noteUpstreamPacket` 只计数 | 任意 `post_type` 都算上游存活 |
| `request/*` | 通过 `get_group_system_msg`/工具轮询，不依赖推送 | — |

**消息段**：我方发送用到 `text`、`at`、`reply`、`image`（`file` 支持 `base64://`）、`record`（后端需能读取本机绝对路径或我方改写为 `base64://`，这是迁移时最易踩的兼容点）。接收侧解析依赖 `message[]` 段（`image` 的 `url`/`file`、`face` 的 id 等），详见 `src/bridge/sticker-store.js:186-235` 与 `main.js` 的 `fetchOneBotImage` / `fetchFaceMedia`。

### 1.6 需要实现 / 适配的 action 全表（按兼容等级）

**A. OneBot v11 核心（协议端必须具备）**
`get_login_info`、`get_status`、`get_version_info`、`get_friend_list`、`get_group_list`、`get_group_info`、`get_group_member_info`、`get_group_member_list`、`get_stranger_info`、`get_msg`、`get_forward_msg`、`get_image`、`send_private_msg`、`send_group_msg`、`send_msg`、`send_like`、`set_group_ban`、`set_group_kick`、`set_group_card`、`set_group_leave`、`set_friend_add_request`、`set_group_add_request`、`set_group_whole_ban`/`set_group_admin`（工具面暂未直用，但属于核心集）。

**B. 常见扩展（go-cqhttp / NapCat / LLOneBot 多数实现，不算 v11 核心）**
`get_group_msg_history`、`get_friend_msg_history`、`get_group_system_msg`、`delete_friend`、`upload_group_file`、`upload_private_file`、`set_qq_profile`、`send_poke`、`group_poke`、`friend_poke`、`get_profile_like`、`get_record`（若用标准录音接口替代 SnowLuma 的 `fetch_ptt_text`）。

**C. SnowLuma 专有 / 高风险扩展（别家大概率没有；必须做成可选能力并明确降级）**

| action | 使用点 | 无此能力时的降级 |
|---|---|---|
| `fetch_ptt_text` | `voice.js:482`、`console.js:3146` | 语音仍发出，`readback=null`；回读校验可退化为 `get_msg` 查 `record` 段 |
| `fetch_face_entity` | `bot.fetchFaceEntity`（main / sticker 收藏） | 收藏 QQ 小黄脸改走 `face` 段原始字段或失败提示 |
| `fetch_custom_face_detail` / `add_custom_face` / `modify_custom_face` | `sticker-store.js:60,89,211,221` | 收藏表情只读本地 `state/` 库，禁用云端收藏/备注 |
| `get_mini_app_ark` | `main.js:2770` | B 站卡片退化为普通链接文本 |
| `group_poke` / `send_poke` / `friend_poke` | `console.js:2689,2692` | 明确返回「后端不支持拍一拍」 |
| `get_profile_like` | `mcp-social.js:299` | 不提供「收到的赞」 |
| `get_qzone_msg_list`、`get_qzone_msg_detail`、`send_qzone_msg`、`delete_qzone_msg`、`like_qzone`、`comment_qzone` | `mcp-social.js:89,106,140,156,172,192` | 整个 QZone 工具组标记不可用（或保留给 SnowLuma 后端独占） |
| `get_mini_app_ark` 内 appid | `main.js:2761` 注释：appid 写死在 SnowLuma | 只能是近似替代或走已有链接 |

> 结论：**OneBot v11 核心 + 常见扩展**覆盖了「聊天、群管理、资料、文件」绝大部分；SnowLuma 专有的 QZone / 收藏表情 / 拍一拍 / 语音回读 / 迷你卡片是「换后端就降级」的能力。产品上应做**能力协商**，而不是假定所有后端全都能。

### 1.7 控制面：`mcp-snowluma-safe.js`（在我们仓库内，不是 SnowLuma 自带的 MCP）

两条通道：

1. **OneBot HTTP**：`getOneBotConfig()` 读 `cfg.snowluma.httpUrl`（默认 `http://127.0.0.1:3000`）+ `cfg.snowluma.accessToken`（`src/mcp-snowluma-safe.js:54-60`）；`onebot(action, params)` 在 `:88-105` 做 `POST {httpUrl}/{action}`、15 s、校验 `status/retcode`，HTTP 426 提示检查端口。用于 `qq_send_file`（`upload_*_file`）、`qq_profile/qq_set_profile/qq_send_like`、`qq_groups/qq_group_info/qq_set_card/qq_leave_group/qq_friends/qq_friend_request/qq_delete_friend` 等。
2. **桥接控制台 Agent API**：`agentApiBase()` 读 `cfg.consolePort`（默认 **3100**，`:108-111`）；`readConsoleToken()` 优先 `config.json` 的 `consoleToken`，其次 `state/console-token`（`:112-185` 附近），请求头 `x-agent-token` / `x-console-token`。路径（见该文件 `:292-1080`）：`/api/status`（模式探测）、`/api/send/group`、`/api/send/reply`、`/api/send/private`、`/api/socialV2/{prompt, unread, snapshot, recent, state, mark-read, close, wake-config, send-burst, send-message, send-poke, wait, feedback, my-recent, message-detail, active-members, memory-append, memory, memory-remove, memory-clear}`、`/api/images/message` 等。

该 server 注册 **44 个 MCP 工具**（源码静态计数；与 `docs/plans/qq-tools-integration.md:37` 一致）：`qq_status, qq_list_groups, qq_get_group_members, qq_get_group_history, qq_send_group_message, qq_reply, qq_send_private_message, qq_get_prompt, qq_get_unread_messages, qq_get_context_snapshot, qq_get_recent_messages, qq_social_state, qq_mark_read, qq_close_conversation, qq_set_wake_config, qq_send_burst, qq_send_message, qq_send_poke, qq_wait_for_messages, qq_report_feedback, qq_get_my_recent_messages, qq_get_message_detail, qq_get_active_members, qq_memory_append, qq_memory_query, qq_memory_remove, qq_memory_clear, qq_get_message_images, qq_list_stickers, qq_get_sticker_image, qq_send_sticker, qq_collect_sticker, qq_send_voice, qq_list_voices, qq_get_self_image, qq_sticker_note, qq_set_sticker_remark, qq_get_forward_msg, qq_group_admin_status, qq_mute_member, qq_unmute_member, qq_kick_member, qq_join_requests, qq_handle_join_request`。

**关键判断**：这 44 个工具的大多数读写的是**桥接内存态**（`/api/socialV2/*`），而桥接内存态只依赖「事件进、消息出」。**只要 QQEngine 保持同样的 OneBot 线协议与事件形状，工具层与桥接控制台几乎不用改**。

### 1.8 `src/mcp-social.js`（QZone / 资料 / 群管理 / 文件 / B站）

- `call(action, params)`（`:35-49`）：`POST ${cfg.snowluma.httpUrl||'http://127.0.0.1:3000'}/${action}`，Bearer `cfg.snowluma.accessToken`，20 s 超时，校验 `status==='ok' && retcode===0`，取 `data`。
- 用到 action：`get_login_info`（`:228,257`）、`get_stranger_info`（`:231,258`）、`get_profile_like`（`:299`）、`get_friend_list`（`:310`）、`set_friend_add_request`（`:329`）、`delete_friend`（`:345`）、`get_group_list`（`:356`）、`get_group_info`（`:366`）、`set_group_leave`（`:380`）、`set_group_card`（`:401`）、`upload_group_file`（`:434`）、`upload_private_file`（`:438`）、`set_qq_profile`（`:254`）、QZone 六个 action（`:89,106,140,156,172,192`）。
- 该 server 的 20 个工具：`qzone_list, qzone_detail, qzone_post, qzone_delete, qzone_like, qzone_comment, qq_profile, qq_set_profile, qq_send_like, qq_my_likes, qq_friends, qq_friend_request, qq_delete_friend, qq_groups, qq_group_info, qq_leave_group, qq_set_card, qq_send_file, memory_impressions, bili_cli`。

### 1.9 SnowLuma 配置字段（已脱敏）

`<SnowLuma>/config/onebot_<QQ号>.json`（三个文件结构一致，约 930 B）：

```jsonc
{
  "mode": "snapshot",
  "networks": {
    "httpServers": [{
      "name": "http-default",
      "accessToken": "<43 字符，脱敏********>",
      "messageFormat": "array",
      "reportSelfMessage": false,
      "host": "127.0.0.1",
      "port": 3000,
      "path": "/",
      "enableWebSocket": false
    }],
    "wsServers": [{
      "name": "ws-default",
      "accessToken": "<43 字符，与 HTTP 不同，脱敏********>",
      "messageFormat": "array",
      "reportSelfMessage": false,
      "host": "127.0.0.1",
      "port": 3001,
      "path": "/",
      "role": "Universal"
    }]
  },
  "statusCommand": { "enabled": true, "swallow": false, "cooldownSeconds": 5, "trigger": "#sl" },
  "historySync": { "enabled": false },
  "notifications": { "channelIds": [] }
}
```

- 我方假设：`messageFormat: "array"`（代码全程消费 `message[]`）；`reportSelfMessage:false` 但代码仍自行过滤自身消息。
- `D:\SnowLuma\config\runtime.json`：`webuiPort: 5099`、`webuiHost: "127.0.0.1"`、`webuiTls.enabled: false`、`hookAutoLoad: false`、`logMaxTotalMb: 1024`、`logRetainDays: 7`、`logPerUin: false`。
- 注意：服务器插件里 `snowLumaWebui` 的默认端口写的是 **5100**（`plugins/SurfCore-X/lib/index.js:1655-1666`），本机 runtime.json 是 5099 —— 状态页若读取，应以 runtime.json 为准，不能假设固定端口。

### 1.10 现有启动代码与审计约束

- `_dev/surfcore/AGENTS.md:107`：SnowLuma「不随仓库分发、不打包；本程序只探测、不部署（EULA §5.4）」。
- `scripts/test-audit-setup-guards.mjs:56-85`：断言 `mcp-host-server.js` 不得出现 `spawn(`、`execFileSync`、`taskkill`、`child_process`；不得再注册 `start_snowluma`/`stop_snowluma`（2026-09-20 已从 MCP host 移除）；`config.example` 不得有 `allowProcessControl`；必须保留 `snowluma_status`；根 `package.json` 的 license 必须为 `MIT`。
- **但插件侧仍有「只打开本机已安装程序」的启动代码**（默认关闭、用户显式开启且点击才执行）：
  - `plugins/SurfCore-X/lib/index.js:1616-1644`：`resolveSnowLumaLauncher` 找 `app/launcher.bat`、`launcher.bat`、`SnowLuma.exe`；需 `snowluma.allowLaunch` 为真。
  - `:1655-1666`：`snowLumaWebui` 读 runtime.json 的 `webuiPort`。
  - `:2267-2288`：`snowlumaLaunchSpec` 取 `snow.homeDir`（默认 `D:\SnowLuma`），优先 `launcherPath/launcher.bat`，否则 `node.exe index.mjs`；`:2291-2313` 用 `hide-console.ps1` 隐藏窗口。
  - `tools/launch-services.mjs:17-20`、`start-all.vbs`、`tools/snowluma-silent.vbs` 走 SnowLuma 自带 `node.exe index.mjs` / `launcher.bat`。
- **合规含义**：用户在自己机器上运行自己装的 SnowLuma，和我方把 SnowLuma 放进安装包、或由我方自动化脚本去**部署**它，是两回事。前者可以做，后者碰 §5.4。新的 starter 必须继续保持「只拉起已安装的组件、由用户显式触发、不下载不部署、不复制文件」；MCP host 的「无进程控制」护栏不要破坏——自动拉起应放在桌面主进程/插件侧，并补审计断言。

---

## 2. 路线对比

### 2.1 评价维度

合法可分发 ｜ 用户是否还要另装东西 ｜ 是否依赖 QQ NT 客户端或 native 注入 ｜ Windows 体积 ｜ OneBot v11 兼容度 ｜ 维护/风控 ｜ 我方改造量 ｜ 回滚难度。

### 2.2 路线 A：打包 SnowLuma —— 不可行

**结论**：不取得著作权人书面授权就不行；即使技术上能打包，也不能做。

需要书面授权的具体点（逐条对上 EULA）：

1. **复制、再分发专有组件**：`native/*.node`、`*.dll`（`snowluma-win32-x64.dll`、`ffmpegAddon.win32.x64.node` 等）以及 `index.mjs` 内的实现。EULA §5.1 把上述文件列为专有组件（`EULA.md:38`）；§5.4 禁止复制、修改、单独再分发、再许可（`EULA.md:41`）。把整个目录拷贝进安装包 = 复制 + 再分发。
2. **并入第三方安装包**：§5.4 原文「将其并入第三方安装包或 Docker 镜像……均须事先取得书面授权」（`EULA.md:41`）。桌面安装程序/便携包都属于第三方安装包。
3. **通过自动化脚本部署**：§5.4 同一句。即使不捆绑、改为安装时下载，或由我方 starter/安装脚本自动解压部署，也落在这一条。
4. **修改/衍生**：若为了去端口硬编码、改 token 自愈、改 `appid` 写死（`main.js:2761`）、加登录 UI 而 patch `index.mjs`，则触及源码许可的非商业限制与衍生发布条款（§2.2，`EULA.md:21`）；商业使用一律需另行书面授权。
5. **不得逆向/绕过**：想复刻它的 native hook 或激活逻辑会撞 §5.3（`EULA.md:40`），不要做。

若未来要谈授权，授权书至少要覆盖：再分发/并入安装包/随桌面分发、自动化安装与启停、修改与衍生、是否商业、分发地域与期限、是否允许 sublicense、是否需保留署名与 EULA、费用。另需核对 `ffmpegAddon`、`sqlite3` 等第三方组件本身的开源许可与通知义务（本机 `native/LICENSE.sqlite3` 存在）。**在拿到这份书面授权前，路线 A 只能停留在「探测本机已安装的 SnowLuma 并连接」，即现状。**

可行性：技术上「能跑」，法律上「不能发」。只适合作为**已有 SnowLuma 用户的兼容后端**保留。

### 2.3 路线 B：内嵌开源 QQ 协议实现

核查时间 2026-12-19。以下均为公开仓库事实；许可证状态可能随时变化，动手前必须复核到**具体 tag/commit**。

| 项目 | 定位与依赖 | 许可证（当日核查） | OneBot v11 兼容 | 维护状态 | Windows 打包判断 |
|---|---|---|---|---|---|
| **NapCatQQ**（`NapNeko/NapCatQQ`） | 基于 NTQQ 的协议端框架；官网页称「天生无头……不依赖 Electron」 | **未声明**：GitHub API `license: null`，`main` 无 LICENSE 文件，文档站页脚「NapNeko All Rights Reserved」 | 强（OneBot 11 是其核心卖点）；扩展（拍一拍、历史、赞等）覆盖度高；QZone 等专有接口不一定有 | **主仓库已清空**：`size: 1`、`README` 只有「Ending / 到这里告一段落」，无 tag/release；`pushed_at 2026-11-12` | **不建议**：无明确再分发许可 + 上游停止 |
| **LLOneBot** | LiteLoaderQQNT 插件（`saferabbit/LLOneBot` README：「使你的 NTQQ 支持 OneBot11」）→ 需 **QQNT 客户端 + LiteLoaderQQNT 注入**；LiteLoaderQQNT 为 MIT（`LiteLoaderQQNT/LiteLoaderQQNT` 的 LICENSE） | 现上游 `LLOneBot/LLOneBot` 重定向到 `LuckyLilliaDev/LuckyLilliaBot`，**GPL-2.0**（`pushed_at 2026-12-19`，TypeScript，4.1k stars）；`saferabbit/LLOneBot` 是 2024-04-17 的 **fork 快照**，MIT、0 release、0 star，**不是可用的现行发布源** | 强（HTTP/WS 双向、群管理、文件、拍一拍等）；但以该仓当前文档为准 | 上游活跃；但已从「插件」演化为跨平台 bot 框架，部署形态变了 | 可打包但需处理 **GPL-2.0 义务**；仍需 QQNT + 注入，杀软/QQ 更新风险 |
| **Lagrange.Core**（`LagrangeDev/Lagrange.Core`） | 纯 C# 的 NTQQ 协议实现（NuGet `Lagrange.Core` 2.1.4，依赖 `Lagrange.Proto`）；**不注入 QQ 客户端、无需装 QQ**；可嵌入 .NET 或 NativeAPI；需要 .NET 运行时/自包含发布 | **未声明**：GitHub API `license: null`；`master` 目录无 LICENSE；NuGet nuspec 无 license 表达式。**默认不可再分发，需联系作者** | **低（v2）**：当前 master 是 v2，提供的是 **Milky** 协议（`Lagrange.Milky`）与库 API；v1 已 sunset，OneBot 11 适配不在当前 master | 活跃（`pushed_at 2026-12-09`，3.1k stars），但 v2 仍 beta 版本号 | **不建议直接打包**：许可不明 + 需要另写 OneBot 适配层；纯协议无客户端是优势，但登录/风控由自己承担 |
| （参考）LiteLoaderQQNT | QQNT 插件加载器，MIT | MIT | 非协议端，只是注入器 | 活跃 | 只能作为 LLOneBot 依赖；注入本身有账号/条款风险 |

**路线 B 小结**：
- 若「随包分发」：目前没有一个同时满足「许可清晰允许再分发 + 现行维护 + OneBot v11 现成 + 部署简单」的项目。最接近的是 LLOneBot（GPL-2.0、需 QQNT + 注入），但它从 MIT 插件变成 GPL-2.0 框架这件事本身需要法务确认我们打包/修改后要承担的源码开放义务。
- 若「不随包、只提供官方安装指引 + 自动发现/拉起用户自己装的」：三者都可以作为外部后端接入（Lagrange 需自身带 OneBot 网关或我方写 Milky→OneBot 桥），许可上我们只是互操作，不复制代码。
- 所有方案都受 QQ 平台条款和风控影响（SnowLuma 的 EULA §3.6 也提示非官方协议工具可能导致账号风险）。不能承诺账号不被风控。
- 体积粗估（需实测）：LLOneBot 插件本体几 MB～几十 MB，但 QQNT 客户端约数百 MB；Lagrange.Core 自包含 .NET 发布约 60–100 MB 量级（未实测，P1 实测）；SnowLuma 本机约 107 MB（index.mjs + node.exe + native，未含 client 资源）。

### 2.4 路线 C（推荐）：桌面内置 OneBot v11 服务端壳 + 可插拔 QQ 协议后端

**定位**：我方「自带」的是**协议网关与控制面**，不是 QQ 协议实现。它与既有架构最顺：现在桥接、MCP、工具全都是围绕「OneBot HTTP+WS」写的，把它们从「SnowLuma 的客户端」翻转为「QQEngine 的客户端」，桥接侧改动面最小，而且换后端不动上层。

```text
                     ┌──────────────────────── 桌面/桥接进程（我方） ───────────────────────┐
 mcp-snowluma-safe ──┤ OneBot HTTP server (127.0.0.1:3000) │ WS server (127.0.0.1:3001)       │
 mcp-social ─────────┤  - Bearer token / 回环绑定 / 限流     │  - 事件推送 + action 请求/响应    │
 桥接控制台 3100 ────┤  - {action} 路由 → BackendAdapter     │  - echo 关联、heartbeat          │
 工具 / 5 个 UI 页面 ┤ QQEngine 核心：能力协商、健康状态、错误码、日志脱敏、账号绑定             │
                     └───────────────┬──────────────────────────────┬──────────────────────────┘
                                     │ BackendAdapter（可插拔）       │ 状态/诊断/启停（控制台）
              ┌──────────────────────┼──────────────────────┐        ▼
              ▼                      ▼                      ▼   状态页 + 安装指引 + 错误卡片
   ExternalOneBotBackend      MockBackend（测试）      EmbeddedBackend（P1 之后，需许可）
   （用户已装的 OneBot 实现：  内存编造事件/消息       NapCat/LLOneBot/Lagrange 等，后续评估
    SnowLuma / NapCat /       用于回归与兼容性矩阵
    LLOneBot / Lagrange 网关）  CI 全绿的基础
   - 主动连它的 HTTP/WS，或     BackendAdapter 契约：
     由它反向连我（按配置）      start()/stop()/health()/login()/request(action,params)/on('event')
```

**分层原则**：
1. **对上层（桥接/MCP/工具）稳定**：OneBot v11 线协议不变，事件形状不变，扩展 action 通过能力位暴露。
2. **对下层可换**：`BackendAdapter` 是唯一知道「后端是谁」的地方；`ExternalOneBotBackend` 初版只做 OneBot 客户端（连接用户已运行/可拉起的后端）。这样不需要先有开源后端内嵌就能上线并验收。
3. **不做的事**：不复制 SnowLuma 文件、不改它的 native、不逆向、不自动下载/部署第三方协议端。自动启动仅限「用户已安装、本机路径存在、用户显式开启」。

#### 2.4.1 需要实现的端点清单（QQEngine 对外）

**HTTP（`POST /{action}`，`messageFormat: array`，返回 `{status:'ok', retcode:0, data, echo?}` / `{status:'failed', retcode, wording, data}`）**

- P0 必做：`get_login_info`、`get_status`、`get_version_info`、`get_friend_list`、`get_group_list`、`get_group_info`、`get_group_member_info`、`get_group_member_list`、`get_stranger_info`、`get_msg`、`get_forward_msg`、`get_image`、`send_private_msg`、`send_group_msg`、`send_msg`、`send_like`、`set_group_ban`、`set_group_kick`、`set_group_card`、`set_group_leave`、`set_friend_add_request`、`set_group_add_request`、`get_group_msg_history`、`get_friend_msg_history`、`get_group_system_msg`、`upload_group_file`、`upload_private_file`、`delete_friend`、`fetch_ptt_text`（能力位）、`fetch_face_entity`（能力位）、`fetch_custom_face_detail`/`add_custom_face`/`modify_custom_face`（能力位）、`get_mini_app_ark`（能力位）、`group_poke`/`send_poke`/`friend_poke`（能力位）、QZone 6 个（仅当后端声明支持）。
- 可选/降级：`set_qq_profile`（SnowLuma 本身是空实现）、`get_profile_like`、`get_record`。
- 协议要求：未知 action 返回 `status:'failed'` + `retcode:1404`（或 404 HTTP，但需与 SnowLuma 的「404/405 → 不致命」兼容逻辑一致）；后端不支持的能力返回**结构化** `retcode` 与 `wording`，不要返回空 `data` 假装成功（现状 `set_qq_profile` 的坑）。

**WebSocket（`ws://127.0.0.1:3001/`）**
- 入站事件推送：`message/private`、`message/group`、`message_sent`（可选）、`notice/notify/poke`、`meta_event/lifecycle`、`meta_event/heartbeat`（含 `status.online`、`status.good`；外部后端的 `good` 若没有则省略，不得伪造 `true`）、`notice/bot_status`（有则透传）、`request/*`/其他 notice 透传。
- 请求/响应模式：`{action, params, echo}` → `{status, retcode, data, wording, echo}`；鉴权 `Authorization: Bearer <token>` 或 query `access_token`；token 首次启动随机生成并落 `state/`（不在日志打印）。
- 心跳与断线：每 30 s `meta_event/heartbeat`；生命周期 `connect`；与现有 `main.js:8140-8207` 的重连/自愈可简化（token 由我们自己签发，不再有「外部按账号换 token」问题）。

**控制台 API（我方 3100 端口新增）**
- `GET /api/qq-runtime/status` → `{ok, code, backend:{kind,version,installed,path,managed,lastError}, connected, loggedIn, selfId, online, receiveHealthy, capabilities:[...], hints:[]}`。
- `POST /api/qq-runtime/start` / `stop` / `restart`（仅对用户已安装后端；成功/失败均返回 `{ok,code,error,hint}`）。
- `POST /api/qq-runtime/configure`（切后端、填路径、开关 `autoStart`；token 由本机生成并回填给后端配置，如果后端要求）。
- `GET /api/qq-runtime/diagnostics`（最近事件统计、断线原因、能力缺失清单、引导步骤；不含 token）。

**错误模型（刚性，按 `AGENTS.md:1.7` 与 `docs/guides/ERROR-REPORTING.md`）**
`QQ_RUNTIME_BACKEND_NOT_FOUND`（未安装/路径不对 → 给官方安装指引）、`QQ_RUNTIME_BACKEND_START_FAILED`（启动失败 → 看日志/重试）、`QQ_RUNTIME_AUTH_FAILED`（token 不匹配 → 重新生成并写回后端配置）、`QQ_RUNTIME_LOGIN_REQUIRED`（后端已连但 QQ 未登录 → 去后端官方登录页/二维码）、`QQ_RUNTIME_UNSUPPORTED_CAPABILITY`（该后端无此扩展 → 对应功能降级）、`QQ_RUNTIME_BACKEND_DISCONNECTED`（WS 断开 → 自动重连/重试）。前端不许只 `console.log`（现状桥接控制台已有 `snowlumaHealth.downReason` 与 15 s 防抖，见 `main.js:8265-8273`，可复用）。

#### 2.4.2 我方改造点（精确到文件/行）

| 改造 | 位置 | 做什么 |
|---|---|---|
| 传输抽象 | `src/runtime/main.js:59` | 不再 import `SnowLumaWebSocketClient`；引入 `src/qq-runtime/transport.js` 导出的 `createQQTransport(cfg)`，返回与现有 `bot` 等价的对象（`request/on*/send*/get*`）。上层代码尽量零改动。 |
| 客户端构造 | `main.js:8040-8044` | 改为 `const bot = await createQQTransport(cfg, {log})`；连接选项（`reconnect`）由 transport 内部实现。 |
| 事件桥接 | `main.js:8046-8100` | `onPrivateMessage/onGroupMessage/onNotice/onEvent/onBotStatus` 保留原样；需要保证我们的 WS 事件字段与 SnowLuma 对齐（`onBotStatus` 为可选扩展）。 |
| 重连/自愈 | `main.js:8140-8207`、`:8251` | 删除「扫描 SnowLuma config 找 token + 热更 `bot.accessToken` + 写回 `config.json`」逻辑，改为通用 `transport.reconnect()` + `discoverBackend()`；写回配置需变成写 `qq` 段的 `httpUrl/accessToken`（token 由我方签发，不落日志）。 |
| 断线告警 | `main.js:8265-8273`、`:8290-8299` | `snowlumaHealth` 改名/兼容 `qqRuntimeHealth`；`downReason` 文案换成后端无关的「QQ 协议后端连接断开（code=…）」；保留 15 s 防抖。 |
| 直连 HTTP | `main.js:2712,2743,2770,5037,5497,6647`；`src/bridge/voice.js:358,433,482`；`src/bridge/sticker-store.js:163`；`src/bridge/console.js:3146`；`src/bridge/telemetry.js:109-123`；`src/bridge/greeting.js:40,97` | 全部改走 `transport.request(action, params, {timeoutMs})`（带 `httpUrl/http token` → 内部向 QQEngine 发请求）；HTTP 直连函数可保留为对 transport 的薄封装，方便测试。 |
| OneBot 客户端发现 | `src/snowluma-conn.js:27-208` | 抽象为 `src/qq-runtime/discovery.js`：不再读 `onebot_*.json`/`D:\SnowLuma`。P0 支持 `cfg.qq.backend = {kind:'external', httpUrl, wsUrl, accessToken, autoStart:{enabled,path}}` + 探测 `get_login_info`；SnowLuma 兼容发现代码保留为可选 `legacy-snowluma` 适配器（用户已装则继续可用）。 |
| MCP 直连 | `src/mcp-snowluma-safe.js:54-105`（`getOneBotConfig` + `onebot()`）；`:108-185`（`agentApiBase/readConsoleToken`） | `onebot()` 改为「先问桥接 `/api/qq-runtime/status` 取 httpUrl/token，再调」或直接走 QQEngine 配置段；Agent API（3100）不变。工具定义 44 个不动。 |
| social 直连 | `src/mcp-social.js:35-49` | `call()` 同理改走 QQEngine；QZone 能力先做 `capabilities` 检查，缺失返回 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`（不要静默）。 |
| starter | 新增 `src/qq-runtime/starter.js`（或桌面主进程等效模块） | `planStart(backendSpec)` / `start(backendSpec)` / `stop(ownedProcess)`：只接受「用户已安装路径」（存在性校验、配置 `paths.allow` 白名单、记录 `installedByUser:true`）；不下载、不复制、不写对方安装目录；优先官方 launcher，参数最小化；`autoStart` 默认关，首次需用户点「启用并启动」。移植现有 `plugins/SurfCore-X/lib/index.js:1616-1644,2267-2313` 的「只打开本机已安装程序」逻辑，并保持 `snowluma.allowLaunch` 的默认关语义。**不放进 `mcp-host-server.js`**，保住 `scripts/test-audit-setup-guards.mjs:56-85` 的断言。 |
| 状态页/设置页 | `plugins/SurfCore-X/lib/client.js` 及 `lib/client/parts/*`（现有 snowluma 设置项）；`desktop/renderer` | 新增「QQ 运行时」卡片：后端名/版本/路径/在线/已登录 QQ/接收健康/能力清单；按钮：检测、启动、重试、打开安装指引；错误按 `code/hint` 显示；token 只显示「已配置」不显示值。 |
| 官方安装指引 | `docs/` 新指南 + 状态页链接 | 按后端的**官方来源**给出下载/安装/登录步骤；不镜像、不转存、不内置一键部署脚本。 |
| 审计与测试 | `scripts/test-audit-setup-guards.mjs`、`scripts/test-snowluma-conn.mjs`、`test:regressions`、`test:audit` | 新增断言：QQEngine 只绑定 `127.0.0.1`；token 不出现在日志/状态接口；starter 不执行下载/复制；失败分支 `code/hint` 非空；Mock 后端下 `get_status → get_login_info → 收到消息 → 发送` 全链路。 |

#### 2.4.3 迁移风险与对策

- **「record」段的本地路径**：SnowLuma 接收我方传入的绝对路径。其它 OneBot 实现多数只接受 URL/`base64://`/文件标识。QQEngine 应在转发前把 `record`/`image` 的本地路径读成 `base64://`（大文件转 `file://` 需后端支持），并对 `file://` 做允许目录限制。风险：SILK 转码由谁做（SnowLuma 用 `ffmpegAddon`）。外部后端做不到时降级为提示，不静默失败。
- **ID/去重**：外部后端的 `message_id` 可能是负数或字符串；桥接已有按字符串比较的习惯（`main.js:8049,8053`）。QQEngine 统一规范成字符串并保留原始 id 映射。
- **历史补拉**：`get_group_msg_history` 各后端参数支持不一（是否支持 `count`/`message_seq`）。沿用「未支持就跳过且只记一次日志」的容错（`main.js:6659-6670`）。
- **能力差异**：把「这个后端有没有 QZone/收藏表情/转写/拍一拍/迷你卡片/文件上传」做进 `capabilities`，UI 与工具都据此提示；不要用空实现伪装成功。
- **安全**：QQEngine 只监听回环；token 用 `crypto.randomBytes(32)` 生成、放 `state/` 权限 0600、constant-time 比较；所有状态/诊断/日志对 token 脱敏。

### 2.5 路线对比总表

| 维度 | A 打包 SnowLuma | B 随包内嵌开源后端 | C 自研 OneBot 壳 + 可插拔后端（推荐） |
|---|---|---|---|
| 合法性 | **不可行**（§5.4/§2.2/§5.3，需书面授权） | 许可差异大：NapCat 无许可且停止；LLOneBot GPL-2.0；Lagrange 无许可证 | 自有代码 + 仅互操作/拉起用户已装后端；不复制不部署第三方 |
| 用户是否还需装东西 | 否（但前提是拿到授权） | 是（多数仍需 QQNT / 登录） | P0：仍需一个 OneBot 后端；P1：取决于选型（若用户接受 GPL 后端可随包） |
| native 注入/客户端依赖 | SnowLuma 自带注入 | LLOneBot：QQNT+LiteLoader；NapCat：NTQQ 运行库；Lagrange：无客户端 | 壳本身无依赖；由后端决定 |
| 体积 | ~107 MB（本机实测文件合计，未含 client） | 后端几十 MB + QQNT 数百 MB（需实测） | 壳很小（<1 MB 级 JS）；后端另计 |
| 兼容度 | 100% | 核心 v11 高；SnowLuma 专有扩展（QZone、转写等）多数没有 | 核心 100% 可控；扩展按后端能力降级 |
| 维护 | 被 EULA 锁死，且依赖专有二进制升级 | QQ 更新即可能失效；项目停更/改名风险已出现 | 接口层稳定可测；后端可替换，风险隔离 |
| 改造量 | 小但违法 | 中～大（每接一个后端都要适配） | P0 中（服务端+适配器+starter+状态页）；P1 视选型 |
| 回滚 | 不适用 | 换版本/回退后端 | `qq.backend` 切回 `legacy-snowluma` 即回滚；每次只动配置 |

---

## 3. 分阶段计划与验收标准

> 工作量粗估（单人、含测试；仅作排期参考，须以实际为准）：P0 ≈ 3–5 人日；P1 引入/验证开源后端 ≈ 5–10 人日（不含法务等待）；P2 ≈ 3–5 人日。每个阶段独立可发布、可回滚。

### P0：内嵌 OneBot v11 服务端 + 可插拔后端接口 + 自动拉起已安装后端 / 官方安装指引

**目标**：把「QQ 协议来源」变成可配置项；所有桥接/MCP 流量都经过我方 QQEngine；用户已有的 SnowLuma 或其它 OneBot 实现都能被自动发现并（经用户同意）拉起；任何后端缺失/不支持都有清晰错误与下一步。

**范围**
1. 新增 `src/qq-runtime/`：`server.js`（HTTP+WS，Bearer 鉴权，回环绑定）、`core.js`（能力协商、状态机、健康、错误码）、`adapter.js`（`BackendAdapter` 接口）、`external-onebot.js`（适配用户已有的 OneBot 实现）、`mock.js`（测试）、`starter.js`、`discovery.js`、`transport.js`。
2. `BackendAdapter` 接口（示意）：
   ```js
   // 所有方法返回 Promise；失败抛 QQEngineError { code, error, hint }
   interface BackendAdapter {
     kind; version; capabilities;              // 静态/协商后的能力集
     start(spec); stop(); health();            // 生命周期（external 可不实现 start/stop）
     request(action, params, opts?);           // 转发到后端（HTTP/WS，超时、重试由 adapter 负责）
     on(event, handler);                       // 'event' | 'status' | 'json' 等
     loginInfo();                              // 统一 get_login_info 结果
   }
   ```
3. `QQEngine` 的 HTTP/WS 与 §2.4.1 一致；WS 事件补全 §1.5 字段；`status.good`、`bot_status` 缺失时不伪造。
4. 接线：§2.4.2 表格中所有点（`main.js`、`voice.js`、`sticker-store.js`、`telemetry.js`、`greeting.js`、`console.js`、`mcp-social.js`、`mcp-snowluma-safe.js`）改走 transport/QQEngine；`snowluma-conn.js` 保留为 `legacy-snowluma` 发现器。
5. 设置与状态页：后端选择（`legacy-snowluma` / `external-onebot` / `mock`）、字段（httpUrl/wsUrl/token/已安装路径/`autoStart` 默认关）、状态、能力、错误、安装指引链接。
6. 安装指引文档：至少覆盖「继续用已装 SnowLuma」「使用其它已安装 OneBot 实现」两条；不提供自动下载/部署脚本。

**验收（全部满足才算 P0 完成）**
- [ ] 只装 `mock` 后端（不启动 SnowLuma）时自动化测试通过：`get_status`、`get_login_info`、收到 `message/group` 事件后能回发 `send_group_msg`（内存断言消息段 `text/at/reply/image/record` 形态正确）。
- [ ] 启动一个**用户已安装**的 OneBot 实现（先以测试替身模拟外部 OneBot 服务），QQEngine 能发现、鉴权、收事件、发消息；未安装/路径错误时返回 `QQ_RUNTIME_BACKEND_NOT_FOUND` 且 UI 展示 `hint`。
- [ ] 现有桥接所有发送与查询路径不再出现 `fetch(`${httpUrl}/${action}`)` 直连（`grep` 验收）；`SpecialCase`（`get_mini_app_ark`、`fetch_ptt_text`、`fetch_face_entity`、`fetch_custom_face_detail`）缺失时返回能力错误且调用方按 §1.6 降级。
- [ ] 断线 → 15 s 观察窗口 → 状态页显示 `downReason`；自动重连恢复后状态清除（复用 `main.js:8265-8273` 的防抖语义）。
- [ ] `npm run test:audit` 通过；`npm run test:regressions` 通过；新增的 QQEngine 测试在 CI 中运行；审计断言包含「QQEngine 仅绑定 127.0.0.1」「token 不写入日志」「starter 不下载/不复制」。
- [ ] 文档：`docs/cases/*.md` 按 1.6 七步记录；`docs/ROADMAP.md`/`PITFALLS.md` 更新；回滚说明：`qq.backend=legacy-snowluma` 一条配置切回。
- [ ] **不改变现有合规边界**：`mcp-host-server.js` 仍无 `child_process`；仓库仍不包含任何 SnowLuma 二进制。

**非目标**：不内嵌任何开源协议端；不做登录/二维码 UI；不替换 SnowLuma 的已有 discovery（可作为 legacy 适配器保留）。

**风险**：改动面横跨 10+ 文件（最大风险是遗漏直连点）→ 用 `grep` 全量核对并在 transport 内统一错误映射；桥接行为回归 → 保留原有函数名/签名作薄封装，逐个模块替换并跑回归；starter 被误读为「部署」→ 必须默认关、用户显式触发、只打开已安装路径、审计断言钉住。

### P1：接开源后端并打包验证（需用户拍板 + 许可复核）

**目标**：在不违反任何许可的前提下，给「没有 SnowLuma 的用户」一条可交付的路径。**先验证「不捆绑」的接入，再决定要不要捆绑。**

**阶段 0（先做，无争议）**：为候选开源后端写 `ExternalOneBotBackend` 的兼容层/网关（含 `record` 的 base64 转换、能力矩阵、历史参数差异），并提供**官方安装指引 + 自动发现/拉起**；用真实账号（测试号）做端到端冒烟，产出兼容性矩阵（哪些扩展 action 可用/不可用/降级方式）。这一步不复制任何第三方代码，随时可回滚。

**阶段 1（捆绑决策，先法务后工程）**
- 复核到具体版本的许可证与再分发条款：LLOneBot（GPL-2.0：随包分发/修改的源码提供义务、衍生边界）；Lagrange.Core（目前无许可证 → 必须取得作者书面许可，或放弃捆绑）；NapCat（主仓库已清空、无许可 → 不纳入捆绑）。
- 若选 GPL-2.0 的 LLOneBot：确认我方分发方式与合规义务（提供对应源码、许可证文本、可替换/重新链接等 GPL 要求）；若选 MIT 快照需确认它不是僵尸代码。
- 体积/安装实测：干净 Windows 机器安装包 → 装后端（如需要 QQNT 则一并说明/引导）→ QQ 登录 → 收到至少一条群/私聊消息 → 回复文本 + 图片 + 语音（若后端支持）→ 语音 record 段形态验证。
- 失败与回退：后端崩溃/更新不兼容时 QQEngine 给出 `QQ_RUNTIME_BACKEND_START_FAILED`/`DISCONNECTED` 并允许用户切回外部已装实现或 SSE；每次只更换一个后端版本。

**验收**
- [ ] 有一份「候选后端 × 许可证 × 是否随包 × 依赖 QQNT × 体积 × OneBot v11 核心/扩展覆盖」的实测表，来源与版本可追溯。
- [ ] 至少一条**合法可分发**的路径端到端通过（可能是「不捆绑 + 官方指引 + 自动拉起用户已装 LLOneBot」；若取得许可则含捆绑版本）。
- [ ] 安装包中**没有任何 SnowLuma 文件**；第三方组件附 LICENSE/NOTICE；`npm run test:audit` 与发布清单校验（`scripts/release-manifest.mjs`）通过。
- [ ] 卸载/升级路径：卸载我方桌面不删除用户后端；后端升级失败可回滚到上一版本。

**风险**：许可证判断错误（最高风险，开工前必须由用户/法务确认）；QQ 客户端更新导致 hook/注入失效（快速失效，需版本门控与自动禁用）；账号风控（提前告知，不承诺规避）；GPL 合规成本；体积膨胀。

### P2：登录 / 二维码 / 账号管理 UI

**目标**：把「登录 QQ」从「去后端官方页面」搬进桌面，且不绑定某一个后端。

**范围**
- `BackendAdapter` 新增登录能力（能力位）：`login.state()`（未登录/等待扫码/已登录/已离线）、`login.qr()`（二维码图片/URL）、`login.wait()`（状态轮询或推送）、`logout()`、`accounts.list()`。首个适配器可先用外部后端的 HTTP 登录接口或读取其登录态；不同后端接口差异放进适配器。
- 桌面「账号」页：登录向导（扫码/轮询/超时刷新）、当前账号（昵称/头像/QQ 号来自 `get_login_info` 与 `get_stranger_info`）、多账号列表与切换（对齐 SnowLuma 的每账号一份配置模型：端口/token/实例互不干扰）、离线/被顶号提示（对齐 `bot_status: offline` 语义）、退出登录。
- 凭据与隐私：**不读取、不落盘 QQ 密码**；二维码只在本机展示；不写日志；后端保存的登录态归后端所有；清除账号时只清我方配置，不删后端数据（除非用户确认）。
- 与现有 `snowluma-conn.js` 多账号发现的兼容：`legacy-snowluma` 仍按 uin 读取端口/token；其它后端用 `accounts` 标识。

**验收**
- [ ] 至少一个合法后端完成「扫码 → 登录成功 → 桌面显示在线 → 收到一条真实消息」；二维码过期可刷新；登录后 `get_login_info.self_id` 与 UI 一致。
- [ ] 未登录时状态页给出 `QQ_RUNTIME_LOGIN_REQUIRED` 与下一步；离线/被顶号在 UI 可见（不是只写日志）。
- [ ] 账号切换不需要手改 `config.json`；token 不出现在 UI/日志/诊断接口。
- [ ] 多账号互不串：A 账号的发送不会走 B 的端口/事件（有测试）。
- [ ] 失败路径测试：扫码超时、后端拒绝登录、后端中途退出、登录成功但发送失败，分别断言 `code` 与 `hint`。

**风险**：登录协议在各后端差异最大，容易把 QQEngine 变成后端专有逻辑 → 坚持能力位 + 适配器隔离；扫码接口可能触发风控/验证码，UI 要能展示后端返回的原始提示；二维码/登录令牌属敏感信息，需脱敏与访问控制。

---

## 4. 在「不盗版 / 不复制专有组件」前提下做不到的事与需要用户拍板的点

### 4.1 当前做不到

| 目标表述 | 为什么做不到 | 可交付的替代 |
|---|---|---|
| 「桌面直接自带 SnowLuma 当前提供的全部能力，用户免装 SnowLuma」 | SnowLuma 的 QQ 能力在其专有 `native/*.node|dll` hook；EULA §5.4 禁止未经书面授权复制/再分发/并入安装包/自动化部署；§5.3 禁止逆向或绕过。 | ① 对已装 SnowLuma 的用户：保留并自动发现/连接（现状，合法）；② 想要免装：只能走「许可清晰的第三方后端」或「书面授权」；③ 自研协议端壳 + 外部后端。 |
| 「把 SnowLuma 一起打包进桌面安装包」 | §5.4 明文禁止；需著作权人书面授权。 | 安装时检测本机是否已装；未装则给官方获取渠道；由用户自行安装。 |
| 「不装 QQ 客户端、不装任何协议端，就能登录 QQ」 | 需要某种协议实现：SnowLuma（专有，不能复制）；开源方案要么需 QQNT（LLOneBot/NapCat），要么许可不明且协议不同（Lagrange）。 | 桌面自带壳 + 自动拉起用户已装后端；或取得授权；或等 P1 选型结论。 |
| 「SnowLuma 独有的 QZone / 收藏表情云端备注 / 语音转写回读 / 迷你卡片 在所有后端都一样」 | 这些是 SnowLuma 私有扩展 action，其它实现大概率没有。 | 能力协商 + 降级（§1.6 C 表）；或把 QZone 等能力明确标为「仅 SnowLuma 后端可用」。 |
| 「换后端后账号绝对安全、不被风控」 | 非官方协议工具本身有账号风险（SnowLuma EULA §3.6 也这么写）。 | 风险提示 + 默认保守（不自动群发）；不能承诺绝对安全。 |

### 4.2 需要用户拍板（按优先级）

1. **是否接受 P0 的「只带壳 + 用户自备 OneBot 后端」作为第 (1) 条的第一个可交付版本？** 若接受，可立即开工 P0（不触碰任何第三方许可）；若不接受，则必须先解决授权或选型。
2. **P1 是否允许随包分发开源后端？** 若允许，请确认可接受 **GPL-2.0**（LLOneBot 现行上游）带来的开源义务；若只接受 MIT/Apache/BSD，则目前没有现成 OneBot v11 后端可随包（Lagrange 无许可证、NapCat 无许可证且停更）。**是否愿意让法务/作者书面确认 Lagrange 或其它候选的许可？**
3. **是否接受依赖 QQNT 客户端 / LiteLoaderQQNT 注入？**（LLOneBot 路线）还是优先「无需 QQ 客户端」的纯协议实现（Lagrange，但要接受许可待定与自写 OneBot 适配）？
4. **是否愿意联系 SnowLuma 著作权人取得书面授权？** 若要保留「SnowLuma 原生体验 + 随桌面分发」，这是唯一合法通道。需明确授权范围（再分发、并入安装包、自动化启停/部署、修改、商业/非商业、期限地域、署名）。
5. **QZone / 收藏表情 / 语音转写 / 拍一拍 / B 站迷你卡片 这些 SnowLuma 扩展，哪些是必须保留的？** 这决定承载它们的后端是否只能是 SnowLuma，以及换后端时产品怎么降级。
6. **（若选 P1 随包）选择哪个开源后端做首个打包验证？** 我的建议排序：先做「不捆绑 + 官方指引 + 自动拉起已装后端」验证（无许可风险）；若必须捆绑，再在取得许可结论后评估 LLOneBot（GPL-2.0）或其它有明确许可的项目，**不建议**打包 NapCat（无许可+停更）或当前 Lagrange（无许可证且 v2 非 OneBot v11）。

---

## 5. 附录

### 5.1 关键事实来源（均 2026-12-19 核查）

- 仓库内：`src/runtime/main.js`、`src/snowluma-conn.js`、`src/mcp-snowluma-safe.js`、`src/mcp-social.js`、`src/bridge/{voice,sticker-store,telemetry,greeting,console}.js`、`plugins/SurfCore-X/lib/index.js`、`scripts/test-audit-setup-guards.mjs`、`AGENTS.md`、`package.json`。
- 本机：`D:\SnowLuma\EULA.md` 1.1（§2.1/2.2/2.4/5.1/5.3/5.4 行号见上）；`D:\SnowLuma\config\onebot_*.json` 与 `runtime.json`（脱敏读取）；`D:\SnowLuma\package.json`、`native/manifest.json`、文件体积。
- 公开资料：
  - NapCatQQ：`https://api.github.com/repos/NapNeko/NapCatQQ`（`license: null`、`size: 1`）；`https://raw.githubusercontent.com/NapNeko/NapCatQQ/main/README.md`（「Ending」）；`https://napcat.napneko.icu/`（页脚 All Rights Reserved）。
  - LLOneBot：`https://api.github.com/repos/LLOneBot/LLOneBot` → `LuckyLilliaDev/LuckyLilliaBot`（GPL-2.0、TypeScript、4.1k stars）；`https://raw.githubusercontent.com/saferabbit/LLOneBot/main/README.md` 与 `.../LICENSE`（MIT，2024 fork 快照，无 release）；`https://api.github.com/repos/saferabbit/LLOneBot`（`fork:true`、`pushed_at 2024-04-17`）。
  - LiteLoaderQQNT：`https://raw.githubusercontent.com/LiteLoaderQQNT/LiteLoaderQQNT/main/LICENSE`（MIT）。
  - Lagrange.Core：`https://api.github.com/repos/LagrangeDev/Lagrange.Core`（`license: null`，`pushed_at 2026-12-09`）；`https://raw.githubusercontent.com/LagrangeDev/Lagrange.Core/master/README.md`（v2、NativeAPI、`Lagrange.Milky`）；NuGet `Lagrange.Core` 2.1.4 nuspec（无 license 表达式）。

### 5.2 本次未验证 / 后续需补

- 未实际运行 NapCat/LLOneBot/Lagrange，也未在真实 QQ 账号上验证任何兼容性；§2.3 的「兼容度」来自公开 README 与功能描述，P1 必须实测。
- SDK 内部实现细节（`SnowLumaWebSocketClient` 的方法、重连行为）来自仓库安装的 `@snowluma/sdk@1.14.20` 的 `dist`；升级 SDK 后可能有差异。
- 未检查 `index.mjs` 内部实现（12 MB 打包产物，且 EULA §5.3 限制逆向）；§1 的交互面完全基于**我方调用点**。
- NapCat 文档站部分路径返回 404，关于「是否自带 NTQQ 运行库」的部署细节未逐条核对；但无 LICENSE 与主仓库停更已足以否决随包分发。
- 体积数字中「Lagrange 自包含约 60–100 MB」「QQNT 数百 MB」为量级估计，需 P1 实测。
- 许可证事实不是法律意见；捆绑前请由用户/法务按具体版本确认。

### 5.3 建议的最小下一步（P0 的第一刀）

先只做「`transport` 抽象 + `MockBackend`」两件事，用测试证明桥接在**完全不连 SnowLuma** 时能跑通收发；这一步不引入任何第三方、不改启动方式，收益最大、回滚最容易。之后再叠加 `ExternalOneBotBackend`、starter、状态页。若这一步都做不到，路线 C 的价值就不成立，应回到授权/选型讨论。
