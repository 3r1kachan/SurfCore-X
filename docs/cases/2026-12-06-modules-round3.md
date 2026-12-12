# 2026-12-06 模块系统第三轮：安装入口、超时熔断、工具热刷新、老扩展收编

## 1. 现象 / 需求

用户在 2026-12-06 说「全部都做，并且改一下所有的说明文档」，指上一轮盘点里剩下的 6 条：

1. POST 写路径没逐条真调
2. 老的 `plugins/surfcore/extensions/`（bili-live、sts2）与新模块系统并存
3. 模块与内核同进程，跑飞了会拖死插件
4. 没有模块安装入口，也没有版本校验
5. `modules/tools.json` 是启动快照，新启用的模块工具要重启桥接才出现
6. `mcp-minecraft` 这个 MCP server 仍归 DSH profile 管，模块管不到

## 2. 环境

- 仓库：`D:\SurfCore-X\surfcore`，插件 `plugins/surfcore`，版本 0.7.23
- 运行中的 DSH：`http://127.0.0.1:62836`（本轮验证时）
- 运行时状态：`~/.dsh/surfcore/modules/{state.json,tools.json,logs/,data/}`

## 3. 根因 / 缺口分析

| 缺口 | 机制原因 |
| --- | --- |
| POST 没验 | 之前只有 `_feature-probe.mjs` 在 ModuleHost 层造 req/res，绕过了 HTTP 三道闸 |
| 老扩展并存 | `lib/extensions.js` 是 2026-10 的机制，`lib/modules/registry.js` 是 2026-11 的新机制，两者互不知道 |
| 无隔离 | 模块是 `import()` 进来的同一个 Node 进程里的 ES 模块：await 卡住能靠超时救，同步死循环救不了 |
| 无安装入口 | `moduleDirs()` 只读三个固定目录，UI 只显示状态，没有「搬文件进来」的动作 |
| 工具快照 | `mcp-modules.js` 启动时读一次 `tools.json` 建 `server.tool(...)`，之后不再读 |
| mc MCP | MCP server 由 DSH 的 `cordis.patch.yml` 注册并拉起，插件进程无从改 profile |

## 4. 完整逻辑（改了什么、为什么这么改）

### 4.1 HTTP 验证打通（不改产品代码）

`plugins/surfcore/lib/index.js:720-748` 的 `route()` 有三道闸：回环、同源（非 GET）、`content-type: application/json`，之后还要过 `connection.requestRejection(req)`——它要的是 **DSH 会话 Cookie**。

桥接进程能通，是因为 `src/dsh-client.js` 的 `discoverDshSessionCookie(base)` 在本机离线铸造了同款 Cookie（HMAC + 用户级密钥）。探针照抄这条路：

```js
const client = await import(pathToFileURL(path.join(REPO, 'src', 'dsh-client.js')).href);
COOKIE = client.discoverDshSessionCookie(BASE) ?? '';
```

→ `_dev/_http-probe.mjs` 从「14 项全 401」变成能真实读写插件 API。

### 4.2 超时 + 熔断（`lib/modules/registry.js`）

- `guardHandler(manifest, record, handler, label)` 包住 `route` / `routeTop` / `registerTool` 三处注册的处理函数；
- 超时用 `withTimeout(Promise.resolve().then(() => handler(...)), ROUTE_TIMEOUT_MS, label)`；
- 失败计数 `record.failures`，达到 `CRASH_LIMIT`（默认 5）→ `record.autoDisabled = {at, reason}` → `emit('module.auto-disabled')` → `stop(id, {reason:'auto', disable:true})`；
- `disable:true` 会把 `enabled` 写死到 `state.json`，重启也不会再自动炸；
- 计数在 `start()` 里清零。

**取舍**：为什么不直接用 worker？模块要拿 `ctx.core`（连接桥接、读配置、跑 bili CLI），跨线程要全量序列化，改动面比收益大。真隔离留作已知边界（MODULES.md §12）。

### 4.3 装 / 卸 / 重扫描

`ModuleHost` 新增三个方法，内核暴露三个接口：

| 方法 | 接口 | 关键约束 |
| --- | --- | --- |
| `installFromDir(source, {id, overwrite})` | `POST /modules/_install-dir` | 复制到 `modules.user/<id>`，`overwrite:false` 时同名抛 `module.exists`；无 manifest 抛 `module.install-manifest` 并给 hint |
| `uninstall(id, {deleteFiles})` | `POST /modules/_uninstall` | 内置模块抛 `module.builtin`；被依赖抛 `module.has-dependents` |
| `rescan()` | `GET /modules/_rescan` | 重新扫 `moduleDirs()`，返回新增的 id 与来源 |

配置表单、开关、日志、熔断状态都在同一张卡片上，装完点开关即可，**不需要重启 DSH**。

### 4.4 工具热刷新（`src/mcp-modules.js`）

`registered` 改成 `Map`（`moduleId|description` 去重），`fs.watch(tools.json 所在目录)` + 800ms debounce → 重新读 `definitions` → 新工具补 `server.tool(...)` → `server.server.sendToolListChanged()`。

**边界**：MCP 没有「删工具」接口；停用的模块，工具还在列表里，但调用会被插件侧拒绝并返回 `module.tool-not-found`。

### 4.5 老扩展收编

- `extensions/bili-live`、`extensions/sts2` 迁成 `modules/examples/bili-live`、`modules/examples/sts2`（模块格式，带配置 schema、状态路由、`registerTool`、失败三件套）；
- 删掉旧目录，`extensions/README.md` 整篇改成「旧格式，仅兼容保留」+ 新旧对照；
- 内核 `ExtensionHost` **不动**（还有人在用就还能跑）。

### 4.6 mc MCP 归属可见化

`GET /api/modules/minecraft/mcp` 读 `$DSH_HOME/profiles/desktop/cordis.patch.yml`，用 `indexOf('id: mcp-minecraft')` 判断是否注册、正则取脚本路径，返回 `{registered, profile, script, note, hint}` —— 模块管不到的事不装作能管，直接告诉用户去哪看。

## 5. 验证

| 项 | 结果 |
| --- | --- |
| `node --check`（registry/index/client/mcp-modules/minecraft/setup-dsh/examples） | 全过 |
| `plugins/surfcore/scripts/test-modules.mjs` | **22 项全过**（新增安装、熔断、超时 3 组） |
| `plugins/surfcore/scripts/test-modules-route.mjs` | 9 通过 / 0 失败 |
| `_dev/_feature-probe.mjs`（ModuleHost 层真调五个模块路由） | 全部通过 |
| `_dev/_http-probe.mjs http://127.0.0.1:62836` | **11 OK / 3 FAIL（旧运行时）** |

3 项 FAIL 的具体形态：

```
[FAIL] 停用 voice → 200 {"ok":true,"id":"voice","enabled":true,"running":false,...}
[FAIL] 停用后旧路径 → 404 {"ok":false,"error":"未知接口：/dsh-surfcore/api/voice/settings"}
[FAIL] 恢复原配置 → undefined
```

**为什么判定是「旧运行时伪失败」**：62836 上的插件是 09:47 启动时加载的代码，磁盘上今天的改动没进内存；`config.json` 里根本没有 `modules` 段（不是配置覆盖），而 `~/.dsh/surfcore/modules/state.json` 里 voice 是 `enabled:true`（旧 toggle 语义写出来的结果）。磁盘版 toggle 是显式 `enabled = body?.enabled !== false`，需要重启后复跑确认。

### 5.1 重启后仍然是同样 3 项 FAIL —— 所以不是旧运行时，是真 bug

重启（新端口 50338）后复跑，结果一模一样：`toggle` 返回 `enabled:true, running:false`，随后旧路径 404。直连 API 加状态文件双查：

```
running build 有 crashLimit? true  has autoDisabled? true     ← 确实是新代码
before: true true      state before: true
toggle disable → {"ok":true,"enabled":true,"running":false,...}
after: true false      state: false                            ← 状态写了 false，但 isEnabled 仍 true
```

**根因**：`getConfig: () => readQqConfig().config`。`readQqConfig()` 会把 `config.example.json` 的默认值合并进来，所以 `config.modules.enabled.voice` 恒为 `true`；`isEnabled()` 的优先级是「config > state」，默认值于是变成了「用户钉死」，`state.json` 里写 `false` 完全无效。原文 `config.json` 里 `hasOwnProperty(raw,'modules') === false`，可以证明这不是用户写的。

**修法**（`plugins/surfcore/lib/index.js`）：

- 新增 `explicitModuleOverrides()`：直接读 `config.json` 原文，只把用户**显式写下**的 `modules.enabled` / `modules.config` 当 override；
- `getConfig: () => ({ ...readQqConfig().config, modules: explicitModuleOverrides() })`；
- 新增 `persistModuleEnabled(id, enabled)`：键已存在时把界面开关写回 `config.json`，并在 toggle 响应里带 `wroteConfig`，避免「钉死了但界面改不动」。

改完 `node --check` 通过，`test-modules` 22 项、`test-modules-route` 9 项、`_feature-probe` 全过；**仍需重启 DSH 后再跑一次 `_http-probe.mjs` 才算闭环**（本轮只剩这一步）。

## 6. 回滚

1. 代码：`git` 无仓库 → 用 `_backups/modules-round3-<时间戳>/`（`_sync.cjs` 自动备份被覆盖的文件）；
2. 行为：`SURFCORE_MODULE_CRASH_LIMIT=999999` 等于关熔断；`SURFCORE_MODULE_ROUTE_TIMEOUT_MS=600000` 等于关超时；
3. 老扩展：`extensions/` 两个目录已删，可从备份目录恢复（加载器没动，恢复即生效）。

## 7. 残余（没做 / 做不了）

1. **同步死循环仍会卡死插件**——超时只能救 await；
2. **MCP 工具删除不了**，停用模块后工具仍在 `tools/list` 里；
3. **版本校验没做**：`manifest.version` 只是展示，不参与任何比较；
4. **`mcp-minecraft` 的启停仍归 DSH profile**；
5. **HTTP 探针的 3 项要在重启后复跑**，才算这一轮真正验完。

## 交接块

```
批次：2026-12-06 模块系统第三轮
需求：用户「全部都做，并且改一下所有的说明文档」（剩余 6 条）
实现：超时+熔断、安装/卸载/重扫描、tools.json 热刷新、mc MCP 可见化、
      老扩展迁 examples、HTTP 探针带 Cookie 打通、文档四份同步
验证：test-modules 22 项；test-modules-route 9 项；feature-probe 全过；
      http-probe 11/14（3 项待重启复跑）
未做：worker 隔离、MCP 删工具、manifest 版本校验、mc MCP 启停
```
