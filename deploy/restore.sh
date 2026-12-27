#!/usr/bin/env bash
# Restore LensaStrip dari arsip backup.
#
# Pemakaian:
#   sudo systemctl stop lensastrip
#   DATA_DIR=/var/lib/lensastrip bash deploy/restore.sh /var/backups/lensastrip/lensastrip-20261227-1530.tar.gz
#   sudo systemctl start lensastrip
#
# Skrip TIDAK menimpa data yang ada tanpa konfirmasi. Data lama dipindahkan ke
# folder .pre-restore-<stamp> supaya bisa dikembalikan bila salah.
set -euo pipefail

DATA_DIR="${DATA_DIR:-/var/lib/lensastrip}"
ARCHIVE="${1:-}"

if [[ -z "$ARCHIVE" || ! -f "$ARCHIVE" ]]; then
  echo "Pemakaian: DATA_DIR=/path/data bash deploy/restore.sh /path/backup.tar.gz" >&2
  exit 1
fi

STAMP="$(date +%Y%m%d-%H%M)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

tar -xzf "$ARCHIVE" -C "$WORK"

if [[ ! -f "$WORK/lensastrip.db" ]]; then
  echo "Arsip tidak berisi lensastrip.db — bukan backup LensaStrip." >&2
  exit 1
fi

echo "Arsip : $ARCHIVE"
cat "$WORK/MANIFEST.txt" 2>/dev/null || true
echo
echo "Data tujuan: $DATA_DIR"
read -r -p "Lanjutkan restore? Data sekarang akan disimpan sebagai .pre-restore-$STAMP [y/N] " answer
if [[ "${answer,,}" != "y" ]]; then
  echo "Dibatalkan."
  exit 1
fi

mkdir -p "$DATA_DIR"
if [[ -e "$DATA_DIR/lensastrip.db" ]]; then
  mv "$DATA_DIR/lensastrip.db" "$DATA_DIR/lensastrip.db.pre-restore-$STAMP"
fi
if [[ -d "$DATA_DIR/media" ]]; then
  mv "$DATA_DIR/media" "$DATA_DIR/media.pre-restore-$STAMP"
fi

cp "$WORK/lensastrip.db" "$DATA_DIR/lensastrip.db"
if [[ -d "$WORK/media" ]]; then
  cp -a "$WORK/media" "$DATA_DIR/media"
fi
mkdir -p "$DATA_DIR/qr"

echo "Restore selesai. Jalankan aplikasi lagi, lalu cek /api/health dan halaman admin."
echo "Folder lama: $DATA_DIR/media.pre-restore-$STAMP dan lensastrip.db.pre-restore-$STAMP"
