# 模块系统（MODULES）

> 一句话：**核心永远在，其余都可以卸掉。**
> 核心 = QQ 收发、身份校验、会话、配置读写（`lib/index.js`）。
> 语音、B站、记忆、Minecraft……都在 `modules/` 下，可以整块开关、单独配置、单独管工具白名单。

---

## 0. 为什么把模块化当第一优先级

| 你想要的 | 模块化给的答案 |
| --- | --- |
| 不想用的功能彻底停掉 | 卡片一键停用：`/api/<功能>*` 立刻 `409 module.disabled`，对应 MCP 工具立刻被工具守卫拒绝 |
| 想调行为又不碰代码 | 每个模块自己的 `config`（声明式 schema + 校验 + 设置页表单），改完即生效 |
| 想加自己的功能 | 建目录写 `setup(ctx)`，设置页「从目录安装」，不重启 DSH |
| 想换实现 | 卸旧的装新的，核心不知道也不关心 |
| 怕改坏 | 模块崩了只停自己：路由 20s 超时、连续失败 5 次自动停用，核心继续收发 QQ |

**模块与核心的契约只有三样**：

1. `manifest.json` —— 声明：我是谁、要什么权限、依赖谁、带哪些工具、配置长什么样；
2. `ctx` —— 按权限裁剪过的能力（路由 / 工具 / 配置 / 事件 / 定时 / 文件 / 日志）；
3. **事件** —— 模块之间唯一的横向通道（`ctx.emit` / `ctx.on`），不互相 import。

除此之外两边互不认识：核心不知道模块里有什么，模块也拿不到核心的私有状态。

---

## 1. 四层结构（先看清自己在哪一层）

| 层 | 位置 | 谁写 | 能改什么 | 需要重启插件 |
| --- | --- | --- | --- | --- |
| 核心 | `lib/index.js` + `src/` | 维护者 | QQ 协议、身份、会话、配置、路由闸门 | 要 |
| **模块** | `plugins/surfcore/modules/{builtin,user}/<id>/` | **你** | 功能：路由、事件、配置、工具白名单、定时任务 | 不要（设置页点「重载」） |
| 扩展 | `~/.dsh/surfcore/extensions/<id>/` | 你 | 老的轻量扩展接口（只有 config/platforms/route） | 不要 |
| 平台 | `plugins/surfcore/lib/platforms.js` | 维护者 | qq / bili / tieba 适配 | 要 |

新功能**优先写模块**：模块有配置 schema、依赖、权限、工具白名单、面板分组，扩展层没有。扩展层保留是为了不弄坏已有的东西。

---

## 2. 最小可用模块（30 秒看懂）

```
~/.dsh/surfcore/modules.user/hello/
├── manifest.json
└── index.js
```

`manifest.json`：

```json
{
  "id": "hello",
  "name": "打招呼",
  "version": "1.0.0",
  "apiVersion": 1,
  "kind": "plugin",
  "description": "演示：一条路由 + 一个配置项 + 一个事件钩子。",
  "defaultEnabled": true,
  "permissions": ["state"],
  "deps": [],
  "config": {
    "who": { "type": "string", "label": "对谁打招呼", "default": "世界" }
  },
  "panel": {
    "title": "打招呼",
    "icon": "smile",
    "order": 90,
    "sections": [{ "title": "基本", "fields": ["who"] }]
  }
}
```

`index.js`：

```js
import { json, wrap } from '../../../../../../plugins/surfcore/lib/modules/http.js';

export async function setup(ctx) {
  ctx.route('GET', '/greet', wrap(async (req, res) => {
    json(res, 200, { ok: true, message: `你好，${ctx.config.get().who}` });
  }));
  ctx.on('qq.message', (payload) => ctx.log('收到一条消息：%s', payload?.id ?? '?'));
}

export async function start(ctx) {
  ctx.log('hello 已启动');
}
```

> `http.js` 的 import 路径在用户模块里就是绝对路径或相对到插件根。更省事的写法：自己 `res.end(JSON.stringify(...))`，一条依赖都不用。
> 模块的 `import` 只在 **插件进程**里解析，所以能用 `node:fs` 之类内置模块；**不要** import `src/bridge.js`（那是另一个进程）。

生效：设置页 → 模块 → 刷新，就能看到 `hello`，点「启用」，然后访问
`/dsh-surfcore/api/modules/hello/greet`。

---

## 3. manifest.json 字段

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | ✓ | `^[a-z][a-z0-9_-]{0,31}$`，与目录名一致（不一致时以 manifest 为准，但会告警） |
| `name` | ✓ | 显示名（设置页卡片标题） |
| `version` | | 模块自己的版本号，纯展示 |
| `apiVersion` | | 目前只有 `1`；不匹配时拒绝启用（避免内核改了还硬跑） |
| `kind` | | `plugin`（默认，插件进程里跑）\| `bridge`（桥接进程里的能力，插件只登记不 import） |
| `description` | | 一句话说明，显示在卡片上 |
| `author` / `homepage` | | 可选 |
| `defaultEnabled` | | 没有显式开关时的默认值。**默认 false**——代码执行权不默认给 |
| `permissions` | | `qq` `bili` `llm` `fs` `shell` `net` `state` 的子集；未申请的能力调用会抛 `module.permission` |
| `deps` | | 必须一起启用的模块 id；缺了/没启用就拒绝启用 |
| `optionalDeps` | | 有就用、没有也能跑 |
| `provides` / `requires` | | 能力名（如 `bili.tools`）；`requires` 找不到提供者就拒绝启用 |
| `conflicts` | | 与这些模块互斥 |
| `tools` | | `[{ name, description, ownerOnly?, exact? }]`；`name` 用工具全名或前缀（如 `mcp__social__bili_cli`，或前缀 `mcp__social__`） |
| `panel` | | `{ title, icon?, order?, sections: [{ title, note?, fields: [name] \| "*" }] }` |
| `config` | | 配置 schema，见第 5 节 |
| `requiresRestart` | | 切换后提示需要重启 DSH |
| `installHint` | | 一句话安装提示，显示在卡片上（比如"MCP server 要另外注册"） |

**工具白名单是真白名单**：模块停用时，它声明的工具名会写进
`~/.dsh/surfcore/modules/tools.json` 的 `denied`，`qq-tool-restrict.mjs` 每 30 秒读一次，
QQ 侧调用直接拒绝。前缀已经在允许集合里（`mcp__snowluma__` 等）也挡得住——
因为它是**黑名单**，不是"从白名单里删"。

### 边界：模块不能凭空注册一个 MCP server

`tools` 里的工具名只决定**拦不拦**，不负责**造出来**。工具本体来自 DSH 启动时注册的
MCP server（`@deepseek-ai/dsh-mcp-client` 的 `mcp-snowluma` / `mcp-social` / `mcp-modules` …），
插件侧没有增删 server 的公开 API，所以：

- 装一个模块 ≠ 多出一个工具；工具得先在 DSH 那边注册好（每张卡片的 `installHint` 会写清楚要注册什么）。
- 反过来，**停**一个模块是即时生效的：工具还在，但调用会被 `denied` 拒掉。
- 想彻底"随模块启停进程"，得等 DSH 开放运行时注册接口；在那之前老老实实写配置 + 重启。


---

## 4. ctx（模块能用的全部东西）

```js
ctx.id                 // 模块 id
ctx.manifest           // 原始 manifest
ctx.apiVersion         // 内核 API 版本
ctx.pluginVersion      // surfcore 版本
ctx.dataDir            // ~/.dsh/surfcore/modules/data/<id>/（放你自己的文件）
ctx.stateDir           // ~/.dsh/surfcore
ctx.paths              // { stateDir, pluginRoot, dataDir }

ctx.log(fmt, ...args)  // 写进 state/modules/logs/<id>.log，尾部 200 行进内存，设置页能看到

ctx.config.get()               // 合并后的配置（manifest 默认 + state.json + config.json 覆盖）
ctx.config.set(patch)          // 保存（走 schema 校验；secret 收到 ******** 表示保持原值）
ctx.config.schema()            // 表单描述

ctx.route(method, path, handler)   // 自动挂在 /dsh-surfcore/api/modules/<id><path>
ctx.on(event, handler, { priority })  // priority 小的先跑；返回 { stop: true } 中断后续
ctx.emit(event, payload)       // 发事件（别的模块/核心可订阅）
ctx.every(ms, fn)              // 定时任务，停用模块时自动清理
ctx.registerTool(tool)         // 目前只登记（留给"模块自带 scoped 工具"的未来版本）

ctx.core.qq.{config, call, status, start, stop}   // 需要 permissions: qq
ctx.core.bili.{status}                            // 需要 permissions: bili
ctx.core.fs.{readText, writeText, list}           // 需要 permissions: fs
ctx.core.shell.run(file, args, opts)              // 需要 permissions: shell，返回 { ok, code, stdout, stderr }
ctx.core.net.fetchText(url)                       // 需要 permissions: net
ctx.core.llm                                      // 核心**不提供**（花钱的事自己接）
```

生命周期：

```js
export async function setup(ctx) {}          // 注册路由/事件，重载时先跑这个
export async function start(ctx) {}          // 启动后动作（定时器、探活）
export async function stop() {}              // 可选；不写也行，ModuleHost 会清理 ctx.every 与 ctx.route
export async function onConfigChange(ctx, next) {}   // 配置保存后触发，可用来热更新
```

---

## 5. 配置 schema

`config` 是字段名 → 字段定义的映射。设置页的表单**完全由它生成**，加模块不用改前端。

```json
"config": {
  "mode":   { "type": "enum", "label": "模式", "options": [{"value":"a","label":"甲"},{"value":"b","label":"乙"}], "default": "a" },
  "count":  { "type": "integer", "label": "条数", "default": 3, "min": 1, "max": 50, "unit": "条" },
  "ratio":  { "type": "number",  "label": "比例", "default": 0.5, "min": 0, "max": 1 },
  "on":     { "type": "boolean", "label": "开关", "default": true },
  "token":  { "type": "secret",  "label": "令牌", "default": "" },
  "port":   { "type": "port",    "label": "端口", "default": 8080 },
  "wait":   { "type": "duration","label": "等待", "default": 60000 },
  "note":   { "type": "text",    "label": "备注", "multiline": true, "default": "" },
  "tags":   { "type": "list",    "label": "标签", "default": [] },
  "extra":  { "type": "json",    "label": "额外参数", "default": {} },
  "where":  { "type": "path",    "label": "目录", "default": "" }
}
```

通用属性：`label` `hint` `unit` `placeholder` `advanced` `required` `secret` `min` `max` `maxLen` `options` `default`

规则：
- `secret` 字段读到的是 `********`，保存时原样传回表示**不改**；传新值才覆盖。
- `enum` 必须有 `options`，否则该字段被忽略并告警。
- 保存走全量校验：任何一项不合法 → 整次保存失败，返回 `code / error / hint`，设置页红字显示。

---

## 6. 事件（模块之间只通过事件说话）

命名约定 `域.动作`：

| 事件 | 谁发 | 能干什么 |
| --- | --- | --- |
| `qq.message` | 桥接（未来） | 收到消息后的旁路处理 |
| `qq.ready` / `qq.offline` | 桥接 | 上线/掉线钩子 |
| `module.<id>.config` | 内核 | 某模块配置变了；`module.*` 是内置事件 |
| `voice.health` | voice 模块 | 语音引擎健康 |
| `bili.daily-share` | bili 模块 | 每日分享前后 |

订阅时拿不到想要的东西就 `ctx.log` 打出来，别猜。

---

## 7. 三种装法

| 场景 | 放哪 | 升级插件时 |
| --- | --- | --- |
| 自己用、不想进仓库 | `~/.dsh/surfcore/modules.user/<id>/` | **保留**（不在插件目录里） |
| 想跟插件一起发 | `plugins/surfcore/modules/builtin/<id>/` | 会被覆盖，改前先记下来 |
| 给朋友/临时试 | 目录放哪都行，用环境变量指过去：`SURFCORE_MODULES_DIR=D:\my\mods;D:\more` | 保留 |

环境变量开关（临时停某个模块，不用改配置）：

```powershell
$env:SURFCORE_MODULE_VOICE_DISABLED = "1"   # 变量名 = SURFCORE_MODULE_<大写ID>_DISABLED
```

启用优先级：**环境变量禁用 > `config.json` 的 `modules.enabled[id]` > `state.json` > `manifest.defaultEnabled`**。

### 7.1 在界面里装 / 卸（2026-12-06 起，不用重启）

设置页 → 模块 → 顶部一行：

| 你想干的事 | 怎么做 | 背后接口 |
| --- | --- | --- |
| 装一个别人给的模块 | 输入那个目录（里面有 `manifest.json`）→ 点「从目录安装」 | `POST /api/modules/_install-dir`，body `{"path":"D:\\下载\\my-module","overwrite":false}` |
| 看看有没有新放进去的 | 点「重新扫描」 | `GET /api/modules/_rescan` |
| 删掉自己装的模块 | 卡片上的「卸载」 | `POST /api/modules/_uninstall`，body `{"id":"my-module","deleteFiles":true}` |
| 打开目录手动放 | 底部「打开用户模块目录」 | `POST /api/modules/_open-dir`，body `{"which":"user"}` |

装进来的是**副本**：源目录之后删掉也不影响；`overwrite:false` 时同名会明确拒绝（`module.exists`），不会悄悄覆盖你的配置。
内置模块不给卸载（只有停用），要删请直接删仓库里的目录。

> 注意：安装成功只是「文件到位 + 被扫描到」，模块是否启动仍看启用状态；装完点一下开关即可，**不用重启 DSH**。

---

## 8. 调试

| 想看什么 | 怎么做 |
| --- | --- |
| 有哪些模块 | 设置页 → 模块；或 `GET /dsh-surfcore/api/modules` |
| 为什么启用不了 | 卡片上「启用了也没用：…」；对应 `blockers` |
| 它到底注册了什么路由 | `GET /api/modules/<id>/status` → `routes` |
| 它刚才干了什么 | 卡片展开后的日志尾部；或 `~/.dsh/surfcore/modules/logs/<id>.log` |
| 改了代码不生效 | 点「重载」（`POST /api/modules/<id>/reload`），会重新 `import` 并重跑 setup/start |
| 工具为什么被拒 | `GET /api/modules/tools` 看 `denied`；QQ 侧报错会带「所属模块已停用」 |
| 模块突然自己停了 | 卡片上的「上次自动停用」；`GET /api/modules` 里看 `autoDisabled` / `failures` / `crashLimit` |
| 装了模块看不到 | 点「重新扫描」；还看不到就看是不是 `manifest.json` 缺字段（`GET /api/modules/_rescan` 会返回错误码） |
| 新工具模型看不到 | 重启桥接进程，或等客户端刷新工具列表（`tools.json` 变更会发 `list_changed`） |

落盘位置：

```
~/.dsh/surfcore/modules/
├── state.json        # 每个模块的 enabled + config
├── tools.json        # 工具白名单快照（prefixes / exact / ownerOnly / denied）
├── logs/<id>.log     # 每个模块的日志（512 KB 滚动）
└── data/<id>/        # 模块自己的文件（ctx.dataDir）
```

---

## 8.5 模块自有界面与「模块配置」页

模块可以有自己的设置界面（像语音、B站、观看历史、记忆、Minecraft 那样），但它**不再出现在设置页顶部标签行**：

| 位置 | 放什么 |
| --- | --- |
| 顶部标签行 | 只放核心项（内核自身的标签） |
| 设置 → 模块配置 | 页内选择器：`全部模块` / 每个模块名（配置表单）/ 模块自带界面 |

落地方式：模块的界面组件由 shell 以 `subs` 懒渲染函数传进 `ModulesTab`（见 `lib/client/parts/90-shell.js` 的 `tab === "modules"` 分支），标签文案用「模块名（运行页）」。`scripts/test-client-parts.mjs` 里的 `HIDDEN_TABS` 是白名单：这些 `tab === "x"` 分支允许没有顶部条目，但必须能从模块配置页进入。

**为什么**：顶部标签是与内核耦合的固定位置，每加一个模块就多一个标签，模块一多就挤爆；把入口收进模块配置页，模块数量变化不再影响顶部。

## 9. 硬规则（违反会出事故）

1. **不要在模块里改 `lib/index.js` 或 `src/`** —— 那是核心，改了就跟上游分叉。
2. **不要 `import` 桥接进程的代码**（`src/bridge.js`、`src/mcp-*.js`）：模块在插件进程里跑，跨进程只能走 `ctx.core.qq.call` 或事件。
3. **花钱的动作要显式**：`ctx.core.llm` 故意不给；要接模型自己带 key、自己在面板里写清楚。
4. **失败必须可见**：抛错时带 `{ code, error, hint }`，别 `console.log` 一下就吞掉。
5. **不要默认启用**（`defaultEnabled: false` 是安全默认）：需要执行权的模块尤其别默认开。
6. **一个模块一件事**：`bili` 和 `memory` 分开是有意的——它们可以分别关掉、分别给人。

---

## 10. 迁移对照（老代码 → 模块）

| 老位置 | 现在 |
| --- | --- |
| `plugins/surfcore/extensions/<id>/`（旧扩展格式） | **仅兼容保留**（加载器还在）；示例已迁到 `modules/examples/`，新东西别再写这个格式 |
| `plugins/surfcore/extensions/bili-live` / `sts2` | 已迁成 `modules/examples/bili-live` / `modules/examples/sts2`（模块格式） |
| `lib/index.js` 里的 `handleVoice` + `handleVoiceSettings` + `handleVoicePreview` | 已物理搬到 `modules/builtin/voice/feature.js`，由模块 `ctx.routeTop('ANY','/voice',…)` 接回原路径 |
| `handleBili`（含 QR 登录、会话权限、自动化、鱼群、观看历史分支） | 已搬到 `modules/builtin/bili/feature.js` |
| `handlePet`（桌宠/Electron） | 已删除（2.2.1 起不再随包分发） |
| `handleMemory` | 已搬到 `modules/builtin/memory/feature.js` |
| `handleMc` + `mcAgentPath` / `pidAlive` / `fetchGameState` | 已搬到 `modules/builtin/minecraft/feature.js`（MCP server 的注册仍在 DSH profile，见 §12） |

判断标准：**内核 `lib/index.js` 只留"路由分发 + 跨模块共享能力"**；一个功能在停用后仍能从内核访问到，就算没搬干净。

---

## 11. 超时、熔断、热刷新（2026-12-06 起）

### 11.1 路由超时

模块注册的路由/setup/stop 都有上限，跑飞了不会把整个插件拖死：

| 动作 | 默认上限 | 环境变量 |
| --- | --- | --- |
| 模块路由处理 | 20s | `SURFCORE_MODULE_ROUTE_TIMEOUT_MS` |
| `setup()` / `start()` | 8s | `SURFCORE_MODULE_SETUP_TIMEOUT_MS` |
| `stop()` | 5s | `SURFCORE_MODULE_STOP_TIMEOUT_MS` |

超时抛 `module.timeout`（带模块 id 与动作名），前端拿到的 `code` 就是这个。

### 11.2 熔断

同一个模块连续失败（抛错或超时）**5 次**（`SURFCORE_MODULE_CRASH_LIMIT`）：

1. 立即停止该模块；
2. 把 `enabled` 写死成 `false`（落 `state.json`），重启 DSH 也不会自动再炸；
3. 记 `autoDisabled: { at, reason }`，卡片显示「上次自动停用」+ 原因；
4. 事件 `module.auto-disabled` 广播出去（可以挂个通知）。

恢复方式：修好代码 → 点「启用」。计数在启用时清零。

> **挡不住的情况**：同步死循环（`while(true){}`）会卡住 Node 的事件循环，超时逻辑根本没机会跑。要真隔离必须把模块放进 worker/子进程——目前没做，见 §12。

### 11.3 工具热刷新

`tools.json` 一改，`mcp-modules` 会重读并 `sendToolListChanged()`：

- 新模块启用 → 它的 `registerTool` 工具会在**下一次**客户端刷新工具列表时出现；
- MCP 协议没有「删工具」接口，停用只会让它调用失败（`module.tool-not-found`）；
- 客户端是否响应 `list_changed` 取决于它自己的实现，最稳的是重启桥接进程。

---

## 12. 已知边界（2026-12-06）

| 边界 | 为什么 | 谁能解决 |
| --- | --- | --- |
| 模块和内核在**同一个 Node 进程** | 模块是 `import()` 进来的 ES 模块，不是子进程 | 超时/熔断只能挡住异步卡死；同步死循环要 worker/子进程（未做） |
| `mcp-minecraft` 这个 MCP server 不归模块管 | 它由 DSH profile 的 `cordis.patch.yml` 注册（DSH 自己拉起进程），模块无权改 profile | 用户手动改 profile / 跑 `setup-dsh.mjs`；模块只能管游戏内 `mc-agent.mjs` 代理，`GET /api/modules/minecraft/mcp` 可查它有没有注册 |
| 模块不能凭空给模型加一个 MCP **server** | 一个 server 要在 profile 里注册（`command`/`args`） | `registerTool` 只能往已注册的 `mcp-modules` 里加工具 |
| 工具表是「插件侧」的真相，模型侧有缓存 | MCP 客户端自己缓存 `tools/list` | 见 §11.3 |
| 模块配置只能存 `state.json` | 内核不替模块写 `config.json`（避免和用户手改打架） | 想出版本控制就自己拷 `state.json` 里那一段 |

## 13. 例子：QQ 拓展（工具归属型模块）

`modules/builtin/qq-extra/` 是「不实现协议、只做归属」的样板：它没有任何 QQ 协议代码，也不代理消息，
只在 manifest 里把 26 个 MCP 工具登记成自己的 `tools`，然后靠模块开关 + 白名单生效。

- **归属**：`mcp__social__qzone_*`（动态）、`mcp__social__qq_*`（群信息/群名片/退群/资料/好友/点赞）、
  `mcp__snowluma__qq_mute_member` / `qq_kick_member` / `qq_handle_join_request` 等（群管理）。
- **停用即拒**：模块停用后 `state/modules/tools.json` 里这些工具从 allow 变 deny，`qq-tool-restrict`
  直接拒绝（错误里带模块归属），不是「提示词请求它别用」。
- **危险动作**：manifest 里标 `ownerOnly: true`（发/删动态、踢人、禁言、改名片、退群、改资料），群友的话触发不了。
- **软约束**：设置页两组（动态：自主发/每天几条/间隔；群管理：是否允许/是否必须主人要求）只写进提示词，
  不做运行时拦截——想硬拦截就在 MCP 侧加。
- **提示词注入（2026-12-18 起）**：模块在启动 / 配置变更 / 巡检结果变化时生成
  `~/.dsh/surfcore/qq-extra-prompt-qq.md`（`feature.buildPrompt()`），桥接每次唤醒用
  `helpers.qqExtraPromptBlock()` 读它注入（`src/runtime/main.js` 的 `buildWakePromptV2` 的 `qqExtraLine`）。
  模块停用时文件被清掉，桥接读不到就不注入——不再写进预设 `qq-chat-v2`（预设里那一段已删除）。
  注入内容按当前配置动态生成：动态额度用完会改成「额度用完了」；有管理群 / 待审申请会列出摘要。
- **入群申请自动巡检**：模块每 60 秒检查一次是否到了间隔（`joinReviewIntervalMinutes`，默认 10 分钟，最小 1 分钟）。
  先 `get_login_info` + `get_group_list` 逐群 `get_group_member_info` 查自己是不是 owner/admin；
  有管理群才查 `get_group_system_msg`，把 `checked !== true` 的申请过滤进 prompt 文件。
  发现**新的**待审申请且指纹变了，就调控制台 `POST /api/console/notify-ai`（key=`private:<ownerQQ>`）
  静默提醒主人私聊会话去调 `qq_join_requests` / `qq_handle_join_request` 处理。
  开关：`reviewJoinRequests`（默认开）、`joinReviewIntervalMinutes`（默认 10）；群管理关掉时整段跳过。
- **调试接口**：`GET /dsh-surfcore/api/qq-extra/join-review` 看最近一次巡检结果，
  `POST /dsh-surfcore/api/qq-extra/review-now` 立即巡检一次，
  `GET /dsh-surfcore/api/qq-extra/prompt` 看当前提示词文本。
- **记账**：`state/qq-extra.json`；`GET /dsh-surfcore/api/qq-extra/status` 看额度，
  `POST /dsh-surfcore/api/qq-extra/post-log` 由模型发完动态后自己记一笔。它不是平台真实计数，别当账单。
- **测试**：`plugins/surfcore/scripts/test-qq-extra.mjs`（清单/权限/工具前缀/危险动作标注/配置校验/面板一致/跨天重置/提示词注入）。