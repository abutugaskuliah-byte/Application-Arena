"""Uji tambahan dari audit spesifikasi: kategori kosong, rute login, dan frame custom."""
from __future__ import annotations

import io

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw


def png_bytes(size: tuple[int, int] = (240, 320)) -> bytes:
    image = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.ellipse((10, 10, size[0] - 10, size[1] - 10), fill=(233, 130, 122, 200))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_admin_login_page_is_served(client: TestClient) -> None:
    response = client.get("/admin/login")
    assert response.status_code == 200
    assert "admin.js" in response.text
    assert response.headers.get("x-robots-tag", "").lower().startswith("noindex")


def test_empty_category_hidden_from_bootstrap(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    created = client.post(
        "/api/admin/categories",
        json={"kind": "frame", "name": "Kategori Kosong Uji", "slug": "kosong-uji", "sort_order": 900},
        headers=admin_headers,
    )
    assert created.status_code == 200, created.text
    category = created.json()

    def slugs() -> set[str]:
        payload = client.get("/api/public/bootstrap").json()
        return {item["slug"] for item in payload["categories"]}

    assert "kosong-uji" not in slugs()

    uploaded = client.post(
        "/api/admin/upload",
        files={"file": ("frame.png", png_bytes(), "image/png")},
        data={"expect": "frame"},
        headers=admin_headers,
    )
    assert uploaded.status_code == 200, uploaded.text
    asset = uploaded.json()

    frame = client.post(
        "/api/admin/frames",
        json={
            "name": "Frame Kategori Uji",
            "kind": "overlay",
            "category_id": category["id"],
            "tags": ["uji"],
            "config": {"background": "#FFF6EC", "mode": "contain", "opacity": 1},
            "status": "publish",
            "asset": asset["asset"].replace("/media/", ""),
            "thumb": (asset.get("thumb") or asset["asset"]).replace("/media/", ""),
            "sort_order": 900,
        },
        headers=admin_headers,
    )
    assert frame.status_code == 200, frame.text
    assert "kosong-uji" in slugs()

    client.delete(f"/api/admin/frames/{frame.json()['id']}", headers=admin_headers)
    client.delete(f"/api/admin/categories/{category['id']}", headers=admin_headers)
    assert "kosong-uji" not in slugs()


def test_frame_config_accepts_custom_position(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    created = client.post(
        "/api/admin/frames",
        json={
            "name": "Frame Posisi Uji",
            "kind": "overlay",
            "config": {
                "background": "#FFF6EC",
                "mode": "contain",
                "opacity": 0.8,
                "offsetX": 0.15,
                "offsetY": -0.1,
                "rotate": 12,
            },
            "status": "draft",
        },
        headers=admin_headers,
    )
    assert created.status_code == 200, created.text
    config = created.json()["config"]
    assert config["offsetX"] == 0.15
    assert config["offsetY"] == -0.1
    assert config["rotate"] == 12
    client.delete(f"/api/admin/frames/{created.json()['id']}", headers=admin_headers)


def test_frame_config_rejects_out_of_range_offset(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    created = client.post(
        "/api/admin/frames",
        json={
            "name": "Frame Offset Salah",
            "kind": "overlay",
            "config": {"background": "#FFF6EC", "offsetX": 4.2},
            "status": "draft",
        },
        headers=admin_headers,
    )
    assert created.status_code == 400
