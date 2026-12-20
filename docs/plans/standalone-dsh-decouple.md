# 脱离 DSH：SurfCore-X 独立后台调研与设计

> 范围：`_dev/surfcore`（只读调研，未改代码）。日期：2026-12-19。状态：设计稿。

## 0. 结论

当前 Electron 桌面只是「设置页外壳 + 插件宿主」：`desktop/host/server.mjs` 直接 `apply(host.ctx)`，而 `createHostCtx` 里除 `webServer` 外全部为 `undefined`。真正干活的仍是外部 DSH：

1. **QQ 桥接**：`src/bridge.js` 经 DSH Web API（`POST /api/session/prompt` + `/api/remote.mux` WebSocket）把唤醒投进 DSH 会话、收回事件；
2. **B站生物钟 / 陪伴对话**：直接调 `ctx.sessionController` / `ctx.llm`，独立宿主里不存在 → **静默不可用**（生物钟 `if (!ctx.sessionController) return` 空转；`petChat.llmReady()` 恒 false）；
3. **模型凭据、系统提示词（agent preset）、工具面（MCP + 权限）、会话历史**都住在 `~/.dsh` 与 DSH profile/preset 里。

推荐：新增常驻本机的 **`agentd`**（Node 子进程，只监听 127.0.0.1），拥有模型接入、对话循环、工具调用、会话/事件总线；bridge 与插件改当它的客户端，桥接的排队/唤醒/工具治理保持不动，只把 `NodeApiClient` 换成同门面的 `LocalAgentClient`；DSH 插件模式降为可选适配器。
**不选**：① 塞一份 DSH 运行时进安装包（升级即碎，没真正脱离）；② 把循环塞进 bridge（停 bridge 连带停 B站/陪伴，生命周期耦合）。

## 1. 依赖清单（文件:行号 → 用途 → 替代）

| 位置 | 现状 / 用途 | 替代方案 |
|---|---|---|
| `desktop/host/ctx.mjs:66-90` | `webServer` 是桩（port 故意指向 DSH）；`connection/settings/llm/agentDefaultModel/sessionController/sessions/permissionPresets/slots` 全 `undefined`；`on()` 空实现；`effect` 收清理 | 换成真实服务：`agentd` 客户端、`sessionController` 适配器、`llm` 适配器；`on('session/event')` 接 agentd 事件 |
| `desktop/host/server.mjs:85-107,144-155` | 设 `SURFCORE_DATA_DIR/SURFCORE_ROOT`、补 config/state/roles、动态 import 插件并 `apply` | 保留；增加 `agentd` 拉起/健康检查/退出回收 |
| `desktop/main.cjs:47-56,81-83` | 找真 `node.exe` 给 `DSH_NODE`；关窗即退出 | 保留 node 解析；`agentd` 作为可独立存活后台（托盘/独立停用开关），不随窗口退出 |
| `plugins/SurfCore-X/lib/index.js:191,274-276,409-418,707-713,780,3073-3102,3176-3191` | `inject` 声明三服务；把 `ctx` 透给内置模块；`ctx.on('session/event')` 喂 token/遥测；`currentDshUrl()` 读 `webServer.port`；概览读 `settings`；`/model-options` 调 `sessionController.modelCatalog`；`ctx.effect` 收尾 | 服务按能力可选（缺了走本地实现）；`/model-options` 改读 agentd 模型目录；概览改「引擎状态」；`ctx.effect` 保留 |
| `plugins/SurfCore-X/lib/paths.js:15,20-22,112` | `DSH_HOME` 默认 `~/.dsh`；数据根默认 `~/.dsh/surfcore`；node 候选含 `~/.dsh/dsh-runtimes/...` | 数据根只认 `SURFCORE_DATA_DIR`（默认 app 本地数据目录）；node 用 `desktop/runtime/node/node.exe` / `DSH_NODE` |
| `plugins/SurfCore-X/lib/services/mode.js:18-20,46-49` | 读写 DSH `qq-mode` 设置（已有降级） | 去掉同步，只留 `state/mode.json` + bridge `/api/mode` |
| `plugins/SurfCore-X/lib/services/overview.js:59-61` | 概览里读 `settings.describe` | 换 agentd 状态/模型/工具数 |
| `plugins/SurfCore-X/lib/pet-chat.js:594-604,612-635` | `agentDefaultModel.currentSelection()` + `llm.stream()` 做一次对话 | 调 agentd 的模型目录 + `/complete`（服务端流式） |
| `plugins/SurfCore-X/lib/scheduler.js:404-433,492,525-526,553-561,1176` | `permissionPresets.set`、`sessions.get`、`sessionController.prompt/inspect/create/cancel`、`session/created` 事件 | 改调 agentd 会话 API；B站「全权限」改由 agentd 的工具策略/内置 exec 工具承担 |
| `plugins/SurfCore-X/lib/token-budget.js:116,265` | `sessionController` 列会话回填历史用量 + `session/event` 实时记账 | 循环内直接产出 usage 事件写同一账本 |
| `plugins/SurfCore-X/lib/bridge.js:168-191` | spawn `src/bridge.js` 并注入 `DSH_WEB_URL` | 注入 `SURFCORE_AGENT_URL` + 本地令牌（或读 `state/agent-port.json`） |
| `src/dsh-client.js:16,19-21,36-63,97-110,618-709` | 依赖 `@deepseek-ai/dsh-host-apiproxy`；读 `DSH_HOME` 日志找 launch token；读 `.credentials.yaml` 的 `client-connection/browser-session` 密钥铸 HMAC Cookie；RPC 用 `{args}` 信封；`agentPresets.list`；`/api/remote.mux` WS | 独立模式下删除；新 `LocalAgentClient` 实现桥接实际用到的门面（`sessions.prompt/create/selectModel/rename/list`、`workspace.create/rename/archiveSession`、`settings.describe`、`agentPresets.list`、`events.mux/follow/forget`），回环令牌鉴权 |
| `src/dsh-port.js:46-60` | netstat/tasklist 找 DSH 进程 + HTTP 探活（端口漂移） | 删；agentd 写 `state/agent-port.json`（含 pid/启动时间） |
| `src/dsh-health.js:15`、`plugins/.../index.js:1218,1305,2652,2979` | 检查/修复 `~/.dsh/profiles/*/cordis.patch.yml` 的 MCP 条目、跑 `setup-dsh.mjs` | 换成 agentd 自检（provider 可达、MCP 进程存活、工具表、数据目录写权限） |
| `src/runtime/main.js:3411,3516-3554,7552,7433-7660`、`src/bridge/deliver.js:146-159` | `selectModel`、`workspace.create`+`sessions.create`+`rename`、`sessions.prompt({sessionId,mode:'queue',content})`、消费 mux 的 `session/snapshot` 与 `session/event`（`turn/start`、`tool/call`、`tool/result`、`assistant/message`、`turn/end`） | **事件形状视为稳定契约**：agentd 直接产出同名事件与 seq；`LocalAgentClient` 供同样入参/返回；bridge 的 collector/turnGuard/自动转发判断少改 |
| `src/mcp-modules.js:30,71,119-128,141` | MCP 工具表在 `$DSH_HOME/surfcore/modules/tools.json`；回写插件用 `discoverDshBaseUrl`+DSH Cookie | 改读 `SURFCORE_DATA_DIR/modules/tools.json` + 插件 host API 地址与令牌（**隐藏耦合，易漏**） |
| `src/mcp-snowluma-safe.js:109-122,181-184`；`src/mcp-web-search-safe.js` | stdio MCP 工具，走 bridge 控制台 `127.0.0.1:3100` + `x-console-token` | 本就与 DSH 无关，保留（agentd 作为 MCP client 重新挂载） |
| `plugins/SurfCore-X/presets/*.patch.yml`、`dsh/agent-presets/*`、`scripts/setup-dsh.mjs` | 系统提示词（persona prefix/suffix）、工具清单/`qq-tool-restrict`、compaction、MCP 条目写入 DSH profile | 新增 SurfCore 自有 preset（JSON：系统提示词、工具策略、模型默认、压缩阈值），由构建脚本同时生成 DSH 版；setup 仅 DSH 模式用 |
| `config.json` 的 `dsh.*` | `baseUrl/provider/model/reasoningEffort/authToken/autoEffort` | 新 `agent.*`（provider/model/effort）；令牌与 Key 进 `state/secrets.json` 或系统凭据库，日志脱敏 |

## 2. 功能分级：谁必须自研、谁可复用、谁可留 DSH

| 能力 | 现状 | 判断 / 处理 |
|---|---|---|
| QQ 收发、唤醒判定、群策略、限频、草稿与快照、收尾 | 全在 `src/`（SnowLuma OneBot WS + `state/`），已独立 | **保留**，只换「最后一步投递」的客户端 |
| 模型 provider / 模型目录 / 凭据 | DSH `settings` + `~/.dsh/.credentials.yaml` + `sessionController.modelCatalog` | **必须自研**（薄适配）：OpenAI-compatible 流式（chat/completions、tool_calls、reasoning 字段）+ Anthropic 可选；模型目录可手填静态表 + `/models` 探测 |
| 对话循环、工具调用、压缩、用量 | DSH agent | **必须自研**：每会话串行、最多 N 步、流式、工具错误回灌、cancel、usage 记账、上下文压缩 |
| 工具（QQ/搜索/模块/MC/语音…） | 我方 stdio MCP server（`src/mcp-*.js`），由 DSH MCP client spawn | **复用**：`@modelcontextprotocol/sdk` 已是依赖，agentd 当 MCP client；工具名保持 `mcp__snowluma__*` 等，提示词零改动 |
| 系统提示词 / 工具白名单 / 预设 | DSH preset（`qq-chat-v2` 等，含 persona、qq-tool-restrict、compaction） | **迁移**：文案逐字提取为自有 preset + golden prompt 对比；QQ 预设禁本地工具的策略必须由 agentd 自身强制（默认拒绝 + 白名单） |
| 角色卡 / 人格 / 记忆 / 对齐 / 目的 / 鱼群 | 文件都在 `SURFCORE_DATA_DIR`、bridge 每轮自拼提示 | **已独立**，保留；不要把记忆搬进 DSH session |
| 会话历史 / 会话映射 | DSH `~/.dsh/sessions/<project>/session-*.jsonl.zstd`；桥接 `state.sessions[key]→sessionId` | 新存储 `state/agent-sessions/<id>.jsonl`（追加写+meta）；映射保留；旧 DSH 会话可选只读导入，不做强依赖 |
| B站生物钟 / 陪伴 / 目的系统的模型侧 | `ctx.sessionController` / `ctx.llm` | 改为 agentd 客户端；B站所需本地执行/文件工具要在 agentd 内置（或该功能保留 DSH 可选） |

## 3. 目标架构

```
Electron 主进程（窗口 + 设置页）
  └ host HTTP  /dsh-surfcore/api/*（现有插件路由，原样保留）
        ├─ agentd client ── 模型目录 / 状态 / 自检 / 日志
        └─ bridge-control ─ spawn/stop src/bridge.js（Node）
bridge（Node，SnowLuma WS ↔ QQ，控制台 :3100）
  └─ LocalAgentClient ── HTTP + WS ──▶ 127.0.0.1:<agentPort>
agentd（Node 常驻，独立于窗口与 bridge）
  ├─ Provider 适配器：OpenAI-compatible / Anthropic（流式、工具调用、取消、重试）
  ├─ Agent loop + preset 工具策略 + 内置工具（exec/file、ask_user_question…）
  ├─ MCP Client（stdio）──▶ mcp-snowluma-safe / mcp-web-search-safe / mcp-modules
  ├─ 会话存储 + 压缩 + 用量事件（SURFCORE_DATA_DIR/state/agent-sessions）
  └─ 事件总线：turn/start → tool/call → tool/result → assistant/message → turn/end（带 seq，可续传）
```

要点：

- **模型接入**：`config.json` 增 `agent.providers[]`（id/kind/baseUrl/apiKeyRef/models[{id, contextWindow, reasoningEfforts, supportsTools}]）与 `agent.default`；Key 存 `state/secrets.json`（收紧 ACL）或系统凭据库，不落日志不进 git；`/model-options` 改读它，失败给 `code/hint`。
- **会话与事件**：agentd 提供 `POST /session/prompt|create|selectModel|rename|list|cancel`、`WS /events`（`session/snapshot` + `session/event`，seq + lastSeq 重放）。`LocalAgentClient` 返回与 `unwrap()` 期望一致的 `{result:{ok,value}}`，并在内部补 `requestId`。事件名与字段保持桥接现有读取口径（`event.data.name/callId/arguments`、`message.source.callId`、`message.isError`）。
- **设置页**：`lib/client.js` 是通过 `__ModuleLoader__` 加载的 React 组件，只调相对 `/dsh-surfcore/api/*`，**整体复用**；需删/改的只有 DSH 专属项：概览的 DSH 设置区、`/dsh/repair`、`/model-options`。顶栏 `Pills` 增加「AI 引擎」开关/状态点（服务列表走现有 `/services`）。
- **错误可见**：全链路 `{ok:false, code, error, hint}`；顶栏红点 + 设置页 toast + `state/plugin.log`；分类码如 `agent.not-ready`、`model.auth`（提示去设置填 Key）、`model.rate-limit`（给重试）、`model.network`、`tool.exec-failed`；agentd 崩溃退避重启并显示 `lastError` + 重试按钮；bridge 队列满/投递拒绝必须 pop 报警，不许只写日志。

## 4. 分阶段路线图（验收标准）

| 阶段 | 范围 | 验收（必须可复现） | 估算 |
|---|---|---|---|
| **P0 骨架**（先能 QQ 聊天） | `agentd` 进程 + loopback 令牌 + provider 流式 + loop + 会话 jsonl + MCP client（snowluma/web-search）+ `LocalAgentClient` + `pumpMux` 接事件 | 把 `~/.dsh` 改名后：QQ 私聊 → 模型 → `qq_send_message` 真发出；重启后映射/历史还在；token 账本有数；DSH 不在时桥接有「引擎未就绪」可见状态 | 5–8 人日 |
| **P1 完整 QQ 模式 + 预设迁移** | `qq-chat`/`qq-chat-v2`/`qq-gate`/`mc-chat` 系统提示词与工具策略迁移；gate 判定会话；ask-user/压缩；`/model-options`、概览、`/dsh/repair` 换引擎；`mcp-modules` 去 DSH_HOME/Cookie；`chat/reserved/reserved2/closed-agent` 全跑 | 四种模式 + gate 出方案；QQ 群拿不到任何本地工具（白名单测试）；设置页无 DSH 专属报错；对 `DSH_HOME`、`.dsh`、`sessionController`、`/api/remote.mux` 的全仓 grep 只剩可选适配层 | 4–6 人日 |
| **P2 陪伴 + B站生物钟** | `pet-chat` 改 `/complete`；`scheduler.js` 改 agentd 会话 API；B站本地工具（exec/file/浏览）与工具策略；可选导入旧 DSH 会话 | 关掉 bridge 时陪伴/生物钟仍可用（或明示依赖）；B站按点自行醒来、写日记、发动态；`/api/purpose/*` 正常；记忆卡/向量记忆无回归 | 3–5 人日 |
| **P3 彻底无 DSH + 打包** | 安装包不要求本机 DSH/全局 node；首次启动自建数据目录与密钥；卸载/迁移脚本；DSH 适配器移到 `hosts/dsh` 可选加载 | 干净的 Windows 虚拟机不装 DSH 完成安装→配置 Key→QQ 回复；CI 在 `DSH_HOME` 指向空目录时全绿；文档/诊断不再提 DSH | 2–3 人日 |

合计约 **3–4 周 / 1 人**，每阶段可独立发版、可回滚（`config.host = 'dsh' | 'standalone'` 双宿主开关）。

## 5. 风险与对策

| 风险 | 后果 | 对策 |
|---|---|---|
| 事件/协议形状不一致 | 回合不收尾 → 会话永久「繁忙」、回复丢失 | 事件形状当契约做夹具测试（参考 `scripts/test-dsh-*.mjs`）；`turn/start` 才建 collector；快照与增量分离 |
| provider 差异（工具调用格式、reasoning effort、流中断） | 空回复、重复计费 | 每 provider 适配器 + 超时/取消/单次重试（仅未吐字时）；错误码化；用量以 provider 返回为准 |
| 工具安全回归 | QQ 群获得 exec/文件工具 | agentd 默认拒绝；preset 显式 allowlist；内置 `qq-tool-restrict` 规则做数据测试；`tools/list` 与执行期都过滤 |
| 上下文/压缩 | token 暴涨或丢历史 | 每会话上下文预算 + 压缩事件；压缩后保留最近 N 轮 + 摘要；与现有 token-budget 门禁联动 |
| 迁移旧数据（`~/.dsh/surfcore`、B站凭据、旧会话、角色包） | 用户丢数据 | 只读探测 + 复制，不删除；`SURFCORE_DATA_DIR` 显式化；旧会话导入失败只警告 |
| 系统提示词漂移 | 人设/群聊行为退化 | 从 preset 原文提取并加 golden prompt diff 测试；bridge 动态注入层（人格/记忆/快照）保持不动 |
| 隐藏耦合遗漏（`mcp-modules`、`pet-chat`、`token-budget`、`dsh-health`） | 独立后工具/统计/自检静默失效 | 以本清单做验收 grep + 冒烟：每个 `/api/*` 路由在空 `DSH_HOME` 下调用一遍 |
| 进程生命周期 | agentd 孤儿 / 被关窗误杀 | pid+端口文件 + 单实例锁 + 父进程崩溃自停；顶栏显式「引擎」开关 |

## 6. 备选与放弃

- **打包 DSH**：看似 1–2 天，实则每次 DSH 升级都要重新适配（`src/dsh-client.js` 历史就是协议适配史），且仍带 `~/.dsh` 依赖——只适合作为 P1 前过渡，不作为终态。
- **用现成 agent SDK（pi-ai 等）**：可省 provider 适配，但工具面/事件/压缩/安全策略仍需自己控；建议先手写薄 loop（约 300–500 行，fetch SSE + JSON），把 `@modelcontextprotocol/sdk` 用于工具传输。
- **保留 DSH 可选**：DSH 插件宿主是很好的「免费通用能力」（终端、工作区、模型目录），可作为高级用户的可选宿主长期保留，但 QQ 聊天主链路永不以它为前置。
