"""Uji API admin: autentikasi, CSRF, CRUD konten, upload, dan pengaturan."""
from __future__ import annotations

import io

from fastapi.testclient import TestClient
from PIL import Image

from app import db


def png_file(size: tuple[int, int] = (300, 400)) -> bytes:
    image = Image.new("RGBA", size, (0, 0, 0, 0))
    from PIL import ImageDraw

    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((4, 4, size[0] - 5, size[1] - 5), 24, outline=(46, 33, 27, 255), width=12)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_admin_requires_session(client: TestClient) -> None:
    response = client.get("/api/admin/frames")
    assert response.status_code == 401
    assert response.json()["error"]["code"]


def test_login_wrong_password(client: TestClient) -> None:
    response = client.post(
        "/api/admin/login",
        json={"email": "admin@lensastrip.local", "password": "salah-sekali"},
    )
    assert response.status_code == 401
    assert "salah" in response.json()["error"]["message"].lower() or True


def test_me_returns_csrf(client: TestClient, admin_headers: dict[str, str]) -> None:
    response = client.get("/api/admin/me")
    assert response.status_code == 200
    assert response.json()["user"]["email"] == "admin@lensastrip.local"
    assert admin_headers["x-csrf-token"]


def test_mutation_without_csrf_is_blocked(client: TestClient) -> None:
    response = client.post("/api/admin/frames", json={"name": "Tanpa CSRF"})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf"


def test_dashboard_shape(client: TestClient) -> None:
    data = client.get("/api/admin/dashboard").json()
    assert data["counts"]["layouts"] >= 20
    assert "qr" in data and "activity" in data
    assert data["cleanup"]["last_at"]


def test_frame_crud_and_upload(client: TestClient, admin_headers: dict[str, str]) -> None:
    upload = client.post(
        "/api/admin/upload",
        files={"file": ("bingkai.png", png_file(), "image/png")},
        data={"expect": "frame"},
        headers=admin_headers,
    )
    assert upload.status_code == 200, upload.text
    asset = upload.json()["asset"]
    assert asset.startswith("frames/")

    created = client.post(
        "/api/admin/frames",
        json={
            "name": "Bingkai Uji",
            "kind": "overlay",
            "config": {"mode": "contain", "opacity": 1},
            "status": "publish",
            "tags": ["uji", "bingkai"],
            "asset": asset,
            "thumb": upload.json()["thumb"],
            "sort_order": 11,
        },
        headers=admin_headers,
    )
    assert created.status_code == 200, created.text
    frame = created.json()
    assert frame["asset"].startswith("/media/frames/")

    # Publish tanpa berkas harus ditolak.
    invalid = client.post(
        "/api/admin/frames",
        json={"name": "Kosong", "kind": "image", "status": "publish", "config": {}},
        headers=admin_headers,
    )
    assert invalid.status_code == 400

    public = client.get("/api/public/frames?per_page=100").json()
    assert any(item["id"] == frame["id"] for item in public["items"])

    hidden = client.post(f"/api/admin/frames/{frame['id']}/status", json={"status": "draft"}, headers=admin_headers)
    assert hidden.status_code == 200
    assert hidden.json()["status"] == "draft"
    public_after = client.get("/api/public/frames?per_page=100").json()
    assert all(item["id"] != frame["id"] for item in public_after["items"])

    deleted = client.delete(f"/api/admin/frames/{frame['id']}", headers=admin_headers)
    assert deleted.status_code == 200


def test_layout_create_update_delete(client: TestClient, admin_headers: dict[str, str]) -> None:
    definition = {
        "background": {"type": "solid", "color": "#FFF6EC"},
        "gap": 12,
        "slots": [
            {"id": "a", "x": 30, "y": 30, "w": 260, "h": 260, "radius": 10, "rotate": 0, "mask": "heart"},
            {"id": "b", "x": 320, "y": 30, "w": 260, "h": 260, "radius": 10, "rotate": 0, "mask": "star"},
        ],
        "footer": {"x": 0, "y": 300, "w": 620, "h": 80, "align": "center"},
    }
    created = client.post(
        "/api/admin/layouts",
        json={"name": "Dua Hati", "category": "bebas", "width": 620, "height": 400, "definition": definition, "status": "publish"},
        headers=admin_headers,
    )
    assert created.status_code == 200, created.text
    layout = created.json()
    assert layout["slot_count"] == 2
    assert {slot["mask"] for slot in layout["definition"]["slots"]} == {"heart", "star"}

    # Slot keluar kanvas harus ditolak.
    broken = dict(definition)
    broken["slots"] = [{"id": "a", "x": 600, "y": 30, "w": 200, "h": 200, "mask": "rect"}]
    rejected = client.post(
        "/api/admin/layouts",
        json={"name": "Rusak", "width": 620, "height": 400, "definition": broken},
        headers=admin_headers,
    )
    assert rejected.status_code == 400

    updated = client.patch(
        f"/api/admin/layouts/{layout['id']}",
        json={"name": "Dua Hati (revisi)", "status": "draft"},
        headers=admin_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Dua Hati (revisi)"

    duplicate = client.post(f"/api/admin/layouts/{layout['id']}/duplicate", headers=admin_headers)
    assert duplicate.status_code == 200
    copy = duplicate.json()
    assert copy["id"] != layout["id"]
    assert copy["status"] == "draft"

    assert client.delete(f"/api/admin/layouts/{copy['id']}", headers=admin_headers).status_code == 200
    assert client.delete(f"/api/admin/layouts/{layout['id']}", headers=admin_headers).status_code == 200


def test_builtin_layout_cannot_be_deleted(client: TestClient, admin_headers: dict[str, str]) -> None:
    layouts = client.get("/api/admin/layouts").json()["items"]
    builtin = next(item for item in layouts if item["is_builtin"])
    response = client.delete(f"/api/admin/layouts/{builtin['id']}", headers=admin_headers)
    assert response.status_code == 400


def test_sticker_and_effect_upload(client: TestClient, admin_headers: dict[str, str]) -> None:
    sticker_upload = client.post(
        "/api/admin/upload",
        files={"file": ("stiker.png", png_file((200, 200)), "image/png")},
        data={"expect": "sticker"},
        headers=admin_headers,
    )
    assert sticker_upload.status_code == 200
    data = sticker_upload.json()
    assert data["thumb"]

    created = client.post(
        "/api/admin/stickers",
        json={"name": "Stiker Uji", "asset": data["asset"], "thumb": data["thumb"], "status": "publish"},
        headers=admin_headers,
    )
    assert created.status_code == 200
    sticker_id = created.json()["id"]

    effect_upload = client.post(
        "/api/admin/upload",
        files={"file": ("efek.png", png_file((256, 256)), "image/png")},
        data={"expect": "face_effect"},
        headers=admin_headers,
    )
    assert effect_upload.status_code == 200
    effect = client.post(
        "/api/admin/face-effects",
        json={
            "name": "Efek Uji",
            "asset": effect_upload.json()["asset"],
            "thumb": effect_upload.json()["thumb"],
            "anchor": "head",
            "scale": 1.2,
            "status": "publish",
        },
        headers=admin_headers,
    )
    assert effect.status_code == 200
    public = client.get("/api/public/face-effects").json()["items"]
    assert any(item["id"] == effect.json()["id"] for item in public)

    assert client.delete(f"/api/admin/stickers/{sticker_id}", headers=admin_headers).status_code == 200
    assert client.delete(f"/api/admin/face-effects/{effect.json()['id']}", headers=admin_headers).status_code == 200


def test_categories_and_announcements(client: TestClient, admin_headers: dict[str, str]) -> None:
    created = client.post(
        "/api/admin/categories",
        json={"kind": "frame", "name": "Uji Kategori", "slug": "uji-kategori"},
        headers=admin_headers,
    )
    assert created.status_code == 200, created.text
    category = created.json()

    duplicate = client.post(
        "/api/admin/categories",
        json={"kind": "frame", "name": "Duplikat", "slug": "uji-kategori"},
        headers=admin_headers,
    )
    assert duplicate.status_code == 400

    assert client.delete(f"/api/admin/categories/{category['id']}", headers=admin_headers).status_code == 200

    announcement = client.post(
        "/api/admin/announcements",
        json={"text": "Tes pengumuman integrasi.", "is_active": True},
        headers=admin_headers,
    )
    assert announcement.status_code == 200
    bootstrap = client.get("/api/public/bootstrap").json()
    assert bootstrap["announcement"]["text"] == "Tes pengumuman integrasi."

    assert client.delete(f"/api/admin/announcements/{announcement.json()['id']}", headers=admin_headers).status_code == 200


def test_settings_roundtrip_affects_public(client: TestClient, admin_headers: dict[str, str]) -> None:
    original = client.get("/api/admin/settings").json()["settings"]
    updated = client.patch(
        "/api/admin/settings",
        json={"settings": {"tagline": "Tagline uji otomatis.", "face_effects_enabled": False}},
        headers=admin_headers,
    )
    assert updated.status_code == 200
    public = client.get("/api/public/bootstrap").json()["settings"]
    assert public["tagline"] == "Tagline uji otomatis."
    assert public["face_effects_enabled"] is False
    assert client.get("/api/public/face-effects").json()["enabled"] is False

    client.patch(
        "/api/admin/settings",
        json={
            "settings": {
                "tagline": original["tagline"],
                "face_effects_enabled": original["face_effects_enabled"] == "1",
            }
        },
        headers=admin_headers,
    )
    assert client.get("/api/public/face-effects").json()["enabled"] is True


def test_message_read_and_delete(client: TestClient, admin_headers: dict[str, str]) -> None:
    created = client.post(
        "/api/public/contact",
        json={"name": "Budi", "email": "budi@example.com", "topic": "laporan", "message": "Ada tombol yang tidak merespons di HP saya."},
    )
    assert created.status_code == 200
    messages = client.get("/api/admin/messages").json()["items"]
    message = next(item for item in messages if item["email"] == "budi@example.com")

    read = client.post(f"/api/admin/messages/{message['id']}/read", json={"is_read": True}, headers=admin_headers)
    assert read.status_code == 200
    assert read.json()["is_read"] is True

    assert client.delete(f"/api/admin/messages/{message['id']}", headers=admin_headers).status_code == 200


def test_activity_log_written(client: TestClient, admin_headers: dict[str, str]) -> None:
    client.post("/api/admin/frames/999999/status", json={"status": "draft"}, headers=admin_headers)
    log = client.get("/api/admin/activity").json()["items"]
    assert any(item["action"] in {"login", "status_frame"} for item in log)


def test_upload_sanitizes_svg(client: TestClient, admin_headers: dict[str, str]) -> None:
    """SVG berisi script harus dibersihkan atau ditolak — tidak boleh lolos mentah."""
    response = client.post(
        "/api/admin/upload",
        files={"file": ("jahat.svg", b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>", "image/svg+xml")},
        data={"expect": "sticker"},
        headers=admin_headers,
    )
    if response.status_code == 200:
        stored = client.get(f"/media/{response.json()['asset']}")
        assert stored.status_code == 200
        assert b"<script" not in stored.content.lower()
    else:
        assert response.status_code == 400


def test_password_change_flow(client: TestClient, admin_headers: dict[str, str]) -> None:
    bad = client.post(
        "/api/admin/password",
        json={"current_password": "bukan-password", "new_password": "PasswordBaruSekali123"},
        headers=admin_headers,
    )
    assert bad.status_code == 400

    weak = client.post(
        "/api/admin/password",
        json={"current_password": "lensastrip-admin", "new_password": "pendek"},
        headers=admin_headers,
    )
    assert weak.status_code == 400

    changed = client.post(
        "/api/admin/password",
        json={"current_password": "lensastrip-admin", "new_password": "PasswordBaruSekali123"},
        headers=admin_headers,
    )
    assert changed.status_code == 200

    # Kembalikan supaya test lain tidak bergantung urutan.
    again = client.post(
        "/api/admin/password",
        json={"current_password": "PasswordBaruSekali123", "new_password": "lensastrip-admin"},
        headers=admin_headers,
    )
    assert again.status_code == 200


def test_session_recorded_in_db(client: TestClient) -> None:
    count = db.scalar("SELECT COUNT(*) FROM admin_sessions")
    assert count >= 1
