$ErrorActionPreference = 'Stop'
$projectRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$pidFile = Join-Path $projectRoot 'run' 'bridge.pid'

if (-not (Test-Path $pidFile)) {
    Write-Host 'Bridge is not running (no PID file found)'
    exit 0
}

$pidValue = Get-Content $pidFile -Raw
$pidValue = $pidValue.Trim()

if (-not $pidValue) {
    Remove-Item $pidFile -Force
    Write-Host 'PID file was empty. Removed.'
    exit 0
}

try {
    $proc = Get-Process -Id ([int]$pidValue) -ErrorAction SilentlyContinue
    if ($proc) {
        Stop-Process -Id $proc.Id -Force
    }
} catch {}

Remove-Item $pidFile -Force
Write-Host "Bridge stopped (PID $pidValue)"
