# 开源 QQ 协议 / OneBot 引擎选型与落地评估

> 日期：2026-12-20（Asia/Shanghai）｜状态：调研与静态/无登录探测完成，**未做真实账号登录、未发任何消息、未做动作级实测**
> 范围：为「SurfCore 自研 QQ 内核改为现成开源引擎底座」提供选型、差距、许可与接入方案。本文不修改任何生产代码；同目录的 [对等矩阵](oss-qq-engine-parity-matrix.md) 是从 SurfCore 现有功能反推的逐项覆盖表，本文侧重引擎侧一手证据与落地。

## 0. 结论先行

| 问题 | 结论 |
|---|---|
| **主选底座** | **LuckyLilliaBot（LLB，原 LLOneBot 谱系）v9.0.13 + 官方 `plugin-onebot11@1.3.0` + `plugin-nt-protocol`（市场当前 1.2.0）**。截至 2026-12-20 它是唯一同时满足「仍在发布、有可核对的 Windows 制品、独立进程、能给出实际 OneBot 11 动作实现」的候选。 |
| **备选** | **没有可以今天就推荐的无条件备选。** NapCatQQ 主仓已停止（README 只剩 Ending），现有 fork/存档均为个人仓库、许可 GitHub 识别为 NOASSERTION，未通过来源与安全验收；只能作为**条件备选**（先过 P0 审计）。若 P0 不过，继续保留 SnowLuma 作为显式可选后端，不用另一个高风险 fork 顶上。 |
| **许可门槛（P0）** | LLB 本体、插件元数据与插件内 `LICENSE` 都是 **GPL-2.0**。免费使用/修改可以；**若我们分发它或衍生作品，必须按 GPL-2.0 提供对应源码**。更关键的是：真正承载 QQ 登录的 `plugin-nt-protocol` 与 `plugin-onebot11` 只找到编译包，三个插件 GitHub 仓库地址均 404，主仓 `src/ntqq/source.json` 明说账号、登录、会话由已安装插件提供；Windows 原生 `LuckyLillia.NTQQ.node`（约 20–21 MB）还经 **VMProtect Ultimate** 保护。**上游自身是否满足 GPL-2.0 源码义务存疑**；我们不能审计、不能打补丁、不能把它当自有代码重写，且**不应把它的二进制放进 SurfCore 发行包**。SurfCore 是 MIT，不能把 GPL 代码并入同一作品后仍只发 MIT。 |
| **认证门槛（P0）** | 个人 QQ 登录必须装 NTQQ 协议插件并从 **auth.luckylillia.com**（`china` 线路为 llbot.wumiao.wang）拿 **Auth Token**；默认 `direct` 纯协议模式也要，只有 `native` 才桥接本机官方 QQ。**是否收费、限额、服务条款、隐私政策、有效期、封号风险均未验证**——官网文档全文 0 次提到收费/隐私/GPL。Token 以明文存于 LLB 数据目录的 `auth_token.txt`。 |
| **无 Token 实测** | 在本机临时目录、空数据目录、本机 Node v24.21.0 下：LLB 本体能启动并开 WebUI；`--plugin plugin-onebot11` 能从市场安装 nt-protocol@1.2.0 + onebot11@1.3.0 并启用；缺 Token 仅告警、不崩溃。但**所测约 14 秒内 OneBot HTTP 端口未开放**，日志显示适配器「等待所需服务就绪」。所以「不登录也能跑动作」未成立，所有动作/事件正确性均未验证。 |
| **功能缺口** | OneBot 11 标准面与 LLB 扩展较宽：静态枚举 123 个动作名、实际注册 121 个 handler 类（并自动加 `_async`、`_rate_limited` 别名），覆盖群相册（仅**群**相册）、闪传、合并转发、戳戳/点赞、表情赞与收藏读取、AI 语音/语音转文字、OCR、文件等。**整块缺失的是 QZone 空间域**：全文件只有 `get_csrf_token` 取 `h5.qzone.qq.com` 的 cookie 算 bkn，没有发说说/评论/点赞/空间好友/空间相册等动作。B 站小程序卡、QQ 云端收藏写入、流式协议与 SnowLuma 专有扩展不能靠文档等同；详见 [对等矩阵](oss-qq-engine-parity-matrix.md)（48 项核心扩展里文档同用途 36 项，10 项无对等证据，另 4 个未登记动作另算，均为**文档覆盖非运行覆盖**）。**219 对 121 不是一对一数字**：SnowLuma 219 = 104 常用 + 115 扩展（内有重复/流式/专有），LLB 的 123 个枚举值也含 `.handle_quick_operation` 这类非调用项。 |
| **可补齐性** | SurfCore 的进程监管、控制台、工具层、MCP、错误可见性与组合工具可在 LLB 之上补齐；**LLB 服务端没有的 QQ/QZone 特权，SurfCore 无法凭空变出来**。上层可按 action 粒度做能力声明与明确 `unsupported` 错误；语音转码可另装 LLB 的 ffmpeg 插件或由 SurfCore 管 ffmpeg；小程序 ark 若 OneBot 消息段透传则可构造（未验证）。依赖 QZone 的用户走显式 SnowLuma legacy。 |
| **接入复杂度** | 中等。新增一个外部进程 backend 驱动 + OneBot 11 客户端：配置、启动/发现、进程监管、状态机、WS/HTTP 收发与 action 映射、UI 引导。估计 P0 门禁后 8–15 人日做到核心可用；真实阻塞不在写代码，而在 Token 条款与真实登录验收。 |
| **集成分发** | **推荐：用户自行安装上游 LLB（GitHub Release 官方 CLI/Desktop），SurfCore 不内置、不打包、不自动静默下载**，只做发现 + 受管子进程或外部实例连接；通过本机回环 OneBot 11（正向 WS 根路径 `/` 为主）通信。内置 node 包或把 GPL/闭源原生二进制随发行物分发均不推荐。 |
| **是否可试装** | **可以进入「受控试装」（开发机空数据目录、不登录）——已经完成，结果如上。** 不建议在 Token 条款、许可与真实账号验收前设为 SurfCore 默认或给普通用户推广。首次真实登录必须由用户本人在 LLB WebUI 扫码，用可接受风险的小号；工具探测不得登录账号。 |
| **去 SnowLuma 前置后的默认** | 默认推荐 **LLB 向导式接入**，但初始状态是「未接入 QQ / 需安装或配置」，不是悄悄下载或悄悄回退；**SnowLuma 保留为显式 `legacy-snowluma` 可选后端**（不随仓库分发、不打包，EULA 约束不变）。后端选择一经保存即固定，禁止超时后自动换引擎重发。 |

---

## 1. 候选核实（GitHub API / npm / 文档，均为 2026-12-20 抓取）

GitHub 元数据经 `api.github.com/repos/<owner>/<repo>` 与 `/releases/latest`；GitHub API 匿名额度有限，下列数值为抓取当时快照。`license:null` 只表示 GitHub 未识别出标准许可证，不等于法律上无版权——未确认之前一律不用其代码。

| 候选 | 最新版本 / 维护状态（快照） | 许可证（证据） | 语言 / 运行时 / 平台 | 形态与认证 | OneBot 11 | 判定 |
|---|---|---|---|---|---|---|
| **LuckyLilliaBot** `LuckyLilliaDev/LuckyLilliaBot` | ★4176 / fork 439；`pushed_at` 2026-12-19T09:29:59Z；最新 Release **v9.0.13**（2026-12-09T14:38:34Z，非 draft/非 prerelease）。此前 8 个版本 v9.0.6→v9.0.13 全部在 2026-11-29 至 12-09 间发布，迭代很快 | 仓库 API `license.spdx_id = GPL-2.0`；`LICENSE` 原文 GNU GPL v2（18,092 B）；npm 包与安装市场插件的 `package.json.license = GPL-2.0`、插件包内含 GPL v2 LICENSE | 主仓 TypeScript；`engines.node >=22.15`；发布 CLI win-x64 / linux-x64 / linux-arm64 / macOS-arm64，Desktop win-x64 / macOS-arm64，Docker 脚本，Android arm64 APK。原生插件含 win-x64、darwin-x64/arm64、linux-x64/arm64 glibc 与 musl、android-arm64 | **独立进程应用**（CLI / Desktop / Docker / Android），内置 WebUI。个人 QQ：NTQQ 协议插件，`direct` 纯协议（默认）或 `native` 桥接官方 QQ；**两种都要 Auth Token**。另有内置 QQ 官方机器人协议、Telegram 等不需要个人 QQ Token | 官方插件 `plugin-onebot11@1.3.0`：HTTP API、HTTP SSE、正向 WS、反向 WS、HTTP POST 上报；本机探测市场自动装得 nt-protocol@1.2.0。**未实测动作/事件** | **主选，受控试点** |
| LLOneBot `LLOneBot/LLOneBot` | API 返回 `full_name` 已是 `LuckyLilliaDev/LuckyLilliaBot`（重定向） | 同上 | 同上 | 旧名/同谱系，不是独立候选；`linyuchen/LLOneBot` 404。旧版文档与动作不得拿来替新插件背书 | 旧版 OneBot 实现未取得可绑定制品；只评估新插件 | **不另计** |
| **NapCatQQ** `NapNeko/NapCatQQ` | ★12972 / fork 2107；`archived` API 为 false，但 `pushed_at` 停在 2026-11-12T03:26:19Z；`size` 1、`language` null、默认分支 main、Releases/Tags 无可用发布；README 仅 `## Ending`；`license:null`。归档快照转述其提交含 `docs: ending` / README-only | 无标准许可可确认（历史归档 fork 多为 `NOASSERTION`） | 历史为 TypeScript / 内嵌或启动 NTQQ 的框架；主仓已无源码 | 历史形态依赖本机 QQNT/LiteLoader 类注入；新主仓不能安装 | 历史版本为 OneBot 11 强实现，但**当前无官方发行可验证，不据历史反推现状** | **不选为主/备**；仅可作历史参考 |
| NapCat 活跃 fork / 存档 | `XingYunStar/NapCatQQ` ★314、push 2026-11-12、size≈384 MB，自称归档 v4.15.0–v4.18.42 与 Docker 镜像；`Ming-QWQ520/NapCatQQ-M` ★3、push 2026-11-28，自称 continuation；其余多为 ★0–3 的备份/复活存档。`AQiaoYo/NapCatQQ-Desktop` 已 archived。均非 napneko 官方发布 | 全部 `NOASSERTION` 或 null；有的描述自称非商业许可（如某个 backup 描述），未取得原文 | TypeScript 等，未审计 | 未审计、未试装；各 fork 二进制来源/签名不可确认 | 未验证 | **条件备选需重新做 P0 来源/许可/安全审计**；不推荐个人存档 |
| **Lagrange.Core** `LagrangeDev/Lagrange.Core` | ★3105 / fork 400；`pushed_at` 2026-12-09T12:05:37Z；创建 2023-05-22；open issues 43 | `license:null`（未确认许可） | C#、纯协议；master，size 5723 KB | OneBot 实现是另一个仓库。`LagrangeDev/Lagrange.OneBot` API 404；据同目录对等矩阵与项目文档，v1 OneBot 已不再维护，Core v2 本身不是 OneBot 11 | **不能把 Core v2 算 OneBot 11**；旧 OneBot 无当前发行 | **不选**；许可不明、OneBot 适配不在维护版本 |
| **go-cqhttp** `Mrs4s/go-cqhttp` | ★10585 / fork 1545；`archived:false`；`pushed_at` 2026-12-12T20:46:08Z；open issues 311 | **AGPL-3.0** | Go，原为跨平台独立协议进程；`size` 2934 KB | OneBot 11 经典实现；现代 QQ 协议兼容性未验证（未下载未登录） | 未实测 | **不选**：AGPL 义务更重；2026-12-12 的 push 不等于能登录当前 QQ，未验证。对用户仅保留「自定义外部 OneBot」口子 |
| Chronocat `chrononeko/chronocat` | ★421 / fork 45；`pushed_at` 2025-06-25T07:36:50Z；open issues 0 | AGPL-3.0 | TypeScript 模块化 **Satori** 框架 | 非 OneBot 11 主协议；已约 1.5 年未推送 | 不适用 | **不选** |
| 其它 | GitHub 搜索 `onebot 11 in:name,description,readme` 结果多为 NapCat 镜像、依赖 OneBot 的机器人应用（如 dsh 插件），不是新协议引擎；本次未再逐一登录级验收 | — | — | — | — | 记录为「未充分调研」，不据缺席下结论 |

**LLB 最新 Release v9.0.13 资产（GitHub API 原始大小）**：`LuckyLillia-CLI-win-x64.zip` 3,436,446 B、`LuckyLillia-Desktop-win-x64.zip` 25,578,474 B、`LuckyLillia-Desktop-macos-arm64.tar.xz` 17,468,244 B、`LuckyLillia-CLI-linux-x64.zip` 3,369,806 B、`LuckyLillia-CLI-linux-arm64.zip` 3,320,440 B、`LuckyLillia-CLI-macos-arm64.tar.xz` 2,368,676 B、`LuckyLillia.zip` 2,311,407 B、`LuckyLillia-Docker.sh` 12,016 B、`LuckyLillia-android-arm64.apk` 39,051,527 B。Release notes：`支持 Android / 优化 WebUI 布局 / 提升稳定性 / 修复 Docker`。
URL：<https://github.com/LuckyLilliaDev/LuckyLilliaBot/releases/tag/v9.0.13> 。
注意：CLI 压缩包只有 ~3.4 MB，不是完整运行时；探测时它是启动器 + 自带 runtime bundle 的组合，是否首次联网下载完整核心未逐字节确认（见 §2.1）。

---

## 2. 主选深潜：LuckyLilliaBot

### 2.1 安装形态与进程模型

- **官方安装面**：GitHub Release 的 Windows CLI zip / Desktop zip、Linux、macOS、Android APK、Docker；或 `LuckyLillia --update` 与 WebUI「关于」在线更新。插件通过 WebUI「插件」页搜索安装并点「信任并启用」，或 CLI `--plugin @luckylillia-dev/plugin-onebot11`（文档说会连带安装 NTQQ 协议）。文档：<https://luckylillia.com/llms-full.txt>（抓取时 2197 行、84,622 字符，本地缓存 `%TEMP%\oss-engine-ref\cache\llms-full.txt`）。
- **运行时**：Node.js `>=22.15`；本机探测用全局 Node `v24.21.0` 直接跑 `bin/llbot/llbot.js` 成功。未测试官方 CLI 自带 exe（`bin/c3c85867a.exe`，1.9 MB，CI 随机名）和 Desktop 打包后的行为；未测试双击、安装器、开机自启、Android/Docker。
- **进程层级**（由 CLI 包 `llbot.js` 与 chunks 静态阅读）：
  - `llbot.js` 是 supervisor：`spawn(process.execPath, [core, ..., '--parent-pid'])`，子进程 `SUPERVISED_ENV=1`；退出码 **75 = 请求重启**（例如更新替换文件）；窗口 60,000 ms 内最多重启 **5** 次，超限退出 1；更新 runtime 启动后 <60 s 内失败 3 次会把 `llbot-runtime.failed` 回退自带版本。
  - 默认核心是 `llbot-manager.js`（多实例统一网关，默认端口 3080）；`--no-manager` 跑单实例 `llbot-core.js` 自带 WebUI；`--no-supervisor` 则当前进程直接加载核心。
  - POSIX 子进程 detached，父进程消失后子进程 1 s 轮询自退；Windows 的脱离/回收行为未实测。
  - 对 SurfCore：可把官方 **CLI 当外部子进程**受管，或让用户先自行启动成外部实例，SurfCore 只连接 OneBot 端口。**不复制其源码/二进制进仓库**。
- **数据目录与覆盖**（`chunks/settings-*.js`、`chunks/restart-*.js`）：
  - 环境变量 `LLBOT_DATA_DIR`（未设则 `<cwd>/data`）、`LLBOT_TEMP_DIR`（默认 `data/temp`）、`LLBOT_LOG_DIR`（默认 `data/logs`）；`resolveDataDir` 相对 cwd 解析。我们探测时把三者都指向临时沙箱，确认日志、实例、插件均落在 `%TEMP%\oss-engine-ref\sandbox\llb1` 下，未污染仓库或原数据。
  - 默认布局：`data/webui_token.txt`（所有实例共用 WebUI 密码，删后重启可重设）、`data/manager.json`、`data/plugins/`（已装第三方插件跨实例共享）、`data/plugin-data/`、`data/logs/`、`data/instances/<实例>/{plugins.json, settings.json, database.db, plugin-data/}`。
  - 默认 `settings.json`：`webui {enable:true, host:"127.0.0.1", port:3080}`、`log:true`、`logLevel:"info"`、`msgCacheExpire:120`、`ffmpeg:""`、`musicCardSignUrl:"https://ss.xingzhige.com/music_card/card"`。
  - CLI/环境端口覆盖：`--webui-port` / `LLBOT_WEBUI_PORT`；`--instance` / `LLBOT_INSTANCE`；`--plugin-dir`、`--plugin-hmr`、`--debug`、`--no-manager`、`--no-supervisor`。
  - 探测生成的 `data/state/instances/default.json` 记录 pid、主机名、since；peer 文件里有随机 id/secret 与 `environment:"win32:<主机名>"`。→ 属于运行态数据，应放在 SurfCore 受管的数据目录且不进日志/仓库。
- **插件配置落盘**：`plugins.json` v1：`{version:1, trusted:[包名...], entries:[{id,name,config?}]}`。CLI 传入的 OneBot 连接参数会写回该文件；探测后 `plugin-onebot11` 条目配置为 `{"connect":[{"type":"http","host":"127.0.0.1","enable":true,"port":38124,"token":"probe-local-token"}]}`（token 明文；该值为随机测试串）。标准输出日志把 argv token 脱敏为 `***`，但配置文件本身明文保存。

### 2.2 OneBot 11 支持面（官方文档 + 插件静态清点）

- **网络形态**（文档 L326–368）：
  - 多条连接并存，`types: ws | ws-reverse | http | http-post`；各连接可设 `enable/host/port/token/url/heartInterval/enableHeart/messageFormat("array" 默认或 "string" CQ 码)/reportSelfMessage/reportOfflineMessage/debug`。
  - 默认监听仅 `127.0.0.1`；OneBot11 与 Satori 默认关闭。监听 `0.0.0.0`/`::`/留空**必须同时设 token，否则拒绝启动**。
  - 设 token 时 HTTP 与正向 WS 支持 `Authorization: Bearer <Token>` 或查询参数 `?access_token=<Token>`；文档称失败返回 **403** 或 WS close **1008**。
  - HTTP：无参接口可 `GET http://127.0.0.1:3000/get_group_list`；带参推荐 `POST /get_group_member_list` JSON；`GET /_events` 为 SSE 事件流，含 5 秒心跳。
  - HTTP 上报：`X-Self-ID: <bot QQ>`，设 token 时另加 `X-Signature: sha1=<HMAC-SHA1 hex>`；接收端返回 204/空体仅确认，返回 JSON 对象则触发快速操作（快速回复、处理申请等）。
  - 正向 WS：默认 3001，根路径 `/` 收发一体；`/api` 仅 API、`/event` 仅事件；帧 JSON `{action, params, echo}`，以 echo 关联响应。
  - 反向 WS：LLB 连服务端 `ws://…/onebot/v11/ws`，连上后推事件；服务端可在同连接发 `{action,params,echo}`。
  - 文档入口：<https://luckylillia.com/llms-full.txt>；LLBot 接口目录：<https://api.luckylillia.com/doc-7202281> 与 <https://api.luckylillia.com/api-149035376>（对等矩阵同事已取到 200；本次正文以已核实文档/静态包为准）。
- **插件版本与依赖**：`@luckylillia-dev/plugin-onebot11@1.3.0`（npm tarball 373,182 B，解包后 183 文件 1,847,106 B；主要 `lib/index.js` 337,774 B、`lib/chunk-*.js` 188,498 B 等）。`package.json`：GPL-2.0、node≥22.15、依赖 `@hono/node-server ^2.1.1`、`hono ^4.13.5`、`sift ^17.1.3`、`ws ^8.21.3`、`ts-case-convert ^2.3.2`；peer：`@luckylillia-dev/plugin-sdk ^1.0.1`、`@luckylillia-dev/plugin-nt-protocol ^1.1.2`（可选）、`cordis 4.0.0-rc.11`、`cosmokit ^1.8.1`、`schemastery ^3.18.0`、可选 react 19 / react-dom 19。`llbot` manifest 声明依赖 nt-protocol ^1.1.2 并要求服务 `qqProtocol, app, store, ntUserApi, ntFriendApi, ntGroupApi, ntMsgApi, ntFileApi, ntSystemApi, ntWebApi`。脚本写有 `vitest run test/unit` 但发布包不含测试目录与源码。仓库字段指向 `linyuchen/lucky-lillia-plugin-onebot11`（GitHub 404）。
- **动作枚举**：`lib/chunk-*.js` 的 `ActionName` 共 **123** 个字符串（清单 `%TEMP%\oss-engine-ref\llb-ob11-actions.txt`）；`actionHandlers` 实际注册 **121** 个 handler 类（`%TEMP%\oss-engine-ref\llb-ob11-implemented.txt`）。`initActionMap` 对每个动作同时注册原名、`_async`、`_rate_limited` 三个键；另枚举里有 `.handle_quick_operation`（点开头，属事件/快速操作标记，不是同名 RPC）。
- **覆盖分组（静态枚举）**：
  - 标准/常用：`get_login_info,get_status,get_version_info,get_friend_list,get_group_info/get_list/member_info/member_list,get_stranger_info,get_msg,send_msg,send_group_msg,send_private_msg,delete_msg,get_image,get_record,can_send_image,can_send_record,get_group_msg_history,get_friend_msg_history,get_forward_msg,send_forward_msg/send_group_forward_msg/send_private_forward_msg,get_cookies,get_csrf_token,get_credentials,clean_cache,set_qq_profile,set_qq_avatar,get_qq_avatar…` 以及群管理（踢、禁言、全员禁言、设管理、改名片/群名/群主/特别头衔、退群、群文件系统、精华消息、群公告、群待办、群系统消息等）。
  - 表情/互动：`set_msg_emoji_like,unset_msg_emoji_like,fetch_emoji_like,get_recommend_face,fetch_custom_face,get_profile_like,get_profile_like_me,get_profile_like_count,send_like`，以及 `group_poke,friend_poke,send_poke`。
  - 群相册（仅**群**）：`get_group_album_list,get_group_album_media_list,create_group_album,delete_group_album,upload_group_album`。
  - 文件：群/私上传下载、群文件夹增删改、闪传 `get_flash_file_info/get_flash_file_download_urls/upload_flash_file/reshare_flash_file/download_flash_file,get_rkey`、`get_private_file_url`、`move/rename` 等。
  - 语音/媒体：`get_record,can_send_record,voice_msg_to_text,get_ai_characters,send_group_ai_record,ocr_image,can_send_image`。文档列有独立 `@luckylillia-dev/plugin-ffmpeg` 做语音视频转码，**它不在默认 `--plugin plugin-onebot11` 的连带安装里，本次未安装未验证**。
  - 其它扩展：`get_group_ignore_add_request,get_doubt_friends_add_request,set_doubt_friends_add_request,get_event,llonebot_debug,send_pb,set_online_status,set_input_status,set_friend_remark,set_friend_category,set_group_msg_mask,set_group_remark,set_config,get_config,get_guild_list,get_robot_uin_range,mark_msg_as_read,get_group_at_all_remain,get_group_shut_list,get_group_signed_list,get_group_ignore_add_request…`。
- **QZone 明确无支持**：解码后的 OneBot 插件全部 chunk 只出现 1 处 `qzone`，位于 `GetCsrfToken._handle`：取 `h5.qzone.qq.com` cookie 的 skey 算 `bkn` 返回 `{token}`。没有发布/删除/评论/点赞说说、空间好友、空间相册、空间访问等任何动作。即使 `get_csrf_token` 拿到 bkn，SurfCore 想复用还得自己重写整套 QZone HTTP 签名请求——那是新的协议工作，不是「开源底座自带」。
- **语音**：存在 `get_record`、`can_send_record`、`voice_msg_to_text`，但真实发送语音/转写效果未验证；转码是否必需 ffmpeg 插件未实测。
- **合并转发**：`send_forward_msg/send_group_forward_msg/send_private_forward_msg/get_forward_msg` 及 `forward_friend_single_msg/forward_group_single_msg` 均在枚举/实现类里，未实测。
- **小程序 ark / B 站卡片**：插件没有专门的 B 站或小程序动作；理论上 OneBot 消息段/`send_pb` 可能透传自定义 ark，**本次未验证任何 ark 段能否被 NTQQ 接受**。SnowLuma 对 B 站小程序有专项能力（见对等矩阵），此处按缺口风险处理。
- **插件机制**：Cordis 风格插件 + WebUI 独立面板 + LLB 插件市场；本体内置 webui/dashboard/logs/satori(默认禁用)/qq-official/commands/database/market/proxy/message-order。第三方插件须被列入 `trusted`。我们可写**自己的 SurfCore 侧插件/工具**，但不是必须给 LLB 写插件；通过 OneBot 协议对接即可保持边界。

### 2.3 Auth Token、direct 与 native、隐私

- 文档 L13：登录个人 QQ 需安装 NTQQ 协议插件并在 auth.luckylillia.com 获取 Auth Token；只用 QQ 官方机器人或 Telegram 时不需要。L83–95：`--ntqq-mode=direct` 默认纯协议；`native` 桥接官方 QQ；`--ntqq-sign-cdn=cf|china`。**没有文档说 direct 可免 Token**；无 Token 的真实日志是 `[Sign] auth_token 未配置: 请到 https://auth.luckylillia.com 获取 Auth Token…（录入后会自动校验并登录）`，说明签名/登录都依赖它。
- Token 存放：`data/plugin-data/@luckylillia-dev+plugin-nt-protocol/auth_token.txt`，1.0.4 代码证明纯文本（mode 384）且优先 `AUTH_TOKEN` 环境变量；可由 WebUI 录入。Code 中 `getAuthTokenPageUrl` 指向 `https://auth.luckylillia.com`（cf）或 `https://llbot.wumiao.wang`（china）。错误文案：HTTP 401「auth_token 无效或已撤销」、403「auth_token 无权限」等。
- **未验证（高优先级）**：Auth Token 的申请是否要邀请码/实名/付费、价格与限额、有效期与续期、服务条款与隐私政策、服务可用性与 SLA、是否记录账号/IP/消息、是否可离线、是否允许商业/多账号、封号与风控概率。`auth.luckylillia.com` 是 SPA，仅取到标题 `LuckyLillia Manager` 和一段 JS 引用，内容无法静态读出条款。**不能对用户承诺免费或安全**；上线前必须由用户/负责人实际打开阅读并记录日期与截图。
- **隐私与供应链**：`plugin-nt-protocol@1.0.4` 原生目录共 140,789,138 B，7 平台；Windows 只有 `LuckyLillia.NTQQ.node` 21,401,088 B，无 pmhq.dll sidecar（build.json `sidecar:null`；loader 注释：Windows 默认硬件断点调试钩子，不做 DLL 注入）。loader 会校验 SHA-256、把 addon 复制到 **`os.tmpdir()/lucky-lillia-node`**（即用户共享临时目录，不是 LLB 数据目录！多用户/多版本可能共用同名目录，安全审计点）并 `require` 后要求 `ping()` 返回 `lucky-lillia-node v… ok`。Linux/macOS 带 `libpmhq` sidecar。
- **原生不可审计**：win-x64 `/native/production/win-x64/build.json` 明确 `protection.kind:"vmprotect", mode:"ultra", options:333568, toolVersion:"VMProtect Ultimate v 3.10.3 (build 2535)"`，保护区域含 `auth_client_operation, auth_commit_binding, auth_http_status, auth_lifecycle_check, auth_tls_verify, make_challenge, native_auth_client, native_runtime_integrity, native_startup_integrity…`，`exportsPreserved:true, sdkImportsRemoved:true`。这是**保护商业壳性质**：它访问哪些远端、如何签名、账号数据发送到哪里，无法从公开源码核对。加上 GPL-2.0 标称却无源码，属本次头号 P0。
- 我们**没有**提交任何 Token、没有打开 auth 站点输入登录、没有调用任何登录 API；上述仅静态/日志证据。

### 2.4 版本与供应链细节

- 公开 npm `registry.npmjs.org/@luckylillia-dev%2fplugin-nt-protocol`（2026-12-20 重新 curl）：dist-tags `latest:"1.0.4"`（2026-11-24T03:02:31Z 发布），历史仅 0.0.0-stage、0.0.0-placeholder、1.0.3、1.0.4。**但 LLB 内置市场在本机探测中安装了 `plugin-nt-protocol@1.2.0`**：`optionalDependencies` 钉死 8 个平台包（win32-x64、darwin-x64/arm64、linux-x64/arm64 glibc 与 musl、android-arm64，各 `1.2.0`），实际落盘 `@luckylillia-dev/plugin-nt-protocol-win32-x64/native/win-x64/LuckyLillia.NTQQ.node` 20,601,856 B。市场源与 npmjs 不是同一视图（可能私有/镜像 registry，未查明地址，标未验证）。**集成时不要自行 `npm install @luckylillia-dev/plugin-onebot11`**：npmjs 版本滞后且 peer 要 nt-protocol ^1.1.2，装公开旧版会错配；应用 LLB 自己的 `--plugin`/市场安装路径，并记录实际解析到的版本与哈希。
- 公开 1.0.4 tarball 另有 124 MB（含 7 平台原生），其 `package.json` 与 1.2.0 同许可 GPL-2.0；1.0.4 仓库字段 `git+https://github.com/LuckyLilliaDev/lucky-lillia-plugin-ntqq-protocol.git`，1.2.0 改为 `git+https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol.git`，两者 GitHub API 均 404。
- 主仓源码树 743 项（GitHub git trees recursive，truncated=false）：`.github, docker, docs, packages/plugin-sdk, script, scripts, src, test` 等；`src/plugin/internal` 214 个内建插件文件（含 builtin satori、protocol/qq-official、commands、database 等），**没有 nt-protocol、onebot11、milky 实现源码**；`src/ntqq` 只有 `onebot-actions.json, onebot-internal.json, source.json`。`source.json`：`{"package":"@luckylillia-dev/plugin-nt-protocol","version":"1.0.1","note":"Public API and declarations only. Native, login, sessions and account services are supplied by the installed plugin."}`。主仓 `package.json` 版本仍是 `8.0.0`（元数据滞后于 release 9.0.13），license GPL-2.0、node>=22.15。插件 README 声称"为 LuckyLillia 的 NTQQ 账号提供 OneBot 11 接口…"；发布包内只有编译 JS/sourcemap、types 与 LICENSE，无构建源码。
- **结论**：不能声称 LLB 是完整开源的 QQ 协议栈；它是「GPL-2.0 的本体 + 闭源二进制插件」。在法务/负责人书面接受之前，只做试点，不进入公开发行物或默认依赖。

---

## 3. 本机无登录探测记录（可复现）

全部在 `%TEMP%\oss-engine-ref\sandbox\llb1`：将官方 CLI v9.0.13 win-x64 zip 解到 `app/`，建空 `data/ tmp/ logs/`，设进程级环境 `LLBOT_DATA_DIR/TEMP_DIR/LOG_DIR` 指向沙箱，删除 `AUTH_TOKEN`。使用 `C:\Program Files\nodejs\node.exe`（v24.21.0）后台隐藏启动并重定向 stdout/stderr 到沙箱 `probe*-out/err.txt`。**未登录任何 QQ 账号、未扫码、未发消息、未读取用户 QQ 数据、未碰 `D:\SnowLuma`；每次结束后 `Stop-Process -Force` 并确认 PID 消失。**

| 探测 | 启动参数 | 观察结果 |
|---|---|---|
| P1 裸本体 | `app\bin\llbot\llbot.js --no-manager --no-supervisor --webui-port=38123` | 10 s 后仍运行。stdout：`[I] main 实例 default（默认实例），配置在 …\data\instances\default`、`[I] root LLBot 9.0.13`、`[I] config 配置文件位于 …\settings.json`、`[I] qq-official 还没有填写 AppID 和 AppSecret，在设置页填好保存后连接`、`[I] webui-server Webui 服务器已启动 127.0.0.1:38123`。stderr 空。生成 `instances/default/{database.db(0 B),plugins.json(774 B),settings.json(227 B)}`、`plugins/.llbot-packages/peers/<uuid>.json`、`state/instances/default.json`。停后进程不存在。 |
| P2 加装 OneBot11 | 追加 `--plugin @luckylillia-dev/plugin-onebot11` | 35 s 后仍运行。stdout 新增 `[I] market installed @luckylillia-dev/plugin-nt-protocol@1.2.0`、`[I] market installed @luckylillia-dev/plugin-onebot11@1.3.0`、`[I] startup-plugins @luckylillia-dev/plugin-nt-protocol 已启用`、`[I] startup-plugins @luckylillia-dev/plugin-onebot11 已启用，等待所需服务就绪`。stderr：`[W] qq-protocol [Sign] auth_token 未配置: 请到 https://auth.luckylillia.com 获取 Auth Token, 在 WebUI 中录入或写入 …\data\plugin-data\@luckylillia-dev+plugin-nt-protocol\auth_token.txt (录入后会自动校验并登录)`。**不崩溃、无 Token 也能安装并启插件；未观察到登录成功或二维码生成。** `data/plugins` 共 35,681,463 B / 2405 文件；nt-protocol 1.2.0 占 31,745,566 B / 1560 文件（含 platform 原生包），onebot11 1.3.0 占 3,929,347 B / 843 文件。`plugins.json` 新增两条 entries 并写入 `trusted: [两个包名]`。`plugin-data/@luckylillia-dev+plugin-nt-protocol/database` 空目录；无 `auth_token.txt`。停后确认进程消失。 |
| P3 试图访问 OneBot HTTP（无登录） | 已装插件，追加 `--webui-port=38123 --onebot-http-host=127.0.0.1 --onebot-http-port=38124 --onebot-http-token=probe-local-token` | 14 s 后进程仍运行。stdout：`startup-plugins @luckylillia-dev/plugin-onebot11 已应用命令行配置（connect[type=http].host、enable、port、token）`、`…已启用，等待所需服务就绪`；stderr 仍只有同一条 auth_token 告警；根日志 argv 中 token 已脱敏 `***`。对 `127.0.0.1:38124` 的 `POST /get_login_info`、`/get_status`、`/get_version_info`（带 `Authorization: Bearer probe-local-token`）全部空响应；不带 token 的请求 curl HTTP code `000`（连不上）。`plugins.json` 的 onebot11 `config.connect[0]` 为 `{type:"http", host:"127.0.0.1", enable:true, port:38124, token:"probe-local-token"}`（明文落盘）。 |

**P3 解读**：在无 Token/未登录时，OneBot 监听在所测 ~14 s 内没有起来，日志显示它在等 `qqProtocol/app/store/...` 服务就绪。最可能是「账号在线后才开放适配服务器」，但未读源码证实也未等更久；因此 RX/TX、retcode、流式、WS、SSE、HMAC 上报、消息格式均**没有运行证据**。`logs/` 生成 `llbot-<时间>-<pid>.log` 三份；探测产物全部留在 `%TEMP%\oss-engine-ref\sandbox\llb1`。

---

## 4. 离 SnowLuma 219 动作与上层功能差多少

> 定量逐项表见 [对等矩阵](oss-qq-engine-parity-matrix.md)（另一位同事 10:39 产出，48 项核心+扩展映射）；以下为引擎侧归纳，不复合那个数字。

1. **OneBot 标准+常用**：LLB 插件静态枚举覆盖绝大部分文本、群管、文件、历史、转发、点赞、戳等；但**没有一个动作经过登录态实测**，字段/retcode/权限/频率限制未知。SnowLuma 是已跑通的 2.2.1 静态清单，不等价。
2. **QZone 空间域（整块缺）**：发/删/转/评/赞说说、空间好友、空间相册、访客等 SnowLuma 扩展，LLB 插件没有对应 action。SurfCore 自己的工具层无法补出服务端权限；只有两条路：保留 SnowLuma legacy 给这类用户，或另做独立 QZone 实现（成本高、另涉风险，不在本次底座收益内）。
3. **表情/收藏/小程序**：LLB 有 `fetch_custom_face`（收藏读取）、表情赞、推荐表情；**是否等于 SnowLuma 的收藏写入/详情/分层语义未验证**。B 站小程序 ark 卡片：LLB 无专有动作，通用消息段透传未测；SnowLuma 专项能力可能无法对等。`get_csrf_token` 只证明可拿 bkn，不证明有 QZone 能力。
4. **流式/Quick operation**：文档确认 HTTP POST 上报时响应 JSON 可触发快速操作；SSE 有事件流。是否覆盖 SnowLuma 的流式分片语义、字段、超时/取消未验证。LLB 枚举中 `.handle_quick_operation` 不是同名 RPC。
5. **媒体**：存在动作但依赖登录态；语音转写/发送、TTS（`send_group_ai_record`）、ffmpeg 转码需要另装插件与真实测试；群相册上传等也仅静态有动作。
6. **事件全集**：未测；群聊/私聊/戳/赞/申请/撤回/离线/自身消息等是否齐、字段是否与 SurfCore 归一化契约一致，需登录后抓包核对。
7. **上层功能（SurfCore 自有）**：会话存档、记忆、工具编排、MCP、WebUI、权限、诊断、状态恢复等本来就在 SurfCore 侧，**不依赖 SnowLuma 协议细节即可保留**；但它们目前通过 SnowLuma 的适配层调用动作，需要迁到新 `Backend` 抽象并逐项验能力。接入 LLB 不会自动带来这些。
8. **可补齐 vs 不可补齐**：
   - SurfCore 可补：后端驱动/过程监管/状态与错误可见性、配置与密钥封装、OneBot 客户端、动作注册与能力矩阵、名字归一化/别名、重试与幂等策略（发消息不能盲目重试）、媒体上传中转/ffmpeg 管理、把通用消息段构造成小程序卡（若实测通过）、组合型工具（多步基于已有 action）、QQ 事件→SurfCore 事件转换、日志脱敏、UI 向导。
   - **不可由 SurfCore 补出的**：上游根本不存在的 QQ 服务端特权（QZone 写入等）；闭源 native 里的登录/签名行为；上游 Token 服务条款与账号风控。
   - 建议对不支持的 action 返回结构化 `{ok:false, code:"engine_action_unsupported", error, hint}`（如「当前 LLB 引擎不提供 QZone 发说说，请改用已配置的 SnowLuma legacy 或禁用该工具」），不得静默成功。

---

## 5. 集成、分发与许可义务

### 5.1 方案取舍

| 方案 | 收益 | 成本 / 风险 | 结论 |
|---|---|---|---|
| **A. 独立进程托管（主推）**：官方 LLB CLI 外部程序，SurfCore 管理子进程 + OneBot 11 回环 + 可选外部已启动实例 | 进程/许可边界最清楚；崩溃隔离；OneBot 协议是公开稳定接口；可换引擎；不复制代码 | 用户要先装 LLB；两份进程与内存；需写进程监管、端口发现、版本探测；GPL 边界仍要法务确认属「独立程序聚合」而非派生作品 | **推荐** |
| B. 内置 node 包 / vendor LLB 或插件进 SurfCore 发行物 | 安装一步到位 | 体积（仅 nt-protocol 1.2.0 解包 ~31.7 MB，含 VMProtect 原生）、GPL-2.0 衍生/分发源码义务（而我们没有插件源码）、闭源组件再分发风险、三平台原生维护、Node 版本约束 | **不推荐** |
| C. 只做外部 exe，SurfCore 不监管进程（用户全手动） | 最大解耦、最易先行 | 体验割裂、掉线/崩溃无法在 SurfCore 界面解释；适合作为 A 的 fallback 模式 | 作为 A 的简化降级，不是终态 |
| D. 换 NapCat 存档 fork / go-cqhttp | 可能已有扩展动作 | 来源与许可未过、无官方发布或 AGPL 重义务；需重做同等尽调且无证据优于 A | **不选** |

### 5.2 推荐架构（作为 SurfCore 的 backend）

- 新增 `backend = "llb"` 的外部引擎实现（与现有 SnowLuma 后端并列，统一到 SurfCore 的 QQ 后端契约）。因子进程监管、登录凭据、桥接都留在 SurfCore 外层，LLB 只当**被管外部程序**。
- 启动：读取 SurfCore 配置的 `llb.installDir`（官方 CLI 解压处）、`llb.dataDir`（SurfCore 数据目录下专用，如 `%LOCALAPPDATA%` 或仓库外 state；**绝不**放仓库、不放 `%TEMP%` 作为长久目录）、`llb.webuiPort`、`llb.onebot.wsUrl/token`。以环境变量 `LLBOT_DATA_DIR/TEMP_DIR/LOG_DIR` 强制隔离，再启动官方 CLI。若走官方 CLI 的自动更新/下载行为，首启可能联网；试点阶段应断网或锁定版本，查清完整运行时来源后再决定是否允许。**不要用我们探测的直接 `node app/bin/llbot/llbot.js` 作为产品路径**——那是内部入口，官方 CLI exe/Desktop 是支持的启动面（其行为待验证）。
- 登录：SurfCore **不代替**用户输密码、不存 QQ 密码、不自动过验证码。LLB 插件没 Token 时 SurfCore 显示「需要 Auth Token」步骤 → 打开/告知 auth.luckylillia.com 获取 → 引导用户在 LLB 自己的 WebUI 录入（或用户自行把 token 写到 LLB 数据目录）。之后 QR/快速登录也在 LLB WebUI 完成；SurfCore 只轮询 OneBot `get_login_info`/`get_status` 获知上线。Token 属于密钥：LLB 明文存放、SurfCore 不回显、不写日志，配置文件不要打印。
- 发现：探测安装目录存在、可执行；读取 LLB 日志/端口或自行读 `manager.json`/`plugins.json`（只读）确认版本与实际插件版本。版本不满足（如 nt-protocol 需 ^1.1.2、node≥22.15）明确报错与升级指引。不执行来历不明的二进制；首次运行前展示路径与版本。
- 通道：优先 **正向 WS 根路径 `/`（默认 127.0.0.1:3001，配置自定义端口，token 用 Authorization: Bearer 或 access_token）**：单连接收发事件与动作，`echo` 关联请求。HTTP `get_*` 可作诊断 fallback；`/api`、`/event` 若需隔离可分别连接。反向 WS 可作为备选（SurfCore 起服务端），但本次只做正向 WS 的 PoC。事件流 SSE 暂不首选。
- 健壮性：WS 断线指数退避重连；收到 close 1008/HTTP 403 → 报 `onebot_auth_rejected` 不无限重试；请求超时并保留 echo 归属；动作幂等分类（查询可重试，发消息/上传等**不可**自动重发），失败必须结构化 `code/error/hint` 并在 UI 可见（符合仓内 AGENTS §1.7）。
- 动作层：把 OneBot 请求（action+params）封装为 SurfCore 引擎接口，再经统一 QQ 后端契约向工具/插件暴露；建 action 能力表（verified / static-only / absent）。初次只开放经登录态验收的动作，其余标 experimental 或拒绝。SnowLuma 与 LLB 同名动作返回差异做归一化，不把 LLB 扩展名假装成 SnowLuma 专有 API。
- 事件层：OneBot 事件带 `self_id` 等归一化为 SurfCore 事件；切换后端/重新登录时校验 self_id，清空旧连接 in-flight 与回执绑定，**不能超时后自动换后端重发**。
- 进程监管：子进程 stdout/stderr 捕获到轮转日志并脱敏；健康检查（进程存活 + WS 可用 + `get_login_info`）；非正常退出通知 UI 并提供重试；记录退出码（75 是 LLB 主动重启不是崩溃）；同一 dataDir 单实例锁；SurfCore 退出时回收自己拉起的子进程（Windows Job Object 或显式 stop，需实测）；防重复拉起。用户选择外部实例时只连接不监管。
- UI 状态机：`notInstalled` → `installing?`（若未来提供官方安装引导）→ `installed` → `authTokenRequired` → `waitingForLogin`（QR/确认，由 LLB 面板负责）→ `connecting` → `online`；旁路 `degraded`（插件缺失/版本不符）、`crashed`（带退出码与重试）、`stopped`。每态有可行动英文/中文明确提示，不静默吞。

### 5.3 许可证义务细化（非法律意见，落地前请负责人/法务确认）

- **LLB 本体/内建插件**：GPL-2.0。仅内部使用不分发，无源码提供义务；一旦向他人分发（含打包进安装器、随产品下载、提供修改版），须随二进制提供或书面承诺提供完整对应源码（含修改）并保留许可声明，衍生作品整体按 GPL-2.0 授权。GPL-2.0 与 GPL-3 不兼容细节亦需注意（SurfCore 现为 MIT，若并入 GPL-2.0 代码的组合作品不能继续 MIT-only）。
- **外部进程 + 本机 OneBot 协议**通常被论为独立程序聚合，不是链接/衍生；但法律定性不是我们单方能保证的，需法务确认，且我们的 docs/工具脚本若从 LLB 源码复制片段就跨线。**不复制其代码。**
- **插件（nt-protocol/onebot11）**：元数据声明 GPL-2.0 却找不到公开源码、native 经 VMProtect。我们既不能合规地再分发（无法提供 Corresponding Source），也不应替上游补足。**SurfCore 发行包与仓库一律不放其二进制/解包字节**；安装由用户从官方渠道完成。是否向上游发起源码询问是负责人决策（可作为 P0 门禁动作，但记录：截至 2026-12-20 未找到）。
- **不规避技术保护**：不尝试脱壳 VMProtect、不绕过 Auth Token 校验、不二次分发修改版 native。
- **Token/服务条款**是另一层：即便软件 GPL 免费，签名服务可能是收费/受限的第三方服务，其条款独立。文档全文没有收费/隐私描述，不能推定免费或可商用。当前无法验证 → P0。
- 若最终必须 100% 开源可审计、无远程 Token：LLB 不满足；备选只能重新评估 NapCat 谱系（来源可疑）或投入自研/其他路线；本次不建议为了「开源」名义选更差存档。

### 5.4 Windows 兼容与维护风险

- Windows 有官方 win-x64 CLI/Desktop 与原生插件，但本次仅在全局 Node v24.21.0 下验证「起得来 + 市场装得上」；未验官方 CLI exe、Desktop、Win10/11 版本矩阵、无 Node 环境用户。官方 CLI 自带 exe 可能内置/下载 runtime，未确认。
- 维护节奏快：9.0.6→9.0.13 共 8 个补丁版本在 11 天内；插件公开 npm 与市场版本脱节（1.0.4 vs 1.2.0），依赖范围宽；闭源插件无法由我们重编修补，上游停更/改协议/删仓风险类似 NapCat。**Pin 版本、记录 tarball/二进制哈希、保留旧版回滚、不默认自动更新**；每次升级前重跑验收矩阵。
- Token 服务端是单点：不可用/改价/改条款/撤销时 QQ 登录直接失败；需在 UI 明确显示 `auth_invalid/forbidden/service_unavailable` 与上游公告链接，而非当普通网络错误重试。
- 供应链：给 `os.tmpdir()/lucky-lillia-node` 写共享原生文件要审计；LLB 状态落主机名与随机 secret；配置 token 明文；所有日志/错误上报必须脱敏。
- 若 GPL/闭源问题不过：回退到现有 SnowLuma（可选、不打包），或重新做其他候选 P0。

---

## 6. 可执行落地 WBS

> 前置原则：不修改生产代码/配置/插件/desktop、不提交 git，除非负责人另行立项。以下为立项后的工作包与验收标准。

| 阶段 | 工作 | 交付 / 验收标准（必须先满足才能进下一阶段） |
|---|---|---|
| **P0 门禁（1–2 天，不做完不写生产代码）** | ① 负责人/法务确认 GPL-2.0 边界与上游插件无源码风险；可选发 GitHub issue 问插件源码。② 用户本人打开 auth.luckylillia.com 阅读并记录收费/条款/隐私（截图+日期）。③ 明确试点账号（建议小号）、风险接受与回滚。④ 锁定 LLB v9.0.13、nt-protocol 1.2.0、onebot11 1.3.0 的官方来源与 SHA-256。 | 书面门禁记录（文档追加到本评审或决策记录）；四项任一未过结论保持「不默认」。若用户拒绝 Token 条款 → 止损，回退 SnowLuma optional，不投入后端开发。 |
| **P1 外部后端驱动骨架（3–5 天）** | 新增 SurfCore backend `llb`：配置 schema（installDir、dataDir、webui/onebot 端口、token 引用）、发现、启动/停止、日志、状态机；所有 env 隔离。单测不改真实用户目录（用临时沙箱） | 无安装→`notInstalled` 带安装指引；空数据目录启动→能读取日志/进程 alive；无 Token→`authTokenRequired` 且不崩溃、不报成普通崩溃；同一数据目录不重复拉起；停止后进程/端口回收；失败路径测试断言 `code/error/hint` 非空并 UI 可见。 |
| **P2 登录态 PoC（0.5–1 天，需用户在场）** | 用户本人在 LLB WebUI 录入 Token、扫码或用小号；SurfCore 只连 WS 调 `get_login_info/get_status/get_version_info` | 不碰密码/不自动过验证码；收到 `self_id`；错误 Token 的 401/403 表现与 UI 文案被记录；**在此之前不把任何动作标 verified**。 |
| **P3 OneBot 11 客户端 + 事件归一化（3–5 天）** | WS 根 `/` 连接与认证、echo 关联、超时、重连退避、1008/403 分类；事件映射到 SurfCore 事件；媒体字段/消息段样本存档（脱敏） | 断线自动重连不重复发消息；echo 乱序/缺失有测试；事件字段与 SnowLuma 适配输出对照表；不能映射字段显式降级；日志无 token。 |
| **P4 动作能力矩阵（分批，约 5–10 天视范围）** | 先冻结 SurfCore 核心 24+高频群聊/媒体动作，再逐项对 LLB 121 handler 标 verified/static/absent；实现适配与缺省错误；工具层读能力表决定启用 | 每项有登录态请求/响应/retcode 样本；不支持的 QZone/ark 等返回固定 `engine_action_unsupported` 并带 hint；无「文档有就当能跑」；写发消息类不做盲目重试；回归测试覆盖成功与失败。 |
| **P5 进程监管与 UI/安全加固（2–3 天）** | 崩溃重启策略与 LLB 退出码 75 区分；脱敏；密钥不进仓库/日志；配置样例；Windows 启停、长稳、升级与回滚演练 | UI 五态+错误都可操作；杀子进程后状态可见并可重试；token 不出现在输出/日志；重启矩阵写清需要重启哪个进程。 |
| **P6 打包与发布评审（1 天）** | 确认发行物**不含**任何 LLB/插件字节；README 安装指引为用户自行从 GitHub 官方下载；NOTICE/第三方依赖说明；许可证复核；隐私说明 Token 由第三方处理 | 发布包扫描无 GPL/VMProtect 产物；用户从零安装 docs 步骤可复现；回滚路径验证（切回 SnowLuma/停用 QQ 后其他功能正常）。 |

**工作量粗估**：P0 之后到 P3 核心可用约 8–15 人日（不含真实账号长尾兼容测试与 QZone 另行投入）。实际风险主要在 P0 的门槛与 P2 的登录兼容，不在代码量。

### 6.1 「去 SnowLuma 前置」后的默认配置策略（建议）

1. **原则**：SnowLuma 从「安装/运行前置」降为 `backend: "snowluma-legacy"` 的可选外接；不再探测通过就当默认，也不在 LLB 没装好时静默回退到它。SurfCore 的非 QQ 功能在未配 QQ 后端时照常可用。
2. **默认值**：新用户初始 `qq.backend` 未选 → UI 引导「接入 QQ（推荐 LLB）」；说明需另装 LLB v9.0.13+ 并获取 Auth Token；不预置任何凭据、不自动下载 LLB、不把 LLB 写入依赖清单。已有 SnowLuma 用户配置保持并标 legacy；若升级迁移，只提示可切换，不自动切。
3. **可选后端**：`llb`（推荐试点的外部 OneBot 11 引擎，由 SurfCore 管理进程或连接外部实例）；`snowluma-legacy`（现有，EULA §5.4 下仅用户自带、只探测不部署不打包）；`external-onebot11`（用户自己的其它 OneBot 实现，能力表最小仅标准 API，未审计不背书）。每个后端有独立配置段与 capability，不共混 action。
4. **显式与安全切换**：切换后端需用户确认；停止旧 WS、丢弃 in-flight、校验 `self_id`；切换后确认旧事件不再进入；禁止超时自动切换发送。各后端密钥独立存放，不互相复制 Token。
5. **失败可见**：没有后端 → 非 QQ 功能正常 + QQ 状态「未接入」；LLB 未装 → 安装指引；缺 Token → 获取指引与「我已录入」重检；Token 失效 → 明确提示重新生成；进程崩溃 → 退出码+重试；不具备的动作 → 能力提示。全部遵守仓内错误报告规范。

---

## 7. 未验证项与残余风险（如实清单）

- **Auth Token**：申请条件、是否收费、限额/有效期、服务条款、隐私政策、商业使用、数据留存、可用性。只确认「文档与日志都要求它、页面标题与两个域名」。**不要对外说它免费或安全。**
- **真实登录与风控**：未登录任何 QQ；无法确认 2026-12 当前 QQ 客户端协议下 direct/native 能否登录、封号/风控概率、验证码流程。
- **动作级行为**：OneBot HTTP 在无登录探测中未监听；121 个 handler 的入参/出参/retcode/兼容字段/消息段/事件格式均未实测；`_async`、`_rate_limited` 的实际语义未验证。
- **QZone 缺失依据**是 onebot11@1.3.0 编译包静态枚举与 chunk 全文检索；可能存在未注册 handler/走 `send_pb` 或其它插件提供的能力，未见证据，不宣称绝对不可能。相册仅确认动作名，效果未验。
- **ark/小程序、流式、quick operation、HMAC 上报、反向 WS、SSE、CQ 码模式**：仅文档描述，未运行验证。
- **官方 CLI exe/Desktop/Android/Docker 行为、自动更新与 runtime 下载来源、升级回退**未运行；我们的探测直接用了 Node 跑 `bin/llbot/llbot.js`。市场实际 registry 地址/签名历程未查明，只观察到市场装到 1.2.0 而公开 npmjs latest 1.0.4。
- **插件源码**：三个 GitHub 仓库路径 404、主仓无源码；不排除上游另有未公开/私有仓库满足 GPL，但截至 2026-12-20 公开渠道不可得。
- **其它候选**：LLOneBot 仅确认重定向合并；NapCat 存档/fork、Lagrange、go-cqhttp 均未下载运行或代码审计，其功能与安全性未验证；GitHub 搜索非穷尽。
- **法务**：本文不是法律意见；GPL 边界与第三方条款须负责人/法务确认。

---

## 8. 证据索引

**官方与仓库（2026-12-20）**
- LLB 主仓 <https://github.com/LuckyLilliaDev/LuckyLilliaBot>（API `repos`、`releases?per_page=8`、`git/trees/main?recursive=1`）；许可原文 `https://raw.githubusercontent.com/LuckyLilliaDev/LuckyLilliaBot/main/LICENSE`（GPL v2 18,092 B）；`src/ntqq/source.json` 原文如 §2.4。
- LLB v9.0.13：<https://github.com/LuckyLilliaDev/LuckyLilliaBot/releases/tag/v9.0.13>；文档 <https://luckylillia.com/llms-full.txt>；接口目录 <https://api.luckylillia.com/doc-7202281>、<https://api.luckylillia.com/api-149035376>。
- 插件 npm 元数据：`https://registry.npmjs.org/@luckylillia-dev%2fplugin-onebot11`、`…/@luckylillia-dev%2fplugin-nt-protocol`；市场安装版本证据见 §3。
- NapCat <https://github.com/NapNeko/NapCatQQ>、`NapNeko/NapCatQQ/forks?sort=newest&per_page=100`、`search/repositories?q=NapCatQQ+in:name`；Lagrange <https://github.com/LagrangeDev/Lagrange.Core>（OneBot 仓库查询 404）；go-cqhttp <https://github.com/Mrs4s/go-cqhttp>；Chronocat <https://github.com/chrononeko/chronocat>；`LLOneBot/LLOneBot` → `LuckyLilliaDev/LuckyLilliaBot`。
- 项目内：[对等矩阵](oss-qq-engine-parity-matrix.md)、[SnowLuma 功能对等梳理](snowluma-feature-parity.md)、[QQ 后端契约](qq-backend-contract.md)、[自部署 QQ 协议路线](../plans/self-hosted-qq-protocol.md)。

**本地可复核证据（仓库外）**
- `%TEMP%\oss-engine-ref\cache\`：GitHub API 返回（repo-*.json、rel-llb.json、forks-napcat.json、search-napcat.json）、npm 元数据、`llms-full.txt`、`llb-LICENSE`、`llb-README.md` 等。
- `%TEMP%\oss-engine-ref\LuckyLilliaBot\`：v9.0.13 官方资产下载/解包、公开 npm 包 `npm\onebot11\package\`、`npm\ntp\package\`；`llb-ob11-actions.txt`（123 枚举）、`llb-ob11-implemented.txt`（121 handler）。
- `%TEMP%\oss-engine-ref\sandbox\llb1\`：三次无登录探测的 `probe*-out.txt`/`probe*-err.txt`、`logs\llbot-*.log`、隔离数据目录；随机测试 token `probe-local-token` 仅存在沙箱，无真实凭据。
- SurfCore 仓库：本报告新增为未跟踪文档；未改生产代码/配置/插件/desktop，未 commit；探测进程 PID 均已停止并确认退出。
