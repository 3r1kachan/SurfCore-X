# 2026-12-19 脱离 DSH 独立运行：本地 Agent（`src/agent/`）与独立模式接线

> 状态：**待发布**（未提交工作区改动；本批覆盖 `75c6080` 之后的工作区，含 `desktop/`、`src/agent/` 等新增未跟踪文件，`commits=worktree`）。
> 范围：`desktop/` 独立桌面壳 → `src/runtime/main.js` 独立模式接线 → `src/agent/` 本地 agent（provider / presets / MCP 客户端 / LocalAgentClient）→ `config.agent`、插件 UI、数据根、便携打包自检。
> 行号快照：主体 2026-12-19 19:15；19:29–19:31 的「审计修复（standalone-audit 第二轮）」及其影响的 `desktop/host/server.mjs`、`desktop/main.cjs`、`plugins/**` 行号为 19:36 快照（19:29–19:31 之后源码已冻结；最终便携构建 2026-12-19 19:40:41 完成，zip 202,621,697 字节）。若行号失效以函数名/字面量搜索为准。

## 现象

- 用户要「脱离 DSH 独立运行」：不先装 DSH 也能打开 SurfCore-X 桌面版，QQ 桥接能自己回消息、调 MCP 工具，并且整个目录能打成 zip 带走。
- 3.0.0 的 `desktop/` 壳已经能把插件宿主跑在 Electron 里（见 `2026-12-19-desktop-300.md`），但桥接的 AI 通道仍指向 DSH：改造前 `main()` 只有 `new NodeApiClient(cfg.dsh.baseUrl, …)` 一条路（现在它是 `src/runtime/main.js:992-1002` 的 DSH 分支）。没装 DSH 时没有人响应 `session.*` RPC，QQ 消息进来后模型永不回复；启动时还会无条件做 DSH 端口探测并尝试把结果写回 `config.json`（现 `src/runtime/main.js:974-991`，本地模式已跳过）。
- 同时，凡写死 `~/.dsh/surfcore` 的 MCP/SnowLuma 数据根、写死工作区的工具，在便携包（代码根 = 数据根 = appRoot）里会读写错目录。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 | Windows 10/11 x64 |
| 开发 Node | v24.21.0（`node --check` 与各 `test-*.mjs` 的运行环境） |
| SurfCore-X 版本 | 3.0.0（待发布，工作区未提交） |
| 基线 commit | `75c6080`（2026-12-19 14:29:02 +0800）；本批是其后工作区改动 |
| 安装方式 | 开发桌面：`cd desktop && npm start`（即 `electron .`，`main.cjs`）；开发桥接：根 `npm start`（`node src/bridge.js`，DSH 模式）；发布：`dist/SurfCore-X-3.0.0-win-x64.zip` |
| 模型协议 | OpenAI 兼容 `chat/completions`；默认 `https://api.deepseek.com`、`deepseek-chat`、Key 环境变量 `DEEPSEEK_API_KEY`、超时 120000ms（`src/agent/provider.js:6-9`），均可在 `config.agent` 覆盖 |

## 根因

- 代码位置：`src/runtime/main.js:968`（改造前没有 localMode 分支，只认 DSH 的 `NodeApiClient`，现 `:992-1002` 的 else 分支）；`src/runtime/helpers.js:892-909`（改造前没有 `agent`/`qq` 配置默认值）；`src/mcp-snowluma-safe.js:28-30`（此前数据根写死/默认仓库根，现优先 `SURFCORE_DATA_DIR`）；`src/mcp-fs.js:14`（工作区写死 `~/SurfCore-X-工作区`，现支持 `MCP_FS_WORKDIR`）。
- 问题链条：QQ 消息 → 桥接 → `api.prompt`（DSH RPC）→ DSH 会话事件流 → 回 QQ。没有 DSH 后端时这条链在第一步之后断开。要独立，就必须在桥接进程里实现一个「长得像 `NodeApiClient`」的本地对象，并把模型、提示词、工具、会话状态都接上。
- 为什么之前没发现：旧测试全部以 DSH 为后端，没有「本地模式」这条路径；`dsh/agent-presets` 的提示词以前只由 DSH 读取，本地没有读取方。本批首次给本地 agent 补了 mock SSE 单测（`scripts/test-local-agent.mjs` 等）。

## 完整逻辑

### 1. 链路

- **桌面主进程**：`desktop/main.cjs:45-48` 在最早设置 `SURFCORE_ROOT` / `SURFCORE_DATA_DIR`（= appRoot）和 `SURFCORE_AGENT_LOCAL='1'`（仅在未设时）；`:49-65` 找真 `node.exe` 写 `DSH_NODE`，找不到弹 `dialog.showErrorBox('SurfCore 缺少 Node 运行时', …)` 并 `console.warn`（`:59-64`，审计修复；**只弹窗 + 警告、不退出**，宿主仍会继续尝试启动）；`:66-69` 动态 import 并调用 `desktop/host/server.mjs` 的 `startHost()`；`:73` 起不来就 `dialog.showErrorBox('SurfCore 启动失败', …)`。
- **宿主 HTTP**：`desktop/host/server.mjs:79` `startHost`。`:79-90` 解析 dataDir（`options.dataDir || SURFCORE_DATA_DIR || SURFCORE_HOME || REPO_ROOT`，审计修复把 `SURFCORE_DATA_DIR` 提到 `SURFCORE_HOME` 之前）并再次写 `SURFCORE_DATA_DIR` / `SURFCORE_ROOT` / `SURFCORE_AGENT_LOCAL`；`:92-106` 只在 `config.json` 不存在时才从示例种子复制（**不覆盖已有配置**）；`:139-144` 只监听 `127.0.0.1` 随机端口，`:147-149` 拿到 `actualPort` 后**在加载插件之前**写 `SURFCORE_DSH_URL=http://127.0.0.1:<port>`；`:151-153` 监听之后才 `createHostCtx({ root: dataDir, port: actualPort, log })`（`desktop/host/ctx.mjs:40`、`:47`，修掉旧版 ctx 读 `config.dsh.baseUrl` 端口、把插件 `currentDshUrl()` 指到不存在的 3080 的问题；import 在 `server.mjs:17`）；`:155-166` 动态 import `plugins/SurfCore-X/lib/index.js` 并 `apply(host.ctx)`；`:127-131` 请求按插件注册的 `host.routes` 分发 `/dsh-surfcore/api/*`。`:133-136`（`:135`）请求异常返回 `{ok:false, code:'host.error', error, hint}`。
- **插件 → 桥接**：`plugins/SurfCore-X/lib/bridge.js:168-189` `start()` 里 `const env = { ...process.env }`（`:170`，所以桥接子进程继承宿主的 `SURFCORE_DSH_URL` / `SURFCORE_DATA_DIR` / `SURFCORE_AGENT_LOCAL`），然后 `spawn(nodeExe, [QQBOT_ROOT/src/bridge.js], { env, … })`（`:181-187`）；`src/bridge.js:12-16` 调 `src/runtime/main.js` 的 `main()`。
- **桥接进程内的分叉**（`src/runtime/main.js`）：`:63` `import { LocalAgentClient } from '../agent/local-client.js'`；`:968` `const localMode = cfg.agent?.enabled === true || process.env.SURFCORE_AGENT_LOCAL === '1'`；`:974` 本地模式**跳过** DSH 端口探测（条件 `!localMode && …`，探测加写回整块 `:974-991`）；`:992-1002` 本地模式 `new LocalAgentClient({ root: ROOT, dataDir: ROOT, config: cfg, log })`，否则仍是 `NodeApiClient(cfg.dsh.baseUrl, …)`；`:1003` 启动日志「独立模式：不连接 DSH，模型与 MCP 工具由本地 agent（src/agent）运行」；`:1461-1463` `auditDshHealth` 本地模式直接 return。
- **QQ 后端与事件接线（冻结前补齐）**（`src/runtime/main.js`）：`:60` import `createQQEngine`、`:61` import `createEngineBotAdapter`；`:445-450` 启动时 `const qqEngine = createQQEngine({ cfg, log, needEvents:false, fetchImpl })`（`src/qq-runtime/engine.js:36-39` 解析 `cfg.qq.backend`，缺省/空白 → `legacy-snowluma`；`:55` 是入口）；`:8000-8008` `const qqBackendLabel = qqEngine.backend === 'legacy-snowluma' ? 'SnowLuma' : `QQ 后端(${qqEngine.backend})``，`bot = legacy ? new SnowLumaWebSocketClient(...) : createEngineBotAdapter({ engine: qqEngine, config: cfg, log })`；新增 `src/qq-runtime/engine-bot.js:28` `createEngineBotAdapter` 把 QQEngine 的事件流与 `engine.request()` 动作接成 `main.js` 需要的 bot 接口（事件订阅 + `sendGroupMessage` 等糖方法，见 `:1-9`）。token 自愈只在 legacy 跑：`:8100` `syncTokenToFile` 仅 legacy 调用、`:8212` `healTokenIfStale` 非 legacy 直接 return；日志标签改用 `:8001` 的 `qqBackendLabel`。`src/mcp-snowluma-safe.js:23`、`:95` 也改用 `createQQEngine` 走同一后端。
- **LocalAgentClient**（`src/agent/local-client.js`，运行在 QQ 桥接子进程里）：`callUnary`（`:206`）→ `_dispatch`（`:223-305`）实现桥接实际用到的 DSH RPC 子集：`session.create` / `session.list` / `session.rename` / `session.modelCatalog` / `session.models` / `session.selectModel` / `session.prompt` / `workspace.create` / `workspace.rename` / `workspace.archiveSession` / `agentPresets.list` / `settings.describe` / `settings.update`；未知方法抛 `local.unknown-method`（`:303`）。另暴露 `respond` / `stopSessionWork` / `cancelTurn`（`:151-153`）。事件经 `_emitEvent`（`:707`）→ `_emit`（`:714`）以 `session/event` 推送，事件体 `{seq, time, type, data}`（`:701-702`）。
- **模型调用**：`_runTurn`（`:554`）→ `resolveAgentEndpointConfig`（`src/agent/provider.js:175`）→ `streamChatCompletion`（`provider.js:234`）发起 OpenAI 兼容 `chat/completions`，内部解析 SSE 流、聚合成 `{ text, toolCalls, usage }`。默认 baseUrl / Key 环境变量名 / 模型 / 超时见 `provider.js:6-9`；请求可带 `tools` 与 `reasoningEffort`（`local-client.js:578-588`）。
- **提示词与工具白名单**：`_buildMessages`（`:513`）每回合调用 `buildSystemPrompt({ root, presetId, model })`（`src/agent/presets.js:147`），读取 `<root>/dsh/agent-presets/<id>/agent.cordis.yml`（提示词条目 `persona`）与 `preset.yml`（元数据）（`presets.js:13-16`、`:102`、`:147`）；`_toolsForSession`（`:497`）用 `isAllowedTool`（`presets.js:205`）与 `isOwnerOnlyTool`（`presets.js:189`）过滤 MCP 工具。
- **工具（MCP stdio 子进程）**：`_mcpDefs`（`:457-478`）固定 5 个：`snowluma` → `src/mcp-snowluma-safe.js`、`social` → `src/mcp-social.js`、`fs` → `src/mcp-fs.js`、`web-search-safe` → `src/mcp-web-search-safe.js`、`modules` → `src/mcp-modules.js`。每个子进程用 `process.execPath` 拉起并带 `ELECTRON_RUN_AS_NODE=1` 与 `SURFCORE_ROOT` / `SURFCORE_DATA_DIR` / `SURFCORE_AGENT_LOCAL='1'` / `SURFCORE_DSH_URL`（`:459-467`）。工具名 `mcp__<server>__<tool>`，`serverName` 必须叫 `snowluma`（`:471-473` 注释）才命中 preset / qq-tool-restrict 白名单里的 `mcp__snowluma__*`。
- **状态**：`state/local-agent.json`（`local-client.js:117`；`_loadState` `:158`；`_save` `:175`）。`_save` 先写 `.tmp` 再 `rename`（`:183-185`），并剥掉历史里的图片（`:179`，`stripImagesFromHistory`）。
- **设置页**：`plugins/SurfCore-X/lib/client/parts/03-ui-fields.js:29` 起的「独立模式 · AI 模型」字段组（编译进 `plugins/SurfCore-X/lib/client.js`）：`agent.enabled` / `baseUrl` / `chatUrl` / `apiKey` / `apiKeyEnv` / `provider` / `model` / `reasoningEffort`。文案：桌面版强制走独立模式；DSH 插件模式打开开关也改走这里；保存后重启 QQ 桥接生效。同文件 `:50-58` 还有「QQ 协议后端（QQEngine）」字段组：`qq.backend` / `qq.homeDir` / `qq.httpUrl` / `qq.wsUrl` / `qq.accessToken` / `qq.uin` / `qq.autoStart`。
- **配置默认值**：`src/runtime/helpers.js:892-902` `agent`（`enabled:false`、`baseUrl:''`、`chatUrl:''`、`apiKey:''`、`apiKeyEnv:'DEEPSEEK_API_KEY'`、`model:''`、`reasoningEffort:''`、`provider:''`）；`:905-909` `qq`（`backend:'legacy-snowluma'`、`enabled:false`）。都是缺省合并，已有 `config.json` 的值优先。
- **环境变量读者（grep 结果）**：
  - `SURFCORE_AGENT_LOCAL`：写 `desktop/main.cjs:48`、`desktop/host/server.mjs:90`、`local-client.js:464`；读 `src/runtime/main.js:968`、`plugins/SurfCore-X/lib/index.js:3196`（退出清理时仅本地模式停桥接，审计修复）。
  - `SURFCORE_DATA_DIR` / `SURFCORE_ROOT`：`src/runtime/helpers.js:140`（`SURFCORE_DIR`）、`src/character-persona.js:27-31`、`src/mcp-social.js`、`src/mcp-modules.js`、`src/mcp-snowluma-safe.js:28-30`、`src/mcp-fs.js:14`（`MCP_FS_WORKDIR`，默认 `~/SurfCore-X-工作区`）、`plugins/SurfCore-X/qq-tool-restrict.mjs:239-246`、`scripts/verify-gate-tools.mjs`。
  - `SURFCORE_DSH_URL`：写 `desktop/host/server.mjs:149`；读 `src/agent/local-client.js:466`、`src/bridge/console.js:625`（`/api/status` 回报实际生效地址，审计修复）（传给 MCP 子进程）、`src/mcp-modules.js:55`（显式地址优先，否则去枚举 DSH 端口，`:117` 的报错文案提示设 `SURFCORE_DSH_URL`）。
  - `MCP_FS_WORKDIR`：`src/mcp-fs.js:14`。
- **构建自检**：`scripts/build-portable.mjs:142-203`（5.1 节）检查 `src/agent`、`src/qq-runtime`、`dsh/agent-presets` 是否进包、preset 是否有可用 `agent.cordis.yml`、每个 `src/mcp-*.js` 是否进包、`node_modules` 是否有 `@modelcontextprotocol/sdk` / `zod` / `js-yaml`；仅当 `src/qq-runtime` 真 import `'ws'` 时才强制 `ws`（`:182-203`）。
- **谁读 `state/local-agent.json`**：只有 `LocalAgentClient` 自己（`_loadState` 启动读、`_save` 写）。owner 判定另外读 `state/wake-requester.json`（`:445`，见机制）。
- **QQ 运行时（冻结前已接线）**：`src/qq-runtime/` 共 11 个文件（adapter/core/discovery/engine-bot/engine/external-onebot/index/mock/server/starter/transport）。运行时引用：`src/runtime/main.js:60-61`、`:445`、`:8008`，`src/mcp-snowluma-safe.js:23`、`:95`，`scripts/audit-bridge-harness.mjs:65`；测试：`scripts/test-qq-runtime.mjs`（290）、`scripts/test-qq-engine.mjs`（70）、`scripts/test-qq-engine-bot.mjs`（5）；`build-portable` 5.1 检查它是否进包。默认 `qq.backend=legacy-snowluma` 仍走原 SnowLuma SDK/WS 路径（行为不变），`external-onebot` / `mock` 才走 `createEngineBotAdapter` 新路径。

### 2. 机制

- **契约适配，而不是重写 DSH**：桥接只认识 `NodeApiClient` 的 `callUnary(method, payload)` 与 `session/event` 事件流。`LocalAgentClient` 把桥接会调用的方法在 `_dispatch` 里换成「内存会话 + 本地回合」；没实现的方法显式抛 `local.unknown-method`（`local-client.js:303`）。因此以后桥接新增 DSH RPC 时，本地模式会报错而不是装死。
- **回合时序**：`session.prompt` → `_enqueue`（`:411`）→ `_pumpSession`（`:417`）串行处理该会话队列（同一会话不会并发回合）→ `turn/start` → `streamChatCompletion`（provider 内一次 HTTP 请求完成 SSE 聚合）→ 若无 `tool_calls`，把 `assistant` 文本追加历史并 `turn/end {reason:{kind:'completed'}, text}`；若有 `tool_calls`，把 assistant（含 `tool_calls`）与每条 `role:'tool'` 结果追加进 `messages` 再请求，循环直到模型不再要工具或到 `MAX_STEPS=12`（`:576`）。
- **事件不是 token 流**：`assistant/message` 在每个 step 聚合完成后发一条（`:593-604`），不是逐 token delta。桥接的 `createTurnCollector`（`src/dsh-client.js:951`）收集文本，`turn/end` 时返回 `{ turn: event.data.turn, reason: event.data.reason, text }`（`:977`，`reason` 原样透传）；`src/runtime/main.js:7713` 只在 `reason.kind === 'completed' && text.trim()` 时当回复发出；`aborted` 分支只 log（`main.js:7879-7881`）。
- **错误形状（冻结前已修）**：本地 `turn/end` 的 error 是**扁平** `{kind:'error', message}`（`src/agent/local-client.js:696-699`），而 DSH 客户端给的是 `{kind:'error', error:{message}}`；`src/dsh-client.js:977` 只原样透传 `reason`。本批初稿发现 `main.js` 原来只读 `ended.reason.error?.message ?? '未知错误'`，本地模式的真实错误（缺 Key、模型 401、网络断等）在桥接日志里会退化成「未知错误」；冻结前 lead 已修：`src/runtime/main.js:7861-7864` 改为 `ended.reason.error?.message ?? ended.reason.failure?.message ?? ended.reason.message ?? '未知错误'`，learner 侧 `main.js:7547-7550` 同样补了 `?? learnerEnded.reason?.message`。错误仍只 log + `appendActivity`（`:7867-7869`），不发到 QQ。
- **QQ 后端切换（冻结前补齐）**：`src/qq-runtime/engine.js:36-39` 的 `resolveQQBackend` 只看 `cfg.qq.backend`（缺省/空白 → `legacy-snowluma`），`:547` 对不支持的 backend 抛 `INVALID_ARGUMENT` 并给出可选值；`main.js:8002-8008` 按 `qqEngine.backend` 二选一：legacy 走 `new SnowLumaWebSocketClient(...)` 且事件仍由 `main.js` 用 SDK 客户端维护（`createQQEngine` 传 `needEvents:false`，不重复开 WS）；非 legacy 走 `createEngineBotAdapter`（`engine-bot.js:28`），事件订阅与 `sendGroupMessage` 等动作都经 QQEngine 转成 OneBot 事件/`engine.request()`。`main.js:8100` 的 `syncTokenToFile`、`:8212` 的 `healTokenIfStale` 仅 legacy 执行。注意 `config.qq.enabled` 目前没有消费者（全仓 grep 只有示例/默认值），真正决定后端的是 `qq.backend`。
- **所有权（谁能用 owner 专属工具）**：`_isOwnerSession`（`:443-455`）读 `state/wake-requester.json` 的 `bySession[sessionId]`，要求 `at` 距现在 < `OWNER_FRESH_MS`（`:25`，10 分钟）且 `entry.qq` 去掉非数字后等于 `config.ownerQQ`；读不到/过期/`ownerQQ` 为空都返回 false（安全侧默认）。工具过滤是「preset 白名单 &&（owner || 非 owner-only）」：`_toolsForSession:500-503`。owner-only 名单：`mcp__fs__*` 前缀 + `see_now`（`presets.js:60-61`）。
- **preset 机制**：`dsh/agent-presets/<id>/agent.cordis.yml` 提供提示词、`preset.yml` 提供元数据；`qq-gate` 在 `NO_TOOLS_PRESETS`（`presets.js:19`）→ 不给工具。系统提示每回合重新读盘构建（`local-client.js:517`），`isAllowedTool` 也每回合重新列表（`:501`）→ 改 preset 文件下一回合生效，不需要重启。
- **长度与步数上限**：`MAX_STEPS=12`、`MAX_HISTORY_MESSAGES=80`、`MAX_TOOL_OUTPUT=24000`（`:22-24`）。单条工具输出超 24000 字符会被截断并加「…（已截断）」（`:662-664`）；历史只保留最近 80 条（`:542-547`）；12 步用尽时回默认文本「（已达到本轮最大工具步数，先回报到这里）」（`:682-685`）。
- **失败路径（当前实现）**：
  - 缺 Key：`local-client.js:569-570` 抛 `LLM_API_KEY_MISSING`，文案「未配置模型 API Key：请设置环境变量 <apiKeyEnv> 或在 config.agent.apiKey 里填写」。
  - 模型错误码（`provider.js`）：`LLM_ABORTED`（:313）、`LLM_STREAM_ERROR`（:470/:529/:641/:703）、`LLM_STREAM_PARSE`（:500）、`LLM_BAD_JSON`（:553）、`LLM_NETWORK_ERROR`（:708）等，经 `makeError(message, code, {hint})` 生成；`_runTurn` catch 后 `_emitEvent('turn/end', {reason:{kind:'error', message}})`。
  - MCP 单个服务启动失败：`McpToolManager.start` 返回 `{errors}`（`src/agent/mcp-client.js:43`），`_ensureMcp` 逐条 log 且**仍返回 true**（部分工具可用，`local-client.js:483-489`）；整体抛错才返回 false，工具面为空但纯文本回合继续（`:490-493`）。
  - 工具调用失败：`out.ok === false` → `tool/result` 里 `isError:true`、文本 `${out.code}: ${out.error}`；抛异常 → `MCP_CALL_FAILED: …`；两者都作为 `role:'tool'` 回喂模型（`:648-677`）。
  - 状态写盘失败：只 log「本地 agent：状态落盘失败（继续运行）」（`:186-188`）；`_loadState` 解析失败直接返回空 base（`:170-172`），**不备份、不提示**（静默丢历史，见残余）。
- **数据根约定**：独立模式「代码根 = 数据根 = appRoot」。所有能改的路径都优先 `SURFCORE_DATA_DIR`（或 `SURFCORE_ROOT`），旧 DSH 模式默认 `~/.dsh/surfcore` 保留；`SURFCORE_DSH_URL` 只指向本宿主回环地址，MCP 的 `modules` 工具借它回调 `/dsh-surfcore/api/modules/_tool`。
- **密钥**：`config.agent.apiKey` 或环境变量（默认 `DEEPSEEK_API_KEY`）只在 `resolveAgentEndpointConfig` 之后作为请求头发给用户配置的端点；不写进 `state/local-agent.json`（`scripts/test-local-agent.mjs` 断言落盘序列化不含 `test-key`）。`config.json` 本身由用户维护，打包白名单不包含它。

### 3. 爆炸半径

- 进程：1 个 Electron 主进程（宿主 + 插件）＋ 1 个 QQ 桥接子进程（`local-client` 在这里）＋ 最多 5 个 MCP stdio 子进程（首个回合 `_ensureMcp` 时才拉起）。QQEngine 与 engine-bot 适配器在桥接进程内（`src/runtime/main.js:445`、`:8008`），不额外起进程；默认 `qq.backend='legacy-snowluma'` 仍走原 SnowLuma SDK/WS。
- 计分：1 个桥接进程 × 3 类读者（模型回合 / 5 个 MCP 子进程 / 设置页与打包自检）× 报错=1 ≈ **3 分**；另有 3 处静默面按静默=3 折算未计入：MCP 部分启动失败只写日志、`state/local-agent.json` 损坏时静默清空、错误分支仍只写日志不发 QQ（错误文案冻结前已修为 `?? ended.reason.message`，但若错误对象一个 message 字段都没有仍显示「未知错误」）。
- 用户数据：新增 `state/local-agent.json`（会话、工作区、设置、历史文本；`_save` 剥掉图片），落在 `SURFCORE_DATA_DIR/state/`。属于用户数据，**不能进分享包**（`build-portable` 白名单不含 `state/` 数据）。`state/wake-requester.json` 被只读用于 owner 判定。
- 密钥：读 `config.agent.apiKey` / 环境变量；不落 state。发往用户配置的 baseUrl（默认 `https://api.deepseek.com`）；**会花钱**（模型 token 计费），只有用户配好 Key 并启用本地模式才会发生。
- 旧 DSH 模式：`cfg.agent.enabled !== true` 且未设 `SURFCORE_AGENT_LOCAL` 时走原 `NodeApiClient` 路径（`main.js:992-1002` 的 else 分支）；`qq.backend` 保持缺省 `legacy-snowluma` 时仍用 `new SnowLumaWebSocketClient(...)`（`main.js:8002-8008`）。受影响范围是「设置了 `SURFCORE_DATA_DIR`/`SURFCORE_ROOT` 的用户」与 `loadConfig` 合并的新默认字段（不覆盖已有值）。桌面壳**总是**设置 `SURFCORE_AGENT_LOCAL='1'`，即桌面版强制本地模式，与 `agent.enabled` 无关（UI 文案已写明）。

### 4. 取舍

- **路线 A：继续只做 Electron 壳，要求用户先装 DSH。** 收益：零新代码；成本：不满足「脱离 DSH」；风险：DSH 版本/端口/会话锁继续耦合，便携包带不走。否。
- **路线 B（选定）：在 `src/agent/` 本地实现 `NodeApiClient` 的最小子集（`LocalAgentClient`）+ OpenAI 兼容 provider + 复用现有 MCP stdio 工具 + 复用 `dsh/agent-presets` 的提示词/白名单，用 `config.agent.enabled` 或 `SURFCORE_AGENT_LOCAL=1` 切入，DSH 模式保持原样；QQ 传输沿用同批 QQEngine（`qq.backend` 决定后端，legacy 路径不动）。** 收益：零外部依赖、整包可带走、复用面大；成本：要自己实现会话/事件/工具循环/所有权/状态，并维护两条 QQ 后端的事件适配；风险：与 DSH/旧 QQ 行为细节有差异（已经踩到错误字段差异）；回滚容易（不设开关即回 DSH 模式，桌面壳除外；`qq.backend` 回 `legacy-snowluma`）。
- **路线 C：便携包内带一份 DSH，或另起 DSH headless 子进程做后端。** 体积/许可/升级成本高，且 `~/.dsh` 会话存储、端口冲突仍在；不选。
- **路线 D：单独起一个模型网关/CLI 子进程做 agent。** 多一层进程与 IPC 契约，收益不明显；不选。

### 5. 生效与重启

| 改什么 | 谁读 | 生效方式 |
| --- | --- | --- |
| `config.json` 的 `agent.*` / `qq.*` | `src/runtime/helpers.js:892-909` `loadConfig` → `main()` 启动读：`agent.*` 进 `LocalAgentClient`（`main.js:992-1002`），`qq.backend` 进 `createQQEngine`（`main.js:445`） | 保存后**重启 QQ 桥接**（顶栏或控制台停/启）；`agent.enabled` 决定 localMode，`qq.backend` 决定 QQ 后端 |
| `SURFCORE_AGENT_LOCAL` / `SURFCORE_DSH_URL` / `SURFCORE_DATA_DIR` | 宿主 `server.mjs:87-90`、`:149` 写入；桥接子进程继承（`plugins/SurfCore-X/lib/bridge.js:170`），MCP 子进程继承（`local-client.js:459-467`） | 重启 Electron/宿主；env 必须早于插件 import（`server.mjs:149` 在 `:159` 动态 import 之前） |
| `desktop/main.cjs`、`desktop/host/*`、`desktop/renderer/*` | Electron 主进程 / 宿主静态服务（`createHostCtx` 用实际监听端口，`ctx.mjs:40`、`:47`） | 重启 Electron（`cd desktop && npm start` 或 exe） |
| `src/agent/*`、`src/qq-runtime/*`、`src/runtime/main.js`、`src/runtime/helpers.js`、`src/mcp-*.js` | QQ 桥接子进程及其 MCP 子进程 | 停掉再启动 QQ 桥接（或重启桌面）；只刷新页面不会重新加载 |
| `plugins/SurfCore-X/lib/client/parts/*.js` | 插件设置页/渲染层 | `node plugins/SurfCore-X/scripts/build-client.mjs` 重建 `lib/client.js` 后刷新页面（宿主静态 `cache-control: no-store`，`server.mjs:64`） |
| 审计修复：`plugins/SurfCore-X/lib/{store.js,services/config.js,services/overview.js,index.js}`（`plugins/surfcore/` 镜像同步） | 插件宿主进程（Electron 主进程内 `apply`；DSH 模式为 DSH 插件进程） | 重启 Electron（或 DSH 重载插件）；设置页保存默认走已有 HTTP 路由，但模块代码要重启才重新加载 |
| 审计修复：`src/bridge/console.js`（`/api/status` dshBaseUrl）；`desktop/host/server.mjs`（dataDir 优先级）、`desktop/main.cjs`（缺 node.exe 弹窗 + console.warn，不退出） | 桥接子进程；Electron 主进程/宿主 | 重启 QQ 桥接（console.js）；`server.mjs`/`main.cjs` 需重启 Electron；`scripts/test-standalone-fixes.mjs` 为测试脚本，`node scripts/test-standalone-fixes.mjs` 即时生效 |
| `desktop/renderer/main.jsx` | 桌面渲染层 | `node desktop/scripts/build-renderer.mjs` 后刷新/重启 |
| `dsh/agent-presets/*` | `presets.js`（每回合读：`local-client.js:517`、`:501`） | **下一回合**生效，不需重启 |
| `scripts/build-portable.mjs` | 打包时 | 重新运行 `node scripts/build-portable.mjs`；现有 `dist/`、zip 不会自动更新 |
| `state/local-agent.json` | `LocalAgentClient._loadState` 启动读、`_save` 每次状态变更写 | 即时；损坏则下次启动静默回空 base |

### 6. 验证

本 case 实际跑过的（2026-12-19 18:47–18:49 首轮；19:15 代码冻结后复跑，均 exit 0）：

```bash
node scripts/test-agent-provider.mjs      # → 10 passed, 0 failed（共 10 项）
node scripts/test-agent-presets.mjs       # → 全部通过：70 项断言
node scripts/test-agent-mcp-client.mjs    # → ✓ test-agent-mcp-client 全部通过（工具收集、OpenAI 形状、成功/失败/不存在/参数错误、启动失败隔离、名称截断、close）
node scripts/test-local-agent.mjs         # → ✓ test-local-agent 全部通过（文本回合 / tool_call 回合 / 无 Key 失败路径 / 状态落盘）
node scripts/test-qq-engine-bot.mjs       # → QQEngine bot 适配器：5 项通过
node scripts/test-qq-engine.mjs           # → ===== QQEngine 自测结果：70 通过 / 0 失败 =====（离线）
node scripts/test-qq-runtime.mjs          # → ===== QQ runtime 自测结果：290 通过 / 0 失败 =====（离线，未触达真实 QQ / SnowLuma）
node plugins/SurfCore-X/scripts/build-client.mjs --check   # → client.js 与 parts 一致（7112 行，22 段）
node plugins/SurfCore-X/scripts/test-host-smoke.mjs        # → SMOKE OK
```

外加 14 个文件的 `node --check` 全部 exit 0（清单见下「验证记录」）。

**审计修复轮（19:29–19:31，standalone-audit 第二轮）本 case 19:35–19:36 复跑，全部 exit 0**：

```bash
node scripts/test-standalone-fixes.mjs   # → 16 个 ✓，末尾「✅ 独立模式配置回归通过」（临时 SURFCORE_DATA_DIR，不碰真实配置）
node plugins/SurfCore-X/scripts/test-store.mjs           # → store tests OK
node plugins/SurfCore-X/scripts/test-admin-config-api.mjs # → admin config API tests OK
node plugins/SurfCore-X/scripts/test-config-migrate.mjs   # → ✅ 配置/状态迁移通过（v1→v2、幂等、备份、回写不丢值…）
node plugins/SurfCore-X/scripts/test-apply-wiring.mjs     # → ✅ 装配冒烟通过：apply 跑完、4 条路由、核心接口都没 404
node plugins/SurfCore-X/scripts/test-bridge-status.mjs    # → bridge-status tests OK
node plugins/SurfCore-X/scripts/test-host-smoke.mjs       # → SMOKE OK
node scripts/test-audit.mjs                               # → Audit suite: 94/94 scripts passed.（exit 0）
```
另外本轮 7 个改动文件 `node --check` 全 exit 0（store.js / services/config.js / src/bridge/console.js / desktop/host/server.mjs / desktop/main.cjs / services/overview.js / lib/index.js）。

主会话报（本 case 未复跑）：`scripts/test-client-parts.mjs` 通过（22 段 / 7112 行 / sha=414c9e2eb2c9）；renderer bundle 于 19:34 重建，最终包内 `renderer/bundle.js` 618,723 字节（604.2 KiB，sha256 前 12 位 `0C5291D7BED6`，源码=dist=E 一致）。

**最终构建（2026-12-19 19:32 启动 → 19:40:41 完成，exit 0；审计修复后的冻结快照）**：主会话 `node scripts/build-portable.mjs` → exit 0；`dist/SurfCore-X-3.0.0-win-x64.zip` **202,621,697 字节（约 193.2 MB）**，写入时间 19:40:41；`dist/portable/SurfCore-X-3.0.0-win-x64/resources/app/` 含 `src/agent/`（4 文件：local-client.js、mcp-client.js、presets.js、provider.js）、`src/qq-runtime/`（11 文件，含 engine.js、engine-bot.js）、`dsh/agent-presets/`（4 个 preset：mc-chat / qq-chat / qq-chat-v2 / qq-gate）、`src/` 下 6 个 `mcp-*.js`（mcp-fs / mcp-host-server / mcp-modules / mcp-snowluma-safe / mcp-social / mcp-web-search-safe）；无 `config.json`、`state/` 为空、无 `roles/default` / `characters` / `memory` / `bili` 用户数据。源码 ↔ dist ↔ E 三方 SHA-256 前 12 位一致（本 case 19:44 复核 11 个关键文件，清单见下「验证记录」）。E 测试应用 `E:\SurfCore-X-3.0.0-win-x64\resources\app` 已按源码同步（src/plugins/host/renderer/scripts/tools/dsh/node_modules/runtime + main.cjs/package*.json/README*/RULES.md/config.example.json/LICENSE），保留用户 `config.json`（mtime 仍 17:16:20）与 `state/` 5 个文件（alignment-brief.md、bridge.lock、bridge.log、console-token、current-role.json）。D 安装（`D:\才不是大肥鱼\surfcore`）主会话报已同步审计轮 6 个文件（store.js、services/config.js、services/overview.js、lib/index.js、src/bridge/console.js、scripts/test-standalone-fixes.mjs；D 无 `desktop/`；本 case 未复核 D）。**未做**：新 zip 解压后零配置启动的真实 Electron / 模型 / QQ 端到端冒烟（E 是保留用户配置与 state 的覆盖升级测试应用，不等同于全新解压）。

**没有跑 / 未实测**：真实 Electron 窗口启动、真实模型 SSE 流式回复、真实 QQ/SnowLuma/OneBot 端到端收发、完整回归 `npm run test:regressions`、真实隐私基线扫描（离线环境）。`scripts/test-audit.mjs` 已在 19:35–19:36 由本 case 复跑 → `Audit suite: 94/94 scripts passed.`（exit 0），但其中 voice 系列部分用例因目录缺失被跳过，不算实测通过。新 zip 未从解压后零配置启动做真实 Electron 端到端冒烟。

手工验证（发布前应做，本次未做）：

1. `cd desktop && npm start`（或解压新包后跑 `SurfCore-X.exe`）；看宿主日志有 `独立模式：不连接 DSH…`（桥接启动后）。
2. 在设置页「独立模式 · AI 模型」填 Key（或设 `DEEPSEEK_API_KEY`）、保存、重启 QQ 桥接。
3. 发一条 QQ 消息：应收到模型回复；`state/local-agent.json` 出现对应会话与历史；无 Key 时桥接日志应出现「未配置模型 API Key…」而不是「未知错误」（错误形状已在 `src/runtime/main.js:7861-7864` 修复）。
4. 宿主 API 仍可访问：`GET http://127.0.0.1:<port>/dsh-surfcore/api/app/modules` → 200。

### 7. 回滚与残余（含未验证）

**回滚**

- 本批是未提交工作区改动：已跟踪文件先备份/隔离再用 `git checkout -- <路径>` 恢复；未跟踪新目录（`desktop/`、`src/agent/`、`src/qq-runtime/`、新测试脚本）**不要硬删**，整目录 rename 到 `_backups/` 或 `~/.dsh/_quarantine/` 即可回滚。打包产物回退用冻结前的备份（残余 2：18:35 旧 zip 已作废，不再作为发布物）。
- 运行时回滚到 DSH 模式：`config.agent.enabled=false` 并移除 `SURFCORE_AGENT_LOCAL` 环境变量 → `main.js:968` 的 `localMode` 为 false，走 `NodeApiClient`。**桌面版**在 `desktop/main.cjs:48` 与 `server.mjs:90` 强制设该变量，不能只改配置回 DSH，需要回退这两个文件（或发布新壳）。
- QQ 后端回退：`config.qq.backend='legacy-snowluma'`（默认值）→ `main.js:8002-8003` 走 `SnowLumaWebSocketClient`，不经过 `createEngineBotAdapter`；改完需重启 QQ 桥接。
- 改回后需**重启 QQ 桥接**（并重启桌面若改了宿主）。

**残余 / 未验证（按优先级）**

1. **错误形状已修（冻结前补丁），但缺消费端回归断言**：`src/agent/local-client.js:696-699` 发扁平的 `{kind:'error', message}`（DSH 客户端给 `{kind:'error', error:{message}}`，`src/dsh-client.js:977` 原样透传 `reason`）。本批初稿发现 `main.js` 只读 `ended.reason.error?.message ?? '未知错误'` 会把本地真实原因（缺 Key、401、网络断）退化成「未知错误」；冻结前 lead 已修：`src/runtime/main.js:7861-7864` 加了 `?? ended.reason.failure?.message ?? ended.reason.message`，learner 侧 `:7547-7550` 加 `?? learnerEnded.reason?.message`。错误仍只 log + `appendActivity`（`:7867-7869`），不发到 QQ。现有 `scripts/test-local-agent.mjs:165-166` 只断言本地 `reason.message` 含「未配置模型 API Key」，**没有**新增经 `createTurnCollector`/main.js 消费端的回归断言；建议补一条。
2. **便携包：最终构建（19:40:41）已生成并核对，但仍未做真实端到端**：`node scripts/build-portable.mjs` 19:32 启动 → 19:40:41 完成 exit 0；`dist/SurfCore-X-3.0.0-win-x64.zip` 202,621,697 字节（约 193.2 MB），写入时间 19:40:41；`dist/portable/SurfCore-X-3.0.0-win-x64/resources/app/` 含 `src/agent/`（4 文件）、`src/qq-runtime/`（11 文件，含 engine.js、engine-bot.js）、`dsh/agent-presets/`（4 个 preset）、`src/` 下 6 个 `mcp-*.js`；无 `config.json`、`state/` 为空、无 `roles/default`、`characters`、`memory`、`bili`；`renderer/bundle.js` 618,723 字节（604.2 KiB）。源码 ↔ dist ↔ E 的 11 个关键文件 SHA-256 前 12 位一致（列表见「验证记录」）。E 测试应用 `E:\SurfCore-X-3.0.0-win-x64\resources\app` 已按源码覆盖同步，保留用户 `config.json`（mtime 17:16:20）与 `state/` 5 个文件（alignment-brief.md、bridge.lock、bridge.log、console-token、current-role.json）；D 安装（`D:\才不是大肥鱼\surfcore`）主会话报已同步审计轮 6 个文件（D 无 `desktop/`，本 case 未复核 D）。**未做**：新 zip 解压后零配置启动的真实 Electron / 模型 / QQ 冒烟（E 是保留配置与 state 的覆盖升级测试应用，不等同于全新解压）；历史 19:22 第一轮与 18:35 旧包均已作废，不再作为发布物。
3. **`src/qq-runtime/` 已接线（冻结前补），但只到离线单测**：11 个文件（新增 `engine.js`、`engine-bot.js`），运行时引用见链路；默认 `qq.backend='legacy-snowluma'` 仍走原 SDK/WS 路径（行为不变），`external-onebot` / `mock` 走 `createEngineBotAdapter`（`engine-bot.js:28`）。只跑了离线测试（test-qq-runtime 290、test-qq-engine 70、test-qq-engine-bot 5），未连真实 OneBot/QQ；main.js 事件区（`:8000-8008` 等）改动面大，legacy 路径未做真机回归。另：`config.qq.enabled` 全仓无消费者，真正决定后端的是 `qq.backend`；engine 认的 `qq.httpUrl/wsUrl/homeDir/...` 未进 `config.example.json`/UI，需手填。
4. **没做真实端到端**：本地 agent 单测用 mock SSE 与 `_ensureMcp = async () => false` 桩，不真起 MCP、不真调模型。未验证真实 Electron 进程里桥接/宿主/env 继承、真实模型 SSE、真实 QQ 收发、5 个 MCP 子进程在便携包里的可启动性。
5. **`state/local-agent.json` 损坏静默清空**：`_loadState`（`:158-173`）catch 返回空 base，无备份/无提示/无日志 → 用户历史会话静默丢失（静默=3）。类似 `docs/PITFALLS.md` 的制度要求「失败必须可见」，建议后续补隔离 + 日志。
6. **owner 判定较脆**：依赖 `state/wake-requester.json` 的 `bySession` 与 `at` 10 分钟新鲜度；过期/缺失 → 所有 owner-only 工具（`mcp__fs__*`、`see_now`）被安静过滤，无提示；`ownerQQ` 为空时同理。属安全侧降级，但用户只会看到「工具没了」。
7. **限额**：12 步工具循环、80 条历史、24000 字符输出截断——长任务会被截断或提前收尾（`local-client.js:22-24`、`:682-685`）。
8. **未覆盖的 RPC**：只实现了 `_dispatch` 里的 13 个方法；桥接其它路径若调了别的 RPC 会得 `local.unknown-method`，仅写日志。未见回归测试覆盖「桥接全量 RPC × 本地客户端」。
9. **未跑全量门禁**：`scripts/test-audit.mjs` 已于 19:35–19:36 复跑 → `Audit suite: 94/94 scripts passed.`（exit 0；其中 voice 系列部分用例因目录缺失被跳过，不算实测通过）；`npm run test:regressions` 全量未跑；`privacy-scan` 既有失败见 16:25 批次，本批新增文件是否触发未复核（离线环境，真实隐私基线扫描未做）。
10. **客户端构建已一致**：冻结后复跑 `node plugins/SurfCore-X/scripts/build-client.mjs --check` → `client.js 与 parts 一致（7112 行，22 段）`；renderer `bundle.js` 19:34 重建后为 618,723 字节（604.2 KiB，sha256 前 12 位 `0C5291D7BED6`），源码=dist=E 一致。发布前如再改 parts 需重新 `build-client.mjs`。
11. **同批其它新文件的文档**：`desktop/` 壳、`src/qq-runtime/`、`scripts/build-portable.mjs` 由各自 case/批次记录（`2026-12-19-desktop-300.md` 等）；本 case 只负责独立 agent 与接线逻辑。
12. **审计修复（19:29–19:31）只到离线单测/静态检查**：新增 `scripts/test-standalone-fixes.mjs` 覆盖 ①② 的 HTTP 路径与 ⑤⑥⑦ 的装配不炸，但没有专门断言覆盖：真实 Electron 缺 `node.exe` 的弹窗可见（⑤）；退出后无孤儿 node / 桥接（⑦，`void stopBridge()` 为异步 + 1.5s 兜底窗口）；独立宿主下桥接 ≥2 分钟不误重启（③）；DSH 模式 `dshMode` 非空（⑥）；`SURFCORE_DATA_DIR` 优先于 `SURFCORE_HOME`（④，host-smoke 未设这两个变量）。这些需要发布前真机或补一条断言。

13. **standalone-audit 残余未修 / 已知限制**（本轮如实记录，未在本批修复）：
    - **P1-2 B站生物钟 / 自动化在独立桌面模式不可用**：`plugins/SurfCore-X/lib/scheduler.js:492` 依赖 `ctx.sessionController.prompt(...)`，`:547-574` 的 `ensureSession()` 依赖 `ctx.sessionController.inspect/create`，`:525-535` 需要 `ctx.on('session/created')`；独立宿主 `desktop/host/ctx.mjs:68-76` 的 `settings` / `sessionController` / `sessions` 均为 `undefined`；且 B站 自动化的提示词要求模型跑 shell `node bili.mjs`（如 `scheduler.js:269`、`:303`），本地 agent 只有 MCP 工具、没有 shell。**QQ 对话 / 控制台不受影响**。
    - **P2-1 `/model-options` 仍主要 DSH 驱动**：独立模式走手填配置字段回退。
    - **P2-2 `install` / `diagnose` 的 DSH 流程未做独立适配**。
    - **P2-3 pet-chat LLM 未做独立适配审核**。
    - **P1-3 token 用量**：`src/agent/local-client.js:594-599` 已发 `assistant/message`（带 `turn` / `step` / `model` / `provider` / `usage`），契约上兼容 token-ledger，但未见 UI 端到端验证。
    - **随包体积 / 版权清单**：未复核 `desktop/node_modules` 随包后的体积与许可清单是否需公告（`build-portable` 不带 licenses 清单；源 `desktop/node_modules` 约 408.7 MB）。

## 审计修复（standalone-audit 第二轮，2026-12-19 19:29–19:31）

> 19:15 宣布代码冻结后又做了一轮独立审查（`standalone-audit` 第二轮），19:29–19:31 修复 7 处代码 + 新增 1 个回归脚本（共 8 项）。本节行号为 19:36 快照（此后源码冻结）；`plugins/surfcore/`（小写）是 `plugins/SurfCore-X/` 的镜像，已同步本轮的 store.js / services/config.js / services/overview.js / index.js / src/bridge/console.js。**19:22 的第一轮便携构建早于本轮修复，已作废；最终构建 2026-12-19 19:40:41 完成（zip 202,621,697 字节），见验证记录/交接块。**

| # | 问题（现象 → 根因） | 改法（文件:行） | 验证 |
| --- | --- | --- | --- |
| ① P0-1 同文件双写：设置页保存把 `qq.ownerQQ` 改回旧值，并可能把清空的 Key 写回旧值 | 同一份 `config.json` 既是 `QQ_CONFIG` 又是 unified 源；`saveQQConfig` 与 `saveUnified` 各读各的快照、后写者整份覆盖先写者 → 对方字段丢失。 | `plugins/SurfCore-X/lib/services/config.js:13-39` 新增 `diffChangedFields` / `mergeChangedFields`（只取本次真正改动的字段）；`:179-181` 判定两者同文件（`sameConfigFile`）；`:182-194` 两侧都先 `restoreMaskedSecrets` 再 diff、`mergeChangedFields(patchUnified, patchQq)` 合并后 `:190` **一次** `saveUnified`；`:197` qq 视图从落盘读回，`:199` 仍提示需重启桥接；`:208-228` 不同文件时保留原保存顺序（DSH 行为） | `scripts/test-standalone-fixes.mjs:94-112`（只改 `ownerQQ`/`model` + `********` 掩码 → 落盘 `ownerQQ='222222'`、`model='deepseek-reasoner'`、其余密钥真值仍在、qq 视图未回退）；`test-admin-config-api.mjs`；`test-config-migrate.mjs` |
| ② P1-1 密钥回显 / 掩码回写 | `readAll` 返回原文、`saveUnified` 把 UI 回传的 `********` 当新值落盘 → 真值被覆盖。 | `plugins/SurfCore-X/lib/store.js:170-176` `SECRET_PATHS` 加入 `agent.apiKey`（此前已含 `dsh.authToken`、`snowluma.accessToken`、`webSearch.apiKey`、`consoleToken`）；`:590` `readAll` 改用 `redactForUi`；`:613-634` `saveUnified` 先 `restoreMaskedSecrets`（`:616`，空串=用户明确清空）再合并，`:634` 返回脱敏视图 | `test-standalone-fixes.mjs:83-92`（GET 不含 5 个明文、2 处为 `********`）、`:94-112`（掩码保存后真值仍在）、`:114-116`（POST 响应不含明文）；`test-store.mjs` → `store tests OK` |
| ③ P0-2 桥接被误判 stale 每 2 分钟自动重启 | 插件 `/api/status` 回报 `cfg.dsh.baseUrl`（config 里的 3080），而桥接实际优先用 `DSH_WEB_URL`（宿主注入的本地地址，`src/bridge/console.js:631` 的解析顺序高于 `cfg.dsh.baseUrl`）；两者不等 → 插件判 stale 并重启桥接 | `src/bridge/console.js:625` 的 `dshBaseUrl` 改为按 `DSH_WEB_URL` → `SURFCORE_DSH_URL` → `cfg.dsh.baseUrl` 取第一个非空（即桥接真正在用的地址） | `plugins/SurfCore-X/scripts/test-bridge-status.mjs` → `bridge-status tests OK`；`test-host-smoke.mjs` → `SMOKE OK`；未做真实 ≥2 分钟观察（残余 12） |
| ④ 独立模式 dataDir 优先级 | 同时设了 `SURFCORE_DATA_DIR` 与 `SURFCORE_HOME` 时（桌面 `main.cjs:46` 两者都设）旧逻辑 `SURFCORE_HOME` 优先，显式 `SURFCORE_DATA_DIR` 不生效 | `desktop/host/server.mjs:81-83` 改为 `options.dataDir` → `SURFCORE_DATA_DIR` → `SURFCORE_HOME` → `REPO_ROOT` 取第一个有值（`:84-90` 原 mkdir/写 env 不变） | `node --check`；`test-host-smoke.mjs`（未设这两个变量，未覆盖优先级分支；无专门单测 → 残余 12） |
| ⑤ 缺 `node.exe` 静默失败（3） | `main.cjs` 找不到 node 不给任何提示，桥接在后台永远起不来 | `desktop/main.cjs:49-57` 依次找 `<appRoot>/runtime/node/node.exe` 与 `C:\Program Files\nodejs\node.exe`，找到即写 `DSH_NODE`；`:59-64` 找不到则 `dialog.showErrorBox('SurfCore 缺少 Node 运行时', …)`（列出已查路径 + 「请重新解压完整的安装包（不要只拷 exe），或安装 Node.js 22 后重启 SurfCore。QQ 桥接在找到 node.exe 之前无法启动。」）+ `:63` `console.warn`，**不退出**；`:66-69` 仍动态 import 并 `startHost({ log })`（桥接子进程因无 node 起不来） | `node --check`；未真机验证（残余 12） |
| ⑥ P3-1 `dshMode` 恒为 null（1） | `plugins/SurfCore-X/lib/services/overview.js:58-66` 的 try 里 `ctx.get('settings')` 的 `ctx` 未定义 → ReferenceError 被 `:66` 的空 catch 吞掉，`dshMode` 永远 null（状态栏误显示） | 同文件 `:5`、`:20` 的 `DEPS` 注入 `getSettings`，`:60` `const settings = getSettings?.()`；`plugins/SurfCore-X/lib/index.js:786` 注入 `getSettings: () => ctx.get('settings')` | `test-apply-wiring.mjs` → `✅ 装配冒烟通过…`；`test-host-smoke.mjs` → `SMOKE OK`；`test-audit.mjs` → 94/94；无专门断言 `dshMode` 非空（残余 12） |
| ⑦ P1-4 退出桌面留下孤儿桥接 | 独立模式宿主退出只关 HTTP，QQ 桥接子进程（及其下 MCP/QQ 连接）无人停；DSH 模式不能停（由 DSH 管桥接生命周期） | `plugins/SurfCore-X/lib/index.js:3192-3212` 的 `ctx.effect` 清理函数里 `:3194-3198`：仅当 `SURFCORE_AGENT_LOCAL` 为 `'1'` 或 `'true'` 才 `void stopBridge()`；桌面主进程 `desktop/main.cjs:93-103` 在 `before-quit` 里 `host.close()` → `app.quit()`；宿主 `desktop/host/server.mjs:173-176` 的 `close` 先 `host.disposeAll()` 并 `server.close`（1.5s 兜底） | `node --check`；`test-apply-wiring.mjs`（apply 跑完无异常）；`test-host-smoke.mjs`；未真机 `tasklist` 查残留 node（残余 12） |
| ⑧ 回归缺口 | 上面 ①②⑤⑥⑦ 没有任何测试钉住，后续改动会再犯 | 新增 `scripts/test-standalone-fixes.mjs`（126 行）：设临时 `SURFCORE_DATA_DIR`（`mkdtemp`，不碰真配置）+ 种子 `config.example.json`/`ownerQQ='111111'`/5 个假密钥，mock ctx 调真实 `apply` 后对 `/dsh-surfcore/api/config` 发 GET/POST，断言脱敏、同文件合并、掩码还原 | 实跑 16 个 `✓`，末尾 `✅ 独立模式配置回归通过`，exit 0 |

本轮复跑（19:35–19:36，本 case 亲跑，全部 exit 0）：7 个改动文件 `node --check`；`scripts/test-standalone-fixes.mjs`（16 ✓）；`plugins/SurfCore-X/scripts/{test-store,test-admin-config-api,test-config-migrate,test-apply-wiring,test-bridge-status,test-host-smoke}.mjs`；`scripts/test-audit.mjs` → 94/94。命令与输出摘要见下「验证记录」。

## 修法（本批文件清单）

| 文件 | 改动 |
| --- | --- |
| `desktop/main.cjs`（新） | Electron 主进程：设 `SURFCORE_ROOT`/`SURFCORE_DATA_DIR`/`SURFCORE_AGENT_LOCAL='1'`（`:45-48`），找 `node.exe` 写 `DSH_NODE`、找不到弹 `dialog.showErrorBox('SurfCore 缺少 Node 运行时', …)` + `console.warn`（`:49-64`；**不退出**，继续尝试起宿主），动态 import 并 `startHost()`（`:66-69`），失败 `dialog.showErrorBox`（`:73`）；`before-quit` 关宿主（`:93-103`） |
| `desktop/host/server.mjs`（新） | 独立宿主 HTTP：dataDir 按 `options.dataDir` → `SURFCORE_DATA_DIR` → `SURFCORE_HOME` → `REPO_ROOT` 取优先 → 写 env（`:79-90`）、首次种子 config（`:92-106`）、只听 `127.0.0.1`（`:139-144`）、设置 `SURFCORE_DSH_URL`（`:147-149`，监听后、加载插件前）、**用实际监听端口** `createHostCtx({ root: dataDir, port: actualPort, log })`（`:151-153`）、插件 import+apply（`:155-166`）、路由分发（`:127-131`）、请求异常 `host.error`（`:133-136`，`:135`）；`close` 时 disposeAll + 1.5s 兜底（`:173-176`） |
| `desktop/host/ctx.mjs`（新） | 宿主给插件 `apply(host.ctx)` 的最小 ctx；`createHostCtx({ root, port: hostPort, log })`（`:40`）支持 port 注入（`:47`；不传时才退回 config 里 `dsh.baseUrl` 的端口） |
| `src/agent/provider.js`（新） | OpenAI 兼容 chat/SSE：`resolveAgentEndpointConfig`（`:175`）、`streamChatCompletion`（`:234`）、默认值（`:6-9`）、错误码 |
| `src/agent/presets.js`（新） | 读 `<root>/dsh/agent-presets` 的 `agent.cordis.yml`/`preset.yml`（`:13-16`、`:102`、`:147`）；`isOwnerOnlyTool`（`:189`）、`isAllowedTool`（`:205`）、`filterToolsForPreset`（`:216`） |
| `src/agent/mcp-client.js`（新） | `McpToolManager`（`:31`）：`start`（`:43`）、`listTools`（`:115`）、`toOpenAITools`（`:120`）、`callTool`（`:137`）、`status`（`:184`）、`close`（`:192`）；`MAX_TOOL_NAME=64`（`:5`） |
| `src/agent/local-client.js`（新） | `LocalAgentClient`：`NodeApiClient` 子集、会话队列、工具循环、owner/preset 过滤、状态落盘；5 个 MCP 定义（`:457-478`），server 名 `snowluma`（`:471-473`） |
| `src/runtime/main.js` | 引 `LocalAgentClient`（`:63`）；`localMode`（`:968`）；跳过端口探测（`:974`，整块 `:974-991`）；本地/DSH 分支（`:992-1002`）；日志（`:1003`）；`auditDshHealth` 本地 return（`:1461-1463`）。冻结前另加：QQEngine 主循环接线（`:60-61` import、`:445-450` createQQEngine、`:8000-8008` bot 选择/`qqBackendLabel`、`:8100`/`:8212` token 自愈仅 legacy）；错误兜底 `?? ended.reason.message`（`:7547-7550`、`:7861-7864`） |
| `src/qq-runtime/engine-bot.js`（新） | `createEngineBotAdapter`（`:28`）：非 legacy 后端的 bot 适配器，把 QQEngine 事件流 / `engine.request()` 动作接成 main.js 用到的接口；321 行 |
| `config.example.json` | 新增 `agent`（`:12-21`）8 字段与 `qq`（`:22-25`）`{backend:'legacy-snowluma', enabled:false}` |
| `src/runtime/helpers.js` | `loadConfig` 合并 `agent` 默认（`:892-902`）与 `qq` 默认（`:905-909`），只收普通对象、缺省不改变旧行为 |
| `plugins/SurfCore-X/lib/client/parts/03-ui-fields.js` + `lib/client.js` | 「独立模式 · AI 模型」字段组（`:29` 起），8 个 `agent.*` 字段；说明桌面版强制本地、插件模式可开、保存后重启 QQ 桥接；同文件 `:50-58` 另有「QQ 协议后端（QQEngine）」字段组（`qq.backend` / `homeDir` / `httpUrl` / `wsUrl` / `accessToken` / `uin` / `autoStart`）；`client.js` 已重建（7112 行 / 22 段） |
| `src/mcp-snowluma-safe.js` | `ROOT` 优先 `SURFCORE_DATA_DIR`（`:28-30`）；改用 `createQQEngine`（`:23` import、`:95`） |
| `src/mcp-fs.js` | `WORKDIR = MCP_FS_WORKDIR || ~/SurfCore-X-工作区`（`:14`） |
| `src/mcp-modules.js` / `src/mcp-social.js` / `src/character-persona.js` / `plugins/SurfCore-X/qq-tool-restrict.mjs` / `scripts/verify-gate-tools.mjs` | 数据根/工具快照/日志改为 `SURFCORE_ROOT`/`SURFCORE_DATA_DIR` 优先（同批去硬编码） |
| `scripts/build-portable.mjs` | 5.1 独立模式负载自检（`:142-203`） |
| `scripts/test-agent-provider.mjs` / `test-agent-presets.mjs` / `test-agent-mcp-client.mjs` / `test-local-agent.mjs` / `test-qq-runtime.mjs` / `test-qq-engine.mjs` / `test-qq-engine-bot.mjs`（新） | 对应离线测试（`test-qq-engine-bot.mjs` 131 行 / 5 项） |
| `src/qq-runtime/`（新，11 文件） | QQ 运行时实现（adapter/core/discovery/engine-bot/engine/external-onebot/index/mock/server/starter/transport）；**已接线**（见链路/机制与残余 3） |
| `plugins/SurfCore-X/lib/store.js`（审计 ②；`plugins/surfcore/` 镜像同） | `SECRET_PATHS` 加 `agent.apiKey`（`:175`，`:170-176`）；`readAll` 返回 `redactForUi`（`:590`）；`saveUnified` 先 `restoreMaskedSecrets`（`:616`）再合并、返回脱敏视图（`:634`） |
| `plugins/SurfCore-X/lib/services/config.js`（审计 ①） | 新增 `diffChangedFields`（`:13-27`）/`mergeChangedFields`（`:29-39`）；同文件判定 `sameConfigFile`（`:179-181`）；qq/unified 两个补丁先各自脱敏还原、diff、合并后单次 `saveUnified`（`:182-194`），从落盘读回 qq 视图（`:197`）；不同文件走原顺序（`:208-228`） |
| `src/bridge/console.js`（审计 ③） | `/api/status` 的 `dshBaseUrl` 按 `DSH_WEB_URL` → `SURFCORE_DSH_URL` → `cfg.dsh.baseUrl` 取实际生效地址（`:625`） |
| `plugins/SurfCore-X/lib/services/overview.js` / `lib/index.js`（审计 ⑥） | `getSettings` 由 DI 注入并安全调用（`overview.js:5`、`:20`、`:60`）；`index.js:786` 注入 `() => ctx.get('settings')` |
| `plugins/SurfCore-X/lib/index.js`（审计 ⑦） | `ctx.effect` 清理时仅独立模式 `void stopBridge()`（`:3192-3212`，判断在 `:3196-3198`）；另外 `desktop/main.cjs:93-103`、`server.mjs:173-176` 配套关宿主 |
| `scripts/test-standalone-fixes.mjs`（新，审计 ⑧） | 126 行；临时 dataDir + 假密钥 + mock ctx 调真实 `apply`，经 HTTP 验 `/config` 脱敏与同文件补丁合并；16 个 ✓ |

## 验证记录（命令与实测输出）

```text
$ node --check src/agent/provider.js && node --check src/agent/presets.js && node --check src/agent/mcp-client.js \
  && node --check src/agent/local-client.js && node --check src/runtime/main.js && node --check src/runtime/helpers.js \
  && node --check src/qq-runtime/engine.js && node --check src/qq-runtime/engine-bot.js \
  && node --check src/mcp-snowluma-safe.js && node --check src/mcp-social.js \
  && node --check desktop/main.cjs && node --check desktop/host/server.mjs && node --check desktop/host/ctx.mjs \
  && node --check scripts/build-portable.mjs
（14 个文件全部 exit 0，无输出）

$ node scripts/test-agent-provider.mjs
10 passed, 0 failed（共 10 项）

$ node scripts/test-agent-presets.mjs
全部通过：70 项断言

$ node scripts/test-agent-mcp-client.mjs
✓ test-agent-mcp-client 全部通过（工具收集、OpenAI 形状、成功/失败/不存在/参数错误、启动失败隔离、名称截断、close）

$ node scripts/test-local-agent.mjs
✓ test-local-agent 全部通过（文本回合 / tool_call 回合 / 无 Key 失败路径 / 状态落盘）

$ node scripts/test-qq-engine-bot.mjs
QQEngine bot 适配器：5 项通过

$ node scripts/test-qq-engine.mjs
===== QQEngine 自测结果：70 通过 / 0 失败 =====
全部通过（离线，未触达真实 QQ / SnowLuma）。

$ node scripts/test-qq-runtime.mjs
===== QQ runtime 自测结果：290 通过 / 0 失败 =====
全部通过（离线，未触达真实 QQ / SnowLuma）

$ node plugins/SurfCore-X/scripts/build-client.mjs --check
client.js 与 parts 一致（7112 行，22 段）

$ node plugins/SurfCore-X/scripts/test-host-smoke.mjs
...
SMOKE OK
```

**最终构建（主会话执行，本 case 19:44 复核产物字节/时间/哈希；2026-12-19 19:32 启动 → 19:40:41 完成）**：

```text
$ node scripts/build-portable.mjs
exit 0（19:32 启动，19:40:41 完成）

dist/SurfCore-X-3.0.0-win-x64.zip：202,621,697 字节（约 193.2 MB），写入时间 2026-12-19 19:40:41
dist/portable/SurfCore-X-3.0.0-win-x64/resources/app/ 复核（本 case 19:44）：
  src/agent/：local-client.js、mcp-client.js、presets.js、provider.js（4 文件）
  src/qq-runtime/：11 文件（adapter/core/discovery/engine-bot/engine/external-onebot/index/mock/server/starter/transport）
  dsh/agent-presets/：mc-chat、qq-chat、qq-chat-v2、qq-gate（4 个）
  src/mcp-*.js：mcp-fs、mcp-host-server、mcp-modules、mcp-snowluma-safe、mcp-social、mcp-web-search-safe（6 个）
  无 config.json；state/ 为空；无 roles/default、characters、memory、bili
  renderer/bundle.js：618,723 字节（604.2 KiB，sha256 前 12 位 0C5291D7BED6）
源码 ↔ dist ↔ E 的 SHA-256 前 12 位一致（11 文件）：
  store.js FC992BF91C92 / services/config.js F08EBEE959FB / services/overview.js 5F36ABFF2A30 / lib/index.js 53A6D153C884
  src/bridge/console.js 5F6A25E2F11B / src/agent/local-client.js 04877B156D58 / src/qq-runtime/engine-bot.js C6DA52949815
  host/server.mjs 07A0CF6BCD82 / host/ctx.mjs E314DEB99A71 / main.cjs 48774A74207A / renderer/bundle.js 0C5291D7BED6
E 测试应用 E:\SurfCore-X-3.0.0-win-x64\resources\app：按上述源码同步（src/plugins/host/renderer/scripts/tools/dsh/node_modules/runtime + main.cjs/package*.json/README*/RULES.md/config.example.json/LICENSE）；保留 config.json（mtime 17:16:20）与 state/ 5 文件（alignment-brief.md、bridge.lock、bridge.log、console-token、current-role.json）
D 安装 D:\才不是大肥鱼\surfcore：主会话报已同步审计轮 6 个文件（store.js、services/config.js、services/overview.js、lib/index.js、src/bridge/console.js、scripts/test-standalone-fixes.mjs；D 无 desktop/）；本 case 未复核 D
```

**审计修复轮（本 case 复跑，2026-12-19 19:35–19:36；全部 exit 0）**：

```text
$ node --check plugins/SurfCore-X/lib/store.js && node --check plugins/SurfCore-X/lib/services/config.js \
  && node --check plugins/SurfCore-X/lib/services/overview.js && node --check plugins/SurfCore-X/lib/index.js \
  && node --check src/bridge/console.js && node --check desktop/host/server.mjs && node --check desktop/main.cjs
（7 个文件 exit 0，无输出）

$ node scripts/test-standalone-fixes.mjs        （exit 0；日志里 [surfcore] 模块启动行略）
  ✓ GET /config 200
  ✓ GET /config 不回显明文 tok-live
  ✓ GET /config 不回显明文 snow-live
  ✓ GET /config 不回显明文 con-live
  ✓ GET /config 不回显明文 ws-live
  ✓ GET /config 不回显明文 agent-live
  ✓ GET /config 里 secret 已掩码
  ✓ POST /config 200
  ✓ qq 新值不被旧 unified 快照覆盖
  ✓ unified 其它改动已落盘
  ✓ 秘密未被掩码覆盖
  ✓ POST /config 响应不回显明文 tok-live
  ✓ POST /config 响应不回显明文 snow-live
  ✓ POST /config 响应不回显明文 con-live
  ✓ POST /config 响应不回显明文 ws-live
  ✓ POST /config 响应不回显明文 agent-live

✅ 独立模式配置回归通过

$ node plugins/SurfCore-X/scripts/test-store.mjs             → store tests OK
$ node plugins/SurfCore-X/scripts/test-admin-config-api.mjs  → admin config API tests OK
$ node plugins/SurfCore-X/scripts/test-config-migrate.mjs    → ✅ 配置/状态迁移通过（v1→v2、幂等、备份、回写不丢值…）
$ node plugins/SurfCore-X/scripts/test-apply-wiring.mjs      → ✅ 装配冒烟通过：apply 跑完、4 条路由、核心接口都没 404
$ node plugins/SurfCore-X/scripts/test-bridge-status.mjs     → bridge-status tests OK
$ node plugins/SurfCore-X/scripts/test-host-smoke.mjs        → SMOKE OK
$ node scripts/test-audit.mjs                                → Audit suite: 94/94 scripts passed.
```

（说明：`scripts/test-audit.mjs` 的 94/94 含 voice 系列部分用例因目录缺失被跳过，不算实测通过；本 case 19:36 复跑与主会话 19:41 复报一致 —— `Audit suite: 94/94 scripts passed.` exit 0；`scripts/test-standalone-fixes.mjs` 实跑 16 个 `✓`，exit 0。）

`test-local-agent.mjs` 的断言要点（读了脚本确认）：mock SSE 服务；`client._ensureMcp = async () => false`（不真起 MCP，工具调用回 `MCP_CALL_FAILED`）；文本回合 `turn/end` `reason.kind='completed'`、`text='你好呀，我是测试模型'`，请求体 `model=mock-model`、`Authorization: Bearer test-key`；两步 tool_call 回合事件含 `tool/call`、`tool/result`，后续请求 `messages` 里有 `role:'tool'` / `tool_call_id:'call_1'`；`state/local-agent.json` 落盘 `history.length >= 4` 且序列化不含 `test-key`；无 Key 时 `turn/end` `reason.kind='error'` 且 `reason.message` 含「未配置模型 API Key」。注意这条只断言本地 `reason.message`，不覆盖 `main.js` 消费端的错误兜底。审计轮新增的 `scripts/test-standalone-fixes.mjs` 断言组（读脚本 + 实跑 `✓` 文本，共 16 个 `✓`）：GET `/config` 7 个 ✓：200 + 5 条不回显明文（tok-live / snow-live / con-live / ws-live / agent-live）+ `secret 已掩码`；POST `/config` 9 个 ✓：200、qq 新值不被旧 unified 快照覆盖、unified 其它改动已落盘、秘密未被掩码覆盖、响应 5 条不回显明文。

发布前建议补跑：

```bash
node plugins/SurfCore-X/scripts/build-client.mjs --check   # 已通过（7112 行 / 22 段）；发布前如再改 parts 需重跑
node scripts/test-standalone-fixes.mjs                     # 已通过（16 ✓，exit 0，19:36 本 case 复跑）
node plugins/SurfCore-X/scripts/test-host-smoke.mjs        # 已通过（SMOKE OK，19:36 本 case 复跑）
node scripts/build-portable.mjs                            # 已跑（19:32→19:40:41 exit 0，最终 zip 202,621,697 字节，见上）；发布前如源码再改需重跑
node scripts/test-audit.mjs                                # 已通过（94/94，exit 0；voice 部分用例因目录缺失跳过，不算实测通过）
npm run test:regressions                                   # 未跑（发布前必须）
```

## 交接块（可直接转发给发布会话）

```text
批次：2026-12-19 19:15 · 脱离 DSH 独立运行：本地 Agent（src/agent）与独立模式接线（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree）
改了哪些文件：
  - 新增 src/agent/：provider.js（OpenAI 兼容 chat/SSE）、presets.js（读 dsh/agent-presets 提示词/工具白名单）、mcp-client.js（MCP stdio 工具管理）、local-client.js（LocalAgentClient：本地实现 NodeApiClient 的 sessions/workspace/settings/events 子集 + 工具循环 + owner 判定 + state/local-agent.json）
  - 新增 desktop/：main.cjs（Electron 主进程，设 SURFCORE_ROOT/SURFCORE_DATA_DIR/SURFCORE_AGENT_LOCAL=1）、host/server.mjs（独立宿主：监听后、加载插件前设 SURFCORE_DSH_URL；取实际监听端口后 createHostCtx；写 SURFCORE_AGENT_LOCAL / SURFCORE_DATA_DIR）、host/ctx.mjs（createHostCtx 支持 port 注入）、renderer/
  - src/runtime/main.js：本地模式接线（cfg.agent.enabled===true 或 SURFCORE_AGENT_LOCAL==='1' → LocalAgentClient，跳过 DSH 健康检查/端口探测）；冻结前修复错误兜底（:7861-7864、:7547-7550 补 ?? reason.message）并接 QQEngine 主循环（:60-61 import、:445 createQQEngine、:8001-8008 legacy→SnowLumaWebSocketClient / 其它→createEngineBotAdapter、:8100/:8212 token 自愈仅 legacy）
  - 新增 src/qq-runtime/engine-bot.js：createEngineBotAdapter（:28），把 QQEngine 事件/动作接成 main.js 的 bot 接口；新增 scripts/test-qq-engine-bot.mjs（5 项）
  - config.example.json：新增 agent（8 字段，:12-21）与 qq（:22-25）段；src/runtime/helpers.js:892-909 loadConfig 合并默认值
  - plugins/SurfCore-X/lib/client/parts/03-ui-fields.js:29 + lib/client.js：设置页「独立模式 · AI 模型」字段组（client.js 已重建，7112 行 / 22 段，--check 通过）
  - src/mcp-snowluma-safe.js：ROOT 优先 SURFCORE_DATA_DIR（:28-30），改用 createQQEngine（:23/:95）；src/mcp-fs.js：MCP_FS_WORKDIR（:14）；src/mcp-modules.js/character-persona.js/qq-tool-restrict.mjs/verify-gate-tools.mjs 去硬编码
  - scripts/build-portable.mjs：5.1 独立模式负载自检（:142-203；src/agent、src/qq-runtime、dsh/agent-presets、mcp-*.js、@modelcontextprotocol/sdk/zod/js-yaml/ws）
  - 新增 scripts/test-agent-provider.mjs、test-agent-presets.mjs、test-agent-mcp-client.mjs、test-local-agent.mjs、test-qq-runtime.mjs、test-qq-engine.mjs、test-qq-engine-bot.mjs
  - 同批工作区另有 src/qq-runtime/（11 文件，已接线）；desktop/ 壳的其他细节见 2026-12-19-desktop-300.md
  - 审计修复（standalone-audit 第二轮，19:29–19:31；行号 19:36 快照）：plugins/SurfCore-X/lib/services/config.js:13-39/:179-207（同文件双写 → diffChangedFields/mergeChangedFields 只合并改动字段、单次 saveUnified，qq 视图从落盘读回）；lib/store.js:175/:590/:616/:634（agent.apiKey 进 SECRET_PATHS、readAll 脱敏、saveUnified 掩码还原，空串=明确清空）；src/bridge/console.js:625（/api/status 的 dshBaseUrl 按 DSH_WEB_URL→SURFCORE_DSH_URL→cfg.dsh.baseUrl 取实际生效地址）；desktop/host/server.mjs:81-83（dataDir 优先 SURFCORE_DATA_DIR→SURFCORE_HOME→REPO_ROOT；本文件新行号 :79-90/:127-131/:133-136/:139-144/:147-149/:151-153/:155-166/:173-176）；desktop/main.cjs:49-64（找真 node.exe 写 DSH_NODE，找不到 showErrorBox('SurfCore 缺少 Node 运行时')；:66-69 import+startHost、:73 失败弹窗、:93-103 before-quit 关宿主）；lib/services/overview.js:5/:20/:60 + lib/index.js:786（getSettings 注入，修 dshMode 恒 null）；lib/index.js:3192-3212（:3196-3198 仅独立模式退出时 void stopBridge() 防孤儿桥接）；plugins/surfcore/ 镜像同步；新增 scripts/test-standalone-fixes.mjs（126 行，临时 dataDir+假密钥+mock ctx 调真实 apply，经 /dsh-surfcore/api/config GET/POST 验脱敏与同文件补丁合并，16 ✓）
测过什么：本 case 冻结后（19:15）复跑均 exit 0：test-agent-provider 10 passed；test-agent-presets 70 项断言全过；test-agent-mcp-client 全过；test-local-agent 全过（文本回合/tool_call 回合/无 Key 失败路径/状态落盘）；test-qq-engine-bot 5 项通过；test-qq-engine 70 通过/0 失败；test-qq-runtime 290 通过/0 失败；build-client --check「client.js 与 parts 一致（7112 行，22 段）」；test-host-smoke「SMOKE OK」；14 个文件 node --check 全 exit 0。主会话另报 test-client-parts 通过（本 case 未复跑）；**审计修复轮（19:35–19:36 本 case 亲跑，均 exit 0）**：test-standalone-fixes 16 ✓、test-store「store tests OK」、test-admin-config-api「admin config API tests OK」、test-config-migrate 通过、test-apply-wiring 通过、test-bridge-status「bridge-status tests OK」、test-host-smoke「SMOKE OK」、scripts/test-audit.mjs 94/94、7 个改动文件 node --check 全 exit 0；**最终复核（19:41 主会话复报，本 case 19:36 亲跑）**：scripts/test-audit.mjs 94/94（exit 0；voice 部分用例因目录缺失跳过，不算实测通过）、test-standalone-fixes 16 ✓、test-host-smoke SMOKE OK
构建与同步：**最终构建（源码冻结后，2026-12-19 19:32 启动 → 19:40:41 完成，exit 0）**：`node scripts/build-portable.mjs` → `dist/SurfCore-X-3.0.0-win-x64.zip` **202,621,697 字节（约 193.2 MB）**，写入时间 19:40:41；`dist/portable/SurfCore-X-3.0.0-win-x64/resources/app/` 含 `src/agent/`（4 文件）、`src/qq-runtime/`（11 文件，含 engine.js、engine-bot.js）、`dsh/agent-presets/`（4 个 preset）、`src/` 下 6 个 `mcp-*.js`；无 `config.json`、`state/` 为空、无 `roles/default`/`characters`/`memory`/`bili` 用户数据；`renderer/bundle.js` 618,723 字节（604.2 KiB）。源码↔dist↔E 的 11 个关键文件 SHA-256 前 12 位一致：store.js FC992BF91C92、services/config.js F08EBEE959FB、services/overview.js 5F36ABFF2A30、lib/index.js 53A6D153C884、src/bridge/console.js 5F6A25E2F11B、src/agent/local-client.js 04877B156D58、src/qq-runtime/engine-bot.js C6DA52949815、host/server.mjs 07A0CF6BCD82、host/ctx.mjs E314DEB99A71、main.cjs 48774A74207A、renderer/bundle.js 0C5291D7BED6。E 测试应用 `E:\SurfCore-X-3.0.0-win-x64\resources\app` 已按源码同步（src/plugins/host/renderer/scripts/tools/dsh/node_modules/runtime + main.cjs/package*.json/README*/RULES.md/config.example.json/LICENSE），保留用户 `config.json`（mtime 17:16:20）与 `state/` 5 个文件（alignment-brief.md、bridge.lock、bridge.log、console-token、current-role.json）。D 安装（`D:\才不是大肥鱼\surfcore`）主会话报已同步审计轮 6 个文件（store.js、services/config.js、services/overview.js、lib/index.js、src/bridge/console.js、scripts/test-standalone-fixes.mjs；D 无 `desktop/`），本 case 未复核 D。**未做**：新 zip 解压后零配置启动的真实 Electron/模型/QQ 端到端冒烟（E 是保留配置与 state 的覆盖升级测试应用，不等同于全新解压）。
建议层级：接口/实现层（新增本地 agent 模块、QQEngine 事件接线与 desktop 宿主，保持 DSH 模式原路径；新环境变量/配置均有默认值）
case 文档路径：docs/cases/2026-12-19-standalone-local-agent.md
改动层级：实现层（新增 src/agent/、src/qq-runtime/engine-bot.js、desktop/、独立模式接线、QQEngine 主循环接线与打包自检；DSH 模式向后兼容）
完整逻辑与爆炸半径：见 case「完整逻辑」七步。1 个桌面宿主 + 1 个桥接子进程 + 最多 5 个 MCP 子进程（QQEngine/engine-bot 在桥接进程内）；1 个桥接 × 3 类读者 × 报错=1 ≈ 3 分；新增 state/local-agent.json 属用户数据；会按模型 token 花钱；不写密钥到 state
失败路径：缺 Key 抛 LLM_API_KEY_MISSING（文案指向 config.agent.apiKey/apiKeyEnv）；provider 错误码 LLM_NETWORK_ERROR / LLM_STREAM_ERROR 等；MCP 单服务失败逐条 log 仍部分可用；工具失败以 isError 回喂模型；12 步上限回默认文案。错误形状已修（main.js:7861-7864 兜底 reason.message），但无专门回归断言；审计修复：缺 node.exe 弹 showErrorBox + console.warn、不退出（main.cjs:59-64）；退出独立桌面 stopBridge 防孤儿（index.js:3196-3198）；/config 脱敏（store.js:590/:634）与同文件补丁合并（config.js:190）；已知残余：B站生物钟/自动化在独立桌面模式不可用等，见 case 残余 13
还没验证：真实 Electron 窗口启动、真实模型 SSE 流式回复、真实 QQ/SnowLuma/OneBot 端到端收发、完整回归 `npm run test:regressions`、真实隐私基线扫描（离线环境）；新 zip 尚未从解压后零配置启动做真实 Electron 端到端冒烟（E 测试应用是覆盖升级而来，保留 config.json 与 state/）；审计修复只到离线单测/静态检查：真实 Electron 缺 node.exe 弹窗、退出后无孤儿 node、≥2 分钟不误重启、DSH 模式 dshMode 非空、SURFCORE_DATA_DIR 优先于 SURFCORE_HOME 均无专门断言；standalone-audit 残余未修：B站生物钟/自动化在独立桌面模式不可用（scheduler.js:492/:547-574/:525-535、ctx.mjs:68-76 sessionController/sessions undefined）、/model-options 主要 DSH 驱动、install/diagnose 未适配、pet-chat LLM 未审核、token 用量 assistant/message 契约兼容但无 UI 端到端验证、desktop/node_modules 随包体积/版权清单未复核
回滚：未提交工作区；已跟踪文件先备份再 git checkout；新增目录 rename 到 _backups/ 或 ~/.dsh/_quarantine/。运行时回 DSH：agent.enabled=false 并去掉 SURFCORE_AGENT_LOCAL（桌面壳写死该变量，需回退 main.cjs/server.mjs）；QQ 回 legacy 用 qq.backend='legacy-snowluma'（默认）
```
