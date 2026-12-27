"""Keamanan: password Argon2id, sesi admin, CSRF, rate limit, token acak."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Deque

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Request

from . import clock, db
from .config import get_settings

_hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2, hash_len=32, salt_len=16)

MIN_PASSWORD_LENGTH = 12
MAX_LOGIN_ATTEMPTS = 5
LOCK_MINUTES = 15


# --------------------------------------------------------------------------
# Password
# --------------------------------------------------------------------------
def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False
    except Exception:
        return False


def password_problem(password: str) -> str | None:
    if len(password) < MIN_PASSWORD_LENGTH:
        return f"Password minimal {MIN_PASSWORD_LENGTH} karakter."
    if password.isalpha() or password.isdigit():
        return "Password harus memuat huruf dan angka."
    return None


# --------------------------------------------------------------------------
# Token
# --------------------------------------------------------------------------
def new_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def hash_token(token: str) -> str:
    """Token disimpan sebagai hash supaya bocornya database tidak membocorkan tautan."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def ip_hash(ip: str | None) -> str:
    if not ip:
        return "unknown"
    settings = get_settings()
    return hashlib.sha256((settings.secret_key + "|" + ip).encode("utf-8")).hexdigest()[:32]


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    real = request.headers.get("x-real-ip")
    if real:
        return real.strip()
    return request.client.host if request.client else "unknown"


# --------------------------------------------------------------------------
# Sesi admin
# --------------------------------------------------------------------------
@dataclass
class AdminSession:
    session_id: str
    user_id: int
    email: str
    role: str
    csrf_token: str
    expires_at: str


def create_session(user_id: int, request: Request) -> tuple[str, str]:
    settings = get_settings()
    raw_token = new_token(32)
    csrf = new_token(24)
    expires = clock.now() + timedelta(hours=settings.session_ttl_hours)
    db.execute(
        "INSERT INTO admin_sessions(id, user_id, csrf_token, created_at, expires_at, ip_hash, user_agent)"
        " VALUES (?,?,?,?,?,?,?)",
        (
            hash_token(raw_token),
            user_id,
            csrf,
            clock.iso(),
            clock.iso(expires),
            ip_hash(client_ip(request)),
            (request.headers.get("user-agent") or "")[:255],
        ),
    )
    return raw_token, csrf


def lookup_session(request: Request) -> AdminSession | None:
    settings = get_settings()
    raw = request.cookies.get(settings.session_cookie)
    if not raw:
        return None
    row = db.query_one(
        "SELECT s.id, s.user_id, s.csrf_token, s.expires_at, u.email, u.role"
        " FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id WHERE s.id = ?",
        (hash_token(raw),),
    )
    if row is None:
        return None
    if clock.parse(row["expires_at"]) <= clock.now():
        db.execute("DELETE FROM admin_sessions WHERE id = ?", (row["id"],))
        return None
    return AdminSession(
        session_id=row["id"],
        user_id=row["user_id"],
        email=row["email"],
        role=row["role"],
        csrf_token=row["csrf_token"],
        expires_at=row["expires_at"],
    )


def destroy_session(request: Request) -> None:
    settings = get_settings()
    raw = request.cookies.get(settings.session_cookie)
    if raw:
        db.execute("DELETE FROM admin_sessions WHERE id = ?", (hash_token(raw),))


def purge_expired_sessions() -> int:
    with db.connection() as conn:
        cur = conn.execute("DELETE FROM admin_sessions WHERE expires_at <= ?", (clock.iso(),))
        return cur.rowcount or 0


# --------------------------------------------------------------------------
# Rate limit in-memory (satu proses, cukup untuk VPS kecil)
# --------------------------------------------------------------------------
_buckets: dict[str, Deque[float]] = defaultdict(deque)


def rate_limit(key: str, limit: int, window_seconds: int) -> tuple[bool, int]:
    """Kembalikan (boleh_lanjut, sisa_detik_untuk_coba_lagi)."""
    now = time.monotonic()
    bucket = _buckets[key]
    while bucket and now - bucket[0] > window_seconds:
        bucket.popleft()
    if len(bucket) >= limit:
        retry_after = int(window_seconds - (now - bucket[0])) + 1
        return False, max(retry_after, 1)
    bucket.append(now)
    return True, 0


def reset_rate_limits() -> None:
    _buckets.clear()


# --------------------------------------------------------------------------
# CSRF
# --------------------------------------------------------------------------
def csrf_valid(session: AdminSession, request_header: str | None) -> bool:
    if not request_header:
        return False
    return hmac.compare_digest(session.csrf_token, request_header)


# --------------------------------------------------------------------------
# Admin bootstrap & lockout
# --------------------------------------------------------------------------
def ensure_first_admin() -> None:
    settings = get_settings()
    count = db.scalar("SELECT COUNT(*) FROM admin_users") or 0
    if count:
        return
    email = settings.admin_email.strip().lower()
    password = settings.admin_password
    if password_problem(password):
        # Jangan gagal keras pada mode pengembangan, tapi beri password acak
        # yang dicetak ke log supaya tidak ada akun dengan password lemah diam-diam.
        password = secrets.token_urlsafe(18)
        print(f"[LensaStrip] ADMIN_PASSWORD terlalu lemah; password admin sementara: {password}")
    db.execute(
        "INSERT INTO admin_users(email, password_hash, role, created_at) VALUES (?,?,?,?)",
        (email, hash_password(password), "owner", clock.iso()),
    )


def lock_state(user_row) -> datetime | None:
    locked = user_row["locked_until"]
    if not locked:
        return None
    dt = clock.parse(locked)
    return dt if dt > clock.now() else None


def register_failed_login(user_id: int) -> None:
    db.execute(
        "UPDATE admin_users SET failed_attempts = failed_attempts + 1 WHERE id = ?", (user_id,)
    )
    attempts = db.scalar("SELECT failed_attempts FROM admin_users WHERE id = ?", (user_id,)) or 0
    if attempts >= MAX_LOGIN_ATTEMPTS:
        until = clock.now() + timedelta(minutes=LOCK_MINUTES)
        db.execute(
            "UPDATE admin_users SET locked_until = ?, failed_attempts = 0 WHERE id = ?",
            (clock.iso(until), user_id),
        )


def clear_failed_login(user_id: int) -> None:
    db.execute(
        "UPDATE admin_users SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?",
        (clock.iso(), user_id),
    )
