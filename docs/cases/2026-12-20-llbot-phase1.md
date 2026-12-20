# 2026-12-20 LLBot 外部后端接入向导、能力账本与 SDK 解耦（Phase 0/1）

## 现象

- 用户原话（m19860）：「另外呢我发现它还是需要以 snowluma 为前置，我说了把 snowluma 的功能整合进去」；随后（m20588）：「那就自己写一个呗，但是要具备能与 snowluma 一样的功能，不然可能会产生功能割裂」；并明确（m20716）先上 GitHub 找现成开源底座「还原成 snowluma 的功能」。
- 复现：3.0.0 的 QQ 桥接页只有 SnowLuma 面板；`qq.backend` 虽能填 `external-onebot`，但没有驱动/发现/探测/配置入口；没有任何非 SnowLuma 后端可在外层 GUI 里选、配、测。
- 影响面：想脱离 SnowLuma 前置的用户无法在应用内配置外部 QQ 协议后端；SDK 静态导入让「不装 SnowLuma」时在启动/导入阶段就失败；能力拒绝未带 `code/hint` 时，用户只看到泛化失败，且旧账本会把能力拒绝误算为通道故障并暂停唤醒。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 / DSH 版本 | Windows 11（Asia/Shanghai）/ DSH 0.2.1-rc.2（desktop profile） |
| SurfCore-X 版本 | 3.0.0（编辑会话，工作区未提交，不 bump） |
| 安装方式 | 开发仓库 `_dev/surfcore`（plugins/surfcore 为指向 plugins/SurfCore-X 的 Junction） |
| 其它相关版本 | 开发 Node v24.21.0；便携包 Node v22.24.0；SnowLuma 2.2.1（可选）；LLBot v9.0.13（外部，GPL-2.0，未打包、未启动） |

## 根因

- 引擎门面（`src/qq-runtime/engine.js`）的 `buildQQBackendOptions` 只认识 `legacy-snowluma` / `external-onebot` / `mock`；外部 OneBot 后端没有 LLBot 的配置发现与能力声明。
- `src/qq-runtime/engine-bot.js:21-32` 的 `timeoutOpts` 丢掉 `allowUnknown`/`probe`；`src/runtime/main.js` 的 `noteSendFailure` 把能力拒绝与通道故障记在同一个连续失败计数里。
- T0 前 `src/runtime/main.js`、`src/runtime/helpers.js`、`src/bridge/console.js`、`src/bridge/voice.js` 静态导入 `@snowluma/sdk`，没有 SnowLuma 依赖时模块加载即失败。
- QQ 桥接页（`desktop/renderer/qq-bridge.jsx`）只有 SnowLuma 一套数据与文案；插件侧没有 `/qq-backend` 的查询、保存、只读测试路由。
- 为什么之前没发现：旧测试/开发机始终装了 SnowLuma，`qq.backend=external-onebot` 路径没有真实驱动与界面覆盖；能力门控只在 qq-runtime 单测里做，没有验证错误在发送链/插件 API/诊断中是否仍可见。

## 完整逻辑（给用户看的那一遍）

- **链路**：桌面渲染 `desktop/renderer/qq-bridge/backend.jsx` 发请求 → `desktop/host/server.mjs` → 插件 `plugins/SurfCore-X/lib/index.js`（`/dsh-surfcore/api/qq-backend*`，index.js:3160-3164）→ `lib/qq-backend-api.js` → `discoverLLBot`/`testLLBotConnection`（`src/qq-runtime/llbot.js`）→ `saveQqConfig`（只写配置）。运行期 `src/runtime/main.js` → `createQQEngine` → `buildQQBackendOptions`（`llbot` 只传显式能力与 `disabledActions`）→ `ExternalOneBotBackend`（HTTP 动作 + WS 事件）→ 用户自装/自启的 LLBot 外部进程 → QQ。测试侧 `scripts/test-llbot-backend.mjs` 用 127.0.0.1:0 假 OneBot 服务器，不触网。
- **机制**：LLBot 是外部进程，本程序只做发现、配置保存、只读探测与能力白名单；`qq.backend` 保存不热切换、不自动启动 LLBot（GPL-2.0 + Auth Token + 原生保护决定其必须是用户自装外部进程）。发现顺序固定 `qq.llbot` 显式 > 环境变量 > 常见数据目录（读取 `instances/*/plugins.json` 的 `plugin-onebot11` 启用 `http`/`ws` 端点与 `settings.json.webui`）；token 只以 `tokenConfigured` 暴露，输入支持掩码保留/null 清空。能力账本三态：supported/unknown/unsupported；`disabledActions` 即使调用方传 `allowUnknown` 也拒绝；LLBot 未声明动作保持 unknown。测试连接只读调 `get_login_info/get_status/get_version_info`，草稿不落盘；能力拒绝只写 `lastCapabilityError*`，不累计通道故障、不暂停唤醒；发送链与插件 API 必须把 `code/error/hint` 透传到界面。
- **爆炸半径**：进程数：桌面宿主 + 可选 QQ 桥接 + 外部 LLBot/QQ（本程序不启动 LLBot）；读者：QQ 发送主链、console HTTP、MCP safe 入口、Dashboard/QQ bridge UI、插件 API。碰用户数据：只在用户点保存时写 `config.json` 的 `qq.backend`/`qq.llbot`；token 不落日志不回显；不花钱、不触外网（测试全离线）。风险等级：中（涉及发送主链错误分类与能力门控，故加了显式失败可见测试）。
- **取舍**：A 内置打包 LLBot（否决：GPL/VMProtect/Auth Token 仍是新前置，且增加体积与合规风险）；B 自研 QQ 协议（延后：协议/风控/时间成本最高，已有 `docs/plans/self-hosted-qq-protocol.md`）；C 外部 LLBot 驱动 + 原生接入向导（采用：用户自装自启、本程序发现/配置/探测/能力门控；SnowLuma 保留为可选兼容后端）；D 继续只依赖 SnowLuma（否决：不满足去前置目标）。回滚成本低：新后端为新增可选路径，默认仍是 `legacy-snowluma`，删文件/还原配置即可回到旧行为。
- **生效与重启**：保存后端配置只写 `config.json`，界面明确提示「需重启 QQ 桥接生效」；重启 QQ 桥接后 `createQQEngine` 读取新配置。桌面渲染层需重新加载窗口以加载新 bundle（构建时已重建）；LLBot 本身由用户启动。不要自动重启/不要自动拉起 LLBot。

## 修法

- **T0 SDK 解耦**：新增 `src/runtime/snowluma-compat.js`，把 legacy SnowLuma 相关动态加载集中；`src/runtime/main.js:196`、`src/runtime/helpers.js`、`src/bridge/voice.js`、`src/bridge/console.js` 不再静态 import `@snowluma/sdk`；`scripts/audit-bridge-harness.mjs:291` 注入兼容模块，新增 `scripts/test-qq-sdk-decouple.mjs`。
- **能力账本**：新增 `src/qq-runtime/capabilities.js`（52 项：CORE 27 / COMMON 13 / SNOWLUMA 12）与 `scripts/fixtures/onebot-server.mjs`；`adapter/core/external-onebot/mock/index` 改为三态能力检查、结构化拒绝；`engine-bot.js:21-32` 透传 `allowUnknown/probe/__probe`；`src/runtime/main.js` 新增 `classifySendFailure`/`applySendFailureLedger`，能力拒绝只记 `lastCapability*` 不累计通道故障。
- **Phase 1 LLBot**：新增 `src/qq-runtime/llbot.js`（`discoverLLBot`/`testLLBotConnection`/`publicLLBotView`/`redactSecrets`；37 个 supported 动作、8 个 disabled：QZone×6 + 自定义表情写入×2；`send_msg` 等保持 unknown）；`engine.js` 支持 `llbot`（别名 `lucky-lillia`）；`engine-bot.js:135/153` 透传调用参数。
- **插件 API**：新增 `plugins/SurfCore-X/lib/qq-backend-api.js`，`lib/index.js:3160-3164` 挂载 `GET/POST /dsh-surfcore/api/qq-backend` 与 `POST /dsh-surfcore/api/qq-backend/test`；统一 `{ok:false,code,error,hint}`、回环+同源+方法+JSON 大小校验、token 脱敏、未知字段 400、保存不动桥接、测试不落盘；`config.example.json` 增 `qq.llbot` 默认块（默认后端仍 `legacy-snowluma`，示例里此前 `onebot-external` 拼写同步为 `external-onebot`）。
- **桌面 QQ 桥接页**：`desktop/renderer/qq-bridge/backend-model.js` + `backend.jsx` 新增后端切换与 LLBot 向导（6 字段、password 不回填、测试连接、保存并设为 LLBot）；`qq-bridge.jsx`/`model.js`/`widgets.jsx`/`index.html` 适配新后端态（llbot/external-onebot 时不轮询 SnowLuma、不显示 8 子页签；legacy 仍保留原 UI 与测试锚点）；`scripts/build-renderer.mjs` 重建 `bundle.js`；新增 `scripts/test-qqbridge-llbot-ui.mjs` 并登记到 `scripts/test-audit.mjs`。
- **文档**：`docs/plans/llbot-phase1.md`（配置/发现/API/错误码/能力依据/验证/残余）、`docs/reviews/oss-qq-engine-evaluation.md`、`docs/reviews/oss-qq-engine-parity-matrix.md`、`docs/reviews/phase1-llbot-call-audit.md` 与 `phase1-llbot-call-audit-recheck.md`；`README.md`/`README.en.md`/`CHANGELOG.md` 同步 LLBot 选项；本 case + `docs/cases/README.md` + `docs/RELEASE-QUEUE.md` + `docs/HANDOFF.md`。
- **失败可见性收尾（复核 P1，已落地）**：`src/runtime/main.js` 新增 `buildSendFailureError` 并在 `sendMessagesV2` 重建错误时保留 `code/hint/nextStep/reason/action/statusCode/retcode/capabilityStatus/extra/cause/sent`；`src/bridge/console.js` 新增 `consoleSendFailure`/`wrapQqError`/`qqCapabilitySummary`，`/api/send/*` 等发送与通知 catch 对能力拒绝返回 **409** 且 body 恒有 `{ok:false,code,error,hint,action,capabilityStatus}`，并覆盖 test-send、burst、poke、voice、sticker、forward、memory-card；`src/bridge/telemetry.js` 的 `snowlumaHealthSnapshot()` 透出 5 个 `lastCapability*`，`plugins/SurfCore-X/lib/qq-backend-api.js` 的 runtime 暴露同名字段与 `capability` 摘要；`core.js` 的拒绝 hint 改为面向用户的说明（不再出现 `allowUnknown`）；`plugins/SurfCore-X/lib/bridge.js` 的 `mapStatusPayload` 带出 `capability`。
- **回滚**：新增文件可删除，已改文件用 `git checkout -- <file>` 回退；用户 `config.json` 只在显式保存时改动，可手动恢复 `qq.backend`/删除 `qq.llbot`；E 旧文件备份在 `C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-llbot-20261220-1218`，D 旧文件备份在 `D:\才不是大肥鱼\surfcore\_backups\pre-llbot-20261220-1218`。

## 验证

- 自动化（2026-12-20，`_dev/surfcore`）：
  - `node scripts/test-llbot-backend.mjs` → 60 通过 / 0 失败（配置发现与显式优先、token 掩码、GET/POST 保留字段与密钥、后端校验、401/超时/无配置/无 httpUrl/坏响应/连接失败、能力门控与发送、disabled 拒绝且零网络、错误 code+error+hint、桥接状态退化、main.js 能力拒绝不累计故障、options 透传；P1 修复后新增 `buildSendFailureError` 保留 code/hint/nextStep/action/capabilityStatus、telemetry 5 个 `lastCapability*`、`/api/send/private` 409 端到端成功失败体、能力摘要与 gatedActions）。
  - `node scripts/test-qqbridge-llbot-ui.mjs` → 317 断言通过（后端切换、LLBot 向导、草稿保存/测试连接、错误可见、legacy 恢复、外部后端收起 SnowLuma 面板）。
  - `scripts/test-qqbridge-model.mjs` 114 断言、`test-qqbridge-ui-render.mjs`、`test-desktop-qqbridge-shell.mjs` 通过；`test-qq-capabilities.mjs` 193 通过（含能力拒绝 hint 不含 `allowUnknown` 且给出可行动下一步）、`test-qq-runtime.mjs` 290 通过、`test-qq-engine.mjs` 70 通过、`test-qq-engine-bot.mjs` 5 通过、`test-qq-sdk-decouple.mjs` 通过。
  - 相关回归：`test-desktop-ui-state.mjs` 16、`test-renderer-grid-snap.mjs` 7、`test-snowluma-manager.mjs` 18、`test-snowluma-host-control.mjs`、`test-snowluma-host-unify.mjs`、`test-snowluma-embed.mjs` 9/9、`plugins/SurfCore-X/scripts/test-client-parts.mjs`（22 片）、`test-console-static.mjs`、`test-host-smoke.mjs`（SMOKE OK）通过。
  - 全量 `node scripts/test-audit.mjs` → `Audit suite: 98/98 scripts passed.`（exit 0；tail 见 `%TEMP%\surfcore-audit-phase1-final.log`）。
- 失败路径（用户看到什么 / 下一步）：LLBot 未配置/无 httpUrl/401/超时/连接失败/坏响应分别映射 `LLBOT_CONFIG_NOT_FOUND`/`LLBOT_HTTP_URL_MISSING`/`LLBOT_AUTH_REQUIRED`/`LLBOT_TIMEOUT`/`LLBOT_CONNECT_FAILED`/`LLBOT_BAD_RESPONSE`，UI 显示 `code/error/hint` 并保留「重试」；后端未知 `QQ_BACKEND_UNKNOWN`、坏请求 `QQ_BACKEND_BAD_REQUEST`、保存失败 `QQ_BACKEND_SAVE_FAILED`、读取失败 `QQ_BACKEND_READ_FAILED` 均带 hint；能力拒绝被 `ExternalOneBotBackend`/`LLBOT_DISABLED_ACTIONS` 拒绝并应带 `code/hint` 透传至界面（P1 修复后新增断言）。
- 没验证到的部分：真实 LLBot 进程登录、Auth Token、真实 OneBot 事件与动作返回字段；真实 Electron 窗口目视/点击（新 LLBot 向导、后端切换横幅、隐藏页不轮询）；真实 SnowLuma 登录/OneBot；`npm run test:regressions` 全量；`npm run privacy-scan` 基线；LLBot 未声明动作（`send_msg` 等）的真实功能等价性。

## 遗留 / 后续

- Phase 1 保持可选：默认 `legacy-snowluma`，不自动迁移配置、不自动启动 LLBot；用户需要在 QQ 桥接页选 LLBot（或手动改 `qq.backend` + `qq.llbot`）并重启 QQ 桥接。
- 真机校准清单（R7/R8）：`send_msg` 是否需要映射、`get_image/get_forward_msg/send_like/upload_*` 返回字段、`get_status.good` 语义、WS 事件字段差异、`fetch_ptt_text`/`fetch_custom_face_detail`/`fetch_face_entity`/`get_mini_app_ark` 等价性。
- 下一步（Phase 2+）：真实 LLBot 沙箱/授权下的登录 PoC、能力补齐、剩余动作映射、QZone/cloud face 等价性验证；自研 QQ 协议仍为长期路线（见 `docs/plans/self-hosted-qq-protocol.md`）；是否将 LLBot 作为默认后端需用户确认后再改，不默认切断 SnowLuma。
- 发布：编辑会话不 bump/tag/推送；等发布会话按 `docs/RELEASE-QUEUE.md` 最新批次执行。

## 构建与同步（2026-12-20 12:15–12:25）

- **构建**：`node scripts/build-portable.mjs` exit 0（`dist/SurfCore-X-3.0.0-win-x64.zip` mtime 2026-12-20 12:15:15，**202,883,795 字节 / 5,709 条目**）；先重建 `desktop/renderer/bundle.js`（799,418 B sha16 `BF70789408F8B9EC`）、`index.html`（61,023 B `0A805DF597C883A4`）、`bundle.css`（75 B `BAB79E8080A784D1`）。归档含 `resources/app/main.cjs`（10,261 B `441E3D3C2390019A`）、`preload.cjs`（1,276 B `CBA566033100F7EB`）、`embed-snowluma.cjs`（12,844 B `EBAAA423233CA16B`）、`renderer/{bundle.js,index.html,bundle.css}`、`src/qq-runtime/llbot.js`（33,122 B `98AC967E3F5A2717`）、`src/qq-runtime/capabilities.js`（13,384 B `602922090D045C97`）、`plugins/SurfCore-X/lib/qq-backend-api.js`（25,669 B `D5F7881CBD70135A`）、`plugins/SurfCore-X/lib/client.js`（514,961 B `80351FFA2FF7B501`）；**不含** `config.json`、用户 characters/memory/bili/backups，`state/` 为空目录；使用说明已生成并写明 LLBot 后端与「不下载、不打包、不自动启动」。
- **E 便携应用同步**：`E:\SurfCore-X-3.0.0-win-x64\resources\app` 按文件哈希同步，核对 **4,906 代码文件 / 0 差异**（复制 34 个差异/缺失文件；旧文件 25 个备份到 `C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-llbot-20261220-1218`）；同步前后用户数据快照一致：`config.json` 10,082 B mtime 2026-12-19 19:48:43、state=7、characters=40、memory=1、modules=6、backups=5、services=0、roles=0，其它用户日志/配置文件未动。
- **D 插件副本同步**：`D:\才不是大肥鱼\surfcore` 同步 `plugins/SurfCore-X`、`src`、`scripts`、`tools`、`dsh`、`assets`、README/README.en/CHANGELOG/config.example 与 `docs`，核对 **767 文件 / 0 差异**（复制 45 个差异/缺失文件；25 个旧文件备份到 `D:\才不是大肥鱼\surfcore\_backups\pre-llbot-20261220-1218`）；D 用户 `config.json` 11,934 B mtime 2026-12-19 12:15:48、`state/` 96 文件前后不变；`plugins\surfcore` Junction 自动覆盖，用户自定义的 `plugins\SurfCore-X\modules\builtin\memory\{feature.js,index.js,manifest.json}`（3 个文件）与 `.bak` 文件保留未删。D 的 `docs/` 在本 case、QUEUE、HANDOFF 最终写入后再次同步。
- **残余**：真实 LLBot/QQ/SnowLuma 与真实 Electron 窗口未验证；`npm run test:regressions`、`npm run privacy-scan` 未复跑；去 SnowLuma 前置的完整等价协议能力仍未开始。
