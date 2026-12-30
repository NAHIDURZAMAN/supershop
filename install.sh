#!/bin/sh
# Installs and starts Supershop with Docker. Linux and macOS. Run it again to update.
set -eu
cd "$(dirname "$0")"
command -v docker >/dev/null || { echo "Install Docker first: https://docs.docker.com/engine/install/"; exit 1; }
random() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
[ -f .env ] || : > .env
grep -q '^DB_PASSWORD=' .env || echo "DB_PASSWORD=$(random)" >> .env
grep -q '^JWT_SECRET=' .env || echo "JWT_SECRET=$(random)" >> .env
docker compose --profile app up -d --build --wait
port=$(sed -n 's/^APP_PORT=//p' .env)
echo "Supershop is running: http://localhost:${port:-3060} (from other computers: http://<this computer's address>:${port:-3060})"
