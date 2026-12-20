# ⚠️ 开发版本声明：SurfCore-X 仍处于开发阶段

> [!WARNING]
> **本仓库 `app` 分支当前仍是开发版本（`3.0.0`），并非稳定版。** 功能、接口、配置和打包方式都可能继续调整，请仅用于测试与体验；稳定使用请等待后续正式发布。

# SurfCore-X

> **基于SurfCore开发的模块化QQ养鱼终端。**

[English](README.en.md) ｜ [更新日志](CHANGELOG.md) ｜ [模块系统](docs/guides/MODULES.md) ｜ [数据与配置](docs/guides/DATA-AND-CONFIG.md) ｜ [文档索引](docs/README.md)

SurfCore-X 是基于 [SurfCore](https://github.com/Mieksido/surfcore)（MIT）的非官方分支。从 3.0.0 起，主推形态是**独立的 Windows 桌面应用**：由 Electron 打开控制台，进程内宿主负责配置、QQ 桥接、模块和个人化，无需先安装 DSH。

| 项 | 值 |
| --- | --- |
| 版本 | `3.0.0` |
| 形态 | Windows x64 便携桌面应用（Electron 45.8.2 + 内置 Node 22 运行时） |
| 许可 | MIT（见 [LICENSE](LICENSE)） |
| 当前默认分支 | `app`（独立桌面应用，仍在开发） |
| 旧插件分支 | `plugin`（DSH 插件版，已停止维护，保留作历史参考） |

---

## 3.0.0 一览

- **独立桌面控制台**：`SurfCore-X.exe` 单实例启动，自带宿主服务与页内浏览器；不需要 DSH 插件，也不依赖 DSH 才能打开界面。
- **四个顶层页签**：主页面 / 人格 / QQ 桥接 / 设置。主页面放仪表盘、快捷开关与可拖拽卡片；人格页集中管理角色与目的；设置页放功能设置、模块配置和个性化。
- **内置 LLBot v9.0.13 底座**：新配置默认使用 `llbot` 后端，随包附带 LLBot CLI，可自动拉起、停止、重启、打开 WebUI、查看日志，并在退出时停掉本程序拉起的实例。
- **外观个性化**：亮色 / 暗色 / 跟随系统；`minimal`、`acrylic`、`liquid` 三套材质预设；自定义主题色与增强色；动画程度 0–100%；网格吸附 24–240px 与分区缩进 1–300%。外观和布局跨启动保存。
- **Tidal X（潮汐 X）标识**：新的窗口顶栏标识、favicon、应用图标与 `SurfCore-X.exe` 图标（7 帧 ICO）。
- **模块化架构**：核心只保留 QQ 收发、身份、会话、配置与路由闸门；语音、B站、记忆、QQ 拓展等能力全部是可装卸模块，每个模块可以自带配置表单、路由、工具、事件与定时任务。
- **实验性内容**：`minecraft` 模块是作者自用的实验模块，已知存在较多 bug，默认关闭且不保证可用；详见下方「模块」。
- **QQ 桥接页**：内置 LLBot 生命周期管理、插件安装与登录提示、日志入口；同时保留 SnowLuma 与外部 OneBot 11 等可选后端。

---

## 快速开始（便携版）

> 当前 GitHub Release 只发布源码标签，**暂未上传便携包附件**。请按下文「构建便携包」在本地生成，或向维护者获取已构建的整包。

1. 解压整个 `SurfCore-X-3.0.0-win-x64` 文件夹（不要在压缩包预览里直接运行）。
2. 双击 `SurfCore-X.exe`（或 `SurfCore-X.bat`）启动桌面控制台。首次启动会把 `config.example.json` 复制为 `config.json`，并创建空的配置/状态目录。
3. 进入「QQ 桥接」页：
   - 新装默认后端是**内置 LLBot**，宿主会自动拉起它；点击「打开 WebUI」进入 LLBot 管理页面。
   - 在 LLBot 的插件市场安装并启用 **OneBot 11** 或 **NT Protocol** 插件（它们不随本程序分发）。
   - QQ 登录在**官方 QQ 客户端**完成，再按插件提示填写 Auth Token；本程序不会伪造免登录，也不会代填验证码。
   - 在插件/配置里设置白名单群与私聊，保存后按提示重启 QQ 桥接。
4. 回到主页面用顶部快捷开关启停各模块；在「人格」页填写角色与目的；在「设置 → 个性化」调整颜色、材质与动画；在「设置 → 模块配置」管理模块。

数据都在当前文件夹的 `resources/app/` 下（`config.json`、`state/`、`roles/`、`characters/` 等），换电脑时连同整个文件夹一起带走即可。

> 关闭窗口即退出桌面控制台；已启动的 QQ 桥接进程可能在后台继续运行，需要完全停止时请在界面里停止它。

---

## QQ 后端

| 后端 | 说明 |
| --- | --- |
| `llbot`（默认） | 使用随包内置的 LLBot v9.0.13 CLI 底座，由宿主管理生命周期。数据在 `state/llbot/data`，日志在 `state/llbot/logs/`。OneBot 11 / NT Protocol 插件需在 LLBot WebUI 中安装。 |
| `legacy-snowluma` | 可选的 SnowLuma 兼容后端，需本机自行安装 SnowLuma（不随包分发）；只管理本程序拉起的进程。旧配置若使用该后端，不会被自动迁移。 |
| `external-onebot` | 连接自行部署的 OneBot 11 服务；连接失败时会给出错误码与下一步提示。 |
| `mock` | 仅用于离线开发与测试，不会连接真实 QQ。 |

新装默认配置：

```json
{
  "qq": {
    "backend": "llbot",
    "enabled": true,
    "llbot": {
      "autoStart": true,
      "webuiPort": 3080
    }
  }
}
```

- `qq.llbot.webuiPort` 默认 `3080`；被占用时会自动顺延探测后续端口（最多 20 个）。
- 自动拉起可在 `config.json` 中把 `qq.llbot.autoStart` 设为 `false`；设置环境变量 `SURFCORE_SKIP_AUTOSTART=1` 可跳过全部后端的自动拉起。
- 在「QQ 桥接」页切换后端并保存后，需要重启 QQ 桥接才会生效。
- 凭据只保存在本机文件中，界面与日志会对密钥做脱敏；不要把 `config.json` 或 `state/` 上传到公开仓库。

---

## 四页签与个性化

- **主页面**：仪表盘卡片、服务状态、快捷开关（Pills）；卡片支持拖拽、缩放、隐藏与网格吸附。
- **人格**：统一管理角色（character/role）与长期目的，对应文件保存在数据目录的 `roles/`、`characters/` 等位置。
- **QQ 桥接**：按 `qq.backend` 显示对应面板——内置 LLBot 生命周期、SnowLuma 管理页或外部 OneBot 横幅；包含日志、插件与登录提示。
- **设置**：功能设置（含各模块配置）与个性化。个性化支持：
  - 颜色模式：跟随系统 / 亮色 / 暗色；
  - 材质预设：`minimal` / `acrylic` / `liquid`；
  - 自定义主题色、增强色；
  - 动画程度 0–100%（默认 65，分关闭/低/中/高/极高；系统启用“减少动态效果”时停止动画）；
  - 网格大小 24–240px、分区缩进 1–300%。

外观与布局写入 `state/desktop-ui-state.json`，并保留本地存储兜底；修改外观不会覆盖已有布局。

---

## 模块

内置模块位于 `plugins/SurfCore-X/modules/builtin/`，均可启用/停用（内置模块只能停用，不能从源码中删除文件）：

| 模块 | 默认 | 作用 |
| --- | --- | --- |
| `voice` | 开 | QQ 语音合成与语音库、字数/频率限制（需本地 TTS 引擎） |
| `bili` | 开 | B站搜索、字幕、视频解读、动态、评论/直播弹幕等工具与观看历史 |
| `memory` | 开 | 长期印象、轻量记忆、记忆卡导出与清理 |
| `qq-extra` | 开 | QQ 动态、群管理（禁言/踢人/名片/入群申请）、资料与好友 |
| `minecraft` | 关 | **自用/实验性模块**：Minecraft 状态查询与操控；已知存在较多 bug，不保证可用，需额外配置 `mc-mcp` 与游戏服务器 |

模块能力包括：`manifest.json` 配置表单与页面分组、`ctx.route` 路由、`ctx.registerTool` 工具、事件订阅、`ctx.every` 定时任务、按目录安装/卸载与热重载。停用模块后，对应路由与工具会被守卫拒绝并返回结构化错误，不会静默失败。

> [!NOTE]
> `minecraft` 是作者个人自用、仍在实验的内容，已知有较多 bug；它虽然随源码存在，但默认关闭，也不在稳定可用功能的承诺范围内。其它模块也可能受本地服务、账号登录或上游接口变化影响，界面会尽量给出失败原因与下一步。

安装第三方模块：设置 → 模块配置 → 从目录安装（选择包含 `manifest.json` 的目录）。开发细节见 [模块系统](docs/guides/MODULES.md)。

---

## 从源码运行

环境要求：Windows 10/11 x64、Node.js **22.13+**（x64）、npm。

```bash
git clone -b app https://github.com/3r1kachan/SurfCore-X.git
cd SurfCore-X
npm install
cd desktop
npm install
npm start
```

`npm start` 会先构建渲染包（`desktop/scripts/build-renderer.mjs`），再启动 Electron。只想启动已构建好的界面时可执行 `npm run start:only`。

根目录的 `npm install` 会安装宿主与模块依赖；`@snowluma/sdk`、`@snowluma/mcp` 是可选依赖，不需要 SnowLuma 时安装失败也不会阻止桌面端启动。`desktop/npm install` 会下载 Electron 45.8.2 与 esbuild。

---

## 构建便携包

在仓库根目录执行：

```bash
npm install
cd desktop && npm install && cd ..
# 准备随包 Node：下载 Node 22 win-x64 zip，把 node.exe 等摊平解压到 desktop/runtime/node/
node scripts/build-portable.mjs
```

构建脚本会：

1. 构建 `desktop/renderer` 渲染包；
2. 检查 Electron 运行时、随包 Node、品牌图标与内置 LLBot 底座；
3. 以白名单方式拷贝应用负载到 `dist/portable/SurfCore-X-3.0.0-win-x64/`；
4. 写入 `SurfCore-X.exe` 图标（`scripts/patch-exe-icon.mjs`，校验 7 帧）；
5. 打包为 `dist/SurfCore-X-3.0.0-win-x64.zip`。

便携包**不会**包含个人 `config.json`、`state/`（含聊天/桥接数据）、`characters/`、`memory/`、日志或 LLBot 运行数据；这些内容只会在首次启动或使用过程中于用户自己的目录生成。

---

## 测试

```bash
npm run test:audit         # 全量脚本审计
npm run test:regressions   # 回归测试
npm run test:version       # 版本一致性（根 package / 插件 package / README / CHANGELOG）
```

3.0.0 收尾时的全量审计为 **124/124 scripts passed**（exit 0）。其中与桌面端直接相关的套件包括 `test-desktop-llbot`、`test-qqbridge-llbot-ui`、`test-desktop-appearance`、`test-desktop-ui-state`、`test-renderer-grid-snap`、`test-desktop-qqbridge-shell` 等。未验证范围（真实 Electron 点击、真实 QQ 登录与消息收发、真实 LLBot 插件运行）请以发布说明为准。

---

## 仓库分支与版本

- **`app`（默认分支）**：3.0.0 独立桌面应用与模块化宿主，当前仍在开发。
- **`plugin`**：旧的 DSH 插件版，已停止更新与维护；仅保留历史提交与停更说明，日常使用请切到 `app`。
- **`v3.0.0` Release**：指向 3.0.0 的源码标签（source-only，无附件）。详见 [Releases](https://github.com/3r1kachan/SurfCore-X/releases/tag/v3.0.0)。
- 版权与来源：本项目是 SurfCore 的非官方分支；上游 SurfCore 采用 MIT。内置的 LLBot v9.0.13 CLI 底座遵循 GPL-2.0（见 `desktop/vendor/llbot/LICENSE` 与 `desktop/vendor/llbot/README.md`）。其它第三方组件以各自包内的许可为准。

---

## 文档

- [更新日志](CHANGELOG.md)
- [文档索引](docs/README.md)
- [模块系统](docs/guides/MODULES.md)
- [数据与配置](docs/guides/DATA-AND-CONFIG.md)
- [已知问题与排查](docs/PITFALLS.md)
- [变更案例与完整逻辑](docs/cases/)

> 本仓库中的 `app` 分支仍在开发中；如文档与界面不一致，请以界面实际提示与 `CHANGELOG.md` 为准，并欢迎反馈问题。
