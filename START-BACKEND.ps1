param([switch]$EnableNotifications, [switch]$LocalDatabase)
$ErrorActionPreference = 'Stop'
$connectionFile = Join-Path $PSScriptRoot '.tmp/supabase-demo/connection-private.json'
$storageFile = Join-Path $PSScriptRoot '.tmp/supabase-demo/storage-private.json'
if (-not $LocalDatabase) {
    $hasSharedDatabase = Test-Path -LiteralPath $connectionFile
    $hasSharedStorage = Test-Path -LiteralPath $storageFile
    if ($hasSharedDatabase -xor $hasSharedStorage) {
        throw 'Shared Supabase setup is incomplete. Save both private settings, or explicitly use -LocalDatabase for an offline local copy.'
    }
    if ($hasSharedDatabase -and $hasSharedStorage) {
        if ($EnableNotifications) {
            throw 'Notifications stay disabled on shared Supabase. Use -LocalDatabase only for local notification testing.'
        }
        & (Join-Path $PSScriptRoot 'START-SUPABASE.ps1')
        if ($LASTEXITCODE -ne 0) { throw 'Shared Supabase backend stopped with an error. Read the message above.' }
        exit 0
    }
    Write-Warning 'No shared Supabase settings were found. This starts an independent local database; changes will not sync.'
}
$pythonExecutable = Join-Path $PSScriptRoot 'backend/venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $pythonExecutable)) { throw 'Run SETUP-WINDOWS.ps1 first.' }
$startArguments = @((Join-Path $PSScriptRoot 'team-tools/groupmate_database.py'), 'start')
if ($EnableNotifications) { $startArguments += '--enable-notifications' }
$previousForecastModel = [Environment]::GetEnvironmentVariable('GRAVETRAK_FORECAST_MODEL', 'Process')
try {
    [Environment]::SetEnvironmentVariable('GRAVETRAK_FORECAST_MODEL', 'ets_aadn', 'Process')
    & $pythonExecutable @startArguments
    if ($LASTEXITCODE -ne 0) { throw 'Backend stopped with an error. Read the message above.' }
} finally {
    [Environment]::SetEnvironmentVariable('GRAVETRAK_FORECAST_MODEL', $previousForecastModel, 'Process')
}
