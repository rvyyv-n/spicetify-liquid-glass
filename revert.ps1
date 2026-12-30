[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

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
    Write-Error "Error: spicetify.exe not found."
    exit 1
}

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

Write-Host "==> Removing Liquid Glass theme files (leaving your apps and extensions untouched)..."
Remove-DestinationSafely -TargetPath (Join-Path $SpicetifyDir "Themes\LiquidGlass")

$prevEap = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$curTheme = (& $SpicetifyBin config current_theme 2>$null | Out-String).Trim()
if ($curTheme -eq "LiquidGlass") {
    # Windows PowerShell 5.1 / PS <7.3 drops bare "" args for native executables; PS 7.3+ passes "" natively
    $emptyVal = if ($PSVersionTable.PSVersion.Major -lt 7 -or ($PSVersionTable.PSVersion.Major -eq 7 -and $PSVersionTable.PSVersion.Minor -lt 3)) { '""' } else { "" }
    & $SpicetifyBin config current_theme $emptyVal color_scheme $emptyVal
}
$ErrorActionPreference = $prevEap

Write-Host "==> Re-applying Spicetify..."
$prevEapApply = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& $SpicetifyBin apply
$applyExit = $LASTEXITCODE
$ErrorActionPreference = $prevEapApply

if ($applyExit -ne 0) {
    Write-Host "Error: Spicetify apply failed with exit code $applyExit." -ForegroundColor Red
    exit $applyExit
}

Write-Host ""
Write-Host "Removed Liquid Glass! Your custom apps and extensions remain untouched." -ForegroundColor Green
