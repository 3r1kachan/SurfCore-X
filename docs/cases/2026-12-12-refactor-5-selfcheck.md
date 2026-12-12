# 2026-12-12 · 阶段 5.3/5.4：模块自检端点 + registerTool 契约

## 1. 现象

模块系统能装卸、能配表单，但「一个模块现在到底健康不健康」只能靠人肉看：设置页只显示 enabled/running，
出错要翻 `~/.dsh/surfcore/modules/logs/<id>.log`。另外 `ctx.registerTool` 把工具名写进 `tools.json`，
再由 `src/mcp-modules.js` 注册给模型——这条链跨了两个进程，任何一端字段名漂移都会**静默失效**（工具不出现，无报错）。

## 2. 链路

```
模块 setup(ctx)                 kernel handleModules              MCP 进程 src/mcp-modules.js
  ctx.registerTool(def)  ──►  registry.customTools (内存)
  writeToolsSnapshot()   ──►  $DSH_HOME/surfcore/modules/tools.json  ──读──►  server.tool(name, …)
                                                                              │
  模型调用 ──► POST /dsh-surfcore/api/modules/_tool ──► moduleHost.callTool() ┘
```

自检端点新增在同一个 `handleModules` 里，只读 registry 的内存状态，不碰模块代码。

## 3. 机制

- `GET /modules/<id>/selfcheck` 返回 9 项检查：`manifest` / `apiVersion` / `enabled` / `running` / `blockers` /
  `config` / `customTools` / `routes` / `lastError`；响应带 `summary{passed,failed,total}`、`checks[]`、`hint`。
- 200 表示「自检跑完了」，不是「自检通过」；通过与否看 `ok` 与 `summary.failed`。模块不存在才 404。
- 每项失败都带 `code` + `hint`（沿用 §1.7 的失败可见契约），前端可以逐项给「怎么修」。

## 4. 爆炸半径

- 只读：不写 state、不重启模块、不执行模块代码 → 最坏情况是某个检查项误报。
- 读者：设置页「模块」栏（下一步接上按钮）、`verify-refactor` 的契约测试、排障时的第一站。

## 5. 取舍

| 路线 | 收益 | 风险 | 结论 |
| --- | --- | --- | --- |
| A. 自检里真去 `start()` 一遍再停 | 能测出运行期错误 | 会打断正在工作的模块、可能重复注册 | 放弃 |
| B. 只读内存态（选中） | 零副作用、随时可打 | 测不出运行期崩溃 | 采用，运行期错误看 `lastError` |

## 6. 生效与重启

- 改内核 `lib/index.js` → 重启 DSH（插件进程重载）。
- 改工具链字段 → 重启后 MCP 子进程会重新读 `tools.json`；只想让工具表刷新而进程不重启，靠 `sendToolListChanged`。

## 7. 验证

```bash
node plugins/SurfCore-X/scripts/test-module-selfcheck.mjs   # ✓ 阶段 5 契约通过（9 项 + summary）
node scripts/verify-refactor.mjs                            # 19 通过 / 0 失败
node --check plugins/SurfCore-X/lib/index.js                # 0
curl -s -b <Cookie> http://127.0.0.1:<port>/dsh-surfcore/api/modules/voice/selfcheck
```

## 8. 回滚

删掉 `handleModules` 里 `rest === '/selfcheck'` 那一段 + `scripts/test-module-selfcheck.mjs`，
从 `verify-refactor` 的 TESTS 里去掉该行即可（纯增量，不涉及数据迁移）。
