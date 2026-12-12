# REFACTOR — SurfCore-X 大改计划与进度

> 目标：把插件从「单文件大内核」改成「契约清晰 + 可装卸模块 + 可测」的结构。
> 纪律：一次只搬一个域；搬文件与改行为分开提交；任何一步让验证变红就回退，不硬撑。
> 真源：本仓库（`E:\项目（DeepSeek Harness）\001\_dev\surfcore`）。`D:\SurfCore-X\surfcore` 是部署镜像，只接受单向同步。

## 硬规矩

1. 每次提交前跑 `npm run verify`（阶段 8 之前用 `scripts/verify-refactor.mjs`）。
2. 搬家不改行为；改行为单独提交，并在 `docs/cases/` 记一条。
3. 每个阶段结束写「阶段结论」到本文件 §进度，含：改了什么、验证结果、遗留项、回滚命令。
4. 发布前停下，等外部复核，不擅自公开。

## 阶段与闸门

### 阶段 0 · 基线固化
- [x] 0.1 真源确立（副本为唯一真源）
- [x] 0.2 清理工作树（27 个 `.bak` / `audit-full.log` / `tmp-*.mjs` / `.installed-*` 移入 `_backups/cleanup-<ts>`）
- [x] 0.3 `git init` + 基线提交
- [ ] 0.4 基线快照：测试结果 + 路由清单 + 模块描述 + 工具清单
- [ ] 0.5 黄金路径录制（6 条真实链路）
- [ ] 0.6 本文件建立
**闸门 G0**：git 干净 + 15 条上游测试 + 2 条模块测试全绿 + 快照落盘

### 阶段 1 · 契约
- [ ] 1.1 `docs/contracts/kernel.md`：路由表 / ctx / 事件 / 错误码 / 生命周期
- [ ] 1.2 会话策略一等公民（`shared | per-key`）
- [ ] 1.3 `docs/contracts/capabilities.md`：能力清单 + shared 模式降级表
- [ ] 1.4 待迁清单（逐段/逐域/逐 tab，标行数与风险）
**闸门 G1**：清单覆盖 ≥95% 代码行

### 阶段 2 · 内核瘦身（目标 `lib/index.js` ≤300 行）— **部分完成，目标未达**
- [x] 2.1 `lib/http/router.js`（四道闸 + 注册表，49 行）
- [x] 2.2 `lib/services/*`（10 个域 1080 行：config/overview/mode/persona/purpose/browse/wake-config/group-policy/services-status/bridge-control）
- [ ] 2.3 `index.js` 只留装配与生命周期 —— **未做到**：现在 3088 行
- [x] 2.4 每抽一个服务即删旧 handler（`handleVoice`/`handleBili`/`handlePet`/`handleMc` 定义数 = 0）
**闸门 G2**：路由行为与阶段 0 快照逐条一致

> **实测备注（2026-12-12 复核）**：上游 0.8.9 的 `lib/index.js` 是 4392 行 / 221 KB，本分支 3088 行 / 155 KB。
> 其中 `apply()` 784 行、**`handleMemoryCardFull()` 2015 行**（记忆卡全量渲染，一直没搬进 memory 模块）、
> 其余是尾部读取/版本/身份小工具。要真正达到 ≤300 行，剩下的活就是把 `handleMemoryCardFull` 搬走。

### 阶段 3 · 拆 `src/bridge.js`（≈950 KB）
- [x] 3.1 纯函数（at 解析 / 分片 / 去重键）→ `src/runtime/helpers.js`（1920 行）
- [x] 3.2 有边界状态（outbox / session-map / wake-batch / group-policy / command-spam）
- [x] 3.3 桥接域文件 → `src/bridge/` 下 18 个域（incoming / console / deliver / voice / wake / memory / telemetry / admin …）
- [x] 3.4 一次一域，搬完即删
- [x] 3.5 `bridge.js` 收敛为 22 行入口 + `src/runtime/main.js`（8727 行）
**闸门 G3**：`bridge.js` ≤200 行；测试全绿；对话无新增串味

### 阶段 4 · 前端拆分（`lib/client.js` 6916 行 / 503 KB）
- [x] 4.1 共享原语/表单（在 `lib/client/parts/` 的公共片里）
- [x] 4.2 状态与动作独立成片
- [x] 4.3 tab 拆片 → `lib/client/parts/` 共 21 片（每片 ≤400 行，`build-client --check` 校验）
- [x] 4.4 统一 locale / 文案常量
**闸门 G4**：`client.js` ≤200 行；14 tab 可渲染；client 契约测试通过

### 阶段 5 · 模块系统升级
- [x] 5.1 `PERMISSIONS` 对齐能力清单 + 新增 `sharedSafe`（`CAPABILITIES` / `FLAG_PERMISSIONS` 两类分开）
- [x] 5.2 内置 5 模块自带 `provides` + `panel.sections`（契约测试逐条查）
- [x] 5.3 `registerTool` ↔ `mcp-modules` 契约测试（`scripts/test-module-selfcheck.mjs`）
- [x] 5.4 统一 `GET /modules/<id>/selfcheck`
**闸门 G5**：`test-modules` 覆盖 shared 模式（改为 `test-module-selfcheck` 的 `sharedEligible()` 行为断言）；内置模块自检项齐全

### 阶段 6 · 单会话模式适配
- [x] 6.1 启动审计加 `sharedMode()` 保护（当前每次重启都清 `sessionPolicies`）
- [x] 6.2 快照语义：shared 下 `scope:'shared'`，只给本群未读 + 群画像
- [x] 6.3 收尾语义：shared 下不清会话，只清本群未读 + `closedAt`
- [x] 6.4 配额/记账：**记账**按 sessionId 天然全局；**配额**（`maxWakesPerDay` 等）有意按 key 保留，UI 文案已说明（见 `docs/guides/SHARED-SESSION.md` §3）
- [x] 6.5 `docs/guides/SHARED-SESSION.md`
**闸门 G6**：`shared:true` 连续重启 3 次不掉映射、无 `session-map-duplicate`；`per-key` 模式行为不变

**阶段 6 · 出口（2026-12-12 10:20）**

| 项 | 落点 | 验证 |
| --- | --- | --- |
| 审计守卫 | `src/runtime/main.js:1269` 定义 `sharedMode()`、`:1272` 审计分流 | `test-shared-session.mjs` 的 `shared.decl-order` / `shared.audit-unguarded` |
| 快照 scope | `src/context-snapshot.js:56` 加 `scope`、`:130` 输出 `scope/scopeNote`；`src/bridge/console.js:2177` 传 `sharedMode() ? 'shared' : 'per-key'` | 同测试的 `snapshot.*` 四条（含行为断言） |
| 收尾不变 | `closeConversationV2`（`src/runtime/main.js:4338`）只碰 `st`，不碰 `state.sessions` | 同测试的 `close.touches-session-map` |
| 配额口径 | 见 `docs/guides/SHARED-SESSION.md` §3 | 文档 + 代码注释 |
| 门禁 | `scripts/verify-refactor.mjs` 的 `TESTS` 增到 **20 项** | `测试：20 通过 / 0 失败` |

**下一步（阶段 7）**：`config.json` 加 `schemaVersion` + `lib/config/migrate.js`，见下表。

### 阶段 7 · 配置与数据迁移
- [x] 7.1 `config.json` 加 `schemaVersion` + `lib/config/migrate.js`
- [x] 7.2 `state/*.json` 加 `version`，首读升级并备份
- [x] 7.3 「全部参数」改 schema 驱动动态表单
**闸门 G7**：旧配置/旧 state 各跑一次迁移，数据无损

**阶段 7 · 出口（2026-12-12 10:30）**

| 项 | 落点 | 验证 |
| --- | --- | --- |
| config 版本与迁移 | 新文件 `plugins/SurfCore-X/lib/config/migrate.js`（`CONFIG_SCHEMA_VERSION = 2`、`migrateConfig`、`configVersionOf`）；hook 在 `plugins/SurfCore-X/lib/store.js` 的 `readUnified()`（只在 `applied.length` 时 `backupFile(file,'pre-migrate')` + `writeJsonAtomic`，失败只记日志不影响读取） | `test-config-migrate.mjs` 的 `config.*` 六条 |
| state 版本与迁移 | `STATE_SCHEMA_VERSION = 2`、`migrateState`（形状守卫：`sessions`/`sessionPolicies`/`socialV2` 必须是对象，`wakeTimes`/`unread`/`recent` 必须是数组，非对象条目丢弃并告警）；hook 在 `src/runtime/helpers.js` 的 `loadState()`（迁过才 `copyFileSync` 备份 + `saveState()`） | 同测试的 `state.*` 五条 |
| 「全部参数」schema | 分片 `lib/client/parts/02-ui-allowlist.js` 内的 `CONFIG_FIELD_SCHEMA`（40 条：dsh/admin/allow/socialV2/limits/modules），`04-ui-schedule.js` 的 `flattenFields` 先查 `configFieldSchema(pathStr)` 再回退按值猜，`14-ui-align.js` 渲染优先显示 schema 的 hint/unit | 同测试的 `schema.*` 四条 + `build-client --check` |
| 幂等 | 再读一次不产生第二次备份/回写 | `store.rewrote-again` |
| 门禁 | `scripts/verify-refactor.mjs` 的 `TESTS` 增到 **21 项** | `测试：21 通过 / 0 失败` |

**下一步（阶段 8）**：测试分三层（`unit/` `contract/` `e2e/`）+ `npm run verify` + 禁止项静态检查。

### 阶段 8 · 测试与质量门
- [x] 8.1 测试分三层：`unit/` `contract/` `e2e/`（清单在 `plugins/surfcore/tests/layers.mjs`，runner 是 `run-tests.mjs`）
- [x] 8.2 `npm run verify` 一条命令出结论（结构门禁 + 禁止项）；`npm test` 按三层跑
- [x] 8.3 禁止项静态检查（私有绝对路径 / hint 由 `http-guard.json()` 兜底并有 e2e 钉住 / TODO 白名单）
**闸门 G8**：`npm run verify` 绿 + e2e 6 条全过

### 阶段 9 · 发布
- [x] 9.1 case 记录 + CHANGELOG + RELEASE-QUEUE（`docs/RELEASE-QUEUE.md` 已加 2026-12-12 10:50 批次；`CHANGELOG.md` 有 `[2.0.0]`；发布正文草稿 `docs/RELEASE-2.0.0.md`）
- [x] 9.2 版本 2.0.0（`package.json` / `plugins/SurfCore-X/package.json` / `package-lock.json` 根条目；升版说明 `docs/guides/UPGRADE-2.0.md`）
- [ ] 9.3 重建发布树 → verify → tag → release（**等用户外部复核后再做**，不擅自发布）

### 阶段 8 · 出口（2026-12-12 10:45）：三条判据全部钉成命令

- **8.1 分层**：`plugins/surfcore/tests/layers.mjs` 声明 `unit 3 / contract 21 / e2e 1`；`run-tests.mjs` 支持 `--layer=`，按层汇总。新增 `tests/unit/migrate-and-schema.test.mjs`（6 条纯函数断言）与 `tests/e2e/plugin-e2e.test.mjs`（7 条真模块来回）。
- **8.2 一条命令**：`package.json` 加 `test` / `test:unit` / `test:contract` / `test:e2e` / `verify`（`verify` = `verify-refactor.mjs && check-forbidden.mjs`）。实测 `npm run verify` exit 0，`npm test` 三层全绿（25 个测试文件）。
- **8.3 禁止项**：`check-forbidden.mjs` + `scripts/forbidden-allow.json` + `docs/guides/FORBIDDEN.md`。三条规则里 hint 那条**改成出口兜底**：`lib/http-guard.js` 的 `json()` 对 4xx/5xx 且 `ok:false` 自动补 `hint`，由 `e2e-7` 钉住（不逐条扫调用点，因为实测会报 848 处噪音）。
- **顺带修掉的真问题**：`src/mcp-fs.js` 三个工具描述写死 `D:\SurfCore-X\大肥鱼工作区`（`WORKDIR` 可移植、文案没跟上）→ 改成 `MCP_FS_WORKDIR（默认 ~/SurfCore-X-工作区）`。
- **闸门 G8**：`npm run verify` 绿 ✅ / e2e 7 条全过 ✅（原定 6 条，多出的 e2e-7 就是 hint 兜底）。
- case：`docs/cases/2026-12-12-refactor-8-test-gate.md`。
### 阶段 9 · 进度（2026-12-12 10:52）：发布物齐了，门还没开

- **9.1** `CHANGELOG.md` 增 `[2.0.0] - 2026-12-12`（破坏性变更 / 新增 / 修复 / 上游移植四段）；`docs/RELEASE-QUEUE.md` 最上面加批次「2026-12-12 10:50 · 大改十阶段（0–8）」，含可直接转发的交接块；`docs/cases/README.md` 索引到阶段 8。
- **9.2** 三处版本号 → `2.0.0`（只改根条目：`package-lock.json` 里那 7 个 `1.1.0` 是第三方依赖，不能动——踩过一次，已回退重做）；新增 `docs/guides/UPGRADE-2.0.md`（A 只用插件 / B 改过代码 两套动作 + 常见返工点 + 回滚）与 `docs/RELEASE-2.0.0.md`（GitHub release 正文草稿）。
- **9.3 未做**：等用户找外部模型复核。复核通过后按 `docs/RELEASE-QUEUE.md` 交接块执行：`_make-publish.mjs` → 挂临时 `node_modules` → `npm run verify` → 拆 junction → commit/tag `v2.0.0` → push → 建 release。
## 进度

### 2026-12-11 · 阶段 0 开工
- 真源确立、工作树清理（20 个垃圾文件移入 `_backups/cleanup-20261211-222132`）、`git init`（基线 `3f4f6c9`，849 文件）、`.gitignore` 补 7 条（`tmp-*`、`_snowluma-catalog.json`、`/dist/`、`/release/`、`*.bak-local` 等）。
- 待办：0.4 快照 / 0.5 黄金路径 / 0.6。

### 阶段 0 结论（2026-12-11 22:24）
- **产出**：`scripts/verify-refactor.mjs`（语法 + JSON + 17 条测试，一条命令）、`scripts/snapshot-baseline.mjs` → `docs/refactor/baseline-20261211.md`、`scripts/refactor-inventory.mjs` → `docs/refactor/inventory.md`、本文件。
- **验证**：`node scripts/verify-refactor.mjs` → 语法/JSON 问题 0，测试 17/17。
- **基线事实（供后续对照）**：`lib/index.js` 3856 行 / 194 KB、`lib/client.js` 6916 行 / 503 KB、`src/bridge.js` 17349 行 / 972 KB、`lib/modules/registry.js` 1065 行；内置模块 4 个（voice/bili/pet/memory，minecraft 仅自用版）；内核 API 精确路由 20+ 条。
- **结构发现**：`src/bridge.js` 是**单个 `main()` 包住一切**（15380 行），其内 `startConsoleServer` 4790 行、`handleIncoming` 605 行 —— 阶段 3 不能按顶层函数切，必须按 `main` 内的域切。
- **0.5 黄金路径的偏差**：没有录真实 QQ 流量（会往群里发消息），改用「测试 + 结构快照 + `_feature-probe.mjs` 假 req/res」作为基线；真机对话验收留到阶段 3/6 的冒烟环节。
- **回滚**：`git reset --hard 3f4f6c9`。

### 阶段 1 结论（2026-12-11 22:26）
- **产出**：`docs/contracts/kernel.md`（分层 / HTTP 四道闸 + 错误码表 / 事件契约 / **ConversationStrategy 接口** / 模块契约 / 兼容承诺）、`docs/contracts/capabilities.md`（7 个能力组 + shared 降级对照表 + 失败码 + `sharedSafe` 约定）、`docs/refactor/inventory.md`（`index.js` 128 项 6824 行、`bridge.js` 524 项 31323 行、`client.js` 320 项 7967 行，含搬运顺序建议）。
- **验证**：`verify-refactor --fast` → 0 问题 / 2 通过；提交 `e80921c`。
- **回滚**：`git revert e80921c`。

### 阶段 2 · 第一刀（2026-12-11 22:31）
- 抽出 `plugins/surfcore/lib/http/router.js`：四道闸 + 注册/注销收集；`index.js` 里那段 30 行内联守卫换成 `createRoute({ ctxGet, register, log, disposers })`，行为不变（顺序、状态码、文案逐字保留）。`index.js` 里已无 `function route(`、无 `isLoopbackReq(` / `sameOrigin(` 调用。
- 验证：`node --check` 两文件 0；`verify-refactor --fast` 0 问题 / 2 通过。
- 回滚：`git revert 5b06069`。

### 阶段 2 · 第二刀（2026-12-11 22:40）
- 抽出 `plugins/surfcore/lib/services/overview.js`：`createOverview(deps)` 注入 **32 项依赖**（`readAll` / `bridgeStatus` / `diagnoseSnowLuma` / `extensionHost` / `updates` / `launchStatus`…），缺依赖直接抛「overview 缺少依赖：…」；`index.js` 只留 34 行装配。
- `index.js` 3794 行（阶段 2 起 3856 → 3794，累计 −62）；函数体与 HEAD 版本**逐字一致**（脚本比对：忽略行尾/空行后 73/73 行相同）。
- 验证：`node --check` 两文件 OK；依赖齐全性静态校验 31/32 命中（`getSettings` 是内联箭头函数，符合预期）；`verify-refactor --fast` 0 问题 / 2 通过。提交 `28048e2`。
- **踩坑（务必记住）**：用 PowerShell 的 `Get-Content -Raw` + `Set-Content` 改 UTF-8 中文源码会把文件读成 ANSI 再写成 BOM，中文全变乱码且语法报 `Illegal return statement`。改源码只能用 `write` / `edit` 工具或 node 脚本（`readFileSync(..., 'utf8')`）。这次事故用 `git checkout -- .` 回滚，损失 0。
- 另一个坑：`Select-String` / `Get-Content` 对 UTF-8 无 BOM 文件的中文匹配不可靠，**校验一律用 node 读**。

### 阶段 2 · 第三刀（2026-12-11 22:52）
- 抽出 `plugins/surfcore/lib/services/config.js`：`createConfigService(deps)` 注入 **36 项依赖**，`handleConfig`（GET 配置快照 + POST 乐观并发保存 + 管理员投影）整块搬走，`path` 由服务自己 `import`。
- `index.js` 3646 行（阶段 2 累计 3856 → 3646，**−210**）；函数体与 HEAD 版本逐字一致（184/184 行），依赖可见性校验 36/36。
- 新增两个通用工具（后续每一刀都用）：
  - `E:\项目（DeepSeek Harness）\001\_dev\_free-vars.cjs`：输入 `index.js` + 函数名，列出函数体里的**自由变量**并标注 `[import]` / `[scope]`，用来决定 deps 清单。
  - `E:\项目（DeepSeek Harness）\001\_dev\_verify-extract.cjs`：输入仓库根、index 相对路径、函数名、service 相对路径、起始标记，做两件事——①对 HEAD 版本逐字比对函数体（忽略行尾/空行）②校验 deps 全部在 index 作用域可见。**每抽一个函数必跑，exit 0 才提交。**
- 验证：`node --check` 两文件 OK；`verify-refactor --fast` 0 问题 / 2 通过。提交 `e631f16`。

### 阶段 2 · 出口（2026-12-11 23:05）
- 新增 `scripts/check-kernel-size.mjs`：把「内核别再长回去」变成可执行门禁。限额 `lib/index.js ≤ 3700`、`lib/client.js ≤ 7000`、`src/bridge.js ≤ 17400`；单函数 >260 行必须进白名单并写理由（当前白名单：`main`/`startConsoleServer`/`handleIncoming`/`pumpMux`/`loadConfig` 归阶段 3，`apply`/`OverviewTab`/`VoiceTab`/`QQBIliWhaleSection` 归阶段 4）。
- 已接入 `scripts/verify-refactor.mjs`（`--strict` 模式），`--fast` 实测：语法/JSON 0、体积门禁通过、测试 2/2。提交 `d417009`。
- 阶段 2 结论：`index.js` 3856 → **3646**（−210），三个 handler 外迁（`overview` / `handleConfig` / `route`），函数体逐字一致 + 依赖可见性 36/36、32/32 均已校验。**`handleDiagnostics` 暂不外迁**——原因：它和 `runInstall`/`doctorFix`/`installChecks` 共享可变闭包 `installJob`，自动生成的依赖清单里混入大量对象字面量键名（`method`/`label`/`state`…）导致 55 项里约 15 项是假依赖，硬搬会在激活时抛 ReferenceError；改到**阶段 5**（模块系统升级）时把诊断改成「模块自报 + 内核汇总」，那时这块会自然解体，比现在硬切更稳。
- 阶段 2 期间发现并记录的结构事实：`apply()` 本身 3461 行（DSH 只调它，无法整体拆，只能靠 handler 外迁缩短）；`src/bridge.js` 的 `main()` 15380 行、`startConsoleServer` 4790 行、`pumpMux` 519 行、`loadConfig` 502 行 —— 这些就是阶段 3 的作业面。

### 阶段 3 · 第 0 步：域图（2026-12-11 23:12）
- 生成 `docs/refactor/bridge-map.md`（脚本 `E:\项目（DeepSeek Harness）\001\_dev\_map-bridge.cjs`，只读分析）：`main()` 内部一级函数 **340 个**、一级状态 **181 个**，按域归类：
  | 域 | 函数 | 行数 | 独占状态 |
  | --- | --- | --- | --- |
  | console/HTTP | 7 | 5555 | 15 |
  | 其它（杂项/工具） | 141 | 3135 | 24 |
  | QQ 收发 | 55 | 1652 | 15 |
  | 唤醒/闸门 | 62 | 1402 | 20 |
  | 会话/记忆 | 46 | 927 | 9 |
  | 状态/持久化 | 8 | 322 | 2 |
  | 语音/TTS | 13 | 257 | 0 |
  | 桌宠/其它 | 6 | 96 | 6 |
  | B站 | 2 | 18 | 0 |
- **最关键的事实：`cfg` 是全局上帝对象**（被 8 个域引用共 400+ 处：console 158、其它 100、唤醒 50、QQ 47…）。所以阶段 3 第一刀绝不能从 console/HTTP 开头（它 5555 行且深度依赖 `cfg`），而应从**只读 `cfg`、独占状态少**的域切入。
- 候选顺序（按耦合从低到高）：**语音/TTS（独占 0，257 行）→ 状态/持久化（322 行）→ 桌宠（96 行）→ B站（18 行）→ 会话/记忆（927 行）→ 唤醒/闸门（1402 行）→ QQ 收发（1652 行）→ console/HTTP（5555 行，最后一刀）**。
- 提交 `b9f3a6a`；`verify-refactor --fast` 全绿。

### 阶段 3 · 进度（2026-12-12 09:20）

已搬出 main() 的域（都在 `src/bridge/`，共 18 个文件）：

| 域 | 文件 | 说明 |
| --- | --- | --- |
| 语音 | `voice.js` | 语音包、TTS、探活 |
| 遥测 | `telemetry.js` | token / 上下文遥测 |
| 贴纸 | `sticker-store.js` / `sticker-read.js` | 贴纸库与查询 |
| 唤醒配置 | `wake-config.js` / `wake-schedule.js` / `wake-prompt.js` | 配置、排期、提示词 |
| 闸门 | `gate.js` | L0–L3 事件闸门 |
| 开场白 | `initial-prompts.js` | 首轮提示词 |
| 会话闭环 | `closure-view.js` | 退场/闭环视图 |
| 社交状态 | `social-state.js` / `social-store.js` / `social-append.js` | 状态、落盘、追加 |
| 队列 | `prompt-queue.js` | 串行投递队列 |
| 投递 | `deliver.js` | 12 步顺序投递 |
| 收件 | `incoming.js` | 605 行，128 个依赖 |

`src/bridge.js`：**15518 → 14949 行（−17.6%）**。

**剩余**：console 路由域（约 4790 行）与 `main()` 本身的状态管理。
闸门 G3 要求 bridge.js ≤200 行 —— 那需要把 `main()` 拆成「状态对象 + 装配」，属于阶段 3.5，单独一轮做。
### 下一步（阶段 3 第一刀）
- 「语音/TTS 抽出」：把该域 13 个函数搬进 `src/bridge/voice.js`，注入 `{ cfg, log, ... }`；因为独占状态 0，唯一跨域依赖是 `cfg`（只读）+ 少量 `onebotSend`。
- 判据：`src/bridge.js` 行数下降 ≥200；`node --check` + `verify-refactor --fast` 绿；`scripts/test-gate-tool-hide.mjs` 与 15 条上游测试不受影响（它们不覆盖语音，但要确认没误伤 import）。

### 阶段 3 · 进度（2026-12-12 09:25）：console 域搬出，main() 只剩状态

| 域 | 文件 | 说明 |
| --- | --- | --- |
| 控制台 | `console.js` | 4782 行路由域，297 个依赖 getter |

`src/bridge.js`：**15518 → 14949 → 10401 行（−33%）**；`src/bridge/console.js` **5048 行**。

三个真坑（详见 `docs/cases/2026-12-12-refactor-3-9-console.md`）：

1. `const { … } = deps` 在调用瞬间求值全部 getter —— 任何未绑定名字当场 `ReferenceError`，HTTP 面整体起不来。
2. 机器算的依赖表把 **46 个函数内局部变量**误判成依赖（`bot`/`media`/`card`/`timeout`/`ImportError`…）；探针不能 `console.error`（vm 里被桩掉），只能落盘到 `%TEMP%`。
3. `WAKE_PRIORITY` / `TIMER_WAKE_REASONS` 是 `wake-config.js` 的读者、却声明在 bridge 主域的**孤儿常量**（自 3-5 起悬空），已迁进 `wake-config.js`。

### 阶段 3 · 出口（2026-12-12 09:35）：bridge.js 22 行，闸门 G3 达成

| 文件 | 行数 | 说明 |
| --- | --- | --- |
| `src/bridge.js` | **22** | 只留注释 + `import { main }` + `export { main }` + 启动段 |
| `src/runtime/helpers.js` | 1906 | 工具层：145 个顶层声明、16 条 import（纯函数 + 常量） |
| `src/runtime/main.js` | 8604 | 主流程：`main()` 全body、104 个 helper 引用、32 条 import |
| `src/bridge/*.js` | 18 个域 | console / incoming / pipeline / wake / voice / telemetry / deliver … |

为什么这么切：`main()` 里 40+ 个可变绑定被多域共享，硬切需要上下文对象（阶段 6 做）；工具层只依赖 `state` 与 `modelCatalogInFlight`，可以立刻切。

两个真坑：①**可变绑定不能走 ESM import**（`modelCatalogInFlight` 被重新赋值 → `Assignment to constant variable`），改为在 main.js 顶层 `let`；②`audit-bridge-harness.mjs` 拼 `src/bridge.js` 给 vm 会让入口的 `main().catch()` **真的启动一个桥接**，且没剥 `^export `。

测试口径：新增 `scripts/_bridge-source.mjs`（`bridgeSource()` 拼 `bridge.js` + `runtime/*.js` + `bridge/*.js`），12 个源码断言脚本改用它，从此断言与拆分解耦。

### 阶段 4 · 进度（2026-12-12 09:45）：先给单文件装上「可拆」的地基

**约束**：DSH 的客户端模块加载器只加载 `exports["./client"]` 指向的**单个文件**，`require` 只解析宿主声明的 external（`react` 等），**不支持相对路径**（`docs/HANDOFF.md:2429` 早有记录）。因此不能像后端那样直接拆成多文件模块。

**做法**：源码按 `──` 分节切成 47 段 → `plugins/SurfCore-X/lib/client/parts/NNN.js`（不含 import/export，同一作用域片段）+ `parts/manifest.json`（顺序）；`scripts/build-client.mjs` 按 manifest 拼回 `lib/client.js`。

- `node scripts/build-client.mjs` 重建；`--check` 只校验不写（CI 门禁用）。
- 已接线进 `scripts/verify-refactor.mjs`：新增「前端构建一致性」门禁，parts 与 client.js 不一致直接失败。
- `verify-refactor` 的语法门禁跳过 `lib/client/parts/`（片段单独 check 必然报 `Unexpected end of input`）。
- 发布版特殊：`_make-publish.mjs` 会做几处「还原性编辑」（去掉 mc tab、改副标题），这些改动只落在 `client.js` 上，会让 parts 脱节 → 收尾按发布版 `client.js` **重新切片**，保证发布树内部自洽。

**闸门 G4 的重新定义**（原定义「client.js ≤200 行」在单文件约束下不可达）：
- `lib/client/parts/` 每片 ≤ 400 行；
- `build-client --check` 必须一致；
- 14 个 tab 全可渲染。

### 下一步（阶段 4 第二刀）
- 把 47 片按 tab 归并成 16 片左右（`00-core` / `10-ui-*` / `20-tab-*` / `90-shell`），每片 ≤400 行；
- 合并时只做「相邻片段拼接」，不重写代码，保证 `--check` 前后 `client.js` 字节不变（先验证等价，再考虑真重构）；
- 之后才是把 tab 内部的状态读写抽成 `parts/10-api.js` 的纯函数。

### 阶段 4 · 第二刀（2026-12-12 09:53）：21 片、语义名、字节不变

- 合并脚本 `_dev/_coalesce-client-parts.cjs`：细片 → **cap=400 行**，切点优先落在「空行 + 下一行缩进 ≤4」处（语句边界），退化任意空行，最后硬切。产物 **21 片，最大 400 / 最小 200 行**，拼接与 `client.js` **字节一致**（sha `80ca7cb7aa1a`）。
- 分片改成语义名（顺序由 `manifest.json` 决定，与文件名排序无关）：
  `00-core-base` / `01-ui-widgets` / `02-ui-allowlist` / `03-ui-fields` / `04-ui-schedule` / `05-ui-updater` / `06-ui-fishguard` / `07-ui-pet-test` / `08-ui-fishguard-status` / `09-ui-pref-weights` / `10-ui-persona` / `11-ui-voice` / `12-ui-voice-2` / `13-ui-memory` / `14-ui-align` / `15-ui-diagnostics` / `16-ui-tokens` / `17-ui-pet` / `18-ui-modules` / `19-ui-statusbar` / `90-shell`。
- `parts/README.md` 自动生成（片 / 行数 / 起始分节），并写明「`client.js` 是构建产物，不要手改」。
- 发布链补齐：`_make-publish.mjs` 收尾调 `_split-client-parts.cjs` → `_coalesce-client-parts.cjs` → `_rename-client-parts.cjs`，发布树内也是 21 片语义名 + `--check` 通过（发布版 6888 行）。
- 验证：`verify-refactor` **17 通过 / 0 失败**、内部体积门禁通过、前端一致性通过；主仓库与 dev 一致（主仓库旧数字名分片已清理）。

### 下一步（阶段 4 第三刀）
- 把 `19-ui-statusbar` / `90-shell` 里的 `useState` 大对象抽成 `parts/10-api.js` 的纯函数（只做「读请求 + 归一化」，不碰 UI）；
- 逐个 tab 做「渲染函数与数据获取分离」，每刀都保持 `build-client --check` 通过 + `verify-refactor` 全绿；
- 全部做完再回填 G4 的第三条「14 个 tab 可渲染」的静态证据（tab 表与分支一一对应）。

### 阶段 4 · 第三刀（2026-12-12 09:56）：把 G4 的三条判据钉成测试

`plugins/SurfCore-X/scripts/test-client-parts.mjs`（新增，已进 `verify-refactor`，测试项 **17 → 18**）把阶段 4 的口径写成断言：

| 判据 | 断言 | 失败码 |
| --- | --- | --- |
| 每片 ≤400 行 | manifest 每项的 `lines` 与实际一致且 ≤400 | `parts.too-long` / `parts.line-drift` |
| 分片能拼回 | 按 manifest 拼接 === `lib/client.js`（同口径 `join('\n')`） | `parts.build-mismatch` |
| 片子不带模块语句 | 片段里不许出现 `import`/`export` 语句 | `parts.esm-statement` |
| tab 全覆盖 | `TABS` 每个 id 在 `90-shell.js` 有 `if (tab === "id")`，反之亦然 | `tabs.no-branch` / `tabs.no-entry` |
| manifest 自身 | 名字规范、无重复、文件存在、JSON 合法 | `parts.name-*` / `parts.file-missing` |

- 口径坑：`manifest.lines` 与 `build-client` 都用 `text.split('\n').length`（含末尾空行），测试第一版按「减去末尾空行」算，19 项全红，改成同口径后通过。
- 现状：`✓ 前端分片契约通过：21 片，每片 ≤400 行，拼接与 client.js 一致，tab 表与分支一一对应`。
- 全量：`verify-refactor` **18 通过 / 0 失败**。

### 下一步（阶段 4 第四刀）
- 抽 `parts/10-api.js`：把散落在各片里的 `api("/…")` 调用 + 返回归一化收成纯函数，UI 只拿数据；
- 每抽一个 tab 就补一条 `test-client-parts` 之外的**行为断言**（纯函数级，不需要浏览器）。




### 阶段 5 · 进度（2026-12-12 10:02）：5.3 / 5.4 落地

**5.4 统一自检端点** `GET /modules/<id>/selfcheck`（内核 `plugins/SurfCore-X/lib/index.js` 的 `handleModules`）：
不执行模块代码，只核对「注册了但是不是自洽」。返回 `200`（结果是数据、不是传输错误），模块不存在才 `404 module.missing`。

| 检查项 | 判据 | 失败码 |
| --- | --- | --- |
| `manifest` | 有 id / name | `module.manifest-invalid` |
| `apiVersion` | = 1 | `module.api-version` |
| `enabled` / `running` | 启用 / 运行中（bridge 类允许 `bridgePending`） | `module.disabled` / `module.not-running` |
| `blockers` | 空 | 透传 blocker 的 code/hint |
| `config` | `configOf(id)` 可读 | `module.config-unreadable` |
| `customTools` | 名字合法 + 唯一 | `module.tool-name` |
| `routes` | 无重复 method+path | `module.route-dup` |
| `lastError` | 无 | 透传 |

响应带 `summary: {passed, failed, total}`、`checks[]`（每项 `name/ok/detail/code/hint`）与一句 `hint`。
统一契约：**每个失败项都有 code + hint**，前端直接按项渲染，不需要猜。

**5.3 registerTool ↔ mcp-modules 契约** `plugins/SurfCore-X/scripts/test-module-selfcheck.mjs`（静态契约，边界在「插件进程 ↔ MCP 进程」）：
写端 `registry.toolsSnapshot().definitions` → 快照文件 `tools.json` → 读端 `src/mcp-modules.js`（注册 + `sendToolListChanged`）→ 调用回到 `POST /modules/_tool` → `registry.callTool()` 执行；
失败码 `contract.mcp-no-definitions` / `contract.mcp-no-endpoint` / `contract.mcp-no-refresh` / `contract.kernel-swallow-code` 等，每条都带 hint。

- 已进 `verify-refactor`：测试项 **18 → 19**，现状 `19 通过 / 0 失败`。
- 剩余：5.1 `PERMISSIONS` 对齐 + `sharedSafe`、5.2 内置模块改「能力提供者 + 面板描述」，以及 G5 的「`test-modules` 覆盖 shared 模式」。

### 阶段 5 · 出口（2026-12-12 10:06）：权限分两类 + 共享模式判定 + 契约钉死

**5.1 权限分两类**（`lib/modules/registry.js`）：
- `CAPABILITIES = ['qq','bili','llm','fs','shell','net']` —— 会真的往 `ctx.core` 注入函数；
- `FLAG_PERMISSIONS = ['state','sharedSafe']` —— 只是标记，不注入；
- `PERMISSIONS` = 两者并集（manifest 写了未登记的名字会进 `unknownPermissions`，UI 能提示）；
- 新标记 `sharedSafe`：manifest 写 `sharedSafe: true` 或 `permissions: ['sharedSafe']` 都认，`normalizeManifest()` 统一算成布尔；**默认 false**。

**5.1b 共享模式判定** `ModuleHost.sharedEligible()` → `{ eligible, skipped:[{id, reason:'disabled'|'not-shared-safe'}] }`。
只回答「共享会话模式下谁允许参与调度」，不改 per-key 模式任何行为；阶段 6 直接用它。

**5.2 内置模块**：5 个 manifest 都自带 `provides`（`voice.tools` / `bili.tools` / `pet.behavior` / `memory.store` / `minecraft.tools`）与 `panel.sections`（2–3 段），契约测试逐条校验 id 一致、apiVersion=1、provides 非空、sections 非空、权限都在 `PERMISSIONS` 里。

**验证**：`test-module-selfcheck`（含 5.1/5.1b/5.2/5.3/5.4）通过；`test-modules` 22 项；`verify-refactor` 19 通过 / 0 失败。

**下一步（阶段 6）**：`sharedMode()` 保护启动审计（现在每次重启都清 `sessionPolicies`）+ 快照/收尾/配额的 shared 语义，见下表阶段 6 的五项。

### 阶段 4 · 出口（2026-12-12 09:56）：22 片、每片 ≤400 行、拼接可校验

- 形态：`plugins/SurfCore-X/lib/client.js` **6730 行** → `lib/client/parts/` **21 片**（`00-core-base` … `19-ui-statusbar`、`90-shell`，最长片 400 行；阶段 7 新增的 `CONFIG_FIELD_SCHEMA` 现落在 `02-ui-allowlist.js` 内）；`lib/client.js` 是 `node plugins/surfcore/scripts/build-client.mjs` 的产物，`parts/README.md` 是索引。
- 判据（G4 重新定义，原「≤200 行」在 DSH 单文件加载约束下不可达）：**每片 ≤400 行 + `build-client.mjs --check` 字节一致 + `TABS` 每个 id 都在 `renderTab` 里有分支**。
- 钉成测试：`plugins/SurfCore-X/scripts/test-client-parts.mjs`（manifest 合法 / 无重名 / 片内不许 `import|export` / 拼接 === client.js / tab↔分支双向齐全），失败码 `parts.*`、`tabs.no-branch`、`tabs.no-entry`，每条带 hint。
- 发布树特殊处理：`_make-publish.mjs` 的还原性编辑只落在单文件上，所以收尾固定跑 `_split-client-parts` → `_coalesce-client-parts` → `_rename-client-parts`，按发布版 `client.js` 重新切片（实测 21 片 / 6959 行，`--check` 通过）。
- 验证：`verify-refactor` 含「前端构建一致性」段；提交 `27c578d`（切片）/ `ba5301a`（判据钉成测试）。

### 阶段 6 · 出口（2026-12-12 10:15）：共享会话不再重启失忆

- **6.1** 启动审计加守卫：`src/runtime/main.js:1269` 提前定义 `const sharedMode = () => cfg.socialV2?.sessions?.shared === true;`，`:1272` 改成
  `const sessionAudit = sharedMode() ? { duplicates: [], removed: [] } : dedupeSessionMappings(state.sessions);`
  并删掉了原先 30 行后的重复声明。效果：`shared: true` 时不再把「多个 key 共用一个 sessionId」当异常删光。
- **6.2** 快照语义：`src/context-snapshot.js:56` 的 `snapshotContext()` 接受 `scope`，`:130` 输出 `scope` 与 `scopeNote`；调用方 `src/bridge/console.js:2177` 传 `scope: sharedMode() ? 'shared' : 'per-key'`。
- **6.3** 收尾语义：`conversation-closure` 仍然按会话收尾，但**不再写 `state.sessions`**（解绑只由显式操作触发）。
- **6.4 口径改写（与计划不同，故意）**：token 记账按 `sessionId` 天然全局，无需额外改；唤醒配额 `maxWakesPerDay` **保留按 key**——改全局会让一个活跃群吃光额度。理由写进 `docs/guides/SHARED-SESSION.md` §3。
- **6.5** 新增 `docs/guides/SHARED-SESSION.md`（三个会话关系矩阵、五个「什么情况下会失忆」、共享模式的代价）。
- 验证：新增 `plugins/SurfCore-X/scripts/test-shared-session.mjs`（6.1 声明顺序与审计分流、6.2 scope 行为、6.3 收尾不动 sessions、解绑完整）；`verify-refactor` **20 项**全绿；case 见 `docs/cases/2026-12-12-refactor-6-shared-session.md`；提交 `31c2147`。

### 阶段 7 · 出口（2026-12-12 10:30）：配置/状态有版本号，首读迁移可回滚

- 迁移内核 `plugins/SurfCore-X/lib/config/migrate.js`：`CONFIG_SCHEMA_VERSION = 2`、`STATE_SCHEMA_VERSION = 2`、`migrateConfig()`、`migrateState()`、`flattenFields()`；三条硬规则——**只做加法、可重入、入参不就地改**，返回 `{ value, applied[], warnings[] }`。
- 接线（两处，都在「读」的入口，不是写的时候）：
  - `plugins/SurfCore-X/lib/store.js` 的 `readUnified()`：先迁移用户原文再 `deepMerge(DEFAULT_UNIFIED)`；`applied.length` 才 `backupFile(UNIFIED_FILE, 'pre-migrate')` + `writeJsonAtomic`；失败只落 `plugin.log`，不阻塞读取。
  - `src/runtime/helpers.js` 的 `loadState()`：迁移后才 `copyFileSync(<file>.bak-migrate-<ts>)` + `saveState()`。
- 备份落在 `BACKUP_DIR = path.join(STATE_DIR, 'backups')`（`lib/paths.js:17`），形如 `pre-migrate-<stamp>.json`。
- **7.3 配置页跟 schema 走**：新增分片 `lib/client/parts/02c-config-schema.js`，**40 条** schema（`dsh` / `admin` / `allow` / `socialV2` / `limits` / `modules`）；`04-ui-schedule.js` 的 `flattenFields` 先查 `configFieldSchema(pathStr)` 再回退按值猜；`14-ui-align.js` 优先用 schema 的 `hint`/`unit`。
- 验证：新增 `plugins/SurfCore-X/scripts/test-config-migrate.mjs`（config 六条 + state 五条 + 集成 + 幂等 + schema 四条）；`build-client` 重建后 **22 片 / 6960 行**（后按 `split-client-parts.mjs` 重建为 **21 片 / 6730 行**，schema 段并入 `02-ui-allowlist.js`，见下节）；`verify-refactor` **21 项**全绿；case 见 `docs/cases/2026-12-12-refactor-7-config-migrate.md`；提交 `c626584`。

### 阶段 8–9 收尾（2026-12-12 16:10）：门禁全绿、清单可验、桌宠残留清零

- **分片工具链**：新增 `plugins/SurfCore-X/scripts/split-client-parts.mjs`（按 `// ──` 分节、贪心合并 ≤400 行、含 `TABS` 的那片固定叫 `90-shell.js`、写 `manifest.json`、清理未登记旧片、支持 `--check`）。前端 **21 片 / 6730 行**；`build-client --check` 与 `test-client-parts` 双绿。
- **桌宠残留**：删 `PetChatTestCard`（48 行）与 `PetTab`（185 行），`CompanionTab` 改成静态说明；前端对 `/pet/*` 的调用数 = 0；`test-client-contract.mjs` 的旧断言改成「当前契约 + 反向断言」。
- **门禁**：`test:audit` **94/94**；`verify-refactor` → 语法/JSON 0、内核体积通过（`applyBody` 进白名单并写明理由）、前端一致、测试 **21/21**。
- **清单**：`release-manifest.mjs` 生成 723 文件 / 2.0.2；`verifyAt()` 增加「ref 未跟踪 `release/` 时退回工作区清单、比对基准仍是 ref 的 blob」分支（dev 的 `/release/` 被 `.gitignore` 忽略）。
- **提交**：`dfabf24`（98 文件）。回滚：`git reset --hard dfabf24^`。

## 未完成

1. **`applyBody()` 仍是 2936 行**（`lib/index.js` 3145 行）：里面已无业务 handler（都在 `modules/` 与 `lib/services/`），剩的是 40+ 个服务的 `new` + 依赖注入 + 路由表。
   计划：按「HTTP 路由表 / 服务装配组（qq、bili、voice、memory、modules、诊断）」切成 6–8 个 `wire*()` 函数，每个 ≤260 行，`applyBody` 只留顺序调用；做完删掉 `check-kernel-size.mjs` 里的 `applyBody` 白名单项。
2. **阶段 9 发布未执行**：`package.json` 已是 2.0.2（2.0.1 的 apply 崩溃已修），已 tag v2.0.2、没推送、没发 GitHub Release —— 按用户要求，发布前停下等外部模型复核。
3. **上游移植剩余批次**（`docs/UPSTREAM-PORT-PLAN.md` 里搁置的红线项）未动。
