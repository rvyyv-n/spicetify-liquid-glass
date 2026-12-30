[CmdletBinding()]
param(
    [string]$Scheme = "Dark",
    [switch]$Link,
    [switch]$Help,
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$ExtraArgs
)

$ErrorActionPreference = "Stop"

for ($i = 0; $i -lt $ExtraArgs.Count; $i++) {
    $arg = $ExtraArgs[$i]
    switch ($arg) {
        "--link"   { $Link = $true }
        "--scheme" {
            if ($i + 1 -lt $ExtraArgs.Count) {
                $i++
                $Scheme = $ExtraArgs[$i]
            }
        }
        "--help"   { $Help = $true }
        "-h"       { $Help = $true }
        default {
            Write-Warning "Ignoring unrecognized argument: $arg"
        }
    }
}

if ($Help) {
    @"
Usage: .\install.ps1 [options]
  -Scheme <name> (--scheme <name>)  Initial color scheme (default: Dark; e.g. Light, Dark-Blue, Light-Graphite)
  -Link          (--link)           Create a directory junction instead of copying (great for live edits; no admin needed)
  -Help          (-h, --help)       Show this help message
"@
    exit 0
}

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path

function Find-SpicetifyBinary {
    $cmd = Get-Command spicetify -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source -and (Test-Path $cmd.Source)) {
        return $cmd.Source
    }
    $candidates = @(
        (Join-Path $env:LOCALAPPDATA "spicetify\spicetify.exe"),
        (Join-Path $env:USERPROFILE "scoop\shims\spicetify.exe"),
        (Join-Path $env:USERPROFILE ".spicetify\spicetify.exe")
    )
    foreach ($c in $candidates) {
        if ($c -and (Test-Path $c)) {
            return $c
        }
    }
    return $null
}

function Remove-DestinationSafely {
    param([string]$TargetPath)
    if (-not (Test-Path -LiteralPath $TargetPath)) {
        return
    }
    $item = Get-Item -LiteralPath $TargetPath -Force
    if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
        if ($item.PSIsContainer) {
            [System.IO.Directory]::Delete($TargetPath, $false)
        } else {
            [System.IO.File]::Delete($TargetPath)
        }
    } else {
        Remove-Item -LiteralPath $TargetPath -Recurse -Force
    }
}

$SpicetifyBin = Find-SpicetifyBinary
if (-not $SpicetifyBin) {
    Write-Host "Error: spicetify.exe not found in PATH, %LOCALAPPDATA%\spicetify, or Scoop." -ForegroundColor Red
    Write-Host "Install Spicetify first:"
    Write-Host '  iwr -useb https://raw.githubusercontent.com/spicetify/cli/main/install.ps1 | iex'
    exit 1
}
Write-Host "==> Using Spicetify: $SpicetifyBin"

$ConfigIni = $null
try {
    $cfgOut = (& $SpicetifyBin -c 2>$null | Out-String).Trim()
    if ($cfgOut) {
        $ConfigIni = $cfgOut.Split("`n")[0].Trim()
    }
} catch {}

if (-not $ConfigIni) {
    $ConfigIni = Join-Path $env:APPDATA "spicetify\config-xpui.ini"
}
$SpicetifyDir = Split-Path -Parent $ConfigIni
$ThemesDir = Join-Path $SpicetifyDir "Themes"
New-Item -ItemType Directory -Path $ThemesDir -Force | Out-Null

$SourceDir = Join-Path $RootDir "themes\LiquidGlass"
$DestDir = Join-Path $ThemesDir "LiquidGlass"

Write-Host "==> Installing Liquid Glass theme..."
Remove-DestinationSafely -TargetPath $DestDir
if ($Link) {
    New-Item -ItemType Junction -Path $DestDir -Target $SourceDir | Out-Null
    Write-Host "    Linked (junction): $DestDir -> $SourceDir"
} else {
    Copy-Item -LiteralPath $SourceDir -Destination $DestDir -Recurse -Force
    Write-Host "    Copied: $DestDir"
}

Write-Host "==> Configuring Spicetify (leaving your apps and extensions untouched)..."
$prevEapCfg = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& $SpicetifyBin config current_theme LiquidGlass color_scheme $Scheme
if ($LASTEXITCODE -ne 0) { Write-Warning "spicetify config current_theme returned $LASTEXITCODE" }
& $SpicetifyBin config inject_css 1 inject_theme_js 1 replace_colors 1 overwrite_assets 1
if ($LASTEXITCODE -ne 0) { Write-Warning "spicetify config theme flags returned $LASTEXITCODE" }
$ErrorActionPreference = $prevEapCfg

Write-Host "==> Applying Spicetify..."
$prevEap = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& $SpicetifyBin apply
$applyExit = $LASTEXITCODE
if ($applyExit -ne 0) {
    Write-Host "==> Initial apply returned $applyExit; running 'spicetify backup apply'..."
    & $SpicetifyBin backup apply
    $applyExit = $LASTEXITCODE
}
$ErrorActionPreference = $prevEap

if ($applyExit -ne 0) {
    Write-Host "Error: Spicetify apply failed with exit code $applyExit." -ForegroundColor Red
    exit $applyExit
}

Write-Host ""
Write-Host "All set!" -ForegroundColor Green
Write-Host '1. Use the sun/moon button in the top-left capsule to switch Dark Graphite & Light Frosted.'
Write-Host '2. Click the colored glass dot in the top-right capsule to customize accents,'
Write-Host '   Glass Clarity (Liquid / Frosted / Clear), Hover Volume, and Artist Hero Gradient.'
