# Builds a comparison sheet: each icon option large (160px) and at real taskbar size (24px) on the user's taskbar colour.
param([string]$Out)
Add-Type -AssemblyName System.Drawing
$dir = Join-Path $PSScriptRoot '..\art\icons'
$files = Get-ChildItem $dir -Filter 'icon-*.png' | Sort-Object Name
$colW = 200
$sheet = New-Object Drawing.Bitmap ([Math]::Max(1, $files.Count) * $colW), 330
$g = [Drawing.Graphics]::FromImage($sheet)
$g.SmoothingMode = 'HighQuality'; $g.InterpolationMode = 'HighQualityBicubic'; $g.TextRenderingHint = 'AntiAlias'
$g.Clear([Drawing.Color]::FromArgb(18, 18, 22))
$taskbar = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(58, 40, 33))   # taskbar colour from the screenshot
$slot = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(80, 60, 52))
$font = New-Object Drawing.Font 'Segoe UI', 13, ([Drawing.FontStyle]::Bold)
$white = [Drawing.Brushes]::White
$i = 0
foreach ($f in $files) {
  $x = $i * $colW
  $img = [Drawing.Image]::FromFile($f.FullName)
  $g.DrawImage($img, $x + 20, 16, 160, 160)
  $g.FillRectangle($taskbar, $x, 200, $colW, 80)
  $g.FillRectangle($slot, $x + 76, 216, 48, 48)
  $g.DrawImage($img, $x + 88, 228, 24, 24)
  $g.DrawString($f.BaseName.Replace('icon-', '').ToUpper(), $font, $white, $x + 90, 292)
  $img.Dispose(); $i++
}
$sheet.Save($Out)
$g.Dispose(); $sheet.Dispose()
$Out
