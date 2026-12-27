"""API admin: login, CRUD konten, upload aset, pesan kontak, pengaturan."""
from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, File, Form, Request, Response, UploadFile
from fastapi.responses import JSONResponse

from .. import appsettings, clock, db, images, qr_service, security
from ..config import get_settings
from ..errors import ApiError, bad_request, not_found, too_many, unauthorized
from ..serializers import (
    announcement_dict,
    category_dict,
    face_effect_dict,
    font_dict,
    frame_dict,
    layout_dict,
    message_dict,
    public_settings,
    sticker_dict,
)
from ..storage import get_storage
from ..validation import (
    ANCHORS,
    ASSET_STATUS,
    CATEGORY_KINDS,
    CONTACT_TOPICS,
    FRAME_KINDS,
    require_choice,
    require_email,
    require_float,
    require_hex,
    require_int,
    require_text,
    validate_frame_config,
    validate_layout_definition,
    validate_optional_url,
    validate_publish_requirements,
    validate_slug,
    validate_status,
    json_dumps,
)

router = APIRouter(prefix="/api/admin", tags=["admin"])


# --------------------------------------------------------------------------
# Guard & helper
# --------------------------------------------------------------------------
def guard(request: Request, *, csrf: bool = True) -> security.AdminSession:
    session = security.lookup_session(request)
    if session is None:
        raise unauthorized()
    if csrf:
        header = request.headers.get("x-csrf-token")
        if not security.csrf_valid(session, header):
            raise ApiError(403, "Token keamanan tidak valid. Muat ulang halaman lalu coba lagi.", "csrf")
    return session


def log_activity(session: security.AdminSession | None, action: str, detail: str, ip: str | None = None) -> None:
    db.execute(
        "INSERT INTO admin_activity_logs(user_id, action, detail, ip_hash, created_at) VALUES (?,?,?,?,?)",
        (
            session.user_id if session else None,
            action,
            detail[:400],
            security.ip_hash(ip) if ip else None,
            clock.iso(),
        ),
    )


async def json_body(request: Request) -> dict[str, Any]:
    try:
        body = await request.json()
    except Exception as exc:  # noqa: BLE001
        raise bad_request("Body JSON tidak valid.") from exc
    if not isinstance(body, dict):
        raise bad_request("Body harus berupa objek JSON.")
    return body


def slugify(text: str) -> str:
    cleaned = "".join(ch.lower() if ch.isalnum() else "-" for ch in text)
    parts = [p for p in cleaned.split("-") if p]
    return "-".join(parts)[:60] or "aset"


def unique_slug(base: str) -> str:
    slug = slugify(base)
    candidate = slug
    counter = 2
    while db.query_one("SELECT id FROM layouts WHERE slug = ?", (candidate,)):
        candidate = f"{slug}-{counter}"
        counter += 1
    return candidate


def set_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.session_cookie,
        value=token,
        max_age=settings.session_ttl_hours * 3600,
        httponly=True,
        samesite="strict",
        secure=settings.is_production,
        path="/",
    )


# --------------------------------------------------------------------------
# Autentikasi
# --------------------------------------------------------------------------
@router.post("/login")
async def login(request: Request, response: Response) -> dict[str, Any]:
    settings = get_settings()
    ip = security.client_ip(request)
    allowed, retry = security.rate_limit(f"login-ip:{security.ip_hash(ip)}", 12, 600)
    if not allowed:
        raise too_many("Terlalu banyak percobaan masuk. Tunggu sebentar.", retry)

    body = await json_body(request)
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")
    if not email or not password:
        raise bad_request("Email dan password wajib diisi.")

    row = db.query_one("SELECT * FROM admin_users WHERE email = ?", (email,))
    generic = "Email atau password salah."
    if row is None:
        raise unauthorized(generic)
    locked = security.lock_state(row)
    if locked:
        minutes = max(1, int((locked - clock.now()).total_seconds() // 60) + 1)
        raise too_many(f"Akun terkunci sementara. Coba lagi dalam {minutes} menit.", minutes * 60)
    if not security.verify_password(row["password_hash"], password):
        security.register_failed_login(int(row["id"]))
        log_activity(None, "login_gagal", f"percobaan masuk untuk {email}", ip)
        raise unauthorized(generic)

    security.clear_failed_login(int(row["id"]))
    token, csrf = security.create_session(int(row["id"]), request)
    set_cookie(response, token)
    session = security.AdminSession(
        session_id=security.hash_token(token),
        user_id=int(row["id"]),
        email=row["email"],
        role=row["role"],
        csrf_token=csrf,
        expires_at="",
    )
    log_activity(session, "login", f"{email} masuk", ip)
    return {"user": {"email": row["email"], "role": row["role"]}, "csrf_token": csrf}


@router.post("/logout")
def logout(request: Request, response: Response) -> dict[str, str]:
    session = security.lookup_session(request)
    if session:
        log_activity(session, "logout", "keluar dari dashboard", security.client_ip(request))
    security.destroy_session(request)
    response.delete_cookie(get_settings().session_cookie, path="/")
    return {"status": "keluar"}


@router.get("/me")
def me(request: Request) -> dict[str, Any]:
    session = guard(request, csrf=False)
    return {
        "user": {"email": session.email, "role": session.role},
        "csrf_token": session.csrf_token,
        "settings": public_settings(),
    }


@router.post("/password")
async def change_password(request: Request) -> dict[str, str]:
    session = guard(request)
    body = await json_body(request)
    current = str(body.get("current_password") or "")
    new_password = str(body.get("new_password") or "")
    problem = security.password_problem(new_password)
    if problem:
        raise bad_request(problem)
    row = db.query_one("SELECT * FROM admin_users WHERE id = ?", (session.user_id,))
    if row is None:
        raise unauthorized()
    if not security.verify_password(row["password_hash"], current):
        raise bad_request("Password lama tidak cocok.")
    db.execute(
        "UPDATE admin_users SET password_hash = ? WHERE id = ?",
        (security.hash_password(new_password), session.user_id),
    )
    # Cabut semua sesi lain supaya aman.
    db.execute("DELETE FROM admin_sessions WHERE user_id = ? AND id != ?", (session.user_id, session.session_id))
    log_activity(session, "ganti_password", "password admin diubah", security.client_ip(request))
    return {"status": "diperbarui"}


# --------------------------------------------------------------------------
# Ringkasan
# --------------------------------------------------------------------------
@router.get("/dashboard")
def dashboard(request: Request) -> dict[str, Any]:
    guard(request, csrf=False)

    def count(table: str, where: str = "1=1") -> int:
        return int(db.scalar(f"SELECT COUNT(*) FROM {table} WHERE {where}") or 0)

    activity = db.query_all(
        "SELECT action, detail, created_at FROM admin_activity_logs ORDER BY id DESC LIMIT 12"
    )
    recent_messages = db.query_all(
        "SELECT * FROM contact_messages ORDER BY id DESC LIMIT 5"
    )
    return {
        "counts": {
            "frames": count("frames"),
            "frames_published": count("frames", "status = 'publish'"),
            "frames_draft": count("frames", "status = 'draft'"),
            "stickers": count("stickers"),
            "stickers_draft": count("stickers", "status = 'draft'"),
            "layouts": count("layouts"),
            "layouts_draft": count("layouts", "status = 'draft'"),
            "fonts": count("fonts"),
            "face_effects": count("face_effects"),
            "messages": count("contact_messages"),
            "messages_unread": count("contact_messages", "is_read = 0"),
            "announcements": count("announcements"),
        },
        "qr": qr_service.stats(),
        "cleanup": {
            "last_at": appsettings.get("last_qr_cleanup_at"),
            "removed": appsettings.get("last_qr_cleanup_removed"),
        },
        "activity": [
            {"action": r["action"], "detail": r["detail"], "created_at": r["created_at"]} for r in activity
        ],
        "messages": [message_dict(r, include_body=False) for r in recent_messages],
        "settings": public_settings(),
    }


@router.get("/activity")
def activity_log(request: Request) -> dict[str, Any]:
    guard(request, csrf=False)
    rows = db.query_all("SELECT * FROM admin_activity_logs ORDER BY id DESC LIMIT 100")
    return {
        "items": [
            {
                "id": r["id"],
                "action": r["action"],
                "detail": r["detail"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    }


@router.post("/qr/cleanup")
def trigger_cleanup(request: Request) -> dict[str, Any]:
    session = guard(request)
    result = qr_service.run_cleanup()
    log_activity(session, "cleanup_qr", f"membersihkan {result['expired']} QR kedaluwarsa", security.client_ip(request))
    return result


@router.get("/qr/stats")
def qr_stats(request: Request) -> dict[str, Any]:
    guard(request, csrf=False)
    return qr_service.stats()


# --------------------------------------------------------------------------
# Upload aset
# --------------------------------------------------------------------------
@router.post("/upload")
async def upload_asset(
    request: Request,
    file: UploadFile = File(...),
    expect: str = Form("frame"),
) -> dict[str, Any]:
    session = guard(request)
    settings = get_settings()
    if expect not in {"frame", "sticker", "font", "logo", "face_effect"}:
        raise bad_request("Jenis aset tidak dikenal.")
    limit = min(settings.max_admin_asset_bytes, int(appsettings.get("max_admin_asset_bytes") or 0) or settings.max_admin_asset_bytes)
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise ApiError(413, f"Ukuran berkas melebihi batas {images.bytes_to_human(limit)}.", "terlalu_besar")
    if not data:
        raise bad_request("Berkas kosong.")

    try:
        detected = images.validate_admin_asset(data, expect="font" if expect == "font" else "image")
    except images.UploadError as exc:
        raise ApiError(400, str(exc), "berkas_tidak_valid") from exc

    storage = get_storage()
    folder = {
        "frame": "frames",
        "sticker": "stickers",
        "font": "fonts",
        "logo": "branding",
        "face_effect": "face-effects",
    }[expect]
    base_name = secrets.token_hex(10)
    warning = None

    if detected.kind == "font" or expect == "font":
        if detected.kind != "woff2":
            raise bad_request("Font harus berformat WOFF2.")
        stored = storage.save_bytes("fonts", f"{base_name}.woff2", data)
        return {
            "asset": stored.relative_path,
            "thumb": None,
            "format": "woff2",
            "size_bytes": len(data),
            "warning": None,
        }

    if detected.kind == "svg":
        try:
            cleaned = images.sanitize_svg(data)
        except images.UploadError as exc:
            raise ApiError(400, str(exc), "svg_tidak_valid") from exc
        stored = storage.save_bytes(folder, f"{base_name}.svg", cleaned)
        thumb = storage.save_bytes(
            "thumbs" if folder != "thumbs" else "thumbs", f"{base_name}.svg", cleaned
        ) if folder in {"frames", "stickers", "face-effects"} else None
        return {
            "asset": stored.relative_path,
            "thumb": thumb.relative_path if thumb else None,
            "format": "svg",
            "size_bytes": len(cleaned),
            "warning": None,
        }

    keep_alpha = expect in {"sticker", "logo", "face_effect"}
    max_edge = 2200 if keep_alpha else 2400
    try:
        processed, size = images.process_raster(data, keep_alpha=keep_alpha, max_edge=max_edge)
    except images.UploadError as exc:
        raise ApiError(400, str(exc), "berkas_tidak_valid") from exc
    extension = "png" if processed[:4] == b"\x89PNG" else "webp"
    stored = storage.save_bytes(folder, f"{base_name}.{extension}", processed)
    thumb_bytes = images.make_thumbnail(processed, keep_alpha=keep_alpha)
    thumb_folder = "thumbs"
    thumb = storage.save_bytes(thumb_folder, f"{base_name}.webp", thumb_bytes)
    if len(data) > 900_000:
        warning = (
            f"Berkas asli {images.bytes_to_human(len(data))} sudah dikompres otomatis "
            f"menjadi {images.bytes_to_human(len(processed))}."
        )
    log_activity(session, "upload_aset", f"{expect}: {file.filename or 'tanpa nama'}", security.client_ip(request))
    return {
        "asset": stored.relative_path,
        "thumb": thumb.relative_path,
        "format": extension,
        "width": size[0],
        "height": size[1],
        "size_bytes": len(processed),
        "warning": warning,
    }


def maybe_delete_file(path: str | None) -> None:
    if not path:
        return
    in_use = (
        db.scalar("SELECT COUNT(*) FROM frames WHERE asset_path = ? OR thumb_path = ?", (path, path)) or 0
    ) + (
        db.scalar("SELECT COUNT(*) FROM stickers WHERE asset_path = ? OR thumb_path = ?", (path, path)) or 0
    ) + (
        db.scalar("SELECT COUNT(*) FROM face_effects WHERE asset_path = ? OR thumb_path = ?", (path, path)) or 0
    )
    if in_use == 0:
        get_storage().delete(path)


# --------------------------------------------------------------------------
# Frame
# --------------------------------------------------------------------------
def _frame_row(frame_id: int):
    row = db.query_one(
        "SELECT f.*, c.slug AS category_slug FROM frames f"
        " LEFT JOIN asset_categories c ON c.id = f.category_id WHERE f.id = ?",
        (frame_id,),
    )
    if row is None:
        raise not_found("Frame tidak ditemukan.")
    return row


@router.get("/frames")
def admin_frames(request: Request) -> dict[str, Any]:
    guard(request, csrf=False)
    rows = db.query_all(
        "SELECT f.*, c.slug AS category_slug FROM frames f"
        " LEFT JOIN asset_categories c ON c.id = f.category_id ORDER BY f.sort_order, f.id"
    )
    return {"items": [frame_dict(r) for r in rows]}


@router.post("/frames")
async def create_frame(request: Request) -> dict[str, Any]:
    session = guard(request)
    body = await json_body(request)
    name = require_text(body.get("name"), "Nama frame", max_len=80)
    kind = require_choice(body.get("kind"), FRAME_KINDS, "Jenis frame")
    config = validate_frame_config(kind, body.get("config") or {})
    status = validate_status(body.get("status"))
    asset = body.get("asset") or None
    thumb = body.get("thumb") or None
    if status == "publish" and kind in {"image", "overlay"} and not asset:
        raise bad_request("Frame gambar/overlay wajib punya berkas sebelum ditayangkan.")
    validate_publish_requirements(status=status, asset_path=asset if kind in {"image", "overlay"} else "inline", kind_label="Frame")
    now = clock.iso()
    frame_id = db.execute(
        "INSERT INTO frames(name, kind, category_id, tags, config, asset_path, thumb_path, sort_order,"
        " status, badge, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        (
            name, kind, body.get("category_id"), ",".join(body.get("tags") or []) if isinstance(body.get("tags"), list) else str(body.get("tags") or ""),
            json_dumps(config), asset, thumb,
            require_int(body.get("sort_order", 100), "Urutan", minimum=0, maximum=9999),
            status, body.get("badge") or None, now, now,
        ),
    )
    log_activity(session, "tambah_frame", name, security.client_ip(request))
    return frame_dict(_frame_row(frame_id))


@router.patch("/frames/{frame_id}")
async def update_frame(frame_id: int, request: Request) -> dict[str, Any]:
    session = guard(request)
    row = _frame_row(frame_id)
    body = await json_body(request)
    kind = body.get("kind", row["kind"])
    require_choice(kind, FRAME_KINDS, "Jenis frame")
    config = validate_frame_config(kind, body.get("config", json.loads(row["config"] or "{}")))
    status = validate_status(body.get("status", row["status"]))
    asset = body.get("asset", row["asset_path"])
    thumb = body.get("thumb", row["thumb_path"])
    if status == "publish" and kind in {"image", "overlay"} and not asset:
        raise bad_request("Frame gambar/overlay wajib punya berkas sebelum ditayangkan.")
    name = require_text(body.get("name", row["name"]), "Nama frame", max_len=80)
    db.execute(
        "UPDATE frames SET name = ?, kind = ?, category_id = ?, tags = ?, config = ?, asset_path = ?,"
        " thumb_path = ?, sort_order = ?, status = ?, badge = ?, updated_at = ? WHERE id = ?",
        (
            name, kind,
            body.get("category_id", row["category_id"]),
            ",".join(body.get("tags") or []) if isinstance(body.get("tags"), list) else body.get("tags", row["tags"]),
            json_dumps(config), asset, thumb,
            require_int(body.get("sort_order", row["sort_order"]), "Urutan", minimum=0, maximum=9999),
            status, body.get("badge", row["badge"]), clock.iso(), frame_id,
        ),
    )
    log_activity(session, "ubah_frame", name, security.client_ip(request))
    return frame_dict(_frame_row(frame_id))


@router.post("/frames/{frame_id}/status")
async def set_frame_status(frame_id: int, request: Request) -> dict[str, Any]:
    session = guard(request)
    row = _frame_row(frame_id)
    body = await json_body(request)
    status = validate_status(body.get("status"), default=row["status"])
    if status == "publish" and row["kind"] in {"image", "overlay"} and not row["asset_path"]:
        raise bad_request("Frame belum punya berkas; unggah dulu sebelum publish.")
    db.execute("UPDATE frames SET status = ?, updated_at = ? WHERE id = ?", (status, clock.iso(), frame_id))
    log_activity(session, "status_frame", f"{row['name']} -> {status}", security.client_ip(request))
    return frame_dict(_frame_row(frame_id))


@router.delete("/frames/{frame_id}")
def delete_frame(frame_id: int, request: Request) -> dict[str, str]:
    session = guard(request)
    row = _frame_row(frame_id)
    db.execute("DELETE FROM frames WHERE id = ?", (frame_id,))
    maybe_delete_file(row["asset_path"])
    maybe_delete_file(row["thumb_path"])
    log_activity(session, "hapus_frame", row["name"], security.client_ip(request))
    return {"status": "dihapus"}


# --------------------------------------------------------------------------
# Stiker
# --------------------------------------------------------------------------
def _sticker_row(sticker_id: int):
    row = db.query_one(
        "SELECT s.*, c.slug AS category_slug FROM stickers s"
        " LEFT JOIN asset_categories c ON c.id = s.category_id WHERE s.id = ?",
        (sticker_id,),
    )
    if row is None:
        raise not_found("Stiker tidak ditemukan.")
    return row


@router.get("/stickers")
def admin_stickers(request: Request) -> dict[str, Any]:
    guard(request, csrf=False)
    rows = db.query_all(
        "SELECT s.*, c.slug AS category_slug FROM stickers s"
        " LEFT JOIN asset_categories c ON c.id = s.category_id ORDER BY s.sort_order, s.id"
    )
    return {"items": [sticker_dict(r) for r in rows]}


@router.post("/stickers")
async def create_sticker(request: Request) -> dict[str, Any]:
    session = guard(request)
    body = await json_body(request)
    name = require_text(body.get("name"), "Nama stiker", max_len=80)
    asset = body.get("asset")
    if not asset:
        raise bad_request("Stiker wajib punya berkas yang diunggah.")
    status = validate_status(body.get("status"))
    validate_publish_requirements(status=status, asset_path=asset, kind_label="Stiker")
    now = clock.iso()
    sticker_id = db.execute(
        "INSERT INTO stickers(name, category_id, tags, asset_path, thumb_path, sort_order, status,"
        " created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (
            name, body.get("category_id"),
            ",".join(body.get("tags") or []) if isinstance(body.get("tags"), list) else str(body.get("tags") or ""),
            asset, body.get("thumb") or asset,
            require_int(body.get("sort_order", 100), "Urutan", minimum=0, maximum=9999),
            status, now, now,
        ),
    )
    log_activity(session, "tambah_stiker", name, security.client_ip(request))
    return sticker_dict(_sticker_row(sticker_id))


@router.patch("/stickers/{sticker_id}")
async def update_sticker(sticker_id: int, request: Request) -> dict[str, Any]:
    session = guard(request)
    row = _sticker_row(sticker_id)
    body = await json_body(request)
    name = require_text(body.get("name", row["name"]), "Nama stiker", max_len=80)
    db.execute(
        "UPDATE stickers SET name = ?, category_id = ?, tags = ?, asset_path = ?, thumb_path = ?,"
        " sort_order = ?, status = ?, updated_at = ? WHERE id = ?",
        (
            name, body.get("category_id", row["category_id"]),
            ",".join(body.get("tags") or []) if isinstance(body.get("tags"), list) else body.get("tags", row["tags"]),
            body.get("asset", row["asset_path"]), body.get("thumb", row["thumb_path"]),
            require_int(body.get("sort_order", row["sort_order"]), "Urutan", minimum=0, maximum=9999),
            validate_status(body.get("status", row["status"])), clock.iso(), sticker_id,
        ),
    )
    log_activity(session, "ubah_stiker", name, security.client_ip(request))
    return sticker_dict(_sticker_row(sticker_id))


@router.delete("/stickers/{sticker_id}")
def delete_sticker(sticker_id: int, request: Request) -> dict[str, str]:
    session = guard(request)
    row = _sticker_row(sticker_id)
    db.execute("DELETE FROM stickers WHERE id = ?", (sticker_id,))
    maybe_delete_file(row["asset_path"])
    maybe_delete_file(row["thumb_path"])
    log_activity(session, "hapus_stiker", row["name"], security.client_ip(request))
    return {"status": "dihapus"}


# --------------------------------------------------------------------------
# Layout
# --------------------------------------------------------------------------
def _layout_row(layout_id: int):
    row = db.query_one("SELECT * FROM layouts WHERE id = ?", (layout_id,))
    if row is None:
        raise not_found("Layout tidak ditemukan.")
    return row


@router.get("/layouts")
def admin_layouts(request: Request) -> dict[str, Any]:
    guard(request, csrf=False)
    rows = db.query_all("SELECT * FROM layouts ORDER BY sort_order, id")
    return {"items": [layout_dict(r) for r in rows]}


@router.post("/layouts")
async def create_layout(request: Request) -> dict[str, Any]:
    session = guard(request)
    body = await json_body(request)
    name = require_text(body.get("name"), "Nama layout", max_len=80)
    width = require_int(body.get("width", 620), "Lebar kanvas", minimum=240, maximum=3000)
    height = require_int(body.get("height", 900), "Tinggi kanvas", minimum=240, maximum=4000)
    definition = validate_layout_definition(body.get("definition"), width, height)
    slug = unique_slug(body.get("slug") or name)
    status = validate_status(body.get("status"), default="draft")
    now = clock.iso()
    layout_id = db.execute(
        "INSERT INTO layouts(name, slug, category, slot_count, width, height, definition, thumb_path,"
        " status, sort_order, is_builtin, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?)",
        (
            name, slug, str(body.get("category") or "bebas"), len(definition["slots"]), width, height,
            json_dumps({"width": width, "height": height, **definition}),
            body.get("thumb") or None, status,
            require_int(body.get("sort_order", 300), "Urutan", minimum=0, maximum=9999), now, now,
        ),
    )
    log_activity(session, "tambah_layout", name, security.client_ip(request))
    return layout_dict(_layout_row(layout_id))


@router.patch("/layouts/{layout_id}")
async def update_layout(layout_id: int, request: Request) -> dict[str, Any]:
    session = guard(request)
    row = _layout_row(layout_id)
    body = await json_body(request)
    name = require_text(body.get("name", row["name"]), "Nama layout", max_len=80)
    width = require_int(body.get("width", row["width"]), "Lebar kanvas", minimum=240, maximum=3000)
    height = require_int(body.get("height", row["height"]), "Tinggi kanvas", minimum=240, maximum=4000)
    raw_definition = body.get("definition")
    if raw_definition is None:
        raw_definition = json.loads(row["definition"] or "{}")
    definition = validate_layout_definition(raw_definition, width, height)
    db.execute(
        "UPDATE layouts SET name = ?, category = ?, slot_count = ?, width = ?, height = ?, definition = ?,"
        " status = ?, sort_order = ?, updated_at = ? WHERE id = ?",
        (
            name, str(body.get("category", row["category"])), len(definition["slots"]), width, height,
            json_dumps({"width": width, "height": height, **definition}),
            validate_status(body.get("status", row["status"])),
            require_int(body.get("sort_order", row["sort_order"]), "Urutan", minimum=0, maximum=9999),
            clock.iso(), layout_id,
        ),
    )
    log_activity(session, "ubah_layout", name, security.client_ip(request))
    return layout_dict(_layout_row(layout_id))


@router.post("/layouts/{layout_id}/duplicate")
def duplicate_layout(layout_id: int, request: Request) -> dict[str, Any]:
    session = guard(request)
    row = _layout_row(layout_id)
    now = clock.iso()
    new_id = db.execute(
        "INSERT INTO layouts(name, slug, category, slot_count, width, height, definition, status,"
        " sort_order, is_builtin, created_at, updated_at) VALUES (?,?,?,?,?,?,?,'draft',?,0,?,?)",
        (
            f"{row['name']} (salinan)", unique_slug(f"{row['slug']}-salinan"), row["category"],
            row["slot_count"], row["width"], row["height"], row["definition"],
            int(row["sort_order"]) + 1, now, now,
        ),
    )
    log_activity(session, "duplikat_layout", row["name"], security.client_ip(request))
    return layout_dict(_layout_row(new_id))


@router.delete("/layouts/{layout_id}")
def delete_layout(layout_id: int, request: Request) -> dict[str, str]:
    session = guard(request)
    row = _layout_row(layout_id)
    if row["is_builtin"]:
        raise bad_request("Layout bawaan tidak bisa dihapus. Sembunyikan saja supaya tidak tampil ke pengguna.")
    db.execute("DELETE FROM layouts WHERE id = ?", (layout_id,))
    log_activity(session, "hapus_layout", row["name"], security.client_ip(request))
    return {"status": "dihapus"}


# --------------------------------------------------------------------------
# Font
# --------------------------------------------------------------------------
@router.get("/fonts")
def admin_fonts(request: Request) -> dict[str, Any]:
    guard(request, csrf=False)
    rows = db.query_all("SELECT * FROM fonts ORDER BY sort_order, id")
    return {"items": [font_dict(r) for r in rows]}


@router.post("/fonts")
async def create_font(request: Request) -> dict[str, Any]:
    session = guard(request)
    body = await json_body(request)
    name = require_text(body.get("name"), "Nama font", max_len=60)
    asset = body.get("asset")
    if not asset or not str(asset).endswith(".woff2"):
        raise bad_request("Font harus diunggah sebagai WOFF2 dulu.")
    status = validate_status(body.get("status"), default="publish")
    font_id = db.execute(
        "INSERT INTO fonts(name, family, category, asset_path, weight, status, sort_order, created_at)"
        " VALUES (?,?,?,?,?,?,?,?)",
        (
            name, require_text(body.get("family") or f"LS {name}", "Nama keluarga font", max_len=60),
            str(body.get("category") or "display"), asset, str(body.get("weight") or "400"), status,
            require_int(body.get("sort_order", 100), "Urutan", minimum=0, maximum=9999), clock.iso(),
        ),
    )
    log_activity(session, "tambah_font", name, security.client_ip(request))
    row = db.query_one("SELECT * FROM fonts WHERE id = ?", (font_id,))
    return font_dict(row)


@router.patch("/fonts/{font_id}")
async def update_font(font_id: int, request: Request) -> dict[str, Any]:
    session = guard(request)
    row = db.query_one("SELECT * FROM fonts WHERE id = ?", (font_id,))
    if row is None:
        raise not_found("Font tidak ditemukan.")
    body = await json_body(request)
    db.execute(
        "UPDATE fonts SET name = ?, family = ?, category = ?, status = ?, sort_order = ? WHERE id = ?",
        (
            require_text(body.get("name", row["name"]), "Nama font", max_len=60),
            str(body.get("family", row["family"])), str(body.get("category", row["category"])),
            validate_status(body.get("status", row["status"])),
            require_int(body.get("sort_order", row["sort_order"]), "Urutan", minimum=0, maximum=9999),
            font_id,
        ),
    )
    log_activity(session, "ubah_font", row["name"], security.client_ip(request))
    return font_dict(db.query_one("SELECT * FROM fonts WHERE id = ?", (font_id,)))


@router.delete("/fonts/{font_id}")
def delete_font(font_id: int, request: Request) -> dict[str, str]:
    session = guard(request)
    row = db.query_one("SELECT * FROM fonts WHERE id = ?", (font_id,))
    if row is None:
        raise not_found("Font tidak ditemukan.")
    db.execute("DELETE FROM fonts WHERE id = ?", (font_id,))
    maybe_delete_file(row["asset_path"])
    log_activity(session, "hapus_font", row["name"], security.client_ip(request))
    return {"status": "dihapus"}


# --------------------------------------------------------------------------
# Efek wajah
# --------------------------------------------------------------------------
@router.get("/face-effects")
def admin_face_effects(request: Request) -> dict[str, Any]:
    guard(request, csrf=False)
    rows = db.query_all("SELECT * FROM face_effects ORDER BY sort_order, id")
    return {"items": [face_effect_dict(r) for r in rows]}


@router.post("/face-effects")
async def create_face_effect(request: Request) -> dict[str, Any]:
    session = guard(request)
    body = await json_body(request)
    name = require_text(body.get("name"), "Nama efek", max_len=60)
    asset = body.get("asset")
    if not asset:
        raise bad_request("Efek wajah wajib punya berkas overlay.")
    effect_id = db.execute(
        "INSERT INTO face_effects(name, asset_path, thumb_path, anchor, scale, offset_x, offset_y,"
        " rotate_with_face, status, sort_order, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        (
            name, asset, body.get("thumb") or asset,
            require_choice(body.get("anchor", "face"), ANCHORS, "Titik jangkar"),
            require_float(body.get("scale", 1.0), "Skala", minimum=0.2, maximum=4.0),
            require_float(body.get("offset_x", 0.0), "Offset X", minimum=-2.0, maximum=2.0),
            require_float(body.get("offset_y", 0.0), "Offset Y", minimum=-2.0, maximum=2.0),
            1 if body.get("rotate_with_face", True) else 0,
            validate_status(body.get("status"), default="draft"),
            require_int(body.get("sort_order", 100), "Urutan", minimum=0, maximum=9999),
            clock.iso(),
        ),
    )
    log_activity(session, "tambah_efek_wajah", name, security.client_ip(request))
    return face_effect_dict(db.query_one("SELECT * FROM face_effects WHERE id = ?", (effect_id,)))


@router.patch("/face-effects/{effect_id}")
async def update_face_effect(effect_id: int, request: Request) -> dict[str, Any]:
    session = guard(request)
    row = db.query_one("SELECT * FROM face_effects WHERE id = ?", (effect_id,))
    if row is None:
        raise not_found("Efek wajah tidak ditemukan.")
    body = await json_body(request)
    db.execute(
        "UPDATE face_effects SET name = ?, anchor = ?, scale = ?, offset_x = ?, offset_y = ?,"
        " rotate_with_face = ?, status = ?, sort_order = ? WHERE id = ?",
        (
            require_text(body.get("name", row["name"]), "Nama efek", max_len=60),
            require_choice(body.get("anchor", row["anchor"]), ANCHORS, "Titik jangkar"),
            require_float(body.get("scale", row["scale"]), "Skala", minimum=0.2, maximum=4.0),
            require_float(body.get("offset_x", row["offset_x"]), "Offset X", minimum=-2.0, maximum=2.0),
            require_float(body.get("offset_y", row["offset_y"]), "Offset Y", minimum=-2.0, maximum=2.0),
            1 if body.get("rotate_with_face", bool(row["rotate_with_face"])) else 0,
            validate_status(body.get("status", row["status"])),
            require_int(body.get("sort_order", row["sort_order"]), "Urutan", minimum=0, maximum=9999),
            effect_id,
        ),
    )
    log_activity(session, "ubah_efek_wajah", row["name"], security.client_ip(request))
    return face_effect_dict(db.query_one("SELECT * FROM face_effects WHERE id = ?", (effect_id,)))


@router.delete("/face-effects/{effect_id}")
def delete_face_effect(effect_id: int, request: Request) -> dict[str, str]:
    session = guard(request)
    row = db.query_one("SELECT * FROM face_effects WHERE id = ?", (effect_id,))
    if row is None:
        raise not_found("Efek wajah tidak ditemukan.")
    db.execute("DELETE FROM face_effects WHERE id = ?", (effect_id,))
    maybe_delete_file(row["asset_path"])
    maybe_delete_file(row["thumb_path"])
    log_activity(session, "hapus_efek_wajah", row["name"], security.client_ip(request))
    return {"status": "dihapus"}


# --------------------------------------------------------------------------
# Kategori
# --------------------------------------------------------------------------
@router.get("/categories")
def admin_categories(request: Request) -> dict[str, Any]:
    guard(request, csrf=False)
    rows = db.query_all("SELECT * FROM asset_categories ORDER BY kind, sort_order, id")
    used = {
        "frame": {r["category_id"] for r in db.query_all("SELECT DISTINCT category_id FROM frames")},
        "sticker": {r["category_id"] for r in db.query_all("SELECT DISTINCT category_id FROM stickers")},
        "layout": set(),
        "font": set(),
    }
    items = []
    for row in rows:
        data = category_dict(row)
        data["used"] = row["id"] in used.get(row["kind"], set())
        items.append(data)
    return {"items": items}


@router.post("/categories")
async def create_category(request: Request) -> dict[str, Any]:
    session = guard(request)
    body = await json_body(request)
    kind = require_choice(body.get("kind"), CATEGORY_KINDS, "Jenis kategori")
    name = require_text(body.get("name"), "Nama kategori", max_len=60)
    slug = validate_slug(body.get("slug") or slugify(name))
    if db.query_one("SELECT id FROM asset_categories WHERE kind = ? AND slug = ?", (kind, slug)):
        raise bad_request("Kategori dengan slug itu sudah ada.")
    category_id = db.execute(
        "INSERT INTO asset_categories(kind, name, slug, sort_order, is_active, created_at) VALUES (?,?,?,?,1,?)",
        (kind, name, slug, require_int(body.get("sort_order", 100), "Urutan", minimum=0, maximum=9999), clock.iso()),
    )
    log_activity(session, "tambah_kategori", f"{kind}: {name}", security.client_ip(request))
    return category_dict(db.query_one("SELECT * FROM asset_categories WHERE id = ?", (category_id,)))


@router.patch("/categories/{category_id}")
async def update_category(category_id: int, request: Request) -> dict[str, Any]:
    session = guard(request)
    row = db.query_one("SELECT * FROM asset_categories WHERE id = ?", (category_id,))
    if row is None:
        raise not_found("Kategori tidak ditemukan.")
    body = await json_body(request)
    db.execute(
        "UPDATE asset_categories SET name = ?, sort_order = ?, is_active = ? WHERE id = ?",
        (
            require_text(body.get("name", row["name"]), "Nama kategori", max_len=60),
            require_int(body.get("sort_order", row["sort_order"]), "Urutan", minimum=0, maximum=9999),
            1 if body.get("is_active", bool(row["is_active"])) else 0,
            category_id,
        ),
    )
    log_activity(session, "ubah_kategori", row["name"], security.client_ip(request))
    return category_dict(db.query_one("SELECT * FROM asset_categories WHERE id = ?", (category_id,)))


@router.delete("/categories/{category_id}")
def delete_category(category_id: int, request: Request) -> dict[str, str]:
    session = guard(request)
    row = db.query_one("SELECT * FROM asset_categories WHERE id = ?", (category_id,))
    if row is None:
        raise not_found("Kategori tidak ditemukan.")
    in_use = (
        db.scalar("SELECT COUNT(*) FROM frames WHERE category_id = ?", (category_id,))
        or db.scalar("SELECT COUNT(*) FROM stickers WHERE category_id = ?", (category_id,))
    )
    if in_use:
        raise bad_request("Kategori masih dipakai aset. Pindahkan asetnya dulu.")
    db.execute("DELETE FROM asset_categories WHERE id = ?", (category_id,))
    log_activity(session, "hapus_kategori", row["name"], security.client_ip(request))
    return {"status": "dihapus"}


# --------------------------------------------------------------------------
# Pengumuman
# --------------------------------------------------------------------------
@router.get("/announcements")
def admin_announcements(request: Request) -> dict[str, Any]:
    guard(request, csrf=False)
    rows = db.query_all("SELECT * FROM announcements ORDER BY id DESC")
    return {"items": [announcement_dict(r) for r in rows]}


@router.post("/announcements")
async def create_announcement(request: Request) -> dict[str, Any]:
    session = guard(request)
    body = await json_body(request)
    text = require_text(body.get("text"), "Isi pengumuman", max_len=280)
    link_url = validate_optional_url(body.get("link_url"))
    announcement_id = db.execute(
        "INSERT INTO announcements(text, link_label, link_url, starts_at, ends_at, is_active, created_at)"
        " VALUES (?,?,?,?,?,?,?)",
        (
            text,
            require_text(body.get("link_label"), "Label tautan", max_len=40) if link_url and body.get("link_label") else None,
            link_url,
            body.get("starts_at") or None,
            body.get("ends_at") or None,
            1 if body.get("is_active", True) else 0,
            clock.iso(),
        ),
    )
    log_activity(session, "tambah_pengumuman", text[:80], security.client_ip(request))
    return announcement_dict(db.query_one("SELECT * FROM announcements WHERE id = ?", (announcement_id,)))


@router.patch("/announcements/{announcement_id}")
async def update_announcement(announcement_id: int, request: Request) -> dict[str, Any]:
    session = guard(request)
    row = db.query_one("SELECT * FROM announcements WHERE id = ?", (announcement_id,))
    if row is None:
        raise not_found("Pengumuman tidak ditemukan.")
    body = await json_body(request)
    db.execute(
        "UPDATE announcements SET text = ?, link_label = ?, link_url = ?, starts_at = ?, ends_at = ?,"
        " is_active = ? WHERE id = ?",
        (
            require_text(body.get("text", row["text"]), "Isi pengumuman", max_len=280),
            body.get("link_label", row["link_label"]) or None,
            validate_optional_url(body.get("link_url", row["link_url"])),
            body.get("starts_at", row["starts_at"]) or None,
            body.get("ends_at", row["ends_at"]) or None,
            1 if body.get("is_active", bool(row["is_active"])) else 0,
            announcement_id,
        ),
    )
    log_activity(session, "ubah_pengumuman", row["text"][:80], security.client_ip(request))
    return announcement_dict(db.query_one("SELECT * FROM announcements WHERE id = ?", (announcement_id,)))


@router.delete("/announcements/{announcement_id}")
def delete_announcement(announcement_id: int, request: Request) -> dict[str, str]:
    session = guard(request)
    db.execute("DELETE FROM announcements WHERE id = ?", (announcement_id,))
    log_activity(session, "hapus_pengumuman", str(announcement_id), security.client_ip(request))
    return {"status": "dihapus"}


# --------------------------------------------------------------------------
# Pesan kontak
# --------------------------------------------------------------------------
@router.get("/messages")
def admin_messages(request: Request, unread: bool = False) -> dict[str, Any]:
    guard(request, csrf=False)
    clause = "WHERE is_read = 0" if unread else ""
    rows = db.query_all(f"SELECT * FROM contact_messages {clause} ORDER BY id DESC LIMIT 200")
    return {
        "items": [message_dict(r) for r in rows],
        "unread": int(db.scalar("SELECT COUNT(*) FROM contact_messages WHERE is_read = 0") or 0),
    }


@router.post("/messages/{message_id}/read")
async def read_message(message_id: int, request: Request) -> dict[str, Any]:
    session = guard(request)
    body = await json_body(request)
    is_read = 1 if body.get("is_read", True) else 0
    db.execute("UPDATE contact_messages SET is_read = ? WHERE id = ?", (is_read, message_id))
    row = db.query_one("SELECT * FROM contact_messages WHERE id = ?", (message_id,))
    if row is None:
        raise not_found("Pesan tidak ditemukan.")
    log_activity(session, "baca_pesan", f"pesan #{message_id}", security.client_ip(request))
    return message_dict(row)


@router.delete("/messages/{message_id}")
def delete_message(message_id: int, request: Request) -> dict[str, str]:
    session = guard(request)
    db.execute("DELETE FROM contact_messages WHERE id = ?", (message_id,))
    log_activity(session, "hapus_pesan", f"pesan #{message_id}", security.client_ip(request))
    return {"status": "dihapus"}


# --------------------------------------------------------------------------
# Pengaturan
# --------------------------------------------------------------------------
@router.get("/settings")
def admin_settings(request: Request) -> dict[str, Any]:
    guard(request, csrf=False)
    values = appsettings.all_settings()
    return {
        "settings": values,
        "public": public_settings(),
        "limits": {
            "max_admin_asset_bytes": get_settings().max_admin_asset_bytes,
            "max_qr_file_bytes": get_settings().max_qr_file_bytes,
            "max_qr_storage_bytes": get_settings().max_qr_storage_bytes,
            "qr_rate_limit_per_hour": get_settings().qr_rate_limit_per_hour,
        },
    }


@router.patch("/settings")
async def update_settings(request: Request) -> dict[str, Any]:
    session = guard(request)
    body = await json_body(request)
    payload = body.get("settings") if isinstance(body.get("settings"), dict) else body
    values: dict[str, str] = {}

    text_keys = {"app_name", "tagline", "footer_note", "maintenance_message", "contact_notice"}
    bool_keys = {"face_effects_enabled", "maintenance_mode"}
    for key, value in payload.items():
        if key not in appsettings.EDITABLE:
            continue
        if key in text_keys:
            values[key] = require_text(value, key.replace("_", " ").title(), min_len=0 if key != "app_name" else 1, max_len=280)
        elif key in bool_keys:
            values[key] = "1" if value in (True, 1, "1", "true", "on") else "0"
        elif key == "primary_color":
            values[key] = require_hex(value, "Warna utama")
        elif key == "logo_mode_default":
            values[key] = require_choice(value, {"main", "alt", "text", "none"}, "Mode logo bawaan")
        elif key in {"logo_main", "logo_alt"}:
            values[key] = str(value or "")
        elif key in {"max_admin_asset_bytes", "max_qr_file_bytes"}:
            values[key] = str(require_int(value, key, minimum=100_000, maximum=20 * 1024 * 1024))

    if values:
        appsettings.set_many(values)
        log_activity(session, "ubah_pengaturan", ", ".join(values.keys()), security.client_ip(request))
    return {"settings": appsettings.all_settings(), "public": public_settings()}
