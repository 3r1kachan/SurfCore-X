# 2026-12-12 · 阶段 4 第二刀：前端 6889 行切成 21 片语义化源码

## 1. 现象

`plugins/SurfCore-X/lib/client.js` 是 **6889 行 / 503 KB 的单文件**，DSH 的客户端模块加载器只加载
`exports["./client"]` 指向的**一个文件**，`require` 只解析宿主声明的 external（`react` 等）、**不支持相对路径**
（见 `docs/HANDOFF.md:2429`）。所以「像后端那样拆成多个 ESM 模块」这条路走不通，但一个文件里塞着
14 个 tab + 30 多个控件，谁改谁踩雷。

## 2. 链路

```
dev 改 lib/client/parts/*.js
  ↓ node scripts/build-client.mjs
lib/client.js（构建产物，DSH 加载这个）
  ↓ git add/commit（发布树 _publish/surfcore-x）
GitHub 仓库
```

`verify-refactor.mjs` 里有一段「前端构建一致性」：`build-client.mjs --check` 不一致就整体失败，
所以任何人手改 `client.js`（而不改 parts）都会被门禁挡住。

## 3. 机制（为什么是「分片 + 拼回」而不是真模块）

- 宿主加载器：`dsh` 的客户端 entry 只接受单文件；`require(PATH)` 在 VM 里被重写成宿主 external 表，
  相对路径直接 `Cannot find module`。
- 因此唯一能做到「文件小、可并行改、又能被加载」的办法是**构建期拼装**：源码放在
  `lib/client/parts/`（片段，不含 import/export），`manifest.json` 定顺序，`build-client.mjs` 拼回。
- 片段之间是**同一作用域**（都在 client 的 factory 闭包内），所以不能有重复的顶层 `const`/`function`——
  拼装顺序即执行顺序，这也是切点必须落在函数/语句边界的原因。

## 4. 爆炸半径

- 影响面：前端**全部** 14 个 tab（一份文件拼错就整页白屏）。
- 读者：`build-client.mjs`、`verify-refactor.mjs`、`_make-publish.mjs` 三个脚本 + 所有改 UI 的人。
- 不变式：拼出来的 `client.js` 必须与改之前**逐字节相同**（sha `80ca7cb7aa1a`），否则就不是「拆分」而是「重写」。

## 5. 取舍

| 路线 | 收益 | 成本/风险 | 结论 |
| --- | --- | --- | --- |
| A. 真多模块（`import './x.js'`） | 最干净 | 客户端加载器不支持相对路径，**不可行** | 放弃（除非自己写 loader 注入） |
| B. 运行期 `new Function` 加载子文件 | 不用构建 | 源文件仍得单文件打包，且 CSP/审查更难 | 放弃 |
| C. 源码分片 + 构建拼回（选中） | 文件 ≤400 行、可并行改、`--check` 可卡 | 需要 manifest 与构建脚本；切点不能在语句中间 | 采用 |

切点策略：优先「空行 + 下一行缩进 ≤4」（语句边界），退化「任意空行」，最后才硬切。
**硬切也安全**，因为片段永远只按顺序拼回去，不单独加载。

## 6. 生效与重启

- 改前端 → `node scripts/build-client.mjs` → **重启 DSH**（客户端在启动时加载 `client.js`），
  浏览器强刷一次可见新界面。
- 只改 parts 不重建 = 界面不变（这是最容易踩的坑，`--check` 就是为此存在）。

## 7. 验证

```bash
node plugins/SurfCore-X/scripts/build-client.mjs --check   # 应输出「client.js 与 parts 一致（6889 行，21 段）」
node scripts/verify-refactor.mjs                           # 17 通过 / 0 失败
node E:/项目（DeepSeek Harness）/001/_dev/_feature-probe.mjs D:/才不是大肥鱼/surfcore   # 五个模块路由全 200
```

实测：`node --check` 0 问题、`verify-refactor` 17/17、前端一致性通过、双库一致、
发布树重建后 21 片语义名且 `--check` 通过（发布版 6888 行，比 dev 少一行 `["mc","Minecraft"],`）。

## 8. 回滚

```bash
cd D:/才不是大肥鱼/surfcore
# 备份里取回旧的 lib/client.js 与 parts
cp _backups/refactor-2026-12-12T01-51-53/... lib/client.js
```

更简单的回滚：`git revert` 发布树里那一个提交（parts + client.js 同提交，回到单文件前的状态）。
