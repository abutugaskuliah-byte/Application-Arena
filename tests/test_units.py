"""Uji unit dari audit: validasi berkas, sanitasi SVG, masa aktif QR, dan aturan publish."""
from __future__ import annotations

import io
import sqlite3
from dataclasses import replace
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import clock, config, db, images, qr_service, security
from app.routers.admin import set_cookie
from app.images import UploadError


def png_bytes(size: tuple[int, int] = (64, 64)) -> bytes:
    image = Image.new("RGBA", size, (123, 196, 164, 255))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


# ------------------------------------------------------------------ berkas
def test_sniff_rejects_unknown_bytes() -> None:
    with pytest.raises(UploadError):
        images.validate_admin_asset(b"bukan berkas gambar sama sekali", expect="image")


def test_sniff_accepts_real_png() -> None:
    detected = images.validate_admin_asset(png_bytes(), expect="image")
    assert detected.kind == "png"
    assert detected.mime == "image/png"


def test_font_must_be_woff2() -> None:
    with pytest.raises(UploadError):
        images.validate_admin_asset(png_bytes(), expect="font")


def test_rejects_oversized_dimension(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(images, "MAX_DIMENSION", 16, raising=True)
    with pytest.raises(UploadError):
        images.validate_admin_asset(png_bytes((64, 64)), expect="image")


def test_svg_sanitizer_strips_script_and_handlers() -> None:
    payload = (
        b'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" onload="alert(1)">'
        b'<script>alert(2)</script>'
        b'<a href="javascript:alert(3)"><rect width="8" height="8"/></a>'
        b'<foreignObject><body xmlns="http://www.w3.org/1999/xhtml">x</body></foreignObject>'
        b"</svg>"
    )
    cleaned = images.sanitize_svg(payload).decode().lower()
    assert "script" not in cleaned
    assert "onload" not in cleaned
    assert "javascript:" not in cleaned
    assert "foreignobject" not in cleaned
    assert "<svg" in cleaned


def test_svg_sanitizer_rejects_broken_xml() -> None:
    with pytest.raises(UploadError):
        images.sanitize_svg(b"<svg><rect></svg>")


# --------------------------------------------------------------------- QR
@pytest.fixture()
def frozen_clock():
    base = datetime(2026, 1, 2, 3, 4, tzinfo=timezone.utc)
    clock.freeze(base)
    try:
        yield base
    finally:
        clock.unfreeze()


def test_qr_expires_after_24_hours(frozen_clock, client: TestClient) -> None:
    created = client.post(
        "/api/qr",
        files={"file": ("hasil.png", png_bytes(), "image/png")},
        data={"file_name": "hasil.png"},
    )
    assert created.status_code == 200, created.text
    payload = created.json()
    assert payload["remaining_seconds"] == pytest.approx(24 * 3600, rel=0.01)
    token = payload["token"]

    assert client.get(f"/api/qr/{token}").status_code == 200
    clock.advance(hours=23, minutes=59)
    assert client.get(f"/api/qr/{token}").status_code == 200

    clock.advance(minutes=2)
    assert client.get(f"/api/qr/{token}").status_code in {404, 410}
    assert client.get(f"/api/qr/{token}/file").status_code in {404, 410}


def test_qr_cleanup_removes_expired_files(frozen_clock, client: TestClient) -> None:
    created = client.post(
        "/api/qr",
        files={"file": ("hapus.png", png_bytes(), "image/png")},
        data={"file_name": "hapus.png"},
    ).json()
    stored = qr_service.find(created["token"])
    path = qr_service.record_path(stored)
    assert path.exists()

    clock.advance(hours=25)
    removed, freed = qr_service.cleanup_expired()
    assert removed >= 1
    assert freed > 0
    assert not path.exists()


def test_qr_page_is_noindex(frozen_clock, client: TestClient) -> None:
    token = client.post(
        "/api/qr",
        files={"file": ("halaman.png", png_bytes(), "image/png")},
        data={"file_name": "halaman.png"},
    ).json()["token"]
    page = client.get(f"/qr/{token}")
    assert page.status_code == 200
    assert page.headers["x-robots-tag"].startswith("noindex")
    assert page.headers["cache-control"].startswith("private")


def test_qr_revoke_needs_correct_token(frozen_clock, client: TestClient) -> None:
    created = client.post(
        "/api/qr",
        files={"file": ("cabut.png", png_bytes(), "image/png")},
        data={"file_name": "cabut.png"},
    ).json()
    token = created["token"]

    wrong = client.post(f"/api/qr/{token}/revoke", json={"revoke_token": "salah"})
    assert wrong.status_code == 404
    assert client.get(f"/api/qr/{token}").status_code == 200

    right = client.post(f"/api/qr/{token}/revoke", json={"revoke_token": created["revoke_token"]})
    assert right.status_code == 200
    assert client.get(f"/api/qr/{token}").status_code in {404, 410}


def test_qr_rejects_non_result_file(frozen_clock, client: TestClient) -> None:
    response = client.post(
        "/api/qr",
        files={"file": ("jahat.exe", b"MZ\x90\x00" + b"\x00" * 64, "application/octet-stream")},
        data={"file_name": "jahat.exe"},
    )
    assert response.status_code == 400


# --------------------------------------------------------------- password
def test_password_hash_uses_argon2id() -> None:
    hashed = security.hash_password("kata-sandi-panjang-123")
    assert hashed.startswith("$argon2id$")
    assert security.verify_password(hashed, "kata-sandi-panjang-123")
    assert not security.verify_password(hashed, "salah")


def test_session_cookie_flags_for_production(monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi import Response

    production = replace(
        config.get_settings(), app_env="production", public_base_url="https://contoh.test"
    )
    monkeypatch.setattr(config, "_settings", production)
    settings = config.get_settings()
    assert settings.is_production is True
    response = Response()
    set_cookie(response, "token-uji")
    header = response.headers["set-cookie"]
    assert "HttpOnly" in header
    assert "Secure" in header
    assert "SameSite=strict" in header or "SameSite=Strict" in header
    assert f"{settings.session_cookie}=" in header


# -------------------------------------------------------------- pembatasan
def test_schema_has_required_tables(client: TestClient) -> None:
    rows = db.query_all("SELECT name FROM sqlite_master WHERE type = 'table'")
    names = {row["name"] for row in rows}
    for table in {
        "admin_users",
        "admin_sessions",
        "asset_categories",
        "frames",
        "stickers",
        "layouts",
        "fonts",
        "face_effects",
        "announcements",
        "contact_messages",
        "qr_downloads",
        "admin_activity_logs",
        "app_settings",
    }:
        assert table in names, table


def test_contact_message_stored_and_hidden_from_public(
    client: TestClient, admin_headers: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(security, "rate_limit", lambda *args, **kwargs: (True, 0))
    sent = client.post(
        "/api/public/contact",
        json={
            "name": "Sari Uji",
            "email": "sari@contoh.test",
            "topic": "pertanyaan",
            "message": "Halo, saya ingin bertanya soal cetak PDF untuk acara keluarga.",
        },
    )
    assert sent.status_code == 200, sent.text

    messages = client.get("/api/admin/messages", headers=admin_headers).json()["items"]
    assert any(item["email"] == "sari@contoh.test" for item in messages)
    assert "sari@contoh.test" not in client.get("/api/public/bootstrap").text

    with sqlite3.connect(config.get_settings().db_path) as conn:
        conn.execute("DELETE FROM contact_messages WHERE email = ?", ("sari@contoh.test",))
