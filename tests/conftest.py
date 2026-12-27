"""Fixture uji integrasi LensaStrip.

Setiap sesi pytest memakai folder data sementara supaya database dan berkas
media tidak mengotori folder kerja. Aplikasi dijalankan lewat TestClient
(ASGI in-process) sehingga benar-benar memakai kode produksi, termasuk
lifespan, seeding, dan middleware.
"""
from __future__ import annotations

import os
import shutil
import sys
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
DATA_DIR = Path(tempfile.mkdtemp(prefix="lensastrip-tests-"))

os.environ.update(
    {
        "DATA_DIR": str(DATA_DIR),
        "APP_ENV": "development",
        "SECRET_KEY": "kunci-uji-yang-panjang-dan-tidak-dipakai-di-produksi",
        "PUBLIC_BASE_URL": "http://testserver",
        "ADMIN_EMAIL": "admin@lensastrip.local",
        "ADMIN_PASSWORD": "lensastrip-admin",
        "MAX_ADMIN_ASSET_BYTES": str(2 * 1024 * 1024),
        "MAX_QR_FILE_BYTES": str(4 * 1024 * 1024),
        "QR_RATE_LIMIT_PER_HOUR": "50",
        "QR_CLEANUP_INTERVAL_SECONDS": "3600",
    }
)

sys.path.insert(0, str(BACKEND))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def png_bytes() -> bytes:
    from PIL import Image, ImageDraw

    image = Image.new("RGBA", (120, 160), (247, 201, 193, 255))
    draw = ImageDraw.Draw(image)
    draw.ellipse((20, 20, 100, 100), fill=(46, 33, 27, 255))
    import io

    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


@pytest.fixture(scope="session")
def gif_bytes() -> bytes:
    import io

    from PIL import Image

    frames = [Image.new("RGB", (40, 40), color) for color in ((233, 130, 122), (123, 196, 164))]
    buffer = io.BytesIO()
    frames[0].save(buffer, format="GIF", save_all=True, append_images=frames[1:], duration=200, loop=0)
    return buffer.getvalue()


@pytest.fixture(scope="session")
def admin(client: TestClient) -> dict[str, str]:
    response = client.post(
        "/api/admin/login",
        json={"email": "admin@lensastrip.local", "password": "lensastrip-admin"},
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    return {"csrf": payload["csrf_token"]}


@pytest.fixture(scope="session")
def admin_headers(admin: dict[str, str]) -> dict[str, str]:
    return {"x-csrf-token": admin["csrf"]}


def pytest_sessionfinish(session, exitstatus):  # noqa: ARG001
    shutil.rmtree(DATA_DIR, ignore_errors=True)
