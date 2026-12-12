# 2026-12-11 阶段 3-4：贴纸读侧搬出 main()

## 现象

`src/bridge.js` 里贴纸域的读函数（`stickerEnabled` / `listStickersForV2` / `getStickerImageData` / `stickerMatchFor`）与写侧混在同一个 `main()` 里，占约 100 行，且读侧无状态写入——是最适合先搬的一层。

## 机制

- 三个活状态：`stickerEntries`（数组）、`stickerSyncedAt`、`stickerStoreWritable`。读函数只读它们，**不需要访问器对**；写侧才需要。
- 读函数被 `buildSystemPromptV2`、`sendStickerV2`、`handleSticker*` 等调用，全部是运行时调用，没有模块初始化期调用 → 可以用 `const` 解构别名替换原定义，不存在 TDZ 风险。

## 修法

1. 新增 `src/bridge/sticker-read.js`：`createStickerReaders({ getCfg, getStickers, syncStickerLibrary })`，内部只读；`syncStickerLibrary` 由 main 注入（读侧也会触发一次同步）。
2. `src/bridge.js`：删掉 4 个原函数，在 `lastForcedAgentStickerSync` 之后插入
   ```js
   const stickerReaders = createStickerReaders({ getCfg: () => cfg, getStickers: () => stickerEntries, syncStickerLibrary });
   const { stickerEnabled, listStickersForV2, getStickerImageData, stickerMatchFor } = stickerReaders;
   ```
   调用点一处不改。
3. `scripts/audit-bridge-harness.mjs`（vm 跑 bridge、剥掉顶层 import）：加 `import { createStickerReaders } from '../src/bridge/sticker-read.js';` 与 context 里的 `createStickerReaders,`。

## 验证

| 检查 | 结果 |
|---|---|
| `node --check` bridge / sticker-read / harness | 0 / 0 / 0 |
| `verify-refactor`（副本） | 语法 JSON 0、体积门禁过、**17/17** |
| `_feature-probe`（真装配） | 全部通过 |
| 主仓库 `verify-refactor` | 0 / 门禁过 / 17/17 |
| 双库 `bridge.js` SHA256 | 一致 |
| 4 个原函数残留 | 0 |

## 回滚

`git revert 7aec191`（真源）并 robocopy 回主仓库。

## 残余

写侧（`syncStickerLibrary` / `saveStickerStoreSafe` / `sendStickerV2` / `applyStickerNoteV2` / `setStickerRemarkV2` / `collectStickerV2`）仍在 `main()`，需要三个 `let` 的访问器对，见 `docs/refactor/bridge-domains.md` §4 第 1 条。
