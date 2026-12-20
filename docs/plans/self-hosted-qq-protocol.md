# 自研 QQ 协议 / 桥接后端：技术路线评估与分阶段蓝图

> 日期：2026-12-20（Asia/Hong_Kong）　范围：`_dev/surfcore`　性质：只读架构研究，未启动 QQ/SnowLuma、未登录、未发送消息、未改生产代码。本文是本次唯一新增文件。
> 证据边界：本机 `D:\SnowLuma\index.mjs` 的模块边界与少量接口注释、`EULA.md` 原文、SurfCore 源码；候选后端只查了 GitHub API / 项目文档，没有下载运行或实测登录。外部状态会变，实施前须按 §6 复核。许可证部分是工程判断，不替代针对发布地的法律意见。

## 0. 结论先行

1. **推荐 C：自有运行时/控制面 + 可插拔的协议引擎。** 这里的“自研”是自研 SurfCore 的 QQ 运行时入口、账号/会话/权限/事件/动作/状态/错误/管理面，不是第一天就从零重写 NTQQ 协议栈。仓库已有相当一段底座（`QqRuntimeCore`、`BackendAdapter`、`ExternalOneBotBackend`、`MockOneBotBackend`、本地 OneBot HTTP/WS 服务、`createQQEngine` 工厂门面），当前真正缺的是**把旧直连迁干净、默认路线切换、能力说真话、可交付的新引擎和登录/账号生命周期**。
2. **若“自己写一个”被定义为不依赖任何外部 QQ 协议实现，则 C 不满足，只有 A 或经 SnowLuma 权利人授权的改造满足。** 必须把这个交付口径先写清：A 是数年量级、持续跟 QQ 版本赛跑的高风险项目；B/C 能在周级到月级做出“自有、可替换、体验统一”的 QQ 后端，但底层登录/收发包仍来自另一个引擎。不要用“独立运行时”暗示“已独立实现 QQ 协议”。
3. **近端相对值得做适配验证的 B 候选是 LuckyLilliaBot（原 LLOneBot 线），但它不是“装上就能用”的已证实答案。** 2026-12-20 元数据：主仓未归档、GPL-2.0、v9.0.13；npm 上 `@luckylillia-dev/plugin-onebot11@1.3.0` 与 `plugin-nt-protocol@1.0.4` 均为 GPL-2.0。官方文档称个人 QQ 默认 `direct` 是纯协议，`native` 才桥接官方 QQ；两种模式都需 QQ 账号及在 `auth.luckylillia.com` 获取的第三方签名 Auth Token。该 Token 的费用、条款、可用性与真实 QQ 兼容性均未实测。**NapCatQQ 主仓** README 只剩“Ending”、只有 `main` 且无 Release/Tag，不能作为新底座；**Lagrange.Core v2 不再支持 OneBot 11**，当前 `master` 无 LICENSE；旧 LLOneBot 个人 fork 不是可维护的官方版本。
4. **短时间不能承诺的事**：完整复刻 SnowLuma 全部私有扩展（尤其 QZone、自定义表情、富卡片、语音转写、小程序卡片）、无需 QA 账号或第三方签名服务的稳定登录、跨平台稳定可用、多账号并发免登录，以及“更新永不断”。LuckyLilliaBot 的 `direct` 模式按文档不依赖本地 QQ 桌面，但签名服务 Auth Token、QQ 版本适配与全部平台兼容仍需实测；不能把文档承诺当成交付保证。OneBot 11 核心文本消息可以先对等；长尾能力只能逐项有则支持、无则显式降级，不能假装全量兼容。
5. **架构红线**：所有业务、工具、控制台、定时任务、语音/表情、MCP 都只走一个 `createQQEngine` 门面（目标，现状仍有旧直连）；能力以引擎声明 + 实测探测为准，不能默认宣称支持；未知/未支持必须返回结构化失败和下一步；不把发送超时当“没发出去”自动重试；不打包 SnowLuma 的专有组件或未经许可复制其源码；许可条件以完整 LICENSE / 书面授权为准，不做未授权逆向或激活规避。

### 0.1 三个容易混淆的目标

| 目标 | 需要的交付 | 现实周期（粗略量级） |
|---|---|---|
| 自有“QQ 桥接后端”产品：一个入口、一个 OneBot，对下可换引擎 | C：运行时壳 + 适配器 + 一个可部署引擎 | 壳的硬化周级；接引擎月级；不含协议研发 |
| 自有协议实现，但复用公开协议契约与开源引擎 | B + 把引擎作为独立进程接入 C | 周月级；依赖上游维护、许可、登录条件 |
| 自有 NTQQ 协议/注入客户端，从零写 native/TS | A | 成熟对等至少人年级；长期维护无终点 |

## 1. SnowLuma 如何连接 QQ

以下只做架构概括，不复制专有源码；native 二进制没有逆向。

```text
QQ.exe (NTQQ，用户已登录的桌面会话，可多开)
  └─ SnowLuma 注入的 native hook（DLL / so / dylib）
        ↕ 本地命名管道 / Unix socket（mojo.<pid>.*）
SnowLuma Node 进程 (index.mjs，约 12.2 MB / 36 万行，打包可见源码)
  ├─ bridge：进程枚举、注入/卸载、HookSession、登录检测、管道包收发
  ├─ protocol：OIDB、protobuf、msg-push 解码、Highway 媒体、身份服务
  ├─ protocol/web：QZone 等 Web 接口模块
  ├─ onebot：动作路由、事件转换、消息/媒体存储、HTTP/WS、历史同步
  ├─ webui：独立管理面、认证、配置、日志/更新等
  └─ native 组件：注入/系统调用、WebSocket、SQLite、FFmpeg 等
OneBot HTTP/WS（每账号端口与 token 可不同）
  ├─ SurfCore createQQEngine 门面（现 legacy 分支直连 HTTP；WS 事件旁路）
  ├─ MCP 工具 / 桥接 / 控制台 / 扩展
  └─ 其它 OneBot 客户端
```

**职责判断（从可见 JS 调用边界得出，不是对 native 的反编译结论）：**

- **接入与运行宿主**：`bridge/src/injector.ts` 类逻辑用 `snowluma-<platform>-<arch>.node` 的原生导出枚举主进程、加载/卸载注入模块；注入物是平台对应的 `snowluma-*` 动态库。`hook-session.ts` 为每个 QQ 进程管理注入、管道、登录态、断连和接收健康。Windows 用 `\\.\pipe\mojo.<pid>.*`；其它平台用 runtime 目录下的 socket。管道协议有魔数、命令/大小上限、请求应答超时等。
- **可见 JS 与 native 的分工（未核验 native 内部）**：可见 bundle 中有大量 `protocol/src`、`oidb-services`、`msg-push`、`highway`、`onebot` 模块；`bridge-oidb.ts` 负责 OIDB 信封，`HookPacketClient` 把 serviceCmd 和 body 经管道发给注入侧并等回包。这支持“原生 hook 提供与 NTQQ 进出的边界，JS 实现协议语义和 OneBot 编排”的混合架构判断。**本次查看的可见 bundle 中未发现独立的扫码登录/通用协议服务端实现；不能据此断言 native 内部不存在类似能力。** 仅拿一小段 JS 不足以独立运行；JS 可见也不等于可以复制、修改或再分发。
- **登录**：桥接层从 QQ 进程/账号数据库识别真实 UIN（代码含 QQ 账号 DB、SQLCipher、数据库持有者检测等模块名），以会话/收包健康判断是否可用；可见路径依托已有 NTQQ 桌面会话，扫码、设备验证等登录流程由 QQ 客户端完成的迹象较强，但 native 内部未逆向核验。**不能把 SnowLuma 直接描述成已证实的独立扫码纯协议服务端。**
- **多账号**：每个 QQ PID 一个 hook session；OneBot 配置按账号隔离，每账号独立端口与 HTTP/WS token。现有 `src/qq-runtime/transport.js` 按 `config/onebot_<uin>.json` 发现，两 token 分开；发现逻辑会读本地文件并探活。不能硬编码端口或把两个 token 当一个。
- **事件**：QQ 推送包经 `msg-push` 解码为好友/群/临时消息、群管、入群申请、成员变化等，再经 onebot event pipeline 转标准事件；额外的 `bot_status`、`notice` 拍一拍、`status.good` 属于 SnowLuma 对 OneBot 的扩展语义。`HookSession` 还看 `SsoHeartBeat`、收包静默阈值判断接收是否过期——**进程在、HTTP 能通、账号在线、能收包是四件事**。
- **发送与媒体**：发送是动作层组装 message segments → protocol/element 构造 → 经 hook 发 OIDB 等请求；图片、语音（PTT）、视频经 Highway 上传，附带 FFmpeg 原生扩展。不要根据“有 HTTP 接口”就认为用普通 QQ 网页协议即可替代。
- **扩展**：`protocol/src/web/qzone*.ts`、onebot 的 qzone actions、`bridge/apis/qzone.ts` 表明 QZone 另走 QQ Web 接口并经桥接暴露；表情、收藏、群文件/相册、小程序卡片等也有专门 API。这些不在 OneBot 11 标准核心中，换引擎最容易在这里“割裂”。

**对自研的含义**：SnowLuma 的真正资产是“持续维护的注入边界 + 大量协议语义/版本适配 + 扩展动作”，不是一层 OneBot HTTP。EULA 明确把专有组件排除在源码许可之外并设使用限制；协议 JS 的具体修改/再分发条件在尚未取得的 LICENSE 中。无论条款细节如何，从零重做的主要工程成本都落在注入边界、协议版本适配与扩展动作。

## 2. 备选路线与许可边界

### 2.1 比较

| 维度 | A 纯自研 NTQQ 注入/协议 | B 接现成协议引擎 | C 自有运行时 + 可插拔引擎 |
|---|---|---|---|
| 谁写协议/登录 | 我们，从设备指纹、登录签名、会话到 OIDB/媒体 | 上游开源实现 | 上游引擎；我们写运行时与适配 |
| 主要成本 | 协议逆向/实现、NTQQ 更新适配、签名与反调试对抗、媒体、扩展、长期维护 | 许可/版本约束、部署复杂、能力不一致、上游停更 | 适配与契约治理；无法凭壳获得缺失能力 |
| 账号/风控 | 全由我方承担，无法保证安全 | 同样由上游和用户承担；不能承诺免风控 | 同 B；不因多一层壳而降低 |
| 交付速度 | 慢；基础可用不等于功能对等 | 最快拿到底层能力 | 先把体验统一，再接引擎，周月级可见成果 |
| 与“自己写一个”的契合 | 最高；但很可能永远追不齐 | 最低，只是换依赖 | 中：后端是自有产品，协议不是 |
| 失败模式 | 版本更新导致核心不可用、账号风险、人力黑洞 | 上游停更/许可证阻塞/登录受限 | 壳做好了但没人做引擎；必须如实标注能力 |

**平台/部署条件核实结果（2026-12-20）：**

- **LuckyLilliaBot（`LuckyLilliaDev/LuckyLilliaBot`，原 LLOneBot/LLBot 线）**：GitHub 返回 GPL-2.0、未归档、最近推送 2026-12-19、最新 release v9.0.13（2026-12-09）；npm 查询 `@luckylillia-dev/plugin-onebot11@1.3.0` 与 `@luckylillia-dev/plugin-nt-protocol@1.0.4` 均为 GPL-2.0，对应仓库现重定向至 `linyuchen/…`。官方快速安装资料把 OneBot 11 列为插件；其 `llms-full.txt` 说明个人 QQ 默认 `direct` 是纯协议、`native` 模式才桥接官方 QQ，首次无登录记录转扫码；**两种模式都需 QQ 账号与在 `auth.luckylillia.com` 获取的签名服务 Auth Token**，Token 费用/条款/可用性未知。官方发行说明列出 win/linux/macos/android 资产，文档称 `direct` 支持扫码且无需本地 QQ 桌面——这些都是**公开资料，尚未实测**。**待验证**：本机/目标 QQ 版本、`direct` 能否稳定扫码登录并收发媒体、OneBot 插件与主程序版本配对、其余插件许可、各平台实际可用性、动作表覆盖；旧资料中“必须 LiteLoaderQQNT + NTQQ”的说法可能只适用于 `native`/旧版，不能当作默认结论。主仓 GPL-2.0 不自动覆盖全部外围插件，须逐一列许可证。
- **NapCatQQ（`NapNeko/NapCatQQ`）**：GitHub `archived=false` 不能当可用信号；`pushed_at` 停在 2026-11-12，README 仅 `## Ending` + “到这里告一段落。”，只有 `main` 分支、Releases=0、Tags=0，提交有 `"Keep README only"` / `"docs: ending"`。这些一手状态已足以认定主仓终止，无需靠社区存档证明。镜像/存档站（如检索到的个人仓库）不是官方发布，其许可与安全不能据仓库名确认，不选为新底座。
- **Lagrange.Core（`LagrangeDev/Lagrange.Core`）**：纯 C# 的 NTQQ 协议实现；当前 `master` 目录无 LICENSE，旧 v1 分支为 GPL-3.0，当前许可状态按“未获明确许可”处理。官方 Lagrange.Doc v2 明确 V2 不支持 OneBot 11、V1 的 OneBot 11 实现也不再维护；V2 走 Milky 等新协议。不依赖本地 QQ 桌面注入不等于无需登录凭据/签名服务，细节未实测。不能直接当 OneBot 11 后端。
- **Lagrange.OneBot、OpenShamrock**：本次 GitHub API 查询 404（可能删除/改名），不据旧记忆列为可选。**Chronocat 要单列**：`chrononeko/chronocat` 当前存在、未归档、AGPL-3.0、最后推送 2025-06-25，自述是模块化 Satori 框架；长期未更新且不是 OneBot 11 后端，不作为本需求底座。
- **go-cqhttp 类旧协议实现**：即使仓库仍有提交，也不能据此认定能登录当前 QQ；不作为新项目底座。任何 B 选项上线前都要用专用测试账号完成真实登录、收发、媒体、群管自测，不能只凭 README。

> 许可结论按当前版本和发布方式逐项确认；GPL 是著作权义务而非“不能用”。若只让用户自行安装另一个独立程序并用官方 OneBot 通信，和把其代码/二进制并进 SurfCore 安装包是不同情形，均应在发布前做具体合规评估。

### 2.2 SnowLuma：读取、修改、fork 的边界

依据本机 `D:\SnowLuma\EULA.md` v1.1（生效 2026-07-21）及公开 EULA 链接；本地只有 EULA、无 LICENSE，package 写 `SEE LICENSE IN LICENSE`。EULA §2.1 称源码与资源（不含 §5 专有组件及第三方）按随附的 “SnowLuma Source-Available Non-Commercial License” 授权；§2.2 转述该 LICENSE 包含的权利（查看、学习、个人或其他非商业使用、非商业自托管、在规定条件下修改或再分发），并写明商业使用、公开发布修改版或衍生版须事先取得书面授权，权利以 LICENSE 为准。**本次未取得完整 LICENSE，因此下表只反映 EULA 的转述；在取得并核实 LICENSE 前，对复制/再分发按“未获许可、不得做”处理。** EULA 不是 LICENSE 本身，不代替完整条款；以下按原文限制解释，不扩大许可。

| 行为 | 许可判断 |
|---|---|
| 本地查看、学习可见 JS | §2.2 转述 LICENSE 列有查看、学习等权利；具体范围与条件待核对 LICENSE。仅个人学习不等于获得复制到别项目的许可 |
| 把模块/协议表/注释复制进 SurfCore 或发布 | EULA 本身不授予此复制/再分发权；是否允许取决于尚未取得的 LICENSE 的明示条件。取得并核实前按不得复制处理；SurfCore 的 MIT 不覆盖第三方代码 |
| 为自己的非商业用途改一份本地副本、个人自托管 | §2.2 转述有条件的修改/非商业自托管空间；须核对 LICENSE 的具体条件，不等于开源，也仍受 §5 专有组件及禁止规避授权/激活条款约束 |
| 公开 fork、发布修改版/衍生版、商业使用 | §2.2 明文：商业使用、公开发布修改版或衍生版须事先取得著作权人书面授权；未修改副本的公开再分发取决于 LICENSE。EULA 未定义 Non-Commercial，“不收费”不自动等于非商业；关联商业产品应书面询问权利人 |
| 逆向、反编译、反汇编专有组件，或规避授权/激活机制 | §5.3 针对**专有组件**禁止；原文没有“完整性检查”字样，不应扩写。不应以“自研”为目标做 |
| 打包 SnowLuma 专有组件/native、并入安装包、Docker、自动化部署、商业使用 | §5.4 针对**专有组件**：仅可按提供形式用于非商业；未经事先书面授权不得复制、修改、单独再分发、再许可；并入第三方安装包/Docker/自动化脚本部署或商业用途须书面授权。不是对整个二进制的无限定表述；本仓库“只探测、不部署、不打包”的现状应保持 |

**工程判断（不等于法律结论）**：EULA 直接证明的是专有组件被排除在源码许可之外并受 §5 约束，协议 JS 的权利义务要看缺失的 LICENSE；不存在“读完就能自由改写”的默认许可。没有授权时，建议只依据 OneBot 等公开接口契约与公开开源实现设计；把 SnowLuma 仅用于黑盒行为对照和兼容测试是降低清洁室/衍生作品风险的工程措施，不是 EULA 或 LICENSE 已授予的当然权利，商业场景应让权利人确认。若要在自有产品里沿用 SnowLuma 的完整协议代码，正确动作是取得覆盖所需修改、衍生、再分发及使用场景的书面授权，而不是 fork 后绕 EULA。

### 2.3 推荐路线：C 为产品壳，A 只在明确授权下做研究，B 做可替换供电

1. **Phase 0：把现有 C 做成真的单入口、诚实契约（不依赖新协议）**。
2. **Phase 1：自有运行时可交付，目标至少能驱动一个用户自行安装的引擎（先做 LuckyLilliaBot `direct` + Auth Token 的适配与可行性验证，保留 SnowLuma 兼容适配），覆盖 SurfCore 实际主流程；若真实登录/动作验证被 Token、版本或能力缺口阻塞，就明确标 `experimental` 并保留阻塞证据，不把预期写成已交付。** 安装包只含 SurfCore 自己的运行时与 mock/测试夹具；真实引擎由用户安装，许可证未结论前不捆绑。
3. **Phase 2：按基线动作表补齐扩展，引擎能支持的直接映射，缺的用上游公开扩展 API 写独立适配，或用失败降级。** 对等 SnowLuma 是验收目标而非时间承诺。
4. **A 仅设探索门槛**：只有用户坚持“完全自有协议”并接受成本/风险时才立独立 spike（先自研登录+纯文本收发的最小链路，验证成功再谈投入）。不从 native 逆向 SnowLuma 开始，也不把 A 伪装成 Phase 1。

## 3. 能力优先级：以 SurfCore 真实用途为准

### 3.1 现状基线（避免重复造已有壳）

`src/qq-runtime/` 已有 11 个源文件：`adapter.js`（错误码、能力分级、`BackendAdapter`）、`core.js`（`QqRuntimeCore` / 后端状态机 / 事件与能力门禁）、`external-onebot.js`（对用户自装 OneBot 的发现、探活、HTTP 请求、WS 订阅、重连、可选拉起）、`transport.js`、`discovery.js`、`starter.js`、`mock.js`、`server.js`（自有 OneBot 客户端面：HTTP action + WS；健康/status 路由；鉴权）、`engine.js` / `engine-bot.js`（`createQQEngine` 工厂门面，没有单独名为 `QQEngine` 的类）、`index.js`。注意 `index.js` 当前没有导出 `createQQEngine`，统一入口与导出面应在 T0 定清。`src/runtime/main.js`、`src/mcp-snowluma-safe.js`、`src/mcp-social.js` 已在用 `createQQEngine`；已有离线资产 `scripts/test-qq-runtime.mjs`、`scripts/test-qq-engine.mjs`、`scripts/test-qq-engine-bot.mjs`（本次未执行），以及联网手工探针 `scripts/test-onebot-connection.mjs`（见 §4.6）。

但当前还没到“自有运行时默认可用”：

- `resolveQQBackend` 缺省仍是 `legacy-snowluma`；该分支直接 POST SnowLuma HTTP，事件旁路依赖 `@snowluma/sdk`。真实剩余直连至少包括 `src/runtime/main.js`、`src/runtime/helpers.js:12,22` 的静态 SDK/`snowluma-conn` 导入、`src/snowluma-conn.js`，以及 `src/bridge/{voice,telemetry,console}.js` 在 `qqEngine` 未注入时的旧直连 fallback（单测兼容分支）；`src/bridge/greeting.js` **不是**直连点。`console.js` 中 `text` 是消息构造辅助，`voice.js:11` 的 `text` 未使用，不能把所有 `@snowluma/sdk` 导入都当传输客户端。其余工具/转发/历史/贴纸调用点由 T0 逐一盘点，不能凭旧文档名单认定迁完；`main.js` 自建事件客户端与 `engine.js` 的 `startLegacyEvents()` 也有重复，应在 T2 收口。
- **能力虚报不只在 adapter 默认值**：`ExternalOneBotBackend` 的 `assumeCore` / `assumeCommon` 默认 true，且 `external-onebot.js`、`mock.js` 构造时还显式传了 `true`；三处都要改，否则实际行为不变。通用 OneBot 引擎各不相同，不能用一个名单代替协商。
- `core.request` 对未在动作表声明的 action 目前是硬门禁（`UNSUPPORTED_CAPABILITY`）；`adapter.supports()` 的 `passthroughUnknown` 只放行**表外**动作，表内未声明永远不通过。`engine-bot.js` 还暴露了 `can_send_image`、`can_send_record`、`delete_msg`、`set_friend_remark`，四者不在三张动作表里，默认门禁会拦下；T0/T1 必须处置（登记并实测，或停止暴露）。
- 健康状态现在只有 `starting/stopping/running/stopped` 等骨架；`external-onebot.js` 的 `health()` 只看 `connected/loggedIn/online/wsConnected`，**不检查 `lastError`**，`receiveHealthy` 是有字段但无收包时间/静默阈值计算的占位。连接、QQ 在线、收包新鲜与重连恢复尚未完整区分。现有 `mock.js` 是“mock 后端”，不等于协议级故障夹具。
- `qq.enabled` 是死配置：`config.example.json` 有，但全仓无消费者；实际选择看 `qq.backend`。`plugins/SurfCore-X/lib/client/parts/03-ui-fields.js:52-57` 已暴露现有 `qq.*` 字段，但示例配置未同步。T0 必须决定“接线还是删除”，不能让用户切开关却没效果。
- 因此 Phase 0 的验收用“实际调用链是否只走一个入口、错误是否透出、能力是否真实”衡量，而不是再加一层命名相似的 adapter。

### 3.2 按用途排序（P = Phase）

| 优先级 | 能力 | 依据 / 验收口径 | 不满足时 |
|---|---|---|---|
| P0 必做 | 安装/发现 → 启动/连接 → 登录态、在线、收包健康、明确错误 | 缺省/换账号/端口 token 漂移均可见；状态含时间戳和下一步；不以进程活着冒充可收发 | 显示降级原因与修复动作，不反复静默重连 |
| P0 必做 | 私聊/群文本收发、回复段、@段、`self_id` 回环过滤、发送失败可见 | 主聊天/桥接/语音告警的依赖；保留调用方转义、白名单、串行/外发策略 | 失败带 code/error/hint；超时标结果未知，不盲目重发 |
| P1 MVP | get_login_info/status、群/好友/群成员查询、get_msg、群系统消息、进群/加好友请求与审批、群管（禁言/踢/撤回等） | 现有核心/常用动作表；每个用到的动作必须在选中引擎上实测 | 该动作能力标 `unsupported`/`unknown`，UI 明示，不调用后抛原生异常 |
| P1 MVP | 消息段：text、reply、at、image、face、record、file；上传后的 id/uri 归一 | 贴纸发图、语音发送/回读、转发；本地文件、base64、URL 路径要防越权读取/SSRF | 明确“此引擎不支持该段/格式”，不回退为错发文本或 URL 泄露 |
| P1/P2 | 拍一拍、点赞、好友/群资料、合并转发、群文件、收藏表情 | 控制台拍一拍/转发、问候/资料；按引擎支持。部分动作已在 `ONE_BOT_CORE_ACTIONS`，但本表按 SurfCore 业务依赖排期，不把“列在表里”当已验证 | 禁用按钮或返回可行动提示；用户能知道哪个引擎缺 |
| P2 长尾 | 自定义表情管理、`fetch_ptt_text` 语音转写、`get_mini_app_ark` 小程序卡片、系统 face/实体查询 | SnowLuma 快路径里使用，但非所有引擎提供 | 降级普通图/文本或明确不支持，不伪造卡片数据 |
| P2 长尾 | QZone 查询/发说说/评论/点赞、空间公开内容等 | `qq-extra`/社交工具依赖；走 Web 接口而非 OneBot 核心，登录态/风控/上游变更独立 | 独立扩展提供者，能力逐个标注；未实现就从工具层可见地不可用 |
| P2 非功能 | 多账号隔离、管理界面登录（首选引擎公开登录能力/官方控制台交接）、可观测、备份恢复、跨平台 | 三账号目前共用 SnowLuma；自有壳要支持但不必 MVP 一次做全 | 不伪装能扫码；显示请在引擎控制台完成的步骤 |

**P1 明确不纳入的**：B 站动态/分享等 SurfCore 自有业务（与 QQ 协议无关，但在拨片后必须仍工作）；SnowLuma 私有事件全部语义；全量 QZone；任意群文件/相册；扫码后稳定的会话恢复。**全功能对等验收**只能由动作矩阵基线和逐项实测定义，不能以“大多数能用”通过。

## 4. 架构建议

### 4.1 分层与所有调用方

```text
UI / MCP 工具 / 桥接 / 定时任务 / 语音 / 表情 / 控制台
                    │ 只调用
        createQQEngine 门面（SurfCore 自有；现无 QQEngine 类）
  请求校验 · 协议策略 · 能力门禁 · 错误归一 · 事件分发 · 权限
            │  BackendAdapter SPI（自有）
   ┌─────────┼──────────────┬────────────────┐
   OneBot 驱动（HTTP动作 + WS事件）  引擎扩展驱动      mock
   │ HTTPS/WS 或反向 WS            │ 上游公开扩展 API
   LuckyLilliaBot / 其它          SnowLuma（兼容迁移）
        │ 外部进程 + QQ 客户端（登录/注入由引擎负责）
   QQ 网络
```

- **门面是唯一出站口（目标）**：业务模块不能再直接 fetch OneBot 或用 `SnowLumaWebSocketClient`/`snowluma-conn` 开传输。至少迁 `src/runtime/main.js`、`src/runtime/helpers.js`、`src/snowluma-conn.js`、`src/mcp-snowluma-safe.js`、`src/mcp-social.js` 以及经 T0 确认的转发/历史/贴纸调用；`src/bridge/{voice,telemetry,console}.js` 的旧 fallback 要么移入 driver，要么改成显式注入 `qqEngine` 供单测，最终业务层缺引擎时应返回结构化错误而不是偷连 SnowLuma。`greeting.js` 无传输，无需迁移。`@snowluma/sdk` 的纯消息 helper（如 `text`）与传输客户端分开判定；传输 SDK 只可留在旧 SnowLuma driver 内作为兼容，再由自有 WS/HTTP 替代。grep 验收要限定为传输符号/直连动作 URL，不能误把纯 helper 或日志字符串算进去。
- **保留公开 OneBot 面，但分两个面**：对下是后端连接（Engine driver），对上可选暴露给其它客户端的 OneBot v11 HTTP/WS（当前 `server.js`）；对业务与 MCP 直接用 `createQQEngine` 门面的语义化方法。不要把业务控制 API（装引擎、账号切换、token、QZone 登录）塞进 OneBot 动作，控制面另走本地管理接口与独立权限。
- **端口/地址是运行期数据**：引擎连接由发现/配置得到，不假设 3000/3001；本机正向 WS 由 SurfCore 订阅事件，反向 WS 可作备用 transport。每个账号一个 runtime session；多个账号用 accountId 隔离 state、token、事件、日志与发送队列。

### 4.2 Backend 接口契约（目标提案：新增/breaking，先做兼容层）

```text
start(options): Promise<void>                # 目标新增/整理；发现、连接、必要时启动，不登录他人账号
stop(): Promise<void>                        # 幂等；断开本层资源，是否停引擎由明确策略决定
status(): State                              # 保留快照接口；新增细分阶段/每项采集时间，不含 token
capabilities(refresh?): Promise<CapabilityReport[]>  # 目标新异步 API；旧 getter 另留兼容
request(action, params, {signal, timeoutMs}): Promise<data> # 驱动失败 throw QQEngineError；core.request 包成 Result
events.on/off/once                           # 保留现有发射器；subscribe() 若引入仅是增量
health({probe?}): Health                     # 现有 health() 只有标志位；probe 为新增，带采集时间
```

- **现状不能写成已是上述形状**：`BackendAdapter.capabilities` 现在是同步 getter，返回 `string[]`；`core.status().capabilities` 被 `server.js` 和测试消费。报告结构 `{state:'supported'|'unknown'|'unsupported', source, version, checkedAt/evidence}` 应走新 API/新版本字段，或同步改所有消费者并提供兼容层；不能悄悄改 getter 返回类型。`engine.request()` 抛 `QQEngineError` 是内部约定，只有 `core.request()` 返回 `Result`；驱动实现不能自行改成“永不抛”的分叉契约。`probeHealth()`、`subscribe()` 都不是现有方法，列为目标新增。
- 登录不必强塞进所有引擎：有公开 QR/账号 API 的才暴露 `login.*` 能力；否则由引擎自己的官方界面完成并让 runtime 感知结果。平台若只有私有方法，不假设 OneBot 标准携带它。
- 状态机是**目标扩展**：现有 `core._stateName()` 主要只有 `starting/stopping/running/stopped`；新增 `notInstalled`、`transportConnected`、`authenticated/online`、`healthy/degraded`，并分别保留最近心跳、最近收包、最近动作成功、`updatedAt` 等采集时间。`authFailed`、`unsupported` 可作需处理的阻塞态；`rateLimited`、`kicked` 是**可恢复状态**，必须带等待/重试/重新登录提示，不能当地毯下的终态。WebSocket `connected`、HTTP 能否动作、QQ `online`、收包健康分开。
- `Result` 成功/失败一致；保留底层 `retcode`/原始 wording 供诊断但不要透传堆栈/密钥。现有错误码族可继续用，新增需稳定机器码并可翻译。

### 4.3 能力、动作与事件适配（防割裂的关键）

1. **动作矩阵是唯一事实源，不是“三张表已完整”**：从现有 `ONE_BOT_CORE_ACTIONS`、`ONE_BOT_COMMON_ACTIONS`、`SNOWLUMA_EXTENSION_ACTIONS`、`engine-bot.js` 实际暴露动作及真实调用点生成矩阵（动作、调用方、等价语义、最低版本、声明来源、是否已实测、无能力时 UI 行为）。先补上 `can_send_image`、`can_send_record`、`delete_msg`、`set_friend_remark` 四笔账；`send_like`、`get_forward_msg` 已在核心表内，所以 §3.2 把它们列 P1/P2 是业务优先级，不是“表里没有”。不要用“只要是 OneBot 就全支持”。
2. **不要默认 assumeCore/assumeCommon**：新引擎默认 unknown/unsupported；用无副作用的 `get_login_info/get_status/get_version_info`、用户配置声明、上游 capability 文档初始化。只对**只读且安全**的动作做启动/巡检探测；发消息、戳一戳、群管、点赞、QZone 写入永不自动探测。
3. **未知动作的“试一次”是门禁改造，不是现状能力**：现有 `core.request` 对表内未声明 action 硬拦。目标仅对用户显式触发、调用方明确允许探测的动作开放 `probe/allowUnknown` 路径；对于无副作用或用户已确认执行意图的动作，结果明确成功才记为 supported，明确“不支持/404”才记 unsupported，**超时/断线/回包未知只能记 unknown 且不缓存为支持**。缓存记录引擎版本/适配器版本/连接实例，重启或版本变化失效；并发探测合并成一次；发消息超时不能靠重试探测造成双发。
4. **扩展优先走引擎公开的扩展接口，不抄 SnowLuma 内部协议**。驱动内维护别名/参数映射（如群戳参数格式、结果 data 形状、retcode 语义）；统一输出 SurfCore 内部 DTO；对现有调用方保留兼容包装。
5. **能力失败必须可见**：动作执行前已知 unsupported → `QQ_RUNTIME_UNSUPPORTED_CAPABILITY` + 用户下一步（换引擎/升级插件/不用此功能）；运行期上游拒绝 → 区分鉴权、未登录、风控/限流、上游不支持、超时。界面需要有 badge（核心/扩展/仅某引擎）与降级说明（当前 `console.js` 与插件客户端设置字段是落点）；不能仅日志。
6. **事件归一**：保留原始 JSON 到受限诊断存储（脱敏），另产统一事件 `message.private/group`、`notice`、`request`、`meta.heartbeat/status`。去重键优先上游 `message_id`/事件唯一 id，未知时用内容哈希并用短时窗；保留与会话/群/发送者关联所需字段。每个群/私聊有序，跨会话不假设全局顺序。
7. **回包归属**：WS action echo 关联请求；事件 `post_type` 与 OneBot status 不能混用。心跳过期、上游重连后补拉历史要标 gap，不能让上层把漏消息当“没发生”。

### 4.4 配置、凭据与信任边界

- **先修现存泄漏点，不是假设问题**：`external-onebot.js` 当前把 WS token 放进 `access_token` 查询参数，`server.js` 也接受 query token；`src/runtime/main.js` 的 legacy 连接会 `syncTokenToFile()` 把 HTTP token 写回 `config.json`，并回写 `wsUrl`/`httpUrl`，还把 WS/HTTP token 前 4 位写进日志；`engine.js` 的 redact 只覆盖 engine 自己的日志。T3/T5 必须清除这些写回与片段日志，同时保留对旧配置的兼容读取并以脱敏方式迁移。查询串 token 在兼容期只能作为弃用输入，不能出现在访问日志/错误/诊断包。
- 用户配置只存非敏感项（`qq.backend`、引擎路径、accountId、地址、timeout、显式开关；`qq.enabled` 保留还是删除由 T0 定）；访问 token **首选由 SurfCore 生成并保存在系统密钥库/受限文件，不写回第三方引擎目录**。若必须读引擎自生成 token（兼容发现），仅内存使用，不回显、不写日志、不出现在 `status()`、错误、URL 日志或导出的诊断包。已有旧 token 当敏感数据：Windows 可先用用户目录 ACL（后续 DPAPI）；macOS Keychain；Linux 0600 或 Secret Service；配置导出排除。加密文件不能代替权限隔离，没有原生依赖时先 ACL + 独立随机 token。
- **服务现状与目标**：`server.js` 目前对非回环监听是一律拒绝，不是“可显式开启”；`/health` 免鉴权却返回 `selfId/nickname/lastError/downReason`；`GET /:action` 可经 query 调写操作，没有 action 白名单/方法限制/限流/并发限制。建议 Phase 1 保持回环硬拒绝，只增加受控本地配置入口，不新增远程监听开关。若将来要远程，须独立设计 TLS/强 token；HTTP `Authorization: Bearer` 与 WS 可放 header/子协议，常量时间比较已有基础。动作接口限制大小、超时、并发、允许的 action，写动作禁走 GET/query；未鉴权健康输出做最小化或另走鉴权。管理面与控制台必须独立 token，不能拿外部 OneBot 调用者 token 改配置/读密钥；401 不泄露 token 是否存在。
- 文件/URL 输入校验：图片/语音本地路径只在允许根内；远程媒体下载防私网访问、重定向与大小上限；不把用户提供字符串拼进 shell 命令（FFmpeg 类）。

### 4.5 状态、UI、错误与可观测性

- UI 先回答四问：用哪个引擎/版本，处于哪一步状态，最近一次失败是什么，现在点哪里能恢复。显示能力分级（核心/扩展/仅某引擎）和“本引擎不支持”，不能只写日志或把按钮全灰而不解释。当前 `plugins/SurfCore-X/lib/client/parts/03-ui-fields.js:52-57` 已有 `qq.*` 字段，但 `config.example.json` 未同步、`qq.enabled` 无消费者；UI 端还要重建 `lib/client.js` 并过 `build-client --check`，由 T8 负责。
- 错误 DTO 现状是 `{ok:false, code, error, hint}` 加平铺的诊断字段；以下为目标新增、须兼容：`hint` 说下一步；`retryable` 是否值得重试；`retryAfterMs` 限流；`outcomeKnown` 用于发送/写入；`details` 若引入须先定结构。网络超时/断开后发送结果未知 → 标记未知，提供查回执/历史核对，不自动重发以避免双发。只读查询可指数退避重试。
- 健康巡检分层：进程/安装 → HTTP 可达/鉴权 → QQ 登录/在线 → 最近收包时间与心跳新鲜度（参考 SnowLuma 90s 静默/确认思路，阈值由引擎协商，不照抄为通用事实）→ 最近事件循环/错误。检测到恢复清旧错误但保留历史事件。诊断导出脱敏。
- 日志：按账号关联运行 id、引擎版本、动作名、耗时、归一错误码；禁止 payload 中 token/手机号/消息正文默认入日志；保留环状缓冲供 UI。写操作审计与只读分开。

### 4.6 巡检与验证

- **单元**：状态机迁移、能力门禁、参数/返回值适配、错误映射、token 脱敏、SSRF/路径校验。
- **契约测试夹具**：自建可注入故障的 mock QQ server（与 `mock.js` 的离线 backend 分开），建议落点 `scripts/fixtures/onebot-server.mjs`，由 T1 交付、T4/T7 复用：HTTP action + WS，能模拟 retcode 非 0、鉴权失败、未登录、未知 action、404、畸形 JSON/超大回包、超时、半包/断线、心跳停止但 TCP 仍在、重复/乱序事件、分片与重连后补历史；用假时钟验证阈值。测试只连本地夹具，不需要 QQ 账号。报告里“故障测试”没有夹具负责人就无法验收，因此夹具与契约断言一起进 T1。
- **接口兼容验收**：对每个真实引擎跑同一动作矩阵，输出 machine-readable 报告（支持/不支持/待修），真实账号测试必须单独开关、专用账号+明确授权，不放入默认 CI。本次严禁对用户账号做任何动作；日后也不能拿主人账号当自动测试机。
- **回归资产**：保留离线 `scripts/test-qq-runtime.mjs`、`test-qq-engine.mjs`、`test-qq-engine-bot.mjs`，新增门面迁移后的全链路集成测试；发布前至少 `npm run test:audit`、`npm run test:regressions` 与相关 QQ 测试。**`scripts/test-onebot-connection.mjs` 不是离线测试**：它导入 `SnowLumaWebSocketClient`、读取 `config.json` 的 SnowLuma 配置并实际连 WS，是联网手工排查探针，不能列进默认 CI 或“发布前 QQ 测试”；需显式开关/单独说明。上述测试本次均未执行。所有新增失败分支有断言钉住 `code` 与非空 `hint`，前端/工具不能吞 `ok:false`。

### 4.7 构建、打包与许可

- Phase 0/1 **不自带 native、不打包第三方引擎**：纯 JS 运行时依赖现有 Node 22 能力；不把 SnowLuma 的运行时文件、native DLL/`.node`、专有组件带进 `dist` 或 release manifest。**口径注意**：`package.json` 当前仍依赖 `@snowluma/sdk` 与 `@snowluma/mcp`（npm 包），所以现状不能宣称“发行包完全不含 SnowLuma 代码”。T2/T4 应尽量让新默认路径不依赖这些包，旧兼容 driver 若仍需则隔离为可选并做许可审查；T9 释放门禁只能是“无 SnowLuma 运行时/native/专有文件，且 npm SDK 的去留、许可与 SBOM 逐项有据”，不能一边保留依赖一边写“零 SnowLuma 字节”。Windows 先行；引擎平台支持单独列矩阵，不承诺三平台同时可用。
- 若未来自研 native，才有代码签名、ASLR/架构、崩溃转储、更新分发和杀软误报成本；Phase 1 不引入是范围控制，不是技术口号。
- 发行物附 SBOM/第三方 NOTICE；对 GPL 引擎先确定是“独立程序+公开接口通信”还是合并分发，再决定源码提供/许可证兼容；不把“用户自己装”当作自动规避 GPL 的结论。SnowLuma 仅做可选兼容驱动，须满足 EULA，不经我们安装/复制/自动化部署。
- 版本支持策略：每个引擎版本的 OneBot 插件版本、QQ 客户端版本、实测动作表写明；上游更新不自动等于兼容，巡检报告先于发布。引擎自身更新和 QQ 更新都可能导致不可用，应有回退上一可用版本的操作指引。

## 5. 可直接派发的 WBS（10 项）

路径为建议落点；可调整，但每项必须保留清晰的所有者与写作用域。除特别注明外，每项只改 `src/qq-runtime/`、相关调用方、测试与文档；不要顺手改业务行为。每项完成需附回归测试证据、失败可见性验证（`code`/`hint`）与未验证项。`main.js`、`console.js` 会被多项触及，按“T1 契约 → T2 统一 → T3/T5/T8”顺序合并，避免并发覆盖。

| ID | 任务与建议文件 | 依赖 | 验收标准 |
|---|---|---|---|
| T0 | **基线冻结与动作矩阵**：盘点所有 QQ 调用点、动作表、UI 及配置入口；产出 `docs/plans/qq-runtime-action-matrix.md`（后续可机器化）。先记录四类已知账：`can_send_image`/`can_send_record`/`delete_msg`/`set_friend_remark` 未入表却暴露；`qq.enabled` 无消费者而实际看 `qq.backend`；`config.example.json` 与现有 UI 字段不同步；`index.js` 未导出 `createQQEngine`。 | 无 | 每个调用点/动作有归属（门面/传输直连/纯 helper/控制台）与优先级；已暴露动作逐项有“登记并实测/移除”的归属；`qq.enabled` 明确接线或删除；离线测试、联网手工探针分别列出；第三方版本/许可证来源与日期可追溯；不写真实 token/消息。 |
| T1 | **能力契约、门禁与故障夹具**：改 `src/qq-runtime/adapter.js`、`core.js`，加 `capabilities.js`；更新 `external-onebot.js`/`mock.js` 构造；交付 `scripts/fixtures/onebot-server.mjs` 与契约测试。 | T0 | 三处 assume 默认全部改掉；旧 `capabilities: string[]` 与新报告分离/兼容，`core.status()`、server 与旧测试不破；驱动抛 `QQEngineError`、core 返回 `Result` 的分层写明并测试；未声明动作门禁有效，表外探测只经显式 allowUnknown，成功/明确不支持/超时未知三态正确，缓存有版本+连接失效与并发合并；夹具覆盖 401、不支持、限流、超时、畸形/超大回包、僵尸心跳/断线；失败有稳定 `code` 与非空 `hint`。 |
| T2 | **统一调用链，清除业务直连**：迁 `src/runtime/main.js`、`src/runtime/helpers.js`、`src/snowluma-conn.js`、`src/bridge/{voice,telemetry,console}.js` 的 fallback、`src/mcp-social.js`、`src/mcp-snowluma-safe.js` 及 T0 确认的转发/历史/贴纸调用；把 `main.js` 自建事件客户端收口到 `engine.js` 的 legacy 事件入口（若保留旧 driver）。 | T1 | 业务层无 `SnowLumaWebSocketClient`/`snowluma-conn`/直连 action URL；允许保留的纯 `text` helper 白名单列明；`greeting.js` 不列为改动项；voice/telemetry/console 单测改为显式注入，缺 `qqEngine` 返回结构化错误而非隐含直连；主聊天、群发 @、回复、图片、语音、戳戳、QZone 有集成测试或明确“当前引擎不支持”；解除 legacy 缺省不会静默坏功能。 |
| T3 | **自有服务和管理面安全**：硬化 `src/qq-runtime/server.js`，必要时拆 `control-server.js`；HTTP/WS token 传输、健康输出、写动作限制、审计；管理/动作 token 分离。 | T1；与 T2 改不同文件可并行 | 保持非回环硬拒绝（若新增远程开关须独立安全评审）；`Authorization`/WS header 或子协议可用，query token 记为弃用兼容且日志脱敏；`/health` 未鉴权不再泄露账号/错误详情；`GET` 不得调写动作，action 白名单/大小/超时/并发/限流生效；错误 token 401、跨权限隔离；事件订阅/健康/错误模型与旧 API 兼容测试通过。 |
| T4 | **可插拔引擎驱动包**：新建 `src/qq-runtime/engines/onebot11.js`、`engines/lucky-lillia.js`，整理 legacy SnowLuma 驱动；发现/选择、版本报告。LLB 先做文档+专用环境可行性验证（优先 `direct` + Auth Token，别假设要 NTQQ）。 | T1；T3 可并行 | 同一契约测试对离线 mock backend 与 T1 故障夹具通过；不硬编码端口/token；LLB 适配有安装说明、Auth Token 条件、实测记录；未实测/被 Token 或账号门槛阻塞则如实标 experimental 并写明阻塞，不宣称可用；无捆绑其二进制。 |
| T5 | **账号生命周期与密钥**：改 `starter.js`、`external-onebot.js`、`src/runtime/main.js` 旧同步段与 `engine.js` 日志脱敏，新 `account-session.js`/`secrets.js`；状态机、单账号 QR/外部登录交接、可控启停、多账号隔离预留。 | T1、T4；改 `main.js` 前与 T2 合流 | 状态区分安装/进程/鉴权/QQ 在线/健康，细分状态为新增字段，`kicked`/`rateLimited` 有恢复路径；停止 token 回写 `config.json` 与 URL 回写，token 前 4 位日志清除，engine 的 redact 不覆盖 main 的漏洞修复；旧配置兼容读取并迁移；密钥不落日志/status/诊断包；两个账号用本地 mock 验证状态/事件/队列不串；探活/启动不自动做登录/发消息；登录只经公开能力或引擎官方界面交接。 |
| T6 | **消息段与媒体一致层**：新 `src/qq-runtime/segments.js`/`media.js`；归一 text/reply/at/image/record/file/face，输入校验，上传/回读结果；失败分支。 | T2，T4 | 每种段有往返夹具或明确 unsupported；空/超大/恶意路径/私网 URL 被拒且可行动；不把未知段丢弃后当成功；超时不自动重发产生双消息；语音/贴纸旧路径契约测试保持通过。 |
| T7 | **事件、历史与健康监督**：改 `external-onebot.js`/`core.js`，新 `health.js`；统一事件模型、去重、自回环过滤、gap/补历史、重连退避、心跳过期；与 `engine-bot.js` 对接。 | T3；T6 可并行 | 假时钟+故障夹具复现断线、僵尸心跳、重复事件、乱序、补拉，状态和 UI 可见；不把心跳/连接单点当全健康（收包新鲜度要有时间戳与阈值）；补拉失败显示缺口；无无限重连风暴，恢复清错误但保留历史。 |
| T8 | **UI 状态、配置入口与引擎扩展对等**：改 `src/bridge/console.js`、`plugins/SurfCore-X/lib/client/parts/03-ui-fields.js`、设置示例/客户端重建；新增 `src/qq-runtime/extensions.js` 与扩展驱动。实现 T0 决定的 `qq.backend`/`qq.enabled` 配置及有依据的 QZone/戳一戳/点赞/表情/文件适配。 | T2、T4、T5、T7；先做 UI 再接扩展 | UI 回答“哪个引擎/版本、哪一步、最近失败、点哪里恢复”，按引擎显示能力 badge/降级原因与登录交接，不展示 token；配置切换真实生效，示例配置/UI 同步；`lib/client.js` 重建并通过 `build-client --check`；先完成 P1，P2 每项结论是“已实测对等/明确不支持/仅特定版本”，不静默降级；不复制 SnowLuma 私有源码或调用未授权接口。 |
| T9 | **打包、许可与发布门禁**：发布脚本/清单、NOTICE/SBOM、安装升级/回退/卸载文档、CI（含故障夹具），验收脚本 `scripts/test-qq-protocol*.mjs`。 | T2、T4–T8 达到 beta | 发行物无 SnowLuma 运行时/native/专有组件和未获合规结论的第三方引擎二进制；明确处置当前 `@snowluma/sdk`、`@snowluma/mcp` 依赖（移除或隔离/列证），不许口径矛盾；无密钥与用户数据；离线/本地夹具测试全绿；真实账号验收单独开关、专用账号且有授权；回退与残余风险明确。 |

**建议顺序**：先 T0 + T1（定义“支持”并交付夹具）；T1 完成后 T3 安全与 T2 单入口并行；再做 T4 驱动、T5 账号与密钥；T6/T7 把消息和可靠性钉住；T8 先补 UI 状态与配置真相，再按矩阵接扩展；T9 从 beta 起持续做。若只排一个最小垂直切片：T0→T1→T4→T3→T2，用本地故障夹具验收，不先做 QZone 或 native。

## 6. 未证实项、风险与下一步核实

1. **真实引擎兼容性未测**：本任务禁止启动引擎/账号操作。LuckyLilliaBot 官方文档称 `direct` 纯协议支持首次扫码、无需本地 QQ 桌面，且 `direct`/`native` 都需 `auth.luckylillia.com` 的 Auth Token；但 Token 的费用、服务条款、可用性、与当前 QQ 版本适配、真实扫码登录、OneBot 11 动作覆盖与消息段差异均未实测。官方发行资产列有 win/linux/macos/android，也不等于目标机可用。设计 T4/T0 矩阵后，在获授权的临时/专用环境逐项验证；在此之前只写“适配目标”，不写“已支持”。
2. **SnowLuma 的 native 能力没有逆向**：本报告只能从 JS 调用边界说明可见组件承担注入/进程/管道等职责，不能给出 native 内部实现或可移植性结论，也不能断言 native 中没有某些能力。不要据此抄写。完整 LICENSE 原文未在本机；EULA 只是转述许可范围，修改/复制/再分发条件、开源与商业边界须取得 LICENSE 或向权利人书面确认。
3. **数据时效**：GitHub API 与 README 是 2026-12-20 快照；NapCat 主仓可能继续变化，LuckyLilliaBot 可能改协议/许可。把“许可证/维护状态/版本”做成 T0 可复核输入，不把本文当永久事实。
4. **“全功能对等”范围巨大**：SnowLuma 的可见区域包含几十个扩展与大量协议服务，部分能力依赖其注入协议或非公开行为。没有动作级实测，不应给用户“完全对等”的日期承诺。可承诺的是：核心聊天先对等；扩展有矩阵、有不支持说明、有可替换驱动，不再由单一厂商私有 SDK 决定整个产品能否运行。
5. **风险不因抽象层消失**：使用任何第三方或自研 NTQQ 协议都可能违反 QQ 平台条款、导致限流/冻结；用户必须知情并自选。自有壳能做的是最小化凭据暴露、清晰报错、可回退和隔离测试，不能保证账号安全。

### 核查来源

- 本机 SnowLuma：`D:\SnowLuma\index.mjs` 模块 region 与可见接口注释（injector、hook-session、qq-hook-client、hook-packet-client、bridge-oidb、onebot/bridge APIs、protocol/web）、`D:\SnowLuma\EULA.md` v1.1、`package.json`、`native/` 文件名；未运行二进制分析，未做协议逆向。
- 仓库：`docs/plans/qq-runtime-standalone.md`（2026-12-19 的依赖面调研，可看旧调用点；行号会漂移）、`src/qq-runtime/*`、`src/runtime/main.js`、`src/runtime/helpers.js`、`src/snowluma-conn.js`、`src/bridge/*`、`src/mcp-snowluma-safe.js`、`src/mcp-social.js`、`scripts/test-qq-runtime.mjs` / `test-qq-engine.mjs` / `test-qq-engine-bot.mjs` / `test-onebot-connection.mjs`、`package.json`、`config.example.json`、`plugins/SurfCore-X/lib/client/parts/03-ui-fields.js`。本次只读，未执行测试。
- 公开项目：[LuckyLilliaBot GitHub](https://github.com/LuckyLilliaDev/LuckyLilliaBot)、[官方文档快照](https://luckylillia.com/llms-full.txt)、[Lagrange.Core GitHub](https://github.com/LagrangeDev/Lagrange.Core)、[Lagrange.Doc v2：OneBot 去向](https://lagrangedev.github.io/Lagrange.Doc/v2/)、[NapCatQQ GitHub](https://github.com/NapNeko/NapCatQQ)、[Chronocat GitHub](https://github.com/chrononeko/chronocat)、[SnowLuma 公开 EULA](https://github.com/snowluma/snowluma/blob/8ffd314260e9e2b6967eeca494d87aa5be046c34/EULA.md)。npm 包元数据核查了 `@luckylillia-dev/plugin-onebot11@1.3.0` 与 `@luckylillia-dev/plugin-nt-protocol@1.0.4`（GPL-2.0）。GitHub API 与公开文档为 2026-12-20 快照，只作元数据/文档证据。
