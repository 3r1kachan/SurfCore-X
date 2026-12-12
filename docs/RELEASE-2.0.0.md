# SurfCore-X 2.0.0

> 这是 SurfCore-X（基于上游 [SurfCore](https://github.com/Mieksido/surfcore) 的非官方分支）的第一次大重构。
> 目标不是加功能，而是把「一个文件和一万行」变成「有边界、有测试、能换件」的结构。

## 这次到底改了什么

| 阶段 | 改了什么 | 结果 |
| --- | --- | --- |
| 0–1 | 基线固化 + 写下四份契约 | `docs/contracts/{kernel,bridge,client,modules}.md` |
| 2 | 内核瘦身 | `plugins/surfcore/lib/index.js` 3856 → **864 行** |
| 3 | 桥接拆分 | `src/bridge.js` 15420 → **22 行入口**，主体进 `src/runtime/main.js`，按域拆进 `src/bridge/`（18 个文件） |
| 4 | 前端拆分 | `lib/client.js` 6889 行 → `lib/client/parts/` **22 片**（每片 ≤400 行）+ 构建校验 |
| 5 | 模块系统升级 | 权限分「能力 / 标记」；`GET /modules/<id>/selfcheck`；模块可自带 MCP 工具 |
| 6 | 共享会话 | `shared: true` 不再每次重启失忆；快照带 `scope` |
| 7 | 配置迁移 | `config.json` / `sessions.json` 有版本号，首读迁移 + 备份 + 幂等 |
| 8 | 测试门禁 | `unit / contract / e2e` 三层 24 个测试文件；`npm run verify` 一条命令 |

## 你会感觉到的地方

- **设置页「全部参数」**：40 个字段按 schema 渲染，选错值会当场标红，不再静默存成一个字符串。
- **模块页**：五个内置模块（语音 / B站 / 陪伴 / 记忆；发布版不含 Minecraft）各有一张卡，带启用开关、
  配置表单、自检、日志尾部。连续失败会自动停用并在卡片上写明原因。
- **失败不再含糊**：任何 4xx/5xx 响应都带一句「下一步该点什么」。
- **工具名拼错会被告知正确写法**（例如 `mcp__snowluma__` 写成 `snowluna`）。

## 升级

破坏性变更与逐项对照见 [`docs/guides/UPGRADE-2.0.md`](docs/guides/UPGRADE-2.0.md)。最低要求不变：Windows + Node ≥ 22.13 + DSH 0.2.1-rc.2+。

```bash
npm install
copy config.example.json config.json   # 首次安装才需要
node scripts/setup-dsh.mjs
# 重启 DSH → 设置 → SurfCore-X → 诊断 → 一键安装
```

## 已知边界

- 模块与内核在**同一进程**：模块超时会被 `ROUTE_TIMEOUT_MS` 掐断、连续失败会熔断，但同步死循环仍会拖住整个插件。
- 阶段 9 的「重建发布树 → tag → release」在本版发布前会先经外部模型复核；复核结论记在 `docs/RELEASE-QUEUE.md`。
- 不含 SnowLuma 运行时（第三方专有），需自行安装并遵守其许可。

## 许可

MIT，保留上游版权行；来源与义务见 [`NOTICE.md`](NOTICE.md)。
