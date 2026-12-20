# 彻底删除 QQ 黑话学习功能

## 现象

- 用户原话（m14247）：「把qq黑话学习功能完全删除」。
- 影响面：不再学习/存储/注入/查询群聊黑话；不删用户历史 `state/slang.json`（已隔离到备份）；删除后设置页、控制台、MCP 工具表、配置、预置提示词与测试中的入口全部消失。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 / DSH 版本 | Windows / DSH 0.2.1-rc.2 |
| SurfCore-X 版本 | 2.3.0 + Unreleased（dev 仓库） |
| 安装方式 | 编辑仓库 `_dev/surfcore`（junction `plugins/surfcore` → `plugins/SurfCore-X`） |

## 根因

- 黑话学习是上游历史功能，贯穿 `src/slang-learner.js`、`src/runtime/main.js`（学习者会话/提取/研究/注入/审批自动通过）、`src/bridge/helpers.js`（默认配置与 `socialV2.tools`）、`src/bridge/console.js`（`/api/slang*` 15 个端点）、`src/mcp-snowluma-safe.js`（`qq_slang_query`/`qq_slang_submit`）、设置页 `03-ui-fields.js`（`slang.*` 8 个字段）、`public/console.html`（词库页与参数）、预置提示词 `agent.cordis.yml` / `presets/qq-chat-v2.patch.yml`、`config.example.json`、`package.json`（`test-slang`）以及一批测试/文档。
- 判官的 `waitLearnerTurn`/`learnerCollectors`/`learnerWaiters` 与黑话学习共用事件收集器，不能整段删；保留并让判官继续使用。

## 完整逻辑（给用户看的那一遍）

- **链路**：`src/bridge.js`（入口）→ `src/runtime/main.js` 黑话学习者会话 → `src/slang-learner.js`（词条存储与提示）→ `src/bridge/helpers.js`（`SLANG_FILE`/`SLANG_SESSION_FILE` 路径与默认配置）→ `src/bridge/console.js`（`/api/slang*`）→ `src/mcp-snowluma-safe.js`（模型侧工具）→ `plugins/SurfCore-X/lib/client/parts/03-ui-fields.js`（设置页字段）→ `public/console.html`（词库界面）。
- **机制**：`withTimeContext` 原本实现在 `src/slang-learner.js`，删除该文件前先把它搬回 `helpers.js` 并重新导出，保持桥接对「时间注入」的调用不变；学习者相关可复用的 `learnerCollectors/learnerWaiters/waitLearnerTurn` 保留，只删除与黑话业务本身绑定的函数。
- **爆炸半径**：单进程（桥接）内多个子系统；不碰密钥；不花钱；删除用户历史词库文件用隔离备份而不是硬删。
- **取舍**：① 只隐藏 UI 入口（留着后端/旧数据）—— 用户明确说「完全删除」，不做；② 彻底删代码 + 迁走共用函数 + 更新全部引用（选用）；回滚靠 git。
- **生效与重启**：桥接与 DSH 都要重启；控制台静态页随桥接重启生效；设置页随 DSH 重启生效。

## 修法

- 删除：`src/slang-learner.js`、`scripts/test-slang-learn.mjs`、`scripts/test-slang-scope.mjs` 等；`src/runtime/main.js` 的黑话状态/函数/路由；`src/bridge/helpers.js` 的 `SLANG_FILE`/`SLANG_SESSION_FILE` 与默认 `slang` 配置；`src/bridge/console.js` 的 `/api/slang*` 路由；`src/mcp-snowluma-safe.js` 的两个工具与映射；设置页 `03-ui-fields.js` 的 `slang.*` 字段与 `16-ui-tokens.js`/`19-ui-statusbar.js` 里的黑话统计；`public/console.html` 词库页/参数/搜索索引/样式；`config.example.json`、`presets/qq-chat-v2.patch.yml`、`dsh/agent-presets/qq-chat-v2/agent.cordis.yml`、`package.json`、`.migrate.mjs`；其引用文档。
- 保留并迁移：`withTimeContext` 从 `slang-learner.js` 迁到 `helpers.js`；判官的 `waitLearnerTurn`/`learnerCollectors`/`learnerWaiters` 留在 `main.js`，改名为通用注释；`preSleepWaitMs` 默认 12 秒与 `qq-extra` 动态提示词注入不受影响。
- 历史数据：dev 的 `state/slang.json` 移到 `_dev/_backups/`；D 的 `state/slang.json`/`slang-session.json` 尚未处理（不删用户数据，本次只从代码里删功能）。

## 验证

- `node plugins/SurfCore-X/scripts/build-client.mjs`：6987 行，22 段，sha=94d62b745b19；`--check` 一致。
- `node plugins/SurfCore-X/scripts/sync-parts-manifest.mjs` + `test-client-parts.mjs`：22 片通过。
- `node plugins/SurfCore-X/scripts/run-tests.mjs`：unit 3/3、contract 24/24、e2e 1/1（e2e 里 pet 断言改为 voice/bili/memory/qq-extra）。
- `node scripts/test-audit.mjs`：93/93 通过。
- 静态扫描全仓（除历史 case/PITFALLS/HANDOFF/refactor 快照与词表里的普通「黑话」用词）：代码/配置/测试里 `slang` 与黑话学习引用为 0。

## 遗留 / 后续

- D 仓库同步与重启验证未做（等用户确认）。
- `docs/PITFALLS.md`、`docs/HANDOFF.md`、`docs/refactor/*.md`、`docs/cases/*` 里的历史引用未改（作为历史记录保留）。
- 控制台 `console.before.html` 与布局快照里已删 `slang` 相关条目（由 `_fix-tests-console-ui.cjs` 完成）。
