# ⚠️ 开发版本声明：SurfCore-X 仍处于开发阶段

> [!WARNING]
> **本仓库 `app` 分支当前仍是开发版本（`3.0.0`），并非稳定版。** 功能、接口、配置和打包方式都可能继续调整，请仅用于测试与体验；稳定使用请等待正式发布。

# SurfCore-X

| 项 | 值 |
| --- | --- |
| 版本 | `3.0.0` |
| 许可 | MIT（见 [LICENSE](LICENSE)） |
| 基线 | 上游 SurfCore `0.8.9`（最新稳定版；`0.8.10`/`0.8.11` 只有 pre-release / dev 标签）的目录约定 + 本分支模块化重构 |

> **2.3.0 摘要**：顶部标签只保留核心项（概览 / 角色 / 目的 / QQ / 陪伴 / 唤醒 / 模块配置 / 能力总览 / Token 额度 / 全部参数 / 诊断）；语音、B站、观看历史、记忆、Minecraft 的界面全部收进「模块配置」页，用页内选择器切换，模块再多也不挤顶部。设置页仍是整页布局 + 吸顶栏。完整逻辑见 [case](docs/cases/2026-12-13-module-config-hub.md)。

> **基于SurfCore开发的模块化QQ养鱼终端。**
>
> **SurfCore-X 是基于 [SurfCore](https://github.com/Mieksido/surfcore) 开发的非官方分支**（upstream MIT，作者 `Derpyu520 and qq-bridge / QSH contributors`）。
> 完整来源与改动声明见 [NOTICE.md](NOTICE.md)；许可仍是 [MIT](LICENSE)。
>
> 📌 **本文写法**：只写「和上游不一样的地方」。上游已有的功能不在这里复述（要看功能说明去上游仓库），本分支的重点是**模块化**——所以下面第 1 节讲模块，之后的安装/配置只讲「和上游不同的那几步」。

[English](README.en.md) ｜ [安装](docs/guides/INSTALL.md) ｜ [模块系统](docs/guides/MODULES.md) ｜ [文档索引](docs/README.md) ｜ [版权与来源](NOTICE.md)

---

## 这份分支和上游有什么不一样

| 方向 | 上游 SurfCore | SurfCore-X |
| --- | --- | --- |
| 架构 | **上游**：语音 / B站 / 记忆 的 handler 全塞在插件内核 `lib/index.js`（约 200 KB / 4000 行） | **本分支：全部拆成可装卸模块**（`plugins/SurfCore-X/modules/builtin/*`），内核降到 3592 行，`handleVoice`/`handleBili`/`handlePet`/`handleMc` 定义数 = 0，只剩 QQ 收发、身份、会话、配置 |
| 模块能力 | 无 | 自带开关、配置表单、状态路由、工具声明、`registerTool`、超时与熔断、目录内安装/卸载 |
| 设置页 | 固定标签，功能越多顶部越挤 | 顶部**只留核心标签**；模块自己的设置页（语音 / B站 / 观看历史 / 记忆 / Minecraft）收进一个「模块配置」标签，页内选择器切换 |
| 工具暴露 | 只能用手写死的工具 | 模块可自带 MCP 工具（经 `mcp-modules` 暴露给模型），工具表热刷新 |
| 文档 | — | 每个改动都有 `docs/cases/*.md`，坑记在 `docs/PITFALLS.md` |

上游的改动照常可以合过来；模块化改造只动「逻辑放哪」，没改协议与数据结构。

---

## 模块化：本分支第一优先级

> 一句承诺：**核心永远在，其余全部可装卸。**
> 核心只有 QQ 收发、身份校验、会话、配置读写；语音 / B站 / 记忆 全都是模块，各自住一个目录，装、卸、替换都不动核心一行代码。

### 分层

```
┌─ 核心  plugins/surfcore/lib/index.js ─────────────────────┐
│ QQ 收发 · 身份校验 · 会话 · 配置读写 · 路由闸门/鉴权        │  永远在，不随模块变化
└──────────────────┬────────────────────────────────────────┘
                   │  ctx（按权限裁剪的能力）  事件（唯一横向通道）
     ┌─────────────┼──────────────┬──────────────┬────────────┐
   voice          bili         memory        你的模块
     └── modules/builtin/<id>/  或  ~/.dsh/surfcore/modules.user/<id>/ ──┘
```

模块之间**不互相 import**，只通过事件说话；核心不知道模块里有谁，模块也拿不到核心的私有状态。

### 四个内置模块（全部可卸载）

| 模块 | 默认 | 接管什么 | 停用后 |
| --- | --- | --- | --- |
| `voice` | 开 | 语音合成、语音库、字数与频率上限 | `/api/voice*` 返回 `409 module.disabled`，`qq_send_voice` / `qq_list_voices` 被工具守卫拒绝 |
| `bili` | 开 | B站记忆同步、动态、评论、直播、观看历史 | 同上 |
| `memory` | 开 | 记忆卡、身份对齐、隐私复检 | 同上 |
| `qq-extra` | 开 | QQ 动态、群管理（禁言 / 踢人 / 群名片 / 入群申请）、资料与好友 | 同上，且这些工具标 `ownerOnly` |

> **已知限制：AI 发语音默认关闭。** 语音引擎（本地 voxd / edge）与语音库都就绪之后，仍要在设置页
> 把 `socialV2.tools.sendVoice` 打开，`qq_send_voice` 与 `qq_list_voices` 才会出现在工具列表里；
> 没开时这两个工具被工具守卫直接拒绝，不会静默失败。

### 一个模块能自己带什么

| 能力 | 怎么写 | 何时生效 |
| --- | --- | --- |
| 路由 | `ctx.route('POST', '/draft', h)`；`ctx.routeTop('ANY', '/voice', h)` 接管旧路径 | 启用即接管，停用即失效 |
| MCP 工具 | `ctx.registerTool({ name, description, inputSchema, handler })` | 经 `mcp-modules` 暴露给模型，**工具表热刷新**，不用重启 DSH |
| 配置表单 | `manifest.json` 的 `config`（12 种字段类型 + 校验） | 设置页自动渲染、自动校验、密钥打码 |
| 事件 | `ctx.on('bili.memory.synced', fn)` | 启用即订阅 |
| 定时 | `ctx.every(ms, fn)` | 启用即计时，停用即清 |
| 面板分组 | `manifest.json` 的 `panel.sections` | 设置页按分组显示 |
| 隔离 | 路由 20s 超时；连续失败 5 次自动停用 | 一个模块崩了不会拖垮核心 |

### 20 行写完一个模块

```
~/.dsh/surfcore/modules.user/hello/
├── manifest.json
└── index.js
```

```json
{ "id": "hello", "name": "打招呼", "apiVersion": 1, "defaultEnabled": true,
  "permissions": ["state"],
  "config": { "who": { "type": "string", "label": "叫谁", "default": "主人" } } }
```

```js
export async function setup(ctx) {
  ctx.route("GET", "/greet", async (req, res) => {
    ctx.json(res, 200, { ok: true, text: `你好，${ctx.config.get().who}` });
  });
  ctx.registerTool({
    name: "hello_greet",
    description: "跟主人打个招呼（只读，不发消息）",
    handler: () => `你好，${ctx.config.get().who}`,
  });
}
```

写完在「设置页 → 模块配置 → 从目录安装」选这个目录，点开关即可——**不用重启 DSH，也不用改核心**。

### 装 / 卸 / 热重载

| 想做的事 | 怎么做 |
| --- | --- |
| 装 | 设置页 → 模块配置 → 从目录安装（选含 `manifest.json` 的目录） |
| 卸 | 卡片上的「卸载」（内置模块只能停用，不能删文件） |
| 临时关 | 卡片开关；或 `$env:SURFCORE_MODULE_VOICE_DISABLED = "1"` |
| 改代码 | 改完点「重载」，不用重启 DSH |
| 排错 | 卡片上的 `lastError` / `failures` / 日志尾；或 `GET /api/modules/<id>/status` |

> 完整契约（manifest 全字段、`ctx` 全 API、schema 类型、事件命名、超时熔断、已知边界）：**[docs/guides/MODULES.md](docs/guides/MODULES.md)**
> 可抄的两个例子：`plugins/surfcore/modules/examples/{bili-live,sts2}`

---

## 它能干什么

> **这一节只列「能力清单」，不复述上游文档。** 上游 SurfCore 已有的功能（QQ 桥接、B站同步、语音、记忆卡…）说明请看上游仓库；本分支的改造集中在一件事上——**把除 QQ 之外的东西都变成模块**。

| 功能 | 本分支里是什么 | 想细看 |
| --- | --- | --- |
| QQ 桥接 | **核心**（不在模块里）：收发、白名单、四种运行模式（`chat` / `closed-agent` / `reserved` / `reserved2`）、主动搭话、早晚问候、潜水与唤醒 | 上游 README + `docs/guides/` |
| B站 / 记忆 / 语音 | **三个内置模块**：可停用、可单独配置 schema、可整块替换 | 上面「模块化」+ [MODULES.md](docs/guides/MODULES.md) |
| 模块系统本身 | **本分支新增**：装箱、开关、配置表单、自带 MCP 工具、超时熔断、目录内安装/卸载 | [MODULES.md](docs/guides/MODULES.md) |

一句话：功能还是那些功能，区别是**它们现在能单独关掉了**。停用一个模块，对应的页签、接口和 MCP 工具会一起消失，而不是留一堆报错。

---

## 安装（Windows）

### 环境要求

| 需要 | 版本 / 说明 | 必装？ |
| --- | --- | --- |
| Windows | 10 / 11（沙箱 ACL 与 `.bat` 启动器按 Windows 写） | ✅ |
| Node.js | **≥ 22.13**（`node -v` 确认） | ✅ |
| DeepSeek Harness（DSH） | **`0.2.1-rc.2` 或更新**，能正常打开 Web GUI | ✅ |
| SnowLuma2 | 第三方 QQ 运行时，**自己去官方 Releases 下载**并扫码登录 | ✅（只收 QQ 才需要） |
| 语音引擎 | 配套仓库（本地/云端 TTS） | ⭕ 可选 |

> ⚠️ **SurfCore-X 不下载、不安装、不打包 SnowLuma**（其 EULA §5.4）。它只做「检测已安装 + 一键打开 + 连接状态」，扫码登录始终由你自己完成。

### 五步装好

```bash
# 1) 取代码，放进任意目录（路径别带空格以外的特殊字符）
#    git clone <你的仓库地址> SurfCore-X

# 2) 装依赖（postinstall 会自动修补 @snowluma/sdk 的 ESM bug）
npm install

# 3) 复制配置模板，然后改 config.json（只需填 4 处：ownerQQ / allow / snowluma / dsh.baseUrl）
copy config.example.json config.json      # PowerShell: Copy-Item config.example.json config.json

# 4) 装进 DSH（agent preset + MCP server + bundle，幂等，可重复跑）
node scripts/setup-dsh.mjs

# 5) 重启 DSH → 设置里出现「SurfCore-X」→ 概览页点「启动QQ」
```

`setup-dsh.mjs` 做三件事（比上游多挂一个 `mcp-modules`）：插 `qq-chat` / `qq-chat-v2` 两条 **agent preset** → 在 profile 的 `cordis.patch.yml` 挂 **MCP server**（`mcp-snowluma` / `mcp-web-search-safe` / `mcp-modules`）→ 在 profile `package.json` 注册 bundle `surfcore`（插件包名，未改名，改名会让已有安装失效）。

> 装到别的 profile：`node scripts/setup-dsh.mjs <profile名>`（默认 `desktop` / `web`，脚本会自己探测）。
> 卡住时看 [INSTALL.md](docs/guides/INSTALL.md)（手把手，含 SnowLuma 配置、白名单、排错表）。

### 最小配置（`config.json`）

```jsonc
{
  "ownerQQ": "你的QQ号",                     // 只认这个人当主人；留空 = 没有主人
  "allow": { "private": ["好友QQ"], "groups": ["群号"] },
  "allowAllWhenEmpty": false,                 // 白名单为空时是否放行所有（默认 false，别乱开）
  "dsh": { "baseUrl": "http://127.0.0.1:<DSH端口>" },
  "snowluma": { "wsUrl": "ws://127.0.0.1:3000", "accessToken": "" },
  "modules": { "enabled": {}, "config": {} }  // 模块开关；留空就用 manifest 的 defaultEnabled
}
```

改完在设置页「概览 → 重启 QQ 桥接」即可生效，不用重启 DSH。

---

## 独立桌面应用（3.0.0）

不想先装 DSH 插件，也可以直接用 Electron 桌面壳：`desktop/` 起一个进程内宿主，窗口复用原插件客户端组件（`QQBIliWhaleSection`）。3.0.0 的窗口顶栏是「**主页面**（仪表盘）/ **人格**（角色 / 目的）/ **QQ 桥接** / **设置**」四个页签 + 「刷新」按钮，左侧带「潮汐 X（Tidal X）」品牌图标（`desktop/branding/`，同款图标也写入窗口与 exe）：

- **主页面（仪表盘）**：每 5 秒自动刷新，聚合「核心 API 连接信息」（版本 / 模式、本地或 DSH 的 agent 配置与 `apiKeyMasked`、MCP 服务器、端口、SnowLuma 桌面状态）、QQ 登录状态、QQ 桥接状态、QQ 账号信息、所在群聊与私聊（最近 50 条消息、管理员 / 群主标签）；设置页顶部的快捷开关（Pills，来自 `/app/modules` 的 `switches`）也搬到主页面顶部。卡片可拖动标题栏移动、拖右下角缩放，拖动时显示网格（默认 80px，可在「设置 → 个性化」调到 24–240px），松手后大小和位置磁吸到最近格点；布局同时写 `state/desktop-ui-state.json`（`GET/POST /dsh-surfcore/api/desktop/ui-state`）与 `localStorage`，换端口/重启后仍继承上次的位置/大小/隐藏/自定义分区；「重置布局」恢复全部，「移除」的模块分区可从「添加分区」找回。禁言 / 解除禁言、踢人 / 退群、管理员变更、入群等 QQ 群事件会弹窗提示，点「确认」后写入 `state/dashboard-notices-ack.json` 不再重复弹（24 小时内未确认的最多展示 50 条）。
- **模块主页面分区**：manifest 的 `app.sections` 声明静态分区（停用也显示），运行中的模块可用 `ctx.dashboard.register({ id, title, order, icon, kind, collect })` 注册动态数据（collector 默认 3 秒超时、失败隔离，单项失败只影响该卡片）。
- **QQ 桥接**：独立的新页签：顶栏提供后端切换（见下）与启动 / 去登录 / 打开官方 WebUI，四段状态带显示「安装 → WebUI → 管理员认证 → OneBot / QQ loaded」；子页签包括总览、账号配置、进程注入、日志、调试、系统设置、更新与备份、官方 WebUI。数据由插件 `GET/POST /dsh-surfcore/api/snowluma/*` 代理 SnowLuma 公开 HTTP API（管理员 token 只存在宿主内存，不写前端/日志）；生命周期走宿主 `/dsh-surfcore/api/desktop/snowluma/{status,start,stop,restart}`（单飞、只停 owned 进程、失败带 `code/error/hint`）；官方 WebUI 用 Electron `WebContentsView` 内嵌（不走 iframe、不修改上游 X-Frame-Options/CSP），仅允许访问 SnowLuma 源，新窗口一律交给系统浏览器。管理员密码 / TOTP、调试动作、更新等写操作都有确认与登录态校验。当 `qq.backend` 为 `llbot` 或 `external-onebot` 时，页面收起 SnowLuma 的 8 个子页签与轮询，只显示后端横幅，避免误导用户以为正在用 SnowLuma。
- **内置 LLBot v9.0.13（2026-12-20，默认新装后端）**：便携包内置 LLBot v9.0.13 CLI 底座（`resources/app/vendor/llbot/cli`，GPL-2.0，附 `LICENSE` 与 `README.md`，不随包带运行 `data/`/`logs/`）；宿主 `desktop/host/llbot.mjs` 自动拉起/停止/重启（只停自己拉起且 PID/命令行校验通过的进程；数据 `<数据根>/state/llbot/data`，状态 `state/llbot-desktop.json`，日志 `state/llbot/logs/host-llbot.log`，首选端口 3080 并自动避让后续 20 个端口），API 为 `GET /dsh-surfcore/api/desktop/llbot/status|logs` 与 `POST /dsh-surfcore/api/desktop/llbot/{start,stop,restart}`（同源校验、失败 HTTP 409/结构化 `code/error/hint`）。`qq.llbot.autoStart:false` 或 `SURFCORE_SKIP_AUTOSTART=1` 可关闭；QQ 桥接页显示内置底座状态、启动/停止/重启/打开 WebUI、插件与登录/Auth Token 提示。**OneBot 11 与 NT Protocol 插件不随包分发**：首次启动后打开 WebUI → 插件市场安装并启用；QQ 登录要在官方 QQ 客户端完成并按插件要求填写 Auth Token（本程序不伪造免登录）。LLBot 能力白名单为显式 37 项（`src/qq-runtime/llbot.js`），QZone×6 与自定义表情写入×2 显式禁用；`qq-backend` API（`GET/POST /dsh-surfcore/api/qq-backend`、`/qq-backend/test`）仍保留用于外部连接参数与测试。已有 `config.json` 为 `legacy-snowluma` 时不会被自动迁移，SnowLuma 继续作为可选兼容后端。
- **设置 / 人格**：原整页设置（插件 `QQBIliWhaleSection`）成为「设置」页签，只保留「功能设置 / 个性化」与插件原有除「角色」「目的」「陪伴」外的页签；「角色（角色卡）」与「目的（目的与节奏）」移到顶部独立「**人格**」页签（位于主页面与 QQ 桥接之间），并保留未保存修改；「陪伴」页签已移除。顶部快捷开关（Pills）在主页面顶部，首次打开后设置页与人格页保持挂载，不丢未保存的修改。
- **新品牌标识**：`desktop/branding/` 提供 Tidal X（潮汐 X）SVG 主标/图形标与 16–256 多尺寸 ICO/PNG、favicon；桌面顶栏 `.sc-brand` 与窗口 `BrowserWindow.icon` 使用同一标识，`build-portable` 会把品牌目录带进包并把 ICO 嵌入 `SurfCore-X.exe`（`scripts/patch-exe-icon.mjs`，零额外依赖）。
- **设置 → 个性化（2026-12-20）**：新增独立个性化页：亮色 / 暗色 / 跟随系统；预设「简约 / 亚克力 / 液态毛玻璃」即时预览，可保存、撤销未保存更改、恢复默认；可在「主题配色」用色盘自定义「主题色 / 增强色」（`#RRGGBB`，可点「跟随风格」恢复预设色）；切换模式、材质或颜色时播放主题过渡（径向光洗 + 旋转光球 + 扫光 + 扩散光环 + 520 ms 颜色/边框/阴影过渡，`prefers-reduced-motion` 下禁用）；新增「动画程度」滑块 0–100%（默认 65，分段：关闭 / 低 / 中 / 高 / 极高，滑块实时改变 `--sc-motion-power` / `--sc-motion-speed`，放大入场、悬停、卡片与主题过渡力度；0 档停用全部动画）和「预览主题过渡」按钮；模块可通过 `api.dashboard.register({ kind: 'appearance', ... })`（桌面模块用 `window.surfcoreAppearance.register(...)`）提供经校验的配色/材质 token，非法 token 会显示 issues 且不阻断其它预设；可调网格大小 24–240px、全局与单分区贴边缩进 1–300%（默认 10%，每侧像素 = 网格 × 百分比 ÷ 100，小卡片自动封顶）。外观作为独立 `appearance` v1 字段与 `appearanceSavedAt` 存在 `state/desktop-ui-state.json`，与布局顶层字段串行原子合并；`localStorage` 仅作同源兜底；文件损坏时不会覆盖并显示具体错误。`desktop/renderer/appearance.js` 为安全 token 与预设校验的单一实现。
- **零前置 Native QQ 路线（W1 / Phase 0 已完成，2026-12-20）**：主路线、80 项契约验收、协议设计、QQ 桥接页 10 分区设计与直连协议取证已落 `docs/plans/qq-native-*.md` 与 `docs/reviews/qq-direct-protocol-evidence.md`；W1/Phase 0 已落地：`src/qq-runtime/contract.js`（v1 契约、58 错误码、52 动作元数据、配置 schema、`isQQEnabled`/`qqDisabledResult`）、`qq.enabled` 真闸门（仅显式 `false` 关闭）、`@snowluma/sdk`/`@snowluma/mcp` 改为 optionalDependencies + `npm run patch:snowluma`、core 三态能力门禁与证据 TTL health、`server.js` GET 只读/最小 `/health`/独立 adminToken、`src/qq-runtime/native/*` 与 `src/qq-native/worker/*` 离线 worker/supervisor/IPC 骨架、DPAPI 凭据库（未接 session）、policy 账本/限流/重试（未接线）、登录状态机与二维码契约、codec 编解码、cleanroom/journey 骨架（12 项 pending）、QQ 桥接 native 空态面板。`qq.backend='native'` 目前只指向**始终 `healthy:false`/`online:false` 的离线 stub**；新装默认后端为 `llbot`，旧 `legacy-snowluma` 配置保持兼容，未触真实 QQ/网络，真实直连需先过 D1 用户拍板与许可/签名 G2 门禁，详见 `docs/cases/2026-12-20-qq-native-w1.md`。
- **SnowLuma 自动管理（可选后端）**：桌面端启动后会在后台发现本机已安装的 SnowLuma 并拉起（不阻塞首屏；`config.json` 的 `snowluma.autoStart:false` 或 `SURFCORE_SKIP_AUTOSTART=1` 可关闭；状态写 `state/snowluma-desktop.json`，仪表盘可见）。退出时只关闭本应用自己拉起的实例（`owned:true` + PID 存活 + 安装目录一致才 `taskkill /T /F`）；用户自己启动的（`external`）或停在登录页的（`needs-login`）不杀、不重复启动。SnowLuma 是第三方专有运行时，**不随仓库分发、不打包**（EULA §5.4），需自行安装（本机 `D:\SnowLuma`）。关闭窗口即退出桌面壳：`before-quit` 先 `host.close()`（停 QQ 桥接等插件资源）再停自己拉起的 SnowLuma，最后 `app.quit()`。**本轮 SnowLuma 是可选的兼容后端；完全不依赖 SnowLuma 的内置 QQ 协议后端尚未实现（协议路线另行处理）。**

### 构建渲染包

```powershell
cd desktop
npm install
npm run build:renderer   # esbuild 打包 main.jsx → desktop/renderer/bundle.js（+ bundle.css）
```

`bundle.js` / `bundle.css`、`desktop/node_modules/`、`desktop/runtime/` 与 `dist/` 都是构建产物，已在 `.gitignore` 中，不入库。

### 开发运行

```powershell
cd desktop
npm start                # 先 build:renderer，再 electron .
# 或只启动、不重建：npm run start:only
```

开发态 `appRoot` 是仓库根（`desktop/` 的上一级）；`SURFCORE_ROOT` / `SURFCORE_DATA_DIR` 指到它，`DSH_NODE` 优先随包 `runtime/node/node.exe`、否则 `C:\Program Files\nodejs\node.exe`，`dshBaseUrl` 取 `DSH_WEB_URL` 或数据根 `config.json` 的 `dsh.baseUrl`。

### 打包（便携整包）

```powershell
# 仓库根执行；先准备随包 Node desktop/runtime/node/node.exe
# 以及 Electron 运行时：cd desktop && npm install（或 node node_modules/electron/install.js）
node scripts/build-portable.mjs
```

产物：`dist/portable/SurfCore-X-3.0.0-win-x64/`（`SurfCore-X.exe`、`SurfCore-X.bat`、`resources/app/`、`使用说明.md`）与 `dist/SurfCore-X-3.0.0-win-x64.zip`。Electron 45.8.2 / 随包 Node v22.24.0；**最新批次（内置 LLBot 底座、四页签/人格页、Tidal X 标识与主题动效）的 `dist/` 已重建并同步到独立 app（E 盘便携包）**（`node scripts/build-portable.mjs` exit 0；实际 zip 字节数 / 条目 / 时间、哈希核对与 `resources/app/` 内容以 `docs/RELEASE-QUEUE.md` 顶部最新批次和对应 case 的「构建与同步」为准）。独立 app 不再要求与旧 DSH 插件目录同步差异（用户 m22225）；解压后以 `resources/app/host/server.mjs` 的 `startHost()` 起服务，`GET /dsh-surfcore/api/app/modules` 返回 200 `{"ok":true,"apiVersion":1,"pluginVersion":"3.0.0","modules":[...]}`；双击 `SurfCore-X.bat` 或 `SurfCore-X.exe`（已嵌入 Tidal X 图标）启动，启动后主页面即仪表盘。

- **分享包包含**：Electron 运行时（改名 `SurfCore-X.exe`，嵌 Tidal X 图标）、`resources/app/` 应用负载（`main.cjs`、宿主、渲染包与 `branding/`、`src/`、`plugins/`、`node_modules/`、`runtime/node/node.exe`、`config.example.json`、空 `roles/` 与 `state/`、README/LICENSE 等）以及内置 LLBot v9.0.13 CLI 底座（`resources/app/vendor/llbot/cli`，附 GPL-2.0 LICENSE 与来源说明；不含运行 `data/`/`logs/`、不随包带 OneBot 11 / NT Protocol 插件）。
- **不包含**：用户 `config.json`、`state/`（含 LLBot/SnowLuma 运行状态与 `bridge.lock`）、`characters/`、`roles/default`、记忆、人格/角色、日志、桥接会话与任何登录凭据；也不含 SnowLuma（需自行安装，可选）。3.0.0 成品已核对：只保留空 `roles/`、`state/` 与 `config.example.json`。
- **数据根**：便携版程序与数据同在 `resources/app/`（`config.json`、`state/`、`roles/`、`characters/`）；首次启动把 `config.example.json` 复制成 `config.json` 并建空 `state/`、`roles/`。DSH 插件模式不变，仍是 `~/.dsh/surfcore/`。
- **独立模式负载**：`src/agent/`（本地 LLM 直连）、`src/qq-runtime/`（QQ 传输后端，源码存在时）、`dsh/agent-presets/`（预设人格）、本地 MCP 入口（`src/mcp-*.js`）及依赖（`@modelcontextprotocol/sdk`、`zod`、`js-yaml`；`ws` 仅在 `src/qq-runtime` 实际引用时要求）都随 `src/`、`dsh/`、`node_modules/` 整树进包。构建脚本第 5.1 步逐项自检，缺任何一项直接失败（不会静默产出残包）；`src/qq-runtime/` 尚未落盘时只提示跳过。

### 独立模式配置（`agent` / `qq`）

`config.example.json` 带两段配置；`agent.enabled` 默认关闭，便携版新装默认启用 QQ（`qq.enabled=true`、`qq.backend="llbot"`）。旧 `config.json` 不加这两段也能照常跑（缺省视为启用并保持原 `legacy-snowluma` 链路）：

```jsonc
"agent": {
  "enabled": false,                 // true：QQ 桥接用本地 LLM 直连 OpenAI 兼容接口（不经 DSH）
  "baseUrl": "",                    // 例如 "https://api.deepseek.com"；含 /anthropic 会被拒绝
  "chatUrl": "",                    // 可选：完整 chat completions URL；留空由 baseUrl 拼 /chat/completions
  "apiKey": "",                     // 可留空走环境变量；非空时优先于环境变量
  "apiKeyEnv": "DEEPSEEK_API_KEY",  // 从哪个环境变量读 key
  "model": "",                      // 留空 → dsh.model → 内置默认 deepseek-chat
  "reasoningEffort": "",            // 留空 → dsh.reasoningEffort
  "provider": ""                    // 留空 → dsh.provider
},
"qq": {
  "backend": "llbot",               // 新装默认：随包内置 LLBot CLI；可选 legacy-snowluma | external-onebot | llbot | mock
  "enabled": true,                  // 显式 false 才会禁用 QQ 运行时；缺省/旧配置按启用
  "llbot": {                        // 内置模式只需要 autoStart / webuiPort；外部连接字段仍可显式覆盖
    "autoStart": true, "webuiPort": 3080,
    "installDir": "", "dataDir": "", "httpUrl": "", "wsUrl": "",
    "accessToken": "", "httpToken": "", "wsToken": ""
  }
}
```

- 字段解析以 `src/agent/provider.js` 的 `resolveAgentEndpointConfig()` 为准：`baseUrl` 依次取显式覆盖 → `agent.baseUrl` → 环境变量 `SURFCORE_AGENT_BASE_URL` → 默认 `https://api.deepseek.com`；`apiKey` 依次取显式覆盖 → `process.env[apiKeyEnv]` → `agent.apiKey`。
- `src/runtime/helpers.js` 的 `loadConfig()` 是白名单式重建配置：旧 `config.json` 没有 `agent` / `qq` 时自动补默认值（`agent.enabled=false`、`qq.backend="legacy-snowluma"`、`qq.enabled` 按缺省视为启用，以保持旧 SnowLuma 链路行为不变）；新安装由 `config.example.json` 得到 `qq.backend="llbot"`、`qq.enabled=true`、`qq.llbot.autoStart=true` 与 `webuiPort=3080`。`agent` / `qq` 写了非对象值时被忽略、退回默认。桌面端 `qq.llbot.dataDir` 为空时由宿主默认落到 `<数据根>/state/llbot/data`（仅 `SURFCORE_DESKTOP=1`）。外部 LLBot 连接由 `src/qq-runtime/llbot.js` 的发现逻辑解析，环境变量（`LLBOT_INSTALL_DIR`/`LLBOT_DATA_DIR`/`LLBOT_HTTP_URL`/`LLBOT_WS_URL`/`LLBOT_HTTP_TOKEN`/`LLBOT_WS_TOKEN`/`LLBOT_ACCESS_TOKEN` 等）优先于自动发现。
- 本地 MCP 入口是 `src/mcp-snowluma-safe.js`、`src/mcp-social.js` 等；便携包里从 `resources/app/src/mcp-*.js` 启动，依赖在 `resources/app/node_modules/`（`@modelcontextprotocol/sdk`、`zod` 等），用随包 Node（或设置 `ELECTRON_RUN_AS_NODE=1` 的 Electron 可执行文件）拉起。

更细的验证与回滚见 [案例：桌面主页面仪表盘与 SnowLuma 自动管理](docs/cases/2026-12-19-dashboard-home.md)（早期桌面壳见 [2026-12-19-desktop-300.md](docs/cases/2026-12-19-desktop-300.md)）。

---

## 设置页

DSH → 设置 → **SurfCore-X**，11 个核心标签：

`概览` · `角色` · `目的` · `QQ` · `陪伴` · `唤醒` · **`模块配置`** · `能力总览` · `Token 额度` · `全部参数` · `诊断`

（模块自己的界面不再占顶部标签，统一从「模块配置」进去；自用版安装 Minecraft 模块后同样在该页里切换。）

- **概览**：QQ/B站/生物钟三个状态灯、一键启动、白名单数目、最近日志。
- **模块配置**：页内一排选择器——「全部模块」看开关/状态/路由/自带工具/熔断/日志，「语音 / B站 / 观看历史 / 记忆 / Minecraft（运行页）」进模块自带界面，裸模块名进它的配置表单；顶部能「从目录安装」「重新扫描」。
- **全部参数**：`config.json` 的可视化编辑器（密钥打码，`********` 表示保持原值）。
- **诊断**：环境体检 + 一键修（只补缺失项，不覆盖已有值）。

逐个标签说明见 [UI-AND-CONSOLE.md](docs/guides/UI-AND-CONSOLE.md)。

---

## 模块速查

模块化在本分支的地位、分层图、能力表、20 行示例都在上面 **「模块化：本分支第一优先级」** 一节；完整契约（manifest 全字段、`ctx` 全 API、schema、事件、超时熔断、边界）见 [docs/guides/MODULES.md](docs/guides/MODULES.md)。

---

## 目录速览

```
SurfCore-X/                     ← 仓库根（QQ 桥接进程 + 共享 src/）
├── src/                        # bridge.js（QQ 收发主进程）、persona、memory、各 MCP server
├── plugins/SurfCore-X/         # DSH 插件本体（package name: surfcore）
│   ├── lib/                    # index.js（路由分发）、client.js（设置页）、modules/（内核）
│   ├── modules/builtin/        # 内置模块：voice / bili / memory / qq-extra
│   ├── modules/examples/       # 两个可抄的模块模板
│   ├── presets/                # agent preset 补丁（由 scripts 生成）
│   └── tools/                  # bili CLI 等
├── docs/                       # 文档（起点：docs/README.md）
├── scripts/                    # setup-dsh / 测试 / 发布辅助
└── config.example.json         # 配置模板（不含任何密钥）
```

运行时数据都在 DSH 侧：`~/.dsh/surfcore/`（`config.json`、`state/`、`modules/`、`bili/`），**不进仓库、不要提交**。

---

## 安全与隐私

- `config.json`、`state/`、`.dsh` 里的 token 是**密码**：不进代码、不进日志、不进 issue。
- 工具守卫：QQ 模式只给白名单内的工具（`mcp__snowluma__` / `mcp__social__` / `mcp__fs__` / `mcp__web-search-safe__` / `mcp__windows__` / `mcp__modules__`），文件工具只给主人私聊。
  自用版额外放行 `mcp__minecraft__`（跟随 mc 模块）。
- 隐私复检：发给 B站 的内容先过 `src/privacy.js`，命中就拦截。
- 详见 [SECURITY_BASELINE.md](docs/guides/SECURITY_BASELINE.md)。

---

## 开发

```bash
npm run test:audit          # 基础审计
npm run test:regressions    # 协议/回归
node plugins/SurfCore-X/scripts/test-modules.mjs        # 模块系统（22 项）
node plugins/SurfCore-X/scripts/test-modules-route.mjs  # 模块路由接管（9 项）
```

规矩写在 [AGENTS.md](AGENTS.md)：先读 `docs/ROADMAP.md` 的路线守则、再读 `docs/HANDOFF.md`，
改动必须落 `docs/cases/*.md` 并在 `docs/RELEASE-QUEUE.md` 留交接块。

---

## 许可与来源

- 本分支：**MIT**，见 [LICENSE](LICENSE)。
- 基于 [SurfCore](https://github.com/Mieksido/surfcore)（MIT，`Copyright (c) 2026 Derpyu520 and qq-bridge / QSH contributors`）。
- 与上游的关系、本分支的改动清单、第三方组件（含 `@snowluma/*` 为专有许可，不在本仓库分发）见 **[NOTICE.md](NOTICE.md)**。
- 「SurfCore」「SurfCore-X」「DeepSeek」「bilibili」等名称归各自权利人；本分支不使用上游名义背书。
- `Minecraft` 是 Mojang / Microsoft 的商标，本项目与之无关联。
