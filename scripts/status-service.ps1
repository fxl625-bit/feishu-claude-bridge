$ErrorActionPreference = 'Stop'
$projectRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$pidFile = Join-Path $projectRoot 'run' 'bridge.pid'

if (-not (Test-Path $pidFile)) {
    Write-Host 'Bridge is not running (no PID file found)'
    exit 1
}

$pidValue = Get-Content $pidFile -Raw
$pidValue = $pidValue.Trim()

if (-not $pidValue) {
    Write-Host 'PID file is empty'
    exit 1
}

try {
    $proc = Get-Process -Id ([int]$pidValue) -ErrorAction SilentlyContinue
    if ($proc) {
        Write-Host "Bridge is running (PID $pidValue, Process: $($proc.ProcessName))"
        try {
            $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8788/health' -TimeoutSec 5
            Write-Host "Health: $(ConvertTo-Json $health)"
        } catch {
            Write-Host "Health check failed: $_"
        }
        exit 0
    } else {
        Write-Host "Bridge process not found (PID $pidValue)"
        exit 1
    }
} catch {
    Write-Host "Bridge is not running"
    exit 1
}
