# 案例索引（每次修 bug 都要在这里留一条）

> 规矩：**修完一个 bug，必须写一份 case 记录并在此登记**（模板见 [`_TEMPLATE.md`](_TEMPLATE.md)）。
> 目的：下次遇到相似现象能直接搜到「当时怎么定位、怎么修的、怎么验证的」，
> 而不是从头再猜一遍。只写结论不算记录，至少要有：现象、根因、修法、验证、影响面。

| 日期 | 案例 | 一句话 | 版本 |
| --- | --- | --- | --- |
| 2026-12-20 | [内置 LLBot 底座、四页签「人格」与 Tidal X 标识](2026-12-20-llbot-builtin-ui-logo.md) | 内置 LLBot v9.0.13 CLI（GPL-2.0，`desktop/vendor/llbot/cli`）+ `desktop/host/llbot.mjs` 自动拉起/停止/日志/状态/`/desktop/llbot/*` API（同源、409、结构化 code/hint、端口 3080+20）；新装默认 `qq.backend:"llbot"`、`qq.enabled:true`、`autoStart:true`，旧配置仍兼容 legacy-snowluma；QQ 桥接页内置面板显示状态/启动停止重启/打开 WebUI/插件与 Auth Token 提示；顶部四页签「主页面 / 人格 / QQ桥接 / 设置」、人格含角色+目的、设置移除陪伴/角色/目的并修 12px 边距与四等分滑块；Tidal X Logo（SVG/多尺寸 ICO/PNG/favicon、顶栏 `brand.js`、窗口 icon、`patch-exe-icon` 7 帧）；`test-desktop-llbot` 13/13、`test-qqbridge-llbot-ui` 465、`test-client-parts` 22、全量 audit 124/124；未真机启动 Electron/真实 LLBot 进程与 QQ 登录 | 待发布 3.0.0 |
| 2026-12-20 | [动画程度滑块 + 主题切换动效增强](2026-12-20-motion-intensity.md) | `appearance.js` 新增 `motion` 0–100（默认 65，分档关闭/低/中/高/极高）与 `motionProfile`；`applyAppearance` 写 `data-sc-motion`/`--sc-motion-power`/`--sc-motion-speed`；主题过渡升级为光洗+旋转光球+扫光+扩散光环+根节点呼吸；个性化页新增「动画效果」滑块与「预览主题过渡」按钮；全站入场/悬停/卡片/QQ桥接/设置动效随强度缩放、0 档与 reduced-motion 全停；`test-desktop-appearance` 与 `test-desktop-qqbridge-shell` 更新；无头 Edge 实测通过；全量 audit 123/123 | 待发布 3.0.0 |
| 2026-12-20 | [主题切换动态过渡 + 自定义主题色/增强色](2026-12-20-theme-motion-colors.md) | `appearance.js` 增加 `themeColor`/`accentColor`（`#RRGGBB` 校验、小写化、`themeTokens` 覆盖、非法抛 `appearance.invalid-color`）；`applyAppearance` 按 WeakMap 签名变化播放 `sc-theme-wash` 光洗 + 扫光 + 520 ms 过渡（`prefers-reduced-motion` 降级）；`personalization.jsx` 「主题配色」双 `<input type="color">` 色盘与「跟随风格」；`test-desktop-appearance` 扩展；全量 audit 123/123 | 待发布 3.0.0 |
| 2026-12-20 | [W1 / Phase 0：零前置 Native QQ 契约底座、闸门、安全与离线内核](2026-12-20-qq-native-w1.md) | `contract.js` v1（58 错误码/52 动作/配置 schema、`isQQEnabled`/`qqDisabledResult`）；`qq.enabled` 真闸门；SDK 改 optionalDependencies + `patch:snowluma`；core 三态能力/health TTL；`server.js` GET 只读/最小 `/health`/adminToken；native worker/supervisor/IPC、DPAPI store、policy 账本/限流/重试、登录状态机、codec、cleanroom/journey（6/12 pending）、QQ 桥接 native 空态；native 仅离线 stub（`healthy:false`/`online:false`），默认仍 `legacy-snowluma`；全量 audit 123/123；真实协议未做 | 待发布 3.0.0 |
| 2026-12-20 | [桌面视觉个性化（亮/暗/系统、三套预设、模块自定义、网格与分区缩进）](2026-12-20-visual-personalization.md) | 新增 `appearance.js`/`personalization.jsx`：亮/暗/跟随系统、简约/亚克力/液态毛玻璃预设、模块 `kind:'appearance'` 安全 token 契约；`layout-grid.js` 网格 24–240px、每分区 1–300% 缩进（默认 10%）；`ui-state` 独立 `appearance` v1 原子合并 + localStorage 兜底；`test-desktop-appearance`、`test-desktop-ui-state` 18、`test-renderer-grid-snap` 7、`test-qqbridge-llbot-ui` 317；`test-audit` 112/112；未做真实 Electron 目视 | 待发布 3.0.0 |
| 2026-12-20 | [零前置 QQ：主路线、契约/协议/界面规划与 Native 离线骨架](2026-12-20-qq-native-roadmap.md) | 5 份规划/调研文档（主路线 W1–W32/G0–G7、80 项验收、协议设计、QQ 桥接页 10 页签、直连协议取证）；新增 `src/qq-native/{capabilities,protocol,session,backend,index}.js` 离线 Mock 骨架与 `test-qq-native-skeleton` 17/17；**未接 runtime/引擎/UI、未触真实 QQ/网络**；默认仍 `legacy-snowluma`；`test-audit` 登记后 112/112 | 待发布 3.0.0 |
| 2026-12-20 | [LLBot 外部 OneBot 11 后端（Phase 1）、QQ 桥接后端切换与向导、能力账本与 SDK 解耦](2026-12-20-llbot-phase1.md) | 新增 `src/qq-runtime/llbot.js`（显式 37 supported / 8 disabled）、`capabilities.js` 三态能力账本、`engine`/`engine-bot` 与主运行时按需加载旧 SnowLuma SDK；插件 `GET/POST /dsh-surfcore/api/qq-backend` + `/qq-backend/test`；QQ 桥接页顶部切换后端并有 LLBot 向导（发现/6 字段/测试连接/保存，不启动不下载，保存后需重启桥接）；文件/控制台失败统一 `code/error/hint`、能力拒绝返回 409 且不累计发送故障、`/api/status` 暴露 `capability` 与 `lastCapability*`；`test-llbot-backend` 60、`test-qq-capabilities` 193、`test-qqbridge-llbot-ui` 317、`test-audit` 98/98；默认仍 `legacy-snowluma`，去 SnowLuma 前置的完整等价协议能力仍未完成 | 待发布 3.0.0 |
| 2026-12-19 | [桌面三页签、QQ 桥接页与 SnowLuma 可选后端（含布局跨启动继承、内嵌官方 WebUI）](2026-12-19-qqbridge-snowluma.md) | 顶栏「主页面 / QQ 桥接 / 设置」三页签；Pills 搬到主页面；QQ 桥接页 8 子页签 + 四段状态带，SnowLuma 公开 API 代理（token 仅宿主内存）、单飞生命周期、`WebContentsView` 内嵌官方 WebUI；布局服务端 `desktop/ui-state` + localStorage 兜底；`build-portable` 补齐 `preload.cjs`/`embed-snowluma.cjs`；16 组测试 + audit 94/94；zip 202,783,571 字节 / 5,700 条目；E 4897、D 789 文件同步 0 差异（用户 config/state 保留）。**未含**：不依赖 SnowLuma 的内置 QQ 协议后端（顺延到明天） | 待发布 3.0.0 |
| 2026-12-19 | [桌面控制台动态视觉交互增强（主页面 + 设置页 + 插件设置 CSS）](2026-12-19-dynamic-visual.md) | `index.html` 追加纯 CSS 动态样式（tabs 滑块、毛玻璃顶栏/仪表盘条、卡片/列表/弹窗错峰入场、hover/按压/焦点反馈、80px 网格覆盖层展开、reduced-motion 降级）；`main.jsx` 加 `data-active`；`dashboard.jsx` 加 `animationDelay`；插件 `00-core-base.js` 追加 `qbw-*` 动效并同步 `manifest.json` 行号（22 片 / 7134 行）；`test-client-parts`/`test-console-static`/`test-renderer-grid-snap`/audit 94/94 通过，无头 Edge 冒烟 `exceptions=[]` | 待发布 3.0.0 |
| 2026-12-19 | [仪表盘 16px 网格吸附（拖动/缩放结束磁吸 + 拖动时显示网格）](2026-12-19-dashboard-grid-snap.md) | 新增 `desktop/renderer/layout-grid.js` 的 `snapRect`（x/y/w/h 就近 16 倍数、最小 288×144、不越界）；`dashboard.jsx` 拖动/缩放结束与 lost-capture 调 `snapCard`，自动排布/补位/添加分区同样吸附；`.sc-grid.is-layout-active` 显示 16px 淡网格；`test-renderer-grid-snap` 7/7、audit 94/94 | 待发布 3.0.0 |
| 2026-12-19 | [桌面主页面仪表盘、设置页签、模块主页面分区与 SnowLuma 自动管理](2026-12-19-dashboard-home.md) | 新增只读仪表盘聚合 `GET /dsh-surfcore/api/dashboard` + 桥接 `/api/dashboard/qq` + QQ 群通知 ack；桌面渲染重写为「主页面 / 设置」双页签（拖动/缩放/增删布局 + 模块分区）；`desktop/host/snowluma.mjs` 自动发现/拉起/退出只杀自己拉起的 SnowLuma；`test-dashboard`/`test-module-sections`/`test-snowluma-manager` 通过、audit 94/94；dist 待 lead 重建 | 待发布 3.0.0 |
| 2026-12-19 | [QQ 流量统一走 QQEngine（legacy / external-onebot / mock）](2026-12-19-qq-engine.md) | 新增 `src/qq-runtime/engine.js` 门面，桥接/运行时与两个 MCP 的 SnowLuma HTTP 直连接入统一入口；默认 legacy 行为不变，失败带 `code/error/hint`；test-qq-engine 70/70、test-qq-runtime 290/290、audit 94/94 | 待发布 |
| 2026-12-19 | [脱离 DSH 独立运行：本地 Agent（src/agent）与独立模式接线](2026-12-19-standalone-local-agent.md) | 新增本地 OpenAI 兼容 agent、MCP 工具管理与 `LocalAgentClient`（替代 `NodeApiClient`，`SURFCORE_AGENT_LOCAL=1` 或 `cfg.agent.enabled`）；配置/UI/数据根/打包自检配套；冻结前补 QQEngine 主循环/engine-bot 适配、错误 `reason.message` 兜底、宿主真实端口注入。19:29–19:31 审计修复轮：`/config` 脱敏 + 同为一份 `config.json` 的补丁合并（不互相覆盖）、`/api/status` 的 `dshBaseUrl` 取实际生效地址、dataDir 优先 `SURFCORE_DATA_DIR`、缺 `node.exe` 弹窗（不退出）、`dshMode` 取数、独立模式退出停桥防孤儿；新增 `test-standalone-fixes`（16 ✓），7 文件 `node --check`、store/admin-config/config-migrate/apply-wiring/host-smoke/bridge-status/audit 94/94 全过；最终便携构建 19:40:41 exit 0：zip 202,621,697 字节，源码↔dist↔E 11 文件哈希一致。未实测：真实 Electron/模型 SSE/QQ 端到端、`test:regressions` 全量、真实隐私扫描；已知残余：B站生物钟/自动化、/model-options、install/diagnose、pet-chat 未独立适配 | 待发布 3.0.0 |
| 2026-12-19 | [顶部快捷开关改由插件 app 接口动态提供（补上 MC 操控）](2026-12-19-app-switches.md) | manifest `app.switches` + `/app/modules` 顶层 `switches`，桌面端只按接口渲染；MC 未启用也显示并给出启用路径 | 待发布 3.0.0 |
| 2026-12-19 | [桌面控制台内容贴边、没有左右边距](2026-12-19-desktop-padding.md) | 桌面壳 .sc-main 缺 padding，补 `padding:0 22px 24px`（E 副本同步重启） | 待发布 3.0.0 |
| 2026-12-19 | [便携包 exe 启动报 ERR_MODULE_NOT_FOUND index.js](2026-12-19-portable-electron-entry.md) | 打包脚本把根 package.json 拷到 resources/app 覆盖了 Electron 壳的 main 声明；从拷贝清单去掉根 package.json | 待发布 3.0.0 |
| 2026-12-19 | [watchdog-silent.vbs 每 5 分钟弹「缺少对象: 'sh'」](2026-12-19-vbs-encoding-fix.md) | 去硬编码时 VBS 被写成 UTF-8 无 BOM，WSH 解析失败；改回 UTF-16 LE BOM（dev/D/E 三处同步） | 待发布 3.0.0 |
| 2026-12-19 | [独立桌面应用与 3.0.0 便携打包](2026-12-19-desktop-300.md) | 新增 Electron 桌面壳（顶栏四胶囊按模块显隐）与 `GET /dsh-surfcore/api/app/modules`；去路径硬编码；便携包已构建冒烟，全量回归通过（privacy-scan 失败为基线既有 + desktop 误报） | 待发布 3.0.0 |
| 2026-12-19 | [全插件审计：状态栏反馈、配置原子校验、一级记忆并发与停止兼容](2026-12-19-plugin-audit-regressions.md) | 修复状态栏业务失败反馈、配置原子校验、一级印象并发/损坏文件、入群提醒重试，以及已移除桌宠导致的一键停止失败 | 待发布 |
| 2026-12-18 | [彻底删除 QQ 黑话学习功能](2026-12-18-remove-slang-learning.md) | 删除 `slang-learner.js`、学习者会话、`/api/slang*`、`qq_slang_*` 工具、`slang.*` 配置与提示词、`slang` 配置块与全部 UI 入口；`withTimeContext` 与判官收集器保留迁移 | 待发布 |
| 2026-12-18 | [QQ 拓展提示词注入 + 入群申请巡检 + 沉睡前观察默认 12 秒](2026-12-18-qq-extra-prompt-presleep.md) | `qq-extra-prompt-qq.md` 由模块动态生成、桥接每轮唤醒注入；管理员群自动巡检入群申请并静默提醒主人；`preSleepWaitMs` 默认 300000→12000 | 待发布 |
| 2026-12-12 | [桥接运行时接线修复](2026-12-12-bridge-runtime-wiring.md) | 恢复模块拆分后的启动、控制台、唤醒及发送依赖，并加入入口与隔离回归验证 | 待发布 |
| 2026-12-12 | [阶段 8：测试门禁（三层 + 一条命令 + 禁止项）](2026-12-12-refactor-8-test-gate.md) | `unit/contract/e2e` 分层 + `npm run verify` + `hint` 出口兜底 + 私有路径静态检查（真抓到 mcp-fs 文案） | 待发布 2.0.0 |
| 2026-12-12 | [阶段 7：配置/状态有了版本号，迁移只跑一次](2026-12-12-refactor-7-config-migrate.md) | `config.json` 加 `schemaVersion`、`sessions.json` 加 `version`，首读迁移 + 备份 + 幂等；「全部参数」改 schema 表单（40 条登记） | 待发布 1.2.0 |
| 2026-12-12 | [阶段 6：共享会话不再每次重启失忆](2026-12-12-refactor-6-shared-session.md) | `sharedMode()` 提到启动审计之前；快照带 `scope`；收尾只碰本 key；配额按 key 保留（记账天然全局） | 待发布 1.2.0 |
| 2026-12-12 | [refactor-5-selfcheck](2026-12-12-refactor-5-selfcheck.md) | 阶段 5.3/5.4：模块自检端点 + registerTool 契约 |
| 2026-12-12 | [阶段 4：前端 6889 行切成 21 片语义化源码](2026-12-12-refactor-4-client-parts.md) | `lib/client.js` 是构建产物，源码在 `lib/client/parts/`（21 片 ≤400 行）+ `build-client --check` 门禁 | 待发布 1.2.0 |
| 2026-12-12 | [阶段 3.5：main() 切出去，闸门 G3 达成](2026-12-12-refactor-3-5-runtime.md) | `bridge.js` 10401→**22 行**；`runtime/helpers.js`(1906) + `runtime/main.js`(8604)；可变绑定不能走 ESM import | 待发布 1.2.0 |
| 2026-12-12 | [阶段 3-9：控制台路由域搬出 main()](2026-12-12-refactor-3-9-console.md) | 4782 行路由域成 `src/bridge/console.js`（297 个 getter）；`bridge.js` 14949→10401；抓出 46 个误判依赖与两块孤儿常量 | 待发布 1.2.0 |
| 2026-12-06 | [上游 v0.8.9 移植 B2/B7/B9/B8](2026-12-06-upstream-port-b6-b9.md) | 灌水分窗、DSH 健康自检（默认不重建会话）、`/api/billing` 七天账单、记忆第二引擎（未就绪回落关键词） | 待发布 1.1.0 |
| 2026-12-06 | [上游 v0.8.9 移植 B1–B5](2026-12-06-upstream-port-b1-b5.md) | 群分层唤醒 + 短指令过滤 + 离线补发 + 模型跟随 DSH + 上下文快照；14 条上游测试全绿 | 待发布 1.1.0 |
| 2026-11-29 | [模块化第二版：功能物理搬出内核](2026-11-29-modules-physical-move.md) | 5 类功能搬进 `modules/builtin/*/feature.js`，内核 4165→3350 行；`routeTop` 接管根路径；停用即 409 + 工具 denied | 待发布 0.8.0 |
| 2026-10-31 | [Phase 0A 上下文/成本遥测](2026-10-31-context-telemetry.md) | 只测量：唤醒/模型/工具/prompt 分段；不改行为 | 待发布 |
| 2026-10-31 | [人格卡分层](2026-10-31-persona-layers.md) | 核心/日常/场景；QQ群聊/私聊/B站/桌宠；手动编辑、预算与快照 | 待发布 |
| 2026-10-31 | [一键启动 SurfCore-X + 一键停止](2026-10-31-one-click-launch-stop.md) | QQ/B站/桌宠/语音多选；语音本地/云端；每项结果与停止；状态统一 | 待发布 |
| 2026-10-30 | [语音包被误放进 zip 自动更新](2026-10-30-voice-pack-no-auto-update.md) | 语音包没有 package.json/清单 → 从自动更新移除，改语音页手动重新导入 | 待发布 |
| 2026-10-30 | [SnowLuma 断线时主动唤醒空烧](2026-10-30-snowluma-channel-gate.md) | 唤醒前查发送通道；断开/连续失败不创建 DSH 会话；L2 事件 + 建议 | 待发布 |
| 2026-10-30 | [闸门事件中心 + 单轮 L3 止血](2026-10-30-gate-events-turn-guard.md) | 重复 compress / 步数 / 回合内额度到顶 → cancel-only + 直接通知；L0-L3 事件中心 | 待发布 |
| 2026-10-30 | [插件冲突体检](2026-10-30-plugin-compat-check.md) | 第三方 compress 被 QQ 白名单拒 → 只读体检报工具/压缩冲突；未知插件标 unknown | 待发布 |
| 2026-10-29 | [设置称呼「弥叭」仍叫管理员](2026-10-29-admin-display-name-projection.md) | QQ 投影只写 ownerQQ，桥接兜底把「管理员」当称呼 → 完整投影 + 空串兜底 | 待发布 |
| 2026-10-29 | [原生浏览选中文目录后导入报不存在](2026-10-29-browse-chinese-path.md) | PowerShell stdout GBK 被 Node 当 UTF-8 → 路径乱码；改 UTF-8 临时文件 | 待发布 |
| 2026-10-29 | [云端参考音频“下载”没反应](2026-10-29-cloud-sample-download.md) | 接口 200 但 `<a target=_blank>` 被宿主拦 → fetch+Blob，加「打开所在目录」 | 待发布 |
| 2026-10-29 | [语音包离线导入](2026-10-29-voice-pack-offline-import.md) | 只有“改安装目录”且静默失败 → 校验/复制/备份/回滚/结构化错误，本地+云端 | 待发布 |
| 2026-10-29 | [提问回答无身份来源 + 特权操作无审计](2026-10-29-owner-question-audit.md) | question 不读 isOwner、DSH 单选不许 selected+custom → custom-only；7 类主人审计 | 待发布 |
| 2026-10-29 | [SnowLuma 装在自定义目录检测不到](2026-10-29-snowluma-detect-manual-path.md) | 检测只猜固定目录 + 手动入口藏在 QQ 页 → 概览加「浏览…」，路径归一 | 待发布 |
| 2026-10-29 | [云端语音包凭据不能随包分发](2026-10-29-voice-cloud-credentials.md) | 安装包复制 example 时会带上开发者的火山 AppID/AccessKey → 新装一律清空、强制自填 | 待发布 |
| 2026-10-28 | [更新导致 DSH 硬崩](2026-10-28-update-crash.md) | 进程内覆盖自己的安装目录 → 宿主被终止（0xFFFF7003） | v0.6.12 |
| 2026-10-28 | [本地语音装完不可用（位置/import/工具）](2026-10-28-voice-pack-layout-and-imports.md) | 归档解压落点、jieba_fast、MCP 工具快照 | v0.6.22 |
| 2026-10-28 | [语音包卡在依赖安装 50 分钟](2026-10-28-voice-install-stuck-deps.md) | 依赖阶段无百分比、无耗时、无取消、pip 走官方源 | v0.6.21 |
| 2026-10-28 | [语音安装没有进度条](2026-10-28-voice-progress-lost.md) | 每请求新建服务实例，安装进度被请求生命周期吞掉 | v0.6.20 |
| 2026-10-28 | [点更新没反应，版本不变](2026-10-28-update-helper-never-runs.md) | Electron 宿主 spawn .mjs 静默退出，助手从未执行 | v0.6.19 |
| 2026-10-28 | [语音包装完不可用（嵌套/启不动/停不掉）](2026-10-28-voice-pack-install-start.md) | flatten 判定看 config.toml、bat 里 pause、stop 假设单对象 | v0.6.18 |
| 2026-10-28 | [桌宠安装一直无效（无报错）](2026-10-28-pet-install-silent-fail.md) | 只认根目录 package.json + 失败残留被安全闸拦 + 报错不显眼 | v0.6.17 |
| 2026-10-28 | [语音包「安装完成」但只有 490KB](2026-10-28-voice-install-false-complete.md) | 前端谎报完成 + 后端无完整性校验 + 只读属性 | v0.6.13 |
| 2026-10-28 | [语音包「装了却说没装」](2026-10-28-voice-pack-not-detected.md) | 包在别的目录（旧 cwd 默认）→ 只认一个目录 | v0.6.10 |
| 2026-10-28 | [本地语音包默认音色 503](2026-10-28-voice-default-voice-missing.md) | `voices/`、`voicepack/` 被 .gitignore 排除，没随包分发 | v0.6.8 |
| 2026-10-28 | [SnowLuma 一直检测不到](2026-10-28-snowluma-detect.md) | 填根目录时取了 dirname，候选全错 | v0.6.11 |
| 2026-10-27 | [桌宠 125% 缩放拖动漂移](2026-10-27-pet-drag-drift.md) | `setPosition` 在缩放屏上让窗口每帧变大 | 桌宠 v0.2.3 |
| 2026-10-27 | [桌宠拖拽永不结束](2026-10-27-pet-drag-never-ends.md) | 指针离开窗口后收不到 `pointerup` | 桌宠 v0.2.1 |

> 更早的坑（更新检查误报、主题对比度、桌宠数据被删等）见 [`../PITFALLS.md`](../PITFALLS.md)；
> 那份是"按坑记"，这里按"按 bug 记"，两者互补。
