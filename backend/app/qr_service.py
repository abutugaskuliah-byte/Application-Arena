"""QR Download 24 jam: token acak, file sementara, cleanup otomatis.

Aturan yang dikunci di kode (tidak bisa diubah dari dashboard):
- masa aktif tepat 24 jam sejak dibuat;
- token unduh & token cabut acak dan hanya hash-nya disimpan;
- file tidak bisa diakses tanpa token;
- admin tidak bisa melihat isi file pengguna.
"""
from __future__ import annotations

from datetime import timedelta

import secrets
from dataclasses import dataclass
from pathlib import Path

from . import appsettings, clock, db, security
from .config import get_settings
from .errors import ApiError, gone, not_found, too_many
from .images import DetectedFile, UploadError, validate_qr_file

TTL_HOURS = 24  # dikunci, sengaja bukan dari environment/dashboard


@dataclass
class QrRecord:
    id: int
    token: str
    revoke_token: str
    file_name: str
    mime: str
    size_bytes: int
    created_at: str
    expires_at: str
    revoked_at: str | None

    @property
    def remaining_seconds(self) -> int:
        delta = clock.parse(self.expires_at) - clock.now()
        return max(0, int(delta.total_seconds()))


def _qr_dir() -> Path:
    path = get_settings().qr_dir
    path.mkdir(parents=True, exist_ok=True)
    return path


def total_storage_bytes() -> int:
    return int(db.scalar("SELECT COALESCE(SUM(size_bytes), 0) FROM qr_downloads WHERE revoked_at IS NULL") or 0)


def active_count() -> int:
    return int(
        db.scalar(
            "SELECT COUNT(*) FROM qr_downloads WHERE revoked_at IS NULL AND expires_at > ?",
            (clock.iso(),),
        )
        or 0
    )


def create(
    data: bytes, *, file_name: str, ip: str | None, max_bytes: int | None = None
) -> tuple[QrRecord, str]:
    settings = get_settings()
    limit = max_bytes or settings.max_qr_file_bytes
    ip_hash = security.ip_hash(ip)

    allowed, retry = security.rate_limit(
        f"qr-create:{ip_hash}", settings.qr_rate_limit_per_hour, 3600
    )
    if not allowed:
        raise too_many(
            f"Batas {settings.qr_rate_limit_per_hour} QR per jam tercapai. Coba lagi nanti.", retry
        )

    # Bersihkan dulu QR yang sudah kedaluwarsa supaya kuota akurat.
    cleanup_expired()
    if total_storage_bytes() + len(data) > settings.max_qr_storage_bytes:
        raise ApiError(
            507,
            "Penyimpanan QR sementara sedang penuh. Coba lagi nanti atau pakai unduh langsung.",
            "penyimpanan_penuh",
        )

    try:
        detected: DetectedFile = validate_qr_file(data, limit)
    except UploadError as exc:
        raise ApiError(400, str(exc), "berkas_tidak_valid") from exc

    token = secrets.token_urlsafe(32)
    revoke_token = secrets.token_urlsafe(24)
    stored_name = f"{secrets.token_hex(20)}.{detected.extension}"
    (_qr_dir() / stored_name).write_bytes(data)

    created = clock.now()
    expires = clock.hours_from_now(TTL_HOURS)
    row_id = db.execute(
        "INSERT INTO qr_downloads(token_hash, revoke_hash, file_path, file_name, mime, size_bytes,"
        " ip_hash, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (
            security.hash_token(token),
            security.hash_token(revoke_token),
            stored_name,
            safe_file_name(file_name, detected.extension),
            detected.mime,
            len(data),
            ip_hash,
            clock.iso(created),
            clock.iso(expires),
        ),
    )
    db.execute("INSERT INTO download_stats(kind, created_at) VALUES (?,?)", ("qr_create", clock.iso()))
    record = QrRecord(
        id=row_id,
        token=token,
        revoke_token=revoke_token,
        file_name=safe_file_name(file_name, detected.extension),
        mime=detected.mime,
        size_bytes=len(data),
        created_at=clock.iso(created),
        expires_at=clock.iso(expires),
        revoked_at=None,
    )
    return record, revoke_token


def safe_file_name(name: str, extension: str) -> str:
    base = (name or "lensastrip").strip()
    keep = [ch for ch in base if ch.isalnum() or ch in "._- "]
    cleaned = "".join(keep).strip().replace(" ", "-")[:80]
    if not cleaned:
        cleaned = "lensastrip"
    if "." in cleaned:
        cleaned = cleaned.rsplit(".", 1)[0]
    return f"{cleaned or 'lensastrip'}.{extension}"


def _row_to_record(row) -> QrRecord:
    return QrRecord(
        id=row["id"],
        token="",
        revoke_token="",
        file_name=row["file_name"],
        mime=row["mime"],
        size_bytes=row["size_bytes"],
        created_at=row["created_at"],
        expires_at=row["expires_at"],
        revoked_at=row["revoked_at"],
    )


def find(token: str) -> QrRecord:
    row = db.query_one("SELECT * FROM qr_downloads WHERE token_hash = ?", (security.hash_token(token),))
    if row is None:
        raise not_found("Tautan QR tidak ditemukan. Mungkin sudah dihapus atau salah ketik.")
    record = _row_to_record(row)
    if record.revoked_at:
        raise gone("Tautan ini sudah dicabut oleh pembuatnya.")
    if clock.parse(record.expires_at) <= clock.now():
        delete_record(record.id)
        raise gone("Tautan sudah kedaluwarsa. QR Download hanya aktif 24 jam.")
    record.token = token
    return record


def record_path(record: QrRecord) -> Path:
    row = db.query_one("SELECT file_path FROM qr_downloads WHERE id = ?", (record.id,))
    if row is None:
        raise not_found("Berkas sudah tidak tersedia.")
    path = _qr_dir() / row["file_path"]
    if not path.is_file():
        raise gone("Berkas sudah tidak tersedia di server.")
    return path


def revoke(token: str, revoke_token: str) -> None:
    row = db.query_one("SELECT * FROM qr_downloads WHERE revoke_hash = ?", (security.hash_token(revoke_token),))
    if row is None or row["token_hash"] != security.hash_token(token):
        raise not_found("Token cabut tidak cocok dengan tautan ini.")
    if row["revoked_at"]:
        return
    db.execute("UPDATE qr_downloads SET revoked_at = ? WHERE id = ?", (clock.iso(), row["id"]))
    (_qr_dir() / row["file_path"]).unlink(missing_ok=True)
    db.execute("INSERT INTO download_stats(kind, created_at) VALUES (?,?)", ("qr_revoke", clock.iso()))


def delete_record(record_id: int) -> None:
    row = db.query_one("SELECT file_path FROM qr_downloads WHERE id = ?", (record_id,))
    if row:
        (_qr_dir() / row["file_path"]).unlink(missing_ok=True)
    db.execute("DELETE FROM qr_downloads WHERE id = ?", (record_id,))


def cleanup_expired() -> tuple[int, int]:
    """Hapus QR kedaluwarsa/dicabut. Kembalikan (jumlah, byte terbebas)."""
    rows = db.query_all(
        "SELECT id, file_path, size_bytes FROM qr_downloads WHERE expires_at <= ? OR revoked_at IS NOT NULL",
        (clock.iso(),),
    )
    removed = 0
    freed = 0
    for row in rows:
        path = _qr_dir() / row["file_path"]
        freed += int(row["size_bytes"] or 0)
        path.unlink(missing_ok=True)
        db.execute("DELETE FROM qr_downloads WHERE id = ?", (row["id"],))
        removed += 1
    return removed, freed


def cleanup_orphans() -> int:
    """Hapus file di folder QR yang tidak dirujuk database (mis. sisa crash)."""
    referenced = {row["file_path"] for row in db.query_all("SELECT file_path FROM qr_downloads")}
    removed = 0
    for path in _qr_dir().glob("*"):
        if path.is_file() and path.name not in referenced:
            path.unlink(missing_ok=True)
            removed += 1
    return removed


def run_cleanup() -> dict[str, int | str]:
    expired, freed_bytes = cleanup_expired()
    orphans = cleanup_orphans()
    stamp = clock.iso()
    db.execute(
        "INSERT INTO app_settings(key, value, updated_at) VALUES (?,?,?)"
        " ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        ("last_qr_cleanup_at", stamp, stamp),
    )
    db.execute(
        "INSERT INTO app_settings(key, value, updated_at) VALUES (?,?,?)"
        " ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        ("last_qr_cleanup_removed", str(expired + orphans), stamp),
    )
    return {"expired": expired, "orphans": orphans, "freed_bytes": freed_bytes, "at": stamp}


def stats() -> dict[str, int]:
    created = int(db.scalar("SELECT COUNT(*) FROM download_stats WHERE kind = 'qr_create'") or 0)
    downloaded = int(db.scalar("SELECT COUNT(*) FROM download_stats WHERE kind = 'qr_download'") or 0)
    revoked = int(db.scalar("SELECT COUNT(*) FROM download_stats WHERE kind = 'qr_revoke'") or 0)
    now = clock.iso()
    return {
        "active": active_count(),
        "expired": int(
            db.scalar(
                "SELECT COUNT(*) FROM qr_downloads WHERE revoked_at IS NULL AND expires_at <= ?", (now,)
            )
            or 0
        ),
        "total_files": int(db.scalar("SELECT COUNT(*) FROM qr_downloads") or 0),
        "created_24h": int(
            db.scalar(
                "SELECT COUNT(*) FROM download_stats WHERE kind = 'qr_create' AND created_at > ?",
                (clock.iso(clock.now() - timedelta(hours=24)),),
            )
            or 0
        ),
        "storage_bytes": total_storage_bytes(),
        "total_created": created,
        "total_downloads": downloaded,
        "total_revoked": revoked,
    }


def mark_download() -> None:
    db.execute("INSERT INTO download_stats(kind, created_at) VALUES (?,?)", ("qr_download", clock.iso()))
