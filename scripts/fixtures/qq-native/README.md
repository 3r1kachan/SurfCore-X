# QQ Native 离线夹具（scripts/fixtures/qq-native）

> Owner：WS10（总）/ 各子目录 owner 见下表。W1-12 初始化说明。
> 这些夹具**只是离线合成输入**：用于契约/门禁测试，不是实机验收证据，也不代表已完成 E2E。

## 目录与所有权（不要跨目录改）

| 目录/文件 | 内容 | Owner | 状态 |
|---|---|---|---|
| `codec/` | W1-06 的合成 wire 向量（`vectors.json`） | W1-06（WS3） | 已有；W1-12 未创建、未修改 |
| `login/` | W1-08 的登录/二维码状态机夹具（若已创建） | W1-08（WS1） | 由对应 owner 维护；W1-12 未创建、未修改 |
| `cleanroom/` | W1-12 脱敏合成旅程夹具（3 个） | WS10 | W1-12 新增 |
| `README.md` | 本说明 | WS10 | W1-12 新增 |

## cleanroom/ 夹具

- `cleanroom/j01-first-boot.json` — J01 新机首次启动：默认后端 native、未登录、不显示假绿点；含 `NOT_STARTED` / `BACKEND_UNAVAILABLE` / `CONFIG_INVALID` 的可见失败投影。
- `cleanroom/j02-qr-login.json` — J02 扫码登录：`qr-ready → scanned → confirmed → logged-in` 的**状态期望**，以及 `QR_EXPIRED` / `QR_CANCELLED` / `LOGIN_FAILED` / `VERIFICATION_REQUIRED` 的 `ok:false + error + hint` 期望。
- `cleanroom/j03-private-chat.json` — J03 私聊收发：合成文本、引用（负数 messageId）、图片/头像占位，以及 `OFFLINE` / `RESULT_UNKNOWN` 期望。

每个夹具带 `synthetic: true`、`provenance`（`sourceType: synthetic-fixture`、`containsRealAccountData: false`、`containsThirdPartyArtifact: false`）和 `pendingImplementation`（W1-05..W1-10）。`expected` 是**待断言的契约投影**，当前没有对应实现断言通过；真实断言由后续 W1-05..W1-10 接入 `scripts/test-qq-native-journey.mjs`，当前骨架只把它们列成 pending 并打印，**不是 E2E 通过**。

## 脱敏约定（硬规则）

1. **只允许假数据**：假 UIN/消息 ID 使用 `9000` 开头的合成号段；昵称以「合成」开头；文本以 `[合成]` 标记；头像/图片/二维码只放 `placeholder: true` 的占位对象与 `SYNTHETIC_*_PLACEHOLDER` 标签，不放二进制、base64 或 data URL。
2. **严禁写入**真实 QQ 号/群号、真实昵称或聊天内容、真实 token/Cookie/密码/设备信息、二维码原图或内容、本机绝对路径与路径凭据、真实抓包或录制文件。
3. **禁止第三方制品**：不得包含 SnowLuma、LLBot 或其它第三方 QQ 实现的源码、proto、常量、生成物或二进制；夹具必须自写或合成，并登记到 `docs/plans/qq-native-cleanroom-ledger.md`。
4. **先登记后引用**：新增夹具先登记台账（来源类别/接触者/时间/文件/审核状态/owner），审核后才能被测试引用；修改夹具后重跑门禁。
5. **敏感样例不落盘**：假 token、假 Cookie、假本机路径等只允许在测试脚本**内存中**构造，用来验证 redaction 规则，不得写进夹具文件。

## 运行（离线，无真实 QQ）

```bash
node scripts/test-qq-native-cleanroom.mjs
node scripts/test-qq-native-journey.mjs
node scripts/test-qq-native-codec.mjs
```

- **cleanroom gate**：解析台账机读 JSON，校验字段/状态/文件存在/夹具登记，扫描敏感串，并用内存中的合成敏感样例验证 redaction 规则的正反例；同时检查夹具不含第三方制品迹象。
- **journey skeleton**：只验证夹具脱敏/形状与骨架可运行，并列出 J01–J12 的 pending 后续项；exit 0 只表示骨架自检通过，**不代表旅程或实机 E2E 通过**。
- 实机验收须另行取得用户明确同意，并使用独立测试号/测试群；本目录不提供任何真实账号、真实流量或协议制品。
