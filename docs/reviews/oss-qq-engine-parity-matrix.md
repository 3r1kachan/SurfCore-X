# 开源 QQ 引擎对等矩阵：如何保住 SurfCore 的现有功能

> 2026-12-20｜静态评审，不代表登录或收发实测。仅查仓库、既有 SnowLuma 2.2.1 静态清单及公开文档；未启动 QQ/引擎，未登录、发送或读取真实凭据。

## 0. 决策摘要

| 决策 | 原因与门槛 |
|---|---|
| **首选验证 LuckyLilliaBot（LLBot）+ 官方 NTQQ / OneBot 11 插件；SurfCore 自有运行时、管理面和 MCP。** | 它是本次唯一取得当前官方逐项能力目录的候选。目录明确列了语音转文字、群相册上传及两级列表、收藏表情读取、合并转发、群私文件、戳/赞等，不只是文本 OneBot。按文档，个人 QQ 的默认 `direct` 不要求本地 QQ 桌面客户端，`native` 才桥接官方 QQ；两种模式均有上游 Auth Token 依赖。Auth Token 成本/条款/可用性、真实 QQ 兼容和当前插件版本映射未验，因此是**试点首选，不是新默认已定**。 |
| **最小补洞范围：先接核心与平台差异，再做 6 个 QZone adapter、4 个表情动作的分层处理、1 个 B 站小程序卡接口决策；语音转写不是从零写。** | 48 项中：LLBot 公开目录有 36 项同用途，其中包含 `fetch_ptt_text` 的对应功能；`send_msg` 可用两条发送接口组合；`fetch_custom_face_detail` 只证实收藏读取，详情语义仍不完整；其余 10 项尚无对等证据。另有 4 个未登记动作（2 项有同用途目录、2 项需确认或按真实能力补查询）。上述是文档覆盖，不是运行覆盖；相册、事件生命周期、媒体与统一管理面另算，不计入 48。 |
| **SnowLuma 保留显式 `legacy-snowluma` 外接；不作为安装前置，不作为自动兜底。** | 已有用户若依赖 QZone、QQ 云端收藏写入、相册互动等，可在许可允许且自行部署时按账号**明确**选用；不复制或分发它的专有组件。切换必须停止旧订阅、清理 in-flight 回执绑定并校验 `self_id`，不能在写入超时后自动换引擎重发。若 P0 不过、P1 高频能力仍有洞或签名服务不可接受，保留现有默认和实验标，先修适配或换候选。 |
| **NapCatQQ、旧 LLOneBot、Lagrange.OneBot 不作为新的默认底座。** | NapCatQQ 主仓结束快照不等于历史功能少；旧 LLOneBot 与 LLBot 同谱系但不能拿新文档替旧制品背书；Lagrange v1 OneBot 不再维护，Core v2 并非 OneBot 11，不能混算。独立 OneBot 仍可用户显式接入，逐版本验收，不推荐来源未核实的存档。 |

## 1. 证据、候选版本与读表规则

| 代号 | 来源、覆盖和限制 |
|---|---|
| **C** | [SurfCore QQ 后端契约](qq-backend-contract.md#2-协议契约actions--events--snowluma-扩展)、[实际能力表](../../src/qq-runtime/adapter.js#L164-L187)、[engine-bot 公开面](../../src/qq-runtime/engine-bot.js#L233-L316)、[路线快照](../plans/self-hosted-qq-protocol.md#21-比较)。24/12/12 是 SurfCore 分类，不是 OneBot 标准对所有实现的保证。 |
| **S** | [SnowLuma 2.2.1 静态清单](snowluma-feature-parity.md)，下文 S4/S5/S6/S7 分别指动作、事件、消息段媒体、WebUI；动作行号取该文 Appendix A。没有用其专有实现作为新适配依据。 |
| **L** | [LLBot 官方 OneBot 接口目录](https://api.luckylillia.com/doc-7202281)，本次 HTTP 200。`L:数字` 是目录列出的 `/api-<数字>`，`L:模` 是同页数据模型。目录标题足以证实**同用途**，不足以证实英文 action 别名、权限、参数、响应或 `direct/native` 等价。个别 `L:无` 表示目录未列同语义项，不构成已证实的缺失。 |
| **D** | [LLBot 官方部署/插件文档](https://luckylillia.com/llms-full.txt)，本次 HTTP 200；见「命令行配置」「文件配置」「协议开发对接」「消息、指令与跨平台」「配置、数据与 WebUI」「常见问题」。列出的 `@luckylillia-dev/plugin-onebot11`、`@luckylillia-dev/plugin-nt-protocol` 与 `@luckylillia-dev/plugin-ffmpeg` 是独立插件；前两者的版本/许可见路线快照。 |
| **O** | 旧 LLOneBot（非新 LLBot 插件版）：只取得 C 中「原 LLOneBot 线」及旧版依赖提及，未取得可绑定旧版本的动作表；本次检索 HTTP 405。`O` 不借用 L 的证据。 |
| **N** | [NapCat 扩展文档尝试](https://napneko.github.io/develop/extends_api) 连接超时；[NapCat 主仓](https://github.com/NapNeko/NapCatQQ) 以 C 所转引的 2026-12-20 快照为准：README 只剩 Ending，无 Release/Tag。历史动作格为未证实；S4 的流式注释是历史约定线索，非当前实测。 |
| **G** | [Lagrange.Doc v2](https://lagrangedev.github.io/Lagrange.Doc/v2/) 与 C 快照：`Lagrange.OneBot` 查询 404、维护停止，无可确认的 v1 动作表；Core v2 已明确无 OneBot 11。矩阵列是旧 `Lagrange.OneBot`，不是拿 Core v2 填；标 G 的能力均未证实，不用「v2 缺 OneBot11」推断 v1 无功能。 |

公开查询预算 5 次：D、L 成功；[LLBot 主仓](https://github.com/LuckyLilliaDev/LuckyLilliaBot) 本次连接被重置，版本/许可用路线快照（主仓 v9.0.13 GPL-2.0；`plugin-onebot11@1.3.0`、`plugin-nt-protocol@1.0.4` 均 GPL-2.0，具体配对关系待锁定）；NapCat 文档超时；检索旧 LLOneBot/Lagrange/NapCat 接口返回 HTTP 405，未再访问。

**格子**：**原**＝原生支持（针对该引擎发行形态，有静态/文档证据）；**插件**＝该能力在官方插件中有同用途证据（不等于 action 同名）；**自写**＝SurfCore 可补语义映射/产品能力（如果只是替代，不能计作 QQ 服务端等价）；**缺**＝有明确不提供/占位证据；**未**＝未证实。`插件＋自写` 表示基元可接但不能直通；`未/自写` 表示上游未证，仅提出有条件方案。下列所有上游格均未实测。

## 2. 逐动作矩阵（48 项 + 4 项能力表遗漏）

### 2.1 Core 24

| SurfCore 动作 | LLBot 9.x | LLOneBot（旧） | NapCatQQ（历史） | Lagrange.OneBot（旧） | SnowLuma 2.2.1 |
|---|---|---|---|---|---|
| `get_login_info` | 插件 L:147864132 | 未 O | 未 N | 未 G | 原 S4.2 |
| `get_status` | 插件 L:151572557；`good` 含义待映射 | 未 O | 未 N | 未 G | 原 S4.2 |
| `get_version_info` | 插件 L:230654488 | 未 O | 未 N | 未 G | 原 S4.2 |
| `get_friend_list` | 插件 L:144641318 | 未 O | 未 N | 未 G | 原 S4.2 |
| `get_group_list` | 插件 L:120761715 / D 示例 | 未 O | 未 N | 未 G | 原 S4.2 |
| `get_group_info` | 插件 L:147864169 | 未 O | 未 N | 未 G | 原 S4.2 |
| `get_group_member_info` | 插件 L:129962341 | 未 O | 未 N | 未 G | 原 S4.2 |
| `get_group_member_list` | 插件 L:120763084 / D 示例 | 未 O | 未 N | 未 G | 原 S4.2 |
| `get_stranger_info` | 插件 L:156648733；扩展资料字段另验 | 未 O | 未 N | 未 G | 原 S4.2 |
| `get_msg` | 插件 L:147574979 | 未 O | 未 N | 未 G | 原 S4.2 |
| `get_forward_msg` | 插件 L:159742006；嵌套/媒体及 ID 另验 | 未 O | 未 N | 未 G | 原 S4.3/S6.4 |
| `get_image` | 插件 L:151567554；返回文件/URL 形状待映射 | 未 O | 未 N | 未 G | 原 S4.3/S6.3 |
| `send_private_msg` | 插件 L:226194727/226195014；临时会话另验 | 未 O | 未 N | 未 G | 原 S4.2 |
| `send_group_msg` | 插件 L:226300081/226300082/226302513 | 未 O | 未 N | 未 G | 原 S4.2 |
| `send_msg` | 自写：L 两条发送接口按目标分派；直通名/临时会话未证 | 未 O | 未 N | 未 G | 原 S4.2 |
| `send_like` | 插件 L:149035376 | 未 O | 未 N | 未 G | 原 S4.3 |
| `set_group_ban` | 插件 L:150140189；`duration:0` 解除另验 | 未 O | 未 N | 未 G | 原 S4.2 |
| `set_group_kick` | 插件 L:150140250；拒绝再加群语义另验 | 未 O | 未 N | 未 G | 原 S4.2 |
| `set_group_card` | 插件 L:150140187 | 未 O | 未 N | 未 G | 原 S4.2 |
| `set_group_leave` | 插件 L:149642881；不能误映射成解散 | 未 O | 未 N | 未 G | 原 S4.2 |
| `set_group_whole_ban` | 插件 L:150140196 | 未 O | 未 N | 未 G | 原 S4.2 |
| `set_group_admin` | 插件 L:150140186 | 未 O | 未 N | 未 G | 原 S4.2 |
| `set_friend_add_request` | 插件 L:149701143；flag 不跨引擎复用 | 未 O | 未 N | 未 G | 原 S4.2 |
| `set_group_add_request` | 插件 L:149642556；申请/邀请分型另验 | 未 O | 未 N | 未 G | 原 S4.2 |

### 2.2 Common 12

| SurfCore 动作 | LLBot 9.x | LLOneBot（旧） | NapCatQQ（历史） | Lagrange.OneBot（旧） | SnowLuma 2.2.1 |
|---|---|---|---|---|---|
| `get_group_msg_history` | 插件 L:156808591 | 未 O | 未 N | 未 G | 原 S4.3/S6.4 |
| `get_friend_msg_history` | 插件 L:227239657 | 未 O | 未 N | 未 G | 原 S4.3/S6.4 |
| `get_group_system_msg` | 插件 L:227238038 | 未 O | 未 N | 未 G | 原 S4.2 |
| `delete_friend` | 插件 L:227239179；拉黑选项另验 | 未 O | 未 N | 未 G | 原 S4.2 |
| `upload_group_file` | 插件 L:155975222 | 未 O | 未 N | 未 G | 原 S4.2 |
| `upload_private_file` | 插件 L:227234065 | 未 O | 未 N | 未 G | 原 S4.2 |
| `set_qq_profile` | 插件 L:387248605；昵称/长签名落地另验 | 未 O | 未 N | 未 G | 原 S4.3 有动作；C 的调用端明记可能空成功，必须回读 |
| `send_poke` | 插件 L:440902553 | 未 O | 未 N | 未 G | 原 S4.3 |
| `group_poke` | 插件 L:226620319 | 未 O | 未 N | 未 G | 原 S4.3 |
| `friend_poke` | 插件 L:226620269 | 未 O | 未 N | 未 G | 原 S4.3 |
| `get_profile_like` | 插件 L:247993651/483691429；列表和计数可能需合并 | 未 O | 未 N | 未 G | 原 S4.3 |
| `get_record` | 插件 L:151571424；格式转换另需 FFmpeg 插件 D，响应格式待验 | 未 O | 未 N | 未 G | 原 S4.3/S6.3 |

### 2.3 SnowLuma 扩展 12

| SurfCore 动作 | LLBot 9.x | LLOneBot（旧） | NapCatQQ（历史） | Lagrange.OneBot（旧） | SnowLuma 2.2.1 |
|---|---|---|---|---|---|
| `fetch_ptt_text` | 插件＋自写 L:308868025「语音消息转文字」；映射 message ID / `{text}`，精确动作名未核 | 未 O | 未 N | 未 G | 原 S6.3；`get_ptt_text`/`get_record_text` 为 S 的别名 |
| `fetch_face_entity` | 自写 L:226251326/226300088 仅证明普通 `face` 可发；完整实体目录未证 | 自写（本地目录）/未 O | 自写（本地目录）/未 N | 自写（本地目录）/未 G | 原 S4.4（与普通 `face` 段不同） |
| `fetch_custom_face_detail` | 插件＋自写 L:227239885 证实收藏读取；ID/备注/排序、分页与变更是否保留未证 | 未 O | 未 N | 未 G | 原 S4.3 |
| `add_custom_face` | 未 L:无；自写本地收藏仅替代 | 未 O | 未 N | 未 G | 原 S4.3 |
| `modify_custom_face` | 未 L:无；自写本地备注仅替代 | 未 O | 未 N | 未 G | 原 S4.3 |
| `get_mini_app_ark` | 未 L:252765517/252772577 只证明发 JSON 卡片；自写文本降级不等价 | 未 O | 未 N | 未 G | 原 S4.3；历史有「发送成功但点不开」 |
| `get_qzone_msg_list` | 未 L:无；授权 Web provider 才可自写 | 未 O | 未 N | 未 G | 原 S4.4 |
| `get_qzone_msg_detail` | 未 L:无；授权 Web provider 才可自写 | 未 O | 未 N | 未 G | 原 S4.4 |
| `send_qzone_msg` | 未 L:无；授权 Web provider 才可自写 | 未 O | 未 N | 未 G | 原 S4.4 |
| `delete_qzone_msg` | 未 L:无；授权 Web provider 才可自写 | 未 O | 未 N | 未 G | 原 S4.4 |
| `like_qzone` | 未 L:无；授权 Web provider 才可自写 | 未 O | 未 N | 未 G | 原 S4.4 |
| `comment_qzone` | 未 L:无；授权 Web provider 才可自写 | 未 O | 未 N | 未 G | 原 S4.4 |

### 2.4 未登记但 `engine-bot` 已暴露 4 项

| SurfCore 动作 | LLBot 9.x | LLOneBot（旧） | NapCatQQ（历史） | Lagrange.OneBot（旧） | SnowLuma 2.2.1 |
|---|---|---|---|---|---|
| `can_send_image` | 自写按已核能力报，L:226391767 只证实发图，原查询名未证 | 未 O | 未 N | 未 G | 原 S4.2 |
| `can_send_record` | 自写按就绪状态报，L:226392170 / D FFmpeg；不以发真语音做探针 | 未 O | 未 N | 未 G | 原 S4.2 |
| `delete_msg` | 插件 L:124033506 | 未 O | 未 N | 未 G | 原 S4.2 |
| `set_friend_remark` | 插件 L:234354198 | 未 O | 未 N | 未 G | 原 S4.3 |

通过 `supportedActions` 或 `extraActions` 声明**实际已验证**的动作；表内未声明仍会被拦，`passthroughUnknown` 不能修复表内缺口。保留原同步 `capabilities` 协议，另加带来源、版本、时间和状态的能力报告；移除非 legacy 的默认 assumeCore/assumeCommon，不把登录成功等同于每个动作可用。

## 3. 动作以外的对等矩阵

| SurfCore 能力 / 路径 | LLBot 9.x | LLOneBot（旧） | NapCatQQ（历史） | Lagrange.OneBot（旧） | SnowLuma 2.2.1 |
|---|---|---|---|---|---|
| 正向 HTTP action、WS 事件 / echo、反向 WS/HTTP 上报 | 插件 D；HTTP SSE 也有，不与 WS 并收后重复派发 | 未 O（历史谱系不等于制品支持矩阵） | 未 N | 未 G（v2 明确缺 OneBot 11） | 原 S3/S4.6 |
| `message/private`、`message/group` | 插件 L:模「消息」、D 事件/段配置；临时会话另验 | 未 O | 未 N | 未 G | 原 S5 |
| `message_sent` 自发回显 | 插件 D `reportSelfMessage`，上报字段另验；不关闭自回环过滤 | 未 O | 未 N | 未 G | 原 S5.3，默认关闭 |
| `notice/notify` 的 `poke` | 插件 L:模「戳一戳」，`operator_id/user_id/target_id` 归一 | 未 O | 未 N | 未 G | 原 S5 |
| `notice/group_increase` / `group_decrease` | 插件 L:模「群成员新增/减少」；`kick_me` 等子类型待核 | 未 O | 未 N | 未 G | 原 S5 |
| `notice/group_ban` / `group_admin` | 未 L:当前抓取的事件目录不足以确认两模型；不能从写接口推出事件等价 | 未 O | 未 N | 未 G | 原 S5 |
| `request/friend` / `request/group` | 插件 L:模「好友申请/申请加群」；invite、flag 生命周期另验 | 未 O | 未 N | 未 G | 原 S5 |
| `notice/friend_recall` / `group_recall`、`group_upload` / `offline_file` | 插件 L:模「好友消息撤回/群文件上传」；其余未证 | 未 O | 未 N | 未 G | 原 S5 有好友/群撤回、群上传；`offline_file` 未 S5 |
| heartbeat / lifecycle `connect` / WS `open/close/error` | 插件 D `heartInterval`、WS；自写连接和事件健康归一，确切 lifecycle 包未证 | 未 O | 未 N | 未 G | 原 S5 + C §2.7 |
| `notice/bot_status`、`status.good` 的真实收包健康 | 自写 D 内部 `bot/status` + L `get_status` 同用途 + 观察时间戳；SnowLuma 同名事件未证 | 自写/未 O | 自写/未 N | 自写/未 G | 原 S4.2/S5，`good` 不是仅 TCP 在线 |
| `text`/`at`/`reply`/`face` / CQ 字符串↔段数组 | 插件 L:226195014/226302513/226300088、L:模、D；`at=all` 仍受 SurfCore 禁止 | 未 O | 未 N | 未 G | 原 S5/S6 |
| `image`/`record`/`video`/`file`，上传、下载和回读 | 插件 L:模、§2；语音/视频转码另需 D FFmpeg；自写可选文件/URI/过期 URL 一致层 | 未 O | 未 N | 未 G | 原 S6 |
| `forward`/`node` 与嵌套媒体；`qq_get_forward_msg` | 插件 L:159742006、226189040、226189162、L:模；自写 SurfCore 绑定/渲染/深度限制 | 未 O | 未 N | 未 G | 原 S4.3/S6；自写 C 约束仍保留 |
| 系统表情目录、收藏表情列/看/备注/收藏/发、`mface` | 插件 L:227239885 和 L:模「MfaceSegment」；自写本地目录/备注/图片发送；QQ 云收藏写及实体未证 | 未 O | 未 N | 未 G | 原 S4.2–4.4/S6；本地笔记同样为 SurfCore 自有 |
| 群相册：相册列表、媒体列表、上传 | 插件 L:371903958/449542365/371578207；上传视频、原接口精确命名与权限未证 | 未 O | 未 N | 未 G | 原 S4.4 |
| 群相册：评论、赞/取消赞、删除单个媒体 | 未 L:无；L:377144215 删除**相册**不是删除单个媒体 | 未 O | 未 N | 未 G | 原 S4.4 |
| `qq_status`/群管/申请/历史工具；本地上下文、未读水位、联动唤醒、会话令牌、审计 | 自写 C、复用现有 MCP/bridge；QQ 动作与事件依赖本表插件 | 自写 C，底层未 O | 自写 C，底层未 N | 自写 C，底层未 G | 自写 C，协议部分原 S4/S5 |
| 本地 TTS、语音库、`qq_send_voice` 落地验证、可选转写 | 自写 C：TTS/库与校验；插件 L:226254797/226392170/308868025 + D FFmpeg | 自写 C，协议未 O | 自写 C，协议未 N | 自写 C，协议未 G | 自写 C TTS/库与验证；原 S6 发送/转写 |
| B站工具、B站标题+可点链接默认；可选富卡 | 自写 C 纯文本 / B 站业务；插件 L 普通 JSON，miniapp 未证 | 自写 C 文本，富卡未 O | 自写 C 文本，富卡未 N | 自写 C 文本，富卡未 G | 自写 C 文本/B站；原 S4.3 miniapp、点击不保证 |
| 多账号、扫码、重连交接 | 插件 D NTQQ 首次扫码，原 D 多实例，文档注明共享插件数据；自写 SurfCore 账号隔离 | 未 O | 未 N | 未 G | 原 S2.2 多 PID；**缺** S2.2 独立 QQ 扫码，交给官方 QQ |
| 凭据、会话、端点与分权 | 插件 D NTQQ Auth/OneBot token 分离、L:165659467 cookies；自写 SurfCore 密钥治理。cookie 动作存在不等于获 QZone 授权 | 未 O | 未 N | 未 G | 原 S3/S6，WebUI token 另域 |
| WebUI 总览、登录/实例、端点配置、日志、在线更新 | 原 D 本体控制面，插件 D OneBot 设置；与 S7 的日志功能/升级责任并不等价 | 未 O | 未 N | 未 G | 原 S7 |
| 统一 WebUI：状态/诊断、读写调试、备份恢复、更新编排、通知/导出/储存管理 | 自写 C/S7；LLBot D 有扩展点、日志与更新，调试同等、导出与备份能力未证 | 自写 C，原生未 O | 自写 C，原生未 N | 自写 C，原生未 G | 原 S7；现 SurfCore 代理/嵌入不是所有条目自有实现 |

## 4. SnowLuma 219 动作按域：不要用总数替代交付范围

按 S4 的统计口径：219 个注册定义（214 常规、5 流式；隐藏 quick operation/别名不另加总）。下表 14 个模块统计行的数量之和为 219；5 个流式在最后两个模块的 6 个定义中，清理临时文件不是流式。别名独立定义按源清单计数，跨项功能不重复作覆盖率。SnowLuma 的占位或业务回读失败不计为功能已对等。

| 域 / SnowLuma 定义数 | LLBot 公开可用面 | 余量与处理 |
|---|---|---|
| 信息 5／消息 6／好友 3 | L 基本信息、收发、单条查询/撤回、好友列表/删除/陌生人 | P0/P1 先过参数、临时会话；`send_custom_face` 与纯图片的产品差异保留，见 §5 |
| 群信息 7／群管理 24／请求 2 | L 群/成员/荣誉/系统消息、常见群管和两种审批 | P1 核心；P2 入群搜索、管理员权限项、标签、群邀请/历史策略等按需核；不实现 SnowLuma 群匿名占位的假成功 |
| 群文件 12 | L:文件目录覆盖发送、列表、URL、移动、删除、改名和文件夹管理等同用途项 | P1 群/私上传和回读；P2 完整条件与权限审计，不能用普通附件替群文件或相册 |
| 通用扩展 115（互动、贴纸、历史/已读/转发、群扩展、资料、媒体、凭证、卡片、AI 语音、闪传、收藏及杂项） | L 列有许多同用途项，包括历史转发、戳赞、群公告/精华、媒体、AI 群语音、闪传及 OCR，非全量 | P1 实际使用能力；P2 闪传/AI 语音/OCR/高级群扩展逐项接受；不对外暴露原始包或密钥、也不复制故障占位。列表中的 `set_restart`/`create_collection`/`.get_word_slices` 等不以返回可调用计功能 |
| 群相册 9 | 插件部分 L（另有创建/删除相册，非同一件事） | P2 核图/视频 split、评论/点赞/取消赞/删单项；alias 不重复做实现 |
| QZone（本人 12、公共流 14） | 未 L，无同用途 OneBot 目录 | P1 开始两条已用读取、P2 四条受控写入；其余 20 个定义单列需求、非默认范围 |
| 流式上传 2／流式下载 4 | L 有文件与缓存，无同形 stream-action 证据；S4.6 提到镜像历史 NapCat 约定 | P2 自写有上限的传输层，必要时明确不兼容外部 Streaming API；不把普通上传冒充分片兼容 |
| 系统表情 4 | L 有普通系统表情发送，完整目录/实体/超表情映射未证 | P1 最小系统表情回退；P2 自有合规目录，按 ID/版本匹配，动态素材另核授权 |

## 5. 补洞清单：沿现有工具、页面和错误链路补，不另建产品入口

| 编号 / 优先级 | 缺口及 SurfCore 补齐方案 | 凭据 / 风控 / 许可 | 验收与仍缺时的界面表现 |
|---|---|---|---|
| P0-A 动作・事件契约 | `createQQEngine` 在业务层唯一进出；在驱动内做 HTTP/WS 适配、已验证 action/alias 参数映射、`send_msg` 路由、4 个能力表遗漏处置；事件适配 `engine-bot`。SnowLuma SDK 仅 legacy 按需，去 4 处静态依赖及生产直连回退；旧 `mcp__snowluma__*` 名/白名单/提示词不改，`mcp__social__*` 保持。 | 启动仅查安全只读状态，不用发消息、点赞、群管等写入探测；一账号一个事件源，禁止跨引擎监听合流。 | 夹具验证 52 项逐项门禁、已知/未知/不支持，结构化 `code/error/hint`；private/group 消息、回复/@、负消息 ID、重复、断线恢复和历史缺口；心跳/登录/收包分离，延迟写入结果未知时不重发。UI 不把“HTTP 有响应”当在线。 |
| P0-B 多账号/扫码/凭据 | 同一「QQ 桥接」页展示安装→进程→传输鉴权→QQ 在线→未证实或健康；以 `(engineInstance, accountId)` 隔离会话/文件/事件/队列。LLBot 优先打开引擎官方登录界面，只有核实公开 API 再嵌二维码；SnowLuma 交给官方 QQ。切换先停旧发送/订阅，连接新实例后校验 `self_id`，引擎断开时显式提示，不自动用其他账号。 | LLBot 签名 Auth Token、OneBot HTTP/WS token、WebUI token、QQ 登录会话和 Web 扩展 cookie 各自隔离；文件 ACL 或系统凭据存储，管理面仅回环，禁止把 token 回写/片段日志/导出。D 文档的 LLBot 共享插件数据不能宣称独立，若令牌必须独占则使用隔离数据目录，或明示限制。QQ 设备验证由用户完成，不代扫码、不处理绕过。 | 双账号假数据演练（包含同群/消息 ID、跨账号查回执或回读拒绝）、过期/重新认证、拒绝激活新引擎时保持旧配置、异常显示下一步；专用账号授权后才验首次扫码和重启恢复。 |
| P0-C 管理面底线 | 自有 QQ 桥接页做状态、探活、引擎/账号/端点设置、错误恢复、最小脱敏日志；复用现有状态控件；仅 legacy 走 SnowLuma 管理 API/内嵌页。把“停止我启动的进程”和“断开外部进程”分成两项。 | 配置修改与写动作分别授权、操作审计，动作 token 不能改控制面；仅回环/no-store。 | 错误/离线/配置失败在当页展示 `code/error/hint`，重试只读；没有启动所有权不显示/执行强制停止；端点/密钥更改需独立确认，不误改 legacy。 |
| P1-A 群管、请求、戳与赞 | OneBot 扩展映射 `user_id/target_id`、群/私类型、成员角色、操作员、申请 flag 与 `add/invite`；`send_like`、名片赞读取/计数、QZone 赞、群相册赞、表情回应五类区分；群系统消息缺失不是“没有申请”。资料改写（`long_nick`、`personal_note`、昵称）必须回读。 | 保留群白名单、会话 token、群主/管理员角色约束、已有确认和写审计；给戳/名片赞加按账号/目标速率限制，风控失败不循环换 alias 或账号。 | 私聊/群戳各一次规范回包，己方通知不误唤醒，资源/戳身份不串，禁言/解禁、踢出、管理员变化、入群邀请和拒绝权限都有正反夹具；资料成功但未变化显示 `applied:false` 而非成功。 |
| P1-B 合并转发、历史、媒体/文件 | `qq_get_forward_msg` 收敛 `id/message_id` 与上游 `messages` 形状，区别转发 ID、当前消息 ID、会话本地 seq；规范 `QQ/forwarded-chat-record` 的来源标识、嵌套 ID、媒体引用。`get_msg`/`get_image`/`get_record`/文件 action 统一为受控媒体引用，通过引擎公开接口刷新临时链接；群、私文件分别发；本机文件用允许根读入，远端引擎协议支持时用受限传输，不把宿主路径交给另一台机器。 | 访问限定当前 token 会话中已见消息；子转发继承权限，加递归/图片/体积限制，防外部下载跨私网和路径越权、缩短媒体保留；不回显带鉴权的 URL。 | 嵌套转发（含图、表情、失效链接）、跨会话 ID 拒绝、负数 ID、历史页顺序/回补、回读后可关联原消息；同机/跨机文件语义一致，过期刷新失败可行动；不把旧缓存/部分读取当完整结果。 |
| P1-C 语音/转写 | 保留 `qq_send_voice` 的 TTS/本地库与降级为手动文本；用 QQ 发送能力与 FFmpeg 插件处理兼容音频，`get_msg(record)` 回读确认落地；转写优先接 L:308868025 后归一 `{text}`，显式区分“尚无文本”“不支持”“上游失败”。可选本地 ASR 独立标 `source=local-asr`，不冒充 QQ 转写。 | 按个人/群授权读取原音，默认语音不外发到云 ASR；独立路径、大小、时长、并发和发送频率限制。 | 确认没媒体传输时禁用语音发送，TTS 失败不伪造发送；只在回读到 `record` 标 `verified:true`；针对收到的群/私语音检验转写，发出的语音空文本不盖过已发送状态。 |
| P1-D 系统/自定义表情第一层 | 系统 `face` 数字码与实体目录分开，SurfCore 可用独立许可的静态表和未知 ID 文字回退。`qq_list_stickers` / `qq_get_sticker_image` 接 L 收藏列表适配，区分原生/本地或已缓存；`qq_sticker_note` 仍只改本地笔记；`qq_send_sticker` 走现有图片段而非假称是原生 QQ `mface` 气泡。 | 系统表情图、动态包只用经许可资产；收藏实体访问与下载受会话范围、远程 URL 和隐私限制。不抄 S 的目录或媒体。 | QQ ID/MD5 不跨账号合并，空/异常/不完整页不能清本地库；发单独表情气泡并保留 @/reply 规则；菜单区分“本地备注”和“QQ 官方备注”。 |
| P1-E / P2-A QZone 六动作 | `qq-extra` 的自有扩展 provider 挂进同一 engine，保持 `mcp-social qzone_*` 工具名。先读① `get_qzone_msg_list` → `msglist/total` + 分页/隐私，② `get_qzone_msg_detail` → `tid/content/comments/replies`；后写③ `send_qzone_msg` 返回真实 `tid`，④ `delete_qzone_msg` 只删当前账号拥有的 `tid`，⑤ `like_qzone` 区分已点赞/受限，⑥ `comment_qzone` 返回 `comment_id`。选项顺序：公开且经核实的引擎插件 API → 平台允许的授权 Web API → 显式 legacy 或不可用。 | **`get_cookies` 成功不是 QZone 授权**；不抓取现有浏览器 cookie，不读取官方客户端保存凭据，不调未批准的私有接口；授权的个人会话按域/账号隔离，不把 cookie/CSRF 等给 LLM/MCP/UI。四条写保留 `confirm=true`、审计最小化、限额和超时未知不重试。 | 分别测自/他分页、无权、嵌套回复、图 URL 校验；四条写分别在 dry-run 断言零外发、Mock 回读副作用与归属，重登不串账号。无可合法验证的 API 则入口标该引擎不支持，不能返回空列表或声称已经发/删/赞/评。 |
| P2-B 群相册 | 对 9 个定义先锁 `get_group_album_list`/`get_qun_album_list` 及 `get_group_album_media_list`，然后核 L 的上传能否分别接 `upload_image_to_qun_album`、`upload_video_to_qun_album`；`do_group_album_comment`、`set_group_album_media_like`、`cancel_group_album_media_like`、`del_group_album_media` 找不到公开同语义 API 时，只有经许可的 provider/legacy 才开放。允许独立可选模块，但入口仍在同一 QQ 桥接。 | 同级权限、群白名单、媒体授权、限速，删除单媒体二次确认；绝不以删除整个相册替代删媒体。 | 测列表层级、账号和群归属、图片/视频上传不同约束、评论/赞/取消状态、单项删除不波及别项；缺则显示具体按钮不支持而非砍掉整个相册页。 |
| P2-C QQ 收藏写入、实体目录长尾 | `add_custom_face`/`modify_custom_face` 等先查 LLBot 可版本锁定的公开扩展，找不到则本地收藏和备注仍保留，但与 QQ 云端两种状态分开。`fetch_face_entity` / `fetch_sys_faces` / `search_sys_faces` / `fetch_super_face_id` 用许可清晰的本地目录/上游资源，不能从普通 `face` 段反推出动态实体。 | 表情原图及衍生数据按用户授权、适用许可证处理；不调用非公开写入接口，不混用账号表情库。 | `add` 后拿真 `emoji_id` 并回读；`modify` 回读原 QQ 收藏描述；刷新缺数据时保留旧副本；只能本地操作时 UI/MCP 明说“未同步到 QQ 收藏”。 |
| P2-D B 站小程序 Ark | 默认继续 `share-mode.js` 的 `text`（标题+链接），独立的 `bili_cli` 与 B 站动态/评论本来就不是 QQ 能力。`miniapp` 只允许有受权官方生成能力且验证通过的引擎；接口可 `json` 发送不等于有 `get_mini_app_ark`；原样发送官方响应，不篡改签名字段。 | 不照搬旧 appid、代签或复用未授权票据；禁止因为富卡失败重发一条可能已经落地的消息。 | 默认无 Ark action、接收端能点开文本；富卡验证必须 QQ 接收端可点击且回读证实实际落地。`PITFALLS #24` 记录了有 `message_id` 但未入历史/点不开；无法证实则仍是明确标注的纯文本，不算 Ark 对等。 |
| P1-F / P2-E 自有运维 WebUI | P1 做应用/引擎分层日志、筛选、事件流、动作调用关联、脱敏导出与只读调试；写动作测试台默认关闭、按权限和确认开放已声明白名单。P2 做设置备份/恢复 dry-run、更新检查/staging/回退、存储管理和通知；引擎更新留给其官方机制或明确用户操作，SurfCore 只负责自己的制品。 | 管理 token 与业务 token 分离；导出默认不含密钥、消息库和第三方私有数据；清理/恢复要校验、可撤销、二次确认；独立分发前核实 GPL-2.0 各插件（含 FFmpeg 及其二进制依赖）与 NOTICE/SBOM；SnowLuma EULA/完整 LICENSE 未明确授予则不复制、不打包。 | Mock 验证 401、只读 debug、禁止写 GET/任意 action、导出内容脱敏；损坏/不兼容备份不会覆盖、更新中断可回滚。日志/调试/更新/备份的同页入口可用，不把“打开另一产品的 WebUI”当验收。 |

## 6. 实施顺序与切换门槛

| 阶段 | 交付与验收门槛 | 回退或阻塞处理 |
|---|---|---|
| **P0：一个入口，可证明的核心** | 锁主程序/插件/安装方式与目标平台；本地 mock HTTP/WS 合同测试、能力声明与状态/权限测试；用两组模拟账号验证事件不串与失败不重发。选中引擎必须覆盖文本群私聊、@/reply，基础查询、登录/版本/在线状态、账号切换，所有校验失败同页可见。 | 当前研究没有执行真实验收；授权后另用专用账号验证登录、回读和稳态。签名服务不可达或无法接受 → LLBot 保持实验态，现有使用不做静默迁移。 |
| **P1：按既有日常使用验收** | 群管/戳赞/历史/转发/媒体/语音、可用的表情列表与两个 QZone 读；每类区分“原有语义、降级、明确不可用”；离线测试和专用账号实测分开。 | 若用户使用的现有能力未对等（尤其 QZone 或云收藏），仍让对应账号显式使用已部署 legacy；统一页面显示实际驱动，无后台自动补写。 |
| **P2：长尾与完整管理** | 条件允许才接 QZone 写、群相册扩展、QQ 云收藏/系统实体、Ark；完成日志/调试/更新/备份等运维项。219 动作全量若成正式目标，须单独对每个定义写输入/输出/权限/事件/验收，而不是 48 项通过就宣布完成。 | 不能合法/安全提供的标不可用，有局部等价方案就如实标来源；长期止损在维护与许可失效时冻结插件版本或退出该能力，不复制专有代码或依赖未经复核的存档。 |

**发布时的最小验收产物**：每个引擎/模式固定 `engineVersion + plugins + adapterVersion`，逐动作/事件/消息段导出 `documented / fixture-passed / live-passed / unsupported / unknown`，把可用性、来源、边界与下一步投影到同一 QQ 桥接页和 MCP 错误里。不同形态的成功不得互相计数（文本链接≠小程序、图片段≠云收藏、文件≠相册、收到 ping≠QQ 会话在线）。
