"""Pengaturan aplikasi yang bisa diubah admin (tabel app_settings)."""
from __future__ import annotations

from typing import Any

from . import clock, db

DEFAULTS: dict[str, str] = {
    "app_name": "LensaStrip",
    "tagline": "Foto strip, kolase, dan GIF — langsung di browser kamu.",
    "primary_color": "#E9827A",
    "logo_main": "",
    "logo_alt": "",
    "logo_mode_default": "main",          # main | alt | text | none
    "footer_note": "Dibuat dengan LensaStrip",
    "face_effects_enabled": "1",
    "maintenance_mode": "0",
    "maintenance_message": "LensaStrip sedang dirawat sebentar. Coba lagi beberapa menit lagi, ya.",
    "contact_notice": "",
    "max_admin_asset_bytes": "2097152",
    "max_qr_file_bytes": "8388608",
    "qr_ttl_hours": "24",                 # hanya pajangan; kode mengunci 24 jam
    "last_qr_cleanup_at": "",
    "last_qr_cleanup_removed": "0",
}

# Kunci yang boleh diubah lewat API admin, beserta tipe validasinya.
EDITABLE = {
    "app_name", "tagline", "primary_color", "logo_main", "logo_alt", "logo_mode_default",
    "footer_note", "face_effects_enabled", "maintenance_mode", "maintenance_message",
    "contact_notice", "max_admin_asset_bytes", "max_qr_file_bytes",
}


def all_settings() -> dict[str, str]:
    rows = db.query_all("SELECT key, value FROM app_settings")
    merged = dict(DEFAULTS)
    for row in rows:
        merged[row["key"]] = row["value"]
    return merged


def get(key: str, default: Any = None) -> str:
    value = db.scalar("SELECT value FROM app_settings WHERE key = ?", (key,))
    if value is None:
        return DEFAULTS.get(key, "" if default is None else default)
    return value


def get_bool(key: str, default: bool = False) -> bool:
    raw = get(key, "1" if default else "0")
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def set_value(key: str, value: str) -> None:
    db.execute(
        "INSERT INTO app_settings(key, value, updated_at) VALUES (?,?,?)"
        " ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (key, value, clock.iso()),
    )


def set_many(values: dict[str, str]) -> None:
    for key, value in values.items():
        if key in EDITABLE or key.startswith("last_qr_cleanup"):
            set_value(key, str(value))
