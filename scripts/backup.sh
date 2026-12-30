#!/bin/sh
# Saves the database and uploaded pictures into backups/. Run it daily; copy the files off this computer too.
set -eu
cd "$(dirname "$0")/.."
mkdir -p backups
stamp=$(date +%F-%H%M)
docker compose exec -T db pg_dump -U supershop --clean --if-exists supershop > "backups/$stamp.sql.part"
mv "backups/$stamp.sql.part" "backups/$stamp.sql"
[ -d backend/uploads ] && tar -czf "backups/$stamp-uploads.tar.gz" -C backend uploads
echo "Saved backups/$stamp.sql"
