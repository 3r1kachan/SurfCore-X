# 2026-12-11 阶段 2-6/2-7：桥接控制、服务状态抽成 services

## 修法
- `handleBridge`（138 行）→ `plugins/surfcore/lib/services/bridge-control.js` 的 `createBridgeControlService(deps)`，注入 19 项依赖（`json/callBridge/readBody/bridgeStatus/startBridge/restartBridge/normalizeSnowLumaInstall/snowLumaMissingReport/platformStartEnabled/currentDshUrl/launchSnowLuma/startSchedulerNow/runLaunchAction/scheduler/schedulerStatus/platformStartState/bridgeStaleReason/watchStartupCompletion/findSnowLumaInstall`）。
- `handleServices`（79 行）→ `plugins/surfcore/lib/services/services-status.js` 的 `createServicesStatusService(deps)`，注入 17 项（含 `SERVICE_DEFS/serviceById/serviceState/pidAlive/startLocalService/stopLocalService/fetchJsonShort/readJsonFileSafe/MC_AGENT_PID_FILE/snowlumaLaunchSpec/hideServiceWindowsNow`）。
- 两处都用同一套「依赖按名注入 + 缺依赖抛错」模式；注入对象都是引用传递，`scheduler`/`serviceState` 这类可变对象仍是同一份内存。

## 验证
- `node --check` 三个文件通过；`import()` 内核成功，导出仍是 `apply/default/inject/name`。
- `verify-refactor`：语法/JSON 0、体积门禁通过、**17/17 测试**。
- 内核：3548 → **3335** 行（阶段起点 3856，累计 **−521 行 / −13.5%**）。
- 依赖定义行号全部早于装配点（`handleBridge` 2717、`handleServices` 2629），无 TDZ 风险（逐个核对过）。

## 残余
- 内核还剩 6 个 40–100 行 handler（persona / purpose / characters / mode / memory / bili）与 218 行 `handleDiagnostics`；后者留给阶段 5「模块自报 + 内核汇总」。
