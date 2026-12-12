# 2026-12-12 阶段 3：收件域搬出（handleIncoming 605 行）

## 1. 需求

`handleIncoming` 是「一条 QQ 消息进来之后发生的一切」：黑名单 / 白名单 / 身份识别 / 媒体解析 /
记忆收件箱 / 鱼群闸门 / 唤醒判定 / 角色与共享会话 / 投递。它是 `main()` 里最后一块大石头。

## 2. 为什么保留单函数

12 个阶段共享同一份 `st` 和同一批局部变量。硬切成十几个函数，每个函数都要接 8–15 个参数，
读起来比现在更难 —— 上游 0.8.9 在新架构里改成 `kernel/*` 多文件，但那是一次**整包重写**，
不是在不改逻辑的前提下拆分。所以这里只做一件事：把「依赖」显式化，函数体一字不改。

## 3. 机制：128 个依赖靠 getter，不是快照

- `src/bridge/incoming.js` 导出 `createIncomingDomain(deps)`，内部第一行
  `const { cfg, log, … } = deps;` —— **每次调用解构一次**。
- `bridge.js` 的 `incomingDeps` 用 128 个 getter 提供这些名字，所以 `currentMode` / `dshReady` /
  `sessionEpoch` 这类可变状态永远读到最新值，不会拿到「启动那一刻的快照」。
- 这一点必须用 getter：`cfg` 会在配置保存后被整体替换，若传值，收件域会拿着过期配置跑一整天。

## 4. 依赖是机器算的，所以踩了三个坑

依赖清单不是手写的（605 行里 200+ 个自由标识符，手抄必错），是脚本扫出来的：
`_gen-incoming-deps.cjs`（求自由标识符）→ `_deps-whitelist.cjs`（只保留 bridge.js 里真有声明的）。

1. **同名不同作用域**：`bridge.js:1844` 的 `const media = []` 在别的函数里，扫描误判成主域绑定 →
   运行时 `ReferenceError: media is not defined`。
2. **多行 import**：`isFishName` / `fishGuardReasonText` / `closureSuppressesWake` 来自跨行的
   `import { … } from`，第一版正则只认单行，漏了三个。
3. **模板字符串里的伪代码**：`n` 这种单字母名字来自内嵌的客户端源码字符串，根本不是绑定。

最后用 `_auto-drop-deps.cjs` 收敛：反复跑最小测试，谁抛 `ReferenceError: X is not defined` 就从
依赖里删掉 X，直到通过（删掉 `media`、`n` 两个）。**这不是猜** —— 真绑定不会抛 ReferenceError，
抛了就说明它属于函数内部局部变量。

## 5. 附带修的一个断言

`scripts/test-command-spam.mjs` 原本断言「`src/bridge.js` 里出现 `isSpamCommandText(plainContent)`」。
函数搬走后这个断言必然红，但**红得对**：它想守的是「短指令过滤确实接在收件流程上」，
不是「这行字在哪个文件里」。改成扫 `src/bridge.js` + `src/bridge/*.js` 全量源码，语义不变。

## 6. 验证

`node --check`（bridge + incoming）0；`verify-refactor` 语法/JSON 0 + 门禁过 + **17/17**；
`_feature-probe` 全部通过；双库 SHA256 一致，主仓库 `--fast` 2/2。

`src/bridge.js`：15420 → **14949 行**（阶段 3 累计 −2569，已降 17.6%）；`src/bridge/incoming.js` 756 行。

## 7. 回滚与残余

- 回滚：`git revert`，函数贴回 `main()`、删 128 个 getter 与 harness 注入。
- 残余：`main()` 里还剩 console 路由域（约 4790 行，最机械，下一步）与若干状态管理。
  **阶段 3 的闸门是 bridge.js ≤200 行**，那意味着 `main()` 本身也要肢解成装配器 —— 见 REFACTOR.md 阶段 3.5。
