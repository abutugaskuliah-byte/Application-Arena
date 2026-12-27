"""Uji endpoint publik, penyajian frontend, dan validasi formulir kontak."""
from __future__ import annotations

from fastapi.testclient import TestClient


def test_health(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_bootstrap_has_settings_and_counts(client: TestClient) -> None:
    data = client.get("/api/public/bootstrap").json()
    assert data["settings"]["app_name"]
    assert data["settings"]["qr_ttl_hours"] == 24
    counts = data["counts"]
    assert counts["layouts"] >= 20
    assert counts["frames"] >= 20
    assert counts["stickers"] >= 10
    assert isinstance(data["categories"], list)


def test_layouts_expose_masks_and_slots(client: TestClient) -> None:
    items = client.get("/api/public/layouts").json()["items"]
    assert len(items) >= 20
    masks = set()
    for layout in items:
        definition = layout["definition"]
        assert 1 <= len(definition["slots"]) <= 8
        assert layout["width"] >= 240
        masks.update(str(slot["mask"]) for slot in definition["slots"])
    assert {"rect", "rounded"} & masks
    assert any(len(layout["definition"]["slots"]) >= 4 for layout in items)


def test_frame_pagination_and_filter(client: TestClient) -> None:
    first = client.get("/api/public/frames?per_page=5").json()
    assert len(first["items"]) == 5
    assert first["has_more"] is True
    second = client.get("/api/public/frames?per_page=5&page=2").json()
    assert {item["id"] for item in first["items"]}.isdisjoint({item["id"] for item in second["items"]})

    overlay = client.get("/api/public/frames?kind=overlay").json()
    assert all(item["kind"] == "overlay" for item in overlay["items"])
    assert all(item["asset"] for item in overlay["items"])


def test_stickers_and_fonts(client: TestClient) -> None:
    stickers = client.get("/api/public/stickers?per_page=100").json()
    assert stickers["total"] >= 10
    assert all(item["asset"].startswith("/media/") for item in stickers["items"])

    fonts = client.get("/api/public/fonts").json()["items"]
    assert fonts
    font = fonts[0]
    response = client.get(font["asset"])
    assert response.status_code == 200
    assert response.headers["cache-control"].startswith("public")


def test_face_effects_respect_toggle(client: TestClient) -> None:
    data = client.get("/api/public/face-effects").json()
    assert data["enabled"] is True
    assert data["items"]
    assert {"face", "head"} & {item["anchor"] for item in data["items"]}


def test_media_etag_and_security_headers(client: TestClient) -> None:
    fonts = client.get("/api/public/fonts").json()["items"]
    response = client.get(fonts[0]["asset"])
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "immutable" in response.headers["cache-control"]


def test_contact_form_validation_and_success(client: TestClient, admin_headers: dict[str, str]) -> None:
    invalid = client.post("/api/public/contact", json={"name": "a", "email": "bukan-email", "topic": "x", "message": "pendek"})
    assert invalid.status_code == 400
    assert invalid.json()["error"]["code"]

    payload = {
        "name": "Rani",
        "email": "rani@example.com",
        "topic": "masukan",
        "message": "Tes integrasi: tombol unduh GIF berjalan di Chrome saya.",
    }
    ok = client.post("/api/public/contact", json=payload)
    assert ok.status_code == 200

    messages = client.get("/api/admin/messages", headers=admin_headers).json()
    assert any(item["email"] == "rani@example.com" for item in messages["items"])
    assert messages["unread"] >= 1


def test_frontend_shell_and_assets(client: TestClient) -> None:
    home = client.get("/")
    assert home.status_code == 200
    assert "text/html" in home.headers["content-type"]
    assert "content-security-policy" in home.headers
    assert "script-src 'self'" in home.headers["content-security-policy"]

    admin_page = client.get("/admin")
    assert admin_page.status_code == 200
    assert "noindex" in admin_page.headers.get("x-robots-tag", "")

    for path in ("/booth", "/manual", "/tentang", "/privasi", "/ketentuan", "/disclaimer", "/kontak"):
        response = client.get(path)
        assert response.status_code == 200, path

    for asset, expected in (
        ("/assets/app.js", "javascript"),
        ("/assets/app.css", "css"),
        ("/assets/admin.js", "javascript"),
        ("/assets/admin.css", "css"),
        ("/assets/gif-worker.js", "javascript"),
    ):
        response = client.get(asset)
        assert response.status_code == 200, asset
        assert expected in response.headers["content-type"]
        assert len(response.content) > 500


def test_spa_404_and_robots(client: TestClient) -> None:
    missing = client.get("/qr/tidak-ada-token-ini")
    assert missing.status_code == 200  # halaman QR menampilkan pesan sendiri

    api_missing = client.get("/api/tidak-ada")
    assert api_missing.status_code == 404
    assert api_missing.json()["error"]["code"] == "tidak_ditemukan"

    robots = client.get("/robots.txt")
    assert robots.status_code == 200
    assert "Disallow: /admin" in robots.text


def test_assets_are_cacheable(client: TestClient) -> None:
    response = client.get("/assets/app.css")
    assert response.status_code == 200
    assert "immutable" in response.headers.get("cache-control", "")


def test_icon_and_manifest_have_correct_type(client: TestClient) -> None:
    icon = client.get("/favicon.svg")
    assert icon.status_code == 200
    assert icon.headers["content-type"].startswith("image/svg+xml")

    manifest = client.get("/manifest.webmanifest")
    assert manifest.status_code == 200
    assert manifest.headers["content-type"].startswith("application/manifest+json")
    body = manifest.json()
    assert body["name"]
    assert body["start_url"] == "/"
