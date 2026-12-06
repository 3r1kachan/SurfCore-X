' 隐藏启动三个本地服务（QQ 桥接 3100 + edge 音色 8765 + breeze 音色 8767）
' 真正的启动逻辑在 tools\launch-services.mjs（node 自己 spawn，windowsHide+detached），
' 这里只负责把 node 隐藏地跑一次，所以不会有控制台窗口。
' 需要「先杀掉再启动」时：wscript start-all.vbs --restart
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = here
node = "C:\Program Files\nodejs\node.exe"
If Not fso.FileExists(node) Then node = "node"
extra = ""
If WScript.Arguments.Count > 0 Then extra = " " & WScript.Arguments(0)
sh.Run """" & node & """ """ & here & "\tools\launch-services.mjs""" & extra, 0, True
