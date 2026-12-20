# QQ 直接协议：公开证据与 SurfCore「完全零前置」可行性调研

- 调研日期：2026-12-20（Asia/Hong_Kong）
- 范围：只读公开 GitHub 仓库 / 文档 / npm 元数据，以及本仓库 `src/qq-runtime/` 与既有评估材料；只新增本文档。
- 本轮没有：启动第三方协议引擎、调用签名服务、真实 QQ 登录、发消息、改生产代码、访问 D:/E: 用户配置或状态、git commit。
- 证据口径：下文「支持」均指 **2026-12-20 抓到的源码或官方文档证据**，不是本机实测；星数、时间、包版本会变化。抓取到的公开快照在 `%TEMP%\qq-direct-recon\`（临时目录，不属于产品）。

## 0. 结论先行

1. **2026 年确实存在公开可查的 QQ NTQQ 直接协议实现，但不存在「拿来即用、无条件零前置」的成熟开源库。** 直接协议已经能扫码登录、收消息、发消息、管群、传文件；持续维护的是 [Lagrange.Core](https://github.com/LagrangeDev/Lagrange.Core)（C#）、[LagrangeGo](https://github.com/LagrangeDev/LagrangeGo)（Go）和 [LuckyLillia 的 NTQQ 协议插件](https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol)（TypeScript）。[mania](https://github.com/SingerBallad/mania)（Rust）仍自述实验性。
2. **「零本地 QQ」可以，但「零签名依赖」目前不行。** Lagrange 系明确要设备信息、版本信息、**匹配版本的签名服务器**；LLB 的 `direct` 模式也要求协议插件在 [auth.luckylillia.com](https://auth.luckylillia.com) 申请 Auth Token，纯协议与 NativeQQ 都要。公开的 [ntqq-sign-server](https://github.com/Micuks/ntqq-sign-server) 说明签名服务需要加载官方 NTQQ 的 `wrapper.node` 并调用其内部签名函数，而且 QQ 新版本签名长度已从 32 变为 48 字节。**签名是服务端兼容性闸门，不是写几行协议代码就能跨过去的步骤。**
3. **许可证比代码更难绕。** [Lagrange.Core](https://github.com/LagrangeDev/Lagrange.Core) 的 GitHub `license` 为 `null`，仓库根目录只有 README，未发现 LICENSE；[LagrangeGo](https://github.com/LagrangeDev/LagrangeGo) 是 AGPL-3.0；LLB 主仓与协议插件是 GPL-2.0；LLB 协议插件还把各平台预编译 `.node` / `libpmhq` 一并放在仓里，签名核心不是同仓可审计的普通 TS 源码。**未经许可，不能把无 LICENSE 的 Lagrange.Core 或 GPL-2.0 插件直接嵌进 SurfCore 分发。**
4. **SurfCore 的 qq-runtime 是很好的「后端适配层」，还不是协议底盘。** `BackendAdapter` 的能力三态、`QqRuntimeCore` 的门控、`createQQEngine` 的装配和自有 OneBot 服务面可以保留；但当前引擎只认 `legacy-snowluma` / `external-onebot` / `llbot` / `mock`，没有协议后端注册、登录二维码状态机、会话生命周期、媒体和事件对等层。接直接协议需要新增一个 `BackendAdapter` 子类及生命周期接口，不是改配置。
5. **推荐路线：C「自有运行时 + 可嵌入协议引擎」，以「签名能力可合法、稳定供给」为第一道门。** 三条路线按当前证据的加权分：C ≈ 3.10 / 5，B ≈ 2.10，A ≈ 1.90（评分是工程判断，不是实测）。纯自研直接协议 A 不应作为近期承诺；内嵌自有 NTQQ 注入层 B 不满足零前置且需要分发/改造官方客户端。**目前没有任何路线可以宣称已经满足「装 SurfCore → 仅凭 QQ 账号 → 扫码即用 → 219 动作/QZone 全覆盖」。**

---

## 1. 先划清两条技术路线

| 路线 | 含义 | 本轮看到的公开代表 | 是否需要本地 QQ |
|---|---|---|---|
| **直接协议** | 自己实现 QQ 的传输、登录、加密、SSO/OIDB、消息收发等，直接与 QQ 服务器通信 | Lagrange.Core、LagrangeGo、LLB `direct`、mania | 文档语义上不需要；签名环节可能依赖官方二进制（见下） |
| **注入本地 NTQQ** | 启动官方 NTQQ，再用插件/补丁/hook 改其行为或转发事件 | LLB `native`、NapCatQQ、LiteLoaderQQNT、Chronocat | **需要** |
| 支撑服务 | 不实现完整机器人，只为协议实现提供签名/授权 | ntqq-sign-server、Lagrange 公共签名服务、LLB Auth Token 服务 | 服务端可能需要 `wrapper.node`；调用方不需要 |

**关键区分**：`direct` 模式不需要运行本地 QQ；但「不需要本地 QQ」不等于「没有对官方二进制或第三方服务的依赖」。签名/授权服务仍然存在，且往往是单点。

---

## 2. 公开项目清单（2026-12-20 快照）

数据取自 GitHub REST `repos` / `releases` / 仓库文件树与官方文档；时间均为 UTC 的 `pushed_at`，不等于「功能可用日期」。

### 2.1 直接协议实现

| 项目 | 语言/形态 | 许可证（GitHub） | 最后活跃 | 登录方式（证据） | 签名/授权依赖 | 需要本地 QQ | 平台 | 维护状态判读 |
|---|---|---|---|---|---|---|---|---|
| [Lagrange.Core](https://github.com/LagrangeDev/Lagrange.Core)（master，V2） | C#/.NET；另有 64-bit NativeAPI、Milky 服务 | **无 LICENSE（API `license=null`）** | 2026-12-09 12:05 | Milky 配置：`Password=null` 走 QrCode；`Uin` 必填用于续登；`AutoReLogin` 默认 true。密码登录为可选项 | **必须配置 Signer.BaseUrl（默认 https://sign.lagrangecore.org/api/）与可选 Token** | 直接协议否；签名可由服务端代劳 | .NET；文档以 Linux 协议为默认主线 | 活跃；README 明示 V1 已 sunset，当前 master 是 V2；V1 代码仍在 `v1` 分支 |
| [LagrangeGo](https://github.com/LagrangeDev/LagrangeGo) | Go，移植自 Lagrange.Core | **AGPL-3.0** | 2026-12-08 15:27 | README：二维码登录 `[x]`；账号密码登录 `[x]` 但带删除线；验证码提交、设备锁验证未勾选。旧文档明说 `PasswordLogin` **不保证可用性** | 文档要求 DeviceInfo + AppInfo + **与该版本对应的签名服务器 URL**，代码 `AddSignServer(.../api/sign/30366)` | 否 | Go 可运行平台；README 未列完整矩阵 | 活跃；旧文档仍在；功能表是 README 自述，未实测 |
| [LuckyLilliaBot](https://github.com/LuckyLilliaDev/LuckyLilliaBot) + [plugin-nt-protocol](https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol) | Node/TypeScript 插件；各平台预编译原生模块；OneBot 11/Milky/Satori 对外 | 主仓 GPL-2.0；协议插件 GPL-2.0 | 主仓 2026-12-19 09:29；插件 2026-12-19 08:03 | 文档：首次扫码，之后重启自动登录；源码有 `fetchQrCode` / `pollQrCode` / `loginWithQrResult` 与 `QuickLogin`、密码登录分支。按 profile：NT/watch 支持 QR，NT/移动支持 password（源码级，未实测） | **必须 Auth Token**（auth.luckylillia.com）；文档明说纯协议与 NativeQQ 都要。源码调用预编译 `LuckyLillia.NTQQ.node` 的签名接口，token 存盘 | `direct` 模式否；`native` 模式是 | 包内含 win-x64、macOS x64/arm64、Linux x64/arm64（glibc/musl）、Android arm64；协议 profile 另有 linux/windows/macos/watch/ipad/iphone/harmonypad/harmony | 非常活跃；但 npm latest 与 main `package.json` 版本不一致，且签名核心是预编译二进制 |
| [mania](https://github.com/SingerBallad/mania) | Rust，自述 derived from Lagrange.Core | **GPL-3.0** | 2026-10-29 15:39 | README 功能表：QR 🟢；EasyLogin 🟡；Password、UnusualDevice、NewDeviceVerify 🔴 | README 未在首屏说明签名服务；其协议来自 Lagrange，需按实现确认 | 否（协议实现） | README 协议表：Windows 🔴、macOS 🔴、Linux 🟢 | README 自述实验性、接口不稳定；星数 53；不宜作为近期依赖 |

补充：

- **Lagrange.Core V2 仓**：[LagrangeDev/LagrangeV2](https://github.com/LagrangeDev/LagrangeV2) 已被归档（`archived=true`，2026-07-23 最后推送），README 说明只是开发仓、未来移除；当前 V2 开发在 `Lagrange.Core` 的 master。V1 是旧架构，文档提示已 sunset。
- **Lagrange 系的协议服务器只是一个示例**：默认 Signer.BaseUrl 指向公共实例。公共实例由谁长期付费、是否对所有人开放、是否有额度/Token，本调研没有验证；不能把「默认值存在」当成「可生产使用」。
- **LLB 的许可证与可审计性**：npm `@luckylillia-dev/plugin-nt-protocol` 抓到时 latest=1.0.4、license GPL-2.0；而 GitHub main `package.json` 已写 1.2.0（commit `549cf8df…`）。插件仓包含 `native/production/**/LuckyLillia.NTQQ.node`、`libpmhq.{dll,dylib,so}` 等预编译文件及 loader，树中未看到签名核心源码。**「源码公开」只覆盖 TS 层，不等于原生签名模块可重建、可审计或可再分发。** 需要法务/供应链进一步确认。
- **LLB 的 npm 生态是分开的**：`plugin-onebot11`、`plugin-ffmpeg` 各有 license；主仓 GPL-2.0 不自动等于全部插件同许可。使用前逐包核对 LICENSE。
- **Lagrange.OneBot**：`https://api.github.com/repos/LagrangeDev/Lagrange.OneBot` 抓取返回 404；当前 master README 只把 Milky 作为 Web 服务协议，旧 `v1` 文档和旧仓快照仍可查。若产品要 OneBot 11，需要 LLB 的 `plugin-onebot11` 或旧版归档，而不是当前 V2 的默认出口。

### 2.2 注入本地 NTQQ / 邻近项目

| 项目 | 干什么 | 许可证 | 最后活跃 | 结论 |
|---|---|---|---|---|
| [NapCatQQ](https://github.com/NapNeko/NapCatQQ) | 在 NTQQ 客户端上加载的协议侧框架 | GitHub `license=null` | 2026-11-12 03:26 | `archived=false`，但 README 正文只有「## Ending / 到这里告一段落」，无 release、无 tag。**不能当作有维护承诺的依赖**；而且需要本地 QQ，不是零前置 |
| [LiteLoaderQQNT](https://github.com/LiteLoaderQQNT/LiteLoaderQQNT) | QQNT 插件加载器（注入框架） | MIT | 2026-05-09 00:34 | **已归档（archived=true）**；只能说明这条注入路线存在，不能作为活依赖 |
| [Chronocat](https://github.com/chrononeko/chronocat) | 基于 Electron 的 Satori 框架，运行于 QQNT 生态 | AGPL-3.0 | 2025-06-25 07:36 | 最新 release v0.2.19（2024-10-07）；不是直接协议；维护活跃度低 |

### 2.3 签名/授权支撑

| 项目 | 证据 | 许可/状态 | 对我们意味着什么 |
|---|---|---|---|
| [ntqq-sign-server](https://github.com/Micuks/ntqq-sign-server) | README：为 Lagrange.Core 及兼容实现提供自托管签名服务；**加载官方 NTQQ 的 `wrapper.node`，调用其内部 signing function**，为白名单 SSO 命令生成 `sign`/`extra`/`token`；需要 Linux x86_64、Python3、GCC、QQ Linux 或 `wrapper.node`；被称为 `sign.lagrangecore.org` 的替代；QQ ≥3.2.36 签名从 32 变 48 字节 | GitHub `license=NOASSERTION`（Other，不是标准明确许可）；2026-12-16 最后推送 | 证明「公开可查实现」与「可独立自签」不是一回事：**签名能力的源头仍与官方客户端二进制强相关**。不是可随意嵌入的商业组件的授权 |
| [auth.luckylillia.com](https://auth.luckylillia.com) | LLB 文档：个人 QQ 登录需在站点获取 Auth Token；签名 CDN 默认 cf，另有 china | 第三方服务；条款未在本次核实 | 若采用 LLB，把用户引到这里申请 token 就不算零前置；若要代替用户托管 token/服务，需先确认服务条款、授权与账号归属 |

---

## 3. 直接协议自研的技术面：公开资料够到哪，哪里必须实验

结论：**能读到完整参考实现，不等于有稳定公开规范。** 公开仓库让协议结构、字段名、登录状态机大部分可学；缺的是「对当前 QQ 服务端仍成立」的验证，以及可长期合法使用的签名/授权来源。

| 技术面 | 公开资料能确认的事实 | 公开资料是否足够 | 必须实验/逆向的部分 | 风险与边界 |
|---|---|---|---|---|
| **设备指纹 / 版本 / 签名** | LagrangeGo 旧文档要求生成 DeviceInfo（GUID、DeviceName、SystemKernel、KernelVersion）与 AppInfo，并准备**版本对应的 sign server**；Lagrange Milky 配 Signer.BaseUrl/Token，Uin 必须正确否则可能被签名拒绝；LLB `profiles/*` 为 linux/windows/macos/watch/ipad/iphone/harmonypad/harmony 分别定义 appId/subAppId/appIdQrCode/包名/vendorOsName，并有 machineGuid、macOS/Windows device、mobile device 等文件；LLB 原生签名按协议不同走 ESK/SA/A2 等 token 路径；ntqq-sign-server 直接承认要调用官方 `wrapper.node` | 结构与入口够；**当前版本号、合法签名值、服务端策略并不由开源代码单方面决定** | 哪些版本/设备组合仍被接受；签名长度/字段变更；token 有效期与刷新；同一设备迁移后的表现；服务端灰度/风控反馈 | **这是最大阻碍**。签名/风控是反滥用能力，不能绕过授权、激活或反作弊，不写具体绕过步骤。即使技术上可行，公共签名服务也可能拒绝、限额或关停 |
| **二维码登录** | LagrangeGo 文档：FetechQRCode 得到 PNG + 内容链接；轮询扫码状态；成功后 QRCodeLogin。Lagrange Milky：Password 为空即 QR 登录，AutoReLogin 默认 true。LLB 源码：`wtlogin.trans_emp` 获取二维码、轮询、确认后换取登录票据；`login.ts` 有 QrCodeState/fetchQrCode/pollQrCode/QR 扫码成功换票；首次扫码后 session 落盘 | 高层流程与参考代码充分；可作为 PoC 学习材料 | 二维码能显示、被手机确认后能否换票；确认/取消/过期/风控验证状态；多实例互斥；手机端提示「新设备」时如何合规处理（本调研不提供绕过步骤） | 扫码需要用户授权；不应自动点确认或绕过验证。建议只使用测试账号，不接触主账号 |
| **密码 / 验证码 / 新设备** | Lagrange Milky 有 Password/Uin；LagrangeGo 旧文档对 PasswordLogin 标注「不保证可用性」；mania 的 Password/UnusualDevice/NewDeviceVerify 为红；LLB 源码按 profile 有 `supportsPasswordLogin`，并有 mobile/ntlogin.ts 的密码、验证码、新设备二维码分支 | 代码有路径，但**远不如 QR 稳定**；无任何项目对密码登录作 2026 兼容承诺 | 验证码/设备锁/新设备风控能否完成，是否依赖人机验证或短信；多号行为 | 密码登录比 QR 更敏感，且可能触发设备验证。产品不应承诺密码登录，也不应收集用户密码作为 PoC 路径 |
| **会话续期** | Lagrange Milky：Uin 必须正确，AutoReLogin 默认 true，有 Keystore/自动重登；LLB session.ts 用系统 machine id 派生密钥加密保存 d2/d2Key/tgt/tempPassword/tgtgtKey，重启走 quick login，失败回落扫码；LLB 文档说首次扫码成功后重启自动登录 | 机制可读；**没有 2026 年 SLA 或长期稳定性数据** | 进程重启、断电、系统升级、换机、IP 变化后能否续；票据过期、EOF、心跳超时；是否需要重新扫码；并发登录互踢 | 凭据属于高敏数据，必须加密、最小留存、可退出登录/清除；不应进入日志、配置示例或备份 |
| **SSO / OIDB / Protobuf / Highway** | Lagrange.Core 树中有 `Internal/Packets/Login/*`（Ecdh、NTLogin、TransEmp 等）、`Internal/Event/Login/*`（QrCode/Password/Easy/NewDevice/Unusual）、`Internal/Context/HighwayContext.cs`、`Internal/Context/Uploader/IHighwayUploader.cs`、`SendMessageRequest`、`PushMessageEvent`、`SsoAliveEvent` 等；LLB 有 `ntqqapi/proto/{oidb,msg,notify,media,qzone,wireCompat}.ts`、`helper/{highway,rkey,messageBuilding,messageParsing,ntv2RichMedia}.ts`；`cmd.ts` 中命令表很大 | 参考实现够多；**不是一份完整的、版本化的协议规范**。proto 定义散落在项目内，部分字段靠逆向 | 新服务命令、字段版本、错误码、重试语义；OIDB 各业务子命令；跨版本兼容；未覆盖业务只能逐项抓包/实验 | 需要持续维护；协议变更时没有官方 changelog；必须假定随时可能坏 |
| **消息推送 / 在线** | LLB `connection.ts` 用裸 TCP 连 `msfwifi.3g.qq.com:8080`（IPv6 `msfwifiv6.3g.qq.com:14000`）；有 `wtlogin`/心跳/SSO 命令与 `registerOnline`/`startHeartbeat`；Lagrange 有 PushMessageEvent、SsoAliveEvent、LoginNotifyEvent；LLB 还有 `ConfigDistribution`、`Report` 等系统命令 | 长连接与事件处理的开源代码可参考 | 2026 年真实登录后是否稳定在线、断线恢复耗时、推送达序/去重、多端同号、服务端漂移；事件覆盖是否满足 SnowLuma 的 bot_status/通知/请求 | 长连接与高频轮询会增加风控/资源成本；需要退避与静默失败可见 |
| **媒体上传下载** | Lagrange.Core 有 HighwayContext/Uploader、Uploader 属性、HighwayUrlEvent；LLB 有 highway.ts、rkey.ts、ntv2RichMedia.ts、file/group/media API；LLB 文档有 signCDN=cf/china；插件列表含上传群文件/私聊文件、闪传（LLB 扩展）等 | 代码够多，但外部依赖多（CDN、rkey、签名） | CDN 域名/签名参数、rkey 有效期、超时重试、大文件分片、语音 SILK 转码、视频封面；不同消息类型对元素格式要求 | 高带宽/高失败面；对风控更敏感。SnowLuma 的语音、OCR、群相册、AI 语音等不等于「有文件上传」就覆盖 |
| **QZone / Web 接口** | 多数 OneBot 协议的 QZone 能力不在核心消息协议里。LLB 协议插件树中有 `src/harness/qzone.ts`（约 20KB，含动态、评论点赞、相册、访客、留言等）、`src/ntqqapi/helper/qzone.ts`、`proto/qzone.ts`、`types/qzone.ts`、`test/unit/ntqqapi/qzone.test.ts`；`harness/qzone.ts` 注释明确列出 feeds/comments/likes/guestbook/visitors/albums | **有实现线索，但非统一协议规范**。QZone 更像带 cookies/p_skey/g_tk 的 Web/内部 RPC，会随 Web 端变化 | QZone 写操作是否真可用、cookie/skey 获取与续期、发说说/评论/点赞/删说说权限、相册上传；LLB 的 harness 是否通过 OneBot 11 暴露，未证实 | 比聊天协议更贴近账号生态与平台条款，账号关联风险高。SnowLuma 219 里有 8 个 QZone 动作：LLB 协议仓内的 QZone 代码**不能直接当作** `get_qzone_msg_list` 等 OneBot 动作已对等 |

**自研边界说明**：本节只说明公开资料与工程面，不提供绕过授权、激活、设备验证或反作弊的操作步骤。真要做 PoC，必须使用自己有权使用的测试 QQ 号，并遵守当时有效的平台规则与适用法律。

---

## 4. SurfCore `src/qq-runtime/` 能不能承接

### 4.1 可以直接复用的部分

| 现有部件 | 事实 | 直接协议接入时的用途 |
|---|---|---|
| [`BackendAdapter`](../../src/qq-runtime/adapter.js#L203) | 提供 `capabilities`、`capabilityState`、`supports`、`capabilitiesReport`、`invalidateCapabilities`、`refreshCapabilities`、事件 emitter、默认 `start`/`request`/`health`；实现 capability 三态（supported/unknown/unsupported） | 新协议适配器的基类。把协议事件/命令映射成 SurfCore 的 action 模型，未知能力默认保守 |
| [`QqRuntimeCore`](../../src/qq-runtime/core.js) | 事件、能力门控、请求分发；`request` 对 unknown 默认硬拦 | **可以保留为产品侧门控**；协议引擎只负责「真实动作」，不直接暴露给 MCP/UI |
| [`createQQEngine`](../../src/qq-runtime/engine.js#L87) | 统一 `{backend,start,stop,request,on,off,once,status,loginInfo}` 外观；`resolveQQBackend` 缺省是 `legacy-snowluma` | 现有上层只需认这个外观；但要加协议后端分支和生命周期方法 |
| [`ExternalOneBotBackend`](../../src/qq-runtime/external-onebot.js#L42) | HTTP action + WebSocket 事件适配器；`llbot.js` 已复用 | **最佳参考模板**：若直接把 LLB / 其他引擎作为独立进程，外部 HTTP/WS 适配层已经跑通 |
| [`server.js`](../../src/qq-runtime/server.js) / `transport.js` / `discovery.js` / `mock.js` | 自有客户端服务面、鉴权、发现、测试替身 | 直接协议落地后，对外 API 无需改变；mock 可先做能力/事件契约测试 |

`adapter.js` 的三态能力模型非常适合直接协议：协议能力会随账号、版本、签名、平台变化，不能把「动作表里写了」等同于「账号现在支持」。对新引擎，应以 `refreshCapabilities` + 显式执行结果更新状态。

### 4.2 缺口（按「能不能接」排序）

1. **工厂没有协议后端入口。** [`engine.js:429`](../../src/qq-runtime/engine.js#L429) 的 `buildCore` 只识别 `mock` 与 `external-onebot`；[`engine.js:457-464`](../../src/qq-runtime/engine.js#L457-L464) 只对 `external-onebot/llbot/mock` 建 `QqRuntimeCore`；[`engine.js:587`](../../src/qq-runtime/engine.js#L587) 的 `request` 也只认这些分支。新增「直接协议」需要改 `core`/`engine` 的注册与默认配置，不能只加一个配置文件。
2. **没有登录生命周期面。** `createQQEngine` 返回对象（[`engine.js:603-613`](../../src/qq-runtime/engine.js#L603-L613)）只有 `start/stop/request/on/off/once/status/loginInfo`，没有 `login.startQr` / `qr.poll` / 登录阶段事件 / 退出/换号/清理会话 API。`loginInfo` 只是查询信息，不等于能驱动扫码。扫码 UI 与状态机必须新增。
3. **协议适配器缺失。** 当前 llbot 的动作表是硬编码的 [`LLBOT_SUPPORTED_ACTIONS`](../../src/qq-runtime/llbot.js#L35) 37 项，[`LLBOT_DISABLED_ACTIONS`](../../src/qq-runtime/llbot.js#L88) 8 项（含全部 QZone 写/读动作与 add/modify_custom_face）。直接协议若要覆盖 SnowLuma 219 动作，需要建立逐 action 的适配矩阵，而不是复制 llbot 的 37 项；能力来源要由引擎声明+运行时探测共同决定。
4. **事件面不完整。** `external-onebot.js` 接收的是 OneBot 事件后转内部事件；直接协议引擎（如 Lagrange.Milky，非 OneBot 11）事件类型不同，且 SnowLuma 有 `bot_status`、提问/请求、群通知、个人资料赞等长尾事件。谁来做事件归一化、哪些 SnowLuma 事件可对等，目前没有实现。
5. **流式与富媒体没有抽象。** SnowLuma 219 含 5 个流式动作（见既有 [SnowLuma 功能对等评估](snowluma-feature-parity.md)）；直接协议适配层目前无流式请求/分段结果的合同，也没有媒体元素构造/解析的通用层。
6. **QZone 不属于 OneBot 消息面。** `server.js`/`core.js` 的通用 request 无法自动覆盖 QZone。LLB 协议源码里的 `harness/qzone.ts` 不等于对外 219 个动作；SurfCore 需要另建 QZone 服务接口、cookie/凭据生命周期与对应测试。SnowLuma 既有 [功能对等矩阵](snowluma-feature-parity.md) 和 [LLB 评估](oss-qq-engine-evaluation.md) 已经写明「219 对 123 不是一对一」、「QZone 整块缺失」，本轮没有新证据推翻。
7. **引擎运行与供应链未纳入运行时。** 没有进程守护、版本更新、平台原生模块加载、签名服务故障转译成用户可读错误、token 加密存储与轮换、崩溃退避、离线诊断。现有 `adapter.js` 的 `fail()`/`hint` 模式可以复用，但必须新增实现与失败测试。
8. **「零前置」还差产品切换。** 缺省仍是 `legacy-snowluma`（`engine.js:40`）。即便新后端能跑，不切默认或不通过等价验收，用户仍要 SnowLuma；而切默认真实账号测试前，不能拿测试通过冒充可用。

### 4.3 推荐接法

```text
产品 UI / MCP
   -> createQQEngine (保持现状外观，补登录/能力/诊断接口)
      -> QqRuntimeCore (能力三态门控、事件归一)
         -> 新 DirectProtocolBackend extends BackendAdapter
            -> 选定协议引擎（独立进程 / 内嵌）
               -> 设备与版本信息
               -> 合法可用的 signer (远程签名服务或自托管；独立边界)
               -> QQ 服务器 / Web 接口
```

- **不要让协议库直接成为 MCP 工具层**：保留 `QqRuntimeCore` 作为能力/权限/错误码边界，便于逐动作验收与停机。
- **把 signer 当作独立供应方**：接口、密钥、健康检查、限流、服务条款单独评估；失败时返回结构化 `{ok:false, code, error, hint}` 并在界面显示，不允许静默重试刷风控。
- **若选 LLB 独立进程**：先走 `ExternalOneBotBackend` 风格集成成本最低，但需要额外部署/内置 LLB 主程序、协议插件与 Auth Token；许可证（GPL-2.0）与预编译原生模块的再分发是第一道门。
- **若选 Lagrange 系**：Go 是 AGPL-3.0，可审计；C# V2 无 LICENSE，且当前默认出口是 Milky 而非 OneBot 11；无论选谁，签名服务仍是硬依赖。

---

## 5. 三条候选路线评分与推荐门槛

### 5.1 评分口径

- 「零前置」定义：**用户只安装 SurfCore，不另外安装 QQ/SnowLuma，也不被要求自行申请第三方 Auth Token 或手工配置协议引擎。** QQ 账号本身不计入前置。
- 分值 1–5；**1 = 最不利，5 = 最有利**。权重是工程决策偏好，不是客观测量。
- 「账号风险」「许可风险」分开：许可风险只评开源许可/代码再分发；平台条款、风控、逆向合规是所有直接协议路线共同的外部风险，不因选了 C 而消失。评分是决策辅助，不是法律意见。

### 5.2 决策表

| 维度（权重） | A 纯直接协议自研 | B 自有 NTQQ 注入层 | C 自有运行时 + 可嵌入协议引擎 |
|---|---:|---:|---:|
| 零前置程度（25%） | 2：无 QQ/SnowLuma，但要自建和维护签名/版本适配；用户仍可能需要验证 | 1：必须带官方 QQ NT 运行时；不是零前置，还要改装/注入分发 | 3：可把协议引擎当后端随产品交付；**前提是签名服务可合法随产品供给**。若直接把 Auth Token 甩给用户，则退化为 1–2 |
| 工程周期（15%，5=最短） | 1：要写登录、设备、签名、SSO、OIDB、消息、媒体、QZone 全栈；周期按年计，风险不可控 | 4：可借成熟注入插件/OneBot 实现，周期较短；但依赖官方客户端版本与注入存活 | 4：复用成熟协议实现，SurfCore 主要补适配/登录/权限/诊断；签名与许可解决后最快，通常按月计 |
| 账号风险（20%，5=最低） | 2：自制指纹/行为若与官方差异大，被识别、验证或限制的概率不确定 | 2：用真客户端可减少指纹差异，但「被注入/被修改」的检测与条款风险高；崩溃也会伤用户体验 | 3：沿用成熟实现的指纹/版本；但仍要新设备验证、风控与用户授权；不能承诺安全 |
| 许可风险（15%，5=最低） | 4：自己代码无 copyleft；但仍必须处理平台条款与专利/合同风险 | 1：需要再分发/改造专有 QQ 客户端与注入组件；官方许可与反篡改条款风险最高 | 2：Lagrange.Core 无 LICENSE（不可直接用）；LagrangeGo AGPL-3.0；LLB GPL-2.0 且含预编译原生签名模块。需要单独的法务与架构选择 |
| 可维护性（15%，5=最好） | 1：QQ 一改版就可能全线失效；需要持续逆向与签名适配团队 | 2：官方 QQ 更新决定注入是否失效；版本矩阵与崩溃支持成本高；已有注入框架归档/停更 | 3：上游活跃（Lagrange 2026-12、LLB 2026-12），可跟上游更新；但受上游许可/停更/原生模块不透明影响 |
| SnowLuma 219 动作 / QZone（10%） | 1：需从零逐项实现；219 是 214 常规 + 5 流式，跨 12 大类，QZone 独立 | 4：OneBot 生态动作多，理论上最接近；但需 219 逐项验收；NapCat 已 Ending，不可当稳定依赖 | 4：LLB 协议插件树很大（约 118 个 action 类文件），QZone 有独立 harness/proto/测试；但 QZone harness 是否变成 OneBot 动作未知，未证明等于 219 |
| **加权总分（满分 5）** | **1.90** | **2.10** | **3.10** |

计算：A = 2×.25 + 1×.15 + 2×.20 + 4×.15 + 1×.15 + 1×.10 = 1.90；B = 1×.25 + 4×.15 + 2×.20 + 1×.15 + 2×.15 + 4×.10 = 2.10；C = 3×.25 + 4×.15 + 3×.20 + 2×.15 + 3×.15 + 4×.10 = 3.10。

### 5.3 推荐路线与硬门槛

**推荐 C，但把「签名与许可」前置为 Go/No-Go 门，而不是先写适配代码。** 具体地：

- **C1（近期最可行）**：SurfCore 作为自有运行时，协议引擎作为可替换后端（独立进程优先），先以 LLB `direct` 模式或 AGPL LagrangeGo 做**非生产 PoC**。此阶段只在隔离环境用测试账号，不承诺发布。
- **C2（正式产品）**：只有选定许可证可接受的引擎、并得到稳定签名供给方案后，才把它随 SurfCore 交付并考虑设为默认。若 GPL-2.0/AGPL-3.0 与 SurfCore 分发方式不兼容，且不能把引擎完全隔离到可接受的法律边界，则 C 不可发布——退回不集成，或等有许可明确的引擎。
- **A 纯自研**：不进入近期路线图；只有在获得长期签名/协议研究资源、明确合规依据且有明确商业回报时才考虑。先做小范围 PoC，不承诺 219。
- **B 注入**：不选。需要本地 QQ，与「零前置」冲突；同时面临注入分发、条款和客户端版本维护风险。LLB 的 `native` 也需 Auth Token，且不是零前置。

**推荐门槛（全部满足才进入产品开发，否则只保留只读适配/文档）**：

1. **许可门槛**：选定引擎的 LICENSE 与分发方式已由负责人/法务确认；Lagrange.Core 无 LICENSE 不能直接嵌入；LLB GPL-2.0 与预编译原生模块的再分发得到确认；不复制 SnowLuma 专有代码或资产。
2. **签名门槛**：有合法、可解释、允许本项目使用的签名来源；连续 30 天稳定性、延迟、限额、错误语义可接受；不要求终端用户自行申请第三方 token；不包含绕过授权/激活/反作弊的手段。**达不到就停止，不靠「多试几次」解决。**
3. **账号门槛**：只用自有测试号；扫码由用户本人确认；不做自动验证码/绕过设备验证；出现验证码、限流、异常下线立即停并有清晰提示；不接主号/生产群验证。
4. **功能门槛**：P0 动作通过真实账号验收后，才谈 P1/219；P0 至少包含登录（QR）、自身信息、好友/群列表、群/私聊文本收发、消息拉取、图片收发、长连接事件、重启恢复。**219 全量是产品目标，不是首版 PoC 的准入条件，更不能用 mock/静态枚举冒充。**
5. **可运营门槛**：结构化错误码+人读 error+hint、界面可见失败、token 加密存储、日志脱敏、版本/协议健康检查、可回滚到 legacy-snowluma（若用户仍保有 SnowLuma）或明确降级为不可用。缺一不发布。

---

## 6. 最小 PoC 顺序（建议，尚未执行）

> 原则：先验证「最可能否决整个方向」的假设，再写产品代码；每一步有停止条件。任何真实登录都需要用户明确同意并用测试账号。以下不是执行清单，不构成本轮已开展的操作。

| 阶段 | 要回答的问题 | 最小动作 | 通过/停止条件 | 预估量级（工程判断） |
|---|---|---|---|---|
| **P0 纸面契约** | 219 动作/QZone 到底哪些是首版必需？ | 把 SnowLuma 219 与 LLB `onebot11`、协议插件、QZone harness、Lagrange Milky 做静态映射表；锁定 P0（建议 ≤20 个核心动作） | 每个 P0 有输入/输出/事件/权限/验收用例；无法对等的动作明确标缺 | 1–2 人日（不含法务） |
| **P1 许可/签名可行性** | 能不能合法地长期签？ | 法务读 LICENSE/条款；向签名服务维护方确认使用资格与限额；确认不需要终端用户 token；评估自托管依赖 `wrapper.node` 的合规性 | 拿不到可用签名的合法路径 → **停止路线 A/C1**；不改用绕过方案 | 1–2 周（含等待答复） |
| **P2 隔离引擎冒烟** | 协议引擎在隔离进程能否扫码上线？ | 仅测试账号；独立进程/独立数据目录；引擎自带的扫码 UI 或最小本地调试页；只做 QR 登录、拿自身信息、退出；不接 SurfCore MCP | 用户授权扫码成功；能干净退出；不把票据写日志；Token 不透出 | 2–5 天 |
| **P3 只读在线** | 能否稳定接收事件、断线恢复、重启续期？ | 仍用测试账号和测试群；登录后只读拉取好友/群列表、接收文本事件；模拟断网/重启/退出；观察 24–72 小时 | 无异常登出/验证码；重连与续期行为可解释；失败有明确原因；否则停 | 1–2 周 |
| **P4 最小写入** | 文本/图片能否对等？ | 只对自己或测试群发送文本/撤回自己的消息/图片收发；频率极低；记录成功/失败/错误码 | 文本、图片、事件顺序正确；失败不静默；遇到风控立即停 | 1–2 周 |
| **P5 接入 SurfCore** | 运行时需要哪些最小接口？ | 新增 `BackendAdapter` 子类 + `engine.js` 注册 + 登录生命周期 + 能力报告；先仅开 P0；默认仍 legacy-snowluma | P0 真实账号验收通过；重启、升级、回滚通过；许可/签名门槛持续满足 | 2–4 周（依赖 P1–P4） |
| **P6 媒体/高级/QZone** | 长尾值不值得做？ | rkey/媒体大文件/转发/群管理；QZone 单独网关、单独开关与风险评审；对照 219 | 每类独立验收；QZone 没有合法/稳定路径就标不可用；不把 harness 存在当 OneBot 能力 | 逐项估计，不设全线承诺 |

**最大可能否决顺序**：P1（许可/签名供给）→ P2（当前版本能否扫码上线）→ P3（长期在线与续期）→ P5（用户侧零前置与默认切换）。**如果 P1 不通过，不应继续投入自研协议代码或接入 UI。**

---

## 7. 未证实项与别把这些当结论

- 本轮**没有任何真实 QQ 运行证据**：所有「支持/看起来可用」均来自 README、源码和文档；没有扫码、没有加载第三方 native、没有调用签名服务、没有测消息收发。
- **Lagrange 系公共签名服务当前是否能被新用户使用、额度、稳定性**未验证；仅从文档确认它作为默认 `Signer.BaseUrl` 存在。
- **LLB `direct` 模式**的 Auth Token 申请条件、是否收费、条款、是否允许多号/商业使用未核；插件源码确实要求它。npm 版本与 GitHub main 版本的差异原因未核。
- **LLB 密码登录**只从源码看到分支和 profile 开关，未做手机端验证/设备验证流程；不能对外称可用。
- **LLB 协议插件的原生签名模块**未反编译、未构建、未审计；不知道它是否依赖远程服务、是否包含额外遥测/下载行为。仅确认预编译文件和加载器存在，不能视为已通过供应链评审。
- **mania 的签名依赖、实际跨平台可用性**未验证；README 自述实验性，不能因为最新推送在 2026-10 就认为能进生产。
- **QZone 对等**未核实：LLB 协议树有 QZone harness/proto/test，不等于 OneBot 11 的 `get_qzone_msg_list` 等动作可用；SnowLuma 219 的口径见 [snowluma-feature-parity.md](snowluma-feature-parity.md)（219=214 常规+5 流式，12 类）与 [oss-qq-engine-evaluation.md](oss-qq-engine-evaluation.md)（「219 对 121 不是一对一」，该评估基于前一轮 LLB 快照，本轮仓库布局已拆插件，数字需重新盘点）。
- **Lagrange 仓库许可证**：GitHub API `license=null` 且根目录未见 LICENSE 是抓取事实；是否另有书面授权、作者是否愿意补 LICENSE 未去询问。无 LICENSE 不等于没有版权，也不等于可以随便用；需法务判断。
- **平台条款与风控**：本调研不是法律意见；没有逐条核对腾讯当前服务协议。任何直接协议或注入都可能违反平台规则或被账号风控；选路线 C 不消除这层风险。
- **时间与稳定性**：`pushed_at` 可能是 README/CI 小改，不证明核心功能刚被验证。仓库活跃不等于 2026 年的登录兼容性。没有对任何依赖做长期观察。

---

## 8. 来源与抓取日期

以下均在 **2026-12-20** 抓取（UTC 字段取自 GitHub API；链接会随时间变化）：

### 8.1 仓库 / API / 包元数据

- [Lagrange.Core](https://github.com/LagrangeDev/Lagrange.Core)（README、根目录、`v1` 分支说明）与 [GitHub REST 元数据](https://api.github.com/repos/LagrangeDev/Lagrange.Core)：`archived=false`，`license=null`，`pushed_at=2026-12-09T12:05:37Z`，`default_branch=master`；release 仅观察到 `nightly`（2025-08-02），tag 只有 `nightly`；仓库根目录文件列表不含 LICENSE。
- [LagrangeV2](https://github.com/LagrangeDev/LagrangeV2) 与 [API 元数据](https://api.github.com/repos/LagrangeDev/LagrangeV2)：`archived=true`，`pushed_at=2026-07-23T16:04:09Z`。
- [LagrangeGo](https://github.com/LagrangeDev/LagrangeGo) 与 [README（jsDelivr 快照）](https://cdn.jsdelivr.net/gh/LagrangeDev/LagrangeGo@master/README.md)、[API 元数据](https://api.github.com/repos/LagrangeDev/LagrangeGo)：`license=AGPL-3.0`，`pushed_at=2026-12-08T15:27:59Z`。README 的登录功能勾选状态即此处引用。
- [LuckyLilliaBot](https://github.com/LuckyLilliaDev/LuckyLilliaBot) 与 [API 元数据](https://api.github.com/repos/LuckyLilliaDev/LuckyLilliaBot)：`license=GPL-2.0`，`pushed_at=2026-12-19T09:29:59Z`，最新 release 观察到 `v9.0.13`（2026-12-09T14:38:34Z）。[LLOneBot/LLOneBot](https://github.com/LLOneBot/LLOneBot) 在抓取时重定向到该仓。
- [plugin-nt-protocol](https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol) 与 [API 元数据](https://api.github.com/repos/LuckyLilliaDev/lucky-lillia-plugin-ntqq-protocol)（full_name 显示 `linyuchen/lucky-lillia-plugin-ntqq-protocol`）：`license=GPL-2.0`，`pushed_at=2026-12-19T08:03:06Z`，`default_branch=main`；本调研固定查看的 commit 是 `549cf8df52be3b8fc7f839200c841530ed545c3f`（`2026-12-19T16:02:59+08:00`）。
  - 文件树：`native/production/{win-x64,darwin-x64,darwin-arm64,linux-x64-glibc,linux-x64-musl,linux-arm64-glibc,linux-arm64-musl,android-arm64}/` 含 `LuckyLillia.NTQQ.node` 及加载器；Linux/macOS 另见 `libpmhq.*`；`package.json` 此处为 1.2.0、GPL-2.0。
  - [src/qqProtocol/direct.ts](https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol/blob/549cf8df52be3b8fc7f839200c841530ed545c3f/src/qqProtocol/direct.ts)、[direct-lib/sign.ts](https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol/blob/549cf8df52be3b8fc7f839200c841530ed545c3f/src/qqProtocol/direct-lib/sign.ts)、[direct-lib/login.ts](https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol/blob/549cf8df52be3b8fc7f839200c841530ed545c3f/src/qqProtocol/direct-lib/login.ts)、[direct-lib/connection.ts](https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol/blob/549cf8df52be3b8fc7f839200c841530ed545c3f/src/qqProtocol/direct-lib/connection.ts)、[direct-lib/session.ts](https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol/blob/549cf8df52be3b8fc7f839200c841530ed545c3f/src/qqProtocol/direct-lib/session.ts)、[direct-lib/profiles/index.ts](https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol/blob/549cf8df52be3b8fc7f839200c841530ed545c3f/src/qqProtocol/direct-lib/profiles/index.ts)、[support/authToken.ts](https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol/blob/549cf8df52be3b8fc7f839200c841530ed545c3f/src/support/authToken.ts)、[src/harness/qzone.ts](https://github.com/linyuchen/lucky-lillia-plugin-ntqq-protocol/blob/549cf8df52be3b8fc7f839200c841530ed545c3f/src/harness/qzone.ts)。
  - npm registry（抓取时）：`@luckylillia-dev/plugin-nt-protocol` latest 1.0.4（modified 2026-12-12），license GPL-2.0，repository 指向该仓；`@luckylillia-dev/plugin-onebot11` latest 1.3.0，GPL-2.0；`@luckylillia-dev/plugin-ffmpeg` 1.1.5，LGPL-3.0-or-later。npm 包信息与 GitHub package.json 的版本差异为快照事实。
- [SingerBallad/mania](https://github.com/SingerBallad/mania) 与 [API 元数据](https://api.github.com/repos/SingerBallad/mania)：`license=GPL-3.0`，`pushed_at=2026-10-29T15:39:33Z`，`default_branch=lagrange`；README（lagrange 分支）功能表及 WIP 声明为来源。
- [Micuks/ntqq-sign-server](https://github.com/Micuks/ntqq-sign-server) 与 [README](https://raw.githubusercontent.com/Micuks/ntqq-sign-server/master/README.md)、[API 元数据](https://api.github.com/repos/Micuks/ntqq-sign-server)：`license=NOASSERTION`（name=Other），`pushed_at=2026-12-16T03:20:32Z`。
- [NapNeko/NapCatQQ](https://github.com/NapNeko/NapCatQQ) 与 [API 元数据](https://api.github.com/repos/NapNeko/NapCatQQ)：`archived=false`，`license=null`，`pushed_at=2026-11-12T03:26:19Z`；README 正文「Ending」；releases=0、tags 空（抓取时）。
- [LiteLoaderQQNT](https://github.com/LiteLoaderQQNT/LiteLoaderQQNT)：`archived=true`，`license=MIT`，`pushed_at=2026-05-09T00:34:47Z`。
- [chrononeko/chronocat](https://github.com/chrononeko/chronocat)：`archived=false`，`license=AGPL-3.0`，`pushed_at=2025-06-25T07:36:50Z`，最新 release 观察到 `v0.2.19`（2024-10-07）。

### 8.2 官方文档 / 登录与签名

- [LuckyLillia 文档全文（llms-full.txt）](https://luckylillia.com/llms-full.txt)（2026-12-20 抓取，111,937 字节、2,196 行；以下为本快照行号，站点更新可能变）：L13 个人 QQ 需协议插件+Auth Token；L88 `--ntqq-mode=<direct|native>`，`direct` 为纯协议、`native` 为桥接官方 QQ；L89 `NTQQ_ACCOUNT` 首次无记录转扫码；L90 协议平台列表；L92 native QQ 路径；L1317-1318 纯协议与 NativeQQ 均需签名服务 Auth Token；L1354 首次扫码、重启自动登录。
- [Lagrange.Milky.Document — Lagrange.Core 配置](https://lagrangedev.github.io/Lagrange.Milky.Document/configuration/lagrange)（2026-12-20）：Signer.BaseUrl 默认 `https://sign.lagrangecore.org/api/`、Signer.Token、Login.Uin/Password/AutoReLogin、QrCode 兼容模式。页面 GitHub 链接指向 LagrangeV2/Lagrange.Milky。
- [Lagrange 文档 v1 — LagrangeGo 登录前准备 / 登录](https://lagrangedev.github.io/Lagrange.Doc/v1/LagrangeGo/Login/)（2026-12-20）：DeviceInfo/AppInfo、版本对应签名服务器、二维码流程、`PasswordLogin` 不保证可用性。
- [Lagrange 文档 v2 — Lagrange.Core](https://lagrangedev.github.io/Lagrange.Doc/v2/Lagrange.Core/)（2026-12-20）：页面正文「未完工」，最后更新 2025-09-18；这不能当稳定规范，只作为「v2 文档尚不完整」的证据。
- [Lagrange 文档 v1 — Lagrange.OneBot 配置](https://lagrangedev.github.io/Lagrange.Doc/v1/Lagrange.OneBot/Config/)（web 搜索摘要，2026-12-20；页面提示推荐扫码登录，示例含 `SignServerUrl`）；用于说明旧 OneBot 1.x 也依赖签名服务，未用于当前 V2 功能结论。
- [Lagrange.Core — Login 事件目录](https://github.com/LagrangeDev/Lagrange.Core/tree/master/Lagrange.Core/Internal/Event/Login)、[HighwayContext.cs](https://github.com/LagrangeDev/Lagrange.Core/blob/master/Lagrange.Core/Internal/Context/HighwayContext.cs)、[Internal/Packets/Login](https://github.com/LagrangeDev/Lagrange.Core/tree/master/Lagrange.Core/Internal/Packets/Login)：文件名/目录证据来自 2026-12-20 jsDelivr 文件列表（1,051 个文件），未逐文件阅读协议实现。
- [auth.luckylillia.com](https://auth.luckylillia.com)：LLB 文档给出的 Auth Token 入口；本轮未登录该站点、未申请 Token。

### 8.3 本仓库内部依据（只读）

- [自托管 QQ 协议计划](../plans/self-hosted-qq-protocol.md)
- [SnowLuma 功能对等评估](snowluma-feature-parity.md)（第 4 节及动作统计口径）
- [OSS QQ 引擎评估](oss-qq-engine-evaluation.md)（SnowLuma 219 与 LLB 123 动作的差别；QZone 缺口）
- [OSS QQ 引擎对等矩阵](oss-qq-engine-parity-matrix.md)（按域拆分与逐项验收建议）
- [QQ 后端契约](qq-backend-contract.md)
- 源码：[adapter.js](../../src/qq-runtime/adapter.js)、[core.js](../../src/qq-runtime/core.js)、[engine.js](../../src/qq-runtime/engine.js)、[llbot.js](../../src/qq-runtime/llbot.js)、[external-onebot.js](../../src/qq-runtime/external-onebot.js)、[server.js](../../src/qq-runtime/server.js)
