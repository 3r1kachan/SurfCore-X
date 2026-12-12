# 2026-11-29 · 模块化第二版：把功能真正搬出内核

## 现象

- 用户要求（m00746）：「把 core 以外的全部做成可随时挂载、卸载的模块，开放可自定义性极强的接口，设置页、配置文件跟进」。
- 第一版（2026-11-29 上午）交付后我如实说明：**做到的是「可装卸」，不是「搬走」**——`handleVoice` / `handleBili` / `handlePet` / `handleMemory` / `handleMc` 仍然长在 `plugins/surfcore/lib/index.js` 里，模块只负责开关、配置、状态路由和工具白名单。停用后接口返回 `409 module.disabled`，用户感知是「卸掉了」，但代码一行没动。
- 用户（m01169）：「反正这个是副本，直接一轮搞定」；随后（m01183）：「新改动现在副本做，确认无误后在原本上改」。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 / DSH 版本 | Windows 11 / DSH `0.2.1-rc.2` |
| SurfCore-X 版本 | `0.7.23`（无 git 仓库） |
| 安装方式 | `C:\Users\18136\.dsh\plugins\surfcore` → junction → `D:\SurfCore-X\surfcore\plugins\surfcore` |
| 开发副本 | `E:\项目（DeepSeek Harness）\001\_dev\surfcore`（`node_modules` 用 junction 指回原仓库） |
| Node | `v24.21.0`（插件要求 ≥22.13） |

## 根因

不是「哪行写错了」，而是**所有权**问题：五个 handler 全部是 `apply(ctx)` 内部的闭包函数，随手就能摸到 `config`、`currentDshUrl()`、`petService`、`runBili`、`MC_*` 这些闭包私有变量。模块系统拿到的 `ctx` 是另一套作用域，拿不到这些变量——所以第一版只能「在门口拦」，搬不动。

拆开看，闭包私有依赖只有 8 个，其余（`callBridge`、`readQqConfig`、`json`、`readBody`、`maskPath`…）本来就是模块级 import，搬走零成本：

| handler | 闭包私有依赖 | 行数 |
| --- | --- | --- |
| `handleVoice` | `config`、`currentDshUrl()`、同文件两个子 handler | 86 |
| `handleBili` | `config`、`runBili()` | 307 |
| `handlePet` | `config`、`petService`、`petChat`、`petApi`、`electronJob` | 108 |
| `handleMemory` | 无（只缺 `QQ_STATE_DIR` 这个小工具） | 46 |
| `handleMc` | `config` + `MC_AGENT_DEFAULT` / `MC_PID_FILE` / `MC_FOCUS_FILE` / `readJsonFileSafe` / `pidAlive` / `fetchGameState` / `mcAgentPath` | 72 |

## 完整逻辑（给用户看的那一遍）

- **链路**：DSH 插件进程 → `plugins/surfcore/lib/index.js` 的 `apply(ctx)` → `route('prefix', '/dsh-surfcore/api', dispatcher)` → dispatcher 按 `pathname` 分发给 `handleXxx`。前端 `lib/client.js` 的 `ModulesTab` 打 `/api/modules*`；QQ 侧工具由 `qq-tool-restrict.mjs` 的 `ctx.tools.guard` 逐次拦截。
- **机制**：模块系统要「真装卸」，必须让 handler 的生命周期跟着模块走。做法是给模块一个**根路径路由注册权**（`routeTop`），把 handler 整块搬进模块目录，由 `moduleHost.start(id)` 在 `import` 后注册、`stop(id)` 时清掉。闭包私有依赖用两层注入补：
  - 内核级 `featureShared`（getter 对象，`petService` / `runBili` / `electronJob` / `currentDshUrl` 这些必须是**活引用**，不能在 apply 时求值）
  - 模块级 `ctx.apiPrefix`（拼完整路径）与 `ctx.shared`（只给内置模块，文档写明用户模块不该依赖）
- **爆炸半径**：1 个进程（插件）+ 5 个模块目录；读者 = dispatcher 的分支表（删了就要有人接）+ 前端 5 个 tab + QQ 侧工具白名单。**静默项 1 个**：handler 搬走后若路由没接上，前端是 `404` 而不是崩，容易被当成「本来就没有」（所以加了 `_smoke2` 真调用）。不碰用户数据、不碰密钥、不花钱。
- **取舍**：
  - A（选）整块剪切 + 注入少量私有依赖：改动集中、回滚只需还原 6 个文件，代价是每个 feature 要写 import 头。
  - B（弃）把 `apply()` 拆成 5 个工厂函数，`ctx` 传进去：看起来更「模块化」，但要在 4165 行里切 5 刀，闭包交叉引用会大面积断裂，回滚面大。
  - C（弃）只做 `409` 门禁（第一版路线）：一行不搬，但用户要的是「真装卸」，收益不够。
- **生效与重启**：模块代码在插件进程里 `import`，改 `plugins/surfcore/**` 要**重启 DSH**；只改 `config.json` 的 `modules` 段不用重启（下次读配置生效）。
- **回滚与残余**：`_backups/modules-physical-move-<ts>/` 里有 14 个被覆盖文件的原文；`/modules` 接口与 `state.json` 可整体删掉，内核退回第一版。

## 修法

- `plugins/surfcore/lib/modules/registry.js`
  - 新增 `routeTop(method, absolutePath, handler)`：路径规则是**相对内核 API 根**（模块写 `/voice`，host 拼成 `/dsh-surfcore/api/voice`），存进 `record.topRoutes`。
  - 新增 `matchTopRoute(method, pathname)`：只匹配 `=== path` 或 `startsWith(path + '/')`（否则 `/api/pet` 会抢 `/api/petition`），多命中取最长路径，`method === 'ANY'` 通配，且只在 `record.running` 时算数。
  - `createContext` 增加 `apiPrefix` 与 `shared`；`describe()` 每项输出 `topRoutes`、`installHint`。
  - manifest `id` 规则 `{1,31}` → `{0,31}`（允许 2 字符 id，如 `mc`）。
- 内核 `plugins/surfcore/lib/index.js`（4165 → **3350 行**）
  - 删除 `handleVoice` / `handleVoiceSettings` / `handleVoicePreview` / `handleBili` / `handlePet` / `handleMemory` / `handleMc` 及 MC 常量、`readJsonFileSafe` / `pidAlive` / `fetchGameState` / `mcAgentPath`。
  - 新增 `featureShared`（getter：`config`、`dshUrl`、`petService`、`petChat`、`petApi`、`electronJob`(get/set)、`runBili`），传给 `createModuleHost({ apiPrefix, shared })`。
  - dispatcher 在 `featureGate` 之后插入模块路由分发：
    ```js
    const moduleRoute = moduleHost.matchTopRoute(req.method, pathname);
    if (moduleRoute) { await moduleRoute.handler(req, res, url); return; }
    ```
- 五个模块各增 `feature.js`：`voice` 9.9KB、`bili` 16.2KB、`pet` 6.4KB、`minecraft` 3.9KB、`memory` 3.0KB；`index.js` 里 `ctx.routeTop('ANY', '/xxx', …)` 接管。
  - `voice`/`bili`/`pet` 用工厂 `createXFeature({ apiPrefix, shared })`（内部 `const currentDshUrl = () => env.dshUrl()`、`const getConfig = () => env.shared.config`，每次重读，不缓存）。
  - `minecraft` 是模块级函数，API 前缀由 `setApiPrefix(ctx.apiPrefix)` 注入（原本是闭包常量）。
- `qq-tool-restrict.mjs` 不用改（第一版已读 `tools.json` 的 `denied`），验证时确认 `denied` 仍含 `mcp__minecraft__`。
- 为什么选这条：不动的部分最多（`store.js` / `paths.js` / `bridge.js` / `http-guard.js` 全部照旧），且「停用模块 = 路由不存在」这一条对用户是可见的强语义。

## 验证

- `node plugins/surfcore/scripts/test-modules.mjs` → **17 项全部通过**
- `node plugins/surfcore/scripts/test-modules-route.mjs` → **9 通过 / 0 失败**（含 `/api/memoryx` 不误抢、未搬模块不抢路径、停止后不再接管）
- `node _smoke.cjs`（`E:\项目（DeepSeek Harness）\001\_dev\_smoke.cjs`）→ 12 项全过：5 个模块 start 成功、`topRoutes` 都在、`denied` 含 `mcp__minecraft__`、基础白名单仍在
- `node _smoke2.cjs` 真调用：`/api/memory` → **200**、`/api/pet/status` → 405（只收 POST）、`/api/voice/tts-check` → 401（控制台令牌）、`/api/mc/status` → **200**（`agent.pid=0, alive=false`）
- 回归：`test-setup-dsh-idempotent` / `test-greeting` / `test-memory-card` / `test-self-identity` / `test-identity-guard` 全 PASS
- `node --check` 18 个改动文件 bad=0；插件内 JSON 坏 0
- 内核残留：`handleVoice` / `handleBili` / `handlePet` / `handleMc` 各 **0 处**；`handleMemory` 剩 4 处均为 `handleMemoryCard` / `handleMemoryCardFull`（不同接口，未动）
- **没验到的**：POST 写路径（配置保存、B 站发评论/动态、语音预览发送、mc 启停）只过了语法与路由，没逐条真调；前端 `ModulesTab` 只过 `node --check`，未在浏览器渲染；真机重启后的设置页验证由用户完成。

## 遗留 / 后续

- `ctx.registerTool` 仍是「只登记 + 会被 denied 拦」：模块**造不出**新 MCP 工具给 QQ 侧。要做需改 `src/mcp-snowluma-safe.js`，读 `modules/tools.json` 的模块工具表动态注册，属协议侧改动。
- 老扩展机制 `lib/extensions.js`（`extensions/` 目录）与新模块系统**并存**，未合并。
- `manifest.panel.sections` 的分组未在 UI 生效（前端目前平铺 + 「显示高级项」）。
- 建议补的测试：POST 分支的失败路径（配置校验失败 → `config.invalid`）、模块 stop 后工具立刻被拒的端到端断言。
- 文档：`docs/guides/MODULES.md` 已同步（含「模块不能凭空注册 MCP server」的边界一节）。

## 第二轮（同日 16:00–16:30）：把上一轮「没做好」的四件事补上

### 1) `ctx.registerTool` 真落地（模块能造工具了）

- 原来 `registerTool` 把 tool 对象塞进 `manifest.tools`（那是字符串数组），既生不出工具、又把快照搞脏。
- 现在：`record.customTools`（内存 Map）→ `toolsSnapshot().definitions` → 落盘 `state/modules/tools.json` → **新增 `src/mcp-modules.js`**（独立 stdio MCP server）启动时读 definitions 注册成 MCP 工具 → 调用 `POST /dsh-surfcore/api/modules/_tool` → `moduleHost.callTool()` → 模块 handler。
- 校验：`normalizeToolDefinition` 把 name 限制在 `^[a-z][a-z0-9_-]{2,47}$`、description 必填、handler 必填，错误码 `module.tool-name` / `module.tool-description` / `module.tool-handler`。
- 示范：`voice` 模块注册 `surfcore_voice_status`（只读，探两个端口）。
- 注册：`scripts/setup-dsh.mjs` 的 `MANAGED_MCP_IDS` 加 `mcp-modules`（toolCallTimeoutMs 560000）。
- 边界：MCP 工具表是**启动时快照**，模块增删工具要重启 DSH 刷新；模块停用是即时的（`callTool` 只在 running 里找）。

### 2) `manifest.panel.sections` 生效

`ModulesTab` 新增 `groupedFields(m, shown)`：按 manifest 声明的 section 顺序分组渲染，没声明的字段归到「其他」；`showAdvanced` 仍按字段的 `advanced` 过滤。卡片上同时显示「自带 N 个工具」与工具名。

### 3) 装模块的入口（不用记路径）

- 后端：`GET /api/modules/_dirs`（builtin / user / env 三个目录 + 是否存在）、`POST /api/modules/_open-dir`（只接受 `user`/`builtin` 白名单，`explorer.exe` 打开，非 Windows 返回 unsupported）。
- 前端：模块页顶部显示两个目录，「打开用户模块目录」按钮；「刷新」即重扫（`discover()` 每次都读盘，不用重启）。

### 4) 同进程的隔离边界（写清而不是假装隔离）

- `setup/start` 加 8 秒超时、`stop` 加 5 秒超时（报 `module.timeout`，可用 `SURFCORE_MODULE_SETUP_TIMEOUT_MS` 调）。
- 超时只挡 `await` 卡住，**同步死循环挡不住**（JS 单线程，`setTimeout` 排不上），已写进 `docs/guides/MODULES.md` 的「边界：模块和内核在同一个进程里」表。

### 顺带修的两个真 bug

- `createContext()` 没暴露 `ctx.apiPrefix` → 搬过来的 feature 里 `API_PREFIX` 是 `undefined`，路由判断全不匹配，voice `/settings` 一路掉到桥接代理返回 `404 not found`（副本探针当时显示 401，是因为没有 config、先被令牌检查拦下）。修完 voice / pet 才真正 200。
- `pet/feature.js` 漏 import `ELECTRON_VERSION` → `/pet/status` 报 `ELECTRON_VERSION is not defined`。

### 验证（原仓库 `D:\SurfCore-X\surfcore` 上重跑）

- `node --check`：`src/mcp-modules.js`、`registry.js`、`index.js`、`client.js`、`setup-dsh.mjs` 全过
- `test-modules.mjs` **19 项**（新增 2 项：坏定义给 `module.tool-name`；registerTool 进 definitions + `callTool` 能执行 + stop 后 `module.tool-not-found`）
- `test-modules-route.mjs` 9 项、`scripts/test-setup-dsh-idempotent.mjs` 全过
- `_feature-probe.mjs`：memory / pet / voice / bili / mc 五个模块**全部 200**；`CUSTOM_TOOLS=[surfcore_voice_status]`、`CALL_OK`、`AFTER_STOP module.tool-not-found`
- `_mcp-test.mjs`：裸 JSON-RPC 走 `initialize → tools/list → tools/call`，`tools/list` 出 `surfcore_modules` + `demo_tool`，插件不可达时返回「调用插件失败」而不是崩溃

### 仍然没验到 / 需要用户操作

- **POST 写路径**：`_http-probe.mjs` 已写好（对着运行中的插件跑 11 项：模块列表 / 目录 / definitions / 旧路径接管 / 配置合法值 / 配置越界被拒 / 不存在模块 404 / 工具真执行 / 工具不存在 / 停用后 409 / 停用后工具被拒 / 恢复），**要重启 DSH 后**才能跑（当前进程仍是旧代码）。
- **`mcp-modules` 还没进 DSH profile**：要在 profile 的 `cordis.patch.yml` 里注册才会生效——跑 `node scripts/setup-dsh.mjs`（幂等）或手工加 YAML，然后重启 DSH。
- 老 `extensions/` 机制仍并存，只在模块页写了一句说明，没做合并。

## 第三轮（2026-12-06 09:3x）：mcp-modules 真机联调，修两个链路 bug

`node scripts/setup-dsh.mjs` 已把 `mcp-modules` 写进 profile（`C:\Users\18136\.dsh\profiles\desktop\cordis.patch.yml`，3455 行处的 `mcp-modules` 块），profile 里 6 个 MCP 条目（minecraft / social / fs / snowluma / web-search-safe / modules）齐全，没误删。真机首调 `surfcore_voice_status` 报「找不到 SurfCore-X 插件地址」，顺藤查出两处设计缺陷：

1. **只认 `dsh-port.json`**：那个文件只有在跑过 `scripts/sync-dsh-port.mjs` 或桥接写过时才存在（本机在 `~/.dsh/surfcore/dsh-port.json`，不是 `state/` 下），没写过就永远找不到。改为四档：`SURFCORE_DSH_URL` → 三个常见位置的 `dsh-port.json` → **`discoverDshBaseUrl()`（`src/dsh-port.js` 的共用枚举，netstat + tasklist + 401 探活）**，并缓存结果。
2. **会 401**：`/dsh-surfcore/api` 在 DSH 的 `connection.requestRejection` 之后，裸 `fetch` 必被拒（内核注释 `plugins/surfcore/lib/index.js:3507` 就写了这条）。改为用 `discoverDshSessionCookie(base)`（`src/dsh-client.js`，本机同用户进程离线 HMAC 铸造）带 Cookie；遇 401 重铸一次再试，仍 401 给出「重启 DSH / 设 SURFCORE_DSH_URL」的可操作提示。

验证脚本 `E:\项目（DeepSeek Harness）\001\_dev\_mcp-live.mjs`：spawn 真实 `src/mcp-modules.js` → `initialize` → `tools/list`（`surfcore_modules, surfcore_voice_status`）→ `tools/call surfcore_voice_status` → 「引擎：edge；edge :8765 在线；breeze :8767 在线；字数上限：120，语速：100%；结论：可以发语音。」`isError: false`。整条 MCP → 插件 → 模块 handler 链路打通。

教训：MCP server 是 DSH 启动时 fork 的子进程，**改它的代码必须重启 DSH 才生效**；插件侧（`lib/`）因为每次调用都 `import` 走缓存，同样是重启才生效——联调时以 `spawn + JSON-RPC` 脚本为准，不要依赖会话里已加载的工具。

