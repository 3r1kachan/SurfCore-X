# 内核契约（阶段 1.1）

> 这份文档规定「内核对外承诺什么、模块和前端可以依赖什么」。改这里等于改版本，必须同时改 `CHANGELOG` 与 `docs/guides/MODULES.md`。

## 1. 分层

```
DSH (webServer / connection / sessionController)
        │  inject: ['webServer','connection','sessionController']
   apply(ctx)                      ← plugins/surfcore/lib/index.js，只做装配
        ├── lib/http/router.js     路由表 + 四道闸
        ├── lib/services/*.js      config / qq / bili / voice / pet / memory / diag（无 req/res）
        ├── lib/modules/registry   模块宿主（发现 / 启停 / 配置 / 工具 / 熔断）
        └── runtime/*              bridge 的域（inbound / gate / send / wake / prompt / bili / voice）
              │
        src/bridge.js              对 DSH 的唯一 QQ 侧通道（兼容导出 callBridge）
        src/mcp-*.js               MCP server，按能力暴露工具
```

规则：
- `services/*` 不接触 `req/res`，只接收普通对象，返回 `{ ok, ... }` 或抛 `AppError`。
- `runtime/*` 不读 `config.json`，配置由 `services/config` 注入。
- 模块只通过 `ctx.core`（按 `permissions` 裁剪）访问能力，不直接 `import` 内核内部模块。

## 2. HTTP 契约

注册：`route(kind, pathname, handler)`，`kind ∈ {prefix, exact}`。

四道闸（顺序固定）：
1. `isLoopbackReq(req)` — 非回环直接 403；
2. `sameOrigin(req)` — 非 GET 必须同源，否则 403；
3. `content-type` 含 `application/json` — 否则 415；
4. `ctx.get('connection').requestRejection(req)` — 无 DSH 会话 Cookie 则 401。

响应：
- 成功：`{ ok: true, ... }`，状态码 200；
- 业务失败：`{ ok: false, code, error, hint }`，状态码见下表。

| code 前缀 | 含义 | 状态码 |
| --- | --- | --- |
| `config.*` | 读写配置失败 / 校验不通过 | 400 |
| `bridge.*` | QQ 桥接未运行 / 调用失败 | 200（`ok:false`）或 502 |
| `module.*` | 模块层失败（`module.disabled` 409、`module.missing` 404、`module.tool-not-found` 400） | 见括号 |
| `dsh.*` | DSH 侧问题（`dsh.repair-missing` 等） | 400 / 500 |
| `internal.*` | 未预期异常，必须带 `hint`「看 plugin.log」 | 500 |

**错误码必须成对出现 `error` + `hint`**，`hint` 要写「现在该点什么」，不写「请联系管理员」。

## 3. 事件契约

- 命名：`<域>.<动作>`，例：`module.started`、`voice.health`、`bili.memory.synced`、`module.auto-disabled`。
- 载荷必须可 `JSON.stringify`，不得携带 `req/res`、`socket`、函数。
- 监听器返回 `{ stop: true }` 表示中断后续监听（用于闸门）。
- 监听器抛错被宿主隔离并记 `plugin.log`，不影响其他监听器。
- 事件不保证顺序跨域，只保证同域按注册优先级。

## 4. 会话策略（阶段 1.2）

本分支支持两种会话策略，由 `config.json → socialV2.sessions.shared` 决定，统一抽象为：

```js
interface ConversationStrategy {
  mode: 'shared' | 'per-key';
  sessionIdFor(key): string | null;     // 该会话应绑定的 DSH sessionId
  beforeBind(key, sessionId): void;     // 绑定前的钩子（shared 模式记录 sharedSessionId）
  beforeClose(key): 'retire' | 'logical'; // 收尾语义：真 retire 还是只清本群未读
  snapshotScope(key): 'shared' | 'conversation';
  quotaScope(key): 'global' | 'conversation';
  auditMappings(mappings): { removed: string[] }; // shared 模式恒返回空
}
```

约束：
- 任何「按 key 建会话 / 判重复 / 算配额 / 取快照」的代码都必须走策略对象，不得直接读 `state.sessions[key]` 做语义判断。
- `shared` 模式下：`beforeClose` 返回 `'logical'`、`snapshotScope` 返回 `'shared'`、`quotaScope` 返回 `'global'`、`auditMappings` 不清任何映射。
- 迁移期允许旧代码直读 `state.sessions`，但新代码一律走策略。

## 5. 模块契约（摘要，全文见 `docs/guides/MODULES.md`）

- 目录：`plugins/surfcore/modules/<builtin|examples>/<id>/`、`<STATE_DIR>/modules.user/<id>/`、`SURFCORE_MODULES_DIR`。
- `manifest.json` 必填：`id`（`^[a-z][a-z0-9_-]{1,31}$`）、`name`、`version`、`apiVersion`；可选：`deps`、`permissions`、`tools`、`panel`、`config`。
- `index.js` 导出 `setup(ctx)` / `start(ctx)` / `stop(ctx)` / `onConfigChange(next, prev)`，全部可 async。
- 超时：`setup/start` 8s、`stop` 5s、路由 20s（环境变量可调）；路由连续失败 5 次自动停用并落 `state.json` 的 `autoDisabled`。

## 6. 兼容承诺

- `plugins/surfcore/lib/index.js` 的导出保持不变：`name`、`inject`、`apply`。
- `src/bridge.js` 的 `callBridge(...)` 与 `GET /health` 保持不变（外部脚本依赖）。
- `plugins/surfcore/package.json` 的 `name: "surfcore"` 与 `cordis.patch.yml` 的 id 不改（改了就装不上）。
