Set-Location -Path $PSScriptRoot
Write-Host "🐢 Turtle FC Auto-Sync active! Checking GitHub every 30s for Mac updates..." -ForegroundColor Green

while ($true) {
    try {
        git fetch origin main 2>$null
        $local = (git rev-parse HEAD 2>$null).Trim()
        $remote = (git rev-parse origin/main 2>$null).Trim()

        if ($local -and $remote -and ($local -ne $remote)) {
            $ts = Get-Date -Format "HH:mm:ss"
            Write-Host "[$ts] 🚀 New update found ($remote). Pulling & rebuilding Docker..." -ForegroundColor Cyan
            git pull --ff-only origin main
            if ($LASTEXITCODE -eq 0) {
                docker compose up -d --build
                Write-Host "[$ts] ✅ Bot updated & restarted!" -ForegroundColor Green
            } else {
                Write-Host "[$ts] ⚠️ git pull failed — skipping rebuild." -ForegroundColor Yellow
            }
        }
    } catch {
        Write-Host "[Auto-Sync] Temporary check error: $_" -ForegroundColor Yellow
    }

    Start-Sleep -Seconds 30
}
