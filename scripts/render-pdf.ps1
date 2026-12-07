# Renders one PDF page with Windows' built-in PDF engine (Windows.Data.Pdf), no installs.
# Writes <Out>.jpg (for the pane, kept under MaxBytes) and <Out>-grid.jpg (same page with a
# 0..1000 coordinate grid, for the model to place annotations). Prints {"w","h","pages"}.
param([string]$Pdf, [int]$Page = 1, [string]$Out, [int]$MaxBytes = 80000)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime, System.Drawing
$ext = [System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
function Wait-Op($op, [type]$t) {
  $m = ($ext | ? { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0].MakeGenericMethod($t)
  $task = $m.Invoke($null, @($op)); $task.Wait() | Out-Null; $task.Result
}
function Wait-Action($a) { ($ext | ? { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0].Invoke($null, @($a)).Wait() | Out-Null }
[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null

$file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync((Resolve-Path -LiteralPath $Pdf).Path)) ([Windows.Storage.StorageFile])
$doc = Wait-Op ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
if ($Page -lt 1 -or $Page -gt $doc.PageCount) { throw "page $Page out of range 1..$($doc.PageCount)" }
$p = $doc.GetPage($Page - 1)
$opts = New-Object Windows.Data.Pdf.PdfPageRenderOptions
$opts.DestinationWidth = 1000
$ms = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
Wait-Action ($p.RenderToStreamAsync($ms, $opts))
$img = [System.Drawing.Image]::FromStream([System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($ms.GetInputStreamAt(0)))

$jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | ? { $_.MimeType -eq 'image/jpeg' }
function Save-Jpeg($bmp, $path, [long]$q) {
  $ep = New-Object System.Drawing.Imaging.EncoderParameters 1
  $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), $q
  $bmp.Save($path, $jpeg, $ep)
}
function Resize($w) { $h = [int]($img.Height * $w / $img.Width); $b = New-Object System.Drawing.Bitmap $w, $h; $g = [System.Drawing.Graphics]::FromImage($b); $g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($img, 0, 0, $w, $h); $g.Dispose(); $b }

# Pane copy: step quality, then width, down until it fits the Svg budget.
foreach ($w in 1000, 850, 700, 560) {
  $b = Resize $w
  foreach ($q in 70, 55, 40, 30) { Save-Jpeg $b "$Out.jpg" $q; if ((Get-Item "$Out.jpg").Length -le $MaxBytes) { break } }
  $b.Dispose(); if ((Get-Item "$Out.jpg").Length -le $MaxBytes) { break }
}

# Model copy: grid every 100 units of a 1000-wide space.
$H = [int](1000 * $img.Height / $img.Width)
$g = Resize 1000; $gr = [System.Drawing.Graphics]::FromImage($g)
$pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(110, 255, 0, 0)), 1
$font = New-Object System.Drawing.Font 'Arial', 10; $brush = [System.Drawing.Brushes]::Red
for ($x = 100; $x -lt 1000; $x += 100) { $gr.DrawLine($pen, $x, 0, $x, $H); $gr.DrawString("$x", $font, $brush, $x + 2, 2) }
for ($y = 100; $y -lt $H; $y += 100) { $gr.DrawLine($pen, 0, $y, 1000, $y); $gr.DrawString("$y", $font, $brush, 2, $y + 2) }
$gr.Dispose(); Save-Jpeg $g "$Out-grid.jpg" 75; $g.Dispose()
"{""w"":1000,""h"":$H,""pages"":$($doc.PageCount)}"
