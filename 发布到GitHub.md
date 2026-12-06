# 发布到 GitHub（复制即用）

本目录已经是干净的仓库工作树：无 `node_modules`、无 `config.json`、无 `state/`、无第三方插画。

## 0. 先装 Git（本机当前没有）

```powershell
winget install --id Git.Git -e --source winget
```

装完重开一个终端，`git --version` 有输出即可。

## 1. 初始化并提交

```powershell
cd "本目录"
git init -b main
git add -A
git -c user.name="<你的名字>" -c user.email="<你的邮箱>" commit -m "SurfCore-X 0.7.23: surfcore 的非官方修改分支"
git tag -a v0.7.23-x.1 -m "SurfCore-X 0.7.23 (unofficial fork)"
```

## 2. 建仓并推送

用 GitHub CLI（推荐）：

```powershell
gh auth login
gh repo create surfcore-x --public --source=. --remote=origin --push
git push origin v0.7.23-x.1
```

或用网页建空仓库后：

```powershell
git remote add origin https://github.com/<你的账号>/surfcore-x.git
git push -u origin main
git push origin v0.7.23-x.1
```

## 3. 仓库设置建议

- 勾选 Issues；Wiki 不需要。
- **不要**勾 "Sponsor"、不要开 Pages（本项目没有静态站）。

## 4. Release 说明模板（v0.7.23-x.1）

```markdown
## SurfCore-X 0.7.23（非官方修改分支）

基于 surfcore 0.7.23 修改，与上游作者无隶属关系。原始版权：
Copyright (c) 2026 Derpyu520 and qq-bridge / QSH contributors（MIT，见 LICENSE）。

### 安装
见 INSTALL.md。需要 Node.js ≥ 22.13、DeepSeek Harness ≥ 0.2.1-rc.2（Windows）。

### 相对上游的改动
- 展示名统一为 SurfCore-X（内部标识符 `surfcore` 保持不变，否则 DSH 无法识别）
- 移除上游自带的第三方角色插画（版权与商标均不属本项目）
- 去掉本机私有路径 / QQ 号 / 群号 / B站 mid，改为环境变量或示例值

### 不含
`config.json`、`state/`、记忆、人格角色卡、`node_modules`、SnowLuma 运行时。

### 已知问题
- `scripts/test-allowlist.mjs` 在 0.7.23 基线上就是红的（与本次发布无关）。
```

## 5. 发布前最后一眼

```powershell
git status --porcelain        # 应只剩预期文件
git ls-files | Select-String -Pattern "node_modules|config\.json|state/"   # 应为空
```

## 3. 不想装 Git：GitHub Desktop / 网页

本树有 **563 个文件**，网页「Upload files」单批上限 100 个，直接拖会要传好几轮。两条省事的路：

**A. GitHub Desktop（推荐，纯图形）**
1. 装 [GitHub Desktop](https://desktop.github.com/)，登录；
2. `File → Add local repository` 选本目录 → 提示 *not a Git repository* 时点 `create a repository`；
3. 上方 `Publish repository` → 取消 `Keep this code private` → Publish。

**B. 网页（少量改动时用）**
1. GitHub → `New repository` → 名字 `surfcore-x`、Public、**不要**勾 README/.gitignore/License（本树已自带）；
2. 进仓库 → `Add file → Upload files` → 拖入**文件夹**（Chrome/Edge 支持保留层级）；
3. 超过 100 个文件时分目录上传：先 `src/`，再 `plugins/`、`docs/`、`scripts/`，最后根文件。

## 4. 打 tag 与 Release（网页）

`Releases → Draft a new release` → Tag `v0.7.23-x.1` → Target `main` → 标题 `SurfCore-X 0.7.23 (unofficial fork)` → 正文可直接贴 `docs/RELEASE.md` 里的模板。

## 5. 发布前 30 秒自检

```powershell
git status --porcelain                                   # 应只剩你本地想保留的改动
git ls-files | Select-String "node_modules|config\.json|state/"   # 必须无输出
```
另外确认根目录有：`LICENSE` `NOTICE.md` `INSTALL.md` `SECURITY.md` `.gitignore`。
