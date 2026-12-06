# 扩展接口（旧格式，仅兼容保留）

> **2026-12 起，官方扩展方式是「模块」**：`plugins/surfcore/modules/builtin/`（内置）
> 与 `~/.dsh/surfcore/modules.user/`（你自己装的）。
> 模块有开关、配置表单、工具注册、依赖与权限、崩溃熔断——这些旧扩展都没有。
> 新功能请写模块，见 [`docs/guides/MODULES.md`](../../../docs/guides/MODULES.md) 与
> [`../modules/examples/`](../modules/examples/)（两个可复制的模板）。

这个目录仍然**能跑**旧代码：`lib/extensions.js` 会扫这里，`activate()` 后把
`/dsh-surfcore/ext/<id>/<path>` 挂上去。保留它只是为了不让你已有的扩展一夜失效。

## 目录约定（旧格式）

```
extensions/<id>/
  manifest.json
  index.js
```

```json
{
  "id": "my-feature",
  "name": "我的功能",
  "version": "0.1.0",
  "description": "一句话说明",
  "entry": "index.js",
  "enabled": false,
  "capabilities": ["actions"],
  "platforms": ["qq", "bili"]
}
```

**默认必须 `enabled: false`**：扩展是本地代码，开启等于把执行权交给它。
设置窗口「扩展」页里显式打开后才会 `import()`。

## 宿主 API（旧）

`activate(api)` 拿到：

| 面 | 说明 |
| --- | --- |
| `api.config.get()` / `set(v)` | 扩展自己的持久化配置 |
| `api.dataDir` | `~/.dsh/surfcore/extensions/<id>/` |
| `api.paths` | 插件/surfcore/DSH/B站工具链的绝对路径 |
| `api.platforms` | 平台注册表；`api.registerPlatform(adapter)` 接入贴吧等新平台 |
| `api.align` | 身份对齐：`listLinks` / `addLink` / `findBy...` |
| `api.memory` | 记忆状态、预览、手动同步 |
| `api.bridge` | QQ 桥接状态/启停/重启/任意控制台 API |
| `api.bili.run(args)` | 用真 node 跑插件自带 `tools/bili.mjs`，返回 `{ok,out,err}` |
| `api.qq.readConfig()` | 只读 QQ 配置（写请走设置窗口的受控 API） |
| `api.registerRoute(method, path, handler)` | 挂到 `/dsh-surfcore/ext/<id>/<path>`（只接受本机回环） |
| `api.on(event, fn)` / `api.emit(event, payload)` | 事件总线 |
| `api.crypto.randomUUID()` | 生成 id |

## 平台适配器（贴吧）

`api.registerPlatform({ id, name, version, capabilities, status, readMemory, writeMemory, promptBlock })`。

主流程（身份对齐 / 记忆同步 / 设置窗口）只认这个接口，不关心平台是 QQ、B站还是贴吧。
`tieba` 已经在 `platforms/` 里以 `planned` 占位；接好适配器后把状态改成 `active` 即可。

## 旧的示例去哪了

原来这里的 `sts2/`、`bili-live/` 两个演示已迁成模块模板：
[`../modules/examples/sts2/`](../modules/examples/sts2/) 与
[`../modules/examples/bili-live/`](../modules/examples/bili-live/)。
它们不在扫描目录里，拷到 `~/.dsh/surfcore/modules.user/` 才会被加载。

## 旧扩展和模块的区别（一句话版）

| | 旧扩展 `extensions/` | 模块 `modules/` |
| --- | --- | --- |
| 开关 | 设置页「扩展」 | 设置页「模块」（统一列表） |
| 配置表单 | 自助（`api.config`） | manifest 里声明 schema，UI 自动生成 |
| 造工具给模型 | 做不到 | `ctx.registerTool()` |
| 依赖/权限/冲突 | 无 | manifest 声明，内核校验 |
| 卡死/连崩 | 拖住整个插件 | 超时 + 连续 5 次自动停用 |
| 装/卸 | 手工拷目录 | 设置页「从目录安装」/「卸载」 |
