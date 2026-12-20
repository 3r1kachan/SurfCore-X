# 2026-12-20 内置 LLBot 底座、四页签「人格」与 Tidal X 标识

## 现象

- 用户原话/要求（2026-12-20）：用户先指出自研协议耗时太久、要求「把下好的底座移植一下就好了呀」（m22312），并在回答「下底座的目的在哪」后确认不再自写协议、改用现成的 LLBot v9.0.13 底座；随后要求界面收拢为「主页面 / 人格 / QQ 桥接 / 设置」四页签、把「角色」「目的」放进「人格」、「把陪伴那个 tab 给删掉」、「做一个 logo」（m22519）、以及「稍微修一下间隙/边距」（m22499）；另用户 m22535 要求「用子智能体并行完成任务」，并约定当前阶段少用昂贵模型。
- 复现步骤：打开 `SurfCore-X.exe`。上一版顶栏只有「主页面 / QQ 桥接 / 设置」三页签，设置页内嵌的插件设置还带「陪伴」「角色」「目的」；窗口左上角没有品牌标识、exe 是默认 Electron 图标；QQ 后端需要用户自行安装并启动 LLBot 或 SnowLuma，程序不会拉起底座，也没有底座状态/日志/控制面板；设置页 `.qbw-tabs`/`.qbw-body` 贴边（边距为 0），四个设置页签时滑块宽度公式也不是四等分。
- 影响面：桌面壳（窗口/主进程、渲染层）、便携打包脚本、内置 LLBot 发行物、新装默认配置、旧配置兼容默认值；不触碰用户的 `config.json`（除非用户自己保存设置）、`state/` 数据、角色/记忆；不改 QQ 协议实现，不改 SnowLuma 兼容代码路径。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 / DSH 版本 | Windows；DSH 0.2.1-rc.2（本会话） |
| SurfCore-X 版本 | 3.0.0（编辑会话不 bump/tag/推送） |
| 安装方式 | 源码工作区 `E:\项目（DeepSeek Harness）\SurfCore-X\_dev\surfcore`；独立 app 同步目标 `E:\SurfCore-X-3.0.0-win-x64\resources\app`（按用户 m22225 不再同步 D 盘旧插件目录） |
| 其它相关版本 | Electron 45.8.2；React 19；esbuild 渲染层；随包 Node v22.24.0；内置 LLBot v9.0.13 CLI（GPL-2.0） |

## 根因

- **UI 信息架构是旧结构**：`desktop/renderer/main.jsx` 的 `TABS` 只有 home/qqbridge/settings 三页；插件设置组件（`plugins/SurfCore-X/lib/client/parts/90-shell.js` 生成的 `SettingsNav`）把所有页签（包括陪伴/角色/目的）平铺在「设置」里，导致角色与目的埋得很深、陪伴页与人格能力重复。`desktop/renderer/index.html` 的 `.qbw-tabs`/`.qbw-body` 没有内边距，`sc-tabs::before` 的 4 页签滑块宽度仍是旧的固定 `calc`（按 3 页签写死），四页签时错位。
- **品牌只做了占位**：`index.html` 的 `.sc-brand::before` 只是纯色圆角方块，`main.cjs` 的 `BrowserWindow` 没设 `icon`，便携壳改成 `SurfCore-X.exe` 后仍是 Electron 默认图标。
- **QQ 底座依赖外部安装**：旧默认 `qq.backend="legacy-snowluma"`，桌面端只能探测/拉起 SnowLuma；LLBot 只有外部连接向导（Phase 1），用户必须自行安装、启动、装插件、登录，程序没有底座生命周期管理；而自研 W2 原生协议路线周期长、受许可/签名门禁约束，被用户叫停并已隔离。
- **为什么之前没发现**：上一轮只做了 SnowLuma 可选后端与 LLBot 外部连接向导，验收不覆盖「内置进程 + 新装默认 + 四页签 + 品牌图标」；打包脚本也只校验/复制 JS 负载，不检查 vendor 底座、branding 资产和 exe 图标资源。

## 完整逻辑（给用户看的那一遍）

- **链路**：
  - 启动：`desktop/main.cjs` 读取 `config.json`（`SURFCORE_DATA_DIR`/数据根、`qq.backend`、`qq.enabled`、`qq.llbot.autoStart`、`qq.llbot.webuiPort`）→ 设 `SURFCORE_DESKTOP=1` → `await startHost()` 起进程内宿主 → 创建 `BrowserWindow`（`icon: branding/icon.ico`，非 win32 用 `icon-256.png`）。若 `qq.backend` 是 `llbot`/`builtin-llbot`/`builtin` 且 `qq.llbot.autoStart !== false` 且不是 `SURFCORE_SKIP_AUTOSTART=1`，主进程在窗口显示后调用 `desktop/host/llbot.mjs` 的 `ensureLLBot()` 自动拉起内置 LLBot；若已选内置 LLBot，除非用户显式 `snowluma.autoStart:true`，否则不同时拉起 SnowLuma，避免两套 QQ 后端并跑。退出时 `before-quit` 先关 host 再停掉自己拉起的 SnowLuma/LLBot 进程。
  - 宿主 API：`desktop/host/server.mjs` 在既有 `/dsh-surfcore/api/desktop/*` 路由组新增 `GET /dsh-surfcore/api/desktop/llbot/status`、`GET /dsh-surfcore/api/desktop/llbot/logs?lines=N`、`POST /dsh-surfcore/api/desktop/llbot/{start,stop,restart}`；均做本地回环 + 同源 + 方法 + JSON 校验，失败返回 HTTP 409 + `{ok:false, code, error, hint}`；日志经 `redactLLBotLogText` 去掉 token/Authorization/Auth-Token 等敏感内容。`src/runtime/helpers.js` 在 `SURFCORE_DESKTOP=1` 且 `qq.llbot.dataDir` 为空时把 dataDir 落到 `<数据根>/state/llbot/data`；旧配置无 `qq` 时兜底仍是 `legacy-snowluma`（缺省 `qq.enabled` 视为启用），新装则由 `config.example.json` 得到 `qq.backend:"llbot"`、`qq.enabled:true`、`qq.llbot.autoStart:true`、`webuiPort:3080`。
  - LLBot 管理：`desktop/host/llbot.mjs` 解析随包 `vendor/llbot/cli` 与 `runtime/node/node.exe`，用 `spawn(node.exe, [llbot.js, '--webui-port', port, '--parent-pid=' + process.pid])` 启动（不经 `LuckyLillia.cmd`，不弹 cmd 窗口）；端口从 `webuiPort`（默认 3080）起顺延探测 20 个；状态写 `state/llbot-desktop.json`，日志写 `state/llbot/logs/host-llbot.log`（stdout/stderr 追加、log 轮转由实现限制行数），`readLLBotLogs` 尾部读取。停止/重启只杀「自己拉起且 PID+命令行匹配」的 owned 进程（`taskkill /PID /T /F` 兜底）；`--parent-pid` 是 LLBot supervisor 自带的孤儿保护，宿主意外消失时子进程自行退出。
  - 渲染层：`desktop/renderer/qq-bridge/backend.jsx` 读内置 LLBot 状态并显示状态灯、版本/端口/数据/日志入口、`启动/停止/重启` 与 `打开 WebUI` 按钮；`qq-backend.js` 定期轮询 `/desktop/llbot/status`；失败时把 `code/error/hint` 展示在面板（可见、可重试）。`desktop/renderer/main.jsx` 的四页签 `TABS = home / persona / qqbridge / settings`；`90-shell.js` 在桌面端把插件设置页签「陪伴」「角色」「目的」隐藏，把「角色」「目的」作为独立 `persona` 页签的两个子页签插入到主页面与 QQ 桥接之间并始终挂载（保留未保存修改）；`main.jsx` 顶栏 `.sc-brand` 内改为 `<img className="sc-brand-mark" src={BRAND_MARK_DATA_URL}>`（`brand.js` 内联 SVG data URL），`index.html` 加 `.sc-brand-mark` 样式与 `<link rel="icon" href="favicon-32.png">`。
  - 品牌/打包：`desktop/branding/` 提供 SVG 主标/图形标、16–256 多尺寸 `icon.ico`（7 帧）、`icon-256.png`、`icon-512.png`、`favicon-32.png`；`scripts/build-portable.mjs` 校验必需文件 → 复制 `desktop/branding/` → `resources/app/branding`，复制 favicon 到 `renderer/favicon-32.png`，用 `scripts/patch-exe-icon.mjs` 把 ICO 写入 `SurfCore-X.exe` 并 `--check` 校验帧数/尺寸；再压缩 zip。
- **机制（为什么会这样）**：
  - 旧结构把「人格」当成设置子页签，用户必须进设置才能改角色/目的，且陪伴页与人格割裂；改成顶层人格页后，桌面进程只保留一个始终挂载的 `QQBIliWhaleSection`，通过 `view` 受控切换子页，避免切页丢草稿。
  - 内置 LLBot 的「不依赖 SnowLuma、不手工装启动」要求程序自己是进程所有者：主进程负责生命周期与退出清理，宿主 API 负责状态/日志/操作，渲染层只做显示；owned 判定 + `--parent-pid` 防止误杀用户自己的 LLBot 或留下孤儿；端口顺延避免 3080 被占时启动失败；失败写入 `state/llbot-desktop.json` 的 `lastFailure` 并同时返回结构化错误，保证「看不见的失败」不会发生。
  - 新装默认交给 `config.example.json`（安装后第一次复制生成 `config.json`），而 `helpers.loadConfig()` 仍保留 `legacy-snowluma` 兜底，保证已有用户升级后不会突然换后端/被自动迁移；`qq.enabled` 仅显式 `false` 才禁用，避免旧配置因缺字段被静默关闭。
  - LLBot 是 GPL-2.0 外部程序，分发底座本身必须附带许可证与来源说明；OneBot 11 与 NT Protocol 插件和 QQ 登录属于运行时组件/账号行为，不随包分发，且不能用假登录绕过，所以 UI 给出真实步骤（WebUI → 插件市场 → 官方 QQ 客户端登录 → 按插件提示填 Auth Token）。
  - exe 图标在没有 rcedit 等额外依赖的情况下用 PowerShell P/Invoke（`IconExtractor` 同类资源替换逻辑，实际脚本 `patch-exe-icon.mjs`）写入 PE 资源；构建前校验、写入后 `--check` 7 帧。
- **爆炸半径**：1 个桌面主进程 + 1 个渲染进程 + 1 个按需拉起的 LLBot 子进程；写 `state/llbot-desktop.json`、`state/llbot/logs/host-llbot.log`、`state/llbot/data`（LLBot 自身）；不改 QQ 后端协议实现，不写用户 config/角色/记忆；`config.example.json` 只影响新装，旧配置保持兼容；LLBot 被自动拉起会占用 3080 起的端口和 CPU/内存，用户可用 `qq.llbot.autoStart:false` 或 `SURFCORE_SKIP_AUTOSTART=1` 关闭；不发送网络请求（除本地 WebUI/OneBot 由用户后续配置），不花钱；密钥不进日志（redact）。
- **取舍**：
  - A. 继续自研原生 QQ 协议（W2）——被叫停（周期不可控、许可/签名门禁、风险高），代码已隔离到 `~/.dsh/_quarantine/surfcore-w2-stopped-20261220/`，不再投入（用户 m22312 选现成底座）。
  - B. 只保留 LLBot 外部连接向导——用户仍要自己装/启动/装插件，不满足「不依赖手工安装启动」；放弃。
  - C. 内置 LLBot CLI + 自动拉起 + 面板（本次采用）：底座随包、进程自管、失败可见；插件/登录仍按真实流程用户自己完成；未来可选继续内置插件或等 SnowLuma 对等（暂缓）。
  - 品牌图标：外部文件引用 vs 渲染层内联 data URL（选用内联，打包/单文件/离线都能显示）；exe 图标用零依赖 P/Invoke 补丁（vs 引入 rcedit 依赖，选用零依赖）。
  - 设置导航：直接把角色/目的从插件里删掉会破坏非桌面端模式；改为桌面端按 `desktop` 标志隐藏/提升，保持 web/DSH 功能完整。
- **生效与重启**：内置 LLBot 管理/主进程/配置改动需重启 `SurfCore-X.exe`；渲染层 `bundle.js` 改了要 `node desktop/scripts/build-renderer.mjs`（或 `build-portable` 会重建）并重启；LLBot 插件安装/登录在 WebUI 内即时生效；exe 图标与分发需重新打包并同步。`config.example.json` 的新默认只在首次安装生成 `config.json` 时生效，已有 `config.json` 不被自动改写。
- **验证**：见下「验证」。核心命令：`node scripts/test-audit.mjs`（124/124）、`node scripts/test-desktop-llbot.mjs`（13/13）、`node scripts/test-desktop-qqbridge-shell.mjs`、`node scripts/test-qqbridge-llbot-ui.mjs`（465 断言）、`node scripts/test-client-parts.mjs`（22 片）、`node scripts/build-portable.mjs`（exit 0）、`node scripts/patch-exe-icon.mjs --check ...`（7 帧 PASS）。
- **回滚与残余**：回滚 = 反向撤销本批文件改动（配置/主进程/宿主/渲染层/品牌/打包/测试/文档），或从 E 盘同步前备份 `~/.dsh/_quarantine/surfcore-portable-pre-llbot-*` 恢复；用户数据（config/state）未被本批修改；残余 = 未真机启动 Electron 看内置 LLBot 在真实桌面下的弹窗/端口冲突体验，未跑真实 LLBot 子进程（测试用隔离假 node/临时数据）、未装真实 OneBot 11/NT Protocol 插件、未做真实 QQ 登录；SnowLuma 与 W2 均不在本批范围。

## 修法（关键文件与片段）

- **内置 LLBot 底座**：
  - `desktop/vendor/llbot/cli/`：LLBot v9.0.13 CLI（341 文件，9,421,822 字节），附 GPL-2.0 `LICENSE` 与 `README.md`（来源说明），不含 `data/` 与日志。
  - `desktop/host/llbot.mjs`：`resolveLLBotPaths`、`inspectLLBotInstall`、`readLLBotPlugins`、`getLLBotStatus`、`ensureLLBot`、`startLLBot`、`stopLLBot`、`restartLLBot`、`readLLBotLogs`、`redactLLBotLogText`；错误码如 `LLBOT_ALREADY_RUNNING`（409）、`LLBOT_START_FAILED`、`LLBOT_NOT_INSTALLED`（404）、`LLBOT_STOP_FAILED`、`LLBOT_RESTART_FAILED`、`LLBOT_INVALID_BODY`/`LLBOT_INVALID_LINES`（400）、`LLBOT_BAD_ORIGIN`/`LLBOT_BAD_METHOD`/`LLBOT_STATE_WRITE_FAILED`，每个 `hint` 说明下一步；`spawn(node.exe, [bin/llbot/llbot.js, '--webui-port', port, '--parent-pid=' + process.pid])`；端口 3080 起探测 20 个；状态落 `state/llbot-desktop.json`（pid/port/webuiUrl/owned/installed/version/dataDir/lastFailure 等）。
  - `desktop/host/server.mjs`：`/dsh-surfcore/api/desktop/llbot/status|logs`、`/dsh-surfcore/api/desktop/llbot/start|stop|restart` 路由并复用 `desktopRoute` 安全封装（回环/同源/方法/JSON），返回统一 `{ok:true,data}` / `{ok:false,code,error,hint}`；`desktop/main.cjs` 自动拉起与退出清理；`scripts/build-portable.mjs` 校验/复制 vendor 与 branding、打包后跑 `patch-exe-icon --ico ... --no-backup` 与 `--check`。
  - `config.example.json`：`qq.backend:"llbot"`、`qq.enabled:true`，`qq.llbot.autoStart:true`、`webuiPort:3080`；`src/runtime/helpers.js`：桌面默认 dataDir 与旧配置默认值兼容。
- **界面**：
  - `desktop/renderer/main.jsx`：四页签 `TABS`（home / persona / qqbridge / settings）与品牌 `<img className="sc-brand-mark">`；`desktop/renderer/brand.js`（data URL）；`desktop/renderer/index.html`：`.sc-brand-mark`、四页签滑块 `calc((100% - 15px) / 4)`、`.qbw-tabs`/`.qbw-body` 12px 内边距、favicon link、品牌/页签/边距样式（含恢复被误截断后重新补齐的样式）。
  - `desktop/renderer/qq-bridge/backend.jsx` + `qq-backend.js`：内置 LLBot 状态、启动/停止/重启/打开 WebUI、日志、插件/登录/Auth Token 提示；`plugins/SurfCore-X/lib/client/parts/90-shell.js`：桌面端过滤掉设置子页签「陪伴」「角色」「目的」，将角色/目的渲染成独立人格页的两个子页签；`desktop/renderer/main.jsx` 始终挂载 `QQBIliWhaleSection` 保持草稿。
  - `desktop/renderer/appearance.js` / `personalization.jsx` / `index.html`（动画滑块/主题过渡/色盘/网格/缩进已在前序批次实现，本批仅回归确认）。
- **Logo/打包**：
  - `desktop/branding/{logo.svg,logo-mark.svg,icon.ico,icon-256.png,icon-512.png,favicon-32.png,README.md}`；`scripts/patch-exe-icon.mjs`（零 npm 依赖，PowerShell P/Invoke，`--check` 校验 7 帧）；`desktop/main.cjs` 的 `BrowserWindow.icon`；`scripts/build-portable.mjs` 的 branding 校验与复制。
- **测试/文档**：`scripts/test-desktop-llbot.mjs`（13 步：内置管理器/日志脱敏/端口避让/错误响应）；`scripts/test-client-parts.mjs`（22 片行号 manifest）；`scripts/test-audit.mjs` 124 套；`docs/cases/2026-12-20-llbot-builtin-ui-logo.md`、`docs/cases/README.md`、`docs/RELEASE-QUEUE.md` 顶部批次、`docs/HANDOFF.md`、`README.md`/`README.en.md`/`CHANGELOG.md`。
- **为什么选这个方案**：用现成底座换取当前阶段「装好就能用」的最短路径，同时把失败/日志/启停/端口/孤儿进程/旧配置兼容/许可说明这些真正会踩坑的契约握在自己手里；LLBot 插件与登录保持真实流程，不制造「零前置」的假象；UI 改动只影响桌面端，DSH/网页插件形态不被破坏。

## 验证

- 定向：`node desktop/scripts/build-renderer.mjs` → `desktop/renderer/bundle.js 891.0kb`；`node scripts/test-desktop-llbot.mjs` 13/13；`node scripts/test-desktop-qqbridge-shell.mjs` 通过；`node scripts/test-desktop-appearance.mjs` 通过；`node scripts/test-desktop-ui-state.mjs` 18/18；`node scripts/test-qqbridge-model.mjs` 222 项；`node scripts/test-qqbridge-ui-render.mjs` 通过；`node scripts/test-client-parts.mjs` 22 片通过；`node scripts/test-desktop-branding.mjs`（由 logo-brand 新增，含 `patch-exe-icon.mjs` 在副本 exe 上写回 7 帧验证）通过。
- 全量：`node scripts/test-audit.mjs` → **`Audit suite: 124/124 scripts passed.`**（exit 0；日志 `%TEMP%\surfcore-audit-final.log`）。
- 失败路径：`desktop/host/llbot.mjs` 对损坏/缺失 CLI 返回 `LLBOT_NOT_INSTALLED`、对已运行返回 `LLBOT_ALREADY_RUNNING`（HTTP 409）、对端口全被占返回 `LLBOT_START_FAILED` 并带 hint；`readLLBotLogs` 对越界 `lines` 返回 `LLBOT_INVALID_LINES`（400）；渲染层收到 `ok:false` 在面板显示 `error` + `hint`，不吞错；`test-desktop-llbot` 断言上述 code 与 hint 非空。
- 构建/打包（本批）：见下节「构建与同步」。
- 未验证/残余：真实 Electron 窗口内的内置 LLBot 启动、真实 `vendor/llbot/cli` + `runtime/node/node.exe` 在用户机器上拉起/QQ 登录、真实 OneBot 11/NT Protocol 插件、真实 QQ 消息/群事件；无头/隔离单测覆盖了管理器逻辑但不等于真机进程验收；exe 图标已用 `--check` 校验 7 帧，但未在资源管理器逐尺寸目视；其余见「回滚与残余」。

## 构建与同步

- 构建：`node scripts/build-portable.mjs` exit 0（2026-12-20 **16:24:58**；日志 `%TEMP%\surfcore-build-final.log`），`dist/SurfCore-X-3.0.0-win-x64.zip` **207,046,540 字节 / 6,185 条目**；构建内 `renderer/bundle.js 891.0kb`，exe 图标 `RT_ICON ×7`（16/24/32/48/64/128/256px）且 `--check` 通过（exe 在包内 251,020,800 字节；解包后再次 `patch-exe-icon --check` 7 帧通过）。
- zip 核对（顶层目录 `SurfCore-X-3.0.0-win-x64/`）：`使用说明.md` 2,113 B `F51563A1F3750353`；`resources/app/README.md` 31,017 B `2E494A31447F8CA1`、`README.en.md` 22,987 B `2DA20CDE666B7B9E`；`main.cjs` 14,916 B `ADC1BC6745C99725`、`preload.cjs` 1,276 B `CBA566033100F7EB`、`embed-snowluma.cjs` 12,844 B `EBAAA423233CA16B`；`config.example.json` 10,634 B `F6F81633EBF73E64`；`renderer/bundle.js` 912,432 B `1A4059E00EAE8F09`、`renderer/index.html` 81,718 B `D57D563B26909FB3`、`renderer/favicon-32.png` 2,238 B `864E32D130B948CA`；`branding/icon.ico` 135,208 B `3E9A65010329BC09`、`branding/logo.svg` 29,273 B `CC904B85AABD4006`、`branding/icon-256.png` 33,058 B `36A839394E5D97F0`；`vendor/llbot/LICENSE` 18,092 B `8177F97513213526`、`vendor/llbot/README.md` 3,237 B `89591D4E7276BB5D`、`vendor/llbot/cli/LuckyLillia.cmd` 689 B `9ACB24CE2B70D0AB`、`cli/bin/llbot/llbot.js` 6,002 B `00BC123F0A1424DA`、`llbot-core.js` 958,948 B `8F34508D90CA19F6`、`llbot/package.json` 200 B `E67FE8960B89BBAC`；`scripts/patch-exe-icon.mjs` 31,089 B `EDBAD37136295884`、`scripts/build-portable.mjs` 20,166 B `E79B6D300252625D`；`host/llbot.mjs` 45,581 B `8256585A97E57B0F`、`host/server.mjs` 33,400 B `E79B86DFEAC0A3EA`、`scripts/test-audit.mjs` 16,689 B `D5485CF33F3F89CE`；zip 内 `vendor/llbot` 403 条目（无 `data/`、`logs/` 条目），无 `config.json`/用户 `state`/`characters`/`memory`/`roles`/`backups`/`bili`/`modules` 文件（banned 0）。`使用说明.md` 已写明内置 LLBot 与插件/登录/Auth Token 步骤。
- E 同步（仅 `E:\SurfCore-X-3.0.0-win-x64`，不同步 D）：扫描 5,309 个 dist app 文件，复制 **372** 个、未变 4,937 个、旧文件备份 **17** 个；另复制根 `SurfCore-X.exe`（251,020,800 B，图标 `--check` 7 帧通过）与 `使用说明.md`（2,113 B），根 `.bat` 未变；合计复制 374、备份 19、错误 0；备份目录 `C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-llbot-20261220-1626`。同步后 `dist` vs `E` 核对 5,309 文件 → mismatch 0 / missing 0。
- 用户数据保留核对：同步前采集的 71 条 E 用户数据（`config.json`、`state` 7、`characters` 40、`memory` 1、`modules` 6、`backups` 9、`bili`、`gate-events*`、`plugin.log`、`bridge-supervisor.log`、`qq-extra*`、`updates.json`）同步后 **71/71 哈希与字节数完全一致**；E `config.json` `3B58D297F4F6DBF0` / 10,082 B / mtime 2026-12-19 19:48:43。D 盘旧插件目录本批未同步。
- 缓存清理（2026-12-20 16:31 已执行）：删除 `%TEMP%` 下本任务 14 项（释放约 1,478.5 MB：`sc-llbot-plugins-probe`、`sc-llbot-port`、`sc-llbot-probe-449a7f7c`、`sc-verify-exe`、`surfcore-brand-explore`、`surfcore-fish-guard-Cc33Rn`、`surfcore-share-dynamic-Yh5YZl`、`qqbridge-*-out.txt` ×4、`surfcore-audit-final.log`、`surfcore-build-final.log`、`surfcore-e-baseline.json`）；保留 `%TEMP%\QQ_*.png` 4 个（非本任务产物）、用户数据、`~/.dsh/_quarantine` 备份（含 `surfcore-portable-pre-llbot-20261220-1626`）与交付物；本任务前缀剩余 0 项。完整记录见 `docs/HANDOFF.md` 顶部快照。

## 遗留 / 后续

- 让用户真机跑 `SurfCore-X.exe`：首次启动会自动拉起内置 LLBot；QQ 桥接页确认底座状态 → 打开 WebUI → 插件市场安装/启用 OneBot 11（或 NT Protocol）→ 官方 QQ 客户端登录 → 按插件提示填 Auth Token；若要关闭自动启动改 `qq.llbot.autoStart:false` 或设 `SURFCORE_SKIP_AUTOSTART=1`。
- 自研协议 W2 保持停止并隔离；SnowLuma 对等深度补全暂缓，无用户新要求不重启。
- 本批不改 D 盘旧 DSH 插件目录；E 独立 app 仅同步 app 负载并保留用户 config/state。
- 版本 3.0.0 不 bump、不 commit、不推送；等发布会话按 `docs/RELEASE-QUEUE.md` 顶部批次执行。
