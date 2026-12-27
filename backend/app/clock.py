"""Sumber waktu tunggal agar test bisa memakai waktu palsu."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

_fixed: datetime | None = None


def now() -> datetime:
    if _fixed is not None:
        return _fixed
    return datetime.now(timezone.utc)


def iso(dt: datetime | None = None) -> str:
    value = dt or now()
    return value.astimezone(timezone.utc).isoformat(timespec="microseconds")


def parse(value: str) -> datetime:
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def hours_from_now(hours: int) -> datetime:
    return now() + timedelta(hours=hours)


def freeze(dt: datetime) -> None:
    global _fixed
    _fixed = dt


def unfreeze() -> None:
    global _fixed
    _fixed = None


def advance(**kwargs) -> None:
    global _fixed
    base = _fixed or now()
    _fixed = base + timedelta(**kwargs)
