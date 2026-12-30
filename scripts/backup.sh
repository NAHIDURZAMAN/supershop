#!/bin/sh
# Saves the database and uploaded pictures into backups/. Run it daily; copy the files off this computer too.
set -eu
cd "$(dirname "$0")/.."
mkdir -p backups
stamp=$(date +%F-%H%M)
docker compose exec -T db pg_dump -U supershop --clean --if-exists supershop > "backups/$stamp.sql.part"
mv "backups/$stamp.sql.part" "backups/$stamp.sql"
# Pictures: inside the app container in a Docker installation, else in the folder.
if [ -n "$(docker compose ps -q app 2>/dev/null)" ]; then
  docker compose exec -T app tar -czf - -C /data uploads > "backups/$stamp-uploads.tar.gz"
elif [ -d backend/uploads ]; then
  tar -czf "backups/$stamp-uploads.tar.gz" -C backend uploads
fi
# Keep 30 days.
find backups -type f -mtime +30 -delete
echo "Saved backups/$stamp.sql"
