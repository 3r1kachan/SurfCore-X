# 从 1.1.0 升到 2.0.0：你要动什么

2.0.0 是**破坏性**版本：内核、桥接、前端的文件位置全变了，配置和状态多了版本号。
升级分两种情况，先对号入座。

## 情况 A：只是用插件（不改代码）

1. 备份 `%USERPROFILE%\.dsh\surfcore\`（里面有 `config.json`、`sessions.json`、`modules/`）与 `config.json`。
2. 把新版覆盖到仓库（或按你原来的方式更新插件目录），**保留你的 `config.json`**。
3. 重启 DSH。第一次读配置时自动迁移：
   - `config.json` 会补上 `"schemaVersion": 2`；
   - `sessions.json` 会补上 `"version": 2`；
   - 迁移前的原文件备份在 `%USERPROFILE%\.dsh\surfcore\backups\pre-migrate-<时间>.json`。
4. 打开设置页 → 「诊断」→ 一键自检；再看「模块」页五个模块是否都在（发布版是四个，没有 Minecraft）。
5. 如果某个开关看起来「自己变回去了」，去「全部参数」看那一项——2.0.0 起这页有 40 个字段是按 schema 渲染的，
   类型/枚举写错会直接标红，不再静默吞掉。

**不需要动的情况**：`config.json` 你没手改过结构、模块也没自己写过——迁移会保持原值，只会加两个版本号字段。

## 情况 B：改过代码 / 写过扩展 / 调过桥接

按下面顺序改，一次一件事：

| 你原来写的 | 现在应该 |
| --- | --- |
| `import { something } from './bridge.js'`（拿桥接内部函数） | 看 `docs/contracts/bridge.md`：入口只导出 `main()`；具体能力在 `src/bridge/<域>.js`，按域导入 |
| 在 `src/bridge.js` 里加一段逻辑 | 放进对应域文件（收消息 → `incoming.js`，控制台接口 → `console.js`，投递 → `deliver.js`…），或写成一个模块 |
| 直接改 `plugins/surfcore/lib/client.js` | 改 `lib/client/parts/*.js`，然后 `node plugins/surfcore/scripts/build-client.mjs`（`--check` 只校验） |
| 在 `lib/index.js` 里加一个 HTTP handler | 要么加进 `lib/http/router.js` 的注册处，要么写进模块的 `ctx.route()` |
| 用 `lib/extensions/` 那种老扩展 | 老格式仍能跑，但只有模块才有开关/配置表单/工具控制；迁移例子见 `plugins/surfcore/modules/examples/` |
| `ctx.tools.register(...)`（模块里注册工具） | 现在真的会暴露：`ctx.registerTool({ name, description, inputSchema, handler })`，经 `mcp-modules` 热刷新 |

## 常见返工点

- **改了 `client/parts` 忘记构建** → `npm run verify` 会报「前端构建一致性：不一致」，跑一次 `build-client.mjs` 即可。
- **绝对路径写死** → `check-forbidden.mjs` 会拦（`D:\才不是…`、`C:\Users\<真人>` 这类）。改成 `process.env.XXX || path.join(os.homedir(), …)`。
- **失败的响应没 hint** → 现在由 `lib/http-guard.js` 的 `json()` 统一兜底，你自带 `hint` 会覆盖它。
- **模块写错导致启动失败** → 模块的 `lastError` 与 `failures` 会出现在「模块」页；连续失败 5 次会自动停用（`autoDisabled`）。
- **`shared: true` 之后以为还会清会话** → 2.0.0 起不再清；每个 key 共用同一个 `sessionId`，快照带 `scope: 'shared'`。

## 回滚

保留旧版目录 + 旧 `config.json` 即可整体退回。注意：2.0.0 迁移后 `config.json` 多了 `schemaVersion: 2`，
旧版读到会忽略（它不认这个字段），但如果迁移时清过结构（迁移 warning 里能看到），旧版不会自动修回来——所以**升级前那份备份别删**。
