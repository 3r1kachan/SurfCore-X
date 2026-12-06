' 隐藏启动三个本地服务（QQ 桥接 + 两个音色服务），不会有控制台窗口。
' 真正的启动逻辑在 tools\launch-services.mjs：由 node 用 windowsHide+detached 拉起子进程，
' 所以这里只需要「把 node 隐藏地跑一次」。
' 传 --restart 可以先杀掉再启动：wscript start-services.vbs --restart
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = here
node = "C:\Program Files\nodejs\node.exe"
If Not fso.FileExists(node) Then node = "node"
extra = ""
If WScript.Arguments.Count > 0 Then extra = " " & WScript.Arguments(0)
sh.Run """" & node & """ """ & here & "\tools\launch-services.mjs""" & extra, 0, True
