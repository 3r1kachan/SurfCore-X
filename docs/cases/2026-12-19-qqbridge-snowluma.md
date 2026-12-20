# 桌面三页签、QQ 桥接页与 SnowLuma 可选后端（2026-12-19）

> 状态：待发布（3.0.0 沿用；编辑会话未 commit / 未 bump）  
> 覆盖：主页面 / QQ 桥接 / 设置三页签；快捷开关（Pills）搬到主页面；QQ 桥接原生页面（SnowLuma 公开 API 代理、统一生命周期、内嵌官方 WebUI）；主页面布局跨启动继承（服务端实例持久化 + localStorage 兜底）；80px 网格吸附与动态视觉属于前两批，本 case 汇总最终形态与联调门禁。  
> 未包含：完全不依赖 SnowLuma 的自研/内置 QQ 协议后端（用户已明确要求，但 2026-12-19 晚决定另行处理，LLBot 方案待确认）。

## 1. 现象 / 需求

用户原话（按时间）：

- m19860：「另外呢我发现它还是需要以snowluma为前置，我说了把snowluma的功能整合进去」
- m19871：「你除了现有的主页面和设置单开一页qq桥接」
- m19879：「把设置页上面的开关都搬到主页面」
- m19887：「snowluma所有功能整合进qq桥接」
- 追加要求（paraphrased）：主页面每次打开/刷新/重启/重新打开窗口都要继承上次自定义布局（位置、大小、隐藏、自定义增删分区）。
- 后续澄清（paraphrased）：不是要 SnowLuma 管理界面，而是**不需要 SnowLuma 作为前置，项目本身要具备它的功能**。该目标未在本轮实现，延到明天另议（LLBot / 开源协议后端待确认）。

本轮开始时的问题：

1. 顶栏只有「主页面 / 设置」两个页签，Pills 快捷开关藏在设置页顶部；每多一个页签靠手写 `translateX(81px)` 容易错位。
2. SnowLuma 只能从外部浏览器打开，SurfCore 内没有登录/配置/进程/日志/调试等管理入口；插件 `/services` 与桌面宿主 `ensureSnowLuma` 是两套启停逻辑。
3. 桌面主页面布局只存 `localStorage`，而桌面宿主每次启动用随机端口；origin 一变 localStorage 就按新 origin 隔离，布局必然丢。
4. 桌面主进程新依赖 `preload.cjs` 与 `embed-snowluma.cjs`，旧 `build-portable.mjs` 只拷 `main.cjs` 与 `host/`，便携包启动会 `ERR_MODULE_NOT_FOUND`。

## 2. 完整逻辑（七步）

### 2.1 链路

- 三页签与开关：
  - `desktop/renderer/main.jsx` 的 `tab` 状态取 `dashboard | qqbridge | settings`，顶栏按钮 + `data-active`；设置页首次打开后保持挂载（`display:none`）以保留未保存的表单。
  - Pills 由 `main.jsx` 从设置页搬到主页面顶部 `.sc-pills-bar`，仍从 `GET /services`、`GET /mc/status`、`GET /app/modules` 取数，每 5 秒刷新（页面隐藏时不刷）。
  - `desktop/renderer/index.html` 的滑块用 `--sc-tab-index`（3 个页签时 `width: calc((100% - 12px) / 3)`），不再硬编码 81px。
- QQ 桥接页面：
  - `desktop/renderer/qq-bridge.jsx` → 子组件 `desktop/renderer/qq-bridge/{model.js,widgets.jsx,panels-overview.jsx,panels-config.jsx,panels-ops.jsx,panels-system.jsx}`。
  - 页面用同源 `fetch` 调 `/dsh-surfcore/api/snowluma/*` → `desktop/host/server.mjs` → 插件 `plugins/SurfCore-X/lib/index.js` 的 `handleSnowLuma`（`lib/snowluma-api.js`）→ 最后访问 SnowLuma 的 `http://127.0.0.1:<webuiPort>/api/*`。
  - 生命周期走 `/dsh-surfcore/api/desktop/snowluma/{status,start,stop,restart}` → `server.mjs` 的 `snowlumaControl` → `desktop/host/snowluma.mjs` 的 `ensureSnowLuma / stopSnowLuma / restartSnowLuma / getSnowLumaSnapshot`；旧 `/services` 与 `/bridge` 的 start-snowluma 也归一到它。
- 内嵌官方 WebUI：
  - `desktop/main.cjs` 引入 `createSnowLumaEmbed`（`desktop/embed-snowluma.cjs`）；后者创建 `WebContentsView`，加载 `desktop/preload.cjs` 暴露的 `window.surfcoreDesktop.snowlumaEmbed` IPC 通道。
  - 渲染层 `qq-bridge.jsx` 通过 preload 的 `open / show / hide / setBounds / reload / openExternal / getState / onState` 控制该视图；视图只能导航到 SnowLuma 源；`window.open` 全部拒绝并交给系统浏览器。
  - 主窗口自身另加 `will-navigate` / `will-redirect` 白名单（只允许宿主 origin）。
- 布局持久化：
  - `desktop/renderer/dashboard.jsx` 拖拽移动/缩放结束调用 `snapCard`（`layout-grid.js`，80px 网格）；布局状态同时写 `localStorage['surfcore.desktop.dashboard.layout.v1']` 与 `POST /dsh-surfcore/api/desktop/ui-state`。
  - `desktop/host/server.mjs` 的 `createUiStateHandler` 把内容原子写到 `<dataDir>/state/desktop-ui-state.json`；重启后 `GET` 优先恢复服务端布局，再以 localStorage 兜底。
- 插件 API：
  - `plugins/SurfCore-X/lib/snowluma-api.js`（223 行）由 `lib/index.js` 注册到 `/dsh-surfcore/api/snowluma/*`；路由覆盖 status/login/logout/overview、config/global-config、processes(+action)、logs、debug/actions+invoke、system/notifications/update/check。
  - 每个响应统一 `{ ok: true, data }` 或 `{ ok: false, code, error, hint }`，统一 `Cache-Control: no-store`，不向前端回传 SnowLuma 管理员 token。

### 2.2 机制

1. **为什么不能 iframe**：SnowLuma WebUI 返回 `X-Frame-Options: DENY` 与 `Content-Security-Policy: frame-ancestors 'none'`；代理转发时剥头会让安全边界失真。Electron `WebContentsView` 是独立 guest，不受页面 iframe 嵌入限制，因此选它内嵌原生 WebUI；界面其余管理区仍是 SurfCore 自己的 React 组件。
2. **登录与会话**：管理员密码 / TOTP / 恢复码只在 `POST /snowluma/login` 瞬时使用；上游 token 仅放宿主内存（最长 24h），不写 localStorage、不进日志、不回传浏览器。上游 401 清本地会话并返回 `SNOWLUMA_AUTH_REQUIRED`，不自动循环重登；连续失败锁定显示倒计时；TOTP 只认 `TOTP_REQUIRED` 这类明确信号。
3. **生命周期单一所有权**：桌面宿主内只存在一个 in-process manager（`desktop/host/snowluma.mjs`）。`start/stop/restart/getStatus` 经 `server.mjs` 的 `snowlumaControl` 单飞/串行化；`stopSnowLuma` 仅在 `owned:true` + PID 存活 + 当前安装目录与记录一致时 `taskkill /PID /T /F`，绝不杀外部实例；kill 失败保留 `owned:true` 和 PID（可重试，不丢孤儿记录）；PID 身份核验（PowerShell CIM 命令行）失败时 fail-closed（不杀、保留记录、给 hint）。
4. **失败必须可见**：后端所有失败带 `code`、人读 `error`、下一步 `hint`；前端 `ErrorBlock` 显示三行并可重试，旧数据保留不白屏；`snowlumaControl` 失败返回 4xx/5xx 且同样带 `code`；`/services` 的 SnowLuma 分支归一成同一套错误码（不再 HTTP 200 但 `ok:false` 无 code）。
5. **安全**：`snowluma-api.js` 严格同源（非 GET 缺 Origin 拒绝）、JSON body ≤64KB、写动作（调试 invoke、进程启停、更新、配置保存等）要求显式确认；上游响应递归脱敏；配置只允许白名单字段且支持显式清空；调试动作的 `params` 只接受定义允许的键；托管 token 不落盘。`embed-snowluma.cjs` 严格导航 allowlist、拒绝 `window.open`、清理 session 权限处理器与监听器、销毁时置空；`main.cjs` 主窗口与本应用拉起 SnowLuma 的默认自动启动可通过 `snowluma.autoStart:false` 或 `SURFCORE_SKIP_AUTOSTART=1` 关闭。
6. **布局为什么要服务端存**：随机端口导致 origin 变化，localStorage 被浏览器按 origin 隔离；把布局放到 dataDir 下的 `state/desktop-ui-state.json` 后，无论端口/重启，同一数据根共享同一布局；读取失败不覆盖已有布局，写失败仍保留 localStorage 并显示错误。
7. **打包为什么漏文件**：旧构建脚本只显式复制 `desktop/main.cjs` 和 `desktop/host/`，新增的 `preload.cjs`、`embed-snowluma.cjs` 是 `main.cjs` 直接 `require` 的同级文件；本次修复为显式复制 + 缺失即失败。

### 2.3 爆炸半径

- 进程：Electron 主进程（新增 WebContentsView / preload IPC）、桌面宿主 HTTP（新增 ui-state 与 SnowLuma 控制端点）、SurfCore 插件进程/路由（新增 `/snowluma/*` 代理）、既有 QQ 桥接与模块不变。
- 文件：新增 `state/desktop-ui-state.json`（布局，用户数据，可丢弃重排）；`state/snowluma-desktop.json` 既有；不写用户 `config.json`，除非用户显式点保存配置代理。
- 秘密：SnowLuma 管理员 token 仅宿主内存；密码/TOTP 不落盘；日志脱敏；无新增计费调用。
- 外部依赖：SnowLuma 为专有第三方运行时，按 EULA §5.4 不打包、不自动部署、不修改其文件；界面仍诚实提示「SnowLuma 可选后端，需本机自行安装」。
- 用户可见失败：所有新增失败路径通过 ErrorBlock / 错误提示展示 `code / error / hint` 并可重试。

### 2.4 取舍

| 方案 | 收益 | 成本/风险 | 结论 |
| --- | --- | --- | --- |
| A. 原生 React 页面 + 公开 HTTP API 代理 + `WebContentsView` 内嵌 | 全部 SnowLuma 管理功能可见；不改上游、不绕安全头；token 不落前端 | 依赖 SnowLuma 运行；Electron 视图需要 IPC 与边界管理；实机未验证 | 采用（本轮） |
| B. iframe / 反向代理剥头 | 实现快 | 破坏 X-Frame-Options/CSP 防点击劫持；页面样式割裂；Cookies/token 暴露面大 | 拒绝 |
| C. 自研 / 内置 QQ 协议后端 | 真正去掉 SnowLuma 前置 | 需处理登录/风控/协议更新/开源许可；本轮时间与授权不足 | 延后（用户已同意明天再议；LLBot 方案待确认） |
| D. 布局只存 localStorage | 零后端改动 | 随机端口导致 origin 变化必丢布局 | 拒绝，改服务端实例文件+本地兜底 |
| E. 内存 token 放前端 | 前端直连 SnowLuma 简单 | 密码/token 暴露在 DOM/localStorage/日志 | 拒绝 |

### 2.5 生效与重启

- 改动渲染源码后必须 `node desktop/scripts/build-renderer.mjs`（已做），且 portable 构建也会自动先构建渲染包。
- 桌面应用需完全退出后重新启动（主进程文件 `main.cjs` / `embed-snowluma.cjs` / `preload.cjs` 在启动时加载）；开发态可 `cd desktop && npm start`。
- DSH 插件模式需重载/重启 DSH 或重开插件页以让 `lib/index.js` 的新路由与新 `lib/client.js` 生效；数据根不变，无需迁移配置。
- `config.json` 可选项：`snowluma.autoStart:false` 关闭桌面自动拉起 SnowLuma；`SURFCORE_SKIP_AUTOSTART=1` 环境变量等价；旧配置缺省仍自动拉起（桌面既有行为）。

### 2.6 验证

本轮实际运行（Node v24.21.0，2026-12-19 23:34–23:43）：

- `node scripts/test-qqbridge-model.mjs` → 全部通过（114 项断言）
- `node scripts/test-qqbridge-ui-render.mjs` → 全部通过
- `node scripts/test-desktop-qqbridge-shell.mjs` → 全部通过
- `node scripts/test-desktop-ui-state.mjs` → passed 16 checks
- `node scripts/test-renderer-grid-snap.mjs` → passed 7 checks
- `node scripts/test-snowluma-manager.mjs` → 全部通过：18 项（临时目录已清理，未启动真实进程、未打开真实端口）
- `node scripts/test-snowluma-host-control.mjs` → OK failed start has code/error/hint; UI refresh/action errors are visible and retryable
- `node scripts/test-snowluma-host-unify.mjs` → OK /bridge start-snowluma uses injected launch controller
- `node scripts/test-snowluma-embed.mjs` → SnowLuma embed tests: 9/9 passed
- `node plugins/SurfCore-X/scripts/test-snowluma-api.mjs` → SnowLuma API client tests passed
- `node plugins/SurfCore-X/scripts/test-client-parts.mjs` → 22 片 ≤400 行、拼接与 `client.js` 一致
- `node plugins/SurfCore-X/scripts/test-dashboard.mjs` → dashboard tests OK
- `node plugins/SurfCore-X/scripts/test-module-sections.mjs` → 通过 3 组、失败 0 组
- `node scripts/test-console-static.mjs` → 全部通过
- `node plugins/SurfCore-X/scripts/test-host-smoke.mjs` → SMOKE OK
- `node scripts/test-audit.mjs` → `Audit suite: 94/94 scripts passed.`（exit 0）

失败路径覆盖：SnowLuma 未安装/未运行/启动失败/超时、401/403/429/锁定、TOTP、配置白名单/清空、进程 kill 失败保记录、外部实例不被停止、`/services` 统一错误码、`ui-state` 读写失败不覆盖、IPC 非法 sender/导航源拒绝、嵌入视图销毁清理等，均以 `code/error/hint` 断言或在 UI 错误带中验证。

### 构建与同步（2026-12-19 23:47–23:58）

- 便携包：`node scripts/build-portable.mjs` exit 0（2026-12-19 23:47:24 完成）：`dist/SurfCore-X-3.0.0-win-x64.zip` **202,783,571 字节 / 5,700 条目**；归档内含 `resources/app/{main.cjs,preload.cjs,embed-snowluma.cjs}`、`renderer/{bundle.js,index.html}`、`plugins/SurfCore-X/lib/snowluma-api.js`；不含 `config.json`、用户 `characters/`、`memory/`、`bili/`、`backups/`，`state/` 仅空目录条目（0 文件）。主进程依赖已补齐（`main.cjs` sha16 `441E3D3C2390019A`、`preload.cjs` `CBA566033100F7EB`、`embed-snowluma.cjs` `EBAAA423233CA16B`、`snowluma-api.js` `B39CC50FFF892A2E`；`renderer/bundle.js` 767,048 字节 `A39BC1791E276545`、`index.html` 55,041 字节 `D9C866896CECF036`、`bundle.css` 75 字节 `BAB79E8080A784D1`；`README.md` 24,524 字节 `A9EC6E77F1457DD3`、`README.en.md` 17,711 字节 `03A7A4B2DDE6D543`）。
- E 便携运行副本 `E:\SurfCore-X-3.0.0-win-x64\resources\app`：用 dist 覆盖代码文件（按完整路径排除用户数据，避免误排除嵌套的 `plugins/SurfCore-X/lib/services/`、`modules/`）；全量核对 **4,897 个文件、0 缺失/0 不同**；E 用户数据保留：`config.json` 10,082 字节 mtime `2026-12-19 19:48:43`，`state=6`、`characters=26`、`memory=1`、`bili=0`、`backups=2`、`modules=6`、`services=0`（同步前后计数一致）。旧代码备份在 `C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-qqbridge-20261219-2350`。
- D DSH 运行副本 `D:\才不是大肥鱼\surfcore`：同步 `plugins\SurfCore-X`（`plugins\surfcore` 是指向它的 Junction）、`src`、`scripts`、`tools`、`dsh`、`docs`、`assets` 与顶层 README/CHANGELOG/RULES/LICENSE/AGENTS/config.example；核对 **789 个文件、0 缺失/0 不同**；D 用户 `config.json`（11,934 字节、mtime `12:15:48`）与 `state/`（96 文件）不动；D `package.json` 未覆盖；旧代码备份 `D:\才不是大肥鱼\surfcore\_backups\pre-qqbridge-20261219-2355`（774 文件）。
- 同步踩坑：robocopy `/XD services` 按目录名全局排除会漏掉 `plugins/SurfCore-X/lib/services/`（本次先漏 1 文件，后改完整路径排除重同步）；PowerShell 变量名大小写不敏感，`$D` 被循环变量 `$d` 覆盖导致误把文件拷到工作区根，已整体隔离到 `C:\Users\18136\.dsh\_quarantine\surfcore-stray-sync-20261219-2358`（工作区根 7 个误建目录全部移走，无删改用户文件）。

### 2.7 回滚与残余

- 回滚：源码改动大部为未提交工作区；新增文件（`desktop/embed-snowluma.cjs`、`desktop/preload.cjs`、`desktop/renderer/qq-bridge*`、`plugins/SurfCore-X/lib/snowluma-api.js` 等）可在回滚时 rename 到 `_backups/` 或 `~/.dsh/_quarantine/`；E 运行副本可回滚到旧版 `dist` zip / 上次构建；用户 `state/` 中新增的 `desktop-ui-state.json` 可保留或删除（不影响配置安全）。
- 未验证/残余：
  1. 真实 Electron 窗口内目视与点击（内嵌 WebUI 的 `WebContentsView` 显示/定位/隐藏/销毁、三页签、Pills、布局跨重启、80px 网格拖动）——目前测试为 Node 单元/静态渲染/mock，不含真实 Electron。
  2. 真实 SnowLuma 进程的管理登录/TOTP/429、OneBot 连接与 QQ 登录扫码（扫码本身在官方 QQ 客户端，SnowLuma WebUI 不提供扫码）；未向用户真实 SnowLuma 发任何请求。
  3. `npm run test:regressions` 全量未复跑；`npm run privacy-scan` 基线未复核（历史遗留）。
  4. 去掉 SnowLuma 前置 / LLBot 或开源 QQ 协议后端尚未开始（协议与账号风控问题需单独设计；LLBot 使用需要 auth.luckylillia.com 的 Auth Token）。
