# 2026-12-20 动画程度滑块 + 主题切换动效增强

## 现象

- 用户看到什么（原话尽量保留）：用户 m22020：「增加一个动画效果的滑块，可以调动画的程度，然后就是现在的动画效果我还不满意所以只能算是在低和中的中间」；另 m22028：「在全部做完之后清理一下所有任务的缓存文件」。
- 复现步骤：打开桌面端「设置 → 个性化」→ 上一轮只有「主题配色」色盘与自动播放的主题过渡（径向光洗 + 扫光 + 520 ms 过渡），没有任何动画强度控制；用户觉得当前效果只处于「低与中之间」，且无法调强/调弱或整体关闭。
- 影响面：桌面端个性化页与全站动画感受；只改 `desktop/renderer` 前端、对应测试与文档，不改 QQ/桥接数据与用户配置结构（仅 `appearance` v1 新增可选 `motion` 字段）。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 / DSH 版本 | Windows；DSH 0.2.1-rc.2（本会话） |
| SurfCore-X 版本 | 3.0.0（编辑会话不 bump） |
| 安装方式 | 源码工作区 `E:\项目（DeepSeek Harness）\SurfCore-X\_dev\surfcore`；产物同步 E 盘便携包与 D 盘 junction |
| 其它相关版本 | Electron 45.8.2；React 19；esbuild 渲染层构建 |

## 根因

- 代码位置（文件:行）：`desktop/renderer/appearance.js` 的 `DEFAULT_APPEARANCE` / `readAppearance()` 只有 `mode/preset/gridSize/insetPercent/sectionInsets/themeColor/accentColor`，没有动效字段；`applyAppearance()` 只写颜色/材质/网格变量；`ensureThemeTransitionStyle()` 的过渡只有单层 `sc-theme-wash` + 扫光 + 固定 520 ms；`index.html` 各入场/悬停动画使用固定时长与位移；`personalization.jsx` 没有动效滑杆。
- 问题链条（为什么会导致上面的现象）：动效强度全部硬编码，既不能按用户口味增强，也不能调到关闭；主题过渡样式固定，用户看到的「低和中之间」没有可调入口。
- 为什么之前没发现：上一轮视觉验收只覆盖颜色模式、材质预设、色盘、网格与缩进，动效属于附加 CSS；`test-desktop-qqbridge-shell` 还把 `.sc-tabs::before` 的 `0.32s` 固定在正则里。

## 完整逻辑（给用户看的那一遍）

- **链路**：个性化页 `desktop/renderer/personalization.jsx` 的「动画效果」`RangeField`（0–100%）→ `useAppearancePrefs.update({ motion })` → `appearance.js` 的 `readAppearance`（缺省补 65、整数校验 0–100）→ `applyAppearance` 写入 `html[data-sc-motion]`、`--sc-motion-power`、`--sc-motion-speed`；`index.html` 中所有入场/悬停/卡片/弹窗/加载/QQ 桥接/设置页动画都读取这两个变量；主题切换时 `playThemeTransition` 读取 `motionProfile(motion)` 计算时长/强度/光球并注入 `sc-theme-wash`、`sc-theme-orb`、`sc-theme-ring` 与根节点呼吸滤镜；「预览主题过渡」按钮调用 `previewThemeTransition`；保存时随 `appearance` v1 写入 `state/desktop-ui-state.json`，旧存档没有 `motion` 时自动补默认值，不改写布局。
- **机制**：`motionProfile(level)` 以 `MOTION_LEVELS` 边界 0/30/55/80/100 分档（关闭/低/中/高/极高）：`power = 0`（0 档）或 `0.32 + 1.9 × ratio^1.15`；`speed = 0.78 + ratio × 0.62`；`strength = 0.35 + 0.65 × ratio^0.9`；`durationMs = round(560 + level × 11)`；`orb = 0.28 + strength × 0.72`。默认 65 → 高、`power=1.478`、`speed=1.183`，明显强于旧版 760 ms 单层光幕；100 → 极高、`power=2.22`、`speed=1.4`、`durationMs=1660`；0 → 关闭、不播放过渡、`html[data-sc-motion="off"]` 下所有动画/过渡降到 0.001 ms。主题签名仍只含 mode/预设/token，不含 motion，所以拖动滑块实时变强/变弱而不反复全屏闪动；`prefers-reduced-motion` 始终停用；`previewThemeTransition` 用 `data-motion-locked` 防重入并在 `animationend` 或超时后清理 wash/ring 与 `html.sc-theme-changing`。
- **爆炸半径**：进程数 1（渲染层） × 读者 = 三个页签（主页面 / QQ 桥接 / 设置）+ 弹窗；静默=0（非法值抛 `appearance.invalid-color`/`动画程度超出范围`，个性化页错误面板可见）；不碰 QQ/桥接/密钥，不花钱；仅用户保存时写 `state/desktop-ui-state.json`；`motion` 为新可选字段，旧版本忽略该字段不损坏配置。
- **取舍**：A. 只加一个「减少动画」开关（二值，不能满足「低和中之间」的细调）；B. 0–100% 连续滑块 + 五档标签 + 变量驱动全站动画 + 主题过渡多图层增强（本次采用：不引入动画库，CSS 变量可随时降级，旧存档兼容）；C. 引入 GSAP/Framer Motion 逐元素弹簧（体积/性能/可访问性成本高，放弃）。
- **生效与重启**：保存后立即生效；重开桌面端从 `/desktop/ui-state` 读回 `appearance`；渲染层改动必须重建 `desktop/renderer/bundle.js`（`node desktop/scripts/build-renderer.mjs` 或 `node scripts/build-portable.mjs`），并重启桌面端。

## 修法

- 改了什么（关键片段）：
  - `desktop/renderer/appearance.js`：新增 `MOTION_MIN/MAX/DEFAULT=0/100/65`、`MOTION_LEVELS`、`motionLevelOf`、`motionProfile`；`DEFAULT_APPEARANCE.motion`；`readAppearance` 校验整数 0–100、缺省补 65；`ensureThemeTransitionStyle` 升级为 `sc-theme-wash` + `sc-theme-orb` + `sc-theme-sheen` + `sc-theme-ring` + `sc-theme-root-breathe`，全部用 `--sc-tr-duration/power/strength/orb` 驱动；`playThemeTransition(root, mode, tokens, motion)`、`previewThemeTransition(root, mode, preset, appearance)`；`applyAppearance` 写入 `scMotion` / `--sc-motion-power` / `--sc-motion-speed`，签名不含 motion；`clearThemeTransition` 清理过渡变量。
  - `desktop/renderer/personalization.jsx`：`useLayoutEffect` 依赖加入 `draft.motion`；新增「动画效果」`<fieldset data-motion-field="1">`：`动画程度` `RangeField`（0–100%）、分档徽章 `data-motion-level`、`预览主题过渡` 按钮（0 档或 locked 禁用）；主题配色提示更新。
  - `desktop/renderer/index.html`：`:root` 加 `--sc-motion-power:1.45; --sc-motion-speed:1.18;`；新增 `html[data-sc-motion="off"]` 全停规则；`sc-ambient`、入场/卡片/面板/行/消息/通知/弹窗/QQ 桥接/设置/加载动画时长按 `--sc-motion-speed` 缩放、位移/缩放/旋转按 `--sc-motion-power` 放大；新增 `.sc-prefs-motion*` 样式。
  - `scripts/test-desktop-appearance.mjs`：新增 motion schema/默认/分档/profile/applyAppearance/SSR/shell/bundle 断言；`scripts/test-desktop-qqbridge-shell.mjs`：页签滑块断言改为 `calc(0.32s * var(--sc-motion-speed...))`（跟随动画程度）。
- 为什么选这个方案：沿用现有 `appearance` v1 与 token 校验，不新建配置结构；纯 CSS 变量驱动零依赖；记忆表单页实时预览、可撤销、可恢复默认；错误结构化可见。
- 回滚方式：撤销 `appearance.js` / `personalization.jsx` / `index.html` / 两个测试与 README/CHANGELOG 改动，重建渲染层；已保存的 `motion` 字段被旧版忽略，用户也可在个性化页恢复默认。

## 验证

- 自动化：`node desktop/scripts/build-renderer.mjs` 成功（bundle 852.6 kb）；`node scripts/test-desktop-appearance.mjs` 通过；`test-desktop-ui-state` 18/18、`test-qqbridge-model` 222 项、`test-qqbridge-llbot-ui` 317 项、`test-qqbridge-ui-render` 通过；`test-desktop-qqbridge-shell` 修复后全部通过；全量 `node scripts/test-audit.mjs` → **`Audit suite: 123/123 scripts passed.`**（exit 0；日志 `%TEMP%\surfcore-audit-motion.log`）。
- 失败路径（用户看到什么 / 下一步 / 失败分支断言）：`motion` 非整数/越界被 `readAppearance` 拒绝并抛「动画程度超出范围」→ 个性化页错误面板展示，保留上一次有效外观并给重试；`prefers-reduced-motion` 与 0 档都跳过预览；测试覆盖 `-1`、`101`、`1.5`、缺失补 65。
- 手工/集成验证（贴关键输出）：无头 Edge + 真实 host（独立临时数据目录）验证：初始 `motion=high`、滑块 65、`--sc-motion-power=1.478`、`--sc-motion-speed=1.183`、卡片 `animation-duration=0.44954s`；拖到 100 后 `data-sc-motion=extreme`、`data-motion-level=extreme`、power `2.22`、speed `1.4`、卡片 `0.532s`；点击「预览主题过渡」：`html.sc-theme-changing=true`、`.sc-theme-wash` 与 `.sc-theme-ring` 均出现、`washDuration=1.66s`、`--sc-tr-duration=1660ms`、`--sc-tr-power=2.22`、`--sc-tr-strength=1`，约 1.8 s 后 `rootClass/wash/ring` 全部清理；色盘输入 `#ff5500` / `#22d3ee` 后颜色输入值更新且无 JS 异常（`exceptions: []`）；截图 `C:\Users\18136\AppData\Local\Temp\sc-ui-personalization.png`。
- 没验证到的部分（老实写）：真实 Electron 窗口内的逐帧观感/低端机帧率未测；WebContentsView 内嵌官方 SnowLuma WebUI 不继承主题与动效；`bundle.css` 仍为 75 B 占位；跨浏览器（仅无头 Edge）未测；动效 0 档对第三方模块自定义动画的覆盖仅限于 `html[data-sc-motion="off"]` 的全局规则。

## 遗留 / 后续

- 视觉：用户真机若仍觉得不够强，可继续调 `power/speed` 上限或增加「跟随系统减少动效」的显式开关；后续可加主题/动效导出导入。
- 文档：README.md / README.en.md / CHANGELOG.md 已补说明；案例索引与 RELEASE-QUEUE 本批次已登记。
- 缓存清理（已完成，2026-12-20 14:44）：删除 `%TEMP%` 下本任务前缀缓存 551 项（`sc-*`、`surfcore-*`、`w1-*`、`qq-*`、`qq_*`、`qqbridge`、`oss-engine-ref`、`llbot*`、`llb-*`、`onebot*`、`native-*`，合计 945,669,683 字节；含截图 `sc-ui-personalization.png`、全部测试日志/探针/临时数据）与仓库根 `.grid-build2.log`；未删除用户数据、`QQ_*.png`、DSH 自身临时文件、`~/.dsh/_quarantine` 备份与仓库交付物。

## 构建与同步（2026-12-20 14:36）

- `node scripts/build-portable.mjs` exit 0（日志 `%TEMP%\surfcore-build-motion.log`），`dist/SurfCore-X-3.0.0-win-x64.zip` **203,212,819 字节 / 5,768 条目 / mtime 2026-12-20 14:36:46**；解压核对：`README.md` 29,605 B `B862B118AC34A1D1`、`README.en.md` 22,352 B `B391035EA8AC60FB`、`renderer/bundle.js` 873,056 B `C744F12BC8009988`、`renderer/index.html` 81,205 B `291D74BF346E9592`、`scripts/test-desktop-appearance.mjs` 10,881 B `753B62C05DAE8E8C`、`scripts/test-desktop-qqbridge-shell.mjs` 13,027 B `BC1CDFFD7187E369`、`scripts/test-audit.mjs` 16,661 B `978046419F498EF2`；dist 无 `config.json`、`state` 0 文件。
- E `E:\SurfCore-X-3.0.0-win-x64\resources\app` 同步：比对后只更新 6 个文件（README.md / README.en.md / renderer/bundle.js / renderer/index.html / scripts/test-desktop-appearance.mjs / scripts/test-desktop-qqbridge-shell.mjs），旧文件备份 6 个到 `C:\Users\18136\.dsh\_quarantine\surfcore-portable-pre-motion-20261220-1438`，哈希核对 0 差异；E 用户数据前后一致：config `3B58D297F4F6DBF0` / 10,082 B / mtime 2026-12-19 19:48:43，state=7、characters=3、memory=1、modules=4、backups=7、services=0、roles=0。
- 独立 app 交付边界（用户 m22225 明确）：现在做的是独立 app，**不再要求与旧 DSH 插件目录（`D:\才不是大肥鱼\surfcore`）同步差异**；本批交付只以 `dist/` 与 E 独立 app 为准（E 同步结果见上）。D 盘在消息到达前曾同步 9 个文件（备份 8 到 `D:\才不是大肥鱼\surfcore\_backups\pre-motion-20261220-1440`、0 差异），仅作历史记录、不计入本批交付，之后不再同步 D。
