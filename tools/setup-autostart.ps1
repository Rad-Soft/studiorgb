# StudioRGB boot setup. Run elevated:  powershell -ExecutionPolicy Bypass -File setup-autostart.ps1 [-Undo]
# - Creates a logon task that starts OpenRGB as Administrator (no UAC prompt each boot) on -Port (default 6742).
# - Stops RGB vendor apps from auto-starting so they don't fight StudioRGB.
#   Keeps: Logitech G HUB (DPI), LConnectService (needed for the wireless Strimer), all non-RGB Logitech services.
# Every change is recorded in autostart-backup.json next to this script; -Undo puts it all back.
param([switch]$Undo, [int]$Port = 6742)
$ErrorActionPreference = 'Continue'
$backupFile = Join-Path $PSScriptRoot 'autostart-backup.json'
$openrgb = Join-Path $env:LOCALAPPDATA 'Programs\OpenRGB\OpenRGB.exe'

$runEntries = @(
  @{ Hive = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; Name = 'NZXT.CAM' },
  @{ Hive = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'; Name = 'Corsair iCUE5 Software' }
)
$tasks    = @('\LianLi\L-Connect 3', '\ASUS\ArmourySocketServer')
$services = @('CAMService', 'ArmouryCrateService', 'MSI_Center_Service', 'MSI_Case_Service', 'LConnectServiceWatcher')

if ($Undo) {
  if (-not (Test-Path $backupFile)) { Write-Host 'No backup found - nothing to undo.'; exit }
  $b = Get-Content $backupFile -Raw | ConvertFrom-Json
  foreach ($r in $b.run) { Set-ItemProperty -Path $r.Hive -Name $r.Name -Value $r.Value; Write-Host "restored Run: $($r.Name)" }
  foreach ($t in $b.tasks) { $p = $t.Substring(0, $t.LastIndexOf('\') + 1); $n = $t.Substring($t.LastIndexOf('\') + 1); Enable-ScheduledTask -TaskPath $p -TaskName $n | Out-Null; Write-Host "re-enabled task: $t" }
  foreach ($s in $b.services) { Set-Service -Name $s.Name -StartupType $s.StartMode; Write-Host "restored service $($s.Name) -> $($s.StartMode)" }
  Unregister-ScheduledTask -TaskName 'StudioRGB OpenRGB' -Confirm:$false -ErrorAction SilentlyContinue; Write-Host 'removed task: StudioRGB OpenRGB'
  Remove-Item $backupFile
  exit
}

$backup = @{ run = @(); tasks = @(); services = @() }
foreach ($r in $runEntries) {
  $v = (Get-ItemProperty -Path $r.Hive -Name $r.Name -ErrorAction SilentlyContinue).($r.Name)
  if ($v) { $backup.run += @{ Hive = $r.Hive; Name = $r.Name; Value = $v }; Remove-ItemProperty -Path $r.Hive -Name $r.Name; Write-Host "removed Run: $($r.Name)" }
}
foreach ($t in $tasks) {
  $p = $t.Substring(0, $t.LastIndexOf('\') + 1); $n = $t.Substring($t.LastIndexOf('\') + 1)
  $task = Get-ScheduledTask -TaskPath $p -TaskName $n -ErrorAction SilentlyContinue
  if ($task -and $task.State -ne 'Disabled') { Disable-ScheduledTask -TaskPath $p -TaskName $n | Out-Null; $backup.tasks += $t; Write-Host "disabled task: $t" }
}
foreach ($s in $services) {
  $svc = Get-CimInstance Win32_Service -Filter "Name='$s'" -ErrorAction SilentlyContinue
  if ($svc -and $svc.StartMode -ne 'Manual' -and $svc.StartMode -ne 'Disabled') {
    $mode = if ($svc.StartMode -eq 'Auto') { 'Automatic' } else { $svc.StartMode }
    $backup.services += @{ Name = $s; StartMode = $mode }; Set-Service -Name $s -StartupType Manual; Write-Host "service $s -> Manual"
  }
}
$backup | ConvertTo-Json -Depth 4 | Set-Content -Path $backupFile -Encoding utf8

# OpenRGB as Administrator at logon (needed for RAM/SMBus). Use -Port if another app already uses 6742.
$action = New-ScheduledTaskAction -Execute $openrgb -Argument "--server --server-port $Port --startminimized --noautoconnect" -WorkingDirectory (Split-Path $openrgb)
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName 'StudioRGB OpenRGB' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Write-Host 'created task: StudioRGB OpenRGB (runs elevated at logon)'
Write-Host "Backup saved to $backupFile - run with -Undo to revert."
