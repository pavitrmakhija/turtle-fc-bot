@echo off
cd /d "%~dp0"
echo Pulling latest code from Git...
git pull
if %errorlevel% neq 0 (
  echo git pull failed. Fix git conflicts or check internet, then retry.
  pause
  exit /b 1
)

echo Building and starting PostgreSQL, Redis, Go match-engine, and The Turtle bot...
docker compose up -d --build
if %errorlevel% neq 0 (
  echo Docker failed to start. Make sure Docker Desktop is open and running!
  pause
  exit /b 1
)

echo.
echo The Turtle is running 24/7 in Docker!
echo Streaming recent logs (press Ctrl+C to close this window; the bot stays online):
docker compose logs -f --tail=30 bot
