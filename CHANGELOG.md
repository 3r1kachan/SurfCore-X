# 更新日志

> 说明：本文件是历史记录，正文里的 `SurfCore` 指本分支的前身（上游项目 SurfCore，见 [NOTICE.md](NOTICE.md)）；现名 **SurfCore-X**。


本文件遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。
发布规则见 [docs/guides/VERSIONS.md](docs/guides/VERSIONS.md)。

## [Unreleased]

### 新增（2026-12-20 · 内置 LLBot 底座、四页签「人格」与 Tidal X 标识）

- **内置 LLBot v9.0.13 底座（新装默认）**：便携包内置 `desktop/vendor/llbot/cli`（GPL-2.0，附 LICENSE/README，不随包带 data/logs）；宿主 `desktop/host/llbot.mjs` 自动拉起/停止/重启（仅停 owned 且命令行匹配的进程；数据 `<数据根>/state/llbot/data`，状态 `state/llbot-desktop.json`，日志 `state/llbot/logs/host-llbot.log`，首选端口 3080 并自动避让后续 20 个）；`desktop/host/server.mjs` 提供 `GET /dsh-surfcore/api/desktop/llbot/status|logs` 与 `POST /dsh-surfcore/api/desktop/llbot/{start,stop,restart}`（同源、结构化失败、409）。`desktop/main.cjs` 在 `qq.backend=llbot` 且 `qq.llbot.autoStart!==false` 时自动拉起，并在 `before-quit` 停掉自己拉起的实例；`SURFCORE_SKIP_AUTOSTART=1` 可整体关闭。`config.example.json` 新装默认 `qq.backend:"llbot"`、`qq.enabled:true`、`qq.llbot.autoStart:true`、`webuiPort:3080`；`src/runtime/helpers.js` 桌面默认 `llbot.dataDir=<数据根>/state/llbot/data` 且缺省 `qq.enabled` 视为启用（旧配置 `legacy-snowluma` 兜底不自动迁移）。`scripts/build-portable.mjs` 校验并复制 `desktop/vendor/llbot` 到 `app/vendor/llbot`。内置 LLBot 的 OneBot 11 / NT Protocol 插件不随包分发，需在 WebUI 插件市场安装；QQ 登录在官方 QQ 客户端完成并按插件要求填 Auth Token（不做假登录）。
- **QQ 桥接页内置 LLBot 面板**：`desktop/renderer/qq-bridge/backend.jsx` 展示内置底座状态、启动/停止/重启/打开 WebUI、日志入口、插件与登录/Auth Token 真实提示；`qq-backend.js` 状态轮询与 `index.html` `.sc-qqbr-builtin*` 样式；外部连接字段与只读测试仍保留。
- **四页签与人格页**：顶部改为「主页面 / 人格 / QQ 桥接 / 设置」；「全局人格」页签包含「角色」「目的」并位于主页面与 QQ 桥接之间；设置页不再显示「陪伴」「角色」「目的」（仅保留「功能设置 / 个性化」与插件其它页签）；修正设置内页签 `.qbw-tabs` 与 `.qbw-body` 的左右边距（12px）及四段滑块 `calc((100% - 15px) / 4)`；桌面 `index.html` 修复被截断事故并恢复/补齐品牌、页签和边距样式。
- **Tidal X（潮汐 X）Logo**：`desktop/branding/{logo.svg,logo-mark.svg,icon.ico(7 帧),icon-256.png,icon-512.png,favicon-32.png}`、`desktop/renderer/brand.js`（内联 data URL）；窗口顶栏 `.sc-brand-mark`、favicon、`BrowserWindow.icon` 均使用新标识；`scripts/build-portable.mjs` 在打包前把 ICO 写入 `SurfCore-X.exe`（`scripts/patch-exe-icon.mjs`，零依赖，7 帧校验）。
- **测试**：新增 `scripts/test-desktop-llbot.mjs`（13 步，内置管理器/日志脱敏/端口避让）；`test-qqbridge-llbot-ui` 465 断言、`test-desktop-qqbridge-shell`、`test-desktop-appearance`、`test-client-parts`（22 片）等通过；全量 `node scripts/test-audit.mjs` → **124/124 scripts passed**（exit 0）。

### 新增（2026-12-20 · 动画程度滑块与主题过渡增强）

- **动画程度可调**：`desktop/renderer/appearance.js` 新增 `motion`（`0–100`，默认 `65`，缺失时补默认值；分档 `关闭 / 低 / 中 / 高 / 极高`，对应 `MOTION_LEVELS` 边界 0/30/55/80/100）、`motionProfile()` 计算 `power` / `speed` / `strength` / `durationMs` / `orb`；`applyAppearance()` 写入 `html[data-sc-motion]`、`--sc-motion-power`、`--sc-motion-speed`；主题变化签名不含 `motion`，拖动滑块实时调节而不反复全屏闪动。
- **个性化页滑块与预览**：设置 → 个性化「主题配色」后新增「动画效果」区：`动画程度` 滑块（0–100%）+ 分档徽章 + `预览主题过渡` 按钮（`data-motion-field` / `data-motion-level`）；`prefers-reduced-motion` 下禁用预览。
- **主题过渡增强**：`ensureThemeTransitionStyle()` 升级为径向光洗 + 旋转光球（`sc-theme-orb`）+ 斜向扫光 + 扩散光环（`sc-theme-ring`）+ 根节点呼吸滤镜；时长/强度/光球随动画程度缩放（默认约 1.28 s，100 档 1.66 s）；`index.html` 全站入场/悬停/卡片/弹窗/加载/QQ 桥接/设置页动画按 `--sc-motion-speed` / `--sc-motion-power` 缩放，`html[data-sc-motion="off"]` 与 `prefers-reduced-motion` 下停用全部动画；新增 `.sc-prefs-motion*` 样式。
- **测试**：`scripts/test-desktop-appearance.mjs` 新增 motion 默认值/缺省补全/越界拒绝/分档/profile 单调性/`data-sc-motion` 切换与清理断言、SSR 与 bundle 标记；`scripts/test-desktop-qqbridge-shell.mjs` 的页签滑块断言更新为跟随 `--sc-motion-speed`。

### 新增（2026-12-20 · 主题切换动效与主题色/增强色）

- **主题切换动态效果**：`desktop/renderer/appearance.js` 的 `applyAppearance()` 用 WeakMap 签名检测外观变化，动态注入 `<style id="sc-theme-transition-style">`，播放 `sc-theme-wash` 径向光洗 + `sc-theme-sheen` 斜向扫光，并给 `html.sc-theme-changing` 下的卡片/按钮/页签/面板加 520 ms 颜色/边框/阴影过渡；`prefers-reduced-motion` 下降级、SSR 假文档跳过动画。
- **色盘自定义主题色/增强色**：`appearance.themeColor` / `appearance.accentColor`（`#RRGGBB` 或 `null`，小写归一、非法抛 `appearance.invalid-color`）；`themeTokens(preset, mode, appearance)` 用覆盖色设置 `--sc-accent-source`/`--sc-theme-source`/`--sc-enhance-source`；个性化页「主题配色」两个 `<input type="color">` 与「跟随风格」按钮；`index.html` 新增 `.sc-prefs-color-*` 样式。

### 新增（2026-12-20 · W1 / Phase 0 零前置 Native QQ 底座）

- **契约单一事实源**：`src/qq-runtime/contract.js`（`QQ_CONTRACT_VERSION=1`、58 错误码、52 动作元数据、配置 schema、`isQQEnabled`/`qqDisabledResult`）；`capabilities.js`/`adapter.js` 三态能力、`core.js` 未声明写动作即使 `allowUnknown` 也拒绝（`QQ_RUNTIME_UNSUPPORTED_CAPABILITY`）、health 需 connected+loggedIn+证据未过期（只读 30 s / 心跳 90 s，过期 `QQ_RUNTIME_HEALTH_UNKNOWN`）。
- **QQ 闸门与可选依赖**：`qq.enabled` 真闸门（仅显式 `false` 关闭，缺字段/旧配置按启用）；`@snowluma/sdk`/`@snowluma/mcp` 移至 `optionalDependencies`，`postinstall` 改为手动 `npm run patch:snowluma`；`main()` 在副作用前拦截禁用/缺 SDK 并给 `QQ_RUNTIME_DISABLED`/`QQ_RUNTIME_LEGACY_SDK_MISSING` 结构化失败+一行日志；`engine.js` 的 `isQQEnabled`/`qqDisabledResult` 改从 `contract.js` 导入，解除 `qq-runtime` 对 `src/runtime/helpers.js` 的反向依赖。
- **原生离线内核（未接生产）**：`src/qq-runtime/native/{backend,supervisor,ipc-client,action-map,events}.js` 与 `src/qq-native/worker/{entry,ipc-server,rpc-router}.js`（行分隔 JSON IPC v1、generation、超时/大小限制、敏感键剔除）；`src/qq-native/store/*` DPAPI 凭据库（DEK+AES-256-GCM+AAD，失败关闭，真实 DPAPI 测试 16）；`src/qq-native/policy/*`（unknown 不重放、未决写阻断、限流、重试，测试 20）；`src/qq-native/auth/state.js` + `session.js` 登录状态机；`src/qq-native/codec/*` wire/schema 编解码；cleanroom ledger/journey skeleton（6 passed / 12 pending）。`qq.backend='native'` 只指向离线 stub（`healthy:false`/`online:false`），默认仍是 `legacy-snowluma`。
- **服务端安全与 UI 空态**：`src/qq-runtime/server.js` GET 只读白名单、最小 `/health`、独立 adminToken；QQ 桥接页 `qq-bridge/native/state.jsx` 展示 native 未配置/未知/未启用空态（不伪造在线、不发假请求），`index.html` 仅新增 `.sc-qqbr-native-*` 样式。

### 测试（2026-12-20 · W1 批次）

- 新增并登记 11 套 W1 测试（contract 47、config-gate 23、core-health 133、server-security 178、codec 12 组、worker 26、credentials 16 真实 DPAPI、login 16、policy 20、cleanroom、journey 6/12 pending）；`test-qq-runtime` 291、`test-qq-capabilities` 204、`test-qq-model-view` 8、`test-snowluma-upstream-health` 9 等通过；全量 `node scripts/test-audit.mjs` → **123/123 scripts passed**（exit 0）。

### 新增（2026-12-20 · 桌面视觉个性化）

- **亮/暗/跟随系统与三套预设**：新增 `desktop/renderer/appearance.js`（`BUILTIN_PRESETS` = minimal / acrylic / liquid，`resolveMode`、`readAppearance`、`applyAppearance`、`collectAppearancePresets`、`createAppearanceRegistry`、缓存读写）与 `desktop/renderer/personalization.jsx`（设置 →「个性化」页：模式切换、预设预览/选择、保存/撤销/恢复默认、错误与重试）；`desktop/renderer/index.html` 用共享颜色/材质/边框/阴影 token 与 `[data-sc-mode]` / `[data-sc-style]` 实现实时外观。
- **模块可自定义风格（安全契约）**：模块通过 `api.dashboard.register({ kind: 'appearance', ... })` 或 `window.surfcoreAppearance.register(moduleId, payload)` 贡献预设；`appearance.js` 校验 mode/preset/token，非法 token 被拒绝并显示 issues，不阻断其它预设。
- **网格与分区缩进可调**：`desktop/renderer/layout-grid.js` 支持 24–240px 吸附网格（默认 80px）与全局/单分区 1–300% 贴边缩进（默认 10%，每侧像素 = 网格 × 百分比 ÷ 100，小卡片自动封顶）；旧布局坐标/隐藏状态在改外观时不被改写，拖动/缩放在松手时提交。
- **外观持久化**：`desktop/host/server.mjs` 的 `GET/POST /dsh-surfcore/api/desktop/ui-state` 顶层字段串行原子合并，保存独立 `appearance` v1 字段与 `appearanceSavedAt`；外观与布局并发保存互不覆盖，损坏文件不覆盖并返回结构化错误；`localStorage` 仅同源兜底。

### 新增（2026-12-20 · 零前置 Native QQ 路线与离线骨架）

- **路线与调研文档**：`docs/plans/qq-native-master-roadmap.md`（W1–W32、G0–G7、D1–D10、R01–R15）、`qq-native-contract-and-acceptance.md`（80 项验收、P0 43、GAP-01..16）、`qq-native-protocol-design.md`（随包 Node 22 worker + QQRuntimeCore SPI、六步离线与真实接入门禁）、`qq-native-qqbridge-ui.md`（10 页签 QQ 桥接原生管理面设计）、`docs/reviews/qq-direct-protocol-evidence.md`（Lagrange/LagrangeGo/LLBot/签名依赖与许可证据）。
- **Native 离线骨架**：新增 `src/qq-native/{capabilities,protocol,session,backend,index}.js`——P0 10 动作能力声明、Mock 协议驱动、二维码状态机、内存凭据存储与 `NativeQQBackend`（继承 `BackendAdapter`）；不触网络/子进程/用户目录，尚未接入 `engine.js`/桥接 API/UI，默认后端仍 `legacy-snowluma`。

### 测试（2026-12-20 · 视觉/路线批次）

- `test-desktop-appearance`、`test-desktop-ui-state`（18）、`test-renderer-grid-snap`（7）、`test-qqbridge-model`（114 断言）、`test-qqbridge-ui-render`、`test-desktop-qqbridge-shell`、`test-snowluma-manager`（18）、`test-snowluma-host-control`、`test-snowluma-host-unify`、`test-snowluma-embed`（9/9）、`test-qq-native-skeleton`（17/17）、`test-qq-engine`（70）、`test-qq-engine-bot`（5）、`test-qq-runtime`（290）通过；新增套件已登记到 `scripts/test-audit.mjs`，`node scripts/test-audit.mjs` → **112/112 scripts passed**（exit 0）。

### 新增（2026-12-20 · LLBot Phase 1 + QQ 能力账本）

- **LLBot（LuckyLilliaBot）外部 OneBot 11 后端**：`src/qq-runtime/llbot.js` 新增 `discoverLLBot`/`testLLBotConnection`/`publicLLBotView`/`redactSecrets`；`engine.js` 支持 `qq.backend='llbot'`（别名 `lucky-lillia`），复用 `ExternalOneBotBackend`（HTTP 动作 + WS 事件）；显式能力白名单 37 项、显式禁用 8 项（QZone×6 + `add_custom_face`/`modify_custom_face`，即使 `allowUnknown` 也拒），未证动作保持 unknown；不自动发现即越权、不启动/下载/打包 LLBot。`config.example.json` 增加 `qq.llbot` 默认块并修正 `external-onebot` 示例拼写。
- **QQ 传输后端插件 API**：`plugins/SurfCore-X/lib/qq-backend-api.js` + `lib/index.js` 挂载 `GET/POST /dsh-surfcore/api/qq-backend`、`POST /dsh-surfcore/api/qq-backend/test`；统一 `{ok,data}` / `{ok:false,code,error,hint}`、回环 + 同源 + 方法 + JSON 校验、token 只回 `tokenConfigured`、草稿测试不落盘、保存只写 `qq.backend`/`qq.llbot` 不启停桥接/LLBot。
- **QQ 桥接页后端切换 + LLBot 向导**：`desktop/renderer/qq-bridge/backend-model.js`、`backend.jsx` 与 `qq-bridge.jsx`/`model.js`/`widgets.jsx` 重构：顶部后端徽标与不一致提示、LLBot 连接向导（发现结果 / 6 字段 / 测试连接 / 保存并设为 LLBot / 错误码 + 重试）、llbot/external-onebot 时隐藏 SnowLuma 8 子页签并显示横幅，legacy 保持原 UI。
- **Phase 0：能力账本与 SDK 解耦**：新增 `src/qq-runtime/capabilities.js`（CORE 27 / COMMON 13 / SNOWLUMA 12）、`src/runtime/snowluma-compat.js`、`scripts/fixtures/onebot-server.mjs`；`adapter/core/external-onebot/mock/index` 三态门控（supported/unknown/unsupported），`engine-bot.js` 透传 `timeoutMs/allowUnknown/probe/__probe`；主运行时对 legacy SnowLuma SDK 改为按需动态加载，不在模块导入阶段依赖 `@snowluma/sdk`。

### 修复（2026-12-20）

- **能力拒绝可见、不再被当成通道故障**：`src/runtime/main.js` 的 `classifySendFailure`/`applySendFailureLedger` 把能力拒绝只记入 `lastCapabilityError*`，不累计 `sendFailureStreak`、不暂停唤醒；发送包装（`sendMessagesV2`）与 console `/api/send/*` 等失败响应保留 `code/error/hint`；健康快照与 `/qq-backend` runtime 暴露 `lastCapabilityError*`，界面可看到下一步。
- `core.js` 的能力拒绝 hint 改为面向用户的说明（不再教用户传内部开关 `allowUnknown`）。

### 测试（2026-12-20）

- `test-llbot-backend` 53 通过、`test-qq-capabilities` 191 通过、`test-qq-runtime` 290 通过、`test-qq-engine` 70 通过、`test-qq-engine-bot` 5 通过、`test-qq-sdk-decouple` 通过。
- `test-qqbridge-llbot-ui` 317 断言、`test-qqbridge-model` 114 断言、`test-qqbridge-ui-render`、`test-desktop-qqbridge-shell` 通过；`test-audit.mjs` → 98/98 scripts passed（exit 0）。
- 离线夹具（127.0.0.1:0 假 OneBot HTTP/WS）验证发现/保存/测试连接/能力门控/错误映射；未触真实 LLBot / SnowLuma / QQ，未做真实 Electron 点击。默认后端仍 `legacy-snowluma`；SnowLuma 仍为可选兼容后端，不打包、不自动安装。

## [3.0.0] - 2026-12-19

### 新增

- **桌面三页签与 QQ 桥接页**：顶栏改为「主页面 / QQ 桥接 / 设置」；设置页顶部的快捷开关（Pills）搬到主页面；新增 `desktop/renderer/qq-bridge.jsx` 与 `desktop/renderer/qq-bridge/*`（总览、账号配置、进程注入、日志、调试、系统设置、更新与备份、官方 WebUI 八个子页签），通过 `plugins/SurfCore-X/lib/snowluma-api.js` 代理 SnowLuma 公开 HTTP API（`/dsh-surfcore/api/snowluma/*`，管理员 token 仅存宿主内存）；桌面宿主统一 SnowLuma 生命周期（`/dsh-surfcore/api/desktop/snowluma/{status,start,stop,restart}`，单飞、只停 owned 进程）与原 `/services`、`/bridge` 启停入口；Electron 以 `WebContentsView` 内嵌官方 WebUI（`desktop/embed-snowluma.cjs`、`desktop/preload.cjs`），严格源白名单并禁止导航逃逸。
- **桌面布局跨启动继承**：主页面卡片的位置/大小/隐藏/自定义分区同时写 `GET/POST /dsh-surfcore/api/desktop/ui-state`（`state/desktop-ui-state.json`）与 `localStorage`，避开随机端口导致 origin 变化丢失布局；80px 网格吸附在拖动/缩放结束时生效。
- **独立 Electron 桌面应用（`desktop/`）**：Electron 主进程单实例启动进程内宿主（`desktop/host/server.mjs`，最小 DSH 风格 `ctx`）并开窗口；页面复用原插件客户端组件 `QQBIliWhaleSection`，无需先装 DSH 插件即可打开控制台。首次运行自动复制 `config.example.json` → `config.json` 并创建 `state/`、`roles/`。
- **顶栏胶囊开关按模块显隐**：SnowLuma、QQ 桥接常显；QQ 语音仅在 `voice` 模块启用时显示；MC 操控仅在 `minecraft` 模块启用时显示。状态每 5 秒刷新，切换失败在页面显示错误与下一步提示。
- **模块 app 元数据与只读接口**：模块 manifest 可声明 `app: { title, icon, order, ui, visible, toggleLabel }`（内置 voice / bili / minecraft / memory / qq-extra 已补）；新增 `GET /dsh-surfcore/api/app/modules`（`plugins/SurfCore-X/lib/modules/registry.js` 的 `appModules()`），只返回应用页面需要的字段。`appModules()` 实时生成、无落盘缓存（待未来需要时再加）。
- **便携整包打包脚本（`scripts/build-portable.mjs`）**：白名单拷贝生成 `dist/portable/SurfCore-X-<version>-win-x64/` 与同名 zip：Electron 运行时改名 `SurfCore-X.exe`、应用负载在 `resources/app/`、随包 `runtime/node/node.exe`、`config.example.json`、空 `roles/` 与 `state/`；不含用户 `config.json`、状态、记忆、角色、人格、日志与桥接会话。

### 变更

- **SnowLuma 改为可选后端**：桌面端默认仍自动发现并拉起本机已安装的 SnowLuma（`snowluma.autoStart:false` 或 `SURFCORE_SKIP_AUTOSTART=1` 可关闭；只停本应用拥有的进程），第三方专有运行时继续不随包分发（EULA §5.4）。完全不依赖 SnowLuma 的 QQ 协议后端尚未实现。
- **服务启停入口收敛到桌面顶栏**：移除 DSH 会话标题栏的桥接胶囊注册（`lib/client/parts/90-shell.js`），设置页概览文案同步改为指向「语音」页与桌面顶栏；原 DSH 插件模式下的数据根默认值不变（仍是 `~/.dsh/surfcore`）。

### 修复

- **便携包补齐桌面主进程依赖**：`scripts/build-portable.mjs` 现在把 `desktop/preload.cjs` 与 `desktop/embed-snowluma.cjs` 一并拷入 `resources/app/` 并在打包时校验存在性，避免 Electron 启动报 `ERR_MODULE_NOT_FOUND`。
- **去除本机路径硬编码**：`src/mcp-social.js` 的仓库根与数据根改为优先读 `SURFCORE_ROOT` / `SURFCORE_DATA_DIR`（其次 `DSH_HOME`、`~/.dsh/surfcore`），B 站 CLI 目录大小写修正为 `SurfCore-X`；`plugins/SurfCore-X/qq-tool-restrict.mjs` 的 `SURFCORE_ROOT` 改为环境变量 / `DSH_HOME` 动态解析，工具守卫快照改读 `SURFCORE_ROOT/modules/tools.json`，`restrict-apply.log` / `restrict-deny.log` 落 `SURFCORE_ROOT/state/`，不再落用户目录。
- **数据根支持独立桌面版**：`plugins/SurfCore-X/lib/paths.js`、`src/character-persona.js`、`src/runtime/helpers.js` 的状态/角色/额度目录优先读 `SURFCORE_DATA_DIR`；`QQBOT_ROOT` 显式给了 `SURFCORE_ROOT` 就直接采用，不再做路径探针。

### 测试

- `npm run test:audit` 94/94、`npm run test:regressions`、`npm run test:contract` 27/27、`test-modules` 22 项、`test-modules-route` 9/9、`test-apply-wiring`、`npm run test:version`（v3.0.0）全部通过；运行副本 `D:\才不是大肥鱼\surfcore` 同步 34 个文件（备份 `_backups\sync-20261219-1625`）后复跑 `test-modules` 22 项 / `test-apply-wiring` / `test-client-parts` 通过。
- `npm run privacy-scan` **失败**：基线既有 89 处 + desktop 误报（`sha512` integrity、打包标识符、示例 SnowLuma 安装路径、第三方 LICENSE）；不是本次新增的真实泄密，发布前仍需复核/豁免。
- 便携包 `dist/SurfCore-X-3.0.0-win-x64.zip`（193.1 MB、5660 条目，`tar.exe` 打包，入口 `SurfCore-X.exe`）已构建并解压冒烟：`resources/app/host/server.mjs` 的 `startHost()` 起服务后，`GET /dsh-surfcore/api/app/modules` 返回 200 `{"ok":true,"apiVersion":1,"pluginVersion":"3.0.0","modules":[...]}`；核对包内不含用户 `config.json` / `state` 数据 / `memory` / 角色卡 / SnowLuma / `sessions`，只留空 `roles/`、`state/` 与 `config.example.json`。

> 调查记录：[独立桌面应用（3.0.0）](docs/cases/2026-12-19-desktop-300.md)

## [Unreleased]

### 新增

- **QQ 拓展提示词由模块动态注入**：`qq-extra` 模块把「动态自我判断 / 群管理原则 / 当前额度 / 待审入群申请」生成到 `~/.dsh/surfcore/qq-extra-prompt-qq.md`，桥接每次唤醒用 `qqExtraPromptBlock()` 注入（不再写死在 qq-chat-v2 预设里）；模块停用时文件被清掉。
- **入群申请自动巡检**：检测到机器人在群内是管理员/群主后，按 `joinReviewIntervalMinutes`（默认 10 分钟，最小 1 分钟）自动查询待审入群申请；发现新申请会写进提示词并静默提醒主人私聊会话通过 `qq_join_requests` / `qq_handle_join_request` 处理。开关 `reviewJoinRequests`（默认开）。
- **QQ 拓展新接口**：`GET /api/qq-extra/join-review`、`POST /api/qq-extra/review-now`、`GET /api/qq-extra/prompt`。

### 改变

- **沉睡前观察默认从 5 分钟（300000ms）降到 12 秒（12000ms）**：`socialV2.wake.preSleepWaitMs` 默认值、预设提示词、MCP 工具描述、控制台文案、设置页字段提示同步；旧配置里显式写的 300000 需自行改（dev/D 的 config.json 已改）。

### 移除

- **彻底删除 QQ 黑话学习功能**：删除 `src/slang-learner.js`、桥接学习者会话/提取/研究/注入逻辑（保留与判官共用的事件收集器与 `withTimeContext` 时间注入）、MCP 工具 `qq_slang_query`/`qq_slang_submit`、设置页 `slang.*` 字段、控制台「黑话词库」页与全部 `/api/slang*` 接口、预置提示词「黑话学习」段、`config.json` 的 `slang` 块与 `socialV2.tools.slangQuery/slangSubmit`、`test-slang-learn.mjs` 与相关契约测试断言。

### 测试

- `test-qq-extra.mjs` 新增提示词注入断言（动态自我判断 / 管理群 / 待审申请 / 停用清理）；8 通过 / 0 失败。
- `test-modules.mjs` 22 项、`test-modules-route.mjs` 9 项、`test-qq-preset-contract.mjs` 8 项、`test-preset-prompt.mjs` 12 项、`test-agent-preset-patches.mjs` 全过；`test-reply-wait.mjs` 10 项、`test-closure-wiring.mjs`、`test-wake-gate.mjs` 26 项全过。

## [2.3.0] - 2026-12-13

### 改变

- **顶部标签收窄到核心项**：设置页顶部不再为每个模块加一个标签；只保留概览 / 角色 / 目的 / QQ / 陪伴 / 唤醒 / 模块配置 / 能力总览 / Token 额度 / 全部参数 / 诊断，模块再多也不挤爆顶部。
- **模块自有界面收进「模块配置」页**：语音、B站、观看历史、记忆、Minecraft 的界面改为模块配置页内的选择器入口（标「运行页」）；裸模块名进该模块的 schema 配置表单（内嵌模式，不再跳页）。
- **副标题改成产品简介**：「插件设置」→「基于SurfCore开发的模块化QQ养鱼插件」。

### 测试

- `test-client-parts.mjs` 增加 `HIDDEN_TABS` 白名单（模块自有页允许没有顶部条目），22 片全部通过。
- `test-client-contract.mjs` 的「观看历史」入口断言改为「模块配置页里有入口」，契约通过。
- `test-modules.mjs` 22 项全部通过。


## [2.2.1] - 2026-12-13

### 改变

- **设置页改整页布局**：去掉 `.qbw-app` 的卡片边框与限宽，插件设置直接铺满内容区；标题区左侧是名称 + 副标题 + 三个状态点，右侧是保存状态小字与 `保存 / 保存并重启 QQ 桥接 / 撤销改动 / 重新读取` 四个按钮。
- **导航改成横向 tab**：`SettingsNavigation` 从左侧竖排改成横向 tablist（`role=tablist` / `aria-selected`），概览排第一，其余按 `SETTINGS_GROUPS` 摊平。
- **标题与 tab 合成一条吸顶栏**：`.qbw-topbar` 用 `position:sticky` + `backdrop-filter:blur` 一起吸顶，下沿只有 1px 细线，滚动时标题不会和导航「解体」。
- **新增「模块配置」页**：所有模块的配置集中到一个页面，左侧选模块、右侧只渲染该模块的 schema 表单；「模块」页只保留开关、状态、路由与工具。内置模块删掉桌宠（`pet`），模块间不再挤在一页。
- **删掉页脚**：`SettingsFooter` 与 `.qbw-foot` 移除，保存状态与 toast 文案并入标题区，内容区底部留白从 76px 收到 28px。

### 修复

- **吸顶栏整块黑底**：之前给 `.qbw-topbar` 配了主题实心背景（深色下近似纯黑），改透明 + 模糊，只保留 1px 分隔线。
- **`Cannot access 'save' before initialization`**：`headerActions` 曾在 `save` / `reset` 定义之前构造，触发 TDZ；已挪到三者定义之后（`client.js` 6661 → 6694 → 6699 → 6729）。
- **改布局时误删 `settingsIssue` / `SettingsFeedback`** 导致 `settingsIssue is not defined`，已补回并删净旧 `SettingsFooter`。

### 测试

- `test-client-contract.mjs` 跟随新语义：断言 `.qbw-topbar` 吸顶、`.qbw-head-actions` 存在、`.qbw-head-state` 存在、禁止再渲染 `h(SettingsFooter`、`.qbw-app` 不再有圆角。
- 门禁：manifest 22 段 / 6886 行、`node --check lib/client.js` OK、`test-client-parts` ✓、`test-client-contract` ✓。


（暂无）

## [2.2.0] - 2026-12-13

### 修复

- **共享会话里大群普通消息误唤醒**（合并自 6.2astra 的 `919c0d3`）：入站先按 QQ 会话 key 应用群分层，但 `social.gate.scope=all` 会把没有唤醒原因的群消息重标成 `anyMessage`，
  判定器因此收到本应只进未读的消息；首次接入和启动积压也各有旁路入口。现在：
  - 普通消息进判定器前按**消息来源的群**检查策略，唤醒调度与实际投递前再复核；
  - 大群（`tier: large`）与人数未知群（`memberCountUnknown`，按大群保守处理）只保留直接点名、显式指定发言者、管理员唤醒；
  - `passiveOnly` 收紧到直接触发；确需冷场主动机会时用 `groupPolicy.allowLargeGroups` 显式放开；
  - 被挡下的普通消息仍保留未读，下次允许的唤醒里能补看；共享会话的 sessionId 映射不变，无需迁移。
- **测试**：`scripts/test-group-policy.mjs` 扩 59 行（大群 / 未知群保留未读、启动积压跳过、排队期间限制更新、真实 @ 走共同 sessionId）；
  `scripts/test-v2-initial-prompt.mjs` 补首次唤醒初始提示词断言。审计 94/94、桥接回归 16/16、共享会话专项通过。
- **文档**：新增 `docs/cases/2026-12-13-shared-group-wake.md`（七步完整逻辑 + 发布交接）；`docs/PITFALLS.md` 记录「群策略跳过是预期行为」的诊断口径。

## [2.1.0] - 2026-12-12

### 新增

- **「QQ 拓展」模块**（`modules/builtin/qq-extra`）：把 QQ 里「除收发消息以外」的功能从主插件分出去——
  动态（`qzone_list/detail/post/comment/like/delete`）、群管理（禁言/解禁/踢人/改群名片/入群申请/退群）、
  资料与好友（资料页/签名/名片点赞/好友申请/删好友），共 26 个工具归属到该模块。
  停用模块后这些工具被 `qq-tool-restrict` 直接拒绝；发/删动态、踢人、禁言、退群等标 `ownerOnly`。
- **提示词**：QQ 二代预设新增【QQ 拓展：动态与群管理】——明确允许它在没有用户提示时自己发动态
  （默认每天 1 条、间隔 8 小时，超了就别发），并要求群管理动作必须主人明确说了对象和动作才执行。
- **测试**：`plugins/surfcore/scripts/test-qq-extra.mjs`（7 项），已加入 contract 层清单。

### 变更

- **设置页壳层重排（并入 6.2astra 的重构）**：横向标签栏换成分组侧栏（角色与互动 / 平台接入 / 运行管理 / 工具与维护），
  窄宽度（容器 ≤640px）自动切成下拉选择；新增 `89-settings-layout.js` 承载导航、状态头、结构化错误卡和底栏，
  `90-shell.js` 用 `goTab` 统一切页并把焦点移到页面标题；字段补齐 `label/id` 与 `aria-describedby`，
  `Section` 改成 `aria-expanded/aria-controls` 的可控折叠。分片数 21 → 22，`client.js` 6836 行。
- **底栏与网格的三轮事故收尾**：`.qbw-main` 固定为「侧栏 + 内容」两列，`.qbw-body` `flex:1;min-width:0;overflow:auto`
  自己滚，底栏走正常流；`.qbw-grid` / `.qbw-cols` 加 `align-items:start`，「启动」卡 `gridColumn:1/-1` 独占整行。
- **护栏**：`split-client-parts.mjs` 检测到手工维护的 `89-settings-layout.js` 直接拒绝执行（退出码 2），
  避免自动切分把语义分片冲掉。
- **底栏被裁掉一半（真机复现）**：`.qbw-main` 自己带 `max-height:min(64vh,720px)`，但整张卡没有高度上限，
  两者相加超过宿主弹窗，底栏被裁。现在高度上限只在 `.qbw-app`（`display:flex;flex-direction:column;max-height:min(70vh,760px)`），
  `.qbw-main{flex:1 1 auto;min-height:0;overflow:hidden}`、`.qbw-body{min-height:0}` 自滚、`.qbw-foot{flex:0 0 auto}`，
  并在 `test-client-contract.mjs` 加 6 条断言钉住这套约束。

### 修复

- 桥接「处理群消息出错」的日志改为记录堆栈，便于定位 `Cannot read properties of undefined` 这类注入缺失。
- **大群仍主动开口（2026-12-12 实测）**：根因是 `bot.getGroupInfo` 取不到成员数时被缓存成 `memberCount: 0`，
  而 `groupTier` 把 0 当成「小群」，于是大群照样排上主动冒泡。现在：
  - `groupTier` 对「成员数未知」单独返回 `tier: 'unknown', large: true`（保守按大群处理，`source: 'memberCountUnknown'`）；
  - `allowsProactiveBubble` 因此默认拒绝；确实是小群的，用 `groupPolicy.overrides["group:<群号>"]="small"` 显式放开；
  - `scheduleProactiveCheckV2` 跳过时落日志：`[reserved2] 主动机会跳过 <key>：<tier>/<source>（成员 …）`，
    不再静默。
- 检查更新文案：分支版改为「本分支版本 ↔ 上游基线（仅参考，不比较）」，不再出现「本地 v2.0.0 领先发布 v0.8.11」。
  上游版本单独取一次只做展示（`lib/updates.js` 的 `baselineVersion`），`ahead` 只在非分支版生效。
- 设置页底栏遮住最后一屏：`.qbw-body` 加 `padding-bottom:64px` + `scroll-padding-bottom`，`.qbw-foot` 提 `z-index` 并加背景模糊。
- 新增门禁测试：`scripts/test-group-policy.mjs`（未知成员数分支）、`plugins/surfcore/scripts/test-proactive-group-gate.mjs`（22 项）、
  `plugins/surfcore/scripts/test-update-fork-labels.mjs`（8 项）、`plugins/SurfCore-X/scripts/test-update-version-fallback.mjs`（3 项）。

## [2.0.2] - 2026-12-12

### 修复

- **大群里不再主动开口**。根因：`scheduleProactiveCheckV2` 只挡 `passiveOnly`、全局空闲、冷却，
  **没看群规模**；同时唤醒侧 `keyword` / `probability` 两条分支也没有 `large` 判断，
  大群照样能被它们叫醒。现在：
  - 新增 `allowsProactiveBubble()`（`src/group-policy.js`）作为唯一判据：私聊永远允许，
    群只允许小群（`>= largeThreshold` 或近 10 分钟 `>= activeMessageThreshold` 条的群一律不冒泡），
    想放开大群要显式打开 `socialV2.proactive.allowLargeGroups`；
  - 排程时与定时器回调里各查一次（等定时器的几小时里群可能变大/回源人数）；
  - 成员数未知时先 `ensureGroupMeta()` 回源并跳过本轮——宁可不冒泡，也不在大群误开口；
  - `evaluateWakeTriggerV2` 的关键词、概率分支补上 `!large`，与 `shouldSkipTriggerForTier` 对齐。
  - 设置页新增「大群也主动搭话」开关（默认关）。
- **设置页底栏遮住最后一行**：`.qbw-body` 加 `padding-bottom:64px` 与 `scroll-padding-bottom`，
  底栏加 `z-index:3` + 背景模糊，最后一排按钮不再被「保存 / 撤销改动」压住。
- 根 `package.json` 版本对齐插件（2.0.0 → 2.0.2）。

### 测试

- 新增 `plugins/surfcore/scripts/test-proactive-group-gate.mjs`（21 项，contract 层）：
  私聊/小群放行、大群与高活跃群拦截、`allowLargeGroups` 与 `overrides` 语义、
  排程器与定时器接线、关键词/概率分支的 `!large`、配置与面板字段一致性。

## [1.1.0] - 2026-12-06

**把上游 v0.8.9 搁置的冲突项全部移植进来。** 分 10 批做，每批都跑测试后同步、写 case。

### 新增

- 群分层（B1）：大群只认点名 / @ / 引用 / 拍一拍 / 管理员，关键词与提问不再打扰；设置页「唤醒 → 群分层」可手动覆盖每个群、可设人数与活跃阈值、可关短指令；
- `ignoreSpamCommands`：群里非主人的 `#短指令` 不进未读、不唤醒（`#B站#` 这类照常）；
- outbox 离线补发（B3）：SnowLuma 掉线期间发的消息落盘，账号上线边沿补发，不丢消息；
- 唤醒过滤与合并窗口（B2）：灌水消息不触发、同场景多事件合成一次唤醒；
- 模型跟随（B4）：可跟随 DSH 默认模型；模型 404 / 不支持推理强度时自动从真实目录挑 fallback 并去强度重试；
- 会话映射审计 / 上下文快照 / 收尾计划（B5）：重复会话自动修、`/api/socialV2/snapshot`、`qq_get_context_snapshot`、收尾走 Action Planner；
- 会话滚动（B5，默认关）：上下文到阈值换新会话，两段式避免 token 失效，带交接块；
- dsh-health（B7）：只做检测——profile 缺 MCP 记 L2 告警，preset 不一致只记事件；`/api/dsh/repair` 手动修复；
- 账单导出（B9）：`/api/billing`，设置页「Token 额度」顶部 7 天摘要，落 `state/billing-days.json` 保留 60 天；
- 向量记忆（B8，默认关）：memory 模块第二引擎 `keyword | vector`，模型未就绪时如实回落。

### 修复

- 工具面 `balanced` 默认把 `qq_get_unread_messages` / `qq_get_recent_messages` 藏起来，导致 AI 读不到未读、报 `unknown tool`——读消息的两个工具不再隐藏；
- 「群分层」面板写了却没挂进设置页（组件存在但无处渲染）；
- 诊断页按「上游上游」逻辑判断版本，改为本分支自检：显示分支/基线/版本线/模块运行数/工具面。

### 变更

- 诊断页新增「本分支」卡片，明确「1.x 独立版本线，不跟随上游自动更新」。

## [1.0.0] - 2026-12-06

**SurfCore-X 的第一个版本。** 从上游 `0.7.23` 分叉，版本线改用 `1.0.0` 起独立编号，不再沿用上游 `0.7.x`。

### 新增

- 模块系统：语音 / B站 / 陪伴 / 记忆搬进 `plugins/surfcore/modules/builtin/`，可整块启用、停用、改配置、重载；
- 模块自带 MCP 工具：`ctx.registerTool()` → `src/mcp-modules.js` 动态暴露，工具表热刷新；
- 设置页「模块」标签：分组配置表单、从目录安装 / 重新扫描 / 卸载、熔断状态与日志；
- `docs/guides/MODULES.md`：写模块的完整契约（manifest / ctx / 事件）。

### 变更

- 内核 `lib/index.js` 4165 → 3350 行：`handleVoice` / `handleBili` / `handlePet` / `handleMc` 全部搬进模块；
- 老 `extensions/` 扩展标为「仅兼容」，示例迁到 `modules/examples/`；
- 界面展示名统一为 SurfCore-X（内部包名与插件 id 仍是 `surfcore`）。

### 修复

- 工具白名单文案会误导模型（拼错服务器名→「不在 preset 白名单」→无限重试），改为拼写建议；
- `config.json` 默认值覆盖界面开关（#98）；
- 模块路由超时与连续崩溃自动停用（#97）。

### 合规

- 移除上游自带的 24 张设置页截图（含第三方真实账号）；
- `plugins/surfcore/tools/docs/*.md` 补 CC BY-NC 4.0 署名，并在 NOTICE 声明不适用 MIT。

## [0.7.23] - 2026-10-31

### 新增（Phase 0A：上下文/成本遥测，只测量）

- 新增 `src/context-telemetry.js`：旁路记录唤醒、模型调用 usage、工具结果字符数/耗时、
  turn 起止；只记长度/数量/错误码，不记消息正文或工具参数；
- 插件通过 `ctx.on('session/event')` 采集所有会话；bridge 在真正投递 wake 时记录
  prompt 总字符与分段字符；
- 新增 `scripts/context-telemetry-report.mjs`：按唤醒原因/工具聚合基线，并标出
  observed / estimated / 覆盖缺口；
- 不改 prompt、工具可见性、会话策略、turn-guard 阈值；写入失败不影响主链路。

### 新增（人格卡分层）

- `persona.md` 保留为人格核心；新增可选 `persona.daily.md` 和
  `persona.scenes/{qq-group,qq-private,bili,pet}.md`；
- 组合顺序：核心→场景→日常；QQ 群聊/私聊按会话自动选场景，B站/桌宠各用各的；
- 超总预算先裁日常、再裁场景，核心优先保留；
- 角色页「人格卡」改为三层手动编辑，顶部醒目说明本次改动；模型不会自动改写；
- `/persona` 支持逐层读写与按层备份恢复；快照/回档带三层；
- 旧角色没有日常/场景文件时行为与旧版一致。


## [Unreleased]

### 修复（明明连着 SnowLuma 仍弹「发送通道断开」，且每次打开设置页都弹）

- `close` 加 **15 秒观察窗口**：瞬时断开（1006 抖动/启动）在窗口内重连成功就不记 L2；
- 恢复（`open`）时 `gateEvents.ackByDedupe('snowluma:send-channel-down')` **自动确认旧告警**，
  不再每次打开设置页都弹同一个 L2；
- 文案从“自动唤醒已暂停”改为“通道恢复前会自动跳过主动唤醒”（暂停由连续发送失败触发）；
- 设置页加载提醒时，若当前 SnowLuma 已连接，过滤并自动确认旧的 `send-channel-down`；
  概览未就绪时先不弹，避免误弹一次。

## [0.7.22] - 2026-10-31

### 修复（主人被叫成对象的称呼：称呼没有按人归属）

- 新增 `src/callname.js`：按当前对话的 QQ 号从对齐表取称呼，私聊提示注入
  「当前对话对象希望被叫「X」；不要套到别人身上」；群聊仍走身份对齐块；
- 记忆卡：非主人的记录渲染成 `说话人（私聊/群聊）：内容`，并补规则
  「名字/称呼只属于说这句话的人，当前对话对象看发送者 QQ 号」。

### 修复（主人私信被忽略 / 重启后积压不唤醒 / 白名单被覆盖）

- **白名单收敛**：新增 `src/allowlist.js`（去机器人自己、确保主人在私聊白名单、去重、丢弃非法值）；
  桥接启动/登录/DSH 就绪时自愈并落盘 + 发 L1 事件；`/api/whitelist`、`install-apply`、
  一键安装、设置页保存全部共用这套归一化，**不再用 `[owner]` 整体替换**；
- **启动补唤醒**：reserved2 + DSH 就绪后 12 秒，挑允许范围内有 `unread` 且无待发定时器的会话补唤醒
  （新 reason `backlog`，最多 5 个、按未读降序），桥接重启不再丢积压消息；
- **token-guard**：day 拦截带 `retryAfterMs`（到本地零点），重试定时器可启动；direct（@/名字/提问/拍一拍）
  默认豁免每日自动唤醒次数（`directBypassDay`）；桥接对 day 的重试间隔放宽到 10 分钟；
- **日志节流**：未授权会话、token-guard 跳过日志 10 分钟只记一次，减少刷屏。


## [0.7.21] - 2026-10-31

### 新增（一键启动 SurfCore + 一键停止）

- 概览启动按钮改为「一键启动 SurfCore」：多选 QQ（含 SnowLuma）/ B站 / 桌宠 / 语音；
- 语音加本地/云端单选（voice-local / voice-cloud），未安装的选项标“未安装”；
- 新增「一键停止（全部）」：语音→QQ→B站→桌宠；QQ 停止不关闭 SnowLuma 本体；
- 每项独立返回 ok/code/error/hint，界面逐项显示成功/失败/建议；`overview.launch` 统一状态，
  QQ/B站/桌宠/语音页读同一后端；
- 空选择、平台开关关闭、桥接未运行、语音包未安装等都有结构化错误与下一步。


## [0.7.20] - 2026-10-31

### 修复（SnowLuma 断线时主动唤醒空烧 token）

- `sendWakePromptV2` 最前面加 QQ 发送通道闸门：SnowLuma WS 未连接/最近发送失败 →
  **不创建 DSH 会话、不投 prompt、不跑模型**，日志只写一次/10 分钟；
- `sendToQQ` / `onebotSend` 记录成功/失败；连续 3 次失败 → 该会话自动唤醒暂停 30 分钟，
  `scheduleProactiveCheckV2` 不再排下一次；
- SnowLuma `close` 发 L2 `send-channel-down`，`open` 发 L1 恢复；首次发送失败 L1；
- UI SnowLuma 安装卡显示断线原因和下一步；事件中心弹窗给“启动/重启 SnowLuma，
  确认 3000/3001”的建议；
- 未做首次 HTTP 失败预知、`wasted` 精确金额、端口/进程体检。

### 修复（语音包被误放进 zip 自动更新）

- 语音包（本地/云端）从 `updates.components()` 移除：它是离线运行时/模型/vendor 包，
  不是代码 zip；通用 `updateFromZip` 的 `surfcore-*` + `package.json` + 安装清单规则必然失败；
- 语音页新增说明：语音包不参与「检查更新」，需要新版本时用「重新导入离线包」，
  导入保留 config.toml / .venv / models / vendor；
- 未做语音包自动版本检查/通知；以后另做独立手动更新通道。


## [0.7.19] - 2026-10-30

### 新增（插件冲突体检）

- 设置 → 概览「检查更新」旁新增「插件体检」：只读扫描 profile 的 bundles / `cordis.patch.yml` /
  已安装包 / 已知第三方插件 / SurfCore QQ 工具策略；
- 优先发现：第三方工具被 QQ guard 拒绝（例如本地执行类工具；`billion-context` 的 5 个上下文工具本版已放行）、
  第三方接管压缩但 `compaction-basic auto=false`、插件未声明工具清单（`unknown`）；
- 报告带等级、证据、影响、建议、覆盖范围与未检查项，可复制 JSON；
- 不启动/停止服务、不改白名单、不禁用插件；未知插件明确标 `unknown`，不冒充“兼容”。

### 新增（闸门事件中心 + 单轮 L3 止血）

- `src/gate-events.js`：L0–L3 统一分级、去重 ack、脱敏、2MB 轮转；
- `src/turn-guard.js` + bridge `guardTurnEvent`：单轮工具步数 40、同一 tool+error 3 次、
  回合内每日额度耗尽 → **cancel-only** 停止 + 直接 QQ 通知，不再等模型自己放弃；
- 设置 → 概览新增「安全提醒」卡片；L2/L3 弹窗，确认后不重复弹；
- 插件 `/gate-events` 读写；兼容性体检的 blocker/high 自动进事件中心；
- **未做**单轮费用上限（价格表未覆盖全部模型）、pre-call 阻断、L0/L1 全量生产者接入。

### 变更（QQ 工具白名单）

- 放行 `billion-context` 注入的 5 个上下文工具：`compress` / `decompress` / `search_context` /
  `acp_status` / `acp_cache`。不放行时模型会反复重试被拒工具（实测单回合 197 次），
  而 QQ 会话失去上下文压缩更容易爆上下文；这 5 个只操作上下文，不含本地执行/网络写操作。


## 计划

- 把 SurfCore 打成 npm 包 + DSH bundle，支持 `dsh plugin add` 一条命令安装
- 语音包的"离线音频转音频"（RVC）接口
- 更新面板显示远端版本号（目前只有提交数/版本清单）
- 插件冲突体检 P1：端口/进程归属、运行时工具拒绝/重复回复、回合熔断


## [0.7.18] - 2026-10-30

### 新增（B站 扫码登录可见/可核查；管理员 UID 支持长号）

- **扫码成功**：弹窗内显示「✅ 登录成功 + 昵称（mid） + 保存时间」，点「完成」才关闭；
- **登录核查**：B站 页新增「B站 登录账号」卡片（主人/小肥鱼各自昵称、mid、保存时间），
  「核查登录」读凭据文件后再问一次 B站 nav 并核对 mid，返回
  `bili.no-credentials / cookie-expired / mid-mismatch / verify-network` + 建议；
- **UID/昵称核查**：管理员卡片新增「核查 UID 与昵称」——查 B站 公开名片比对真实昵称，
  不一致给「用 B站 昵称填上」；
- **长 UID**：`ADMIN_MID_RE` 放宽到 **4~20 位**；非法值保存时返回 `admin.mid-invalid` + 建议
  （以前是静默清空，用户以为“填不进去”）；
- **失败提示**：扫码启动失败带 `bili.qr-start-failed` + 建议；过期/失败文案补“下一步”。

> 调查记录：[B站 登录核查与长 UID](docs/cases/2026-10-30-bili-login-uid-verify.md)


## [0.7.17] - 2026-10-30

### 修复（github.com 不通时：查不到新版本、下载必失败、反复弹窗）

- **版本发现补 api tags**：提交模式下取不到版本时，先查 `api.github.com/tags`（不依赖 `github.com`），
  再退 `releases/latest` 的 302 —— 不再把提交号当版本号显示；
- **下载改 codeload 直连**：`codeload.github.com/.../zip/refs/tags/vX.Y.Z`，失败依次回退 github 归档、
  gh-proxy、ghproxy；`diagnostics.tried` 记录试过的地址；
- **非版本目标阻止自动更新**：目标不是 `x.y.z` 时返回 `blocked(version-unknown)`，
  不再下载 main 快照（那种包装上去“版本号永远不变”）；
- **失败后退避 30 分钟**：下载/网络类失败不再让同一条更新提示每次检查都弹；手动检查仍能看到结果；
- 组件显式配置了 `archiveUrl` 时只试它，不额外加镜像。

> 调查记录：[提交号当版本号 + 下载单点](docs/cases/2026-10-30-update-commit-vs-version.md)


## [0.7.16] - 2026-10-30

### 新增（更新后必须重启 DSH 的提示）

- **检查到更新**：toast 与更新弹窗都写明「安装后需要重启 DSH」；
- **专门的提示弹窗**：发现更新时说明「这里只是发现新版本，下载后要完全退出 DSH 再打开」，
  并给出三步操作（完全退出 / 重开 / 回来确认版本），附「为什么必须重启」；
- **下载完成（已暂存）**：弹窗改为「更新已下载：重启 DSH 后生效」，明确“尚未更新”；
- **更新卡片常驻一行**：「下载完成 ≠ 已更新；只刷新页面不会生效」。

> 测试：契约测试钉住提示文案与触发点；audit 86/86；插件测试全绿。


## [0.7.15] - 2026-10-30

### 修复（云端语音“不行”到底卡在哪：换路兜底 + 失败分类 + 自检）

- **换路兜底**：合成失败时按类型决定是否换到另一条 endpoint 重试（cloud ⇄ local）；
  限流 / 音色映射错不换路；换路成功标 `degraded` 并在日志记录。
- **失败分类**：新增 `src/voice-diagnostics.js`——
  `voice.rate-limited` / `config-mapping` / `service-down` / `upstream-auth` /
  `upstream-network` / `engine-failed` / `unknown`，每类带可执行 hint。
- **失败留痕**：`state/voice-errors.log`（JSONL：route/code/stage/message/fallback）；
  语音接口 `ok:false` 带 `code` + `hint`；限流错误带 `voice.rate-limited`，不再被当成“TTS 掉线”。
- **三步自检**：桥接 `/api/voice/tts-check` + 语音页「语音自检」卡片——
  服务可达 → 实际合成 → 发送前置（总闸/工具/额度），分别给结论（不真的发消息）。

> 调查记录：[云端语音失败归因](docs/cases/2026-10-30-voice-cloud-fallback-diagnostics.md)


## [0.7.14] - 2026-10-30

### 新增（SnowLuma 手动指定安装位置）

- 「检测已安装的 SnowLuma」旁新增 **「手动选择已安装的 SnowLuma」**；
- 点击先弹说明：导入的是**已装好的 SnowLuma 的启动文件**（`SnowLuma.exe` / `app\launcher.bat`，也可选根目录），
  **不下载、不安装、不移动、不删除任何文件**；
- 文件对话框类型限定 `SnowLuma.exe;launcher.bat`（此前只有 `*.exe`，选不到 `launcher.bat`）；
- 宿主 `/browse` 只接受 `filter=snowluma` 枚举，不接受任意过滤串；
- 失败仍走结构化弹窗（原因 + 建议 + 试过的路径）。

> 测试：契约测试钉住按钮、说明文案、过滤器与宿主映射；audit 85/85；插件测试全绿。


## [0.7.13] - 2026-10-30

### 修复（桌宠：填了安装目录点安装仍报「请先填写安装包地址」）

- **根因**：前端 `POST /pet/install` 的 body 是 `{}`，后端读的是已保存配置（`source`/`appDir` 为空）；
  安装目录输入框也没有保存路径，用户填了等于没填。
- **修法**：
  - 安装请求带 `{source, appDir, electronPath}`，启动请求带 `{electronPath}`；
  - 后端 `/pet/install`、`/pet/start` 接收 body；`install(source, patch)` **先把表单落盘再执行**；
  - Windows 路径校验：非 `X:\` 开头 → `code=pet.path-no-drive` + 正确写法提示；
  - 空安装包地址 → `code=pet.source-missing`、`field=source`、hint 指向「用官方最新版」；
  - 安装目录下方补提示：Windows 必须带盘符。
- **测试**：新增 `test-pet-install-form`（盘符 / 结构化错误 / 表单落盘 / 前后端契约）。

> 调查记录：[桌宠安装表单未提交](docs/cases/2026-10-30-pet-install-form-not-submitted.md)


## [0.7.12] - 2026-10-30

### 修复（0.7.11 发布物被写成 CRLF，归档校验仍失败）

- **根因**：发布脚本把**工作区文件**的字节直接发给 GitHub（Windows 是 CRLF），
  而 git 提交与清单是 LF → 远端仓库/归档存 CRLF，客户端按 LF 哈希校验必然失败。
- **修法**：发布脚本改为从 **git 对象**（`git show HEAD:<path>`）取内容，不再读工作区；
  新增 `--all` 用于修历史污染（整棵树重传）。
- 清单排除 `roles/ assets/ examples/ obs-diag.json` 等内容/本机文件。

> 说明：0.7.11 的发布物换行符错误，**以本版为准**；升级到 0.7.12 后归档与清单逐字节一致。
> 调查记录：[更新包哈希不符](docs/cases/2026-10-30-update-manifest-hash-drift.md)


## [0.7.11] - 2026-10-30

### 修复（0.7.9 的更新包自身哈希不符，自动更新仍失败）

- **根因**：清单的 sha256 取自**工作目录文件**（Windows 是 CRLF），发布物是 git 提交（LF）→
  两边哈希必然不同；0.7.9 只修了“文件集合”，没修“内容来源”。
- **修法**：
  - 清单改用 `git cat-file` 读 **HEAD blob 字节**计算，与 GitHub 归档逐字节一致；
  - 新增 `--verify-ref <ref>` **发版硬门禁**：清单与 ref 内容不一致就 exit 1；
  - 镜像同步白名单补 `.gitignore` 等 dotfile（漏同步同样会让清单对不上）；
  - 客户端把 `verify.staging-mismatch` 标为**确定性失败**：原因带不符/缺失数量，hint 说明
    “发布侧问题、重试无效”，弹窗禁用「立即更新」并给「手动下载」；`lastApplyFailure`
    增加 `deterministic / mismatchCount / missingCount / sample`。

> 调查记录：[更新包哈希不符](docs/cases/2026-10-30-update-manifest-hash-drift.md)


## [0.7.10] - 2026-10-30

### 新增（语音页网盘离线包入口）

- 两张语音包卡片下方加总说明：**本地包 / 云端包都适用**——网络不稳定装不上时，用网盘下载离线包，
  解压后点卡片上的「导入离线包…」，选择解压出来的 `voice-local` / `voice-cloud` 文件夹。
- 新增按钮「打开网盘下载（提取码 sxUZ）」：走宿主 `POST /voice/packs/netdisk` 用系统浏览器打开
  （Electron 会拦 `target=_blank`）；链接写死在后端，不接受用户输入；打不开时自动复制链接兜底。
- 契约测试钉住链接、文案与按钮，防止以后被误删。


## [0.7.9] - 2026-10-30

### 修复（zip 安装的自动更新 100% 失败：verify.staging-mismatch）

- **根因**：`release-manifest.mjs` 扫的是开发工作目录，把 gitignore 的 `_backups/`、`audio/`、
  本地改过的 docs 都列进清单；用户下载的 GitHub 归档不可能包含这些文件。而
  `verifyStaging()` 要求清单里**每个文件都存在且哈希一致** → 恒假 → 永远到不了暂存。
- **修法**：
  - 清单只列 `git ls-files`（归档里有什么就列什么）；工作区脏时生成脚本报错；
  - 有版本号时下载 **tag 归档**（`refs/tags/vX.Y.Z.zip`），不再用会漂移的 `main.zip`；
  - 校验改为**交集**：只比包内真实存在的文件；缺失只计数记日志，不判失败；
  - 旧脏清单自愈：出现“新包没有的路径”就用包内清单覆盖安装记录（git 工作副本跳过）；
  - 按提交判定有更新时用 302 补取版本号（显示与 tag 下载都需要）。
- **失败可见**：`state.lastApplyFailure` 持久化，弹窗内常驻红块（code/原因/建议/复制诊断/去下载新版）；
  失败即删除本次 staging，不再累积。

> 注意：0.7.1–0.7.8 的 zip 用户**无法自动升到本版**（旧版仍执行旧校验），需手动覆盖一次。
> 调查记录：[zip 更新 verify.staging-mismatch](docs/cases/2026-10-30-update-verify-staging-mismatch.md)


## [0.7.8] - 2026-10-29

### 修复（语音页保存显示「toast is not a function」，其实已保存）

- **现象**：设置 → 语音 → 云端包，填完 AppID / Access Key / 音色 ID 点保存，红字
  「保存失败: toast is not a function」，但 `config.toml` 已经写入。
- **根因**：Settings 里 `toast` 是浮层文案**字符串**，真正的通知函数叫 `notify`；
  `h(VoiceTab, { toast })` 把字符串当函数传 → 保存成功后调用它抛 TypeError →
  被 `catch` 改写成「保存失败」。语音页 8 处提示全部因此失效。
- **修法**：
  - 接线改为 `toast: notify`；浮层状态改名 `toastText`，彻底消除同名遮蔽；
  - 云端保存顺序改为「保存 → 刷新表单 → 通知」，通知失败不再改写保存结论；
  - 契约测试新增：所有 Tab 的 `toast` 必须是函数、VoiceTab 必须收 `notify`、状态必须叫 `toastText`。

### 文档

- `docs/guides/ERROR-REPORTING.md` 新增「跨层契约」一节：同名不同物必须改名；
  成功路径上的界面失败不得改写业务结论；跨进程数据必须显式投影并读回断言。

> 测试：audit 84/84；插件测试全绿（含 test-client-contract 新断言）。


## [0.7.7] - 2026-10-29

### 修复（手动覆盖安装后仍提示旧版本更新）

- **现象**：用户手动覆盖到 v0.7.5，更新弹窗仍显示「v0.7.3 → 提交 db18896」，点更新后还是同一条。
- **根因**：
  1. 手动覆盖只换文件，**旧的 `.installed-manifest.json` / `.installed-meta.json` 还留着**
     （版本 0.7.3、旧提交号），检查更新拿"旧提交 vs 远端提交"比出假更新；
  2. `updates.json` 里缓存着上一次检查结果，手动升级后没有失效，弹窗继续显示旧结论。
- **修法**：
  - 检查时对安装证据做版本校准：包里 `release/install-manifest.json` 的版本与现存清单不一致
    → 刷新清单、重写只带版本号的安装记录（丢掉旧提交号），改走版本号比对；
  - 服务启动时丢弃"安装目录 package.json 版本已变化"的旧检查结果，不再弹旧提示。

> 测试：新增覆盖安装/过期结果两个用例；audit 84/84；插件测试全绿。


## [0.7.6] - 2026-10-29

### 修复（语音三闸门 + 设置被覆盖）

- **工具常注册**：`qq_send_voice` / `qq_list_voices` 不再在 MCP 进程启动时按配置过滤
  （以前改了开关不重启，模型手里根本没有这个工具，只能说“我没这个功能”）。
  现在工具始终存在，是否允许由桥接在调用时判定。
- **拒绝时说清卡在哪一关**：桥接返回 `VOICE_DISABLED`（总闸未开）/ `VOICE_TOOL_DISABLED`
  （工具开关未开），并带 `hint` 指到具体设置位置；MCP 保留 `code`/`hint`，模型能照做。
- **设置不再自己回弹**：保存配置时回传加载时的版本戳（mtime+size），服务端发现配置已被
  控制台/其它窗口改过 → 返回 `CONFIG_STALE` 并拒绝整份回写，提示“重新读取后再改”，
  不再把别人刚改的语音开关覆盖掉。

> 测试：新增 `test-voice-gates`（21 项断言），audit 84/84，插件测试全绿。


## [0.7.5] - 2026-10-29

### 修复（更新提示反复弹、同一提交无限重试）

- **现象**：设备上弹「SurfCore 本体 v0.7.2 → 提交 ddc0d81」，点「立即更新」后又弹回来，提交号不变。
- **根因**：该目录既无 `.installed-manifest.json` 也无 `.installed-meta.json`；0.7.2 在**应用阶段**
  才拦住（`evidence-insufficient`），失败后不记录 dismiss，于是下次检查又弹同一条；
  弹窗又不展示这次失败，看起来像"点了没反应"。
- **修法**：
  - **检查阶段就判定**：缺安装证据但有新版 → `status=blocked`，并带 `blocked` 字段，
    不再进入待办列表（不会再反复弹）；
  - 卡片常驻显示「更新被阻止：原因（建议手动下载）」；
  - **自愈**：目录里存在包自带的 `release/install-manifest.json` 时，自动补写
    `.installed-manifest.json` 与 `.installed-meta.json` —— 手动覆盖安装过一次后即可恢复自动更新；
  - 远端版本号取不到时，用 `releases/latest` 的 302 tag 兜底，界面显示 `v0.7.4` 而不是提交号。

> 调查记录：见 docs/cases 中更新系统相关案例。


## [0.7.4] - 2026-10-29

### 修复（管理员称呼：设置「弥叭」却仍叫「管理员」）

- **QQ 桥接读不到称呼**：保存管理员卡片时只把 `ownerQQ` 投影到 `config.json`，
  `displayName/biliName/gentle` 留在 unified；桥接是独立进程，只能拿到「管理员」兜底。
- **身份词被当成称呼**：没名字时 `adminDisplayName` 返回 `'管理员'`，提示词生成
  `称呼「管理员」`，模型会把它和群名片拼成「弥叭管理员」。
- 现在：完整 admin 投影写入 QQ config；没名字时不再把「管理员」当称呼，提示词明确
  「管理员是身份/权限标记」；插件启动时自动补投影，桥接在跑会自动重启。
- 存量 v0.7.2 用户升级后无需手动重存；保存/启动后重启桥接即可生效。

> 调查记录：[设置了称呼「弥叭」，QQ 里仍叫「管理员」](docs/cases/2026-10-29-admin-display-name-projection.md)

## [0.7.3] - 2026-10-29

### 修复（原生「浏览…」选中文目录后路径乱码）

- **现象**：设置页「导入离线包」选中文目录（如 `D:\...\中文oice-local`），弹窗报
  `IMPORT_PATH_NOT_FOUND`，路径里出现 `�`/`◆`；实际目录存在。
- **根因**：Windows PowerShell 5.1 重定向 stdout 用 GBK，Node 按 UTF-8 解码 → 中文路径损坏。
- **修法**：PowerShell 把选中的路径写进 UTF-8 临时文件，Node 读文件后删除，不再解析 stdout；
  导入 / 安装目录 / SnowLuma 三处「浏览…」共用 `handleBrowse`，一处修复全部生效。

> 调查记录：[中文目录选择乱码](docs/cases/2026-10-29-browse-chinese-path.md)


## [0.7.2] - 2026-10-29

### 新增（可选 GitHub 令牌，解决“查不到：限流”）

- 更新卡片下新增「GitHub 令牌（可选）」：粘贴只读 token 后，检查更新走**账号额度 5000 次/小时**，
  不再受匿名 60 次/小时（按 IP）限制；
- 请求层：`api.github.com` 的读取请求自动带 `Authorization: Bearer <token>`；留空仍按匿名请求；
- 安全：输入框不回显、日志不打印、诊断信息不含 token；令牌只存在本机 `config.json` 的
  `updates.githubToken`，可随时「清除」；
- 未配置时卡片明确提示“匿名 60 次/小时，共享 IP 时可能遇到限流（查不到）”。

> 测试：token 注入/不注入两态断言 + audit 83/83 + 插件测试全绿。


## [0.7.1] - 2026-10-29

### 修复（更新系统：不再静默失败）

**检查更新必须说清三种结果**

- 没有 git 命令 / 没有 `.installed-meta.json` 时，改为**按版本号比对**，不再直接判「最新」
  （事故现场：本地 0.6.22、远端 0.7.0，却显示「最新 v0.6.22→1ad2042」且没有更新按钮）；
- 取不到远端版本号、远端不可达、`rev-list` 失败 → 显示「查不到：原因（建议）」，不再冒充「最新」；
- 卡片按状态渲染：「有更新 / 已是最新 / 查不到 / 被阻止 / 检查失败」，查不到与失败常驻原因与建议。

**失败必须给出原因与下一步**

- 下载失败区分 `download.http-XXX` / `download.timeout` / `download.network` / `download.write-failed`；
- 解压失败 `verify.unzip-failed` / `verify.bad-archive`；
- 更新助手缺失或启动失败 `stage.helper-missing` / `stage.spawn-failed`（不再「下载成功即成功」）；
- 「已下载待重启」单列 `pending_restart`，文案明确「尚未更新」，`updated` 只统计真正落地的；
- 重启后卡片常驻「上次更新」：成功（已校验）/ 已应用未验证 / 待重启 / 失败原因 + 建议；
- 新增「复制诊断」，一键复制版本、状态、错误码与建议。

**不弄丢用户的东西**

- 覆盖前读包内 `release/install-manifest.json`（文件 + sha256），先校验包与清单一致；
- 归属判定：按上次安装清单比对，**本地改过的文件 → 阻止自动更新并列出**；
  既无清单也无安装记录 → 阻止并给手动下载指引（不冒险覆盖）；
- 覆盖前**真备份**（将被覆盖的文件 + 逐文件回读校验），备份失败不覆盖；
- `robocopy /MIR` 改为 `/E`：**只覆盖、不删除**，用户自建文件永不误删；
- 更新后校验目标 `package.json` 版本与目标一致，不符写 `.failed(verify.version-mismatch)`；
- 新增**回滚**：从最近备份逐文件恢复并校验哈希与版本，失败保留备份并给人工恢复指引。

### 工具

- 新增 `scripts/release-manifest.mjs`，发版前生成 `release/install-manifest.json`（当前 605 文件）。

> 测试：`test-update-apply-result` 40 项断言；audit 83/83；插件测试全绿。


## [0.7.0] - 2026-10-29

### 功能（语音包离线导入：本地/云端都能从网盘包导入）

- **不再只能在线安装**：本地/云端语音包卡片新增「导入离线包…」，选解压出来的
  `voice-local` / `voice-cloud` 文件夹即可；先展示类型/来源/目标/大小/版本/完整性确认。
- **默认复制，不消耗源目录**：源文件夹是用户的下载备份，默认保留；导入完成后可手动
  删除源文件夹（会提示不影响 SurfCore 使用），也可删除旧包备份。
- **先校验后操作**：包类型、必需文件、manifest 版本/权重 SHA256、目标正在运行、旧配置格式、
  磁盘空间都在写目标目录前检查；旧包先备份，失败自动恢复，恢复失败保留 backup 并明确报错。
- **错误不再静默**：`IMPORT_*` 错误码 + 原因 + 缺失文件 + `hint`；设置页弹窗给
  「重新选择目录」「先停止语音包」等动作，不再只 toast 一句“已指向”。
- **环境修复**：导入后改写 `.venv`/`.venv-gsv` 的 `pyvenv.cfg` 指向包内
  `runtime/python313|312`；没有 `config.toml` 时从 example 生成并清空云端凭据，
  已有用户配置逐字节保留。
- **成功文案**：显示“已导入，尚未验证运行”，不把文件复制成功当成语音服务可用；
  旧的「手动指定包目录」入口已移除，避免继续静默失败。
- **参考音频下载**：设置页原来的 `<a target="_blank">` 在 Electron/DSH 里会被拦，
  点击无反应；改成 fetch→Blob 下载，并加「打开所在目录」（explorer 选中文件）。


### 说明（本版不包含离线语音包分发）

离线语音包（本地 4.7G / 云端 249M）**不随本版发布**：

- 本地包的 age12 微调权重，其素材链为「微软 Edge 晓伊 → CosyVoice 克隆 → 参考音频 → 训练」，
  上游授权不可考，**不得公开分发**；
- 云端包内含 piper（GPL-3.0）且为同进程组合，组合定性未决，暂不发布；
- 两个 zip 仅留在 POC 目录，导入功能在 SurfCore 侧即可使用。

> 调查记录：[云端参考音频“下载”没反应](docs/cases/2026-10-29-cloud-sample-download.md)
> 调查记录：[语音包离线导入](docs/cases/2026-10-29-voice-pack-offline-import.md)

### 安全（云端语音包不再携带任何预置密钥）

- **安装包会把开发者的火山凭据发给用户**：`voice/packages/*/config.toml` 里放着真实
  AppID/AccessKey，而安装流程会把 `config.example.toml` 复制成用户的 `config.toml`，
  默认安装源又正指向那个开发目录 —— 只要打成 zip 分发，别人就用我们的额度计费。
  现在：**新装一律清空** `cloud_app_id` / `cloud_access_key`（`cloud_resource` 保留），
  用户必须自己在设置页填；重装保留用户已填的，不会每次都要重填。
- **云端包没配好不能启动**：缺 AppID / Access Key / 音色 ID 时直接给出可照做的提示，
  不再"启动成功、一说话就 401/403"。
- **设置页指路**：装完自动滚到「云端包：密钥与音色」，卡片显示"待填云端密钥"，
  并写明安装包不预置任何凭据；AppID 输入框不再用真实账号做示例。

> 调查记录：[云端语音包的凭据不能随包分发](docs/cases/2026-10-29-voice-cloud-credentials.md)

### 安全（提问回答带身份来源 + 主人特权操作审计）

- **回答者身份由程序标注**：AI 的提问被回答时，桥接按真实发送者填「主人 / 群友（非主人）」来源；
  普通群友可以讨论偏好，但回答只作为建议，不升级为主人确认。
- **`[仅主人]` 只收窄回答权**：preset 让模型对身份/权限/安全/配置/特权审批类提问打标记；
  只有主人能回答这类提问，非主人消息不消费 pending、不吞群消息、继续走正常群聊。
  标记是分类信号，不是身份凭证，不能授予任何权限。
- **单选/多选编码符合 DSH 约束**：多选题 `selected + custom(来源)`；单选题 DSH 不允许两者并存，
  改为 `custom("选项「X」"+来源)`（selected 留空）。
- **主人特权操作审计**：`state/owner-audit.jsonl` 记录审批、提问回答、角色切换、封闭模式拒绝、
  语音触发、鱼群 bypass、记忆告警 7 类事件（时间/操作者/授权判定/结果/关联 ID，不写正文和 token）；
  1MB×5 轮转 + 90 天清理；写入/轮转/清理失败进 health 与日志，不静默、不阻塞、不截断历史。
- **设置页可查**：管理员卡片新增「管理操作记录（最近 50 条）」，操作者打码；可打开所在文件夹。
  审计读取只给控制台，agent token 明确 403。

> 调查记录：[提问回答没有身份来源 + 特权操作不可审计](docs/cases/2026-10-29-owner-question-audit.md)

### 修复（SnowLuma 装在自定义目录时「检测已安装」找不到）

- **检测不再只猜固定目录**：候选顺序改为「用户手选 > `snowluma.launcherPath`/`homeDir` >
  环境变量 > 常见位置」，装在 `D:\软件\SnowLuma2` 这类地方的也能被手选路径救回来。
- **概览卡片新增「浏览…」**：选 SnowLuma2 解压出来的根目录（里面有 `app`）即可，选 `app` 目录、
  `app\launcher.bat` 或 `SnowLuma.exe` 也能自动归一到根目录；选完立刻验证并保存。
- **显式选的路径只验证它**：不会"检测成功"却悄悄保存了另一份安装。
- **失败必须弹窗，不再只闪一条 toast**：检测失败（自动猜 / 手选路径）会弹出错误报告，写明
  发生了什么、试过哪些位置（可展开），并给「浏览…选择目录」「打开官方下载页」两个下一步；
  接口同时返回 `code` / `title` / `error` / `hint` / `tried`（AGENTS 1.7）。
- **失败可说清**：检测失败会返回试过哪些路径（给后续 UI 用），文案直接指到「浏览…」。

> 调查记录：[SnowLuma 检测不到（自定义目录）](docs/cases/2026-10-29-snowluma-detect-manual-path.md)

## [0.6.22] - 2026-10-28

### 修复（本地语音"装完还是不能用"）

- **归档解压落点**：`fetch-models.mjs` 以前把所有归档都解到 `models/`，导致
  `models/vendor/...`、`models/voices/...`，而 `gsv.bat` 找包根 `vendor/`、voxd 找包根 `voices/`。
  现在 models.json 支持 `dest`（vendor/voicepack → `.`，models → `models`）。
- **`jieba_fast` 装不上**：Windows 没有轮子，vendor 代码又硬 import。安装时自动生成
  `jieba_fast` 替身（转发到 `jieba`，含 `posseg`）。
- **ffmpeg**：改用 `imageio-ffmpeg` 自带二进制，并自动写进 `config.toml [ffmpeg] path`。
- **依赖清单**补 `torchmetrics`、`imageio-ffmpeg`；pip 增加包内缓存 `--cache-dir`。
- **试听时长**改用真实 WAV 头计算（并补 `duration` 字段），不再出现"合成 0ms"。
- **UI 提示**：改完语音总开关 / TTS / 发语音工具后必须重启 DSH ——
  工具列表在 MCP 进程启动时固定，不重启她会说"没有语音入口"。

> 调查记录：[本地语音装完不可用](docs/cases/2026-10-28-voice-pack-layout-and-imports.md)

## [0.6.21] - 2026-10-28

### 修复

- **语音包装依赖卡在 99%、没法取消**：依赖阶段本来就没有百分比，界面只显示"安装 Python 依赖 99%"
  和一条滚动条，用户等 50 分钟也不知道是在装还是卡了。现在：
  - 进度条显示 **已 X 分钟 + 最近在装什么**（解析 `[bootstrap]` 输出与 pip 行）；
  - 新增 **「取消安装」**（`/api/voice/packs/cancel`，杀子进程树，保留已下载内容）；
  - pip **默认走清华源**（`SURFCORE_PIP_INDEX` 可覆盖，失败回退阿里/官方），并加 `--progress-bar off --timeout 30 --retries 5`；
  - 前端超时文案从"没完成（可重试）"改成"还在安装，卡住可取消"。

> 调查记录：[语音包卡在依赖安装](docs/cases/2026-10-28-voice-install-stuck-deps.md)

## [0.6.20] - 2026-10-28

### 修复

- **语音包安装没有进度条（只显示「开始安装…」）**：0.6.5 为让配置热生效，把
  `/api/voice/*` 改成每个请求都 `createVoicePacks()`；而安装进度存在实例内部的
  `activeInstalls` 里 → POST 的实例随请求结束销毁，后续 GET 拿到新实例，`install` 永远 null。
  现在实例按 `config.json` 的 mtime 缓存、声明在请求回调外（既热生效又保住进度）；
  前端在还没拿到后端进度时先显示不确定态进度条。

> 调查记录：[语音安装没有进度条](docs/cases/2026-10-28-voice-progress-lost.md)

## [0.6.19] - 2026-10-28

### 修复

- **点「立即更新」没反应、版本一直不变（0.6.15 用户实测）**：更新从 0.6.12 起改成
  「退出后由助手应用」，但 spawn 用的是 `process.execPath` —— 插件跑在 DSH（Electron）里，
  这个值是宿主可执行文件，Electron 直接跑 `.mjs` 会**静默退出（exit 0）**，助手从未执行。
  现在：非 node 的 execPath 自动加 `ELECTRON_RUN_AS_NODE=1`；助手启动写 `.started` 标记，
  插件 2.5 秒后校验；**启动时发现 pending 会自动重新排队**（自愈）；失败留 `.failed` 证据。

### 新增

- **所有安装入口统一进度条**（`ProgressBar` 组件）：
  语音包安装（百分比 / 依赖与模型用不确定态动画）、桌宠安装、Electron 下载、
  一键安装（第 N/M 步）、更新应用。

> 调查记录：[更新助手从未执行](docs/cases/2026-10-28-update-helper-never-runs.md)

## [0.6.18] - 2026-10-28

### 修复

- **语音包装完不可用（一组问题）**：
  - `flattenSingleDir` 判定看 `config.toml`，而仓库只有 `config.example.toml` → **永远不拍平**，
    装成 `voice-local/surfvoicelocal-main/…`。改用 `package.json/models.json/version.json/config.example.toml` 任一判定；
  - `start()`：stdin 给空句柄（脚本里 pause 也不会卡死）、收 stderr、60 秒超时后 `taskkill /T /F` 杀进程树；
  - `stop()`：`stop.bat` 之后仍占端口 → 按端口强杀兜底；
  - `remove()`：端口占用 / EBUSY 给人话提示。
- **更新弹窗反复弹、且认错仓库**：
  - `rev-parse --is-inside-work-tree` 在子目录也返回 true → 语音包被当成本体仓库、列出同样的提交。
    现在要求 `show-toplevel` 等于组件目录本身；
  - staged（已下载待重启）后记为已处理，重启前不再弹；
  - 「本地有未提交改动」被 blocked 的组件不再计入 pending，避免每次检查都弹；
  - 弹窗显示目标版本与通道：`SurfCore 本体 v0.6.17 → v0.6.18`、git 仓库 / 提交追踪 / 版本清单。

### 语音包仓库（已推送）

- `run.bat` / `stop.bat` / `gsv.bat`：去 `pause`、`pythonw`、`netstat + taskkill`；
- `requirements-gsv.txt` 补齐 6 个缺失包，`jieba_fast→jieba`、`pyopenjtalk→pyopenjtalk-prebuilt`；
- `bootstrap-env.mjs`：pip 失败自动换清华/阿里镜像；自动生成 `logs/gsv/tts_infer.yaml`（device 按 nvidia-smi）。

> 调查记录：[语音包装完不可用](docs/cases/2026-10-28-voice-pack-install-start.md)

## [0.6.17] - 2026-10-28

### 修复

- **桌宠点「安装」一直无效、也没报错**：三处叠加
  ① 安装器只认根目录 `package.json`，GitHub 源码 zip 多一层 `<repo>-main/`；
  ② 失败残留目录 + 没写安装标记 → 第二次被 `checkAppDir` 的"目录非空"拦住；
  ③ 报错渲染在「运行状态」卡片，用户在下面的「安装设置」点按钮看不到。
  现在：**单层目录自动拍平**；识别源码包并明确提示"这是 SurfCore 的源码包，不是桌宠安装包"；
  失败自动清理本次残留；报错挪到按钮旁并给「用官方最新版」「清理残留后重试」；
  桌宠 zip 下载也支持下载链路（官方 / gh-proxy / ghproxy）。
- `test-updates.mjs` 的旧断言同步到 0.6.12 的新行为（git 更新改为退出后应用）。

> 调查记录：[桌宠安装无效](docs/cases/2026-10-28-pet-install-silent-fail.md)

## [0.6.16] - 2026-10-28

### 新增

- **下载链路可选**：语音页新增「下载链路」卡片，可在
  官方（GitHub）/ `ghfast.top` / `gh-proxy.com` / `ghproxy.net` 之间切换；
  选中项以 `SURFCORE_GH_MIRROR` 传给包内脚本，内容仍以 sha256 为准。
  实测：`ghfast.top` 当前不可用（000），`gh-proxy.com` / `ghproxy.net` 可用（200）——所以给多个让用户自己试。
- **分卷并发下载**：默认 3 路并发（`SURFCORE_DOWNLOAD_JOBS=1..6` 可调）。
  国内单连接常被限速，并发通常快 2~4 倍，且断一条只补那一卷。
  （脚本在 `surfvoicelocal` / `surfvoicecloud`，已推送）

### 修复

- **语音包「不可查」**：更新面板里两个语音包一直显示"不可查（读不到本地 package.json）"。
  原因：语音包没有 `package.json`，也不是 git 工作区，检查逻辑直接放弃。
  现在：
  - 版本来源按 `package.json → version.json → .installed-meta.json` 依次回退；
  - 安装/更新完成时写 `.installed-meta.json`（含版本与远端 commit sha）；
  - 「检查更新」对这类组件按**远端 main 的 commit** 比对：有新提交就提示更新，
    `本地 sha → 远端 sha` 直接显示在原因里；
  - 旧安装没有 meta 时也能查，只说明"没有提交记录，重装后可按提交追踪"，不再报"不可查"。

### 验证

- 新增 `test-updates-voice.mjs`（已进插件 `npm test`）：有 meta → 可查且提示新提交；
  无 meta → 可查且不报"读不到 package.json"；空目录 → 明确"还没装"；
- 4 分卷 × 637KB 并发下载 → 合并 → sha256 通过 → 解压成功；
- `npm run test:audit` 77/77；版本一致性通过。

## [0.6.15] - 2026-10-28

### 新增

- **清理下载残留**：语音包卡片（未安装时）新增「清理下载残留」，删除
  `models/.download/` 与所有 `*.part` / `*.pNN`，显示释放了多少 MB。
- **vendor 拆成 4 卷**：1.84GB 的 `voice-local-vendor.tar.gz` 拆成 4 × 约 460MB，
  `models.json` 用 `parts` 声明；`fetch-models.mjs` 逐卷下载（每卷独立续传）→ 顺序合并 →
  整体 sha256 校验 → 解压 → 清理分卷。断网只补一卷，不用重下 1.84GB。
  （分卷与脚本已在 `surfvoicelocal` / `surfvoicecloud` 仓库推送）

### 验证

- 分卷合并实测：2.4MB 包拆两卷 → 「分卷合并完成」→ sha256 通过 → 解压成功；
- 远端分卷可访问（HTTP 200，482,344,960 字节/卷）；
- `npm run test:audit` 77/77。

## [0.6.14] - 2026-10-28

### 新增

- **语音包下载支持断点续传**（`scripts/fetch-models.mjs`）：先写 `<name>.part`，中断后保留，
  下次 `curl -C -` 续传；完成后校验 sha256，不匹配删掉重下一次（只重试一次）。
  1.84GB 的 vendor 在国内经常断，以前中断就得从头来。
- **重装保留资产**：重装同一个包时只替换代码，保留
  `models/ vendor/ voices/ voicepack/ logs/ cache/ .venv* config.toml` —— 否则 `.part` 会被一起删掉。

### 验证

- 实测续传：预置 1.0MB `.part` → 打印「续传」→ 最终 2,551,407 字节、sha256 校验通过并解压；
- `npm run test:audit` 77/77。

## [0.6.13] - 2026-10-28

### 修复

- **语音包「显示安装完成，实际只下了 490KB」**：三处叠加
  ① 前端 `poll()` 超时/失败后**无条件**写「安装完成」，覆盖了失败原因；
  ② 后端没有完整性校验，`fetch-models` 中断也标完成；
  ③ 解压带只读属性，后续写模型可能失败。
  现在：`poll` 返回真实状态并按状态写文案；装完校验 `verifyDirs`
  （本地包要 `models` + `vendor/GPT-SoVITS`，云端要 `models`），缺就报失败并说明怎么重试；
  解压后 `attrib -R` 去只读；后置脚本缺失直接报错；拉模型期间从脚本输出解析百分比。

> 调查记录：[安装谎报完成](docs/cases/2026-10-28-voice-install-false-complete.md)

## [0.6.12] - 2026-10-28

### 修复

- **更新会直接把 DSH 宿主搞崩（0xFFFF7003）**：更新器在宿主进程里 `cpSync` 覆盖插件自己的
  安装目录，而那正是宿主正在 require 的模块目录。现在改成**进程内只下载/解压，
  覆盖交给独立进程 `scripts/apply-update.mjs`**：它先等宿主 PID 退出（≤15 分钟），
  再用 `robocopy /MIR` 覆盖，并排除 `state/backups/node_modules/.git/config.json/...`。
  git 安装同样排队（退出后 `fetch + merge --ff-only`）。UI 提示改为
  「已下载，退出并重新打开 DSH 后自动应用」。
- **覆盖不删旧文件**：`/MIR` 会把「新版本里没有的旧文件」删掉，不再留多版本混杂。
- **`qq-tool-restrict` 启动刷屏**：以前每个不存在的工具名打一行（几百行），
  现在只打一条示例 + 一条汇总（执行期白名单不受影响）。

### 验证

- `scripts/apply-update.mjs` 集成测试：staging 覆盖成功、`config.json`/`state/` 保留、
  源里没有的旧文件被删除；
- `npm run test:audit` 77/77。

> 调查记录：[更新致 DSH 崩溃](docs/cases/2026-10-28-update-crash.md)


## [0.6.11] - 2026-10-28

### 修复

- **SnowLuma「装好了但检测不到」**：用户填 `D:\Tools\SnowLuma2` 时，代码只取 `dirname` → 算成 `D:\Tools`，
  而配置在 `SnowLuma2` 下的 `app/config` 里，于是永远检测不到。现在候选目录展开为
  `填写路径 / 填写路径pp / 上一级 / 上一级pp`；`SnowLuma home（app 目录）` 也加了「浏览…」和更清楚的说明。

### 新增

- **语音包可手动指定目录**：语音页新增「已有安装？手动指定包目录」，选到 `voice-local` 或它的上一级都行，
  保存后按多候选目录识别；这是"自动识别不到"时最稳的兜底。
- **所有路径类字段都配了「浏览…」**：会话工作目录、bili.mjs 路径、语音库目录、ffmpeg 路径、
  SnowLuma 安装目录 / home、语音安装目录 / 已有包目录、桌宠安装目录 / Electron / 安装包 zip。

> 调查记录：[SnowLuma 检测](docs/cases/2026-10-28-snowluma-detect.md)


## [0.6.10] - 2026-10-28

### 修复

- **语音包「装好了却显示未安装」**：用户把包装在 `文档\surfcore\stateoice-packsoice-local`，
  而配置里是另一个目录、端口又没起来 → 判定为未安装，只给他看「安装（1.9GB）」。
  现在识别会在多个已知目录里找（配置目录 / 仓库根 / cwd / `文档\surfcore` / `~\surfcore`），
  找到 `config.toml` 即视为已安装；卡片显示「已在别处安装：<路径>」，并提供
  「把安装目录设为这里」一键把 `voicePacks.dir` 指过去。启动/停止/卸载都会用找到的那份。

> 调查记录：[语音包未识别](docs/cases/2026-10-28-voice-pack-not-detected.md)


## [0.6.9] - 2026-10-28

### 新增

- **路径输入框旁边多了「浏览…」**（用户反馈"手填路径很麻烦"）：
  - 语音包安装目录、桌宠安装目录、Electron 路径、桌宠安装包 zip、SnowLuma 安装目录；
  - 点「浏览…」由宿主进程弹 **Windows 原生选择框**（浏览器拿不到绝对路径，这是唯一可行方式）；
  - 选完自动回填，取消不影响原值；失败给 toast 提示而不是静默。

## [0.6.8] - 2026-10-28

### 修复

- **本地语音包默认音色不存在**：仓库里没有 `voices/` 和 `voicepack/`，而 `config.toml` 默认
  `default = "loli12-gsv"` → 一调 TTS 就 503「没有音色」。现在 `voice-local-voicepack.tar.gz`
  （2.5MB：`voices/*` + `voicepack/age12/*.wav`）作为 Release 资产随 `models.json` 一起下载，
  零样本克隆所需的参考音频齐了，默认音色开箱可用。
- **安装后没有 config.toml**：仓库只有 `config.example.toml`（真实配置不入库），安装后 voxd 起不来。
  现在装完自动从 `config.example.toml` 复制一份 `config.toml`。

> 调查记录：[默认音色 503](docs/cases/2026-10-28-voice-default-voice-missing.md)


## [0.6.7] - 2026-10-27

### 新增

- **语音包自动装 Python 环境（真正解决"下载完起不来"）**：
  - 包内新增 `scripts/bootstrap-env.mjs`：找本机 Python 3.10~3.13 → 建 `.venv` → `pip install -r requirements.txt`；
    本地包再建 `.venv-gsv`（GPT-SoVITS）并按 `requirements-gsv.txt` 装依赖（要求 ≤3.12，torch 还没有 3.13 轮子）。
  - 安装流程：下载代码 → 拍平 → 拉模型（sha256）→ **装 Python 依赖** → 完成；进度条显示当前阶段。
  - 启动前检查 `.venv`：没装好直接提示"先卸载再安装一次"，不再让用户对着"启动超时"猜。

### 修复

- `numpy` 约束过窄：Python 3.13 上会退到源码编译并失败（numpy 2.0 无 cp313 轮子）→ 云端包改 `numpy>=2.1`。

### 验证

- 本机 Python 3.13 从零建 venv、装云端包依赖（fastapi / uvicorn / numpy 2.5.4 / piper-tts 1.8 / onnxruntime 1.31），
  `python -m voxd --config config.toml` 正常监听 8767。

## [0.6.6]
## [0.6.6] - 2026-10-28

### 新增

- **安装进度条**：
  - 桌宠：`/pet/install` 改成异步任务，前端轮询 `/pet/status` 的 `installing`（下载 0~80% → 解压 85% → 完成），
    不再"点了没反应"；Electron 下载复用同一进度通道。
  - 语音包：卡片里显示进度条（下载中 / 解压中 / 拉取模型 / 完成），失败直接显示原因。

### 修复

- **语音包体积显示错误**：本地包写 7.8GB，实际公开分发下载 ≈1.77GB（vendor 1.71 + models 0.05）；
  7.8GB 是开发机整目录（含 `.venv` 5.1GB + 日志）。云端包 280MB → ≈60MB。文案同步更新。

## [0.6.5] - 2026-10-27

### 变更

- 

## [0.6.4] - 2026-10-27

### 修复

- **卸载桌宠会丢聊天记录**：`remove()` 直接删安装目录，`data/`（聊天历史、设置）跟着没了。
  现在卸载前把 `data/` 备份到 `~/.dsh/surfcore/pet-data-keep/`，重装时自动恢复。
- **改了语音安装目录又变回去**：桥接的 `/api/voice/*` 用启动时的旧配置，插件侧保存到
  `config.json` 后桥接看不到。现在每次请求都重读 `config.json`，改完立即生效。
- **"桌宠不可查"**：版本清单（`version.json`）拉取失败没有重试。现在失败 800ms 后重试一次，
  仍失败就用 6 小时内成功过的清单兜底（标 stale），不再直接报"不可查"。

## [0.6.3] - 2026-10-27

### 优化

- **检查更新不再吃 GitHub API 配额**：优先请求 `github.com/<repo>/releases/latest` 的 302 跳转，
  从 Location 里读版本（不消耗未认证的 60 次/小时配额）；拿不到才退回 API。
  若 redirect 显示"没更新"，才花一次 API 查 tags 复核（防止"只打 tag 没发 Release"被漏掉）。
  多用户同时检查时不会再互相挤爆配额。

## [0.6.2] - 2026-10-27

### 修复

- **"已是最新"其实是查不到**：GitHub API 未认证只有 60 次/小时，被限流时结果不可用，
  而概览在 `pendingCount===0` 时一律显示"已是最新"——用户明明落后两个版本却看到"最新"。
  现在区分三态：有更新 / **部分查不到（带原因）** / 用缓存结果；
- 拉不到最新版本时，**6 小时内成功过的结果兜底**（标 `（缓存）`），不再让检查结果突然变成"不可查"。

## [0.6.1] - 2026-10-27

### 新增

- **Electron 下载支持双源**：默认先 npmmirror（国内快），失败自动退到 GitHub 官方源；
  设置页多一个「GitHub 官方源」按钮，镜像挂了也能手动走官方。
  下载失败时错误里会带两个源各自的失败原因。

## [0.6.0] - 2026-10-27

### 新增

- **语音安装目录可改**（设置 → 语音）：输入框 + 「保存路径」，写 `voicePacks.dir`；
  提示"改完重启桥接、已装的包要手动搬过去"。顺手统一了默认目录：`src/voice-packs.js`
  以前用 `process.cwd()`，桥接 cwd 不同会指到两个地方（表现为"装了却说没装"）。
- **桌宠安装不再靠手抄地址**：
  - 安装包地址默认填官方 latest（`surfpet/releases/latest/download/pet-pack.zip`），不会过期；
  - 「用官方最新版」一键填；
  - **Electron 自动探测**（配置 → 运行时目录 → 常见安装位置），检测到就写进配置；
  - **Electron 一键下载**：约 125MB，从 npmmirror 拉 Electron 45.0.0，解压到
    `~/.dsh/surfcore/pet/runtime/electron-v45.0.0/`，装完自动填路径。
- 「安装」按钮灰着时，旁边直接写"先在下方填安装包地址，按钮才可点"（以前纯灰，用户不知道缺什么）。

## [0.5.8] - 2026-10-27

### 修复

- **换 B站 号被卡死**：原来"已有 self.mid 就不许换号"，导致用户把管理员卡片改成自己的号后，
  扫码永远报「不是当前小肥鱼」——而错误提示又让他去改管理员卡片，形成死循环。
  现在：
  - 勾选「我只有一个 B站 号（主人=小肥鱼）」后，允许把鱼换**成本人这个号**（仍拒绝换成无关的第三个号，防被换人）；
  - QR 弹窗新增「**换号（清除旧凭据）**」：把旧 cookie、对齐表归档到
    `~/.dsh/surfcore/backups/bili-switch-<时间>/`，清掉 `bili.self/owner` 的 mid，然后可重新扫码绑新号；
  - 扫错号的提示改成两条可行动路径（勾同一个号 / 点换号），不再让人去改管理员卡片。

### 测试

- `test-bili-qr-login.mjs` 更新：勾选后换成本人号 → 放行；勾选后换成第三个号 → 仍拒绝。

## [0.5.7] - 2026-10-27

### 变更

- 

## [0.5.6] - 2026-10-27

### 变更

- 

## [0.5.5] - 2026-10-27

### 修复

- **浅色主题下弹窗深底深字**：0.5.1 把更新/安装弹窗固定成深色卡片，但内部文字仍跟主题走
  （浅色主题 = 深字）→ 深底深字几乎看不清。现在弹窗内 `h3/p/label/div/span/li` 一律浅色，
  输入框改深底浅字，`.qbw-hint` 用中灰。

## [0.5.4] - 2026-10-26

### 变更

- 

## [0.5.3] - 2026-10-26

### 变更

- 

## [0.5.2] - 2026-10-26

### 变更

- 

## [0.5.1] - 2026-10-26

### 变更

- 

## [0.5.0] - 2026-10-26

### 变更

- 

## [0.4.8] - 2026-10-26

### 变更

- 

## [0.4.7] - 2026-10-26

### 变更

- 

## [0.4.6] - 2026-10-26

### 变更

- 

## [0.4.5] - 2026-10-26

### 变更

- 

## [0.4.4] - 2026-10-26

### 变更

- 

## [0.4.3] - 2026-10-26

### 变更

- 

## [0.4.2] - 2026-10-26

### 变更

- 

## [0.4.1] - 2026-10-26

### 变更

- 

## [0.4.0] - 2026-10-26

### 变更

- 

## [0.3.2] - 2026-10-26

### 变更

- 

## [0.3.1] - 2026-10-26

### 修复

- **点「一键安装」没任何反应**：原来用浏览器原生 `confirm/prompt` 弹窗，且第一个动作就是请求后端；
  界面里原生弹窗不出、旧后端又直接 400，用户只看到"什么都没发生"。
  现在改成**页面内自绘弹窗**：点下去立刻出现"正在探测 SnowLuma…"，随后显示可勾选的群列表与
  主人 QQ 输入框；点「开始安装」后逐步显示 ✓/✗ 进度，结束显示结果与"需重启 DSH"提示。
- 后端仍是旧版时，弹窗会直接写明"后端还是旧版本：关掉 DSH 再开一次"。

## [0.3.0] - 2026-10-26

### 新增

- **一键安装（全部）**：为了"新用户装完点一下就能用"，把整机装成可用状态：
  1. 安装依赖（`npm install`，已装则跳过）；
  2. 装进 DSH（`setup-dsh.mjs` 注册预设/MCP/bundle，已注册则跳过）；
  3. 生成配置与控制台令牌；
  4. **自动发现 SnowLuma**（读它自己的 `onebot_<uin>.json` 拿端口与 token）并写回配置；
  5. 写入主人 QQ 与白名单（群列表来自 SnowLuma 的 `get_group_list`，**逐个确认后才写**）；
  6. 启动 QQ 桥接；
  7. 可选组件（语音包/桌宠）只报告状态，不自动下载 GB 级内容。
- 安装过程是**异步任务**：设置页「诊断」里显示每一步 ✓/✗ 与耗时细节，失败可单独重试。
- **诊断功能保留**：体检 9 项、路径、备份/恢复、插件与桥接日志都在；另加「只补缺失项」按钮用于轻量修复。

## [0.2.1] - 2026-10-26

### 修复

- **「一键配置」点了没反应**：界面已更新、但 DSH 里跑的还是旧后端，接口回 `400 未知 action`，
  提示被淹没。现在遇到这种情况会直接说人话：「后端还是旧版本：关掉 DSH 再开一次」。

## [0.2.0] - 2026-10-26

### 新增

- **环境体检（设置 → 诊断）**：9 项新手检查，红/黄/绿三档，每项都带"怎么补"：
  Node 版本、统一配置、管理员 QQ、**白名单（最常漏）**、SnowLuma 配置/在线、
  QQ 桥接源码、是否已装进 DSH、控制台令牌。
- **一键配置**：只补"缺的"、绝不覆盖已有值 —— 生成 `config.json`、生成控制台令牌、
  写入管理员 QQ；补齐后提示是否需要重启 DSH。
- 判定规则抽成 `lib/doctor.js`（纯函数），新增 `test-doctor.mjs` 并接入插件测试：
  白名单为空必须红、只有私聊也算配好、没装进 DSH 必须给出 `setup-dsh.mjs` 命令。

## [0.1.1] - 2026-10-26

### 修复

- **B站分享反复发同一条**：`pickShareCard()` 在"6 天内都发过"时回退到整个素材池，且永远取排序第一条，
  导致同一条高分视频每天重发；现在新鲜素材为空时**不发**，要复用必须显式 `allowReuse`。
- **关掉 B站 后分享定时器仍在跑**：分享调度只在桥接启动时读 `biliBridge.enabled`，设置页的
  「启动B站」关不掉它；现在每次触发前按 30 秒缓存读统一配置的 `platforms.start.bili`。
- **分享历史写失败被静默吞掉**：`saveHistory()` 的 `catch {}` 改为打日志——写不进去会让去重永久失效。

## [0.1.0] - 2026-10-26

首个公开版本。

### 新增

- QQ 桥接：39 个 `qq_*` 工具、四种运行模式、会话映射、上线补历史、收尾与潜水
- 记忆系统：可塑性记忆卡（衰减/遗忘/容量告警）+ 全量记忆卡（append-only）
- 角色系统：多角色整包切换、人设卡 + 记忆卡 + B站 行为账本、快照回档
- 目的机制：人格 × 记忆 × 信息 → 目的 → 主动行为；四道闸门（安静时段/每日上限/主人在忙/额度）
- 鱼群守则：QQ 三条"不会" + 急事绕过；B站 评论区名额池 + 强制聚拢
- B站：扫码登录、生物钟、偏好抓取、额度、看视频/打分/评论/动态/私信、34 个命令
- 语音：本地 GPT-SoVITS（8765）+ 云端声音复刻（8767），一套系统两个入口
- 桌宠：五套 Live2D 皮肤、文本/语音对话、气泡回复、专注模式
- Token 管理：全局总额 + 四本账（QQ/B站/其他/总额）、80% 提醒、100% 停手、四道防爆破闸门
- 组件更新：git 快进（本体/语音包）+ 版本清单（桌宠，保留 `data/`）
- 文档：12 篇逐行梳理（约 8,700 行）+ 手把手安装 INSTALL.md

### 安全

- 群友会话工具面 fail-closed；发送必须命中白名单
- 控制台仅回环 + 令牌 + Host/Origin 校验
- 仓库零真实数据：角色卡脱敏、记忆卡空壳
