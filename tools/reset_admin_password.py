#!/usr/bin/env python3
"""Reset password admin dari terminal server.

Dipakai bila admin lupa password. Tidak ada reset lewat email — memang
disengaja, karena aplikasi ini tidak menyimpan data kontak pemilik.

Contoh:
    DATA_DIR=/data python tools/reset_admin_password.py --email admin@lensastrip.local
    DATA_DIR=/data python tools/reset_admin_password.py --password 'PasswordBaru12345'
"""
from __future__ import annotations

import argparse
import getpass
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app import clock, db, security  # noqa: E402
from app.config import get_settings  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Reset password admin LensaStrip")
    parser.add_argument("--email", default=os.environ.get("ADMIN_EMAIL", "admin@lensastrip.local"))
    parser.add_argument("--password", help="Password baru. Bila kosong, diminta lewat prompt.")
    args = parser.parse_args()

    settings = get_settings()
    db.init_db()
    print(f"Data dir : {settings.data_dir}")

    row = db.query_one("SELECT id, email FROM admin_users WHERE email = ?", (args.email.strip().lower(),))
    if row is None:
        print(f"Admin dengan email {args.email} tidak ditemukan.")
        print("Akun dibuat otomatis saat aplikasi pertama kali dijalankan (ADMIN_EMAIL/ADMIN_PASSWORD).")
        return 1

    password = args.password
    if not password:
        password = getpass.getpass("Password baru: ")
        repeat = getpass.getpass("Ulangi password baru: ")
        if password != repeat:
            print("Password tidak sama.")
            return 1

    problem = security.password_problem(password)
    if problem:
        print(f"Password ditolak: {problem}")
        return 1

    db.execute(
        "UPDATE admin_users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?",
        (security.hash_password(password), row["id"]),
    )
    db.execute("DELETE FROM admin_sessions WHERE user_id = ?", (row["id"],))
    db.execute(
        "INSERT INTO admin_activity_logs(user_id, action, detail, ip_hash, created_at) VALUES (?,?,?,?,?)",
        (row["id"], "reset_password_cli", "password direset lewat CLI", None, clock.iso()),
    )
    print(f"Password untuk {row['email']} berhasil direset. Semua sesi lama dicabut.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
