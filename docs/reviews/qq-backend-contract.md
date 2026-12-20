# QQ 后端契约评审：SnowLuma 依赖面、OneBot 能力面与自研后端接口要求

> 日期：2026-12-20　｜　范围：`SurfCore-X/_dev/surfcore` 工作区（只读）
> 性质：**只读静态评审**。未启动任何服务 / QQ 客户端 / SnowLuma，未发起网络请求，未修改源码；只新增本文件。
> 证据写法：`相对仓库根的路径:行号`（行号以评审时工作区为准），函数名用 `代码格式`。`mcp__snowluma__*` 指 DSH 里看到的工具名前缀。
> 关联文档：[SnowLuma 许可条款与源码获取可行性核查](snowluma-license-and-source.md)（§4 合规矩阵、§5 clean-room 清单；本文不复述法律结论）、[qq-runtime-standalone 计划](../plans/qq-runtime-standalone.md)。

---

## 0. 结论速览

| # | 结论 | 关键证据 | 对自研后端的意义 |
|---|---|---|---|
| C1 | QQ **action 的调用通道已经收口**到 `createQQEngine()` / `QqRuntimeCore.request()`；但**事件通道只在 non-legacy 收口**：legacy 仍由 `main.js` 直接用 `@snowluma/sdk` 的 WS 客户端 | `src/qq-runtime/engine.js:55-60,543-569`；`src/runtime/main.js:445-450,8000-8008` | 自研后端必须同时实现「request」与「事件流」两半。`engine-bot.js` 已把 main 需要的 SDK 客户端面模拟出来，是现成的适配基座。 |
| C2 | `@snowluma/sdk` 是**启动期硬依赖**：4 个文件顶层静态 import，其中 `helpers.js` 与 `voice.js` 的 import 在文件内**没有任何使用点**（仍会让 Node 加载整个包） | `src/runtime/main.js:59`、`src/runtime/helpers.js:12`、`src/bridge/console.js:13`、`src/bridge/voice.js:11`、`package.json:88-89` | 即使 `qq.backend=native`，`node src/runtime/main.js` 仍会先加载 SDK。去前置第一步：顶层 import 改懒加载；死 import 删除。 |
| C3 | 仍有**绕过统一入口**的 SnowLuma 直连：`mcp-host-server.js`（只读探活，已从 MCP 注册表下线）与各 bridge 模块的 `else` 直连回退（仅未注入 `qqEngine` 时生效） | `src/mcp-host-server.js:49,61,87`；`src/bridge/telemetry.js:106-130`；`src/bridge/voice.js:356-378,438-450,492-504`；`src/bridge/sticker-store.js:162-182`；`src/bridge/console.js:3396-3412` | 生产 `main.js` 注入了 `qqEngine`，回退不生效；但自研后端路径上应删除或改为 engine 调用，避免「两条命」。 |
| C4 | 能力表登记 **24 core + 12 common + 12 SnowLuma 扩展 = 48**；但 `engine-bot.js` 实际还调用 4 个**未登记** action，而 `core.request` 对未声明 action 直接返回 `UNSUPPORTED_CAPABILITY` | `src/qq-runtime/adapter.js:164-187`；`src/qq-runtime/engine-bot.js:236-237,252,301-303`；`src/qq-runtime/core.js:550-555` | 自研后端必须用 `extraActions` 补齐（或扩展能力表），否则 `can_send_image`、`can_send_record`、`delete_msg`、`set_friend_remark` 不可达。 |
| C5 | **12 个 SnowLuma 扩展 action** 是上层功能（B 站 ark 卡片、QZone、表情实体、语音转文字、自定义表情）的硬依赖；OneBot v11 标准里没有 | `src/qq-runtime/adapter.js:182-187`；`src/runtime/main.js:2760-2765`；`src/mcp-social.js`；`src/qq-runtime/adapter.js` 备注 | 要么自研协议实现等价扩展；要么降级并让前端显式看到「该后端不支持」。不能静默。 |
| C6 | 现有 `qq-runtime` 的 **external-onebot 是客户端**（连别人的 OneBot 实现）、**server.js 是 OneBot v11 服务端壳**（路由 + 鉴权 + WS 转发给注入的 handler）、**mock 是假数据**；仓库内**没有 QQ 协议实现** | `src/qq-runtime/discovery.js:13`；`src/qq-runtime/starter.js:16-21`；`src/qq-runtime/external-onebot.js:196-460`；`src/qq-runtime/server.js:1-20`；`src/qq-runtime/mock.js` | 自研后端 = 新写真正的 QQ 协议适配层（登录 / 收发 / 媒体 / 风控），不是「把 server.js 填满」。 |
| C7 | `mcp__snowluma__*` **是上层隐性 ABI**：提示词、工具白名单、preset、插件注册表都按这个前缀/服务器名写死 | `src/agent/local-client.js:471-473`；`scripts/setup-dsh.mjs:152`；`src/agent/presets.js:20-30`；`dsh/agent-presets/qq-chat-v2/agent.cordis.yml:25-26`；`plugins/SurfCore-X/lib/modules/registry.js:1073` | 保留 MCP server 名 `snowluma` 与工具名，是「后端可换、上层不动」的最低成本路径。 |
| C8 | **SnowLuma 管理面**（WebUI 5100 / `snowluma-api.js` / 桌面托管 `desktop/host/snowluma.mjs` / 嵌入 WebUI）与 **QQ 协议面**是两套东西 | `plugins/SurfCore-X/lib/snowluma-api.js`；`desktop/main.cjs:138-144,223-231,246-255`；`desktop/host/snowluma.mjs:144`；`desktop/renderer/qq-bridge/embed-snowluma.cjs` | 自研后端不需要实现管理面；桌面「启动 SnowLuma」按钮必须按后端分支隐藏或改指 native 控制面。 |
| C9 | 默认后端仍是 `legacy-snowluma`；`qq.enabled` 只在 `loadConfig` 默认值里出现，`src/` 与 `plugins/SurfCore-X/lib/` 生产代码中**没有读取点** | `src/runtime/helpers.js:903-909`；`src/qq-runtime/engine.js:36-39`；grep `qq.enabled` 0 命中 | 迁移时新增显式 `qq.backend: 'native'`（名字可定），别让「写着的 enabled」成为假开关。 |
| C10 | **SnowLuma 自愈会写回 `config.json`** 的 token 与端点（`followDiscoveredEndpoint`），可能把用户显式指向的端点改回去 | `src/runtime/main.js:8250-8300` | SnowLuma 专属逻辑；native 模式下绝不能执行，否则会写坏自研凭据或配置。 |
| C11 | 配置保存有**脱敏 → 还原 → 合并 → 备份 → 原子写 → 再脱敏**的链；新增凭据必须进 `SECRET_PATHS` 才会被 UI 遮蔽 | `plugins/SurfCore-X/lib/store.js:170-176,545-571,595-602` | 自研后端的 token / cookie / 设备信息必须同样列入脱敏，不能进日志、导出包、共享包。 |
| C12 | 测试面较全（runtime / engine / engine-bot / conn / preset / desktop shell / snowluma-*），但断言大量写死 SnowLuma / OneBot 文案与端口 | `scripts/test-qq-runtime.mjs`、`test-qq-engine.mjs`、`test-qq-engine-bot.mjs`、`test-snowluma-*.mjs` 等（§5.4） | 改后端前先给测试加「native 分支」与「legacy 分支」，再调节点。 |

**一句话结论**：SurfCore 的 QQ 上层已经通过 `BackendAdapter` + `QqRuntimeCore` + `engine-bot` 建立了「OneBot v11 形状」的内部契约，**接一个自研后端在接口上是可行且已有落点的**；真正的空白是：
1）QQ 协议实现本身（不在仓库里）；
2）12 个 SnowLuma 扩展 action 与若干 `data` 形状的等价实现/降级；
3）把 `@snowluma/sdk` 从启动路径拿掉、让管理面/桌面/自愈逻辑按后端分支；
4）4 个未登记 action 的能力表缺口与错误提示的去 SnowLuma 化。

---

## 1. 运行时拓扑与 SnowLuma 入口

### 1.1 拓扑（谁连谁）

```
DSH 会话 / 本地 agent（presets、qq-tool-restrict 白名单）
  ├─ DSH MCP 客户端 ──► stdio MCP servers
  │     ├─ mcp-snowluma-safe.js  (mcp__snowluma__* QQ 工具；每次调用新建 engine → request)
  │     ├─ mcp-social.js         (mcp__social__* QZone / 好友 / 群管理扩展；每次新建 engine)
  │     └─ mcp-host-server.js    (snowluma_status 只读探活；已从 setup-dsh 注册表移除)
  │
  └─ 本地独立 agent（desktop 的 local-client）── 自 spawn 上述 MCP servers
        └─ src/agent/local-client.js:457-478  serverName 必须是 'snowluma'

src/runtime/main.js（qq-bridge 主进程）
  ├─ HTTP actions：const qqEngine = createQQEngine({cfg, needEvents:false})  →  qqEngine.request(...)
  │     legacy-snowluma : POST  snowluma.httpUrl/{action}  + Bearer snowluma.accessToken
  │     external-onebot / mock : QqRuntimeCore → BackendAdapter.request()
  ├─ 事件流：legacy  → new SnowLumaWebSocketClient({url: cfg.snowluma.wsUrl, accessToken, reconnect:true})
  │          nonlegacy → createEngineBotAdapter({engine: qqEngine, config: cfg, log})
  ├─ bridge 模块（telemetry / console / voice / sticker-store）：注入 qqEngine 走 engine；未注入走 legacy 直连 fallback
  └─ SnowLuma 自愈：applyHealedTokens() 会写 bot.url / bot.accessToken 与 config.json

qq-runtime 内核（src/qq-runtime/）
  QqRuntimeCore ──► BackendAdapter
        ├─ MockOneBotBackend          （测试桩，内存假数据）
        ├─ ExternalOneBotBackend      （客户端：HTTP + WS 连接已存在的 OneBot v11 实现；可发现 SnowLuma 目录并启动其 launcher.bat）
        └─ 自研后端（待建，native）   （应实现同一 BackendAdapter）
  createQqRuntimeServer           （OneBot v11 HTTP/WS 服务端壳，仅 loopback；测试/兼容用）

SurfCore-X 插件（plugins/SurfCore-X）
  └─ snowluma-api.js / HTTP 路由 /dsh-surfcore/api/snowluma/* → SnowLuma WebUI 管理 API（默认 :5100）+ x-snowluma-token
  └─ 桌面渲染层 qq-bridge 页面：显示 SnowLuma 状态、启停、嵌入 WebUI

desktop（Electron）
  ├─ main.cjs：ensureSnowLuma / stopSnowLuma / restartSnowLuma（默认端口 5100/3000；autoStart 读 config.snowluma）
  ├─ host/snowluma.mjs：安装探测、拉起 SnowLuma 进程、健康检查
  └─ renderer/qq-bridge/*：状态、日志、嵌入 WebUI（snowluma-embed）
```

### 1.2 入口与调用链清单

| ID | 入口 / 调用链 | 用到的协议面 | 证据 | 后端无关性 |
|---|---|---|---|---|
| E01 | `main.js` 所有 QQ action：`onebotSendSegments` / `sendToQQ` → `qqEngine.request(action, payload, {timeoutMs})` | legacy：`POST {httpUrl}/{action}`；nonlegacy：`QqRuntimeCore.request` | `src/runtime/main.js:2710-2748,2760-2765,436-450`；`src/qq-runtime/engine.js:294-384,430-443` | ✅ 已统一（保持） |
| E02 | `main.js` 事件接收：legacy 用 `SnowLumaWebSocketClient`；nonlegacy 用 `createEngineBotAdapter` | SnowLuma WS 事件；engine 事件 | `src/runtime/main.js:8000-8008,8184-8216,8219,8379,8397`；`src/qq-runtime/engine-bot.js:190-320` | ⚠️ legacy 仍静态依赖 SDK；native 走 engine-bot 即可 |
| E03 | `engine.js` 的 legacy WS 订阅（仅 `needEvents:true` 时） | `await import('@snowluma/sdk')` → `SnowLumaWebSocketClient` | `src/qq-runtime/engine.js:215-249` | legacy 专用；native 不走这条 |
| E04 | `engine.js` legacy HTTP action | `POST {snowluma.httpUrl}/{action}`，`Authorization: Bearer …`，15s 默认超时 | `src/qq-runtime/engine.js:294-384,303,331` | legacy 专用 |
| E05 | MCP `mcp-snowluma-safe.js`（QQ 工具，`mcp__snowluma__*`） | 每次调用新建 engine → `engine.request(action, params, {timeoutMs:15000})` | `src/mcp-snowluma-safe.js:93-97` | ✅ 已统一（依赖 `qq.*` / `snowluma.*` 配置） |
| E06 | MCP `mcp-social.js`（QZone / 好友 / 群管理；写操作默认预演，`confirm=true` 才发） | 每次新建 engine → `engine.request(…, {timeoutMs:20000})`，最后 `engine.stop()` | `src/mcp-social.js:33-50` | ✅ 已统一 |
| E07 | MCP `mcp-host-server.js`（`snowluma_status`，已下线） | legacy 直连 `fetch({snowluma.httpUrl}/get_login_info)` | `src/mcp-host-server.js:49,61,87`；`scripts/setup-dsh.mjs:143-147` | ❌ 绕过统一入口；仅清理遗留 |
| E08 | `bridge/telemetry.js` 轮询状态 | 有 engine：`request('get_status', {}, {timeoutMs:8000})`；否则 legacy fetch | `src/bridge/telemetry.js:102-130` | 双通道（fallback 仅 legacy） |
| E09 | `bridge/console.js` 语音回读、`bridge/voice.js` 发语音 / 取消息 / 回读、`bridge/sticker-store.js` 表情 | 有 engine 走 engine；否则 legacy 直连 | `src/bridge/console.js:3396-3412`；`src/bridge/voice.js:356-378,438-450,492-504`；`src/bridge/sticker-store.js:162-182` | 双通道 |
| E10 | `src/snowluma-conn.js` 自动发现 | 环境变量 + 读 SnowLuma 的 `onebot_<uin>.json` + 探测 3000/3001 | `src/snowluma-conn.js:27,44,56,88,121,129,131,195,208` | ❌ SnowLuma 专用；native 不适用 |
| E11 | `qq-runtime/discovery.js`、`starter.js`、`external-onebot.js` | 找 SnowLuma 安装（默认 `D:\SnowLuma`）、读 `onebot_<uin>.json`、探测 HTTP/WS、`launcher.bat` 启动 | `src/qq-runtime/discovery.js:13,81-170`；`src/qq-runtime/starter.js:16-21,92-155`；`src/qq-runtime/external-onebot.js:42-113,196-296,349-460` | 「接外部 OneBot 实现」专用；名称/默认路径带 SnowLuma，需泛化 |
| E12 | `runtime/helpers.js` | 顶层 `import { SnowLumaWebSocketClient, text } from '@snowluma/sdk'`（文件内无使用点）；`loadConfig()` | `src/runtime/helpers.js:12,867-1375` | ❌ 启动即加载 SDK（死 import） |
| E13 | `plugins/SurfCore-X/lib/snowluma-api.js` | SnowLuma WebUI 管理 API：`x-snowluma-token`（:80）、`POST /api/login`（:121-130）、`GET /api/status/system/qq-list/connections/processes/...`（:172-190）；`/api/debug/invoke`（:190） | `plugins/SurfCore-X/lib/snowluma-api.js:61-90,121-130,170-190` | ❌ SnowLuma 专有管理面；自研后端无对应 |
| E14 | 插件 HTTP 路由 `/dsh-surfcore/api/snowluma/*`（`API_PREFIX='/dsh-surfcore/api'` 见 `index.js:128`；`${API_PREFIX}/snowluma…` 分发见 `index.js:3151`）与页面数据 | `handleSnowLuma`（`index.js:1684-1790`）调 `snowLumaApi.*`；WebUI 端口读 SnowLuma `runtime.json`，回退 5100（`index.js:1656-1660`）；`store.js` 配 `snowluma.*` | `plugins/SurfCore-X/lib/index.js:1656-1660,1683-1790,3151`；`plugins/SurfCore-X/lib/client.js:983-984` | ❌ 需按后端隐藏/降级 |
| E15 | 桌面主进程 `desktop/main.cjs` + `desktop/host/snowluma.mjs` | 找安装、spawn / supervise / stop / restart；端口 5100 / 3000；`snowluma.autoStart` | `desktop/main.cjs:138-144,223-231,246-255`；`desktop/host/snowluma.mjs:144` | ❌ SnowLuma 专有托管 |
| E16 | 桌面渲染层 `desktop/renderer/qq-bridge/*` | 状态卡、启动/停止按钮、SnowLuma WebUI 嵌入 | `desktop/renderer/qq-bridge/`（`embed-snowluma.cjs` 等）、`desktop/qq-bridge*` 相关文件 | ❌ 文案/按钮要随 backend 分支 |
| E17 | `qq-runtime/server.js` `createQqRuntimeServer` | OneBot v11 HTTP/WS 服务端壳（仅 loopback；HTTP 200 + retcode 失败语义） | `src/qq-runtime/server.js:1-34,319-329,390-452` | 可复用（测试桩 / 兼容服务端），**不是** QQ 协议实现 |
| E18 | `scripts/test-*` | 上述全部协议面 | §5.4 测试清单 | 见影响表 |

### 1.3 `@snowluma/sdk` / `@snowluma/mcp` 依赖清单

| 位置 | 导入 | 实际用途 | 去前置处理 |
|---|---|---|---|
| `src/runtime/main.js:59` | `SnowLumaWebSocketClient`, `text` | legacy WS 客户端构造；文本段构造（`text(...)` 命中 2492-2493 等） | 改 `await import()` 仅 legacy 分支需要；nonlegacy 走 `createEngineBotAdapter` |
| `src/runtime/helpers.js:12` | `SnowLumaWebSocketClient`, `text` | **文件内零使用**（全文件仅此 1 处命中） | 直接删除该 import |
| `src/bridge/console.js:13` | `text` | `text(...)` 用于发消息（1612-1613、4929 等） | 用一个本地 `text()` 段构造器替换（OneBot 段：`{type:'text',data:{text}}`） |
| `src/bridge/voice.js:11` | `text` | **文件内零使用**（全文件仅此 1 处命中） | 直接删除该 import |
| `src/qq-runtime/engine.js:215` | `await import('@snowluma/sdk')` | 动态 import，仅 `needEvents && legacy` 时 | 已是懒加载；保持 legacy 专用即可 |
| `src/qq-runtime/engine-bot.js:3,9` | 无 | 注释明确「只依赖 Node 内置，不引入 `@snowluma/sdk`」 | 保留 |
| `package.json:88-89` | deps：`@snowluma/mcp`、`@snowluma/sdk` | `@snowluma/mcp` 在 `src/` **零引用**，仅 `scripts/test-mcp-exec.mjs` 用到（`LICENSE:67`） | 去前置时可评估移除/改 optional；`@snowluma/sdk` 在 legacy 保留时需仍可安装 → 改 `optionalDependencies` 或文档化「legacy 才装」；**未核实前不要直接删** |

> 佐证 `helpers.js` / `voice.js` 为死 import 的命令：对这两个文件 grep `SnowLumaWebSocketClient|text(` 各只命中 import 行本身。

### 1.4 双通道：engine 优先 vs legacy fallback

以下 bridge 模块的写法统一是「`if (qqEngine) … else 直连 …`」：

| 模块 | engine 分支 | 回退（legacy 直连） | 证据 |
|---|---|---|---|
| telemetry | `qqEngine.request('get_status', {}, {timeoutMs:8000})` | `fetch({snowluma.httpUrl}/get_status)` + Bearer | `src/bridge/telemetry.js:106-130` |
| console（语音转文字回读） | `qqEngine.request('fetch_ptt_text', {message_id: String(sent.messageId)}, {timeoutMs:30000})` | 直连 `fetch_ptt_text` | `src/bridge/console.js:3396-3412` |
| voice（发语音） | `qqEngine.request('send_private_msg' / 'send_group_msg', {..., message: [record 段]}, {timeoutMs:60000})` | 直连 | `src/bridge/voice.js:356-378` |
| voice（取消息 / 回读） | `qqEngine.request('get_msg', …, {timeoutMs:30000})`、`fetch_ptt_text` | 直连 | `src/bridge/voice.js:438-450,492-504` |
| sticker-store | 通用 `request(action, params)` → `qqEngine.request(…, {timeoutMs:15000})` | 直连 | `src/bridge/sticker-store.js:162-182` |

生产 `main.js` 会 `createQQEngine(...)` 并注入这些模块，所以正常运行时走 engine 分支；**回退分支只在单测 / 独立调用时生效**。它是 SnowLuma 遗留耦合，应标注或删除。

### 1.5 其他 SnowLuma 耦合点（文件 / 环境变量 / 端口 / 目录）

| 耦合 | 值 / 行为 | 证据 |
|---|---|---|
| 环境变量 `SNOWLUMA_HOME` | 指定 SnowLuma 安装目录 | `src/snowluma-conn.js:44`；`src/qq-runtime/discovery.js` |
| 环境变量 `SNOWLUMA_HTTP_URL` / `SNOWLUMA_TOKEN` | 覆盖发现到的 HTTP 端点 / token | `src/snowluma-conn.js:129,131` |
| 默认目录 `D:\SnowLuma` | `DEFAULT_SNOWLUMA_HOME = 'D:\\SnowLuma'` | `src/qq-runtime/discovery.js:13` |
| 发现文件 | `onebot_<uin>.json`（`networks.httpServers[0]` / `wsServers[0]`；默认端口 3000/3001） | `src/qq-runtime/transport.js:68-89,107-121,135-193`；`src/snowluma-conn.js:56,88,121` |
| 默认 HTTP / WS 地址 | `http://127.0.0.1:3000` / `ws://127.0.0.1:3001` | `src/qq-runtime/engine.js:22`；`src/runtime/helpers.js:888` |
| 启动器 / 可执行候选 | `app/launcher.bat`、`launcher.bat`、`app/SnowLuma.exe`、`SnowLuma.exe` | `src/qq-runtime/starter.js:16-21` |
| 桌面托管 | `snowluma.autoStart`、ports 5100/3000、`snowluma.launcherPath`、`homeDir` | `desktop/main.cjs:138-144,223-231,246-255`；`desktop/host/snowluma.mjs:144` |
| 配置自愈 | `applyHealedTokens` 写回 `bot.url`、`bot.accessToken` 与 `config.json`；受 `snowluma.followDiscoveredEndpoint` 控制 | `src/runtime/main.js:8250-8300` |
| 插件 WebUI | `http://127.0.0.1:5100`、`x-snowluma-token`、下载地址 `https://github.com/SnowLuma/SnowLuma/releases/latest` | `config.example.json:58-70`；`plugins/SurfCore-X/lib/snowluma-api.js` |
| 提示词/注释中的品牌词 | presets、qq-tool-restrict、registry 工具描述等 | `dsh/agent-presets/qq-chat-v2/agent.cordis.yml:25-26`；`plugins/SurfCore-X/lib/modules/registry.js:53,1073` |

---

## 2. 协议契约：actions / events / SnowLuma 扩展

### 2.1 分级总览

| 分级 | 数量 | 来源 | 未声明时的行为 |
|---|---|---|---|
| core（OneBot v11 核心动作） | 24 | `src/qq-runtime/adapter.js:164-172` | 由后端 `capabilities()` 决定；默认 `assumeCore=true` |
| common（OneBot v11 常见/扩展动作） | 12 | `src/qq-runtime/adapter.js:175-179` | 默认 `assumeCommon=true` |
| SnowLuma 扩展 | 12 | `src/qq-runtime/adapter.js:182-187` | 默认**不支持**；需 `extraActions` 显式声明 |
| 未登记但被 `engine-bot.js` 调用 | 4 | 见 §2.6 | `core.request` 直接返回 `UNSUPPORTED_CAPABILITY`（除非后端 `extraActions` / `passthroughUnknown`） |

能力声明字段：`{ assumeCore, assumeCommon, extraActions, passthroughUnknown }`（`adapter.js:232-264`）；`BackendAdapter` 默认 `assumeCore=true`、`assumeCommon=true`、`passthroughUnknown=false`。

### 2.2 QQ 消息收发与基础（core 24）

| action | 上层调用点 / 用途 | 证据 |
|---|---|---|
| `get_login_info` | 登录状态、`loginInfo()`、gatewayInfo | `src/qq-runtime/engine.js:555-557`；`src/runtime/main.js`（登录态）；`src/mcp-host-server.js:61` |
| `get_status` | 在线/健康（读 `good`） | `src/bridge/telemetry.js:106-130`；`src/qq-runtime/core.js:329-367` |
| `get_version_info` | `bot.getVersionInfo()` | `src/qq-runtime/engine-bot.js:235` |
| `get_friend_list` | 好友列表 / 群发前置 | `src/qq-runtime/engine-bot.js:253`；`src/mcp-snowluma-safe.js` |
| `get_group_list` | 群列表 | `src/qq-runtime/engine-bot.js:255-257` |
| `get_group_info` | 群信息 | `src/qq-runtime/engine-bot.js:258-263`；`src/runtime/main.js` |
| `get_group_member_info` | 成员信息 | `src/qq-runtime/engine-bot.js:270-275` |
| `get_group_member_list` | 成员列表 | `src/qq-runtime/engine-bot.js:264-268` |
| `get_stranger_info` | 陌生人资料 | `src/qq-runtime/engine-bot.js:254` |
| `get_msg` | 取消息（引用/语音/读取） | `src/qq-runtime/engine-bot.js:251`；`src/bridge/voice.js:438-450` |
| `get_forward_msg` | 合并转发展开 | `src/qq-runtime/engine-bot.js:281`；`scripts/test-forward.mjs` |
| `get_image` | 取图片（下载/转 base64） | `src/qq-runtime/engine-bot.js:277` |
| `send_private_msg` | 私聊发送 | `src/qq-runtime/engine-bot.js:241-245`；`src/runtime/main.js:2740-2748` |
| `send_group_msg` | 群发送 | `src/qq-runtime/engine-bot.js:246-250`；`src/runtime/main.js:2740-2748` |
| `send_msg` | 通用发送 | `src/qq-runtime/engine-bot.js:238-240` |
| `send_like` | 名片点赞 | `src/qq-runtime/engine-bot.js:304-306`；`src/mcp-social.js`（`qq_send_like` 等） |
| `set_group_ban` | 禁言 / 解除 | `src/qq-runtime/engine-bot.js:291-293`；`src/mcp-snowluma-safe.js` |
| `set_group_kick` | 踢人 | `src/qq-runtime/engine-bot.js:294-300` |
| `set_group_card` | 改群名片 | `src/mcp-social.js` 路径 |
| `set_group_leave` | 退群 | `src/mcp-social.js` 路径 |
| `set_group_whole_ban` | 全员禁言 | `src/mcp-social.js` 路径 |
| `set_group_admin` | 设/撤管理员 | `src/mcp-social.js` 路径 |
| `set_friend_add_request` | 好友申请 | `src/mcp-social.js`；`src/mcp-snowluma-safe.js` |
| `set_group_add_request` | 入群申请 | `src/mcp-social.js`；`src/mcp-snowluma-safe.js` |

> 消息段协议（SurfCore 发出的）：`{type:'text',data:{text}}`、`{type:'at',data:{qq}}`（仅正整数 QQ，禁 `all`）、`{type:'reply',data:{id}}`（校验 `/^-?[1-9]\d*$/`）、`{type:'record',data:{...}}`（语音）。证据：`src/runtime/main.js:2710-2748`；`src/bridge/voice.js:356-378`。

### 2.3 群管 / 关系（core + common）

| action | 上层调用点 / 用途 | 证据 |
|---|---|---|
| `set_group_ban` | 禁言/解除禁言 | `engine-bot.js:291-293`；`mcp-snowluma-safe.js`；`mcp-social.js` |
| `set_group_kick` | 踢出（含 `reject_add_request` 等参数由调用方传） | `engine-bot.js:294-300` |
| `set_group_leave` | 退群 | `mcp-social.js` |
| `set_group_whole_ban` | 全员禁言 | `mcp-social.js` |
| `set_group_admin` | 管理员 | `mcp-social.js` |
| `set_friend_add_request` / `set_group_add_request` | 好友/入群请求处理 | `mcp-social.js`（对应工具 `confirm=true` 才发） |
| `delete_friend` | 删好友（common） | `engine-bot.js:307-309`；`mcp-social.js` |
| `send_poke` / `group_poke` / `friend_poke` | 戳一戳（common + engine-bot 便捷方法） | `engine-bot.js:282-290` |
| `set_qq_profile` | 改资料（common） | `engine-bot.js:310-316`；`mcp-social.js` |
| `get_profile_like` | 收到的赞（common） | `mcp-social.js` |
| `set_group_card` | 群名片 | `mcp-social.js` |

> `mcp-social.js` 的写操作统一「默认只预演，必须 `confirm=true`」，并写审计 `state/social-audit.jsonl`（`src/mcp-social.js:1-62`）。自研后端必须保持这一上层保护不变。

### 2.4 媒体 / 表情 / 转发 / 语音（core + common）

| action | 用途 | 证据 |
|---|---|---|
| `get_image` | 取图 | `engine-bot.js:277` |
| `get_record` | 取语音（common） | `adapter.js:179` |
| `get_forward_msg` | 合并转发展开 | `engine-bot.js:281` |
| `get_group_msg_history` / `get_friend_msg_history` | 历史消息 | `adapter.js:175-176`；`mcp-snowluma-safe.js`（`qq_get_group_history` 等） |
| `get_group_system_msg` | 群系统消息（入群/邀请通知） | `adapter.js:177` |
| `upload_group_file` / `upload_private_file` | 上传文件（common） | `adapter.js:178` |
| `fetch_face_entity` | 表情实体（SnowLuma 扩展） | `engine-bot.js:278-280`；`main.js` 调 `bot.fetchFaceEntity` |
| `fetch_ptt_text` | 语音转文字（SnowLuma 扩展） | `bridge/console.js:3396-3412`；`bridge/voice.js:492-504` |
| `get_mini_app_ark` | B 站 ark 卡片（SnowLuma 扩展，**appid 写死在 SnowLuma 侧**） | `main.js:2750-2768` |
| `get_forward_msg`（数据形状） | 上层依赖合并转发结构 | `scripts/test-forward.mjs` |

### 2.5 SnowLuma 扩展（12 个，OneBot v11 标准之外）

| action | 上层用途 | 证据 |
|---|---|---|
| `fetch_ptt_text` | 收到/发出的语音转文字（`{text}`） | `bridge/console.js:3396-3412`；`bridge/voice.js:492-504` |
| `fetch_face_entity` | 表情实体（系统表情）解析 | `engine-bot.js:278-280` |
| `fetch_custom_face_detail` | 自定义表情详情 | `adapter.js:182-187`；`mcp-snowluma-safe.js` / `mcp-social.js` 表情工具 |
| `add_custom_face` | 添加收藏表情 | 同上 |
| `modify_custom_face` | 修改收藏表情（备注） | 同上 |
| `get_mini_app_ark` | 小程序 ark 卡片（B 站分享卡 `miniapp` 模式） | `main.js:2750-2768` |
| `get_qzone_msg_list` | QZone 说说列表 | `mcp-social.js`（`qzone_list` 等） |
| `get_qzone_msg_detail` | 说说详情 | `mcp-social.js`（`qzone_detail`） |
| `send_qzone_msg` | 发说说 | `mcp-social.js`（`qzone_post`） |
| `delete_qzone_msg` | 删说说 | `mcp-social.js`（`qzone_delete`） |
| `like_qzone` | 赞说说 | `mcp-social.js`（`qzone_like`） |
| `comment_qzone` | 评说说 | `mcp-social.js`（`qzone_comment`） |

> 另有 **非 action 的 SnowLuma 专有面**：`notice/bot_status` 事件（`main.js:8204-8216` 注释写「SnowLuma 1.14.17 起」）、`get_status` 的 `good` 字段（`telemetry.js:102-104`）、`get_mini_app_ark` 的 `{app, meta}`、`fetch_ptt_text` 的 `{text}`、`get_msg` 的语音 `record` 段读取方式等。自研后端要么给出同形数据，要么在适配层做归一化。

### 2.6 未登记但被实际调用的 4 个 action（能力表缺口）

| action | 调用点 | 为什么会漏 | 建议 |
|---|---|---|---|
| `can_send_image` | `src/qq-runtime/engine-bot.js:236`（`canSendImage()`） | 不在三张能力表里 | 加入 capability 表（core/common 均可）；能力矩阵注明 |
| `can_send_record` | `src/qq-runtime/engine-bot.js:237`（`canSendRecord()`） | 同上 | 同上 |
| `delete_msg` | `src/qq-runtime/engine-bot.js:252`（`deleteMessage()`） | OneBot v11 有该 action，但表里漏登 | 加入；并补「撤回消息」事件（`notice/group_recall`、`notice/friend_recall`）契约说明 |
| `set_friend_remark` | `src/qq-runtime/engine-bot.js:301-303`（`setFriendRemark()`） | 不在表里 | 加入；若自研后端不支持则显式 `UNSUPPORTED_CAPABILITY` |

**风险**：`core.request()` 在 `action` 未声明时**不发请求就直接拒绝**（`core.js:550-555`）。若自研后端只声明 core+common，这 4 个 action 会不可用且报错文案指向 SnowLuma 扩展。解决：在 `ONE_BOT_CORE_ACTIONS` 里补登，或自研后端 `extraActions` 显式列出。

### 2.7 事件契约（main 实际消费的事件）

| 事件 | 处理函数 / 行为 | 证据 |
|---|---|---|
| `message` / `message_type=private` | `bot.onPrivateMessage` → 过滤 `sender.user_id === self_id` → `handleIncoming('private', user_id, event, cfg)` | `src/runtime/main.js:8010-8015`；`engine-bot.js:226-230` |
| `message` / `message_type=group` | `bot.onGroupMessage` → 过滤自己 → `handleIncoming('group', group_id, event, cfg)` | `src/runtime/main.js:8016-8020` |
| `message_sent` | `engine-bot.onMessage` 也接（`post_type` 为 `message` 或 `message_sent`） | `engine-bot.js:226-230` |
| `notice` / `notice_type=notify` | `handlePokeNotice(event)`（戳一戳） | `src/runtime/main.js:8021` |
| `notice` / `notice_type=group_ban` | `sub_type=ban` → mute（duration 秒）；`lift_ban` → unmute | `src/runtime/main.js:8123-8137` |
| `notice` / `notice_type=group_decrease` | `leave` → leave；`kick` / `kick_me` → kick | `src/runtime/main.js:8138-8150` |
| `notice` / `notice_type=group_admin` | `sub_type=set` / `unset` | `src/runtime/main.js:8151-8163` |
| `notice` / `notice_type=group_increase` | 入群 → join 通知 | `src/runtime/main.js:8164-8173` |
| `notice` / `notice_type=bot_status` | online / offline（SnowLuma 1.14.17+ 扩展；**可选**） | `src/runtime/main.js:8204-8216`；`core.js` 对该 notice 的专项处理 |
| `meta_event` / `meta_event_type=heartbeat` | 读 `status.good`；`noteUpstreamPacket` 记录（注释：SnowLuma 每 30 秒心跳） | `src/runtime/main.js:8184-8200`；`core.js` `_onBackendEvent` |
| `meta_event` / `lifecycle` / `connect` | core 标记连接就绪 | `src/qq-runtime/core.js:240-245` |
| WS 连接生命周期 | `bot.on('open')` / `bot.on('close')` / `bot.on('error')` | `src/runtime/main.js:8219,8379,8397` |
| 未消费事件 | 在 `src/` 未检索到 `group_recall` / `friend_recall` / `message_recall`、`group_upload`、`offline_file` 的订阅 | grep 无命中（本仓库现状） |

**事件信封**（`BackendAdapter` / `core` 约定，`core.js:198-246`）：

- 后端 `emit('event', evt)`：`evt` 是 **OneBot v11 形状**，必有 `post_type`，按 `message` / `message_sent` / `notice` / `meta_event` / `request` 分类。core 只额外解析 `meta_event.heartbeat.status`、`meta_event.lifecycle.connect`、`notice.bot_status`，**其余原样转发 `'event'`** → main 的 onEvent/onNotice 等。
- 生命周期/状态事件：`backend.emit('status', …)`、`'disconnect'`、`'reconnect'`（`core.js:204-213`）。
- core 向上转发：`'event'`、`'status'`、`'disconnect'`、`'reconnect'`；`status()` 返回 `{backend, connected, …}`（`engine.js:447-476`）。

### 2.8 响应信封与 `data` 形状要求

**请求信封**（所有后端）：成功 `{ok:true, data}`；失败 `{ok:false, code, error, hint}`（**永不 throw**，`adapter.js:207-215`；`core.js:527-614`）。

| action | 调用方依赖的 `data` 字段（至少） | 证据 |
|---|---|---|
| `get_login_info` | `user_id`、`nickname` | `mcp-host-server.js:60-70`（同形）；`main.js` 登录态 |
| `get_status` | `good`（在线判定）；`online` | `telemetry.js:102-104` |
| `get_group_info` / `get_group_member_info` / `get_group_member_list` / `get_friend_list` | 保持 OneBot v11 字段名（上层直接读） | `engine-bot.js:253-275` |
| `send_private_msg` / `send_group_msg` / `send_msg` | `message_id`（上层以 `sent.messageId` / `message_id` 读回） | `console.js:3396-3412`；`voice.js:438-450` |
| `get_msg` | OneBot v11 message 对象（`message_id`、`message`、`sender`、`message_type` 等） | `voice.js:438-450` |
| `get_forward_msg` | 合并转发消息结构（`messages` 等） | `scripts/test-forward.mjs` |
| `get_image` | 图片 `file` / `url`（base64 或路径，按上层用法） | `engine-bot.js:277` |
| `fetch_ptt_text` | `{ text }` | `voice.js:492-504`；`console.js:3396-3412` |
| `get_mini_app_ark` | `{ app, meta }`（`appid` 由 SnowLuma 侧写死；自研后端需自带/可配置） | `main.js:2760-2765` |
| `fetch_face_entity` | 表情实体结构（上层合并进表情库） | `engine-bot.js:278-280` |
| QZone 6 个 action | 保持当前 `mcp-social.js` 工具层读取的结构（`qzone_*` 工具实现） | `src/mcp-social.js`；`plugins/...` 客户端 |
| 写操作（禁言/踢人等） | `{}` 或原样透传；上层只看 `ok` | `engine-bot.js:291-316` |

> 建议为每个 action 增加**契约测试**：给定一个假 native 后端，断言 `data` 最小字段集合；避免到 B 站卡片或语音回读时才炸。

---

## 3. 配置契约

### 3.1 `loadConfig()` 的结构与合并语义

`src/runtime/helpers.js:867-1375` 的 `loadConfig()` **不是逐键白名单**：它先读 `config.json`（读不到或坏格式时按既有默认策略），然后**手工构造**顶层对象；已列出的对象里，`dsh`、`snowluma`、`agent`、`qq`、`social`、`socialV2` 等用 `...spread` 合并文件对象 → **对象内未知子键会保留**；**未列出的顶层键会被丢弃**。

| 顶层键 | 默认值（关键项） | 后端相关性 | 证据 |
|---|---|---|---|
| `snowluma` | `wsUrl:'ws://127.0.0.1:3001'`、`accessToken:''` + 文件内全部 `...snowluma` | **SnowLuma 专用**（legacy） | `helpers.js:888` |
| `qq` | `backend:'legacy-snowluma'`、`enabled:false` + 文件内全部 `...qq` | **新后端入口** | `helpers.js:903-909` |
| `agent` | `enabled:false`、`baseUrl:''`、`chatUrl:''`、`apiKey:''`、`apiKeyEnv:'DEEPSEEK_API_KEY'`、`model:''`、`reasoningEffort:''`、`provider:''` + 文件全部 | LLM 侧，与 QQ 传输无关 | `helpers.js:892-902` |
| `dsh` | 若干字段 + 文件全部 | 无关 | `helpers.js:872-887` |
| `ownerQQ` / `admin` | `''` / `''` | 上层授权，保留 | `helpers.js:910-917` |
| `allow` / `deny` / `allowAllWhenEmpty` | `[]` / `[]` / `false` | 白名单，保留 | `helpers.js:918-931` |
| `agentPreset` / `workspaceTitle` / `sessionCwd` | `'qq-chat'` / `'QQ 聊天'` / 默认 | 保留 | `helpers.js:910-916` |
| `ackMessage` / `sendDelayMs` / `questionTimeoutMs` | `'🤔 收到，正在思考…'` / `300` / `300000` | 保留 | `helpers.js:932-934` |
| `consolePort` / `consoleToken` | `3100` / `''` | 保留（本地控制台） | `helpers.js:935-936` |
| `security` / `fishGuard` / `pricing` | 默认对象 | 保留 | `helpers.js:938-944` |
| `social` / `socialV2` | 大段默认（`tools.*`、`wake.*`、`agentPreset:'qq-chat-v2'` 等） | 保留 | `helpers.js:945-1280` |
| `role` / `chat` / `greetings` / `purpose` / `biliBridge` | 默认对象 | 保留 | `helpers.js:1281-1374` |

### 3.2 `snowluma.*` 键

| 键 | 示例/默认 | 读取点 | 说明 |
|---|---|---|---|
| `wsUrl` | `ws://127.0.0.1:3001`（example） | `src/runtime/main.js:8005`；`src/snowluma-conn.js`；`qq-runtime/discovery` | legacy WS 地址 |
| `httpUrl` | `http://127.0.0.1:3000`（example） | `engine.js:22` 等 legacy 直连 | legacy HTTP 地址；`loadConfig` 默认对象**没有** httpUrl 键（靠 example/spread） |
| `accessToken` | `''` | `engine.js` legacy 请求头；`main.js:8263` 等 | HTTP Bearer token（与 WS token 不同，`main.js:8262-8266` 注释） |
| `followDiscoveredEndpoint` | `true` | `src/runtime/main.js:8270-8300` | 自愈时是否用发现到的 wsUrl 覆盖配置并写回 |
| `silenceWarnMs` | `600000` | `src/runtime/main.js`（告警节流） | 仅提示用 |
| `launcherPath` / `launchScript` | `''` | `src/qq-runtime/starter.js`；`desktop` | 启动器路径；`starter.js:16-21` 亦有内置候选 |
| `allowLaunch` | `false` | `src/qq-runtime/engine.js:50`（`qq.autoStart` 映射） | 是否允许自动拉起 SnowLuma |
| `homeDir` | `''` | `src/runtime/main.js:2879`；`src/mcp-host-server.js:49`；`discovery.js` | SnowLuma 安装目录 |
| `downloadUrl` | GitHub releases 链接 | `snowluma-api.js` / UI | 仅 UI 提示/下载 |
| `autoStart` | （example 未列） | `desktop/main.cjs:138-144` | 仅桌面宿主读取 |

环境变量：`SNOWLUMA_HOME`、`SNOWLUMA_HTTP_URL`、`SNOWLUMA_TOKEN`（`src/snowluma-conn.js:44,129,131`）。

### 3.3 `qq.*` 键（当前真实读取点）

| 键 | 类型 / 默认 | 读取点 | 状态 |
|---|---|---|---|
| `qq.backend` | `'legacy-snowluma'`（缺省）；可选 `external-onebot`、`mock`（`createBackendFromSpec` 亦接受别名 `external` / `onebot` / `snowluma`） | `engine.js:36-39,543-553`；`core.js:21,55-58` | 生效 |
| `qq.enabled` | `false` | **无生产读取点**（grep `qq.enabled` / `qq?.enabled` 在 `src/` 与 `plugins/SurfCore-X/lib/` 0 命中；`helpers.js:903-904` 注释写「新运行时由它显式打开」） | ⚠️ 写着未接线 → 必须定义语义或删掉 |
| `qq.autoStart` / `qq.allowLaunch` | `false` | `engine.js:44-53` | 生效（映射为 `allowLaunch`，仅 external-onebot 有意义） |
| `qq.timeoutMs` / `qq.requestTimeoutMs` | 缺省 20000 | `engine.js:396-397` | 生效（仅 nonlegacy；**legacy 固定 15s**，`engine.js:23,303`） |
| `qq.homeDir` / `qq.httpUrl` / `qq.wsUrl` / `qq.accessToken` / `qq.uin` / `qq.launcherPath` | — | `engine.js:43`（整体 spread 到 backend 选项）；`external-onebot.js:42-113` | 透传给 external-onebot；`engine.js:62-65` 已列 `qq.accessToken/httpToken/wsToken` 为脱敏字段 |
| `qq.*` 其余未知键 | — | `...qq` 透传 | 保留 |

> 注意：`engine.js:543-553` 的 `request()` 只允许 `legacy-snowluma` / `external-onebot` / `mock` 三种，其他 kind 直接报 `QQ_RUNTIME_INVALID_ARGUMENT`。新增 `native` 必须同步改这里与 `resolveQQBackend`。

### 3.4 `agent.*` 及与 QQ 无关的键

- `agent.*` 是**外部 LLM Agent** 的配置（不是 QQ 传输）。默认见 `helpers.js:892-902`；`apiKey` 已知敏感（`store.js` 的 `SECRET_PATHS` 有 `agent.apiKey`）。自研 QQ 后端**不需要改** `agent.*`。
- `dsh.*`（DSH 网关地址等）、`consolePort/consoleToken`、`ownerQQ/admin/allow/deny`、`social*/role/chat/greetings/purpose/biliBridge/fishGuard/security/pricing` 都是**传输之上**的配置，后端无关，保留。

### 3.5 加载 / 保存 / 脱敏链

1. **读**：`loadConfig()` 每次调用重新读 `config.json`（`helpers.js:867-871`）；mcp-snowluma-safe / mcp-social 每次工具调用都重新读并新建 engine（`mcp-snowluma-safe.js:93-97`；`mcp-social.js:41-50`）。
2. **保存**（插件侧）：`saveQqConfig` = `readQqConfig` → `restoreMaskedSecrets` → `deepMerge` → `normalizeQqConfig` → `backupFile` → `writeJsonAtomic` → `redactForUi`（`plugins/SurfCore-X/lib/store.js:595-602`）。
3. **脱敏**：`SECRET_PATHS` 当前为 `dsh.authToken`、`snowluma.accessToken`、`webSearch.apiKey`、`consoleToken`、`agent.apiKey`（`store.js:170-176`）；UI 值 `'********'`（`store.js:545-552`）；回传时 `restoreMaskedSecrets` 还原（`store.js:560-571`）；`deepMerge` 拒绝 `__proto__/prototype/constructor`（`store.js:188-198`）。
4. **自愈写回**：`main.js:8250-8330` 在 legacy 连接过程中会把发现到的 token / wsUrl 写回 `config.json`（且 `followDiscoveredEndpoint=false` 时只自愈 token 不改 URL）。

**后端无关化要求**：新增的 native 凭据（如登录票据、设备标识、session key）必须：
- 放进 `SECRET_PATHS`（`qq.native.*` 精确路径）与 `engine.js` 的 secrets 列表；
- 不进日志、不进 `status()` / `/api/*` 明文、不进导出包；
- 保存走同一条 `saveQqConfig`（掩码 → 还原 → 原子写）。

### 3.6 建议的配置契约（新键，待评审）

| 键 | 建议默认 | 说明 |
|---|---|---|
| `qq.backend` | `'legacy-snowluma'` 不变，新增枚举 `'native'`（名字待定） | 缺省仍走 legacy；只有显式写 `native` 才启用新后端 |
| `qq.enabled` | 现状 `false` 且无读取点。二选一：A) 在 nonlegacy（external-onebot / mock / native）分支把 `qq.enabled=false` 定义为「显式打开才由新运行时接管」，并在 UI 生效；B) 从 UI/示例移除该假开关。**不要**改变 legacy 的缺省行为 | 注释（`helpers.js:903-904`）已描述「新运行时由它显式打开才接管」，但代码没接线 → 需要决定 |
| `qq.native.*` | 结构待定（如 `account`、`dataHome`、`loginMode`） | 放进 `qq` 命名空间即可被 `...qq` 保留；**不要**把 QQ 密码/明文 token 写进 `config.json`，改存受保护的本地凭据文件或 OS 凭据库 |
| `snowluma.*` | 不动 | legacy 保留时继续用；native 模式下**忽略**并在 UI 标注「未使用」 |
| `config.example.json` | **当前没有 `qq` 段**（`config.example.json:58-70` 只有 `snowluma`） | 应补 `qq` 段与 `qq.backend` 注释，否则新后端不可发现 |
| 迁移 | `legacy-snowluma` 默认 + 启动日志打印 `qqBackendLabel` | 不做静默迁移；用户显式切换后失败要可回退 |

---

## 4. 现有后端抽象层评估与自研后端接口

### 4.1 分层评估

| 组件 | 位置 | 职责 | 已覆盖 | 缺口 / 风险 |
|---|---|---|---|---|
| `BackendAdapter` / 错误码 / 能力表 | `src/qq-runtime/adapter.js:14-279` | 后端基类、`QQ_RUNTIME_CODES`、能力登记、`supports()` | `request/start/stop`、`capabilities`、`health`、`getState` 约定；默认能力假设 | 不约束事件接口；能力表缺 4 个 action；默认 hint 文案写死 SnowLuma 与端口 3000/3001（`adapter.js:33-80`） |
| `QqRuntimeCore` | `src/qq-runtime/core.js:20-614` | 生命周期、健康、能力协商、超时/取消、事件总线 | `start/stop/request/health/status`、`on/off/once`、`_onBackendEvent`（heartbeat/lifecycle/bot_status）、超时与 `AbortController` | 不是 QQ 协议实现；只认已声明 action（`core.js:550-555`）；事件形状靠后端自觉 |
| `ExternalOneBotBackend` + `transport.js` | `src/qq-runtime/external-onebot.js`；`transport.js:68-314` | 连**已存在**的 OneBot v11 实现：发现配置、探活、WS 重连、HTTP 请求 | HTTP/WS、token、重连、`onebot_<uin>.json` 读取、retcode 映射（1401/1403/401/403→AUTH_FAILED；1404/103/404/405→UNSUPPORTED） | 依赖另一个 OneBot 实现；发现/启动器写死 SnowLuma；不是自研实现 |
| `MockOneBotBackend` | `src/qq-runtime/mock.js` | 离线内存桩（selfId 10001、群 20001、好友 30001；可 `simulate*` 事件） | 核心 action 与事件模拟 | 假数据；SnowLuma 扩展默认不支持（需 `extraActions`）；仅测试用 |
| `createEngineBotAdapter` | `src/qq-runtime/engine-bot.js:28-320` | 把 engine 事件/动作适配成 main 熟悉的 SDK 客户端面 | main 用到的 `bot.*` 方法全覆盖（见 §1.2 E02）；`onPrivateMessage/onGroupMessage/onNotice(type,h)/onBotStatus/onEvent` | 反向胶水；不含全部扩展（`fetch_ptt_text`、QZone 等 main 直接用 `qqEngine.request`）；4 个未登记 action |
| `createQQEngine` | `src/qq-runtime/engine.js:1-572` | 统一门面：选后端、脱敏、status/start/stop/loginInfo | legacy 与 nonlegacy 分流；`backend` 标签 | legacy 固定 15s、不读 `qq.timeoutMs`；legacy 事件独立于 core；`init` 时依赖顶层 SDK import（见 §1.3） |
| `createQqRuntimeServer` | `src/qq-runtime/server.js:1-452` | OneBot v11 服务端壳 | HTTP action 路由、`/health`、`/status`、鉴权、WS 事件与 action 回退；仅 loopback（`server.js:31-34`）；失败也 HTTP 200 + retcode（`server.js:319-329`） | 只做协议壳：action 实现靠注入的 handler（`handler` 参数）；不能当作 QQ 协议实现 |
| 发现 / 启动器 | `src/qq-runtime/discovery.js`；`starter.js` | 扫描 SnowLuma 安装、读 onebot 配置、探活、`launcher.bat` 启动（`allowLaunch=false` 拒绝启动） | 可注入 `spawnImpl` 测试 | 名称/默认路径专属；native 需要另一套（或进程内自启） |

### 4.2 已覆盖 vs 缺口

**可以直接复用**：
- `BackendAdapter` + `QQ_RUNTIME_CODES` 的「`{ok,code,error,hint}` 永不 throw」约定（`adapter.js:207-215`）；
- `QqRuntimeCore` 的 start/health/超时/取消/事件总线与状态结构；
- `engine-bot.js` 的「SDK 形 bot」适配（main 不用改一行即可吃 native 事件，前提是事件是 OneBot v11 形状 + 上述事件类型）；
- `createQQEngine` 门面与 `qqBackendLabel`（`main.js:8000-8008`）；
- `createQqRuntimeServer` 作为兼容服务端 / 测试桩（如果 native 想对外暴露 OneBot 给第三方，也可复用）；
- `mock.js` 作为契约测试基座。

**缺口（必须补）**：
1. **QQ 协议实现**（登录、心跳、收发、媒体上传下载、群管、风控、加密/签名）——仓库内没有；`external-onebot` 只是客户端，`server.js` 只是壳。
2. **12 个 SnowLuma 扩展 action** 的等价实现或降级策略（§2.5）。
3. **4 个未登记 action** 的能力表登记（§2.6）。
4. **事件形状与事件清单** 的明确文档（§2.7 已草拟），特别是 `bot_status`、`group_recall/friend_recall` 等是否支持。
5. **`data` 形状契约**（§2.8）与契约测试。
6. **`@snowluma/sdk` 去硬依赖**（§1.3）、`snowluma-conn` / 发现 / 启动器 / 自愈 / 管理面 / 桌面托管按 backend 分支（§5）。
7. **错误 hint 去 SnowLuma 化**：`adapter.js` 默认 hint 与 `engine.js:24` 的 `LEGACY_HINT` 等写死 SnowLuma；native 失败时应说「QQ 后端未就绪 + 该点什么（重新扫码/启动/查看状态）」。

### 4.3 自研后端必须实现的接口（建议规范，待评审）

```js
// src/qq-runtime/native-backend.js（命名待定）—— 继承 BackendAdapter
class NativeQqBackend extends BackendAdapter {
  // 1) 能力声明
  capabilities() {
    return {
      assumeCore: true,
      assumeCommon: true,
      extraActions: [
        // 补齐 engine-bot 的 4 个未登记 action
        'can_send_image', 'can_send_record', 'delete_msg', 'set_friend_remark',
        // SnowLuma 扩展：支持的写在这里；不支持的不要声明（让 core 给出 UNSUPPORTED_CAPABILITY）
        'fetch_ptt_text', 'fetch_face_entity', 'get_mini_app_ark', /* … */
      ],
      passthroughUnknown: false, // 默认拒绝未知 action，避免静默
    };
  }

  // 2) 生命周期
  async start(options)   // 登录 / 恢复会话 / 建立事件循环；失败 → {ok:false, code, error, hint}
  async stop()           // 幂等；关闭连接、释放资源

  // 3) 动作
  async request(action, params, { timeoutMs, signal }) // → {ok:true,data} | {ok:false,code,error,hint}
  async health()         // 可选：连接/登录/心跳时间
  getState()             // 可选：{ online, user_id, nickname, … }

  // 4) 事件/状态（core 约定：emit('event'|'status'|'disconnect'|'reconnect')）
  //    'event' 的 evt 必须是 OneBot v11 形状，见 §2.7
}
```

**必须发出的最小事件集**（否则 main 的现有功能会少一块）：

| 事件 | 必须? | 说明 |
|---|---|---|
| `message`（private / group） | ✅ 必须 | 含 `message_id`、`user_id`、`group_id`、`message`（string 或段数组）、`sender`、`self_id`、`time` |
| `message_sent` | 建议 | 自己发出的消息回显（`engine-bot.onMessage` 会接） |
| `notice/notify`（`poke`） | ✅ 必须 | 戳一戳（`main.js:8021`） |
| `notice/group_ban`、`group_decrease`、`group_admin`、`group_increase` | ✅ 必须 | 群管状态与通知（`main.js:8123-8173`） |
| `meta_event/heartbeat`（`status.good`） | ✅ 必须（或至少周期性 `status`） | 在线判定（`main.js:8184-8200`） |
| `meta_event/lifecycle/connect` | 建议 | core `_onBackendEvent` 依赖它标记就绪 |
| `notice/bot_status` | 可选 | SnowLuma 扩展；non-SnowLuma 后端没有也不应报错 |
| `notice/group_recall` / `friend_recall`、`request`（加好友/加群申请） | 视功能 | 本仓库 `src/` 当前没有订阅 recall；若后续要支持撤回提示/申请处理，需要新增消费端 |

**事件与 action 的共同约束**：
- 事件对象必须可被 `JSON.stringify`（会进日志/仪表盘）；
- ID 统一为字符串（消息 ID 可为负整数——参考 `main.js` 的 `reply` 段校验 `/^-?[1-9]\d*$/`）；
- 未知事件不应让适配层抛错；core 对 unknown `post_type` 只是转发（`core.js:246`）。

### 4.4 能力矩阵（自研后端视角）

| 能力域 | 动作 / 事件 | 优先级 | 备注 |
|---|---|---|---|
| 账号与在线 | `get_login_info`、`get_status`、`get_version_info`、heartbeat | **P0** | 没有它 `status`、telemetry、登录检查全挂 |
| 好友/群/成员读取 | `get_friend_list`、`get_group_list`、`get_group_info`、`get_group_member_info`、`get_group_member_list`、`get_stranger_info` | **P0** | 上层鉴权/白名单/提示都依赖 |
| 收发消息 | `send_private_msg`、`send_group_msg`、`send_msg`、`get_msg` | **P0** | 含文本/at/reply/表情/图片/语音段 |
| 消息事件 | `message` private/group | **P0** | `message_sent` 建议 |
| 戳一戳 | `send_poke`、`group_poke`、`friend_poke`、`notice/notify` | P1 | main 订阅 `notify`；发送在 `engine-bot.js:282-290` |
| 群管 | `set_group_ban`、`set_group_kick`、`set_group_leave`、`set_group_whole_ban`、`set_group_admin`、`set_group_card` | P1 | 与 `group_*` 通知/申请联动 |
| 关系 | `set_friend_add_request`、`set_group_add_request`、`delete_friend`、`send_like`、`get_profile_like`、`set_qq_profile`、`set_friend_remark` | P1 | `set_friend_remark` 未登记见 §2.6 |
| 历史/转发 | `get_group_msg_history`、`get_friend_msg_history`、`get_group_system_msg`、`get_forward_msg` | P1 | 话题/上下文与转发展开 |
| 媒体 | `get_image`、`get_record`、`upload_group_file`、`upload_private_file`、`get_record` | P1/P2 | 需处理文件路径/下载鉴权 |
| 表情 | `fetch_face_entity`、`fetch_custom_face_detail`、`add_custom_face`、`modify_custom_face` | P2 | **SnowLuma 扩展**；不支持时显示降级 |
| 语音转文字 | `fetch_ptt_text` | P2 | **SnowLuma 扩展**；腾讯侧 ptt→text 能力 |
| 卡片 | `get_mini_app_ark` | P2 | **SnowLuma 扩展**；B 站卡片 miniapp 模式，缺它时 `link` 卡仍可用（`main.js:2750-2768`） |
| QZone | 6 个 `*_qzone` action | P2 | **SnowLuma 扩展**；用户明确要「动态」功能才必需 |
| 撤回 | `delete_msg` + recall 通知 | P2 | `delete_msg` 未登记见 §2.6 |
| 其他 | `get_record`、`can_send_image`、`can_send_record` | P2 | 4 个未登记 action 中的两个查询类 |

### 4.5 路线对比（至少两条）

| 路线 | 做法 | 收益 | 成本 / 风险 | 判断 |
|---|---|---|---|---|
| **A. 在 `qq-runtime` 内新增 `native` 后端（推荐）** | 实现 `BackendAdapter`：内部对接自研 QQ 协议层；对外输出 OneBot v11 形状 action/event + SnowLuma 扩展 action（能做的做） | 复用 core/engine/engine-bot/测试；上层（MCP 工具、preset、main）**零改动**；legacy 可直接回退 | 需自研/合规获取 QQ 协议实现（登录、风控、加密是重活）；12 个扩展 action 需逐个决策 | 推荐，作为独立后端 kind 灰度 |
| B. 只保留 `external-onebot`，让用户自装别的 OneBot v11 实现 | 不改代码，仅泛化发现/启动器 | 成本最低 | 没达成「去 SnowLuma 前置」目标；用户仍要装一个外部 QQ 协议实现 | 只能作为兜底，不能作为答案 |
| C. 把 `server.js` 填满当作自研后端 | 在 OneBot 服务端壳里直接实现 QQ | 看似复用 | 壳只做路由/鉴权；仍要写完整 QQ 协议；且 `server.js` 的 loopback/HTTP 200 语义与真实后端耦合 | 不推荐（概念错位） |
| D. 重写 runtime/main.js 与插件上层 | 弃用 OneBot 形状 | 可彻底去 SnowLuma | 改动面巨大（main 数千行、MCP、插件、preset 全部重写），回滚难 | 不推荐 |

**建议**：A + 「OneBot v11 JSON 作为 **SurfCore 内部线协议**」——自研后端只在内部讲 QQ 协议，对外仍吐 OneBot v11 形状与同名扩展 action。这样 MCP 工具名、preset、插件、`engine-bot` 都不用动，且 legacy 可并行存在直到 native 稳定。

---

## 5. 去 SnowLuma 前置的影响面

### 5.1 可以保留（与后端无关或可复用）

| 层 | 内容 | 证据 |
|---|---|---|
| MCP 工具名 / serverName | `mcp__snowluma__*`、`mcp__social__*`、MCP 注册 `serverName:'snowluma'` | `scripts/setup-dsh.mjs:149-175`；`src/agent/local-client.js:471-474` |
| 工具白名单 | `SAFE_PREFIXES` 含 `mcp__snowluma__`、`mcp__social__` 等；`qq-tool-restrict.mjs` 各 preset 副本 | `src/agent/presets.js:20-30`；`plugins/SurfCore-X/qq-tool-restrict.mjs`；`dsh/agent-presets/qq-chat/agent.cordis.yml:36,45` |
| MCP server 实现 | `mcp-snowluma-safe.js`、`mcp-social.js` 已走 `createQQEngine`，仅看 `qq.*`/`snowluma.*` 配置 | `src/mcp-snowluma-safe.js:93-97`；`src/mcp-social.js:41-50` |
| `main.js` 事件/发送逻辑 | 只看 OneBot v11 事件形状与 `send_*`/`get_*` 返回 | `main.js:2710-2768,8010-8216` |
| `engine-bot.js` | 纯 Node、无 SDK；SDK 形 bot 适配 | `engine-bot.js:1-9` |
| `server.js`、`mock.js` 测试基座 | 兼容/测试用 | `server.js`；`mock.js` |
| 插件业务模块 | 聊天、白名单、记忆、B 站卡（`link` 模式）、fish-guard、socialV2 唤醒等上层逻辑 | `plugins/SurfCore-X/lib/**`；`src/bridge/**` |
| 通用配置 | `ownerQQ/admin/allow/deny/social*/agent*/role/chat/...` | `helpers.js:892-1374` |

### 5.2 必须切换 / 兼容（按 backend 分支）

| 层 | 现状（SnowLuma 耦合） | 自研后端需要做什么 | 证据 |
|---|---|---|---|
| 启动依赖 | 顶层静态 import SDK（main/helpers/console/voice） | 动态化/删死 import；legacy 才加载 SDK | §1.3；`package.json:88-89` |
| 后端选择 | `resolveQQBackend` 缺省 legacy；`request` 白名单 3 种 | 扩枚举 `native`，加入 `request` 白名单、`buildQQBackendOptions`、状态文案 | `engine.js:36-39,391-411,543-553` |
| 事件流 | legacy 直接 SDK WS；nonlegacy engine-bot | native 走 engine-bot（现有代码可不动，只要 native 发出正确事件） | `main.js:8000-8008`；`engine-bot.js` |
| 启动/自动拉起 | `starter.js` 找 SnowLuma、`qq.autoStart→allowLaunch` | native 自己的启动方式（进程内 / 子进程）；SnowLuma 启动器仅 legacy/external | `starter.js:16-21,92-155`；`engine.js:44-53` |
| 连接自愈 | `applyHealedTokens` 改 token/URL 并写回 config | **native 不执行**；只在 legacy 分支调用 | `main.js:8250-8300` |
| 发现 / token 读取 | `snowluma-conn.js`、`discovery.js` 读 SnowLuma 目录与 `onebot_<uin>.json` | native 不需要；保留给 legacy/external | `snowluma-conn.js:44-208`；`discovery.js:13-170` |
| 管理面 | `snowluma-api.js` 调 SnowLuma WebUI 管理 API（x-snowluma-token）；插件 `/dsh-surfcore/api/snowluma/*` 路由 → `handleSnowLuma`；UI 端口回退 5100 | native 模式：隐藏 SnowLuma 管理区或显示「不适用」；若要账号管理，另做 native 控制面 | `plugins/SurfCore-X/lib/snowluma-api.js:61-190`；`plugins/SurfCore-X/lib/index.js:1656-1660,1684-1790,3151`；`plugins/SurfCore-X/lib/client.js:983-984` |
| 插件配置 UI | `client.js:983-984`、`store.js` 读 `snowluma.httpUrl/accessToken` | 增加 `qq.backend` 选择与 `qq.native.*` 字段；按 backend 显示不同字段；旧字段保留 | `plugins/SurfCore-X/lib/client.js:983-984`；`store.js:172,589` |
| 桌面托管 | `ensureSnowLuma/stop/restart`、5100/3000 端口、`snowluma.autoStart` | 按 `qq.backend` 跳过 SnowLuma 托管；native 的启停/登录状态接入桌面 | `desktop/main.cjs:138-144,223-231,246-255`；`desktop/host/snowluma.mjs:144` |
| 桌面 UI | qq-bridge 页面显示 SnowLuma 状态与 WebUI 嵌入 | 显示后端标签（`qqBackendLabel`）；native 下换 native 状态/二维码登录（如需要） | `desktop/renderer/qq-bridge/*`；`main.js:8000-8008` |
| MCP host 状态工具 | `mcp-host-server.js` 直连 SnowLuma | 已下线（`setup-dsh.mjs:143-147`）；保持不注册即可 | `mcp-host-server.js:49-87` |
| 错误提示 | `adapter.js:33-80` 默认 hint、`engine.js:24` 写死 SnowLuma/端口 | native 分支给出自己的 hint（重新登录/启动/查看状态）；`engine` 按 backend 选 hint | `adapter.js:33-80`；`engine.js:24,331` |
| 提示词文案 | presets 文本里多处 `SnowLuma` 字样 | 不急于改（不是 ABI）；可后续统一改为「QQ 后端」；改前先跑 preset 契约测试 | `dsh/agent-presets/qq-chat/agent.cordis.yml`、`qq-chat-v2/agent.cordis.yml:25-26` |

### 5.3 工具名 / 提示词 ABI 清单（不能随意改）

`mcp__snowluma__` 硬编码出现点（grep 结果）：

| 位置 | 说明 |
|---|---|
| `src/agent/presets.js:23,196` | `SAFE_PREFIXES` 与工具白名单 |
| `plugins/SurfCore-X/lib/modules/registry.js:53,1073` | 模块注册/工具名 |
| `dsh/agent-presets/qq-chat/agent.cordis.yml:36,45` | preset 工具列表 |
| `dsh/agent-presets/qq-chat-v2/agent.cordis.yml:25-26` | 前缀说明与「全部 QQ 工具都是 `mcp__snowluma__` 开头」 |
| `src/agent/local-client.js:471-473` | 本地 agent 的 MCP serverName 必须 `snowluma` |
| `src/runtime/helpers.js:646` | 本地工具白名单 |
| `src/runtime/main.js:3149`、`src/bili-share-scheduler.js:77`、`src/billing-report.js:286` | 工具调用/统计中的前缀 |

→ **结论**：可以「去 SnowLuma 前置」，但不应把 MCP server 名/工具前缀改为 `qq` 或 `native`，否则 preset 白名单、本地 agent、插件注册表、计费统计、提示词会一起断。

### 5.4 测试影响

| 测试脚本 | 覆盖 | 去前置影响 |
|---|---|---|
| `scripts/test-qq-runtime.mjs` | Mock + Core、transport、discovery、starter、server.js、端到端 ExternalOneBotBackend | 仍有效（server/external 保留）；新增 native 契约测试（events/data 形状） |
| `scripts/test-qq-engine.mjs` | 后端选择缺省 legacy / mock / external、autoStart→allowLaunch、mock 请求与事件、legacy 假 HTTP 错误与脱敏、事件订阅失败不阻断 | 需加 `native` 分支断言；`request` 白名单变更要同步 |
| `scripts/test-qq-engine-bot.mjs` | engine-bot 适配器 | 应保持绿；补 4 个未登记 action 的用例 |
| `scripts/test-onebot-connection.mjs` | 手工用 `@snowluma/sdk` 连 SnowLuma WS | legacy 专用；去前置后保留为 legacy 手工脚本，不进默认套件 |
| `scripts/test-snowluma-conn.mjs` | `snowluma-conn` 自发现/token | legacy 专用 |
| `scripts/test-snowluma-channel-gate.mjs`、`test-snowluma-embed.mjs`、`test-snowluma-host-control.mjs`、`test-snowluma-host-unify.mjs`、`test-snowluma-manager.mjs`、`test-snowluma-upstream-health.mjs` | SnowLuma 管理面/桌面托管/嵌入 | native 下应 **跳过或分支**；断言里写死的文案/端口需按 backend 调整 |
| `scripts/test-qq-preset-contract.mjs`、`test-agent-presets.mjs`、`test-agent-preset-patches.mjs`、`test-preset-local-tools.mjs`、`test-preset-prompt.mjs` | preset 提示词与工具白名单契约 | **不能红**：工具名前缀保持即可 |
| `scripts/test-mcp-servers-stdio.mjs` | MCP server stdio 冒烟（含 `serverName:'snowluma'`） | 保持 serverName 即可；容器变量 `DSH_*`（实际以脚本为准） |
| `scripts/test-qq-mode-plugin.mjs` | 插件 `qq_mode` 命名空间 | 如果插件加 backend 字段，需扩展测试 |
| `scripts/test-desktop-qqbridge-shell.mjs`、`test-qqbridge-model.mjs`、`test-qqbridge-ui-render.mjs`、`test-console-ui.mjs` | 桌面 shell、模型、UI 渲染、控制台页 | 若新增 native 状态/按钮，需要补 fixture 与断言 |
| `scripts/test-forward.mjs`、`test-qq-at.mjs`、`test-qq-fish-guard.mjs`、`test-qq-model-view.mjs`、`test-social-store.mjs`、`test-voice-*.mjs`、`test-sticker-*.mjs` | 转发/at/钓鱼/模型视图/社交/语音/表情 | 功能测试，最好跑一遍「目标为 native 或 native 假后端」；现有多数走 mock/engine |
| `scripts/test-qq-runtime.mjs`、`test-qq-engine.mjs` 中「错误文案含 SnowLuma」的断言 | 文案写死 | 改 hint 时要同步断言，或断言 `code`/非空 `hint` 而非具体字样 |

### 5.5 数据与共享包边界

| 要求 | 依据 / 落点 |
|---|---|
| 不把 SnowLuma 本体/资产打进仓库或共享包（它是第三方专有运行时，不随仓库分发） | `AGENTS.md` §2「环境事实」；`docs/reviews/snowluma-license-and-source.md` §4-§5 |
| 用户数据（`config.json`、`state/*` 的 token、聊天内容）不进共享包/日志/回复 | `AGENTS.md` 铁律 7；`store.js:170-176,545-571`；`engine.js:62-65` |
| 新增 native 凭据（session、cookie、设备信息）纳入脱敏与 `SECRET_PATHS` | §3.5 |
| 插件 / 模块导出、`/api/*` 响应、`status()` 不返回原始 token | `redactForUi` 链（`store.js:545-552`）；`engine.js` 脱敏 |
| 分享给朋友时：`config.json`、`state/`、登录态、`node_modules` 里的专有包不随包出去 | `docs/reviews/snowluma-license-and-source.md` §5.4（以该文为准） |

---

## 6. 风险与兼容策略

### 6.1 风险台账

| # | 风险 | 触发 | 影响 | 缓解 / 验收 |
|---|---|---|---|---|
| R1 | 顶层静态 `@snowluma/sdk` import → 没装 SDK 时 native 也起不来 | 全新安装 / 去掉依赖后 | 启动崩溃 | 动态 import + 删死 import；加「SDK 不可用但 native 启动」测试 |
| R2 | 默认仍是 legacy → 新后端「上线了但没人用」 | 用户不切配置 | 新后端无流量 | UI 显示当前后端；引导切换；日志 `qqBackendLabel`；切后失败可回退 |
| R3 | SnowLuma 扩展缺失 → B 站 miniapp 卡、语音转文字、QZone、自定义表情静默坏掉 | native 未实现扩展 | 功能缺失/报错不明 | `UNSUPPORTED_CAPABILITY` → 前端显式展示；卡片降级 `link`；能力探测 |
| R4 | 4 个未登记 action 被 core 拒绝 | 任何后端调 `can_send_image` 等 | 功能直接不可用 | 扩表 / `extraActions`；测试覆盖 |
| R5 | `data` 形状不一致（`message_id`、`{app,meta}`、`{text}`、QZone 结构…） | native 自定字段名 | 运行时 TypeError / 静默错 | §2.8 契约测试；适配层归一化 |
| R6 | 事件不全/重复/乱序 → 群管错乱、重复回复 | native 事件发不全 | 状态漂移 | §2.7 事件契约测试；`message_id` 去重（如上层已有） |
| R7 | 自愈写回 `config.json` 覆盖用户端点 | `applyHealedTokens` 在 native 也跑 | 配置错乱 / 凭据写坏 | native 不调用；只在 legacy 分支 |
| R8 | SnowLuma 管理面仍在 UI 显示「离线」 → 用户以为后端挂了 | native 下仍查 5100 | 误判 | 按 backend 隐藏/改文案；状态来源统一走 `engine.status()` |
| R9 | 桌面仍自动拉起 SnowLuma | `snowluma.autoStart` / `ensureSnowLuma` | 多启一个进程/端口冲突 | `qq.backend !== legacy-snowluma` 时跳过；仅 external/legacy 托管 |
| R10 | 新凭据泄漏 | 日志/状态/导出/UI | 安全红线 | §3.5 脱敏 + `SECRET_PATHS` + 审计 |
| R11 | 合规风险 | 直接参考/复用 SnowLuma 源码或资产 | 许可/分发问题 | 按 `snowluma-license-and-source.md` §4-§5 clean-room；不拷资产 |
| R12 | 现有测试断言写死 SnowLuma 文案/端口 | 改 hint 后 | 回归测试变红 | 先加 backend 分支断言再改；保留 legacy 断言 |
| R13 | `qq.enabled` 假开关 | 用户改它没效果 | 预期落空 | 实现语义或从 UI 删除；文档写清 |
| R14 | mock 测试带来虚假信心 | 只在 mock 上测试 | 真实协议一接就炸 | 增加与 native 适配层的契约测试；尽早真实环境小号验收 |

### 6.2 兼容 / 灰度策略

1. **双后端并存，默认不变**：`qq.backend` 缺省仍 `legacy-snowluma`；新增 `native`（名字待定）为 opt-in。`external-onebot`、`mock` 保留。
2. **同一线协议**：native 参与 OneBot v11 形状的 action/event；同名扩展 action；不重命名 MCP 工具、不换 serverName。
3. **能力协商 + 降级**：`adapter.js` 的能力表是唯一事实来源；native 只声明真正支持的 action，上层收到 `UNSUPPORTED_CAPABILITY` 必须显示给用户（`AGENTS.md` §1.7）。
4. **legacy 保留为可选**：所有 SnowLuma 专用代码路径（`snowluma-conn.js`、`discovery.js`、`starter.js`、`external-onebot` 的 SnowLuma 发现、`applyHealedTokens`、管理面、桌面托管、`@snowluma/sdk`）继续存在但仅 legacy 触发；便于回滚。
5. **分阶段**：
   - P0：去 SDK 硬依赖 + 能力表补齐 + 配置 `qq.backend`；mock 契约测试；
   - P1：native 后端 P0 能力（登录/收发/事件/群管/读取）；
   - P2：扩展 action（语音转文字、表情、卡片、QZone）逐个实现或显式降级；
   - P3：UI/桌面/管理面按 backend 收口；文档与提示词去品牌化；移除/optional 化 `@snowluma/sdk`。
6. **回滚**：把 `qq.backend` 改回 `legacy-snowluma` 即可；不删 legacy 代码和配置键；native 的状态/凭据独立存放，互不覆盖。

### 6.3 失败可见规范（code / error / hint）

`AGENTS.md` §1.7：失败必须看得见、给下一步、结构化 `{ok:false, code, error, hint}`、前端不许吞、失败有测试。

| 场景 | code（沿用 `QQ_RUNTIME_CODES`） | hint 应说什么（native） |
|---|---|---|
| 后端未启动/进程死 | `QQ_RUNTIME_BACKEND_DISCONNECTED` / `NOT_STARTED` | 「QQ 后端未连接：点击『启动 QQ 后端』/查看登录状态」 |
| 未登录/会话失效 | `QQ_RUNTIME_LOGIN_REQUIRED` | 「请重新扫码登录 QQ」 |
| 凭据错 | `QQ_RUNTIME_AUTH_FAILED` | 「登录凭据失效，请重新登录或检查配置」 |
| 能力不支持 | `QQ_RUNTIME_UNSUPPORTED_CAPABILITY` | 「当前 QQ 后端不支持该功能（如语音转文字 / QZone）」 |
| 请求超时 | `QQ_RUNTIME_TIMEOUT` | 「操作超时：请检查网络或稍后重试」 |
| 非法参数 | `QQ_RUNTIME_INVALID_ARGUMENT` | 指出字段 |
| 后端启动失败 | `QQ_RUNTIME_BACKEND_START_FAILED` | 「查看后端日志 / 重新登录」 |
| 未声明动作被拒 | `UNSUPPORTED_CAPABILITY` | **不要**再说「SnowLuma 专有扩展」；按 backend 生成 |
| 未知 | `QQ_RUNTIME_REQUEST_FAILED` | 保留原文 + 下一步 |

> 现状里 `adapter.js:33-80` 的默认 hint 与 `engine.js:24` 的 `LEGACY_HINT` 写死了 SnowLuma/端口，需要按后端改成参数化；且 `engine.js:331` 的 timeout error 文案写死「请确认 SnowLuma 仍在运行…」。

### 6.4 建议验收用例（供实现后跑）

| # | 用例 | 预期 |
|---|---|---|
| T1 | `qq.backend` 缺省 → `createQQEngine` 为 legacy；`mock` → 可 `request('get_login_info')` | 现有 `test-qq-engine.mjs` 全绿 |
| T2 | native 未登录时 `get_status` / `send_group_msg` | 返回 `ok:false`，`code=LOGIN_REQUIRED`，`hint` 非空且不提 SnowLuma |
| T3 | native 只声明 core+common，调 `can_send_image` | 返回 `UNSUPPORTED_CAPABILITY`（或声明后成功返回布尔） |
| T4 | native 事件：私聊 / 群聊 / 戳一戳 / 群管 4 类 / heartbeat → main 的路由 | 每个处理器被调用、字段读取正确 |
| T5 | native 调 `fetch_ptt_text`（未实现） | 上层显示不支持；不崩、不静默 |
| T6 | native 调 QZone action（未实现） | MCP 工具返回结构化失败，有 hint |
| T7 | 不装 `@snowluma/sdk`（或 mock 掉）时启动 native | 不抛模块找不到；legacy 才报缺 SDK |
| T8 | native 模式下运行 `test-qq-preset-contract` / `test-agent-presets` | 全绿（ABI 未动） |
| T9 | native 模式下 desktop 不执行 `ensureSnowLuma` | 无 SnowLuma 进程/端口；状态显示 native |
| T10 | 配置读写含 `qq.native.*` 凭据 | UI 看到 `********`；磁盘有真值且不进日志/导出 |

---

## 7. 边界与未核实项

- 本文是**静态评审**：未实际启动 qq-bridge / QQ / SnowLuma，未做网络请求；「行为」类结论来自代码阅读，接口可用性需实现后实测。
- 未逐个核对所有 QQ MCP 工具对每个 action 的调用细节（`mcp-snowluma-safe.js`、`mcp-social.js` 工具清单以这两个文件为准）；本文表格给出的是**能力域 + 代表调用点**，不是工具逐个映射。
- `plugins/SurfCore-X/lib/modules/**` 里 B 站/记忆等模块的具体 QQ 调用未逐一列出（它们大多经 `mcp__snowluma__*` 工具层，不直接走 action）；如需精确到模块级，需要另做一次 grep。
- `/snowluma` 路由与 `snowluma-api.js` 的具体子端点、`desktop/host/snowluma.mjs` 的完整状态机、`desktop/renderer/qq-bridge/*` 的逐组件按钮/文案，本文只列到文件/关键行级，未逐行展开。
- 许可与合规问题以 [`snowluma-license-and-source.md`](snowluma-license-and-source.md) 为准；本文的「自研/clean-room」只是工程建议，不构成法律意见。
- 未查看 `node_modules` 中 `@snowluma/sdk` 的实现细节；SDK 客户端接口以 SurfCore 侧调用点为准。
