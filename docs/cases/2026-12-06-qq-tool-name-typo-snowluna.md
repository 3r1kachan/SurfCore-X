# 2026-12-06 她发不出消息：工具名被拼成 snowluna，被守卫回了一句误导的话

## 现象

- 群里「大肥鱼」连续 4 天发不出消息；桥接日志 `state/bridge.log` 反复出现
  `AI 内部输出（不自动转发）(group:626423172): 工具仍未恢复。第 172 次尝试发送，依旧收到 不在本 preset 白名单内，已拒绝`，一直到第 185 次。
- 12-06 09:47 她自己的结论是「这个 preset 里 snowluma 一个工具都没挂」。

## 证据链（别再凭记忆判断）

| 来源 | 事实 |
| --- | --- |
| `state/tool-calls.jsonl` | 最近窗口里 `mcp__snowluna__qq_send_message` **FAIL ×127**、`mcp__snowluna__qq_get_unread_messages` **×42**；正确拼写 `mcp__snowluma__*` **一次都没有**；同期 `mcp__fs__fs_read` OK ×15、`mcp__windows__Snapshot` OK ×2 |
| `context-telemetry-plugin.jsonl` | 拼写正确的 `mcp__snowluma__*` 调用集中在 11-22 ~ 12-01；拼写错误的 `mcp__snowluna__*` 从 11-30 13:15 开始出现并延续到 12-06 01:41 |
| profile `cordis.patch.yml` | `mcp-snowluma` 块 `serverName: snowluma` —— 拼写正确 |
| 全盘扫描 `~/.dsh` + 仓库（1937 个配置文件） | `snowluna` 在配置/源码里 **0 命中**，927 条命中全部在 telemetry 日志里（即模型自己写出来的调用名） |
| 直接问 MCP 进程 | `src/mcp-snowluma-safe.js` 正常：`initialize` 返回 `snowluma-safe 0.2.0-r4`，`tools/list` 返回 **44 个工具**，名字都是 `qq_*`（DSH 会加 `mcp__snowluma__` 前缀） |
| 离线复现 | 直接 import `qq-tool-restrict.mjs` 调 `apply()` 取 guard：`mcp__snowluma__qq_send_message` **放行**，`mcp__snowluna__qq_send_message` 被拒成「不在本 preset 白名单内」 |

结论：**不是白名单漏了，也不是 MCP 没起来**；是模型把服务器段拼成 `snowluna`（少一个 m），
而守卫把「这个名字根本不存在」误报成「不在本 preset 白名单」，它据此认定「preset 没挂 snowluma 工具」，
于是不断换工具重试、越错越确信。

## 机制为什么会让它一直错

守卫的执行期检查顺序是：`hideAll` → 模块停用 → **白名单**（`:418`）。
白名单只会回答「允许/不允许」，不会回答「存在/不存在」；对一个从没注册过的名字，两者都是「不允许」。
模型收到「不在 preset 白名单」这种**关于策略**的回答，最自然的推断就是「策略不让我用」，而不是「我写错了」。
真正能让它自纠的信息是「正确写法是 X」，而旧文案一个字都没给。

## 修法

1. `plugins/surfcore/qq-tool-restrict.mjs`
   - 新增 `editDistance()` 与 `export function suggestToolName(name, prefixes)`：把工具名按 `__` 拆成
     `mcp / <server> / <tool>`，若 `<server>` 与某个允许前缀的服务器名编辑距离 ≤ 2，就拼回正确完整名。
   - 拒绝分支：先算建议；有建议时返回
     `工具名 "mcp__snowluna__qq_send_message" 不存在（服务器名拼写不对）。正确写法是 "mcp__snowluma__qq_send_message"，请直接用这个名字重试；本 preset 允许的前缀：…`
     没有建议时保留「不在白名单」并在文案里附上允许前缀列表。
   - `restrict-deny.log` 增加 `suggest=` 字段，便于事后统计这类错误。
2. `dsh/agent-presets/qq-chat-v2/agent.cordis.yml`：工具协议第 1 条后加一行——
   服务器段固定是 `snowluma`，写成 `snowluna` / `snowlumma` 会得到「工具名不存在」，不要因此认定没挂工具。
3. 用 `scripts/build-agent-preset-patches.mjs` 的 `buildPatches()` **只**重生成 `plugins/surfcore/presets/*.patch.yml`
   （不碰 profile、不碰 `~/.dsh`）：`qq-chat-v2.patch.yml` 26377 B → 26667 B，YAML 解析通过，含新提示。

## 验证

```bash
node --check plugins/surfcore/qq-tool-restrict.mjs            # 通过
node E:\项目（DeepSeek Harness）\001\_dev\_restrict-repro.mjs  # 三种错拼都给正确全名；四类正常工具仍放行
node E:\项目（DeepSeek Harness）\001\_dev\_snowluma-tools.mjs  # MCP 侧 44 个工具，与守卫白名单无冲突
```

## 残余

- 需要重启 DSH 才生效（插件进程启动时加载代码与 preset patch）。
- 旧会话 `session-ee3187ae` 的 system prompt 不会变；但守卫文案是运行时代码，重启后立刻生效。
- 若重启后仍出现 `snowluna` 调用，说明是模型自身习惯而非环境问题，下一步考虑在桥接的唤醒提示里带一句正确工具名。
- 仓库里的 `E:\项目（DeepSeek Harness）\001\_dev\surfcore` 副本已落后（不含另一会话加的 `restrict-apply.log` 等），本轮直接在原仓库改，未同步副本。
