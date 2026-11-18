param(
    [string]$DatabaseName = 'gravetrak_groupmates_20261109',
    [string]$DatabaseUser = 'postgres',
    [int]$DatabasePort = 5432,
    [string]$PostgresBin = ''
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Get-Command py -ErrorAction SilentlyContinue)) { throw 'Install Python 3.12 with the Python launcher (py), then reopen PowerShell.' }
if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw 'Install Node.js with npm, then reopen PowerShell.' }
$pythonExecutable = Join-Path $PSScriptRoot 'backend/venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $pythonExecutable)) {
    & py -3.12 -m venv (Join-Path $PSScriptRoot 'backend/venv')
    if ($LASTEXITCODE -ne 0) { throw 'Python 3.12 is required. Install it and run setup again.' }
}
& $pythonExecutable -m pip install -r (Join-Path $PSScriptRoot 'backend/requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'Backend dependency installation failed.' }
Push-Location (Join-Path $PSScriptRoot 'frontend')
try {
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }
} finally { Pop-Location }
$restoreArguments = @((Join-Path $PSScriptRoot 'team-tools/groupmate_database.py'), 'restore', '--database', $DatabaseName, '--user', $DatabaseUser, '--port', [string]$DatabasePort)
if ($PostgresBin) { $restoreArguments += @('--pg-bin', $PostgresBin) }
& $pythonExecutable @restoreArguments
if ($LASTEXITCODE -ne 0) { throw 'Database restore or validation failed. Read the message above.' }
