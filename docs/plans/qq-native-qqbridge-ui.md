# QQ Native 管理页：信息架构与交互设计（零前置 QQ 后端）

| 项 | 内容 |
| --- | --- |
| 日期 | 2026-12-20 |
| 状态 | **设计稿**。只写文档；未改代码、未构建、未运行真实 QQ、未读/改用户配置或 state、未提交 |
| 范围 | SurfCore-X 桌面端「QQ 桥接」页、主页面 QQ 快捷状态、设置个性化页与它们的交界 |
| 读者 | 后端（Native 协议/运行时）、渲染层实现、Astra（主题/个性化）、测试 |
| 输入 | `desktop/renderer/qq-bridge.jsx`、`qq-bridge/{model.js,backend.jsx,backend-model.js,panels-*.jsx,widgets.jsx}`、`plugins/SurfCore-X/lib/qq-backend-api.js`、`desktop/renderer/main.jsx`、`docs/reviews/snowluma-feature-parity.md`、`docs/plans/llbot-phase1.md`、`docs/plans/self-hosted-qq-protocol.md` |

> **契约状态说明**：本文所有 `/dsh-surfcore/api/qq/*` 路径、新增字段、错误码、UI state 枚举都是**建议**，不是现状。现有且必须保持语义的是 `/dsh-surfcore/api/qq-backend`（GET/POST）、`/dsh-surfcore/api/qq-backend/test`、`/dsh-surfcore/api/snowluma/*`、`/dsh-surfcore/api/desktop/ui-state`。实现前由前后端共同把第 5 节冻结为契约。

---

## 0. 一页结论

1. **一个壳，不是两个控制台。** 「QQ 桥接」永远进入同一个管理壳：顶部是模式与当前账号，左侧是固定的业务分区（总览、登录与账号、连接与运行、消息与会话健康、配置、扩展能力、日志与诊断、调试动作、更新与备份、兼容后端）。Native 与 SnowLuma 只在**数据来源**和**少数提供方专属卡片**上不同。
2. **Native 是默认、正常、零前置的入口。** 没有 SnowLuma / SDK 时页面照常完整渲染；SnowLuma 只是「兼容后端」里的可选提供方，不在首屏探测链路、不阻塞、不产生红色错误。
3. **「配置意图」与「运行时生效」分开显示、分开操作。** 保存首选后端只写配置；真正切换是带影响预览、排空、健康检查、自动回滚的两阶段操作。**停止桥接 ≠ 退出 QQ 登录**，切换永不清理登录态。
4. **状态说实话。** 登录成功、连接可用、完整能力可用是三件事；「在线」不掩盖部分能力不可用，「发送超时」不等于「没发出去」。发送结果未知是独立状态，永不自动重发。
5. **风险动作靠流程，不靠弹窗疲劳。** 危险动作有具体对象、具体后果、明确按钮名；调试写操作、退群、踢人、批量操作需二次确认；普通聊天里的单条手动发送由「发送」按钮本身确认，不再多一层弹窗。所有敏感动作留审计（不含正文与凭据）。
6. **视觉完全交给 Astra 的主题 token。** 新页面不写 hex/rgb/字体/圆角/阴影常量；二维码与日志用高对比不透明内容面，不放在毛玻璃上。区分模式靠文字徽标 + 图标 + 形状，不靠颜色。

---

## 1. 现状、问题与术语

### 1.1 现状（只列与本设计有关的事实）

- `desktop/renderer/main.jsx` 固定三个顶层页签：`主页面`、`QQ 桥接`、`设置`；主页面顶部 `Pills` 读取 `/api/services`、`/api/mc/status`、`/api/app/modules`、`/api/desktop/snowluma/status`，其中包含 SnowLuma 的开关判定。设置页首次访问后保持挂载，用于保留未保存修改。
- `desktop/renderer/qq-bridge/backend-model.js` 的 `resolveBackendMode` 只要配置或运行时是 `llbot` / `external-onebot`，`externalActive` 就为真；此时 `qq-bridge.jsx` **完全不请求** SnowLuma 状态，只留后端切换面板与 8 个旧页签的折叠占位。
- `qq-bridge/model.js` 固定 8 个 `SUBTABS`：`overview, accounts, processes, logs, debug, settings, updates, webui`；其中 6 个受 SnowLuma 管理员登录门控（`GATED_TABS`）。`AuthGate` 文案已明确「SnowLuma 管理员登录 ≠ QQ 登录」。
- 现有后端 API 只有配置面：`GET/POST /dsh-surfcore/api/qq-backend`（保存只写配置、不重启）、`POST /dsh-surfcore/api/qq-backend/test`（只读探测 LLBot）。`runtime` 只含 `running/backendEffective/connected/login/error` 与能力失败摘要，不是完整的账号/登录状态。
- 现有失败规范：`{ok:false, code, error, hint}`；前端 `describeError` 归一成 `{code,title,error,hint,next}`，`ErrorBlock` 用 `role="alert"` 展示；写操作已有 `ConfirmButton` 原地确认。新设计沿用，不另造一套。
- 测试已经钉住了一批锚点（见第 7 节），其中「全 UI 不得出现扫码」「`QqBridgePage` 总是渲染 SnowLuma 8 页签」是**为旧前提写的**断言，加入 Native 时必须改写其作用域，而不是删除。

### 1.2 为什么不能直接在 8 个页签前加一个「Native」页签

- **功能割裂**：登录在 Native 页、日志/调试在 SnowLuma 8 页签，用户切一次后端就要换一套导航；同一件事两套术语、两套错误展示。
- **状态误导**：现有页签按 SnowLuma 管理员是否登录来门控；Native 没有「SnowLuma 管理员」，照搬会得到一片「去登录 SnowLuma」的错误引导。
- **切换危险**：现有后端选择是「保存即写入 `qq.backend`，提示去设置页重启」。它不检查在线账号、在途发送、登录二维码，也没有回滚路径；对 Native 生命周期是危险的。
- **准备动作污染首屏**：页面初始化时并行探测 SnowLuma，会让「零前置」的 Native 用户看到第三方依赖的错误或等待。

### 1.3 设计原则

1. **一个业务对象一套词**：账号、登录、连接、能力、发送结果、操作（operation）在三种后端下同名同义；提供方专有名词只出现在「兼容后端」和诊断详情里。
2. **先给下一步，再给原因**：每个异常状态都在原位回答「发生了什么 / 现在点什么 / 能不能重试」。
3. **事实来自服务端，草稿只在本地**：页面不把乐观状态当真相；轮询失败保留旧值但标记「可能已过期」。
4. **危险动作可预览、可取消、可回滚；不可回滚的直说不可回滚**。
5. **默认最小暴露**：凭据不回显；二维码是一次性登录凭据，不落盘、不进日志、不进审计；消息正文默认不进管理页。
6. **不新增依赖、不改 Astra 文件**：React、现有组件和原生 SVG/CSS 足够。

### 1.4 术语

| 术语 | 含义 |
| --- | --- |
| Native 后端 | SurfCore 自己提供 QQ 登录入口与账号/运行/凭据管理面的后端（`backend:"native"`）。底层协议引擎可插拔，UI 不假设具体引擎。是否达到「完整功能」由能力账本诚实回答，不靠文案宣称 |
| 兼容后端 | 用户可选的其他提供方：`legacy-snowluma`（SnowLuma）、`external-onebot` / LLBot。它们保留自己的安装、登录、管理方式，SurfCore 只做适配与统一管理面展示 |
| 首选后端 | 已保存到配置的 `qq.backend`；只表示「想用谁」 |
| 生效后端 | `runtime.backendEffective`；**页面一切状态、色彩、文案都以它为准** |
| 账号 | Native 下由 SurfCore 登录得到的 QQ 账号；兼容模式下由提供方报告。用服务端不透明 `accountId` 标识，UI 不拿 QQ 号当主键 |
| 运行时 | 当前生效后端对应的进程/连接集合。停止运行时不等于退出 QQ 账号 |
| 操作（operation） | 服务端持久化的长动作：切换后端、安装更新、恢复备份等。页面靠 `operationId` 轮询并在刷新/重进后重新接上 |
| 能力（capability） | 某个动作/任务在当前账号、当前后端、当前版本下是否可用。沿用引擎三态 `supported / unknown / unsupported`，UI 再叠加运行时可用性，不新造后端状态 |

---

## 2. 页面信息架构

### 2.1 三个顶层入口的分工

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ SurfCore-X 桌面控制台                    主页面 │ QQ 桥接 │ 设置    ◉ 刷新  │
├─────────────────────────────────────────────────────────────────────────────┤
│ 主页面：  [ QQ ● 在线 · 昵称 · 原生 ]  其他模块开关 …                        │
│           └─ 只读摘要 + 一个上下文动作（扫码登录/查看异常/打开账号）          │
│                                                                             │
│ QQ 桥接： (见 2.2，唯一做操作的地方)                                          │
│                                                                             │
│ 设置：    外观/个性化（Astra）等；不含 QQ 登录、后端切换、运行控制             │
│           提供「管理 QQ 登录 →」深链，不复制操作                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

| 入口 | 只放什么 | 绝不放什么 | 数据来源 |
| --- | --- | --- | --- |
| 主页面 QQ 状态条 | 当前生效后端的小徽标（原生 / 兼容 · X）、账号昵称（UIN 默认打码）、登录+连接合并的一句人话状态、最紧急动作、最近更新时间；异常时显示一条可点击的摘要 | 二维码、完整账号列表、配置表单、后端切换、停止/重启、管理员登录 | 新的提供方无关聚合读接口 `GET /dsh-surfcore/api/qq/overview`（输出摘要即可，不复用 SnowLuma 专用接口） |
| QQ 桥接页 | 全部账号、登录、运行、能力、配置、诊断、维护操作 | 其他模块业务（语音/表情发送入口等仍在原业务页，只做能力门控与跳回） | `/qq/*` 统一管理面 + `/qq-backend` 配置面；兼容专属高级页走 `/snowluma/*` |
| 设置 → 个性化 | 主题、亮/暗/系统、简约/亚克力/液态毛玻璃、字体、动效等 Astra 定义的一切 | QQ 运行态和凭据；把主题选择写进 QQ 配置 | 不属于本设计的接口；QQ 页只消费其 CSS 变量与 `data-*` 主题属性 |

**主页面快捷状态的具体规则**

- 文案由状态派生，不在前端拼后端错误：`未登录`（无账号）、`等待扫码`、`已扫码，请在手机确认`、`在线`、`部分能力可用`、`重连中（第 n 次）`、`需要重新登录`、`账号受限`、`服务未就绪`、`兼容后端不可用`。
- 只有一个主按钮，按「下一步」变化：`登录 QQ` / `查看二维码`（回到 QQ 页并恢复当前登录会话）/ `查看异常` / `立即重连` / `打开账号`。二维码本身**不放主页面**，避免一次性登录凭据出现在常驻摘要。
- 点状态条任意处进入 QQ 桥接页并定位到相关分区与账号；用一次性导航意图（例如 `focus=account:<id>&action=qr`）传递，不写全局持久状态。
- 主页面原有 `Pills` 里「QQ 桥接」开关在 Native 生效时以 `/qq/overview` 为准，不再用 SnowLuma 的 `running/external/needs-login` 反推。停止类操作若会中断在线服务，主页面开关也必须走同一确认流程；不能保留绕过确认的直接 toggle。**实施时需与模块注册表约定的数据源对齐**（见第 8 节未决 8）。

### 2.2 QQ 桥接页骨架

```
┌─ QQ 桥接 ─────────────────────────────────────────────────────────────────────┐
│ QQ  [原生]  vX.Y.Z（引擎 …）          当前账号 [头像首字 昵称 ▾]   ◉ 在线      │
│     ┌─ 仅当「保存的首选 ≠ 生效」：黄色横幅：已保存切换为原生，尚未应用 [应用] ┐ │
│     └─ 仅当生效为兼容后端：信息横幅：兼容模式 · SnowLuma（账号登录在官方 QQ）┘ │
│     └─ 仅当异常：顶部告警条：原因 + 下一步（与分区内同源，不重复刷屏）       ┘ │
├───────────────┬───────────────────────────────────────────────────────────────┤
│ 总览          │                                                               │
│ 登录与账号    │  当前分区标题 + 一句话职责                                     │
│ 连接与运行    │  ┌─────────────────────────────────────────────────────────┐   │
│ 消息与会话健康│  │ 分区内容（卡片 / 表格 / 表单，按角色分层）               │   │
│ 配置          │  └─────────────────────────────────────────────────────────┘   │
│ 扩展能力      │                                                               │
│ 日志与诊断    │  最近更新 12:30:44 · 每 5 秒 · 页面隐藏时暂停                  │
│ 调试动作      │                                                               │
│ 更新与备份    │                                                               │
│ 兼容后端      │                                                               │
└───────────────┴───────────────────────────────────────────────────────────────┘
```

- **顶部上下文条（全页常驻）**：生效后端徽标 + 版本；当前管理账号选择器（多账号时）；合并的账号状态；保存未应用提示；兼容模式说明；异常摘要。它是唯一展示「我现在到底在用哪个后端、哪个账号、是否在线」的地方，任何分区不得自造第二套状态文案。
- **左侧分区导航**：桌面宽屏为纵向导航；窄窗口退化为顶部可横向滚动的分区条 + 「更多」下拉，绝不挤成两行图标。语义用导航（`aria-current="page"`）或真正的 tab 组件二选一，不能半 tab 半按钮。`#qqbridge/<section>` 或等价的视图键可做深链（若应用暂不引入路由，至少保证主页面跳转能定位分区）。
- **右侧单任务面**：一次只显示一个分区；切换分区保留该分区的草稿但**离开前若有不安全操作（运行中切换、未保存配置）给出阻断提示**。不把 10 个分区堆成一页长滚动。
- **首屏**：顶部上下文条 + 总览。任何主要状态在 1 次点击内可到；扫码登录在 2 次点击内（`QQ 桥接` → `登录与账号` → `扫码登录`，或主页面状态条直达）。
- **门控消失**：原生分区没有「先登录 SnowLuma 管理员」。只有兼容专属高级控制台（旧 8 页签）才需要 SnowLuma 管理员认证，并在该嵌套区域内做 `AuthGate`。

### 2.3 十个分区

| # | 分区 id | 一句话职责 | 主要包含 | 明确不放 | 空/不可用态 |
| --- | --- | --- | --- | --- | --- |
| 1 | `overview` 总览 | 30 秒看懂「现在能不能用，下一步做什么」 | 账号卡片摘要；链路体检（引擎就绪 → QQ 已登录 → 事件连接 → 收包/发包正常）；能力摘要（可用/未验证/不可用/暂不可用计数）；今日发送结果摘要（含未知）；最近错误 3 条；版本/更新提醒；主要下一步按钮 | 完整配置、完整日志、原始动作清单、账号管理表单 | 无账号：引导「扫码登录」；服务未就绪：资源检查清单 + 重试；兼容不可用：明确是兼容提供方不可用，并给「切回原生」 |
| 2 | `account` 登录与账号 | 把 QQ 账号安全地登进来、管理、退出 | 当前账号状态卡；`扫码登录` / `重新登录`；账号列表（状态、默认发送账号标记、最近在线）；添加账号；切换管理对象；设为默认发送账号；退出登录；移除本地接入；重新扫码 | SnowLuma 管理员密码/TOTP（在兼容控制台）；密码登录（首版不做，避免多一种凭据）；账号注销（SurfCore 不代办） | 无账号：「还没有 QQ 账号」+ 扫码按钮 + 兼容说明；已掉线：「需要重新登录」；限制场景：原因+指引 |
| 3 | `runtime` 连接与运行 | 运行时的启停、重连与链路状态 | 引擎/版本/进程就绪；事件通道（WS/HTTP）状态与延迟；最近心跳；重连次数/下次重试时间；启动、停止、重启、立即重连；自动恢复策略；运行事件时间线（脱敏） | 退出登录、删除账号、后端选择（在「兼容后端」/顶栏） | 已停止：「启动运行时」；服务未就绪：安装/修复/重试（按 code）；兼容无此控制：说明由谁管理，给打开兼容控制台 |
| 4 | `messages` 消息与会话健康 | 收发是否正常、有没有卡住或结果不明 | 收包最近时间、事件缺口；发送队列（排队/发送中/已确认/失败/结果未知计数）；结果未知列表与「核对并标记」流程；速率/风控熔断状态；媒体上传下载近期失败；会话同步/历史补拉状态；本地存储占用摘要 | 聊天窗口、消息正文/图片预览、给任意人发消息的输入框（这些在聊天/调试里）；自动回复策略（在配置） | 无消息事件：正常空态（不要判故障）+「检查连接」；部分数据读不到：显示已读到部分 + 错误块 |
| 5 | `config` 配置 | 改对配置，并知道何时生效 | 全局设置与按账号设置；按 schema 渲染字段（显示当前值来源：默认/配置/只读锁定）；只提交改动；保存前 diff 预览；密钥只写不回显；保存结果三态：已即时生效 / 重连后生效 / 重启后生效；原值回滚 | 凭据查看/复制；SnowLuma 的 `onebot_<uin>.json` 全量字段（兼容模式走适配后的可编辑子集或跳兼容控制台） | 无账号时只显示全局设置并说明账号级设置在登录后出现；schema 读取失败：只读展示最后成功值并标过期 |
| 6 | `capabilities` 扩展能力 | 按用户任务说清楚「这里能做什么、还缺什么」 | 按领域分组的任务表：消息/媒体、群管理、好友与资料、表情、QZone、群文件/相册、语音等；每项状态（可用/未验证/不可用/暂不可用）、来源（声明/探测）、原因、下一步、最近验证时间；原始 action 名放在展开的「技术详情」；「重新探测」只读按钮 | 直接执行动作的表单（在调试动作或原业务页）；夸大全量兼容的进度条 | 无数据：「尚未探测」+ 探测按钮；全部未知：如实显示未知，不显示绿色 |
| 7 | `logs` 日志与诊断 | 出问题时能看清、能带走 | 日志级别/模块/账号/时间/关键字筛选；增量轮询或暂停；自动滚动开关；复制/导出（服务端先脱敏）；诊断检查（引擎、登录、连接、存储、媒体、最近错误）及「复制诊断报告」；请求/关联 id | 原始收发包、cookie/token/二维码内容、聊天正文原文级日志；浏览器控制台日志冒充产品日志 | 无日志：空态说明「尚无匹配日志」+ 清除筛选；读取失败：错误块 + 保留上次日志并标过期；导出中：进度/取消 |
| 8 | `debug` 调试动作 | 给开发者一条受控的、可审计的直达路径 | 按能力分组的动作列表；只读查询可直接执行；有副作用动作标红色风险级并需二次确认；参数 schema 校验；结果查看（JSON 可折叠、复制）；最近调用；取消进行中的调用；明确展示能力拒绝原因 | 自由文本 OneBot 广播台、批量脚本、硬编码隐藏动作名、无确认写动作、绕过能力门控的「强制发送」 | 当前后端不支持：禁用并给原因与「查看能力」；未知动作类型：禁用；调试功能总开关关闭：说明去哪开 |
| 9 | `updates` 更新与备份 | 升级、备份、恢复都有出口和回头路 | 当前版本/引擎版本/更新通道；检查更新（只读）；可用更新的说明、兼容要求、下载/校验/安装/重启进度；备份列表、创建备份（范围可选）、校验、恢复预览与恢复；回滚上一版本（若支持）；失败回滚结果 | 静默自动更新、自动重启、未经校验的包、备份里的 QQ 凭据/登录态、消息正文导出 | 后端不提供 managed 更新：不放假按钮，只展示版本与手动更新指引/提供方入口；无备份：「还没有备份」+ 创建 |
| 10 | `compat` 兼容后端 | 可选提供方的配置、可用性、切换；SnowLuma 旧控制台的入口 | 原生（默认）与兼容后端卡片；SnowLuma / LLBot 的安装/可达性/已测试状态；「切换后端…」两阶段向导；LLBot 现有向导（保留）；SnowLuma 专属高级入口（旧 8 页签：管理员登录、进程注入、官方 WebUI、系统设置等）；「切回原生」；旧 8 页签与新区块的映射说明 | 让兼容后端的缺失阻断原生入口；在 Native 生效时轮询 SnowLuma；把 SnowLuma EULA 同意强加给 Native 用户 | 未安装：中性说明「未检测到（可选），原生功能不受影响」+「重新检测」/手动选择目录；兼容不可用：「原生仍可用」+ 修复步骤 |

### 2.4 共用组件（设计层，不是要求照抄名字）

| 组件 | 职责 | 关键规则 |
| --- | --- | --- |
| `ModeBadge` | 显示生效后端类别 | 文字 + 图标 + 形状，不只靠颜色；Native 写「原生」，兼容写「兼容 · SnowLuma」（同样显示生效名称，不写「已切换」直到 apply 成功） |
| `AccountSwitcher` | 选择「我正在管理哪个账号」 | 只切视图，不停止/退出任何账号；只列服务端返回的账号；每一项带状态文字；键盘可选；`accountId` 稳定 |
| `NextActionCard` | 根据状态推导唯一主行动 | 输入必须包含 `retryable`、`blocked`、当前运行态；输出一个主按钮 + 至多一个次按钮；无动作时不要放禁用按钮占位 |
| `CapabilityGate` | 在业务页/调试里表达「后端不支持」 | 展示任务名、原因、`code/hint`、`查看能力`、可选「切换后端」；没有能力就不要让按钮看起来能点；已有 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY` 信封继续用 |
| `ConfirmDanger` | 危险动作确认 | 扩展现有 `ConfirmButton` 的模式：`role="alertdialog"`、默认焦点在取消、Escape 取消、说明具体对象与不可逆后果、按钮用动词（「退出登录」「停止桥接」），不用「确定」；失败时内联错误且**不关闭对话框**，保留可重试 |
| `OperationProgress` | 长操作进度 | 显示服务端步骤与当前步；不伪造进度百分比；断线/刷新后凭 operationId 接回；终态前不宣布成功 |
| `LastUpdated` | 数据新鲜度 | 成功更新时间、是否正在轮询/已暂停、陈旧警告；任何轮询失败都把「实时」降级为「可能已过期」，不能继续显示成刚确认的在线 |
| `ErrorBlock` | 失败可见 | 沿用 `widgets.jsx`：标题 + code + 可读说明 + hint + 下一步 + 可选重试；`role="alert"`；重试只在 `retryable` 为真时出现；不要另写 toast-only 的失败路径 |

### 2.5 SnowLuma 兼容如何不割裂

**统一壳 + 提供方插槽**：10 个分区始终存在；每个分区向当前生效后端的适配器要一个标准 view-model；适配器缺字段时返回「此提供方未报告」而不是报错或编造。提供方专属操作以带标签的卡片或「打开兼容控制台」出现，**不复制主流程**。

旧 8 页签保留在「兼容后端 → SnowLuma 高级控制台」内，**不是**第二套主导航：

| 旧 SnowLuma 页签 | 在统一壳中的主位置 | 保留原因 / 注意 |
| --- | --- | --- |
| 总览 | `overview` + `runtime` | 旧总览的启动/停止/管理员登录收进兼容控制台；统一总览只读 |
| 账号配置 | `account`（账号列表）+ `config`（可编辑子集）+ 兼容控制台（完整 OneBot 端点、token） | 原生与 SnowLuma 账号来源不同：兼容账号是 QQ 客户端里已登录的账号，不是 SurfCore 扫码得到的；`account` 在兼容模式显示只读说明「由 SnowLuma 接入的 QQ 账号」，不出现假扫码按钮 |
| 进程注入 | `runtime`（状态摘要）+ 兼容控制台（加载/卸载，确认） | 卸载 hook 会断开该账号的所有 OneBot 连接，风险按危险动作处理；原生用户看不到这个概念 |
| 日志 | `logs`（统一日志 + 兼容日志入口/聚合时明确来源） | 保留旧日志筛选和导出；兼容日志用 `source:"snowluma"` 标记，不与 Native 日志混成无法分辨的一锅 |
| 调试 | `debug`（统一动作视图，按提供方能力门控）+ 兼容控制台（旧完整调试台） | 旧调试台有写动作与原始动作；仍保持只读/写分级与确认 |
| 系统设置 | `compat`/`config` 的兼容专属区 + 兼容控制台 | 改密/TOTP/TLS/官方更新仍是 SnowLuma 的事，SurfCore 不代做也不假装可点 |
| 更新与备份 | `updates` 显示 SnowLuma 的只读检查结果或提供方入口 | SnowLuma 的更新/备份导入导出仍由它自己负责；不要在统一按钮下偷偷代理 |
| 官方 WebUI | `compat` 的「打开 SnowLuma 控制台」 | 保留现有 `snowlumaEmbed` 与系统浏览器降级；只作为兼容高级入口 |

**兼容模式的声明**：顶部常驻信息横幅「兼容模式 · SnowLuma。QQ 登录在官方 QQ 客户端完成；原生扫码登录在此模式不可用。」并给「切回原生…」/「查看区别」。横幅是信息不是错误；只有当兼容后端真的不可用时才升级为警告。**原生模式不出现 SnowLuma 字样**（除「兼容后端」导航项和错误里的可选恢复建议）。

---

## 3. 关键用户旅程

状态图（账号/运行时，简化）：

```
无账号 ──扫码登录──▶ 登录中 ──▶ 已登录·连接中 ──▶ 在线（可用/部分可用）
                       │ 失败/过期/取消                    │
                       ▼                                  ├─▶ 重连中 ──成功──▶ 在线
                   （留在登录流程）                        ├─▶ 降级（部分能力/需验证）
                                                          ├─▶ 需要重新登录 ──▶ 登录中
                                                          └─▶ 账号受限（停止自动写重试；只读诊断）
```

### 3.1 首次安装打开（J0）

| 步骤 | 界面 | 明确下一步 |
| --- | --- | --- |
| 打开 QQ 桥接 | 顶部上下文条先出「正在读取…」骨架（不是空白，也不是 Native 失败）；不请求 SnowLuma 管理员接口 | 等首包 |
| 首包成功：无任何后端/无账号 | 总览空态：标题「登录 QQ 后，这里会显示在线状态与能力」；主按钮「扫码登录」；次按钮「了解兼容后端」；一小条「原生后端随 SurfCore 提供，无需安装 SnowLuma」只在事实成立时显示 | 「扫码登录」→ 登录与账号 → 创建二维码 |
| 首包成功：Native 已配置但未就绪 | 资源检查清单：原生引擎（未就绪/版本/缺失原因）、配置可读、存储可写；主按钮按 code（重试 / 修复指引 / 切换兼容） | 修好第一项；不把「去安装 SnowLuma」作为唯一出路 |
| 首包失败 | 分区级 `ErrorBlock`（`QQ_OVERVIEW_READ_FAILED` 等），保留页面头与重试；不自动跳到兼容后端 | 「重试」；可展开诊断报告 |
| 用户点登录 | 若还需同意匿名/许可类条款：用 SurfCore 自己的一份简短确认卡（不捆绑 SnowLuma EULA）；否则直接请求二维码 | 「生成二维码」/「我已阅读并继续」 |

**空态与失败要分开**：没有任何账号不是错误，不用红色；服务未就绪也不是「空」，不能显示「去登录」诱导必然失败。

### 3.2 扫码登录状态机（J1）

进入方式：`登录与账号 → 扫码登录`、主页面「登录 QQ」、或「重新登录」/「添加账号」。同一账号同时只能有一个未结束的二维码会话；再次点击「刷新二维码」时先作废旧码再建新码，新码未成功前不显示旧码。

| UI 状态（规范名） | 触发 / 服务端状态 | 界面 | 屏幕阅读器/提示 | 下一步与重试 |
| --- | --- | --- | --- | --- |
| `requesting` | 点击后，POST 创建中 | 二维码区域骨架 +「正在生成二维码…」，按钮禁用防重复 | `aria-busy`；不要反复播报 | 等待；超时按失败处理 |
| `waiting_scan` | 服务端 `waiting`；有有效二维码 | 高对比二维码（不叠在毛玻璃上，带 8px 以上静区）；文字「打开手机 QQ 扫一扫」；剩余时间（文字 + 进度，不用颜色 solely）；「刷新二维码」「取消」 | 二维码 `alt="QQ 登录二维码"`；不朗读二维码载荷；剩余时间只做里程碑播报 | 等手机扫码；可刷新（受服务端频率限制）；可取消 |
| `scanned` | 服务端 `scanned`（已扫码待确认） | 二维码变淡/覆盖对勾图标 + 文案「已扫码，请在手机 QQ 上确认登录」；保留「取消」 | `role="status" aria-live="polite"` 播报一次；不每秒播报 | 唯一等待手机确认；**不提供**「我已确认」按钮，确认只能发生在手机 QQ |
| `confirming` | 服务端已收到确认、正在完成登录（如有） |「已确认，正在登录…」进度；二维码不可再扫 | 播报一次 | 等结果；不要重新生成 |
| `online`（终态） | 服务端账号进入已登录；随后检查连接 | 成功卡：昵称 + 打码 QQ 号 +「已登录，正在建立连接…」；新账号出现在列表并成为当前管理账号；关闭二维码区域 | 成功提示 `role="status"` 一次 | 若连接未就绪，进入账号卡片的「连接中/降级」，不是重新扫码 |
| `expired`（终态） | 服务端 `expired`，码已不可用 | 覆盖二维码（隐藏或强遮罩），文案「二维码已过期」；只保留「刷新二维码」；不自动无限刷新 | 播报一次过期 | 「刷新二维码」（`retryable:true`，生成新码）；旧码绝不重用 |
| `cancelled`（终态） | 用户取消或切换账号 | 回到未开始状态 + 一条轻提示「已取消」 | 不报错 | 可重新开始；离开前必须调用服务端 cancel |
| `failed`（终态） | 服务端 `failed` | 二维码区域替换为 `ErrorBlock`：原因 + `code` + `hint`；按 `retryable` 决定是否出现「重试」；有 `retryAfterMs` 时显示等待时间并禁用按钮 | `role="alert"` | 仅 `retryable && !blocked` 显示重试；若需手机 QQ 完成验证/风控，给「去手机 QQ 处理」类可行动文案，不催连续重试 |

**错误 code / hint / 可重试性**（建议码；接入真实引擎时映射，不按中文文案分支）：

| code | 场景 | hint 要点 | retryable | 备注 |
| --- | --- | --- | --- | --- |
| `QQ_LOGIN_QR_CREATE_FAILED` | 创建二维码失败（本地引擎未就绪/网络） | 说清失败在申请二维码；修引擎或重试 | 视情况；引擎未就绪为 false 并给修复入口 | 不能进入 waiting 假装展示空码 |
| `QQ_LOGIN_QR_EXPIRED` | 过期（更多是状态而非错误） | 刷新二维码，旧码已失效 | true（生成新码） | UI 用 `expired` 状态，不一定是 `ok:false` |
| `QQ_LOGIN_QR_RATE_LIMITED` | 刷新过快或服务端限流 | 等待 N 秒后再刷新 | true（带 `retryAfterMs`） | 前端在倒计时内禁用；不循环请求 |
| `QQ_LOGIN_FAILED` | 登录流程失败，无更具体分类 | 重新生成二维码；若反复失败查看诊断 | true，但连续 2 次失败后建议先看诊断 | 失败原因不得包含二维码/令牌 |
| `QQ_LOGIN_RISK_CONTROL` | 风控/需要验证 | 到手机 QQ 完成安全验证，稍后再试；不要重复刷新 | false（自动）；处理后可人工再试 | `blocked:true`；页面顶部出现受限横幅；保留只读诊断 |
| `QQ_LOGIN_CANCELLED` | 手机端或用户取消 | 可重新扫码 | true | 用户点取消不当错误弹窗 |
| `QQ_LOGIN_UNSUPPORTED` | 当前后端不支持 SurfCore 扫码（如生效的是 SnowLuma） | 说明账号登录由该提供方/官方 QQ 客户端完成；给兼容控制台入口 | false | 不应在 Native 正常状态出现；用于防御性渲染 |
| `QQ_LOGIN_ALREADY_RUNNING` | 重复创建 | 显示已有会话 | true（但 UI 直接复用现有会话） | |

**通用约束**

- 二维码只作为一次性登录凭据：不进 localStorage/sessionStorage、不进 URL、不进日志/错误文本/诊断报告/审计；服务端只在创建/刷新返回，过期或取消后清掉；轮询响应不再重复大图（除非刷新）。前端用同源图片/数据渲染，不用 `dangerouslySetInnerHTML` 注入未净化内容。
- 轮询仅在登录面板可见且页面可见时进行（建议 `waiting` 1.5 秒、`scanned` 1.5 秒，服务端可下发 `pollAfterMs` 覆盖）；`online/expired/cancelled/failed` 立即停；组件卸载、切分区、切账号都取消或暂停，但**不能只停轮询不取消服务端会话**（继续保留二维码会让旧码持续可扫）。
- 关闭登录面板不是取消；要明确给「取消」；点「取消」/关闭都要调 cancel。页面隐藏超过阈值回来先拉一次状态，可能已经过期。
- 同一账号重新登录（已在线时）必须确认「会断开当前连接，重新登录完成后恢复」；旧登录态不在确认前清除。

### 3.3 账号上线（J2）

| 观察项 | UI | 说明 |
| --- | --- | --- |
| 登录成功 ≠ 可以收发 | 账号卡先「已登录 · 正在连接」，事件通道与首次心跳通过后才显示「在线」；超时进入 `degraded` 并说明缺哪段 | 三个事实分开：`loginState`（logged_out / logging_in / logged_in / expired）、`connectionState`（connecting / connected / reconnecting / offline）、`availability`（full / partial / blocked） |
| 部分能力 | 头部写「在线 · 部分能力可用（2 项未验证）」；总览显示摘要；不把整页变红 | 能力缺失是正常降级，不是故障；写动作控件在对应业务页/调试中按能力禁用 |
| 首次同步 | 「正在同步账号资料 / 会话 / 表情目录…」逐项，每项有成功/失败/跳过；失败项给重试，不阻塞已可用能力 | 若同步较久，给「跳过并先进入」选项（若后端允许） |
| 上线后引导 | 1–3 条可关闭的下一步：「设为默认发送账号」「看看当前可用能力」「去配置自动回复」 | 不弹连环 modal；引导状态只存在本地，不进审计 |

### 3.4 收发消息与媒体（J3）

管理页**不是聊天页**。这里展示健康度和失败闭环，真正的对话发生在其业务页/调试页。

| 场景 | UI 状态 | 下一步 / 重试规则 |
| --- | --- | --- |
| 发送中 | `sending`（服务端回执已有 attemptId） | 等；不重复点击；按钮禁用直到有结果 |
| 已确认 | `sent`，最近结果计数 +1 | 无需操作 |
| 明确失败（未出站/被拒绝） | `failed`，code/hint；如 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`（409，能力不够）、参数错、限流、连接断开且未写入 | 能力问题→「查看能力/切换后端」不可重试；临时错误→按 hint 重试；限流→按 `retryAfterMs` 等待 |
| 发送结果未知 | `unknown`（例如写入后等回执超时/连接中断） | **绝不自动重发**；文案「发送结果未知，消息可能已经发出。请先在聊天记录确认，再决定是否重发。」提供「查看发送详情」「我已在客户端确认：已发出/未发出（仅更新本地记录）」。用户在普通聊天再次手动发送前，若同一会话有未知记录，给一次明确确认「上次结果未知，继续可能重复」 |
| 媒体上传/下载 | `uploading`/`downloading` 进度与大小；失败按 code（不支持、过大、网络、转码失败） | 失败可重试仅限幂等上传/下载；消息若已出站，不整体自动重发（避免重复文本/图片）；只允许重试未完成的附件部分（后端若支持） |
| 收包中断 | 事件流断开→ `degraded`，显示「最近收包：xx 秒前」；重连后显示「重连成功；断线期间 N 个事件可能未收到」并给「重新同步」 | 重连本身自动；补拉失败显示失败原因，不谎称完整；不能自动重放已处理事件 |
| 风控/限流 | 顶部受限横幅 + 倒计时；写动作区显示原因；只读查询仍可用 | 按 `blocked`/`retryAfterMs`；不自动重试写动作 |

**发送结果的数据原则**：服务端持久化发送账本（至少保留最近 N 条与未决项），每个发送有 `attemptId`、状态、`outcome`（`sent`/`failed`/`unknown`）、`retryable`、`errorCode`；前端只展示服务端判定。前端发起的写动作带 `clientRequestId` 让「网络超时但服务端已收到」可幂等查回；**未知的客户端请求不能简单重放**，先查结果。

### 3.5 群管理与扩展能力（J4）

- 入口在各自业务页（群管理面板、QZone、表情、语音等）；它们执行前通过能力门控读取 `/qq/capabilities` 或运行时摘要。不支持的项：控件禁用并显示 `CapabilityGate`（原因、下一步、查看能力），或按产品决定隐藏整个入口——管理页内仍能查到「为什么没有」。
- 危险程度分级（跨全产品一致）：`set_group_leave`（退群）、`set_group_kick`/批量踢人、解除/开启全员禁言、设置管理员、删除群文件/相册/动态、删除自定义表情、发动态/评论等对外可见动作 → **二次确认**；一次普通聊天发送、标记已读、拉取历史 → 不需额外弹窗（按钮本身即意图）。
- 确认框至少包含：动作动词、目标（群名/成员昵称+打码号/文件名）、范围与数量、是否不可撤销、失败会怎样。退群/批量踢人/清空数据用输入目标名或确认短语的最高级确认（服务端生成的 `confirmPhrase`，不是前端自定义常量）；单条踢人用普通危险确认即可，避免每次都要打字。
- 群管理 24 个动作中 `set_group_anonymous` / `set_group_anonymous_ban` 等占位实现不能显示为「已支持」；能力账本必须按真实结果标注 unknown/unsupported。对已发生过写操作的响应，若结果是 `unknown`，按 J6 处理。
- 高危动作必须以服务端返回的 `auditId` 或 `requestId` 关联；审计不含消息正文、群文件内容。

### 3.6 断线重连、账号切换、多账号（J5）

| 场景 | 状态与 UI | 下一步 |
| --- | --- | --- |
| 普通断线 | `reconnecting`：已尝试 n 次、下次重试倒计时、上次在线时间；顶部仍显示账号但降级；旧数据标「可能已过期」 | 自动退避重试；「立即重连」可手动插队；成功后显示一条时间线事件 |
| 认证过期 | 自动重试停止，状态 `needs_relogin`：原因「登录态已失效」 | 「重新扫码登录」；不要无限重连消耗风控额度 |
| 连续网络失败 | 显示尝试次数和最后一次错误 code/hint；超过上限后停止自动重试并给「立即重连」「查看日志」 | 手动重试；每次手动后重新给额度并在 UI 显示 |
| 管理账号切换 | 账号选择器只变「当前管理对象」，顶部账号和信息随之切换；其他账号继续运行；不弹确认 | 切换分区时为该账号分别保留草稿；不要把 A 账号的未保存配置显示成 B 账号的配置 |
| 添加第二个账号 | 当前账号保持在线；新扫码面板标「添加账号」；成功后切换查看新账号并给「已添加，当前账号仍在线」提示 | 可切回原账号；不自动更改默认发送账号 |
| 设为默认发送账号 | 需确认（影响后续自动发送路由）；确认框列出现在默认与未来默认；服务端原子切换，失败保持原值 | 保存后回读校验；未知路由失败要给 code/hint |
| 退出登录 | 危险确认：列出影响（该账号不再收发、自动回复/定时发送将暂停），说明「不会删除历史和配置」；停止该账号运行时并清服务端会话；成功后卡片变未登录 | 成功后主按钮「重新登录」；失败保留登录态并显示错误（不能先本地假装已退出） |
| 移除本地账号 | 与退出登录分开，仅删除 SurfCore 对该账号的接入与本地绑定；确认里说清是否保留本地消息/媒体（按产品选择并写清）；有未决 `unknown` 发送时阻止或要求高级确认 | 可重新添加；**不提供**注销 QQ 账号 |
| 多账号冲突 | 多个账号同时触发二维码：按账号分开 session；同一账号再次发起返回已有会话；UI 不混用二维码 | 关闭某个面板只取消对应会话 |

### 3.7 误操作、风控与「发送结果未知」（J6）

- **误操作防线**：危险按钮不与安全按钮挨着；默认焦点在取消；Escape 取消只对非不可逆流程生效；操作进行中按钮显示进行时并防重复；失败不关闭确认框。可撤回的配置保存成功后可「撤销本次修改」（生成反向补丁，仍需回读验证）；踢人、退群、删除消息/动态等对外动作**不承诺撤销**，不显示假「撤销」。
- **风控**：`QQ_ACCOUNT_RESTRICTED` / `QQ_LOGIN_RISK_CONTROL` / `QQ_SEND_RATE_LIMITED` 等归为受限状态。页面顶部持续横幅（不是三秒 toast）：状态、原因、到何时、现在能做什么（完成验证/等待）。停止自动写重试；保留只读能力（看日志、导出诊断）。解除后自动恢复需服务端信号，不由前端倒计时到点就自行判定解除。
- **发送结果未知**：`unknown` 是单独的橙色/警示状态，文案与「失败」不同；不允许全局「重试全部失败消息」。在「消息与会话健康」提供未决列表，直到用户核对或服务端补回回执。用户标记只影响本地展示，不伪造 QQ 回执。
- **任何失败至少在一个位置可见**：当前操作附近（内联）+ 可选的顶部摘要；不只 `console.log`、不只 toast 消失。
- **错误形状**：`{ok:false, code, error, hint, retryable, retryAfterMs?, blocked?, outcome?, requestId?, auditId?}`。`error` 人读、`hint` 必须非空可行动；前端按 `code/retryable/blocked/outcome` 分支，不匹配中文。`outcome:"unknown"` 时 `retryable` 必须为 false（自动重试）；`blocked:true` 不出现重试按钮。

### 3.8 更新、备份、恢复（J7）

**更新（只有后端真的支持 managed update 才显示操作）**

| 阶段 | 状态/UI | 下一步 / 失败规则 |
| --- | --- | --- |
| 检查 | 手动「检查更新」或页面打开时低频检查；显示当前版本、通道、最近检查时间 | 失败 `QQ_UPDATE_CHECK_FAILED`（网络/源不可达）：重试或切换自定义源；不影响当前使用 |
| 有更新 | 版本、日期、更新说明链接、大小、兼容要求（如 QQ/引擎版本）、是否需重启；「下载更新」 | 「稍后」可关闭；在线发送中提醒选空闲时段 |
| 下载/校验 | 进度、已下载/总量、可暂停/取消（若支持）；校验状态 | 下载失败可重试；**校验失败不重试同一包**：`QQ_UPDATE_VERIFY_FAILED` 提示重新下载/反馈，保留当前版本 |
| 安装/重启 | 确认：会短暂断线、在途发送处理（排空）、预计时间；不可在未知发送未核对时强行进行除非明确确认 | 失败：若可回滚自动恢复上一版本并显示「已回退」；否则显示当前可用状态与手动修复入口 |
| 完成后 | 显示新版本、健康检查结果；若某账号需要重新登录，明确说明 | 可查看变更；失败可见，不只刷新页面 |

**备份/恢复**

| 阶段 | 状态/UI | 规则 |
| --- | --- | --- |
| 创建 | 选择范围：默认「设置与偏好」；可选「会话与消息存档」（若后端支持）；**永不包含** QQ 密码、token、cookie、登录会话、二维码；显示将包含项、大小、存放位置（用户可读路径，不暴露系统敏感目录） | 生成中给进度/可取消；成功给文件名、时间、校验和（可选）；`QQ_BACKUP_CREATE_FAILED` 要说明磁盘/权限 |
| 列表/校验 | 每条：时间、范围、版本、大小、校验状态；可删除（确认，不可恢复） | 损坏文件标红并可删除；不可用于恢复 |
| 恢复前预览 | 选文件→校验→显示 schema/版本、创建时间、将恢复什么、与当前差异、**恢复前自动备份**；版本过新给「先升级应用」 | 校验失败不可重试同一文件；可换文件 |
| 恢复执行 | 确认（在线账号会被短暂停止？按实际实现说明）；先创建 pre-restore 备份→停止相关运行时/拒收新任务→应用→校验→启动→健康检查 | 恢复中不显示假进度；页面重进凭 operationId 接回；在途发送先排空/按未知处理 |
| 恢复失败 | 自动回滚到 pre-restore 备份，显示 `QQ_RESTORE_FAILED_ROLLED_BACK`；若回滚也失败，显示最高级告警与两个恢复入口（重试恢复/从备份恢复），保留日志与诊断 | 恢复后凭据不回来是预期：QQ 登录态需重新扫码，提示不要写成失败 |

---

## 4. 原生 vs 兼容：视觉区分与切换安全

### 4.1 模式识别（不靠颜色）

| 维度 | 原生（生效） | 兼容 · SnowLuma / LLBot（生效） |
| --- | --- | --- |
| 顶栏徽标 | 小号中性徽标，文字「原生」，图标（内联 SVG），可附版本 | 徽标文字「兼容 · SnowLuma」或「兼容 · LLBot」，图标 + 更明显的形状（如双线边框/斜纹端点，由 Astra token 实现） |
| 页面横幅 | 无 | 顶部常驻信息横幅：当前提供方、账号登录在哪完成、原生扫码登录不可用；操作「查看区别」「切回原生…」 |
| 分区内容 | Native 控件；不出现 SnowLuma 术语 | 同一分区显示适配后的只读/可用部分；提供方专属操作集中到「兼容后端 → 高级控制台」；不出现可点的假扫码按钮 |
| 总览主行动 | 由 Native 状态推导 | 若兼容可用：日常仍用统一分区；提供方维护操作去兼容控制台。若不可用：「切回原生」/修复入口 |
| 文案 | 不出现 SnowLuma | 每处提账号都说「由 SnowLuma 接入的 QQ 账号」，不简称成「已登录」让人误以为可通过 SurfCore 重新扫码 |

**区分必须三重编码**：文字 + 图标/形状 + 位置（徽标与横幅），颜色只做辅助。高对比、色盲、灰度截屏下仍可辨。不要用大面积红色表示「兼容模式」（它不是错误）；不要用不同布局把它做成两个产品。

### 4.2 保存、应用与切换：三件事

1. **保存首选后端**（现有 `POST /qq-backend` 的语义，必须保持）：只写 `qq.backend`，**不**停止/启动、不注销、不改运行态。成功后若 `configured !== effective`，顶部显示「已保存切换为 X，尚未应用」+「应用更改」+「撤销选择」。绝不把当前运行状态染成新后端的颜色。
2. **应用切换**：真正的运行时切换，走 4.3 的两阶段流程。后端不可用（未安装、探测失败、当前不支持）时在计划阶段阻止普通用户继续；只允许在修复并测试通过后切换。
3. **停止/重启运行时、退出登录、删除账号**：各自独立动作，不藏在切换后端里。**任何后端切换都不调用退出登录、不清 Cookie/凭据、不删除历史与配置**。停止桥接只停止收发与事件通道，QQ 客户端（SnowLuma 依赖的官方 QQ）保持原样；Native 登录会话由服务端安全存储，切走再切回是重新连接，若会话已过期才提示重新扫码。

### 4.3 切换向导（从「兼容后端」或顶部未应用横幅进入）

```
[1 比较] → [2 排空与阻碍] → [3 确认] → [4 执行中(operationId)] → [5 结果 / 回滚]
```

| 步骤 | 内容 | 安全要求 |
| --- | --- | --- |
| 1 比较 | 当前生效 → 目标；目标可用性/版本/核心能力摘要；列出受影响的在线账号（不显示凭据）；说明哪些保留（QQ 登录态、配置、历史、备份）与哪些会短暂不可用（收发、自动回复、定时发送） | 目标未就绪时主按钮为「去修复/测试目标」，不显示可点的「开始切换」；切换按钮不是 toggle，不会一拨就生效 |
| 2 排空 | 调 `POST /qq-backend/switch/plan`；服务端返回 `blockers[]`/`warnings[]`：有二维码登录、有在途发送、有发送结果未知、有未保存配置、有未完成的更新/恢复操作等。页面逐项给解决入口（取消二维码、等发送完成、去核对未知、保存/放弃草稿） | 有 blocker 时不能继续；未知发送若仍要强制继续，必须二次确认并写明「这些发送的结果可能永远无法确认」；重启/停止中不允许切换 |
| 3 确认 | 危险确认：显示影响账号数、是否短暂断线、不会退出登录、回滚方式；主按钮「开始切换到 X」（不写「确定」）；默认焦点取消 | 计划有有效期（如 2 分钟）和 `planId`，过期重新生成；确认发送 `planId + clientRequestId`，重复提交返回同一 operation，不重复执行 |
| 4 执行 | 新建操作：停止接收新任务 → 等待在途（有截止时间）→ 停止旧运行时 → 启动目标 → 健康检查 → 提交生效。显示服务端步骤与当前步；可暂时关闭对话框，顶部横幅保留「切换中」并可从总览点回 | 操作在服务端继续，页面刷新/切页不丢；不显示假百分比；期间相关写操作禁用并说明原因；不允许再发起第二个切换/恢复 |
| 5 成功 | 生效后端徽标更新、账号列表刷新为目标后端真实状态；横幅消失；给结果时间线 | **只有健康检查通过并提交后才算成功**；目标「已启动但账号未登录」不算切换成功，但可以算「已切换，待登录」——文案必须区分 |
| 失败且未动旧后端 | 「切换未开始 / 已取消」，旧后端继续正常；原样保留错误 code/hint；可重试（若 retryable） | 不制造中断 |
| 失败且目标启动失败，自动回滚旧后端成功 | 「切换到 X 失败，已恢复 <旧后端>」+ 原因 + 下一步；核对旧账号确实恢复在线；刷新数据 | 失败必须可见，不能静默留在旧后端让用户误以为切换成功；允许重试（仅 retryable） |
| 回滚也失败 | 最高级、持续告警：没有后端在正常运行；主按钮「重试恢复原后端」；次按钮「重试启动目标」「打开日志与诊断」「复制诊断报告」；不要自动无限循环 | 不隐藏错误；先恢复服务而不是解释；记录两个失败原因；必要时给手动步骤 |

**服务端契约（建议）**

- `POST /dsh-surfcore/api/qq-backend/switch/plan` → `{ok:true, data:{planId, expiresAt, from, to, blockers[], warnings[], effects, requiresPhrase?}}`；只读计算，不改变运行态。
- `POST /dsh-surfcore/api/qq-backend/switch/commit` `{planId, clientRequestId, confirmPhrase?}` → `{ok:true, data:{operationId}}`；幂等键使重复点击不二次切换。
- `GET /dsh-surfcore/api/qq/operations/:operationId` → 步骤/状态/结果/错误/`rollback` 信息（见 5.3）。只有在客户端传了旧 `expectedRevision`/`baseGeneration` 且已变化时返回冲突，不盲目覆盖。
- 切换由服务端编排，**不由渲染层依次发 stop/start 拼出来**（页面会被关、会超时）。没有编排能力时，首版只能做「保存首选 + 明确提示手动重启」，不能把裸重启按钮伪装成安全切换。

### 4.4 没有 SnowLuma / SDK 的体验

- QQ 桥接首屏**不请求** SnowLuma 接口，不因检测不到而显示任何错误或空白；默认后端为 Native，入口即是扫码。
- 「兼容后端」分区才按需调用提供方检测（建议带短超时、失败不重试轰炸）；未检测到时卡片用中性文案「未检测到 SnowLuma（可选）。原生 QQ 不受影响。」操作：「重新检测」「手动选择安装目录（仅兼容）」。Native 的任何错误 hint 都不能把「安装 SnowLuma」当唯一出路。
- 原生引擎缺失/未启用（如果首版确实存在交付空窗）：页面仍正常渲染壳与空态；显示具体原因（未安装/未启用/平台不支持）+ 重试/修复指引；不制造可点击的扫码按钮；兼容后端若可用作为替代提供入口，但不是默认叙事。
- 渲染层不静态 import SnowLuma 专属模块以致加载失败；所有 `/snowluma/*` 调用只发生在兼容 UI 激活或用户打开兼容分区时。这是可测试的约束（见 7.3）。
- 「零前置」指用户无需安装 SnowLuma 或外部预设；如果 Native 仍需 SurfCore 随包提供的引擎，页面不得让用户自己去找它。事实以最终打包为准，不在 UI 先宣称。

---

## 5. 状态模型与数据契约

### 5.1 分层

| 层 | 拥有者 | 内容 | 持久化 |
| --- | --- | --- | --- |
| 服务端运行态 | 后端适配器 | 生效后端、运行时、账号、登录会话、能力、发送账本、健康、操作、审计 | 服务端；凭据按后端安全存储；前端从不接收 |
| 服务端配置态 | `/qq-backend`、`/qq/config` | 首选后端、非秘密配置、密钥配置状态（仅布尔/掩码） | `config.json` 等由后端原子写；前端只见脱敏值 |
| 客户端草稿 | 渲染层 | 配置表单未保存改动、筛选条件、当前分区/账号、打开的对话框 | 表单草稿仅在内存；离开需提示；**不**把未保存草稿写到 localStorage 当配置 |
| 客户端 UI state | 渲染层 reducer | 见 5.2 | 仅可持久化非敏感偏好：上次分区、每后端最近账号 id、日志级别（带 schema 版本）；二维码/日志/错误详情一律不持久化 |
| 布局状态 | 现有 `desktop/ui-state` | 桌面主页面卡片布局 | **不**往其中塞 QQ 运行态/凭据/二维码；QQ 页偏好归自己的本地存储或同接口的独立命名空间（需评估大小，不与布局写竞争） |

### 5.2 客户端 UI state（建议 reducer 形状）

```js
ui = {
  boot: 'loading' | 'ready' | 'error',
  effectiveBackend: null | { id, kind: 'native' | 'compat', label, version },
  preferredBackend: null,
  activeSection: 'overview',            // 10 选 1
  accountId: null,                      // 当前管理对象；不用于权限
  resources: {                          // 每个只读资源一份
    overview: { status: 'idle'|'loading'|'ok'|'stale'|'error', data, error, updatedAt },
    capabilities: {...}, health: {...}, logs: {...}, operations: {...}
  },
  qr: null | {                          // 只在登录面板可见时存在
    phase: 'requesting'|'waiting_scan'|'scanned'|'confirming'|'expired'|'failed'|'cancelled',
    qrId, image, expiresAt, scannedAt, code, hint, retryAfterMs, retryable
  },
  confirm: null | { kind, title, target, consequences, confirmLabel, planId, phrase },
  operationId: null,                    // 重新进入后可恢复
  drafts: { /* 配置草稿，按 scope+accountId 隔离 */ },
  dialog: null | { type, payload },
}
```

**派生规则（纯函数，单测）**

- `deriveHeader(overview)`：只由**生效**后端、`loginState`、`connectionState`、`availability`、`risk` 派生文字与严重级；`preferredBackend !== effectiveBackend` 单独产出「未应用」提示，不改变主状态。
- `qrReducer(prev, serverState)`：服务端状态是唯一真相；`expired` 后永远不保留可扫 `image`（设为 null 或加遮罩并禁用）；收到 `online` 后清空 `qrId/image`；任何错误状态都停轮询（由 effect 依据 `pollAfterMs`/终态推导，不把轮询放在 reducer 副作用里）。
- `nextAction(state)`：返回至多一个主动作；`blocked` 状态不能返回「重试」；`retryable:false` 不返回重试；没有问题时返回 `null`。
- `resourceFailure(prev, error)`：保留 `prev.data` 但 status=`stale`，记录 error；页面必须同时展示错误与「数据可能已过期」，不得继续用「在线（刚刚）」。
- `pollPlan(activeSection, visibility, document.hidden)`：决定这次是否轮询、间隔多久；统一下发 `pollAfterMs`。页面隐藏、二维码关闭、离开分区、正在展示不可打断的确认框时暂停。

### 5.3 建议接口清单（全部为新增建议；`/qq-backend` 是扩展现有）

统一约定：同源、仅回环 Host（沿用现有 `sameOrigin`/回环约束）；`Cache-Control: no-store`；成功 `{ok:true, data}`（`/qq-backend` 保持现有平铺结构以兼容旧测试）；失败 `{ok:false, code, error, hint, retryable, requestId, ...}`；时间戳用 ISO 或 epoch ms 并在契约中固定一种（建议 epoch ms + `serverTime`）；未知字段拒绝；不返回模板中未列的字段。路径里的 `:accountId` 是不透明 id，不是 QQ 号。

#### A. 配置与模式（扩展现有）

| 方法 | 路径 | 用途 / 关键点 | 轮询 |
| --- | --- | --- | --- |
| GET | `/dsh-surfcore/api/qq-backend` | 现有快照：`backend`、`supportedBackends`、`llbot`、`runtime`。扩展：`supportedBackends` 加 `{id:'native', label, kind:'native', available, version?, note, requirements?}`；`runtime` 加 `backendEffective`、`activeGeneration`（或 `generation`）、`lastSwitch`、`pendingApply`，保留旧字段；`native` 配置视图**只含非秘密字段**（如 `{uiEnabled, autoStart, ...}`，由实现冻结） | 首次 + 操作后；30s 可选 |
| POST | `/dsh-surfcore/api/qq-backend` | **保持现有语义：只保存不重启**。新增接受 `backend:'native'` 与 `native:{...}`（白名单字段）；token 规则复用（空/纯 `*` 不覆盖、`null` 清空、非空替换）、未知字段 400、保存后回读。`configured !== effective` 由前端显示为未应用 | — |
| POST | `/dsh-surfcore/api/qq-backend/test` | 现有 LLBot 只读探测；可扩展 `{native:{...}}` 做目标就绪预检，**不落盘、不写 QQ**。目标不可用返回可行动错误，不用它启动 | — |
| POST | `/dsh-surfcore/api/qq-backend/switch/plan` | 生成切换计划（4.3）。只读计算；返回 blockers/warnings/effects/expiresAt | — |
| POST | `/dsh-surfcore/api/qq-backend/switch/commit` | 提交计划，返回 operationId；幂等 `clientRequestId`；不注销登录 | — |

#### B. 统一管理面（提供方无关；Native 实现，兼容模式由适配器填充或标 `null`）

| 方法 | 路径 | 用途 / 关键字段 | 轮询 |
| --- | --- | --- | --- |
| GET | `/dsh-surfcore/api/qq/overview` | 主页面与总览摘要：`backend{id,kind,label,effective?}`、`preferred`、`runtime{ready,state,version,engine}`、`accounts[]`（精简）、`health` 摘要、`capabilities` 计数、`update` 摘要、`nextAction`、`generatedAt`、`revision`。只读 | 5s（页面可见时）；操作后立刻刷新；主页面同样 5s 但**不要**在小部件里嵌全量 |
| GET | `/dsh-surfcore/api/qq/status` | 运行时详情：`{runtime:{ready,state:'starting'|'running'|'stopped'|'error',version,engine:{id,name,version},startedAt,lastError}, connection:{channel,state,quality,lastHeartbeatAt,reconnectAttempt,nextRetryAt}, effectiveBackend, generation}`；不含账号凭据 | 5s（`activeSection` 为 overview/runtime 时）；否则由 overview 带摘要 |
| GET | `/dsh-surfcore/api/qq/native/status` | **原生提供方自身**可用性：`{available, installed, platformSupported, version, engine, process:{state, pid?}, reason?, requirements[]}`。无论当前生效是谁都可读取，供「兼容后端」卡片与前置检查；失败不能拖垮整个 overview（返回 `available:false` 与原因） | 首屏可并行但需独立超时；非 Native 生效时按需（进入兼容分区/点击检测）；不提供假数据 |
| GET | `/dsh-surfcore/api/qq/accounts` | 归一化账号列表：`{accounts:[{id, uinMasked, nickname, avatar?（同源代理或占位）, loginState, connectionState, availability, degradedReasons[], isDefault, lastOnlineAt, lastError?, capabilitiesDigest}], defaultAccountId}`。`uinMasked` 默认打码；完整号只在显式「显示完整 QQ 号」时由单独授权读取（首版可不做），不进日志 | 变化时；概览内嵌摘要，列表进入 `account` 分区时拉取（10s 或手动） |
| POST | `/dsh-surfcore/api/qq/accounts/login/qr` | 创建/刷新二维码：body `{accountId?}`（空=新增账号）；返回 `{qrId, status, image:{mime,data}, expiresAt, pollAfterMs, attempt}`。图片只在 waiting/scanned 有效；成功/过期后响应不包含；**不返回登录 token**；服务端限频 | — |
| GET | `/dsh-surfcore/api/qq/login/qr/:qrId` | 查询二维码会话：`{qrId,status:'waiting'|'scanned'|'confirming'|'online'|'expired'|'cancelled'|'failed', expiresAt, scannedAt?, imageVersion?, image?（仅变化/刷新时）, code?, hint?, retryable?, retryAfterMs?, pollAfterMs?, accountId?}`。状态只由 QQ 侧驱动 | 仅面板可见时 1.5s（或 pollAfterMs）；终态立即停 |
| POST | `/dsh-surfcore/api/qq/login/qr/:qrId/cancel` | 作废二维码会话；幂等。取消/关闭面板必须调用。不存在「客户端确认登录」接口 | — |
| GET | `/dsh-surfcore/api/qq/config` | 配置 schema + 当前值：`{schemaVersion, revision, scopes:[{scope:'global'|'account', accountId?, fields:[{key,label,type,value,secret,configured,editable,source,options?,help?,dependsOn?}]}]}`；secret 字段 `value` 永远为空/掩码，`configured` 表示已配置；只读锁定项标 `editable:false` 与原因 | 首次进入 `config` 分区；变更后回读 |
| POST | `/dsh-surfcore/api/qq/config` | 局部保存：`{baseRevision, scope, accountId?, changes:{...}, clearSecrets?:[...]}`；只提交改动；未知字段/掩码值/类型错 400；返回新 revision 与 `{activation:'immediate'|'reconnect'|'restart', appliedAt?, restartRequired?}`，并回读校验。并发冲突 409 `QQ_CONFIG_CONFLICT` | — |
| GET | `/dsh-surfcore/api/qq/capabilities?accountId=` | 能力账本：`{backend, generation, updatedAt, groups:[{id,label,items:[{id,label,description,status:'supported'|'unknown'|'unsupported', availableNow:boolean, source:'declared'|'probed'|'runtime', reason?, hint?, rawAction?, lastCheckedAt, gatedBy?}]}], summary:{supported,unknown,unsupported,total,availableNow}}`。兼容 LLBot 时保持它已有的 37/8 等真实声明；不假设 SnowLuma 扩展在别处存在 | 进入分区/切账号/重新探测后；可用 30s，不在后台高频 |
| POST | `/dsh-surfcore/api/qq/capabilities/probe` | 只读重新探测，不触发写动作、不改变声明；返回同上 + `probeId`；限频 | — |
| GET | `/dsh-surfcore/api/qq/health` | 健康摘要 + 细节：`{connection, stream:{connected,lastEventAt,gaps?,lastGapRecovered?}, heartbeat, risk:{blocked,code,until?,message?}, storage:{...}, sends:{queued,sending,sentRecent,failedRecent,unknown}, media:{recentFailures}, historySync?, lastErrors:[...]}`。不包含消息正文/媒体 URL（URL 可能带 rkey 等短期凭据） | 5s（overview/runtime/messages 活跃时）；否则随 overview |
| GET | `/dsh-surfcore/api/qq/messages/health?accountId=&limit=` | 「消息与会话健康」详情：会话/同步状态、发送账本摘要与未决列表：`{pendingUnknown:[{attemptId, conversation:{kind,idMasked,title?（用户可识别的会话名，谨慎：默认只显示类型+打码）, targetKind}, kind:'text'|'image'|..., startedAt, lastError?, status:'unknown'}], recent:[...无正文...]}`；带 cursor 分页。**不回传消息文本/图片/外部媒体 URL** | 进入 `messages` 分区时 5s；未知项存在时提升可见性 |
| POST | `/dsh-surfcore/api/qq/messages/unknown/:attemptId/resolve` | 用户核对后标记：`{resolution:'sent'|'not_sent', note?（不存正文）}`；只更新本地账本，不撤回/重发；服务端返回 `retryable` 语义不变；**不自动触发重发** | — |
| GET | `/dsh-surfcore/api/qq/logs?level=&module=&accountId=&since=&cursor=&limit=&q=` | 脱敏日志页：`{items:[{id,ts,level,module,accountId?,code?,message,requestId?}], nextCursor, truncated, retention?}`；服务端脱敏；不要把原始帧/HTML 注入 DOM。`q` 仅匹配脱敏后的文本 | 仅在 `logs` 分区可见时 3–5s（增量 cursor）；用户暂停时停止；不要拉全量覆盖导致滚动跳动 |
| POST | `/dsh-surfcore/api/qq/logs/export` | 创建导出任务（复用 operations；服务端脱敏）；返回 operationId/下载凭据（一次性、短时、同源）。导出内容不含凭据/二维码/正文 | — |
| GET | `/dsh-surfcore/api/qq/events?after=&limit=&kind=&accountId=` | **诊断事件**（状态变化、连接、告警、能力拒绝、发送未知；不是 QQ 聊天消息，不含正文）：`{items:[{seq,ts,kind,level,accountId?,code?,message,hint?,requestId?}], nextCursor, hasMore}` | 仅 `overview`/`runtime`/`debug` 需要时 5s；日志分区不重复订阅；不要服务端推送不了就假装实时（返回 `transport:'poll'`） |
| GET | `/dsh-surfcore/api/qq/audit?cursor=&limit=` | 敏感动作审计列表（见 5.5）；只读；不含凭据/正文；按时间倒序 | 打开调试/兼容/安全区块时，手动刷新即可 |

#### C. 更新、备份与操作

| 方法 | 路径 | 用途 / 关键字段 | 轮询 |
| --- | --- | --- | --- |
| GET | `/dsh-surfcore/api/qq/version` | 当前版本、引擎版本、平台、更新通道、能力；`{appVersion, engine:{...}, platform, updateChannel, managedUpdate:boolean}` | 首屏 + 手动 |
| POST | `/dsh-surfcore/api/qq/update/check` | 只读检查更新；返回 `{available, current, latest?, releasedAt?, notesUrl?, sizeBytes?, requiresRestart, compatibility:{...}}`；`managedUpdate:false` 时不提供下载/安装 | 进入 `updates` 分区时按需，最多低频（如 6h 一次或仅手动） |
| POST | `/dsh-surfcore/api/qq/update/install` | 见更新流程：`{version, clientRequestId}`（若需 plan 则走统一 actions 规划）；返回 operationId；下载/校验/安装/重启阶段由 operation 报 | operation 1s（活跃时） |
| GET | `/dsh-surfcore/api/qq/backups` | 备份列表：`{items:[{id,createdAt,appVersion,schemaVersion,kind,sizeBytes,includes:['settings'|'history'?],verified,note?}]}`；**凭据永不包含** | 进入 `updates` 分区 + 操作后 |
| POST | `/dsh-surfcore/api/qq/backups` | 创建：`{scope:{settings:boolean, history?:boolean}}` → operationId；`includes.credentials` 必须恒为 false；返回可用文件位置（由后端决定，不在前端拼路径） | operation |
| POST | `/dsh-surfcore/api/qq/backups/:id/restore/preview` | 校验 + 差异预览：`{valid, schemaVersion, compatible, includes, changes:{added,removed,changed（仅字段名/计数，secret 不显示值）}, preBackupRequired:true}`；不修改数据 | — |
| DELETE | `/dsh-surfcore/api/qq/backups/:id` | 删除备份（危险确认；不可恢复）；或统一 `POST …/delete`（与现有 POST 约定一致，二选一冻结） | — |
| POST | `/dsh-surfcore/api/qq/backups/:id/restore` | 恢复：`{clientRequestId, confirmed:true, expectVersion?}` → operationId；服务端自动先做 pre-restore 备份并可回滚；不包含凭据恢复 | operation |
| GET | `/dsh-surfcore/api/qq/operations/:operationId` | 长操作中心：`{id,type,state:'queued'|'running'|'succeeded'|'failed'|'rolled_back'|'cancelled',steps:[{id,label,state}],currentStep,startedAt,finishedAt?,error?,rollback?:{state,error?},result?,retryable,retryAfterMs?}` | 活跃时 1s；终态停；页面重进先查 `activeOperations`（在 overview 提供） |
| POST | `/dsh-surfcore/api/qq/operations/:operationId/cancel` | 仅当 `canCancel` 时可用；取消语义由服务端明确（已停止的旧后端要为旧账号恢复还是保持停止必须写清）；不可取消就返回 `QQ_OPERATION_NOT_CANCELLABLE` | — |

#### D. 原生/兼容动作的简单动作

- 立即重连：`POST /dsh-surfcore/api/qq/accounts/:id/reconnect`（可逆、幂等，不需 plan；返回 accepted/operationId 或直接结果）。
- 停止/启动/重启运行时、退出登录、移除账号、设为默认、恢复/安装/切换：均用 `POST /dsh-surfcore/api/qq/actions/plan`（`{action, target:{kind,id}, expectedRevision?, accountId?}`）→ `POST .../actions/commit`（`{planId, clientRequestId, confirmPhrase?}`）→ operation。或者上述专项 plan/commit；两种只能选一套并冻结。
- 调试写动作：沿用现有 `/snowluma/debug/invoke` 语义的思路；Native 建议 `POST /dsh-surfcore/api/qq/debug/invoke` `{action, params, confirm:true, ackRisk:'write', clientRequestId}`；**能力拒绝必须发生在服务端且零出站请求**；前端不会仅凭「列表写着支持」就允许调用。只读动作也不能绕过权限/限频；返回 `{requestId, ok, data?, error?}`，错误保留 code/hint。参数错误 400；不支持 409 `QQ_RUNTIME_UNSUPPORTED_CAPABILITY`。

### 5.4 轮询策略汇总

| 资源 | 何时轮询 | 间隔 | 终态/暂停 |
| --- | --- | --- | --- |
| `overview` | 主页面或 QQ 页可见 | 5s | 页面隐藏暂停；任一操作成功/失败后立即刷新 |
| `status`/`health` | QQ 页可见且相关分区分区活跃 | 5s（或 overview 内嵌） | 不可见暂停；`blocked` 不改变轮询（仍需看解封），但写动作禁用 |
| QR | 仅登录面板可见 | 1.5s 或 `pollAfterMs` | 终态、取消、关闭、切换账号、页面隐藏即停；恢复可见先拉一次 |
| `capabilities` | 进入分区/切账号/探测 | 不自动高频；30s 可接受 | 手动「重新探测」限频 |
| `logs` | 仅日志分区可见且未暂停 | 3–5s 增量 | 用户暂停/滚动读旧内容时暂停自动追加，显示「有 N 条新日志」按钮 |
| `events` | 诊断视图可见 | 5s | 同上；不是聊天事件流 |
| `operations` | 有活跃操作 | 1s | 终态停止；重新进入先查活跃操作 |
| `version`/update check | 进入 updates 分区/手动 | 低频或仅手动 | 不后台轰炸更新源 |
| backups | 进入 updates 分区/创建或恢复后 | 不轮询 | — |
| `ui-state`（客户端） | 不适用 | — | 仅本地非敏感偏好；不从服务端轮询运行态 |

实现要求：沿用现有 `useResource`/`useAction` 的「页面隐藏跳过 + 请求序号防竞态 + 保留上次成功值」模式；所有 effect 可取消（AbortController 或序号）；同一资源不重叠请求；慢响应不能覆盖新响应；当 `pollAfterMs` 存在时听服务端节流。

### 5.5 二次确认矩阵

| 动作 | 确认级别 | 必含内容 | 服务端守卫 |
| --- | --- | --- | --- |
| 刷新/只读查询/重新探测/复制诊断 | 无（L0） | — | 限频/能力门控 |
| 保存配置、立即重连、暂停日志、切换分区、切换查看账号 | 无额外 modal（L0/L1 内联） | 保存时显示将改动字段 + 生效时机；密钥仅显示「将替换/将清除」 | revision 冲突检测；无效拒绝 |
| 刷新二维码、取消二维码 | 无额外确认（L0） | 按钮本身即意图；取消必须调用服务端 | 幂等 |
| 退出当前账号登录、设为默认发送账号、删除一条备份 | L1–L2 危险确认 | 对象、影响范围、是否不可撤销、是否保留历史/配置 | plan/commit 或确认字段 |
| 停止/重启桥接运行时、切换后端、恢复备份、安装更新 | L2（流程 + 危险确认） | 账号影响数、在途发送/未知发送排空说明、是否退出登录、回滚方式 | plan/commit + operation + 幂等键 |
| 踢人、退群、批量禁言、删除群文件/相册/动态/自定义表情、发动态/评论 | L2；批量/退群/清空类 L3 输入确认短语 | 具体目标、数量、不可逆、失败后果 | 服务端门控 + 能力 + 审计 |
| 调试写动作（含测试发送） | L2 + 明确勾选/风险确认 | 动作名、目标、参数摘要、副作用说明；发送类说明结果未知时不会自动重发 | `confirm:true` 不是唯一守卫；能力门控；审计 |
| 普通聊天里用户手动发一条消息 | 无需额外 modal（L0，发送按钮就是确认） | 如该会话有未决 unknown，发送前再确认一次避免重复 | 能力/风控/幂等；结果账本 |
| 删除所有本地数据/清空记录 | L3（如产品提供） | 输入确认短语；说明备份是否存在 | 服务端二次校验 |
| 自动回复、定时任务触发的发送 | 不逐条确认（配置时已授权） | 在配置页说明自动发送范围；风控/未知时暂停并可见 | 策略引擎执行；审计仅记事件不含正文 |

规范：确认是防误触，不是权限边界。破坏性接口必须在服务端校验 `planId/confirmPhrase`、目标存在与当前状态、并发版本；仅靠前端隐藏按钮不算安全。对外动作即使来自其他页面也必须沿用同一套 capability/confirm/audit。

### 5.6 凭据与数据最小化

- **绝不回显**：QQ 密码、登录 token、cookie、refresh token、SnowLuma/LLBot accessToken/wsToken/httpToken、TLS 私钥、代理凭据。读取接口只能返回 `configured: boolean`、`masked`（若必须显示，固定 `********`）、`source`。密码类输入 `type=password`、`autocomplete="new-password"`、值为空、不复填内存快照（沿用 `BackendPanel` 已有做法）；「留空不覆盖」与「显式清空」分开。
- **二维码**是短时登录凭据：只给正在查看登录面板的同一渲染层；不写任何日志/审计/localStorage/URL/错误文本；过期、取消、成功、切换分区后丢弃；诊断报告里不能包含二维码图片或载荷。前端不要为了「恢复二维码」去缓存它——重新创建即可。
- **头像/媒体 URL** 可能带短期 key（rkey 等）：不直接拼到前端 DOM 或用于第三方图片请求；头像用同源代理或首字母占位；媒体只在用户明确打开原聊天时由原业务链路处理；诊断里不出现带 key 的 URL。
- **日志/审计** 在服务端脱敏后再出；前端按文本渲染（React 转义），禁止 `dangerouslySetInnerHTML`。导出文件同样脱敏。
- **审计**：记录 `ts`、本地操作者/会话类别（本机桌面 vs 兼容管理员，不记录密码）、`action`、`target`（打码账号/群名，不记消息正文）、`result`（ok/失败 code）、`requestId`、`operationId?`、`clientRequestId?`。敏感动作至少包括：切换/应用后端、停止/重启、退出登录/移除账号、设默认、配置密钥替换/清除、调试写动作、群高危动作（若经统一 API）、备份恢复/删除、更新安装。审计不能包含凭据、二维码、完整消息正文。审计是本地可见记录，不宣称防篡改；保留期由产品定。普通只读查询不刷审计。

### 5.7 与现有接口/测试的兼容约定

- 保持 `/dsh-surfcore/api/qq-backend` 的现有字段与「保存不重启」语义；只做**向后兼容的加法**：不重命名 `llbot`、`supportedBackends`、`runtime.backendEffective` 等旧字段；`backend` 仍允许 `legacy-snowluma/llbot/external-onebot`，新增 `native`（别名待定，建议只此一个）。旧测试 `test-qqbridge-llbot-ui.mjs`、`test-llbot-backend.mjs` 中关于 token 不回显、白名单、只读测试、未应用提示的断言必须继续通过。
- `legacy-snowluma` 的 `/snowluma/*` 接口不改造为 Native 数据源；兼容模式通过适配器读它或直接展示旧控制台。不存在用 SnowLuma 返回的数据填充 Native 能力字段的路径。
- 现有 `resolveBackendMode` 的 `externalActive` 只是旧页面分支的判据，不能直接当新「兼容」概念：`llbot` 与 `external-onebot` 是兼容，`native` 是原生；新适配层应引入 `backendKind`，旧函数保留给兼容子树，不再让 `externalActive` 控制整页渲染。
- 主页面 `Pills` 与 QQ 页应共享 `/qq/overview` 的状态推导；`/desktop/snowluma/status` 只在兼容后端生效/兼容分区需要时调用。

---

## 6. 设计约束：配合 Astra 的主题与个性化

> Astra 正在重做全局视觉/个性化。本设计**不修改** `desktop/renderer` 任何文件，也不定义全局主题。下面是对主题层提出的消费契约；最终 token 名称以 Astra 的落地为准。

### 6.1 只消费语义 token，不写颜色/材质常量

- Native QQ 区块的样式只使用语义角色（由 Astra 的主题与当前个性化组合解析），业务 CSS/JSX 不出现 `#xxxxxx`、`rgb()/rgba()`、`hsl()`、字体列表、写死圆角/阴影/模糊半径。
- 需要的语义角色（需求名，非最终 token 名）：
  - 表面：`canvas / panel / raised / sunken / overlay`（含 亚克力/毛玻璃下的材质解析）
  - 文字：`text-primary / text-secondary / text-muted / text-inverse`，链接/强调用 `accent` + 对比色
  - 边框：`border-subtle / border-default / border-strong`
  - 状态：`status-ok / status-warn / status-danger / status-info` 及对应 `*-surface / *-border`（前景/背景必须成对来自主题，保证亮暗与高对比）
  - 交互：`focus-ring`、`selection`、`hover`、`pressed`、禁用态
  - 字体：`font-ui` / `font-mono`（日志、代码、ID 用 mono）；间距/圆角/阴影/动效用同一套 scale
- 当前 `index.html` 里已有 `--sc-ok`、`--sc-warn`、`--sc-bad`、`--sc-accent`、`--sc-card-border`、`--sc-mono` 等旧 token 且存在硬编码颜色。迁移由 Astra 的主题层统一处理；QQ 页新代码**不要新增旧式硬编码**，也别自行 fork 一份变量。旧兼容页原样保留，等主题改造统一覆盖，避免本任务与 Astra 冲突。
- 结构/样式分离：新 JSX 只输出稳定的 `data-qqbr-*` 钩子与语义类名；不写大面积内联 style。`data-*` 同时服务静态测试与主题选择器。
- 三个风格（简约 / 亚克力 / 液态毛玻璃）只改变 token 解析，不改变布局、信息密度或交互：
  - 毛玻璃下不嵌套多层模糊表面；卡片层级最多一层材质 + 一层实心内容面；
  - 二维码、日志、JSON 结果、表格、长文本始终在**高对比实心内容面**上（不透明），不放在半透明材质上；
  - 亚克力/毛玻璃里的状态横幅与危险确认框必须有实心回退（降低透明度、减少动效、高对比模式）；
  - 液态动效不用于传递状态；加载用稳定骨架，不用持续闪烁必读信息；遵守 `prefers-reduced-motion`（现有页面已有该降级，保留）。
- 亮/暗/系统：不读取、不写入主题偏好，不根据 `window.matchMedia` 自己切换颜色；用主题层在根节点设置的属性与 token。`color-scheme` 由主题层负责。QR 作为例外以专用 `qr-surface`/`qr-foreground` token 保证始终是深码浅底或服务端图的最高对比（建议保持白底黑码并带静区），不随主题变反色；这是扫描可靠性要求，需在主题层登记这一用途。

### 6.2 无新依赖与实现边界

- 渲染层不新增 npm 包：不引入图标库（内联 SVG）、图表库（CSS/SVG 条形/计数足够）、状态管理库（现有 React hooks + reducer）、二维码库（二维码由服务端图片返回）、日期库（`Intl.DateTimeFormat`/现有工具）、虚拟列表库（日志先限制条数/分页，确需再做简单窗口化）。
- 新代码只依赖 `react`、同目录新纯函数模块与现有 `widgets`；不把 `qq-bridge/` 模块静态耦合进 SnowLuma 面板，避免 Native 用户被迫加载第三方概念。拆分后的具体文件名由实现定，但必须保留现有导出与测试锚点。
- 不新增构建步骤或依赖；不改 `package.json`/lockfile。图标用本地 JSX；不加载远程图标/字体。不修改 Astra 文件与 `desktop/renderer/index.html` 的主题段；如需 token 请由 Astra 提供。页面级新增样式落在 Astra 管理的样式入口或独立样式模块（由实现/Astra 协调），不得以 inline 常量绕过。
- 状态管理纯函数化：`native-model.js`/`qr-state.js` 只做派生，不发请求；便于 SSR/静态/Node 单测，不依赖 DOM。

---

## 7. 验收清单与测试建议

> 仅建议，未运行。测试必须离线、用假引擎/夹具，不启动真实 QQ/SnowLuma，不访问真实端口，不读写用户配置/state。

### 7.1 现有锚点兼容（先保旧，再加新）

| 现有测试/锚点 | 处理 |
| --- | --- |
| `scripts/test-desktop-qqbridge-shell.mjs`：三个 `TABS` 顺序/文案、`setRefreshTick` 只递增不卸载、`QqBridgePage({refreshTick})` 导出、`data-qqbridge-page="1"`、`refreshTick` 触发刷新 | **保持不变**。新增 Native 壳仍由 `QqBridgePage` 入口渲染；顶层页签仍是 3 个（Native 是 QQ 桥接页内部架构，不再加第 4 个顶层页签）。 |
| 同测试：`SUBTABS` 恰好 8 个且 `GATED_TABS` 为旧集合、`qq-bridge.jsx` 含 `slGet('/status')` 等静态字面量 | 把 8 个旧页签的 SnowLuma 子树保持/抽成兼容组件，`SUBTABS/GATED_TABS` 留在 `model.js`。若 `QqBridgePage` 外壳不再直接含这些字面量，更新测试为对兼容子树文件的静态断言（保留所有 8 个 id 与门控断言），不是删测。 |
| 同测试：`!/扫码/.test(allUi)`、旧总览提示「没有二维码登录入口」 | 这是旧前提。**收窄**到 SnowLuma 兼容子树（`panels-*.jsx`、`widgets.jsx`、`backend*.jsx` 的 SnowLuma 文案），继续保证兼容模式不出现假扫码；Native 新文件必须有 QR 状态断言（见 7.2）。同理更新对旧提示文案的断言，不删“兼容模式登录方式要说明”的意图。 |
| `scripts/test-qqbridge-llbot-ui.mjs`：`resolveBackendMode` 的 `externalActive` 规则、`BackendPanel` 草稿水合、token 空值不覆盖/`null` 清空、只读测试不落盘、未应用提示、`ErrorBlock` 展示、`data-qqbr-*` 锚点、LLBot 名称与「不打包不自动下载」文案 | **原样保留**兼容后端面板及其行为。新 Native 适配不改变这些函数对外语义。新增 `native` 分支测试单独写，不复用别人的 mock 断言来掩盖回归。 |
| `scripts/test-llbot-backend.mjs`：GET/POST `/qq-backend` 形状、token 脱敏、未知字段 400、保存后回读、不自动重启 | 保持。加 `native` 值/字段的白名单与旧客户端兼容测试；旧 `supportedBackends` 三项仍存在（新增 native 为第四项或由契约约定顺序，但旧 id/字段不得消失）。 |
| 其它 QQ 测试（`test-qq-capabilities.mjs`、`test-qq-runtime.mjs`、`test-qq-engine.mjs`、`test-qq-engine-bot.mjs`） | 不涉及本 UI 的断言应保持；新 UI 只读能力账本，不改变引擎门控/安全语义。 |

### 7.2 新增测试（建议 `scripts/test-qqbridge-native-ui.mjs` + 兼容组件 SSR）

**纯函数（Node，无 DOM）**

- `qrReducer`/`deriveQrView`：`waiting → scanned → confirming → online`；`expired`/`cancelled`/`failed` 终态清图（或遮罩）并停止轮询；过期后不能保留可扫图；收到未知状态降级为错误而不是卡住；`retryable:false`/`blocked` 不产生重试按钮；`retryAfterMs` 倒计时内禁用刷新；服务端状态优先于本地乐观状态；切换账号/重新创建会丢弃旧 `qrId`。
- `nextAction`：所有状态至少输出一个明确动作或合法的「无动作」；空/加载/失败/未知发送/风控/未应用切换各有唯一主按钮；`unknown` 永不映射为自动重试。
- `deriveHeader`：`preferred !== effective` 不改主状态；`loginState=logged_in` 但 `connectionState=reconnecting` 文案不能显示「在线」；`availability=partial` 不显示全绿；兼容不可用不变成 Native 错误。
- `deriveCapabilities`：保留 `supported/unknown/unsupported` 三态；`availableNow=false` 时不能出现可执行按钮；`unknown` 不显示为可用；LLBot 的 37 支持 / 8 禁用等既有声明不被改写成「全部支持」。
- `pollPlan`：页面 hidden 时不轮询；二维码面板关闭不轮询；日志暂停不再自动追加；终态资源不再请求；离开分区清理。
- 配置 diff：只提交改动；掩码值不提交；secret 留空=保留、`clearSecrets`=清空；revision 冲突显示「他人已修改」而不静默覆盖；保存后回读不一致告警。

**SSR / 静态渲染（按现有 `qqbridge-llbot-ui` 方式，用 `renderToStaticMarkup`）**

- 状态夹具逐一出静态 HTML（至少）：加载骨架；无账号空态；Native 未就绪；`waiting_scan`（含二维码 `<img>` 无外链）；`scanned`（含「请在手机 QQ 确认」且**无**「我已确认」按钮）；`confirming`；`expired`（无可扫码、有刷新按钮）；`failed` retryable 与非 retryable 各一；`reconnecting`；`needs_relogin`；`degraded/partial`；`risk blocked`；`send unknown`；`switch in progress`；`switch failed rolled back`；`rollback failed`；无备份空态；无兼容后端态；未应用切换横幅；配置未保存/冲突。
- 每个错误夹具断言：页面文本包含 `code`（可见）、非空 `hint`、`role="alert"`（页面级）或 `role="status"`（成功/等待状态），并断言可重试/不可重试时重试按钮出现与否正确。错误不能被只放进 `title` 或 console。
- Native 正常态静态渲染不得含 SnowLuma 关键词/SnowLuma 管理登录引导；兼容模式渲染必须带兼容说明且不出现 Native 的假扫码按钮。
- 静态 grep/源码断言（可由测试读取新文件）：新 Native 文件中无 `#hex`/`rgb(`/`rgba(`/`hsl(`、无写死字体/端口/主机；`localStorage` 不写 `token|qr|password|secret`；无 `dangerouslySetInnerHTML`；无 `/dsh-surfcore/api/qqbridge` 或硬编码 `127.0.0.1:<port>`；未新增 `package.json` 依赖。
- 锚点存在：`data-qqbridge-page="1"`、`data-qqbr-native="1"`（或等价根锚）、10 个 `data-qqbr-native-section` 值、QR 状态 `data-qqr-status`、模式 `data-qqbr-mode="native|compat-snowluma|..."`、确认对话框 role，供未来测试稳定定位。命名可调整，但需在测试中固定。

**集成/网络桩（离线）**

- 用 stub fetch 断言：Native 生效时初始化**零次调用** `/snowluma/*`（不需要等超时）；兼容模式才调用 `/snowluma/*`，失败不改变 Native 能力/不出现在 Native 模式首屏。
- 二维码轮询生命周期：mock 序列 waiting→scanned→expired，断言请求次数有限、终态后不再发请求、取消/卸载调用 cancel；页面 hidden 暂停、恢复后先拉一次；服务端 `pollAfterMs` 生效；慢响应不覆盖新状态。
- 切换向导：mock plan（带 blocker）不允许进入执行；mock commit→operation running→succeeded，刷新后凭 operationId 接回；mock 失败→rolled_back 显示「已恢复原后端」；mock rollback failed 显示两个恢复入口且不自动循环；重复点击 commit 只产生一个 operation；确认框默认焦点取消、Escape 不执行（SSR 可测属性；交互测试可在现有浏览器夹具环境补）。
- 发送 unknown：mock `messages/health` 有未决项，断言不出现「重试」；用户手动继续发送时出现重复风险确认；mark resolve 只调 resolve、不触发发送。
- 安全：GET/POST 响应中绝不包含 fixture 秘密（token/password/cookie/二维码 base64 过期后）；日志/错误/审计/诊断文本不含秘密；审计记录包含 action/target/result 且不含正文；跨源/非回环/未知字段/缺 `confirm` 被拒；`/qq-backend` 旧测试仍全绿。
- 兼容模式回归：旧 `BackendPanel`/LLBot 向导、SnowLuma 管理员登录门控、旧 8 页签 SSR 或静态断言保持；`resolveBackendMode` 旧用例不变。

### 7.3 验收清单（实现完成后逐项核验）

**信息架构与模式**

- [ ] 顶层仍 3 页签；QQ 桥接页内 10 分区齐全且每个分区有单一职责；主页面只显示 QQ 摘要与一个下一步，不出现二维码/危险控制。
- [ ] Native 生效首屏零 SnowLuma 依赖：不请求、不显示、不引导安装；无账号空态、引擎未就绪态、首包失败态都各得其所。
- [ ] 兼容模式保留 SnowLuma 全部可用功能（旧 8 页签入口不丢），顶部始终说明「兼容」；兼容不可用时原生入口保持可用；两种模式布局一致，切模式不会丢当前分区/当前账号（不可用时给出说明）。
- [ ] 生效/首选分离：保存首选后不改变运行态文案；未应用横幅可应用/撤销；「切换中」「已切换待登录」「切换成功」三种结果文案不同。

**登录与生命周期**

- [ ] 二维码等待/已扫码/过期/失败/取消/成功六类状态都有独立界面、明确下一步、正确 `retryable`；过期后旧图不可扫；没有客户端伪造「我已确认」；轮询只在可见的登录面板进行，离开/取消会作废会话。
- [ ] 风控/受限状态停止自动写重试，只读诊断可用，解除由服务端信号决定；登录态过期不无限自动重连。
- [ ] 多账号互不影响；切换管理账号不登出其他账号；退出登录/移除本地账号/设为默认各自确认且语义不混；所有确认框默认焦点在取消，失败不关闭且内联可见。
- [ ] 发送超时/结果未知与明确失败区分；未知不自动重连、不自动重发；消息正文不进管理页默认接口/日志/审计/诊断；风控时写操作禁用并说明原因。

**状态与接口**

- [ ] 所有建议端点冻结并实现前先落契约；统一 `{ok,data}`/`{ok:false,code,error,hint,retryable,...}`；`hint` 非空；前端按 code/flags 分支。
- [ ] 轮询按 5.4 执行：页隐藏暂停、序号/取消防竞态、慢响应不覆盖新值、失败保留旧值并标过期（不能继续显示「实时在线」）；操作后立即刷新。
- [ ] 长操作服务端持久化、可重进接回、幂等键防重复；切换计划/提交流程有服务端校验；失败可回滚结果可见。
- [ ] 凭据永不回显（HTML/JSON/错误/日志/审计/诊断/导出/localStorage/URL 全查）；密钥留空不覆盖、显式清空、掩码不提交；二维码不进持久化/日志；审计字段齐全且不含秘密与正文；只读接口无副作用。

**视觉与可访问性**

- [ ] 新 Native 文件无硬编码颜色/字体/圆角/阴影/模糊；只用主题语义 token；亮/暗/系统、简约/亚克力/液态毛玻璃下清晰可读；二维码、日志、代码块在不透明高对比内容面上；毛玻璃不拦截 QR 扫描。
- [ ] 模式、状态不只靠颜色；图标 `aria-hidden`，文字可读；键盘可达所有操作；焦点可见；对话框焦点陷阱 + 返回触发点；按钮可访问名称是动词；`aria-current`/`aria-selected` 语义正确；`aria-live` 只播报状态变化不每秒念倒计时；`prefers-reduced-motion` 生效；对比度达 WCAG AA。
- [ ] 空/加载/失败/降级/部分/陈旧均有设计好的界面；失败在操作点可见，重试仅当可重试；不空白、不白屏、不用 toast 代替错误面板。

**测试与工程**

- [ ] 7.1 的旧锚点有明确处理（保留或收窄作用域并新增等价断言），不是静默删断言；7.2 的纯函数/SSR/静态/轮询/切换/安全测试通过；`npm run test:audit` 收录新测试脚本并通过；相关 QQ 测试与 UI 测试全绿。
- [ ] 仅改本设计涉及的文件 + 本文件的实现任务才改代码；本文档任务下 `git status` 只多出本文件；未碰 `package.json` 版本、未构建、未提交、未访问真实 QQ/SnowLuma/真实配置/state。
- [ ] 文档同步：实现落地时更新本文件的「建议」为「已实现」并记录偏差；失败路径与 code 清单交接到 `docs/reviews`/用例文档（按仓库纪律另立 case，不在本稿擅改）。

---

## 8. 未决问题（需要与后端/Astra/产品确认）

1. **Native 登录状态与错误码的真实形状**：底层引擎返回哪些 QR 状态（是否有 `confirming` 中间态）、过期时间、刷新限频、风控信号？本稿状态机需要向真实实现映射；在未验证前不得用 mock 结论宣称「真实 QQ 登录可用」。
2. **Native 的能力边界与引擎交付形态**：首版支持哪些动作/事件（文本、图片、语音、群管、QZone…）？Native 是否随包提供引擎，还是仍需用户安装别的组件？「无 SnowLuma/SDK」是否等于无任何外部运行时前置？这影响空态文案、能力页与「零前置」承诺，必须先定事实再定文案。
3. **多账号范围**：首版 Native 支持多账号并行登录，还是单账号？二维码刷新是否按账号独立限频？默认发送账号的路由规则（哪个模块/自动回复用哪个账号）由谁定义？UI 已有契约但后端若暂不支持，要显示「首版单账号」而不是展示不可用按钮。
4. **切换编排归属**：是否有服务端 orchestrator 支持 plan/commit、在途排空、自动回滚与跨页面恢复？若没有，首版只能做「保存首选 + 明确手动重启」，不能把前端顺序重启包装成安全切换。这是最高风险未决项。
5. **更新/备份的真实能力**：Native 是否提供 managed 更新、校验、回滚、设置备份/恢复？若只支持部分，`updates` 分区按「不提供的操作不渲染按钮」处理；是否需要加密备份/凭据迁移（本稿建议首版不备份凭据，迁移后重新登录）？
6. **发送结果未知的账本与幂等语义**：服务端是否能持久化 attemptId/outcome 并查询？现有 `sendMessagesV2` 等发送路径如何把 unknown 回传管理页？若只有超时错误而无账本，UI 只能提示风险，不能实现未决列表。
7. **Astra 的最终 token 名称与主题 API**：6.1 的角色清单由谁提供、旧 `--sc-*` 是否保留/迁移？三套主题（简约/亚克力/液态毛玻璃）的 `data-*` 属性、透明度降级、QR 专用 token、动效降级由主题层如何暴露？需要 Astra 确认后再写实现样式；本稿不替它定义。
8. **主页面开关的数据源**：现有 `Pills` 通过 `/api/app/modules` 的 switches 与 SnowLuma 专用状态拼装；Native 生效时如何表达「QQ 桥接」开关（新增 native 服务 id、模块注册表提供新 `kind`，还是由 `/qq/overview` 提供兼容摘要）？停止/重启必须与 QQ 页共用同一确认与 operation，不能留一条无保护的快捷 toggle。
9. **UIN/昵称/头像的隐私口径**：默认打码规则（如 `100***01`）、是否允许查看完整 QQ 号、头像是否经同源代理（避免 rkey 泄漏）、会话名在未决发送列表里显示到什么粒度。需要产品/隐私口径。
10. **审计与保留策略**：审计本地保留多久、是否显示在「调试动作」还是独立安全区、是否允许清空、导出诊断是否包含最近审计（不含正文）。以及兼容后端原有的操作是否纳入统一审计（可能需要新契约）。
11. **UI 偏好持久化边界**：上次分区/账号/日志筛选放 `localStorage` 还是并入 `desktop/ui-state`？跨窗口/多桌面窗口是否共享？二维码与草稿绝不持久化；Astra 若提供统一偏好存储，应走它而不是自建。
12. **「原生」命名与术语**：用户可见叫「原生 QQ」还是「SurfCore 内置 QQ」？兼容模式徽标是「SnowLuma（兼容）」还是「兼容 · SnowLuma」？建议英文 `Native` 只作为内部 id，中文统一一个词；同屏不要混用「内置/原生/Native」。
13. **可访问性与本地化的额外要求**：是否需要完整键盘快捷键、屏幕阅读器的实时倒计时播报策略、是否支持高缩放 200%/高对比系统设置的单独验收；QR 以 `<img>` 显示是否需要服务端提供替代文本/长描述。
14. **迁移路径**：从 SnowLuma 模式切到 Native 后，原 OneBot 配置、群管白名单、通知设置能否映射到 Native 配置？若不能，如何提示用户重新配置而不造成数据丢失？反向切回时 SnowLuma 配置是否原样保留（本稿要求不删除）。
