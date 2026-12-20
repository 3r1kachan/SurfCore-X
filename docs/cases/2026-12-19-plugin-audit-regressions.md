# 全插件审计：状态栏反馈、配置原子校验、一级记忆并发与停止兼容

## 现象

- 设置页标题栏服务操作在 HTTP 200 但业务失败时可能显示成功，网络异常也没有可见下一步。
- 保存配置时语音角色校验失败，可能让用户无法确认其它配置是否已经写入。
- 一级印象并发写入可能互相覆盖；损坏 JSON 可能被当成空数据，原文件丢失。
- 入群申请提醒失败后，若去重指纹提前推进，后续巡检会漏掉重试。
- 桌宠已于 2026-12-11 移除，但旧版一键停止仍传 `pet`，410 的 `{ok:false}` 会让整组停止失败。
- 两个启动开关都关闭时，一键启动仍返回 HTTP 500；标题栏 QQ 桥接停止、重启也缺少实际函数。前端分片登记的行数落后实际内容 1 行。
- 发布候选树审计 83/94：测试引用开发目录和私有文件，或在脱敏后仍断言旧号码的打码结果。分层测试也存在一个大写目录引用。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 / DSH 版本 | Windows / DSH 0.2.1-rc.2 |
| SurfCore-X 版本 | 2.3.0（本编辑会话未改版本号） |
| 安装方式 | git 工作树 |
| 其它相关版本 | Node.js >=22.13.0 |

## 根因

- 代码位置：`plugins/surfcore/lib/client/parts/19-ui-statusbar.js`、`plugins/surfcore/lib/index.js`、`plugins/surfcore/lib/memory-card.js`、`plugins/surfcore/modules/builtin/qq-extra/index.js`。
- 前端只判断传输请求是否成功，没有检查 `{ok:false}` 的业务结果；配置的校验与多块写入没有共享提交边界。
- 记忆 writer 没有在锁内重新读最新文件，造成并发覆盖；损坏输入若被当空状态会覆盖唯一原件。
- 入群提醒去重状态在通知发送前推进；发送失败后巡检便误以为已提醒。
- 旧 `pet` ID 与桌宠移除后的生命周期不一致，迁移 API 返回 410，被批量停止当成真实停止失败。
- `bridge-control.js` 的 `start-all` 关闭 B站分支调用了 `idleSchedulerStatus`，但服务工厂没有声明或接收该内核依赖；`05-ui-updater.js` 增加一行后只重建了客户端，未同步 manifest 的 `lines/from/to`。
- `services-status.js` 的 `/services` 停止与重启分支同样引用了没有注入的 `stopBridge`、`restartBridge`。启动路径和状态读取不经过这两个分支，原测试没有捕获。

## 完整逻辑（给用户看的那一遍）

- **链路**：设置页经插件 API 调状态栏、配置和平台启停路由，再到 QQ bridge、B站调度器、语音包；一级印象 API 读写插件状态目录；QQ 扩展巡检读取入群申请并发出提醒。`lib/client.js` 由 `lib/client/parts/` 构建，是 DSH 加载的单文件客户端。
- **机制**：HTTP 成功与业务成功是两层契约；配置先校验再提交；记忆写入需要锁内读取最新磁盘快照；提醒指纹应在发送成功后才消费；已移除组件的兼容 ID 要返回“成功跳过”，不能泄漏迁移错误到批处理结果。拆分服务的闭包引用必须显式注入并纳入缺失依赖校验；客户端分片变更后需同步 manifest 的 `lines/from/to`。
- **爆炸半径**：1 个设置页 × 1 个插件服务，涉及 4 类接口；静默错误按 3 计。可能影响配置、记忆和提醒状态，不触碰密钥或外部花费。桌宠停止兼容只影响旧客户端反馈，不启动或终止进程。
- **取舍**：删除旧 pet ID 会破坏旧客户端；继续透传 410 会让批处理失败。选择后端兼容 `pet` 并返回 `skipped:true`，同时从当前 UI 停止列表移除；改动可局部回滚，无进程副作用。
- **生效与重启**：从新版本加载 SurfCore-X 插件（后端路由和模块属于 DSH 插件宿主），刷新页面加载新的 `plugins/surfcore/lib/client.js`。只重启 QQ 桥接进程不会替换插件宿主代码。状态类文件在下次请求读取时生效。

## 修法

- 状态栏和配置接口把业务失败、传输异常转成可见错误及 `code/error/hint`；写配置前先验证语音角色。
- 一级印象写入共享维护锁并在锁内重读；损坏 JSON 结构化拒绝且保留原文件；入群提醒只在发送成功后推进指纹。
- 桌宠旧 API 保留 410 迁移响应；一键停止后端接受旧 `pet` 并返回 `skipped:true`，当前 UI 则不再发送 `pet`。
- 两个控制服务分别补齐内核函数依赖；标题栏桥接操作失败返回 `code/error/hint`，被启动开关拦截时提示去 QQ 页开启并保存。
- 标题栏状态读取将可选 Minecraft 模块的 `module.disabled` 当作正常关闭并清除旧状态；桥接或其他真实读取异常继续展示。发布候选的 Minecraft 摘除由独立生成器处理，不把本机专用入口带进镜像。
- 审计和分层测试改用两树通用的插件路径、合成角色卡和示例配置；身份断言用虚构号码，避免在发布脱敏后断言漂移。
- **方案比较**：业务失败只检查 HTTP 状态成本最低但仍把 HTTP 200 的 `{ok:false}` 吞掉；在共享 API 包装器统一兜底会改变所有调用方语义。选择在状态栏动作边界检查 `ok` 并结构化显示、只对有部分写入风险的配置提前校验；并发记忆则使用现有维护锁内重读而不是另建存储层。这样触及面小，能用失败分支断言，回滚为恢复此提交即可。
- **回滚**：恢复本 case 涉及的实现、测试、分层清单与客户端构建产物；源仓可用 `git revert <本地提交>` 回滚。镜像同步前已有 `_backups/surfcore-x-before-audit-sync-20261219-123749`，不需要改版本或远端状态。

## 验证

- 自动化：提交 `035e2cba829aa11bccae96437e6173edc9db742b` 对应的隔离候选树通过 `npm.cmd run test:audit`（94/94）、`npm.cmd run test:regressions`、`npm.cmd test`（31 个测试文件：unit 3/3、contract 27/27、e2e 1/1）及 `npm.cmd --prefix plugins/surfcore test`；`node plugins/surfcore/scripts/build-client.mjs --check` 与 `check-forbidden.mjs` 通过。实际发布镜像的 regressions、31 文件、插件测试、构建一致性和禁止项也通过；实际镜像 audit 为 93/94，唯一失败是保留的旧 `release/install-manifest.json` 仍列出已从镜像删除的 `scripts/fixtures/console.before.html`、`scripts/test-slang-learn.mjs`、`src/slang-learner.js`。该清单 SHA256 与同步前备份相同，按发布纪律留给发布会话在确定版本/HEAD 后重建，故不把本次镜像 audit 记作全绿。
- 失败路径：平台停止回归断言 `pet.skipped === true`、标题栏停止幂等、关闭开关时重启返回 `QQ_START_DISABLED` 且有下一步；记忆 API 回归断言无效输入有非空 `code/hint` 且原文件仍保留。
- 构建契约：`node plugins/SurfCore-X/scripts/build-client.mjs --check`。
- 发布镜像：同步前备份为 `_backups/surfcore-x-before-audit-sync-20261219-123749`；隔离候选树与实际镜像（排除 `.git`、`release`、`node_modules`、`state`、`config.json`）749 个文件逐一 SHA256 一致，无多/少/内容差异。镜像 `.git` 和旧 `release/install-manifest.json` 均保留；配置、状态和临时依赖未同步，测试结束已移除临时 `node_modules` junction。
- 隐私：`node scripts/privacy-scan.mjs --tracked-only --strict --json` 扫描 1036 个跟踪文件，报告 89 条命中、0 条扫描不完整；因发布树没有私有 `privacy-rules.json`，使用内置默认规则。将全部命中行与提交 diff 的新增行范围比对，新增行命中 0 条；89 条为既有历史文档/夹具/规则示例及源码中的旧配置表达，因此全仓严格扫描仍为失败，未宣称通过。
- 未验证：真实 QQ、B站登录、语音服务及桌宠进程未启动；由隔离 VM/静态契约测试覆盖。

## 遗留 / 后续

- 发布会话需按 `docs/RELEASE.md` 现读状态，决定版本号并执行发布清单；本会话不改版本、不打 tag、不推送。
- 若未来移除旧 `pet` 兼容 ID，先确认旧客户端已迁移，再删除后端分支与回归。

## 发布交接块

改了哪些文件：状态栏/配置/记忆/QQ 扩展/平台停止实现，客户端分片和构建产物，测试与分层清单，新增本 case。

测过什么、结果如何：隔离候选树 audit 94/94、regressions、31 个分层测试文件、插件测试、构建检查与禁止项检查通过；发布镜像除旧安装清单导致的 audit 93/94 外，其余相同门禁通过。严格隐私扫描 89 条既有命中/新增行命中 0；详见本 case「验证」。

建议 patch 还是 minor：patch。

改动层级：实现层和接口错误反馈层；旧 `pet` 停止 ID 向后兼容并返回成功跳过。

失败路径：设置页展示 code/error/hint；停止和记忆 API 失败分支有回归断言。

还有什么没验证：发布会话需重新生成安装清单并验证实际归档（清单仍引用 3 个已删除文件）；严格隐私扫描的 89 条全仓历史命中仍未逐条消除/白名单化。真实外部服务与 DSH 实时加载也未启动验证。
