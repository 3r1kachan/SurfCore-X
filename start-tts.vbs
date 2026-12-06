' 启动两个 TTS 服务（隐藏窗口），新代码在 tools\launch-services.mjs 里。
' 保留这个文件名是给旧的快捷方式/自启项用；等价于 wscript start-all.vbs。
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = here
node = "C:\Program Files\nodejs\node.exe"
If Not fso.FileExists(node) Then node = "node"
sh.Run """" & node & """ """ & here & "\tools\launch-services.mjs""", 0, True
