$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot 'frontend')
if (-not (Test-Path -LiteralPath 'node_modules')) { throw 'Run SETUP-WINDOWS.ps1 first.' }
& npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
if ($LASTEXITCODE -ne 0) { throw 'Frontend stopped with an error. Read the message above.' }
