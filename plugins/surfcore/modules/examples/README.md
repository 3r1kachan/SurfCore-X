# 模块示例（模板，不会自动加载）

这里放**可复制的模板**。它们不在 `modules/builtin/` 也不在 `~/.dsh/surfcore/modules.user/`，
所以内核不会扫描到——想用就把它拷出去：

```powershell
# 1) 复制成你自己的模块
Copy-Item -Recurse plugins\surfcore\modules\examples\bili-live "$env:USERPROFILE\.dsh\surfcore\modules.user\my-live"
# 2) 改 manifest.json 的 id / name（id 必须和目录同名也可以不同，但必须唯一）
# 3) 设置页 → 模块 → 「重新扫描」→ 启用
```

也可以直接从设置页装：模块页底部「从目录安装」填上面那个路径即可（等价于复制 + 校验 manifest）。

| 模板 | 演示什么 |
| --- | --- |
| `bili-live/` | 最小可运行模块：配置 schema、状态路由、`ctx.registerTool` 造工具、订阅别人的事件 |
| `sts2/` | 带写操作与失败文案的模块：POST 路由、`{ok:false,code,error,hint}`、权限声明 |

> 这两个模板源自旧的 `extensions/` 扩展示例（2026-12 起模块是主推的扩展方式）。
> 旧扩展格式仍然能跑，见 [`extensions/README.md`](../../extensions/README.md)。
