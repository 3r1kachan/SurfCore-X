# 禁止项静态检查（`check-forbidden.mjs`）

一条命令：`npm run verify`（先跑 `scripts/verify-refactor.mjs`，再跑本检查）。

它只查三件事，因为只有这三件事属于「改坏了不会报错、只会悄悄出问题」：

| 禁止项 | 为什么禁 | 怎么判 | 失败时怎么办 |
| --- | --- | --- | --- |
| **开发机私有绝对路径** | `D:\SurfCore-X\…`、`C:\Users\18136\…` 这类路径只在一台机器上成立；发出去别人一跑就报错，而且等于把作者机器目录公开 | 正则只认 `D:\才不是…`、`E:\项目…`、`/home/<name>`、`C:\Users\<真人>`；占位符（`<用户名>`、`somebody`）和示例路径（`D:\dshwork\pet`、`C:\Program Files`）不算 | 改成 `process.env.XXX || path.join(os.homedir(), …)`；确实必须写的登记到 `scripts/forbidden-allow.json` 的 `paths` |
| **失败响应缺 `hint`** | 只说「失败了」等于没做事（AGENTS.md §1.7）；用户看到红字却不知道下一步点什么 | **不在调用点逐条查**：`lib/http-guard.js` 的 `json()` 是唯一出口，4xx/5xx 且 `ok:false` 时自动补一句 `hint`；`tests/e2e/plugin-e2e.test.mjs` 的 `e2e-7` 钉住这个行为 | 想写更贴切的提示就在响应体里自带 `hint`，兜底那句不会覆盖 |
| **`TODO` / `FIXME` / `XXX`** | 未登记的 TODO 会烂在原地 | 文本扫描（跳过块注释行） | 现在只提示不失败；要留就登记到 `forbidden-allow.json` 的 `todo`，并在 `docs/RELEASE-QUEUE.md` 写清后续 |

## 白名单怎么用

`scripts/forbidden-allow.json`：

```json
{
  "paths": ["plugins/SurfCore-X/lib/bili-qr-login.mjs"],
  "okNoHint": [],
  "todo": []
}
```

- 只登记**文件级**，不登记行号：行号一动，白名单就成了摆设。
- 每加一条都要能回答「为什么这个文件的绝对路径是正当的」。目前唯一一条是 `bili-qr-login.mjs`——它按 `PROGRAMFILES` 环境变量找 Edge，找不到才退回 `C:\Program Files` 这类**系统标准路径**。

## 为什么 hint 规则挪出了静态检查

原先想逐条扫 `ok:false`，实测一次扫出 848 处：大部分是内部结果对象（例如 `src/bili-api.js` 的小结果），由上层包成 HTTP 响应，而 HTTP 出口只有 `json()` 一个。

结论：**契约钉在唯一出口 + 一条测试**，比在 200 个调用点写正则可靠——调用点会新增，出口不会。

## 与阶段 8 的关系

- 8.1 三层测试：`plugins/surfcore/tests/layers.mjs` 声明 `unit / contract / e2e`，`run-tests.mjs` 按层跑。
- 8.2 一条命令：`npm run verify`。
- 8.3 禁止项：本文 + `check-forbidden.mjs`。
