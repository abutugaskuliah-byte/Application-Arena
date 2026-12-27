#!/usr/bin/env bash
# Backup LensaStrip: database SQLite (konsisten walau aplikasi berjalan) + media admin.
#
# Pemakaian:
#   DATA_DIR=/var/lib/lensastrip bash deploy/backup.sh /var/backups/lensastrip
#
# Hasil: lensastrip-YYYYmmdd-HHMM.tar.gz berisi lensastrip.db, media/, dan MANIFEST.txt
# Aman dijalankan saat aplikasi hidup: SQLite dibackup lewat API backup (bukan cp).
set -euo pipefail

DATA_DIR="${DATA_DIR:-/var/lib/lensastrip}"
DEST="${1:-/var/backups/lensastrip}"
STAMP="$(date +%Y%m%d-%H%M)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

if [[ ! -f "$DATA_DIR/lensastrip.db" ]]; then
  echo "Database tidak ditemukan di $DATA_DIR/lensastrip.db" >&2
  exit 1
fi

mkdir -p "$DEST"

python3 - "$DATA_DIR/lensastrip.db" "$WORK/lensastrip.db" <<'PY'
import sqlite3, sys
source, target = sys.argv[1], sys.argv[2]
src = sqlite3.connect(f"file:{source}?mode=ro", uri=True)
dst = sqlite3.connect(target)
with dst:
    src.backup(dst)
dst.close()
src.close()
print(f"database dibackup ke {target}")
PY

if [[ -d "$DATA_DIR/media" ]]; then
  cp -a "$DATA_DIR/media" "$WORK/media"
fi

{
  echo "LensaStrip backup"
  echo "dibuat: $(date -Is)"
  echo "sumber: $DATA_DIR"
  echo "versi : $(cat "$(dirname "$0")/../VERSION" 2>/dev/null || echo '1.0.0')"
} > "$WORK/MANIFEST.txt"

ARCHIVE="$DEST/lensastrip-$STAMP.tar.gz"
tar -czf "$ARCHIVE" -C "$WORK" .
echo "selesai: $ARCHIVE ($(du -h "$ARCHIVE" | cut -f1))"
echo
echo "Penting: berkas QR pengguna (folder $DATA_DIR/qr) TIDAK disertakan karena"
echo "isinya hanya tautan sementara 24 jam. Setelah restore, folder itu akan"
echo "dibuat ulang dan dibersihkan otomatis."
