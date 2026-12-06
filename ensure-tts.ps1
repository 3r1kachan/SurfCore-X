# 看门狗：确保三个本地服务在跑（QQ 桥接 3100 / edge 音色 8765 / breeze 音色 8767）。
# 为什么需要它：用 DSH 的 pwsh 启动的 node 子进程会随那次工具调用结束被一起收掉，
# 表现就是"她突然说发不了语音"（桥接两条路都 fetch failed）。
# 现在统一交给 tools\launch-services.mjs：它用 windowsHide+detached 拉起子进程，
# 既不会带出控制台窗口，也不会被父 shell 退出带走。
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSCommandPath
$node = 'C:\Program Files\nodejs\node.exe'
if (-not (Test-Path -LiteralPath $node)) { $node = (Get-Command node -ErrorAction SilentlyContinue).Source }
$log = Join-Path $repo 'state\tts-watchdog.log'
$launcher = Join-Path $repo 'tools\launch-services.mjs'

function Write-Log($msg) {
  $line = "{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
  Add-Content -LiteralPath $log -Value $line -Encoding UTF8
}

function Test-Port([int]$port) {
  try {
    $c = New-Object Net.Sockets.TcpClient
    $c.Connect('127.0.0.1', $port)
    $ok = $c.Connected
    $c.Close()
    return $ok
  } catch { return $false }
}

$down = @(3000, 3100, 8765, 8767 | Where-Object { -not (Test-Port $_) })
if ($down.Count -eq 0) { return }

Write-Log ("down: {0} → 调 launch-services" -f ($down -join ','))
try {
  $out = & $node $launcher 2>&1 | Out-String
  Write-Log ("launch: {0}" -f $out.Trim())
} catch {
  Write-Log ("launch 失败: {0}" -f $_.Exception.Message)
}

# SnowLuma 会自己开一个控制台窗口，launcher 里已经收过一次，这里再兜一次。
$hide = Join-Path $repo 'tools\hide-console.ps1'
if (Test-Path -LiteralPath $hide) {
try { & $hide | Out-Null } catch { }
}
