# 2026-12-11 阶段 2-4/2-5：唤醒设置、群分层抽成服务

## 现象
`plugins/surfcore/lib/index.js` 3856 行，HTTP handler 与装配代码混在一个文件里；改一处业务要点就得滚 3000 行。

## 根因
早期把「内核 = 所有 handler」当成结构，没有分层；随着功能加到 15 个 tab，内核变成巨型文件。

## 修法（本步）
1. `handleWakeSettings`（44 行）→ `plugins/surfcore/lib/services/wake-config.js` 的 `createWakeConfigService(deps)`，依赖按名注入：`callBridge / readBody / readQqConfig / saveQqConfig / restartBridge / currentDshUrl / json`。
2. `handleGroupPolicy`（56 行）→ `plugins/surfcore/lib/services/group-policy.js` 的 `createGroupPolicyService(deps)`，依赖：`json / callBridge / readBody / readQqConfig / saveQqConfig`。
3. 内核只留一行装配：`const { handleWakeSettings } = createWakeConfigService({ … });`。
4. 工厂里统一做「缺依赖就抛」，避免以后有人少注入一个参数、运行时才 500。

## 验证
- `node --check` 两个新文件 + 内核：全过。
- `node scripts/verify-refactor.mjs`：语法/JSON 问题 0、内核体积门禁通过、**17/17 测试**、`test-modules` 22 项、`test-modules-route` 9 项（随 verify 一起跑）。
- 内核行数：3642 → 3602 → **3548**（本阶段累计 3856 → 3548，-308 行）。

## 回滚
`git revert` 本提交即可；两个 service 文件是新增，无副作用。

## 残余
- `handleDiagnostics`（218 行、53 个自由变量、含跨函数共享的 `installJob`）仍未抽，计划由阶段 5 的「模块自报 + 内核汇总」替代。
- `index.js` 里还有 6 个 40–100 行的 handler 可继续抽（bridge / services / persona / purpose / characters / mode）。
