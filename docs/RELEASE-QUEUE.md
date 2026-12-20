# 发布待办队列（编辑会话 → 发布会话）

> 用途：编辑会话每完成一批改动，在这里追加**一个带时间戳的批次**：覆盖到哪个提交、
> 改了哪些文件/功能、case 路径、建议版本、可直接复制的交接块。
> **发布会话从最上面的「待发布」批次复制**，不用翻 `git log`；发布完成后把标题改成「已发布 vX.Y.Z」。
>
> 触发：用户说「好了，总结这次的改动」之类的话时追加（规则见 AGENTS 1.6）。
> 没有进这张表的改动，不允许发布（见 [RELEASE.md](RELEASE.md) 第一节）。

---

## 待发布

### 批次 2026-12-20 16:30 · 内置 LLBot 底座、四页签人格页与 Tidal X 标识（待发布）
<!-- release-batch: start=2026-12-20T14:45+08:00 end=2026-12-20T16:30+08:00 commits=worktree -->

> 覆盖：`75c6080` 之后仍未提交的工作区改动（`commits=worktree`；在 2026-12-20 14:36 批次之上）。本批让 SurfCore-X 3.0.0 独立桌面版达到「基本可用」：① 按用户「把下好的底座移植一下就好了呀」（m22312）停掉自研 W2 原生协议（已隔离，无新要求不重启），把现成 **LLBot v9.0.13 CLI** 随包内置（GPL-2.0，`desktop/vendor/llbot/cli` 含 LICENSE/README，不带 data/logs）；宿主 `desktop/host/llbot.mjs` 自动拉起/停止/重启（仅 owned 进程、端口 3080+20 顺延、数据 `state/llbot/data`、状态 `state/llbot-desktop.json`、日志 `state/llbot/logs/host-llbot.log`、结构化错误），`/dsh-surfcore/api/desktop/llbot/{status,logs,start,stop,restart}` 同源 API；新装默认 `qq.backend:"llbot"`、`qq.enabled:true`、`autoStart:true`，旧配置仍兼容 `legacy-snowluma`；QQ 桥接页显示内置底座状态/启停/重启/打开 WebUI/插件与 Auth Token 真实提示（OneBot 11 与 NT Protocol 插件不随包，需 WebUI 插件市场安装并在官方 QQ 客户端登录）。② 顶栏四页签「主页面 / 人格 / QQ 桥接 / 设置」：人格页（角色/目的）位于主页面与 QQ 桥接之间；设置页移除陪伴/角色/目的，只保留功能设置/个性化及插件其它页；修复设置内 `.qbw-tabs`/`.qbw-body` 12px 边距、四页签滑块 `calc((100% - 15px) / 4)` 与页签动效速度变量。③ 新 Tidal X（潮汐 X）Logo：SVG 主标/图形标 + 7 帧多尺寸 ICO + 256/512 PNG + favicon，顶栏 `.sc-brand-mark`（`brand.js` data URL）、favicon、`BrowserWindow.icon`；新增 `scripts/build-branding.py` 与零依赖 `scripts/patch-exe-icon.mjs`，打包时把 ICO 嵌入 `SurfCore-X.exe` 并 `--check` 7 帧。④ 主页面/设置/个性化/模块均回归通过；测试同步补齐。⑤ 便携包重建并**仅同步 E 盘独立 app**（按用户 m22225 不再同步 D 盘旧插件目录；保留 E 用户 config/state）。

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 用户 m22312：「把下好的底座移植一下就好了呀…」；m22417 确认不再自写协议；m22468 要求把「陪伴」tab 删除；m22499 要求修设置内间隙/边距；m22514 要求把「角色」「目的」提到「人格页」并放在主页面与 QQ 桥接之间；m22519 要求新 Logo；m22535 要求用子智能体并行完成；m22225 明确独立 app 不再与旧 DSH 插件同步；m22020/m22028 动画滑块与任务缓存清理为前序要求。 |
| 修法 | `desktop/vendor/llbot/cli`（LLBot v9.0.13，341 文件 9,421,822 B，GPL-2.0）+ `desktop/host/llbot.mjs`（生命周期/端口/owned 校验/日志脱敏/状态文件/错误码）+ `desktop/host/server.mjs` `/desktop/llbot/*` 路由 + `desktop/main.cjs` 自动拉起与退出清理 + `config.example.json` 新装默认与 `src/runtime/helpers.js` 旧配置兼容；`desktop/renderer/qq-bridge/{backend.jsx,qq-backend.js}` 内置 LLBot 面板；`desktop/renderer/{main.jsx,brand.js,index.html}` 四页签+品牌+favicon+边距/滑块；`plugins/SurfCore-X/lib/client/parts/90-shell.js` 桌面端隐藏陪伴/角色/目的并将角色/目的提升为人格页子页签；`desktop/renderer/{appearance.js,personalization.jsx,index.html}`（前序批次已完成的动效滑块/主题色/个性化保留）；`desktop/branding/**`、`scripts/build-branding.py`、`scripts/patch-exe-icon.mjs`、`scripts/build-portable.mjs`（vendor/branding 校验+图标嵌入）；`scripts/test-desktop-llbot.mjs`、`scripts/test-desktop-branding.mjs`、`scripts/test-desktop-qqbridge-shell.mjs`、`scripts/test-client-parts.mjs`、`scripts/test-audit.mjs`；docs `README.md`/`README.en.md`/`CHANGELOG.md`/case/queue/handoff。完整逻辑见 case 的「完整逻辑（给用户看的那一遍）」。 |
| 门禁 | `node desktop/scripts/build-renderer.mjs` 成功（bundle 891.0kb）；`node scripts/test-desktop-llbot.mjs` 13/13；`test-desktop-qqbridge-shell`、`test-desktop-appearance`、`test-desktop-ui-state` 18、`test-qqbridge-model` 222、`test-qqbridge-ui-render`、`test-qqbridge-llbot-ui` 465、`test-client-parts` 22、`test-desktop-branding` 全部通过；全量 `node scripts/test-audit.mjs` → **`Audit suite: 124/124 scripts passed.`**（exit 0；日志 `%TEMP%\surfcore-audit-final.log`，收尾清理时删除）。 |
| 构建与同步 | `node scripts/build-portable.mjs` exit 0（2026-12-20 **16:24:58**）：`dist/SurfCore-X-3.0.0-win-x64.zip` **207,046,540 字节 / 6,185 条目**，顶层目录 `SurfCore-X-3.0.0-win-x64/`；zip 关键哈希：`resources/app/README.md` 31,017 B `2E494A31447F8CA1`、`README.en.md` 22,987 B `2DA20CDE666B7B9E`、`main.cjs` 14,916 B `ADC1BC6745C99725`、`config.example.json` 10,634 B `F6F81633EBF73E64`、`renderer/bundle.js` 912,432 B `1A4059E00EAE8F09`、`renderer/index.html` 81,718 B `D57D563B26909FB3`、`branding/icon.ico` 135,208 B `3E9A65010329BC09`、`vendor/llbot/LICENSE` 18,092 B `8177F97513213526`、`vendor/llbot/README.md` 3,237 B `89591D4E7276BB5D`、`cli/bin/llbot/llbot.js` 6,002 B `00BC123F0A1424DA`、`llbot-core.js` 958,948 B `8F34508D90CA19F6`、`host/llbot.mjs` 45,581 B `8256585A97E57B0F`、`host/server.mjs` 33,400 B `E79B86DFEAC0A3EA`、`scripts/test-audit.mjs` 16,689 B `D5485CF33F3F89CE`；zip 内 `vendor/llbot` 403 条目（无 data/logs），无 `config.json`/用户 state/characters/memory/roles/backups/bili/modules 文件（banned 0）；包内 exe 251,020,800 B，解包后 `patch-exe-icon --check` 7 帧通过。**只同步 E** `E:\SurfCore-X-3.0.0-win-x64`：dist app 5,309 文件中复制 372、未变 4,937、旧文件备份 17；根 exe 与 `使用说明.md` 也更新（根 bat 未变）；合计复制 374、备份 19、错误 0；备份目录 `C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-llbot-20261220-1626`；同步后 dist↔E 核对 5,309 文件 mismatch 0/missing 0；E 用户数据 baseline 71/71 哈希与字节数不变，config `3B58D297F4F6DBF0`/10,082 B/mtime 2026-12-19 19:48:43。按用户 m22225 未同步 D 盘旧插件目录。 |
| 未验证 | 真实 Electron 窗口内首次启动内置 LLBot 自动拉起/退出清理（管理器单测与隔离进程逻辑通过，未真机点）；真实 LLBot v9.0.13 CLI 在用户机器拉起、真实 QQ 登录、WebUI 插件市场安装 OneBot 11/NT Protocol 插件与 Auth Token 流程；真实 QQ 消息/群事件；exe 图标写入已用 `--check` 7 帧校验，未在资源管理器逐尺寸目视；`test:regressions` 全量未复跑；`privacy-scan` 基线未复核；W2 自研协议已停且隔离、SnowLuma 对等能力暂缓（没有用户新要求不重启）；工作区未 commit、版本 3.0.0 未 bump。 |
| case | `docs/cases/2026-12-20-llbot-builtin-ui-logo.md`（本批）；前批：`2026-12-20-motion-intensity.md`、`2026-12-20-theme-motion-colors.md`、`2026-12-20-qq-native-w1.md` |
| 建议版本 | `3.0.0`（编辑会话不 bump/tag/推送） |
| 交接块 | 见下（可直接转发） |

**交接块（可直接转发）**：

```text
批次：2026-12-20 16:30 · 内置 LLBot 底座、四页签人格页与 Tidal X 标识（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree；在 2026-12-20 14:36 批次之上）
改了哪些文件：
  - desktop/vendor/llbot/cli/**（LLBot v9.0.13 CLI，341 文件，GPL-2.0，含 LICENSE/README，无 data/logs）
  - desktop/host/llbot.mjs（1026 行管理器：自动拉起/owned 停止/端口 3080+20/数据 state/llbot/data/状态 state/llbot-desktop.json/日志 state/llbot/logs/host-llbot.log/日志脱敏/错误码）；desktop/host/server.mjs（/dsh-surfcore/api/desktop/llbot/status|logs|start|stop|restart，同源、409、结构化 code/error/hint）；desktop/main.cjs（自动拉起/退出清理/新 logo 窗口图标，14,916 B）
  - config.example.json（新装默认 qq.backend:"llbot"、qq.enabled:true、qq.llbot.autoStart:true、webuiPort:3080）；src/runtime/helpers.js（旧配置 legacy-snowluma 默认不迁移、桌面 dataDir 默认 state/llbot/data）
  - desktop/renderer/{main.jsx,brand.js,index.html}（四页签 主页面/人格/QQ桥接/设置；人格=角色+目的 位于主页面与 QQ桥接之间；设置移除陪伴/角色/目的；12px 设置边距；四等分滑块；Tidal X 顶栏/ favicon）；plugins/SurfCore-X/lib/client/parts/90-shell.js（桌面端过滤与提升人格子页签）；desktop/renderer/qq-bridge/{backend.jsx,qq-backend.js}（内置 LLBot 面板与插件/登录/Auth Token 提示）
  - desktop/branding/{logo.svg,logo-mark.svg,icon.ico(7帧),icon-256.png,icon-512.png,favicon-32.png,README.md}、scripts/build-branding.py、scripts/patch-exe-icon.mjs（零依赖 P/Invoke，--check 7 帧）、scripts/build-portable.mjs（vendor/branding 校验复制、exe 嵌图标、新使用说明）
  - scripts/test-desktop-llbot.mjs、scripts/test-desktop-branding.mjs、scripts/test-desktop-qqbridge-shell.mjs、scripts/test-client-parts.mjs、scripts/test-audit.mjs；README.md、README.en.md、CHANGELOG.md、docs/cases/2026-12-20-llbot-builtin-ui-logo.md、docs/cases/README.md、docs/RELEASE-QUEUE.md、docs/HANDOFF.md
测过什么：node scripts/test-audit.mjs → Audit suite: 124/124 scripts passed（exit 0，%TEMP%\surfcore-audit-final.log，收尾清理时删）；test-desktop-llbot 13/13；test-desktop-qqbridge-shell、test-desktop-appearance、test-desktop-ui-state 18、test-qqbridge-model 222、test-qqbridge-ui-render、test-qqbridge-llbot-ui 465、test-client-parts 22、test-desktop-branding 全部通过；desktop/renderer/bundle.js 891.0kb
构建与同步：node scripts/build-portable.mjs exit 0（2026-12-20 16:24:58）：dist/SurfCore-X-3.0.0-win-x64.zip 207,046,540 字节 / 6,185 条目；zip 内 README.md 31,017 B 2E494A31447F8CA1、README.en.md 22,987 B 2DA20CDE666B7B9E、main.cjs 14,916 B ADC1BC6745C99725、config.example.json 10,634 B F6F81633EBF73E64、renderer/bundle.js 912,432 B 1A4059E00EAE8F09、renderer/index.html 81,718 B D57D563B26909FB3、branding/icon.ico 135,208 B 3E9A65010329BC09、vendor/llbot/cli/bin/llbot/llbot.js 6,002 B 00BC123F0A1424DA、llbot-core.js 958,948 B 8F34508D90CA19F6、host/llbot.mjs 45,581 B 8256585A97E57B0F、host/server.mjs 33,400 B E79B86DFEAC0A3EA、scripts/test-audit.mjs 16,689 B D5485CF33F3F89CE；zip 内 vendor/llbot 403 条目（无 data/logs），无 config.json/用户 state/characters/memory/roles/backups/bili/modules（banned 0）；包内 exe 251,020,800 B，解包后 patch-exe-icon --check 7 帧通过；使用说明.md 2,113 B F51563A1F3750353（已写内置 LLBot/插件/登录/Auth Token）
仅同步 E：E:\SurfCore-X-3.0.0-win-x64（未同步 D）；扫描 5,309 个 dist app 文件，复制 372、未变 4,937、备份旧文件 17；根 SurfCore-X.exe（251,020,800 B，图标 7 帧通过）与 使用说明.md（2,113 B）也更新，根 bat 未变；合计复制 374、备份 19、错误 0；备份目录 C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-llbot-20261220-1626；同步后 dist↔E 核对 5,309 文件 mismatch 0/missing 0；用户数据 baseline 71/71 哈希/字节数一致，E config 3B58D297F4F6DBF0/10,082 B/mtime 2026-12-19 19:48:43 保留
未验证/残余：真实 Electron 首次启动自动拉起内置 LLBot/退出清理未真机点；真实 LLBot 进程、QQ 登录、WebUI 安装 OneBot 11/NT Protocol 插件与 Auth Token 流程未真实验证；真实 QQ 消息/群事件未测；exe 图标未逐尺寸目视；test:regressions 全量/privacy-scan 基线未复跑；W2 自研协议已停并隔离、SnowLuma 对等暂缓（无新要求不重启）；版本 3.0.0 不 bump
建议层级：实现层（默认新装后端改 llbot；旧配置 legacy-snowluma 不自动迁移）
改动层级：实现层 + 新装默认配置变化（config.example.json；已有用户 config.json 不改）；LLBot 运行状态写入 state/llbot-desktop.json 与 state/llbot/*
```

### 批次 2026-12-20 14:36 · 动画程度滑块与主题过渡增强（待发布）
<!-- release-batch: start=2026-12-20T14:13+08:00 end=2026-12-20T14:36+08:00 commits=worktree -->

> 覆盖：`75c6080` 之后仍未提交的工作区改动（`commits=worktree`；在 2026-12-20 14:11 批次之上）。本批只改桌面端视觉体验：用户 m22020 要求新增「动画程度」滑块并认为上一版动效只在「低和中之间」。新增 `appearance.motion`（0–100，默认 65，分档 关闭/低/中/高/极高）驱动全站动画强度；主题过渡升级为径向光洗 + 旋转光球 + 斜向扫光 + 扩散光环 + 根节点呼吸，时长/强度随档位缩放；个性化页新增滑块、分档徽章与「预览主题过渡」按钮；`prefers-reduced-motion` 与 0 档停用全部动画。默认后端、QQ 数据与用户配置结构不变（`appearance` v1 仅新增可选 `motion`）。

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 用户 m22020：「增加一个动画效果的滑块，可以调动画的程度，然后就是现在的动画效果我还不满意所以只能算是在低和中的中间」；另 m22028：「在全部做完之后清理一下所有任务的缓存文件」。 |
| 修法 | `desktop/renderer/appearance.js`：`MOTION_MIN/MAX/DEFAULT`、`MOTION_LEVELS`、`motionLevelOf`、`motionProfile`、`readAppearance` 默认补 65 与整数 0–100 校验、`applyAppearance` 写 `dataset.scMotion`/`--sc-motion-power`/`--sc-motion-speed`、过渡样式与 `playThemeTransition`/`previewThemeTransition` 升级（wash/orb/sheen/ring/root-breathe，WeakMap+runId 清理）；`desktop/renderer/personalization.jsx`：`[data-motion-field]` 滑块 + 分档 + 预览按钮；`desktop/renderer/index.html`：`html[data-sc-motion="off"]` 全停、`sc-ambient` 与全站入场/悬停/卡片/弹窗/加载/QQ 桥接/设置动画按 motion 变量缩放、`.sc-prefs-motion*` 样式；`scripts/test-desktop-appearance.mjs` 扩充；`scripts/test-desktop-qqbridge-shell.mjs` 页签滑块断言跟随 `--sc-motion-speed`；文档 `docs/cases/2026-12-20-motion-intensity.md`、README/README.en/CHANGELOG。详见该 case 的「完整逻辑」。 |
| 门禁 | 定向：`node desktop/scripts/build-renderer.mjs`（852.6 kb）→ `test-desktop-appearance` 通过、`test-desktop-ui-state` 18 项、`test-qqbridge-model` 222 项、`test-qqbridge-llbot-ui` 317 项、`test-qqbridge-ui-render` 通过、`test-desktop-qqbridge-shell` 全部通过；无头 Edge + 真实 host 独立临时数据目录：65 档 `power=1.478/speed=1.183/card=0.44954s`，100 档 `extreme/2.22/1.4/0.532s`，预览时 wash+ring 出现（1.66 s）、1.8 s 后清理、`exceptions=[]`；全量 `node scripts/test-audit.mjs` → **`Audit suite: 123/123 scripts passed.`**（exit 0；`%TEMP%\surfcore-audit-motion.log`）。 |
| 构建与同步 | `node scripts/build-portable.mjs` exit 0（2026-12-20 **14:36:46**）：`dist/SurfCore-X-3.0.0-win-x64.zip` **203,212,819 字节 / 5,768 条目**；解压核对 `README.md 29,605 B B862B118AC34A1D1`、`README.en.md 22,352 B B391035EA8AC60FB`、`renderer/bundle.js 873,056 B C744F12BC8009988`、`renderer/index.html 81,205 B 291D74BF346E9592`、`scripts/test-desktop-appearance.mjs 10,881 B 753B62C05DAE8E8C`、`scripts/test-desktop-qqbridge-shell.mjs 13,027 B BC1CDFFD7187E369`；dist 无 `config.json`、`state` 0 文件。独立 app 同步 **E `E:\SurfCore-X-3.0.0-win-x64\resources\app`**：只更新 6 文件（README.md/README.en.md/renderer bundle+index/2 个测试），备份 6 到 `C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-motion-20261220-1438`、0 差异；E 用户数据保留：config `3B58D297F4F6DBF0`/10,082 B/mtime 2026-12-19 19:48:43、state=7、characters=3、memory=1、modules=4、backups=7、services=0、roles=0。按用户 m22225，独立 app 不再同步旧 DSH 插件目录（`D:\才不是大肥鱼\surfcore`）；该目录此前改动仅作历史记录、不计入本批交付。 |
| 未验证 | 真实 Electron 窗口逐帧观感/低端机帧率；内嵌 SnowLuma 官方 WebUI 不继承主题；`bundle.css` 仍 75 B 占位；跨浏览器仅无头 Edge；动效 0 档对第三方模块自定义 CSS 动画的覆盖仅限 `html[data-sc-motion="off"]` 全局规则；此前 W1/Phase 0 真实 QQ 协议仍未实现（继续由大目标跟踪）。 |
| case | `docs/cases/2026-12-20-motion-intensity.md`（本批）；前批：`docs/cases/2026-12-20-theme-motion-colors.md`、`docs/cases/2026-12-20-qq-native-w1.md` |
| 建议版本 | `3.0.0`（编辑会话不 bump/tag/推送） |
| 交接块 | 见下（可直接转发） |

**交接块（可直接转发）**：

```text
批次：2026-12-20 14:36 · 动画程度滑块与主题过渡增强（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree；在 2026-12-20 14:11 批次之上）
改了哪些文件：
  - desktop/renderer/appearance.js：motion 0-100（默认 65、分档 关闭/低/中/高/极高）、motionProfile、readAppearance 兼容补全、applyAppearance 写 data-sc-motion/--sc-motion-power/--sc-motion-speed；主题过渡升级 wash+orb+sheen+ring+root-breathe、playThemeTransition/previewThemeTransition、WeakMap+runId 清理
  - desktop/renderer/personalization.jsx：个性化页「动画效果」滑块/分档徽章/「预览主题过渡」按钮，deps 加入 draft.motion
  - desktop/renderer/index.html：data-sc-motion=off 全停规则；入场/悬停/卡片/弹窗/加载/QQ桥接/设置/环境光动画按 motion 缩放；.sc-prefs-motion* 样式
  - scripts/test-desktop-appearance.mjs、scripts/test-desktop-qqbridge-shell.mjs 更新；docs/cases/2026-12-20-motion-intensity.md、docs/cases/README.md、README.md、README.en.md、CHANGELOG.md、docs/RELEASE-QUEUE.md、docs/HANDOFF.md
测过什么：node scripts/test-audit.mjs → Audit suite: 123/123 scripts passed（exit 0，%TEMP%\surfcore-audit-motion.log）；test-desktop-appearance 通过；test-desktop-ui-state 18；test-qqbridge-model 222；test-qqbridge-llbot-ui 317；test-qqbridge-ui-render；test-desktop-qqbridge-shell 全部通过；无头 Edge 实测 65→100 档、色盘输入、预览过渡播放/清理、exceptions=[]
构建与同步：node scripts/build-portable.mjs exit 0（2026-12-20 14:36:46）：dist/SurfCore-X-3.0.0-win-x64.zip 203,212,819 字节 / 5,768 条目；解压 README.md 29,605 B B862B118AC34A1D1、README.en.md 22,352 B B391035EA8AC60FB、renderer/bundle.js 873,056 B C744F12BC8009988、renderer/index.html 81,205 B 291D74BF346E9592、test-desktop-appearance.mjs 10,881 B 753B62C05DAE8E8C、test-desktop-qqbridge-shell.mjs 13,027 B BC1CDFFD7187E369；无 config.json/用户 state。独立 app 同步 E 6 文件（备份 6 到 C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-motion-20261220-1438、0 差异），E 用户 config 3B58D297F4F6DBF0/10,082 B/mtime 2026-12-19 19:48:43、state=7/characters=3/memory=1/modules=4/backups=7 保留；按用户 m22225 不再同步旧 DSH 插件副本。
未验证/残余：真实 Electron 逐帧观感/低端机帧率；内嵌 SnowLuma 官方 WebUI 不继承主题；bundle.css 75 B 占位；仅无头 Edge；0 档第三方动画仅全局规则；真实 QQ 协议仍由大目标跟踪
建议层级：实现层（版本 3.0.0 沿用；默认后端仍 legacy-snowluma；native 仍离线 stub）
改动层级：实现层 + 可选用户数据（保存个性化时 state/desktop-ui-state.json 的 appearance v1 新增可选 motion；缺省自动补 65；不自动改写 config.json）
```

### 批次 2026-12-20 14:11 · 主题切换动效/色盘 + W1 / Phase 0 零前置 Native QQ 底座（待发布）
<!-- release-batch: start=2026-12-20T13:10+08:00 end=2026-12-20T14:11+08:00 commits=worktree -->

> 覆盖：`75c6080` 之后仍未提交的工作区改动（`commits=worktree`；在 2026-12-20 13:10 批次之上）。两部分：① 用户主题体验——切换主题时的动态过渡（光洗 + 扫光 + 520 ms 过渡，`prefers-reduced-motion` 降级）；设置 → 个性化新增「主题配色」色盘，可自定义主题色与增强色（`#RRGGBB` 校验、小写化、可跟随风格）；② `docs/plans/qq-native-master-roadmap.md` 的 **W1 / Phase 0 零前置 Native QQ 契约底座**：`qq.enabled` 真闸门、SnowLuma SDK 改为 optional 并按需加载、`core` 三态能力与 health TTL、`server` GET 只读/最小 `/health`/adminToken 分离、native backend/supervisor/worker/IPC 离线 stub、DPAPI 凭据 store、policy 发送账本/限流/重试、登录状态机、Native codec、cleanroom/journey（6 通过/12 待真实验证）、QQ 桥接 native 空态。**native 后端默认不启用，默认仍 `legacy-snowluma`；真实 QQ 协议未实现，受 D1–D10 与 G2 许可/签名门禁约束。**

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 用户要求增强切换主题时的动态效果，并可用色盘自定义主题色与增强色；大目标要求自研零前置 QQ 协议/桥接后端，与 SnowLuma 功能对等、不产生功能割裂（m19860/m20588/m21279）；另按用户 m20783/m20786 保持默认自研模型、仅在重任务用贵模型。 |
| 修法 | 主题：`desktop/renderer/appearance.js` 增 `themeColor`/`accentColor` 与 WeakMap 签名过渡、`sc-theme-wash` 光洗/扫光；`personalization.jsx` 双 `<input type="color">` 色盘与「跟随风格」；`index.html` 过渡/配色样式；`test-desktop-appearance.mjs` 扩展。W1：`src/qq-runtime/{contract,core,server,engine,native/*,capabilities}.js`、`src/qq-native/**`（store/policy/session/codec/worker/cleanroom）、`plugins/SurfCore-X/lib/{qq-backend-api.js,services/*}`、`desktop/renderer/qq-bridge/**`、`package.json`（SDK → optionalDependencies + `patch:snowluma`）、`config.example.json`、`scripts/test-qq-native-*.mjs` 等 11 套新测试与 `test-snowluma-upstream-health`/`test-qq-model-view` 适配；详见两个 case 的「完整逻辑」。 |
| 门禁 | `node scripts/test-audit.mjs` → **`Audit suite: 123/123 scripts passed.`**（exit 0；`%TEMP%\surfcore-audit-w1.log`）。定向：appearance（含主题色/色盘/SSR）、qqbridge-llbot-ui 317、qqbridge-model 114、qq-qqbridge-ui-render、desktop-qqbridge-shell、contract 47、config-gate 23、core-health 133、server-security 178、codec 12 组、worker 26/26、credentials 16（真实 DPAPI，仅内存凭据）、login 16、policy 20、cleanroom 11、journey 6/12 待支付，native UI 222、engine 70、engine-bot 5、runtime 291、capabilities 204、snowluma-upstream-health 9/0。 |
| 构建与同步 | `node scripts/build-portable.mjs` exit 0（2026-12-20 **14:11:17** 最终构建）：`dist/SurfCore-X-3.0.0-win-x64.zip` **203,209,836 字节 / 5,768 条目**；解压核对 `resources/app/README.md 29,303 B 694DA1B8D888DFF2`（最新批次说明）、`README.en.md 22,059 B A652E0571FD89C0A`、`main.cjs 10,261 B 441E3D3C2390019A`、`preload.cjs 1,276 B CBA566033100F7EB`、`embed-snowluma.cjs 12,844 B EBAAA423233CA16B`、`renderer/bundle.js 866,965 B 3D3736DEFD280044`、`renderer/index.html 78,193 B A20932AE9160EFB1`、`renderer/bundle.css 75 B BAB79E8080A784D1`、`src/qq-runtime/contract.js 65,616 B F79DE5A28753F9D0`、`engine.js 32,513 B 9C1827024A1B72A5`、`core.js 50,912 B B4B1D74C4C86F92F`、`server.js 36,764 B B6C0BC4501B17CF6`、`native/backend.js 19,114 B 74290D9908F2F6B6`、`src/qq-native/store/secret-store.js 28,806 B 001B9EBBB452B4B6`、`scripts/test-audit.mjs 16,661 B 978046419F498EF2`；无 `config.json`、用户 characters/memory/bili/backups，state 空（0 文件），含 `使用说明.md`。E `E:\SurfCore-X-3.0.0-win-x64\resources\app` 同步：首次收尾同步比对 **4,951 文件**（复制 61、备份 20 到 `C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-w1-20261220-1405`、0 差异）；最终构建后只补同步 README 并哈希核对；E 用户数据保留：config `3B58D297F4F6DBF0`/10,082 B/mtime 2026-12-19 19:48:43、state=7、characters=40、memory=1、modules=6、backups=6、services=0、roles=0、bili=0。D `D:\才不是大肥鱼\surfcore` 同步：比对 **808 文件**（复制 63、备份 19 到 `D:\才不是大肥鱼\surfcore\_backups\pre-w1-20261220-1405`、0 差异）；D config `AD9BBE0913E7ABC0`/11,934 B/mtime 2026-12-19 12:15:48、state=96、roles=11 保留；`plugins\surfcore` junction → `D:\才不是大肥鱼\surfcore\plugins\SurfCore-X`；D 自定义 `plugins\SurfCore-X\modules\builtin\memory\{feature.js,index.js,manifest.json}` 保留；docs 收尾后再次同步 D（README/RELEASE-QUEUE/HANDOFF 哈希一致）。 |
| 未验证 | 真实 Electron 目视/点击（主题切换动效、色盘、W1 native 空态）；真实 QQ 登录/协议/事件/动作（W1 全部离线 fake/DPAPI 内存测试，journey 12 项待真实验证）；真实 LLBot/SnowLuma；音频转码/视频/图片编解码与媒体上传；群管全量动作与权限矩阵；D1–D10 用户拍板与 G2 许可/签名门禁；`npm run test:regressions` 全量未复跑；`npm run privacy-scan` 基线未复核；工作区未 commit、版本 3.0.0 未 bump。 |
| case | `docs/cases/2026-12-20-theme-motion-colors.md`、`docs/cases/2026-12-20-qq-native-w1.md`（旧批次：`2026-12-20-visual-personalization.md`、`2026-12-20-qq-native-roadmap.md`、`2026-12-20-llbot-phase1.md`） |
| 建议版本 | `3.0.0`（编辑会话不 bump/tag/推送） |
| 交接块 | 见下（可直接转发） |

**交接块（可直接转发）**：

```text
批次：2026-12-20 14:11 · 主题切换动效/色盘 + W1 / Phase 0 零前置 Native QQ 底座（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree；在 2026-12-20 13:10 批次之上）
改了哪些文件：
  - desktop/renderer/{appearance.js,personalization.jsx,index.html,bundle.js}：主题色 themeColor / 增强色 accentColor 色盘（#RRGGBB 校验、跟随风格）；切换主题 WeakMap 签名光洗 sc-theme-wash + 扫光 + 520ms 过渡（reduced-motion 降级）
  - src/qq-runtime/{contract.js,core.js,server.js,engine.js,native/**,capabilities.js,index.js} + src/qq-native/{store,policy,worker,cleanroom,backend,...}：W1 契约/真闸门/health TTL/安全 server/native 离线 stub/IPC/DPAPI/policy/登录状态机/codec/cleanroom/journey；native 默认不启用
  - package.json（@snowluma/sdk|mcp 移 optionalDependencies；加 patch:snowluma）、config.example.json、plugins/SurfCore-X/**、desktop/renderer/qq-bridge/**、scripts/test-qq-native-*.mjs（11 套）、scripts/test-audit.mjs、docs/cases/2026-12-20-{theme-motion-colors,qq-native-w1}.md、README/README.en/CHANGELOG、docs/RELEASE-QUEUE.md、docs/HANDOFF.md
测过什么：node scripts/test-audit.mjs → Audit suite: 123/123 scripts passed（exit 0，%TEMP%\surfcore-audit-w1.log）；appearance/主题色、qqbridge-llbot-ui 317、qqbridge-model 114、qqbridge-ui-render、desktop-qqbridge-shell、contract 47、config-gate 23、core-health 133、server-security 178、codec 12 组、worker 26/26、credentials 16（真实 DPAPI，仅内存）、login 16、policy 20、cleanroom 11、journey 6/12 待真实验证、native UI 222、engine 70、engine-bot 5、runtime 291、capabilities 204、snowluma-upstream-health 9/0
构建与同步：node scripts/build-portable.mjs exit 0（2026-12-20 14:11:17）：dist/SurfCore-X-3.0.0-win-x64.zip 203,209,836 字节 / 5,768 条目；解压 README.md 29,303 B 694DA1B8D888DFF2、README.en.md 22,059 B A652E0571FD89C0A、main.cjs 10,261 B 441E3D3C2390019A、preload.cjs 1,276 B CBA566033100F7EB、embed-snowluma.cjs 12,844 B EBAAA423233CA16B、bundle.js 866,965 B 3D3736DEFD280044、index.html 78,193 B A20932AE9160EFB1、contract.js 65,616 B F79DE5A28753F9D0、engine.js 32,513 B 9C1827024A1B72A5、core.js 50,912 B B4B1D74C4C86F92F、server.js 36,764 B B6C0BC4501B17CF6、native/backend.js 19,114 B 74290D9908F2F6B6、secret-store.js 28,806 B 001B9EBBB452B4B6、test-audit.mjs 16,661 B 978046419F498EF2；无 config.json/用户 characters/memory/bili/backups，state 空。E 同步首次比对 4,951 文件（复制 61、备份 20 到 C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-w1-20261220-1405、0 差异）并最终补同步 README；E 用户 config 3B58D297F4F6DBF0/10,082 B/mtime 2026-12-19 19:48:43、state=7、characters=40、memory=1、modules=6、backups=6 保留。D 同步 808 文件（复制 63、备份 19 到 D:\才不是大肥鱼\surfcore\_backups\pre-w1-20261220-1405、0 差异）；D config AD9BBE0913E7ABC0/11,934 B/mtime 2026-12-19 12:15:48、state=96、roles=11 保留；plugins\surfcore junction→ plugins\SurfCore-X；D memory 用户模块 3 文件保留；docs/README 收尾后再同步 D 并校验
未验证/残余：真实 Electron 目视/点击；真实 QQ 登录/事件/动作（W1 全部离线 fake）；真实 LLBot/SnowLuma；音频/视频/图片编解码与上传；群管全量动作与权限矩阵；D1–D10 用户拍板与 G2 许可/签名门禁；test:regressions 全量；privacy-scan 基线；版本 3.0.0 未 bump
建议层级：实现层（版本 3.0.0 沿用；native 默认不启用；默认仍 legacy-snowluma）
改动层级：实现层 + 可选数据变更（主题色/增强色与外观保存时写 state/desktop-ui-state.json；用户 config 仅在显式保存时写；无自动迁移）
```

### 批次 2026-12-20 13:10 · 视觉个性化重构 + 零前置 Native QQ 路线与离线骨架（待发布）
<!-- release-batch: start=2026-12-20T12:20+08:00 end=2026-12-20T13:10+08:00 commits=worktree -->

> 覆盖：`75c6080` 之后仍未提交的工作区改动（`commits=worktree`；在 2026-12-20 12:20 批次之上）。本批两部分：① 用户 m21279 的视觉需求——亮/暗/跟随系统；简约/亚克力/液态毛玻璃三种预设且模块可贡献风格；设置页新增「个性化」；网格 24–240px；每个分区贴边缩进 1–300%（全局/单分区，默认 10%，小卡片封顶）；`/dsh-surfcore/api/desktop/ui-state` 原子合并 `appearance` v1 + `appearanceSavedAt`，损坏不覆盖；② 用户 m21279 的「完全不需要前置的完整 QQ」路线——7 个子智能体产出 `docs/plans/qq-native-master-roadmap.md`、`qq-native-contract-and-acceptance.md`、`qq-native-protocol-design.md`、`qq-native-qqbridge-ui.md`、`docs/reviews/qq-direct-protocol-evidence.md`，并新增 `src/qq-native/{backend,capabilities,...}.js` 离线骨架与 `scripts/test-qq-native-skeleton.mjs`（17/17）。**native 后端默认不启用，不改变现有 QQ 运行行为；真实协议仍受 D1–D10 用户拍板与 G2 许可/签名门禁约束。**

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 用户 m21279：把「完全不需要前置的完整 QQ 功能」整条路线做出来并更新大目标、释放蜂群；同时让 Astra 重构全部视觉效果——亮/暗/跟随系统，设置页专门「个性化」页，预设简约/亚克力/液态毛玻璃且模块可自定义，风格之外网格大小与主页面每分区 1–300% 贴边缩进也可自定义。 |
| 修法 | Astra：`desktop/renderer/{appearance.js,personalization.jsx,layout-grid.js,dashboard.jsx,main.jsx,index.html}` + `desktop/host/server.mjs` + `scripts/test-desktop-appearance.mjs`；子智能体：`docs/plans/qq-native-*.md`、`docs/reviews/qq-direct-protocol-evidence.md`、`src/qq-native/*`、`scripts/test-qq-native-skeleton.mjs`。详见两个 case 的「完整逻辑」。 |
| 门禁 | `scripts/test-audit.mjs` 新增 14 套登记；全量 `node scripts/test-audit.mjs` → **`Audit suite: 112/112 scripts passed.`**（exit 0；`%TEMP%\surfcore-audit-visual2.log`）；定向：`test-desktop-appearance`、`test-desktop-ui-state` 18/18、`test-renderer-grid-snap` 7/7、`test-qq-native-skeleton` 17/17、`test-qqbridge-llbot-ui` 317、`test-qqbridge-model` 114、`test-qqbridge-ui-render`、`test-desktop-qqbridge-shell`、`test-snowluma-manager` 18、`test-snowluma-host-control`、`test-snowluma-host-unify`、`test-snowluma-embed` 9/9、`test-qq-engine` 70、`test-qq-engine-bot` 5、`test-qq-runtime` 290、`test-client-parts` 22 片、`test-console-static`、`test-host-smoke`（SMOKE OK）。 |
| 构建与同步 | `node scripts/build-portable.mjs` exit 0（2026-12-20 **13:19:19**，修正 README 后二次构建）：`dist/SurfCore-X-3.0.0-win-x64.zip` **202,937,962 字节 / 5,717 条目**；归档内已核对 `resources/app/README.md 28,348 B DD739362949111D3`、`README.en.md 21,063 B 6DFCF5F6CBA47D2B`，以及 `resources/app/{main.cjs 10,261 B 441E3D3C2390019A,preload.cjs 1,276 B CBA566033100F7EB,embed-snowluma.cjs 12,844 B EBAAA423233CA16B}`、`renderer/{bundle.js 821,152 B 5F582157E8AC2EE1,index.html 71,271 B D094E5FABCCA2830,bundle.css 75 B BAB79E8080A784D1}`、`src/qq-native/{backend.js 23,079 B 7064FF977420DAF2,capabilities.js 8,357 B E1FA874656D8F3E8}`、`scripts/test-audit.mjs 16,102 B 61BC4B504FFF6AFA`；无 `config.json`、无用户 characters/memory/bili/backups，state 空目录。E `E:\SurfCore-X-3.0.0-win-x64\resources\app` 同步核对 **4,912 文件 / 0 差异**（复制 15，8 个旧文件备份到 `C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-visual-20261220-1310`）；二次构建后 E 仅 `README.md` 更新并哈希一致（`DD739362949111D3`，旧文件备份到 `...\surfcore-portable-pre-visual-20261220-1310-readme`）；E 用户数据保留：config `3B58D297F4F6DBF0` / mtime 2026-12-19 19:48:43、state=7、characters=3、memory=1、modules=4、backups=5、services=0。D `D:\才不是大肥鱼\surfcore` 同步核对 **817 文件 / 0 差异**（复制 21，7 个旧文件备份到 `D:\才不是大肥鱼\surfcore\_backups\pre-visual-20261220-1310`）；D config `AD9BBE0913E7ABC0` / mtime 2026-12-19 12:15:48、state=96 文件不变；D 自定义 `plugins\SurfCore-X\modules\builtin\memory\{feature.js,index.js,manifest.json}` 保留；docs 收尾后再次同步 D（`README.md` `DD739362949111D3`、`docs/RELEASE-QUEUE.md`、`docs/HANDOFF.md` 哈希一致）。 |
| 未验证 | 真实 Electron 目视与点击（选项/预览/拖动/松手缩进/重启恢复）；真实 QQ/LLBot/SnowLuma 后端；第三方官方 WebUI 不继承主题；`bundle.css` 仍 75 B 占位；`src/qq-native` 仅离线骨架，未接默认引擎与 UI；`qq.enabled` 尚未成为真正运行闸门；D1–D10 未由用户确认；许可/签名/账号风险；`npm run test:regressions` 全量未复跑；工作区未 commit、未 bump（3.0.0 沿用）。 |
| case | `docs/cases/2026-12-20-visual-personalization.md`、`docs/cases/2026-12-20-qq-native-roadmap.md` |
| 建议版本 | `3.0.0`（编辑会话不 bump/tag/推送） |
| 交接块 | 见下（可直接转发） |

**交接块（可直接转发）**：

```text
批次：2026-12-20 13:10 · 视觉个性化重构 + 零前置 Native QQ 路线与离线骨架（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree；在 2026-12-20 12:20 批次之上）
改了哪些文件：
  - desktop/renderer/{appearance.js,personalization.jsx,layout-grid.js,dashboard.jsx,main.jsx,index.html,env-shim.js}、renderer/{bundle.js,index.html,bundle.css}：亮/暗/跟随系统、三预设+模块风格注册、设置→个性化、24–240px 网格、1–300% 贴边缩进
  - desktop/host/server.mjs：/desktop/ui-state 原子合并 appearance v1；docs/plans/qq-native-*.md、docs/reviews/qq-direct-protocol-evidence.md：路线/契约/协议/UI/直连证据
  - src/qq-native/{backend,capabilities,...}.js + scripts/test-qq-native-skeleton.mjs：native 后端离线骨架（默认不启用）
  - scripts/test-audit.mjs（+14 套）、scripts/test-desktop-appearance.mjs、README.md、README.en.md、CHANGELOG.md、docs/cases/2026-12-20-visual-personalization.md、docs/cases/2026-12-20-qq-native-roadmap.md、docs/cases/README.md、docs/RELEASE-QUEUE.md、docs/HANDOFF.md
测过什么：node scripts/test-audit.mjs → Audit suite: 112/112 scripts passed（exit 0）；appearance、ui-state 18/18、renderer-grid-snap 7/7、qq-native-skeleton 17/17、qqbridge-llbot-ui 317、qqbridge-model 114、qqbridge-ui-render、desktop-qqbridge-shell、snowluma-manager 18、snowluma-host-control/host-unify、snowluma-embed 9/9、qq-engine 70、qq-engine-bot 5、qq-runtime 290、client-parts 22 片、console-static、host-smoke OK
构建与同步：node scripts/build-portable.mjs exit 0（2026-12-20 13:19:19，修正 README 后二次构建）：dist/SurfCore-X-3.0.0-win-x64.zip 202,937,962 字节 / 5,717 条目；归档内 README.md 28,348 B DD739362949111D3、README.en.md 21,063 B 6DFCF5F6CBA47D2B；含 resources/app/{main.cjs,preload.cjs,embed-snowluma.cjs}、renderer/{bundle.js 821,152 B 5F582157E8AC2EE1,index.html 71,271 B D094E5FABCCA2830}、src/qq-native/{backend.js,capabilities.js}、scripts/test-audit.mjs；无 config.json/用户 characters/memory/bili/backups，state 空目录。E 同步并核对 4,912 文件 / 0 差异（备份 quarantine，用户 config.json 3B58D297F4F6DBF0 mtime 2026-12-19 19:48:43、state=7、characters=3、memory=1、modules=4、backups=5 保留）；二次构建后 E 仅 README.md 更新并哈希一致（旧文件备份 ...-readme）；D 同步并核对 817 文件 / 0 差异（备份 _backups\pre-visual-20261220-1310，D config.json AD9BBE0913E7ABC0 mtime 2026-12-19 12:15:48、state=96 文件保留；自定义 modules\builtin\memory 保留）；docs 收尾后再次同步 D（README/RELEASE-QUEUE/HANDOFF 哈希一致）
未验证/残余：真实 Electron 目视点击；真实 QQ/LLBot/SnowLuma；第三方 WebUI 主题；bundle.css 占位；native 仅离线骨架未接默认引擎/UI；qq.enabled 未成真闸门；D1–D10/G2 待用户拍板；test:regressions 全量；privacy-scan 基线
建议层级：实现层（不改版本号 3.0.0；native 默认不启用）
改动层级：实现层 + 可选数据变更（用户保存外观/布局时写 state/desktop-ui-state.json；无用户 config 变更）
```

### 批次 2026-12-20 12:20 · LLBot 外部 OneBot 11 后端（Phase 1）+ QQ 桥接后端向导 + 能力账本/SDK 解耦（待发布）
<!-- release-batch: start=2026-12-20T10:00+08:00 end=2026-12-20T12:20+08:00 commits=worktree -->

> 覆盖：`75c6080` 之后的未提交工作区改动（`commits=worktree`；在 2026-12-19 23:58 批次之上）。本批实现用户 m20588/m20716 的「自建/开源第三方 QQ 后端」第一阶段（Phase 0+1）：新增 `src/qq-runtime/capabilities.js` 三态能力账本（52 项：CORE 27 / COMMON 13 / SNOWLUMA 12）；`src/runtime/snowluma-compat.js` 与主运行时/helpers/console/voice 的 `@snowluma/sdk` 按需动态加载；新增 `src/qq-runtime/llbot.js`（外部 LuckyLilliaBot / LLBot：发现 `instances/*/plugins.json`、只读探测、37 supported / 8 disabled——QZone×6+自定义表情写入×2、`send_msg` 等未证动作仍 unknown）、`engine.js` 支持 `qq.backend='llbot'`（别名 `lucky-lillia`）、`engine-bot.js`/`core.js` capability gate 结构化拒绝码/hint；`src/runtime/main.js` `classifySendFailure`/`applySendFailureLedger`/`buildSendFailureError` 能力拒绝不累计通道故障且保留 code/error/hint/action；`src/bridge/console.js` `consoleSendFailure`/`wrapQqError`/`qqCapabilitySummary`（能力拒绝 409 等 4xx/5xx 结构化）、`telemetry.js` 暴露 `lastCapability*`；新增 `plugins/SurfCore-X/lib/qq-backend-api.js` + `/dsh-surfcore/api/qq-backend` GET/POST 与 `/qq-backend/test`（只读测试连接、token 仅 `tokenConfigured`、保存只写 config 不启停、未知字段 400、同源/回环/JSON）、`config.example.json` 修正 `external-onebot` 拼写并增 `qq.llbot`；`desktop/renderer/qq-bridge/backend-model.js`、`backend.jsx` 与 `qq-bridge.jsx` 增加顶部后端切换与 LLBot 向导（发现/6 字段/测试连接/保存并设为 LLBot/错误可见/legacy 保留 8 子页签；llbot/external-onebot 收起 SnowLuma 面板），重建 `desktop/renderer/bundle.js`（780.7kb）与 `index.html`；`scripts/build-portable.mjs` 同步生成的使用说明（LLBot 选项/不下载不打包）；文档 `docs/plans/llbot-phase1.md`、`docs/reviews/oss-qq-engine-*.md`、`phase1-llbot-call-audit*.md`、`docs/cases/2026-12-20-llbot-phase1.md`、README/README.en/CHANGELOG 同步。**默认后端仍是 `legacy-snowluma`；LLBot 必须由用户自行安装/启动并自备 Auth Token，本程序不下载不打包不自动启动；去 SnowLuma 前置的完整等价协议能力尚未完成。**

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 用户 m19860/m19887 要求不再以 SnowLuma 为前置、功能整合；m20588「那就自己写一个呗，但是要具备能与 snowluma 一样的功能，不然可能会产生功能割裂」；m20716 先用 GitHub 开源底座省钱；m20783/m20786 成本策略（非重度不默认调贵模型，由 lead 评估）。本批只做 Phase 0+1 可选外部 LLBot，不改默认后端。 |
| 修法 | 见 case「完整逻辑」：能力账本三态 + 显式 allowlist/disabled、SDK 按需加载、外部 LLBot 驱动/发现/向导/API、错误全链路结构化；不做自动安装/下载/启动，不改用户 config 除非显式保存。 |
| 门禁 | `test-llbot-backend` 60/60、`test-qq-capabilities` 193、`test-qqbridge-llbot-ui` 317、`test-qqbridge-model` 114、`test-qqbridge-ui-render`、`test-qq-engine` 70、`test-qq-engine-bot` 5、`test-qq-runtime` 290、`test-qq-sdk-decouple`、`test-desktop-qqbridge-shell`、`test-desktop-ui-state` 16、`test-renderer-grid-snap` 7、`test-snowluma-manager` 18、`test-snowluma-host-control`/`host-unify`、`test-snowluma-embed` 9/9、`test-client-parts` 22 片、`test-console-static`、`test-host-smoke`（SMOKE OK）；`node scripts/test-audit.mjs` → `Audit suite: 98/98 scripts passed.`（exit 0；`%TEMP%\surfcore-audit-phase1-final.log`）。 |
| 构建与同步 | `node scripts/build-portable.mjs` exit 0（2026-12-20 12:15:15）：`dist/SurfCore-X-3.0.0-win-x64.zip` **202,883,795 字节 / 5,709 条目**；归档含 `resources/app/{main.cjs,preload.cjs,embed-snowluma.cjs}`、`renderer/{bundle.js 799,418 B sha16 BF70789408F8B9EC,index.html 61,023 B 0A805DF597C883A4,bundle.css 75 B}`、`src/qq-runtime/{llbot.js 33,122 B 98AC967E3F5A2717,capabilities.js 13,384 B 602922090D045C97}`、`plugins/SurfCore-X/lib/qq-backend-api.js 25,669 B D5F7881CBD70135A`、`plugins/SurfCore-X/lib/client.js 514,961 B 80351FFA2FF7B501`，无 `config.json`/用户 characters/memory/bili/backups，state 空目录；README 26,811 B `E5F20E71FC618B44`、README.en 19,470 B `C9B2A092D9D56DA7`、config.example 10,595 B `A82F9935B5BEF111`。E `E:\SurfCore-X-3.0.0-win-x64\resources\app` 同步并核对 **4,906 文件 / 0 差异**（复制 34 文件、其中 25 个旧文件备份到 `C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-llbot-20261220-1218`）；用户数据保留：config.json 10,082 B mtime 2026-12-19 19:48:43、state=7、characters=40、memory=1、modules=6、backups=5、services=0、roles=0。D `D:\才不是大肥鱼\surfcore` 同步插件/源码/脚本/工具/dsh/assets/README/CHANGELOG/config.example/docs，核对 **767 文件 / 0 差异**（复制 45 文件、25 个旧文件备份到 `D:\才不是大肥鱼\surfcore\_backups\pre-llbot-20261220-1218`）；D config.json 11,934 B mtime 2026-12-19 12:15:48、state=96 文件不动；D `plugins\SurfCore-X\modules\builtin\memory\*` 等用户自定义文件保留。 |
| 未验证 | 真实 LLBot 进程登录 / Auth Token / 真实 OneBot 事件与动作字段；真实 SnowLuma/QQ；真实 Electron 窗口目视与点击；`npm run test:regressions` 全量；`npm run privacy-scan` 基线；去 SnowLuma 前置的完整等价协议能力（自研协议或完整协议底座）未开始。 |
| case | `docs/cases/2026-12-20-llbot-phase1.md` |
| 建议版本 | `3.0.0`（编辑会话不 bump/tag/推送） |
| 交接块 | 见下（可直接转发） |

**交接块（可直接转发）**：

```text
批次：2026-12-20 12:20 · LLBot 外部 OneBot 11 后端（Phase 1）+ QQ 桥接后端向导 + 能力账本/SDK 解耦（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree；在 2026-12-19 23:58 批次之上）
改了哪些文件：
  - src/qq-runtime/{capabilities.js,llbot.js,engine.js,engine-bot.js,adapter.js,core.js,external-onebot.js,mock.js,index.js}：能力账本三态/拒绝码；LLBot 发现/探测/37 supported+8 disabled；llbot 后端
  - src/runtime/{main.js,helpers.js,snowluma-compat.js}、src/bridge/{console.js,voice.js,telemetry.js}：SDK 按需加载；失败/能力拒绝 409 等结构化 code/error/hint；telemetry 暴露 lastCapability*
  - plugins/SurfCore-X/lib/{qq-backend-api.js,index.js,bridge.js} + config.example.json：/dsh-surfcore/api/qq-backend*；token 脱敏；保存不动桥接
  - desktop/renderer/qq-bridge/{backend-model.js,backend.jsx} + qq-bridge.jsx/model.js/widgets.jsx/index.html + renderer/bundle.js：后端切换与 LLBot 向导；llbot/external 收起 SnowLuma 面板
  - scripts/{build-portable.mjs,test-llbot-backend.mjs,test-qq-capabilities.mjs,test-qq-sdk-decouple.mjs,test-qqbridge-llbot-ui.mjs,test-audit.mjs,audit-bridge-harness.mjs,fixtures/onebot-server.mjs}：测试与审计登记；使用说明生成脚本补 LLBot
  - 文档：docs/plans/llbot-phase1.md、docs/reviews/oss-qq-engine-*.md、phase1-llbot-call-audit*.md、docs/cases/2026-12-20-llbot-phase1.md、README.md/README.en.md/CHANGELOG.md、docs/cases/README.md、docs/RELEASE-QUEUE.md、docs/HANDOFF.md
测过什么：test-llbot-backend 60/60、test-qq-capabilities 193、test-qqbridge-llbot-ui 317、test-qqbridge-model 114、test-qqbridge-ui-render、test-qq-engine 70、test-qq-engine-bot 5、test-qq-runtime 290、test-qq-sdk-decouple、desktop-qqbridge-shell、desktop-ui-state 16、renderer-grid-snap 7、snowluma-manager 18、snowluma-host-control/host-unify、snowluma-embed 9/9、client-parts 22 片、console-static、host-smoke OK；node scripts/test-audit.mjs → 98/98（exit 0）
构建与同步：node scripts/build-portable.mjs exit 0（2026-12-20 12:15:15）：dist/SurfCore-X-3.0.0-win-x64.zip 202,883,795 字节 / 5,709 条目；含 resources/app/{main.cjs,preload.cjs,embed-snowluma.cjs}、renderer/{bundle.js 799,418 B BF70789408F8B9EC,index.html 61,023 B 0A805DF597C883A4}、src/qq-runtime/{llbot.js,capabilities.js}、plugins/SurfCore-X/lib/qq-backend-api.js；无 config.json/用户 characters/memory/bili/backups，state 空目录。E 同步并核对 4,906 文件 / 0 差异（备份 quarantine，用户 config.json 10,082 B mtime 2026-12-19 19:48:43、state=7、characters=40、memory=1、modules=6、backups=5 保留）；D 同步并核对 767 文件 / 0 差异（备份 _backups\pre-llbot-20261220-1218，D config.json 11,934 B mtime 2026-12-19 12:15:48、state=96 文件保留；用户自定义 modules\builtin\memory 保留）
未验证/残余：真实 LLBot 登录/Auth Token/OneBot/QQ；真实 SnowLuma；真实 Electron 目视点击；test:regressions 全量；privacy-scan 基线；默认仍 legacy-snowluma，不依赖 SnowLuma 的完整等价协议能力尚未完成
建议层级：实现层（不改版本号 3.0.0；默认后端不变，LLBot 由用户自装自启）
改动层级：实现层 + 可选数据变更（仅用户点保存时写 config.json 的 qq.backend/qq.llbot；无自动迁移）
```

### 批次 2026-12-19 23:58 · 三页签 / QQ 桥接页 / SnowLuma 可选后端（待发布）
<!-- release-batch: start=2026-12-19T21:58+08:00 end=2026-12-19T23:58+08:00 commits=worktree -->

> 覆盖：`75c6080` 之后的未提交工作区改动（`commits=worktree`；在 21:57 动态视觉批次之上）。本轮：桌面顶栏改 **三页签**（主页面 / QQ 桥接 / 设置），设置页保持挂载保留未保存表单；原设置页顶部 Pills 快捷开关搬到主页面（模块/QQ/MC 开关）；新增 QQ 桥接原生页（四段状态带 + 8 子页签：总览/账号配置/进程注入/日志/调试/系统设置/更新与备份/官方 WebUI；管理员密码/TOTP/恢复码、锁定倒计时、错误带可重试）；新增 `plugins/SurfCore-X/lib/snowluma-api.js` + `/dsh-surfcore/api/snowluma/*`（SnowLuma 公开 HTTP API 代理：status/login/logout/overview、config/global-config、processes+action、logs、debug/actions+invoke、system/notifications/update/check；token 仅宿主内存、同源 + 64KB JSON、递归脱敏、写动作确认、统一 `{ok,data}` / `{ok:false,code,error,hint}`、no-store）；桌面宿主 `desktop/host/snowluma.mjs` 统一生命周期（`/dsh-surfcore/api/desktop/snowluma/{status,start,stop,restart}`，单飞、owned-only、kill 失败保留记录、CIM 失败 fail-closed、`snowluma.autoStart:false`/`SURFCORE_SKIP_AUTOSTART=1` 可关）；`desktop/embed-snowluma.cjs` + `desktop/preload.cjs` 用 `WebContentsView` 内嵌官方 WebUI（导航 allowlist、拒绝 window.open、session 权限清理、主窗口 will-navigate 守卫）；布局跨启动继承：`GET/POST /dsh-surfcore/api/desktop/ui-state` 原子写 `state/desktop-ui-state.json` + localStorage 兜底（修复随机端口导致 origin 变化丢布局）；`plugins/SurfCore-X/lib/services/services-status.js` 与 `/services` 错误码归一；修复 `scripts/build-portable.mjs` 漏拷 `desktop/preload.cjs` 与 `desktop/embed-snowluma.cjs`；README/README.en/CHANGELOG/使用说明同步。
>
> 明确未做（用户 2026-12-19 晚决定明天再做）：完全不依赖 SnowLuma 的内置 QQ 协议后端（LLBot / 其他开源后端 / 自研；LLBot 需 auth.luckylillia.com Auth Token，方案待确认）。

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 用户 m19860「把snowluma的功能整合进去」；m19871「除了现有的主页面和设置单开一页qq桥接」；m19879「把设置页上面的开关都搬到主页面」；m19887「snowluma所有功能整合进qq桥接」；追加（paraphrased）：主页面每次打开/刷新/重启继承上次布局；后续澄清（paraphrased）：不需要 SnowLuma 作为前置，项目本身要有其功能（顺延明天） |
| 修法 | 见 case「完整逻辑」；原生 React 管理页 + 公开 HTTP API 代理（不 iframe/不剥安全头）+ Electron WebContentsView 内嵌官方 WebUI；server-side 实例布局持久化；单一进程所有权；所有失败 `code/error/hint` 并在 UI 可见可重试 |
| 门禁 | 16 组：qqbridge-model（114 断言）、qqbridge-ui-render、desktop-qqbridge-shell、desktop-ui-state（16）、renderer-grid-snap（7）、snowluma-manager（18）、snowluma-host-control、snowluma-host-unify、snowluma-embed（9/9）、plugins test-snowluma-api、test-client-parts（22 片）、test-dashboard、test-module-sections、test-console-static、plugins test-host-smoke（SMOKE OK）；`node scripts/test-audit.mjs` → `Audit suite: 94/94 scripts passed.`（exit 0） |
| 构建与同步 | `node scripts/build-portable.mjs` exit 0（2026-12-19 23:47:24）：`dist/SurfCore-X-3.0.0-win-x64.zip` **202,783,571 字节 / 5,700 条目**；归档含 `resources/app/{main.cjs,preload.cjs,embed-snowluma.cjs}`、`renderer/{bundle.js,index.html}`、`plugins/SurfCore-X/lib/snowluma-api.js`，无 `config.json`、无用户 characters/memory/bili/backups，state 空目录（0 文件）。`renderer/bundle.js` 767,048 字节 sha16 `A39BC1791E276545`、`index.html` 55,041 字节 `D9C866896CECF036`、`bundle.css` 75 字节 `BAB79E8080A784D1`；`main.cjs` sha16 `441E3D3C2390019A`、`preload.cjs` `CBA566033100F7EB`、`embed-snowluma.cjs` `EBAAA423233CA16B`。E 便携 app 已同步并全量核对 **4,897 文件 / 0 差异**；E 用户数据保留：`config.json` 10,082 字节 mtime 19:48:43，state=6、characters=26、memory=1、bili=0、backups=2、modules=6、services=0；旧代码备份 `C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-qqbridge-20261219-2350`。D 运行副本同步 plugins/SurfCore-X（junction 自动）、src/scripts/tools/dsh/docs/assets + 顶层文档，核对 **789 文件 / 0 差异**；D `config.json`（11,934 字节 mtime 12:15:48）与 state（96 文件）不动；旧代码备份 `D:\才不是大肥鱼\surfcore\_backups\pre-qqbridge-20261219-2355`（774 文件） |
| 已知坑 | robocopy `/XD services` 按目录名全局排除会漏 `plugins/SurfCore-X/lib/services/`（后改完整路径排除并重同步）；PowerShell `$D`/`$d` 大小写不敏感导致误建工作区根目录，已隔离到 `C:\Users\18136\.dsh\_quarantine\surfcore-stray-sync-20261219-2358` |
| 未验证 | 真实 Electron 窗口目视/点击（三页签、Pills、布局跨重启、80px 网格、WebContentsView 内嵌）；真实 SnowLuma 进程登录/TOTP/429/OneBot/QQ（扫码在官方 QQ 客户端，SnowLuma WebUI 无扫码）；`npm run test:regressions` 全量；`npm run privacy-scan` 基线；不依赖 SnowLuma 的协议后端未开始 |
| case | `docs/cases/2026-12-19-qqbridge-snowluma.md`（旧批次：`docs/cases/2026-12-19-dynamic-visual.md`、`2026-12-19-dashboard-grid-snap.md`） |
| 建议版本 | `3.0.0`（沿用；编辑会话不 bump） |
| 交接块 | 见下（可直接转发） |

**交接块（可直接转发）**：

```text
批次：2026-12-19 23:58 · 三页签 / QQ 桥接页 / SnowLuma 可选后端（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree；在 21:57 动态视觉批次之上）
改了哪些文件：
  - desktop/renderer/main.jsx：三页签 dashboard/qqbridge/settings（--sc-tab-index，3 页签滑块）；Pills 搬到主页面 .sc-pills-bar；设置页常驻 hidden
  - desktop/renderer/qq-bridge.jsx + desktop/renderer/qq-bridge/{model.js,widgets.jsx,panels-overview.jsx,panels-config.jsx,panels-ops.jsx,panels-system.jsx}：QQ 桥接四段状态带 + 8 子页签 + ErrorBlock/AuthGate/ConfirmButton/SnowLumaLogin；5s 轮询（隐藏页停）、日志 3s
  - desktop/renderer/index.html：.sc-qqbr-* 样式、三页签滑块、80px 网格/动效（含前两批）
  - desktop/embed-snowluma.cjs（新）、desktop/preload.cjs（新）、desktop/main.cjs：WebContentsView 内嵌官方 WebUI、IPC allowlist、will-navigate/will-redirect 守卫、autoStart 可关、退出销毁顺序
  - desktop/host/server.mjs + desktop/host/ctx.mjs：/api/desktop/snowluma/{status,start,stop,restart}、/api/desktop/ui-state（state/desktop-ui-state.json 原子写）、/services 失败归一、注入 snowlumaControl
  - desktop/host/snowluma.mjs：单飞 start/stop/restart、owned-only、kill 失败保留记录、PID CIM 校验 fail-closed、外部实例不杀
  - plugins/SurfCore-X/lib/snowluma-api.js（新）+ lib/index.js：/dsh-surfcore/api/snowluma/* 代理（status/login/logout/overview、config/global-config、processes+action、logs、debug/actions+invoke、system/notifications/update/check；token 仅宿主内存、no-store、脱敏、写确认、错误 code/error/hint）
  - plugins/SurfCore-X/lib/services/services-status.js + lib/index.js：/services 的 snowluma 走宿主控制或外部接管、错误码统一；src/snowluma-conn.js 等
  - scripts/build-portable.mjs：拷贝 main.cjs 后循环 copy preload.cjs/embed-snowluma.cjs，缺失即阻断
  - 新增/更新测试：scripts/test-qqbridge-model.mjs、test-qqbridge-ui-render.mjs、test-desktop-qqbridge-shell.mjs、test-desktop-ui-state.mjs、test-snowluma-manager.mjs、test-snowluma-host-control.mjs、test-snowluma-host-unify.mjs、test-snowluma-embed.mjs、plugins/SurfCore-X/scripts/test-snowluma-api.mjs 等
  - 文档：README.md / README.en.md / CHANGELOG.md / 使用说明.md（三页签、Pills 搬家、80px 网格、布局继承、QQ 桥接页、SnowLuma 可选后端、autoStart、build-portable 修复）；docs/cases/2026-12-19-qqbridge-snowluma.md（新）；docs/cases/README.md、docs/RELEASE-QUEUE.md、docs/HANDOFF.md
测过什么：16 组全过（qqbridge-model 114 断言、qqbridge-ui-render、desktop-qqbridge-shell、desktop-ui-state 16、renderer-grid-snap 7、snowluma-manager 18、snowluma-host-control、snowluma-host-unify、snowluma-embed 9/9、plugins test-snowluma-api、client-parts 22 片、dashboard、module-sections、console-static、host-smoke SMOKE OK）；node scripts/test-audit.mjs → 94/94（exit 0）
构建与同步：node scripts/build-portable.mjs exit 0（2026-12-19 23:47:24）：dist/SurfCore-X-3.0.0-win-x64.zip 202,783,571 字节 / 5,700 条目；含 resources/app/{main.cjs,preload.cjs,embed-snowluma.cjs}、renderer/{bundle.js,index.html}、plugins/SurfCore-X/lib/snowluma-api.js；不含 config.json/用户 characters/memory/bili/backups，state 空目录（0 文件）。E 便携 app 同步并核对 4,897 文件 / 0 差异，用户 config.json（10,082 字节 mtime 19:48:43）/state=6/characters=26/memory=1/bili=0/backups=2/modules=6/services=0 保留；D 运行副本同步（plugins/SurfCore-X junction、src/scripts/tools/dsh/docs/assets + README 等）核对 789 文件 / 0 差异，D config.json（11,934 字节 mtime 12:15:48）/state=96 不动；旧代码备份分别在 C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-qqbridge-20261219-2350 与 D:\才不是大肥鱼\surfcore\_backups\pre-qqbridge-20261219-2355
未验证/残余：真实 Electron 目视/点击、真实 SnowLuma 登录/TOTP/429/OneBot/QQ、test:regressions 全量、privacy-scan 基线；不依赖 SnowLuma 的内置 QQ 协议后端未开始（用户决定明天再议）
建议层级：实现层（UI/路由/桌面宿主/测试；未改版本号）
改动层级：实现层（新增本地 state 文件 desktop-ui-state.json/snowluma-desktop.json；token 仅内存；不改用户 config）
```

### 批次 2026-12-19 21:57 · 桌面控制台动态视觉交互增强（待发布）
<!-- release-batch: start=2026-12-19T21:40+08:00 end=2026-12-19T21:57+08:00 commits=worktree -->

> 覆盖：`75c6080` 之后的未提交工作区改动（`commits=worktree`；在 21:22 网格吸附批次之上）。改动：`desktop/renderer/index.html` 追加纯 CSS 动态样式（tabs 滑块、毛玻璃顶栏/仪表盘条、卡片/列表/消息/通知/弹窗错峰入场、hover/按压/焦点反馈、80px 网格覆盖层、`prefers-reduced-motion` 降级）；`desktop/renderer/main.jsx` 加 `data-active`；`desktop/renderer/dashboard.jsx` 加 `animationDelay`；`plugins/SurfCore-X/lib/client/parts/00-core-base.js` 追加 `qbw-*` 动效并同步 `parts/manifest.json`（00 片 334 行、其余 from/to 整体 +22、总 7134 行）→ `node plugins/SurfCore-X/scripts/build-client.mjs` 重拼 `lib/client.js`（7134 行、22 段、sha16 `80351FFA2FF7B501`）。构建：`node scripts/build-portable.mjs` exit 0（2026-12-19 21:57:43）：`dist/SurfCore-X-3.0.0-win-x64.zip` 202,699,494 字节 / 5,689 条目；`bundle.js` 664,005 字节 sha16 `E737FE51FE72C19A`、`index.html` 35,825 字节 sha16 `8DC63E36BCC8DCC1`、`bundle.css` 75 字节；源码=dist；E 应用 `renderer/{bundle.js,bundle.css,index.html}` 与 `plugins/SurfCore-X/lib/client.js|parts/00-core-base.js|parts/manifest.json` 已同步且哈希一致（E 用户 `config.json` mtime 19:48:43、`state/` 6 文件保留）；D 插件三文件已同步（哈希一致）。

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 用户（原话，m19684）：「增强页面的动态视觉交互效果」 |
| 修法 | 见 case「完整逻辑」。纯 CSS + 少量 React `animationDelay`；零新依赖、零数据改动、零接口改动；不改变布局/拖动/吸附逻辑 |
| 门禁 | `node scripts/test-renderer-grid-snap.mjs` → 7 checks 通过；`node plugins/SurfCore-X/scripts/test-client-parts.mjs` → 22 片 ≤400 行、拼接一致；`node scripts/test-console-static.mjs` → 全部通过；`node scripts/test-audit.mjs` → `Audit suite: 94/94 scripts passed.`（exit 0）；`node desktop/scripts/build-renderer.mjs` → exit 0；无头 Edge+CDP 冒烟 → `exceptions=[]`、tabs 滑块 `matrix(1,0,0,1,81,0)`、`qbw-view-in`、网格 `::before` 展开 opacity 1。**未实测**：真实 Electron 窗口目视与 60fps 体感；`prefers-reduced-motion` 目视；`npm run test:regressions` 全量 |
| case | `docs/cases/2026-12-19-dynamic-visual.md` |
| 建议版本 | `3.0.0`（沿用） |
| 交接块 | 见下（可直接转发） |

**交接块（可直接转发）**：

```text
批次：2026-12-19 21:57 · 桌面控制台动态视觉交互增强（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree；在 21:22 网格吸附批次之上）
改了哪些文件：
  - desktop/renderer/index.html：追加纯 CSS 动态样式（--sc-ease 变量、顶栏半透明+blur(14px) saturate(130%)+呼吸点、.sc-tabs::before 滑块 data-active、.sc-btn/.sc-pill/.sc-select/.sc-input/.sc-search-* hover/focus、.sc-dash-bar 毛玻璃、.sc-card 入场 sc-card-in + hover 上浮、.sc-conv/.sc-msg/.sc-notice/.sc-modal-overlay/.sc-modal/.sc-loading 入场、滚动条 hover、网格改 ::before 覆盖层、prefers-reduced-motion 降级）
  - desktop/renderer/main.jsx：.sc-tabs 容器加 data-active={tab}
  - desktop/renderer/dashboard.jsx：卡片/会话行/消息行/通知项加 animationDelay 错峰（不改布局与拖动/吸附逻辑）
  - plugins/SurfCore-X/lib/client/parts/00-core-base.js：追加 qbw-* 动效（view 入场、卡片/行/按钮/输入/标签/状态点/进度条/弹窗过渡、reduced-motion 降级）
  - plugins/SurfCore-X/lib/client/parts/manifest.json：00 片 312→334 行、其余 21 片 from/to +22、总行 7112→7134
  - 重拼 plugins/SurfCore-X/lib/client.js（7134 行、22 段、sha16 80351FFA2FF7B501）
  - 重建 desktop/renderer/bundle.js（664,005 字节 sha16 E737FE51FE72C19A）、复制的 index.html（35,825 字节 sha16 8DC63E36BCC8DCC1）
  - 新增 docs/cases/2026-12-19-dynamic-visual.md；docs/cases/README.md 登记；docs/RELEASE-QUEUE.md 本批次；docs/HANDOFF.md 快照
测过什么：node scripts/test-renderer-grid-snap.mjs 7/7；node plugins/SurfCore-X/scripts/test-client-parts.mjs 通过（22 片、≤400 行）；node scripts/test-console-static.mjs 全部通过；node scripts/test-audit.mjs 94/94（exit 0）；node desktop/scripts/build-renderer.mjs exit 0；无头 Edge+CDP 冒烟 exceptions=[]，tabs 滑块 matrix(1,0,0,1,81,0)，qbw-view-in 生效，网格覆盖层 opacity 1
构建与同步：node scripts/build-portable.mjs exit 0（2026-12-19 21:57:43）：dist/SurfCore-X-3.0.0-win-x64.zip 202,699,494 字节 / 5,689 条目；源码=dist 的 bundle.js/index.html 哈希一致；E 应用 renderer 三文件 + plugins/SurfCore-X/lib/client.js|parts/00-core-base.js|parts/manifest.json 已同步且哈希一致（用户 config.json mtime 19:48:43、state/ 6 文件保留）；D 运行副本 plugins 三文件已同步（哈希一致），docs 待同步
建议层级：实现层（仅桌面渲染与插件前端样式）
改动层级：实现层（无 API、无配置结构、无数据存储变更）
case 文档路径：docs/cases/2026-12-19-dynamic-visual.md
完整逻辑与爆炸半径：见 case 七步；仅渲染进程/设置页 CSS，零用户数据/密钥/花钱路径
失败路径：纯视觉层无新接口；分片行数漂移由 test-client-parts 以 code/error/hint 拦住（本次已修 manifest）；无头冒烟收集 JS 异常 exceptions=[]
还没验证：真实 Electron 窗口目视与 60fps 体感；prefers-reduced-motion 目视；npm run test:regressions 全量
回滚：git checkout 五个源码文件 + 重新 build-client/build-renderer/build-portable；或还原 E 应用内旧 bundle.js/index.html
```

**状态**：待发布

---

### 批次 2026-12-19 21:22 · 仪表盘布局 80px 网格吸附（待发布）
<!-- release-batch: start=2026-12-19T21:03+08:00 end=2026-12-19T21:22+08:00 commits=worktree -->

> 覆盖：`75c6080` 之后的工作区改动（未提交，`commits=worktree`；在 20:35 仪表盘批次之上）。改动：新增 `desktop/renderer/layout-grid.js`（`GRID=80`、`MIN_W=280`、`MIN_H=140`、`snapRect` 纯函数）；`desktop/renderer/dashboard.jsx` 拖动/缩放结束与 lost-capture 调 `snapCard` 吸附、`GAP=GRID=80`、`gridMetrics` 列宽对齐 80（不足最小宽再减列）、`computeAutoLayout`/`reconcileLayout`/`addSection` 输出吸附、`sc-grid` 拖动时加 `is-layout-active`；`desktop/renderer/index.html` 增加 80px 淡网格 CSS（空闲隐藏）；新增 `scripts/test-renderer-grid-snap.mjs`。已重建 `desktop/renderer/bundle.js`（`node desktop/scripts/build-renderer.mjs` exit 0，661,555 字节 sha16 `27B552973B55F2C2`）；`node scripts/build-portable.mjs` exit 0（2026-12-19 21:29:11）：zip 202,695,676 字节 / 5,689 条目；E 应用 `renderer/bundle.js|bundle.css|index.html` 已同步（哈希一致，用户 `config.json`/`state/` 保留）；D 运行副本 `docs/` 已同步。

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 用户（原话）：「把主页面的各个分区的大小和位置的改成有隐藏的网格，大小和位置都是在拖动完毕后自动磁吸到最近的网格上，这样方便对齐，提升整体美观性」；后追加「呃，格子太小了，把格子边长增大五倍」 |
| 修法 | 见下交接块「改了哪些文件」。要点：拖动/缩放过程中保持跟手自由坐标，松手（pointerup / lost-capture）才 `snapRect` 磁吸到最近 80px 格点（16px × 5）；自动排布、缺卡补位、添加分区都输出网格对齐矩形；拖动时显示 80px 淡网格，空闲隐藏；`hidden` 保留、不越界、最小 320×160（容器 <320 时退回 280/容器宽）；自动排布间距 `GAP=80` |
| 门禁 | `node scripts/test-renderer-grid-snap.mjs` → 7/7 通过；`node scripts/test-audit.mjs` → `Audit suite: 94/94 scripts passed.`；`node plugins/SurfCore-X/scripts/test-client-parts.mjs` → 22 片拼接一致；`node desktop/scripts/build-renderer.mjs` → exit 0，bundle 内含 `snapRect` / `is-layout-active`。**未实测**：无头 Edge+CDP 真实指针拖动落点目视；`npm run test:regressions` 全量 |
| case | `docs/cases/2026-12-19-dashboard-grid-snap.md` |
| 建议版本 | `3.0.0`（沿用） |
| 交接块 | 见下（可直接转发） |

**交接块（可直接转发）**：

```text
批次：2026-12-19 21:22 · 仪表盘布局 80px 网格吸附（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree；在 20:35 仪表盘批次之上）
改了哪些文件：
  - 新增 desktop/renderer/layout-grid.js（GRID=80、MIN_W=280、MIN_H=140、snapRect(rec,containerW)：x/y/w/h 最近 80 格点；w≥320、h≥160；w 上限 floor(rawW/80)*80；不越界；保留 hidden）
  - desktop/renderer/dashboard.jsx：import layout-grid；GAP=GRID=80；onMoveEnd/onMoveLostCapture/onResizeEnd/onResizeLostCapture 调 snapCard(id)；gridMetrics 列宽取 80 倍数（不足最小宽再减列）；computeAutoLayout/reconcileLayout/addSection 输出吸附矩形；sc-grid 拖动时加 is-layout-active
  - desktop/renderer/index.html：.sc-grid background-size 80px；.sc-grid.is-layout-active 画 80px 淡网格（空闲隐藏）
  - 新增 scripts/test-renderer-grid-snap.mjs（7 项检查）
  - 重建 desktop/renderer/bundle.js；重建便携包 dist/SurfCore-X-3.0.0-win-x64.zip 并同步 D 运行副本与 E 应用（保留用户 config.json/state）
测过什么：node scripts/test-renderer-grid-snap.mjs 7/7；node scripts/test-audit.mjs 94/94；node plugins/SurfCore-X/scripts/test-client-parts.mjs 通过；node desktop/scripts/build-renderer.mjs exit 0
构建与同步：build-renderer → desktop/renderer/bundle.js 661,555 字节（sha16 27B552973B55F2C2）、index.html 26,003 字节（sha16 2D87118B2AD68DD8）；build-portable exit 0（2026-12-19 21:29:11）：dist/SurfCore-X-3.0.0-win-x64.zip 202,695,676 字节 / 5,689 条目；源码=dist=zip 内 bundle 一致，index.html 源码=dist=E 一致；E 用户 config.json mtime 19:48:43 与 state/ 保留；D docs/ 已同步
建议层级：实现层（纯前端桌面渲染）
改动层级：实现层（无 API、无配置结构变更）
case 文档路径：docs/cases/2026-12-19-dashboard-grid-snap.md
完整逻辑与爆炸半径：见 case 七步；仅渲染进程 localStorage 布局数据被吸附对齐，不动后端/state/密钥/花钱
失败路径：布局保存失败仍走既有 saveError 警告条；snapRect 纯函数对非数字输入回落默认值，不抛异常
还没验证：真实无头 CDP 拖动落点目视；npm run test:regressions 全量
回滚：删 layout-grid.js + 还原 dashboard.jsx/index.html 三处 + 重建 bundle 并重启桌面应用；localStorage 旧布局仍可读
```

**状态**：待发布

---

### 批次 2026-12-19 20:35 · 桌面主页面「仪表盘」、设置页签、模块主页面分区与 SnowLuma 自动管理（待发布）
<!-- release-batch: start=2026-12-19T19:50+08:00 end=2026-12-19T20:35+08:00 commits=worktree -->

> 覆盖：`75c6080` 之后的工作区改动（未提交，`commits=worktree`；在 19:15 / 19:40 独立运行批次之上）。本批登记：桌面主页面仪表盘（插件仪表盘服务 `lib/services/dashboard.js` + 桥接 `GET /api/dashboard/qq` + QQ 通知采集 + `desktop/renderer/` 重写）、模块主页面分区（`registry.js` 的 `app.sections` / `ctx.dashboard.register` / `collectDashboardSections` + 5 个内置模块）、SnowLuma 自动发现/拉起/停止（`desktop/host/snowluma.mjs` + `desktop/main.cjs` 生命周期）。行号快照：2026-12-19 20:35（源码 20:31 后冻结；文档写于 20:41–20:44）。`desktop/renderer/bundle.js` 20:12:45 重建为 660,504 字节（`bundle.css` 75 字节）；**`dist/` 已重建：`dist/SurfCore-X-3.0.0-win-x64.zip` 最终 202,694,091 字节 / 5,688 条目 / 20:57:45（`node scripts/build-portable.mjs` exit 0；初建 20:54:14 为 202,694,084 字节，20:57 README 回填后重打 zip），已同步 D / E（E 保留用户 `config.json` 与 `state/`；哈希见交接块「构建与同步」）。**

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 桌面版打开是整页设置表单，看不出当前状态；用户要「主页像仪表盘」：核心 API 连接信息、QQ 登录 / 桥接 / 账号、所在群聊与私聊 / 对话记录（管理员要有标签）；卡片可拖动 / 缩放 / 增删并记住布局；群禁言 / 解除、踢人 / 退群、管理员 / 入群变更要显著弹窗提示且确认后不重弹；模块也能往主页面加分区；桌面端应自动发现并拉起本机已装 SnowLuma（`D:\SnowLuma`），退出时只关自己拉起的那个（第三方专有本体不打包，EULA §5.4） |
| 修法 | 见下交接块「改了哪些文件」。要点：新增 `plugins/SurfCore-X/lib/services/dashboard.js`（681 行）只读聚合 core/modules/qq/notices（`buildCore :252`、`buildModules :309`、`buildQqSection :361`、`buildQq :534`、`buildDashboard :582`、`handleDashboard :615`、`handleNoticesAck :628`）；`lib/index.js:77 / :2429-2434 / :3030-3031` 接线；`src/bridge/console.js:880-925` 新增 `GET /api/dashboard/qq`（成功原子写 `state/qq-overview.json`，rpc 缺失 / 失败回 200 degraded+cached+error）；`src/runtime/main.js:8025-8173` 四个 `bot.onNotice` 采集通知并原子写 `state/dashboard-notices.json`（≤200）；`registry.js:109 / :131-171 / :255-258 / :991-1022 / :1303-1382` 增 `app.sections`、`ctx.dashboard.register`、`collectDashboardSections`（collector 默认 3s 超时、失败隔离、同 id 运行时覆盖）；5 个内置模块 manifest `app.sections` + collector；新增 `desktop/host/snowluma.mjs`（727 行：状态机 starting/running/external/needs-login/not-installed/failed/stopped，`ensureSnowLuma :374-616`、`stopSnowLuma :630-727` 只杀 owned+pid 活+目录一致的进程，原子写 `state/snowluma-desktop.json`）；`desktop/main.cjs`（182 行）`:108-131` 窗口加载后后台 `ensureSnowLuma`（`SURFCORE_SKIP_AUTOSTART` 可跳过），`:153-182` 退出 `host.close()` → `stopSnowLuma`（2s 超时）→ `app.quit()`；`desktop/renderer/dashboard.jsx`（1420 行，6 张固定卡 + 模块 section 卡、5s 轮询、拖动 / 缩放 / localStorage 布局、添加 / 移除 / 重置、通知弹窗确认、ErrorBlock 三行错误）、重写 `main.jsx`（305 行：主页面 / 设置双页签，设置页首次打开后常驻不丢未保存修改）、新增 `api.js`（169 行，code/error/hint）、重写 `index.html`；重建 `bundle.js`（20:12:45，660,504 字节）/ `bundle.css`（75 字节）；新增 `test-dashboard.mjs` / `test-module-sections.mjs` / `test-snowluma-manager.mjs` |
| 门禁 | 本 case 2026-12-19 20:41–20:42 亲跑 exit 0：`node plugins/SurfCore-X/scripts/test-dashboard.mjs` → `dashboard tests OK`；`node plugins/SurfCore-X/scripts/test-module-sections.mjs` → `模块主页面分区测试：通过 3 组，失败 0 组`；`node scripts/test-snowluma-manager.mjs` → `全部通过：14 项（临时目录已清理，未启动真实进程、未打开真实端口）`；`node scripts/test-audit.mjs` → `Audit suite: 94/94 scripts passed.`。lead 20:32–20:35 实报：test-modules 23 通过、test-modules-route 9 通过、test-module-selfcheck、test-qq-extra 9、test-voice-health、test-bili-automation、test-local-agent 通过、test-qq-engine 70 通过、test-qq-engine-bot 5 通过、test-qq-runtime 290 通过、test-host-smoke `SMOKE OK`；临时宿主 E2E（temp config + `startHost()`）：`GET /dsh-surfcore/api/dashboard` 200 且 `{ok:true,time,core,modules,qq,notices}` 完整、`core.ports.snowlumaWebui=5099`、通知→ack→清空、空 body `POST notices/ack` → 400 `dashboard.ack.empty`、`qq-overview.json`+`social-v2.json`+`self-identity.json` 下角色 / 群名 / 私聊回退生效、`/api/dashboard/qq` 无 rpc 时 200 degraded；无头 Edge+CDP 两套探针 27 步 + 13 步通过（本 case 未复跑）。**未实测**：真实 Electron 窗口目视；SnowLuma 真实拉起 / 退出 taskkill / 真实端口（单测全注入 Fake）；真实 QQ 群通知事件；真实 OneBot RPC 字段差异；真实 QQ / SnowLuma / OneBot / 模型 SSE 端到端；`npm run test:regressions` 全量（20:35 后未复跑）；`npm run privacy-scan` 基线未复核；`dist/` 已重建（202,694,091 字节 / 5,688 条目 / 20:57:45，D/E 已同步核对），未 `git add` / commit / bump；`CHANGELOG.md` 未补；前轮遗留：B 站生物钟 / 自动化、`/model-options`、install / diagnose、pet-chat 未独立适配 |
| case | `docs/cases/2026-12-19-dashboard-home.md` |
| 建议版本 | `3.0.0`（沿用） |
| 交接块 | 见下（可直接转发） |

**交接块（可直接转发）**：

```text
批次：2026-12-19 20:35 · 桌面主页面「仪表盘」、设置页签、模块主页面分区与 SnowLuma 自动管理（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree；在 19:15 / 19:40 独立运行批次之上）
改了哪些文件：
  - 新增 plugins/SurfCore-X/lib/services/dashboard.js（681 行）：只读聚合服务 —— buildCore（agent 配置掩码/apiKeyMasked、mode/localMode、端口、MCP 服务器、snowlumaDesktop）、buildModules、buildQq/buildQqSection（角色 owner/admin/member、ownerQQ 取真实 config、群/私聊/最近 50 条消息、缓存降级）、activeNotices（24h TTL + ack 过滤 + 去重 + 升序取 50）、handleDashboard（GET，错误 500 dashboard.build.failed）、handleNoticesAck（POST，写 state/dashboard-notices-ack.json；400 dashboard.ack.invalid_json / invalid_body / empty，405 method，500 write_failed）
  - plugins/SurfCore-X/lib/index.js:77 / :2429-2434 / :3030-3031：接入 /dsh-surfcore/api/dashboard 与 /dashboard/notices/ack 路由，依赖注入 readUnified/readQqConfig/bridgeStatus/callBridge/currentDshUrl/VERSION/moduleHost/stateDir/readJson/writeJsonAtomic/json/readBody
  - src/bridge/console.js:18-221（dashboardQqTrimMessage 28-47、dashboardQqMapLimit 49-62、makeConsoleQqRpc 70-85、buildQqOverview 87-221）；:880-925 新增 GET /api/dashboard/qq（console token 鉴权后；qqEngine.request 优先、bot.request 退回；成功原子写 state/qq-overview.json；rpc 缺失/失败 → 200 {ok:true,degraded:true,cached,error:{code:'qq.rpc_unavailable'|'qq.overview_failed',...}}）
  - src/runtime/main.js:8025-8173：QQ 群通知采集（group_ban/group_decrease/group_admin/group_increase 四个 bot.onNotice；recordDashboardNotice 同步原子写 state/dashboard-notices.json 最多 200 条，UUID；后台补群名/昵称/操作人并回写；失败只 log）
  - plugins/SurfCore-X/lib/modules/registry.js:32-40/:109/:131-171（normalizeSections 告警不抛）/:255-258（collect 超时默认 3000ms，SURFCORE_MODULE_DASHBOARD_TIMEOUT_MS，最小 50）/:741/:768/:811（停用清理 Map）/:991-1022（ctx.dashboard.register：id/title/collect 校验 + ModuleError('module.dashboard-section') + dispose）/:1303-1382（collectDashboardSections：manifest app.sections 静态分区 + 运行时 collector，失败隔离 error{code:'dashboard.section.failed',error,hint}，同 id 运行时覆盖，排序）
  - 5 个内置模块 manifest.json app.sections + index.js collector（voice :67 / bili :36 / memory :61 / minecraft :83 / qq-extra :228 附近）：各 1 个 overview 分区；plugins/surfcore/ 镜像同步
  - desktop/main.cjs（182 行）：:16-44 reportSnowLumaFailure（写 failed 状态 + console.error）；:72-136 whenReady 仍先 startHost→loadURL（:101-106）；:108-131 窗口加载后后台 ensureSnowLuma（dataDir=appRoot，AbortController，SURFCORE_SKIP_AUTOSTART 可跳过；失败不阻塞首屏）；:153-182 before-quit：host.close()（停 QQ 桥接等）→ snowLumaAbort.abort() → Promise.race([stopSnowLuma, 2000ms]) → app.quit()
  - 新增 desktop/host/snowluma.mjs（727 行）：状态文件 state/snowluma-desktop.json（.tmp + rename 原子写；字段 state/owned/pid/homeDir/webuiUrl/error/hint/updatedAt；状态 starting|running|external|needs-login|not-installed|failed|stopped）；ensureSnowLuma（:374-616）①http/ws 已在听→running(owned 沿用记录) 或 external；②WebUI 在听→needs-login 不重复启动；③未安装→not-installed；④resolveSnowLumaLaunchSpec（:253-289：<home>/index.mjs + <home>/node.exe → DSH_NODE → node，cwd=<home>，detached:false/windowsHide/stdio ignore）；⑤starting→spawn→轮询 400ms 最多 40s→running；失败/超时清理自己 PID→failed（error+hint）；stopSnowLuma（:630-727）：仅 owned:true && pid 存活 && 当前安装目录与记录 homeDir 相同（sameSnowLumaPath，win32 小写比较）才 taskkill /PID /T /F；external/非 owned/已死 pid 不杀；目录不一致写 external+error 不杀；WebUI 解析（:166-203：显式 webuiPort→runtime.json 多路径→默认 5100；D:\SnowLuma → 5099）；发现复用插件 snowluma-install.js（:210-245）
  - 新增 desktop/renderer/dashboard.jsx（1420 行）：6 张固定卡（core / qq-login / qq-bridge / qq-account / qq-groups / qq-privates）+ 模块 section 卡（id section:<moduleId>:<sectionId>，重名 #n）；每 5 秒轮询 + 刷新按钮；布局纯函数（clampRect/gridMetrics/computeAutoLayout/reconcileLayout）、localStorage['surfcore.desktop.dashboard.layout.v1'] 持久化、拖动/缩放（pointer events）、添加分区 / 移除（hidden）/ 重置布局；整页错误面板 + 重试并保留旧数据；卡片 ErrorBlock 展示 code/error/hint；NoticesModal 通知确认（POST /dashboard/notices/ack {ids}）
  - 重写 desktop/renderer/main.jsx（305 行）：顶栏「主页面（仪表盘）/ 设置」双页签 + 刷新；默认 tab='dashboard'；设置页首次打开才挂载之后 display:none 常驻（保留未保存修改）；Pills 设置页开关 5s 仅在页面非 hidden 时刷新；RenderBoundary + SettingsView 可读错误不白屏
  - 新增 desktop/renderer/api.js（169 行）：API='/dsh-surfcore/api' 统一请求层；ApiError/toErrorView（hint 恒非空）；checkResponse 同时判 !res.ok 与 data.ok===false；getJson/postJson；重写 desktop/renderer/index.html；重建 desktop/renderer/bundle.js（20:12:45，660,504 字节）与 bundle.css（75 字节）
  - 新增测试：plugins/SurfCore-X/scripts/test-dashboard.mjs、plugins/SurfCore-X/scripts/test-module-sections.mjs、scripts/test-snowluma-manager.mjs
  - 文档：新增 docs/cases/2026-12-19-dashboard-home.md；docs/RELEASE-QUEUE.md 顶部批次 2026-12-19 20:35；docs/cases/README.md 索引行；docs/HANDOFF.md 新快照；README.md / README.en.md 桌面主页面（仪表盘）/ 设置页签 / 模块分区 / SnowLuma 自动管理说明（并注明 dist 已由 lead 重建并回填实际产物事实）
测过什么：本 case 2026-12-19 20:41–20:42 亲跑均 exit 0：`node plugins/SurfCore-X/scripts/test-dashboard.mjs` → `dashboard tests OK`；`node plugins/SurfCore-X/scripts/test-module-sections.mjs` → `模块主页面分区测试：通过 3 组，失败 0 组`；`node scripts/test-snowluma-manager.mjs` → `全部通过：14 项（临时目录已清理，未启动真实进程、未打开真实端口）`；`node scripts/test-audit.mjs` → `Audit suite: 94/94 scripts passed.`。lead 2026-12-19 20:32–20:35 实报：test-modules 23 通过、test-modules-route 9 通过、test-module-selfcheck、test-qq-extra 9、test-voice-health、test-bili-automation、test-local-agent 通过、test-qq-engine 70 通过、test-qq-engine-bot 5 通过、test-qq-runtime 290 通过、test-host-smoke SMOKE OK；临时宿主 E2E：GET /dsh-surfcore/api/dashboard 200 且 {ok:true,time,core,modules,qq,notices} 完整、core.ports.snowlumaWebui=5099、通知→ack→清空、空 body POST notices/ack → 400 dashboard.ack.empty、qq-overview.json+social-v2.json+self-identity.json 下角色/群名/私聊回退生效、/api/dashboard/qq 无 rpc 时 200 degraded；无头 Edge+CDP 两套探针 27 步 + 13 步通过（真实仪表盘渲染、错误面板+重试、拖动/缩放持久化、通知确认、添加/移除/重置布局、设置页签保留未保存修改、设置页报红不白屏、刷新）
构建与同步：`node desktop/scripts/build-renderer.mjs` → desktop/renderer/bundle.js 660,504 字节、bundle.css 75 字节（2026-12-19 20:12:45）。`node scripts/build-portable.mjs` exit 0（20:54:14 完成）；最终 dist/SurfCore-X-3.0.0-win-x64.zip 202,694,091 字节（193.3 MB）/ 5,688 条目 / 20:57:45（README 回填后按 build 脚本同款 tar 命令重打；初建 202,694,084 字节）。resources/app 平铺布局：host/snowluma.mjs 31,688（sha16 159A723FED9B7EA2）、renderer/bundle.js 660,504（2272B208A51CCA8B）、renderer/bundle.css 75（BAB79E8080A784D1）、main.cjs 8,315（2E7170B70DDEC316）、plugins/SurfCore-X/lib/services/dashboard.js 28,830（1E86A56392554736）、plugins/SurfCore-X/lib/modules/registry.js 65,994（9254D7B8548BAA3F）、src/bridge/console.js 300,167（EB209D82DA730DBD）、src/runtime/main.js 442,450（F6C0D70BE85904D9），源码↔dist 哈希一致；state/ 0 文件且无 config.json。已同步 D（plugins/surfcore 为 junction，哈希一致，config.json 未动）与 E（关键 9 文件哈希一致；用户 config.json 10,082 字节 mtime 19:48:43 与 state/ 5 文件 mtime 19:52:23 保留）。
建议层级：实现层（桌面壳 + 插件服务 + 桥接 console + QQ 运行时 + 模块注册表；DSH 插件模式/旧设置页向后兼容）
改动层级：实现层（新增 dashboard 聚合服务与 SnowLuma 管理器、桌面渲染重写、模块分区扩展点；无配置结构变更，无需迁移）
case 文档路径：docs/cases/2026-12-19-dashboard-home.md
完整逻辑与爆炸半径：见 case「完整逻辑」七步。进程：1 桌面壳（宿主进程内）+ 1 QQ 桥接 + 0~5 MCP + 0~1 新增 SnowLuma child（可选）；新增读接口 3 个（dashboard、notices/ack 写、console /api/dashboard/qq）；新增 state 文件 4 个（dashboard-notices.json ≤200、dashboard-notices-ack.json、snowluma-desktop.json、qq-overview.json）；不写用户 config、无新增花钱调用、不输出 apiKey 原文（mask + set）。静默≈2（仪表盘错误全部有 UI；仅通知补名失败与 SnowLuma 启动异常的 console 是日志级降级，后者另写 failed 状态）。
失败路径：dashboard handleDashboard 405 dashboard.method / 500 dashboard.build.failed；handleNoticesAck 405 dashboard.ack.method、400 invalid_json/invalid_body/empty、500 dashboard.ack.write_failed（都带 error+hint）；buildQq 降级：qq.bridge.not-running / qq.overview.degraded / qq.overview.unavailable（返回 200，前端 ErrorBlock 展示，保留缓存与旧数据）；console /api/dashboard/qq：qq.rpc_unavailable / qq.overview_failed（200 degraded）；模块 collector 失败/超时：error{code:'dashboard.section.failed', error, hint} 仅该卡；manifest sections 非法写 warnings 丢弃不抛；前端：dashboard.bad-shape、client.network、saveError 警告条、ackError 弹窗、RenderBoundary 渲染出错重试、SettingsView 失败可读不白屏；SnowLuma：ensureSnowLuma 不抛、失败写 state failed（error+hint），reportSnowLumaFailure 模块加载失败时直接原子写兜底。
还没验证：真实 Electron 窗口内目视（只做了 lead 的无头 Edge+CDP 探针，本 case 未复跑）；SnowLuma 真实自动拉起 / 退出 taskkill / 端口探测（test-snowluma-manager 全 Fake，未启动真实进程/端口）；真实 QQ 群禁言/踢人/退群/管理员/入群事件触发通知（只静态接线，无真实事件或单测）；真实 OneBot RPC 返回字段与 mock 的差异（只防御性读取）；真实 QQ/SnowLuma/OneBot 端到端与真实模型 SSE；npm run test:regressions 全量（20:35 后未复跑）；npm run privacy-scan 基线（前轮遗留）；未 git add/commit/bump；CHANGELOG 未补；前轮遗留：B 站生物钟/自动化、/model-options、install/diagnose、pet-chat 未独立适配。
回滚：未提交工作区；已跟踪文件（src/runtime/main.js、src/bridge/console.js、plugins/SurfCore-X/lib/index.js、lib/modules/registry.js、lib/client.js、5 个内置模块 manifest/index.js、plugins/surfcore/ 镜像、docs、README*、CHANGELOG）先备份再 git checkout；新增未跟踪文件（services/dashboard.js、desktop/host/snowluma.mjs、desktop/renderer/{api.js,dashboard.jsx}、3 个新测试）rename 到 _backups/ 或 ~/.dsh/_quarantine/（AGENTS 铁律 6，不做不可逆删除）。只关 SnowLuma 自动拉起：SURFCORE_SKIP_AUTOSTART=1；只回退布局：前端 localStorage（重置布局 / 移除添加分区）；state/ 新增 4 个文件属用户数据，回滚代码后可保留；重新 build-renderer（或取 _backups 旧 bundle.js）并重启桌面应用 + 重启 QQ 桥接即回滚生效。重启矩阵见 case §5。
```

**状态**：待发布

---

### 批次 2026-12-19 19:15 · 脱离 DSH 独立运行：本地 Agent（`src/agent/`）与独立模式接线（待发布）
<!-- release-batch: start=2026-12-19T18:47+08:00 end=2026-12-19T19:40+08:00 commits=worktree -->

> 覆盖：`75c6080` 之后的工作区改动（未提交，`commits=worktree`）。本批登记独立运行链路（`desktop/` 独立宿主 + `src/agent/` 本地 agent + `src/runtime/main.js` 接线 + `src/qq-runtime/` QQEngine 主循环接线 + 配置/UI/数据根/打包自检）。行号快照：主体 19:15，审计修复与 `server.mjs`/`main.cjs`/`plugins/**` 为 19:36（19:29–19:31 之后源码已冻结）。**19:15 冻结后又做了一轮 `standalone-audit` 审计修复（19:29–19:31，7 处代码 + 1 个回归脚本）**：同文件 config 双写丢字段、密钥脱敏/掩码回写、`/api/status` dshBaseUrl 误判重启桥接、dataDir 优先级、缺 node.exe 静默弹窗、dshMode 取数、退出停桥接防孤儿、新增回归脚本；**19:22 第一轮构建早于本轮修复（已作废）；最终构建 2026-12-19 19:40:41 完成，zip 202,621,697 字节（约 193.2 MB），源码↔dist↔E 哈希一致**。未实测项与已知残余见下 `门禁` 行与 case 残余 13。

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 不装 DSH 也要能跑：桌面版直接回 QQ 消息、调 MCP 工具、整包带走。此前 `src/runtime/main.js` 只构造 `NodeApiClient(cfg.dsh.baseUrl)`，没有 DSH 就没人响应 `session.*` RPC；数据根还默认 `~/.dsh/surfcore`；QQ 新后端（QQEngine）虽有实现但主循环未接 |
| 修法 | 新增 `src/agent/`：`provider.js`（OpenAI 兼容 chat/SSE）、`presets.js`（读 `dsh/agent-presets` 提示词/工具白名单）、`mcp-client.js`（MCP stdio 工具管理）、`local-client.js`（`LocalAgentClient` 本地实现 `NodeApiClient` 的 sessions/workspace/settings/events 子集，含工具循环、owner 判定、`state/local-agent.json` 落盘）；`src/runtime/main.js:968` 起 `cfg.agent?.enabled===true` 或 `SURFCORE_AGENT_LOCAL==='1'` 用本地客户端（`:992-1002`）并跳过 DSH 端口探测/健康检查（`:974-991`、`:1461-1463`）；`desktop/main.cjs` + `desktop/host/server.mjs` 设 `SURFCORE_DATA_DIR`/`SURFCORE_ROOT`/`SURFCORE_AGENT_LOCAL='1'`，监听后、加载插件前设 `SURFCORE_DSH_URL`（`:147-149`），并用**实际监听端口** `createHostCtx({ port: actualPort })`（`:151-153`；`ctx.mjs:40`、`:47`）；`config.example.json` 增 `agent` 8 字段（`:12-21`）与 `qq` 段（`:22-25`），`src/runtime/helpers.js loadConfig` 合并默认（`:892-909`）；`03-ui-fields.js:29` 增「独立模式 · AI 模型」字段组、`:50-58` 增「QQ 协议后端（QQEngine）」字段组（`lib/client.js` 已重建，7112 行/22 段）；`mcp-snowluma-safe.js` ROOT 优先 `SURFCORE_DATA_DIR`（`:28-30`）并改用 `createQQEngine`、`mcp-fs.js` 支持 `MCP_FS_WORKDIR`（`:14`）、本地 MCP server 名固定 `snowluma`；`scripts/build-portable.mjs:142-203` 独立模式负载自检。冻结前另补：① `main.js` 错误兜底 `?? ended.reason.message`（`:7861-7864`；learner `:7547-7550`）；② QQEngine 主循环接线：`main.js:60-61` import、`:445-450` `createQQEngine`、`:8000-8008` 按 `qq.backend` 选择 bot（`legacy-snowluma` 仍 `SnowLumaWebSocketClient`，否则 `createEngineBotAdapter`）、`:8100`/`:8212` token 自愈仅 legacy 跑；新增 `src/qq-runtime/engine-bot.js:28` `createEngineBotAdapter` 与 `scripts/test-qq-engine-bot.mjs`（5 项）。**19:29–19:31 审计修复（standalone-audit 第二轮，行号 19:36 快照，7 处代码 + 1 个回归脚本）**：`plugins/SurfCore-X/lib/store.js:175` 把 `agent.apiKey` 加入 `SECRET_PATHS`、`:590` `readAll` 改 `redactForUi`、`:616`/`:634` `saveUnified` 先还原掩码再合并并返回脱敏视图（空串=明确清空）；`lib/services/config.js:13-39` 新增 `diffChangedFields`/`mergeChangedFields`、`:179-181` 同文件判定、`:182-194` 两侧脱敏还原+diff+合并后**单次** `saveUnified`、`:197` qq 视图从落盘读回、`:208-228` 不同文件走原顺序；`src/bridge/console.js:625` `/api/status` 的 `dshBaseUrl` 按 `DSH_WEB_URL`→`SURFCORE_DSH_URL`→`cfg.dsh.baseUrl`；`desktop/host/server.mjs:81-83` dataDir 优先级 `options.dataDir`→`SURFCORE_DATA_DIR`→`SURFCORE_HOME`→`REPO_ROOT`；`desktop/main.cjs:49-64` 找真 `node.exe` 写 `DSH_NODE`、找不到弹 `dialog.showErrorBox('SurfCore 缺少 Node 运行时', …)` + `console.warn`（**不退出**）、`:66-69` import 并 `startHost`、`:73` 启动失败弹窗、`:93-103` `before-quit` 关宿主；`lib/services/overview.js:5`/`:20`/`:60` + `lib/index.js:786` 注入 `getSettings` 修 `dshMode` 恒 null；`lib/index.js:3192-3212`（`:3196-3198`）仅独立模式退出时 `void stopBridge()` 防孤儿桥接（启动无代偿）；`plugins/surfcore/` 镜像同步；新增 `scripts/test-standalone-fixes.mjs`（126 行，实跑 16 ✓） |
| 门禁 | 冻结后（19:15）本 case 复跑均 exit 0：`test-agent-provider` 10 passed、`test-agent-presets` 70 项断言、`test-agent-mcp-client` 全过、`test-local-agent` 全过（文本回合/tool_call 回合/无 Key 失败路径/状态落盘）、`test-qq-engine-bot` 5 项通过、`test-qq-engine` 70 通过/0 失败、`test-qq-runtime` 290 通过/0 失败、`build-client --check` 一致（7112 行/22 段）、`test-host-smoke` → `SMOKE OK`、14 个文件 `node --check` exit 0；主会话另报 `test-client-parts` 通过（本 case 未复跑）。**审计修复轮（19:35–19:36 本 case 亲跑，均 exit 0）**：`test-standalone-fixes` 16 ✓、`test-store` → `store tests OK`、`test-admin-config-api` → `admin config API tests OK`、`test-config-migrate` 通过、`test-apply-wiring` 通过、`test-bridge-status` → `bridge-status tests OK`、`test-host-smoke` → `SMOKE OK`、`scripts/test-audit.mjs` 94/94（voice 部分用例因目录缺失跳过，不算实测通过）、7 个改动文件 `node --check` exit 0。**最终构建（2026-12-19 19:32 启动 → 19:40:41 完成，exit 0）**：`dist/SurfCore-X-3.0.0-win-x64.zip` **202,621,697 字节（约 193.2 MB）**，写入时间 19:40:41；`dist/portable/SurfCore-X-3.0.0-win-x64/resources/app/` 含 `src/agent/`（4 文件）、`src/qq-runtime/`（11 文件，含 engine.js、engine-bot.js）、`dsh/agent-presets/`（4 个 preset）、`src/` 下 6 个 `mcp-*.js`、`renderer/bundle.js` 618,723 字节（604.2 KiB）；无 `config.json`、`state/` 为空、无 `roles/default`/`characters`/`memory`/`bili` 用户数据；源码↔dist↔E 11 个关键文件 SHA-256 前 12 位一致（store.js FC992BF91C92、services/config.js F08EBEE959FB、services/overview.js 5F36ABFF2A30、lib/index.js 53A6D153C884、src/bridge/console.js 5F6A25E2F11B、src/agent/local-client.js 04877B156D58、src/qq-runtime/engine-bot.js C6DA52949815、host/server.mjs 07A0CF6BCD82、host/ctx.mjs E314DEB99A71、main.cjs 48774A74207A、renderer/bundle.js 0C5291D7BED6）；E 测试应用已按源码同步，保留用户 `config.json`（mtime 17:16:20）与 `state/` 5 文件；D 安装主会话报同步审计轮 6 文件（本 case 未复核）。**未实测**：真实 Electron 窗口启动、真实模型 SSE、真实 QQ/SnowLuma/OneBot 端到端、完整回归 `npm run test:regressions`、真实隐私基线扫描（离线环境）、新 zip 解压后零配置启动的端到端冒烟（E 是覆盖升级测试应用）；审计修复只到离线单测/静态检查，缺 `node.exe` 弹窗、退出后无孤儿 node、≥2 分钟不误重启、DSH 模式 `dshMode` 非空、`SURFCORE_DATA_DIR` 优先于 `SURFCORE_HOME` 均无专门断言；已知残余见 case 残余 13（B站生物钟/自动化、/model-options、install/diagnose、pet-chat 未独立适配；token 用量契约兼容但无 UI 端到端验证；`desktop/node_modules` 随包体积/版权清单未复核） |
| case | `docs/cases/2026-12-19-standalone-local-agent.md` |
| 建议版本 | `3.0.0`（沿用） |
| 交接块 | 见下（可直接转发） |

**交接块（可直接转发）**：

```text
批次：2026-12-19 19:15 · 脱离 DSH 独立运行：本地 Agent（src/agent）与独立模式接线（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree）
改了哪些文件：
  - 新增 src/agent/：provider.js（OpenAI 兼容 chat/SSE）、presets.js（读 dsh/agent-presets 提示词/工具白名单）、mcp-client.js（MCP stdio 工具管理）、local-client.js（LocalAgentClient：本地实现 NodeApiClient 的 sessions/workspace/settings/events 子集 + 工具循环 + owner 判定 + state/local-agent.json）
  - 新增 desktop/：main.cjs（Electron 主进程，设 SURFCORE_ROOT/SURFCORE_DATA_DIR/SURFCORE_AGENT_LOCAL=1）、host/server.mjs（独立宿主：监听后、加载插件前设 SURFCORE_DSH_URL；取实际监听端口后 createHostCtx；写 SURFCORE_AGENT_LOCAL / SURFCORE_DATA_DIR）、host/ctx.mjs（createHostCtx 支持 port 注入）、renderer/
  - src/runtime/main.js：本地模式接线（cfg.agent.enabled===true 或 SURFCORE_AGENT_LOCAL==='1' → LocalAgentClient，跳过 DSH 健康检查/端口探测）；冻结前修复错误兜底（:7861-7864、:7547-7550 补 ?? reason.message）并接 QQEngine 主循环（:60-61 import、:445 createQQEngine、:8001-8008 legacy→SnowLumaWebSocketClient / 其它→createEngineBotAdapter、:8100/:8212 token 自愈仅 legacy）
  - 新增 src/qq-runtime/engine-bot.js：createEngineBotAdapter（:28），把 QQEngine 事件/动作接成 main.js 的 bot 接口；新增 scripts/test-qq-engine-bot.mjs（5 项）
  - config.example.json：新增 agent（8 字段，:12-21）与 qq（:22-25）段；src/runtime/helpers.js:892-909 loadConfig 合并默认值
  - plugins/SurfCore-X/lib/client/parts/03-ui-fields.js:29 + lib/client.js：设置页「独立模式 · AI 模型」字段组（client.js 已重建，7112 行 / 22 段，--check 通过）
  - src/mcp-snowluma-safe.js：ROOT 优先 SURFCORE_DATA_DIR（:28-30），改用 createQQEngine（:23/:95）；src/mcp-fs.js：MCP_FS_WORKDIR（:14）；src/mcp-modules.js/character-persona.js/qq-tool-restrict.mjs/verify-gate-tools.mjs 去硬编码
  - scripts/build-portable.mjs：5.1 独立模式负载自检（:142-203；src/agent、src/qq-runtime、dsh/agent-presets、mcp-*.js、@modelcontextprotocol/sdk/zod/js-yaml/ws）
  - 新增 scripts/test-agent-provider.mjs、test-agent-presets.mjs、test-agent-mcp-client.mjs、test-local-agent.mjs、test-qq-runtime.mjs、test-qq-engine.mjs、test-qq-engine-bot.mjs
  - 同批工作区另有 src/qq-runtime/（11 文件，已接线）；desktop/ 壳的其他细节见 2026-12-19-desktop-300.md
  - 审计修复（standalone-audit 第二轮，19:29–19:31；行号 19:36 快照）：plugins/SurfCore-X/lib/services/config.js:13-39/:179-207（同文件双写 → diffChangedFields/mergeChangedFields 只合并改动字段、单次 saveUnified，qq 视图从落盘读回）；lib/store.js:175/:590/:616/:634（agent.apiKey 进 SECRET_PATHS、readAll 脱敏、saveUnified 掩码还原，空串=明确清空）；src/bridge/console.js:625（/api/status 的 dshBaseUrl 按 DSH_WEB_URL→SURFCORE_DSH_URL→cfg.dsh.baseUrl 取实际生效地址）；desktop/host/server.mjs:81-83（dataDir 优先 SURFCORE_DATA_DIR→SURFCORE_HOME→REPO_ROOT；本文件新行号 :79-90/:127-131/:133-136/:139-144/:147-149/:151-153/:155-166/:173-176）；desktop/main.cjs:49-64（找真 node.exe 写 DSH_NODE，找不到 showErrorBox('SurfCore 缺少 Node 运行时')；:66-69 import+startHost、:73 失败弹窗、:93-103 before-quit 关宿主）；lib/services/overview.js:5/:20/:60 + lib/index.js:786（getSettings 注入，修 dshMode 恒 null）；lib/index.js:3192-3212（:3196-3198 仅独立模式退出时 void stopBridge() 防孤儿桥接）；plugins/surfcore/ 镜像同步；新增 scripts/test-standalone-fixes.mjs（126 行，临时 dataDir+假密钥+mock ctx 调真实 apply，经 /dsh-surfcore/api/config GET/POST 验脱敏与同文件补丁合并，16 ✓）
测过什么：本 case 冻结后（19:15）复跑均 exit 0：test-agent-provider 10 passed；test-agent-presets 70 项断言全过；test-agent-mcp-client 全过；test-local-agent 全过（文本回合/tool_call 回合/无 Key 失败路径/状态落盘）；test-qq-engine-bot 5 项通过；test-qq-engine 70 通过/0 失败；test-qq-runtime 290 通过/0 失败；build-client --check「client.js 与 parts 一致（7112 行，22 段）」；test-host-smoke「SMOKE OK」；14 个文件 node --check 全 exit 0。主会话另报 test-client-parts 通过（本 case 未复跑）；**审计修复轮（19:35–19:36 本 case 亲跑，均 exit 0）**：test-standalone-fixes 16 ✓、test-store「store tests OK」、test-admin-config-api「admin config API tests OK」、test-config-migrate 通过、test-apply-wiring 通过、test-bridge-status「bridge-status tests OK」、test-host-smoke「SMOKE OK」、scripts/test-audit.mjs 94/94、7 个改动文件 node --check 全 exit 0；**最终复核（19:41 主会话复报，本 case 19:36 亲跑）**：scripts/test-audit.mjs 94/94（exit 0；voice 部分用例因目录缺失跳过，不算实测通过）、test-standalone-fixes 16 ✓、test-host-smoke SMOKE OK
构建与同步：**最终构建（源码冻结后，2026-12-19 19:32 启动 → 19:40:41 完成，exit 0）**：`node scripts/build-portable.mjs` → `dist/SurfCore-X-3.0.0-win-x64.zip` **202,621,697 字节（约 193.2 MB）**，写入时间 19:40:41；`dist/portable/SurfCore-X-3.0.0-win-x64/resources/app/` 含 `src/agent/`（4 文件）、`src/qq-runtime/`（11 文件，含 engine.js、engine-bot.js）、`dsh/agent-presets/`（4 个 preset）、`src/` 下 6 个 `mcp-*.js`；无 `config.json`、`state/` 为空、无 `roles/default`/`characters`/`memory`/`bili` 用户数据；`renderer/bundle.js` 618,723 字节（604.2 KiB）。源码↔dist↔E 的 11 个关键文件 SHA-256 前 12 位一致：store.js FC992BF91C92、services/config.js F08EBEE959FB、services/overview.js 5F36ABFF2A30、lib/index.js 53A6D153C884、src/bridge/console.js 5F6A25E2F11B、src/agent/local-client.js 04877B156D58、src/qq-runtime/engine-bot.js C6DA52949815、host/server.mjs 07A0CF6BCD82、host/ctx.mjs E314DEB99A71、main.cjs 48774A74207A、renderer/bundle.js 0C5291D7BED6。E 测试应用 `E:\SurfCore-X-3.0.0-win-x64\resources\app` 已按源码同步（src/plugins/host/renderer/scripts/tools/dsh/node_modules/runtime + main.cjs/package*.json/README*/RULES.md/config.example.json/LICENSE），保留用户 `config.json`（mtime 17:16:20）与 `state/` 5 个文件（alignment-brief.md、bridge.lock、bridge.log、console-token、current-role.json）。D 安装（`D:\才不是大肥鱼\surfcore`）主会话报已同步审计轮 6 个文件（store.js、services/config.js、services/overview.js、lib/index.js、src/bridge/console.js、scripts/test-standalone-fixes.mjs；D 无 `desktop/`），本 case 未复核 D。**未做**：新 zip 解压后零配置启动的真实 Electron/模型/QQ 端到端冒烟（E 是保留配置与 state 的覆盖升级测试应用，不等同于全新解压）。
建议层级：接口/实现层（新增本地 agent 模块、QQEngine 事件接线与 desktop 宿主，保持 DSH 模式原路径；新环境变量/配置均有默认值）
case 文档路径：docs/cases/2026-12-19-standalone-local-agent.md
改动层级：实现层（新增 src/agent/、src/qq-runtime/engine-bot.js、desktop/、独立模式接线、QQEngine 主循环接线与打包自检；DSH 模式向后兼容）
完整逻辑与爆炸半径：见 case「完整逻辑」七步。1 个桌面宿主 + 1 个桥接子进程 + 最多 5 个 MCP 子进程（QQEngine/engine-bot 在桥接进程内）；1 个桥接 × 3 类读者 × 报错=1 ≈ 3 分；新增 state/local-agent.json 属用户数据；会按模型 token 花钱；不写密钥到 state
失败路径：缺 Key 抛 LLM_API_KEY_MISSING（文案指向 config.agent.apiKey/apiKeyEnv）；provider 错误码 LLM_NETWORK_ERROR / LLM_STREAM_ERROR 等；MCP 单服务失败逐条 log 仍部分可用；工具失败以 isError 回喂模型；12 步上限回默认文案。错误形状已修（main.js:7861-7864 兜底 reason.message），但无专门回归断言；审计修复：缺 node.exe 弹 showErrorBox + console.warn、不退出（main.cjs:59-64）；退出独立桌面 stopBridge 防孤儿（index.js:3196-3198）；/config 脱敏（store.js:590/:634）与同文件补丁合并（config.js:190）；已知残余：B站生物钟/自动化在独立桌面模式不可用等，见 case 残余 13
还没验证：真实 Electron 窗口启动、真实模型 SSE 流式回复、真实 QQ/SnowLuma/OneBot 端到端收发、完整回归 `npm run test:regressions`、真实隐私基线扫描（离线环境）；新 zip 尚未从解压后零配置启动做真实 Electron 端到端冒烟（E 测试应用是覆盖升级而来，保留 config.json 与 state/）；审计修复只到离线单测/静态检查：真实 Electron 缺 node.exe 弹窗、退出后无孤儿 node、≥2 分钟不误重启、DSH 模式 dshMode 非空、SURFCORE_DATA_DIR 优先于 SURFCORE_HOME 均无专门断言；standalone-audit 残余未修：B站生物钟/自动化在独立桌面模式不可用（scheduler.js:492/:547-574/:525-535、ctx.mjs:68-76 sessionController/sessions undefined）、/model-options 主要 DSH 驱动、install/diagnose 未适配、pet-chat LLM 未审核、token 用量 assistant/message 契约兼容但无 UI 端到端验证、desktop/node_modules 随包体积/版权清单未复核
回滚：未提交工作区；已跟踪文件先备份再 git checkout；新增目录 rename 到 _backups/ 或 ~/.dsh/_quarantine/。运行时回 DSH：agent.enabled=false 并去掉 SURFCORE_AGENT_LOCAL（桌面壳写死该变量，需回退 main.cjs/server.mjs）；QQ 回 legacy 用 qq.backend='legacy-snowluma'（默认）
```

**状态**：待发布

---

### 批次 2026-12-19 17:38 · 顶栏快捷开关改由插件 app 接口动态提供（待发布）
<!-- release-batch: start=2026-12-19T17:32+08:00 end=2026-12-19T17:38+08:00 commits=worktree -->

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 桌面顶栏四胶囊写死，MC 操控因 minecraft 模块默认关闭不显示；要求顶部快捷开关由插件 app 接口动态提供，含 MC 操控 |
| 修法 | `registry.js` 新增 `normalizeSwitches` 并在 `normalizeAppMeta` 暴露 `app.switches`；voice/minecraft manifest 声明开关；`lib/index.js` `/app/modules` 顶层返回 `switches`（全局 snowluma/bridge + 模块项带 module/moduleEnabled）；`desktop/renderer/main.jsx` `Pills()` 改为按接口动态渲染，未启用模块的开关虚线置灰并在 title 写明启用路径，点击失败显示 409 的 error+hint；重建 bundle；同步 E/D 副本 |
| 门禁 | `node plugins/SurfCore-X/scripts/test-modules.mjs` 23 项通过（含新增 app.switches 规范化断言）；`node desktop/scripts/build-renderer.mjs` 成功；临时数据目录起 `desktop/host/server.mjs` 冒烟 `GET /dsh-surfcore/api/app/modules` 200 且 switches 含 snowluma/bridge/mc/voice |
| case | `docs/cases/2026-12-19-app-switches.md` |
| 建议版本 | `3.0.0`（沿用） |
| 交接块 | 见下 |

**交接块（可直接转发）**：

```
批次：2026-12-19 17:38 · 顶栏快捷开关改由插件 app 接口动态提供
改了哪些文件：plugins/SurfCore-X/lib/{modules/registry.js,index.js}、modules/builtin/{voice,minecraft}/manifest.json、desktop/renderer/{main.jsx,index.html,bundle.js}、plugins/SurfCore-X/scripts/test-modules.mjs、docs/cases/2026-12-19-app-switches.md、docs/cases/README.md
测过什么：test-modules 23 项通过（新增 app.switches 规范化断言）；renderer 构建成功；临时 dataDir 起 standalone host 后 GET /dsh-surfcore/api/app/modules → 200，switches=[snowluma,bridge,mc(minecraft enabled=false),voice]；E 副本 resources/app 与 D 副本插件文件已同步哈希一致
建议层级：接口层（/app/modules 新增顶层 switches，向后兼容）+ 实现层（桌面渲染、manifest）
case 路径：docs/cases/2026-12-19-app-switches.md
完整逻辑与爆炸半径：见 case。1 个桌面宿主 × 2 个读者 × 报错=1 ≈ 2 分；不改用户数据/密钥/花钱
失败路径：模块未启用开关仍显示（虚线置灰），点击走接口返回 409 module.disabled + hint 并由桌面红字显示；/app/modules 拉取失败时开关区为空
还没验证：E 便携 exe 重启后肉眼确认 MC 虚线胶囊与点击提示
```

**状态**：待发布

---

### 批次 2026-12-19 16:25 · 3.0.0 独立桌面应用 + 便携打包（已验证，待发布）
<!-- release-batch: start=2026-12-19T16:08+08:00 end=2026-12-19T16:25+08:00 commits=worktree -->

| 项 | 内容 |
| --- | --- |
| 现象 / 需求 | 想不先装 DSH 插件就直接打开控制台；服务开关原本挂在 DSH 会话标题栏；需要一个可整个拷走的便携包，且绝不含用户数据 |
| 修法 | 新增 `desktop/` Electron 壳（进程内宿主 + 复用 `QQBIliWhaleSection`），顶栏 SnowLuma / QQ 桥接常显、QQ 语音 / MC 操控按已启用模块显隐（manifest `app` 元数据 + `GET /dsh-surfcore/api/app/modules`，实时生成无落盘缓存）；移除 DSH 会话标题栏胶囊；`SURFCORE_ROOT` / `SURFCORE_DATA_DIR` / `DSH_NODE` 去硬编码；`qq-tool-restrict.mjs` 的工具快照与 restrict 日志改落 `SURFCORE_ROOT`；新增 `scripts/build-portable.mjs` 白名单打包 |
| 门禁 | **通过（privacy-scan 除外）**：`test:audit` 94/94、`test:regressions` 全过、`test:contract` 27/27、`test-modules` 22 项、`test-modules-route` 9/9、`test-apply-wiring`、`test:version` v3.0.0 通过；`npm run privacy-scan` 失败（基线既有 89 处 + desktop 误报：`sha512` integrity、打包标识符、示例 SnowLuma 安装路径、第三方 LICENSE，非本次新增真实泄密），待发布会话复核/豁免 |
| 构建 / 复跑 | 便携包 `dist/SurfCore-X-3.0.0-win-x64.zip` 已构建（193.1 MB、5660 条目、`SurfCore-X.exe`，`tar.exe` 打包正常）；解压后 `startHost()` 冒烟 `GET /dsh-surfcore/api/app/modules` → 200 `{"ok":true,"apiVersion":1,"pluginVersion":"3.0.0","modules":[...]}`；核对不含用户 config/state 数据/memory/角色卡/SnowLuma/sessions，只留空 `roles/`、`state/` 与 `config.example.json`。运行副本 `D:\才不是大肥鱼\surfcore` 同步 34 个文件（备份 `_backups\sync-20261219-1625`），复跑 `test-modules` 22 项 / `test-apply-wiring` / `test-client-parts` 通过 |
| case | `docs/cases/2026-12-19-desktop-300.md` |
| 建议版本 | `3.0.0`（根与插件 `package.json` 已由主会话 bump；文档会话未改代码/版本） |
| 交接块 | 见下（可直接转发） |

**交接块（可直接转发）**：

```
批次：2026-12-19 16:25 · SurfCore-X 3.0.0 独立桌面应用 + 便携打包（已验证，待发布）
改了哪些文件：
  - 新增 desktop/（main.cjs、host/ctx.mjs、host/server.mjs、renderer/{index.html,main.jsx,env-shim.js,bundle.js,bundle.css}、scripts/build-renderer.mjs、package.json/lock）
  - 新增 scripts/build-portable.mjs（输出 dist/portable/SurfCore-X-3.0.0-win-x64/ 与 dist/SurfCore-X-3.0.0-win-x64.zip）
  - 新增 docs/cases/2026-12-19-desktop-300.md 并登记 docs/cases/README.md；CHANGELOG.md、README.md、docs/HANDOFF.md、docs/RELEASE-QUEUE.md、docs/RELEASE.md 文档同步
  - 插件：plugins/SurfCore-X/lib/index.js（GET /dsh-surfcore/api/app/modules）、lib/modules/registry.js（normalizeAppMeta/appModules，实时生成无缓存）、5 个内置 manifest 的 app 元数据；lib/paths.js、src/character-persona.js、src/runtime/helpers.js 支持 SURFCORE_DATA_DIR；lib/client/parts/{19-ui-statusbar,90-shell,manifest.json} 移除会话标题栏胶囊、文案指向语音页；src/mcp-social.js（REPO/SURFCORE_DATA/BILI_CLI 大小写）、qq-tool-restrict.mjs（SURFCORE_ROOT 动态解析；MODULE_TOOLS_FILE=SURFCORE_ROOT/modules/tools.json；restrict 日志落 SURFCORE_ROOT/state/）；根 package.json 与 plugins/SurfCore-X/package.json 已是 3.0.0（主会话 bump，文档会话未动）
测过什么、结果如何：全量测试通过——test:audit 94/94、test:regressions 全过、test:contract 27/27、test-modules 22 项、test-modules-route 9/9、test-apply-wiring、test:version v3.0.0（Node v24.21.0）；privacy-scan 失败（基线既有 89 处 + desktop 误报：sha512 integrity、打包标识符、示例 SnowLuma 安装路径、第三方 LICENSE，非本次新增真实泄密）。Electron 45.8.2 与随包 Node v22.24.0（npm 10.9.9）已补齐。便携包已构建：dist/SurfCore-X-3.0.0-win-x64.zip 193.1 MB、5660 条目、SurfCore-X.exe（tar.exe 打包正常）；解压后 resources/app/host/server.mjs 的 startHost() 起服务，GET /dsh-surfcore/api/app/modules 返回 200 {"ok":true,"apiVersion":1,"pluginVersion":"3.0.0","modules":[...]}。分享包核对不含用户 config.json / state 数据 / memory / 角色卡 / SnowLuma / sessions，只留空 roles/、state/ 与 config.example.json；desktop/、dist/、node_modules/ 等构建产物已进 .gitignore。运行副本 D:\才不是大肥鱼\surfcore 同步 34 个文件（备份 _backups\sync-20261219-1625），复跑 test-modules 22 项 / test-apply-wiring / test-client-parts 通过。
建议 patch 还是 minor：3.0.0（主版本，已由主会话定版；发布会话复核门禁后发布）
case 文档路径：docs/cases/2026-12-19-desktop-300.md
改动层级：接口层（新增只读 GET /dsh-surfcore/api/app/modules；manifest 新增可选 app 字段，缺省回落、向后兼容；SURFCORE_DATA_DIR/DSH_NODE 有旧默认值）＋实现层（desktop/、打包脚本、客户端入口调整）
完整逻辑与爆炸半径：见 case「完整逻辑」第 1–4 步。1 个 Electron 宿主进程 × 3 类读者 × 报错=1 ≈ 3 分；/app/modules 拉取失败时 QQ 语音/MC 操控胶囊静默隐藏（静默=3）是已知缺口。打包白名单不含用户 config.json/state/记忆/角色/日志/凭据，也不含 SnowLuma；已核对 zip 不含用户数据。appModules() 实时生成、无落盘缓存（当前设计）。
失败路径：启动失败 dialog.showErrorBox；胶囊操作失败页面 .sc-err 显示 error（hint）；宿主 404/500 返回 code/error/hint；静态缺失提示先 npm run build:renderer。没有失败分支自动化测试；/app/modules 失败静默（见上）未在界面提示。
还有什么没验证：
  1) 真实 Electron 桌面窗口目视四胶囊显隐、端到端点击切换（解压冒烟只覆盖 startHost + GET /app/modules）
  2) 无桌面/打包自动化测试与失败分支断言
  3) desktop/host 只实现最小 ctx；宿主随机端口未打印
  4) privacy-scan 仍失败（基线既有 89 处 + desktop 误报，非本次新增真实泄密），需发布会话复核/豁免
  5) state/app-modules.json 缓存为设计选择：当前实时生成、无落盘缓存（不是缺口）
发布会话下一步：复核 privacy-scan 基线/误报 → 重读 git 状态与 release manifest → 按 docs/RELEASE.md 门禁发布 v3.0.0 → 发布后回填 RELEASE.md 表与队列
```

### 已发布 v2.3.0 · 2026-12-13 15:58 · 顶部标签收窄 + 模块界面收进「模块配置」
<!-- release-batch: start=2026-12-13T15:20+08:00 end=2026-12-13T15:58+08:00 commits=publish:a94c88e,e52f6f6 -->

| 项 | 内容 |
| --- | --- |
| 现象 | 模块越加越多，设置页顶部 tab 挤爆；模块专属 tab 与核心 tab 混排；副标题是宣传语 |
| 修法 | `TABS` 只留 11 个核心项（概览/角色/目的/QQ/陪伴/唤醒/模块配置/能力总览/Token 额度/全部参数/诊断）；`ModulesTab` 内加选择器，运行页（语音/B站/观看历史/记忆/Minecraft）与各模块配置表单都收进「模块配置」；壳层副标题改为简介；修复 `ModulesTab` 签名缺 `subs` 导致的 `ReferenceError` |
| 门禁 | `test-client-parts` 22 片 ✓ / `test-client-contract` ✓ / manifest 734 文件 `--verify-ref HEAD` 0 问题；制品校验：18 个 CRLF 归一、不符 0 / 缺失 0 |
| case | `docs/cases/2026-12-13-module-config-hub.md` |
| 制品 | https://github.com/3r1kachan/SurfCore-X/releases/tag/v2.3.0 |

### 已发布 v2.2.0 · 2026-12-13 12:41 · 共享会话里大群普通消息误唤醒（合并 6.2a）
<!-- release-batch: start=2026-12-13T11:20+08:00 end=2026-12-13T12:41+08:00 commits=publish:d61e6e9,fa9695a -->

- **建议版本**：`2.2.0`（patch 级修 bug，但沿用本分支的版本号策略）
- **需求**：6.2astra 彻底修了「上游多会话与本分支合并会话」的冲突，要求同步进 D 主干、发一版、更新 md。
- **覆盖内容**：
  - 入站先按 QQ 会话 key 应用群分层，但 `social.gate.scope=all` 会把没有唤醒原因的群消息重标成 `anyMessage`，判定器因此收到本应只进未读的消息；首次接入与启动积压也有旁路入口。
  - 修法：普通消息进判定器前按**消息来源的群**检查策略，唤醒调度与实际投递前再复核；大群与人数未知群只保留点名 / 显式指定发言者 / 管理员唤醒；`passiveOnly` 收紧到直接触发；确需冷场主动机会用 `groupPolicy.allowLargeGroups` 显式放开。
  - 合并内容：`src/bridge/{incoming,deliver,wake-schedule,wake-prompt,console}.js`、`src/group-policy.js`、`src/runtime/main.js`、`scripts/{test-group-policy,test-v2-initial-prompt,audit-bridge-harness}.mjs`、`docs/PITFALLS.md`、`docs/cases/README.md`、新增 `docs/cases/2026-12-13-shared-group-wake.md`（13 个文件）。
  - 文档：README 版本表 → `2.2.0`，加 2.2.0 摘要；上游基线由 `0.8.11` 改为 **`0.8.9`（最新稳定版；0.8.10 / 0.8.11 只有 pre-release / dev 标签）**；CHANGELOG 新增 `[2.2.0]` 段。
- **门禁**：D 里 11 项全绿（node --check / test-group-policy / test-v2-initial-prompt / test-shared-session / test:regressions / verify / build-client --check / test-client-parts / test-client-contract / test-modules / test-modules-route）；`npm run test:audit` 93/94，唯一红的是 `test-release-manifest`（D 无 `.git`，属环境限制，发布树里为绿）。
- **发布**：发布树提交 `d61e6e9`（代码）→ 清单 `fa9695a`；tag `v2.2.0`；release <https://github.com/3r1kachan/SurfCore-X/releases/tag/v2.2.0>；清单 728 文件，`--verify-ref HEAD` 0 问题，远端核对 `一致 728 / 不符 0 / 缺失 0`。
- **回滚**：回退 `919c0d3`（E 仓库的修复提交）或发布树 `fa9695a` 之前的 `878454b`，重启 QQ 桥接；配置与共享会话映射不需要迁移。

---

### 已发布 v2.0.0 · 2026-12-12 15:06 · 大改十阶段（阶段 0–9 完成）
<!-- release-batch: start=2026-12-11T22:20+08:00 end=2026-12-12T10:50+08:00 commits=publish:a017a9e -->

- **建议版本**：`2.0.0`（破坏性：内核/桥接/前端路径全变，配置加版本号）
- **需求**：用户要求「按 refactor 文档大改一遍」，10 个阶段、每阶段自检、发布前停下等外部模型复核。
- **覆盖内容**：
  - 阶段 0–2：基线固化、契约文档（`docs/contracts/{kernel,bridge,client,modules}.md`）、内核 4392 → 3088 行（`handleMemoryCardFull` 2015 行仍在内核，未达阶段 2「≤300 行」目标）
  - 阶段 3：`src/bridge.js` 15420 → 22 行，拆成 `src/runtime/{main,helpers}.js` + `src/bridge/` 18 个域
  - 阶段 4：前端 6889 行单文件 → `lib/client/parts/` 22 片（≤400 行）+ `build-client --check`
  - 阶段 5：模块权限分能力/标记、`sharedSafe`、`GET /modules/<id>/selfcheck`、`registerTool` 契约测试
  - 阶段 6：共享会话（`sharedMode()` 提前、快照 `scope`、配额口径）+ `docs/guides/SHARED-SESSION.md`
  - 阶段 7：配置/状态 `schemaVersion` 首读迁移 + 备份 + 幂等；「全部参数」40 条 schema 表单
  - 阶段 8：三层测试（unit 3 / contract 21 / e2e 1）+ `npm run verify` + 禁止项静态检查
- **未做**：阶段 9.3（重建发布树 → tag → release）按用户要求**停在这里**，等外部模型复核后再发。
- **case**：`docs/cases/2026-12-12-refactor-3-5-runtime.md`、`...-3-9-console.md`、`...-4-client-parts.md`、`...-5-selfcheck.md`、`...-6-shared-session.md`、`...-7-config-migrate.md`、`...-8-test-gate.md`
- **验证**：`npm run verify`（结构门禁 21 项测试 + 禁止项 0 处）、`npm test`（25 个测试文件全绿）、发布树重建后同样全绿（`_publish/surfcore-x`）
- **交接块（可直接转发）**：

```
批次：2026-12-12 10:50 · 大改十阶段（0–8）
建议版本：2.0.0
git（发布树 E:\项目（DeepSeek Harness）\001\_publish\surfcore-x）：HEAD a017a9e
验证：npm run verify ✓ / npm test ✓（unit 3 · contract 21 · e2e 1）
必须先复核的点：
  1) src/bridge.js 只剩 22 行入口，main() 在 src/runtime/main.js（8604 行），改动都在 src/bridge/*.js
  2) 配置迁移只跑一次：先读 config.json → 若 schemaVersion<2 则备份到 state/backups/pre-migrate-*.json
  3) 发布版砍掉 minecraft 模块与 mc-chat preset（自用功能），测试按「磁盘上有几个模块就认几个」写
发布命令（复核通过后）：node _dev/_make-publish.mjs → 挂临时 node_modules → npm run verify →
  rmdir node_modules → git commit/tag v2.0.0 → push → 建 release（正文见 docs/RELEASE-2.0.0.md）
```

### 批次 2026-12-06 13:35 · 上游 v0.8.9 移植：B1–B9（14 条上游测试全绿）
<!-- release-batch: start=2026-12-06T12:55+08:00 end=2026-12-06T13:35+08:00 commits=worktree -->

**覆盖提交**：`worktree`（仓库无 `.git`）
**建议**：**1.1.0**（新功能：群分层唤醒、DSH 健康自检、账单端点、记忆第二引擎；不改既有默认行为）

**需求**：用户 m03673/m03800/m03873 —— 把上游 0.8.9 里「与本分支冲突而搁置」的功能逐批移植进来。

**实现**（详见 `docs/cases/2026-12-06-upstream-port-b1-b5.md`、`docs/cases/2026-12-06-upstream-port-b6-b9.md`）：
- **B1 群分层唤醒**：`groupProfile()` + `state/group-policy.json` + `/api/socialV2/group-policy`；大群只认点名，
  小群保留 `question`；设置页「唤醒」页新增群分层卡片（每群可强制小群/大群，选择即保存）。
- **B1 短指令过滤**：`socialV2.ignoreSpamCommands`（默认开）——群里的 `#sl` 这类纯指令不再叫醒她、也不进未读。
- **B1 硬直唤醒**：`wake-policy.js` 的 `isHardDirectWakeReason` / `hasStrictDirectUnread` 接到 `scheduleWakeV2`。
- **B3 离线补发**：`src/outbox.js` 接进 `sendMessagesV2`，连接类失败落 `state/outbox.json`，账号上线边沿补发；
  早报在 SnowLuma 不可发送时不再白烧一轮（`probeOneBotSendable`）。
- **B4 模型选择**：`selectModel` 不可用时从真实目录挑 fallback；「跟随 DSH 默认模型」（`dsh.followDefaultModel`，
  默认开）+ `POST /api/dsh/follow-default`；`does not support reasoning effort` 自动去强度重试。
- **B5 会话与上下文**：`session-map` 启动审计重复会话；`/api/socialV2/snapshot` + `qq_get_context_snapshot` 工具；
  `close` 走 Action Planner；`settingFromDshNamespace` / `unwrapSchemaValue` 修 DSH schema 值显示 `[object Object]`。
- **B2 唤醒过滤与分窗**：`isJunkMessage` 拦灌水（只影响 anyMessage）；`batchWindowFor` 分窗（默认关，需 `wake.batch.enabled`）。
- **B7 DSH 健康自检**：`auditDshHealth()` 在 DSH 就绪后跑，缺 MCP 记 L2 `dsh-profile-mcp-missing`、
  preset 不一致记 L1 `session-preset-rebuilt`（**默认只记录，不自动重建**）；新增 `POST /api/dsh/repair`（只由按钮触发）。
- **B9 账单**：`GET /api/billing`（今日 / 近 7 天 / 额度），跨天自动归档到 `state/billing-days.json`（60 天）。
- **B8 记忆第二引擎**：memory 模块新增 `engine`/`embeddingModel`/`topK` 与 `GET /api/modules/memory/engine`，
  选 `vector` 但 embedding 或索引没就绪时**如实回落关键词**并说明原因。

**未做**（有意）：`session-rollover`（会重置会话，留到最后单独评估）、`dsh-health` 的自动 `retireSession`
（默认关，只在 `socialV2.dsh.autoRebuildSession` 打开时生效）、`writesGlobalDefault` 默认关闭。

**case**：`docs/cases/2026-12-06-upstream-port-b1-b5.md`、`docs/cases/2026-12-06-upstream-port-b6-b9.md`

**验证**：
```powershell
cd D:\才不是大肥鱼\surfcore
# 14 条上游测试（副本与原仓库各跑一遍）
node scripts\test-group-policy.mjs; node scripts\test-command-spam.mjs; node scripts\test-wake-policy.mjs
node scripts\test-outbox.mjs; node scripts\test-model-options.mjs; node scripts\test-dsh-model-follow.mjs
node scripts\test-schema-volatile.mjs; node scripts\test-session-map.mjs; node scripts\test-action-planner.mjs
node scripts\test-context-snapshot.mjs; node scripts\test-persona-wake-injection.mjs; node scripts\test-dsh-health.mjs
node scripts\test-qq-at.mjs; node scripts\test-safe-text.mjs
node plugins\surfcore\scripts\test-modules.mjs        # 22 项
node plugins\surfcore\scripts\test-modules-route.mjs  # 9 项
```
实测 14/14、22/22、9/9 全绿。

**交接（可直接转给发布会话）**：
> SurfCore-X 待发 **1.1.0**：上游 v0.8.9 功能移植 B1–B9。新增群分层唤醒（设置页「唤醒」页）、
> 短指令过滤、离线补发、模型跟随 DSH、上下文快照工具、DSH 健康自检与 `POST /api/dsh/repair`、
> `GET /api/billing`、记忆模块向量引擎（默认关、未就绪自动回落关键词）。
> 有意未做：会话滚动、自动退役会话、默认写全局模型。
> 验证：14 条 `scripts/test-*.mjs` + `test-modules`(22) + `test-modules-route`(9) 全绿。

### 批次 2026-12-06 11:05 · 模块系统第三轮：安装入口 + 超时熔断 + 工具热刷新 + 老扩展收编
<!-- release-batch: start=2026-12-06T10:20+08:00 end=2026-12-06T11:05+08:00 commits=worktree -->

**覆盖提交**：`worktree`（仓库无 `.git`）
**建议**：仍走 **0.8.0**（与 11-29 批次同一个版本发布，模块系统一起上线；本轮是收尾）

**需求**：用户 m02299「全部都做，并且改一下所有的说明文档」——把上一轮盘点的 6 条缺口补齐。

**实现**：
- `plugins/surfcore/lib/modules/registry.js`：`guardHandler()` 包住 `route`/`routeTop`/`registerTool`；路由超时 `ROUTE_TIMEOUT_MS`（默认 20s）、连续失败 `CRASH_LIMIT`（默认 5）→ `autoDisabled` + `stop(id,{reason:'auto',disable:true})` + 事件 `module.auto-disabled`；新增 `installFromDir()` / `uninstall()` / `rescan()`；`stop()` 支持 `{reason,disable}`。
- `plugins/surfcore/lib/index.js`：`POST /modules/_install-dir`、`POST /modules/_uninstall`、`GET /modules/_rescan` 三个接口，错误都带 `code/error/hint`。
- `src/mcp-modules.js`：工具表从「启动快照」改为 `fs.watch(tools.json)` + 800ms debounce + `sendToolListChanged()`，新启用模块的工具不用重启桥接。
- `plugins/surfcore/modules/builtin/minecraft/index.js`：新增 `GET /mcp`，读 profile 的 `cordis.patch.yml` 判断 `mcp-minecraft` 是否注册，并给出脚本路径与 hint。
- `plugins/surfcore/modules/examples/{bili-live,sts2}/`：老 `extensions/` 两个示例迁成模块格式（配置 schema + 状态路由 + `registerTool` + 失败三件套）；删除旧目录；`extensions/README.md` 改为「旧格式仅兼容保留」。
- `plugins/surfcore/lib/client.js`：模块页加「从目录安装 / 覆盖同名 / 重新扫描 / 卸载」、`autoDisabled` 徽标与原因、`failures/crashLimit` 提示。
- 文档：`docs/guides/MODULES.md`（新增 §7.1 界面装卸、§11 超时熔断热刷新、§12 已知边界，§10 迁移表按实际搬迁重写）、`README.md` §3.10、`plugins/surfcore/README.md` 扩展段。
- 验证脚本：`_dev/_http-probe.mjs` 改为用 `discoverDshSessionCookie()` 自带 Cookie，能真实读写插件 API。

**未做**：① 同步死循环仍会卡死插件（要 worker，未做）；② MCP 无「删工具」接口，停用模块的工具仍在 `tools/list` 里；③ `manifest.version` 不参与版本校验；④ `mcp-minecraft` 的进程启停仍归 DSH profile。

**case**：[docs/cases/2026-12-06-modules-round3.md](cases/2026-12-06-modules-round3.md)
**验证**：`test-modules.mjs` **22 项全过**（新增安装/熔断/超时）；`test-modules-route.mjs` 9 项；`_dev/_feature-probe.mjs` 全过；`_dev/_http-probe.mjs http://127.0.0.1:62836` = **11 OK / 3 FAIL**，3 项均为「62836 跑的是 09:47 的旧代码」导致（config.json 无 `modules` 段、state.json 里 voice 仍 enabled），**重启后需复跑**；`node --check` 7 文件全过。
**交接**：重启 DSH 后跑 `node _dev/_http-probe.mjs http://127.0.0.1:<新端口>`，预期 14 项全 OK（重点是「停用 voice → 旧路径 409 module.disabled」）；再点设置页「模块」看能否装卸与分组表单。回滚 = `_backups/` 里最近的 `modules-*` 目录覆盖回去。

### 批次 2026-11-29 16:30 · 模块化第二版：功能物理搬出内核 + 模块自带工具
<!-- release-batch: start=2026-11-29T14:35+08:00 end=2026-11-29T16:30+08:00 commits=worktree -->

**覆盖提交**：`worktree`（本仓库没有 `.git`，改动是文件态；发布前需先把这批文件纳入版本控制）
**建议**：minor → **0.8.0**（模块系统是行为变更，且插件 `lib/index.js` 少 815 行）

**需求**：用户 m00746「把 core 以外的全部做成可随时挂载、卸载的模块，开放可自定义性极强的接口，设置页、配置文件跟进」；m01169「直接一轮搞定」；m01183「新改动现在副本做，确认无误后在原本上改」。

**实现**：
- `plugins/surfcore/lib/modules/registry.js`：新增 `routeTop()` / `matchTopRoute()`（模块可接管内核 API 根路径，`=== path` 或 `path + '/'` 前缀，最长优先，只在 running 时算数）；`createContext` 暴露 `apiPrefix` / `shared`；`describe()` 输出 `topRoutes`、`installHint`；manifest `id` 规则 `{1,31}` → `{0,31}`。
- `plugins/surfcore/lib/index.js`（4165 → 3350 行）：删除 `handleVoice` / `handleVoiceSettings` / `handleVoicePreview` / `handleBili` / `handlePet` / `handleMemory` / `handleMc` 及 MC 常量与 4 个辅助函数；新增 `featureShared` 活引用注入；dispatcher 在 `featureGate` 后接 `matchTopRoute`。
- 五个模块新增 `feature.js`：`voice` 9.9KB / `bili` 16.2KB / `pet` 6.4KB / `minecraft` 3.9KB / `memory` 3.0KB；各自 `ctx.routeTop('ANY', '/xxx', …)` 接管；`minecraft` 用 `setApiPrefix(ctx.apiPrefix)` 注入前缀。
- `docs/guides/MODULES.md`：补 `installHint` 字段、`id` 规则、以及「模块不能凭空注册 MCP server」的边界说明。

**第二轮已补上（16:00–16:30）**：① `ctx.registerTool` 真落地——`record.customTools` → `tools.json` 的 `definitions` → 新增 `src/mcp-modules.js`（stdio MCP server）暴露成工具 → `POST /api/modules/_tool` 回plugin执行；`setup-dsh.mjs` 注册 `mcp-modules`；voice 模块示范 `surfcore_voice_status`。② `manifest.panel.sections` 在 `ModulesTab` 按声明分组渲染。③ 模块目录入口：`GET /api/modules/_dirs` + `POST /api/modules/_open-dir` + 前端「打开用户模块目录」。④ 生命周期超时（setup/start 8s、stop 5s，`module.timeout`）与「同进程边界」文档。⑤ 修 `ctx.apiPrefix` 未暴露导致 voice 路由全不匹配、`pet` 漏 import `ELECTRON_VERSION` 两个真 bug。⑥ `test-modules.mjs` 17 → 19 项。

**未做**：① 老扩展机制 `lib/extensions.js` 与新模块系统并存未合并（模块页只写了说明）；② **POST 写路径仍未真调**——`_http-probe.mjs` 已写好（11 项），需重启 DSH 后跑；③ `mcp-modules` 尚未注册进本机 profile，需跑 `node scripts/setup-dsh.mjs` 再重启；④ `ModulesTab` 仍未在浏览器渲染验证。

**case**：[docs/cases/2026-11-29-modules-physical-move.md](cases/2026-11-29-modules-physical-move.md)
**验证**：`node plugins/surfcore/scripts/test-modules.mjs`（17 项）；`node plugins/surfcore/scripts/test-modules-route.mjs`（9 项）；`_dev/_smoke.cjs`（12 项）、`_dev/_smoke2.cjs`（4 条真调用：memory 200 / pet 405 / voice 401 / mc 200）；回归 `test-setup-dsh-idempotent` / `test-greeting` / `test-memory-card` / `test-self-identity` / `test-identity-guard` 全 PASS；`node --check` 18 文件 bad=0；内核残留 `handleVoice|handleBili|handlePet|handleMc` = 0。
**交接**：同步 `plugins/surfcore/lib/{index,client}.js`、`plugins/surfcore/lib/modules/*`、`plugins/surfcore/modules/builtin/**`、`plugins/surfcore/scripts/test-modules*.mjs`、`docs/guides/MODULES.md`、`docs/README.md`、`README.md`、`config.example.json`；**必须重启 DSH** 才加载新模块代码；真机验证 = 设置 → SurfCore-X → 模块 tab 看 5 张卡，关掉 voice 后 `/api/voice*` 返回 409。回滚 = `_backups/modules-physical-move-<ts>/` 里 14 个原始文件覆盖回去。

---

### 批次 2026-10-31 10:20 · Phase 0A 上下文/成本遥测（只测量）
<!-- release-batch: start=2026-10-31T10:20+08:00 end=2026-10-31T10:40+08:00 commits=c7df162 -->

**覆盖提交**：`c7df162`
**建议**：**0.7.24**（若人格卡分层已作为 0.7.23 发布；否则可与它合并为 0.7.23）

**需求**：先建立真实 token/上下文账单，不改行为。

**实现**：
- `src/context-telemetry.js` 旁路 JSONL：wake / model usage / tool 结果字符数+耗时 / turn 起止；
- 插件 `session/event` 采所有会话；bridge 投递 wake 时记录 prompt 总字符与分段；
- `scripts/context-telemetry-report.mjs` 按唤醒原因/工具聚合基线，标 observed/estimated/覆盖缺口；
- 不记录消息正文/工具参数；写失败不影响主链路；不改 prompt、工具、guard、会话策略。

**未做**：Phase 1 工具契约/复合快照；系统提示/工具 schema/历史的精确拆分。

**case**：[docs/cases/2026-10-31-context-telemetry.md](cases/2026-10-31-context-telemetry.md)
**验证**：`node scripts/test-context-telemetry.mjs`；`plugins/surfcore npm test`；
`npm run test:audit` 94/94。
**交接**：同步 `src/{context-telemetry,bridge}.js`、`plugins/surfcore/lib/index.js`、
`scripts/context-telemetry-report.mjs`、测试、docs、manifest。
重启 DSH + QQ 桥接后开始采集；建议 3–7 天基线再进 Phase 1。

---

### 批次 2026-10-31 10:05 · 人格卡分层（0.7.22 后）
<!-- release-batch: start=2026-10-31T10:05+08:00 end=2026-10-31T10:35+08:00 commits=bf673a2 -->

**覆盖提交**：`bf673a2`
**建议**：patch → **0.7.23**

**需求**：人格卡拆成【人格核心】【人格日常】【场景人格】；QQ 分群聊/私聊；
B站/桌宠各用各的场景；全部手动编辑；角色页醒目说明本次改动。

**实现**：
- `persona.md` 继续是人格核心；新增可选 `persona.daily.md` 与
  `persona.scenes/{qq-group,qq-private,bili,pet}.md`；
- `src/persona-layers.js` 统一组合核心→场景→日常，超预算先裁日常/场景；
- QQ 按 `group:`/`private:` 选场景；B站/桌宠接同一套分层；
- `/persona` 三层读写、按层备份恢复；快照/回档带三层；
- 角色页三层手动编辑 + 顶部醒目说明；模型不自动改写；
- 记忆卡/向量记忆未动。

**未做**：日常/场景自动生成、任务型 ContextRecipe、记忆分层、缓存收益实测。

**case**：[docs/cases/2026-10-31-persona-layers.md](cases/2026-10-31-persona-layers.md)
**验证**：`node scripts/test-persona-layers.mjs`；
`plugins/surfcore/scripts/test-character-api.mjs`；`test-client-contract.mjs`；
`plugins/surfcore npm test`；`npm run test:audit` 93/93。
**交接**：同步 `src/{persona-layers,character-persona,bridge}.js`、
`plugins/surfcore/lib/{index,client,scheduler,pet-chat}.js`、测试、docs、manifest。
改动后 QQ 下一条消息 / B站下一次醒来 / 桌宠下一次对话生效；真实页面/注入还需手测。

---

### 已发布 v0.7.21 · 2026-10-31 08:10 · 一键启动 SurfCore-X / 一键停止（0.7.20 后）
<!-- release-batch: start=2026-10-31T08:10+08:00 end=2026-10-31T08:30+08:00 commits=282dc6c -->

**覆盖提交**：`282dc6c`
**建议**：patch → **0.7.21**

**需求**：一键启动整合成多选 QQ（含 SnowLuma）/ B站 / 桌宠 / 语音；语音本地/云端单选；
下面加一键停止；每项显示状态，切换页一致；失败可见且给建议。

**实现**：
- 概览「一键启动 SurfCore-X」多选 + 语音分支；「一键停止（全部）」；
- `start-selected` / `stop-selected`，每项 `ok/code/error/hint`；
- 停止顺序语音→QQ→B站→桌宠（语音由桥接托管，避免孤儿进程）；
- `overview.launch` 统一 `bridgeStatus / schedulerStatus / petService / /api/voice/packs`；
- QQ 停止不关闭 SnowLuma 本体；语音未装/桥接未起/平台开关关闭都有结构化错误。

**未做**：真实进程启停手测、语音页深链、SnowLuma 本体停止（设计边界）。

**case**：[docs/cases/2026-10-31-one-click-launch-stop.md](cases/2026-10-31-one-click-launch-stop.md)
**验证**：`node scripts/test-launch-components.mjs`；`plugins/surfcore npm test`
（test-client-contract / test-platform-start-host）；`npm run test:audit` 90/90。
**交接**：同步 `plugins/surfcore/lib/{index,client}.js`、`scripts/test-launch-components.mjs`、
`plugins/surfcore/scripts/{test-client-contract,test-platform-start-host}.mjs`、docs、manifest。
重启 DSH 后页面生效；真实启动/停止需手测。

---

### 已发布 v0.7.20 · 2026-10-30 23:40 · 语音包退出 zip 自动更新
<!-- release-batch: start=2026-10-30T23:40+08:00 end=2026-10-30T23:50+08:00 commits=44bae2d -->

**覆盖提交**：`44bae2d`
**建议**：与 SnowLuma 通道闸门一起发 **0.7.20**

**问题**：语音包没有 `package.json`，被登记为 `updates.components()` 的 `kind:auto`，
下载后按 SurfCore-X 的 `surfcore-* + package.json + install-manifest` 解析，必然
`verify.bad-archive`；补 `package.json` 也解决不了根目录/清单/config 保留。

**修法**：
- 语音包从自动更新列表移除；不再下载/尝试覆盖；
- 语音页明确“不参与检查更新，需要新版本时用重新导入离线包”，
  导入保留 config.toml / .venv / models / vendor；
- 不改公开语音仓库，不写语音包专用 updater。

**case**：[docs/cases/2026-10-30-voice-pack-no-auto-update.md](cases/2026-10-30-voice-pack-no-auto-update.md)
**验证**：`plugins/surfcore npm test`（test-updates-voice 新增断言）；`npm run test:audit` 89/89。
**交接**：同步 `plugins/surfcore/lib/index.js`、`plugins/surfcore/lib/client.js`、
`plugins/surfcore/scripts/test-updates-voice.mjs`、docs、manifest；重启 DSH 后更新列表不再出现语音包。

---

### 已发布 v0.7.20 · 2026-10-30 19:30 · SnowLuma 断线通道闸门
<!-- release-batch: start=2026-10-30T19:30+08:00 end=2026-10-30T19:50+08:00 commits=44481cc -->

**覆盖提交**：`44481cc`
**建议**：patch → **0.7.20**（0.7.19 已发布，不重复发）

**问题**：SnowLuma 未启动/掉线时，`proactiveCheck` 仍创建 DSH 会话、跑完整 LLM，
发送失败只写 bridge.log，每 40–90 分钟重复空烧。

**修法**：
- `sendWakePromptV2` 开头检查 `qqSendChannelStatus()`：WS 未连接/最近发送失败 →
  不创建 DSH 会话、不投 prompt、不跑模型；
- `sendToQQ` / `onebotSend` 记录成功/失败；连续 3 次失败 → 该会话自动唤醒暂停 30 分钟，
  `scheduleProactiveCheckV2` 不再排下一次；
- SnowLuma `close` 写 L2 `send-channel-down`，`open` 写 L1 恢复；首次发送失败 L1；
- UI SnowLuma 安装卡显示 `diagnosis.hint`；事件中心弹窗给“启动/重启 SnowLuma，
  确认 3000/3001”的建议；
- 新增 `test-snowluma-channel-gate`（断开/暂停不创建 DSH 会话，恢复后可创建）。

**未做**：首次 HTTP 失败预知、`wasted` 精确金额、端口/进程体检。

**case**：[docs/cases/2026-10-30-snowluma-channel-gate.md](cases/2026-10-30-snowluma-channel-gate.md)
**验证**：`node scripts/test-snowluma-channel-gate.mjs`；`npm run test:audit` 89/89；
`plugins/surfcore npm test`；`node scripts/test-audit-bridge.mjs`。
**交接**：同步 `src/bridge.js`、`src/gate-events.js`、`plugins/surfcore/lib/client.js`、
`scripts/test-snowluma-channel-gate.mjs`、`scripts/audit-bridge-harness.mjs`、manifest、docs。
重启 DSH/桥接后生效；真实停 SnowLuma 观察零 token 增长需手测。

---

### 批次 2026-10-30 17:20 · 闸门事件中心 + 单轮 L3 止血
<!-- release-batch: start=2026-10-30T17:20+08:00 end=2026-10-30T17:35+08:00 commits=3a82618 -->

**覆盖提交**：`3a82618`
**建议**：patch → **0.7.19** 或发布会话当前版本 +1

**新增**：
- `src/gate-events.js`：L0–L3 分级、脱敏、ack、2MB 轮转；
- `src/turn-guard.js` + bridge `guardTurnEvent`：单轮工具步数 40、同一 tool+error 3 次、
  回合内每日额度耗尽 → **cancel-only** 停止 + 直接 QQ 通知；
- `src/dsh-client.cancelTurn()`（不清 inbox）；
- 设置 → 概览「安全提醒」卡片，L2/L3 弹窗；插件 `/gate-events`；
- 兼容性体检 blocker/high 自动进事件中心。

**未做**：单轮费用上限（价格表覆盖不全）、pre-call 阻断、L0/L1 全量生产者接入、
端口/进程归属；报告/文档已标“未检查”。

**case**：[docs/cases/2026-10-30-gate-events-turn-guard.md](cases/2026-10-30-gate-events-turn-guard.md)
**验证**：`node scripts/test-gate-events.mjs`；`npm run test:audit` 88/88；
`plugins/surfcore npm test`；`node scripts/test-audit-bridge.mjs`。
**交接**：同步 `src/gate-events.js`、`src/turn-guard.js`、`src/bridge.js`、`src/dsh-client.js`、
`plugins/surfcore/lib/{index,client}.js`、`scripts/test-gate-events.mjs`、manifest、docs；
重启 DSH 后生效。真实 L2/L3 弹窗与 cancel 时延需手测。

---

### 批次 2026-10-30 16:10 · 插件冲突体检（只读）
<!-- release-batch: start=2026-10-30T16:10+08:00 end=2026-10-30T16:20+08:00 commits=6023a38,36da77c -->

**覆盖提交**：`6023a38`（功能）、`36da77c`（安装清单/接线断言，到本批 HEAD）
**建议**：patch → **0.7.19**（或发布会话当前版本号 +1）

**新增**：设置 → 概览「检查更新」旁「插件体检」。
只读扫描 profile bundles / `cordis.patch.yml` / 已安装包 / 已知第三方插件 / QQ 工具策略。

**能查**：
- 第三方工具是否会被 QQ guard 拒绝（如 `billion-context` 的 5 个上下文工具）；
- 第三方上下文插件是否接管压缩且 `compaction-basic auto=false`；
- 插件未声明工具清单 → `unknown`，报告显示覆盖范围/未检查项；
- 版本/已知规则/`surfcore.compat.json` 声明。

**不能查**：任意第三方工具枚举、最终 prompt、任意自定义状态路径、端口/进程归属、
运行时工具拒绝/重复回复/回合熔断（报告“未检查”）。

**case**：[docs/cases/2026-10-30-plugin-compat-check.md](cases/2026-10-30-plugin-compat-check.md)
**验证**：`node scripts/test-plugin-compat.mjs`；`npm run test:audit` 87/87；
`plugins/surfcore npm test` 全绿；真实 desktop profile 扫描只报 `dsh-whale-widget` 的 unknown info。
**交接**：同步 `plugins/surfcore/lib/compat*.js`、`qq-tool-restrict.mjs` 导出、`client.js`、`index.js`、
`scripts/test-plugin-compat.mjs`、`release/install-manifest.json`、docs。重启 DSH 后按钮生效。

---

### 批次 2026-10-29 23:30 · 管理员称呼投影修复（v0.7.3 后热修）
<!-- release-batch: start=2026-10-29T23:30+08:00 end=2026-10-29T23:40+08:00 commits=00cc8b2 -->

**覆盖提交**：`00cc8b2`
**背景**：`v0.7.3`（212c2b0）只修了浏览中文路径；v0.7.3 不含本修复。
**建议**：patch → **0.7.4**

**问题**：v0.7.2 用户把称呼设成自己的昵称时，QQ 提示词仍生成 称呼「管理员」，
模型输出拼成了「昵称+管理员」。

**根因**：
1. `projectAdminSave` 的 outQq 只写 `ownerQQ`，没投影 `displayName/biliName/gentle`；
2. 桥接独立进程只读 QQ `config.json`，读不到 unified；
3. `adminDisplayName` 没名字时兜底返回 `'管理员'`，把身份词当称呼；
4. 桥接只在启动时读配置。

**修法**：完整 admin 投影写入 QQ config；`adminDisplayName` 空串兜底；提示词明确
「管理员是身份不是称呼」；`ensureAdminProjection()` 启动补投影，桥接在跑自动重启；
`adminFromSources` 回退 QQ 已有 admin，避免升级丢称呼。

**case**：[docs/cases/2026-10-29-admin-display-name-projection.md](cases/2026-10-29-admin-display-name-projection.md)

**验证**：`test-admin-identity`、`test-admin-prompt-wiring`；`npm run test:audit` 83/83；
本机 config 实测提示词用的是用户昵称、不含 称呼「管理员」。

**发布交接**：同步 `src/admin-identity.js`、`plugins/surfcore/lib/index.js`、`scripts/test-admin-identity.mjs`、`docs/*`；
重启 DSH 后确认插件启动自动补投影/重启桥接，QQ 提示词变为用户昵称。

---

### 批次 2026-10-29 22:40 · 原生「浏览…」中文路径乱码（v0.7.2 后热修）
<!-- release-batch: start=2026-10-29T22:40+08:00 end=2026-10-29T22:45+08:00 commits=e0fcaf7 -->

**覆盖提交**：`e0fcaf7`
**背景**：`v0.7.2`（5ca9122）之后发现；v0.7.2 不含此修复。
**建议**：patch → **0.7.3**（或按发布会话决定）

**问题**：用户在设置页「导入离线包」选中文目录（如 `D:\...\中文oice-local`），
弹窗报 `IMPORT_PATH_NOT_FOUND`，路径里出现 `�`/`◆`。实际目录存在。
**根因**：Windows PowerShell 5.1 重定向 stdout 用 GBK，Node 按 UTF-8 解码，中文路径损坏。
**修法**：PowerShell 把选中路径写进 UTF-8 临时文件，Node 读文件后删除；不再解析 stdout。
所有「浏览…」（导入/安装目录/SnowLuma）共用 `handleBrowse`，一处修复全部生效。

**case**：[docs/cases/2026-10-29-browse-chinese-path.md](cases/2026-10-29-browse-chinese-path.md)

**验证**：`node --check plugins/surfcore/lib/index.js`；PowerShell 中文路径写 UTF-8 临时文件、Node 读回一致；
真实选择框需重启 DSH 后手测。

**发布交接**：同步 `plugins/surfcore/lib/index.js`、`docs/*`；重启 DSH 后点一次「导入离线包」选中文目录验证。

---

### 批次 2026-10-29 17:00–18:15 · 语音包离线导入 + 参考音频下载修复 + local/cloud 候选包
<!-- release-batch: start=2026-10-29T17:00+08:00 end=2026-10-29T18:15+08:00 commits=a6dadac -->

**覆盖提交**：`a6dadac`（本批次全部代码/文档）
**覆盖到**：2026-10-29 18:15（+08:00）
**建议**：patch → **0.6.23**（与今天前两批同版）

**case**
- [docs/cases/2026-10-29-voice-pack-offline-import.md](cases/2026-10-29-voice-pack-offline-import.md)
- [docs/cases/2026-10-29-cloud-sample-download.md](cases/2026-10-29-cloud-sample-download.md)

**候选离线包（POC，未上传网盘）**
- `D:\surfcore-poc\release\voice-local-offline-v1.0.0-win-x64.zip`（4.7G，SHA256 `9e0a409dce55da45f3049b4a63e596dc4e0a59e517b61e1b44b2f7ef4e68347c`）
- `D:\surfcore-poc\release\voice-cloud-offline-v1.0.0-win-x64.zip`（249M，SHA256 `8ea837706aacf6867ed454f124f878550a696a1b4ba3da1af53e8e46a47ab7ae`）
- 含微调 age12、GPL 合规目录；无 `config.toml`/密钥；云端 speaker 已清空。

**交接块（复制这一整段给发布会话）**

```text
【发布交接 · 2026-10-29 第三批（17:00–18:15）· 建议并入 v0.6.23】
覆盖提交：a6dadac

一、改了什么
1) 语音包离线导入（local/cloud 共用）
   - 新增 src/voice-pack-import.js：类型/必需文件/manifest sha256/配置/pyvenv 校验；
     copyTree 支持进度/取消，默认只复制、不移动源目录。
   - src/voice-packs.js：inspectImport/startImport/cancelImport/deleteImportSource/
     deleteImportBackup；复制到 .import-*，旧包备份，rename 切换，失败恢复；
     在最终路径改写 pyvenv.cfg；Windows 扫描锁用 120×500ms 重试。
   - src/bridge.js：import-inspect/import/import-cancel/import-delete-source/
     import-delete-backup；ImportError 统一 {code,error,hint,missing,detail}。
   - plugins/surfcore/lib/client.js：导入按钮、确认框（类型/来源/目标/大小/版本/完整性）、
     进度/取消、错误弹窗、源/备份删除；删除旧“手动指定包目录”。
   - plugins/surfcore/lib/index.js：云端参考音频改为 fetch+Blob 下载；新增
     POST /voice/packs/sample-open（explorer /select），解决 target=_blank 没反应。
2) 文档
   - 两个 case、PITFALLS #83/#84/#85、CHANGELOG、HANDOFF、RELEASE 计数 81。

二、测了什么、结果
- npm run test:audit → 83/83
- npm run test:regressions → 全部通过
- plugins/surfcore npm test → 全绿
- node scripts/test-voice-pack-import.mjs → 9/9
- 真实 7.9G 导入：D:/surfcore-poc/stage/voice-local → import-real-packs/voice-local，
  目标 7.6G，源目录保留，pyvenv 指向最终 runtime；.venv/.venv-gsv import 通过。
- 桥接 /api/voice/packs/sample?id=voice-cloud 实测 200 + 922,604B WAV。

三、层级与兼容
- 实现层：导入事务/复制/环境改写；桥接新增只读检查+写操作；插件 UI。
- 接口：新增 import-* 路由；既有接口不变；结构化错误只在 import 链路启用。
- 表现层：设置页导入入口；旧手动指定入口移除。
- 包：候选 zip 仍是 POC 目录，未上传网盘；导入功能在 SurfCore-X 侧，不要求重打 zip。

四、失败路径
- 类型不符/结构缺失/manifest 哈希不符/目标运行/磁盘不足：导入前拒绝，目标/旧包不动。
- 复制/切换/pyvenv 改写失败：清临时目录、恢复旧包；恢复失败保留 backup 并报
  IMPORT_ROLLBACK_FAILED。
- 取消：只清临时目录；源目录/旧包不动；清理失败报残留路径。
- 无 manifest：先拒绝，用户确认后 allowUnverified 才继续，成功标记 verified:false。

五、没验证
- 设置页实际点击导入/确认框/错误弹窗/删除源/删除备份（需重启 DSH 后手测）。
- DSH 重启后桥接新路由是否生效。
- 真实 7.9G 的取消/旧包恢复现场；UI 的 sample-open（explorer）也未手点。
- 许可：piper GPL、huayan 数据集、age12 微调权重仍待确认；候选包不能直接公开上传。

六、发布时请
- 同步 public 镜像：src/voice-pack-import.js、src/voice-pack-secrets.js、src/voice-packs.js、
  src/bridge.js、scripts/test-voice-pack-import.mjs、scripts/test-audit.mjs、
  plugins/surfcore/lib/{index.js,client.js}、docs/*
- CHANGELOG [Unreleased] 折进 0.6.23
- 重启 DSH 后手测：设置页导入本地/云端包、错误弹窗、参考音频下载/打开目录
- 许可未确认前不要把候选 zip 传到公开网盘
```

**状态**：待发布

### 批次 2026-10-29 13:45–14:30 · 提问回答身份来源 + 主人特权审计 + 权限清单（与上一批同版）
<!-- release-batch: start=2026-10-29T13:45+08:00 end=2026-10-29T14:30+08:00 commits=d976dc0 -->

**覆盖提交**：`d976dc0`（本批次全部改动）
**覆盖到**：2026-10-29 14:30（+08:00）
**建议**：patch → **0.6.23**（与上一批一起发）

**case 文档**
- [docs/cases/2026-10-29-owner-question-audit.md](cases/2026-10-29-owner-question-audit.md)

**交接块（复制这一整段给发布会话）**

```text
【发布交接 · 2026-10-29 第二批（13:45–14:30）· 建议并入 v0.6.23】
覆盖提交：d976dc0

一、改了什么
1) 提问回答带程序身份来源
   - 新增 src/question-answers.js：[仅主人] 判定、谁能消费 pending、按题型编码来源
   - src/bridge.js：registerPending 记 ownerOnly；消费点非主人不消费 owner-only 提问（不吞消息）；
     handlePendingAnswer 按真实 sender 填来源
   - DSH 单选不允许 selected+custom 并存 → 单选 custom("选项文字"+来源) selected=[]；
     多选 selected + custom(来源)
2) 主人特权操作审计
   - 新增 src/owner-audit.js：state/owner-audit.jsonl，1MB×5、90 天清理、跨文件读尾、失败 health
   - src/bridge.js：7 类事件（审批/提问回答/角色切换/封闭模式拒绝/语音/鱼群 bypass/记忆告警）
   - GET /api/owner-audit（console token；agent token 显式 403）；/api/status 暴露 health
3) 插件与 preset
   - lib/index.js：/owner-audit 代理 + /owner-audit/open（固定 state/，无用户输入）
   - lib/client.js：管理员卡「管理操作记录（最近 50 条）」弹窗（操作者打码）
   - dsh/agent-presets/qq-chat-v2/agent.cordis.yml 第 17 条提问分类规则；已重建 preset patch
4) 文档
   - 新增 docs/guides/PERMISSIONS.md；case 2026-10-29-owner-question-audit.md；
     PITFALLS #82、HANDOFF、CHANGELOG、docs/README 索引、RELEASE 计数 80

二、测了什么、结果
- npm run test:audit → 80/80
- npm run test:regressions → 全部通过
- cd plugins/surfcore && npm test → exit 0
- node scripts/test-question-answers.mjs / test-owner-audit.mjs → 通过（含失败分支）

三、层级与兼容
- 实现层：提问编码/消费、审计写入、桥接接线
- 接口：新增只读 GET /api/owner-audit（console token；agent 403），既有接口无破坏；DSH answers 形状按官方约束
- 表现层：设置页弹窗；preset 文本新增一条分类规则

四、失败路径
- 单选 selected 必须为空（否则 DSH bad-response）；owner-only + 非主人不消费 pending；
  审计写入/轮转/清理失败 → health + 限频日志，不静默、不阻塞、不截断；
  审计读取 agent token 一律 403。

五、没验证
- 真实 DSH 问答往返（单选题 custom-only 的模型可见文本）
- 设置页弹窗手点 / 打开文件夹
- preset 安装到 DSH profile + 重启 DSH 后的实际生效提示词
- PERMISSIONS.md 里 5 项「待补程序断言」

六、发布时请
- 同步 public 镜像：src/question-answers.js、src/owner-audit.js、src/bridge.js、
  scripts/{test-audit.mjs,test-question-answers.mjs,test-owner-audit.mjs,audit-bridge-harness.mjs}、
  plugins/surfcore/lib/{index.js,client.js}、plugins/surfcore/presets/qq-chat-v2.patch.yml、
  dsh/agent-presets/qq-chat-v2/agent.cordis.yml、docs/*
- 重启 DSH 后验证 preset 生效与完整问答链路（owner/非主人 × 单选/多选各一次）
- CHANGELOG 的 [Unreleased] 折进 0.6.23
```

**状态**：待发布

### 批次 2026-10-29 11:55–12:35 · SnowLuma 检测 + 失败弹窗 + 云端凭据 + 报错/记录规则
<!-- release-batch: start=2026-10-29T11:55+08:00 end=2026-10-29T12:35+08:00 commits=e07c7e3,161ec97,aa3f7cc,8ef7510,3c4bc5a -->

**覆盖提交**：`e07c7e3`（云端凭据）、`161ec97`（SnowLuma 检测）、`aa3f7cc`（记录规则）、
`8ef7510`（失败弹窗）、`3c4bc5a`（报错规范）、以及本文档所在的提交（队列机制）。
**覆盖到**：2026-10-29 12:35（+08:00）—— 本批次最后一次提交。
**建议**：patch → **0.6.23**

**case 文档**
- [docs/cases/2026-10-29-voice-cloud-credentials.md](cases/2026-10-29-voice-cloud-credentials.md)
- [docs/cases/2026-10-29-snowluma-detect-manual-path.md](cases/2026-10-29-snowluma-detect-manual-path.md)

**交接块（复制这一整段给发布会话）**

```text
【发布交接 · 2026-10-29 批次 · 建议 v0.6.23（patch）】

一、改了什么
1) 云端语音包凭据边界（e07c7e3）
   - src/voice-packs.js：stripCloudCredentials / ensurePackConfig；新装清空 cloud_app_id/cloud_access_key，
     重装保留用户填的；start() 未配置拒绝启动；list() 暴露 needsCloudConfig
   - plugins/surfcore/lib/client.js、public/console.html：装后引导、通用 placeholder、待填提示
   - 回归 scripts/test-voice-cloud-credentials.mjs（26 断言 + 4 rejections，已进 test:audit）
2) SnowLuma 检测（161ec97）
   - 新增 plugins/surfcore/lib/snowluma-install.js（归一 / 候选 / tried）
   - plugins/surfcore/lib/index.js：detect-snowluma 可选 path；显式路径只校验它、不回退猜测
   - plugins/surfcore/lib/client.js：概览 SnowLuma 卡「浏览…」
   - 回归 plugins/surfcore/scripts/test-snowluma-install.mjs（已进 npm test）
3) 失败弹窗 + 结构化错误（8ef7510）
   - snowLumaMissingReport（code/title/error/hint/tried）；前端 ErrorModal；网络异常也弹窗
   - 同一测试文件扩到 30 项（其中 8 项专测失败报告）
4) 规则与流程（aa3f7cc / 3c4bc5a / 本文档）
   - AGENTS 1.6（讲透逻辑+记录+交接块）、1.7（失败必须可见可行动）
   - docs/guides/ERROR-REPORTING.md、docs/RELEASE.md 交接格式、docs/cases/_TEMPLATE.md、docs/RELEASE-QUEUE.md

二、测了什么、结果
- npm run test:audit → 78/78
- cd plugins/surfcore && npm test → exit 0
- node scripts/test-voice-cloud-credentials.mjs → 通过（26+4）；临时目录读取加 EBUSY/ENOENT 重试
  （Windows Defender/索引器会短暂占住刚写的 config.toml，之前的 77/78 假红是环境抖动，不是产品失败）
- node plugins/surfcore/scripts/test-snowluma-install.mjs → 30 项通过

三、改动层级与兼容
- 云端凭据：实现层（安装清洗 / 启动闸），无接口语义变化
- SnowLuma：实现层 + 接口只加可选 path、失败响应加 code/title/hint/tried（向后兼容）+ UI
- config.json 无新增必填字段；snowluma.launcherPath 语义不变

四、失败路径
- 云端包未配置：start 被拒并提示填三项；检测失败：ErrorModal（试过位置可展开 + 浏览/下载两个按钮）
- 失败分支均有断言

五、没验证
- 真机从 GitHub 公开包全新安装语音（会真下依赖）
- 真机点「浏览…」原生框 / 看失败弹窗（需要桌面会话）
- 公开镜像 surfvoicecloud / surfvoicelocal 的 config.example.toml 里的真实 AppID 未改（编辑器不碰公开仓库）

六、发布时请
- 同步 public 镜像：plugins/surfcore/lib/{client.js,index.js,snowluma-install.js}、
  plugins/surfcore/scripts/test-snowluma-install.mjs、plugins/surfcore/package.json（测试链）
- 把公开镜像两个 config.example.toml 的 cloud_app_id 换成占位符
- CHANGELOG 的 [Unreleased] 折进 0.6.23
```

**状态**：待发布

---

## 已发布

（空）

## 发布记录：v2.2.1（2026-12-13）

- 版本：2.2.1（root + plugins/SurfCore-X）
- 提交：E 仓库 `28a2b16`；发布树 `e52f6f6`（远端 main 与 tag 同一提交）
- 门禁：`release-manifest --verify-ref HEAD` 0 问题；制品 `verify-dir` 733 个 / ok 715 / 换行归一 18 / 不符 0 / 缺失 0
- 制品：https://github.com/3r1kachan/SurfCore-X/releases/tag/v2.2.1
- 内容：设置页整页布局（吸顶标题 + 横向 tab、操作按钮进标题右侧、去掉黑底）、新增「模块配置」页、移除桌宠模块
