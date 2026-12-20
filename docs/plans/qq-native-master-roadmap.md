# SurfCore-X 零前置 Native QQ 总路线图（Master Roadmap）

> 状态：总规划基线 v1.0（2026-12-20，Asia/Hong_Kong）　范围：`_dev/surfcore`
> 性质：只写方案，不改生产代码；未运行真实 QQ 登录、未发消息、未触碰用户 `config.json`/`state/`、未碰 `D:/E:` 分发包、未提交 git。
> 定位：本文是蜂群分阶段实施的**总路线与验收门**；契约细节以下列配套子文档为准，本文引用而不重复：
> - [qq-native-contract-and-acceptance.md](qq-native-contract-and-acceptance.md)：QQEngine 门面契约、错误/健康/能力/事件规范、80 项功能验收矩阵（P0 43 / P1 22 / P2 15）、J01–J12 用户旅程、测试文件名。
> - [qq-native-protocol-design.md](qq-native-protocol-design.md)：自研协议引擎的进程/IPC 边界、模块责任、写账本与限流、清洁室与准入停止条件。
> - [qq-native-qqbridge-ui.md](qq-native-qqbridge-ui.md)：同一管理壳下的 Native 页信息架构、`/dsh-surfcore/api/qq/*` 接口清单、二次确认矩阵、Astra 主题 token 约束。
> - 历史输入：[self-hosted-qq-protocol.md](self-hosted-qq-protocol.md)、[qq-runtime-standalone.md](qq-runtime-standalone.md)、[oss-qq-engine-evaluation.md](../reviews/oss-qq-engine-evaluation.md)、[oss-qq-engine-parity-matrix.md](../reviews/oss-qq-engine-parity-matrix.md)、[snowluma-feature-parity.md](../reviews/snowluma-feature-parity.md)、[qq-runtime-action-matrix.md](qq-runtime-action-matrix.md)、[snowluma-license-and-source.md](../reviews/snowluma-license-and-source.md)。

---

## 0. 一页结论

1. **唯一主路线是 Native（自研协议/传输核心）**：SurfCore-X 安装包自带 QQ worker 子进程、协议核心与 `NativeQQBackend`；用户只装 SurfCore-X，只提供 QQ 账号并完成 QQ 官方要求的验证（扫码、设备确认、短信/验证码、滑块等）。不要求也不默认引导安装桌面 QQ、SnowLuma、LLBot、NapCat、系统 Node、代理、外部签名/中转服务。
2. **SnowLuma 从「前置」降为「可选兼容后端」**：`legacy-snowluma` / `external-onebot` / `llbot` 只服务已经自装的存量用户，可保留、可一键回退，但**不计入 Native 验收，不出现在首屏探测与新手路径，不做默认回退**。新装默认后端的切换只在 G3 通过、G2 绿灯且用户拍板（D3）后发生。
3. **现状基线（必须诚实）**：`resolveQQBackend()` 缺省仍是 `legacy-snowluma`；`package.json` 仍硬依赖 `@snowluma/sdk`、`@snowluma/mcp` 并有 `postinstall: patch-snowluma-sdk.mjs`；`src/qq-native/` 已有 `protocol.js`（`ProtocolDriver` + `MockNativeProtocolDriver`）、`session.js`（`NativeQQSession`、`NativeQQSessionManager`、`MemoryCredentialStore`、`CallbackCredentialStore`）、`capabilities.js`，但只是**未接线的离线 mock 原型**，没有 `NativeQQBackend`，没有任何真实协议/网络/登录；`qq.enabled` 没有生产读者；`core.health()` 缺省会把空壳后端当健康。Phase 0 第一件事就是让这些「说真话」。
4. **主路线模块固定为十二块**（§2.2）：设备身份与签名、登录/二维码/续期、SSO/RPC 传输、Protobuf/编解码、OIDB 服务、事件推送解码、消息与富媒体、联系人/群/群管、扩展（QZone/收藏表情/小程序/语音转写/群文件/群相册/流式）、原生辅助层与跨平台、协议版本适配与热更新、Worker/IPC 与策略/存储。每条都有目标目录、接口、测试名和所属阶段。
5. **实网有闸门**：Phase 0–1 纯离线可做（mock/夹具，不联网 QQ）；Phase 2 才碰真实网络，且开工前必须过 **D1 准入拍板**。G2（W8）是 Go/No-Go：干净机器、只用随包运行时、无任何外部 QQ 程序/服务，完成设备登记→扫码→登录→心跳→收→发→重启续期。**G2 不过就不切默认、不宣传支持真实 QQ**；只允许有界延期或转 D2 讨论，不用 SnowLuma/LLBot 顶替验收。
6. **不承诺的事**（§1.4）：不承诺「免任何验证」、不承诺账号不被风控、不承诺具体某天上线、不承诺端到端 exactly-once 发送、不承诺首版即 219 个 SnowLuma 动作全绿、不承诺绕过签名/验证/设备保护、不承诺跨平台同日可用（Windows x64 先行）。
7. **工期是估算不是承诺**：G6（首发 GA）排在 W32 前后，前提是 ≥5 个并行工作流、至少 2 个专用测试 QQ 号与 1 台干净 Windows 测试机；G2 若延期或失败，后续整体顺延或转 D2。单个工作流串行做则按比例放大。
8. **视觉个性化轨道独立并行**：QQ 路线只在管理页消费语义 token，不写颜色/材质常量；两条轨道无代码前置关系，互不阻塞（§8）。

---

## 1. 目标口径

### 1.1 「零前置」的可验收定义

> 零前置 = 在干净的 Windows x64 标准用户账号机器上，**只运行 SurfCore-X 安装包（含随包 Node 运行时 `runtime/node`）** 就能完成：启动 → 看到 Native 后端可用 → 扫码/确认登录 → 收发消息 → 管理。用户额外只需提供：**QQ 账号、网络、硬盘空间，以及 QQ 官方在登录时要求的验证交互**。

| 类别 | 属于零前置（允许） | 不属于零前置（禁止作为前置或默认引导） |
|---|---|---|
| 本地程序 | SurfCore-X 自身、随包 Node、随包签名的 QQ worker、随包原生辅助组件 | 桌面 QQ（NTQQ）、SnowLuma、LLBot/LuckyLillia、NapCat、Lagrange、单独安装的 Node/Python、FFmpeg 外部安装、代理软件 |
| 外部服务 | QQ 官方服务端；SurfCore 自己的版本更新/协议 profile 分发（可缺省离线运行） | 第三方签名/中转服务及其 Auth Token（如 `auth.luckylillia.com` 一类）、他人提供的 cookie、远程代挂 |
| 账号材料 | 用户自己的 QQ 账号；官方要求的扫码、设备二次确认、短信/验证码、滑块 | 读取其他 QQ 客户端保存的登录令牌/数据库、导入别的客户端 cookie、共享账号池 |
| 用户操作 | 在 SurfCore 管理页扫码并完成官方验证；授权设备登录 | 手动编辑 JSON 才能用、手动装运行时、手动开端口/放行防火墙脚本、注册第三方开发者账号（官方机器人路线除外，见 §2.3） |

**诚实的边界**：零前置说的是「本地软件与前序条件为零」，不是「离线可用」也不是「不要验证」。平台若要求手机 QQ 确认，这属于明确披露的用户交互。协议核心只使用平台允许的设备注册/登录/签发票据流程，不伪造硬件指纹、不规避验证、不破解或替换客户端保护。

### 1.2 「SnowLuma 对等能力」的三层定义

对等不是一句口号，按三层逐项记账（证据状态：`documented` / `fixture-passed` / `live-passed` / `partial` / `unsupported` / `unknown`，每项绑定 `accountId + backendId + buildId + profileId + 时间`）：

| 层 | 定义 | 范围（数量） | 验收证据 |
|---|---|---|---|
| **L1 调用面对等** | SurfCore 现有所有经 SnowLuma 走的动作、事件、字段都能在 Native 上工作，调用方行为不变 | 动作 52 = 27 core + 13 common + 12 SnowLuma 扩展；事件 `message.private/group`、`notice`、`request`、`meta_event.heartbeat/lifecycle` 等被消费族 | `ACTION_CAPABILITY_TABLE` 逐项 `live-passed` 或经用户同意的 `partial/unsupported`；`scripts/test-qq-cutover.mjs` 静态扫描无旁路 |
| **L2 产品功能对等** | 80 项功能验收矩阵（A 核心聊天 13 / B 群与好友管理 13 / C 请求互动资料 12 / D QZone 8 / E 群文件相册与公告 6 / F 长尾 10 / G WebUI 登录账号进程配置日志调试备份更新 18） | 80 项：P0 43、P1 22、P2 15；J01–J12 全旅程 | `qq-native-contract-and-acceptance.md` §2–§3；G3 要求 P0 全过，G4 要求 P1 全过，G5 要求 P2 有结论 |
| **L3 SnowLuma 动作全集对等** | SnowLuma 2.2.1 注册的 **219 个动作**（214 常规 + 5 流式；含别名归一）每个都有结论：`live-passed` / `partial`（写清缺哪个参数或哪种场景）/ `unsupported`（必须结构化报错并给替代路径） | 219 项 + 20 余种消息段 + ELEMENT_MANIFEST 往返 | 自动生成的覆盖台账 `docs/reviews/qq-native-parity-ledger.md`（由 `scripts/qq-native-parity-report.mjs` 从能力快照生成），G5 审核 |

**对等承诺**：以 L3 为目标做全，但上线门槛按 L1 → L2 → L3 逐层抬。任何未实测的动作在 UI 与工具返回中只能是 `unknown`/`unsupported`，不得以「名字在表里」「mock 跑通」「SnowLuma 文档里有」当成 `supported`。纯占位类动作（如 `bot_exit`、`clean_cache`、`set_restart`、`set_group_anonymous` 等 SnowLuma 自身为 ok 占位或失败占位者）在 Native 里按**产品语义**实现或明确 `unsupported`，不照抄占位。

### 1.3 保留为可选兼容的能力（不进验收）

| 保留项 | 形态 | 约束 |
|---|---|---|
| `external-onebot` / `legacy-snowluma` | 已有 SnowLuma 的用户继续用；`qq.backend` 显式配置 | 不打包、不下载、不首屏探测；缺 SDK 时动态加载失败给结构化错误；P6 之后最多保留 2 个 minor 再评估 |
| `llbot`（LuckyLilliaBot） | 已有 LLBot 的用户可选 | 维持既有显式白名单与 `LLBOT_SUPPORTED_ACTIONS`；不把其 Auth Token 流程写进新手路径；GPL 边界不打包 |
| `mock` | 离线演示/测试夹具 | 只用于测试与显式演示，不进入真实用户默认 |
| 第三方 OneBot v11 客户端接入我们 | 已有的 `src/qq-runtime/server.js` HTTP/WS 服务端 | 保留为高级能力，非默认路线，安全加固按现有契约 |

### 1.4 明确不伪装、不宣称的能力

- 不把 `mock` 驱动、夹具通过、UI 出现二维码当「已支持真实 QQ」；在 G2 前，`native` 状态只能是 `offline/experimental`，页面不得出现「QQ 已在线」。
- 不宣称支持「任意设备开箱、无需任何验证即可登录」；不宣称多端并存行为、后台存活、地区/账号类型差异已覆盖。
- 不宣称 QZone、小程序 Ark、语音转写、群相册、闪传、OCR 等长尾「一定有」；这些依赖平台 Web 接口/权限，逐项实测，不行就 `unsupported` + 替代（纯链接、本地贴图、手动操作），且不冒充已送达。
- 不宣称消息 exactly-once；发送超时/断线一律 `QQ_RUNTIME_RESULT_UNKNOWN`（或 `QQ_NATIVE_SEND_UNKNOWN`）不自动重发。
- 不宣称支持官方机器人之外的非个人号身份；若走官方机器人需单独立项、独立后端 id（`official-bot`），不伪装成 `native`。
- 不把 SnowLuma 的 EULA 许可说成我们可以复制；不展示 SnowLuma 私有源码/二进制。

---

## 2. 技术路线与取舍

### 2.1 路线对比与定位

| 路线 | 用户得到什么 / 前置 | 能否零前置 | 结论 |
|---|---|---|---|
| **A. 自研直连协议核心（Native，主路线）** | 只装 SurfCore；自己的 QQ worker 以独立客户端身份走平台协议完成设备登记→登录→收发；不依赖桌面 QQ | ✅ 能 | **唯一排期、唯一计入验收的主路线**。Phase 0–1 离线先行，Phase 2 起受 D1/G2 约束 |
| A′. 官方 QQ 机器人接口（`official-bot`，条件备选） | 零本地前置；但需要开放平台机器人身份、主体认证、被拉进群，权限与个人号不同（无好友/QZone/个人资料等对等） | ✅ 本地零前置，但身份不同 | 仅在 D2 用户同意改为机器人身份时单独立项；不能顶替个人号对等验收 |
| B. 自研本地客户端桥接（不注入，仅当平台发布受支持 IPC/API） | 仍需官方桌面 QQ 安装、登录、验证与兼容版本 | ❌ 不满足 | 仅作 ADR 观察项，不排期；**不做注入/hook、不读 QQ 本地数据库/令牌、不逆向客户端保护** |
| C. 自写桥接 + 注入 NTQQ（SnowLuma 形态的自研版） | 需桌面 QQ 与其版本 | ❌ 不满足 | 与零前置冲突，且法律/许可/风控风险最高，不采用 |
| D. 外部现成引擎（LLBot 等） | 需用户装外部程序 + 常需第三方 Token | ❌ | 只保留为已有用户的兼容后端，不作默认/回退兜底 |
| E. 内置第三方签名/中继服务 | 需外部服务可用与令牌 | ❌（且信任与合规风险） | 不采用；`SigningProvider` 只允许本地设备凭证签名，不接第三方 token 服务 |

### 2.2 主路线 A：自研协议/传输核心模块拆分

术语说明：`SSO`/`OIDB`/`Highway`/`Protobuf` 是 QQ 生态的常用结构名。具体命令号、服务名、字段号、加密/完整性算法、登录入口**不写死在任何代码或本文里**，全部进版本化 `ProtocolProfile`（§2.5）；命令号等只在取得可合法使用的规范、公开行为研究或经同意的黑盒观测证据后登记。下文职责是责任边界，不是对私有实现的说明。

| # | 模块 | 目标目录（新增，均在 `src/qq-native/` 下） | 核心接口 / 数据 | 关键行为与负例 | 验收测试 | 阶段 |
|---|---|---|---|---|---|---|
| 1 | 设备身份与签名 | `identity/{device-profile.js,registration.js,signing.js}` | `DeviceProfile`；`DeviceRegistration.register(profile)`；`SigningProvider.sign({service,payload,generation})` → 完整性字段；密钥只存 `SecretStore` | 安装 ID 与平台注册 ID 分开；新机/拷贝目录 → 重新授权；不伪造硬件指纹、不冒充别的客户端、不接入第三方 token 服务；注册被拒 → `DEVICE_REGISTRATION_REFUSED` 带 hint；诊断包脱敏 | `scripts/test-qq-native-identity.mjs` | 骨架 P1；真实 P2 |
| 2 | 登录 / 二维码 / 会话续期 | `auth/{qr.js,login-flow.js,state.js,renewal.js,logout.js}` | `Auth.begin/status/refresh/cancel/logout`；状态 `signed_out→awaiting_user(qr-ready→scanned→confirmed)→verifying→online`，旁路 `expired/needs_user/revoked/blocked/network_error` | 每个 `qrId` 短时、attempt 隔离、过期旧码返回 `QR_EXPIRED`；不自动轮换二维码刷风控；续期单飞原子写入，撤销后旧凭据不得覆盖；确认后先 `get_login_info` 身份自检，不符 → `ACCOUNT_MISMATCH`；用户主动注销才清本地会话 | `scripts/test-qq-native-login.mjs` | P1 mock / P2 real |
| 3 | SSO / RPC 传输 | `transport/{link.js,framing.js,sso.js,rpc.js,heartbeat.js,reconnect.js}` | `Transport.connect/read/write/close(state)` 与 `SessionRpc.call(serviceId, payload, {deadline,generation})` 分离 | 分片/粘包、超长帧、请求关联、无匹配响应、限长队列；连接存活 ≠ 已认证 ≠ 可收包（三信号）；心跳 `SsoHeartBeat` 类推送仅作「收包健康」证据之一；只对瞬态网络错误退避带抖动；限流严格等 `retryAfter`；协议不符不试探旧协议 | `scripts/test-qq-native-transport.mjs` | P1（对 mock 服务）/ P2 |
| 4 | Protobuf 与编解码 | `codec/{wire.js,reader.js,writer.js,schema-registry.js}`；schema 在 `profiles/qq/schemas/**` | `encode(schemaId, value)` / `decode(schemaId, bytes)`；`SchemaRegistry` 按 `schemaId@version` | 自研/生成 codec 锁工具链版本与来源；64 位 ID（QQ 号、群号、message_id）一律字符串或 BigInt 边界，不进 `Number`；未知字段保留或安全忽略；截断/超长/嵌套深度/压缩炸弹有界并只记元数据；黄金向量 | `scripts/test-qq-native-codec.mjs` + `scripts/fixtures/qq-native/codec/*.json` | P1 |
| 5 | OIDB / 服务路由 | `services/oidb/{envelope.js,service-registry.js}`；`services/{system,friend,group,group-admin,message,notice,request,profile,interaction}/` | 每个服务导出 `{ method, requestSchema, responseSchema, scope, effects:'read'|'write', sinceProfile, encodeRequest, decodeResponse }`；`ServiceRegistry.resolve(method, profile)` | 未知服务/动作拒绝，不允许业务方传任意服务号；权限、管理员角色、目标作用域 worker 与宿主二次校验，服务器最终判定；读写分离授权；证据按 profile 绑定 | `scripts/test-qq-native-services.mjs`、`scripts/test-qq-native-groups-requests.mjs` | P1 骨架 / P3–P4 实测 |
| 6 | 事件推送解码 | `events/{frame-router.js,decoders/{message,notice,request,heartbeat,member-change}.js,normalizer.js,dedupe.js,cursor.js}` | 线层帧 → `DomainEvent` → `OneBotEvent`；`ConversationRef{kind:'direct'|'group'|'groupTemporary',peerId}`；`eventId` 去重 | 推送帧族（消息/群管/入群申请/成员变更/心跳）按 profile 解码；未知类型只记脱敏元数据；乱序/重复/自回显（`message_sent`）；分会话远端游标，先落库+推进游标再投递，跨重启去重；临时会话与好友不合并；掉线暂停主动唤醒 | `scripts/test-qq-native-events.mjs` | P1 解码器 / P3 实测 |
| 7 | 消息与富媒体 | `model/{conversation-ref.js,message.js,segment.js}`；`media/{highway.js,upload.js,download.js,rkey-cache.js,spool.js,image.js,ptt.js,video.js,file.js}`；运行时侧 `src/qq-runtime/{segments.js,media.js}` | `Message.prepare → Media.prepare/transfer/finalize → Media.resolve(mediaRef)`；消息发送独立走写账本；消息段 text/at/face/reply/image/record/video/json/xml/forward/file/mface… | 上传成功 ≠ 消息送达；rkey/票据限时绑定账号+对象+generation；下载只去批准目的地、防 SSRF、名称规范化、魔数/大小/嵌套上限、spool TTL 配额；图片/语音/视频/文件/合并转发各自验收；转码依赖另审许可；语音发送、回读、服务端转写是三种能力 | `scripts/test-qq-native-media.mjs`、`scripts/test-qq-native-chat.mjs` | P1 骨架 / P3 图片语音 / P4 视频文件转发 |
| 8 | 联系人 / 群 / 资料 / 互动 | `services/{friend,group,group-admin,profile,interaction}/`；`model/{contact.js,group.js}` | `get_friend_list/get_group_list/get_group_info/get_group_member_list/get_group_member_info/get_stranger_info` 分页、缓存失效；`set_group_ban/kick/card/leave/whole_ban/admin`、`delete_friend`、`set_friend_add_request/set_group_add_request`、`send_like/send_poke/set_friend_remark/set_group_remark` | 一次性请求 flag 绑定账号+群+类型+有效期；过期/已处理/失权不同提示；写操作确认等级 R2/R3 与审计（不含正文）；成员/角色变化使缓存失效；资料与 QQ 云收藏/本地收藏分开 | `scripts/test-qq-native-groups-requests.mjs` | P3 查询 / P4 写 |
| 9 | 扩展 | `extensions/qzone/{provider.js,web-client.js,auth-binding.js}`、`custom-face.js`、`mini-app.js`、`voice/{ptt.js,stt.js}`、`group-file.js`、`group-album.js`、`collection.js`、`ocr.js`、`translate.js`、`stream/` | 各自 `provider.capabilities()/invoke()`；QZone 独立授权绑定（不导入其他客户端 cookie，`get_cookies` 成功 ≠ QZone 授权）；语音转写/OCR/翻译/群相册/收藏表情/闪传/流式各自 `supported/partial/unsupported` | 长尾逐项 probe→实测→登记；失败给替代路径（链接卡/本地贴图/手动）；小程序只生成并发送卡片，不保证收件端可打开；流式上传下载 `STREAM_MARK` 暂只对自有 UI/工具开放 | `scripts/test-qq-native-extensions.mjs`（按域拆 D/E/F） | P4 表情/文件 / P5 长尾 |
| 10 | 原生辅助层 / 跨平台 | `platform/{index.js,win32.js,darwin.js,linux.js}`、`store/secret-store.js` + 平台实现；确有需要才加 `src/qq-native/native/helper/`（Rust，窄能力） | `SecretStore.get/set/delete/list`（Windows DPAPI 当前用户、macOS Keychain、Linux 0600/Secret Service）；`Platform.paths()/processGuard()`；`Helper.supervise()` | 第一版纯 Node 22 独立 worker；只有事件循环延迟/RSS/队列/吞吐/损坏夹具证明瓶颈才进原生；原生只加载于 QQ worker，不进 Electron 主进程；不做登录/签名问题的「原生解法」；不打包编译器；Node-API ABI 实测定版 | `scripts/test-qq-native-credentials.mjs`、`scripts/test-qq-native-platform.mjs` | P1 DPAPI / P5 跨平台 / P6 打包 |
| 11 | 协议版本适配与热更新 | `profiles/{schema.json,registry.js,loader.js,verifier.js}`；内容 `profiles/qq/<profileId>.json`；工具 `scripts/qq-native-profile-*.mjs` | `ProtocolProfile`（见 §2.5）只读声明；`ProfileLoader.select(build, caps)`；`SignedProfileFeed`（Ed25519 签名清单，数据非脚本） | profile 与 worker 版本、能力表、存储 schema 分开治理；热更新只替换声明式 profile，不支持远程脚本/任意目的地/凭据策略覆盖；防回退、签名、完整性；切换先阻止新写、排空旧在途、重启 worker、失败回滚上一未撤销版本 | `scripts/test-qq-native-profile.mjs` | P1 格式 / P2 首个真 profile / P7 常青 |
| 12 | Worker / IPC / 策略与存储 | `worker/{entry.js,ipc-server.js,rpc-router.js}`；`policy/{rate-limit.js,send-ledger.js,outcome.js}`；`store/{message-store.js,media-index.js,cursor-store.js}`；运行时侧 `src/qq-runtime/native/{backend.js,supervisor.js,ipc-client.js,action-map.js,events.js}` | `NativeQQBackend extends BackendAdapter`；私有父子进程 IPC：版本化 DTO、`ipcVersion` 握手、限长、deadline、generation、`operationId`；写账本 prepare→committed('可能已派发')→receipt | 每账号单 owner worker；IPC 不开 TCP；固定绝对路径 `shell:false` 最小环境；崩溃只影响该账号；旧 generation 回包丢弃；写：已过派发边界后超时/断线 → unknown 不重放；限流令牌桶按账号×会话×动作类；接收/历史同事务 | `scripts/test-qq-native-contract.mjs`、`scripts/test-qq-native-policy.mjs`、`scripts/test-qq-native-worker.mjs` | P0 骨架 / P1 完整 mock / P3 实网 |

**语言与运行时**：第一版 **Node 22（随包 `runtime/node`）独立子进程**，TS/JS，标准加密用 Node `crypto` 与维护中的库，不自造密码学原语。原生 Rust helper 仅用于已证明的瓶颈或 OS 密钥接口，且隔离为独立进程。**平台顺序**：Windows x64（唯一首发目标）→ macOS（arm64/x64）→ Linux，后两者不早于 Windows GA，跨平台只替换 `SecretStore`/路径/进程监管/平台适配。

### 2.3 备选 / 并行路线与决策门槛

| 决策点 | 时点 | 要回答的问题 | 通过门槛 | 不通过时怎么办 |
|---|---|---|---|---|
| **D1 实网准入** | Phase 2 开工前（W4 前） | 在发布地与使用场景，个人 QQ 非官方客户端直连是否有可接受的使用依据？是否接受官方验证作为用户前置？ | 用户书面拍板「同意/不同意/仅在测试号自用」三选一；同意则进入 Phase 2，仅用专用测试号 | 未拍板 → 只做 Phase 0–1 离线纵切；不启动真实 QQ 流量；不偷偷改用外部引擎 |
| **G2 实网可行性（Go/No-Go）** | W8 末 | 自研是否真能在零前置下跑通登录与最核心收发？ | 见 §4.3 G2 清单（干净机、无外部 QQ 产物、设备登记、扫码登录、get_login_info、心跳 24h、私聊/群文本收发、重启续期） | 未过 → native 保持 `experimental/offline`，**不切默认**；进入 D1b：给一次有界延期（≤4 周，只对失败原因定向补洞）；仍不过 → 向用户呈报 D2 |
| **D2 路线切换** | G2 未过或 D1 被否定时 | (a) 接受改为官方机器人身份（`official-bot`，另立产品口径与验收）？(b) 接受 native 仅作为自用实验特性不承诺？(c) 暂停真实协议、保留离线底座与可选兼容后端？ | 由用户选择 | 默认建议：不偷换成机器人、不用外部引擎顶替；保留离线底座并如实标注「真实 QQ 不可用」 |
| **B 路线复活门槛** | 任一时刻 | 平台是否发布可分发的受支持本地 IPC/API？ | 官方公开文档 + 许可允许分发 + 仍有桌面 QQ（但仍不零前置） | 默认不复活；仅当用户明确把口径改为「可接受安装官方桌面 QQ」才评估为独立后端 |
| **E 路线（第三方签名）** | 永不进主线 | — | — | 不接；如将来作为极客自配项也必须显式关闭、不进验收、不进新手路径 |

### 2.4 为什么选 A 而不是 C（风险与成本的直面）

- 成本：A 要自己面对登录与设备信任、协议信封、事件推送解码、媒体通道、版本适配五大块；C 自写注入版能复用已登录 QQ 的会话，少走登录与部分协议，但需要携带桌面 QQ 与 hook，**仍不是零前置**，且许可/风控/反作弊对抗面最大。用户已明确拒绝外部引擎前置，C 即使自研也违反口径，所以不排期。
- 风险不可控之处不在模块数量，而在两件事：(1) **平台是否允许自研客户端直连个人号**（D1）；(2) **设备登记/签名是否可仅凭公开与合法信息完成**（G2）。这两个都是 Go/No-Go 闸门，用最小切片尽早失败，而不是投入半年后才发现。基线期（Phase 0–1）全部离线，任何结果都可保留为契约/运行时资产。
- 回滚：Phase 0 的「说真话」改造与默认后端分离，可单独回滚；Phase 2 的真网能力在 `qq.backend:'native'` + `qq.native.experimental:true` 后，关掉即回 offline；不迁移、不删除现有后端与账号数据。

### 2.5 ProtocolProfile（协议版本适配与热更新的数据契约）

```jsonc
{
  "profileId": "win32-x64-<qqBuild>-r<rev>",
  "schemaVersion": 1,
  "appliesTo": { "platform": "win32-x64", "qqBuild": { "min": "…", "max": "…" } },
  "identity": { "profileKind": "…", "registrationService": "<method id>" },
  "services": {
    "<method>": {
      "request": "<schemaId>@<ver>", "response": "<schemaId>@<ver>",
      "transport": "ssotcp|oidb|highway|web",
      "effects": "read|write:message|write:group_admin|write:qzone|media",
      "minRole": "member|admin|owner|self",
      "sinceProfile": "<profileId>"
    }
  },
  "events": { "<frameKind>": { "decoder": "<decoderId>@<ver>", "generates": ["message.group", "notice.group_recall"] } },
  "media": { "upload": "<method>", "download": "<method>", "ticketKeys": ["…"] },
  "limits": { "heartbeatSilenceMs": 90000, "sendPacingMs": 0, "maxFrameBytes": 0 },
  "evidence": "docs/reviews/qq-native-evidence/<id>.md"
}
```

约束：① 只含声明式静态数据，签名（Ed25519）由发布密钥签发，worker 验签并检查 `appliesTo` 与自身版本；② 禁止任何脚本/表达式/远程目的地/凭据策略字段；③ 更新走与版本发布同级的签名、完整性、防回退（`profileVersion` 单调）；④ 回滚保留上一未撤销 profile；⑤ 能力表、IPC 版本、存储 schema 各自独立版本，不互相耦合；⑥ 安全撤销（平台封堵/协议不兼容）时默认禁用外连并在 UI 指明「检查更新/重新授权/仅用旧配置」。

---

## 3. 架构

### 3.1 总览

```text
桌面 UI（Electron renderer：同一「QQ 桥接」管理壳；Native 是数据来源之一）
   │ 仅管理面：同源回环 HTTP + 现有宿主鉴权；QQ 群聊/消息内容无法调用管理接口
   ▼
宿主 / 桥接 Node 22（src/runtime/main.js、src/bridge/*、src/mcp-*.js、plugins/SurfCore-X）
   │ 所有业务只走 createQQEngine() → QQEngine 门面（src/qq-runtime/engine.js）
   ▼
QQEngine：invoke/request · start/stop · login.start/refresh/cancel/logout · accounts · capabilities · health · diagnostics · on('event')
   ▼
QqRuntimeCore（src/qq-runtime/core.js）：账号表 · 生命周期/串行化 · 能力账本 · 健康证据 · 限流/确认 · 事件总线
   ▼  BackendAdapter SPI（src/qq-runtime/adapter.js）
NativeQQBackend（src/qq-runtime/native/backend.js）── supervisor.js ── ipc-client.js
   │ 私有父子进程 IPC（stdio/命名管道；不开 TCP；版本化 DTO；限长；deadline；generation；operationId）
   ▼
QQ worker（src/qq-native/worker/entry.js，Node 22 随包运行时，每账号单 owner）
   ProtocolDriver（src/qq-native/identity → auth → transport/sso/rpc → codec → services/oidb → events → media → extensions）
   ▼                                   ▼                         ▼
OS 凭据仓（DPAPI/Keychain）        本地存储（消息索引、游标、spool）   平台服务端（仅经批准的传输实现）
```

可选后端（并列，不参与 Native 验收）：`ExternalOneBotBackend`（外部 OneBot HTTP/WS，含 `legacy-snowluma`、`llbot`）、`MockOneBotBackend`（离线夹具）、以及保留的 `server.js`（把运行时暴露成 OneBot v11 服务端）。

### 3.2 统一门面契约（摘要，以契约文档为准）

- 新调用方走 `engine.invoke(action, params, opts)` / `engine.request(action, params)` → 始终 `{ok:true,data}` 或 `{ok:false,code,error,hint, retryable?, retryAfterMs?, outcome?, sideEffect?, operationId?}`；编程错误也转 Result，不把异常当控制流。
- `engine.start/stop({accountId})` 幂等、同账号串行；`status()` 同步只读快照不发网络请求；`health({deep})` 三分（本地进程/连接/账号）且有证据时间戳；`capabilities({accountId,refresh})` 返回三态 + 来源 + 版本 + 时间；`on('event')` 只发已归一事件，凭据永不进事件总线；`diagnostics.collect` 默认脱敏。
- 兼容旧的 `createQQEngine()`、`start/stop/request/on/off/once/status/loginInfo`；旧 `request()` 必须走同一个 core 策略，不允许 legacy 分支绕过；禁止第二套发送/重连逻辑。
- 错误码：在 `src/qq-runtime/contract.js` 统一导出并并入 `adapter.js` 兼容层。新增至少 `QQ_RUNTIME_RESULT_UNKNOWN`、`QQ_RUNTIME_UNSUPPORTED_CAPABILITY`、`QQ_RUNTIME_LOGIN_REQUIRED`、`QQ_RUNTIME_QR_EXPIRED`、`QQ_RUNTIME_ACCOUNT_MISMATCH`、`QQ_RUNTIME_DEVICE_REGISTRATION_REFUSED`、`QQ_RUNTIME_RATE_LIMITED`（带 `retryAfterMs`）、`QQ_RUNTIME_PROTOCOL_UNSUPPORTED`、`QQ_RUNTIME_STOP_TIMEOUT`。所有失败 `code/error/hint` 非空，UI 必现。

### 3.3 账号 / 会话 / 能力 / 错误 / 事件

- **账号**：配置只存 `qq.backend`、`qq.native.*` 开关与不透明 `accountRef`（不是 QQ 号明文当路径）；账号记录 `accountRef → uin(加密) / nickname / avatar? / loginState`。多账号互相隔离：每个账号独立 worker、独立凭据条目、独立存储分区、独立限流桶；一个账号故障/被踢不影响其他账号与外部后端。
- **会话状态两维正交**：`lifecycle ∈ stopped/starting/running/stopping/faulted`；`loginState ∈ idle/qr-ready/scanned/confirmed/expired/failed/logged-in/logged-out`；`transport ∈ offline/connecting/connected/reconnecting/stalled`；再加 `receiveHealth`（最后收包时间、心跳静默、是否 stale）与 `capabilityHealth`。状态机沿用并扩展现有 `src/qq-native/session.js`（`NativeQQSession`/`NativeQQSessionManager`），但与契约字段对齐后再接线。
- **能力账本**：`CapabilityLedger`（已有 `src/qq-runtime/capabilities.js`）扩展为按 `(accountId, backendId, buildId)` 键控；真实 Native 能力只在 `live-passed` 后标 `supported`；`supported` 的探测只用只读安全名单 `get_login_info/get_status/get_version_info`；写动作永不自动探测；超时/断线/401/畸形 → `unknown`，不缓存为支持；重连后旧证据作废（generation 递增）。
- **事件**：worker 领域事件 → `NativeQQBackend` 映射为 OneBot v11 事件信封（`post_type: message/notice/request/meta_event`），字段形状兼容现有 `engine-bot.js` 消费面；`bot_status` 等 SnowLuma 专有事件只在 Native 实测有据时提供，否则不宣称。事件带 `self_id/accountRef/time/message_id/...`，敏感字段净化。
- **写账本**：见契约 §1.9 与协议设计 §3「入站一致性、发送语义及限流」；`operationId` 由调用方/运行时生成，跨运行时→引擎→worker 贯穿；相同 `operationId` 不同载荷拒绝；授权检查早于账本回放；派发前持久化「可能已派发」，worker 只在持久提交后拿到发送许可；崩溃恢复宁可 `unknown` 不可 `not_sent`。

### 3.4 加密凭据

- `SecretStore` 接口 + 平台实现：Windows 首版用当前用户范围 DPAPI（Node 调 Win32 CryptProtectData 经随包小辅助或 Node-API，独立实现并测试；不用第三方二进制）；macOS Keychain；Linux 0600/Secret Service。
- 每条目对「数据密钥 + 密文」分离存储，标准认证加密（AES-256-GCM 等由 Node `crypto` 提供），AAD 绑定 `accountRef + storeVersion`；扫码挑战/短时票据不落盘；凭据不写 argv/env/日志/诊断/备份/浏览器存储；`config.json` 只留 `accountRef` 与开关。
- 凭据库不可用：失败关闭，或用户显式选「仅内存」且明示重启需重新登录；跨机拷贝不迁移会话，重新授权。退出区分「本地退出清会话」与「远端注销」。

### 3.5 后台进程模型

- 默认：SurfCore 启动且 `qq.enabled !== false` 且 `qq.backend === 'native'` 时，由 supervisor 启动每账号一个 worker；无窗口/下次开机自启由产品设置决定；不挂钩 QQ 客户端。
- supervisor 用固定绝对路径启动随包 node + worker 入口，`shell:false`、最小环境变量、不进 PATH 查找；握手 `ipcVersion` 协商，不匹配则拒绝启动并给更新提示；进程崩溃指数退避重启（区分可恢复/致命，风控/撤销不自动重试）。
- IPC 不开 TCP 监听；控制消息限大小/在途数/队列；媒体走受限 spool 与 `mediaRef`，不接受 renderer 或 QQ 文本传来的任意路径/URL/action；路径由宿主预授权并在账户范围内，防符号链接/junction/路径穿越/重定向。
- 资源预算：worker 内存上限、事件循环延迟、队列长度监控；超限先背压再重启；退出时先停定时器→停账号→落盘本地状态→杀 worker（超时 `STOP_TIMEOUT` 不谎报 stopped）。

### 3.6 与现有 tools / MCP / 桥接 / 控制台 / 模块的接线

| 调用面 | 文件 | 现状 | 目标 |
|---|---|---|---|
| 主运行时收发/主动任务 | `src/runtime/main.js`（onebotSend、入站、`createEngineBotAdapter`） | 已经 `qqEngine`，但 legacy 仍用 SDK 客户端维护事件；顶部仍 import `snowluma-conn.js` | 统一走 `qqEngine.invoke/on`；legacy 分支动态加载且隔离到 `src/qq-runtime/legacy/`；Native 走同一事件适配器 |
| 运行时配置默认 | `src/runtime/helpers.js` | 默认 `backend:'legacy-snowluma'`、`enabled:false` | 新 schema：`qq.enabled` 真闸门；`qq.backend:'native'` 为未来新装默认（G3 后），存量配置不自动改 |
| MCP（SnowLuma 安全封装 / social） | `src/mcp-snowluma-safe.js`、`src/mcp-social.js`、`src/mcp-host-server.js` | 已 `createQQEngine`，但工具名/提示词 ABI 绑定旧语义 | 工具名与参数 ABI 全部保留（`qq-extra` 44 工具等计入回归）；内部改走 `invoke`；未实现能力返回结构化 `unsupported` 而非工具消失 |
| 桥接控制台 | `src/bridge/console.js`（`makeConsoleQqRpc` 透传） | 通用透传、超时 8s | 走统一门面；管理面与动作面分离；调试写操作二次确认 + 审计 |
| 语音 / 贴图 / 问候 / 遥测 | `src/bridge/{voice.js,sticker-store.js,greeting.js,telemetry.js}` | voice/sticker 经门面；telemetry fallback 直连 `snowluma-conn`；greeting 非直连 | 全部经门面；`snowluma-conn.js` 仅 legacy 分支；`fetch_ptt_text/add_custom_face/modify_custom_face` 在 Native 按 P2 能力逐步支持 |
| 插件 API | `plugins/SurfCore-X/lib/{qq-backend-api.js,qq-mode.js,snowluma-api.js,snowluma-install.js}` | `/qq-backend` 只认旧值；`snowluma-install` 与原生无关 | `supportedBackends` 增 `native`；设置页 `qq.*` 字段补 `native` 分组；不再推荐安装 SnowLuma |
| 插件模块 | `plugins/SurfCore-X/modules/builtin/qq-extra/**` | 调 MCP/QQ 能力 | 无旁路；未证实的动作灰化 + hint |
| 管理页 | `desktop/renderer/qq-bridge/**`（`backend-model.js`、`model.js`、各 panels） | 以 SnowLuma/LLBot 为主 | §3.8 原生页；三态由 `resolveBackendMode` 更新，native ≠ legacy |
| OneBot 服务端输出 | `src/qq-runtime/server.js` | 回环硬拒绝、211 鉴权、`/health` 免鉴权泄露 | 保持回环；管理面与动作面 token 分离；`/health` 最小化；仅回环、Cache-Control no-store |

### 3.7 迁移开关与回退（legacy-snowluma）

1. **配置键**（最终以 `contract.js` 校验为准）：`qq.enabled`（布尔，缺省视为旧行为；显式 false 时 `start/request` 返回 `QQ_RUNTIME_DISABLED` 带 hint）、`qq.backend ∈ 'native' | 'legacy-snowluma' | 'external-onebot' | 'llbot' | 'mock'`、`qq.native.{experimental, accountRefs[], autoStart, profileChannel:'stable'|'canary', maxRestarts, logLevel}`。
2. **存量用户**：读到的旧配置一律保持 `legacy-snowluma`，不静默改；新版本首次启动检测到旧值只提示「可用 Native，是否迁移」，不自动切。**新装**在 G3 之前也仍走旧默认但页面如实显示「Native 未启用/实验中」；G3 通过并经 D3 后新装默认才写 `native`。
3. **切换是一次两阶段操作**（管理页 `switch/plan → switch/commit`）：只读计算 blockers/warnings/effects/expiresAt → 用户确认 → 停旧实例并取消读取、隔离未决写、再起新实例并校验 → 失败自动回滚配置到旧值；**停止桥接 ≠ 退出 QQ 登录**，切换不清理任何登录态。仅 `setBackend()` 不算 stop 旧实例。
4. **回退**：`qq.backend` 改回 `legacy-snowluma`（旧路径仍在且本机装有 SnowLuma 时），或设 `qq.native.experimental:false` 回 offline。回退不删 Native 凭据与本地历史；再次启用可复用。回退期至少覆盖 GA 后 2 个 minor 版本，之后按 D8 决定。
5. **禁止**：任何自动隐式 fallback（Native 失败自动调 SnowLuma/LLBot）；任何把 legacy 兼容说成零前置达标；任何把旧 SDK 的顶层 import 留在新路径上（改为 dynamic import + 结构化错误）。

### 3.8 原生 QQ 桥接管理页面

- **一个壳**：同一「QQ 桥接」管理壳，顶部模式与当前账号；左侧固定分区：总览、登录与账号、连接与运行、消息与会话健康、配置、扩展能力、日志与诊断、调试动作、更新与备份、兼容后端。Native 是默认/正常/零前置入口；无 SnowLuma/SDK 时页面完整渲染，兼容后端不在首屏探测、不阻塞、不产生红色错误。
- **信息架构与交互**：按 [qq-native-qqbridge-ui.md](qq-native-qqbridge-ui.md) 的十个分区、J0–J7 用户旅程、二次确认矩阵；实现文件放 `desktop/renderer/qq-bridge/native/*.jsx` 与 `desktop/renderer/qq-bridge/backend-model.js` 扩展（视觉只消费语义 token）。
- **接口**（全部同源、仅回环、`no-store`、`{ok,data}` 或 `{ok:false,code,error,hint,retryable,requestId}`）：扩展现有 `/dsh-surfcore/api/qq-backend`（GET/POST 只保存不重启；`/test` 只读预检；`/switch/plan`、`/switch/commit`）；新增 `/dsh-surfcore/api/qq/{overview,status,native/status,accounts,accounts/login/qr,login/qr/:qrId,login/qr/:qrId/cancel,config,capabilities,capabilities/probe,health,messages/health,messages/unknown/:attemptId/resolve,logs,logs/export,events,audit,version,update/check,update/install,backups,operations/:operationId,...}`（完整表见 UI 文档 §5.3，以后端实现冻结为准）。
- **页面必须可见的诚实状态**：登录成功/连接可用/完整能力可用三件事分开；部分能力不可用不掩盖为「在线」；发送结果未知是独立状态，提供「查看回执/会话」与「确认重发（新操作，有重复风险）」；风险动作按流程确认并留审计（不含正文/凭据）；日志/诊断/备份不导出凭据与完整 QQ 号。
- **验收**：`scripts/test-qqbridge-native-ui.mjs`、`scripts/test-qqbridge-model.mjs`、`scripts/test-qqbridge-ui-render.mjs`、`scripts/test-qqbridge-llbot-ui.mjs`、`scripts/test-desktop-qqbridge-shell.mjs` 全绿；SSR 断言无 SnowLuma 时首屏、二维码过期、断线、unknown 四种状态都有可行动文案。

---

## 4. 阶段路线（W1 起，含 Gate、不做项、回退）

> 周次从 2026-12-21 起算（W1 = 12-21～12-27），已把元旦计入但未扣春节等假期；整体为**估算**，假设并行度见 §5。每阶段结束的 Gate 必须逐条有证据，由集成负责人验收。

### 4.0 Gate 总览

| Gate | 时点 | 一句话判据 | 不过怎么办 |
|---|---|---|---|
| **G0 真相门** | W1 末 | 不装 SnowLuma/SDK 时新装行为不撒谎：SDK 动态化、Native 状态如实、`qq.enabled` 生效、health 不虚绿、契约测试落地；旧回归全绿 | 阻塞后续；只许修契约，不许加功能绕过 |
| **G1 离线纵切门** | W3 末 | mock worker 经 `NativeQQBackend` + IPC 跑通扫码状态机→上线→收/发私聊与群文本→事件→凭据加密→unknown 不重发，全部离线 | 不进入 Phase 2 实网；先补离线 |
| **D1 准入拍板** | W4 前 | 用户对真实 QQ 接入场景给出书面选择（§7 D1） | 未拍板：继续 Phase 3 离线可做部分，不碰真实网络 |
| **G2 实网可行门（Go/No-Go）** | W8 末 | 干净 Win x64 机器，仅随包运行时，无第三方/外部 QQ 程序：专用测试号完成设备登记→扫码→登录→get_login_info→心跳保活→收→发→重启续期，24h 稳定 | 不切默认；D1b 有界延期 ≤4 周；仍败 → D2 |
| **G3 核心可用门（P0）** | W12 末 | 80 项中 43 个 P0 全部 `live-passed`（或用户同意的显式降级）；J01–J05、J08–J10 通过；可经 D3 决定新装默认 | 默认保持旧值；只修不放新范围 |
| **G4 日常运营对等门（P1）** | W18 末 | P1 22 项全过或明确降级；L1 的 52 个动作全部有结论（supported 或经批 partial/unsupported）；群管/文件/表情/语音等实测证据入库 | 不宣称「日常运营对等」；逐项列缺口 |
| **G5 长尾对等门（L3）** | W28 末 | 219 动作覆盖台账闭合：每项 `live-passed/partial/unsupported`；P2 15 项有结论；无假成功；替代路径可见 | 不宣称「SnowLuma 全功能对等」；缺口列名 |
| **G6 发布与切换门（GA）** | W32 末 | 干净机安装/升级/卸载无残留；签名更新与 profile 回滚演练通过；回退 legacy 可用；文档/case/许可清单齐 | 不发布；发布只在发布会话定版本 |
| **G7 常青门（持续）** | GA 后每周/每版本 | 版本哨兵 + 金丝雀 + profile 发布/撤销 SLA 达标；负面指标（解码失败率、心跳丢失、风控提示）有告警 | 触发撤销 → 禁用受影响动作/外连，回上一 profile，不轮换身份绕过 |

### 4.1 Phase 0 — 契约、默认与「说真话」底座（W1，2026-12-21～12-27）

- **目标**：让「零前置」从文案变成可测的真相：没有 SnowLuma/SDK 时程序不崩、不假装；统一契约落成代码；native 作为显式可选项可被创建但只到 `offline`。
- **范围**
  1. 新建 `src/qq-runtime/contract.js`：错误码全集、Result/health/capability 构造器、`outcome` 枚举、动作元数据、配置 schema 校验（含 `qq.native.*`）；`adapter.js`/`capabilities.js` 保留兼容导出并委托，不破坏旧调用。
  2. `package.json`：`@snowluma/sdk`、`@snowluma/mcp` 从硬 `dependencies` 移出为可选/按需（具体打包形态由 WS9 定），移除对 `patch-snowluma-sdk.mjs` 的硬 `postinstall`；`src/runtime/main.js` 顶部 `snowluma-conn.js` 静态 import 改动态；legacy 路径缺 SDK 时返回 `QQ_RUNTIME_LEGACY_SDK_MISSING`（或既有码 + hint），不抛栈到 UI。
  3. `helpers.js` 配置默认与迁移策略：存量保旧值；`qq.enabled` 接入 `createQQEngine`/`main.js` 的 start/stop 闸门，显式 false 返回 `QQ_RUNTIME_DISABLED` + hint，UI 可见。
  4. `engine.js` `resolveQQBackend` 识别 `native`（缺省仍 `legacy-snowluma`，直到 D3）；`createBackendFromSpec('native')` 返回 `NativeQQBackend` 的 offline 桩；`core.js` 拒绝未声明 action；`health()` 缺省不虚绿（无证据 → unhealthy/unknown 并给原因）。
  5. 修 `server.js` 已知安全债：`/health` 最小化、`GET /:action` 不接受写动作、管理面/动作面 token 分离（若当天做不完，至少先禁写 + 限字段，并登记余项到 Phase 3 G3 清单）。
  6. 测试：`scripts/test-qq-native-contract.mjs`、`scripts/test-qq-capabilities.mjs` 扩充、`scripts/test-qq-sdk-decouple.mjs`、旧 `test:audit`/`test:regressions` 全绿；`scripts/fixtures/qq-native/` 建目录与脱敏夹具 v0。
- **交付物**：contract.js、动态 SDK 加载、配置闸门、health/能力修正、测试报告、附录文档状态更新。
- **验收 G0**：见 §4.0；附加断言：源码静态扫描无新路径对 `@snowluma/*` 的顶层必需 import；`qq.enabled:false` 时 `start` 不发任何连接；未登录 mock 不显示绿点；`{allowUnknown:true}` 不再能绕过付费写动作探测；`capabilitiesReport()` 带版本与时间。
- **不做**：不接任何真实 QQ 网络；不改默认到 native；不删 legacy 代码/数据；不删 `snowluma-install.js`（只在 UI 降级为兼容后端说明）；不做视觉改版。
- **回退**：本阶段改动按文件可独立 revert（contract.js 纯新增；其余为小改）；若 `@snowluma` 动态化引起打包回归，回退该项、保留其余，并登记阻塞。

### 4.2 Phase 1 — 离线协议核心与 mock 纵切（W1～W3，2026-12-21～2027-01-10）

- **目标**：把现有 `src/qq-native/` 三文件原型扩成「真实形状」的离线系统：真 worker 进程、真 IPC、真 `NativeQQBackend`、真编解码与状态机，全部对自有 mock 服务/夹具验证，不碰 QQ。
- **范围（按依赖顺序）**
  1. **W1 起**：`src/qq-native/worker/{entry.js,ipc-server.js,rpc-router.js}` + `src/qq-runtime/native/{supervisor.js,ipc-client.js,backend.js,action-map.js,events.js}`：把 `MockNativeProtocolDriver` 包进真实子进程；`NativeQQBackend extends BackendAdapter`；`ipcVersion` 握手、限长、deadline、generation、崩溃重启、stop 无孤儿。
  2. `src/qq-native/codec/*`：自研 Protobuf wire 读写 + schema 注册 + 黄金向量 + 畸形有界（截断/超长/嵌套/未知字段/64 位 ID）。
  3. `src/qq-native/transport/*` + `services/oidb/{envelope.js,service-registry.js}`：对自建 `scripts/fixtures/qq-native/mock-qq-service.mjs`（本地回环/内存传输，非 QQ 协议）验证分片粘包、错关联、超时、拒绝、服务权限。
  4. `src/qq-native/auth/*` + `store/secret-store.js`（Windows DPAPI 真实现）+ 扩展现有 `session.js`：二维码状态机全迁移、过期/竞态/取消/撤销、凭据原子轮换、仅内存降级。
  5. `src/qq-native/policy/{send-ledger.js,outcome.js,rate-limit.js}`：准备→可能已派发→回执；故障注入；unknown 不重放。
  6. `src/qq-native/events/*` 与 `services/{system,friend,group,message,notice,request}` 的**离线**请求/响应 schema 与 DTO 映射（不填真实命令号）；`src/qq-runtime/{segments.js,media.js}` 先做文本 + 图片最小流式对 mock 媒体服务。
  7. 测试：`test-qq-native-{contract,worker,codec,transport,login,credentials,policy,chat,events}.mjs`；`scripts/test-qq-native-journey.mjs` 的 J01（新机旅程离线版）、J02（扫码状态机）、J09（取消/过期）。
- **交付物**：可运行的离线 `NativeQQBackend`（真实子进程 + mock driver）、全部离线测试、`docs/cases/…` 记录。
- **验收 G1**：干净 Windows 环境（无 SnowLuma/无 QQ）启动 `qq.backend:'native'` → 显示「未登录」→ 对 mock driver 走完 begin→qr-ready→scanned→confirmed→online→身份自检→收私聊/群文本→发私聊/群文本→回执→断开 unknown→stop 无残留进程；跨账号隔离负例通过；凭据不落明文（DPAPI 往返/故障关闭）；所有失败 `code/error/hint` 非空并有 UI 投影；`npm run test:audit`、`test:regressions` 绿；无任何真实 QQ 出网（测试内断言）。
- **不做**：不联真实 QQ；不写真实命令号/字段号进代码（只进 profile 占位 schema）；不做 QZone/群文件/媒体高级；不迁移调用面。
- **回退**：`qq.backend` 保持 legacy 默认，Native 只在显式配置/测试中出现；worker 代码独立目录，可整体不打包（feature flag `qqNative` 关闭）；DPAPI 驱动的凭据库若不可用则仅内存并阻断持久化。

### 4.3 Phase 2 — 实网准入与可行性冲刺（W4～W8，2027-01-11～02-14）

- **前置**：D1 已由用户书面拍板；只用专用测试账号；测试出网默认封闭，真实流量只在 `test:live:qq` 显式开关下；任何失败不自动重试登录。
- **目标**：回答两个问题——设备身份/签名能否在零前置下合法取得并稳定？能否真实登录、保活、收包、发出一条有回执的文本？产出第一份真 `ProtocolProfile` 雏形与逐动作证据。
- **范围（按顺序，每步不过就停下分析）**
  - P2-01 设备登记：`identity/registration.js` + `signing.js` 接入真实平台流程；记录所需服务、构建号范围；无法完成 → 记录失败证据。
  - P2-02 登录：`auth/qr.js` 接真实二维码挑战（只接受平台批准的流程）；`scanned→confirmed→online`；失败分类（过期/拒登/需要设备确认/风控提示）。
  - P2-03 传输与会话：`transport/link.js`、`rpc.js`、`heartbeat.js` 接真实长连接；心跳与收包健康；断线重连退避；续期/重启恢复。
  - P2-04 只读动作：`get_login_info`、`get_status`、`get_version_info`、`get_friend_list`、`get_group_list`（分页）。
  - P2-05 入站：收私聊文本、群文本、心跳（`message.private/group`、`meta_event.heartbeat`）。
  - P2-06 出站：`send_private_msg`、`send_group_msg`（纯文本）带回执与写账本；`delete_msg` 作为第一个写动作二验；不测批量/主动大规模发送。
  - P2-07 证据与 profile：`profiles/qq/<profileId>.json` v0 + `docs/reviews/qq-native-evidence/`；能力快照标 `live-passed` 仅限上述项。
- **交付物**：`NativeProtocolDriver`（真实，仅覆盖上述动作）；第一份能力证据；G2 报告（含失败证据/风控事件记录，脱敏）。
- **验收 G2（全中才算过）**：
  1. 干净 Windows x64 标准用户机器/VM，带中文与空格的路径，无桌面 QQ、无 SnowLuma、无 LLBot/NapCat、无系统 Node、无代理；只运行 SurfCore 安装包或其 portable 目录；进程列表无外部 QQ 程序。
  2. 专用测试账号 1 完成：启动 → 扫码（及平台要求的官方确认）→ 上线；`get_login_info` 返回正确 UIN/昵称；`get_version_info` 返回 native 版本与 profileId。
  3. 收到 1 条好友私聊文本与 1 条群文本（由另一个真实客户端发出）；发出 1 条私聊文本并在真实客户端看到；每条入站/出站有事件或回执证据、脱敏存档。
  4. 重启 SurfCore 后凭据从 DPAPI 恢复并续期上线（或平台要求重新确认时按流程完成且不自动循环）。
  5. 24 小时保持/观察（允许网络瞬断自恢复）无崩溃、无内存泄漏到超限；期间无第三方签名/中转服务的网络调用（可用抓包/日志证明目的地仅 QQ 官方域）。
  6. 零前置声明可核对：无安装/下载外部组件的代码路径；无第三方 token 配置项。
- **不做**：不宣称 P0 全过；不做群管/媒体/扩展；不切默认；不开放给普通用户（保留 `qq.native.experimental:true`）。
- **失败与回退**：任一子步骤不过，停在该步做根因；G2 未过 → `native` 回 offline/experimental，不进 G3 默认切换；D1b 有界延期（≤4 周，只针对失败根因）；仍不过 → D2。已产生的 profile/证据/代码保留，不删除真实测试数据，凭据按用户指令销毁。

### 4.4 Phase 3 — 核心聊天与账号可用（P0；W6～W12，2027-01-25～03-07）

- **目标**：P0 43 项在真实测试号 + mock 夹具双轨通过；新装默认切换的候选。
- **范围**
  - 动作 A 组：文本/at/reply/face/图片/语音（record）最小闭环；撤回（自己消息）与撤回事件；合并转发读取（`get_forward_msg`）；`get_msg`、`get_image`、历史消息 `get_group_msg_history`/`get_friend_msg_history` 分页。
  - 事件：群管/入群申请/成员变更/戳一戳/心跳/离线重连；`message_sent` 自回显去重；`request` 事件供审批 UI。
  - 写账本与治理：限流桶、并发上限、二次确认 R2/R3、unknown 处理 UI、审计；`attemptId` 与 `/messages/unknown/:attemptId/resolve` 落地。
  - 账号：多账号（至少 2 个专用号并行互不影响）、账号添加/删除/切换、凭据轮换；`ACCOUNT_MISMATCH`。
  - 管理页核心：登录与账号、总览、连接与运行、消息/会话健康、日志与诊断（脱敏导出）、调试动作最小版；`scripts/test-qqbridge-native-ui.mjs`。
  - 调用面：`main.js` 发送/入站、MCP 只读与发送、`voice.js` 文本相关、`sticker-store` 读取（不写云收藏）优先迁到 `invoke`；`server.js` 安全余项清零。
  - 打包：随包 worker 进入 portable 构建（`scripts/build-portable.mjs`），无外网下载；feature flag 默认开但 backend 默认值仍待 D3。
- **交付物**：P0 实机证据表；`scripts/test-qq-native-{chat,groups-requests,policy,credentials,journey}.mjs` 全绿；G3 报告。
- **验收 G3**：A01–A13、B01–B13、C01–C04、D01、G02–G07、G14–G18 全过（mock 必过，真实测试号 P0 逐项 `live-passed`）；J01–J05、J08–J10 通过；`scripts/test-qq-cutover.mjs` 证明无必需 SDK 直连/无第二 engine；`npm run test:audit`、`test:regressions`、相关 `test-qqbridge-*` 全绿；所有失败分支有 `code/error/hint` 断言与 UI 证据。
- **不做**：P1 的群管写全集、群文件上传、收藏表情写、资料修改、QZone、小程序、流式；不改版本号。
- **回退**：若实网某 P0 项不稳，可按动作关闭该能力（能力账本降为 unsupported/partial）并保留其余；默认仍不在不经 D3 的情况下切换；发现风控/封禁信号 → 立即 `qq.native.experimental:false`，通知用户并保留证据。

### 4.5 Phase 4 — 日常运营对等（P1；W12～W18，2027-03-08～04-18）

- **目标**：把「能用」做成「日常能运营」：群管理、请求处理、群文件、互动、表情/语音发送与回读、资料。
- **范围**
  - B 组全量写：`set_group_ban/kick/card/leave/whole_ban/admin`、`delete_friend`、`set_friend_add_request/set_group_add_request`（flag 一次性与过期/失权提示）。
  - C 组：`send_like`、`set_friend_remark`、`set_group_remark`、`send_poke/group_poke/friend_poke`、`get_stranger_info`、`get_group_honor_info` 等 P1 项；`set_msg_emoji_like`/`get_emoji_likes` 若列 P1 则同批。
  - E 组（P1 部分）：群文件 `upload_group_file`/`upload_private_file`/列表/删除/下载；群公告、群代办如列 P1。
  - 媒体：语音（PTT 上传/下载/回读）、视频上传、合并转发发送、`get_record`、`fetch_ptt_text`（若 P1 列入）；`rkey` 刷新与过期负例；文件下载安全。
  - 扩展（P1 部分）：自定义表情云收藏读/增/改/删（`fetch_custom_face_detail`、`add_custom_face`、`modify_custom_face`、`fetch_face_entity`）；系统表情/收藏如实测可用；`get_profile_like`、`set_qq_profile` 若 P1。
  - 历史同步：≤3 群 + 3 好友、每会话 20 条、≥2s 静默落库；重启去重；游标先于投递。
  - 调用面迁移：`mcp-snowluma-safe.js`、`mcp-social.js`、`console.js`、`plugins/SurfCore-X/lib/qq-backend-api.js` 全部走 `invoke`；`qq-extra` 44 工具回归。
  - 管理页：扩展能力分区、审计、更新/备份骨架。
- **交付物**：L1 的 52 动作覆盖结论；P1 证据；性能基线（大群 2000 人成员列表分页时间、媒体吞吐、事件循环延迟）；G4 报告。
- **验收 G4**：80 项中 P0+P1（65 项）全过或用户书面同意的显式降级；J06、J07、J11 通过；219 台账中所有 SurfCore 调用过的动作不为 `unknown`；群管/退群等破坏性动作每个有负例（非管理员/无权限/过期/重复）与 UI 确认证据；旧回归绿。
- **不做**：QZone、群相册、闪传、AI 语音、OCR/翻译、小程序 Ark、raw packet、流式上传下载；不做跨平台。
- **回退**：写动作按动作独立开关；若某平台版本导致群管协议漂移，只降级该域并提示更新 profile；回退不得恢复「自动重试写操作」。

### 4.6 Phase 5 — 长尾扩展与全量对等（P2/L3；W19～W28，2027-04-19～06-27）

- **目标**：把 219 动作逐项做成结论；把「SnowLuma 有的」尽量在 Native 里原生实现，做不到的写清 `unsupported` 与替代。
- **范围（按域逐个开，一个域不过不阻塞其他域，但都进台账）**
  - D 组 QZone：`extensions/qzone/web-client.js` 独立 Web 授权绑定（仅本账号本机授权获得的会话，不导入第三方 cookie）；本人 12 动作（列表/详情/发表/删除/赞/评论/权限等）+ 公共 14 动作；每条标 `supported/partial/unsupported`（Web 接口最易失效）。
  - 群相册 9、闪传 11、AI 语音 3、OCR/翻译、系统表情 4（注意相关目录许可，未获许可则 `unsupported`）；收藏表情剩余项（`create_collection` 等若平台未实现则如实 `unsupported`）。
  - 小程序/Ark 卡片：`get_mini_app_ark`、`send_ark_share`、`send_tuwen_ark`、`share_group_ex`、`send_group_ark_share`、`share_peer`、`click_inline_keyboard_button`、`get_share_link` 等 P1/P2 项；生成与收件端可打开分开验收。
  - 语音：发送/回读/服务端转写三种分别实测；本地 TTS/转写明确标为「本地功能」，不冒充 QQ 转写。
  - 流式上传下载 6 项（`STREAM_MARK`）：仅自有 UI/工具，不进 OneBot 通用面除非有明确需求；受限 spool。
  - 历史/进程/杂项占位：`get_group_system_msg`、`delete_friend` 等剩余；`bot_exit/clean_cache/set_restart` 按产品语义或 `unsupported`；raw packet 类（`send_packet` 等）默认 `unsupported`（不提供绕过认证/加密的底层直通；如用户坚持作为高级自用，须独立评审，不进对等验收）。
  - 跨平台：在 Windows GA 后启动 macOS（arm64/x64）`SecretStore`/路径/worker 适配与 CI 矩阵；Linux 次之。
- **交付物**：`docs/reviews/qq-native-parity-ledger.md`（219 行每行结论+证据链接）、`scripts/qq-native-parity-report.mjs`、`scripts/test-qq-native-extensions.mjs`、P2 各域测试、G5 报告。
- **验收 G5**：台账 219/219 有结论；`documented` 遗留 = 0；所有 `supported` 有 `live-passed` 证据；所有 `unsupported` 有错误码、hint、UI 替代路径与测试；20 余种消息段收发/序列化往返测试通过（不能测的标 `partial` 并说明）；P2 15 项有结论；J12 通过；无假成功（随机抽 20 条 unsupported 验证真的返回结构化错误）。
- **不做**：不为了凑数把未测项标 supported；不内置第三方签名服务；不做跨平台承诺之外的平台；不改版本号。
- **回退**：扩展全部按 provider 独立开关与能力表；QZone 等 Web 接口失效只降级该域；跨平台若 CI 失败，首发仅 Windows x64，不阻塞 GA。

### 4.7 Phase 6 — 发布、切换与 GA 硬化（W29～W32，2027-06-28～07-25）

- **目标**：把 Native 变成普通用户可下载、可升级、可回退的正式默认（新装）。
- **范围**：干净机安装/升级/卸载验收；portable 包不含 SnowLuma 制品/测试数据/真实凭据；`scripts/release-manifest.mjs` 的校验清单覆盖 worker/原生 helper/profile；签名更新器与 profile 签名通道（稳定/金丝雀双通道）；备份/恢复（只含配置与非秘密设置；不含消息库或提供加密导出）；「切换向导」`switch/plan→commit` 全链路；回退 legacy 演练；许可/SBOM/清洁室记录审计；文档（README、安装说明、能力真值表、已知不支持清单、隐私说明）；`docs/cases/` 与发布交接块；`npm run test:audit`、`test:regressions` 终验。
- **验收 G6**：干净 Win x64 标准用户机（无 QQ/SnowLuma/Node）安装即用：J01–J12 全部通过；G0–G5 报告归档；更新篡改/回滚失败注入测试通过；profile 回滚演练通过；卸载无残留服务/进程/明文凭据；回退到 legacy 可用且不丢 Native 数据；用户书面同意 D3 切换默认。版本号与发布只在发布会话进行。
- **不做**：不 bump version、不推公开仓库（编辑会话纪律）；不在未过 G6 时对外说「全功能对等」。
- **回退**：整包可回退上一稳定版；profile/worker 版本回滚；默认开关留在配置层，紧急可远程下发关闭（仅开关与签名 profile，不下发脚本）。

### 4.8 Phase 7 — 常青：协议版本适配与运行值守（GA 后持续）

- **版本哨兵**：跟踪 QQ 客户端版本/协议变更（公开渠道、自有测试号心跳与解码失败率、金丝雀账号抄报）；`docs/RISK_REGISTER.md` 登记。
- **Profile 发布流程**：获取证据 → 新 `profileId` + schema 变更 → 本地回放夹具 + 测试号金丝雀（≥1 个工作日）→ 签名 stable 通道 → 观察指标（登录成功率、心跳静默率、解码失败率、发送 unknown 率）→ 扩大。破协议变更响应目标：告警 ≤24h；紧急 profile 目标 ≤7 天（视影响与证据，不承诺）。
- **安全撤销**：`revokedProfileIds` 列表随签名通道下发；worker 见到即拒用该 profile 并禁用受影响动作；UI 指明更新/重新授权；不轮换身份/服务器绕过风控。
- **SLA/值守**：每周负面指标复盘；每 minor 回归 `test:qq-native-*` 全量；`native` 后端 owner 轮值（用户指定）。

---

## 5. 蜂群并行分工建议

### 5.1 工作流、文件范围、依赖与模型强度

> 「强度」是建议档位：**高** = 最强推理模型（架构/协议建模/并发与状态机/密码与安全评审）；**中** = 通用均衡模型（模块实现、前端、集成）；**轻** = 轻量/快速模型（机械扫描、文档汇总、夹具整理，输出必须由中/高复核）。每个工作流一个 owner 智能体（可带 1–2 个同域子智能体），写范围互斥；跨范围改动走接口 owner 评审。

| WS | 名称 | 写范围（相对 `_dev/surfcore`） | 主要交付 | 依赖 | 建议强度 | 主要阶段 |
|---|---|---|---|---|---|---|
| WS0 | 契约与门面 | `src/qq-runtime/contract.js`、`adapter.js`、`capabilities.js`、`index.js`、`docs/plans/qq-native-contract-and-acceptance.md`（维护） | 错误码/Result/能力/配置 schema；接口冻结 | 无（最先） | 高 | P0 全程 |
| WS1 | 账号 / 登录 / 凭据 | `src/qq-native/auth/**`、`store/secret-store.js`、`store/{win32,darwin,linux}.js`、`src/qq-runtime/secrets.js`、`account-session.js` | QR 状态机、续期、DPAPI 凭据库 | WS0 契约；WS2 传输 | 高 | P1–P3 |
| WS2 | 设备身份 / 签名 / 传输 / RPC | `src/qq-native/identity/**`、`transport/**`、`services/oidb/**`、`worker/**` | 设备登记、SigningProvider、SSO/RPC、心跳、worker 与 IPC 协议 | WS0；WS3 schema | 高 | P1 骨架/P2 实网 |
| WS3 | 编解码 / Profiling / 事件解码 | `src/qq-native/codec/**`、`events/**`、`profiles/**`、`scripts/qq-native-profile-*.mjs` | Protobuf wire、schema 注册、推送解码、profile 校验 | WS0 | 高（事件）+ 中（工具） | P1–P2、P7 |
| WS4 | 服务与动作层 | `src/qq-native/services/{system,friend,group,group-admin,message,notice,request,profile,interaction}/**`、`model/**` | 52 动作的 Native 方法；群管/请求/资料 | WS2/WS3 | 中偏强 | P1（DTO）/P3–P4 |
| WS5 | 媒体 | `src/qq-native/media/**`、`extensions/{voice,group-file,group-album}/**`、`src/qq-runtime/{segments.js,media.js}` | 图片/语音/视频/文件/转发；Highway 与 spool | WS2/WS3 | 高（传输）+ 中（编解码适配） | P1 骨架/P3–P4 |
| WS6 | 运行时 / 策略 / 健康 | `src/qq-runtime/core.js`、`engine.js`、`health.js`、`native/**`（backend/supervisor/ipc-client/action-map/events）、`native/policy` 若独立 | NativeQQBackend、账本、限流、健康、能力刷新 | WS0 契约；WS2 IPC | 高 | P0–P3 |
| WS7 | 调用面迁移与接线 | `src/runtime/{main.js,helpers.js}`、`src/mcp-snowluma-safe.js`、`src/mcp-social.js`、`src/mcp-host-server.js`、`src/bridge/{console.js,voice.js,sticker-store.js,telemetry.js}`、`src/snowluma-conn.js`、`src/qq-runtime/{server.js,engine-bot.js}`、`plugins/SurfCore-X/lib/{qq-backend-api.js,qq-mode.js,snowluma-api.js}` | 单门面、去直连、API 路由、ABI 不变 | WS0/WS6 接口 | 中 | P0（SDK 动态化）、P3–P4（逐面迁） |
| WS8 | 原生管理页前端 | `desktop/renderer/qq-bridge/**`（含新增 `native/*.jsx`、`backend-model.js`、`model.js`、`panels-*.jsx`）、`plugins/SurfCore-X/lib/client/parts/03-ui-fields.js`（仅 `qq.native.*` 字段） | 十分区、J0–J7 状态投影、轮询、确认流程 | WS7 API；WS6 状态契约 | 中 | P0 状态模型、P3–P4 页面 |
| WS9 | 打包 / 平台 / 更新 | `scripts/build-portable.mjs`、`desktop/host/**`、`scripts/qq-native-profile-publish.mjs`、`package.json`（仅依赖/脚本，不 bump version）、更新与备份实现 | 随包 worker/运行时；签名更新与 profile 通道；干净机包 | WS2/WS6 | 中 | P1 起、P6 收口 |
| WS10 | QA / 门禁 / 清洁室 / 证据 | `scripts/test-qq-native-*.mjs`、`scripts/fixtures/qq-native/**`、`docs/reviews/qq-native-evidence/**`、`docs/reviews/qq-native-parity-ledger.md`、`docs/plans/qq-native-cleanroom-ledger.md`、`docs/cases/` 新增 | 每 Gate 测试、故障注入、证据、清洁室台账 | 各 WS 接口 | 高（测试设计/对抗）+ 轻（整理） | 全程 |
| WS11 | 可选兼容与迁移（后置） | `src/qq-runtime/{external-onebot.js,llbot.js,discovery.js,starter.js,transport.js}`、`migrations/**` | legacy 兼容、切换向导后端、回退演练 | WS6 | 中 | P4–P6 |

**清洁室隔离**：外部行为研究（SnowLuma/LLBot 等）由**单独的研究角色**完成，只产出术语/行为规格/测试预期并登记来源（项目、版本/提交、链接、日期、许可、获批范围、样例生成方式）；实现方只收审核后的规格与自制夹具，不接触对方源码/proto/native/常量表。研究角色与 WS1–WS6 实现角色不能是同一运行实例的同一上下文。发现污染 → 隔离产物、未澄清前不提交不发布。

### 5.2 并行/依赖关系与合并顺序

```text
W1      WS0 ──► WS6(骨架/IPC) ──► WS1/WS2/WS3 可并行起骨架
        WS7(SDK 动态化) ∥ WS8(状态模型) ∥ WS9(依赖/打包评估) ∥ WS10(门禁+夹具) ∥ WS4/WS5(读契约、写 DTO 草案)
W2–W3   WS1 ∥ WS2 ∥ WS3 ∥ WS4(离线 schema/DTO) ∥ WS5(媒体 mock) → WS6 集成 → WS10 G1
W4–W8   WS2/WS1/WS3(实网 profile) 为主；WS4/WS5/WS6/WS8 继续离线与 UI；WS10 证据；WS9 打包试验
W6–W12  WS4+WS5 动作落地 ∥ WS6 治理 ∥ WS7 逐面迁移（main→MCP→voice/sticker）∥ WS8 页面；WS10 G3
W12–W18 WS4/WS5/WS7/WS8 群管/文件/表情/语音；WS11 切换向导与回退演练；WS10 G4
W19–W28 WS5+新扩展域（QZone/相册/Ark/OCR/流式）按域并行（每域 1 人），WS10 台账 → G5；WS9 跨平台探索
W29–W32 WS9+WS10+WS7/WS8 发布硬化 → G6；之后 WS3+WS2 常青值守（WS11 降级只维护）
```

- **并行规则**：同一文件同一时间只有一个写者；`main.js`、`package.json`、`helpers.js`、`engine.js` 是热点，按「一次一个变更面」串行合并，WS7 负责 `main.js` 全部改动，WS0 负责 `engine.js` 的契约部分后移交 WS6（在任务书里写明交接时点）；跨文件改动用独立 worktree/分支，集成者审 diff 后按约定顺序合入。
- **集成节奏**：每日一次集成构建跑 `npm run test:audit` + `npm run test:regressions` + 对应 `test-qq-native-*`；每周 Gate 检查；未过门禁不做下一阶段的新范围。
- **任务板**：每一项工作包写清：目标、文件范围、接口、测试名、证据、回退；完成必须附 `docs/cases/<日期>-<topic>.md` 与可转发交接块（仓库 AGENTS.md §1.6/§1.7）。

### 5.3 首周工作包（W1，可直接派发；均离线、不碰真实 QQ）

| WP | 内容 | 写范围 | 负责 | 依赖 | 完成判据 |
|---|---|---|---|---|---|
| W1-01 | `contract.js`：错误码/Result/health/capability/outcome/配置 schema | `src/qq-runtime/contract.js`、`adapter.js`、`capabilities.js` | WS0 | — | `test-qq-native-contract.mjs` 绿；旧导出兼容 |
| W1-02 | SDK 动态化 + `package.json` 依赖/脚本调整（不 bump version） | `package.json`、`src/runtime/main.js`（顶部 import）、`src/snowluma-conn.js` 加载处 | WS7 (协调 WS9) | W1-01 错误码 | 无 SDK 时启动不崩、给结构化错误；`test-qq-sdk-decouple.mjs` |
| W1-03 | `qq.enabled` 真闸门 + `qq.backend:'native'` 解析 + 配置迁移（存量保旧） | `src/runtime/helpers.js`、`src/qq-runtime/engine.js` | WS6/WS7 | W1-01 | 配置测试：false→`QQ_RUNTIME_DISABLED`；缺省仍 legacy；native 可创建 |
| W1-04 | `health()` 真实性 + 能力拒绝未声明 + `capabilitiesReport` 扩展 | `core.js`、`capabilities.js`（与 WS0 协调导出） | WS6 | W1-01 | `p0.lifecycle.health_truth`、`p0.capabilities.version_bound` mock 绿 |
| W1-05 | `NativeQQBackend` offline 桩 + `supervisor/ipc-client` 骨架 + worker 入口（mock） | `src/qq-runtime/native/**`、`src/qq-native/worker/**` | WS6/WS2 | W1-01 | 能启动子进程并 `get_status` 返回 offline 真状态；stop 无孤儿 |
| W1-06 | `codec/wire` 最小读写 + 黄金向量 + 畸形有界 | `src/qq-native/codec/**`、`scripts/fixtures/qq-native/codec/**` | WS3 | W1-01 | `test-qq-native-codec.mjs` 绿 |
| W1-07 | DPAPI `SecretStore` Windows 实现 + 内存回退 + 假凭据往返 | `src/qq-native/store/**`、`scripts/test-qq-native-credentials.mjs` | WS1 | — | DPAPI 加/解/轮换/失败关闭测试绿；日志无明文 |
| W1-08 | QR 状态机迁移对齐契约（沿用 `MockNativeProtocolDriver`） | `src/qq-native/session.js`、`auth/state.js`（新增）、`scripts/test-qq-native-login.mjs` | WS1 | W1-01 | 状态转换/过期/取消/ACCOUNT_MISMATCH 测试绿 |
| W1-09 | 写账本/outcome 最小模型 + 故障注入夹具（mock） | `src/qq-native/policy/**`、`scripts/test-qq-native-policy.mjs` | WS6 | W1-01 | 派发后超时=unknown；不自动重放 |
| W1-10 | `server.js` 安全最小修（`/health` 最小化、GET 不写） | `src/qq-runtime/server.js` + 对应测试 | WS7 | — | 写动作经 GET 被拒；`/health` 不泄账号/错误详情 |
| W1-11 | 管理页状态模型与 Native 空态投影（不依赖后端实现） | `desktop/renderer/qq-bridge/backend-model.js`、`model.js`、`native/*.jsx` 空态 | WS8 | UI 文档 §5 | `test-qqbridge-model.mjs`、`test-qqbridge-ui-render.mjs` 更新通过；无 SnowLuma 时首屏正常 |
| W1-12 | 门禁/夹具/清洁室台账初始化 | `scripts/fixtures/qq-native/**`、`scripts/test-qq-native-journey.mjs` 骨架、`docs/plans/qq-native-cleanroom-ledger.md` | WS10 | — | 夹具脱敏；测试可运行（允许先红后绿登记）；台账有 owner/来源字段 |

**W1 末 G0 评审**：W1-01～W1-12 全部合并通过为准；未完成项降级到 W2 但 G0 四项硬判据（无顶层 SDK 必需 import、`qq.enabled` 生效、health 不虚绿、未声明 action 被拒）必须达标。

---

## 6. 风险台账

| ID | 风险 | 早信号 | 影响 | 缓解措施 | Owner（建议） | 触发即行动 |
|---|---|---|---|---|---|---|
| R01 | 账号风控/临时冻结/封禁（登录频繁、批量发送、异常设备） | 平台要求验证/限流提示/登录被拒码；发送失败率升 | 测试号与用户号受损；声誉 | 只用专用测试号做真实测试；严格令牌桶（登录/心跳/读/写/媒体分开）；主动消息仅用户显式触发；不自动加好友/不群发；失败不循环重试；风控码即停并告知用户 | WS6 + 用户（测试号） | 收到风控/封禁信号 → 停该账号 worker，保留脱敏证据，不换身份/服务器重试 |
| R02 | 平台准入/条款不允许非官方个人号客户端 | D1 讨论无解；平台公告；账号被处置 | 主路线真实 QQ 能力不可发布；法律风险 | D1 前置拍板；只做离线到 D1；只用批准的验证/设备流程；不绕过签名/验证/完整性；保留 D2 | 用户（决策）+ 架构 owner | D1 否定或出现封禁 → 不出实网构建；评估 D2 |
| R03 | 协议不兼容/QQ 更新导致登录或收发失效 | 心跳静默、解码失败、无法登录的构建号变化 | 整片能力短时不可用 | 声明式 profile + 版本哨兵 + 金丝雀通道 + 签名热更新 + 快速回滚；未知帧安全忽略；失败降级为 `unsupported` 不停整个 worker | WS3 + WS2（常青值守） | 解码失败率超阈 → 撤受影响 profile，回上一版，UI 提示 |
| R04 | 设备登记/签名无法仅凭合法公开信息完成（G2 失败） | Phase 2 前两周 P2-01/02 无进展 | 零前置目标无法达成 | G2 提前到 W8；有界延期；不接第三方 token；D2 讨论官方机器人或实验特性 | WS2 + 用户 | 第 3 周无可行路径 → 停止投入，转 D2，不留「半在线」宣传 |
| R05 | 许可/清洁室污染（抄了 SnowLuma/LLBot 代码/proto/常量/二进制） | 外来文件无来源记录；实现者接触对方源码 | 侵权、被迫重写；EULA 风险 | 清洁室隔离（研究≠实现）；`docs/plans/qq-native-cleanroom-ledger.md`；只收审核规格与自制夹具；依赖 SBOM/许可审核；不打包任何第三方 QQ 制品 | WS10 + 用户 | 发现污染 → 隔离相关产物、未澄清不提交不发布 |
| R06 | 凭据/令牌/隐私泄露（日志、诊断、备份、前端、IPC） | 日志出现 token/完整 UIN；导出包含密钥库 | 账号被盗、信任崩塌 | DPAPI + ACL；AAD 绑定；禁止写 argv/env/日志/备份；redactor 单测；诊断/备份默认脱敏；IPC 不接受任意路径；`/health` 最小化；管理面与动作面分离 | WS1 + WS6 | 发现泄露 → 轮换/撤销本地凭据、通知用户、修测试缺口 |
| R07 | 发送结果未知被当失败重发 → 重复消息/重复操作 | 出现 `unknown` 后又有同内容发送；账本缺失 | 骚扰群友、重复踢人/删好友 | 写账本「先记可能已派发再发送」；`outcome` 枚举贯穿；unknown 不自动重试/不隐式换后端；用户确认的重发是**新** operationId；R2/R3 确认 | WS6 | 任何未决写存在 → 阻止该账号新写直至用户处理或账本对账 |
| R08 | 资源/性能：大群成员列表、媒体大对象、事件风暴、消息库膨胀 | 事件循环延迟、RSS、队列长度、DB 体积超阈 | 卡顿/崩溃/磁盘满 | worker 隔离；分页与背压；spool TTL/配额；消息库保留策略（D7）；压测进 G4；超限先背压再重启 | WS5 + WS6 | 超预算 → 暂停媒体能力，降级文字；用户可见「媒体暂不可用」 |
| R09 | 运维/支持成本：用户不懂状态、失败无下一步、版本碎片 | 工单/困惑集中在「在线但发不出」「二维码过期」 | 口碑与支持负担 | 状态三分离 + 四类健康；所有失败 `code/error/hint` 且 UI 必现；诊断包一键脱敏导出；能力真值表随版本发布 | WS8 + WS7 | 同一类失败 ≥3 次 → 改文案/流程并补测试 |
| R10 | 进度不现实/范围膨胀（219 长尾） | 连续两周 Gate 滑期；单模块超估算 2 倍 | 承诺失信 | 按 Gate 逐层抬；G2/G4/G5 前不放新范围；每域至少一个「必须/可选」标识；对外只说当前证据不报日期承诺 | 总架构（用户） | 滑期 >2 周 → 重排范围，优先 L1/P0，长尾可后置但不伪造 |
| R11 | 供应链/第三方依赖许可（Node 库、protobuf 工具链、SQLite、ffmpeg） | 新依赖无许可记录；出现 GPL/AGPL 进入分发 | 发布受阻/被迫替换 | 依赖白名单 + SBOM + 许可审核入 G6；ffmpeg 等转码默认不打包，按需另审；优先随包 Node 内置能力 | WS9 + WS10 | 引入未审依赖 → 拒绝合入 |
| R12 | 本地数据损坏/丢失（消息索引、游标、凭据库） | 断电/崩溃后库损坏、重复投递 | 重复回复/漏消息 | 原子写 + 事务（接收与游标同事务）+ 迁移版本化；备份默认只含配置，消息库可选加密导出；恢复演练入 G6 | WS6 | 校验失败 → 隔离库文件、从备份恢复、不静默重建为「已同步」 |
| R13 | 迁移误伤 legacy 用户 / 配置被静默改 | 存量配置被写成 native；旧后端无法回退 | 现有用户中断 | 存量保旧值；两阶段切换 + 失败自动回滚；切换不删登录态/数据；回退期 ≥2 minor；测试覆盖读旧配置 | WS7 + WS6 | 检测到配置被自动改写 → 立即回滚配置并阻断发布 |
| R14 | 多账号串号/串存储 | A 号消息进 B 会话；跨账号读凭据成功 | 隐私事故 | 每账号独立 worker/密钥/存储/桶；`ACCOUNT_MISMATCH`；生成代际；隔离测试为 P0 | WS1 + WS6 | 任何串号迹象 → 停多账号，默认单账号直至修复 |
| R15 | 视觉轨道与 QQ 轨道互相踩文件导致构建/回归 | 两边同时改 `qq-bridge` 样式或 `bundle.js` | 合并冲突/页面回归 | 写范围互斥：视觉只动 token/主题/全局样式与自己的组件；QQ 页只消费 token；CSS 类命名空间区分；重新生成 bundle 的提交串行 | WS8 + 视觉轨道 owner | 冲突 → 以接口契约为准，后并者 rebase，视觉改动不得改 QQ 状态机 |

---

## 7. 需要用户拍板的决策点（含默认建议）

| # | 决策 | 选项 | 默认建议（未拍板时按此执行） | 最晚时点 |
|---|---|---|---|---|
| D1 | 真实个人 QQ 接入的使用依据与场景（是否允许、是否仅测试号自用、是否接受官方验证作为前置） | 同意实网测试 / 仅离线 / 不接受 | **未拍板只做离线（Phase 0–1）**；建议在 Phase 2 前明确，并只用专用测试号、遵守平台规则；不做任何绕过 | W4 前 |
| D2 | 若个人号直连不可行：是否接受改为官方 QQ 机器人身份（`official-bot`，零本地前置但非个人号） | 接受单独立项 / 不接受，保留离线与实验特性 / 暂停 | 不偷换口径；native 保留离线底座并如实标注，另一路由用户决定是否立项 | G2 未过时 |
| D3 | 何时把**新装**默认后端切到 native；存量用户是否提示迁移 | G3 后新装 / 等 G4 或 G6 后新装 / 暂不切 | **G2 绿灯 + G3 通过 + 用户同意**后仅新装默认 native；存量保持 legacy 直到用户手动切 | W12 前 |
| D4 | 可接受哪些账号验证 | 全部官方验证 / 仅扫码 / 不接受验证 | **接受全部官方验证**（扫码、设备确认、短信/验证码、滑块）；不承诺免验证 | W4 前 |
| D5 | 首发平台与跨平台节奏 | 仅 Win x64 / Win x64→macOS→Linux / 三平台同时 | **Windows x64 首发**，macOS 在 Windows GA 后、Linux 更后 | W19 前 |
| D6 | 对等优先级与「可接受不支持」清单 | L1→L2→L3 全做 / 只要 L1 / 只要 P0+P1 | **按 L1→L2→L3 逐层抬**；P0→P1→P2；QZone/raw packet 等若平台不允许可标 `unsupported` 并给替代 | W19 前 |
| D7 | 本地数据与隐私：消息/媒体留存、备份是否含消息库 | 仅内存 / 本地加密保留 N 天 / 长期 | 本地加密保留、默认建议 30 天可配置；媒体缓存 7 天；备份默认只含配置；不上传云端 | W6 前 |
| D8 | 是否保留 SnowLuma/LLBot 兼容与保留时长；是否继续分发 `@snowluma` 可选包 | 保留 2 个 minor / 保留更久 / 立即移除 | 保留为可选兼容（动态加载、不首屏、不默认）至少到 GA 后 2 个 minor；不打包任何 SnowLuma 制品 | G6 前 |
| D9 | 测试资源与长期 owner：≥2 个专用测试 QQ 号、1 台干净 Windows 测试机/VM、常青值守 owner、是否允许用户自己的号作为测试号 | 提供 / 有限提供 / 不提供 | 至少 2 个专用号 + 1 干净机；**不使用用户主力号做风控敏感测试**；常青 owner 由用户指定 | W4 前（测试号）/ GA 前（owner） |
| D10 | 自有代码许可/开源范围与是否商用发布；是否愿意承担平台条款带来的发布限制 | 沿用仓库现状 / 另行决定 | 不擅自改许可；新增代码沿用仓库现有许可；商用/公开分发前单独做法务与许可复核 | G6 前 |

---

## 8. 与视觉个性化轨道的关系

1. **两条独立轨道**：视觉个性化（Astra：主题 token、动态视觉、桌面与插件前端外观）与 QQ Native（协议/后端/管理页数据）**没有代码或排期前置关系**；任何一条延期都不阻塞另一条的 Gate。QQ 路线的 G0–G6 不要求视觉轨道先完成；视觉轨道的验收不以 Native 后端是否上线为前提。
2. **唯一交界面是管理页的外观层**：QQ Native 页面（`desktop/renderer/qq-bridge/native/**` 及其样式）**只消费语义 token**（颜色/圆角/阴影/字号/动效时长等由主题层提供），不写 hex/rgb/字体/材质常量；二维码、日志、诊断等需要高对比的内容使用不透明内容面，不放在毛玻璃上；模式区分靠文字徽标 + 图标 + 形状，不靠颜色。
3. **写范围互斥**：视觉轨道拥有主题 token 定义、全局样式与自身组件；QQ 路线拥有 `qq-bridge` 组件的状态机、数据投影、无障碍角色与文案。新增 QQ 组件不得修改视觉轨道的 token 源文件；视觉轨道改全局 token 时需保证 QQ 页在默认/无主题 fallback 下仍可读、可操作。
4. **状态与失败必须跨主题可见**：登录过期、发送结果未知、凭据库不可用、能力 `unsupported` 等提示用语义角色（`role="alert"`/`status`）和数据属性表达，测试断言 DOM/角色/文案，不依赖像素颜色，避免换主题就「看不见失败」。
5. **构建与合并**：`desktop/renderer/bundle.js` 等生成物由各自改动的提交串行重建；合并顺序任意，但同一时刻只有一个构建写者。两条轨道可各自发布，不互相等待；最终整包验收时合并检查首屏渲染（`scripts/test-qqbridge-ui-render.mjs` 与视觉轨道的渲染/对比测试同时通过）。

---

## 9. 术语与证据索引（速查）

| 术语 | 含义 |
|---|---|
| Native / `native` | 本路线自研协议核心后端 id（配置 `qq.backend:'native'`），区别于 `legacy-snowluma`、`llbot`、`mock` |
| ProtocolDriver | `src/qq-native/protocol.js` 定义的窄驱动接口：`start/stop/status/onEvent/request` |
| NativeQQBackend | 运行时侧 `BackendAdapter` 实现，经 supervisor/IPC 调 worker 内的真实 `NativeProtocolDriver` |
| ProtocolProfile | 版本化、签名、声明式协议适配数据（§2.5） |
| `operationId` / unknown | 写操作幂等与结果三态：confirmed / failed-before-effect / unknown |
| Gate G0–G7 | 见 §4.0；D1–D10 见 §7 |
| L1/L2/L3 | 调用面对等 / 80 项产品验收对等 / 219 动作全集对等（§1.2） |

**关键既有证据（只读核对，2026-12-20）**：`src/qq-runtime/engine.js` 的 `resolveQQBackend` 缺省 `legacy-snowluma`；`package.json` v3.0.0，硬依赖 `@snowluma/mcp ^1.14.20`、`@snowluma/sdk ^1.14.20`，`postinstall` 执行 `scripts/patch-snowluma-sdk.mjs`，`engines.node >=22.13.0`；`src/qq-native/{protocol,session,capabilities}.js` 存在但无生产引用；`src/runtime/main.js` 顶部静态 import `snowluma-conn.js`；`src/mcp-snowluma-safe.js`、`src/mcp-social.js` 已 `createQQEngine`；测试脚本已有 `scripts/test-qq-runtime.mjs`、`test-qq-engine.mjs`、`test-qq-engine-bot.mjs`、`test-qq-capabilities.mjs`、`test-qq-sdk-decouple.mjs`、`test-qqbridge-*.mjs` 等，新增门禁统一命名 `scripts/test-qq-native-*.mjs`。

— 完 —
