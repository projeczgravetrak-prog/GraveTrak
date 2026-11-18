param([switch]$EnableNotifications)
$ErrorActionPreference = 'Stop'
$pythonExecutable = Join-Path $PSScriptRoot 'backend/venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $pythonExecutable)) { throw 'Run SETUP-WINDOWS.ps1 first.' }
$startArguments = @((Join-Path $PSScriptRoot 'team-tools/groupmate_database.py'), 'start')
if ($EnableNotifications) { $startArguments += '--enable-notifications' }
& $pythonExecutable @startArguments
if ($LASTEXITCODE -ne 0) { throw 'Backend stopped with an error. Read the message above.' }
