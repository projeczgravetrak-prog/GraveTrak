param(
    [switch]$CheckOnly,
    [string]$PythonExecutable,
    [string]$ConnectionFile,
    [string]$StorageFile
)

$ErrorActionPreference = 'Stop'
if (-not $ConnectionFile) { $ConnectionFile = Join-Path $PSScriptRoot '.tmp/supabase-demo/connection-private.json' }
if (-not $StorageFile) { $StorageFile = Join-Path $PSScriptRoot '.tmp/supabase-demo/storage-private.json' }
if ($PythonExecutable) {
    if (-not (Test-Path -LiteralPath $PythonExecutable)) { throw 'The selected Python executable does not exist.' }
    $PythonExecutable = (Resolve-Path -LiteralPath $PythonExecutable).ProviderPath
}
if (-not (Test-Path -LiteralPath $ConnectionFile)) { throw 'Run scripts/configure-supabase-demo.ps1 with your existing shared project connection details first.' }
if (-not (Test-Path -LiteralPath $StorageFile)) { throw 'Run scripts/configure-supabase-storage.ps1 with the same project Storage S3 settings first.' }

$database = Get-Content -LiteralPath $ConnectionFile -Raw | ConvertFrom-Json
$storage = Get-Content -LiteralPath $StorageFile -Raw | ConvertFrom-Json
if ($database.host -notmatch '^[a-zA-Z0-9.-]+\.pooler\.supabase\.com$' -or
    $database.user -notmatch '^postgres\.[a-z0-9]+$' -or
    $database.database -ne 'postgres' -or $database.port -ne 5432 -or
    $database.sslmode -ne 'require' -or [string]::IsNullOrWhiteSpace($database.password)) {
    throw 'Use Host, full User, database password and port 5432 from the existing project Connect > Session pooler settings.'
}
$projectReference = $database.user -replace '^postgres\.', ''
$endpoint = $null
if (-not [Uri]::TryCreate([string]$storage.endpoint_url, [UriKind]::Absolute, [ref]$endpoint) -or
    $endpoint.Scheme -ne 'https' -or $endpoint.Port -ne 443 -or $endpoint.Host -ne ($projectReference + '.storage.supabase.co') -or
    $endpoint.AbsolutePath.TrimEnd('/') -ne '/storage/v1/s3' -or $endpoint.Query -or $endpoint.Fragment -or $endpoint.UserInfo -or
    $storage.storage_mode -ne 'supabase' -or $storage.region -notmatch '^[a-z0-9-]+$' -or
    [string]::IsNullOrWhiteSpace($storage.bucket) -or [string]::IsNullOrWhiteSpace($storage.access_key_id) -or
    [string]::IsNullOrWhiteSpace($storage.secret_access_key)) {
    throw 'Storage must use the same Supabase project and its private bucket S3 credentials.'
}

$privateDirectory = Split-Path -Parent ([IO.Path]::GetFullPath($ConnectionFile))
$secretFile = Join-Path $privateDirectory 'django-secret-private.txt'
if (-not (Test-Path -LiteralPath $secretFile)) {
    $secretBytes = New-Object byte[] 48
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($secretBytes) } finally { $generator.Dispose() }
    [IO.File]::WriteAllText($secretFile, [Convert]::ToBase64String($secretBytes))
}
$processSettings = @{
    DB_ENGINE = 'postgresql'; DB_HOST = $database.host; DB_PORT = [string]$database.port
    DB_NAME = $database.database; DB_USER = $database.user; DB_PASSWORD = $database.password; DB_SSLMODE = 'require'
    DJANGO_MEDIA_STORAGE = 'supabase'; SUPABASE_S3_ENDPOINT_URL = $storage.endpoint_url
    SUPABASE_S3_REGION = $storage.region; SUPABASE_S3_BUCKET = $storage.bucket
    SUPABASE_S3_ACCESS_KEY_ID = $storage.access_key_id; SUPABASE_S3_SECRET_ACCESS_KEY = $storage.secret_access_key
    DJANGO_SECRET_KEY = ([IO.File]::ReadAllText($secretFile)).Trim()
    GRAVETRAK_FORECAST_MODEL = 'ets_aadn'
    DJANGO_DEBUG = '1'; DJANGO_ALLOWED_HOSTS = '127.0.0.1,localhost'
    CORS_ALLOWED_ORIGINS = 'http://127.0.0.1:5173,http://localhost:5173'
    CSRF_TRUSTED_ORIGINS = 'http://127.0.0.1:5173,http://localhost:5173'
    BREVO_EMAIL_ENABLED = '0'; PHILSMS_ENABLED = '0'; UNISMS_ENABLED = '0'
    RENDER = $null; RENDER_EXTERNAL_HOSTNAME = $null; DJANGO_MEDIA_ROOT = $null
    DJANGO_SETTINGS_MODULE = 'gravetrak_backend.settings'; PGOPTIONS = $null; PGSERVICE = $null
}
# The owner's existing portable dependencies remain available; fresh checkouts
# should install requirements into their own backend/venv.
$existingCloudDependencies = Join-Path $PSScriptRoot '.tmp/cloud-storage-deps'
if (Test-Path -LiteralPath (Join-Path $existingCloudDependencies 'storages')) {
    $pythonPathEntries = @($existingCloudDependencies)
    if ($env:PYTHONPATH) { $pythonPathEntries += $env:PYTHONPATH }
    $processSettings['PYTHONPATH'] = $pythonPathEntries -join [IO.Path]::PathSeparator
}
$previousSettings = @{}
$resultCode = 0
Push-Location -LiteralPath $PSScriptRoot
try {
    foreach ($name in $processSettings.Keys) {
        $previousSettings[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
        [Environment]::SetEnvironmentVariable($name, $processSettings[$name], 'Process')
    }
    $candidates = if ($PythonExecutable) { @($PythonExecutable) } else {
        @((Join-Path $PSScriptRoot 'backend/venv/Scripts/python.exe'),
          (Join-Path $PSScriptRoot '.venv-tests/Scripts/python.exe'),
          (Join-Path $PSScriptRoot '.tmp/burial-workflow-python/python.exe'))
    }
    $workingPython = $null
    foreach ($candidate in $candidates) {
        if (-not (Test-Path -LiteralPath $candidate)) { continue }
        try {
            & $candidate -B -c 'import django, psycopg, storages, boto3' *> $null
            if ($LASTEXITCODE -eq 0) { $workingPython = $candidate; break }
        } catch { continue }
    }
    if (-not $workingPython) { throw 'Create a fresh backend/venv on this computer and install backend/requirements.txt. Copied virtual environments may not work.' }
    $PythonExecutable = $workingPython
    & $PythonExecutable -B (Join-Path $PSScriptRoot 'scripts/check_shared_supabase.py')
    $resultCode = $LASTEXITCODE
    if ($resultCode -ne 0) {
        Write-Host 'Shared backend was not started. Resolve the preflight findings above first.'
    } elseif (-not $CheckOnly) {
        & $PythonExecutable -B (Join-Path $PSScriptRoot 'backend/manage.py') check
        $resultCode = $LASTEXITCODE
        if ($resultCode -eq 0) {
            & $PythonExecutable -B (Join-Path $PSScriptRoot 'backend/manage.py') migrate --noinput
            $resultCode = $LASTEXITCODE
        }
        if ($resultCode -eq 0) {
            Write-Host 'Starting GraveTrak with the shared Supabase database and document bucket.'
            & $PythonExecutable -B (Join-Path $PSScriptRoot 'backend/manage.py') runserver 127.0.0.1:8000 --noreload
            $resultCode = $LASTEXITCODE
        }
    }
} finally {
    foreach ($name in $previousSettings.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previousSettings[$name], 'Process')
    }
    Pop-Location
}
exit $resultCode
