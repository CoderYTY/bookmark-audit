Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase

$repoRoot = Split-Path -Parent $PSScriptRoot
$iconsDir = Join-Path $repoRoot "icons"

function New-Brush($hex) {
  $colorValue = $hex.TrimStart("#")

  if ($colorValue.Length -eq 6) {
    $colorValue = "FF" + $colorValue
  }

  $a = [Convert]::ToByte($colorValue.Substring(0, 2), 16)
  $r = [Convert]::ToByte($colorValue.Substring(2, 2), 16)
  $g = [Convert]::ToByte($colorValue.Substring(4, 2), 16)
  $b = [Convert]::ToByte($colorValue.Substring(6, 2), 16)

  return [System.Windows.Media.SolidColorBrush]::new([System.Windows.Media.Color]::FromArgb($a, $r, $g, $b))
}

function New-Pen($hex, $thickness) {
  $pen = [System.Windows.Media.Pen]::new((New-Brush $hex), $thickness)
  $pen.StartLineCap = [System.Windows.Media.PenLineCap]::Round
  $pen.EndLineCap = [System.Windows.Media.PenLineCap]::Round
  $pen.LineJoin = [System.Windows.Media.PenLineJoin]::Round
  return $pen
}

function New-BookmarkGeometry([double]$size) {
  $left = $size * 0.28
  $top = $size * 0.17
  $width = $size * 0.34
  $height = $size * 0.56
  $right = $left + $width
  $bottom = $top + $height
  $notchCenter = $left + ($width / 2)
  $notchDepth = $size * 0.12

  $geometry = [System.Windows.Media.StreamGeometry]::new()
  $context = $geometry.Open()
  $context.BeginFigure([System.Windows.Point]::new($left, $top), $true, $true)
  $context.LineTo([System.Windows.Point]::new($right, $top), $true, $false)
  $context.LineTo([System.Windows.Point]::new($right, $bottom), $true, $false)
  $context.LineTo([System.Windows.Point]::new($notchCenter, $bottom - $notchDepth), $true, $false)
  $context.LineTo([System.Windows.Point]::new($left, $bottom), $true, $false)
  $context.Close()
  $geometry.Freeze()
  return $geometry
}

function Write-Icon([int]$size, [string]$outputPath) {
  $visual = [System.Windows.Media.DrawingVisual]::new()
  $drawingContext = $visual.RenderOpen()

  $backgroundGeometry = [System.Windows.Rect]::new(0, 0, $size, $size)
  $gradient = [System.Windows.Media.LinearGradientBrush]::new()
  $gradient.StartPoint = [System.Windows.Point]::new(0, 0)
  $gradient.EndPoint = [System.Windows.Point]::new(1, 1)
  $gradient.GradientStops.Add([System.Windows.Media.GradientStop]::new(([System.Windows.Media.Color]::FromArgb(255, 16, 39, 51)), 0))
  $gradient.GradientStops.Add([System.Windows.Media.GradientStop]::new(([System.Windows.Media.Color]::FromArgb(255, 14, 91, 86)), 1))
  $drawingContext.DrawRoundedRectangle($gradient, $null, $backgroundGeometry, $size * 0.24, $size * 0.24)

  $bookmarkGeometry = New-BookmarkGeometry $size
  $bookmarkBrush = New-Brush "#F5F0E7"
  $bookmarkEdge = New-Pen "#FFFFFF" ($size * 0.02)
  $drawingContext.DrawGeometry($bookmarkBrush, $bookmarkEdge, $bookmarkGeometry)

  $detailPen = New-Pen "#D6C7B4" ($size * 0.05)
  $detailX = $size * 0.36
  $drawingContext.DrawLine($detailPen, [System.Windows.Point]::new($detailX, $size * 0.28), [System.Windows.Point]::new($detailX, $size * 0.58))

  $lensCenter = [System.Windows.Point]::new($size * 0.68, $size * 0.68)
  $lensRadius = $size * 0.16
  $lensFill = New-Brush "#E6FCF4"
  $lensFill.Opacity = 0.16
  $lensPen = New-Pen "#4AE3B7" ($size * 0.075)
  $drawingContext.DrawEllipse($lensFill, $lensPen, $lensCenter, $lensRadius, $lensRadius)

  $handlePen = New-Pen "#4AE3B7" ($size * 0.075)
  $drawingContext.DrawLine(
    $handlePen,
    [System.Windows.Point]::new($size * 0.76, $size * 0.76),
    [System.Windows.Point]::new($size * 0.87, $size * 0.87)
  )

  $sparkBrush = New-Brush "#9EF0CF"
  $drawingContext.DrawEllipse($sparkBrush, $null, [System.Windows.Point]::new($size * 0.74, $size * 0.33), $size * 0.03, $size * 0.03)

  $drawingContext.Close()

  $bitmap = [System.Windows.Media.Imaging.RenderTargetBitmap]::new(
    $size,
    $size,
    96,
    96,
    [System.Windows.Media.PixelFormats]::Pbgra32
  )
  $bitmap.Render($visual)

  $encoder = [System.Windows.Media.Imaging.PngBitmapEncoder]::new()
  $encoder.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($bitmap))

  $stream = [System.IO.File]::Open($outputPath, [System.IO.FileMode]::Create)
  try {
    $encoder.Save($stream)
  } finally {
    $stream.Dispose()
  }
}

foreach ($size in 16, 32, 48, 128) {
  $outputPath = Join-Path $iconsDir ("icon{0}.png" -f $size)
  Write-Icon -size $size -outputPath $outputPath
}
