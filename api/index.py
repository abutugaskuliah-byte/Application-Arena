"""Entry point Vercel (Python serverless).

Vercel hanya menyajikan satu fungsi ASGI untuk seluruh aplikasi. Karena filesystem
fungsi read-only kecuali /tmp, data demo disimpan di /tmp dan di-seed ulang saat
instance baru dibuat. Untuk pemakaian produksi jangka panjang, jalankan versi
Docker/VPS dengan volume persisten seperti di README.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HERE = Path(__file__).resolve().parent
# Di repo: backend/app. Di Vercel: build menyalin backend/app ke api/app.
sys.path.insert(0, str(HERE if (HERE / "app").is_dir() else ROOT / "backend"))

# Vercel tidak punya disk persisten; /tmp bertahan selama instance hidup.
os.environ.setdefault("DATA_DIR", "/tmp/lensastrip")
os.environ.setdefault("APP_ENV", "production")

from app import db, security, seed  # noqa: E402
from app.main import app  # noqa: E402


def _prepare() -> None:
    """Siapkan database + seed tanpa bergantung pada lifespan ASGI."""
    db.init_db()
    security.ensure_first_admin()
    seed.seed_all()


_prepare()

__all__ = ["app"]
