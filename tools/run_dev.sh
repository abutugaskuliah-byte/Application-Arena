#!/usr/bin/env bash
# Menjalankan LensaStrip untuk pengembangan lokal.
# - Build frontend (sekali)
# - Jalankan uvicorn dengan reload
# Pemakaian: bash tools/run_dev.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ ! -d .venv ]]; then
  echo "→ Membuat virtualenv .venv"
  python3 -m venv .venv
  ./.venv/bin/pip install --quiet --upgrade pip
  ./.venv/bin/pip install --quiet -r requirements-dev.txt
fi

if [[ ! -d frontend/node_modules ]]; then
  echo "→ Memasang dependensi frontend"
  (cd frontend && npm install --silent)
fi

echo "→ Build frontend"
(cd frontend && npm run build)

if [[ ! -f .env ]]; then
  echo "→ Menyalin .env.example ke .env (silakan edit sebelum produksi)"
  cp .env.example .env
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

export DATA_DIR="${DATA_DIR:-$ROOT/data}"
echo "→ Buka http://localhost:8000 (admin: /admin)"
exec ./.venv/bin/python -m uvicorn app.main:app \
  --app-dir "$ROOT/backend" \
  --host 0.0.0.0 \
  --port "${PORT:-8000}" \
  --reload
