"""LensaStrip — aplikasi web photobooth.

Backend: FastAPI + SQLite. Frontend:TypeScript + Canvas 2D yang di-build ke
`static_frontend`. Berkas hasil foto pengguna tidak pernah masuk server kecuali
untuk QR Download 24 jam yang diminta sendiri oleh pengguna.
"""
from __future__ import annotations

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Callable

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.exceptions import HTTPException

from . import clock, db, qr_service, security, seed
from .config import get_settings
from .errors import ApiError
from .routers import admin, public, qr
from .storage import get_storage

logger = logging.getLogger("lensastrip")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


async def _cleanup_loop() -> None:
    settings = get_settings()
    while True:
        try:
            await asyncio.sleep(max(60, settings.qr_cleanup_interval_seconds))
            removed = await asyncio.to_thread(qr_service.run_cleanup)
            await asyncio.to_thread(security.purge_expired_sessions)
            if removed["expired"] or removed["orphans"]:
                logger.info("cleanup QR: %s", removed)
        except asyncio.CancelledError:  # pragma: no cover
            raise
        except Exception:  # noqa: BLE001
            logger.exception("cleanup QR gagal")


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    security.ensure_first_admin()
    seed.seed_all()
    qr_service.run_cleanup()
    security.purge_expired_sessions()
    task = asyncio.create_task(_cleanup_loop())
    logger.info("LensaStrip siap. data dir: %s", get_settings().data_dir)
    try:
        yield
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task


def create_app() -> FastAPI:
    app = FastAPI(
        title="LensaStrip",
        description="Photobooth web: strip, kolase, polaroid, GIF, Live Photo. Tanpa akun.",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    app.add_middleware(GZipMiddleware, minimum_size=600)

    @app.middleware("http")
    async def security_headers(request: Request, call_next: Callable) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(self), microphone=(self), geolocation=()"
        )
        path = request.url.path
        if path.startswith("/assets/") and response.status_code == 200:
            # Nama berkas diberi versi lewat query (?v=...) saat build.
            response.headers.setdefault("Cache-Control", "public, max-age=31536000, immutable")
        if path.startswith("/admin") or path.startswith("/api/admin"):
            response.headers.setdefault("X-Robots-Tag", "noindex, nofollow")
        if not path.startswith("/media/"):
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'self'; "
                "img-src 'self' data: blob:; "
                "media-src 'self' blob:; "
                "style-src 'self' 'unsafe-inline'; "
                "script-src 'self'; "
                "connect-src 'self'; "
                "font-src 'self' data:; "
                "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
            )
        return response

    @app.exception_handler(ApiError)
    async def api_error_handler(request: Request, exc: ApiError) -> JSONResponse:
        headers = dict(exc.headers or {})
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": {"code": exc.code, "message": exc.public_message}},
            headers=headers,
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(request: Request, exc: StarletteHTTPException) -> Response:
        message = exc.detail if isinstance(exc.detail, str) else "Permintaan tidak bisa diproses."
        if exc.status_code == 404 and not request.url.path.startswith("/api/"):
            return _spa_response(request, 404)
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": {"code": f"http_{exc.status_code}", "message": message}},
            headers=dict(exc.headers or {}),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        first = exc.errors()[0] if exc.errors() else {}
        field = ".".join(str(p) for p in first.get("loc", [])[1:]) or "input"
        return JSONResponse(
            status_code=400,
            content={"error": {"code": "validasi_gagal", "message": f"Kolom {field} tidak valid."}},
        )

    @app.exception_handler(Exception)
    async def unhandled_error(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("error tak tertangani di %s", request.url.path)
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "kesalahan_server",
                    "message": "Terjadi kesalahan di server. Coba lagi sebentar lagi.",
                }
            },
        )

    app.include_router(public.router)
    app.include_router(qr.router)
    app.include_router(admin.router)

    settings = get_settings()

    @app.api_route("/media/{path:path}", methods=["GET", "HEAD"])
    def media_file(path: str, request: Request) -> Response:
        try:
            file_path = get_storage().path(path)
        except ValueError:
            return PlainTextResponse("Tidak ditemukan", status_code=404)
        if not file_path.is_file():
            return PlainTextResponse("Tidak ditemukan", status_code=404)
        etag = f'W/"{int(file_path.stat().st_mtime)}-{file_path.stat().st_size}"'
        if request.headers.get("if-none-match") == etag:
            return Response(status_code=304, headers={"ETag": etag})
        suffix = file_path.suffix.lower()
        media_type = {
            ".webp": "image/webp",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".svg": "image/svg+xml",
            ".woff2": "font/woff2",
        }.get(suffix, "application/octet-stream")
        headers = {
            "Cache-Control": "public, max-age=31536000, immutable",
            "ETag": etag,
            "X-Content-Type-Options": "nosniff",
        }
        if suffix == ".svg":
            headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'"
        return FileResponse(file_path, media_type=media_type, headers=headers)

    @app.get("/favicon.svg", include_in_schema=False)
    def favicon() -> Response:
        return _root_asset("favicon.svg", "image/svg+xml")

    @app.get("/manifest.webmanifest", include_in_schema=False)
    def manifest() -> Response:
        return _root_asset("manifest.webmanifest", "application/manifest+json")

    @app.get("/robots.txt", include_in_schema=False)
    def robots() -> PlainTextResponse:
        return PlainTextResponse(
            "User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /qr/\n"
        )

    @app.get("/api/health", include_in_schema=False)
    def health() -> dict[str, Any]:
        return {"status": "ok", "time": clock.iso()}

    @app.get("/", include_in_schema=False)
    def index(request: Request) -> Response:
        return _spa_response(request)

    @app.get("/admin", include_in_schema=False)
    def admin_root() -> Response:
        return _admin_response()

    @app.get("/admin/{path:path}", include_in_schema=False)
    def admin_pages(path: str) -> Response:
        return _admin_response()

    # Mount aset statis SEBELUM catch-all SPA, kalau tidak /assets/* akan
    # ditelan route catch-all dan mengembalikan index.html (bundle rusak).
    _static_dir = get_settings().frontend_dir / "assets"
    if _static_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_static_dir), html=False), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa_fallback(full_path: str, request: Request) -> Response:
        if full_path.startswith("api/"):
            return JSONResponse(
                status_code=404,
                content={"error": {"code": "tidak_ditemukan", "message": "Endpoint tidak ditemukan."}},
            )
        return _spa_response(request)

    return app


def _root_asset(name: str, media_type: str) -> Response:
    path = _frontend_file(name)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Berkas tidak ditemukan.")
    return FileResponse(
        path,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


def _frontend_file(name: str) -> Path:
    return get_settings().frontend_dir / name


def _spa_response(request: Request | None = None, status_code: int = 200) -> Response:
    index = _frontend_file("index.html")
    if not index.is_file():
        return PlainTextResponse(
            "Frontend belum di-build. Jalankan `npm install && npm run build` di folder frontend.",
            status_code=503,
        )
    headers = {"Cache-Control": "no-cache, must-revalidate"}
    path = request.url.path if request is not None else ""
    if status_code == 404 or path.startswith("/qr/"):
        headers["X-Robots-Tag"] = "noindex, nofollow"
    if path.startswith("/qr/"):
        # Halaman unduhan bersifat sementara dan privat.
        headers["Cache-Control"] = "private, no-store"
        headers["Referrer-Policy"] = "no-referrer"
    return FileResponse(index, media_type="text/html; charset=utf-8", headers=headers, status_code=status_code)


def _admin_response() -> Response:
    page = _frontend_file("admin.html")
    if not page.is_file():
        return PlainTextResponse("Dashboard admin belum di-build.", status_code=503)
    return FileResponse(
        page,
        media_type="text/html; charset=utf-8",
        headers={"Cache-Control": "no-cache, must-revalidate", "X-Robots-Tag": "noindex, nofollow"},
    )


app = create_app()


if __name__ == "__main__":  # pragma: no cover
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
