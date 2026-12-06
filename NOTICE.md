# NOTICE — 来源、版权与改动说明

**SurfCore-X 1.0.0** 是 `surfcore` 的**非官方修改分支**（unofficial fork），
与上游作者没有任何隶属、赞助或背书关系。

## 1. 上游与原始版权

- 上游项目：**surfcore** — https://github.com/Mieksido/surfcore
- 本分支从上游 `0.7.23` 分叉；版本线改用 `1.0.0` 起，与上游 `0.7.x` 独立编号，避免被误认为上游新版本
- 原始版权声明（`LICENSE` 原文，本分支**未修改**该文件）：

```
Copyright (c) 2026 Derpyu520 and qq-bridge / QSH contributors
```

- 许可证：**MIT**

## 2. 你的权利（MIT）

MIT 允许任何人免费使用、复制、修改、合并、发布、再许可和/或销售本软件的副本，
条件是：在所有副本或实质性部分中**保留上述版权声明与本许可声明**。
本分支按同一许可证分发；`LICENSE` 已随包提供，请勿删除或篡改其中的版权行。

## 3. 本分支相对上游的主要改动

1. **移除第三方角色插画**：原仓库自带的 `assets/deepseek娘.png` 是网络流传的第三方角色插画
   （画面含 DeepSeek 商标元素），版权与商标均不归属本项目，**不随本分支分发**。
   `GET /api/socialV2/self-image` 改为优先读取 `assets/ai-image.png`，缺失时返回
   404 + 明确提示，不影响其它功能。请自行放入你有权使用的图片。
2. **展示名统一为 SurfCore-X**：界面标题、设置页、日志与文档中的产品名已改为
   `SurfCore-X`。**内部标识符保持不变**（插件 id `surfcore`、目录 `plugins/surfcore`、
   agent preset 目录名、npm 包名 `surfcore`），否则 DSH 无法识别与安装。
3. **去除本机私有信息**：绝对路径、QQ 号、群号、B站 mid、昵称等已替换为示例值，
   或改为环境变量（`MCP_FS_WORKDIR`、`SURFCORE_ROOT`、`DSH_HOME`、`MC_LAWS_FILE` 等）。
4. **不含运行时数据**：`config.json`、`state/`、记忆、人格角色卡（`roles/*.md`）、
   日志与备份均未打包。

## 4. 第三方组件

| 组件 | 许可 | 说明 |
|---|---|---|
| SnowLuma `@snowluma/mcp`、`@snowluma/sdk` | 专有（`SEE LICENSE IN LICENSE`） | 第三方专有运行时。**本仓库不含 `node_modules`**，`npm install` 时由 npm 从公共 registry 拉取；仓库里的 `scripts/patch-snowluma-sdk.mjs` 只对已安装的文件做机械修补（补全相对导入的 `.js` 扩展名），不含其任何源码。使用前请自行确认 SnowLuma 的 EULA |
| 其余 118 个 npm 依赖 | MIT / ISC / BSD-2 / BSD-3 / Python-2.0 | 均为宽松许可，各自 LICENSE 随包保留 |

## 5. 商标

`DeepSeek`、`Bilibili（B站）`、`QQ`、`SnowLuma` 等名称与标识归各自权利人所有。
本分支仅在描述意义上引用这些名称，不表示任何官方授权或合作。

## 6. 无担保

本软件按「现状」提供，不附带任何明示或默示担保（详见 `LICENSE`）。

## 7. 内联的第三方文档

`plugins/surfcore/tools/docs/*.md` 里的 B 站接口文档摘自
[bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect)，
原许可为 **CC BY-NC 4.0**（署名—非商业性使用）。

- 这些文件**不适用**本仓库根目录的 MIT 许可，每个文件头部都带原文与许可说明；
- 本仓库只把指向上游其它文件的相对链接改成纯文本，正文未改；
- **非商业**限制跟随这些文件：若你要把本项目用于商业用途，请先替换或删除该目录。

## 8. 使用边界（重要）

本项目通过 SnowLuma 操作 QQ、通过 B 站网页接口操作 B 站账号。这些平台的服务条款通常
**不允许**未授权的自动化操作，账号可能被限制或封禁。风险由使用者承担；本项目不提供、
也不建议任何绕过平台风控、批量骚扰、刷量或规避审核的用法。

公开发布的目的是交流实现方式，不构成对任何平台规则的豁免，也不代表上游作者或任何
平台方的认可。
