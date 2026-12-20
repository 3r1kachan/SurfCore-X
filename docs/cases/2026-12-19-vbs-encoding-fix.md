# watchdog-silent.vbs 每 5 分钟弹「缺少对象: 'sh'」

## 现象

- 用户截图：Windows Script Host 报错，脚本 `D:\才不是大肥鱼\surfcore\tools\watchdog-silent.vbs`，行 5 字符 1，代码 `800A01A8`，错误「缺少对象: 'sh'」。
- 用户反馈：这个弹窗每几分钟跳一次。
- 影响面：仅弹窗干扰，不丢数据；`\SurfCore-TTS-Watchdog` 计划任务每 5 分钟触发一次，隐藏的 TTS 看门狗没跑起来（语音引擎不会被自动拉起）。

## 环境

| 项 | 值 |
| --- | --- |
| 系统 / DSH 版本 | Windows 11 / 0.2.1-rc.2 |
| SurfCore-X 版本 | 3.0.0（工作区未发布） |
| 安装方式 | 目录副本 `D:\才不是大肥鱼\surfcore` + 便携测试副本 `E:\SurfCore-X-3.0.0-win-x64\resources\app` |
| 其它相关版本 | WSH (wscript.exe)，计划任务 `\SurfCore-TTS-Watchdog`，Repeat PT5M，自 2026-11-22 |

## 根因

- 文件：`tools/watchdog-silent.vbs`、`tools/bridge-silent.vbs`（dev 仓库、D 安装副本、E 便携副本的 tools 目录）。
- 链条：2026-12-19 16:25/16:31 给安装副本做去私有机路径脱敏时，重写了两个 VBS，用 `fs.writeFileSync` 写成 **UTF-8 无 BOM**。WSH/VBScript 不认 UTF-8 无 BOM：中文注释行按 ANSI 解析成非法行，脚本无法正确解析出 `sh` 对象（`CreateObject("WScript.Shell")` 的结果没绑上），到 `sh.Run ...` 时抛 `800A01A8 缺少对象: 'sh'`。原文件是 UTF-16 LE BOM（FF FE）。计划任务每 5 分钟用 `wscript.exe` 跑它 → 每 5 分钟弹一次错。
- 为什么之前没发现：只改了 VBS 文本内容，没在 wscript 下实际运行验证编码；cscript 的复现确认 UTF-8 无 BOM 报「无效字符」，UTF-16 LE BOM 正常。

## 完整逻辑（给用户看的那一遍）

- **链路**：计划任务 `\SurfCore-TTS-Watchdog` → `wscript.exe "D:\才不是大肥鱼\surfcore\tools\watchdog-silent.vbs"` → 脚本里 `WScript.Shell.Run` 隐藏启动 `powershell.exe -File <root>\ensure-tts.ps1`。`bridge-silent.vbs` 同类，由快捷方式/桥接启动器调用，隐藏启动 `bridge-start.cmd`。dev 的 `tools/` 经打包脚本进入便携包与安装副本。
- **机制**：WSH 读取脚本编码只支持 ANSI/UTF-16LE BOM；UTF-8 无 BOM 的字节被当成 ANSI 解析，中文注释行被拆坏，后续代码没有按预期执行，`sh` 变量为空对象 → 运行时错误弹窗。
- **爆炸半径**：1 个计划任务每 5 分钟 1 次弹窗（报错=1，但反复出现）；3 份副本（dev/D/E）；不碰用户数据、密钥、花钱；隐藏的 TTS 自动看门狗失效。
- **取舍**：A 改成纯 ASCII 英文脚本（任何编码都安全）vs B 保持原 UTF-16 LE BOM。选 B：与仓库/原副本既有约定一致、改动最小；代价是以后编辑 VBS 必须保留 BOM（在 case 里写明）。C 删除计划任务——不选，那会丢掉语音自动拉起功能。
- **生效与重启**：WSH 每次触发都重新读脚本文件，**无需重启任何进程**；下一次 5 分钟整点触发即生效。dev 源码、D 运行副本、E 便携副本三处同步。

## 修法

- 用 `[Text.Encoding]::Unicode`（UTF-16 LE，带 BOM）重写三处的 `tools/bridge-silent.vbs` 与 `tools/watchdog-silent.vbs`；内容保持去硬编码版：
  - `watchdog-silent.vbs`：由自身路径推 `rootDir`，隐藏运行 `ensure-tts.ps1`。
  - `bridge-silent.vbs`：由自身路径推 `here`，隐藏运行 `bridge-start.cmd`。
- 回滚方式：三处都有 `_backups/sync-20261219-1625` 下的原 UTF-16 版本可恢复；无需回滚代码逻辑（内容未变，只改编码）。

## 验证

- 字节检查：三处 `watchdog-silent.vbs` 均以 `FF FE` 开头。
- 用 cscript 对 UTF-16 LE BOM 测试副本（把 `sh.Run` 换成 `WScript.Echo` 免副作用）执行 → `cscript //nologo t.vbs` 退出码 0；对旧 UTF-8 无 BOM 副本 → 报无效字符。
- 计划任务下次触发后不再弹窗（用户侧观察）。

## 交接块（给发布会话）

- 改了哪些文件：`tools/watchdog-silent.vbs`、`tools/bridge-silent.vbs` 改为 UTF-16 LE BOM；`docs/cases/2026-12-19-vbs-encoding-fix.md`、`docs/cases/README.md`（新增本 case 行）。
- 测过什么、结果：字节 FF FE 检查通过 ×3 处；cscript 运行 UTF-16 副本 exit 0；旧 UTF-8 版本复现「无效字符」。
- 建议层级：patch（不涉及版本号）；实现层，接口向后兼容（脚本内容逻辑不变，仅编码）。
- case 文档路径：`docs/cases/2026-12-19-vbs-encoding-fix.md`。
- 完整逻辑与爆炸半径：见上「完整逻辑」段（1 个每 5 分钟任务弹窗；隐藏 TTS 看门狗失效；不碰数据/密钥/花钱）。
- 失败路径：编码写错时用户每 5 分钟看到 WSH 弹窗，弹窗里已有脚本路径与行号；无自动重试按钮（计划任务自然重试）。无失败分支测试。
- 还没验证：本机未触发实际任务验证弹窗消失（避免打扰），以字节检查 + cscript 副本为准；E 便携副本无 `ensure-tts.ps1`（与 D 副本不同，属独立事项）。
