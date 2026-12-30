@echo off
rem Installs and starts Supershop with Docker Desktop. Run it again to update.
cd /d "%~dp0"
where docker >nul 2>nul || (echo Install Docker Desktop first: https://www.docker.com/products/docker-desktop/ & pause & exit /b 1)
if not exist .env powershell -NoProfile -Command "function r { -join (1..32 | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) }) }; Set-Content -Encoding ascii .env ('DB_PASSWORD=' + (r)), ('JWT_SECRET=' + (r))"
docker compose --profile app up -d --build --wait || (pause & exit /b 1)
echo Supershop is running: http://localhost:3060
start http://localhost:3060
pause
