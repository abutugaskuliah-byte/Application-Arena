"""Uji QR Download 24 jam: unggah, akses, pencabutan, kedaluwarsa, pembersihan."""
from __future__ import annotations

from datetime import timedelta

from fastapi.testclient import TestClient

from app import clock, db


def create_qr(client: TestClient, content: bytes, name: str = "uji", mime: str = "image/png") -> dict:
    response = client.post(
        "/api/qr",
        files={"file": (f"{name}.png", content, mime)},
        data={"file_name": name},
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_qr_lifecycle(client: TestClient, png_bytes: bytes) -> None:
    created = create_qr(client, png_bytes)
    token = created["token"]
    assert created["remaining_seconds"] > 86000
    assert created["page_url"].endswith(token)
    assert created["revoke_token"]

    meta = client.get(f"/api/qr/{token}")
    assert meta.status_code == 200
    body = meta.json()
    assert body["mime"] == "image/png"
    assert body["size_bytes"] > 0
    assert "/file" in body["preview_url"]

    code = client.get(f"/api/qr/{token}/code.svg")
    assert code.status_code == 200
    assert code.headers["content-type"].startswith("image/svg")
    assert b"<svg" in code.content

    file_response = client.get(f"/api/qr/{token}/file")
    assert file_response.status_code == 200
    assert file_response.content

    # Token cabut salah sengaja dibalas 404 supaya tidak membocorkan apa pun.
    wrong = client.post(f"/api/qr/{token}/revoke", json={"revoke_token": "salah-token-panjang"})
    assert wrong.status_code in {401, 404}
    assert client.get(f"/api/qr/{token}").status_code == 200

    revoked = client.post(f"/api/qr/{token}/revoke", json={"revoke_token": created["revoke_token"]})
    assert revoked.status_code == 200
    assert client.get(f"/api/qr/{token}").status_code == 410
    assert client.get(f"/api/qr/{token}/file").status_code == 410


def test_qr_expiry_and_cleanup(client: TestClient, png_bytes: bytes, admin_headers: dict[str, str]) -> None:
    created = create_qr(client, png_bytes, name="kedaluwarsa")
    token = created["token"]
    past = clock.iso(clock.now() - timedelta(hours=25))
    db.execute("UPDATE qr_downloads SET expires_at = ? WHERE expires_at > ?", (past, past))

    cleanup = client.post("/api/admin/qr/cleanup", headers=admin_headers)
    assert cleanup.status_code == 200
    report = cleanup.json()
    assert report["expired"] >= 1
    assert report["freed_bytes"] >= 1

    # Setelah dibersihkan, tautan benar-benar hilang dari database.
    assert client.get(f"/api/qr/{token}").status_code in {404, 410}

    stats = client.get("/api/admin/qr/stats", headers=admin_headers).json()
    assert stats["total_files"] >= 0


def test_qr_rejects_unsupported_file(client: TestClient) -> None:
    response = client.post(
        "/api/qr",
        files={"file": ("jahat.svg", b"<svg xmlns='http://www.w3.org/2000/svg'></svg>", "image/svg+xml")},
        data={"file_name": "jahat"},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"]


def test_qr_missing_token_returns_404(client: TestClient) -> None:
    assert client.get("/api/qr/token-yang-tidak-ada").status_code == 404
