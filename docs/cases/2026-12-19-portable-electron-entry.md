# 便携包 exe 启动报 ERR_MODULE_NOT_FOUND index.js

## 现象

- 用户双击便携版 `E:\SurfCore-X-3.0.0-win-x64\SurfCore-X.exe`，弹 Electron 主进程错误框：
  `Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'E:\SurfCore-X-3.0.0-win-x64\resources\app\index.js' imported from E:\SurfCore-X-3.0.0-win-x64\`。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 / DSH 版本 | Windows 11 / 0.2.1-rc.2 |
| SurfCore-X 版本 | 3.0.0 |
| 安装方式 | 便携整包 `E:\SurfCore-X-3.0.0-win-x64`（Electron 壳 + 插件） |

## 根因

- `scripts/build-portable.mjs`：先生成了 Electron 壳用的 `resources/app/package.json`（`main: "main.cjs"`），随后又把仓库根 `package.json`（`type:"module"`、**没有 `main` 字段**）拷到同一个 `resources/app/package.json`，把壳的入口声明覆盖掉了。Electron 读不到 `main` 就默认找 `index.js`，包里没有 index.js → `ERR_MODULE_NOT_FOUND`。
- 为什么之前没发现：便携包只做了 `--version`/文件核对，没真正启动窗口；`--version` 走 Node 分支不会触发 Electron 入口解析。

## 完整逻辑（给用户看的那一遍）

- **链路**：`build-portable.mjs` step 5 生成 `resources/app/package.json`（壳）→ 后面 `for (const f of [...'package.json'...])` 用仓库根同名文件覆盖它 → 打包完成。运行时 `SurfCore-X.exe`（Electron）读 `resources/app/package.json` 的 `main`，没有则回落 `index.js`。
- **机制**：同一个路径被两个作者（打包脚本生成的壳 JSON vs 根仓库元数据 JSON）写两次，后写覆盖前写；两份文件语义不同（壳要 `main`，根仓库是插件工程元数据）。
- **爆炸半径**：仅便携包 exe 启动失败（报错弹窗=1，不静默、不丢数据）；dev 运行与 D 目录副本不受影响（它们直接跑 desktop/main.cjs）。
- **取舍**：A 把根 package.json 从拷贝清单里去掉（选它，最小、语义正确）；B 调整顺序把壳 JSON 放最后写（也行但仍有覆盖隐患）；C 把 main.cjs 改名 index.js（治标，还会被根包的 `type:"module"` 影响）。
- **生效与重启**：只影响后续打包；已生成的 E 副本手工写入壳 package.json 后即可启动。

## 修法

- `scripts/build-portable.mjs`：拷贝清单去掉 `package.json`，并删掉针对根包 description 的 sanitize 段（壳 JSON 本身已是中性描述）；保留 `package-lock.json`/README/LICENSE。
- 现有 E 副本：将 `resources/app/package.json` 重写为壳 JSON `{name:"surfcore-x-desktop", productName:"SurfCore-X", version:"3.0.0", description:"SurfCore-X 独立桌面控制台", main:"main.cjs", private:true}`。

## 验证

- `SurfCore-X.exe --version` 退出正常；去掉 shell 的 `ELECTRON_RUN_AS_NODE=1` 后启动，进程存活，窗口标题 `SurfCore-X · 桌面控制台`（已手工启动一次验证，留在桌面）。
- 注：本机执行环境自带 `ELECTRON_RUN_AS_NODE=1`，会导致 Electron 以 Node 模式跑而直接退出；真实双击不受影响。

## 交接块（给发布会话）

- 改了哪些文件：`scripts/build-portable.mjs`；E 测试副本 `resources/app/package.json`；本 case 文档 + README 索引。
- 测过什么、结果：launch 后窗口存活（title `SurfCore-X · 桌面控制台`）；`--version` 正常。
- 建议层级：patch（不 bump 版本）；实现层，无接口变更。
- case 文档路径：`docs/cases/2026-12-19-portable-electron-entry.md`。
- 完整逻辑与爆炸半径：见上（仅便携包入口被根包覆盖；不碰用户数据/密钥）。
- 失败路径：入口缺失时 Electron 弹主进程错误框（含模块路径），无自动恢复；修法已写入打包脚本。
- 还没验证：未重新跑整包 build 验证新脚本输出（手工修了 E 副本）；D 运行副本不需要此项。
