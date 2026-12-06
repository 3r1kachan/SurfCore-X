# 安全说明

本项目会把一个 QQ 账号接到本机模型上，请按最小权限使用：

- **不要把 `config.json` 提交进仓库**（已被 `.gitignore` 排除）。里面的 `snowluma.accessToken`、`consoleToken`、搜索 API key 等同密码。
- **`state/` 目录含运行时会话、记忆与身份文件**，不要提交、不要外发。
- 文件类工具（`mcp__fs__`）默认只在工作区内可写，工作区由环境变量 `MCP_FS_WORKDIR` 或用户目录下的工作区文件夹决定。
- 若发现安全问题，请开 issue（不要贴 token / QQ 号 / 日志原文），或按仓库主页的联系方式私信。
