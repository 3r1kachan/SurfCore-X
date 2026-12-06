# assets/

放**你自己的**图片素材，随仓库提交的只允许说明文件（`.gitignore` 里 `assets/*` 已忽略，只有本文件例外）。

设置页「B站 → 刷新形象图」或 `GET /dsh-surfcore/api/socialV2/self-image` 会读 `assets/ai-image.png`：

- 放一张你有权使用的图，命名为 `ai-image.png`；
- 没放时接口返回 404 + `请放一张你有权使用的图到 assets/ai-image.png`，不影响其他功能。

> 上游项目曾内置一张第三方插画（DeepSeek 娘），本分支已移除，避免版权争议。
