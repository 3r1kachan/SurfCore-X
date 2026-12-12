# 2026-12-11 阶段 2-8/2-9：角色卡、模式读接口抽成 services

## 修法
- `handlePersona`（99 行）→ `plugins/surfcore/lib/services/persona.js` 的 `createPersonaService(deps)`，注入 16 项（`json/readBody/readTextFile/safeBackupName/mtimeIso/resolvePersonaFile/backupFile/listBackups/BACKUP_DIR/activePersonaLayers/readCurrentCharacter/touchCharacter/scanText/writeTextAtomic/fs/path`）。
- `handleMode`（57 行）→ `plugins/surfcore/lib/services/mode.js` 的 `createModeService(deps)`，注入 12 项（`json/readBody/unwrapSchemaValue/ctx/path/QQ_STATE_DIR/readJson/writeJsonAtomic/pluginLog/readQqConfig/saveQqConfig/callBridge`）。
- `scripts/test-schema-volatile.mjs`：设置页读接口搬走后断言「`unwrapSchemaValue(raw.mode)`」找不到 → 断言不变，改成把 `lib/index.js` 与 `lib/services/mode.js` 两处源码拼起来再匹配（注释写清原因，避免以后又被当成假红）。

## 验证
- `node --check` 全过；`import()` 内核成功（`apply/default/inject/name`）。
- `verify-refactor`：语法/JSON 0、体积门禁通过、**17/17 测试**。
- 内核：3335 → **3183 行**；阶段累计 3856 → 3183（**−673 行 / −17.5%**）。

## 残余
- 还剩 `handleCharacters`（86）、`handlePurpose`（96）、`handleMemory`、`handleBili` 与 218 行 `handleDiagnostics`；`handleCharacters` 依赖 26 项（含 `switchCharacterEverywhere`/`archiveBridgeRuntimeState` 等内部函数），留到最后一起抽。
