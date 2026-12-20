# 顶部快捷开关改由插件 app 接口动态提供（补上 MC 操控）

## 现象

- 用户的 MC 操控模块默认关闭，独立桌面顶栏只有 SnowLuma / QQ 桥接 / QQ 语音三个胶囊，「MC 操控」开关不显示；且桌面端此前自己硬编码开关与显隐规则，模块无法自带开关。
- 需求：桌面端（及后续宿主）的顶部快捷开关由插件的 app 接口动态提供，包含 MC 操控。

## 根因

- `desktop/renderer/main.jsx` 的 `Pills()` 里 SnowLuma/QQ 桥接/QQ 语音/MC 操控四颗胶囊是写死的；QQ 语音仅在 `moduleOn('voice')`、MC 操控仅在 `moduleOn('minecraft')` 时渲染。
- `plugins/SurfCore-X/lib/modules/registry.js` 的 `normalizeAppMeta` 只保留 title/icon/order/ui/visible/toggleLabel，manifest 的 `app` 没有承载快捷开关的字段；`/app/modules` 返回里也没有开关清单。E 盘便携版 `config.json` 中 `minecraft:false` → MC 胶囊不出现。

## 完整逻辑

- **链路**：模块 `manifest.json` 的 `app.switches` → `normalizeManifest` / `normalizeSwitches`（`lib/modules/registry.js`）→ `moduleHost.appModules()` → `GET /dsh-surfcore/api/app/modules`（`lib/index.js`）在 `modules` 之外新增顶层 `switches`（全局项 `APP_GLOBAL_SWITCHES` + 各模块开关，附 `module/moduleLabel/moduleEnabled`）→ `desktop/renderer/main.jsx` 的 `Pills()` 只按 `switches` 渲染；点击 `services` 类走 `POST /services`，`mc` 类走 `POST /mc/start|stop`；模块未启用时 MC 仍显示（虚线置灰 + title 写明「先到模块里启用」），点击由 `featureGate` 返回 409 `module.disabled` + `hint`，桌面端在顶栏红字展示。
- **机制**：开关定义属于插件/模块（app 接口），不属于桌面壳；桌面壳不再知道「哪些模块有开关」。未启用模块的开关保持可见，是为了让用户看见能力并知道启用路径（此前按 enabled 隐藏反而造成“找不到开关”）。
- **爆炸半径**：1 个桌面宿主进程 × 2 个读者（桌面 renderer、独立桌面） × 报错=1 ≈ 2 分；不改用户数据/密钥，不花钱。旧 `lib/client/parts/19-ui-statusbar.js` 的 `BridgePills` 仍未被挂载，本次未动。
- **取舍**：A 桌面端继续硬编码四胶囊、只把 MC 改成常显（成本最低，但下个模块又得改桌面）；B manifest 声明 `app.switches` + 归一化 + `/app/modules` 聚合返回、桌面端纯渲染（选它；一次把接口立起来，新模块只改自己的 manifest；旧 manifest 无 `switches` 时回退为空数组，兼容）。回滚：`app.switches` 缺省不生效；桌面端恢复旧硬编码即可。
- **生效与重启**：桌面渲染包需重建（`desktop/scripts/build-renderer.mjs`），重启桌面应用；插件 `lib/index.js`、`registry.js` 与 manifest 由新启动的宿主/插件进程加载。已同步到 E 便携副本 `E:\SurfCore-X-3.0.0-win-x64\resources\app` 与 D 运行副本 `D:\才不是大肥鱼\surfcore`。

## 修法

- `plugins/SurfCore-X/lib/modules/registry.js`：新增 `normalizeSwitches()`（id 正则/唯一、kind 仅 `services|mc`、services 去重且合法、最多 6 个、非法项静默丢弃）；`normalizeAppMeta` 返回 `switches`。
- `voice/manifest.json`：`app.switches` 声明 `voice`（services: tts-edge/tts-breeze）；`minecraft/manifest.json`：`app.switches` 声明 `mc`（kind: mc）。
- `plugins/SurfCore-X/lib/index.js`：新增 `APP_GLOBAL_SWITCHES`（snowluma、bridge），`/app/modules` 返回 `{ok, apiVersion, pluginVersion, switches, modules}`。
- `desktop/renderer/main.jsx`：`Pills()` 改为按 `mods.switches` 渲染、通用 on 判断（services: 任一 `alive && bridgeOk !== false`；mc: `mc.agent.alive`）与通用动作（services 停止按逆序；mc 走 `/mc/*`）；`index.html` 增加 `.sc-pill.muted`；重建 `renderer/bundle.js`。
- 测试：`plugins/SurfCore-X/scripts/test-modules.mjs` 新增 `app.switches` 规范化断言。

## 验证

- `node plugins/SurfCore-X/scripts/test-modules.mjs` → 23 项全部通过。
- `node desktop/scripts/build-renderer.mjs` → bundle 构建成功（600.8kb）。
- 临时数据目录启动 `desktop/host/server.mjs` 后 `GET /dsh-surfcore/api/app/modules` → 200，`switches` 依次含 snowluma、bridge、mc（module=minecraft, moduleEnabled=false）、voice（moduleEnabled=true）。
- 未验证：重启 E 便携 exe 后肉眼看顶栏 MC 虚线胶囊与点击后的红字提示（需要用户桌面）。

## 交接块

- 改了哪些文件：`plugins/SurfCore-X/lib/modules/registry.js`、`plugins/SurfCore-X/lib/index.js`、`plugins/SurfCore-X/modules/builtin/voice/manifest.json`、`plugins/SurfCore-X/modules/builtin/minecraft/manifest.json`、`desktop/renderer/main.jsx`、`desktop/renderer/index.html`、`desktop/renderer/bundle.js`、`plugins/SurfCore-X/scripts/test-modules.mjs`、case 与索引。
- 测过什么：test-modules 23 项通过；renderer 构建成功；临时目录冒烟 `/app/modules` 返回 4 个开关且 MC 在列。
- 建议层级：接口层（`/app/modules` 新增顶层 `switches`，兼容旧字段）+ 实现层（桌面渲染、manifest）。
- case 路径：`docs/cases/2026-12-19-app-switches.md`。
- 完整逻辑与爆炸半径：见上。
- 失败路径：模块未启用的开关仍显示，点击接口返回 409 + hint，桌面端红字展示（有断言覆盖 normalizeSwitches 丢弃非法项）；`/app/modules` 拉取失败时顶栏开关区为空（未做专用报错条）。
- 还没验证：E 便携版 GUI 实测；D 安装副本只同步了插件文件（桌面端不在 D 副本）。
