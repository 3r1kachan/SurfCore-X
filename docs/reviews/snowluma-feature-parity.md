# SnowLuma 功能面对等梳理（2.2.1）—— SurfCore-X 自研 QQ 协议/桥接后端输入

| 项 | 内容 |
| --- | --- |
| 日期 | 2026-12-20 |
| 对象 | SnowLuma 2.2.1（win32-x64 发行包，安装于 `D:\SnowLuma`） |
| 方式 | 只读静态分析：`index.mjs` 单包、WebUI 客户端产物、配置结构与默认值。未启动 SnowLuma / QQ，未发送消息，未读取账号内容 |
| 姊妹文档 | [`snowluma-license-and-source.md`](snowluma-license-and-source.md)（许可与来源边界，另文） |
| 面向 | 架构师（分层 / 优先级）、实现者（动作 / 事件 / 段 / 配置字段）、产品（WebUI 功能面） |

> **脱敏与引用约定**：本稿只引用配置的字段名、类型与默认值，不抄录账号 UIN、密码哈希、token、cookie 等任何值。全文所有 `L<数字>` 均指本机 `D:\SnowLuma\index.mjs` 的行号；该版本保留了 `//#region <模块路径>` 注释（共 459 处），行号可复查，换版本后请用给出的符号名 / 关键字重新定位。由模块名或导出名推断、未运行验证的结论会标注「（推断）」。

---

## 0. 证据来源

| 证据 | 位置 | 用于 |
| --- | --- | --- |
| 运行时单包 | `D:\SnowLuma\index.mjs`（12,219,937 B，364,178 行；未压缩、保留 `//#region ../onebot/src/actions/extended.ts` 等 region 注释） | 全部动作 / 事件 / 内部模块 / WebUI 路由的唯一权威来源 |
| 发布元数据 | `D:\SnowLuma\package.json`（`version: 2.2.1`，`name: @snowluma/runtime`，`main: index.mjs`，`engines.node: ^24.22.1 \|\| >=26.12.1`）；`release.json`（target `win32-x64`，条目 `client, index.mjs, native, launcher.bat, package.json, release.json, EULA.md, PRIVACY.md, check-node-version.cjs`） | 版本与发行组成 |
| 原生组件 | `D:\SnowLuma\native\`：`snowluma-win32-x64.dll` 414,208 B、`snowluma-win32-x64.node` 344,064 B、`websocket-win32-x64.node` 163,328 B，另有 `ffmpeg/`、`sqlite/` 子目录 | 「依赖原生 NTQQ」的证据 |
| WebUI 客户端 | `D:\SnowLuma\client\index.html`、`client\assets\*.js`：`router-*.js`、`overview-page-*.js`、`config-page-*.js`、`settings-page-*.js`、`logs-page-*.js`、`debug-page-*.js`、`processes-page-*.js`、`index-*.js`、`api-*.js` | 页面功能（从路由表与中文 UI 字符串反推） |
| 配置结构 | `D:\SnowLuma\config\`：`runtime.json`、`ui.json`、`onebot_<uin>.json`、`snowluma.json`、`notifications.json`、`consent.json`、`webui.json`（只取字段 / 类型 / 默认值） | 配置面与默认值 |
| 文档 | `D:\SnowLuma\EULA.md`、`PRIVACY.md`（许可 / 隐私，未用于功能结论）；姊妹报告已另核来源 | 边界 |
| SurfCore 侧 | `_dev/surfcore/src/qq-runtime/external-onebot.js`、`src/snowluma-conn.js`、`plugins/SurfCore-X/lib/snowluma-api.js`、`desktop/renderer/qq-bridge.jsx`、`src/mcp-snowluma-safe.js`、`src/mcp-social.js`、`docs/cases/2026-12-19-qqbridge-snowluma.md` | 「用户实际使用路径」对照（第 8 节） |

**确定性分级**：本报告中的「动作名 / 参数 / 返回值字段 / 配置字段 / 错误文案 / 行号」均直接取自单包定义与校验器；对底层机制的描述（注入方式、收包路径）来自模块名、region 路径与常量名，属静态可证但未运行验证。

---

## 1. 一页结论

1. **形态**：SnowLuma 自身不实现 QQ 登录。它把 `snowluma-win32-x64.dll` 注入用户**已登录**的 QQ NT 进程（`bridge/src/injector.ts` L2674），经命名管道与 QQ 通信（`qq-hook-client` L1763、`hook-packet-client` L2613、`pipe-watcher` L4362），在 QQ 的收包 / 发包路径上做协议解析与 OIDB / Highway 上报（`packet-pipeline` L342600、`oidb-service` L18308、`highway-client` L29490）。
2. **功能规模**：OneBot 兼容层共 **219 个可注册动作**（214 个常规 + 5 个流式；另有 `.handle_quick_operation` 隐藏动作与多组别名），分 12 大类（`ACTION_GROUPS` L20795、`ACTION_REGISTRY` L20848）；事件覆盖消息 / 通知 / 请求 / 元事件，并额外有 `bot_status` 通知；消息段 manifest 有 20 余种元素（`ELEMENT_MANIFEST` L6232）。
3. **超出 OneBot 的部分**：好友动态（QZone 本人 12 + 公共流 14）、群相册 9、闪传 11、AI 语音 3、系统表情 4、凭证（cookies / bkn / clientkey / rkey）、raw packet、群管理 24、群文件 12、群标签 / 精华 / 待办 / 签到、自定义表情管理、收藏、资料卡 / 名片 / 头像等。
4. **配置三层**：`runtime.json`（服务级）+ per-uin `onebot_<uin>.json`（snapshot / overlay 两种模式，可热重载到运行中的实例）+ `ui.json`（WebUI 外观与布局）。全局还有 `snowluma.json`（rkey fallback、音乐签名 URL、视频上传并发）、`notifications.json`（通知频道）、`webui.json`（管理口令哈希，不抄录）。
5. **WebUI 是一套完整控制台**：总览（可拖拽 widget）、进程（加载 / 卸载）、账号与协议端点配置、日志（级别 / 高亮 / 导出 / 实时流）、调试台（接口测试 + 消息构建器 + 实时事件流 + API 参考）、设置（外观、账号安全含 TOTP、存储管理、通知、全局、服务含 TLS、更新、备份 / 恢复、开发者、关于）；支持首次引导（EULA / 隐私同意 → 设管理员口令）与远程访问安全策略。
6. **对自研后端的含义**：真正的难点 / 护城河集中在 **NTQQ 注入 + 收发包还原 + OIDB / Highway 媒体 + 消息 / 媒体存储 + 登录身份发现（SQLCipher 读本地库）**；OneBot 适配、事件转换、消息段、配置、日志、通知、更新、备份、WebUI 属于常规上层工程。建议先做 P0 基线（登录 → 收发 → 事件 → 基本查询与历史 → 最小控制台），再按 P1 补齐日常运营，P2 长尾可后置。

---

## 2. 架构

### 2.1 组件与进程

```
┌───────────────────────────── QQ.exe（NTQQ，用户已登录）─────────────────────────────┐
│  snowluma-win32-x64.dll —— 收包钩子 + 发包入口（injector L2674 / hook-session L3684）  │
└───────────────┬───────────────────────────────────────────────▲───────────────────────┘
     recv 命名管道│hook-packet-client L2613                    │ctrl 命名管道
                ▼                                               │qq-hook-client L1763
        packet-pipeline L342600 ──► msg-push decoders ──► BridgeEventBus L342274
                │                     L141330–152062
                ▼
        OneBotInstance.processEvent L38432 ──► event-converter L22811 ──► event-filter L337187
                                                                             │
   OneBot 动作（ACTION_REGISTRY）──► ctx.bridge.apis ──► oidb-service L18308 / Highway L29490
                                                                             ▼
   NetworkManager L339283 ──► HTTP server L338805 / WS server L339819 / HTTP client L337344 / WS client L339620
   OneBotManager L340785（每个登录账号一个实例）    BridgeManager L343117（每个登录账号一个 Bridge）
   WebUI（Hono，L362304）── 路由 ──► 同一批服务（配置 / 进程 / 日志 / 调试 / 更新 / 备份 / 通知）
   qq-account：login.db / nt_msg.db（SQLCipher）──► uin / uid 身份（L2744–3604、identity-service L341200）
```

- **进程模型**：单个 Node 进程加载 `index.mjs`（vendor 进包的依赖：Hono 4.13.13、@hono/node-server 1.19.17、otpauth 9.5.1、@zxcvbn-ts、semver、fflate、tar 7.5.22、htmlparser2）。原生模块包括注入器 / 钩子桥（`snowluma-win32-x64.node` + `.dll`）、WebSocket 扩展（`websocket-win32-x64.node`）、ffmpeg（`protocol/src/highway/ffmpeg-addon.ts` L22883）、SQLite（`sqlite/src/native.ts` L2816）。
- **与 QQ 的耦合面**：`bridge/src/hook-session.ts` L3684（每个 QQ 进程一个会话；含登录识别、收包健康、状态事件）；`hook-manager.ts` L4535（枚举 / 加载 / 卸载 / 状态机）；`runtime-integrity.ts` L4926（运行时完整性）；`process-enumerator.ts` L4490。
- **收包健康**：`QQ_RECV_HEARTBEAT_CMD = "trpc.qq_new_tech.status_svc.StatusService.SsoHeartBeat"`；`RECEIVE_STALE_AFTER_MS = 90000`、`RECEIVE_STALE_CONFIRM_MS = 15000`（L3684 起）。`get_status` 的 `good` 依赖 `bridge.receiveHealthy`。
- **`Bridge` 与 `OneBotInstance` 分离**：`Bridge`（每 uin）持有协议 API（`bridge.apis`）；`OneBotInstance`（L340094）持有网络端点、事件管线、消息存储、rkey 缓存、流式任务。`OneBotManager`（L340785）监听 Bridge 事件并启停实例。

### 2.2 账号接入：寄生已登录 QQ NT，不做登录

- **不提供扫码 / 密码登录**：所有「登录」来自检测 QQ 进程与读取其登录态（`bridge/src/qq-account/*`：`database-holders` L2744、`paths` L3048、`sqlcipher` L3128、`login-db` L3436、`detect` L3566、`watch` L3604）。QQ 数据目录里的 `login.db`、`nt_msg.db` 等经 SQLCipher 读取，得出 uin / uid 映射（`self-uid` L80900、`identity-service` L341200）。
- **登录重试与提示**：`LOGIN_RECONCILE_INTERVAL_MS = 3000`、`LOGIN_IDENTITY_OBSERVE_INTERVAL_MS = 30000`、`LOGIN_HINT_MAX_ATTEMPTS = 3`、延迟 `[3000, 9000]`（L3684 起）。
- **多账号**：一个 QQ 进程对应一个账号；每个已登录账号一个 `Bridge` + 一个 `OneBotInstance`，各有独立的 `onebot_<uin>.json`。多账号互不影响，每个账号可独立配置端点与 token。
- **登录后即接入**：配置页提示「加载后，已登录账号将自动接入 OneBot」；进程加载状态与账号在线状态分开展示。

### 2.3 进程加载 / 卸载状态机（WebUI 进程页可见状态）

`可加载 → 加载中 → 等待连接 → 等待登录 → 已在线`，另有 `错误 / 已断开 / 卸载中`。对应 `hook-manager.ts` L4535、`hook-status.ts` L3668、`hook-session.ts` L3684。加载需用户确认；卸载后已登录账号的 OneBot 实例随之消失（实例由登录态驱动）。

### 2.4 数据流（动作 → 出站）

`Action 定义（defineAction L7236 / defineStreamAction L7297 / groupAction L7327 / groupUserAction L7338）→ compile 注册表（L20707 / L20848）→ api-handler L20924（HTTP/WS 共用）→ action-kit L6825 的 ctx → ctx.bridge.apis.*`

- OIDB 服务位于 `protocol/src/oidb-services/<域>/<动作>.ts`（L18xxx–33xxxx 一大段 region）：好友 / 群信息 / 群管理 / 群文件 / 互动（赞、戳、精华）/ 表情回应 / 自定义表情 / 资料 / 收藏 / 群相册 / 群精华 / 群签到 / 群公告 / 群待办 / 闪传 / AI 语音 / OCR / 翻译 / 密钥等。
- 媒体（图 / 视频 / 语音）走 Highway：`protocol/src/highway/highway-client.ts` L29490、`pipeline.ts` L34167、`image-upload.ts` L108113、`video-upload.ts` L36917、`ptt-upload.ts` L109033、`ptt-waveform.ts` L108844、`sha1-stream.ts` L36724、`hash-file.ts` L36821。
- 错误 / retcode：`RETCODE` L6738（`ACTION_FAILED:100, INTERNAL_ERROR:1200, BAD_REQUEST:1400, UNKNOWN_ACTION:1404`）；`failedResponse(retcode, wording)`，成功 `{status:"ok", retcode:0, data}`，失败 `{status:"failed", retcode, data:null, wording}`（`action-kit.ts` L6825、`types.ts` L6733）。

### 2.5 数据流（入站 → 事件）

`QQ 收包 → hook recv pipe → hook-packet-client → dataline codec L147697 / decode-push L149807 → msg-push：enums L141186、registry L152090、各 decoder（event-0x210 L141330、event-0x2dc L144833、friend-message L149848、group-message L152030、temp-message L152062、group-admin L149900、group-join-request L150389、group-member-change L151450）→ 解码上下文 L134028 → BridgeEventBus L342274 → OneBotInstance event-pipeline L38432 → event-converter（to-message L22523 / to-notice L22596 / to-request L22788 / CONVERTERS L22811）→ event-filter L337187 → 适配器`

- 去重：`sysmsg-dedup` L152145；空消息过滤：`blank-filter` L133952；自身消息回显：`self-sent-event` L37228（`message_sent`）。

### 2.6 存储

| 数据 | 位置 / 证据 | 说明 |
| --- | --- | --- |
| 消息库 | `onebot/src/message-store.ts` L40073、`message-id.ts` L10867、`history-persistence.ts` L37183；迁移 `message-store-migration*` L340589–L340755 | 每账号一份（`data/` 下 per-uin 目录）。`message_id` 可为负；`message_seq` 为会话内序号；`get_msg` 返回带 `real_id` |
| 媒体缓存 / 索引 | `media-store.ts` L22111、`message-media.ts` L22342、`media-indexer.ts` L39700、`media-url-resolver.ts` L39092、`media-store-migration` L340589 | 含下载缓存、URL 刷新、rkey 附着 |
| rkey 缓存 | `instance-rkey.ts` L39508 | 见 6.6 |
| 表情回应 | `reaction-store.ts` L339994 | `set_msg_emoji_like` 等 |
| 临时会话 | `temp-session-store.ts` L39466 | 临时会话消息 |
| 流式任务 | `stream-storage.ts` L16892、`streaming.ts` L6760 | 分片上传 / 下载 |
| 系统表情目录 | `data/sys-face-catalog.json`（约 174 KB）；`sys-face-catalog.ts` L363936、`sys-face-store.ts` L107843、`sys-face-storage.ts` L363895 | `fetch_sys_faces` / `search_sys_faces` 等 |
| 配置 | `config/`（见第 3 节） | |
| 日志 | `logs/snowluma-YYYY-MM-DD.log`（按天）；`log-file-transport.ts` L412、`log-summary.ts` L1176 | 见 2.8 |
| 备份 | `webui/backup.ts` L349516、`restore.ts` L349976 | 只含配置 / UI / 证书等，**不含消息库** |

### 2.7 日志

`common/src/logger.ts` L1426、`log-file-transport.ts` L412、`log-summary.ts` L1176、`log-sanitize.ts` L94（脱敏）、`webui/log-export.ts` L361398、`webui/storage-management.ts` L361434。
- 级别：`trace / debug / info / success / warn / error`；WebUI 可切换服务端日志级别（切 TRACE 有确认提示）。
- 轮转：`logMaxTotalMb`（默认 1024）、`logRetainDays`（默认 7）、`logPerUin`（默认 false），可用环境变量覆写。
- 传输：SSE 实时流（`state-stream.ts` L350684、`sse-response.ts` L350489）、单次导出当前视图、全量 TRACE 导出、日志摘要、请求关联 id（`request-context.ts` L1391）。

### 2.8 通知 / 更新 / 备份（服务级）

- **通知**（`src/notifications/*` L343750–344616）：仅在账号 **online / offline 状态转换** 时触发；`DebounceMachine`（去抖默认 30s，最大 3600s，0=立即；离线挂起期间恢复在线则取消）。渠道类型：webhook（默认；POST JSON，支持 headers ≤16 与 bodyTemplate）与 email（SMTP host/port/secure/user/pass/from/to/subject/body，HTML 正文以 `<` 开头时按 HTML）。模板变量 `{event, nickname, uin, status, pid, error, time}`。每账号的 `notifications.channelIds` 选择频道。配置 `config/notifications.json`。
- **更新**（`src/update/*` L356919–361246）：`RELEASE_ROOT = https://github.com/SnowLuma/SnowLuma/releases`；默认源 `auto`，候选镜像含 ghfast.top、ghproxy.net、gh-proxy.com、github.chenc.dev、fastgit.cc、gh.noki.icu、cors.isteed.cc、gh-proxy.org、githubproxy.gohj99.site、github.xxlab.tech 等；校验资产 `size` 与 `sha256`；下载 → 解压到 staging → 校验 → 备份 / 原子替换 → 重启。`updateSource` 可设为 auto / direct / 自定义镜像列表（≤16）。
- **备份 / 恢复**（`webui/backup.ts` L349516、`restore.ts` L349976）：导出 UI 配置 + 系统设置 + 证书；可选「敏感数据」（加 WebUI 登录态、TLS 私钥、通知频道地址与令牌、OneBot 配置）；**不含消息数据库**。恢复先校验，失败回滚，需重启。
- **存储管理**（`webui/storage-management.ts` L361434、`storage-settings.ts` L361654、`storage-routes.ts` L361831）：统计日志 / 账号库 / 传输临时文件；清理需分类确认（消息历史 / 媒体索引 / 表情回应），清理账号库要求该账号离线并输入确认短语。

### 2.9 WebUI 服务端与安全

- **框架**：Hono + @hono/node-server。监听 `webuiHost`（默认 `127.0.0.1`）: `webuiPort`（默认 5099）；`webuiTls`（证书 + 私钥 PEM，可启用 HTTPS）；`trustProxy`（反代信任）；`listener-exposure.ts` L348808 判定暴露面；`request-security.ts` L362246、`client-ip.ts` L350876。
- **认证**：`webui/auth` L348265、`webui-login.ts` L348557、`totp.ts` L348023。管理员口令用 scrypt + salt 存储（`webui.json` 仅见 `passwordHash / passwordSalt / mustChangePassword / generatedAt / updatedAt`）；TOTP（otpauth，可 + 恢复码，一次性使用）；首次引导 `consent.ts` L348586（EULA / 隐私同意）→ 设置强口令（zxcvbn 强度）。改口令 / 改 2FA 使其它会话失效；`mustChangePassword` 强制改密。
- **会话**：登录换取会话（cookies / session token）；上游 401 由调用方（SurfCore 代理）处理为 `SNOWLUMA_AUTH_REQUIRED`。
- **静态前端**：`webui/static-frontend.ts` L345401 服务 `client/`。
- **Token 策略**：`onebot-token-policy.ts` L356487（OneBot token 校验 / 生成），`port.ts` L356534。
- **SSE / 调试流**：`state-stream.ts` L350684、`debug-stream.ts` L350285、`sse-response.ts` L350489、`connection-diff-loop.ts` L350761。
- **系统设置**：`system-settings.ts` L348829、`ui-config.ts` L348895（读写 `ui.json`）、`tls.ts` L348743。

---

## 3. 配置面

### 3.1 文件布局

| 文件 | 作用 | 备注 |
| --- | --- | --- |
| `config/runtime.json` | 服务级设置 | 字段见 3.2；部分可被环境变量覆写 |
| `config/ui.json` | WebUI 外观、布局、页面偏好 | 字段见 3.5；客户端读写，可导出 / 导入 / 重置 |
| `config/webui.json` | 管理员口令哈希、salt、强制改密标记 | 敏感，不抄录 |
| `config/onebot_<uin>.json` | 每账号 OneBot 网络与选项 | `mode: "snapshot"` 时完全以本文件为准；否则与全局叠层 |
| `config/onebot.json` | 全局默认 OneBot 配置（旧式 / 共享） | 由 `DEFAULT_CONFIG_PATH`（L4990）定义；`snapshot` 模式下不参与 |
| `config/snowluma.json` | 全局：`rkey.fallbackServers[]`、`musicSignUrl`、`videoUploadConcurrency` | L5761–5912；按 section 合并保存 |
| `config/notifications.json` | 通知去抖与频道 | `debounceSeconds`（默认 30，0–3600）、`channels[]` |
| `config/consent.json` | 首次引导同意记录 | 仅存在性 / 状态，不抄录内容 |
| `data/` | 每账号消息库、媒体、rkey 缓存、`sys-face-catalog.json` | 运行期生成 |
| `logs/` | 按天日志 | `snowluma-YYYY-MM-DD.log` |

### 3.2 `runtime.json` 字段（默认值）

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `webuiPort` | `5099` | WebUI 监听端口 |
| `webuiHost` | `"127.0.0.1"` | 监听地址；可改 0.0.0.0（设置页给远程警告） |
| `webuiTls.enabled` | `false` | TLS 总开关（证书在设置页安装） |
| `hookAutoLoad` | `false` | 是否自动加载检测到的 QQ 进程 |
| `trustProxy` | `""` | 反代信任配置 |
| `logMaxTotalMb` | `1024` | 日志总量上限 |
| `logRetainDays` | `7` | 日志保留天数 |
| `logPerUin` | `false` | 是否按账号拆分日志 |
| `updateSource` | 缺省（auto） | auto / direct / 镜像列表 |

环境变量覆写（部分）：`SNOWLUMA_LOG_MAX_TOTAL_MB`、`SNOWLUMA_LOG_RETAIN_DAYS`、`SNOWLUMA_LOG_PER_UIN`、`SNOWLUMA_WEBUI_TLS`、`SNOWLUMA_HOOK_AUTOLOAD` 等（L224–340）。被环境变量锁定的项在 WebUI 中只读并有说明；保存走「校验 → 应用 → 失败回滚」（`storage-settings.ts` L361654）。

### 3.3 `onebot_<uin>.json` 结构

```jsonc
{
  "mode": "snapshot",                 // 也支持非 snapshot 的叠层模式（与全局 onebot.json 合并）
  "networks": {
    "httpServers": [{                  // 正向 HTTP API（可同端口复用 WebSocket）
      "name": "http-default", "host": "127.0.0.1", "port": 3000, "path": "/",
      "enableWebSocket": false, "accessToken": "<敏感，不抄录>",
      "messageFormat": "array",        // "array" | "string"
      "reportSelfMessage": false
    }],
    "httpClients": [],                 // HTTP 事件推送（POST 到外部 URL；含 url / timeoutMs 等）
    "wsServers": [{                    // 正向 WebSocket 服务
      "name": "ws-default", "host": "127.0.0.1", "port": 3001, "path": "/",
      "accessToken": "<敏感>", "messageFormat": "array",
      "reportSelfMessage": false, "role": "Universal"   // Universal | Api | Event
    }],
    "wsClients": []                    // 反向 WS 客户端（含 url / reconnectIntervalMs / role 等）
  },
  "statusCommand": { "enabled": true, "swallow": false, "cooldownSeconds": 5, "trigger": "#sl" },
  "historySync": { "enabled": false },
  "notifications": { "channelIds": [] }
}
```

- 校验（L4990–5075）：`role` 仅 `Api|Event|Universal`（不区分大小写）；`messageFormat` 仅 `array|string`；`httpServers[].enableWebSocket` 为布尔；`wsClients[].reconnectIntervalMs`、`httpClients[].timeoutMs` 数值；校验器兼容旧字段 `httpPostEndpoints`。
- 默认值：`makeDefaultOneBotConfig()`：http-default 3000、ws-default 3001、`messageFormat:"array"`、`reportSelfMessage:false`、`role:"Universal"`、`historySync.enabled:false`。端口可被环境变量 `SNOWLUMA_ONEBOT_HTTP_PORT` / `SNOWLUMA_ONEBOT_WS_PORT` 只覆写 default 端点（`applyOneBotListenPortOverrides`）；正常使用请在文件里改。
- `cleanupInvalidPerUinConfigs()`：清理指向不存在的（非真实）uin 的 `onebot_<uin>.json`（`isRealUin`）。
- `accessToken` 默认 `randomBytes(32)` base64url；设置页提示：留空 = 关闭鉴权（仅限本机）、≥16 字符为强 token、对外暴露必须设 token；HTTP 与 WS 各自的 token 独立（各 server 各自 `accessToken`）。
- 保存语义：WebUI 显示「已保存并应用 / 下次连接时应用 / 热重载失败」三种结果。

### 3.4 全局 `snowluma.json`

`{ "rkey": { "fallbackServers": [] }, "musicSignUrl": "", "videoUploadConcurrency": 1 }`（L5761–5912）。`fallbackServers` 为空时 rkey 只用本机获取；`musicSignUrl` 为空时音乐卡片走本地兜底；`videoUploadConcurrency` 控制视频上传并发。

### 3.5 `ui.json`（WebUI 外观与布局）

`appearance`（主题 / 主色 / 背景 / 字体 / 圆角 / 缩放 / 密度 / 动效 / 高对比）、`sidebarPinned`、`timeFormat`、`pollInterval`（默认 3000ms）、`customCss`、`layout`：`overviewBlocks`（默认 `["stats","connections","alerts","host","sessions"]`）、`overviewMobile`、`navItems`（默认 `["/","/processes","/config","/logs","/settings"]`）、`topbarItems`（`["status","theme","kiosk"]`）、`pages`：`defaultRoute:"/"`、`logs`（`visibleLevels:[trace,debug,info,success,warn,error]`、`maxLines:1000`、`autoScroll`、`wrap`、`highlightRules`、`preset`）、`processesSort:"pid"`、`configTab`。可在设置页导出 / 导入 / 重置（外观与布局）。

---

## 4. OneBot v11 动作全集（219 个）

### 4.1 注册表与分发

- `defineAction` L7236、`defineStreamAction` L7297、`groupAction` L7327、`groupUserAction` L7338；`ACTION_GROUPS` L20795；`ACTION_REGISTRY` L20848；`api-handler.ts` L20924；`action-kit.ts` L6825；`action-result-schemas.ts` L7506。
- 动作定义含：`name`（可数组别名）、`summary`、`params`（校验器 + 说明）、`returns` / `returnsSchema`、`examples`、`readOnly`、`run(p, ctx)`；流式动作有 `sink`。`readOnly` 用于 WebUI 调试台「只读 / 有副作用」标识与二次确认。
- 隐藏动作：`.handle_quick_operation`（别名 `.handle_quick_operation_async`，L20856）；另有 `.get_word_slices`、`.ocr_image`、`.send_packet` 等以点开头的别名。
- 按模块统计（合计 219）：

| 模块（region） | 分类 | 数量 | 行范围 |
| --- | --- | --- | --- |
| `onebot/src/actions/info.ts` | 信息 | 5 | L7350–7483 |
| `message.ts` | 消息 | 6 | L7697–7864 |
| `friend.ts` | 好友 | 3 | L7886–8073 |
| `group-info.ts` | 群信息 | 7 | L8595–9248 |
| `group-admin.ts` | 群管理 | 24 | L9341–9994 |
| `group-file.ts` | 群文件 | 12 | L10017–10569 |
| `request.ts` | 请求 | 2 | L10601–10625 |
| `extended.ts` | 扩展 | 115 | L10885–15256 |
| `group-album.ts` | 群相册 | 9 | L15333–15845 |
| `qzone.ts` | 空间（本人） | 12 | L15872–16487 |
| `qzone-public.ts` | 空间（公共） | 14 | L16513–16870 |
| `stream-file.ts` | 流式上传 | 2 | L17123–17415 |
| `stream-download.ts` | 流式下载 | 4 | L17806–18210 |
| `system-face.ts` | 系统表情 | 4 | L20528–20666 |

（全量「名字(行号)」见 Appendix A。）

### 4.2 标准 / 常用兼容动作（含参数要点）

**信息与状态（info.ts）**

| 动作 | 返回 / 说明 |
| --- | --- |
| `get_login_info` | `{user_id, nickname}`（L7352） |
| `get_status` | `{online, good, time}`；`good = online && receiveHealthy`；`time` 为运行秒数（L7383） |
| `get_version_info` | `{app_name:"SnowLuma", app_version:"<APP_VERSION>-node", protocol_version:"v11"}`（L7423） |
| `can_send_image` / `can_send_record` | `{yes:true}`（L7462 / 7483） |

**消息（message.ts）**

| 动作 | 参数 / 行为 |
| --- | --- |
| `send_custom_face` | `{emoji_id(完整 ID 或 32 位 hex MD5), group_id?, user_id?, reply_to?}`；发送 reply + image(`sub_type=1`, `summary="[动画表情]"`)（L7713） |
| `send_msg` | `{message, message_type?, group_id?, user_id?, auto_escape=false}`；`group_id` 为空串视为缺省；`message_type=private` + `user_id` + 非零 `group_id` 走临时会话（L7752） |
| `send_private_msg` | `{user_id, message, group_id?(>0 时临时会话), auto_escape=false}`（L7783） |
| `send_group_msg` | `{message, auto_escape=false}` + 预置 `group_id`（L7807） |
| `get_msg` | `{message_id}` → 该消息事件去掉 `post_type/self_id`，加 `real_id`，并刷新媒体 URL（L7831） |
| `delete_msg` | `{message_id}`（L7864） |

**好友（friend.ts）**：`get_friend_list`（只读）、`get_stranger_info`（只读）、`delete_friend`（L7888 / 7928 / 8073）。

**群信息（group-info.ts）**：`get_group_share_link`（只读）、`get_group_list`、`get_group_info`、`get_group_member_list`、`get_group_member_info`、`get_group_honor_info`、`get_group_system_msg`（全部只读，L8651–9248）。

**群管理（24 个，全部为写动作）**

`set_group_kick`、`set_group_kick_members`、`set_group_ban`、`set_group_whole_ban`、`set_group_add_option`、`set_group_search`、`set_group_member_invite_policy`、`set_group_new_member_history_visibility`、`set_group_member_permissions`、`get_group_admin_settings`(只读)、`get_group_tags`(只读)、`add_group_tag`、`delete_group_tag`、`set_group_admin`、`get_group_admin_permissions`(只读)、`set_group_admin_permissions`、`set_group_admin_receive_verify`、`set_group_card`、`set_group_name`、`set_group_leave`、`set_group_special_title`、`set_group_anonymous`（占位，返回 ok 不做任何事）、`set_group_anonymous_ban`（占位，返回 ok）、`set_group_portrait`（L9343–9994）。

**群文件（12 个）**：`upload_group_file`、`upload_private_file`、`get_group_file_url`(只读)、`get_group_root_files`(只读)、`get_group_files_by_folder`(只读)、`delete_group_file`、`move_group_file`、`rename_group_file`、`create_group_file_folder`、`delete_group_file_folder`、`rename_group_file_folder`、`get_private_file_url`(只读)（L10023–10569）。

**请求（2 个）**：`set_friend_add_request`、`set_group_add_request`（flag 来自 request 事件；`flag` 自带会话 / 类型 / 过滤标记，群请求 flag 格式 `slreq:1:<sequence>:<groupId>:<eventType>:<filtered 0|1>`，L10855 附近）。

### 4.3 扩展动作 115 个（extended.ts，按主题）

> 名称精确；别名以 `/` 分隔。行号见 Appendix A。

- **互动**：`send_like`、`friend_poke`、`group_poke`、`send_poke`、`set_essence_msg`、`delete_essence_msg`、`get_essence_msg_list`、`set_group_reaction`、`set_msg_emoji_like`。
- **自定义表情**：`delete_custom_face`、`add_custom_face`、`modify_custom_face`、`move_custom_face_to_front`、`fetch_custom_face`、`fetch_custom_face_detail`、`get_emoji_likes`、`fetch_emoji_like`、`get_msg_emoji_likes`。
- **历史 / 已读 / 转发**：`get_group_msg_history`、`get_friend_msg_history`、`mark_group_msg_as_read`、`mark_private_msg_as_read`、`mark_msg_as_read`、`_mark_all_as_read`、`upload_forward_msg`、`upload_foward_msg`（拼写别名，独立定义）、`send_forward_msg`、`send_group_forward_msg`、`send_private_forward_msg`、`get_forward_msg`、`forward_friend_single_msg`、`forward_group_single_msg`。
- **群公告 / 群待办 / 群签到 / 其他群扩展**：`_send_group_notice`、`_get_group_notice`、`_del_group_notice`、`get_group_at_all_remain`、`get_group_ignored_notifies`、`get_group_ignore_add_request`、`get_group_shut_list`、`get_group_signed_list`、`get_group_todo_list`、`set_group_todo`、`complete_group_todo`、`cancel_group_todo`、`get_group_file_system_info`、`get_group_info_ex`、`get_group_detail_info`、`set_group_remark`、`set_group_robot_add_option`、`delete_group_folder`、`set_group_sign` / `send_group_sign`。
- **资料 / 账号 / 在线状态**：`set_qq_profile`、`set_online_status`、`set_diy_online_status`、`set_self_longnick`、`set_qq_avatar`、`set_input_status`、`set_friend_remark`、`get_online_clients`、`get_recent_contact`、`get_profile_like`、`get_unidirectional_friend_list`、`get_doubt_friends_add_request`、`set_doubt_friends_add_request`、`get_friends_with_category`、`set_friends_category`、`_get_model_show`、`_set_model_show`、`_get_friend_dress`。
- **媒体 / 文件 / 凭证 / 安全**：`get_image`、`get_record`、`fetch_ptt_text` / `get_ptt_text` / `get_record_text`、`download_file`、`check_url_safely`、`get_cookies`、`get_csrf_token`、`get_credentials`、`get_clientkey`、`get_rkey` / `nc_get_rkey`、`get_rkey_server`、`request_decrypt_key`、`ocr_image` / `.ocr_image`、`translate_en2zh`、`clean_cache`（占位 ok）、`get_file`。
- **卡片 / 分享 / Ark / 小程序**：`share_peer`、`send_ark_share`、`send_tuwen_ark`、`share_group_ex`、`send_group_ark_share`、`get_mini_app_ark`、`click_inline_keyboard_button`、`get_share_link`。
- **AI 语音**：`get_ai_characters`、`get_ai_record`、`send_group_ai_record`。
- **闪传（Fileset / Flash）**：`create_flash_task`、`get_fileset_info`、`get_flash_file_list`、`list_filesets`、`get_flash_file_url`、`delete_flash_file`、`rename_flash_file`、`download_fileset`、`send_flash_msg`、`get_fileset_id`。
- **收藏 / 其他**：`get_collection_list`、`create_collection`（未实现，返回失败）、`.get_word_slices`（未实现）、`bot_exit`、`set_restart`（返回失败 "not supported"）、`nc_get_packet_status`、`nc_get_user_status`、`send_packet` / `.send_packet`、`trans_group_file`。

> 说明：上列按主题重组仅为可读；以 Appendix A 的「名字(行号)」为准确全集。扩展 115 个里有 4 个是明确占位 / 未实现：`set_restart`（失败 "not supported"）、`clean_cache`（返回 ok 但不做事）、`create_collection`（失败 "not yet implemented"）、`.get_word_slices`（失败 "not yet implemented"）；群管理模块另有 2 个占位：`set_group_anonymous` / `set_group_anonymous_ban`（返回 ok，不修改设置）。

### 4.4 群相册 / 空间 / 系统表情 / 流式

**群相册（9）**：`get_group_album_list`、`get_qun_album_list`（别名）、`upload_image_to_qun_album`、`upload_video_to_qun_album`、`get_group_album_media_list`、`do_group_album_comment`、`set_group_album_media_like`、`cancel_group_album_media_like`、`del_group_album_media`（L15486–15845）。

**空间·本人（12）**：`get_qzone_profile`、`set_qzone_profile`、`get_qzone_msg_list`、`get_qzone_msg_detail`、`get_qzone_feeds`、`send_qzone_msg`、`delete_qzone_msg`、`set_qzone_msg_right`、`like_qzone`、`unlike_qzone`、`comment_qzone`、`set_qzone_ban`（L15921–16487）。

**空间·公共流（14）**：`get_qzone_public_capabilities`、`get_qzone_public_feeds`、`get_qzone_public_feed_detail`、`get_qzone_public_comments`、`get_qzone_public_replies`、`set_qzone_public_upvote`、`set_qzone_public_like`、`set_qzone_public_comment_like`、`comment_qzone_public_feed`、`reply_qzone_public_feed`、`delete_qzone_public_comment`、`delete_qzone_public_reply`、`set_qzone_public_follow`、`forward_qzone_public_feed`（L16570–16870）。

**系统表情（4）**：`fetch_sys_faces`、`fetch_face_entity`、`search_sys_faces`、`fetch_super_face_id`（L20592–20666）。

**流式上传（2）**：`upload_file_stream`（stream）、`clean_stream_temp_file`（L17334 / 17415）。
**流式下载（4，stream）**：`download_file_stream`、`download_file_image_stream`、`download_file_record_stream`、`test_download_stream`（L18162–18210）。

### 4.5 Quick operation（`.handle_quick_operation`）

`onebot/src/network/quick-operation.ts` L20856。事件带 `message` 时：对消息事件支持 `reply` / `delete` / `ban` / `ban_duration` / `kick` / `reject_add_request`，转为 `send_group_msg` / `send_private_msg` / `delete_msg` / `set_group_ban` / `set_group_kick`；请求事件支持 `approve` / `remark` / `reason` → `set_friend_add_request` / `set_group_add_request`。HTTP 客户端（httpClients 反向推送）若响应体是 JSON 则按 quick operation 执行（`http-post-adapter.ts` L337344 / `quick-operation` L20856）。

### 4.6 响应格式、retcode、流式协议

- 成功：`{status:"ok", retcode:0, data}`；失败：`{status:"failed", retcode, data:null, wording}`；`RETCODE`：`ACTION_FAILED 100`、`INTERNAL_ERROR 1200`、`BAD_REQUEST 1400`、`UNKNOWN_ACTION 1404`。
- 流式（镜像 NapCat 约定，`streaming.ts` L6760）：请求可带 `stream: true`；返回分帧：`{status:"ok", retcode:0, data, message:"", wording:"", stream:"stream-action", echo}`，终帧同上但无 `stream` 字段、失败时 `data:{type:"error", data_type:"error"}`；`STREAM_MARK = "stream-action"`（L6762）。
- 入站动作请求：HTTP `POST /<action>`（JSON body，Bearer token 或 `?access_token=`）；WS 文本帧 `{action, params, echo?}`；回包带原 `echo`。

---

## 5. 事件全集

### 5.1 内部事件类型 → OneBot 事件（`CONVERTERS` L22811）

| 内部 kind | 上报 | 备注 |
| --- | --- | --- |
| `friend_message` / `group_message` / `temp_message` | `message` / `message_sent` | 私聊 `sub_type` friend / group（临时）；群 normal |
| `group_member_join` / `group_member_leave` | notice `group_increase` / `group_decrease` | `sub_type`: approve / invite；disband / kick / kick_me / leave |
| `group_mute` | notice `group_ban` | ban / lift_ban + `duration` |
| `group_admin` | notice `group_admin` | set / unset |
| `friend_recall` / `group_recall` | notice `friend_recall` / `group_recall` | 含 `message_id` / `operator_id` 等 |
| `friend_poke` / `group_poke` | notice `notify` + `sub_type:"poke"` | `action`、`suffix`、`action_img_url`、`sender_id`、`target_id` 等 |
| `group_essence` | notice `essence` | add / delete |
| `group_file_upload` | notice `group_upload` | `file:{id,name,size,busid}` |
| `friend_add` | notice `friend_add` | |
| `friend_input_status` | notice `notify/input_status` | `event_type`, `status_text` |
| `friend_profile_like` | notice `notify/profile_like` | `operator_id`, `operator_nick`, `times` |
| `bot_offline` | notice `bot_offline` | `tag`, `message` |
| `group_name_change` / `group_title_change` / `group_card_change` | notice `notify/group_name` / `notify/title` / `group_card` | |
| `group_msg_emoji_like` | notice `group_msg_emoji_like` | `sub_type add|remove`、`likes:[{emoji_id,count}]` |
| `friend_request` | `request` (friend) | `user_id`, `comment`, `flag` |
| `group_invite` | `request` (group) | `sub_type:"invite"`, `group_id`, `user_id`, `invited_id?`, `comment`, `flag` |
| `ptt_trans_result` / `online_devices_changed` / `friend_remark_changed` | **不上报**（converter 为 null） | 内部事件 |

另有 `bot_status` 通知（L340575 附近）与 meta 事件 `lifecycle`（L340534）/ `heartbeat`（L340554）。`group_admin` 变更、群成员变更等还含 `set_group_*` 操作自身的回响（由对应 decoder 提供）。

### 5.2 消息事件字段

`post_type: "message" | "message_sent"`（`message_sent` 仅 `reportSelfMessage=true` 时随自身消息回显上报）；`time`, `self_id`, `message_type: private|group`, `sub_type`, `message_id`（可为负）, `message_seq`, `user_id`, `message`（段数组或 CQ 字符串，取决于 `messageFormat`）, `raw_message`（CQ 字符串）, `font: 0`, `sender: {user_id, nickname, card, role, sex:"unknown", age:0, group_id?}`（临时会话）, `group_id`, `group_name`, `anonymous: null`, `target_id`（`message_sent` 私聊回显时为目标）。`reply` 段可带 `message`（被引用消息预览）以及 `qq / time / seq`。

### 5.3 上报开关与过滤

- `reportSelfMessage`（每端点 / 每账号）：是否上报 `message_sent`（`event-filter.ts` L337187、`buildDispatchPayload` L337194、`pickDispatchJson`；`event-filter` 里按 `message_sent` 且未开启则丢弃）。
- `messageFormat: "string"` 时 `message` 输出 CQ 字符串（`raw_message` 始终是 CQ 字符串）；`array` 时输出段数组。
- 状态命令（`status-command.ts` L40667）：`#sl` 触发内置状态回复；`swallow` 决定是否吞掉该消息（不继续上报）；`cooldownSeconds` 冷却；默认 `{enabled:true, swallow:false, cooldownSeconds:5, trigger:"#sl"}`。
- `historySync`（`history-sync.ts` L336940）：开启后登录时向 QQ 云端补齐最近历史（最多 3 个群 + 3 个好友、每会话 20 条、≥2s 间隔），只静默写入本地存储，不重放事件、不改已读状态。

---

## 6. 消息段与媒体

### 6.1 `ELEMENT_MANIFEST`（L6232–6484）

「方向」列：D=解码上报，S=发送，P=协议层支持，W=白名单放行；标注为代码里给出的布尔位。未列方向者以本表说明为准。

| 段 type | 关键字段 | 方向 / 备注 |
| --- | --- | --- |
| `text` | `text` | D/S |
| `at` | `targetUin`, `uid`, `text` | D/S |
| `face` | `faceId`, `large`, `resultId` | D/S |
| `reply` | `replySeq`, `replyMessageId`, `replySenderUin`, `replyTime`, `replyRandom`, `replyElements` | D/S |
| `json` | `text` | D/S（卡片） |
| `xml` | `text`, `subType` | D/S |
| `forward` | `resId`, `forwardSource`, `forwardSummary`, `forwardPrompt`, `forwardNews`, `forwardTSum`, `forwardUuid` | D/S（合并转发） |
| `image` | `imageUrl`, `fileId`, `fileName`, `fileSize`, `url`, `subType`, `summary`, `width`, `height`, `flash`, `md5Hex`, `sha1Hex`, `picFormat`, `noByteFallback` | D/S（Highway 上传） |
| `record` | `fileName`, `fileId`, `fileSize`, `fileHash`, `url`, `duration`, `md5Hex`, `sha1Hex`, `voiceFormat`, `noByteFallback`, `mediaNode` | D/S（PTT） |
| `video` | `fileName`, `fileId`, `fileSize`, `fileHash`, `url`, `thumbUrl`, `duration`, `width`, `height`, `md5Hex`, `sha1Hex`, `videoFormat`, `noByteFallback`, `mediaNode` | D/S |
| `mface` | `emojiId`, `emojiPackageId`, `emojiKey`, `text` | 上报时 OneBot 转为 `image` 段并挂 `emoji_id / emoji_package_id / key` 标记；发送端 `send_custom_face` |
| `file` | `fileId`, `fileName`, `fileSize`, `fileHash`, `url`, `md5Hex`, `sha1Hex` | D/S（独立上传管线） |
| `poke` | `subType` | 仅 W（普通好友私聊窗口抖动）；`send_poke` 动作另行表示拍一拍 |
| `markdown` | `text` | D/S |
| `inline_keyboard` | `botAppid`, `rows` | 仅解码上报（P/W 为否），配 `click_inline_keyboard_button` |
| `flash_file` | `filesetId`, `sceneType`, `fileName`, `thumbUrl` | D/S 是；P/W 按设计否 → 走 `send_flash_msg` 发送 |

- 发送约束（L6205 / L6216 附近校验）：`video` 必须**单独**成段；`poke` / 窗口抖动仅普通好友私聊单段；未知段类型 → `MessageElementValidationError`（`UNKNOWN_TYPE` / `UNSENDABLE_TYPE` / `MISSING_FIELD` / `INVALID_FIELD`），错误文案如 `unknown message segment type: ...`。

### 6.2 发送侧解析（`message-parser.ts` L21683；`parseMessage` L22009；`segmentToElement` L21829）

入参可为字符串（CQ 码，除非 `auto_escape`）、单段对象或段数组；空消息拒绝。特殊映射：

| OneBot 段 | 转换 |
| --- | --- |
| `share` | `json` 结构消息（news 卡片） |
| `music` | `json`（默认向 `musicSignUrl` 取签名卡片，失败 / 未配置则本地兜底卡片；`share` 的 URL 走签名） |
| `location` | `json`（地图卡片） |
| `contact` | `json` 名片（或 `resolveContactArk`） |
| `rps` | `face` 359 |
| `dice` | `face` 358 |
| `shake` | `poke` subType 1 |
| `anonymous` | 报错 `UNSENDABLE_TYPE`（不支持） |
| `node` | 仅允许出现在 `forward` 的节点列表内 |
| `reply.message` | 仅合并转发节点内允许 |

其余段交给各 codec 的 `fromSegment`；未知段 → `UNKNOWN_TYPE`。CQ 字符串序列化：`segmentToCQ` L22050，支持 text / face / image / at / reply / record / video / json / xml / forward / mface / poke / file 等（其余退回泛化 `[CQ:type,...]`）。

### 6.3 媒体链路

- **图片 / 视频 / 语音上传**：`protocol/src/highway/*`（Highway 客户端 L29490、pipeline L34167、stage L36521、upload-settings L4974）；图片 L108113、视频 L36917、语音 PTT L109033、语音波形 L108844、SHA1 流式 L36724、哈希文件 L36821；ffmpeg addon L22883（语音转码 / 探时长 / 波形等，推断）。
- **rkey**（`instance-rkey.ts` L39508）：图片私聊 / 群 10 / 20、视频 12 / 22、语音 14 / 24，兜底图片 2；刷新 OIDB `0x9067_202`；提前量 60s、冷却 30s（空结果 10s）、超时 5s；取得后给 URL 追加 `?rkey=` / `&rkey=`；`rkey.fallbackServers` 可配外部兜底（默认空）。
- **媒体 URL 刷新**：`media-url-resolver.ts` L39092、`media-indexer.ts` L39700；`get_msg` 时刷新媒体地址；`get_image` / `get_record` 查缓存。
- **`get_image` / `get_record`**（L11931–12015）：入参 `{file | file_id}`（`file_id` 来自消息段）；`get_record` 可带 `out_format ∈ mp3, amr, wma, m4a, spx, ogg, wav, flac`，转换后返回 `base64` 与原 `file_size`；未命中报 "image not found in cache" 之类。
- **语音转文字**：`fetch_ptt_text` / `get_ptt_text` / `get_record_text`（同一动作的三个名字，L12016），入参 `{message_id}` → `{text}`。
- **下载 / 上传文件**：`download_file`（L14603）`{url | base64, name?}` 保存到 `data/downloads` 返回 `{file}`；`upload_group_file` / `upload_private_file` / `get_group_file_url` / `get_private_file_url` 等；流式上传下载（`stream-file.ts` L17334、`stream-download.ts` L18162）用于大文件分片。
- **凭证**：`get_cookies {domain? 默认 "qun.qq.com"}` → `{cookies}`；`get_csrf_token` → `{token}`（bkn）；`get_credentials {domain}` → `{cookies, token, csrf_token}`；`get_clientkey`（clientkey）；`get_rkey` / `get_rkey_server`。实现（L336716–336786，推断自代码）：`forceFetchClientKey` → `https://ssl.ptlogin2.qq.com/jump?...clientuin=<uin>&clientkey=<key>` 取 cookie，兜底用 `p_skey`；`bkn` 为 `skey/p_skey` 的 djb2 哈希 `& 0x7fffffff`。

### 6.4 消息 ID 与存储

- `message_id` 可为负（`message-id.ts` L10867）；`get_msg` 带 `real_id`；`message_seq` 为 QQ 会话内序号；`get_group_msg_history` / `get_friend_msg_history` 的 `message_id` 默认 0、`count` 默认 20、`reverse_order` 默认 true（仅当 `message_id ≠ 0` 时生效：true = 取该锚点更旧，false = 更新）；无锚点则从 QQ 服务器拉最新双向（失败直接报错，不返回本地残缺）。
- 历史动作：`get_group_msg_history`（L11535）、`get_friend_msg_history`（L11566）、`get_forward_msg`（L14555，`id?` 或 `message_id?`）。
- 消息存储迁移 / 恢复：`message-store-migration.ts` L39766、`message-store-migration-worker.ts` L340655、`message-store-migration-task.ts` L340717、`media-store-migration.ts` L340589。

---

## 7. WebUI 功能面

### 7.1 路由与页面（`client/assets/router-*.js`）

| 路由 | 页面 | 主要功能（客户端字符串反推） |
| --- | --- | --- |
| `/` | 总览 overview | 服务状态、在线账号、主机资源、在线会话、协议端点连接状态、最近告警、最近通知投递、便签 / 链接、账号状态；可进入「编辑布局」：widget 库、拖拽 / 缩放、桌面与移动端独立布局；轮询默认 3000ms；「检测到 N 个可加载 QQ 进程」提示 |
| `/processes` | 进程 processes | QQ 进程列表（名称 / 状态 / 排序 / 刷新）；按 PID 排序；管道状态与重连；加载 / 卸载（带确认）；状态 `可加载 / 加载中 / 等待连接 / 等待登录 / 已在线 / 错误 / 已断开 / 卸载中` |
| `/config` | 账号与 OneBot 配置 | 账号列表；协议端点 CRUD（HTTP 服务器、HTTP 客户端推送、WS 服务器、WS 反向客户端）：名称、启用、主机、端口、路径、token（随机生成 / 强度提示 / 留空=关闭鉴权）、消息格式 array\|string、角色 Universal\|Api\|Event、上报自身消息、目标 URL、超时、重连间隔、复用 HTTP 端口开 WebSocket；每账号通知渠道多选；`historySync` 开关（提示最多 3 群 + 3 好友、20 条 / 会话、≥2s）；内置状态命令 enabled / trigger / swallow / cooldown；保存结果「已保存并应用 / 下次连接时应用 / 热重载失败」；未保存离开提醒 |
| `/logs` | 日志 logs | 级别筛选（trace…error）、搜索、自动滚动、换行、预设（开发：TRACE / 2000 行 / 换行；运维：INFO+ / 1000；精简：WARN,ERROR / 500）、导出当前视图、导出全量 TRACE、清空视图、服务端日志级别切换（TRACE 二次确认）、高亮规则、SSE 断线重连、请求关联 ID 列、列：时间 / 级别 / 模块 / 消息 |
| `/debug` | 调试台 debug | ① 接口测试台：搜索动作、表单 / JSON 参数、必填与约束提示、只读 / 有副作用标识与确认、流式帧查看、调用历史、取消；② 消息构建器：可视化拼段（text、image、face、reply、voice、video、file、mface、poke、card(json)、forward 节点可嵌套），选群 / 私聊发送；③ 实时观测：事件 SSE 流（暂停 / 过滤 / 导出 JSON）；④ API 参考（别名、类型、说明）；⑤ 上传文件到服务器路径 |
| `/settings` | 设置 settings | 见 7.2 |

登录 / 首次引导（`index-*.js`、`webui-login`、`consent`）：访问口令 → TOTP 6 位码或一次性恢复码（启用 2FA 时）；首次启动：阅读并同意 EULA / 隐私 → 设置强管理员口令（zxcvbn 强度条）→ 进入控制台；登录页有远程 HTTP 警告；有登录背景性能选项。

### 7.2 设置页分区（`settings-page-*.js` 中文串）

| 分区 | 内容 |
| --- | --- |
| 外观 | 主题 / 配色 / 主色 / 壁纸（PNG·JPEG·WebP ≤5MB，遮罩 / 模糊）/ 字体 / 圆角 / 缩放 / 密度 / 光标 / 动效 / 高对比 / 侧栏固定 / 自定义 CSS（可带绕过参数）；导出 / 导入 / 重置 UI 配置 |
| 数据与格式 | 轮询间隔（默认 3000ms）、默认落地页、时间格式等 |
| 账号安全 | 修改管理员口令（其它会话失效）；2FA TOTP（二维码 + 6 位码 + 一次性恢复码；重新生成；关闭需口令 + 验证码）；退出登录 |
| 存储管理 | 日志 / 账号数据库 / 传输临时文件概览；日志策略（总量上限 MB、保留天数（0=只按大小）、按账号日志）；清理日志 / 临时文件 / 离线账号数据库（消息历史、媒体索引、表情回应），需账号离线 + 输入确认短语 |
| 通知 | 频道增删改（webhook / email 及 SMTP 字段、模板、去抖、测试发送）；在账号配置里选择频道 |
| 全局 | rkey 兜底服务器、视频上传连接数、音乐签名服务 URL |
| 服务 | WebUI 端口、监听地址（127.0.0.1 / 所有网卡）、trustProxy、TLS 证书 + 私钥 PEM 安装 / 删除 / 启用（需重启） |
| 高级 | 更新源 auto / direct / 镜像候选（≤16）+ 测试 / 保存；软件更新检查 / 下载 / 重启 |
| 配置备份 / 恢复 | 导出 UI + 系统 + 证书；可选敏感数据（WebUI 登录态、TLS 私钥、通知频道地址与令牌、OneBot 配置）；不含消息库；恢复校验 + 失败回滚 + 需重启 |
| 开发者 | UI 测试（首次引导演练、崩溃测试） |
| 关于 | 版本、检查更新、GitHub 链接 |

### 7.3 WebUI 服务端路由面（按模块推断的覆盖范围）

`webui/`：`status/login/logout`（`auth` L348265、`webui-login` L348557）、`overview` / `state`（`state-wiring` L344654、`state-bus` L344616）、`onebot` 配置读写（`config`）、`processes`（含 action：load / unload）、`logs`（`log-export` L361398 等）、`debug`（`debug-tools` L350560、`debug-stream` L350285）、`system`（`system-settings` L348829：备份 / 恢复 / 通知 / 更新 / 存储 / TLS）、`update`（L361331 路由）、`storage`（L361831）、`notifications`、`ui-config`（L348895）。SurfCore 现有代理覆盖其中 status/login/logout/overview、config/global-config、processes(+action)、logs、debug/actions+invoke、system/notifications/update/check（见第 8 节）。

---

## 8. SurfCore 现有使用路径（改造的兼容面）

> 依据：`_dev/surfcore/docs/cases/2026-12-19-qqbridge-snowluma.md`、`src/qq-runtime/external-onebot.js`、`src/snowluma-conn.js`、`plugins/SurfCore-X/lib/snowluma-api.js`、`src/mcp-snowluma-safe.js`、`src/mcp-social.js`。

### 8.1 路径 A：控制台 + 内嵌官方 WebUI

- `desktop/renderer/qq-bridge.jsx`（子组件 `desktop/renderer/qq-bridge/{model,widgets,panels-overview,panels-config,panels-ops,panels-system}.jsx`）→ 同源 `fetch('/dsh-surfcore/api/snowluma/*')` → `desktop/host/server.mjs` → 插件 `plugins/SurfCore-X/lib/index.js` 的 `handleSnowLuma`（`lib/snowluma-api.js`，223 行）→ SnowLuma `http://127.0.0.1:<webuiPort>/api/*`。
- 代理路由面：status/login/logout/overview、config/global-config、processes(+action)、logs、debug/actions+invoke、system/notifications/update/check。统一返回 `{ok:true,data}` 或 `{ok:false,code,error,hint}`，`Cache-Control: no-store`，不回传 SnowLuma 管理员 token。
- 登录：管理员密码 / TOTP / 恢复码只在代理瞬时使用；上游 token 仅放宿主内存（≤24h），不进 localStorage / 日志；上游 401 → `SNOWLUMA_AUTH_REQUIRED` 并清本地会话。写动作（调试 invoke、启停进程、更新、配置保存）要求显式确认；调试 params 只接受定义允许的键；上游响应递归脱敏。
- 生命周期：`/dsh-surfcore/api/desktop/snowluma/{status,start,stop,restart}` → `desktop/host/snowluma.mjs` 的 `ensureSnowLuma / stopSnowLuma / restartSnowLuma / getSnowLumaSnapshot`；`owned:true` + PID 存活 + 安装目录一致才 `taskkill /PID /T /F`，绝不杀外部实例。
- 内嵌：`desktop/embed-snowluma.cjs` 用 `WebContentsView` 加载 SnowLuma WebUI（因 SnowLuma 返回 `X-Frame-Options: DENY` 与 `frame-ancestors 'none'`，不能用 iframe）；导航仅允许 SnowLuma 源，`window.open` 全部拒绝交系统浏览器。

### 8.2 路径 B：qq-runtime 的 OneBot 后端（动作 + 事件）

- `src/qq-runtime/external-onebot.js` 的 `ExternalOneBotBackend`（kind `external-onebot`，约 26.8 KB）：HTTP 动作 `POST {httpUrl}/{action}` + Bearer；WS 事件订阅 `{wsUrl}?access_token=<token>` 且同时尝试 `Authorization: Bearer`；断线指数退避重连（1s → 15s）；`httpToken` / `wsToken` 分开；`extraActions`（`snowlumaExtensions`）声明 SnowLuma 专有动作；`allowLaunch` 默认 false（不下载、不打包 SnowLuma）；公开状态不含 token。
- `src/snowluma-conn.js`：扫 `<SnowLuma>/config/onebot_<uin>.json` 的 `httpServers[0]` 与 `wsServers[0]`（**HTTP 与 WS token 不同、端口各自记录**），拿候选 token 逐个 POST `get_login_info` 探测（`status==="ok" && retcode===0`），成功即返回 `{ok, token, baseUrl, self, tried, source}`；候选顺序：显式配置 / 环境变量 → `config.json` → per-account 文件；支持 `homeDir` 为根目录或 `app/` 子目录两种写法；单个文件坏了不影响其它账号。
- `src/qq-runtime/adapter.js` 维护能力 / 动作表（`assumeCore`、`assumeCommon`、`extraActions`、`disabledActions`、`passthroughUnknown` 等选项）；`src/qq-runtime/transport.js` 提供 `oneBotRequest` 与 URL 规范化。

### 8.3 SurfCore 实际调用的动作（按调用点扫描）

- **核心 / 高频**：`get_login_info`、`get_status`、`get_version_info`、`get_friend_list`、`get_group_list`、`get_group_info`、`get_group_member_list`、`get_group_member_info`、`get_stranger_info`、`send_msg`、`send_group_msg`、`send_private_msg`、`get_msg`、`delete_msg`、`get_group_msg_history`、`get_friend_msg_history`、`get_forward_msg`、`get_image`、`get_record`、`fetch_ptt_text`、`send_poke`、`fetch_custom_face_detail`、`get_mini_app_ark`。
- **社交 / 扩展（mcp-social / mcp-snowluma-safe / bridge）**：`send_like`、`get_profile_like`、`get_qzone_msg_list`、`get_qzone_msg_detail`、`send_qzone_msg`、`delete_qzone_msg`、`delete_friend`、`set_friend_add_request`、`set_group_add_request`、`set_group_card`、`set_group_leave`、`set_group_whole_ban`、`set_group_ban`、`set_group_kick`、`set_group_admin`、`set_qq_profile`、`upload_group_file`、`upload_private_file`、`get_group_system_msg`、`set_friend_remark`、`add_custom_face`、`fetch_face_entity`、`can_send_image`、`can_send_record`。
- **对自研后端的启示**：SurfCore 已经以 **OneBot v11 HTTP + WS 事件** 作为「后端契约」。自研后端若对外暴露同名同形的 OneBot 接口（至少 `get_login_info / get_status / get_version_info / send_* / get_msg / history / 群与好友查询`），即可接上 `ExternalOneBotBackend` 与 MCP 工具；而真正产生「功能割裂」的是 `mcp-social` 等直接依赖的 SnowLuma 扩展动作（QZone、资料赞、自定义表情、Ark 小程序卡片、群系统消息等）——这些必须按同名扩展动作继续提供（`extraActions` 机制已为此留口），否则这些工具会失败或需重写。

---

## 9. P0 / P1 / P2 对等清单

> 依赖标记：**N** = 需 NTQQ 进程注入 / hook / 原生组件；**协议** = 需 OIDB / Highway / QQ 会话态（cookie / skey / rkey，经 QQ 会话取得）；**U** = 纯上层（Node / Web）。
> P0 = 对等基线（不做就不是 SnowLuma 替代品）；P1 = 日常运营要用的能力，缺了明显弱化；P2 = 长尾 / 可后置。动作全集见 Appendix A。

### 9.1 P0（MVP）

| ID | 能力 | 范围（动作 / 模块） | 依赖 | 验收点 |
| --- | --- | --- | --- | --- |
| P0-01 | NTQQ 接入与进程管理 | 进程枚举 / 注入 / 管道 / 会话健康 / 加载与卸载状态机（injector L2674、hook-manager L4535、hook-session L3684） | N | 已登录 QQ 可见 → 加载 → 已在线；卸载后实例消失；心跳 90s 超时判定 |
| P0-02 | 账号身份与登录识别 | SQLCipher 读取 login.db / nt_msg.db → uin / uid 映射（L2744–3604、identity-service L341200） | N | 多账号识别正确；`get_login_info` 返回与账号一致 |
| P0-03 | 账号 / 实例配置模型 | `runtime.json`、`onebot_<uin>.json`（snapshot / overlay）、全局 `snowluma.json`；校验、保存、热重载 / 下次生效提示 | U | 改端口 / token / 格式后按语义生效；非法值被拒并给出原因 |
| P0-04 | OneBot HTTP server | `httpServers`（host / port / path / token / enableWebSocket） | U | `POST /<action>` 返回标准 JSON；token 401 行为一致 |
| P0-05 | OneBot WS server | `wsServers`（角色 Universal / Api / Event，路径 `/api` `/event`；心跳 30s，连丢 2 次 ~90s 断开；permessage-deflate） | U | 事件推送、动作调用、心跳、角色隔离 |
| P0-06 | 动作注册表与统一响应 | `ACTION_REGISTRY`、校验、retcode / wording / echo、`readOnly`、别名 | U | 219 个名字可调用（占位动作同语义）；错参返回 1400 |
| P0-07 | 核心动作：信息 / 消息 / 查询 | `get_login_info`、`get_status`、`get_version_info`、`can_send_image`、`can_send_record`、`send_*`、`get_msg`、`delete_msg`、`get_friend_list`、`get_group_list`、`get_group_info`、`get_group_member_list`、`get_group_member_info`、`get_stranger_info` | U + N | 与 SnowLuma 返回结构一致（字段名、`app_name`、`protocol_version`） |
| P0-08 | 消息段解析 / 序列化 | `parseMessage`（string / array / auto_escape）；text / at / face / reply / image / record / video / json / xml / forward / file / mface；special：share / music / location / contact / rps / dice / shake；CQ 字符串生成 | U + N（发送） | 段往返；非法段类型报错可复现 |
| P0-09 | 发送约束与校验 | video 单独成段；poke 仅私聊单段；node 仅 forward 内；anonymous 报错；空消息拒绝 | U | 与 SnowLuma 相同错误码 / 文案 |
| P0-10 | 入站事件管线 | 收包解码 → 内部事件 → `CONVERTERS` 20 类 → message / notice / request / meta；`bot_status`；message_sent 过滤；array / string 格式 | N + U | 各类事件字段与 5.2 一致；`reportSelfMessage` 开关生效 |
| P0-11 | 消息 / 媒体存储与 message_id | 每账号消息库、message-id 映射（负 id、real_id、message_seq）、get_msg 刷新 URL、媒体缓存 | U | 重启后 get_msg / 历史仍可用；id 稳定 |
| P0-12 | 历史消息 | `get_group_msg_history`、`get_friend_msg_history`（count / reverse_order 语义）、`get_forward_msg` | U + N | 锚点、反向、无锚点三种行为一致 |
| P0-13 | 媒体上传 / 下载核心 | 图片 / 语音 / 视频 Highway 上传；ffmpeg 转码与探测；rkey 获取与刷新；`get_image`、`get_record`、`download_file`、`fetch_ptt_text` | N + 协议 | 三类媒体发送成功；URL 过期后能刷新；语音转文字可用 |
| P0-14 | 日志与脱敏 | 分级日志、文件轮转、SSE、导出、请求关联 id、敏感字段脱敏（log-sanitize L94） | U | 日志不含 token / 密码 / cookie |
| P0-15 | WebUI 认证与首次引导 | 口令（scrypt）+ 会话；EULA / 隐私同意；首次设密；退出登录；TOTP 入口（若 P1 不做则先留结构） | U | 未登录不能读配置；首次流程可走通 |
| P0-16 | WebUI 总览 / 进程 / 配置 / 日志 | 路由 `/`、`/processes`、`/config`、`/logs` 的读 + 核心写动作；状态正确性 | U | 与 SnowLuma 页面功能等价（自研 UI 可重排） |
| P0-17 | 调试台最小版 | 动作列表与搜索、按 schema 生成表单 / 原始 JSON、只读标识、调用并回显；实时事件流 | U | 能靠它完成一次发送 / 查询自测 |
| P0-18 | 内置状态命令与版本 | `#sl` 命令（trigger / swallow / cooldown）；版本 / 状态端点 | U | 默认行为（enabled、5s、不吞）一致 |

### 9.2 P1（日常运营对等）

| ID | 能力 | 范围 | 依赖 |
| --- | --- | --- | --- |
| P1-01 | 群管理全集（24） | `group-admin.ts` L9343–9994：踢 / 禁言 / 全员禁言 / 加群选项 / 搜索 / 邀请策略 / 新成员历史可见性 / 成员权限 / 管理员设置与权限 / 管理员接收验证 / 群名片 / 群名 / 退群 / 专属头衔 / 群头像；`set_group_anonymous(_ban)` 保持「占位返回 ok」语义 | N / 协议 |
| P1-02 | 群信息增强 | `get_group_honor_info`、`get_group_system_msg`、`get_group_share_link`、`get_group_info_ex`、`get_group_detail_info`、`get_group_at_all_remain`、`get_group_shut_list`、`get_group_signed_list`、`get_group_ignored_notifies`、`get_group_ignore_add_request` | 协议 / N |
| P1-03 | 好友管理 | `delete_friend`、`set_friend_remark`、`get_friends_with_category`、`set_friends_category`、`get_unidirectional_friend_list`、`get_doubt_friends_add_request`、`set_doubt_friends_add_request`、`get_recent_contact`、`get_profile_like`、`get_online_clients` | 协议 |
| P1-04 | 请求处理 | `set_friend_add_request`、`set_group_add_request`（flag 解析与校验） | 协议 |
| P1-05 | 群文件（12） | `group-file.ts`：上传 / 下载 URL / 列表 / 删除 / 移动 / 重命名 / 建删改文件夹 / 转存（`trans_group_file`、`get_file`） | N / 协议 |
| P1-06 | 互动扩展 | `send_like`、`friend_poke`、`group_poke`、`send_poke`、`set_essence_msg`、`delete_essence_msg`、`get_essence_msg_list`、`set_group_reaction`、`set_msg_emoji_like`、`get_emoji_likes`、`fetch_emoji_like`、`get_msg_emoji_likes` | 协议 |
| P1-07 | 自定义表情 | `add_custom_face`、`delete_custom_face`、`modify_custom_face`、`move_custom_face_to_front`、`fetch_custom_face`、`fetch_custom_face_detail`、`send_custom_face` | N / 协议 |
| P1-08 | 已读 / 历史扩展 / 单条转发 | `mark_group_msg_as_read`、`mark_private_msg_as_read`、`mark_msg_as_read`、`_mark_all_as_read`、`forward_friend_single_msg`、`forward_group_single_msg`、`upload_forward_msg`（含拼写别名 `upload_foward_msg`）、`send_forward_msg` / `send_group_forward_msg` / `send_private_forward_msg` | 协议 |
| P1-09 | 群公告 / 群待办 / 群签到 | `_send_group_notice`、`_get_group_notice`、`_del_group_notice`、`get_group_todo_list`、`set_group_todo`、`complete_group_todo`、`cancel_group_todo`、`set_group_sign` / `send_group_sign`、`set_group_remark`、`trans_group_file` | 协议 |
| P1-10 | 资料 / 账号设置 | `set_qq_profile`、`set_online_status`、`set_diy_online_status`、`set_self_longnick`、`set_qq_avatar`、`set_input_status`、`set_group_sign`、`get_credentials`、`get_cookies`、`get_csrf_token`、`get_clientkey`、`get_rkey` / `get_rkey_server` | 协议 |
| P1-11 | 系统表情 | `fetch_sys_faces`、`fetch_face_entity`、`search_sys_faces`、`fetch_super_face_id` | U（本地目录）+ 协议 |
| P1-12 | 历史同步 | `historySync`（≤3 群 + 3 好友、20 条 / 会话、≥2s、静默写库） | U + 协议 |
| P1-13 | 通知 | webhook / SMTP、去抖、模板变量、账号 → 频道选择、测试发送、最近投递 | U |
| P1-14 | 配置备份 / 恢复 | 导出（含可选敏感数据）/ 导入校验 / 失败回滚 / 重启提示 | U |
| P1-15 | 存储管理 | 概览、日志策略、按类清理、离线 + 确认短语门禁 | U |
| P1-16 | 2FA TOTP | 启用 / 恢复码 / 重新生成 / 关闭 / 登录校验 | U |
| P1-17 | 更新 | GitHub release + 镜像回退、sha256 / size 校验、staging、原子替换、手动检查 | U |
| P1-18 | 反向推送端点 | `httpClients`（POST 事件 + X-Signature + quick operation 回执）、`wsClients`（反向 WS + 重连） | U |
| P1-19 | 流式上传 / 下载 | `upload_file_stream`、`clean_stream_temp_file`、`download_file_stream`、`download_file_image_stream`、`download_file_record_stream`、`test_download_stream`；`STREAM_MARK` 协议 | U + N |
| P1-20 | 调试台完整版 | 消息构建器（可视化段）、API 参考（别名 / 类型 / 约束）、调用历史、流式帧、事件导出 | U |
| P1-21 | 卡片 / Ark / 小程序 | `send_ark_share`、`send_tuwen_ark`、`share_group_ex`、`send_group_ark_share`、`share_peer`、`get_mini_app_ark`、`click_inline_keyboard_button`、`get_share_link` | 协议 |
| P1-22 | 安全与可见性 | `check_url_safely`、请求来源校验、`trustProxy`、监听地址暴露提示、OneBot token 策略 | U |

### 9.3 P2（长尾 / 可后置）

| ID | 能力 | 范围 | 依赖 | 说明 |
| --- | --- | --- | --- | --- |
| P2-01 | QZone 本人 | `qzone.ts` 12 个（发说说、删、权限、赞、评论、资料、封禁） | 协议（h5.qzone.qq.com web API + cookie/bkn） | SurfCore `mcp-social` 已用其中 get_qzone_msg_list / detail、send_qzone_msg、delete_qzone_msg → 若要保留这些工具需至少这几项 |
| P2-02 | QZone 公共流 | `qzone-public.ts` 14 个 | 协议 | |
| P2-03 | 群相册 | `group-album.ts` 9 个（列表、传图 / 视频、评论、赞、删） | 协议 | |
| P2-04 | 闪传 Fileset | `create_flash_task`、`get_fileset_info`、`get_flash_file_list`、`list_filesets`、`get_flash_file_url`、`delete_flash_file`、`rename_flash_file`、`download_fileset`、`send_flash_msg`、`get_fileset_id`、`get_share_link` | 协议 | 另有 `flash_file` 段类型（只解码 / 白名单） |
| P2-05 | AI 语音 | `get_ai_characters`、`get_ai_record`、`send_group_ai_record` | 协议 | |
| P2-06 | OCR / 翻译 | `ocr_image` / `.ocr_image`、`translate_en2zh` | 协议 | |
| P2-07 | 收藏 | `get_collection_list`；`create_collection` 保持「未实现」失败语义 | 协议 | |
| P2-08 | 杂项资料 | `_get_model_show`、`_set_model_show`、`_get_friend_dress` | 协议 | |
| P2-09 | Raw packet / 底层直通 | `send_packet` / `.send_packet`、`nc_get_packet_status`、`nc_get_user_status`、`request_decrypt_key` | N | 供高级调试 / 兼容旧工具 |
| P2-10 | 进程控制 / 占位 | `bot_exit`；`set_restart`（失败 "not supported"）、`clean_cache`（ok 无操作）、`.get_word_slices`（失败）、`set_group_anonymous`、`set_group_anonymous_ban`（ok 无操作） | U / N | 占位动作按 SnowLuma 语义返回即可 |
| P2-11 | 其他 | `get_group_todo*` 等长尾已在 P1-09；`get_ai_*` 见上 |  | 完整核对以 Appendix A 为准 |

### 9.4 对等验收（Definition of Done）

- [ ] **动作**：Appendix A 中 219 个定义（含别名）全部可被 `ACTION_REGISTRY` 解析；`readOnly` 标注与 SnowLuma 一致；占位动作返回同一 retcode / wording。
- [ ] **错误**：`UNKNOWN_ACTION → 1404`、`BAD_REQUEST → 1400`、参数校验失败文案可读；`wording` 字段存在。
- [ ] **事件**：`CONVERTERS` 的 20 个内部 kind 全部产出（3 个 null 不上报）；`message_sent` 受 `reportSelfMessage` 控制；`group_msg_emoji_like`、`bot_offline`、`bot_status`、`input_status` 等扩展通知可见。
- [ ] **段**：manifest 全部类型解析 / 序列化往返；`mface` 上报形态为带 `emoji_id / emoji_package_id / key` 的 image；`inline_keyboard` 可解码；`video` 单段约束生效。
- [ ] **媒体**：image / record / video 上传成功；`get_image` / `get_record`（含 `out_format` 转码、`base64`）、`fetch_ptt_text` 可用；rkey 过期后 URL 可刷新。
- [ ] **配置**：snapshot / overlay 语义、环境变量只读锁、非法值拒绝、热重载结果（已应用 / 下次连接生效 / 失败）可区分。
- [ ] **WebUI**：7.1 的 6 条路由 + 7.2 的 11 个设置分区功能可达；登录、首次引导、TOTP、备份恢复、更新检查可用。
- [ ] **日志**：级别切换、轮转、导出（当前视图 / 全量 TRACE）、SSE、脱敏生效。
- [ ] **安全**：默认仅 127.0.0.1；对外暴露要求 token；备份敏感项可选；OneBot token 不回显到日志 / 状态。

---

## 10. 实现边界与风险提示

1. **许可与来源**：SnowLuma 为 source-available 非商用许可，原生 DLL / node 为专有组件（详见姊妹报告 `snowluma-license-and-source.md`）。自研后端不应复制 SnowLuma 源码或打包其原生组件；如需对等，按本清单做 clean-room 实现。本报告只记录行为契约与证据行号，不含源码片段。
2. **与 QQ 版本强耦合**：收包命令号、OIDB 命令号、字段号、hook 入口都随 QQ NT 更新变化；需要版本识别 + 运行时完整性校验（对应 `runtime-integrity.ts` L4926、`version.ts` L5913）与快速回归集。这是 P0-01 / P0-10 / P0-13 的主要风险，也是最难「一次做对」的部分。
3. **账号安全 / 风控**：高频写动作（赞、戳、群管理、加好友）在真实 QQ 上有频率与风控；自研实现需保留「原 SnowLuma 的节流 / 单飞缓存」思路（如 `single-flight-cache.ts` L72587、rkey 冷却）。
4. **消息 ID 与存储语义**：负 message_id、`real_id`、`message_seq`、按账号分库、迁移逻辑（L39766、L340589–L340755）必须对齐，否则 MCP 工具依赖的 `get_msg` / 删除 / 回复引用会错位。
5. **媒体时效**：rkey 与 CDN URL 会过期；`get_msg` 刷新、`media-url-resolver` 兜底、`get_image / get_record` 缓存命中都是「看起来能用、隔天失效」的常见故障点，验收需覆盖过期场景。
6. **事件去重与过滤**：`sysmsg-dedup`（L152145）、`blank-filter`（L133952）、`self-sent-event`（L37228）、`event-filter`（L337187）各自负责一类误报；缺失会表现为重复消息 / 空事件 / 自己消息重复。
7. **登录识别依赖本机 QQ 数据库**：SQLCipher 读取 `login.db / nt_msg.db` 是 SnowLuma 的账号发现方式（L2744–3604）；自研若走别的登录发现路径，需要确认与 QQ 版本 / 加密方式的兼容性，并做好失败提示。
8. **WebUI 暴露面**：默认 `127.0.0.1`、token 留空仅限本机；对外需 token、TLS、trustProxy 与来源校验；SurfCore 已在自己的代理层做了同源、确认、脱敏、不落盘管理员 token 等约束（见 8.1），自研 WebUI 应延续同样约束。
9. **与 SurfCore 的契约**：现有 `ExternalOneBotBackend` 假定「HTTP 动作 + WS 事件」两个端点、`get_login_info` 探测与 `status==="ok" && retcode===0` 判定；自研后端若改变响应格式、端点路径或字段名，会直接破坏 `snowluma-conn.js` 的自动发现与 MCP 工具。建议保持 OneBot v11 响应结构与 SnowLuma 扩展动作同名。
10. **长尾功能的取舍**：QZone / 群相册 / 闪传 / AI 语音 / OCR 等依赖 QQ Web 接口与 cookie / bkn，QQ 侧接口变更即失效；若自研阶段不做，应在工具层明确报错（`ok:false` + `code` + `hint`），而不是让调用方以为可用。

---

## 附录 A　全量动作索引（名字(行号)，按模块）

> 行号为 `D:\SnowLuma\index.mjs` 中该 `defineAction` / `groupAction` / `defineStreamAction` 调用的行号。`stream` 标记表示流式动作。多名字以 ` / ` 分隔，表示同一动作的别名。

**账号与状态（info.ts） — 5 个**

`get_login_info` (7352)、`get_status` (7383)、`get_version_info` (7423)、`can_send_image` (7462)、`can_send_record` (7483)

**消息（message.ts） — 6 个**

`send_custom_face` (7713)、`send_msg` (7752)、`send_private_msg` (7783)、`send_group_msg` (7807)、`get_msg` (7831)、`delete_msg` (7864)

**好友（friend.ts） — 3 个**

`get_friend_list` (7888)、`get_stranger_info` (7928)、`delete_friend` (8073)

**群信息（group-info.ts） — 7 个**

`get_group_share_link` (8651)、`get_group_list` (8682)、`get_group_info` (8755)、`get_group_member_list` (8786)、`get_group_member_info` (8916)、`get_group_honor_info` (9078)、`get_group_system_msg` (9248)

**群管理（group-admin.ts） — 24 个**

`set_group_kick` (9343)、`set_group_kick_members` (9365)、`set_group_ban` (9390)、`set_group_whole_ban` (9412)、`set_group_add_option` (9433)、`set_group_search` (9460)、`set_group_member_invite_policy` (9485)、`set_group_new_member_history_visibility` (9506)、`set_group_member_permissions` (9527)、`get_group_admin_settings` (9557)、`get_group_tags` (9644)、`add_group_tag` (9690)、`delete_group_tag` (9717)、`set_group_admin` (9744)、`get_group_admin_permissions` (9766)、`set_group_admin_permissions` (9813)、`set_group_admin_receive_verify` (9860)、`set_group_card` (9882)、`set_group_name` (9904)、`set_group_leave` (9925)、`set_group_special_title` (9942)、`set_group_anonymous` (9964)、`set_group_anonymous_ban` (9979)、`set_group_portrait` (9994)

**群文件（group-file.ts） — 12 个**

`upload_group_file` (10023)、`upload_private_file` (10053)、`get_group_file_url` (10097)、`get_group_root_files` (10126)、`get_group_files_by_folder` (10248)、`delete_group_file` (10378)、`move_group_file` (10399)、`rename_group_file` (10426)、`create_group_file_folder` (10454)、`delete_group_file_folder` (10520)、`rename_group_file_folder` (10541)、`get_private_file_url` (10569)

**请求处理（request.ts） — 2 个**

`set_friend_add_request` (10602)、`set_group_add_request` (10625)

**扩展（extended.ts） — 115 个**

`send_like` (11245)、`friend_poke` (11268)、`group_poke` (11289)、`send_poke` (11309)、`set_essence_msg` (11334)、`delete_essence_msg` (11352)、`get_essence_msg_list` (11370)、`set_group_reaction` (11425)、`delete_custom_face` (11457)、`add_custom_face` (11475)、`modify_custom_face` (11493)、`move_custom_face_to_front` (11517)、`get_group_msg_history` (11535)、`get_friend_msg_history` (11566)、`mark_group_msg_as_read` (11598)、`mark_private_msg_as_read` (11625)、`mark_msg_as_read` (11652)、`_send_group_notice` (11677)、`_get_group_notice` (11731)、`upload_forward_msg` (11820)、`upload_foward_msg` (11880)、`get_image` (11931)、`get_record` (11953)、`fetch_ptt_text` / `get_ptt_text` / `get_record_text` (12016)、`get_cookies` (12043)、`get_csrf_token` (12066)、`get_credentials` (12088)、`set_restart` (12125)、`clean_cache` (12142)、`set_friend_remark` (12159)、`set_group_remark` (12182)、`set_msg_emoji_like` (12206)、`_mark_all_as_read` (12232)、`get_group_file_system_info` (12251)、`check_url_safely` (12298)、`set_qq_profile` (12321)、`set_online_status` (12346)、`set_diy_online_status` (12372)、`get_group_ignored_notifies` (12397)、`get_group_ignore_add_request` (12488)、`get_group_shut_list` (12567)、`get_group_signed_list` (12612)、`forward_friend_single_msg` (12643)、`forward_group_single_msg` (12663)、`get_profile_like` (12683)、`fetch_custom_face` (12774)、`fetch_custom_face_detail` (12802)、`get_emoji_likes` (12857)、`fetch_emoji_like` (12903)、`get_msg_emoji_likes` (13001)、`get_friends_with_category` (13059)、`set_friends_category` (13135)、`get_recent_contact` (13166)、`get_online_clients` (13185)、`_get_model_show` (13248)、`_set_model_show` (13287)、`get_group_at_all_remain` (13304)、`get_unidirectional_friend_list` (13340)、`get_clientkey` (13361)、`share_peer` (13400)、`send_ark_share` (13429)、`send_tuwen_ark` (13458)、`share_group_ex` (13512)、`send_group_ark_share` (13531)、`get_doubt_friends_add_request` (13550)、`set_doubt_friends_add_request` (13614)、`set_group_robot_add_option` (13639)、`get_collection_list` (13664)、`create_collection` (13789)、`.get_word_slices` (13806)、`set_qq_avatar` (13824)、`set_input_status` (13842)、`get_group_info_ex` (13867)、`get_group_detail_info` (13886)、`trans_group_file` (13905)、`get_file` (13931)、`bot_exit` (13955)、`nc_get_packet_status` (13973)、`delete_group_folder` (13992)、`nc_get_user_status` (14013)、`get_ai_characters` (14044)、`get_ai_record` (14108)、`send_group_ai_record` (14135)、`request_decrypt_key` (14159)、`get_rkey` / `nc_get_rkey` (14186)、`get_rkey_server` (14225)、`ocr_image` / `.ocr_image` (14276)、`_del_group_notice` (14348)、`send_forward_msg` (14373)、`send_group_forward_msg` (14452)、`send_private_forward_msg` (14503)、`get_forward_msg` (14555)、`download_file` (14603)、`translate_en2zh` (14647)、`set_self_longnick` (14670)、`get_mini_app_ark` (14694)、`click_inline_keyboard_button` (14745)、`set_group_sign` / `send_group_sign` (14791)、`send_packet` / `.send_packet` (14810)、`get_group_todo_list` (14843)、`set_group_todo` (14918)、`complete_group_todo` (14936)、`cancel_group_todo` (14954)、`create_flash_task` (14972)、`get_fileset_info` (15012)、`get_flash_file_list` (15040)、`list_filesets` (15057)、`get_flash_file_url` (15073)、`get_share_link` (15098)、`delete_flash_file` (15115)、`rename_flash_file` (15133)、`download_fileset` (15157)、`send_flash_msg` (15199)、`get_fileset_id` (15233)、`_get_friend_dress` (15256)

**群相册（group-album.ts） — 9 个**

`get_group_album_list` (15486)、`get_qun_album_list` (15547)、`upload_image_to_qun_album` (15643)、`upload_video_to_qun_album` (15669)、`get_group_album_media_list` (15700)、`do_group_album_comment` (15736)、`set_group_album_media_like` (15791)、`cancel_group_album_media_like` (15818)、`del_group_album_media` (15845)

**空间·本人（qzone.ts） — 12 个**

`get_qzone_profile` (15921)、`set_qzone_profile` (15951)、`get_qzone_msg_list` (15980)、`get_qzone_msg_detail` (16057)、`get_qzone_feeds` (16139)、`send_qzone_msg` (16264)、`delete_qzone_msg` (16298)、`set_qzone_msg_right` (16316)、`like_qzone` (16347)、`unlike_qzone` (16372)、`comment_qzone` (16397)、`set_qzone_ban` (16487)

**空间·公共（qzone-public.ts） — 14 个**

`get_qzone_public_capabilities` (16570)、`get_qzone_public_feeds` (16583)、`get_qzone_public_feed_detail` (16626)、`get_qzone_public_comments` (16640)、`get_qzone_public_replies` (16660)、`set_qzone_public_upvote` (16682)、`set_qzone_public_like` (16702)、`set_qzone_public_comment_like` (16722)、`comment_qzone_public_feed` (16753)、`reply_qzone_public_feed` (16773)、`delete_qzone_public_comment` (16808)、`delete_qzone_public_reply` (16828)、`set_qzone_public_follow` (16850)、`forward_qzone_public_feed` (16870)

**流式上传（stream-file.ts） — 2 个**

`upload_file_stream` (17334, stream)、`clean_stream_temp_file` (17415)

**流式下载（stream-download.ts） — 4 个**

`download_file_stream` (18162, stream)、`download_file_image_stream` (18178, stream)、`download_file_record_stream` (18194, stream)、`test_download_stream` (18210, stream)

**系统表情（system-face.ts） — 4 个**

`fetch_sys_faces` (20592)、`fetch_face_entity` (20627)、`search_sys_faces` (20646)、`fetch_super_face_id` (20666)

---

## 附录 B　证据锚点速查（grep 关键字 → 行号）

| 关键字 | 行号 | 说明 |
| --- | --- | --- |
| `defineAction` | 7236 | 动作定义入口 |
| `defineStreamAction` | 7297 | 流式动作入口（`STREAM_MARK` 6762） |
| `groupAction` / `groupUserAction` | 7327 / 7338 | 注入 `group_id` / `group_id+user_id` 的包装 |
| `RETCODE` | 6738 | retcode 常量 |
| `ELEMENT_MANIFEST` | 6232 | 消息段清单（到 ~6484） |
| `CONVERTERS` | 22811 | 内部事件 → OneBot 事件表 |
| `buildDispatchPayload` | 337194 | 上报过滤 / 格式化（`reportSelfMessage`） |
| `parseMessage` / `segmentToElement` / `segmentToCQ` | 22009 / 21829 / 22050 | 发送侧解析 / CQ 序列化 |
| `ACTION_GROUPS` / `ACTION_REGISTRY` | 20795 / 20848 | 动作注册表 |
| `api-handler`（`onebot/src/api-handler.ts`） | 20924 | 动作分发 |
| `quick-operation` | 20856 | `.handle_quick_operation` |
| `HEARTBEAT_INTERVAL_MS` | 339624 | WS 心跳 30s（30 000ms） |
| `hook-session` / `hook-manager` / `injector` | 3684 / 4535 / 2674 | 账号接入与进程生命周期 |
| `qq-account/login-db` / `sqlcipher` / `detect` | 3436 / 3128 / 3566 | 登录身份发现 |
| `oidb-service` / `bridge-oidb` | 18308 / 18286 | OIDB 调用层 |
| `highway-client` | 29490 | 媒体上传（另有 34167 pipeline 等） |
| `message-store` / `message-id` | 40073 / 10867 | 消息存储与 id |
| `event-pipeline` / `event-filter` | 38432 / 337187 | 事件管线 / 过滤 |
| `history-sync` / `status-command` | 336940 / 40667 | 历史同步 / `#sl` |
| `webui/server` | 362304 | WebUI 路由入口（auth 348265、totp 348023、backup 349516、restore 349976、update-routes 361331、storage-routes 361831） |
| `notifications/*` | 343750–344616 | 通知 |
| `update/*` | 356919–361246 | 更新（sources 356919、service 361246） |
| `logger` / `log-file-transport` / `log-sanitize` | 1426 / 412 / 94 | 日志 / 轮转 / 脱敏 |
