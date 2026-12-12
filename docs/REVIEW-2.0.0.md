# 2.0.0 外部复核材料（给复核者的一页纸）

> 复核目标：判断这次大改**能不能发**。发布动作（tag / release）在复核通过前不会做。
> 代码基线：发布树 `E:\项目（DeepSeek Harness）\001\_publish\surfcore-x`，HEAD `4c54511`；与开发副本 `_dev/surfcore`、主仓库 `D:\SurfCore-X\surfcore` 三处关键文件 SHA256 已对齐。

## 1. 先跑这两条，30 秒

```bash
# 一条命令跑完全流程（同步 → 重建 → verify → test → 三方一致），exit 0 = 可以发
node "E:\项目（DeepSeek Harness）\001\_dev\_preflight.cjs"

# 或者只跑结构门禁（不需要联网）
npm run verify
# 期望：语法/JSON 0；内核体积门禁通过；前端构建一致；21 个测试全过；禁止项 0 处

# 三层测试
npm test
# 期望：unit 3/3   contract 19/19   e2e 1/1 → 23 个测试文件全绿
```

发布树里跑需要临时依赖：`cmd /c mklink /J node_modules D:\SurfCore-X\surfcore\node_modules`（跑完 `rmdir node_modules`，别提交）。

## 2. 重点看这五处（按风险从高到低）

| # | 位置 | 为什么值得看 | 本次怎么改的 |
| --- | --- | --- | --- |
| 1 | `src/runtime/main.js`（8604 行） | `main()` 整块搬出 `bridge.js`，唯一改动是**位置**；若启动顺序被破坏，会表现为「桥接连不上 / 消息不进会话」 | 代码一字未改，只做了 import/export 与可变状态（`modelCatalogInFlight` 改顶层 `let`）处理 |
| 2 | `src/bridge/console.js`（5048 行） | 控制台 297 个依赖走 getter；任何未绑定名字会在**第一次调 `startConsoleServer()`** 时就炸 | 依赖显式化 + 机器扫描 + 落盘探针剔除 46 个局部变量误判 |
| 3 | `config.json` 迁移 `plugins/SurfCore-X/lib/config/migrate.js` | 首次读取会**写回**配置；写错就是用户配置被改 | 只做加法（补 `modules`、把 `shared` 归一成布尔）、幂等、迁移前备份 `state/backups/pre-migrate-*.json`、入参不做就地修改（有单测） |
| 4 | `src/runtime/main.js:1269-1272` 的 `sharedMode()` 守卫 | 共享会话模式下若仍做重复 session 去重，会**每次重启清空所有会话映射** | 审计变成 `sharedMode() ? {duplicates:[],removed:[]} : dedupeSessionMappings(...)` |
| 5 | `lib/http-guard.js` 的 `json()` | 4xx/5xx 的 `ok:false` 自动补 `hint`；写错会污染所有响应 | 只在「缺 hint」时追加，`e2e-7` 钉住「200 不许被塞」 |

## 3. 三处「有意为之」的差异（不是 bug）

1. **`src/bridge.js` 只剩 22 行**：入口只 `export { main }`。老代码 `require('../src/bridge.js')` 取 `main()` 仍可用，但**别再指望里面还有别的导出**。
2. **发布版比仓库版少一个模块**：`minecraft` 模块与 `mc-chat` preset 被 `_make-publish.mjs` 剔掉（作者自用）。所以测试写成「磁盘上有几个内置模块就认几个」，`e2e-3` 在两边都过。
3. **`package-lock.json` 里仍有 7 个 `1.1.0`**：那是第三方依赖的真实版本（`@standard-schema/spec`、`negotiator` 等），不是插件版本。插件版本只改根条目。

## 4. 已知未做（复核时不必报为缺陷）

- 真起桥接进程、真连 SnowLuma 的 e2e 没做（需要第三方专有运行时）。
- 模块仍是同进程执行：超时/熔断有，但同步死循环挡不住。
- `TODO/FIXME` 静态检查只提示不失败（当前 1 处，在 `check-forbidden.mjs` 自己的字符串里）。
- 上游 dev 分支（`kernel/` + `runtime/` 新架构）没有跟进；本版仍基于 `v0.8.9` 的旧架构。

## 5. 复核通过后要执行的（照抄即可）

```bash
cd "E:\项目（DeepSeek Harness）\001"
node _dev/_make-publish.mjs
cd _publish/surfcore-x
cmd /c mklink /J node_modules "D:\SurfCore-X\surfcore\node_modules"
npm run verify && npm test
cmd /c rmdir node_modules
git add -A && git commit -m "v2.0.0"
git tag -a v2.0.0 -m "SurfCore-X 2.0.0"
git push origin main --tags
# release 正文用 docs/RELEASE-2.0.0.md 全文
```

## 6. 复核意见请写在这里

- [ ] 可以发
- [ ] 有问题必须先修（列出：）
