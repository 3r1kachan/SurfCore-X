# 安装（从 GitHub clone）

> 本仓库只含源码与文档，**不含** `node_modules`、`config.json`、`state/`、记忆、人格角色卡。
> 需要 Node.js ≥ 22.13 与 DeepSeek Harness ≥ 0.2.1-rc.2（Windows）。

```powershell
git clone https://github.com/<你的账号>/surfcore-x.git
cd surfcore-x
npm install                 # 会执行 postinstall 给 @snowluma/sdk 打补丁
copy config.example.json config.json
node scripts/setup-dsh.mjs  # 把插件挂进 DSH profile
```

然后重启 DSH → 设置 → SurfCore-X → 诊断 → 一键安装。

改完 `config.json` 里的 `ownerQQ` / `allow` / `snowluma` 再启动；人格写在 `roles/角色卡.md`（空模板已给）。

