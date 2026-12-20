# 内置 LLBot 底座（第三方，GPL-2.0）

本目录随 SurfCore-X 桌面版一起分发 **LLBot（LuckyLilliaBot）v9.0.13 的 CLI 发行包**，
用来免去用户手工安装 / 启动 LLBot。SurfCore-X 只做进程生命周期管理（解析路径、拉起、
探活、停止、读日志），不改 LLBot 本身的代码。

## 来源与许可

- 上游项目：<https://github.com/LuckyLilliaDev/LuckyLilliaBot>，版本 **9.0.13**
  （`cli/bin/llbot/package.json`：`name: llonebot-dist`，`version: 9.0.13`）。
- 许可：**GPL-2.0**。上游 `LICENSE` 原文见同目录 [`LICENSE`](./LICENSE)（下载自上游仓库默认分支）。
- `cli/` 目录为上游 `v9.0.13` CLI 发行包的整包：`LuckyLillia.cmd`、`bin/c3c85867a.exe`、
  `bin/llbot/*`（含 `node_modules/`、`webui/`、`chunks/` 等），共 341 个文件。
- 未包含任何运行期数据：没有 `data/`、`logs/`、`instances/`、数据库或用户配置；
  数据目录由程序首次启动时在 `<数据根>/state/llbot/data/` 下生成。
- `cli/` 内的第三方依赖保留各自的 `package.json` / `LICENSE`，不上改其许可声明。
- 修改 LLBot 源码后分发需遵守 GPL-2.0（提供对应源码）；当前分发的是未修改的上游 CLI 包。

## 本程序如何使用它

- 启动：`<runtime/node/node.exe> <cli>/bin/llbot/llbot.js --webui-port <端口>`（不经 `cmd`，不弹窗；
  `LuckyLillia.cmd` 与 `c3c85867a.exe` 仅作为上游原包的一部分保留）。
- 工作目录：`<数据根>/state/llbot`（LLBot 会在 cwd 下建 `data/`，所以数据落在
  `<数据根>/state/llbot/data/`，**不会**写到仓库根或安装根）。
- WebUI：默认只监听 `127.0.0.1`，首选端口 `3080`（`qq.llbot.webuiPort` 可改；被占用时管理器会顺序
  探测后续 20 个端口并记录实际端口）。
- 生命周期状态与日志：`<数据根>/state/llbot-desktop.json`（PID、端口、owned 标记、lastFailure）、
  `<数据根>/state/llbot/logs/host-llbot.log`（stdout/stderr 合并，上限 1 MB，读取时脱敏）。
- 管理器实现：`desktop/host/llbot.mjs`；宿主 API：`/dsh-surfcore/api/desktop/llbot/{status,start,stop,restart,logs}`。

## 插件与 QQ 登录（不在本目录内）

- **OneBot 11 插件（`@luckylillia-dev/plugin-onebot11`）与 NT Protocol 插件
  （`@luckylillia-dev/plugin-nt-protocol`）不随包分发**：它们是 LLBot 市场里的独立插件
  （安装包分别约 1.8 MB / 145 MB，且 NT Protocol 依赖原生模块与在线安装流程），
  上游包内也没有。首次启动后状态里会如实报 `plugins.onebot11:false` / `plugins.ntProtocol:false`，
  并提示「插件未安装」与下一步。
- 安装方式：打开内置 LLBot 的 WebUI（状态里的 `webuiUrl`）→ 插件市场 → 安装并启用
  **OneBot 11** 与 **NT Protocol** 插件，配置其 HTTP / WebSocket 端点。
- **QQ 登录需要 Auth Token**：在官方 QQ 客户端完成登录后，按插件要求填写；本程序不提供、
  也不伪造免登录流程。
- 外部 LLBot / OneBot 11 后端仍然兼容：`qq.backend` 仍可为 `legacy-snowluma`、
  `external-onebot`、`mock` 等，现有用户配置不会被自动迁移。
