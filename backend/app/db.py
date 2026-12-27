"""Lapisan akses database (SQLite sekarang, PostgreSQL nanti).

Semua query memakai placeholder "?" agar logika bisnis tidak perlu tahu dialek
database. Bila suatu saat pindah ke PostgreSQL, cukup ganti implementasi
`_connect()` + daftarkan penerjemah placeholder di `_adapt_sql()`.
"""
from __future__ import annotations

import re
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterable, Iterator, Sequence

from .config import get_settings

_lock = threading.Lock()
_initialised = False


def _connect(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(path, timeout=10.0, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA busy_timeout=8000")
    return conn


_placeholder_re = re.compile(r"\?")


def _adapt_sql(sql: str, dialect: str = "sqlite") -> str:
    """Terjemahkan placeholder posisional "?" ke dialek lain bila perlu."""
    if dialect == "sqlite":
        return sql
    if dialect == "postgres":
        counter = iter(range(1, 10_000))

        def repl(_m: re.Match[str]) -> str:
            return f"${next(counter)}"

        return _placeholder_re.sub(repl, sql)
    raise ValueError(f"dialek tidak dikenal: {dialect}")


@contextmanager
def connection() -> Iterator[sqlite3.Connection]:
    settings = get_settings()
    conn = _connect(settings.db_path)
    try:
        yield conn
    finally:
        conn.close()


def query_all(sql: str, params: Sequence[Any] = ()) -> list[sqlite3.Row]:
    with connection() as conn:
        cur = conn.execute(_adapt_sql(sql), tuple(params))
        return cur.fetchall()


def query_one(sql: str, params: Sequence[Any] = ()) -> sqlite3.Row | None:
    with connection() as conn:
        cur = conn.execute(_adapt_sql(sql), tuple(params))
        return cur.fetchone()


def execute(sql: str, params: Sequence[Any] = ()) -> int:
    """Jalankan INSERT/UPDATE/DELETE, kembalikan lastrowid."""
    with connection() as conn:
        cur = conn.execute(_adapt_sql(sql), tuple(params))
        return int(cur.lastrowid or 0)


def execute_many(sql: str, rows: Iterable[Sequence[Any]]) -> None:
    with connection() as conn:
        conn.executemany(_adapt_sql(sql), [tuple(r) for r in rows])


def scalar(sql: str, params: Sequence[Any] = ()) -> Any:
    row = query_one(sql, params)
    if row is None:
        return None
    return row[0]


def init_db(force: bool = False) -> None:
    """Jalankan migrasi SQL berurutan. Aman dipanggil berkali-kali."""
    global _initialised
    with _lock:
        if _initialised and not force:
            return
        settings = get_settings()
        settings.ensure_dirs()
        migrations_dir = Path(__file__).resolve().parent / "migrations"
        with connection() as conn:
            conn.execute(
                "CREATE TABLE IF NOT EXISTS schema_migrations ("
                " name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)"
            )
            applied = {r["name"] for r in conn.execute("SELECT name FROM schema_migrations")}
            for path in sorted(migrations_dir.glob("*.sql")):
                if path.name in applied:
                    continue
                conn.executescript(path.read_text(encoding="utf-8"))
                conn.execute(
                    "INSERT OR IGNORE INTO schema_migrations(name, applied_at) VALUES (?, ?)",
                    (path.name, __import__("datetime").datetime.utcnow().isoformat()),
                )
        _initialised = True
