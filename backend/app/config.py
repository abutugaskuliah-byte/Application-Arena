"""Konfigurasi aplikasi dari environment variable."""
from __future__ import annotations

import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path


def _env(name: str, default: str | None = None) -> str | None:
    value = os.environ.get(name)
    if value is None or value == "":
        return default
    return value


def _env_int(name: str, default: int) -> int:
    raw = _env(name)
    if raw is None:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def _env_bool(name: str, default: bool) -> bool:
    raw = _env(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass
class Settings:
    app_env: str = "development"
    public_base_url: str = "http://localhost:8000"
    data_dir: Path = Path("./data")
    secret_key: str = ""
    admin_email: str = "admin@lensastrip.local"
    admin_password: str = "lensastrip-admin"
    max_admin_asset_bytes: int = 2 * 1024 * 1024
    max_qr_file_bytes: int = 8 * 1024 * 1024
    max_qr_storage_bytes: int = 1024 * 1024 * 1024
    qr_rate_limit_per_hour: int = 12
    qr_ttl_hours: int = 24  # dikunci oleh kode; tidak bisa diubah dari dashboard
    face_effects_enabled: bool = True
    qr_cleanup_interval_seconds: int = 300
    session_cookie: str = "ls_session"
    session_ttl_hours: int = 24 * 7
    base_dir: Path = field(default_factory=lambda: Path(__file__).resolve().parent)

    # ---- turunan ----
    @property
    def is_production(self) -> bool:
        return self.app_env.lower() in {"production", "prod"}

    @property
    def media_dir(self) -> Path:
        return self.data_dir / "media"

    @property
    def qr_dir(self) -> Path:
        return self.data_dir / "qr"

    @property
    def db_path(self) -> Path:
        return self.data_dir / "lensastrip.db"

    @property
    def frontend_dir(self) -> Path:
        return self.base_dir / "static_frontend"

    def ensure_dirs(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.media_dir.mkdir(parents=True, exist_ok=True)
        self.qr_dir.mkdir(parents=True, exist_ok=True)
        for sub in ("frames", "stickers", "fonts", "face-effects", "thumbs", "branding", "layouts"):
            (self.media_dir / sub).mkdir(parents=True, exist_ok=True)


def load_settings() -> Settings:
    secret = _env("SECRET_KEY", "")
    settings = Settings(
        app_env=_env("APP_ENV", "development") or "development",
        public_base_url=(_env("PUBLIC_BASE_URL", "http://localhost:8000") or "").rstrip("/"),
        data_dir=Path(_env("DATA_DIR", "./data") or "./data").resolve(),
        secret_key=secret or secrets.token_urlsafe(32),
        admin_email=_env("ADMIN_EMAIL", "admin@lensastrip.local") or "admin@lensastrip.local",
        admin_password=_env("ADMIN_PASSWORD", "lensastrip-admin") or "lensastrip-admin",
        max_admin_asset_bytes=_env_int("MAX_ADMIN_ASSET_BYTES", 2 * 1024 * 1024),
        max_qr_file_bytes=_env_int("MAX_QR_FILE_BYTES", 8 * 1024 * 1024),
        max_qr_storage_bytes=_env_int("MAX_QR_STORAGE_BYTES", 1024 * 1024 * 1024),
        qr_rate_limit_per_hour=_env_int("QR_RATE_LIMIT_PER_HOUR", 12),
        face_effects_enabled=_env_bool("FACE_EFFECTS_ENABLED", True),
        qr_cleanup_interval_seconds=_env_int("QR_CLEANUP_INTERVAL_SECONDS", 300),
    )
    settings.ensure_dirs()
    return settings


_settings: Settings | None = None


def get_settings() -> Settings:
    global _settings
    if _settings is None:
        _settings = load_settings()
    return _settings


def reset_settings_for_tests(settings: Settings) -> None:
    """Dipakai test untuk menunjuk DATA_DIR sementara."""
    global _settings
    _settings = settings
    settings.ensure_dirs()
