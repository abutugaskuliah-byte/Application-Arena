"""Abstraksi penyimpanan aset.

Versi awal memakai folder lokal terstruktur. Untuk S3-compatible storage nanti
cukup buat kelas lain dengan method yang sama lalu tukar `get_storage()`.
"""
from __future__ import annotations

import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from .config import get_settings


@dataclass
class StoredFile:
    """Hasil penyimpanan: path relatif (untuk URL) + ukuran byte."""

    relative_path: str
    size_bytes: int
    content_type: str


class Storage(Protocol):
    def save_bytes(self, folder: str, filename: str, data: bytes) -> StoredFile: ...
    def path(self, relative_path: str) -> Path: ...
    def delete(self, relative_path: str) -> None: ...
    def exists(self, relative_path: str) -> bool: ...


class LocalStorage:
    """Menyimpan file di DATA_DIR/media/<folder>/<nama-acak>."""

    allowed_folders = {"frames", "stickers", "fonts", "face-effects", "thumbs", "branding", "layouts"}

    def __init__(self) -> None:
        self.root = get_settings().media_dir

    def save_bytes(self, folder: str, filename: str, data: bytes) -> StoredFile:
        if folder not in self.allowed_folders:
            raise ValueError(f"folder tidak diizinkan: {folder}")
        target_dir = self.root / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        relative = f"{folder}/{filename}"
        target = target_dir / filename
        target.write_bytes(data)
        return StoredFile(relative_path=relative, size_bytes=len(data), content_type="")

    def path(self, relative_path: str) -> Path:
        clean = relative_path.strip().lstrip("/")
        if ".." in Path(clean).parts or not clean:
            raise ValueError("path tidak valid")
        candidate = (self.root / clean).resolve()
        if not str(candidate).startswith(str(self.root.resolve())):
            raise ValueError("path di luar folder media")
        return candidate

    def delete(self, relative_path: str) -> None:
        try:
            self.path(relative_path).unlink(missing_ok=True)
        except ValueError:
            return

    def exists(self, relative_path: str) -> bool:
        try:
            return self.path(relative_path).is_file()
        except ValueError:
            return False

    def copy_into(self, src: Path, folder: str, filename: str) -> StoredFile:
        if folder not in self.allowed_folders:
            raise ValueError(f"folder tidak diizinkan: {folder}")
        target_dir = self.root / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, target_dir / filename)
        return StoredFile(f"{folder}/{filename}", (target_dir / filename).stat().st_size, "")


_storage: LocalStorage | None = None


def get_storage() -> LocalStorage:
    global _storage
    if _storage is None:
        _storage = LocalStorage()
    return _storage


def reset_storage_for_tests() -> None:
    global _storage
    _storage = None
