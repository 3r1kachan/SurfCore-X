# 2026-12-20 零前置 QQ：主路线、契约/协议/界面规划与 Native 离线骨架

## 现象

- 用户 m21279（paraphrased）：对上一轮「仍需 SnowLuma/LLBot 等外部前置」的半成品不接受，要求把「完全不需要前置、项目自身具备完整 QQ 功能」的整条路线做出来，更新雷霆大目标并释放蜂群。
- 现状：`src/qq-runtime/engine.js` 默认后端仍为 `legacy-snowluma`；已有 `external-onebot` / `llbot` 仅是可选外部后端；`src/qq-native/` 此前不存在；没有一份把协议、契约、验收、UI、工期与许可门禁统一起来的路线。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 | Windows x64；阶段不连接真实 QQ / SnowLuma / LLBot |
| SurfCore-X | 3.0.0（未提交工作区，`commits=worktree`） |
| 相关入口 | `src/qq-runtime/engine.js`、`src/runtime/main.js`、`plugins/SurfCore-X/lib/qq-backend-api.js`、`desktop/renderer/qq-bridge*` |
| 设计文档 | `docs/plans/qq-native-master-roadmap.md`、`qq-native-contract-and-acceptance.md`、`qq-native-protocol-design.md`、`qq-native-qqbridge-ui.md`、`docs/reviews/qq-direct-protocol-evidence.md` |

## 根因

- 没有「零前置」的统一目标与拆解：此前 Phase 1 把 LLBot 当外部 OneBot 进程，用户需要自行安装、启动并提供 Auth Token；SnowLuma 也仍是默认 legacy 后端。实现与目标之间缺少主路线，导致每轮只完成局部可选后端。
- 没有把「不依赖 SnowLuma」拆成可验收的契约：现有 `core.health()` 会把没有真实登录/传输的空壳判为健康；能力表分散在 `capabilities/llbot/engine-bot`，调用面（主运行时/console/插件/MCP）仍可能绕过门面；缺少统一失败语义 `{ok:false,code,error,hint,retryable}` 与结果未知语义。
- 没有离线可测试的 Native 骨架：协议本身不能在没有平台许可与真实设备/签名的情况下直接开工；需要先把 worker/IPC、状态机、凭据存储边界、能力声明与 mock 协议纵切做出来。
- 许可与真实接入存在硬门禁：SnowLuma 原生组件按其 EULA 不可打包/再分发；Lagrange.Core 无根 LICENSE，LagrangeGo AGPL-3.0，LLBot 主仓 GPL-2.0 且直连/注入需 `auth.luckylillia.com` Auth Token，签名服务依赖官方 NTQQ `wrapper.node`。不能在未获用户确认与合法可签名路径前宣称个人 QQ 全量可用。

## 完整逻辑（给用户看的那一遍）

- **链路**：主路线文档 `docs/plans/qq-native-master-roadmap.md` 定义 12 模块、Phase 0/1 离线底座 → Phase 2 真实协议可行性 Gate（需 D1 拍板）→ Phase 3–5 P0/P1/P2 对等 → Phase 6 GA。契约文档细化 80 项验收（P0 43 / P1 22 / P2 15）与 GAP-01..16；协议设计文档给出「随包 Node 22 worker + QQRuntimeCore SPI」及六步离线路径；UI 设计文档给出「原生登录与维护页面 + 兼容后端高级控制台」。Artefacts：`src/qq-native/{capabilities,protocol,session,backend,index}.js` 共同构成 `NativeQQBackend` 离线骨架；`NativeQQBackend` 继承现有 `BackendAdapter`，`MockNativeProtocolDriver` 驱动二维码状态机与 P0 10 个动作（`get_login_info`、`get_status`、`get_version_info`、好友/群/群成员列表、群信息、私聊/群/通用发送），不访问真实网络、不启动子进程、不读写用户目录。
- **机制**：Native 层面把「能力声明/探测/权限」「凭据存储」「登录状态机」「结果失败结构」「写账本」从 UI 和旧桥接中剥离；能力三态（supported/unknown/unsupported）在调用前门控，未知动作拒绝；二维码状态机只有 `waiting_scan → scanned → confirming → online`，过期/取消是终态，不能静默换码；写动作超时返回 `RESULT_UNKNOWN` 不自动重试；R2/R3 动作需一次性确认 token。主路线把 W1–W12 的早期工作限定在离线可验证范围（G0/G1），真实登录作为 G2 Go/No-Go 门禁。
- **爆炸半径**：本批新增 `docs/plans/*`、`docs/reviews/*`、`src/qq-native/*`、`scripts/test-qq-native-skeleton.mjs` 与 `scripts/test-audit.mjs` 登记；不修改 `src/runtime/main.js`、`engine.js`、默认配置或用户数据，因此现有 SnowLuma/LLBot/QQ 行为不变。未来接入真实协议会涉及玩家 QQ 账号、设备信息、签名服务与许可；在 D1/D2 与 D3 决定前不得默认启用 native，不得自动安装/打包外部专有组件，不得逆向前置防护。
- **取舍**：① 路线 A「自研直连协议为核心，外部 LLBot/SnowLuma 仅可选兼容」对比路线 B「以 LLBot 作为默认底座」：选 A 为主路线（对用户目标零前置、自主可控，且允许后续按许可选用）；LLBot 仍作兼容后端与可选的过渡验证，不捆入默认依赖。② 真实协议是否推进设 G2 可行性门禁：先做离线底座与真实协议 PoC 取证，拿到合法签名/许可后 Go，否则保持 experimental/offline，不能虚报默认可用。③ UI 保留 SnowLuma 高级控制台在「兼容后端」下，原生模式不展示 SnowLuma 登录门控或假扫码，避免功能割裂与误导。
- **生效与重启**：文档立即生效；`src/qq-native/*` 尚未被 `engine.js` / `qq-backend-api.js` / QQ 桥接页导入，运行时不改变；`node scripts/test-qq-native-skeleton.mjs` 只做离线单测。后续接线点：`src/qq-runtime/engine.js` 的 `resolveQQBackend`/构造逻辑、`src/qq-runtime/engine-bot.js`、`src/qq-runtime/index.js` 导出、`plugins/SurfCore-X/lib/qq-backend-api.js` 的 `supportedBackends`、`desktop/renderer/qq-bridge` 后端模型。接线后需重启宿主/重建渲染包。

## 修法

- 文档：`docs/plans/qq-native-master-roadmap.md`（499 行主路线 W1–W32、G0–G7 门禁、D1–D10 决策、R01–R15 风险）；`docs/plans/qq-native-contract-and-acceptance.md`（80 项验收、P0 43 项、GAP-01..16 代码位置）；`docs/plans/qq-native-protocol-design.md`（worker/IPC、后端 SPI、六步离线、真实接入条件）；`docs/plans/qq-native-qqbridge-ui.md`（10 页签设计、接口草案、未决项）；`docs/reviews/qq-direct-protocol-evidence.md`（Lagrange.Core/LagrangeGo/LLBot 等许可与签名证据、评分 A/B/C、PoC 门禁）。
- 代码骨架：`src/qq-native/capabilities.js`（P0 10 动作、3 事件、错误码）、`protocol.js`（`ProtocolDriver` 契约 + `MockNativeProtocolDriver` 二维码状态机与延迟/失败注入）、`session.js`（`NativeQQSession` 生命周期、内存凭据存储、会话管理器）、`backend.js`（`NativeQQBackend` 继承 `BackendAdapter`、P0 动作实现）、`index.js` 导出。
- 测试：`scripts/test-qq-native-skeleton.mjs`（17/17）；不改已有 runtime 文件；`scripts/test-audit.mjs` 登记 `test-desktop-appearance.mjs`、`test-desktop-ui-state.mjs`、`test-renderer-grid-snap.mjs`、`test-desktop-qqbridge-shell.mjs`、`test-qqbridge-model.mjs`、`test-qqbridge-ui-render.mjs`、`test-snowluma-manager.mjs`、`test-snowluma-host-control.mjs`、`test-snowluma-host-unify.mjs`、`test-snowluma-embed.mjs`、`test-qq-native-skeleton.mjs`、`test-qq-engine.mjs`、`test-qq-engine-bot.mjs`、`test-qq-runtime.mjs`。
- 回滚：删除本批新增文档、`src/qq-native/*`、`scripts/test-qq-native-skeleton.mjs`，并从 `scripts/test-audit.mjs` 移除对应登记即可；不涉及用户状态或默认配置变更。

## 验证

- `node scripts/test-qq-native-skeleton.mjs`：17 passed, 0 failed（Mock 延迟注入、二维码状态机、过期/取消、能力门控、P0 动作、无真实网络/子进程/用户目录访问、无 `appRoot` 写）。
- `node scripts/test-qq-runtime.mjs` 290、`test-qq-engine.mjs` 70、`test-qq-engine-bot.mjs` 5、`test-qq-sdk-decouple.mjs` 通过（既有回归未破坏）。
- `node scripts/test-audit.mjs` → **112/112 scripts passed**（exit 0；新增 14 套登记后复跑）。
- 未验证：真实 QQ 登录/二维码/协议包；任何真实网络/签名；D1 用户拍板；Phase 1 之后与 `engine.js`/QQ 桥接页的真实接线；真实 Electron/QQ/SnowLuma。

## 遗留 / 后续

- 按主路线 W1 派发零依赖契约底座：`qq.enabled` 真闸门、真实 `health`、`resolveQQBackend` 接线 native（默认仍非 native）、统一调用面、确认 token、发送账本、DPAPI 凭据存储与脱敏；后续阶段需用户 D1–D10 决策与真实协议许可/签名门禁。
- 文档、测试登记、便携包与 D/E 同步见本批 `docs/RELEASE-QUEUE.md` 与 `docs/HANDOFF.md`。
