"""QR Download 24 jam."""
from __future__ import annotations

import io
from typing import Any
from urllib.parse import quote

import segno
from fastapi import APIRouter, File, Form, Request, UploadFile
from fastapi.responses import FileResponse, Response

from .. import clock, qr_service, security
from ..config import get_settings
from ..errors import ApiError, bad_request, not_found
from ..images import UploadError

router = APIRouter(prefix="/api/qr", tags=["qr"])

PRIVATE_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "private, no-store",
}


@router.post("")
async def create_qr(request: Request, file: UploadFile = File(...), file_name: str = Form("lensastrip")) -> dict[str, Any]:
    settings = get_settings()
    data = await file.read(settings.max_qr_file_bytes + 1024)
    if len(data) > settings.max_qr_file_bytes:
        raise ApiError(413, "Berkas terlalu besar untuk QR.", "terlalu_besar")
    try:
        record, revoke_token = qr_service.create(
            data, file_name=file_name, ip=security.client_ip(request)
        )
    except UploadError as exc:
        raise bad_request(str(exc)) from exc

    return {
        "token": record.token,
        "revoke_token": revoke_token,
        "expires_at": record.expires_at,
        "remaining_seconds": record.remaining_seconds,
        "file_name": record.file_name,
        "mime": record.mime,
        "size_bytes": record.size_bytes,
        "page_url": f"/qr/{record.token}",
    }


@router.get("/{token}")
def qr_metadata(token: str) -> dict[str, Any]:
    record = qr_service.find(token)
    return {
        "token": token,
        "file_name": record.file_name,
        "mime": record.mime,
        "size_bytes": record.size_bytes,
        "created_at": record.created_at,
        "expires_at": record.expires_at,
        "remaining_seconds": record.remaining_seconds,
        "preview_url": f"/api/qr/{token}/file?preview=1"
        if record.mime.startswith("image/")
        else None,
        "download_url": f"/api/qr/{token}/file",
        "code_url": f"/api/qr/{token}/code.svg",
    }


@router.get("/{token}/file")
def qr_file(token: str, preview: bool = False) -> FileResponse:
    record = qr_service.find(token)
    path = qr_service.record_path(record)
    disposition = "inline" if preview else "attachment"
    headers = dict(PRIVATE_HEADERS)
    headers["Content-Disposition"] = f"{disposition}; filename*=UTF-8''{quote(record.file_name)}"
    if preview:
        headers["Cache-Control"] = "private, max-age=60"
    else:
        qr_service.mark_download()
    return FileResponse(path, media_type=record.mime, headers=headers)


@router.get("/{token}/code.svg")
def qr_code(token: str, size: int = 320) -> Response:
    qr_service.find(token)
    size = max(160, min(640, size))
    base = get_settings().public_base_url
    url = f"{base}/qr/{token}"
    buffer = io.BytesIO()
    segno.make(url, error="m").save(
        buffer, kind="svg", scale=size // 25 or 8, border=2, dark="#3B2A23", light="#FFFDF9"
    )
    return Response(
        content=buffer.getvalue(),
        media_type="image/svg+xml",
        headers={**PRIVATE_HEADERS, "Cache-Control": "private, max-age=600"},
    )


@router.post("/{token}/revoke")
async def revoke_qr(token: str, request: Request) -> dict[str, str]:
    try:
        body = await request.json()
    except Exception as exc:  # noqa: BLE001
        raise bad_request("Permintaan tidak valid.") from exc
    revoke_token = (body or {}).get("revoke_token") if isinstance(body, dict) else None
    if not isinstance(revoke_token, str) or len(revoke_token) < 10:
        raise not_found("Token cabut tidak valid.")
    qr_service.revoke(token, revoke_token)
    return {"status": "dicabut"}


@router.get("/{token}/remaining")
def qr_remaining(token: str) -> dict[str, Any]:
    record = qr_service.find(token)
    return {"remaining_seconds": record.remaining_seconds, "expires_at": record.expires_at, "now": clock.iso()}
