# 2026-12-19 桌面主页面「仪表盘」、设置页签、模块主页面分区与 SnowLuma 自动管理

> 状态：**待发布**（未提交工作区改动；覆盖 `75c6080` 之后的工作区，`commits=worktree`；版本仍为 `3.0.0`，未 bump、未 commit）。
> 范围：`desktop/renderer/` 主页面仪表盘与「主页面 / 设置」页签；`desktop/host/snowluma.mjs` 自动发现 / 拉起 / 停止 SnowLuma；`plugins/SurfCore-X/lib/services/dashboard.js` 只读聚合服务；`plugins/SurfCore-X/lib/modules/registry.js` 的 `app.sections`、`ctx.dashboard.register`、`collectDashboardSections`；`src/bridge/console.js` 的 `GET /api/dashboard/qq`；`src/runtime/main.js` 的 QQ 通知采集；五个内置模块的主页面分区。
> 行号快照：2026-12-19 20:35（源码 20:31 后冻结；文档写于 20:41–20:44）。若行号失效以函数名 / 字面量搜索为准。
> 构建：`desktop/renderer/bundle.js` 已于 20:12:45 重建为 660,504 字节（`bundle.css` 75 字节）；便携包已重建（2026-12-19 20:54，`node scripts/build-portable.mjs` exit 0）：`dist/SurfCore-X-3.0.0-win-x64.zip` **202,694,091 字节 / 5,688 条目 / 20:57:45**（20:54:14 初建 202,694,084 字节；20:57 README 回填后按 build 脚本同款 `tar.exe -a -c` 命令重打）；已同步 D / E（E 保留用户 `config.json` 与 `state/`）；实际布局与哈希见本文「构建与同步」与 `docs/RELEASE-QUEUE.md` 批次。

## 现象

- 桌面版打开先看到的是整页设置表单（原插件设置页 `QQBIliWhaleSection` 直接塞进窗口），看不出「现在到底跑得怎么样」；用户的诉求是（原话）：「主页能不能像仪表盘那样，显示当前 API 连接信息、QQ 登录状态、QQ 账号信息、群聊列表、私聊列表与对话记录，管理员的消息要标出管理员……」。
- 用户还要求：不同功能的卡片能自己拖动位置、拉伸大小并记住布局；只留自己常用的；群里的禁言 / 踢人 / 退群 / 管理员变更要显著弹窗提示并能确认（确认过的别再反复弹）；外部模块也能往主页面加分区。
- 用户不想每次开机先手动开 SnowLuma 再开桌面端：本机已装 `D:\SnowLuma`，桌面端应自动发现并拉起；退出时只关自己拉起的那个，不碰用户自己启动的实例。SnowLuma 是第三方专有运行时，**不随仓库分发、不打包（EULA §5.4）**。
- 改造前的桌面窗口（`2026-12-19-desktop-300.md`）：只有顶栏胶囊（`app-switches` 之后按 `/app/modules` 动态出）和整页设置；没有任何跨服务只读聚合接口，QQ 状态只在桥接控制台 `/api/status` 里，没有面向仪表盘的概览数据；SnowLuma 完全靠用户手动启动。

## 环境

| 项 | 值 |
| --- | --- |
| 仓库 | `E:\项目（DeepSeek Harness）\SurfCore-X\_dev\surfcore`（SurfCore-X 3.0.0 独立桌面版） |
| 基线 | HEAD `75c6080`（`校准插件审计最终交接状态`）；全部为工作区未提交改动，`commits=worktree` |
| 运行时 | Node v24.21.0（测试）；随包 Node v22.24.0；Electron 45.8.2 |
| 源码冻结 | 2026-12-19 20:31（最后一次源码写入；`bundle.js` 20:12:45 重建）；文档 20:41–20:44 |
| 新测试 | `plugins/SurfCore-X/scripts/test-dashboard.mjs`、`plugins/SurfCore-X/scripts/test-module-sections.mjs`、`scripts/test-snowluma-manager.mjs` |
| 改动规模 | 新增 `dashboard.js`（681 行）、`snowluma.mjs`（727 行）、`api.js`（169 行）、`dashboard.jsx`（1420 行）；重写 `main.jsx`（305 行）、`index.html`；后端接 4 处 + 5 个内置模块（manifest + index.js） |

## 根因（为什么原来做不到）

1. **只有「设置」没有「概览」**：桌面端直接渲染整页设置组件，没有首页。后端也缺少一个把 config、state 缓存、桥接内存数据与各模块状态聚合起来的只读接口；前端不可能自己跨宿主端口、跨 console token 去拼 6 个数据源，也承担不起逐块降级与失败展示。
2. **桌面壳不知道 SnowLuma 的归属**：没有「本应用拉起过它」的持久记录（pid / 安装目录 / owned），就无法安全地自动拉起，更无法在退出时判断「哪些能杀」。PID 会被系统复用，配置也可能改安装目录，只按 pid 杀有误杀风险。
3. **模块没有「主页面分区」扩展点**：registry 只有 manifest 的 `app` 元数据（title / icon / switches），没有 sections；也没有 collector 超时、失败隔离、同 id 覆盖和 dispose 的契约。
4. **QQ 通知没有持久化与确认语义**：事件只在桥接内存里处理，刷新 / 重启后无法知道哪些提示看过了；也没有一个能让 UI 拉取的通知队列与 ack 记录。

## 完整逻辑

### 1. 链路

**A. 桌面窗口 → 仪表盘接口**

```
desktop/main.cjs:101-106  startHost → createWindow → win.loadURL(host.url)
desktop/renderer/index.html:402-403  <div id="root"> + <script src="/bundle.js">
desktop/renderer/main.jsx:214-303     App（默认 tab='dashboard'）
  ├─ 280-284  tab==='dashboard' → <Dashboard refreshTick/>
  ├─ 286-300  tab==='settings'  → 设置页（首次打开才挂载，之后 display:none 常驻）
  └─ 228-233  顶栏「刷新」→ refreshTick+1
desktop/renderer/dashboard.jsx:921-954  load(): getJson('/dsh-surfcore/api/dashboard')
  └─ 956-972  首次 + setInterval(load, 5000)（POLL_MS）
desktop/renderer/api.js:3      API = '/dsh-surfcore/api'（相对路径，不硬编码宿主端口）
  ├─ 71-85  getJson → fetch → 55-69 checkResponse（!res.ok 或 data.ok===false 抛 ApiError{code,error,hint}）
  └─ 17-37  toErrorView（保证 hint 恒非空）
plugins/SurfCore-X/lib/index.js:3030-3031  路由 /dashboard 与 /dashboard/notices/ack
  └─ :2429-2434  createDashboardService({ readUnified, readQqConfig, bridgeStatus, callBridge,
                  currentDshUrl, VERSION, moduleHost, stateDir: QQ_STATE_DIR(), readJson,
                  writeJsonAtomic, json, readBody })   // 只读聚合；唯一写入是 state/dashboard-notices-ack.json
plugins/SurfCore-X/lib/services/dashboard.js
  ├─ 615-626 handleDashboard（只允许 GET；其它 405 dashboard.method；异常 500 dashboard.build.failed）
  ├─ 582-613 buildDashboard（time / core / modules / qq / notices）
  ├─ 252-307 buildCore（agent 配置掩码、mode/localMode、端口、MCP、snowlumaDesktop）
  ├─ 309-359 buildModules（moduleHost.collectDashboardSections）
  ├─ 534-580 buildQq → callBridge('/api/dashboard/qq',{timeoutMs:8000}) ／ state 缓存降级
  ├─ 361-532 buildQqSection（roles / 群 / 私聊 / 角色与 ownerQQ 合并）
  ├─ 212-229 activeNotices（24h TTL + ack 过滤 + 去重 + 升序）
  └─ 628-676 handleNoticesAck（写 state/dashboard-notices-ack.json）
```

**B. 仪表盘 → 桥接的 QQ 概览**

```
dashboard.js:534-580 buildQq
  ├─ 535-536  读 state/qq-overview.json 缓存
  ├─ 542-547  桥接未运行 → degraded + error{code:'qq.bridge.not-running', error:'QQ 桥接没有运行，只能用缓存数据', hint:…}
  └─ 548-576  桥接运行 → callBridge('/api/dashboard/qq', {timeoutMs:8000})
                ├─ 正常 → degraded:false，overview = data
                ├─ data.degraded:true → 用 data.cached + data.error → qqError（缺省 qq.overview.degraded）
                └─ 抛错 / 404 / 非 ok → 本地缓存 + qq.overview.unavailable（hint：确认桥接控制台可访问、consoleToken 一致后重试）
src/bridge/console.js:884-925  GET /api/dashboard/qq（console token 鉴权之后；agent 调用头已在白名单规则被挡掉）
  ├─ 889  makeConsoleQqRpc({ qqEngine, bot })（L70-85：优先 qqEngine.request(action, params, {timeoutMs:8000})，退回 bot.request）
  ├─ 890-903  rpc 为 null → 200 {ok:true, degraded:true, cached, error:{code:'qq.rpc_unavailable', hint:'重启 QQ 桥接；看桥接日志里 qqEngine / bot 的初始化报错'}}
  ├─ 905-908  buildQqOverview(rpc, { socialV2, groupProfile, ownerQQ })（L87-221）
  │              get_login_info → get_group_list（失败抛 `get_group_list 失败：…`）→ get_friend_list（失败容忍）
  │              → 逐群 get_group_member_list / get_group_member_info（并发上限 4，L49-62）→ 角色表 / 管理员 / 群主
  │              → 群名与人数 groupProfile → 最近消息取 state/social-v2.json 各会话末 50 条
  │              消息经 dashboardQqTrimMessage（L28-47）只留 {seq,messageId,sender,userId,text,plain,time,isSelf,isOwner,ownerLabel,role}
  │              成功：atomicWriteJson(state/qq-overview.json, overview)（失败只 log）→ {ok:true, degraded:false, ...overview}
  └─ 909-923  抛错 → 200 {ok:true, degraded:true, cached: prev, error:{code:'qq.overview_failed', hint:'确认 SnowLuma / QQ 在线…'}}
```

**C. QQ 通知采集 → 展示 → 确认**

```
src/runtime/main.js（在 QQ 桥接进程内，随 runBridge 起）
  ├─ 8025-8029 注释 + DASHBOARD_NOTICES_FILE=state/dashboard-notices.json + 上限 200
  ├─ 8073-8121 recordDashboardNotice(partial)：同步读-改-写 state/dashboard-notices.json，
  │              构造 {id: randomUUID(), type, groupId, groupName, userId, name, operatorId, operatorName,
  │              time, text, durationSec?} → 读旧 → push → atomicWriteJson({items: slice(-200), updatedAt})
  │              后台 async 补群名（ensureGroupMeta）、成员名 / 操作人名（resolveGroupMemberName）并按 id 回写
  ├─ 8048-8071 dashboardNoticeText：mute/unmute/kick/leave/admin_set/admin_unset/join 的中文文案
  │              （如 mute：`${op} 在「群名」禁言了 ${who}` + 时长 秒/分钟/小时；unmute：`…解除了 ${who} 的禁言`；
  │                kick：`… 将 ${who} 移出了「群名」`；leave：`${who} 退出了「群名」`；join：`${who} 加入了「群名」`）
  └─ 8123-8173 bot.onNotice 四个事件：
        group_ban（8123-8137：sub_type ban→mute 带 durationSec；lift_ban→unmute）
        group_decrease（8138-8150：leave→leave；kick/kick_me→kick）
        group_admin（8151-8163：set→admin_set；unset→admin_unset）
        group_increase（8164-8173：join）
        全部 try/catch，失败只 log（`采集禁言通知失败:` 等），不影响消息主链路
desktop/renderer/dashboard.jsx:1194-1224
  ├─ visibleNotices = data.notices 过滤掉本页已 ack 的（ackedIds）
  ├─ NoticesModal（L868 起）→「确认」→ ackNotices() → postJson('/dashboard/notices/ack', {ids})
  └─ 成功：ackedIds 加入 → await load()；失败：ackError（toErrorView）显示在弹窗
dashboard.js:628-676 handleNoticesAck
  ├─ 只允许 POST（405 dashboard.ack.method）；JSON 解析失败 400 dashboard.ack.invalid_json；
  │  body 非对象 400 dashboard.ack.invalid_body；ids 去重去空；!all && 空 → 400 dashboard.ack.empty
  ├─ all:true：把 active 通知 id 全加入 ackIds，until=now；否则把传入 ids 加入 ackIds
  └─ 写 state/dashboard-notices-ack.json {ids, until, updatedAt}；失败 500 dashboard.ack.write_failed
```

**D. 模块主页面分区（manifest 声明 + 运行时注册）**

```
5 个内置模块 manifest app.sections（见「修法」表）→ registry.js:109 normalizeSections（L131-171）
  ↓
模块 index.js setup 里 ctx.dashboard.register({ id, title, order, icon, kind:'status', collect: async () => ({...}) })
  → registry.js:991-1022（校验 + sections.set + 返回 dispose）
  ↓
dashboard.js:309-359 buildModules → moduleHost.collectDashboardSections()（registry.js:1303-1382）
  ↓
desktop/renderer/dashboard.jsx:134-176 buildCardDefs → 追加 section:<moduleId>:<sectionId> 卡
  → 781 SectionCard 渲染 data 或 error
```

**E. SnowLuma 自动管理**

```
desktop/main.cjs:72-136 whenReady
  ├─ 101-106  startHost → createWindow → loadURL（先首屏）
  ├─ 114-131  未设 SURFCORE_SKIP_AUTOSTART → 动态 import host/snowluma.mjs → 后台
  │            ensureSnowLuma({ dataDir: appRoot, log, signal: snowLumaAbort.signal })
  │            .catch(reportSnowLumaFailure)   // L18-44：写 failed 状态 + console.error，绝不抛
  └─ 153-182  before-quit → host.close()（清插件资源、停 QQ 桥接）→ snowLumaAbort.abort()
              → Promise.race([stopSnowLuma({ dataDir: appRoot }), 2000ms]) → app.quit()
desktop/host/snowluma.mjs
  ├─ 状态文件 <dataDir>/state/snowluma-desktop.json（L64-66 路径；L73-86 build；L89-96 read；L102-115 原子写：.tmp + rename）
  ├─ 374-616 ensureSnowLuma（不抛异常：失败写状态文件并返回 failed）
  │    ① 443-460 OneBot 端口(http/ws) 已在听：不拉起；prevOwnedAlive（owned:true 且 pid 存活）→ running(owned:true 沿用 pid)
  │              否则 external（hint：不是本应用拉起的，退出不会关闭）
  │    ② 463-476 WebUI 端口在听而 OneBot 未开 → needs-login（给 webuiUrl，让用户扫码登录，不重复启动）
  │    ③ 481-493 没找到安装 → not-installed（error/hint 指向 config.snowluma.homeDir / launcherPath / SNOWLUMA_HOME）
  │    ④ 253-289 resolveSnowLumaLaunchSpec：入口 <home>/index.mjs（或 launcherDir/、<home>/app/）；
  │              node 命令优先 <home>/node.exe（或 launcherDir/、<home>/app/）→ env.DSH_NODE → 'node'；cwd=<home>；args=[entry]
  │    ⑤ 505-543 写 starting → spawnProcess({command,args,cwd,windowsHide:true,stdio:'ignore',detached:false})（L312-319）
  │              → 记 pid（child.pid 存 ownedChildren Map L45/L537）→ 写 starting owned:true pid
  │    ⑥ 546-563 轮询 http/ws 端口：每 400ms 一次，最多 40 秒（L38-42）
  │    ⑦ 565-573 端口开 → running（owned:Boolean(pid), pid）
  │    ⑧ 575-604 失败：超时且自己 spawn 过 → killProcess({pid, homeDir}) 只清自己 PID（L576-584）；
  │              error 分类 timedOut / spawnError / exited / 未知；写 failed（owned:false, pid:null, error, hint）
  ├─ 630-727 stopSnowLuma（不抛异常）
  │    - 无记录 → 返回 stopped（不写文件）；previous.owned !== true → 原样返回，不杀任何进程
  │    - pid 已死 → 只写 stopped / owned:false 清过期记录
  │    - 重新 discoverInstall / normalize config.homeDir → sameSnowLumaPath 与记录 homeDir 比较（L343-353，win32 小写）
  │      不一致 → 写 external + error（`记录的 SnowLuma 目录（…）与当前安装目录（…）不一致，未结束 PID …`），不杀
  │    - 一致 → killProcess（L332-341：win32 `taskkill /PID <pid> /T /F`）→ 成功写 stopped；
  │      失败写 failed `停止 SnowLuma 进程失败（PID …）：…` + hint
  └─ 位置/端口解析：L145-151 ports（httpUrl→3000 / wsUrl→3001）；L166-203 WebUI（显式 webuiPort 优先；
        依次 <launcher>/app/config/runtime.json、<home>/app/config/runtime.json、<home>/config/runtime.json、
        <launcherDir>/app/config/runtime.json、<launcherDir>/config/runtime.json，默认 5100；
        本机 D:\SnowLuma 是 <home>/config/runtime.json 布局 → 5099）
仪表盘读状态：dashboard.js:591-594 读 state/snowluma-desktop.json → buildSnowlumaDesktopView（L93-106）→ core.snowlumaDesktop
```

**还有谁读这些文件 / 接口**（grep 结果，不凭记忆）：

- `GET /dsh-surfcore/api/dashboard`：只有 `desktop/renderer/dashboard.jsx:934` 调；测试 `plugins/SurfCore-X/scripts/test-dashboard.mjs` 与 lead 的临时 E2E 脚本调。
- `POST /dsh-surfcore/api/dashboard/notices/ack`：只有 `dashboard.jsx:1212` 调。
- `GET /api/dashboard/qq`：`dashboard.js:551`（callBridge，带 console token）调；`console.js:884` 路由；`test-dashboard.mjs` 用 mock；没有别的调用方。
- `state/dashboard-notices.json`：写 `src/runtime/main.js:8040-8046`（`writeDashboardNotices`）与 L8073-8121；读 `dashboard.js:179-191 readNoticeFiles`。没有别的读写方。
- `state/dashboard-notices-ack.json`：写 `dashboard.js:671`；读 `dashboard.js:179-191`。
- `state/snowluma-desktop.json`：写 `snowluma.mjs:102-115`、`desktop/main.cjs:23/32-36`；读 `dashboard.js:591`、`snowluma.mjs:89-96`。
- `state/qq-overview.json`：写 `console.js:907`（原子写）；读 `dashboard.js:535`；另有 `console.js` 内既有的 `/api/status` 不读它。
- `state/social-v2.json`、`state/self-identity.json`：dashboard 只读（L597-598）；其余读写方是主循环（不在本轮改动）。
- `registry.js` 的 `collectDashboardSections`：`dashboard.js:309-359 buildModules` 调；`test-module-sections.mjs` 直接调。
- `ctx.dashboard.register`：五个内置模块 `index.js` 的 setup 调；文档 `registry.js:37-40`。

### 2. 机制

- **契约「`ok:false` 必须带 code / error / hint」贯穿前后端**：`dashboard.js` 的 `fail(code, error, hint)` 生成统一错误体；`api.js:55-69 checkResponse` 除了看 HTTP 状态，还看 `data.ok === false`（防止 200 里藏业务失败）；`toErrorView`（L17-37）保证 hint 永远有值；`ErrorBlock`（dashboard.jsx:193）按 `code/error/hint` 三行展示。仪表盘整页错误有「重试」按钮（L1320-1333），旧数据保留并注明更新时间。
- **所有 QQ 数据都会「降级但可读」**：`buildQq`（dashboard.js:534-580）按 桥接未运行 / 桥接成功但 degraded / callBridge 抛错或旧桥接无该路由 三种情况，都退回本地 `qq-overview.json` 缓存 + 具体的 `qqError`；`buildQqSection` 的 `available/degraded/error` 字段给前端 ErrorBlock 显式展示。这样「桥接挂了 / 还没重启出新路由」不会让整个仪表盘 500——只有本地无缓存时前端才显示空态 + 错误。
- **角色与 owner 的合并规则**：`mapQqMessage`（dashboard.js:116-151）与 `buildQqSection` 把多个来源（QQ 群成员列表的 role、ownerQQ、isOwnerFlag、ownerLabel）合并成 `owner|admin|member`；`ownerQQ` 取真实 `config.json` 的 `readQqConfig().config.ownerQQ`（L599-606），`cfg.admin.qq` 与 `cfg.ownerQQ` 依次兜底；当前登录账号等于 ownerQQ 时强制 `isOwner/isAdmin`。前端群成员标签 L707（`adminTag`）与消息发送者 L752/L753（`isAdminMessage(m)` / `isOwner && ownerLabel`）。
- **通知是「同步落盘 + 后台补名（最终一致）」**：事件回调里 `recordDashboardNotice` 先把带 UUID 的通知原子写入（快、不会因为取群名超时丢通知），群名 / 昵称 / 操作人名在 async IIFE 里取回后按 id 重读-更新-重写；失败只记日志。`activeNotices`（L212-229）过滤：超过 24h、`ackIds` 命中、`time <= until`（`all:true` 确认时写入的「截至此刻」水位——既确认当下全部，也盖住之后读到的同一批旧通知），按 id 去重，`time` 升序，最后 `slice(-50)` 保留最新的 50 条。
- **模块分区的优先级与隔离**：manifest `app.sections` → 规范化（`normalizeSections` L131-171：id 不合法 / title 缺失 / 超过 12 个的上限 / 重复 id → 写 warnings 并丢弃，不抛，坏清单不拖垮整个模块）。运行时 `ctx.dashboard.register` 注册的 collector 与 manifest 分区同 id 时**运行时优先**（`collectDashboardSections` 以 `${moduleId}\0${id}` 为 key 合并）；`collect` 执行失败或超时（默认 3000 ms，可用 `SURFCORE_MODULE_DASHBOARD_TIMEOUT_MS` 调，夹在最小 50）只给该项 `error:{code:'dashboard.section.failed', error, hint:'打开模块日志查看；或在设置页停用该模块'}`，其它分区不受影响，并写 module 日志。模块停用 / 卸载时 `record.dashboardSections.clear()`（L741/L768 的清理路径，L811 初始化 Map）。
- **布局是纯函数 + 指针状态机**：`loadLayout` / `clampRect` / `gridMetrics` / `computeAutoLayout` / `reconcileLayout`（dashboard.jsx:22-132）不依赖 DOM；指针拖动（`beginMove`/`beginResize` + pointer capture）只存 `active {id, mode}`，移动结束 `persistLayout` 写 localStorage（L1011-1019）。`hidden` 是「移除」的实现（不是删 def）：`removeSection` 置 `hidden:true`，于是「添加分区」的下拉还能找回；「重置布局」`computeAutoLayout` 重建全量布局。容器宽变化（ResizeObserver L984-1003）→ `reconcileLayout` 重新 clamp 并保留用户坐标；`localStorage` 写失败会显示 `saveError` 警告条（L1314-1318）。
- **设置页签首次访问才挂载，之后 `display:none` 常驻**（main.jsx:214-303，settingsVisited L218）：避免每切一次页签就丢插件设置里没保存的修改与当前子页签；`Pills` 开关每 5 秒仅在 `document.hidden` 为 false 时刷新（L52-58），切换失败把 `error/hint` 显示在 `sc-err`（L133-137）。
- **SnowLuma 所有权模型**：状态文件是唯一「所有权凭据」= `{state, owned, pid, homeDir, webuiUrl, error, hint, updatedAt}`；`owned:true` 只在我们真的 spawn 了 child 之后写（L537-543），`detached:false` 且 `windowsHide:true` 让 child 是「我们的」；停止时三重校验（owned:true + pid 存活 + 当前安装目录与记录 homeDir 相同）才发 `taskkill /PID /T /F`；`external` / `needs-login`（非 owned）/ 已死 pid 一律不杀；目录漂移写 `external` 并给出 error+hint 让用户手动结束旧 PID。`ensureSnowLuma` 的任何失败都写 `failed` 状态（带 error/hint）供仪表盘呈现——失败是**可见**的，不只是日志。
- **时序**：`ensureSnowLuma` 放在 `win.loadURL(host.url)` 之后的 background Promise，不阻塞首屏；此时 QQ 桥接可能已经被插件启动并尝试连 SnowLuma 失败——`SnowLumaWebSocketClient` 构造传了 `reconnect:true`（main.js 注释 L8002-8007、L8256-8266），首连失败只记日志，等 SnowLuma 拉起后自动重连。退出顺序固定：先 `host.close()`（插件清理函数会 `stopBridge` 停 QQ 桥接）→ 再 `stopSnowLuma` → `app.quit()`；两段各自 catch + 2 秒 `Promise.race` 超时，不卡退出。
- **SnowLuma 发现规则复用**：动态 import `plugins/SurfCore-X/lib/snowluma-install.js` 的 `findSnowLumaInstall` / `normalizeSnowLumaInstall`（snowluma.mjs:210-245），与插件用同一套安装目录口径（`launcherPath` → `homeDir` → `SNOWLUMA_HOME`/`SNOWLUMA_DIR` → 常见目录），避免两处各写一份导致「插件认、桌面壳不认」。
- **安全边界**：`apiKey` 只输出 `apiKeyMasked`（`maskApiKey` L52-57：空串→`''`；长度≤4→`********`；否则 `****`+后 4 位）与 `apiKeySet` 布尔；`/api/dashboard/qq` 在 console token 鉴权之后（与 `/api/status` 同规则）；`dashboardQqTrimMessage` 明确剔掉媒体与 token；通知文案只用昵称 / QQ 号，不写 access token；`dashboard.js` 唯一写入是 `state/dashboard-notices-ack.json`，不碰 `config.json`。

### 3. 爆炸半径

- **进程**：1 个桌面壳（Electron 主进程，宿主 HTTP 在进程内）+ 1 个 QQ 桥接子进程（插件拉起，运行 `main.js` 主循环）+ 0~5 个 MCP 子进程 + **0~1 个新增的 SnowLuma node 子进程**（仅当没在监听、找到已安装、且未被 `SURFCORE_SKIP_AUTOSTART` 关掉时 spawn）。不新增常驻进程类型（SnowLuma 是可选 child，随主进程退出）。
- **读取面**：新增 3 个 HTTP 读接口：`GET /dsh-surfcore/api/dashboard`（插件宿主）、`GET /api/dashboard/qq`（桥接 console）、原有 `/api/status` 等不动。读者只有桌面 UI（5s 一次，另加手动刷新）与测试。
- **写入面**：新增 4 个 state 文件，都在 `<dataRoot>/state/`：`dashboard-notices.json`（main.js，≤200 条，原子写）、`dashboard-notices-ack.json`（dashboard.js）、`snowluma-desktop.json`（snowluma.mjs / main.cjs）、`qq-overview.json`（console.js，原子写）。**不写用户 config**；数据目录属于用户数据，回滚代码后可保留不影响旧逻辑。
- **静默 / 报错等级**：仪表盘错误一定有 UI 呈现（整页 `sc-error-panel` + 重试、卡片内 `ErrorBlock`、SaveError 行、通知弹窗 `ackError`、SnowLuma 失败的 `failed` 状态）；只有两处是「只写日志」的局部降级：通知补名失败（不影响主通知已落盘 + 有兜底文案）与 SnowLuma 自动启动异常后的 console.error（同时写 failed 状态）。评分：静默≈2，报错覆盖多处。**没有新增花钱路径**（不调模型、不调外部付费 API）；自动拉起 SnowLuma 后 QQ 桥接可能恢复在线并按原有规则消耗模型 token（这是用户原本手动开 SnowLuma 的同样后果）。
- **误杀风险**：`stopSnowLuma` 仅当 `owned:true && pid 存活 && 目录一致` 才 `taskkill /PID /T /F`；PID 复用被「目录一致」挡住；状态文件被外部篡改理论上可构造任意 pid+目录，但它在用户自己的数据目录内（与 `config.json` 同信任边界）。`external` 与 `needs-login`（非 owned）不杀。`SURFCORE_SKIP_AUTOSTART=1` 可整体关自动拉起。
- **安全 / 密钥**：仪表盘不输出 `apiKey` 原文（mask + set）；QQ 概览不输出 token / 媒体；通知不含 token；status 文件不含密钥。错误提示不含密钥。
- **界面影响**：3.0.0 桌面窗口从「整页设置」改为「主页面 + 设置」两页签；旧设置页能力原样保留（同组件、同挂载）；DSH 插件模式没有桌面壳，不受「自动拉起 SnowLuma」影响（但 `/dsh-surfcore/api/dashboard` 路由在插件宿主里同样存在，只是 DSH 侧没人调用、无副作用）。

### 4. 取舍

| 决策 | 备选 | 为什么选现在这条 |
| --- | --- | --- |
| **一个服务端只读聚合接口** `GET /dsh-surfcore/api/dashboard`，一次轮询出全量 | B：前端分别调 `/api/status`、`/app/modules`、`/api/config`、桥接 3100 端口的 `/api/dashboard/qq` 自己拼 | 前端不碰多端口 / CORS / console token；角色与 ownerQQ 合并、QQ 缓存降级、失败归一都在服务端一次做完；5s 轮询 1 个请求而不是 N 个；服务端可依赖注入、易测。成本是多一个服务模块和路由（约 680 行）。 |
| QQ 概览由**桥接控制台**提供 `GET /api/dashboard/qq` | 桌面宿主直接起 OneBot 调用；或让仪表盘只读 `social-v2.json` | QQ RPC（qqEngine / bot）只在桥接进程里，console 已有 token 鉴权与 `callBridge` 通道；宿主不重复实现 RPC。桥接不可用时 `buildQq` 退回上次 `qq-overview.json` 缓存，降级可见。 |
| **降级返回 200 + degraded 标志**（而不是 5xx） | 让 `/api/dashboard/qq` 失败即 500，dashboard 整页 500 | QQ 只是仪表盘的一块；整页 500 会把 core / modules / 通知全打没。分段降级让「桥接挂了」只影响 QQ 卡片并显示 error/hint。 |
| **通知走「落盘队列 + 5s 轮询 + ack 水位」** | WebSocket / SSE 推送；或干脆不做通知 | 轮询与仪表盘刷新同一节拍，不引入长连接与额外鉴权；ack 水位（ids + until）让「确认」持久生效，刷新 / 重启不重弹；通知事件与消息主链路解耦，失败只 log。代价：最多 5s 延迟、通知最多 50 条展示（落盘 200 条）。 |
| **模块分区 = manifest 静态声明 + 运行时 collector，服务端聚合** | 前端按 manifest 渲染一个通用「模块」卡；或让模块自己渲染 HTML | manifest `app.sections` 让停用模块也有占位卡；运行时 `ctx.dashboard.register` 可以带动态数据；collector 在 registry 侧统一做超时（3s）+ 失败隔离 + 同 id 覆盖，前端只渲染 `data/error`，不执行外部代码。 |
| **SnowLuma「发现已装 + 只拉起自己 spawn 的 + 退出只杀自己且目录一致的」** | A：打包 SnowLuma 一起分发；B：完全手动启动 | EULA §5.4 明确禁止随仓库分发 / 打包 SnowLuma（A 不行）；B 正是用户痛点。折中：复用插件 `findSnowLumaInstall` 的发现规则、状态文件记录 `owned/pid/homeDir`、停止前三重校验。 |
| **状态文件作为所有权凭据** + `detached:false` | 每次退出用端口占用去猜 / 用进程名 `taskkill /IM` 全杀 | 进程名全杀会误杀用户自己开的 SnowLuma（`external`）；端口猜不出是谁拉起的。状态文件 + 存活的 pid + 目录一致是「最小可杀集合」。 |

### 5. 生效与重启

| 改了什么 | 谁读它 | 生效动作 |
| --- | --- | --- |
| `desktop/renderer/*.jsx`、`index.html` | Electron 窗口（`bundle.js`） | 先 `node desktop/scripts/build-renderer.mjs` 重建（本轮 20:12:45 已重建：`bundle.js` 660,504 B），再**重启桌面应用**（关窗 → 重开）。`bundle.js` 是 gitignore 的构建产物，不入库 |
| `desktop/main.cjs`、`desktop/host/snowluma.mjs` | Electron 主进程（`whenReady` / `before-quit`） | **重启桌面应用**。退出旧实例会走旧 `before-quit` 逻辑；新逻辑下一次启动才生效 |
| `plugins/SurfCore-X/lib/services/dashboard.js`、`lib/index.js`、`lib/modules/registry.js`、5 个内置模块 `manifest.json` / `index.js` | 插件宿主 `apply(ctx)`（桌面壳的 `startHost` 进程内；或 DSH 插件加载器） | **重启桌面应用**（或 DSH 模式下重新加载插件） |
| `src/bridge/console.js` | QQ 桥接子进程（console HTTP 服务） | **重启 QQ 桥接**（设置页「重启 QQ 桥接」，或停掉后重新拉起）；不重启桥接时 `GET /api/dashboard/qq` 是 404 → 仪表盘 QQ 卡片降级显示缓存 + `qq.overview.unavailable` |
| `src/runtime/main.js`（通知采集） | QQ 桥接子进程（`bot.onNotice` 接线） | **重启 QQ 桥接**，否则不会产生 `dashboard-notices.json` |
| `state/snowluma-desktop.json` | 仪表盘（`buildDashboard` 每次请求重读） | 不需要重启；最多 5s 自动刷新（或点「刷新」）就能看到 |
| `state/dashboard-notices.json` / `dashboard-notices-ack.json` / `qq-overview.json` | 仪表盘 / 桥接 | 不需要重启；下一次请求 / 轮询生效 |
| `config.json` 的 `snowluma.*` | `snowluma.mjs`（下一次 `ensureSnowLuma`/`stopSnowLuma`） | **重启桌面应用**（或下次退出时 `stopSnowLuma` 也用新配置判断目录一致） |
| 环境变量 `SURFCORE_SKIP_AUTOSTART=1`、`SURFCORE_MODULE_DASHBOARD_TIMEOUT_MS` | main.cjs / registry.js | 启动前设置；重启桌面应用生效 |

> 注意：仅替换 `plugins/` 下的文件而不重启桌面壳，窗口里仍是旧的 `bundle.js` 与旧的插件实例；仅重建 `bundle.js` 不重启窗口，页面不会自动热更新（`loadURL` 只在启动时走一遍）。主页面轮询只负责刷新**数据**，不重新加载页面代码（Vite HMR 未启用）。

### 6. 验证

**可直接复制（仓库根 `_dev/surfcore` 下）**

```powershell
cd 'E:\项目（DeepSeek Harness）\SurfCore-X\_dev\surfcore'
# 本轮新增的三支测试 + 全量审计（本 case 2026-12-19 20:41–20:42 实跑，均 exit 0）
node plugins/SurfCore-X/scripts/test-dashboard.mjs
node plugins/SurfCore-X/scripts/test-module-sections.mjs
node scripts/test-snowluma-manager.mjs
node scripts/test-audit.mjs
# 重建渲染包（源码冻结后已做过一次：bundle.js 660,504 B / bundle.css 75 B，20:12:45）
node desktop/scripts/build-renderer.mjs
# 若需要重新打包（由 lead 做，不是本 case 做的）：node scripts/build-portable.mjs
```

**预期输出（实测）**

| 命令 | 预期 / 实测输出 | 退出码 |
| --- | --- | --- |
| `node plugins/SurfCore-X/scripts/test-dashboard.mjs` | 末行 `dashboard tests OK`（覆盖 buildCore / buildModules / buildQq 降级与角色合并 / activeNotices / handleNoticesAck 等，mock 化、无网络） | 0 |
| `node plugins/SurfCore-X/scripts/test-module-sections.mjs` | `模块主页面分区测试：通过 3 组，失败 0 组（临时目录已清理：…）`（manifest `app.sections` 规范化、`collectDashboardSections`：manifest + 运行时、排序、覆盖、失败隔离、超时、停用清理、内置模块 collector 结构化数据） | 0 |
| `node scripts/test-snowluma-manager.mjs` | `全部通过：14 项（临时目录已清理，未启动真实进程、未打开真实端口）`（状态文件原子写；运行中/外部/需登录/未安装/启动超时等分支 Fake 注入） | 0 |
| `node scripts/test-audit.mjs` | 末尾 `Audit suite: 94/94 scripts passed.` | 0 |
| `node desktop/scripts/build-renderer.mjs` | 生成 `desktop/renderer/bundle.js`（660,504 字节）与 `bundle.css`（75 字节） | 0 |

**本轮其它已跑过（lead 2026-12-19 20:32–20:35 实报；本 case 未逐支复跑）**

- 既有回归：`test-modules` 23 通过、`test-modules-route` 9 通过、`test-module-selfcheck`、`test-qq-extra` 9、`test-voice-health` 通过、`test-bili-automation` 通过、`test-local-agent` 通过、`test-qq-engine` 70 通过、`test-qq-engine-bot` 5 通过、`test-qq-runtime` 290 通过、`test-host-smoke` → `SMOKE OK`。
- 真实宿主临时 E2E（lead）：用 temp config + `startHost()` 起并发 `GET /dsh-surfcore/api/dashboard` → 200 且 `{ok:true,time,core,modules,qq,notices}` 形状完整；`core.ports.snowlumaWebui === 5099`；通知写入 → 出现 → ack → 清空；空 body `POST notices/ack` → 400 `dashboard.ack.empty`；放入 `qq-overview.json` + `social-v2.json` + `self-identity.json` 后角色 / 群名 / 私聊回退生效；`/api/dashboard/qq` 在无 rpc 时 200 degraded。
- 无头 Edge + CDP 两套探针（lead）：27 步 + 13 步通过——真实仪表盘渲染核心卡 / QQ 卡 / 模块 section 卡、错误面板 + 重试、拖动 / 缩放 / resize 持久化、通知弹窗 + 确认、添加 / 移除 / 重置布局、设置页签保留未保存修改、设置页报红不白屏、刷新按钮。

**构建与同步**

- `desktop/renderer/bundle.js` 20:12:45 重建 660,504 字节、`bundle.css` 75 字节（上一轮为 618,723 / 604.2 KiB）。
- 便携包（`node scripts/build-portable.mjs` exit 0，20:54:14 完成；构建日志确认 `src/agent/`、`src/qq-runtime/`、`dsh/agent-presets` 4 个 preset、6 个 MCP 入口进包）：`dist/SurfCore-X-3.0.0-win-x64.zip` 最终 **202,694,091 字节 / 5,688 条目 / 20:57:45**（20:54:14 初建 202,694,084 字节；20:57 把回填后的 README 同步进 dist 并重打 zip，README 哈希与源码一致 `44270BE3C4BBD104`）。`dist/portable/SurfCore-X-3.0.0-win-x64/resources/app/` 实际为平铺布局：`host/snowluma.mjs`（31,688 字节，sha256 前 16 位 `159A723FED9B7EA2`）、`renderer/bundle.js`（660,504，`2272B208A51CCA8B`）、`renderer/bundle.css`（75，`BAB79E8080A784D1`）、`main.cjs`（8,315，`2E7170B70DDEC316`）、`plugins/SurfCore-X/lib/services/dashboard.js`（28,830，`1E86A56392554736`）、`plugins/SurfCore-X/lib/modules/registry.js`（65,994，`9254D7B8548BAA3F`）、`src/bridge/console.js`（300,167，`EB209D82DA730DBD`）、`src/runtime/main.js`（442,450，`F6C0D70BE85904D9`）；`state/` 0 个文件且无 `config.json`；app `package.json` version=3.0.0 main=main.cjs；`renderer/` 只含构建产物（bundle.js / bundle.css / index.html），不含 `.jsx` 源文件。源码↔dist 上述 8 个关键文件 SHA-256 前 16 位全部一致。
- D/E 同步：D `D:\才不是大肥鱼\surfcore`（src / dsh / plugins\SurfCore-X / docs / scripts / tools + README*/RULES/config.example.json；`plugins\surfcore` 为指向 `plugins\SurfCore-X` 的 junction；关键文件哈希与源码一致，用户 `config.json` 未动）；E `E:\SurfCore-X-3.0.0-win-x64\resources\app`（src / dsh / plugins / host / renderer / scripts / tools + main.cjs / package*/README*/RULES / config.example.json / LICENSE；关键 9 个文件哈希与源码一致；**用户 `config.json`（10,082 字节，mtime 19:48:43）与 `state/`（5 个文件，mtime 19:52:23）保留未覆盖**）。

### 7. 回滚与残余（含未验证）

**回滚**

- 全部改动在工作区、未提交、未 bump 版本（`commits=worktree`）。已跟踪文件（`src/runtime/main.js`、`src/bridge/console.js`、`plugins/SurfCore-X/lib/index.js`、`lib/modules/registry.js`、`lib/client.js`、5 个内置模块 `manifest.json` / `index.js`、`plugins/surfcore/` 镜像、`CHANGELOG.md`、`docs/*`、`README*`）先 `git diff -- <file>` 核对、备份到 `_backups/` 后 `git checkout -- <file>`；新增未跟踪文件 `plugins/SurfCore-X/lib/services/dashboard.js`、`desktop/host/snowluma.mjs`、`desktop/renderer/api.js`、`desktop/renderer/dashboard.jsx`、3 个新测试文件 rename 到 `_backups/` 或 `~/.dsh/_quarantine/`，不做不可逆删除。
- 只撤 SnowLuma 自动拉起：设 `SURFCORE_SKIP_AUTOSTART=1`（`desktop/main.cjs:114`）重启桌面壳即可，无需改代码；已拉起过的进程由退出时的 `stopSnowLuma` 收尾（只杀 owned）。
- 只撤模块分区：「添加分区 / 移除」在前端是布局层（localStorage）；要彻底撤掉可回退 `registry.js`、5 个内置模块 `manifest.json` + `index.js` 的 `ctx.dashboard.register` 段。前端 `buildCardDefs` 对 `modules[].sections` 缺失是容忍的（非数组 → 无 section 卡）。
- `state/` 里新增的 4 个 state 文件是用户数据：回滚代码后可保留，不影响旧逻辑；不要删除用户数据。
- 构建产物：回滚时重新 `node desktop/scripts/build-renderer.mjs`（或从 `_backups/` 取旧 `bundle.js`）并重启桌面应用；`dist/` 恢复旧的 19:40:41 zip 即可。重启桌面应用 + 重启 QQ 桥接后回滚生效（重启矩阵见 §5）。
- 数据库 / 配置兼容：`config.json` 未改结构（`snowluma.homeDir/launcherPath/webuiUrl` 是既有的）；旧 `config.json` 无需迁移。

**残余 / 未验证**

1. **真实 Electron 窗口没有目视**：`bundle.js` 重建成功 + 无头 Edge+CDP 探针（lead）只覆盖了渲染与交互逻辑；真实 Electron 里的主页面、拖拽手感、`localStorage`、设置页 DOM 未做自动断言。
2. **SnowLuma 自动拉起 / 停止没有真实进程端到端**：`test-snowluma-manager` 全是注入 Fake（未启动真实进程、未打开真实端口）；对本机 `D:\SnowLuma` 的真实 `ensureSnowLuma` 拉起、等待端口、退出时 `taskkill /T /F`、以及「`owned:true` 但目录改动时不杀」只有单测。真实 40s 超时路径、真实端口 3000/3001/5099 的探测未跑。
3. **QQ 群通知没有真实事件端到端**：`src/runtime/main.js:8123-8173` 四个 `bot.onNotice` 的采集只静态接线；`recordDashboardNotice` 的字段（`event.sub_type`、`operator_id`、`user_id`、`group_id`、`duration` 等）是否与真实 SnowLuma / OneBot 事件字段一致未在真实 QQ 群验证（无单测断言）。
4. **真实 OneBot RPC 字段未对齐验证**：`buildQqOverview` 对 `get_group_member_list` / `get_group_member_info` / `get_login_info` 的返回只做防御性读取；真实 SnowLuma 返回可能与 mock 有差异（差异时走 `degraded` + 缓存）。
5. **真实 QQ / SnowLuma / OneBot 端到端未测**（沿用前轮残余）：无真实模型 SSE 对话、无真实群消息收发；`npm run test:regressions` 全量未在 20:35 之后复跑；`npm run privacy-scan` 基线失败（既有 89 处 + desktop 误报）未复核；`desktop/node_modules` 随包体积 / 许可证清单未复核。
6. **前轮遗留、未在本次修**：B 站生物钟 / 自动化在独立桌面模式不可用（`src/qq-runtime/scheduler.js` 依赖 `ctx.sessionController` / `ctx.sessions`）；`/model-options` 主要 DSH 驱动；install / diagnose 未适配独立模式；pet-chat LLM 未审核；token 用量契约无 UI 端到端验证（见 `2026-12-19-standalone-local-agent.md` 残余 13）。
7. **构建已完成**：`dist/SurfCore-X-3.0.0-win-x64.zip` 已重建（202,694,091 字节 / 5,688 条目 / 20:57:45，`node scripts/build-portable.mjs` exit 0），D / E 已同步并哈希核对（E 保留用户 `config.json` 与 `state/`）；新文件尚未 `git add`、未 commit、未 bump 版本。
8. `CHANGELOG.md` 本轮未加条目（发布会话按需补）。
9. 未测真实桌面环境下的通知数量上限（落盘 200 / 展示 50）、24h TTL 过期边界与 `all:true` 的 `until` 水位在存在时钟回拨时的行为——只有 `test-dashboard` 的固定时间断言。

## 修法（本批文件清单）

| 文件 | 位置（行号） | 改了什么 / 为什么 |
| --- | --- | --- |
| `plugins/SurfCore-X/lib/services/dashboard.js`（新增 681 行） | `231-676` 主服务；`252-307` buildCore；`309-359` buildModules；`361-532` buildQqSection；`534-580` buildQq；`582-613` buildDashboard；`615-626` handleDashboard；`628-676` handleNoticesAck；`52-57` maskApiKey；`93-106` buildSnowlumaDesktopView；`116-151` mapQqMessage；`179-229` notices；`17-25` 常量 | 只读聚合 core / modules / qq / notices；agent 的 apiKey 只给掩码；QQ 概览失败可降级；通知 ack 唯一写入；全部错误带 `code/error/hint` |
| `plugins/SurfCore-X/lib/index.js` | `77` import；`2429-2434` 依赖注入创建；`3030-3031` 路由 | 接入 `/dsh-surfcore/api/dashboard` 与 `/dashboard/notices/ack` |
| `src/bridge/console.js`（4971 行） | `18-221` 纯函数区（`dashboardQqRole` 24-26、`dashboardQqTrimMessage` 28-47、`dashboardQqMapLimit` 49-62、`makeConsoleQqRpc` 70-85、`buildQqOverview` 87-221）；`880-925` 路由 | 新增 `GET /api/dashboard/qq`：console token 鉴权后实时取 QQ 概览；成功原子写 `state/qq-overview.json`；rpc 不可用 / 抛错都返回 200 + degraded + cached + error |
| `src/runtime/main.js`（8537 行） | `8025-8173` 整个通知区：`8028-8029` 文件名/上限、`8031-8046` 读写、`8048-8071` 文案、`8073-8121` `recordDashboardNotice`、`8123-8173` 四个 `bot.onNotice` | 同步落盘（UUID + 原子写，最多 200），后台补群名 / 昵称；失败只 log，不影响消息主链路 |
| `plugins/SurfCore-X/lib/modules/registry.js`（1402 行） | `32-40` 契约注释；`109` `sections: normalizeSections(app.sections, warnings)`；`131-171` normalizeSections；`255-258` `DASHBOARD_COLLECT_TIMEOUT_MS`；`741/768/811` 清理/初始化；`991-1022` `ctx.dashboard.register`；`1303-1382` `collectDashboardSections` | manifest `app.sections` 规范化（告警不抛）；运行时注册校验（`ModuleError('module.dashboard-section', …)`）与 dispose；collector 超时（默认 3000ms，最小 50，`SURFCORE_MODULE_DASHBOARD_TIMEOUT_MS`）+ 失败隔离 + 同 id 运行时覆盖 + 排序 |
| 5 个内置模块 `plugins/SurfCore-X/modules/builtin/{voice,bili,qq-extra,memory,minecraft}/manifest.json` + `index.js` | manifest `app.sections`（各 1 个 `overview`：voice `mic` / order 40，bili `tv` / 50，qq-extra `puzzle` / 20，memory `book` / 70，minecraft `gamepad` / 80）；`index.js`：voice `:67`、bili `:36`、memory `:61`、minecraft `:83`、qq-extra `:228` 附近 `collect` | 每个模块声明主页面分区并在运行时注册 collector（语音引擎端口 / B 站配置与状态 / 记忆目录统计 / MC 状态 / QQ 拓展状态）；`setup` 内 try/catch 记日志不拖垮模块 |
| `desktop/main.cjs`（182 行） | `16-44` `reportSnowLumaFailure`；`46-48` 单实例锁；`50-70` createWindow；`72-136` whenReady（`101-106` startHost+loadURL、`108-131` 后台 ensureSnowLuma）；`138-151` second-instance / activate / window-all-closed；`153-182` before-quit | 窗口加载后后台自动发现并拉起 SnowLuma（失败写状态文件 + console.error，不影响主流程）；退出先 `host.close()` 再 `stopSnowLuma`（2 秒超时）→ `app.quit()`；`SURFCORE_SKIP_AUTOSTART` 可跳过 |
| `desktop/host/snowluma.mjs`（新增 727 行） | `34-42` 常量；`64-115` 状态文件；`145-203` 端口 / WebUI；`210-245` 安装发现；`253-289` 启动规格；`294-353` 端口探测 / spawn / kill / 路径比较；`374-616` `ensureSnowLuma`；`630-727` `stopSnowLuma` | SnowLuma 状态机：发现 → 已在听（running/external）/ 登录页（needs-login）/ 未安装（not-installed）/ 启动（starting→running|failed）；退出时只杀 owned:true + pid 活 + 目录一致的进程；原子写 `state/snowluma-desktop.json` |
| `desktop/renderer/dashboard.jsx`（新增 1420 行） | `14-19` 常量；`22-132` 布局纯函数；`134-176` buildCardDefs；`285-` CoreCard、`601-` ConversationCard、`781-` SectionCard、`868-` NoticesModal、`193-` ErrorBlock；`921-954` load；`956-972` 5s 轮询；`984-1019` 测量 / reconcile / 持久化；`1194-1224` 通知 ack；`1268-1419` 渲染（添加分区 1279-1301、重置 1302-1310、错误面板 1320-1333、卡片 1354-1413、拖 1365-1373、缩 1399-1410） | 6 张固定卡 + 模块 section 卡；每 5 秒自动刷新；拖动 / 缩放 / localStorage 持久化 / 添加 / 移除 / 重置；错误与降级可见可重试；通知弹窗 + 确认 |
| `desktop/renderer/main.jsx`（重写 305 行） | `27-140` Pills（设置页顶部快捷开关，5s 仅非 hidden 刷新）；`146-176` SettingsView（`QQBIliWhaleSection`，失败可读不白屏）；`178-212` RenderBoundary；`214-303` App（tabs 246-265、Dashboard 280-284、设置页常驻 286-300、刷新 228-233） | 顶栏「主页面 / 设置」双页签；默认主页面；设置页首次打开才挂载但之后 `display:none` 常驻，保留未保存修改；渲染错误有重试 |
| `desktop/renderer/api.js`（新增 169 行） | `3` API 前缀；`5-37` ApiError / toErrorView；`39-45` networkError；`55-69` checkResponse；`71-100` getJson/postJson | 统一请求层与结构化错误（code/error/hint 恒有 hint） |
| `desktop/renderer/index.html`（重写 25,632 B） | `6` title；`7` bundle.css；`402-403` root + bundle.js | 页面壳；新样式；包体改动会随 `build-renderer` 写入 bundle |
| `desktop/renderer/bundle.js`、`bundle.css` | 20:12:45 重建：660,504 B / 75 B（gitignore，不入库） | 由 `node desktop/scripts/build-renderer.mjs` 产出；窗口加载它 |
| `plugins/SurfCore-X/scripts/test-dashboard.mjs`（新增 35,043 B） | — | dashboard 服务 / 降级 / 角色 / notices / ack 的离线测试（`dashboard tests OK`） |
| `plugins/SurfCore-X/scripts/test-module-sections.mjs`（新增 31,602 B） | — | manifest sections / collectDashboardSections / 内置 collector 三组测试 |
| `scripts/test-snowluma-manager.mjs`（新增 23,035 B） | — | SnowLuma 状态机 / 原子写 / 只杀 owned 的 14 项（注入 Fake） |
| `docs/cases/2026-12-19-dashboard-home.md`（本文） | — | 案例记录 |
| `docs/cases/README.md`、`docs/RELEASE-QUEUE.md`、`docs/HANDOFF.md`、`README.md`、`README.en.md` | — | 索引、待发布批次（含交接块）、交接状态、用户文档（桌面主页面 / 设置 / SnowLuma 自动管理；dist 待 lead 重建） |

> 其它同批工作区改动（`src/agent/`、`desktop/host/server.mjs`、`src/qq-runtime/`、`lib/store.js` 等）来自之前的批次（`2026-12-19-standalone-local-agent.md`、`2026-12-19-desktop-300.md` 等），不在本轮范围，未在此表重复。

## 交接块（可直接转发给发布会话）

```text
批次：2026-12-19 20:35 · 桌面主页面「仪表盘」、设置页签、模块主页面分区与 SnowLuma 自动管理（待发布）
覆盖：commit 75c6080 之后的未提交工作区改动（commits=worktree；在 19:15 / 19:40 独立运行批次之上）
改了哪些文件：
  - 新增 plugins/SurfCore-X/lib/services/dashboard.js（681 行）：只读聚合服务 —— buildCore（agent 配置掩码/apiKeyMasked、mode/localMode、端口、MCP 服务器、snowlumaDesktop）、buildModules、buildQq/buildQqSection（角色 owner/admin/member、ownerQQ 取真实 config、群/私聊/最近 50 条消息、缓存降级）、activeNotices（24h TTL + ack 过滤 + 去重 + 升序取 50）、handleDashboard（GET，错误 500 dashboard.build.failed）、handleNoticesAck（POST，写 state/dashboard-notices-ack.json；400 dashboard.ack.invalid_json / invalid_body / empty，405 method，500 write_failed）
  - plugins/SurfCore-X/lib/index.js:77 / :2429-2434 / :3030-3031：接入 /dsh-surfcore/api/dashboard 与 /dashboard/notices/ack 路由，依赖注入 readUnified/readQqConfig/bridgeStatus/callBridge/currentDshUrl/VERSION/moduleHost/stateDir/readJson/writeJsonAtomic/json/readBody
  - src/bridge/console.js:18-221（dashboardQqTrimMessage 28-47、dashboardQqMapLimit 49-62、makeConsoleQqRpc 70-85、buildQqOverview 87-221）；:880-925 新增 GET /api/dashboard/qq（console token 鉴权后；qqEngine.request 优先、bot.request 退回；成功原子写 state/qq-overview.json；rpc 缺失/失败 → 200 {ok:true,degraded:true,cached,error:{code:'qq.rpc_unavailable'|'qq.overview_failed',...}}）
  - src/runtime/main.js:8025-8173：QQ 群通知采集（group_ban/group_decrease/group_admin/group_increase 四个 bot.onNotice；recordDashboardNotice 同步原子写 state/dashboard-notices.json 最多 200 条，UUID；后台补群名/昵称/操作人并回写；失败只 log）
  - plugins/SurfCore-X/lib/modules/registry.js:32-40/:109/:131-171（normalizeSections 告警不抛）/:255-258（collect 超时默认 3000ms，SURFCORE_MODULE_DASHBOARD_TIMEOUT_MS，最小 50）/:741/:768/:811（停用清理 Map）/:991-1022（ctx.dashboard.register：id/title/collect 校验 + ModuleError('module.dashboard-section') + dispose）/:1303-1382（collectDashboardSections：manifest app.sections 静态分区 + 运行时 collector，失败隔离 error{code:'dashboard.section.failed',error,hint}，同 id 运行时覆盖，排序）
  - 5 个内置模块 manifest.json app.sections + index.js collector（voice :67 / bili :36 / memory :61 / minecraft :83 / qq-extra :228 附近）：各 1 个 overview 分区；plugins/surfcore/ 镜像同步
  - desktop/main.cjs（182 行）：:16-44 reportSnowLumaFailure（写 failed 状态 + console.error）；:72-136 whenReady 仍先 startHost→loadURL（:101-106）；:108-131 窗口加载后后台 ensureSnowLuma（dataDir=appRoot，AbortController，SURFCORE_SKIP_AUTOSTART 可跳过；失败不阻塞首屏）；:153-182 before-quit：host.close()（停 QQ 桥接等）→ snowLumaAbort.abort() → Promise.race([stopSnowLuma, 2000ms]) → app.quit()
  - 新增 desktop/host/snowluma.mjs（727 行）：状态文件 state/snowluma-desktop.json（.tmp + rename 原子写；字段 state/owned/pid/homeDir/webuiUrl/error/hint/updatedAt；状态 starting|running|external|needs-login|not-installed|failed|stopped）；ensureSnowLuma（:374-616）①http/ws 已在听→running(owned 沿用记录) 或 external；②WebUI 在听→needs-login 不重复启动；③未安装→not-installed；④resolveSnowLumaLaunchSpec（:253-289：<home>/index.mjs + <home>/node.exe → DSH_NODE → node，cwd=<home>，detached:false/windowsHide/stdio ignore）；⑤starting→spawn→轮询 400ms 最多 40s→running；失败/超时清理自己 PID→failed（error+hint）；stopSnowLuma（:630-727）：仅 owned:true && pid 存活 && 当前安装目录与记录 homeDir 相同（sameSnowLumaPath，win32 小写比较）才 taskkill /PID /T /F；external/非 owned/已死 pid 不杀；目录不一致写 external+error 不杀；WebUI 解析（:166-203：显式 webuiPort→runtime.json 多路径→默认 5100；D:\SnowLuma → 5099）；发现复用插件 snowluma-install.js（:210-245）
  - 新增 desktop/renderer/dashboard.jsx（1420 行）：6 张固定卡（core / qq-login / qq-bridge / qq-account / qq-groups / qq-privates）+ 模块 section 卡（id section:<moduleId>:<sectionId>，重名 #n）；每 5 秒轮询 + 刷新按钮；布局纯函数（clampRect/gridMetrics/computeAutoLayout/reconcileLayout）、localStorage['surfcore.desktop.dashboard.layout.v1'] 持久化、拖动/缩放（pointer events）、添加分区 / 移除（hidden）/ 重置布局；整页错误面板 + 重试并保留旧数据；卡片 ErrorBlock 展示 code/error/hint；NoticesModal 通知确认（POST /dashboard/notices/ack {ids}）
  - 重写 desktop/renderer/main.jsx（305 行）：顶栏「主页面（仪表盘）/ 设置」双页签 + 刷新；默认 tab='dashboard'；设置页首次打开才挂载之后 display:none 常驻（保留未保存修改）；Pills 设置页开关 5s 仅在页面非 hidden 时刷新；RenderBoundary + SettingsView 可读错误不白屏
  - 新增 desktop/renderer/api.js（169 行）：API='/dsh-surfcore/api' 统一请求层；ApiError/toErrorView（hint 恒非空）；checkResponse 同时判 !res.ok 与 data.ok===false；getJson/postJson；重写 desktop/renderer/index.html；重建 desktop/renderer/bundle.js（20:12:45，660,504 字节）与 bundle.css（75 字节）
  - 新增测试：plugins/SurfCore-X/scripts/test-dashboard.mjs、plugins/SurfCore-X/scripts/test-module-sections.mjs、scripts/test-snowluma-manager.mjs
  - 文档：新增 docs/cases/2026-12-19-dashboard-home.md；docs/RELEASE-QUEUE.md 顶部批次 2026-12-19 20:35；docs/cases/README.md 索引行；docs/HANDOFF.md 新快照；README.md / README.en.md 桌面主页面（仪表盘）/ 设置页签 / 模块分区 / SnowLuma 自动管理说明（并注明 dist 已由 lead 重建并回填实际产物事实）
测过什么：本 case 2026-12-19 20:41–20:42 亲跑均 exit 0：`node plugins/SurfCore-X/scripts/test-dashboard.mjs` → `dashboard tests OK`；`node plugins/SurfCore-X/scripts/test-module-sections.mjs` → `模块主页面分区测试：通过 3 组，失败 0 组`；`node scripts/test-snowluma-manager.mjs` → `全部通过：14 项（临时目录已清理，未启动真实进程、未打开真实端口）`；`node scripts/test-audit.mjs` → `Audit suite: 94/94 scripts passed.`。lead 2026-12-19 20:32–20:35 实报：test-modules 23 通过、test-modules-route 9 通过、test-module-selfcheck、test-qq-extra 9、test-voice-health、test-bili-automation、test-local-agent 通过、test-qq-engine 70 通过、test-qq-engine-bot 5 通过、test-qq-runtime 290 通过、test-host-smoke SMOKE OK；临时宿主 E2E：GET /dsh-surfcore/api/dashboard 200 且 {ok:true,time,core,modules,qq,notices} 完整、core.ports.snowlumaWebui=5099、通知→ack→清空、空 body POST notices/ack → 400 dashboard.ack.empty、qq-overview.json+social-v2.json+self-identity.json 下角色/群名/私聊回退生效、/api/dashboard/qq 无 rpc 时 200 degraded；无头 Edge+CDP 两套探针 27 步 + 13 步通过（真实仪表盘渲染、错误面板+重试、拖动/缩放持久化、通知确认、添加/移除/重置布局、设置页签保留未保存修改、设置页报红不白屏、刷新）
构建与同步：`node desktop/scripts/build-renderer.mjs` → desktop/renderer/bundle.js 660,504 字节、bundle.css 75 字节（2026-12-19 20:12:45）。`node scripts/build-portable.mjs` exit 0（20:54:14 完成）；最终 dist/SurfCore-X-3.0.0-win-x64.zip 202,694,091 字节（193.3 MB）/ 5,688 条目 / 20:57:45（README 回填后按 build 脚本同款 tar 命令重打；初建 202,694,084 字节）。resources/app 平铺布局：host/snowluma.mjs 31,688（sha16 159A723FED9B7EA2）、renderer/bundle.js 660,504（2272B208A51CCA8B）、renderer/bundle.css 75（BAB79E8080A784D1）、main.cjs 8,315（2E7170B70DDEC316）、plugins/SurfCore-X/lib/services/dashboard.js 28,830（1E86A56392554736）、plugins/SurfCore-X/lib/modules/registry.js 65,994（9254D7B8548BAA3F）、src/bridge/console.js 300,167（EB209D82DA730DBD）、src/runtime/main.js 442,450（F6C0D70BE85904D9），源码↔dist 哈希一致；state/ 0 文件且无 config.json。已同步 D（plugins/surfcore 为 junction，哈希一致，config.json 未动）与 E（关键 9 文件哈希一致；用户 config.json 10,082 字节 mtime 19:48:43 与 state/ 5 文件 mtime 19:52:23 保留）。
建议层级：实现层（桌面壳 + 插件服务 + 桥接 console + QQ 运行时 + 模块注册表；DSH 插件模式/旧设置页向后兼容）
改动层级：实现层（新增 dashboard 聚合服务与 SnowLuma 管理器、桌面渲染重写、模块分区扩展点；无配置结构变更，无需迁移）
case 文档路径：docs/cases/2026-12-19-dashboard-home.md
完整逻辑与爆炸半径：见 case「完整逻辑」七步。进程：1 桌面壳（宿主进程内）+ 1 QQ 桥接 + 0~5 MCP + 0~1 新增 SnowLuma child（可选）；新增读接口 3 个（dashboard、notices/ack 写、console /api/dashboard/qq）；新增 state 文件 4 个（dashboard-notices.json ≤200、dashboard-notices-ack.json、snowluma-desktop.json、qq-overview.json）；不写用户 config、无新增花钱调用、不输出 apiKey 原文（mask + set）。静默≈2（仪表盘错误全部有 UI；仅通知补名失败与 SnowLuma 启动异常的 console 是日志级降级，后者另写 failed 状态）。
失败路径：dashboard handleDashboard 405 dashboard.method / 500 dashboard.build.failed；handleNoticesAck 405 dashboard.ack.method、400 invalid_json/invalid_body/empty、500 dashboard.ack.write_failed（都带 error+hint）；buildQq 降级：qq.bridge.not-running / qq.overview.degraded / qq.overview.unavailable（返回 200，前端 ErrorBlock 展示，保留缓存与旧数据）；console /api/dashboard/qq：qq.rpc_unavailable / qq.overview_failed（200 degraded）；模块 collector 失败/超时：error{code:'dashboard.section.failed', error, hint} 仅该卡；manifest sections 非法写 warnings 丢弃不抛；前端：dashboard.bad-shape、client.network、saveError 警告条、ackError 弹窗、RenderBoundary 渲染出错重试、SettingsView 失败可读不白屏；SnowLuma：ensureSnowLuma 不抛、失败写 state failed（error+hint），reportSnowLumaFailure 模块加载失败时直接原子写兜底。
还没验证：真实 Electron 窗口内目视（只做了 lead 的无头 Edge+CDP 探针，本 case 未复跑）；SnowLuma 真实自动拉起 / 退出 taskkill / 端口探测（test-snowluma-manager 全 Fake，未启动真实进程/端口）；真实 QQ 群禁言/踢人/退群/管理员/入群事件触发通知（只静态接线，无真实事件或单测）；真实 OneBot RPC 返回字段与 mock 的差异（只防御性读取）；真实 QQ/SnowLuma/OneBot 端到端与真实模型 SSE；npm run test:regressions 全量（20:35 后未复跑）；npm run privacy-scan 基线（前轮遗留）；未 git add/commit/bump；CHANGELOG 未补；前轮遗留：B 站生物钟/自动化、/model-options、install/diagnose、pet-chat 未独立适配。
回滚：未提交工作区；已跟踪文件（src/runtime/main.js、src/bridge/console.js、plugins/SurfCore-X/lib/index.js、lib/modules/registry.js、lib/client.js、5 个内置模块 manifest/index.js、plugins/surfcore/ 镜像、docs、README*、CHANGELOG）先备份再 git checkout；新增未跟踪文件（services/dashboard.js、desktop/host/snowluma.mjs、desktop/renderer/{api.js,dashboard.jsx}、3 个新测试）rename 到 _backups/ 或 ~/.dsh/_quarantine/（AGENTS 铁律 6，不做不可逆删除）。只关 SnowLuma 自动拉起：SURFCORE_SKIP_AUTOSTART=1；只回退布局：前端 localStorage（重置布局 / 移除添加分区）；state/ 新增 4 个文件属用户数据，回滚代码后可保留；重新 build-renderer（或取 _backups 旧 bundle.js）并重启桌面应用 + 重启 QQ 桥接即回滚生效。重启矩阵见 case §5。
```

**状态**：待发布
