# SnowLuma 许可条款与源码获取可行性核查

- **核查日期**：2026-12-20
- **核查对象**：本机 `D:\SnowLuma`（官方发行包 2.2.1 / win32-x64）与公开镜像 tag `v2.2.1` 源码
- **核查方式**：只读研究；源码参考副本仅写入 `%TEMP%\snowluma-src-ref`、`%TEMP%\snowluma-v2.2.1` 等临时目录，未进入 SurfCore 仓库或发行包；未下载或运行任何 QQ 账号相关程序。
- **结论口径**：以下“允许 / 条件允许 / 需书面授权 / 禁止”均指**未另行取得著作权人书面授权时**、按许可文本文义作出的工程合规判断，不是正式法律意见；规则以本次取得的 `LICENSE` v1.0、`EULA` v1.1 为准。

## 0. 结论摘要

1. **SnowLuma 不是 OSI 开源软件**。源码适用 **SnowLuma Source-Available Non-Commercial License v1.0（2026-06-19）**，是非商业“源码可见”许可。它仅授予查看/学习、为个人或其他非商业目的使用/运行、为自己的非商业使用而修改，以及在 §3 条件下再分发（LICENSE 序言、§2）。
2. **三条硬边界**：商业使用（§4(a)）、公开发布修改版/衍生版（§3(d)）、基于其开发/发布/分发另一个项目（§4(b)）均须**事先取得著作权人书面授权**；§6 兜底规定，任何未明文授予的用途（包括商业使用和公开发布衍生作品）都须事先书面许可。其中 **§4(b) 不以商业性或公开性为前提**，“develop”按文义也可能覆盖尚未发布的另一个项目；非商业公开发布若被认定为“another project based on the Software”，同样需要授权。
3. **原生组件是专有资产**。`snowluma-*.node/.dll/.so` 以及由 SnowLuma 自身包加载的 `websocket-*.node` 等预编译原生组件（`websocket-*` 的归属线索见 1.1）不在源码许可内（LICENSE §5；EULA §5.1–5.4）。只能作为随软件提供的预编译组件、按非商业用途原样运行；不得复制、修改、单独再分发、再许可或逆向。将其**并入第三方安装包、Docker 镜像，或通过自动化脚本部署**，以及任何商业使用，均须事先书面授权。**不能拷入 SurfCore 发行包**。
4. **官方源码当前不可经 GitHub 直接获取，但已从镜像取得与 2.2.1 发行包高度一致的材料**。2026-12-20 访问 `github.com/SnowLuma/SnowLuma`：API/raw/codeload 均 404，`git ls-remote` 报 `Repository not found`。改从 AtomGit 镜像克隆 tag `v2.2.1`（commit `8ffd314260e9e2b6967eeca494d87aa5be046c34`，2026-10-27），获得完整 `LICENSE` 文本与 14 个包的 TS 源码。本机 `EULA.md`、`PRIVACY.md` 与该 tag 的 git blob 完全一致；本机 4 个 win32 原生文件与 tag 内 `packages/runtime/native` 对应文件 SHA-256 全相同；`LICENSE` 在 v2.2.1 与镜像 main（v2.4.2）的 blob 相同。可信度高，但镜像不是官方渠道，商用前仍应向作者确认。
5. **本机官方 2.2.1 发行包缺少根目录 `LICENSE` 文件**：`release.json` 的 entries 没有 `LICENSE`；递归扫描也只找到 `EULA.md` 与 `native/sqlite/LICENSE.sqlite3`（另有字体 OFL 声明）。EULA §2.1 和 `package.json` 的 `SEE LICENSE IN LICENSE` 仍指向该许可，所以缺失不等于免责；完整许可文本已从镜像取到，且与源码仓库一致。这是上游发行包的通知瑕疵。
6. **“自己写一个”可行，但应走独立实现（clean-room）**。只依据公开 OneBot v11 标准、公开协议资料、公开文档的**事实性内容**以及黑盒行为观察来写代码，不复制 SnowLuma 的源码、测试、文档原文、UI 素材或原生组件。**阅读源码理解协议是 LICENSE §2(a) 明文允许的**；但 §4(b) 的“based on the Software”很宽，必须隔离“读源码的人”和“写实现的人”，保留来源与决策记录。**真正独立实现**的 SurfCore 的商业发布不需要 SnowLuma 授权；若参考/复用了 SnowLuma 的实现，则落入下面的授权矩阵。
7. **分享给朋友（指 SnowLuma 源码/官方包，不是 SurfCore 自己的代码）**：**未修改原版源码**、非商业、非公开地再分发，满足 §3(a)–(c)（附完整 `LICENSE`、声明不变）为条件允许；把**修改版**私下给朋友在 §3(d) **未被明文授权**（该句只允许为你自己非商业使用而私下修改，不是再分发授权），应按需事先书面确认。公开修改/衍生、以 SurfCore 名义包装成另一个项目、或把 native/官方二进制包进“一键包”给朋友，分别落入 §3(d)/§4(b)/§6 与 EULA §5.4，须事先书面授权。原样转交完整官方包也不是明文授权（EULA §5.4 只明文禁止“单独再分发”，但 EULA 不默示授予任何权利），保守先书面确认。最稳妥的架构是：朋友各自从官方渠道运行 SnowLuma，SurfCore 只通过公开 OneBot v11 接口与之通信，发行包里没有任何 SnowLuma 代码、二进制或素材。

## 1. 证据与来源

### 1.1 本机 2.2.1 发行包

| 核查项 | 结果 |
| --- | --- |
| 版本与许可字段 | `D:\SnowLuma\package.json`：`"name": "@snowluma/runtime"`、`"version": "2.2.1"`、`"private": true`、`"license": "SEE LICENSE IN LICENSE"`；`"description"` 说明发行到 `dist/` 的组成是 `launcher.bat`、`package.json`、`native/*.dll`、`native/*.node`，原生绑定经 `process.dlopen()` / `createRequire().require()` 加载。 |
| 发行清单 | `D:\SnowLuma\release.json`：version 2.2.1，target `win32-x64`；entries 为 `EULA.md`、`PRIVACY.md`、`check-node-version.cjs`、`client`、`index.mjs`、`launcher.bat`、`native`、`package.json`、`release.json`。**没有 `LICENSE`。** |
| EULA | `D:\SnowLuma\EULA.md`：标题 SnowLuma 最终用户许可协议，版本 **1.1**，生效日期 **2026-07-21**，许可方 SnowLumaDevs，联系邮箱 `motricseven@foxmail.com`；第 2.1 条链接同目录 `LICENSE`。 |
| 许可文件检索 | 递归扫描 `D:\SnowLuma` 文件名为 `LICENSE*`、`LICENCE*`、`NOTICE*`、`EULA*`、`COPYING*` 的结果：只有 `EULA.md`、`native\sqlite\LICENSE.sqlite3`；`client\assets\Jersey20-OFL-BxUDuBBp.txt` 是 Jersey20 字体的 SIL OFL 1.1 声明。**根目录及整个发行包内没有 SnowLuma `LICENSE`。** |
| 发行形态 | `index.mjs` 为 12,219,937 字节的单文件打包产物，无 `.ts` 源码；`client/` 是构建后的 WebUI 静态资源；`native/` 是预编译二进制；另带 `node.exe`（约 94 MB）。 |

本机 `native/` 下的原生/预编译文件：

| 文件（相对 `D:\SnowLuma`） | 大小 | 性质判断 |
| --- | ---: | --- |
| `native\snowluma-win32-x64.dll` | 414,208 B | 名称即 `snowluma-*`，LICENSE §5 / EULA §5.1 明确点名的 SnowLuma 专有原生组件。 |
| `native\snowluma-win32-x64.node` | 344,064 B | 同上，SnowLuma 原生附加组件。 |
| `native\websocket-win32-x64.node` | 163,328 B | 不是 `snowluma-*` 命名，但源码 `packages/websocket/src/native.ts` 通过 `process.dlopen()` 加载它；`packages/websocket/package.json` 自述“Loads packages/runtime/native/websocket-<platform>-<arch>.node”。两份许可条文都没有点名它，最终归属需向作者确认；确认前按 SnowLuma 的预编译原生附加组件（专有组件）保守处理，不能因文件名而认为可拷。 |
| `native\ffmpeg\ffmpegAddon.win32.x64.node` | 6,812,160 B | FFmpeg 相关第三方预编译插件；属于第三方组件，**不**由 SnowLuma 源码许可授予权利，发行包内未找到单独它的许可文件，复用前须另行核查其许可（FFmpeg/LGPL/GPL 等义务未评估）。 |
| `native\sqlite\prebuilds\win32-x64\@appthreat+sqlite3.node` | 2,558,464 B | 第三方 `@appthreat/sqlite3@9.1.0` 预编译文件（见同目录 `manifest.json`）；同目录附带 `LICENSE.sqlite3`（开头为 Mapbox/Ghost Foundation/Team AppThreat 的 BSD 风格条款），适用其自身许可（LICENSE §7）。 |

**与本机内容的一致性证据**：本机以下 4 个 win32 文件与镜像 tag `v2.2.1` 的 `packages/runtime/native` 对应文件 SHA-256 完全相同：`snowluma-win32-x64.dll`（`986312643EC533F5…`）、`snowluma-win32-x64.node`（`6D8AA2479D774F33…`）、`websocket-win32-x64.node`（`6E71A14B1D28A625…`）、`ffmpegAddon.win32.x64.node`（`80A4DFBB170F093F…`）。这表明本机安装包确为该 tag 的官方构建产物，而不是来源不明的副本。

### 1.2 官方渠道与镜像获取结果（2026-12-20）

| 渠道 | URL | 结果 |
| --- | --- | --- |
| 官方 GitHub（README 指向） | `https://github.com/SnowLuma/SnowLuma` | 页面连接被重置；GitHub API `https://api.github.com/repos/SnowLuma/SnowLuma` 返回 **404**；`git ls-remote https://github.com/SnowLuma/SnowLuma.git` 报 `remote: Repository not found.` |
| 官方 raw / 下载 | `https://raw.githubusercontent.com/SnowLuma/SnowLuma/v2.2.1/LICENSE`、`https://codeload.github.com/SnowLuma/SnowLuma/zip/refs/tags/v2.2.1` | 均返回 **404**（更早的 raw 请求超时）。 |
| AtomGit 镜像（本次主证据） | `https://atomgit.com/gh_mirrors/sno/SnowLuma`；raw LICENSE：`https://raw.atomgit.com/gh_mirrors/sno/SnowLuma/raw/main/LICENSE` | 页面 200；`git clone` 与按 tag 取到 v2.2.1 成功；raw LICENSE 可读，文本与 tag 内 `LICENSE` 的 git blob 相同。 |
| GitCode 镜像 | `https://gitcode.com/gh_mirrors/sn/SnowLuma` | 页面 200，`git ls-remote` 可访问（main 显示为较早快照 `87527cb…`）；本次未用它作为主证据。 |
| Gitee 镜像 | `https://gitee.com/ydd632184193/SnowLuma` | 页面 200，`git ls-remote` 可访问（main `db142db…`）；本次未用它作为主证据。 |

检索摘要中还出现“上游仓库已因律师函转 private，某仓库为存档 fork”的表述（来自第三方存档 fork 的描述）。该说法**未从官方公告或一手渠道核实**，只作为背景线索，不用于本报告的法律判断。

**取得快照**（全部只在临时目录）：

- 镜像 main HEAD：`f2ea3354f8bbe8672cbb4ae6a2b4e1fbeff44faf`，2026-11-07 19:49:06 +08:00，`chore(release): v2.4.2`；根 `package.json` 版本 2.4.2。
- 镜像 tag `v2.2.1`：`8ffd314260e9e2b6967eeca494d87aa5be046c34`，2026-10-27 17:28:27 +08:00，`chore(release): v2.2.1`；根 `package.json` 名称 `snowluma-monorepo`、版本 2.2.1；`packages/runtime/package.json` 为 `@snowluma/runtime@2.2.1`；`engines.node` 为 `^24.22.1 || >=26.12.1`，`packageManager` 为 `pnpm@11.25.0`，与本机包一致。
- 许可/文档 blob 比对：
  - `v2.2.1:EULA.md` 的 git blob = 本机 `D:\SnowLuma\EULA.md` 的 git blob = `59198c2498a965d1fa19ab684e792f3f4c3f4a04`；
  - `v2.2.1:PRIVACY.md` 的 blob = 本机 `D:\SnowLuma\PRIVACY.md` 的 blob = `ba0fd87feb2c2e23c872484507a7dceba08086cb`；
  - `LICENSE` 在 `v2.2.1` 与镜像 main HEAD 的 blob 都是 `dcf482d6a6fc7b2d153560ec6c84428758dae29a`（`git diff v2.2.1 HEAD -- LICENSE EULA.md PRIVACY.md` 为空），即至少自 2.2.1 到镜像 2.4.2，许可文本未变；
  - 本机上述 4 个原生文件与 tag 内对应文件 SHA-256 全相同，见 1.1。

**证据可信度**：许可文本来自第三方镜像，但“同版本号 + EULA/PRIVACY blob 与本机官方发行包逐字节一致 + 原生文件哈希一致 + 许可在 2.2.1 与 2.4.2 间未变”构成了较强的交叉印证。仍需注意：镜像理论上可被篡改或滞后；正式商用前建议向作者 `motricseven@foxmail.com` 确认并保留书面记录。

### 1.3 源码仓库顶层结构与关键模块（tag v2.2.1）

根为 pnpm monorepo（`private: true`，`type: module`），`packages/` 下共 14 个包，另含 `assets/`、`compat/`、`tools/`、`.github/` 和根文档。包内测试与源码同置；根有 `LICENSE`、`EULA.md`、`PRIVACY.md`，以及 `README.md`、`CONTRIBUTING.md`、`AGENTS.md`、`RoadMap.md` 等。

| 路径 / 包 | 作用（依据包自述、源码目录与 README） |
| --- | --- |
| `packages/runtime` | 发行清单 `@snowluma/runtime`，含 `launcher.bat`、`launcher.sh`、`check-node-version.cjs` 与 `native/` 下 **14 个预编译文件**（`snowluma-linux-*.node/.so`、`snowluma-win32-x64.dll/.node`、`websocket-*.node`、`ffmpeg/ffmpegAddon.*.node`）。自述“所有 native bindings 以独立 `.node` 发送”“有意不设运行时 npm 依赖”。这是官方发行包 `native/` 的源码仓库对应处。 |
| `packages/bridge` | QQ NT 桌面客户端生命周期桥：通过原生附加组件做 hook 注入（`injector.ts`）、按 PID 的 `HookSession`、`pipe-watcher` 进程发现、`qq-hook-client.ts`、`runtime-integrity.ts` 等。 |
| `packages/core` | 应用核心与编排：`src/bridge`（BridgeManager）、`src/webui`（认证、Totp、TLS、备份/恢复、存储管理、SSE/状态流、更新路由等 30 个文件）、`src/update`、`src/notifications`；包描述为“NTQQ packet sniffer with Node.js native addon”。 |
| `packages/protocol` | QQ 线路协议层（338 个文件）：身份映射（uid→uin，SQLite 持久化）、事件总线、入站 SSO 包→`QQEventVariant` 管线、msg-push 解码器、`element-builder`、highway 上传、OIDB 服务定义与封包等。 |
| `packages/proto-defs` / `packages/proton` | QQ/Lagrange 线路 protobuf 类型定义；`proton` 为编译期 protobuf 编解码生成器（包描述称 vendored from SnowLuma/protobuf-dsl）。 |
| `packages/onebot` | OneBot v11 适配层（184 个文件）：`src/actions`（message/group/friend/qzone 等）、`src/event-converter`、`src/network`（WS 服务端/客户端、HTTP 服务端/上报适配）、`src/modules`、`api-handler.ts`、`manager.ts`、`instance.ts`、`message-store.ts`、`media-store.ts` 等。 |
| `packages/websocket` | 自研 WebSocket 实现，经 `process.dlopen()` 加载 `packages/runtime/native/websocket-<platform>-<arch>.node`；`server.ts`、`client.ts`、`websocket.ts`、`native.ts`。 |
| `packages/sqlite` | 异步 SQLite 门面与原生加载器（`native.ts`、`driver.ts`、`layout.ts`）；发行时使用 `@appthreat/sqlite3` 预编译文件及附带许可。 |
| `packages/sdk`、`packages/mcp`、`packages/ui`、`packages/webui` | TypeScript SDK（OneBot HTTP/WS 客户端）；MCP 服务器；共享 UI 原子组件；WebUI 应用（194 个文件，含 components/pages/settings/overview/debug/logs 等页面）；四者的 package.json 许可均为 `SEE LICENSE IN LICENSE`。 |
| `packages/common` | 日志、hex、配置加载、环境、包发送等共享基础工具；`native-path.ts` 负责在捆绑发行包与工作区源码两种布局下定位原生文件。 |
| `compat/`、`tools/`、`.github/`、`assets/` | `qq.json` / `qq.schema.json` 兼容信息；`tools/release.mjs`、`bump-version.mjs`、`check-release-layout.mjs` 等发布/校验脚本；CI/发布 workflows；品牌与 README 素材。 |

**关键事实**：tag v2.2.1 仓库中未找到任何 `.c/.cc/.cpp/.h/.hpp/.rs/.gyp/CMakeLists.txt/Cargo.toml/binding.gyp` 等原生源码或原生构建定义；`packages/runtime/native` 里**只有预编译二进制**。源码仓库本身也 tracked 这些二进制，但“能克隆到”不等于获得复制/再分发许可——LICENSE §5 与 EULA §5 明确把它们排除/列为专有组件。`packages/common/src/native-path.ts` 的注释也区分“捆绑发行包与工作区源码各自拥有 native 输入”。

## 2. 两套许可的适用范围

| 文书 | 版本 / 日期 | 适用对象 | 与其他文书的关系 |
| --- | --- | --- | --- |
| `LICENSE`（SnowLuma Source-Available Non-Commercial License） | v1.0 · 2026-06-19 | 仓库中的**源代码与资源**（source code and assets），**排除** Native Addon 与第三方组件（§1）。 | 就源代码与资源而言以 `LICENSE` 为准（EULA §2.1、§2.5）；中英文冲突以中文为准；适用中国大陆法律（§10）。 |
| `EULA.md` | v1.1 · 生效 2026-07-21 | **官方发行包（二进制）** 及其中/依赖的专有组件、可执行文件、文档等；补充规定接受方式、可接受使用、免责、专有组件、终止、争议解决。 | EULA §2.3 明确它是针对官方二进制包的补充条款，**不扩大、替代或暗示**授予 `LICENSE` 未明确授予的权利；§2.5：源代码与资源按 `LICENSE`，官方发行包中的专有组件及二进制特有事项按 EULA；中英文冲突以中文为准（EULA 序言）。 |
| 第三方组件 | 各自许可 | `@appthreat/sqlite3`、FFmpeg addon、Jersey20 字体、Node.js 运行时，以及项目 README 提到借鉴的 LagrangeV2 / NapCatQQ 等。 | `LICENSE` §7 明确第三方代码与组件保留原许可；`EULA` §2.1 亦排除第三方组件。它们**不**随 SnowLuma 源码许可自动授权，须分别核对。 |

要点：只下载/阅读源码主要看 `LICENSE`；一旦使用或分发**官方二进制包**（尤其是其中的原生组件），同时受 `EULA` 约束；两者是互补而非二选一。第三方组件许可需另行检查。本机发行包**未随附** `LICENSE` 文件的瑕疵不改变 `LICENSE` 的适用（EULA §2.1 仍将其纳入引用）。

权利来源与范围按上表分层；但 EULA 中关于接受、可接受使用、终止、法律与争议的条款（§1.3、§4、§6、§7）也适用于使用官方发行包，不能因“只读源码”而忽略。另注意：**EULA §8 的更新条款只针对 EULA**；`LICENSE` v1.0 没有单方更新条款，若上游发布新版本应重新核对新文本。

## 3. 条款逐项摘要（与本次问题相关的行为）

### 3.1 `LICENSE` v1.0（源码与资源）

| 条款 | 规定要点 | 对行为的含义 |
| --- | --- | --- |
| 序言 | “This is NOT an open-source license as defined by the Open Source Initiative: it restricts commercial use and the public release of modifications.” 源码公开用于透明、学习与非商业自托管。 | 不能把 SnowLuma 当 MIT/ Apache 等开源代码使用。 |
| §1 定义 | “Software”指本仓库源码与资源，**不含 Native Addon 与第三方组件**；“Commercial Use / 商业用途”指主要为商业利益或金钱报酬的使用，包括但不限于出售/转售软件、基于本软件的付费托管/部署/代搭/代运营、并入付费产品或服务、以收费方式运行本软件对外服务；“Native Addon”指随软件提供的 SnowLuma 原生二进制组件（如 `snowluma-*.node`、`.dll`、`.so`），是独立专有组件，不在本许可内（见 §5）。 | 判断商业性不只看是否卖软件；付费部署/托管/代运营/收费服务也算。**免费也不自动等于非商业**：若主要为引流、获客或商业优势，按文义仍可能构成 Commercial Use。原生组件被排除在“Software”之外。 |
| §2(a) | 允许查看与学习软件（view and study）。 | **读源码、文档、理解协议被明文允许**；不能把“允许阅读”等同“允许复制表达”。 |
| §2(b) | 允许为个人或其他非商业目的使用与运行软件。 | 非商业运行、非商业自托管被明文允许。 |
| §2(c) | 允许为自己的非商业使用而修改软件。 | 私下、非公开、非商业的修改有明确空间；不包含公开发布或商业利用。 |
| §2(d)、§3(a)–(c) | 允许按 §3 条件再分发（原版或修改版）；必须**同时**满足：非商业；附带本许可完整文本；保留全部著作权、署名与声明且不得改动。 | 非商业再分发原版源码：条件允许，须附完整 `LICENSE`、版权/署名/声明原样保留。 |
| §3(d) | 公开发布修改版或衍生版须事先取得著作权人书面许可；为自己非商业使用而作的、不公开的修改则允许。 | 公开 GitHub fork 修改版（即使免费/非商业）也须事先书面许可；私下非公开修改自用允许。**该句的“own use”只授权修改，不是向朋友再分发的授权**；见 §4 矩阵的保守标注。 |
| §4(a) | 未经事先书面授权，禁止以任何形式商业使用本软件。 | 商业用途须书面授权，未获授权禁止。 |
| §4(b) | 未经事先书面授权，不得基于本软件开发、发布或分发另一个项目。 | 影响最大的一条：把 SnowLuma 代码拿去改写/翻译进 SurfCore 或作为 SurfCore 基础并发布/分发，须书面授权；是否“based on”取决于事实，clean-room 隔离是降低风险的关键。**条文没有商业/公开限定**，“develop”按文义也可能覆盖尚未发布的另一项目；为本人非商业使用而研究/私下修改 SnowLuma 本身有 §2(a)–(c)、§3(d) 支持，但把源码搬入另立的 SurfCore 项目后，尤其准备发布/分发时，不能稳妥按“own use”处理。 |
| §4(c) | 不得移除、遮蔽或更改任何著作权、署名、许可或声明。 | 保留声明是硬义务，不能只写一句“基于 SnowLuma”。 |
| §5 Native Addon | 原生附加组件为专有且不在本许可内，仅以随软件分发的预编译二进制形式提供；除按上文允许的非商业用途“以其随附形式运行”外不授予任何权利；尤其不授予逆向、复制、修改、单独再分发或再许可的权利。 | **native 不可复制/修改/逆向/单独再分发/再许可**；只能随官方软件、按其提供形式、非商业运行。 |
| §6 额外授权 | 任何本许可未授予的用途（包括商业使用及公开发布衍生作品）均须事先取得著作权人书面许可（联系邮箱见文首）。 | 兜底条款；不要依赖“没明说禁止”。 |
| §7 第三方组件 | 第三方代码与组件遵循各自原始许可。 | SQLite 预编译、FFmpeg addon、字体、Node 等另看各自许可。 |
| §8 终止 | 任何违反本许可的行为自动终止依本许可获得的权利。 | 违反后继续用/分发有侵权风险。 |
| §9–§10 | 按“现状”不担保；适用中国大陆法律（不含冲突法）。 | 风险与争议解决条款。 |

### 3.2 `EULA` v1.1（官方二进制包 + 专有组件）

| 条款 | 规定要点 | 对行为的含义 |
| --- | --- | --- |
| §1.1、§1.3 | “本软件”指 SnowLuma 及官方发行包，包括可执行文件、原生模块（`snowluma-*.node`）、文档及相关组件；下载/安装/运行/使用即视为同意，不同意则不得使用并删除全部副本。 | 使用官方二进制包即接受 EULA。 |
| §2.1–§2.5 | 源码与资源（不含 §5 专有组件及第三方组件）按 `LICENSE` 授权；EULA 是**官方发行包（二进制）的补充条款**，不扩大/替代/暗示任何 `LICENSE` 未授予的权利；专有组件仅按 §5 与 LICENSE 第 5 条使用；源代码范围以 `LICENSE` 为准，官方包专有组件及二进制特有事项以 EULA 为准；另行签署/出具的书面授权仅在其明确约定的主体、用途、范围、数量、期限内优先适用。 | 不能从 EULA 推出“可以复制 native”；也不能用 EULA 限制 LICENSE 已赋予的权限。书面商业授权必须看清范围。 |
| §3.1–§3.2 | 与腾讯/QQ 无隶属、合作、授权或背书；除非事先取得书面商业授权，本软件仅供 `LICENSE` 允许的个人或其他非商业用途使用，包括学习、研究、技术互操作与非商业自托管。 | 官方二进制包也只允许非商业用途；不得暗示 SnowLuma 或腾讯背书。 |
| §3.3、§4 | 须自行确保符合法律及所接入平台规定（包括 QQ 用户协议）；不得用于违法犯罪、未经授权访问/干扰系统、垃圾骚扰欺诈、侵犯隐私/知识产权、违反平台服务条款等。 | 许可之外还有平台条款与可接受使用限制；该研究不评价 QQ 协议风险。 |
| §5.1–§5.2 | 专有组件包括但不限于 `snowluma-*.node`、`snowluma-*.dll`、`snowluma-*.so` 及其中可能的授权、激活或技术保护措施；不属于源码许可范围，仅以预编译形式提供，**不授予其源代码权利**。 | `websocket-*.node` 由 SnowLuma 的 websocket 包加载，应按专有组件保守对待（两份许可未点名它，归属待确认；但仓库里没有其源码）。 |
| §5.3 | 除强制法明确允许外，不得对专有组件逆向工程、反编译、反汇编，也不得规避、破解、绕过其授权或激活机制。 | 不要分析/提取 `.node/.dll` 实现；不要试图绕过许可/激活。 |
| §5.4 | 除事先书面授权外，仅可为 `LICENSE` 允许的非商业用途、以专有组件随本软件提供的形式运行该组件；不得复制、修改、单独再分发或再许可；将其并入**第三方安装包或 Docker 镜像**、通过**自动化脚本部署**、或用于任何商业用途，**均须事先书面授权**。 | 这是“打包进 SurfCore/一键包/Docker/自动部署脚本”的直接障碍，即使不收费也需书面授权；纯手动、原样、非商业自用运行可以。 |
| §6 终止 | 违反 EULA 或 LICENSE，相关授权按各自条款自动终止；终止后应停止使用官方发行包并删除其中的专有组件；源码与资源的后续处理依 LICENSE。 | 违规后果分别计算。 |
| §7、§8 | 适用中国大陆法律（不含冲突法），争议先协商，不成向有管辖权的人民法院起诉；EULA 可更新并随发行包发布，更新生效后继续使用视为接受。 | 版本可能变化，后续版本须重新核对。 |

### 3.3 关键原文摘录（少量引用，逐条核对自取得的文本）

> **LICENSE 序言**：“This is NOT an open-source license as defined by the Open Source Initiative: it restricts commercial use and the public release of modifications.”

> **LICENSE §2(a)–(d)**（原文分项）：“view and study the Software; … use and run the Software for personal or other Non-Commercial purposes; … modify the Software for Your own Non-Commercial use; … redistribute the Software under the conditions in Section 3.”

> **LICENSE §3(d)**：“PUBLIC release of a modified or derivative version requires the prior written permission of the copyright holder. Private, non-public modifications for Your own Non-Commercial use are permitted.”

> **LICENSE §4(b)**：“You may not develop, publish, or distribute another project based on the Software without the prior written authorization of the copyright holder.”

> **LICENSE §5**：“The Native Addon is proprietary and is NOT covered by this License. It is distributed only as a precompiled binary bundled with the Software. No rights are granted to it other than to run it as bundled for the Non-Commercial use permitted above; in particular, no right to reverse engineer, reproduce, modify, redistribute separately, or relicense it is granted.”

> **LICENSE §6**：“Any use not granted by this License — including Commercial Use and the public release of derivative works — requires prior written permission, which must be requested from and granted by the copyright holder (Contact above).”

> **EULA §2.5**：“就源代码与资源的许可范围而言，以 `LICENSE` 为准；就官方发行包中的专有组件及二进制特有事项而言，以本协议为准。另行签署或出具的书面商业授权，仅在其明确约定的主体、用途、范围、数量及期限内优先适用。”

> **EULA §3.2**：“除非事先取得书面商业授权，本软件仅供 `LICENSE` 允许的个人或其他非商业用途使用，包括学习、研究、技术互操作与非商业自托管。”

> **EULA §5.3**：“除适用法律强制性规定明确允许外，您不得对专有组件进行逆向工程、反编译或反汇编，亦不得规避、破解或绕过其授权或激活机制。”

> **EULA §5.4**：“除事先取得著作权人的书面授权外，您仅可为 `LICENSE` 允许的非商业用途，以专有组件随本软件提供的形式运行该组件；不得复制、修改、单独再分发或再许可该组件。将其并入第三方安装包或 Docker 镜像、通过自动化脚本部署，或者将其用于任何商业用途，均须事先取得书面授权。”

## 4. 合规矩阵（未另行取得书面授权时）

| 场景 | 判定 | 依据（条款 / URL） | 边界与说明 |
| --- | --- | --- | --- |
| **SurfCore 自行实现**：仅依据公共协议规范、公开文档与独立行为观察，不复制 SnowLuma 代码/素材 | ✅ **允许**（独立实现本身不触发 SnowLuma 许可；SurfCore 可自行选择发布/商业方式） | SnowLuma `LICENSE` 约束的是对 SnowLuma “Software”的使用；§2(a) 学习自由；清洁实现不属其衍生作品 | 必须真正独立；若读源码后照抄结构/表达，或把文档/素材复制进仓库，则不再是“独立实现”，落入下面各行。独立实现不豁免 OneBot/QQ 平台、商标、其他第三方许可。 |
| **查看 / 学习** SnowLuma 源码与文档（合法取得副本） | ✅ **允许** | LICENSE §2(a)“view and study”；§2(b) 非商业使用；EULA §2.3 不缩减 LICENSE 权利 | 只能用于学习；不得复制表达、素材或 native；不得把学习用于公开发布衍生或基于其开发/发布另一个项目（§3(d)、§4(b)）。 |
| **参考 SnowLuma 公开源码/文档后自行写**（行为级借鉴，不复制代码/素材） | ⚠️ **条件允许**（建议 clean-room；有 §4(b) 解释风险） | §2(a) 学习；§3(d) 公开修改/衍生需许可；§4(b)“another project based on the Software”需书面授权（不以商业/公开为前提） | “参考”和“改编”界线是事实问题。两个人分工（读的人写规格、写的人不看源码）比同一个人读完再写更可辩护；个人开发者最稳是只读公开文档/标准、不读其源码。clean-room 是风险缓释，不是法律豁免。 |
| **复用其实现代码**：复制、翻译、逐行改写、vendoring、把其协议类型/测试/文档原文并入 SurfCore | 📝 **需书面授权**（未获授权不要复制并发布/分发） | §2(c) 仅限自己非商业使用而修改；§3(d) 公开修改/衍生需许可；§4(b)（不以商业/公开为前提）、§4(c)；§6；商业使用另加 §4(a) | 私下、非公开、纯为自己非商业研究 **SnowLuma 本身**而修改，§2(c)/§3(d) 有有限空间；把代码搬进另立的 SurfCore 项目（尤其准备发布/分发）不能稳妥按“own use”处理：§4(b) 的“develop”按文义也可覆盖尚未发布的另一项目。删除版权声明违反 §4(c)。 |
| **fork 后打包给朋友**（纯源码、非商业、非公开） | ⚠️ **条件允许（仅未修改原版源码）**；修改版私下给朋友 → **未明文授权，需事先书面确认** | §2(d)、§3(a)–(c)：非商业、附完整 LICENSE、版权/署名/声明原样保留 | 原版未修改源码非商业再分发条件明确。**修改版**私下给朋友：§3(d) 第二句只明文允许“为你自己非商业使用”的私下修改，授权的是修改而非再分发；§2(c) 同样限于 own use。字面上或可争辩 §3 总起句+§2(d) 可覆盖确实非公开、非商业的情形，但朋友可继续转发时“非公开”难控，不是稳妥依据；先书面确认/取得授权。 |
| **原样转发完整官方包给朋友**（非商业、整包不改动） | ⚠️ **未明文允许，也未被点名禁止；保守需事先书面确认** | LICENSE §1、§2(d)、§3（再分发对象“Software”不含 Native Addon）；EULA §2.3、§5.4 | EULA §5.4 只授权按随附原样运行，并禁止“单独再分发”（redistribute it separately）；整包原样转交不属“单独”因而未明确禁止，但 EULA §2.3 不默示授予任何权利。先书面确认；如获准，应整包原样、限非商业、不抽出/单独转发 native、不放进第三方安装包/Docker/不自动脚本部署。 |
| **fork / 一键包内含官方二进制或 native** 分发，或并入第三方安装包 / Docker 镜像 / 自动化脚本部署 | 📝 **需书面授权**（未获授权禁止复制/打包） | LICENSE §5；EULA §5.1–5.4（尤其“不得复制、修改、单独再分发或再许可”“并入第三方安装包或 Docker 镜像、通过自动化脚本部署……均须事先取得书面授权”） | native 无源码许可；即使不收费也要书面授权。不要从 `D:\SnowLuma\native` 复制到 SurfCore 或任何第三方安装包/镜像。 |
| **公开发布修改版 / 衍生版**（含公开 GitHub fork、公开补丁、公开 Docker 镜像中的 SnowLuma 代码） | 📝 **需书面授权**（未获即禁止） | §3(d)、§6；若属于 §4(b) 的“another project based on the Software”再叠加 §4(b)；EULA §2.2 | 即使免费、非商业的公开修改/衍生也须事先书面许可；§4(b) 独立于商业性/公开性。若只是把未修改原版源码公开再分发，则走 §3(a)–(c) 条件。 |
| **商业发布 / 商业使用**：收费软件、付费托管、部署、代搭、代运营、并入付费产品或收费服务等 | 📝 **需书面授权**（未获即禁止） | §1“Commercial Use”定义、§4(a)、§6；EULA §2.2、§2.5、§3.2 | 仅对 SnowLuma 代码/原生组件及其衍生适用；真正独立实现的 SurfCore 商业发布不因此需 SnowLuma 授权。授权仅限其明确约定的主体、用途、范围、数量、期限（EULA §2.5）。 |
| **仅非商业运行官方二进制包**（不改造、不打包、不转交） | ✅ **允许** | LICENSE §2(b)；EULA §2.2、§3.2 | 手动原样运行的自托管。若改为 Docker 镜像/自动化脚本部署 native，或改造后再分发，则 EULA §5.4 需书面授权。 |
| **内置 native 组件**（`snowluma-win32-x64.dll/.node`、`websocket-*.node` 等）到 SurfCore / 第三方安装包 | ⛔ **禁止**（除事先书面授权） | LICENSE §5；EULA §5.1–5.4 | 只能作为官方软件随附的预编译组件、按非商业用途原样运行；不得复制、修改、单独再分发、再许可、逆向。**不要从 D:\SnowLuma\native 拷入 SurfCore 发行包。** |

> 矩阵中“需书面授权”均指**事先**向著作权人取得书面许可（`motricseven@foxmail.com`）；邮件询问不等于取得许可。`§4(b)` 禁止的是未经书面授权“develop, publish, or distribute another project based on the Software”，不限于商业或公开发布；是否构成“based on”取决于事实，clean-room 只降低风险，不是法律豁免。

## 5. 对“自己写一个功能对等 QQ 后端”的合规建议

### 5.1 能读源码理解协议吗？

**能，但仅限“查看与学习”。** `LICENSE` §2(a) 明文授予 view and study；§2(b) 允许非商业使用/运行。EULA §5.3 的禁止逆向只针对**专有组件**（`.node/.dll` 等原生二进制），不等于禁止阅读其公开的 TypeScript 源码。但“读”不能变成“抄”或“基于它做另一个项目”：

- **个人开发者最稳路线**：不读 SnowLuma 源码，只读公开的 OneBot v11 规范、公开协议文档、SnowLuma 公开文档的 API 行为说明，并通过黑盒运行观察 OneBot 输出（运行官方包用于非商业研究也被 §2(b) 允许）。这样能最大程度避免 §4(b) 的“based on the Software”争议。
- **如果已读/要读源码**：把阅读所得限制在**事实、协议字段、状态机、接口行为和边界用例**，不要保留/复制代码片段、注释、测试夹具、内部命名体系；并将阅读记录与实现过程分开留痕（见 5.2）。`LICENSE` §2(a) 允许读，不等于 §4(b) 允许据此发布“另一个基于它的项目”。特别注意：**§4(b) 不要求商业或公开**——“develop”按文义也可能覆盖尚未发布的另立项目；一旦把源码复制/改写进 SurfCore 开发，不能稳妥按“own use”处理。
- **不要对 native 做逆向**：不反编译、反汇编、解包、提取 `snowluma-*.node/.dll` 的内部实现或协议；EULA §5.3 明确禁止。即使绕过 native 直接逆向其通信，也建议咨询律师并核对 QQ 平台条款（EULA §3.3、§4(e)）。
- **文档本身也是 Software assets**：阅读、参考事实可以；整段翻译/复制 SnowLuma 文档进 SurfCore 发行包属于复制/再分发，需遵守 `LICENSE` §3 甚至 §3(d)/§4(b)（若公开衍生/另一项目须书面授权）。

### 5.2 Clean-room 操作清单

1. **来源白名单**：OneBot v11 官方规范、公开协议文档、QQ 公开开发者文档、SnowLuma 公开文档（仅阅读）、独立黑盒测试观察。每个设计决定记录来源 URL/日期，不记录可复制的代码。
2. **角色隔离**：研究者（可以读 SnowLuma 源码）只产出**行为规格**：协议字段、消息格式、边界行为、错误码、动作目录、事件序列；实现者只看该规格与公开规范，**不看** SnowLuma 源码、打包后的 `index.mjs`、测试、注释。若只有你一个人，更推荐“不读源码”的路线；先后读源码再“凭记忆重写”的隔离最弱。
3. **禁止“伪独立”**：不逐行翻译、不改名重排、不转译打包产物、不把其类型定义/测试用例/文档/注释整段搬进来；不复制其 UI 排版、图标、文案、字体文件、数据库 schema 原文、protobuf 定义文件。独立重新推导。
4. **留痕**：在开发文档记录咨询的 SnowLuma 版本/tag（本次为 `v2.2.1`，commit `8ffd314…`；后续若看新版本另记）、阅读日期、仅看的文件清单与用途、实现者名单、设计来源。提交前用文件哈希/检索检查仓库内没有 SnowLuma 源码或素材。不要把本报告之外的参考源码放进 SurfCore 目录；参考副本只留 `%TEMP%`。
5. **第三方来源独立核对**：SnowLuma README 自己写明“项目参考了 LagrangeV2 的协议定义与 NapCatQQ 的实现思路”。SurfCore 若参考这些项目，须分别核对其许可证与归属声明；SnowLuma 的许可不能替它们授权。
6. **不确定就隔离**：任何具体文件“能不能借一点”都按“不能”处理，改为从标准/行为文档重写；如果确实必须复用 SnowLuma 代码，先取得书面授权再并入仓库。
7. **不要用 SnowLuma 名称/Logo 暗示关联**：EULA §3.1 明确 SnowLuma 与腾讯/QQ 无隶属或授权关系；`assets/brand`、logo、mascot 等素材受 `LICENSE` 约束且不得暗示背书。SurfCore 可写“兼容 OneBot v11”，不要命名为 SnowLuma 或使用其图标。

> 说明：clean-room 是证明独立创作、降低“based on”风险的行业方法，不能保证在诉讼中必然排除 §4(b) 的解释争议。若计划商业化或大规模公开发布，建议让熟悉中国版权/合同法的律师审阅最终材料；希望获得确定许可时，直接向作者申请书面授权最稳妥。

### 5.3 资产清单：不要直接拷入 SurfCore 发行包

| 资产 | 处理 | 依据 / 说明 |
| --- | --- | --- |
| `native\snowluma-win32-x64.dll`、`native\snowluma-win32-x64.node` 及 Linux `.node/.so` | **不拷贝**（除非事先书面授权） | LICENSE §5；EULA §5.1–5.4：专有组件，仅按非商业用途原样运行；不得复制/修改/单独再分发/再许可/逆向。 |
| `native\websocket-win32-x64.node` 及各平台 `websocket-*.node` | **不拷贝**（确认前按专有组件保守处理） | 由 SnowLuma 的 `packages/websocket` 加载（`src/native.ts` 通过 `process.dlopen` 加载）；两份许可未点名，归属待确认，但仓库里没有其源码、不能假定可用。 |
| `native\ffmpeg\ffmpegAddon.win32.x64.node`、`native\sqlite\...\@appthreat+sqlite3.node`、`LICENSE.sqlite3` | **不拷贝**；如需使用另行合规 | 第三方组件适用各自许可（LICENSE §7）；SQLite 有附带许可，FFmpeg 插件许可本题未核查，不能假定可用。 |
| `index.mjs`（12.2 MB 打包产物）、`packages/` 下 TS 源码/测试/类型定义/protobuf 定义/脚本、`LICENSE`/`EULA`/`PRIVACY`/文档原文 | **不拷贝进 SurfCore** | 均为 SnowLuma 的 Software/资产，受 `LICENSE` 约束；复制进另一项目并发布/分发可能触发 §3(d)/§4(b)。 |
| `client/` 全部构建资源（JS/CSS/HTML）、`client/logo.png`、`client/favicon.svg`、`client/icons.svg`、`client/assets/Jersey20-*.ttf`、`packages/ui`、`packages/webui/src` 的 UI 素材/代码、`assets/brand`、`assets/readme` 的 logo/mascot/svg | **不拷贝** | Software assets under LICENSE；UI 整体复用可能构成衍生；品牌标识还涉及商标/暗示背书。Jersey20 字体单独适用 SIL OFL 1.1，即使复制单个字体文件也要遵守 OFL 的声明/命名等要求——但最佳做法是不拷。 |
| `node.exe` | **不作为 SurfCore 自有资产直接拷** | Node.js 运行时，MIT 许可（需保留其 LICENSE/NOTICE）；与 SnowLuma 源码许可不同。只在确有分发需要并按 Node 许可附声明时打包。 |
| `LICENSE` / `EULA.md` / `PRIVACY.md` | 不冒充 SurfCore 自己的许可/隐私政策；在符合 §3 的再分发场景须**完整附上对应文本** | 若你合法再分发 SnowLuma 源码：完整 `LICENSE` 必须随附（§3(b)）；若分发给有书面授权的二进制包：同时遵守 EULA 及授权范围。不得裁剪/改写。 |

### 5.4 分享给朋友：怎样不触发分发条件

- **“免费/朋友之间”不自动等于“非商业”**：按 §1 的宽定义，若主要为引流、获客或商业优势，仍可能构成 Commercial Use；不要把免费分享当成商业合规的挡箭牌。
- **首选**：朋友各自从官方渠道（GitHub Releases / 官方文档站）获取 SnowLuma 并自行安装；SurfCore 只发你自己的代码。跨进程通过 OneBot v11（WebSocket/HTTP）或公开文档 API 对接，不把 SnowLuma 的 SDK 包/类型/任何 native 文件打进 SurfCore 发行包。这样 SurfCore 与 SnowLuma 在版权上是独立程序，SnowLuma 许可不会覆盖 SurfCore 自身。
- **只分享未修改的原版源码 fork**：非商业；附完整 `LICENSE`；保留所有版权、署名、声明且不改动（§3(a)–(c)）；保持非公开（不要发公开仓库/公开下载）；不改名为“SurfCore”并当成另一个项目发布。这是 §2(d)+§3 下明确可走的源码再分发路径。
- **分享修改版源码给朋友**：**属未明文授权的灰区**。§3 开头允许“modified or unmodified”在满足条件时再分发，但 §3(d) 只明文写了“private, non-public modifications for Your own Non-Commercial use are permitted”（为你自己非商业使用而作的、不公开的修改）；§2(c) 也限于 own use。字面上或可争辩：若确实非公开、非商业且满足 §3(a)–(c)，可落入 §2(d)+§3 框架；但朋友可继续转发时“非公开”难控，且若被认定为“另一个项目”还会落入 §4(b)。保守按“未明文授权”处理：先取得事先书面确认/授权，否则只分享原版源码或请朋友自行从官方渠道获取。
- **不要做**：把 `D:\SnowLuma` 的完整文件夹（含 `native`）压缩成“一键包”给朋友；把 `native` 放进 SurfCore 安装器/Docker 镜像/自动部署脚本；公开发布修改版/衍生版。EULA §5.4 对上述打包/部署方式要求事先书面授权，`LICENSE` §5 也禁止复制/单独再分发原生组件。
- **想打包给朋友又想要授权**：向 `motricseven@foxmail.com` 写明主体、用途（非商业社区/朋友分发）、范围（源码/二进制/native）、渠道（安装包/Docker/自动脚本）、数量与期限；`EULA` §2.5 要求书面授权仅在其明确约定的范围内生效。**发出请求不等于取得许可**，先拿到明确书面同意再分发。

### 5.5 NOTICE / 许可声明清单

| 情形 | 必须/建议保留 |
| --- | --- |
| **SurfCore 不含 SnowLuma 代码、二进制或素材**（推荐） | 法律上无需附 SnowLuma `LICENSE`/`EULA`；建议在 `NOTICE`/README 写明“SurfCore 未包含 SnowLuma 源码、二进制或素材；协议兼容性依据公开 OneBot v11 规范独立实现”，并保留 SurfCore 自身全部第三方依赖的许可证。 |
| **经授权再分发 SnowLuma 源码衍生版** | ① 随附 `SnowLuma Source-Available Non-Commercial License` v1.0 **完整文本**（不是只给链接）；② 保留全部著作权、署名、许可与声明且不得改动（§3(c)、§4(c)）；③ 保留各 package.json 的 `SEE LICENSE IN LICENSE` 等原字段；④ 修改处如实标注（良好实践，且授权文件可能要求）；⑤ 必须已取得 §3(d)/§4(b)/§6 要求的书面授权并存档；⑥ 若同时分发二进制包，附 `EULA.md`，并遵守 §5 与授权范围。 |
| **经书面授权分发含 native 的二进制包** | 除上述外，附 `EULA.md`、PRIVACY 及授权文件；按授权限定的主体/用途/范围/数量/期限执行（EULA §2.5）；不删除/不混淆原声明。没有书面授权就不做。 |
| **分发第三方组件**（SQLite、FFmpeg addon、Jersey20 字体、Node.js） | 按各自许可附版权/许可文本（如 SQLite 的 `LICENSE.sqlite3`、字体的 SIL OFL 文本与保留字体名要求、Node 的 LICENSE）。本次未逐一完成这些第三方审计；在拷贝前单独核对。 |
| **仅通过 OneBot v11 协议与用户自行安装的 SnowLuma 互操作** | SurfCore 无需包含 SnowLuma 许可；保留 SurfCore 自身依赖许可即可。SnowLuma 用户自身仍受其 `EULA`/`LICENSE` 约束。 |
| **名称/背书** | 不要使用 SnowLuma 的 logo/品牌素材或名称暗示关联；EULA §3.1 明确 SnowLuma 与腾讯/QQ 无隶属、合作、授权或背书关系。 |

**底线**：如果最终选择合法再分发 SnowLuma 源码，`LICENSE` §3(b) 的“完整文本”与 §3(c)/§4(c) 的“声明原样保留”是并列硬条件，缺一不可。SurfCore 独立实现路径下，不要在 SurfCore 的 LICENSE 中声称 SnowLuma 代码是 MIT/Apache 等；SnowLuma 既不是 MIT 也不是开源许可。

### 5.6 如果未来想公开或商业化

1. **先分清资产**：列出准备发布的内容中是否有 SnowLuma 的源码/文档/测试/素材/native。完全独立实现 → 不受 SnowLuma 限制；有任何复用 → 按矩阵申请书面授权。
2. **联系作者**：`LICENSE` §6 与 EULA §2.5 指向 `motricseven@foxmail.com`；说明主体、用途、范围、数量、期限。保留书面许可原文；口头/自动回复不等于授权。
3. **不要先公开后补授权**：§3(d)/§4(b)/§4(a) 均要求“事先”书面许可；先发布即已违反，§8 会自动终止授权。
4. **版本复核**：EULA §8 允许更新（仅 EULA；`LICENSE` v1.0 无单方更新条款）；在发布前复核当时最新版本的 `LICENSE`/`EULA` 与对应提交。本次仅核实到镜像 2.4.2 的 `LICENSE` 未变。

## 6. 不确定项与待确认

1. **官方仓库状态未获一手确认**：2026-12-20 在本机官方 GitHub API/raw/codeload 返回 404、git 报 `Repository not found`；搜索摘要关于“因律师函转 private/存档 fork”的说法未核实。镜像（AtomGit/Gitee/GitCode）均不是官方发布渠道；本次以版本、文档 blob 与原生文件哈希交叉印证其 2.2.1 一致性，但正式商用前建议向作者确认。
2. **本机发行包缺失 `LICENSE`**：`D:\SnowLuma` 中未见根许可文本，而 `package.json` 与 EULA §2.1 都指向它。这属于上游通知瑕疵，不构成放弃权利；若仅非商业自用，建议自行保存一份从源码取得的 `LICENSE` 以便核对；若要再分发，务必确认应附的完整文本与授权范围。可向作者反馈发布包应包含 `LICENSE`。
3. **`§3(d)` 私下再分发修改版的解释空间**：条文明确列出“公开修改/衍生须书面许可”，并明确“为你自己非商业使用而作的私下修改允许”；对“把修改后的 fork 私下给朋友”没有单独明文。§3(d) 第二句授权的是“修改”，且限于 own use，并非再分发授权；§3 总起句+§2(d) 是否覆盖确实非公开、非商业的转交存在争议，不能作为稳妥依据。保守按“未明文授权、需事先书面确认”处理；不要把“朋友”当作自动豁免。
4. **`§4(b)` 的“another project based on the Software”范围较宽**：条文没有商业或公开限定，“develop”按文义也可能覆盖尚未发布的另立项目；是否涵盖“读过源码后独立重写”取决于具体事实与解释，`§2(a)` 又明确允许学习。本报告建议 clean-room 并保留记录，但这不是法律保证。若拟公开或商业化发布，建议向作者取得书面确认或由律师评估。
5. **原生组件范围的边界**：`websocket-*.node` 虽不叫 `snowluma-*`，但由 SnowLuma 的 websocket 包通过 `process.dlopen` 加载；许可条文未点名它，归属需确认，确认前应按专有组件保守处理、不拷贝。FFmpeg addon、`@appthreat/sqlite3` 属第三方，需独立许可审计。此次未对它们做法律核查。
6. **本报告不是法律意见**：仅基于 2026-12-20 取得的 v2.2.1 本机包、镜像文本及文义分析；许可适用中国大陆法律（LICENSE §10、EULA §7）。若发生争议或大额商业投入，请咨询执业律师；若需要确定性许可，请直接联系作者。

## 附录：本次核查的参考文件位置

- 本机安装（只读）：`D:\SnowLuma\EULA.md`、`D:\SnowLuma\package.json`、`D:\SnowLuma\release.json`、`D:\SnowLuma\PRIVACY.md`、`D:\SnowLuma\native\`、`D:\SnowLuma\client\assets\Jersey20-OFL-BxUDuBBp.txt`。
- 临时参考副本（不在 SurfCore 仓库/发行包）：
  - `%TEMP%\snowluma-src-ref`：AtomGit 镜像的浅克隆（main HEAD 2.4.2、tag `v2.2.1`，`LICENSE` v1.0 完整文本；`.git` 可用于复现 blob 比对）。
  - `%TEMP%\snowluma-v2.2.1`：`git archive v2.2.1` 解出的只读源码树（含 `LICENSE`、`EULA.md`、`packages/` 等）。
  - `%TEMP%\snowluma-local-ref`：本机 `EULA.md`/`PRIVACY.md` 的副本（用于 blob 比对）。
- 许可原文在线入口：`https://raw.atomgit.com/gh_mirrors/sno/SnowLuma/raw/main/LICENSE`（与 v2.2.1 的 `LICENSE` 同 blob `dcf482d6…`）；版本入口 `https://atomgit.com/gh_mirrors/sno/SnowLuma/tree/v2.2.1`。
- 本次核查未修改任何生产代码；SurfCore 仓库内本次任务仅新增本报告文件。
