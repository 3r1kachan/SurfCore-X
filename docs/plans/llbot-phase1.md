# LLBot（LuckyLilliaBot）外部 OneBot 11 后端 —— Phase 1

> 状态：已实现并通过离线测试（2026-12-20）。**未**在真实 LLBot / QQ 上验证；**不**打包、不下载、不自动启动 LLBot。
> 相关研究：[`oss-qq-engine-evaluation.md`](../reviews/oss-qq-engine-evaluation.md)、
> [`oss-qq-engine-parity-matrix.md`](../reviews/oss-qq-engine-parity-matrix.md)、
> [`qq-runtime-action-matrix.md`](qq-runtime-action-matrix.md)。

## 1. 范围与边界

Phase 1 把用户**自行安装并自行启动**的 LuckyLilliaBot（下称 LLBot）作为外部 OneBot 11 后端接入：

- 新增 `qq.backend = "llbot"`（兼容别名 `"lucky-lillia"`，归一保存为 `llbot`）。引擎经
  `buildQQBackendOptions()` → `ExternalOneBotBackend` 使用 HTTP 动作 + WS 事件，**不复制协议代码**。
- `qq.backend` 默认值仍是 `legacy-snowluma`；不改变旧后端的默认行为。
- 不打包、不下载、不静默启动 LLBot；`qq.llbot.allowLaunch` 只做字段记录（`discoverLLBot` 强制忽略并给 note），
  Phase 1 没有自动启动逻辑，`launcherPath` 仅保存不执行。
- 不访问真实 QQ / SnowLuma / LLBot 网络；没有新增对真实端口的默认探活。
- 未触碰 `desktop/renderer/**`、`docs/cases/**`、`docs/RELEASE-QUEUE.md`、`package.json` 版本；未 build、未 commit。

## 2. 配置（`config.json` → `qq.llbot`）

`config.example.json` 已加入以下默认项（均不含真实密钥）：

```json
{
  "qq": {
    "backend": "legacy-snowluma",
    "llbot": {
      "installDir": "", "dataDir": "", "httpUrl": "", "wsUrl": "",
      "accessToken": "", "httpToken": "", "wsToken": "",
      "instance": "", "uin": "", "allowLaunch": false, "launcherPath": ""
    }
  }
}
```

| 字段 | 含义 |
|---|---|
| `installDir` | LLBot 安装目录，仅用于 `installed` 标记（不执行、不启动） |
| `dataDir` | LLBot 数据根，下面应有 `instances/<实例>/plugins.json`（也识别 `<dataDir>/data/instances/...`） |
| `httpUrl` | OneBot 11 HTTP 动作地址（例 `http://127.0.0.1:3000`）；显式值优先 |
| `wsUrl` | OneBot 11 正向 WS 事件地址（例 `ws://127.0.0.1:3001`，可带路径） |
| `accessToken` | 共享 token；没有单独 `httpToken` / `wsToken` 时作为两者的回退 |
| `httpToken` / `wsToken` | 分别给 HTTP 动作 / WS 连接的 Bearer 凭据；显式值优先于 `accessToken` |
| `instance` / `uin` | 多实例选择：先按实例目录名，再按 QQ 号；未命中回退自动选择并在 `notes` 提示 |
| `allowLaunch` | Phase 1 恒为 `false`（不会自动启动）；`launcherPath` 仅保存 |

### 2.1 解析优先级

`discoverLLBot(options)`（`src/qq-runtime/llbot.js`）对每个字段按下表取第一个有效值：

1. **显式配置** `qq.llbot.*`（`discoverLLBot({config})` 的入参）；
2. **环境变量**（大小写不敏感）：
   - `LLBOT_INSTALL_DIR`、`LLBOT_DATA_DIR`、`LLBOT_HOME`（数据目录）
   - `LLBOT_HTTP_URL`、`LLBOT_WS_URL`
   - `LLBOT_HTTP_TOKEN`、`LLBOT_WS_TOKEN`、`LLBOT_ACCESS_TOKEN`（分别回退）
   - `LLBOT_INSTANCE`、`LLBOT_UIN`
   - 常见目录还会读 `APPDATA`、`LOCALAPPDATA`、`ProgramFiles`、`ProgramFiles(x86)`、`XDG_CONFIG_HOME`、`XDG_DATA_HOME`
3. **LLBot 插件配置**（自动发现）：
   - Windows 默认数据目录：`%APPDATA%\LuckyLilliaBot`、`%LOCALAPPDATA%\LuckyLilliaBot`；
     安装目录 `%LOCALAPPDATA%\Programs\LuckyLilliaBot`、`%APPDATA%\LuckyLilliaBot`；
   - macOS：`~/Library/Application Support/LuckyLilliaBot`；
   - Linux：`$XDG_CONFIG_HOME/LuckyLilliaBot`、`$XDG_DATA_HOME/LuckyLilliaBot`、`~/.LuckyLilliaBot`。
4. 读不到就是空值 + 可行动 `notes`（不抛错）。`discovered` / `discoveredFrom` 仅描述
   `httpUrl`/`wsUrl`/`httpToken`/`wsToken` 是否来自 `llbot-config` 或 `env`；显式字段单独有 `sources.* = "explicit"`。

### 2.2 从 LLBot 自己的配置发现

数据根下候选实例目录：`<dataDir>/instances/*` 与 `<dataDir>/data/instances/*`（真实布局为后者）。
每个实例读取 `plugins.json`：

```json
{ "version": 1, "entries": [ { "id": "…", "name": "@luckylillia-dev/plugin-onebot11",
  "config": { "connect": [
    { "type": "http", "host": "127.0.0.1", "enable": true, "port": 38124, "token": "<秘密>" },
    { "type": "ws",   "host": "127.0.0.1", "enable": true, "port": 38125, "token": "<秘密>" },
    { "type": "ws-reverse", "url": "ws://…", "enable": true, "token": "<秘密>" }
  ] } } ] }
```

- 找 `name` 以 `plugin-onebot11` 结尾且未 `disabled` 的 entry（也支持 `enabled:false` 判定）。
- 只在 `config.connect` 里取 `enable:true` 的 `http`（必需，动作）与 `ws`（可选，事件）。
  `host` 为 `0.0.0.0` / `::` 时归一成 `127.0.0.1`；`host` 缺省时按 `127.0.0.1`。
  `ws-reverse` / `http-post` 不使用，只写 `notes`（不做反向连接）。
- token 分别取 `http` / `ws` 连接的 `token`（无则回退 `accessToken`）。
- 实例目录 `settings.json` 的 `webui: {enable, host, port}` 生成 `webuiUrl`（`enable:false` 不生成）；
  `account.uin`（或 state 文件 `data/state/instances/<instance>.json`）提供 `uin`，用于 `qq.llbot.uin` 匹配。
- 多实例：按 `qq.llbot.instance` → `qq.llbot.uin`（或对应 env）过滤；都未命中或未指定时取**最近修改**的候选
  （对实例目录、`plugins.json`、`settings.json` 的 mtime 取最大值）。`notes` 写明实例数、选择了哪个、如何指定其它实例。
- `dataDir` 不存在 / 无实例 / `plugins.json` 坏掉：跳过该实例并写 `notes`；绝不抛异常。
- 显式 `httpUrl`/`wsUrl` 非法（协议或格式不对）会被忽略并写入 `invalidHttpUrl` / note，再回退 env/发现。
- 服务启动前后如需细分：`sources` 给出每个字段来源 `explicit`/`env`/`llbot-config`/`none`。

### 2.3 安全与脱敏

- 引擎 / 插件对外只返回 `tokenConfigured: boolean`，`publicLLBotView()` 的字段固定为
  `installDir, dataDir, httpUrl, wsUrl, tokenConfigured, discovered, discoveredFrom, installed, webuiUrl, notes`。
- `redactSecrets(text, secrets)` 把已知 token 值及 `token=…` / `access_token=…` 一类片段替换成 `***`；
  错误、`notes`、runtime.error/login、连接探测的 `version` 值都过这层（`version` 只保留 string/number/boolean）。
- 测试里所有 fixture token 都是假串，并断言响应 / 日志 / 错误文本不含它们。

## 3. 插件 API

文件：`plugins/SurfCore-X/lib/qq-backend-api.js`；在 `plugins/SurfCore-X/lib/index.js` 的 API 前缀路由接入
（`/dsh-surfcore/api/qq-backend`、`/dsh-surfcore/api/qq-backend/`、`/dsh-surfcore/api/qq-backend/test` 及尾斜杠）。
复用现有的 `json`、`readBody`、`sameOrigin`、`readQqConfig`、`saveQqConfig`、`bridgeStatus`。
`POST` 保存走 `saveQqConfig({qq: patch})`（store 内部沿用原有原子写与保留其它配置/密钥的路径；
`normalizeQqConfig` 不认识的 `qq.llbot` 子字段会原样保留）。

### 3.1 `GET /dsh-surfcore/api/qq-backend`

```json
{
  "ok": true,
  "backend": "legacy-snowluma",
  "supportedBackends": [
    { "id": "llbot", "label": "…", "available": true, "note": "…" },
    { "id": "legacy-snowluma", "label": "…", "available": true, "note": "…" },
    { "id": "external-onebot", "label": "…", "available": true, "note": "…" }
  ],
  "llbot": {
    "installDir": "", "dataDir": "", "httpUrl": "", "wsUrl": "",
    "tokenConfigured": false, "discovered": false, "discoveredFrom": "none",
    "installed": false, "webuiUrl": "", "notes": ["…"]
  },
  "runtime": {
    "running": false, "backendEffective": null, "connected": false,
    "login": null, "error": null
  }
}
```

- `runtime` 是尽力读取：调用 `bridgeStatus()`（或读取 `overviewFile`）包在超时（默认 1500ms，可注入）内；
  读不到/抛错/超时 → `running:false`、`connected:false`、`login:null`、`backendEffective:null`，`error` 给脱敏后的简短说明，
  **不**让 GET 失败或拖慢；`login` 只保留 `userId`/`nickname`。
- 所有 token 不回显。

### 3.2 `POST /dsh-surfcore/api/qq-backend`

请求体 JSON：`{ backend?, llbot?: { installDir?, dataDir?, httpUrl?, wsUrl?, accessToken?, wsToken?, httpToken?, instance?, uin?, allowLaunch?, launcherPath? } }`

- 只更新提供的字段；token 的语义：
  - **非空字符串** → 替换；
  - **`null`** → 清空（保存成 `""`）；
  - **未提供 / `""` / 纯 `*` 掩码** → 保留已保存值（不产生该键的补丁）；
- 只允许 `llbot` / `legacy-snowluma` / `external-onebot`（别名 `lucky-lillia` 归一为 `llbot`）；其它值保存前拒绝。
- 校验：未知顶层字段/未知 llbot 字段、类型不对、`httpUrl`/`wsUrl` 不是 http(s)/ws(s) → 400；JSON 坏 → 400。
- 保存后重新读取并返回**与 GET 同形**的数据；`saveQqConfig` 抛错→ 500 `QQ_BACKEND_SAVE_FAILED`（error 已脱敏）；
  保存成功但重读失败 → 500 `QQ_BACKEND_READ_FAILED`（error 说明“配置已保存”，hint 指明下一步）。
- **不**启动/停止/重启桥接，**不**启动 LLBot。
- 越权：跨源 Origin（非本机 host）→ 403；非回环 Host → 403；未知路径 → 404；方法不对 → 405 + `Allow` 头
  （根路径 `GET, POST`；`/test` 为 `POST`）。这些也用 `{ok:false,code:'QQ_BACKEND_BAD_REQUEST',error,hint}`。

### 3.3 `POST /dsh-surfcore/api/qq-backend/test`

请求体：`{ llbot?: { ...同上可编辑字段... } }`。草稿合并到**已保存配置**上做解析（字段级覆盖），
**绝不调用 `saveQqConfig`**、不修改已保存配置。

- 对解析后的 `httpUrl` 依次只读调用 `get_login_info`、`get_status`、`get_version_info`（OneBot HTTP POST，JSON），
  `Authorization: Bearer <httpToken || accessToken>`，整段约 5s 超时（`LLBOT_TEST_TIMEOUT_MS`，可注入）。
  不发送任何写动作。WS 可选、本阶段不强制，测试连接不发 WS 请求。
- 成功（HTTP 200）：
  ```json
  { "ok": true, "connected": true,
    "login": { "userId": "10001", "nickname": "…" },
    "status": { "online": true, "good": true },
    "version": { "app_name": "…", "app_version": "…", "protocol_version": "…" } }
  ```
  `version` 仅保留标量并脱敏。
- 失败：`{ok:false, code, error, hint}`，`error` 说清失败在哪个动作/URL（已脱敏），`hint` 给可行动下一步。

| HTTP | code | 触发 |
|---|---|---|
| 400 | `QQ_BACKEND_BAD_REQUEST` | JSON 坏、字段类型错、未知字段、非法 URL；或方法不对（405） |
| 400 | `LLBOT_HTTP_URL_MISSING` | 解析后没有合法 `httpUrl`（含只配了 wsUrl） |
| 401 | `LLBOT_AUTH_REQUIRED` | 上游 OneBot HTTP 返回 401/403（token 错/缺） |
| 404 | `LLBOT_CONFIG_NOT_FOUND` | 没找到 LLBot 配置且没显式 httpUrl（hint 引导安装/填配置） |
| 500 | `QQ_BACKEND_READ_FAILED` | 读配置失败 |
| 500 | `QQ_BACKEND_SAVE_FAILED` | 保存失败（仅保存接口） |
| 502 | `LLBOT_CONNECT_FAILED` | 连不上 httpUrl（拒绝连接/DNS 等） |
| 502 | `LLBOT_BAD_RESPONSE` | 非 OneBot JSON/HTML、缺 `user_id`、`get_status` 缺 `online`/`good` 等 |
| 504 | `LLBOT_TIMEOUT` | 上游超过探测超时 |

> 外层错误码集合：`QQ_BACKEND_UNKNOWN`、`QQ_BACKEND_BAD_REQUEST`、`QQ_BACKEND_SAVE_FAILED`、`QQ_BACKEND_READ_FAILED`（`QQ_BACKEND_CODES`）。

## 4. 引擎与能力声明

`src/qq-runtime/llbot.js` 导出：`LLBOT_SUPPORTED_ACTIONS`（37 项）、`LLBOT_DISABLED_ACTIONS`（8 项）、
`LLBOT_ERROR_CODES`、`LLBOT_CONFIG_FIELDS`、`LLBOT_TOKEN_FIELDS`、`LLBOT_BACKEND_ID`/`LLBOT_BACKEND_ALIASES`、
`LLBOT_TEST_TIMEOUT_MS`、`discoverLLBot`、`publicLLBotView`、`redactSecrets`、`testLLBotConnection`。

`src/qq-runtime/engine.js` 的 `buildQQBackendOptions()` 对 `llbot` 返回
`{httpUrl, wsUrl, httpToken, wsToken, uin?, supportedActions:[...LLBOT_SUPPORTED_ACTIONS], disabledActions:[...LLBOT_DISABLED_ACTIONS], allowLaunch:false, skipDiscovery:true, discoveryNotes, timeoutMs}`，
**不再**恢复 `assumeCore` / `assumeCommon` / `extraActions` / `passthroughUnknown` 默认。
`createQQEngine({cfg})` 走同一套 options → `ExternalOneBotBackend`（HTTP 动作 + WS 事件）。

### 4.1 声明依据（parity matrix §2）

只声明矩阵有 **LLBot 官方 OneBot 接口目录（L）** 同用途证据、且本后端直接使用同名动作的项：

- **Core 23**（不含 `send_msg`）：`get_login_info`、`get_status`、`get_version_info`、`get_friend_list`、`get_group_list`、
  `get_group_info`、`get_group_member_info`、`get_group_member_list`、`get_stranger_info`、`get_msg`、`get_forward_msg`、
  `get_image`、`send_private_msg`、`send_group_msg`、`send_like`、`set_group_ban`、`set_group_kick`、`set_group_card`、
  `set_group_leave`、`set_group_whole_ban`、`set_group_admin`、`set_friend_add_request`、`set_group_add_request`。
- **Common 12**：`get_group_msg_history`、`get_friend_msg_history`、`get_group_system_msg`、`delete_friend`、
  `upload_group_file`、`upload_private_file`、`set_qq_profile`、`send_poke`、`group_poke`、`friend_poke`、
  `get_profile_like`、`get_record`。
- **未登记但已暴露 2**：`delete_msg`、`set_friend_remark`。

不声明（保持 `unknown` 或显式 `LLBOT_DISABLED_ACTIONS`）：

- `send_msg`：LLBot 目录只证明两条发送接口，`send_msg` 直通名/临时会话未证（矩阵标“自写”），不声明；
- `fetch_ptt_text`、`fetch_face_entity`、`fetch_custom_face_detail`、`get_mini_app_ark`、`can_send_image`、`can_send_record`：精确动作名/返回未证或语义不同，保持 unknown；
- 显式 disabled：`add_custom_face`、`modify_custom_face`（LLBot 未证实云端表情写入），以及
  `get_qzone_msg_list`、`get_qzone_msg_detail`、`send_qzone_msg`、`delete_qzone_msg`、`like_qzone`、`comment_qzone`（QZone 无官方目录证据）。
  disabled 动作即使调用方传 `allowUnknown` 也会被门控拒绝，不发任何 HTTP/WS 请求。

### 4.2 伴随修复（保持失败可见且可行动）

- `src/runtime/main.js`：新增 `classifySendFailure(error)` / `applySendFailureLedger()`，把
  `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`（以及 `capabilityStatus`）归为 `capability`：只写 `health.lastCapabilityError*`，
  **不**累计 `sendFailureStreak`、**不**触发唤醒暂停、不算通道故障；未知动作/能力拒绝的提示带 code/hint/action。
- `src/qq-runtime/engine-bot.js`：`timeoutOpts()` 透传 `timeoutMs`、`allowUnknown`、`probe`、`__probe`、`signal`，
  不再在适配层吞掉这些调用参数。

## 5. 改动文件（本任务）

| 文件 | 说明 |
|---|---|
| `src/qq-runtime/llbot.js`（新） | 能力常量、发现、脱敏、只读探测 `discoverLLBot` / `testLLBotConnection` / `publicLLBotView` |
| `src/qq-runtime/engine.js` | `llbot` 后端解析与 options；复用 `ExternalOneBotBackend` |
| `src/qq-runtime/engine-bot.js` | 透传调用 options |
| `src/runtime/main.js` | 失败账本：能力拒绝不算通道故障 |
| `plugins/SurfCore-X/lib/qq-backend-api.js`（新） | 插件 API 服务 |
| `plugins/SurfCore-X/lib/index.js` | 路由接入 `qq-backend` / `qq-backend/test` |
| `config.example.json` | `qq.llbot` 默认项（后端默认仍 `legacy-snowluma`） |
| `scripts/test-llbot-backend.mjs`（新） | Phase 1 离线测试（见 §6） |
| `scripts/test-audit.mjs` | 将 `test-llbot-backend.mjs` 加入显式 tests 数组 |
| `docs/plans/llbot-phase1.md` | 本文件 |

（依赖但由其他任务并行的夹具：`scripts/fixtures/onebot-server.mjs`，本任务只使用未修改。）

## 6. 测试与验证

离线测试不访问真实 LLBot/SnowLuma/QQ，不用真实端口；`127.0.0.1:0` 假 OneBot HTTP/WS + 临时假 LLBot 数据目录。

命令（`_dev/surfcore` 下）：

```bash
node scripts/test-llbot-backend.mjs
node scripts/test-qq-capabilities.mjs
node scripts/test-qq-runtime.mjs
node scripts/test-qq-engine.mjs
node scripts/test-qq-engine-bot.mjs
node scripts/test-audit.mjs
```

结果（2026-12-20）：

- `test-llbot-backend.mjs`：**53 通过 / 0 失败**。覆盖：
  1. 发现：显式 > 环境变量 > `plugins.json`；`dataDir`/`dataDir` 不存在、坏 JSON、坏实例被跳过并给 notes；
     `instance`/`uin` 选择与回退；多实例按 mtime；`ws-reverse`/未启用 HTTP 忽略；token 脱敏与视图固定字段。
  2. API：GET 形状/`runtime`；POST 部分更新保留其它字段与其它密钥；token 替换/清空/保留；后端白名单与别名；
     bad request 矩阵；405+Allow；404；跨源/非回环 Host 403；保存失败/读取失败/保存后重读失败错误码与脱敏；`bridgeStatus` 抛错/超时/含 token 时的退化。
  3. `/test`：成功三步只读请求（顺序/方法/Bearer/params）；401→`LLBOT_AUTH_REQUIRED`；超时→`LLBOT_TIMEOUT`；
     非 OneBot HTML→`LLBOT_BAD_RESPONSE`；缺字段→`LLBOT_BAD_RESPONSE`；连接被拒→`LLBOT_CONNECT_FAILED`；
     无配置→`LLBOT_CONFIG_NOT_FOUND`；只有 wsUrl→`LLBOT_HTTP_URL_MISSING`；草稿校验；不落盘、已保存配置不变。
  4. 引擎（`llbot`）：`buildQQBackendOptions` 无 assume/extra 字段；`start()` 探针 + WS 连接 + 收到 `meta_event`；
     `send_group_msg` 过门控并真正到达夹具（Bearer 正确）；QZone 4 个动作被拒且零网络请求；未声明 `send_msg` 被拒；
     engine-bot `request()` 返回结构化失败信封（code/hint）；`stop()` 状态归位、日志无 token；options 透传。
  5. `main.js`：动态 import 后 `classifySendFailure` / `applySendFailureLedger` 的三分类；能力拒绝不累计/不暂停；通道故障 3 次暂停。
- `test-qq-capabilities.mjs`：191 通过 / 0 失败（保持“去 assume”契约）。
- `test-qq-runtime.mjs`：290 通过 / 0 失败。
- `test-qq-engine.mjs`：70 通过 / 0 失败。
- `test-qq-engine-bot.mjs`：5 通过 / 0 失败。
- `test-audit.mjs`：**97/97 scripts passed**。

## 7. 残余风险（未验证项）

1. **未对真实 LLBot 做 HTTP/WS 端到端验证**：发现规则基于现有沙箱 `plugins.json` / `settings.json` 形状与
   `default_config.json` 示例；不同 LLBot 版本的 `plugins.json` 字段名（如 entry 的 disabled 表达、`connect` 结构）
   可能不同，此时安全回退到 `notes` + 手动 `httpUrl`，需要实测校准。
2. **`get_status.good` 语义**：与 parity matrix 一致——仅把上游 `online`/`good` 布尔原样报告；LLBot 的 `good`
   与 SnowLuma 的“健康”含义是否等价未在真实实例上证实。
3. **动作同用途 ≠ 返回字段等价**：`get_image` 返回的文件/URL 形状、`get_forward_msg` 嵌套/媒体、`send_like`、
   `set_group_ban duration:0`、`upload_*` 的路径约束等未逐项实测；调用方需要容忍差异或在后续 Phase 校准映射。
4. **`send_msg` / `fetch_ptt_text` / `fetch_face_entity` / `fetch_custom_face_detail` / `get_mini_app_ark` 未声明**：
   依赖这些动作的调用当前会得到明确的能力拒绝（不是静默失败）；后续可做动作映射后再开放。
5. **WS 事件**：只验证了连接、Bearer 头由外部后端使用、可收到 `meta_event`；事件语义映射（message/post_type 等）沿用
   `ExternalOneBotBackend` 既有实现，未做针对 LLBot 的字段差异适配与真实消息测试。
6. **运行时配置热切换**：保存 `qq.backend` 只写配置、不重启桥接；需用户按现有重启流程生效（Phase 1 不自动切换）。
7. `runtime` 视图依赖 `bridgeStatus()`；若桥接状态源与 `overviewFile` 不一致，读取失败会表现为 `runtime.error` 提示而
   不是 500，需按 UI 文案处理。

## 8. 回滚

删除新增文件（`src/qq-runtime/llbot.js`、`plugins/SurfCore-X/lib/qq-backend-api.js`、`scripts/test-llbot-backend.mjs`、
本文件）并还原上述改动文件到基线即可；`config.example.json` 的 `qq.llbot` 默认块可保留（旧后端不读取）。
用户配置中的 `qq.llbot` 不会被自动删除；把 `qq.backend` 改回 `legacy-snowluma` 即回到旧后端。

## 9. P1 复核修复：能力拒绝对用户/API 可见（2026-12-20 追加）

复核报告 `docs/reviews/phase1-llbot-call-audit-recheck.md` 指出：能力门控在引擎层拒绝正确，但
`sendMessagesV2()` 重新包装错误时只剩 `message`，控制台 `/api/send/*` 的 catch 也只回 `{ok:false,error}`，
导致 UI / 调用方看不到 `code/hint`。修复（仅此一条 P1，不动 renderer）：

1. `src/runtime/main.js`：新增 `buildSendFailureError(failed, sent)`（导出），`sendMessagesV2()` 改用它——
   新 `Error("QQ 发送失败 N/M 条：…")` 同时拷贝原错误的 `code/hint/nextStep/reason/action/statusCode/retcode/
   capabilityStatus` 等自有字段与 `extra`（`capabilitySource` 等提升到顶层），并挂 `cause`/`sent`；
   不改变 `classifySendFailure` 的 `ignore/capability/channel` 分类。
2. `src/bridge/console.js`：新增 `consoleSendFailure(error, fallback)` / `wrapQqError(error, prefix)` /
   `qqCapabilitySummary(engine)`（均导出，便于纯函数测试）。
   - `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`（或带 `capabilityStatus`）→ **HTTP 409**，body 固定
     `{ok:false, code:'QQ_RUNTIME_UNSUPPORTED_CAPABILITY', error, hint, action?, capabilityStatus?}`；
   - 其他错误按其 `statusCode`（4xx/5xx）或 fallback（500 + fallback code/hint）响应，仍带 `{ok:false,code,error,hint}`。
   - 覆盖 `/api/send/test-send`、`/api/send/burst`、`/api/send/message`、`/api/poke`、`/api/send/voice`、
     `/api/send/sticker`、`/api/forward-media`、`/api/socialV2/forward-media`、`/api/send/*`、memory-card
     通知与全局错误处理等发送类 catch；`makeConsoleQqRpc()` 的 failed 信封与 `buildQqOverview()` 的
     `get_group_list` 异常也保留底层 `code/hint`。
   - `/api/status` 与 `/api/dashboard/qq` 返回 `capability` 摘要（`backend/summary/updatedAt/gatedActions`），
     QQ 总览失败时 body 带 `code/category/hint`。
3. `src/bridge/telemetry.js`：`snowlumaHealthSnapshot()` 只读透出 `lastCapabilityError`、`lastCapabilityErrorCode`、
   `lastCapabilityErrorHint`、`lastCapabilityErrorAction`、`lastCapabilityFailAt`（来源 `health.lastCapability*`），
   不写 health、不改变原有健康字段。
4. `plugins/SurfCore-X/lib/bridge.js` 的 `mapStatusPayload` 增加 `capability`；`plugins/SurfCore-X/lib/qq-backend-api.js`
   的 `runtime` 增加同名 `lastCapability*` 字段与 `capability` 摘要（`/api/status` 不可读出时为 null）。
5. `src/qq-runtime/core.js`：`_capabilityGateFailure()` 的 hint 改为用户可行动的话（“改用当前后端已声明的动作，
   或更换声明支持该动作的后端；可用 runtime.capabilitiesReport() 查看当前能力清单”），不再教用户传 `allowUnknown`。
6. 测试：`scripts/test-llbot-backend.mjs` 新增 §6（纯函数：包装保留字段、telemetry 快照、`consoleSendFailure`、
   `makeConsoleQqRpc`/`buildQqOverview` 传播、`qqCapabilitySummary`）与 §7（本地 harness + 桩 fetch 端到端：
   `/api/send/private` 返回 409 + `QQ_RUNTIME_UNSUPPORTED_CAPABILITY` + `action/capabilityStatus`，后端只收到只读探针、
   零写动作；随后 `/api/status` 出现 `capability` 摘要与 `snowluma.lastCapability*`）；`scripts/test-qq-capabilities.mjs`
   的 hint 断言改为不泄露 `allowUnknown` 且给出可行动下一步。

结果（2026-12-20，`_dev/surfcore` 下）：`test-llbot-backend.mjs` **60 通过 / 0 失败**；`test-qq-capabilities.mjs`
**193 通过 / 0 失败**；`test-qq-engine-bot.mjs` **5/0**；`test-qq-engine.mjs` **70/0**；`test-qq-runtime.mjs`
**290/0**；`test-audit.mjs` **98/98 scripts passed**。
