# 2026-12-11 阶段 3-1：语音域搬出 `main()`（bridge 16893 行）

## 现象 / 动机

`src/bridge.js` 17349 行，`main()` 一个函数就占 15380 行（1917–17296）。任何一处改动都要在 1.7 万行里定位，
而且所有域共享同一个闭包作用域，既说不清边界，也没法单独测试。

## 链路

| 位置 | 角色 |
| --- | --- |
| `src/bridge.js` → `main()` | 唯一入口；原来语音的 16 个函数都长在这里 |
| `src/bridge/voice.js`（新） | `createVoiceDomain(deps)` 返回 11 个函数，`DEPS` 缺依赖直接抛错 |
| `scripts/audit-bridge-harness.mjs` | 用 `vm` 执行 bridge 源码、剥掉顶层 import，靠 context 注入绑定 |
| `scripts/verify-refactor.mjs` | 语法 + JSON + 17 条测试 + 内核体积门禁 |

## 机制（为什么这么切）

1. **选域标准**：语音域 16 个函数连续排布（2196–2663，468 行），且只依赖 5 个外部符号
   （`ROOT` `cfg` `getSocialV2State` `log` `saveSocialV2State`）。
2. **装配点必须晚于 `socialV2`**：`socialV2` 是 10235 行的 `const`，而装配块最初放在 2197 行 →
   `ReferenceError: Cannot access 'socialV2' before initialization`。函数声明提升，但装配调用不提升。
   最终把装配块移到 `socialV2` 声明之后（10230 行）。
3. **自动依赖分析会混进假依赖**：`bytes`、`content`、`socialV2`、`warnings` 在块里只是**对象键/字符串**，
   被误当成自由变量注入。真依赖只有 5 个。判据：`/^` 行首出现 `name:`、`'content-type'` 这类一律不算。
4. **VM 里顶层 import 被剥掉**：`audit-bridge-harness.mjs` 把 `import ...` 全删后 `runInContext`，
   新模块必须显式注入 —— 否则 `ReferenceError: createVoiceDomain is not defined`。
5. **相对路径要按新位置算**：`voice.js` 在 `src/bridge/` 下，`./send-voice-lib.js` 必须写成 `../send-voice-lib.js`。

## 爆炸半径

- 只动语音路径：`voiceCfg` / `synthesizeVoiceText` / `sendVoiceV2` / `voiceBudgetCheck` / `voiceTriggerBlock`。
- 不影响发送、唤醒、会话、HTTP 路由（装配点只解构赋值，不改变求值时机以外的语义）。
- 失败可见：`createVoiceDomain` 缺依赖时立即抛「voice 域缺少依赖：…」，而不是运行到一半才 undefined。

## 修法

- 新增 `src/bridge/voice.js`（`createVoiceDomain`，7 行 DEPS 校验 + 依赖解构）。
- `src/bridge.js`：删 468 行，加装配块（5 个依赖）+ 11 个名字的解构，共 −455 行。
- `scripts/audit-bridge-harness.mjs`：顶部 `import { createVoiceDomain } from '../src/bridge/voice.js';`
  并注入 context。

## 验证

```bash
node --check src/bridge.js && node --check src/bridge/voice.js   # 0 错
node scripts/verify-refactor.mjs                                  # 语法/JSON 0 问题，17/17 通过
```

- bridge：17349 → **16893** 行。
- 17 条测试含 `test-command-spam`（它通过 vm 跑 bridge，专门覆盖「import 被剥掉」这类问题）。

## 回滚

`git revert 96f8552`（单提交，含 harness 注入）。装配块与 voice.js 同生共死，不存在半拆状态。

## 残余

- `voice` 域内仍有 4 个函数引用 `voiceLastSentAt` / `voiceOwnerAt` / `voiceBudget*` 等 main 内状态，
  这些状态留在 main 里（跨域共享），靠 `getSocialV2State` + `saveSocialV2State` 读写；
  将来做 `ConversationStrategy` 时再考虑把状态也搬进域对象。
- `bytes` 这类格式化辅助若确实需要，后续单独抽 `lib/format.js`，不要从 main 里取。
