$ErrorActionPreference = 'Stop'
$projectRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$runDir = Join-Path $projectRoot 'run'
$pidFile = Join-Path $runDir 'bridge.pid'
$logDir = Join-Path $projectRoot 'logs'

New-Item -ItemType Directory -Force -Path $runDir | Out-Null
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

if (Test-Path $pidFile) {
    $existingPid = Get-Content $pidFile -Raw
    $existingPid = $existingPid.Trim()
    if ($existingPid) {
        try {
            $proc = Get-Process -Id ([int]$existingPid) -ErrorAction SilentlyContinue
            if ($proc -and $proc.ProcessName -eq 'node') {
                Write-Host "Bridge is already running (PID $existingPid)"
                exit 0
            }
        } catch {}
    }
}

$stdoutLog = Join-Path $logDir 'bridge.stdout.log'
$stderrLog = Join-Path $logDir 'bridge.stderr.log'

$env:NODE_ENV = 'production'

$process = Start-Process -FilePath 'node' -ArgumentList 'dist/index.js' `
    -WorkingDirectory $projectRoot `
    -RedirectStandardOutput $stdoutLog `
    -RedirectStandardError $stderrLog `
    -NoNewWindow `
    -PassThru

$process.Id | Out-File -FilePath $pidFile -Encoding utf8

Write-Host "Bridge started (PID $($process.Id))"
Write-Host "Health endpoint: check http://127.0.0.1:8788/health once started"
