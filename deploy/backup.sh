#!/usr/bin/env bash
# Saves your database + vector store into ./backups/brainrot-YYYY-MM-DD.tar.gz
# Run from the project folder on the VM:   bash deploy/backup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
STAMP="$(date +%F)"
OUT="backups/brainrot-${STAMP}.tar.gz"

# Take a consistent snapshot of the SQLite file (a plain copy could catch it mid-write)
docker compose exec -T backend python -c "
import sqlite3
src = sqlite3.connect('/data/brainrot.db')
dst = sqlite3.connect('/data/brainrot.backup.db')
src.backup(dst); dst.close(); src.close()
"
docker compose exec -T backend tar czf - -C /data brainrot.backup.db vector_store > "$OUT"
docker compose exec -T backend rm -f /data/brainrot.backup.db

# keep two weeks of backups so the disk doesn't fill up
find backups -name 'brainrot-*.tar.gz' -mtime +14 -delete

echo "Backup saved to $OUT ($(du -h "$OUT" | cut -f1))"
echo "A backup that only lives on the VM is not safe. Download it: in the browser SSH window click"
echo "the gear icon > Download file > type  ~/brainrot/$OUT"
