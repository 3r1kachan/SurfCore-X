# ⚠️ DSH 插件版本已停止更新与维护

> [!WARNING]
> **DSH 插件版本已停止更新与维护。本项目已从 DSH 插件转为独立应用程序，请前往 [`app` 分支](https://github.com/3r1kachan/SurfCore-X/tree/app) 查看并使用；详细说明请阅读 [app 分支 README](https://github.com/3r1kachan/SurfCore-X/blob/app/README.md)。**

# SurfCore-X

| 项 | 值 |
| --- | --- |
| 版本 | `2.3.0` |
| 许可 | MIT（见 [LICENSE](LICENSE)） |
| 基线 | 上游 SurfCore `0.8.9`（最新稳定版；`0.8.10`/`0.8.11` 只有 pre-release / dev 标签）的目录约定 + 本分支模块化重构 |

> **2.3.0 摘要**：顶部标签只保留核心项（概览 / 角色 / 目的 / QQ / 陪伴 / 唤醒 / 模块配置 / 能力总览 / Token 额度 / 全部参数 / 诊断）；语音、B站、观看历史、记忆、Minecraft 的界面全部收进「模块配置」页，用页内选择器切换，模块再多也不挤顶部。设置页仍是整页布局 + 吸顶栏。完整逻辑见 [case](docs/cases/2026-12-13-module-config-hub.md)。

> 给 DSH agent 一个真实的身份：QQ × B站 × 语音。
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
