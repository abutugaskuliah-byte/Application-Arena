"""Format error konsisten: {"error": {"code": ..., "message": ...}}."""
from __future__ import annotations

from fastapi import HTTPException

ERROR_CODES = {
    400: "permintaan_tidak_valid",
    401: "butuh_login",
    403: "tidak_diizinkan",
    404: "tidak_ditemukan",
    409: "konflik",
    410: "kedaluwarsa",
    413: "terlalu_besar",
    422: "validasi_gagal",
    429: "terlalu_banyak_permintaan",
    500: "kesalahan_server",
    507: "penyimpanan_penuh",
}


class ApiError(HTTPException):
    def __init__(self, status_code: int, message: str, code: str | None = None, *, retry_after: int = 0):
        self.public_message = message
        self.code = code or ERROR_CODES.get(status_code, "kesalahan")
        self.retry_after = retry_after
        headers = {"Retry-After": str(retry_after)} if retry_after else None
        super().__init__(status_code=status_code, detail=message, headers=headers)


def bad_request(message: str) -> ApiError:
    return ApiError(400, message)


def not_found(message: str = "Data tidak ditemukan.") -> ApiError:
    return ApiError(404, message)


def unauthorized(message: str = "Silakan masuk sebagai admin dulu.") -> ApiError:
    return ApiError(401, message)


def too_many(message: str, retry_after: int) -> ApiError:
    return ApiError(429, message, retry_after=retry_after)


def gone(message: str) -> ApiError:
    return ApiError(410, message)
