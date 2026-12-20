# SurfCore-X 品牌标识 · Tidal X（潮汐 X）

> 两条相向的 S 形波流在中央交汇成 **X**，托起一颗发光的核心节点。
> **Surf** 是流动的浪，**Core** 是被流动汇聚的中枢；一个 16 px 也能认出的剪影同时说了这两件事。

资产版本 **1.0** · 2026-12-20 · 全部本地生成、可重复构建、无运行期外部依赖

---

## 1. 交付物

| 文件 | 规格 | 建议用途 |
| --- | --- | --- |
| [logo.svg](logo.svg) | 704×208 viewBox · 29,273 B · 7 条 `<path>` · 自包含矢量 | **主标**（横版）：午夜蓝圆角舱板 + Tidal X 图形徽章 + 字标 `SurfCore-X` + 副标「智能中枢 · 桌面控制台」。用于 README 头图、关于页、启动/欢迎页、宣传图。 |
| [logo-mark.svg](logo-mark.svg) | 512×512 viewBox · 7,534 B · 2 条 `<path>` · 自包含矢量 | **纯图形标**：顶栏、侧栏、加载态、空状态、页脚。可 `<img>`、data URL 或内联。 |
| [icon.ico](icon.ico) | 7 帧：16 / 24 / 32 / 48 / 64 / 128 / 256 · 135,208 B | Windows 应用图标（exe 资源、`BrowserWindow` 的 `icon`、快捷方式、安装器）。16–128 帧为 32 位 DIB，256 帧为 PNG 压缩帧。 |
| [icon-256.png](icon-256.png) | 256×256 RGBA · 33,058 B | Windows 窗口 / 任务栏 / 应用列表图标、较小尺寸宣传图。 |
| [icon-512.png](icon-512.png) | 512×512 RGBA · 77,102 B | 高清屏、商店/文档/发布物料。 |
| [favicon-32.png](favicon-32.png) | 32×32 RGBA · 2,238 B | `index.html` favicon、小徽标。 |
| `README.md` | 本文件 | 设计说明、配色、规范、接入方案、生成与验证。 |

生成与辅助脚本（仓库根目录下）：

| 脚本 | 作用 |
| --- | --- |
| `scripts/build-branding.py` | 从零重绘并导出上面 6 个资产；`--verify` 自检；`--preview <dir>` 输出 QA 自检图（不属于交付物）。 |
| `scripts/patch-exe-icon.mjs` | 把 `icon.ico` 写进 Windows exe 的 `RT_ICON` / `RT_GROUP_ICON` 资源；零 npm 依赖、内置备份、幂等、`--check`。详见 §5。 |

三个 PNG 与 ICO 圆角以外均为 **alpha = 0** 的真透明底；SVG 不含 `<text>`、`font-family`、`<image>`、外链 `href` —— 字形已转轮廓，离线也能渲染出完全一样的画面。

---

## 2. 设计概念（Tidal X）

### 2.1 双流成 X

两条等宽（512 设计坐标下笔画宽 **58**）的 S 形飘带，一条自左上流向右下，一条自左下流向右上，在正中央相交。近看是两道涌浪的弯，远看就是一个 **X**。圆端收笔、连续曲率，兼顾水的动势和软件标识的利落。

图形全部由参数化 Catmull-Rom 曲线与基础几何组成：`RIBBON_A` / `RIBBON_B` 各 7 个控制点，栅格化时超采样后缩小。没有使用现成素材、AI 生图或任何第三方 logo，也没有复用 Electron 的原子图标。

### 2.2 核心节点

两流交叉处不是简单叠放，而是用圆形蒙版（半径 **59**）把交叉部分**真镂空**，再放进半径 **35** 的径向渐变核心与半径 **80** 的柔光。深色间隙把「流」与「核」分开：Core 是中枢，Surf 是围绕它的数据流。核心上直径、下暗边：中心白热、外缘 #68C8FF、最外再描一圈 0.5 白细线，像被托起的发光珠。这就是画面上唯一的高亮点，也是 16 px 时唯一必须留下的细节。

### 2.3 午夜舱面

图标自带一块 **464×464、圆角 112** 的深海军蓝方牌（在 512 画布中四周留 24 单位 / 4.7% 的透明安全边距）。它在画布左上偏中处放一团冷青光、右下放一层极淡的靛紫余晖，顶部压一道向内渐隐的冰蓝描边（3 单位宽），给出玻璃/金属舱盖的体积感。

方牌本身构成稳定的背景，所以**同一份资产在纯白、浅灰、#12141A、纯黑和蓝灰桌面上都能直接使用**，不依赖界面主题，也不会出现「白色字标放在浅色背景上消失」的问题。图标带牌不是偷懒——它是这个标识的一部分。

### 2.4 光与色的走向

- 波浪 A（左上 → 右下）：薄荷青 **#7CF3E4** → 天蓝 **#35BBFF** → 蓝 **#4D86FF** → 长春花蓝 **#6F72FF**。
- 波浪 B（左下 → 右上）：紫蓝 **#7B6DFF** → 蓝 **#4588FF** → 青绿 **#2FD9E8**。
- 两条流在靠近中心时都落入蓝色区间，向四角才各自分化；中心的白色核心是唯一的高亮。视线顺着亮度和饱和度的梯度自然被吸到中枢，再向外发散。

### 2.5 主标字标

- `SurfCore` 用 Noto Sans SC Medium 轮廓，冰白 **#F5F9FF**；`-X` 用水平渐变 **#6FE9E3 → #45B6FF → #8C7DFF**，与波流的色域首尾呼应。
- 副标「智能中枢 · 桌面控制台」为雾蓝 **#A9C3E4**，字距舒展，压在主字标基线下方。
- 字标在主标里占约 0.94 缩放；图形徽章以 0.42 缩小后叠在左侧，和舱板靠很近的深色底融合成嵌入式徽章。
- 板面对比度（WCAG 2.x 相对亮度计算）：字标 **11.89–17.92 : 1**（#143360 最浅端 → #07111F 最深端），副标 **8.45–8.87 : 1**，`-X` 青端 **11.03 : 1**、紫端 **4.96 : 1**（大字/图形级）。

### 2.6 小尺寸与套光学尺寸

16 px 是生死线：此时整枚 icon 只有 16×16 像素，**X 的识别 + 一颗亮核** 必须同时留下。我们为每个小尺寸单独从矢量渲染，并施加轻微的光学放大（图形与核心一起放大，方牌不动）：

| 输出尺寸 | 图形/核心光学倍率 |
| --- | --- |
| 16 px | 1.07 |
| 24 px | 1.06 |
| 32 px | 1.05 |
| 48 px | 1.03 |
| 64 px | 1.02 |
| 128 px 及以上 | 1.00 |

放大后 16 px 的笔画约 1.9 px、核心直径约 2.3 px（连同柔光约 5 px 亮区），保证即使不放大看也能读出「X + 亮核」；32 px 时方牌、四臂、核心和间隙都清楚分开。**请直接使用 ICO 里的对应帧或由生成脚本导出的 PNG，不要拿 512 母版直接缩小**——那样会丢掉小尺寸的光学修正。

---

## 3. 配色表

### 3.1 图形内配色（与 `scripts/build-branding.py` 顶部常量一一对应）

| 语义 | 色值 | 用在哪里 / 不透明度 |
| --- | --- | --- |
| Night-900 | `#050B18` | 舱面渐变最深处（右下） |
| Night-800 | `#0A1B36` | 舱面渐变中段（48%） |
| Night-700 | `#102B52` | 舱面渐变起点（左上） |
| Glow aqua | `#1E6FB4` | 舱面左上径向冷光（中心 55% → 0） |
| Glow indigo | `#3B3BA8` | 舱面右下径向余晖（中心 20% → 0） |
| Rim ice | `#A8DCFF` | 舱面顶缘描边（55% → 6% @55% → 0） |
| Flow mint | `#7CF3E4` | 波浪 A 起点（左上） |
| Flow sky | `#35BBFF` / `#4588FF` | 波浪 A@45% / 波浪 B@50% 的中段蓝 |
| Flow periwinkle | `#4D86FF` → `#6F72FF` | 波浪 A@75% → 末端（右下） |
| Flow violet | `#7B6DFF` | 波浪 B 起点（左下） |
| Flow teal | `#2FD9E8` | 波浪 B 末端（右上） |
| Halo | `#40B8FF` | 核心柔光（中心 55%、62% 处 24%、边缘 0） |
| Core | `#FFFFFF` → `#E8FBFF` → `#A7E8FF` → `#68C8FF` | 核心径向渐变（0 / 45% / 80% / 100%） |

### 3.2 主标专用配色

| 语义 | 色值 | 用在哪里 |
| --- | --- | --- |
| Plate light | `#143360` → `#0C2141` → `#07111F` | 横版舱板渐变（左→右） |
| Plate glow | `#2E86E0`（46% → 14% → 0） | 舱板左侧徽章后方的冷光 |
| Plate glow b | `#4747B8`（24% → 0） | 舱板右下的淡紫余光 |
| Plate rim | `#B6DDFF`（42% → 5% → 0） | 舱板顶缘高光 |
| Wordmark ice | `#F5F9FF` | `SurfCore` 字标 |
| X gradient | `#6FE9E3` → `#45B6FF` → `#8C7DFF` | `-X` 字标（水平） |
| Tagline mist | `#A9C3E4` | 副标「智能中枢 · 桌面控制台」 |

### 3.3 可直接抄进界面的 CSS 变量（建议）

```css
:root {
  --scx-night-900: #050B18;
  --scx-night-800: #0A1B36;
  --scx-night-700: #102B52;
  --scx-aqua: #7CF3E4;
  --scx-sky: #35BBFF;
  --scx-periwinkle: #6F72FF;
  --scx-violet: #7B6DFF;
  --scx-ice: #F5F9FF;
  --scx-mist: #A9C3E4;
  --scx-flow-gradient: linear-gradient(100deg, #6FE9E3 0%, #45B6FF 50%, #8C7DFF 100%);
}
```

界面里只建议**小面积**使用渐变（激活下划线、焦点环、细分隔线、`-X` 点缀）。大面积仍用现有深色主题的底色与文字色。

---

## 4. 使用规范

- **顶栏/小图标用 `logo-mark.svg`**，建议 24×24 或 28×28 px，保持正方形比例；不要把它压进 16 px 以下。
- **主标建议原尺寸 704×208 或等比缩小到宽度 ≥ ~520 px**。再窄副标会先于字标失去可读性——此时请改用图形标 + 界面文字，而不是去掉副标另造一版。
- **留白**：图形标四周至少留 12.5% 图标边长的净空（512 坐标即 64 单位）；主标外至少 24 px。不要裁掉图形标自带的 24 单位透明安全边。
- **不要**：拉伸/压扁、旋转、改色、加外描边或投影、在方牌外再套一个别的形状、把四臂拆开重组。深色舱板放在浅色页面上是预期效果，不要把方牌抠掉。
- **不要把** `icon-512.png` 直接当 16–64 px 用；小尺寸请用 ICO 的对应帧或脚本导出的专用 PNG。
- **对比度**：核心是唯一的纯白高光；如果在界面上把图标缩得更小，请优先保住核心和 X 的剪影，不要用 CSS 加模糊或降低不透明度。

---

## 5. 接入建议（给 integration；本交付未改动任何共享文件）

> 下面给出的是**建议改法**。`desktop/main.cjs`、`desktop/renderer/index.html`、`desktop/renderer/main.jsx`、`scripts/build-portable.mjs` 目前**没有**被本任务修改。

### 5.1 `desktop/main.cjs`：BrowserWindow 窗口图标

`desktop/main.cjs` 里的 `new BrowserWindow({...})` 目前没有 `icon` 字段（标题在 `title: 'SurfCore-X'`）。在模块顶部（已有 `path`、`fs` 的地方）加：

```js
const windowIconPath = path.join(
  __dirname,
  'branding',
  process.platform === 'win32' ? 'icon.ico' : 'icon-256.png'
);
const windowIcon = fs.existsSync(windowIconPath) ? windowIconPath : undefined;
```

然后在 `new BrowserWindow({ ... })` 里加上：

```js
icon: windowIcon,
```

- 开发环境：`__dirname` 是 `desktop/`，命中 `desktop/branding/icon.ico`。
- 打包后：`main.cjs` 被拷到 `resources/app/main.cjs`，所以路径解析为 `resources/app/branding/icon.ico`；需要在 `scripts/build-portable.mjs` 里把 `desktop/branding/` 复制进 `resources/app/branding/`（见 5.4）。
- `fs.existsSync` 兜底保证即使资产漏拷也不影响启动（只是回到默认图标，不崩）。
- 这个选项决定**运行时的窗口/任务栏图标**；资源管理器里 exe 文件本身的图标来自 PE 资源，需要 §5.5 的嵌入步骤。

### 5.2 `desktop/renderer/main.jsx` + `index.html`：顶栏品牌标

现状：`main.jsx` 约第 287 行的 `<div className="sc-brand">SurfCore-X <small>桌面控制台</small></div>`；`index.html` 约 494–498 行用 `.sc-brand::before` 画了一颗 8 px 强调色圆点。建议用图形标替换这颗圆点：

**JSX**

```jsx
// 零服务端改动：data URL，由 desktop/branding/logo-mark.svg 做 base64 得到（约 10 KB）
const SCX_BRAND_MARK = 'data:image/svg+xml;base64,...';

<div className="sc-brand">
  <img
    className="sc-brand-mark"
    src={SCX_BRAND_MARK}
    width={24}
    height={24}
    alt=""
    aria-hidden="true"
    draggable={false}
  />
  SurfCore-X <small>桌面控制台</small>
</div>
```

**CSS（`index.html` 的样式块，紧挨 `.sc-brand` 规则）**

```css
.sc-brand-mark { width: 24px; height: 24px; display: block; flex: 0 0 auto; border-radius: 6px; }
.sc-brand::before { display: none; } /* 旧圆点让位给品牌标；或直接删除 494–498 行规则 */
```

`data:` 走法不需要改 host 路由，也不依赖打包目录结构；SVG 是矢量的，在 125%/150% 缩放下依然清晰。base64 生成方法：

```powershell
node -e "const fs=require('fs');console.log('data:image/svg+xml;base64,'+fs.readFileSync('desktop/branding/logo-mark.svg').toString('base64'))"
```

> 若想用文件而不是 data URL：在 host 的静态路由里增加 `/branding/*`（把 `desktop/branding` 映射进去，同样要过路径穿越检查），并把 5.4 的拷贝加上；JSX 改成 `src="/branding/logo-mark.svg"`。`index.html` 目前没有 CSP meta，若 host 将来加 `img-src` 头，记得放行 `data:` 或同源路径。

### 5.3 `desktop/renderer/index.html`：favicon

在 `<head>`（`<title>` 附近）加：

```html
<!-- 方案 A：零路由改动（推荐） -->
<link rel="icon" type="image/png" sizes="32x32" href="data:image/png;base64,..." />
```

或走同源文件路由（需按 5.2 注释加 host 路由 + 5.4 拷贝）：

```html
<link rel="icon" type="image/png" sizes="32x32" href="/branding/favicon-32.png" />
<link rel="icon" href="/branding/icon.ico" sizes="any" />
```

base64 生成：

```powershell
node -e "const fs=require('fs');console.log('data:image/png;base64,'+fs.readFileSync('desktop/branding/favicon-32.png').toString('base64'))"
```

注意：Electron 的窗口没有浏览器标签栏，favicon 主要在用普通浏览器打开渲染页（开发/预览）时可见；应用内任务栏图标靠 `icon` + exe 资源。两者不互相替代。

### 5.4 `scripts/build-portable.mjs`：把资产带进安装包

在步骤 5（第 115 行复制 renderer 之后、第 120 行复制 scripts 之前或之后均可）加一行：

```js
// 品牌资产：main.cjs 的 BrowserWindow icon 与 renderer 的 logo-mark 共用
fs.cpSync(path.join(REPO, 'desktop', 'branding'), path.join(app, 'branding'), { recursive: true });
```

并在打包流程中（**必须在最后生成 zip 之前、`SurfCore-X.exe` 就位之后**；建议紧跟步骤 5 的负载拷贝完成，或在生成图标资源之前）调用补丁脚本：

```js
try {
  execFileSync(process.execPath, [
    path.join(REPO, 'scripts', 'patch-exe-icon.mjs'),
    path.join(OUT, 'SurfCore-X.exe'),
  ], { cwd: REPO, stdio: 'inherit' });
} catch (error) {
  fail('exe 图标写入失败（关闭正在运行的 SurfCore-X 后重试）', '先关闭 SurfCore-X.exe；如果仍失败，检查 exe 是否只读', error);
}
```

- 每次构建都会重建 `OUT`（第 77 行 `fs.rmSync(OUT, …)`），因此**每次**都要重新写入图标资源，不能只做一次。
- 脚本会把备份写到 `dist/branding-backup/`（在便携目录树之外，不会进 zip）。
- `scripts/build-branding.py` 与 `scripts/patch-exe-icon.mjs` 已经会被第 120 行 `copyDir(REPO/scripts → app/scripts)` 自动随包复制，无需额外处理。
- 若想让打包直接因图标问题失败，可把上面调用保留为非致命警告或改为 `fail()`；本任务的脚本本身在失败时返回非零退出码并打印原因。

### 5.5 `scripts/patch-exe-icon.mjs`：把 `icon.ico` 嵌入 `SurfCore-X.exe`

**可行性结论：可行，已在临时副本上实测通过；不需要下载 rcedit，也不需要任何新 npm 依赖。** 脚本用 Node 解析 ICO，再调用 Windows 自带的 PowerShell 5.1 + C# P/Invoke（`BeginUpdateResourceW` / `EnumResourceNamesW` / `EnumResourceLanguagesW` / `UpdateResourceW` / `EndUpdateResourceW` / `LoadLibraryExW`）整体替换 `RT_ICON`(3) 与 `RT_GROUP_ICON`(14) 资源，并用 Node 重新解析回读结果逐帧比对。

**用法（在仓库根目录执行）**

```powershell
# 1) 看当前 exe 是否一致：0=一致；2=不一致；1=读取失败
node scripts\patch-exe-icon.mjs dist\portable\SurfCore-X-3.0.0-win-x64\SurfCore-X.exe --check

# 2) 写入品牌图标（首次自动备份到 dist\branding-backup\）
node scripts\patch-exe-icon.mjs dist\portable\SurfCore-X-3.0.0-win-x64\SurfCore-X.exe

# 3) 再验证（应为退出码 0）
node scripts\patch-exe-icon.mjs dist\portable\SurfCore-X-3.0.0-win-x64\SurfCore-X.exe --check

# 省略 exe 路径时，自动取 dist\portable\*\SurfCore-X.exe（最新目录）：
node scripts\patch-exe-icon.mjs
```

**参数**

| 参数 | 说明 |
| --- | --- |
| `[exe]` | 目标 exe。省略则自动在 `dist/portable/*/SurfCore-X.exe` 里选最新目录的成品。 |
| `--check` | 只检查不改：把 exe 图标资源与 ICO 对比（尺寸、字节数、SHA-1、GROUP 条目）。一致退出 0，不一致退出 2，读不到/出错退出 1。 |
| `--ico <path>` | 指定 ICO，默认 `desktop/branding/icon.ico`。 |
| `--backup-dir <dir>` | 备份目录，默认 `<repo>/dist/branding-backup`。 |
| `--no-backup` | 不生成 `.bak`（不推荐；除非已自行备份）。 |
| `--allow-template` | 允许对名为 `electron.exe` 的模板文件打补丁（默认拒绝，防止误改 `node_modules` 里的 Electron）；一般只在构建流程里对改名后的 `SurfCore-X.exe` 用。 |
| `--help` | 用法。 |

**行为**

- 写入前先验证 ICO：7 帧、尺寸为 16/24/32/48/64/128/256、32 位、无损坏。
- 备份：默认把原 exe 复制为 `<backup-dir>/SurfCore-X.exe.<UTC 时间戳>.bak`；备份在便携输出目录之外，不会被打进 zip。
- 幂等：如果 exe 已经是目标图标（逐帧哈希/GROUP 条目一致），直接打印「已经是目标图标，无需重复打补丁」并退出 0，不再写盘也不再产生备份。
- 旧资源按「每个图标名 × 每种语言」逐一删除（本机 Electron 模板是 en-US 1033；写死语言 0 或 2052 会报 `win32=87`，脚本已处理）；新资源统一写成 1033。支持数字名和字符串名。
- 失败时不静默：打印错误链、错误码与下一步提示（最常见是 exe 正在运行导致被占用——先完全退出 SurfCore-X 再跑）。
- 每次写完都会从磁盘重新加载 exe 资源并做完整比对后才报告成功。

**实测证据（2026-12-20，对当前 `dist/portable/SurfCore-X-3.0.0-win-x64/SurfCore-X.exe` 的临时副本执行；仓库与 dist 中的原 exe 未被本任务改动）**

| 项目 | 结果 |
| --- | --- |
| 补丁前 | `RT_ICON ×4`（Electron 默认原子图标，id 1–4）· `RT_GROUP_ICON ×1`；源 exe 250,922,496 B，未签名 |
| 补丁后 | `RT_ICON ×7`（16/24/32/48/64/128/256 各一帧）· `RT_GROUP_ICON ×1`；7 帧的尺寸、字节数、SHA-1 与 GROUP 条目全部与 `icon.ico` 一致；`--check` 退出码 0 |
| 文件大小 | 250,922,496 B → 251,020,800 B（+98,304 B，新增资源块） |
| 幂等 | 再次执行：打印「已经是目标图标，无需重复打补丁」，退出码 0，无新备份 |
| 备份 | `.bak` 与原 exe 的 SHA-256 一致 |
| Windows 解析 | 补丁副本上 `[System.Drawing.Icon]::ExtractAssociatedIcon()` 返回 32×32 图标，提取放大查看确认是 Tidal X 新图标（说明 Windows 能正确读取新的 icon group） |
| 版本信息 | 未修改：`FileDescription=Electron`、`ProductName=Electron`、`FileVersion=45.8.2`、`OriginalFilename=electron.exe`（若产品需要，属于另一个任务，可再讨论） |

**限制与注意事项**

- 未实际启动打过补丁的临时 exe（避免副作用）；Windows 资源读写、回读比对和图标提取已实测通过。
- 真实 `dist/.../SurfCore-X.exe` 目前仍是 Electron 原子图标——本交付没有动 dist 产物；请 lead 在接入后运行一次上面的命令，或在 `build-portable` 里自动调用。
- 修改 PE 资源不会重算 PE 校验和；这些 Electron 模板本来就是未签名状态，实测可正常提取图标。将来如果产品要对 exe 做 **代码签名，请在打完图标之后再签名**（改资源会改变文件字节）。
- 资源管理器可能缓存旧图标；打完补丁后重新打开文件夹或注销/重启资源管理器即可看到新图标。
- 若 exe 正在运行，Windows 会锁定文件导致 `BeginUpdateResource` 失败；先退出应用再重试。

---

## 6. 重新生成与自检

依赖：Python 3 + Pillow + numpy（本机内置 Python 的 Pillow 12.3 / numpy 2.3.5 即可）。不联网、不调用 Edge、不依赖系统字体来生成资产（字标轮廓已内嵌在 [build-branding.py](../../scripts/build-branding.py) 中）。在仓库根目录执行：

```powershell
# 重新绘制并覆盖 desktop/branding/ 下的全部资产（SVG / ICO / PNG）
python scripts\build-branding.py

# 重新生成并执行完整自检（失败时非零退出码 + 报错）
python scripts\build-branding.py --verify

# 自检 + 生成 QA 预览图到仓库外（仅人工查看，不属于交付物）
python scripts\build-branding.py --verify --preview "%TEMP%\surfcore-brand-preview"
```

`--verify` 会检查：

- 6 个交付物都存在且非空；`icon-256.png` / `icon-512.png` / `favicon-32.png` 分别为 RGBA 256/512/32，四角 alpha=0、方牌本体 alpha=255。
- `logo.svg` viewBox 704×208、`logo-mark.svg` viewBox 512×512；不含 `<image>` / `<text>` / `<foreignObject>` / `<script>` / `<style>`、不含任何 `href`、不含 `font-family`。
- `icon.ico` 的 ICONDIR 为 7 个条目，尺寸恰为 16/24/32/48/64/128/256，`bpp=32`、`planes=1`；16–128 帧为合法 32 位未压缩 DIB（头部尺寸/字节数逐项核对），256 帧为 PNG（`\x89PNG\r\n\x1a\n`）；并用 Pillow 逐帧解码回读（尺寸、透明角、不透明主体）。
- `--preview` 的 QA 图在 5 种底色上展示 `icon-256.png` 原生像素，以及 ICO 中 64/48/32/24/16 帧的 3× 最近邻放大和原生像素；请用它人工确认小尺寸可读性、无裁切。

视觉自检记录（本次交付）：

- 用 `read_image` 查看过 512 px / 256 px / 32 px 及 QA 图中 16–64 px 的实际 ICO 帧：512 与 256 四臂分明、S 弯顺滑、核心居中；32 px 能读出「X + 亮核」；16 px 虽细节收敛但 X 剪影与亮点仍在，没有裁切或糊成一团。
- 用 Edge 无头对 `logo-mark.svg` 与 `logo.svg` 做 512/704 宽栅格化，与 Pillow 生成结果并排放大比对：轮廓、渐变、镂空位置一致，SVG 渲染正常。
- SVG 与 PNG 的透明角、核心中心像素均核对无误。

---

## 7. 来源与许可备注

- 图形（双流、核心、舱面）由 `scripts/build-branding.py` 以参数化曲线/基础几何直接绘制：**原创、无第三方图片素材、无 AI 生图**；不模仿任何已知品牌标识或 Electron 默认图标。
- 字标 `SurfCore-X` 与副标使用 **Noto Sans SC Medium** 字形轮廓（SIL Open Font License 1.1），已转为矢量路径并内嵌于 SVG / 脚本。因而分发资产无需附带字体文件或联网加载字体；若再分发或修改字形轮廓，请遵循 OFL 1.1 的署名要求。
- 本次交付只新增 `desktop/branding/` 下的资产与本 README，以及 `scripts/build-branding.py`、`scripts/patch-exe-icon.mjs`；未改动共享文件、未提交 git、未改版本号。
