# QQ 拓展提示词注入 + 入群申请巡检 + 沉睡前观察默认 12 秒

- 日期：2026-12-18
- 现象 / 需求：用户要求三件事：①把「收尾前的潜水时间」从 5 分钟改成 12 秒；②给 qq-extra 模块加提示词注入，让模型自己判断要不要发动态；③检测到管理权限后自动定期审查入群申请。

## 完整逻辑

1. **链路**
   - `socialV2.wake.preSleepWaitMs` 被三处读：`src/runtime/helpers.js` 的唤醒默认值（`DEFAULT_WAKE_V2`/`recommendedHint`）、`src/runtime/main.js` 的 `buildWakePromptV2`（`preSleepLine` 与 `replyCheck` 文案）、`src/bridge/console.js` 的 `wakeCfg` 兜底；`src/mcp-snowluma-safe.js` 的工具描述和 `qq-chat-v2` 预设提示词里也写死了 `timeoutMs=300000`。
   - QQ 拓展提示词：`plugins/SurfCore-X/modules/builtin/qq-extra/feature.js` 生成文本 → 写 `~/.dsh/surfcore/qq-extra-prompt-qq.md`；桥接 `src/runtime/helpers.js` 的 `qqExtraPromptBlock()` 按 mtime 缓存读文件；`src/runtime/main.js` 的 `buildWakePromptV2` 组 `qqExtraLine` 进 `base`。
   - 入群申请：`modules/builtin/qq-extra/index.js` 的 `ctx.every(60_000, …)` → `reviewOnce()` → OneBot HTTP（`snowluma.httpUrl/accessToken`）`get_login_info` / `get_group_list` / `get_group_member_info` / `get_group_system_msg`；发现新申请用 `ctx.core.qq.call('/api/console/notify-ai', { key: 'private:<ownerQQ>', message })` 静默提醒主人私聊会话。

2. **机制**
   - 以前 QQ 拓展的提示词写死在预设 `dsh/agent-presets/qq-chat-v2/agent.cordis.yml` 里，改配置（关掉自主发动态、额度变化）不会改变模型看到的提示词；模型也不知道自己是不是管理员，因此不会主动巡检入群申请。
   - 现在提示词由模块按当前配置/额度/巡检结果动态生成到文件，桥接每轮唤醒读；模块停用时清掉文件，注入自然消失。
   - 模块只在自己是 owner/admin 的群里巡检（逐群查 `get_group_member_info`），避免对没有权限的群发无意义请求；申请列表只收 `checked !== true` 且属于管理群的。
   - 提醒用 `notify-ai`（silent turn）而不是在群里发言，符合「不在群里广播申请细节」的原则；同一批申请的指纹不变时不会重复提醒。

3. **爆炸半径**
   - 12 秒默认值会让「沉睡前观察」窗口从 5 分钟变 12 秒，直接影响所有 QQ 会话的收尾节奏；用户已有配置里显式写的值不会被覆盖（dev/D 里用户配置手工更新了一处）。
   - 巡检只读 OneBot（`get_*`），唯一写动作是 `notify-ai` 发一条静默提醒；不发 QQ 消息、不花钱。
   - 提示词文件在 `~/.dsh/surfcore/`，不涉及密钥；`notify-ai` 的 message 里只有群名/昵称/留言片段，不含 token（token 由控制台自己拼提示词时加入）。

4. **取舍**
   - 方案 A（选）：模块生成文件 + 桥接读文件。和现有「记忆卡 / 对齐简报」同一套路，桥接不用认识模块注册表，模块停用即自动消失。
   - 方案 B：桥接反向调插件 HTTP 拿提示词——要多一套鉴权和超时兜底，失败时还会卡唤醒，弃。
   - 方案 C：把提示词继续写在预设里、再用工具让模型查状态——每轮多一次工具调用，且配置变化感知滞后，弃。
   - 巡检间隔用「60 秒定时器 + 间隔节流」而不是动态定时器：避免配置变更时重建定时器的死锁风险，实现简单。

5. **生效与重启**
   - 改了 `src/runtime/*`、`src/bridge/console.js`、`src/mcp-snowluma-safe.js`、`plugins/SurfCore-X/modules/builtin/qq-extra/*`、预设：**必须重启 DSH**（插件 client/server 与预设重新加载）；桥接是独立进程，还需要在设置页点「保存并重启 QQ 桥接」（或停止后启动）才读新 `main.js/helpers.js`。

6. **验证**
   - `node plugins/SurfCore-X/scripts/test-qq-extra.mjs`：8 通过 / 0 失败（含提示词注入断言：动态自我判断、管理群、待审申请、停用清理）。
   - `node plugins/SurfCore-X/scripts/test-modules.mjs`：22 项通过；`test-modules-route.mjs`：9 项通过。
   - `node scripts/test-qq-preset-contract.mjs`：8 项通过；`test-preset-prompt.mjs`：12 项通过；`test-agent-preset-patches.mjs`：全部通过（预设 patch 已重新生成，删掉了静态 QQ 拓展段）。
   - `node scripts/test-reply-wait.mjs`：10 项通过；`test-closure-wiring.mjs`：通过；`test-wake-gate.mjs`：26 项通过。
   - D 仓库同样跑了 `node --check` 与 `test-qq-extra.mjs`（8/0）。

7. **回滚与残余**
   - 回滚：恢复 `preSleepWaitMs` 为 300000（`config.example.json` + D `config.json`）、把预设里的静态 QQ 拓展段加回去、还原 qq-extra 三个文件、删 `qq-extra-prompt-qq.md`。
   - 残余未实测：真实 OneBot 的 `get_group_system_msg` 返回结构与 MCP 侧映射一致（按 `mcp-snowluma-safe.js:1620-1634` 抄的字段名）；`notify-ai` 提醒在「主人私聊会话不存在」时会失败，只在插件日志里记一行，不重试。
