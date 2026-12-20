# 快捷开关（app 接口 → 桌面顶部）只读审查

- 审查对象：`E:\项目（DeepSeek Harness）\SurfCore-X\_dev\surfcore` 工作区（未提交改动）＋ E 盘成品 `E:\SurfCore-X-3.0.0-win-x64\resources\app`、D 盘安装副本 `D:\才不是大肥鱼\surfcore`
- 审查时间：2026-12-19
- 审查方式：静态读码 + 在**临时数据目录**起一次宿主做只读 HTTP 探针 + 重新 esbuild 比对 bundle 字节 + 三份副本 SHA-256 比对。未改任何代码/配置，未提交。
- 对应需求：用户目标第 3 条「顶部快捷开关由插件 app 接口动态提供给程序，包含 MC 操控开关且默认可见可操作」。

## 0. 结论

**不通过。** 链路「manifest → 注册表 → `/app/modules` → 桌面顶部」已真实打通，动态性、bundle 一致性、后端三份副本同步都成立；但有 2 个阻塞项和若干重要问题：

| 编号 | 严重度 | 问题 | 证据 |
|---|---|---|---|
| B1 | **P1 阻塞（需求口径）** | E 盘成品默认 `modules.enabled.minecraft=false`。MC 操控开关**可见但不可操作**：`moduleEnabled:false` → 灰显 `muted`，点击 `POST /mc/start` 被 409 `module.disabled` 拦住。若「默认可操作」指开箱即可启停 MC，则不满足。 | `resources/app/config.json`；`modules/builtin/minecraft/manifest.json:10`；`desktop/renderer/main.jsx:114,124`；`lib/index.js:2951-2981` |
| B2 | **P1 阻塞（AGENTS 1.7）** | 顶部三个状态/开关拉取全部 `.catch(() => null)`，`/app/modules` 失败时**静默** → 快捷开关整体不渲染，无红字/无提示/无重试；违反「前端不许吞 ok:false」。 | `desktop/renderer/main.jsx:48-57,111-129` |
| M1 | P2 重要 | 停用模块的开关只加 `muted` 样式、未 `disabled`；`kind:'services'` 的开关（如「QQ 语音」）点击走 `/services`，而 `/services` **不在模块门禁内** → 模块停用仍能启停服务。注释里「停用点了会 409+hint」只对 `/mc/*` 成立。 | `main.jsx:37-40,114,124`；`lib/index.js:2951-2957`；`feature.js:76-115`；`services-status.js:20-98` |
| M2 | P2 重要 | `/mc/start` 不验证 `mc-agent` 文件存在、不监听子进程 `error`、不等待 `spawn` 结果就回 `{ok:true}`；启动失败时先显示成功、5 秒后静默变回关闭；缺文件时 `spawn` 的 `error` 事件无人接收，有未捕获异常风险。若干 404/400 分支缺 `code`。 | `modules/builtin/minecraft/feature.js:90-103,114`；`services-status.js:65,97`；`lib/http/router.js:36-39` |
| M3 | P2 重要 | 桌面独立宿主**没有任何 Origin / Content-Type / 鉴权检查**（不同于 DSH 插件路由的四道闸）；本机任意进程可调，浏览器页可用 `text/plain` 简单请求 POST（handler 不校验 content-type，直接 JSON.parse）。 | `desktop/host/server.mjs:109-133,135-142`；`feature.js:91`；对比 `lib/http/router.js:16-39` |
| M4 | P2 重要 | 测试缺口：`app/modules` API、`appModules()` 聚合、桌面 `Pills`、所有失败路径均无用例；唯一相关测试只测 `normalizeSwitches` 规范化。 | `plugins/SurfCore-X/scripts/test-modules.mjs:374-397`；全仓 test-* grep 0 命中（见 §5） |
| S1 | P3 同步/范围 | D 盘**没有 `desktop/` 目录**（只有 DSH 插件运行副本）；若期望 D 也能跑桌面顶部开关，则未同步。另：DSH 网页插件客户端自己还有一套**写死的** 4 个 `BridgePills`，未接 `/app/modules`。 | D 目录清单；`plugins/SurfCore-X/lib/client/parts/19-ui-statusbar.js:204-316` |

**最小通过路径**：① 把成品及模板的 `minecraft` 默认值打开（或与需求方把「可操作」降级为「可见 + 给出启用指引」，并在验收记录写明）；② `loadAll` 失败必须显式 `setErr` 并在界面显示、给重试；③ 补 `app/modules` 与失败路径测试。建议顺手修 M1/M2。

---

## 1. 链路总览

```
模块 manifest.app.switches
  → registry.normalizeAppMeta / normalizeSwitches（规范化、丢弃非法项）
  → discover()（枚举所有已发现模块，含 enabled=false）
  → appModules()（每项带 enabled / app）
  → index.js GET /dsh-surfcore/api/app/modules
      switches = [...APP_GLOBAL_SWITCHES, ...modules.flatMap(m => m.app.switches.map(附加 module/moduleLabel/moduleEnabled))]
  → 桌面 renderer main.jsx Pills：每 5s 拉 /services、/mc/status、/app/modules，按 switches 渲染
  → 点击：kind=mc → POST /mc/start|stop；kind=services → 逐个 POST /services {id,action}
```

- 入口注册：`plugins/SurfCore-X/lib/index.js:768-773`（`createRoute`）；API 前缀路由 `index.js:2976`。
- 桌面加载：`desktop/main.cjs` 启动 `desktop/host/server.mjs`，宿主 `server.mjs:145-150` 加载插件，`114-121` 提供 renderer 静态文件。

## 2. `/app/modules` 契约核查

### 2.1 返回结构

`plugins/SurfCore-X/lib/index.js:2987-3005`：

- 只接受 `GET`；其它方法 405 `{ok:false, code:'method.not-allowed', error:'只支持 GET', hint:'用 GET /dsh-surfcore/api/app/modules'}`（2989-2991）。
- `modules = moduleHost.appModules()`；`switches = [...APP_GLOBAL_SWITCHES, ...modules.flatMap(m => (m.app?.switches ?? []).map(sw => ({...sw, module: m.id, moduleLabel: m.name, moduleEnabled: m.enabled === true}))) ]`（2992-2999）。
- 200 返回 `{ ok:true, apiVersion: MODULE_API_VERSION, pluginVersion: VERSION, switches, modules }`（3001-3005）。
- 备注：路由比 `/modules` 系列更早匹配（2988 起，`/modules` 匹配在 3006 之后），不会被 `/modules` 吞掉。

**全局开关 `APP_GLOBAL_SWITCHES`**（`index.js:127-132`，冻结数组）：

| id | label | kind | services | title |
|---|---|---|---|---|
| `snowluma` | SnowLuma | services | `['snowluma']` | SnowLuma 网关（3000）：桥接与语音都靠它 |
| `bridge` | QQ 桥接 | services | `['bridge']` | QQ 桥接（3100）：收发 QQ 消息；需要 SnowLuma 已在线 |

**模块开关字段**（`lib/modules/registry.js:93-141`）：

- 规范化后每项 `{id, label, kind, title, services?}`，其中 `id` 满足 `/^[a-z][a-z0-9_-]{0,31}$/`；`kind ∈ {'services','mc'}`，缺省 `'services'`（108-110、121-125）。
- `label` 缺省回落 `app.toggleLabel`；`services` 为 0..8 个合法字符串、去重；`MAX_APP_SWITCHES = 6`；非法项被**静默丢弃**（非对象、坏 id、坏 kind、空 label、`services` 为空/非数组、重复 id）（121-141）。
- 响应时每项再附加 `module`（模块 id）、`moduleLabel`（模块 name）、`moduleEnabled`（布尔）（2995-2999）。
- 另：仅 `minecraft`、`voice` 两个 manifest 声明了 `app.switches`。

**`appModules()` 返回的模块对象**（`registry.js:1143-1170`）：`id,name,version,apiVersion,kind,origin,description,installed:true,enabled,running,bridgePending,blockers,app,schema,config(遮蔽敏感值),requiresRestart,lastError,failures`；不含 `dir/logs/tools/routes`。

**MC 操控**来自 `modules/builtin/minecraft/manifest.json:25-39` 的 `app.switches[0]`：`{id:'mc', label:'MC 操控', kind:'mc', title:'点击启动/停止 MC 唤醒器（mc-mcp）；需要 Minecraft 模块已启用'}`，`app.toggleLabel:'MC 操控'`。

**语音开关**来自 `modules/builtin/voice/manifest.json:30-45`：`{id:'voice', label:'QQ 语音', kind:'services', services:['tts-edge','tts-breeze'], title:...}`。

### 2.2 实测（临时数据目录，已清理）

以 `dataDir = mkdtemp(os.tmpdir()/sc-review-*)` 启动 `desktop/host/server.mjs` 的 `startHost`（不碰仓库/用户数据），实测：

- `GET /dsh-surfcore/api/app/modules` → **200**，`ok:true`，`apiVersion:1`，`pluginVersion:"3.0.0"`，`modules.length=5`。
- `switches` 共 4 项，顺序：`snowluma`（全局）→ `bridge`（全局）→ `mc`（module `minecraft`, moduleLabel `Minecraft`, **moduleEnabled:false**）→ `voice`（module `voice`, moduleLabel `语音合成（TTS）`, moduleEnabled:true）。
- `POST /dsh-surfcore/api/app/modules` → **405** `{ok:false, code:'method.not-allowed', error:'只支持 GET', hint:'用 GET /dsh-surfcore/api/app/modules'}`。
- 模块停用时 `POST /dsh-surfcore/api/mc/start` → **409** `{ok:false, code:'module.disabled', error:'Minecraft模块已停用（minecraft）', hint:'设置页 → 模块 → 打开「Minecraft」，或者在 config.json 的 modules.enabled.minecraft 设为 true'}`；`GET /dsh-surfcore/api/mc/status` 同样 409。
- 结论：**开关列表本身不依赖 MC 模块启用**；MC 模块停用时仍然返回（可见），但点击启动/查询状态被 409 挡下。

### 2.3 模块不存在 / 停用时的行为

- 模块不存在：`discover()` 只枚举真实 manifest，不存在「幽灵模块」；名称不存在的 `POST /modules/<id>/toggle` 由 `index.js:2860-2862` 返回 404 `module.missing`。`app/modules` 不会报错。
- 模块停用：`discover()` **不按 enabled 过滤**（`registry.js:322-345`），`appModules()` 照常返回并带 `enabled:false`，其 `app.switches` 仍被 `flatMap` 后附加 `moduleEnabled:false`。`registry.js:424-433` 的启用判定优先级：环境变量 `SURFCORE_MODULE_<ID>_DISABLED=1` → `config.json modules.enabled[id]`（布尔，最高）→ `state.modules[id].enabled` → `manifest.defaultEnabled`（缺省 false，`registry.js:314`）。
- 停用后的调用：`index.js:2951-2957` 的 `FEATURE_MODULES` 只包括 `/voice`、`/bili`、`/pet`、`/memory`、`/mc/`；`featureGate`（2958-2973）对这些前缀返回 409 `{ok:false, code:'module.disabled', error:'<label>模块已停用（<id>）', hint:'设置页 → 模块 → 打开「<label>」，或者在 config.json 的 modules.enabled.<id> 设为 true'}`（`index.js:2979-2981` 先执行）。
- **`/services` 不在门禁内**（2951-2957 列表无 `/services`），所以 `voice` 模块停用时，`QQ 语音` 开关点击仍会真实启停 `tts-edge`/`tts-breeze`（`services-status.js:20-98` 无 enabled 检查）。

### 2.4 鉴权 / 白名单

- DSH 插件路径：所有路由经 `createRoute` 包装（`index.js:768-773`；`lib/http/router.js:16-45`）：
  1. `isLoopbackReq(req)`：仅接受 `127.0.0.1` / `localhost` / `[::1]` / `::1` 的 Host，否则 403（`router.js:19`，`http-guard.js:50-60`）；
  2. 非 GET 必须 `sameOrigin(req)`（有 Origin 时与 Host 一致；无 Origin 视为通过）（`router.js:20`，`http-guard.js:68-77`）；
  3. 非 GET 必须 `Content-Type: application/json`，否则 415（`router.js:21-24`）；
  4. 若 `connection.requestRejection` 存在，交给 DSH 的会话校验，不通过则结束请求（`router.js:26-33`）。
- `/app/modules` 是 GET：走 ①（回环 Host）+ ④（DSH 会话校验），不走写操作同源/JSON 校验。
- **QQ 白名单不影响此接口**：`app/modules` 与模块列表属于插件设置 API，不经过 `allow.groups/allow.private` 这类业务白名单；返回内容也不含 token（`config` 经 `maskSecrets` 遮蔽）。
- 失败契约小缺口：`createRoute` 的 403/415/500 与 `http-guard.js` 的通用补 hint 逻辑（`http-guard.js:15-20`，只补 `hint` 不补 `code`）→ 这些分支有 `error`/`hint` 但**没有 `code`**，不满足 AGENTS 1.7 第 3 条。
- 桌面独立宿主：`desktop/host/server.mjs:109-133` 直接用 `http.createServer`，**没有上述任何一道闸**；仅绑定 `127.0.0.1` 随机端口（135-142）。无 preload、无 token。任何本机进程可调用；外部网页可尝试跨站 `POST`（`text/plain` 可绕过预检；handler 直接 JSON.parse，如 `feature.js:91`）。风险有限（端口随机、仅本机），但和 DSH 插件路径的护栏不一致，建议抽用 `http-guard.js` 的 `sameOrigin` + Content-Type 检查。

## 3. 桌面端实现核查

### 3.1 是否真的从接口拉取并渲染

- `desktop/main.cjs:16-36`：`BrowserWindow`，`contextIsolation:true`、`nodeIntegration:false`、`sandbox:true`，**没有 preload**；`59-63` 等宿主就绪后 `loadURL(host.url)`。启动失败用 `dialog.showErrorBox`（64-68）。
- `desktop/renderer/main.jsx:4` 引入插件客户端模块 `../../plugins/SurfCore-X/lib/client.js`；`:6` `API = '/dsh-surfcore/api'`。
- `Pills`（`:41-132`）：
  - `loadAll`（48-57）：`Promise.all([getJson('/services').catch(()=>null), getJson('/mc/status').catch(()=>null), getJson('/app/modules').catch(()=>null)])`；只 `if (x) setX(x)`。
  - 轮询（59-63）：挂载时加载 + `setInterval(5000)`，页面隐藏时跳过。
  - 渲染（65-67,109-131）：`switches = mods?.switches` 数组逐项渲染 `<Pill>`，label/title 都来自接口数据；`isSwitchOn` 由 `/services` items 的 `alive`（以及 `bridgeOk !== false`）或 `/mc/status` 的 `agent.alive` 决定（69-75）。
  - **结论：确实从 `/app/modules` 拉取并动态渲染**，不是写死列表。bundle 中反查也**不含** `MC 操控` 字面量（见 §4），标签完全由 manifest 运行时提供。
- 桌面内嵌的 `QQBIliWhaleSection` 有「模块」页（`plugins/SurfCore-X/lib/client.js:6723` tab 列表含 `["modules","模块配置"]`；`:6023` `POST /modules/${id}/toggle`），所以灰显开关标题里「先到『模块』里启用」在桌面应用内**有对应入口**（可操作性路径存在）。

### 3.2 MC 操控默认可见 / 可操作

- **可见：是。** 只要 `/app/modules` 成功返回，`mc` 开关就在 `switches` 中（§2.2 实测）；即使模块停用仍返回（2.3）。
- **默认可操作：否（E 成品口径）。**
  - 成品 `E:\SurfCore-X-3.0.0-win-x64\resources\app\config.json` 的 `modules.enabled` 为 `{"voice":true,"bili":true,"memory":true,"minecraft":false}`；`config.example.json` 同；成品 `state/modules/state.json` 不存在。`config.json` 的布尔值在 `isEnabled` 中优先级高于状态文件，因此 E 成品**稳定判为停用**。
  - manifest 自身也 `"defaultEnabled": false`（`modules/builtin/minecraft/manifest.json:10`），描述写明「默认关闭」（`:7`）。
  - 所以 E 成品渲染时 `moduleEnabled:false` → `muted=true`（`main.jsx:114`）、灰显虚线描边（`index.html:57`）；点击 `POST /mc/start` → 409 `module.disabled`（§2.2）。`muted` 只是样式，`disabled` 只受 `busy` 控制（`main.jsx:124`），按钮可点但操作不会生效，只展示 409 文案。
  - 注：即使把模块设为启用，MC 操控仍需 `mc-agent` 与 MC 服务器存在；但这是功能前提，不是本审查判「默认不可操作」的理由。
  - D 盘 `config.json` 的 `modules.enabled.minecraft` 是 `true`（D 是 DSH 插件运行目录，见 §4）；只有 E 桌面成品是 false。

### 3.3 点击后调用的接口

- `kind === 'mc'`：`POST /dsh-surfcore/api/mc/${action}`，`action = on ? 'stop' : 'start'`，body `{}`（`main.jsx:81-90`；对应 `feature.js:76-115`）。
- 其它（`kind === 'services'`）：对 `sw.services` 逐个 `POST /dsh-surfcore/api/services`，body `{id, action}`；停止时逆序（`main.jsx:91-101`；对应 `services-status.js:20-98`）。
- 顶部开关**不调用** `/modules/:id/toggle` 来切换模块；模块启停只在设置页的「模块」页（`client.js:6023`）。

### 3.4 错误是否在 UI 可见（AGENTS 1.7）

| 路径 | 行为 | 判定 |
|---|---|---|
| 初始/轮询 `/app/modules`、`/services`、`/mc/status` 失败 | `.catch(()=>null)`（`main.jsx:50-52`）完全吞掉；无 `setErr`；`switches=[]` 时顶部空白，无红字/无提示/无重试；`getJson` 抛出的 `error` 文本也丢掉（8-15） | **违反 1.7 #1/#2/#4**；`/app/modules` 失败时「MC 默认可见」也随之失效（静默消失） |
| 点击后业务失败（HTTP 200 里 `ok:false` 或 HTTP 409/500） | `postJson`（17-26）返回 body；`toggle` 检查 `r.ok===false`，拼 `error` + `hint` 进 `failures`，`finally` 里 `setErr(failures.join('；'))`（77-107）；渲染红色 `.sc-err`，`title` 全量、视觉上 `max-width:46vw` 单行省略（`main.jsx:129`；`index.html:60`） | 可见（红字），但**不显示 `code`**；窄宽度下需悬停看全；轮询成功不清除，直到下次点击才清（`setErr('')` 在 80 行） |
| 点击抛异常（网络层） | `catch(error)` 收集 `error.message` 后同样显示（`main.jsx:88-89,97-98`） | 可见 |
| `/mc/start` 启动失败 | 后端先回 `{ok:true}`（`feature.js:98-103`），UI 当成功；5 秒后 `/mc/status` 显示 `alive:false` 自动变回关闭，**无错误提示** | 静默失败（见 M2） |
| `muted` 开关点击 | 409 `module.disabled` 有 `code/error/hint`，UI 显示 error+hint（不显示 code） | 可见但只是指引，不是可操作 |

## 4. 构建产物与副本同步

### 4.1 `desktop/renderer` bundle 与源码

- 源码：`desktop/renderer/main.jsx`（158 行）＋ `desktop/renderer/index.html`（69 行）；构建脚本 `desktop/scripts/build-renderer.mjs:13-29`（esbuild：bundle、iife、chrome120、jsx automatic、minify、`NODE_ENV=production`，输出 `bundle.js`，并写 75 字节 `bundle.css` 注释）。
- 用与构建脚本完全相同的 esbuild 选项在内存中重打 → 生成 615163 字符，磁盘 `bundle.js` 615163 字符，**SHA-256 前 10 位均为 `7ac2699353`，内容完全一致**（未写回磁盘）。
- `bundle.js` 包含 `app/modules`、`sc-err`、`moduleEnabled`、`/mc/`、`/services`、`sc-pill` 等实现字符串；**不包含** `MC 操控`（说明标签不是写死的）。
- `index.html` 引用 `/bundle.js`（`:67`）；`.sc-pill.muted`（`:57`）、`.sc-pill:disabled`（`:56`）、`.sc-err`（`:60`）都在。

### 4.2 三份副本（SHA-256 前 10 位 / 字节）

R = 仓库工作区；E = `E:\SurfCore-X-3.0.0-win-x64\resources\app`；D = `D:\才不是大肥鱼\surfcore`。

| 文件 | R | E | D |
|---|---|---|---|
| `plugins/SurfCore-X/lib/index.js` | `17526df7ff` / 165483 | 同 R | 同 R |
| `plugins/SurfCore-X/lib/modules/registry.js` | `9e5a77976a` / 56397 | 同 R | 同 R |
| `plugins/SurfCore-X/lib/services/services-status.js` | `12d2c0c377` / 5321 | 同 R | 同 R |
| `modules/builtin/minecraft/manifest.json` | `053193c550` / 2793 | 同 R | 同 R |
| `modules/builtin/minecraft/feature.js` | `ac7789fb94` / 4675 | 同 R | 同 R |
| `modules/builtin/voice/manifest.json` | `d4d397cfb3` / 3802 | 同 R | 同 R |
| `desktop/main.cjs` | `5f93e5deb3` / 3409 | 同 R（E 中在 `app/main.cjs`） | **缺失** |
| `desktop/host/server.mjs` | `9ce1b09141` / 7262 | 同 R（`app/host/server.mjs`） | **缺失** |
| `desktop/host/ctx.mjs` | `d6438225c1` / 3142 | 同 R | **缺失** |
| `desktop/renderer/bundle.js` | `7ac2699353` / 615218 | 同 R | **缺失** |
| `desktop/renderer/index.html` | `a24d7a7e70` / 2894 | 同 R | **缺失** |
| `desktop/renderer/bundle.css` | `bab79e8080` / 75 | 同 R | **缺失** |

- `plugins/surfcore/**`（别名镜像）与 `plugins/SurfCore-X/**` 的 index/registry/client/manifests 哈希一致。
- **E 成品 = 仓库当前实现**：插件文件、renderer bundle 字节全同；E 采用扁平布局（`resources/app/{main.cjs,host,renderer,plugins,...}`），没有 `desktop/` 这一层，属打包形式差异，不是漂移。E 的 `app/package.json` 为 206 字节的打包主入口元数据（与仓库 package.json 不同是预期的）。
- **D 副本只有插件运行时**（`plugins/SurfCore-X`、`plugins/surfcore`、`.installed-meta.json` 显示 version 3.0.0 / 2026-12-19T09:42:52.616Z），**完全没有 `desktop/`**。→ 后端插件同步 OK；但新桌面程序不在 D。若约定 D 是「安装副本」且用户会从 D 运行桌面版，则不完整；若 D 只作为 DSH 插件运行目录，则需在交付说明里讲清楚（桌面端只能从 E 的 `SurfCore-X.exe` 启动）。
- 配置差异：E `modules.enabled = {voice:true,bili:true,memory:true,minecraft:false}`；D `{voice:true,bili:true,pet:true,memory:true,minecraft:true}`；D 的 `config.example.json` 里 minecraft 也是 false。两份都无 `state/modules/state.json`。

## 5. 测试覆盖

- 全仓 `scripts/test-*.mjs` 与 `plugins/SurfCore-X/scripts/test-*.mjs` 中，`app/modules`、`appModules`、`APP_GLOBAL_SWITCHES` 的检索命中 **0**；`desktop/` 下没有任何 `test-*.mjs`（仅 node_modules 内的 react 测试工具）。
- 唯一相关用例：`plugins/SurfCore-X/scripts/test-modules.mjs:374-397`「app.switches：声明被规范化，非法项丢弃，服务列表去重」。它直接调用 `host.normalizeManifest(...)` 检查 `app.switches` 规范化结果（长度 2、mc 与 voice 的精确形状），**不调用 `appModules()`、不发 HTTP 请求、不测 `moduleEnabled`、不测桌面**。
- 间接覆盖：`scripts/test-client-contract.mjs:47-151` 测的是 **DSH 网页插件客户端**的 `BridgePills` 步骤/状态（`__testBridgePillSteps`、`__testBridgePillStatus`），不是桌面 `main.jsx` 的 `Pills`。
- 缺口清单（建议新增）：
  1. `appModules()`：minecraft 停用时仍返回 `mc` 且 `moduleEnabled:false`；启用后为 true；`app.switches` 超过 6 个截断；非法项丢弃；`module/app` 附加字段正确。
  2. HTTP `GET /app/modules`：200 形状、`switches` 含 mc、`pluginVersion`、停用模块仍在；`POST` → 405 且 `code/hint` 非空；模块停用时 `/mc/start` → 409 且 `code/hint` 非空；`/services` 对停用 voice 的行为（M1 修完后应 409 或不允许）。
  3. 桌面 `Pills`：`/app/modules` 失败必须出现错误文案（含下一步/重试），不能静默空；点击 409 的显示；`muted` 时按钮禁用。
  4. `/mc/start` 失败路径：缺 `mc-agent` 文件 / spawn 失败 → `{ok:false, code, error, hint}` 非空，不留下 pid 文件、不返回成功。
  5. 宿主（可选）：桌面宿主非 GET 的 Origin/Content-Type 校验（M3 修完后）。

## 6. 必须修的问题（按严重度）与最小修法

### B1（P1，需求口径）MC 默认不可操作
- 证据：E `resources/app/config.json` `modules.enabled.minecraft:false`；`modules/builtin/minecraft/manifest.json:10` `defaultEnabled:false`；`main.jsx:114,124`；`index.js:2951-2981`；`feature.js:90-103` 前的 featureGate；探针 409。
- 最小修法（二选一，需产品确认）：
  - **A. 按字面满足「默认可操作」**：把默认值改为启用——`config.example.json`（打包模板）的 `modules.enabled.minecraft` 改 `true`，重新生成 E 成品并同步其 `config.json`；如允许把 manifest `defaultEnabled` 也改 true（`config.json` 显式值优先，只改 manifest 不够）。注意启用 ≠ 自动连服，仍需 mc-agent/MC 服务器。验证：E 启动后 `GET /app/modules` 的 mc `moduleEnabled:true`，`POST /mc/start` 不再 409。
  - **B. 若「默认关闭」是产品决定**：则不能满足「默认可操作」的字面；需与需求方把验收改为「默认可**见**；点击给出可执行的启用路径」，并在 case/HANDOFF 里明确记为偏差。**当前实现不是 B 之外的通过。**

### B2（P1，AGENTS 1.7）`/app/modules` 加载失败静默
- 证据：`desktop/renderer/main.jsx:48-57`（三个 `.catch(() => null)`，无错误状态）；`:111-129` 只渲染 `switches` 与 `err`，`err` 仅在点击后设置。
- 最小修法：`loadAll` 不吞错误；把失败聚合成用户文案，例如每个失败 `setErr('读取快捷开关失败：' + e.message + '（5 秒后自动重试；若持续失败请看「诊断」）')`，或在 `Promise.allSettled` 后 `setLoadErr(...)`；渲染 `.sc-err` 始终可显示（即使 `switches` 为空也显示错误而不是空白），并给一个「重试」按钮（可留 5s 自动重试）。不要清除用户已看到的错误直到恢复成功。补测试：mock `/app/modules` 500，断言文案出现。

### M1（P2）停用模块的 services 开关仍可操作；MC 停止在模块停用时也 409
- 证据：`main.jsx:124` `disabled={Boolean(busy)}`；`main.jsx:37-40` 注释声称停用点击 409+hint；`index.js:2951-2957` `/services` 不在 `FEATURE_MODULES`；`services-status.js:20-98` 无模块启用判断。
- 最小修法：前端 `disabled={Boolean(busy) || (muted && !on)}`（至少让停用模块的开关不可点，避免无效请求；保留 `title` 指引）；后端把 `/services` 也纳入按 id 判模块（或至少对停用模块的服务返回 409 `module.disabled`，含 `hint`），或允许 `/mc/stop` 不受门禁（让残留 `mc-agent` 可停）。补用例。

### M2（P2）`/mc/start` 假成功与错误契约
- 证据：`modules/builtin/minecraft/feature.js:90-103`（`spawn` 后立即 `json 200 {ok:true}`，无 `fs.existsSync(mcAgentPath())`、无 `child.on('error')`、不等待 spawn）；`:114` 404 无 `code`；`services-status.js:65,97` 404/400 无 `code`；`lib/http/router.js:36-39` 的 500 只有 `error`（`json()` 自动补 `hint`，无 `code`）。
- 最小修法：`const agent = mcAgentPath(); if (!fs.existsSync(agent)) return json(res, 500, {ok:false, code:'MC_AGENT_MISSING', error:..., hint:'确认 mc-mcp/mc-agent.mjs 已随包分发；或在 config.json 配置 mc.agentPath'})`；`await new Promise((resolve,reject)=>{ child.once('spawn',resolve); child.once('error',reject); })` 后再写 pid、回 200；失败回 `{ok:false, code:'MC_AGENT_START_FAILED', error, hint}` 且不写 pid；给 `cleanup` 处理。给 404/400 补 `code`（如 `mc.unknown_action`、`services.unknown_service`、`services.bad_action`），`router.js` 的 500 补 `code:'internal.error'`。失败测试断言 `code && hint` 非空。

### M3（P2）桌面宿主缺少同源/Content-Type 护栏
- 证据：`desktop/host/server.mjs:109-133` 直接分发 `host.routes`；`feature.js:91`、`services-status.js` 直接 `JSON.parse(await readBody(req))`，不看 `Content-Type`；DSH 插件路径有 `router.js:18-24`。
- 最小修法：在 `server.mjs` 调 `route.handler` 前复用 `http-guard.js` 的 `sameOrigin`（非 GET 且带 Origin 时拒绝）与 `content-type` 包含 `application/json` 检查；或直接复用 `lib/http/router.js` 的包装。补一条测试。风险：端口随机 + 仅本机，优先级 P2/P3，但写操作（启停服务/启动 agent）不应裸奔。

### M4（P2）测试缺口
- 见 §5。最小：新增 `plugins/SurfCore-X/scripts/test-app-modules.mjs`（`appModules()` 聚合 + HTTP handler/服务桩的 200/405/409/500 code+hint），并在 `desktop/` 加一个针对 `loadAll` 错误处理的单测（若暂不引入测试框架，至少把加载错误聚合抽成纯函数测试）。将 `app/modules` 加入 `scripts/test-audit.mjs` 的自动跑清单（若其按文件名收集则确认）。

### S1（P3）同步与范围
- D 无 `desktop/`：若 D 也要作为桌面安装副本，需把 `desktop/**`（或 E 的扁平 `resources/app`）同步过去；否则在交付说明中明确「D 为 DSH 插件运行目录，不含桌面程序」。
- `plugins/SurfCore-X/lib/client/parts/19-ui-statusbar.js:204-316` 的 DSH 网页端 `BridgePills` 仍然写死四个 pill（SnowLuma / QQ 桥接 / QQ 语音 / MC 操控，第 313-316 行），没有从 `/app/modules` 拉取。若「顶部快捷开关」也包含 DSH 主界面里的这个标题栏，则那条链路未动态化（它是另一份实现，且有 `scripts/test-client-contract.mjs` 覆盖）。请确认范围：本次目标若是「桌面程序顶部」，则此项仅为观察；若包括 DSH 网页插件标题栏，则需另接 `/app/modules`。

## 7. 已确认做得对的部分

- `app.switches` 由 manifest 声明、注册表统一规范化、接口实时聚合（`index.js:2987-3005`；`registry.js:93-141`）——新增模块声明 switches 无需改前端。
- 全局开关只保留 SnowLuma、QQ 桥接；模块声明 voice 与 mc，共 4 个（探针确认），与当前产品设计一致。
- 接口只依赖 `appModules()` 的只读清单；`/app/modules` 不在模块门禁内，因此模块停用不影响开关列表本身可见（只影响能否操作 MC）。
- 桌面端真实 fetch + 渲染，bundle 与源码字节一致；E 成品与仓库一致。
- 点击后的业务错误（409/500/ok:false）确实进红色 `.sc-err`，并带 `hint`（只是缺 `code`、初始加载失败除外）。
- 模块启停接口 `/modules/<id>/toggle` 的错误结构（`code/error/hint`）在 toggle 失败分支上是齐的（`index.js:2871-2883`）；本审查未发现 app/modules 返回字段泄漏 token（config 经 `maskSecrets`）。

## 8. 建议的验收命令（修完后）

```powershell
cd 'E:\项目（DeepSeek Harness）\SurfCore-X\_dev\surfcore'
node plugins/SurfCore-X/scripts/test-modules.mjs
node plugins/SurfCore-X/scripts/test-modules-route.mjs
node scripts/test-client-contract.mjs
npm run test:audit
# 新增：
node plugins/SurfCore-X/scripts/test-app-modules.mjs   # 建议新建
```

手工验收（E 成品）：
1. 启动 `SurfCore-X.exe`；顶部应出现 SnowLuma / QQ 桥接 / MC 操控 / QQ 语音 4 个 pill。
2. 默认（不改配置）点击「MC 操控」：若按 B1-A 修好则应尝试启动 agent（不再 409 `module.disabled`）；若未修，则当前会看到红字 409 + 启用指引（说明未满足「默认可操作」）。
3. 临时改名/停掉 `/app/modules` 响应（或断网模拟 500）→ 顶部应显示红色错误与重试提示，而不是空白（B2 修完）。

## 9. 未验证 / 残余

- 未在真实 Electron 窗口里点击验证（按只读约束只做了宿主 HTTP 探针 + 源码/bundle 比对）；真实渲染与红字可见性由代码与 CSS 推断。
- 未实际启用 minecraft 模块并启动 mc-agent（避免在临时目录里拉起真实进程/长驻 agent），故 `/mc/start` 成功路径与 `mc-agent` 是否随包完整分发未实测。
- D 目录只读检查；D 的 `state/`/运行态未启动验证。
- 已知点：pwsh 直接 `Get-Content` 读 UTF-8 文件会乱码，读中文行号请用 `read` 工具或 `Select-String`。
