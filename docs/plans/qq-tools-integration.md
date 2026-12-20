# QQ 机器人工具盘点与独立桌面宿主整合方案

> 调研日期：2026-12-19。范围：当前 Windows 电脑上的 SurfCore-X 仓库、DSH `desktop` profile 与本机实际安装的插件。  
> 方法：只读源码/配置盘点，没有启动服务、没有调用 QQ/社交写接口、没有发消息。下文的工具数是**源码静态注册数**；因模块开关、老板私聊专属规则、Windows/电脑工具的懒暴露，不能把它理解为每次会话都同时向模型显示这么多工具。

## 1. 结论先行

1. **不要把 DSH 本体或其插件运行时塞进便携包。** 推荐给独立桌面的 Agent 循环补一个**自带工具注册表 + MCP Client Manager**；已有 5 组真正的 stdio MCP 留在独立进程中运行。这是主路线。
2. **QQ 通讯主链已经具备脱离 DSH 的代码基础。** `src/mcp-snowluma-safe.js`（44 个工具）和 `src/mcp-social.js`（20 个工具）直接使用 `@modelcontextprotocol/sdk`，不使用 DSH 的 `ctx.tools`。加上 web-search-safe 2、fs 5、modules 2，共 **73 个本仓库 MCP 工具**；旧 host 探活 1 个已下线，不计入有效能力。
3. **“文件已复制进便携包”不等于“桌面可调用”。** 便携包会复制 `src/`、`plugins/`、仓库 `node_modules` 和 `dsh/`，但 `desktop/host` 中没有工具注册、模型工具调用循环或 MCP 子进程管理。当前结果是：**代码在包里，工具不在独立桌面的工具表里**。
4. **第三方 DSH 插件不是 MCP server，不能原样挂给桌面。** computer_*（22）、see_now（1）、生图/画布（6）、上下文压缩（5）、梗百科（2）都是 DSH 插件接口的消费者，未随仓库分发。需按能力重写宿主侧适配；其中 billion-context 属于 LLM 请求/历史中间件，不能只做成普通工具进程。
5. **真正现成的第三方独立 MCP 只有 Windows 桥与 Minecraft 两类。** Windows 上游是 `windows-mcp.exe`（18 个桥工具），MC 是外部 `mc-mcp/server.mjs`（37 个工具）；两者都不在便携包中，且其再分发许可/来源需先核清。Windows 的工具发现与展开壳、MC 的游戏侧代理也仍是 DSH 或本机路径依赖。
6. **SnowLuma 是外部运行时，不是要打包的工具插件。** `qq_send_*` 最终依赖桥接 HTTP 和 SnowLuma/OneBot。按仓库规则只能探测/连接，不能把 SnowLuma 本体打包或部署（`AGENTS.md` §2 环境事实）。`@snowluma/mcp` 也不是这 44 个安全 QQ 工具的定义来源。

## 2. 当前链路：为什么 DSH 在，工具才“在”

```text
QQ 唤醒 → DSH 的 qq-chat / qq-chat-v2 preset
        → qq-tool-restrict.mjs 过滤全局工具目录
        → DSH MCP client（profile 的 cordis.patch.yml）/ DSH 第三方插件
        → stdio MCP 子进程 / 插件内 ctx.tools
        → src/bridge.js / SnowLuma OneBot / 外部服务
```

- QQ preset 挂的是 DSH 的 persona、内置 web/ask/todo 工具、`./qq-tool-restrict.mjs` 和压缩组（`dsh/agent-presets/qq-chat/agent.cordis.yml:20-62`）。**工具提供者主体并不在 preset 文件里**，而在 DSH profile 的全局 MCP 与已启用的第三方 bundle。
- 执行期白名单集中在 `plugins/SurfCore-X/qq-tool-restrict.mjs:171-233`。`mcp__snowluma__`、`mcp__social__`、`mcp__fs__`、`mcp__web-search-safe__`、`mcp__minecraft__`、`computer_`、`mcp__windows__`、`mcp__modules__` 按**前缀**放行；另有 see_now、生图、梗百科、上下文等精确名。前缀放行比模块 manifest 更宽：例如 `mcp__social__qq_send_file` 不在 `modules/builtin/qq-extra/manifest.*` 的声明清单里，却会被前缀放行。
- `mcp__fs__` 和 `see_now` 还有第二层主权限制：只有主人的私聊能用（`plugins/SurfCore-X/qq-tool-restrict.mjs:235-238`）。独立宿主必须同时实现这两层，不能只把工具描述发给模型就当权限已完成。
- `scripts/setup-dsh.mjs:140-174` 只维护 snowluma、web-search-safe、modules 三条 MCP；social、fs、windows、minecraft 是当前机器 profile 上另行存在的配置。因此“另一个 profile 或全新机器”并不会自动拥有同样的工具面。
- 独立桌面当前没有等价链路：`desktop/main.cjs:58-63` 只启动 host 并加载页面；`desktop/host/ctx.mjs`、`desktop/host/server.mjs` 全文没有工具注册、工具调用循环或 MCP stdio 客户端。桌面现在能做桥接控制台，不是能自助聊天/执行 QQ 工具的第二套 Agent。

## 3. 工具总表

### 3.1 本仓库已有、可直接作为独立 stdio MCP 使用的部分

| 命名空间 / 实际工具名 | 数量 | 来源与运行真相 | QQ 暴露 | 便携现状 | 独立宿主判断 |
|---|---:|---|---|---|---|
| `mcp__snowluma__`：`qq_status, qq_list_groups, qq_get_group_members, qq_get_group_history, qq_send_group_message, qq_reply, qq_send_private_message, qq_get_prompt, qq_get_unread_messages, qq_get_context_snapshot, qq_get_recent_messages, qq_social_state, qq_mark_read, qq_close_conversation, qq_set_wake_config, qq_send_burst, qq_send_message, qq_send_poke, qq_wait_for_messages, qq_report_feedback, qq_get_my_recent_messages, qq_get_message_detail, qq_get_active_members, qq_memory_append, qq_memory_query, qq_memory_remove, qq_memory_clear, qq_get_message_images, qq_list_stickers, qq_get_sticker_image, qq_send_sticker, qq_collect_sticker, qq_send_voice, qq_list_voices, qq_get_self_image, qq_sticker_note, qq_set_sticker_remark, qq_get_forward_msg, qq_group_admin_status, qq_mute_member, qq_unmute_member, qq_kick_member, qq_join_requests, qq_handle_join_request` | 44 | `src/mcp-snowluma-safe.js:1-26,383-1598`；自建 MCP，安全白名单/发送经桥接，`onebot()` 直连 OneBot HTTP。不是 `@snowluma/mcp` | 全局前缀允许；发消息时桥接仍校验允许群/私聊 | `src` 与 SDK 在包内；**host 未启动它** | **必备、可直接 stdio 复用**；要让配置根可重定位、保证桥接/OneBot 已运行 |
| `mcp__social__`：`qzone_list, qzone_detail, qzone_post, qzone_delete, qzone_like, qzone_comment, qq_profile, qq_set_profile, qq_send_like, qq_my_likes, qq_friends, qq_friend_request, qq_delete_friend, qq_groups, qq_group_info, qq_leave_group, qq_set_card, qq_send_file, memory_impressions, bili_cli` | 20 | `src/mcp-social.js:1-20,449-634`；独立 stdio，写操作默认预演/需确认；`bili_cli` 调仓库内 `plugins/SurfCore-X/tools/bili.mjs` | 全局前缀允许（含 `qq_send_file`） | `src/mcp-social.js`、SDK、bili 命令/库均在包内；**host 未启动它** | QQ空间/资料/B站选配能力的现成主体；**QQ 完整工具面建议必备**，依赖桥接、账号/B站配置及网络 |
| `mcp__fs__`：`fs_list, fs_read, fs_write, fs_edit, fs_mkdir` | 5 | `src/mcp-fs.js:67-172`；stdio，受 `MCP_FS_WORKDIR` 限制 | 前缀允许，但仅主人私聊（`qq-tool-restrict.mjs:235-238`） | 代码在包；**host 未启动** | **主人专属可选**；可直接复用，宿主须先判私聊主人并正确传工作目录 |
| `mcp__web-search-safe__`：`web_search, web_fetch` | 2 | `src/mcp-web-search-safe.js:54-92`；独立 stdio，只读网络 | 前缀允许 | 代码在包；**host 未启动** | **推荐必备**；直接复用，需配超时/失败提示 |
| `mcp__modules__`：`surfcore_modules`，及当前模块注册的 `surfcore_voice_status` | 2（当前） | `src/mcp-modules.js:176-225`；静态注册表 + 模块定义动态发射。模块由 `plugins/SurfCore-X/modules/index.js:26-61` 在 DSH 插件里注册 | 前缀允许 | `src/mcp-modules.js` 与模块文件在包；**host 未启动/模块未装载** | **不能只起 MCP 就等价**：需把模块宿主/定义发射也移植到独立 host，或把诊断工具改为宿主内建；语音状态仅诊断，实际发语音走 `qq_send_voice` 与桥接语音引擎 |
| `mcp__snowluma-host__`：`snowluma_status` | 1（旧） | `src/mcp-host-server.js:74-93` | 白名单还保留前缀，但 `scripts/setup-dsh.mjs:143-147` 明确已下线，只做清理 | 文件在仓库，当前不注册 | **不做**：与 `qq_status` 重复，避免多起一个空壳进程 |

**本仓库小计：** 44 + 20 + 5 + 2 + 2 = **73 个当前有效工具**（另有已下线 1 个不计）。其中不依赖模块宿主的最小通讯集是 **64 个**；加 web 为 **66 个**；再加主人专属 fs 为 **71 个**。

### 3.2 来自第三方／DSH 内置的工具（QQ 白名单当前允许的部分）

| 工具组 / 完整名单 | 数量 | 实际来源（本机） | 现在为什么能用 | 便携包是否含 | 能否直接脱离 DSH |
|---|---:|---|---|---|---|
| `computer_*`：`computer_shot, computer_ocr, computer_state, computer_marks, computer_uia, computer_uia_act, computer_click, computer_move, computer_drag, computer_scroll, computer_select, computer_key, computer_type, computer_window, computer_clip, computer_launch, computer_focus, computer_ask, computer_wait, computer_batch, computer_ctrl, computer_use_activate` | 22 | `dsh-codex-style-computer-use@2.3.0`（MIT，profile 外部包，realpath 在 `~/.dsh/plugins/dsh-codex-style-computer-use`）；`lib/tools.js:365-668` 注册 21 个，`lib/exposure.js:1-5` 另给激活工具 | DSH 的 tools/skills/userQuestions 服务 + 插件依赖 `ctx` 挂入；本地 worker 在 `%LOCALAPPDATA%\dsh-computer-use\worker`（README.zh.md:78-82） | **否**；仓库 node_modules 无此包 | **否，需移植适配器**。它不是 MCP server；要独立 host 提供工具接口/权限/技能加载，并复用或另写 worker 桥。属于目前白名单里权限最大的组，建议列为“完整桌面伙伴”阶段而非 QQ 聊天首启阶段 |
| `see_now` | 1 | `dsh-see-now@0.1.4`（**Apache-2.0**）profile 本地 link；`src/index.js:1224-1229` 注册 | DSH 插件，依赖 ctx 的 tools/skills/webServer | **否** | **否原样**。源码可见且许可证宽松，可抽取屏幕采集核心做独立宿主工具，是较容易的第一个第三方适配；须保留许可证/NOTICE 并注意模型视觉输入成本 |
| `generate_image, generate_images, edit_image, find_inspiration, canvas_state, view_canvas` | 6 | `dsh-image-gen@0.11.4`（Apache-2.0）；`lib/index.js:7095-7142,32816-33397`；画布工具也在该包 | DSH 原生图像创作插件；BYOK/订阅凭据走 DSH Credentials（README.md:380-381），设置/图卡/附件都是 DSH UI | **否**；`dsh-image-gen` 不在仓库 | **否原样**。需重写独立图像服务/提供方设置/工作区落盘，再注册同名工具；不能把 DSH 设置页和客户端插件当作已包含。`dsh-image-deck`、`dsh-imagegen-page` 只是侧栏/工作台 UI，**不是这些工具的定义来源**，不是 QQ 工具依赖 |
| `compress, decompress, search_context, acp_status, acp_cache` | 5 | `billion-context@0.1.219`（MIT）；本机 profile 包 `README.zh-CN.md:87-93` 明示由代理注入；当前版本另见系统工具表的 `acp_cache` | DSH 请求链上的代理/中间件，依赖模型请求与持久历史；不是 `ctx.tools` 插件 | **否** | **不能当普通 MCP**。它操作的是宿主自己的对话历史/请求桶；独立桌面若需要，应作为 LLM 请求中间件/上下文压缩模块重写，并把 5 个操作接到该中间件。否则用桌面自己的上下文管理，不必假装有这 5 个工具 |
| `search_meme_wiki, feedback_meme_wiki` | 2 | 本地 `~/.dsh/plugins/dsh-memewiki`（MIT）；`lib/index.js:774,830-831`；README.md:11,29,44-54,110 | DSH 专用插件：读取本地词库、设置页反馈令牌；反馈会向 cnmeme.wiki 提交 | **否** | 需适配本地词库读取与反馈授权；前者可抽成独立小服务，后者还依赖第三方站点/用户同意。**可选**，不是 QQ 通讯主链 |
| `mcp__windows__*`：`Click, Clipboard, ControlStatus, DisplayInventory, Move, MultiEdit, MultiSelect, Notification, Process, Registry, Scrape, Screenshot, Scroll, Shortcut, Snapshot, Type, Wait, WaitFor` | 18 个桥工具 | 上游来自 `%LOCALAPPDATA%\...\windows-mcp.exe serve --exclude-tools App,PowerShell,FileSystem`（当前 profile `cordis.patch.yml:443-459`）；`dsh-windows-mcp@0.2.10` 只是桥接/壳 | DSH 的 MCP client 接 `@deepseek-ai/dsh-mcp-client`，再把工具加前缀 | **否**；exe、上游包、插件壳都不在包内 | **上游可独立 stdio/HTTP 自管，但当前捆绑形态不是独立品**。先确认上游再分发许可，再由宿主直接 spawn/接 MCP；需要时由宿主实现懒展开/诊断。默认安装还会装 uv 等工具链，不能假设用户有 |
| `windows_desktop, windows_mcp_doctor` | 2 个壳工具 | `dsh-windows-mcp` 自有，`lib/index.js:9-11,56-64`；`windows-desktop` 还受 DSH bundle 的懒暴露机制管理 | DSH bundle 的 `windows_desktop` 展开后才露出桥工具；自检说明也在插件/DSH 技能里 | **否** | **壳需重写进桌面宿主**；上游 MCP 可复用。上游 `windows-mcp.exe` 的许可证/版本校验未完成前不进便携包 |
| `mcp__minecraft__*`：`connect, disconnect, status, chat, players, goto, follow, stop, look_at, collect, place, attack, eat, inventory, client_state, mc_laws, client_chat, client_cmd, client_look, client_attack, client_use, client_leftclick, client_sneak, client_inventory, client_rightclick, client_select, client_eat, client_drop, client_open, client_container, client_craft, client_flee, client_nudge, client_walk, client_follow, client_stopwalk, client_screenshot` | 37 | **不在 SurfCore 仓库**：本机 `E:\项目（DeepSeek Harness）\001\mc-mcp\server.mjs:10-21,242-868`；依赖 `@modelcontextprotocol/sdk`、mineflayer、pathfinder/collectblock/pvp、vec3、zod；另有 `mc-agent.mjs` 约 20KB 与 `tools/` | profile 的 MCP client 拉起（`cordis.patch.yml:21-29`）；SurfCore 模块只负责工具清单/三法则上下文/游戏内代理状态（`docs/guides/MODULES.md:370`） | **否**；仓库没有 `extras/mc-mcp`，根 `node_modules` 也没有 mineflayer | **已是独立 stdio MCP，技术上可自管；但暂不能随包分发**。外部源文件 `package.json` 未声明 license，需获许可/核清依赖再考虑。另需游戏客户端及 `mc-agent` 侧通路，属于可选玩法能力，不影响 QQ 群聊/私聊基础工具 |
| `ask_user_question, todo_write` | 2 | DSH 内置工具（preset 挂载 `@deepseek-ai/dsh-tool-ask-user` / `dsh-tool-todo`），不是 SurfCore 文件 | DSH agent/host 的问题卡片与待办服务；QQ 白名单只把它们当无害补充 | 不在 SurfCore 便携包；属于 DSH 运行时 | **需宿主原生实现**：问用户要能转成当前 QQ/桌面会话问题卡片；todo 要落到宿主会话状态。无对应 UI 时可先不暴露，避免假成功 |

**第三方/内置小计：** 22 + 1 + 6 + 5 + 2 + (18 + 2) + 37 + 2 = **95 个**（含条件说明）。  
**理论并集：** 仓库当前 73 + 第三方/内置 95 = **168 个**。其中 fs 5 和 see_now 1 仅主人私聊；Windows 18 在展开后才出现；computer 多数在执行器激活后才进入工具目录；`surfcore_voice_status` 随模块开关变化。因此这不是“每一轮都展示 168 个”的承诺。另白名单保留的 `mcp__snowluma-host__` 旧能力不计。

### 3.3 有依赖但不应混入“工具”清单的东西

| 对象 | 结论与证据 |
|---|---|
| `@snowluma/mcp`、`@snowluma/sdk`、SnowLuma 运行时 | 根 `node_modules` 有 `@snowluma/mcp` 与 `@snowluma/sdk`，会被便携复制（`scripts/build-portable.mjs:120-122`），但 44 个安全工具用自建 SDK server，不需要 `@snowluma/mcp` 的通用工具。SnowLuma 本体不在仓库且按 `AGENTS.md` §2 不打包、不部署，只探测/连接用户已有的 SnowLuma。通用 `@snowluma/*` 包的许可字段/再分发边界未在本次核实，发布前法务核对，不要把“在 node_modules”当许可结论 |
| `@deepseek-ai/dsh-*` | 仓库 node_modules 有 23 个运行库/核心库，但没有 `dsh-tools`、`dsh-tool-web`、`dsh-tool-ask-user`、`dsh-tool-todo`、`dsh-mcp-client`；DSH 的 Agent 循环/插件加载不是便携包的一部分。即使有少数库同名，也不能据此声称 DSH 插件可运行 |
| DSH 内置 `web_search` / `web_fetch`（`dsh-tool-web`） | preset 有挂载，但 QQ 白名单只放 `mcp__web-search-safe__web_search/web_fetch`，**裸内置 web 工具不在 SAFE_EXACT/PREFIXES**。不要为 QQ 模式注册它；独立桌面要联网时优先复用本仓库的 web-search-safe |
| `dsh-see-now`、`dsh-codex-style-computer-use`、生图、梗百科之外的 sidebar/图标/主题/管理类插件 | 当前 profile 还有 dshmarket、dsh-whale-widget、dsh-skin-galaxy、dsh-ui-motion、@michengai/dsh-codex-ui、dsh-inject、dsh-context、dsh-approval-toast、dsh-aside-note、dsh-codex-effort-slider、dsh-soft-reload、archive-manager 等。它们属于 DSH 的 UI/运行增强，不在 `qq-tool-restrict.mjs` 白名单中，未发现 QQ 模型需调用的工具；独立桌面有自己的 Electron renderer，**不需要为工具整合而搬运**。`dsh-image-deck`/`dsh-imagegen-page` 是生图 UI 伴随插件，不等于提供工具 |
| `roles/`、`RULES.md`、人格 | 是提示词/业务约束，不是工具提供者；不会让工具脱离 DSH 可用。独立 host 仍应加载同一角色/规则文本，但不能用从提示词粘贴工具名替代真实注册 |

## 4. “随成品分发”核对

`scripts/build-portable.mjs:102-135` 的复制范围：

- 复制 `desktop/main.cjs`、`desktop/host/`、`desktop/renderer/`（:102-105）；
- 复制仓库 `src`、`tools`、`assets`、`scripts`、`dsh`、`plugins`（不含文档/测试，:107-118）；
- 复制**仓库自己的** `node_modules`（:120-122）和随包 `node.exe`（:123-125），以及种子配置/许可证等（:126-135）。

它**没有**复制以下来源：`~/.dsh/profiles/desktop/node_modules` 的第三方插件、`~/.dsh/plugins`、`E:/项目（DeepSeek Harness）/001/plugins`、`E:/项目（DeepSeek Harness）/001/mc-mcp`、`%LOCALAPPDATA%` 的 Windows/computer worker、系统 UV 工具链、SnowLuma 本体。故当前便携包实测应解释为：

| 类别 | 运行时代码在包？ | 桌面自动注册？ | 备注 |
|---|---|---|---|
| snowluma-safe / social / fs / web-search-safe | 是 | **否** | 已具备 stdio 服务与 SDK；缺宿主 client/registry |
| modules / voice 状态 | 是（模块文件），但 DSH 模块宿主不在包运行 | **否** | 仅起 mcp-modules 不足以恢复全部模块能力 |
| DSH QQ preset / 白名单文件 | 是（`dsh/`、`plugins/` 被复制） | **否** | 没有 DSH runtime 读取/执行它们；不能把它们的存在当权限已落地 |
| computer_* / see_now / image-gen / memewiki / billion-context / windows 包装 | **否** | **否** | 需要适配或独立实现；不是复制一个文件就能运行 |
| windows-mcp.exe、mc-mcp + mineflayer | **否** | **否** | 上游 MCP 可作为可选外部依赖接入；先核许可和安装路径 |
| SnowLuma 运行时 | **否** | 不适用 | 外部依赖；独立桌面只能连接/检测，不随包 |

## 5. 整合建议：三种路线取舍

| 路线 | 收益 | 成本/风险 | 结论 |
|---|---|---|---|
| A. 把 DSH 插件运行时/Agent 包也塞进便携包 | 看似能原样跑第三方插件 | 需要 DSH 的 profile、agent loop、tools、credentials、webServer、client UI 等整套服务；现有包已明确没有工具/MCP core；还会把“独立程序”变回带壳 DSH，升级/许可/进程冲突风险大 | **不选** |
| B. 写一个“假 DSH ctx”兼容层，直接加载第三方 DSH 插件 | 对 see_now/memewiki 等小插件可能少改源码 | 每个插件依赖的 ctx 服务不同，UI/凭据/技能/请求中间件都难完整模拟；仍受 DSH 版本约束，故障静默面大 | **只允许作为个别插件的临时抽取手段**，不是总架构 |
| C. **宿主自管工具注册表 + 独立 MCP 进程 + 必要的宿主原生工具**（推荐） | 可渐进交付；进程隔离；已有 4 组 stdio 直接复用；以后可接任意外部 MCP；不依赖 DSH | 要把第三方 DSH 插件逐项移植成宿主能力，短中期工作量在图像/桌面控制/上下文；需要统一的权限、超时、凭据、错误展示 | **主路线** |

### 5.1 推荐的宿主结构

```text
独立桌面 Electron / 桌面控制台
  ├─ Chat/Agent loop（新：LLM 调用、工具循环、会话历史）
  ├─ Tool Registry（新）
  │    ├─ builtin descriptors（ask/todo/若保留上下文中间件）
  │    ├─ MCP Client Manager（stdio，自管生命周期）
  │    └─ 权限判定：safe chat / owner-private / explicit deny
  ├─ Headless Adapters（新，逐步）
  │    ├─ image / see_now / computer / memewiki provider
  │    └─ context middleware（billion-context 类）
  └─ 现有 bridge + console + renderer
         └─ SnowLuma / OneBot HTTP（外部、可选）
```

工具描述应至少包含：`namespace/name`、`description`、`inputSchema`、`risk`（read/side-effect/write-local/network/confirm）、`scope`（普通 QQ / 主人私聊 / 仅本机桌面）、`timeoutMs`、`provider`（mcp/native/middleware）。工具目录应从 MCP `tools/list` 与原生 descriptor **动态生成**，权限在“给模型看之前”和“执行前”各判一次；不要把 qq-tool-restrict 复制成第二份永不更新的长名单。

### 5.2 必备 / 可选 / 暂时不能打包

| 优先级 | 内容 | 原因 |
|---|---|---|
| P0 必备（独立桌面的最小 QQ 能力） | 启动并接入 `mcp__snowluma__`（44）、`mcp__social__`（20）、`mcp__web-search-safe__`（2）；补 host Agent 工具循环 | 这 66 个都是本仓库现成 stdio，覆盖查消息、收发、贴纸、语音、空间/资料/B站查询与网络检索；不依赖第三方 DSH 工具包。QQ 的“30+”验收可以在这条就过，且可继续兑现全部 44 个安全 QQ 工具 |
| P0 附带 | 主人私聊时接 `mcp__fs__`（5）；统一超时/错误/允许名单 | 当前权限已有，但必须宿主自己判 owner-private。`qq_wait_for_messages` 最长 10 分钟，DSH 配置用 725000ms（`scripts/setup-dsh.mjs:152,170-171`），不能套默认 60 秒 |
| P1 完整陪伴能力（推荐第二批） | `mcp__windows__` 上游 18 + host 自写 2 壳；生图 6；see_now 1；memewiki 2；computer 22 | 这些是 QQ 白名单已开放的高价值能力，但分别依赖外部二进制、重写宿主服务或较深的桌面 worker。先做可独立、低副作用的 see_now / 生图 / 梗百科，再做 Windows 壳和 computer 适配器。Windows/computer 的权限要单独显式开关，不因“照抄白名单”就默认给所有群 |
| P1 诊断/模块 | `mcp__modules__` 2（宿主模块服务可移植后）；ask/todo 宿主内建 2 | 诊断类可降级；ask/todo 要按最终聊天通道实现，无 UI 则不要暴露假工具 |
| P2 可选玩法 | MC 37（及其代理/依赖） | 主链非必需；仓库无源码、包无 license 字段，先取得授权/上游独立发布，再由桌面作为“可选 MCP 插件”安装 |
| 不迁移 | SnowLuma 本体；`@snowluma/mcp` 通用替换；DSH UI/sidebar/主题插件；旧 `mcp__snowluma-host__` | 不是本题的独立 QQ 工具能力来源/已有重复能力/不允许打包 |
| P2 可选且单独设计 | billion-context 5 | 需要新建请求/历史中间件，不应为了工具数量硬塞 MCP；若独立桌面已有适用的上下文压缩，可先不接 |

### 5.3 第三方许可与发布闸门

- **明确不能随成品打包**：SnowLuma 运行时（仓库规则 `AGENTS.md` §2：第三方专有、仅探测不部署；`README`/协议条款不因工具整合改变）。`@snowluma/mcp`/`@snowluma/sdk` 当前在仓库 node_modules 并被复制，但是否可再分发需以其许可证/EULA 为准，发布前核验，不应把“依赖里存在”当作已有再分发权。
- **没有足够再分发依据、暂不得复制**：外部 `001/mc-mcp`（源码 `package.json` 无 `license` 字段，且不在 SurfCore 仓库）；`windows-mcp` 上游 exe 的许可和来源未核。先让用户自行安装、由桌面探测并配置为可选 MCP，或取得明确授权再放入插件包。
- **可适配/引用但必须履行许可证**：see_now、image-gen 为 Apache-2.0，需保留 LICENSE/NOTICE、标明修改；computer、memewiki、windows-dsh 壳、billion-context 为 MIT，需保留版权和许可文本。仓库许可证（SurfCore 自己的 `LICENSE`）不覆盖这些第三方代码；便携包当前没有复制其 LICENSE，不能直接复制源码后就发布。
- 独立桌面发布前应增加“第三方清单”（包名、版本、来源 URL、许可证、是否修改、是否仅运行时安装）并在全量验收里比对实际归档；不能用“源码里能跑”替代授权与归档核对。

## 6. 分阶段实施清单与验收

### 阶段 0：基线、目录与单一事实源

1. 新建宿主工具目录（建议 `desktop/host/tools/`）：MCP process manager、descriptor registry、policy evaluator、错误结构（`ok:false + code + error + hint`）。使用现有 `@modelcontextprotocol/sdk` 的 client/stdio transport；无 DSH 库也不引入 DSH 插件。
2. 以配置清单定义 serverName、脚本、timeout、可见范围（snowluma、social、fs、web-search-safe、modules……），工具列表来自 `tools/list`。保留与 DSH 相同的 MCP 命名空间，避免提示词/skill 名字漂移。
3. 统一数据根：启动子进程时显式传 `SURFCORE_ROOT`/`SURFCORE_DATA_DIR`/`MCP_FS_WORKDIR`；`src/mcp-snowluma-safe.js:24-25` 当前 `ROOT=path.resolve(__dirname,'..')` 只读源码相邻 `config.json`，便携默认可用但非默认 `SURFCORE_HOME` 会读错配置，应改为优先环境/启动参数并回退相邻目录。
4. 子进程 stderr/退出码、启动失败、重连采用可见状态；恢复/重启按钮给用户。保留配置中的长超时（snowluma 725000ms、modules 560000ms；见 `scripts/setup-dsh.mjs:152-156,170-171`），并设合理的默认超时。

**验收 0：** 无 DSH 进程/无 DSH 安装路径的机器上启动便携成品，桌面“工具状态”能看到各 MCP 进程状态、工具数、错误原因/下一步；停掉子进程会出现可行动错误且重启可恢复，不静默退化成“无工具”。

### 阶段 1：QQ 核心工具接入（P0）

1. 宿主启动并注册 snowluma-safe、social、web-search-safe；主人私聊会话再启动/暴露 fs。按宿主当前权限实现普通会话/主人会话工具集；发送、写空间、发文件等写操作执行前判定+确认策略。
2. 接好桥接/OneBot 生命周期：工具调用前若 `qq_status` 不可用，要提示“桥接/ SnowLuma 未启动”而不是工具凭空失败；不要在宿主里复制一套桥接发送逻辑绕过现有审计。`onebot()` 使用 `snowluma.httpUrl` 与 token（`src/mcp-snowluma-safe.js:54-59,88-105`）。
3. 最小聊天循环能列出工具、调用只读工具、显示工具失败给用户；保留 QQ 发送白名单、敏感信息拦截、写确认。`bili_cli` 的命令/库已随 `plugins/.../tools` 复制，配置/登录缺失要明确指出，不应偷换成 DSH CLI。

**验收 1（硬门槛，示例）：**

- 脱离 DSH：全新目录/无 `dsh` 可执行文件/无 `@deepseek-ai/dsh-mcp-client` 的测试环境，便携程序独立启动成功。
- `tools/list` 可见 ≥ **64** 个 `mcp__snowluma__`+`mcp__social__` 工具（实际应 44+20）；加 web 为 **66**；主人私聊再看到 **5** 个 `mcp__fs__` 工具，合计 **71**。每个工具的描述来自实际 MCP 注册，不靠硬编码提示词。
- 用本地 HTTP stub 代替 bridge/OneBot 与测试账号，至少验证：44 个 snowluma 工具完整列名；`qq_status`、`qq_list_groups`、`qq_get_recent_messages` 等只读调用走到正确端点并正确渲染；给非白名单目标发送在 MCP/宿主层被拒绝且无出站请求；`qq_wait_for_messages` 不被 60s 提前掐断；工具错误以 `ok:false`/可见失败展示。
- 用测试工作目录验证 `fs_read/fs_list` 可用；普通群聊/非主人私聊调用 `mcp__fs__*`、`see_now` 被拒；`fs_write/fs_edit/fs_mkdir` 不能越出 `MCP_FS_WORKDIR`。不向真实 QQ/B站/QQ空间发测试消息。
- 至少一个 `web_search` 或 `web_fetch` 的离线 stub/允许网络测试；超时/无网失败能看见；没有引入裸 DSH `web_search`。
- 验收后产物：工具清单 JSON/Markdown、调用日志（脱敏）、离线测试报告、回滚方式（关闭独立工具开关仍可回到纯桌面控制台）。

### 阶段 2：把第三方 DSH 插件能力迁成宿主能力（P1）

1. **see_now**：优先抽离独立屏幕采集/帧选择引擎，作为宿主原生工具；保留成本控档、权限、屏幕内容非指令边界。验收：无 DSH 时能调用并返回图像；无权限/窗口锁定时失败清楚。
2. **生图/画布**：先做独立 provider/凭据配置与 `generate_image` 等只读/生成工具，再补批量、编辑、灵感库、画布。`dsh-image-gen` 的 6 个工具是目标契约，不复用 DSH 设置页/附件层；画布 UI 可另做，不能以 `dsh-image-deck` 充当工具后端。验收：无 DSH 时列出 6 个工具；用假 provider 完成一次生成/编辑并落到测试工作区；无 key/限额错误可见；工具不发送 QQ 消息。
3. **memewiki**：把词库读取和反馈拆成独立小模块，反馈保留明确同意与可撤销令牌；不把设置页 DSH 依赖带进来。验收：本地搜索命中/未命中；未同意绝不外发。
4. **Windows**：先允许用户配置 `windows-mcp.exe` 路径并直接接上游 MCP；桌面实现 `windows_desktop` 展开与 `windows_mcp_doctor` 状态/修复提示。保持 18 个名，懒暴露规则由宿主按相同语义实现；核清上游许可后再谈打包。验收：用户自备 exe 时 `tools/list` 先只见壳，调用展开后见 18 个加壳共 20 个；截图/只读查询以 stub/隔离桌面验证；缺失 exe 给安装位置/下一步。高风险动作需要宿主权限确认。
5. **computer**：做 headless 适配层，复用/移植 worker，提供 skills 激活门、用户询问桥、输入释放与紧急停止；按相同 `computer_*` 名注册 22 个。不能直接复制 DSH 插件就假装完成。验收：激活前只见激活工具/少量安全工具，激活后列全 22；禁止动作不会发出；自动输入结束后无残留按键；worker 失联可恢复。建议默认仅主人会话/显式授权会话可用，可按用户要求再放宽。
6. **ask/todo**：按桌面会话 UI 实现；若当前通道没有可用 UI，先不暴露。验收：ask 能形成真实问题卡片并拿到回答，todo 能读写当前会话待办，重启/会话切换不串数据。
7. **mcp-modules**：把模块定义发射/语音健康状态接进独立 host；模块禁用后工具从目录消失。验收：启用时 2 个，禁用 voice 后只剩 `surfcore_modules`；不依赖 DSH `ctx.registerTool`。

**验收 2（完整陪伴能力）：** 在不启动 DSH 的机器上，除上下文压缩与可选 MC 外，上述 71 + 20 Windows + 22 computer + 6 生图 + 1 see_now + 2 memewiki + 2 宿主内建 + 2 modules = **126 个**工具可按权限/开关被发现并至少有一条只读或假后端的 end-to-end 调用；任何未通过的适配项必须从可用工具目录移除并显示“未安装/不支持”，不能只显示半残工具或报假成功。

> 核对：71（snowluma44+social20+web2+fs5）+20+22+6+1+2+2+2 = 126（其中 modules 2 已在宿主迁移）。这与 168 的差额为 MC 37、billion-context 5；旧 host 本来就不计。数量是目录验收辅助，核心是真实可调用的代表性用例和权限边界。

### 阶段 3：可选高级能力与发布加固（P2）

1. **MC**：取得授权或让用户自备 `mc-mcp` + mineflayer 依赖与游戏代理后，以“可选 MCP 插件”接入，保持 37 个名字；没有源码/许可前不复制。验收：未安装时明确不可用且不影响 QQ 核心；安装后连接测试/状态可用；禁止管理指令/攻击玩家等三法则拒绝在宿主与工具两侧都有测试。
2. **上下文**：把 billion-context 作为会话中间件另行设计，工具 `compress/decompress/search_context/acp_status/acp_cache` 只有在该中间件实际接入时注册；验收以长会话压缩/恢复/成本或等价预算测试为准，不能只验工具名。
3. **安全/发布**：第三方许可证清单与成品归档核对；MCP 进程崩溃/卡死/挂起、配置损坏、桥接下线、密钥脱敏、只读未授权目标拒发、owner 规则绕过测试全部纳入 audit/regressions；更新说明给出哪些工具未随包、如何安装可选插件。独立包通过后才宣布“脱离 DSH”。

## 7. 关键风险清单

| 风险 | 证据 | 处置 |
|---|---|---|
| 只复制文件未注册 → 桌面仍不能聊天/调工具 | `build-portable.mjs:102-135` 与 `desktop/host` 无 tool registry | 把阶段 1 的“无 DSH + tools/list≥64 + 实际调用”作为发布硬门槛，先于任何第三方移植 |
| 配置根错位 | `src/mcp-snowluma-safe.js:24-25` 固定读源码上级；桌面 `desktop/host/server.mjs:81` dataDir 可由 `SURFCORE_HOME` 覆盖 | 子进程显式传数据根并修 server 根解析；用非默认目录回归，避免“默认目录能跑、安装到别的盘失败” |
| 白名单与权限漂移 | `qq-tool-restrict.mjs:171-229` 与多个插件各自注册；`qq_send_file` 前缀泄露面 | 宿主单一 descriptor 生成+双层检查；特别审计 mcp__social__ 发文件、B站写接口、Windows/computer 权限；owner-only 在宿主执行 |
| 前缀放行第三方高风险工具 | computer/windows 被全局前缀开放（注释 :185-190） | 不在 QQ 首启自动装载；作为显式授权能力；桌面 UI 显示当前生效权限；保留停止/确认/审计 |
| 超时/等待被默认掐断 | `setup-dsh.mjs:170-171` snowluma 725000ms、modules 560000ms；`qq_wait_for_messages` 长等待 | host 工具超时按 server 配置，等待期间可取消，退出释放子进程/输入，不自动重试有副作用的发送 |
| 许可/来源红线 | SnowLuma `AGENTS.md` §2；mc-mcp `package.json` 无 license；profile 插件链接在仓库外 | 不进包清单：SnowLuma、未授权 MC 与上游 windows-mcp；可适配的 MIT/Apache 代码保留许可与声明，发布前列归档清单 |
| 虚假“全量支持” | `@snowluma/mcp` 在 node_modules 不等于安全 QQ server；image-deck 是 UI；billion 是代理中间件 | 按本表的能力归属决定实现方式，不按依赖包名字/目录名判断；未实现项从工具表明确移除 |
| 两套角色/工具配置不一致 | `dsh/agent-presets/*` 与 `qq-tool-restrict.mjs` 由 DSH 读取；desktop 没有加载逻辑 | 独立桌面拥有自己的 agent preset 解析或等价加载器，复用规则文本/权限常量并加生成一致性检查，避免复制一份静态列表后长期漂移 |

## 8. 证据索引（便于复核）

- QQ 预设：`dsh/agent-presets/qq-chat/agent.cordis.yml:20-62`（`dsh-tool-web/ask-user/todo`、qq-tool-restrict、压缩组），`dsh/agent-presets/qq-chat-v2/agent.cordis.yml:16-47`。
- 白名单与主权层级：`plugins/SurfCore-X/qq-tool-restrict.mjs:171-238`。
- MCP 启动来源：`scripts/setup-dsh.mjs:140-174`；当前机器实况 `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml:21-48,443-507`；当前 profile 启用包 `%USERPROFILE%\.dsh\profiles\desktop\package.json:11-64`。
- 独立 MCP 源码：`src/mcp-snowluma-safe.js:13-26,54-105,383-1598`；`src/mcp-social.js:1-20,449-634`；`src/mcp-fs.js:67-172`；`src/mcp-web-search-safe.js:54-92`；`src/mcp-modules.js:176-225`；旧 host `src/mcp-host-server.js:74-93`。
- 模块注册：`plugins/SurfCore-X/modules/index.js:26-61`；语音模块 `plugins/SurfCore-X/modules/builtin/voice/manifest.json:1-12`；模块说明 `docs/guides/MODULES.md:370`。
- 桌面/便携：`scripts/build-portable.mjs:102-135`；`desktop/main.cjs:58-63`；`desktop/host/server.mjs:81`；`desktop/host/ctx.mjs`、`desktop/host/server.mjs` 无 `registerTool`/MCP client/tool_calls 的全文检索结论。
- B 站命令：`plugins/SurfCore-X/tools/bili.mjs:1-5,77`；`src/mcp-social.js:600-634` 的注册与派发；不属于 DSH 插件工具。
- 第三方包源码/metadata：只读本机 profile `node_modules` 的 `package.json`/`README.md`/`lib/*.js`（具体见上表）；computer 的 `lib/tools.js:365-668`、`lib/exposure.js:1-5`；see_now `src/index.js:1224-1229`；image-gen `lib/index.js:7095-7142,32816-33397`；memewiki `lib/index.js:774,830-831`；billion-context `README.zh-CN.md:87-93`；dsh-windows-mcp `cordis.patch.yml:44-53`、`lib/index.js:9-11,56-64`。
- MC：外部 `E:\项目（DeepSeek Harness）\001\mc-mcp\server.mjs:10-21,242-868`；其 `package.json` 无 license；`extras/mc-mcp` 在当前 SurfCore 仓库不存在；`docs/guides/MODULES.md:370` 说明 DSH profile 拉起。

## 9. 本次未做 / 待下一位验证

- 未启动任何 MCP/SnowLuma/桌面服务，故本文件的工具数量为源码静态计数，不是实际运行时计数；第三方工具的 license 文本只核到部分包 `package.json` 声明，未做法律审查。
- 未验证 `mcp-modules` 在没有 DSH 模块宿主时单独启动的实际工具列表；预期只有静态 `surfcore_modules`，语音状态和所有动态模块工具必须在模块宿主移植后复测（阶段 2）。
- 未验证独立桌面 LLM 工具循环本身（当前尚无该循环）；阶段 0–1 的首要工程就是它，不能由本调研文档冒充已经完成。
- 未读所有 profile UI 插件源码；按依赖清单、qq 白名单和 tools 注册检索，将不在 QQ 白名单的 UI/sidebar/主题类归为不迁移。若未来新增白名单工具，必须重新走本表的来源/许可/宿主能力核对。
