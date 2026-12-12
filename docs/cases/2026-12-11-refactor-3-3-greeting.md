# 2026-12-11 阶段 3-3：早间问候域搬出 `main()`

## 修法
- 新增 `src/bridge/greeting.js`：`createGreetingDomain(deps)`，从 `src/bridge.js` 的 `main()` 搬出 5 个函数（`readGreetingsState` / `writeGreetingsState` / `greetingFriendCheck` / `fireMorningGreeting` / `scheduleMorningGreeting`，约 166 行）。
- 活变量走 getter：`cfg` → `getCfg()`、`dshReady` → `isDshReady()`、`bot` → `getBot()`，避免热更新/重连后读到旧快照。
- `friendListCache` 随域内自持（全仓只有本域用）。
- `probeOneBotSendable`（24 行）**留在 `main()`**：探活是发消息前的公共前置，别的域也会用。
- `scripts/audit-bridge-harness.mjs` 补注入 `createGreetingDomain`（harness 用 vm 跑 bridge、剥掉顶层 import，新模块必须出现在注入上下文里，否则 `ReferenceError`）。

## 测试配合
- `scripts/test-outbox.mjs` 的「早安必须先探活」断言原来只读 `src/bridge.js`，代码搬走后成假红 → 改成把 `src/bridge.js` 与 `src/bridge/greeting.js` 拼起来匹配，断言语义不变。

## 验证
- `node --check` 两个文件通过；`verify-refactor`：语法/JSON 0、体积门禁过、**17/17**。
- `src/bridge.js`：16789 → **16628 行**（阶段 3 累计 −161；其中 voice −468、telemetry −102 之前已入账）。

## 踩坑
- 搬块时用「行号区间」切会**连带切走区间内的其他定义**（本次就把 `probeOneBotSendable` 一起搬走，导致 `test-outbox` 红、greeting 里重复声明）→ 搬之前先 `grep` 区间内所有 `^  function` 名，确认边界。
- 去缩进后的函数再插回 `main()` 时要**加回 2 空格缩进**（本次插成 0 缩进，语法合法但风格错乱，下轮修）。
