#!/bin/sh
# Adds a nightly backup (23:30) to this user's crontab. Linux and macOS.
set -eu
dir=$(cd "$(dirname "$0")/.." && pwd)
line="30 23 * * * cd \"$dir\" && sh scripts/backup.sh >> backups/backup.log 2>&1"
mkdir -p "$dir/backups"
{ crontab -l 2>/dev/null | grep -vF "cd \"$dir\" && sh scripts/backup.sh" || true; echo "$line"; } | crontab -
echo "Nightly backup scheduled. Remove it with: crontab -e"
