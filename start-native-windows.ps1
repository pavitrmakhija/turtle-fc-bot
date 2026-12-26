Set-Location -Path $PSScriptRoot
$ErrorActionPreference = "Continue"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "Node.js is not installed on Windows yet!" -ForegroundColor Red
    Write-Host "Install Node.js LTS by running: winget install OpenJS.NodeJS.LTS" -ForegroundColor Yellow
    Write-Host "Then reopen PowerShell and run this script again." -ForegroundColor Yellow
    exit 1
}

Write-Host "Stopping Docker bot container (keeping Postgres + Redis in Docker)..." -ForegroundColor Cyan
docker compose stop bot 2>$null | Out-Null
docker compose rm -f bot 2>$null | Out-Null
docker compose up -d --wait postgres redis

$env:DATABASE_URL = "postgresql://postgres:turtle_pg_password@127.0.0.1:5432/turtle_bot"
$env:REDIS_URL = "redis://127.0.0.1:6379"

function Install-And-Build($ForceInstall = $false, $PushSchema = $true) {
    Write-Host "Building packages and syncing database..." -ForegroundColor Cyan

    if ($ForceInstall -or -not (Test-Path "packages/database/node_modules")) {
        Push-Location packages/database; npm install --no-audit --no-fund; Pop-Location
    }
    Push-Location packages/database
    npx prisma generate
    if ($PushSchema) { npx prisma db push }
    npm run build
    Pop-Location

    if ($ForceInstall -or -not (Test-Path "services/card-renderer/node_modules")) {
        Push-Location services/card-renderer; npm install --no-audit --no-fund; Pop-Location
    }
    Push-Location services/card-renderer; npm run build; Pop-Location

    if ($ForceInstall -or -not (Test-Path "apps/bot/node_modules")) {
        Push-Location apps/bot; npm install --no-audit --no-fund; Pop-Location
    }
    Push-Location apps/bot
    npm run build
    npm run deploy
    Pop-Location
}

Install-And-Build -ForceInstall $false -PushSchema $true

$botProc = $null
function Start-NativeBot {
    if ($script:botProc -and -not $script:botProc.HasExited) {
        Stop-Process -Id $script:botProc.Id -Force -ErrorAction SilentlyContinue
    }
    Write-Host "Starting The Turtle natively on Windows Node.js..." -ForegroundColor Green
    $script:botProc = Start-Process -FilePath "node" -ArgumentList "dist/index.js" -WorkingDirectory (Join-Path $PSScriptRoot "apps/bot") -NoNewWindow -PassThru
}

Start-NativeBot
Write-Host "Native runner + 20s GitHub auto-sync active! Press Ctrl+C to stop." -ForegroundColor Green

try {
    while ($true) {
        Start-Sleep -Seconds 20

        if ($script:botProc.HasExited) {
            Write-Host "[Monitor] Bot exited — restarting in 3s..." -ForegroundColor Yellow
            Start-Sleep -Seconds 3
            Start-NativeBot
        }

        git fetch origin main 2>$null
        $local = (git rev-parse HEAD 2>$null).Trim()
        $remote = (git rev-parse origin/main 2>$null).Trim()
        if ($local -and $remote -and ($local -ne $remote)) {
            $ts = Get-Date -Format "HH:mm:ss"
            Write-Host "[$ts] New GitHub update ($remote). Fast-updating native bot..." -ForegroundColor Cyan
            $changedFiles = git diff --name-only $local $remote
            git pull --ff-only origin main
            if ($LASTEXITCODE -eq 0) {
                $needsInstall = [bool]($changedFiles | Where-Object { $_ -match "package\.json|package-lock\.json" })
                $needsSchema = [bool]($changedFiles | Where-Object { $_ -match "schema\.prisma" })
                if ($script:botProc -and -not $script:botProc.HasExited) {
                    Stop-Process -Id $script:botProc.Id -Force -ErrorAction SilentlyContinue
                }
                Install-And-Build -ForceInstall ([bool]$needsInstall) -PushSchema ([bool]$needsSchema)
                Start-NativeBot
                Write-Host "[$ts] Updated and running natively!" -ForegroundColor Green
            }
        }
    }
} finally {
    if ($script:botProc -and -not $script:botProc.HasExited) {
        Stop-Process -Id $script:botProc.Id -Force -ErrorAction SilentlyContinue
    }
}
