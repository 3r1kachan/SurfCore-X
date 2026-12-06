# 把服务进程带出来的控制台窗口藏起来（不杀进程）。
# 背景：SnowLuma 的 node 会 fork 一个子 node，子进程自带一个控制台窗口（标题常常为空，按标题匹配抓不到），
#       默认终端给它在任务栏里留一个窗口；spawn 时给 windowsHide 也拦不住。
# 做法：按进程树（命令行命中 SnowLuma / voxd-edge / voxd-breeze / bridge.js / mc-agent.mjs 的 node 及其所有子孙）找出 PID，
#       再把属于这些 PID 的顶层窗口 ShowWindow(SW_HIDE)。
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File tools\hide-console.ps1 [-WatchSeconds 120]
param(
  [string[]]$Match = @('SnowLuma', 'voxd-edge', 'voxd-breeze', 'bridge\.js', 'mc-agent\.mjs'),
  [int]$DelaySeconds = 0,
  [int]$WatchSeconds = 0,
  [int]$IntervalSeconds = 2
)

$ErrorActionPreference = 'SilentlyContinue'
if ($DelaySeconds -gt 0) { Start-Sleep -Seconds $DelaySeconds }

if (-not ('SurfCoreWinHide' -as [type])) {
  Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class SurfCoreWinHide {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetWindowTextW(IntPtr hWnd, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
"@
}

$pattern = ($Match | ForEach-Object { "($_)" }) -join '|'
$script:hidden = 0

function Invoke-HidePass {
  # 1) 找到命令行命中的 node 进程，再把他们所有子孙补进来
  $procs = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, CommandLine
  $targets = New-Object 'System.Collections.Generic.HashSet[int]'
  foreach ($p in $procs) {
    if ($p.Name -ne 'node.exe') { continue }
    $cl = [string]$p.CommandLine
    if (-not $cl) { continue }
    if ($cl -match $pattern) { [void]$targets.Add([int]$p.ProcessId) }
  }
  if ($targets.Count -gt 0) {
    $changed = $true
    while ($changed) {
      $changed = $false
      foreach ($p in $procs) {
        if ($targets.Contains([int]$p.ParentProcessId) -and -not $targets.Contains([int]$p.ProcessId)) {
          [void]$targets.Add([int]$p.ProcessId)
          $changed = $true
        }
      }
    }
    # 排除 DSH 自己（它的进程名不是 node，但保险）
    foreach ($d in (Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue)) { [void]$targets.Remove([int]$d.Id) }
  }

  $cb = [SurfCoreWinHide+EnumProc] {
    param($hWnd, $lParam)
    $wpid = 0
    [void][SurfCoreWinHide]::GetWindowThreadProcessId($hWnd, [ref]$wpid)
    if ($targets.Contains([int]$wpid)) {
      if ([SurfCoreWinHide]::IsWindowVisible($hWnd) -or [SurfCoreWinHide]::IsIconic($hWnd)) {
        [void][SurfCoreWinHide]::ShowWindow($hWnd, 0)
        $script:hidden += 1
      }
    }
    return $true
  }
  [void][SurfCoreWinHide]::EnumWindows($cb, [IntPtr]::Zero)

  # 3) 控制台窗口可能挂在 WindowsTerminal / conhost 名下（PID 不在上面的树里），按 MainWindowTitle 兜底
  foreach ($p in (Get-Process)) {
    try {
      if ($p.MainWindowHandle -eq 0) { continue }
      $title = [string]$p.MainWindowTitle
      if (-not $title) { continue }
      if ($title -match 'DeepSeek Harness') { continue }
      if ($title -notmatch $pattern) { continue }
      [void][SurfCoreWinHide]::ShowWindow($p.MainWindowHandle, 0)
      $script:hidden += 1
    } catch { }
  }
}

if ($WatchSeconds -le 0) {
  Invoke-HidePass
} else {
  # 窗口经常在启动十几秒后才被 fork 出来，盯一段时间，每次扫一遍
  $deadline = (Get-Date).AddSeconds($WatchSeconds)
  while ((Get-Date) -lt $deadline) {
    Invoke-HidePass
    Start-Sleep -Seconds ([Math]::Max(1, $IntervalSeconds))
  }
}

if ($script:hidden -gt 0 -and $env:SURFCORE_HIDE_VERBOSE -eq '1') {
  Write-Output ("hidden {0} window(s) total" -f $script:hidden)
}