# 能力清单与降级表（阶段 1.3）

> 模块通过 `ctx.core.<能力组>` 访问内核能力；`modules/registry.js` 的 `PERMISSIONS` 与此表一一对应。
> 「shared」= `socialV2.sessions.shared === true`（本分支默认）时的行为差异。

## 1. 能力组

| 能力组 | 权限名 | 提供者 | 内含方法 | shared 模式 |
| --- | --- | --- | --- | --- |
| QQ | `qq` | `src/bridge.js` → 控制台 HTTP | `config()`、`call(path, body)`、`status()`、`start()`、`stop()`、`send()` | 不降级（发送/未读都按会话 key，与会话策略无关） |
| B站 | `bili` | `src/mcp-social.js` / `tools/bili.mjs` | `status()`、`run(args)` | 不降级 |
| 文件 | `fs` | `src/mcp-fs.js` | `readText`、`writeText`、`list` | 不降级（受 `MCP_FS_WORKDIR` 限制） |
| Shell | `shell` | `index.js` 的 `run`（`execFile`，60s/4MB） | `run(cmd, args)` | 不降级 |
| 网络 | `net` | `src/safe-fetch.js` | `fetchText(url)` | 不降级 |
| 状态 | `state` | `lib/paths.js` + `lib/store.js` | `dataDir`、`readJson`、`writeJsonAtomically` | 不降级 |
| LLM | `llm` | **不提供**（模块自己接） | — | — |

## 2. shared 模式下降级项

| 项目 | per-key | shared | 代码位置 |
| --- | --- | --- | --- |
| 会话映射审计 | 清理重复 sid | **必须跳过**（当前会把所有 key 当重复清掉） | `src/bridge.js:3525` |
| 上下文快照 | 按会话取最近消息 | 只给本群未读 + 群画像，`scope:'shared'` | `src/bridge.js` `/api/socialV2/snapshot` |
| 收尾 | `retireSession(key)` | 只清本群未读 + `closedAt` | `closeConversationV2` |
| 唤醒配额 | 每群 / 每私聊 | 全局合计 | `maxWakesPerDay`、`privateMaxWakesPerDay` |
| Token 记账/预算 | 按会话 | 按会话（同一 sid 即全局） | `src/token-ledger.js` |
| preset 校验 | 每会话 | 全局一条 | `auditDshHealth` |
| 忙闲判定 | 每群独立 | 一会话忙=全忙 | `TURN_BUSY_LEASE_MS` 逻辑 |

## 3. 失败码约定

| code | 触发 | hint 应写 |
| --- | --- | --- |
| `capability.missing` | 内核没注入该能力组 | 「重启 DSH；若仍缺，看 `plugin.log` 的模块启动行」 |
| `module.permission` | 模块未声明权限就调用 | 「在 manifest.json 的 `permissions` 里加 `'<组>'`」 |
| `bridge.unavailable` | 控制台 3100 不通 | 「设置页 → 概览 → 启动/重启桥接」 |
| `state.acl` | state 目录不可写 | 「用同账号运行 DSH；见 `docs/PITFALLS.md` 的 ACL 条」 |

## 4. 模块声明示例

```json
{
  "permissions": ["qq", "state"],
  "sharedSafe": true
}
```

`sharedSafe: false` 的模块在 shared 模式下会被内核标 `degraded: true`（允许运行，但设置页显示「单会话模式下功能受限」）。
