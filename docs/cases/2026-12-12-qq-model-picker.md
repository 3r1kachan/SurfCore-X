# QQ 标签页：能选模型和思考强度

## 现象

- 用户原话（m09632）："然后呢在qq里增加个选项，选择用什么模型和什么思考程度"。
- 改之前：QQ 标签页「连接与身份」里是三个**纯文本框** —— `dsh.provider`、`dsh.model`、`dsh.reasoningEffort`。
  得自己知道 provider 名（`deepseek-official` 还是 `deepseek-account`）、模型 id、以及这个模型支持哪几档思考，
  填错不报错，只在下一条消息里表现为「模型不可用」或「强度被忽略」。

## 根因

- 不是 bug，是缺一层：桥接侧早就有真实目录（`src/model-options.js` 的 `catalogChoices` +
  `src/dsh-model-follow.js` 的 `effectiveChatModel`），但**插件进程没有把目录暴露给前端**。
  `lib/` 里 grep `modelCatalog|/models|listModels` 命中 0 —— 前端只能手填。

## 完整逻辑

- **链路**：DSH 主进程的 `sessionController.modelCatalog()`（asar 里确认：
  `session/modelCatalog` 服务 `sessionController`，返回 `{default, groups[{id, models[]}], failures[]}`）
  → 插件新增只读路由 `GET /dsh-surfcore/api/model-options`（`lib/index.js`）
  → `catalogChoices()` 过滤不可路由 provider、带每个模型的 `efforts/effortLabels/price`
  → 前端 `lib/client.js` 的 `QQTab` 拉一次，生成「模型与思考」分组的下拉
  → 保存仍走原来的 `config.json`（`dsh.followDefaultModel` / `dsh.provider` / `dsh.model` / `dsh.reasoningEffort`）
  → 桥接 `followsDefaultModel()` 与 `effectiveChatModel()` 决定实际用哪个。
- **机制**：为什么不能前端硬编码 —— DSH 换版本或换 provider 时目录会变；写死等于把「能用」绑在一个快照上。
- **爆炸半径**：只读接口（无写、无密钥）；前端只在 QQ 标签页多一次 GET；取不到目录就退回原来的手填，不挡路。
- **取舍**：① 加一个通用「模型选择器」组件（要动字段渲染器，收益小）② 在 QQTab 里按目录**动态生成**
  分组（选了）。选 ② 因为 `F()` 已支持 `kind: "select" + options`，不用改渲染器，也不用改配置结构。
- **生效与重启**：`lib/index.js` 改动要重启 DSH（插件在主进程里）；纯前端改动刷新页面即可。

## 修法

- 后端（`plugins/SurfCore-X/lib/index.js`）：
  - 新增 import：`catalogChoices`（`src/model-options.js`）。
  - 新增 `GET ${API_PREFIX}/model-options`：返回 `{ok, default, models, providers, failures, fetchedAt}`；
    不支持时 `code: 'MODEL_CATALOG_UNSUPPORTED'` + `hint: '升级 DSH；或到「全部参数」里手填 …'`；
    读失败时 `code: 'MODEL_CATALOG_FAILED'` + `hint: '确认 DSH 主进程正在运行，再点一次「刷新模型列表」'`（1.7：不许静默）。
- 前端（`plugins/SurfCore-X/lib/client.js` 的 `QQTab`）：
  - 挂载时 `api("/model-options")`；`hasCatalog` 为真才把三个文本框换成下拉，
    否则保持原样（目录不可用时仍能手填）。
  - 新分组「模型与思考」：跟随 DSH 默认（switch）+ provider 下拉 + model 下拉（带价格提示）+ 思考强度下拉
    （选项来自该模型自己的 `efforts`；当前值不在目录里时补一条「当前值 · 目录里没有」，避免保存时被清空）。
  - 从「连接与身份」分组里摘掉这三个 path，避免同一项两处入口（和 ownerQQ 上移同一个理由）。
- 测试（`scripts/test-model-options.mjs`）：新增 8 条断言 —— 接口存在、来源必须是 `modelCatalog()`、
  必须经 `catalogChoices`、失败分支有 `code`/`hint`、前端有分组/开关/下拉。
- `lib/client/parts/*` 用 `_dev/_split-client-parts.cjs` 重新切（48 段），保证阅读版与 `client.js` 一致。

## 验证

- `node scripts/test-model-options.mjs` → `✅ DSH 模型目录选项测试通过`
- `node --check plugins/SurfCore-X/lib/client.js` / `lib/index.js` → exit 0
- 手测（待用户重启后）：设置 → SurfCore-X → QQ，最上面应是「模型与思考」；下拉里是真实模型；
  选完保存，再点底部「重启 QQ 桥接」，下一条 QQ 消息按新模型跑。
- **没验证的部分**：`sessionController.modelCatalog()` 在插件进程里的真实返回（只在 asar 里确认了方法签名）；
  重启后若接口报 `MODEL_CATALOG_FAILED`，先看 `~/.dsh/surfcore/plugin.log`。

## 遗留 / 后续

- 「刷新模型列表」按钮还没做（现在靠切换标签页重新挂载）。
- 目录里的 `failures[]` 只透传、没在面板上展示（某个 provider 挂了用户看不到原因）。
- CHANGELOG 没写这一条（留给发布会话按 2.0.2 记）。
