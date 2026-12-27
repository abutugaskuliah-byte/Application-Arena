"""API publik: konten yang sudah publish, pengumuman, pesan kontak."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Query, Request

from .. import appsettings, clock, db, security
from ..errors import ApiError, bad_request, not_found, too_many
from ..serializers import (
    announcement_dict,
    category_dict,
    face_effect_dict,
    font_dict,
    frame_dict,
    layout_dict,
    public_settings,
    sticker_dict,
)
from ..validation import (
    CONTACT_TOPICS,
    require_choice,
    require_email,
    require_text,
    validate_message_body,
)

router = APIRouter(prefix="/api/public", tags=["publik"])

MAX_PAGE_SIZE = 60


def _paginate(request: Request) -> tuple[int, int]:
    try:
        page = max(1, int(request.query_params.get("page", "1")))
        per_page = min(MAX_PAGE_SIZE, max(1, int(request.query_params.get("per_page", "24"))))
    except ValueError:
        raise bad_request("Parameter page/per_page harus angka.")
    return page, per_page


def _active_announcement() -> dict[str, Any] | None:
    now = clock.iso()
    row = db.query_one(
        "SELECT * FROM announcements WHERE is_active = 1"
        " AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at >= ?)"
        " ORDER BY id DESC LIMIT 1",
        (now, now),
    )
    return announcement_dict(row) if row else None


@router.get("/bootstrap")
def bootstrap() -> dict[str, Any]:
    settings = public_settings()
    # Hanya kategori yang punya aset publish, supaya pengguna tidak melihat
    # kategori kosong di galeri.
    used_ids = {
        (row["kind"], row["category_id"])
        for row in db.query_all(
            "SELECT 'frame' AS kind, category_id FROM frames WHERE status = 'publish' AND category_id IS NOT NULL"
            " UNION SELECT 'sticker', category_id FROM stickers WHERE status = 'publish' AND category_id IS NOT NULL"
        )
    }
    used_slugs = {
        (row["kind"], row["category"].lower())
        for row in db.query_all(
            "SELECT 'layout' AS kind, category FROM layouts WHERE status = 'publish'"
            " UNION SELECT 'font', category FROM fonts WHERE status = 'publish'"
        )
    }
    categories = [
        category_dict(row)
        for row in db.query_all(
            "SELECT * FROM asset_categories WHERE is_active = 1 ORDER BY kind, sort_order, id"
        )
        if (row["kind"], row["id"]) in used_ids or (row["kind"], row["slug"]) in used_slugs
    ]
    counts = {
        "frames": db.scalar("SELECT COUNT(*) FROM frames WHERE status = 'publish'") or 0,
        "stickers": db.scalar("SELECT COUNT(*) FROM stickers WHERE status = 'publish'") or 0,
        "layouts": db.scalar("SELECT COUNT(*) FROM layouts WHERE status = 'publish'") or 0,
    }
    return {
        "settings": settings,
        "announcement": _active_announcement(),
        "categories": categories,
        "counts": counts,
        "server_time": clock.iso(),
    }


@router.get("/layouts")
def list_layouts() -> dict[str, Any]:
    rows = db.query_all(
        "SELECT * FROM layouts WHERE status = 'publish' ORDER BY sort_order, id"
    )
    return {"items": [layout_dict(r) for r in rows]}


@router.get("/layouts/{slug}")
def get_layout(slug: str) -> dict[str, Any]:
    row = db.query_one("SELECT * FROM layouts WHERE slug = ? AND status = 'publish'", (slug,))
    if row is None:
        raise not_found("Layout tidak ditemukan atau belum dipublikasikan.")
    return layout_dict(row)


@router.get("/frames")
def list_frames(request: Request, kind: str | None = None, category: str | None = None, q: str | None = None) -> dict[str, Any]:
    page, per_page = _paginate(request)
    where = ["f.status = 'publish'"]
    params: list[Any] = []
    if kind:
        where.append("f.kind = ?")
        params.append(kind)
    if category and category != "semua":
        where.append("c.slug = ?")
        params.append(category)
    if q:
        where.append("(f.name LIKE ? OR f.tags LIKE ?)")
        params.extend([f"%{q}%", f"%{q}%"])
    clause = " AND ".join(where)
    total = db.scalar(
        f"SELECT COUNT(*) FROM frames f LEFT JOIN asset_categories c ON c.id = f.category_id WHERE {clause}",
        tuple(params),
    ) or 0
    rows = db.query_all(
        "SELECT f.*, c.slug AS category_slug FROM frames f"
        " LEFT JOIN asset_categories c ON c.id = f.category_id"
        f" WHERE {clause} ORDER BY f.sort_order, f.id LIMIT ? OFFSET ?",
        tuple(params + [per_page, (page - 1) * per_page]),
    )
    return {
        "items": [frame_dict(r) for r in rows],
        "page": page,
        "per_page": per_page,
        "total": total,
        "has_more": page * per_page < total,
    }


@router.get("/stickers")
def list_stickers(request: Request, category: str | None = None, q: str | None = None) -> dict[str, Any]:
    page, per_page = _paginate(request)
    where = ["s.status = 'publish'"]
    params: list[Any] = []
    if category and category != "semua":
        where.append("c.slug = ?")
        params.append(category)
    if q:
        where.append("(s.name LIKE ? OR s.tags LIKE ?)")
        params.extend([f"%{q}%", f"%{q}%"])
    clause = " AND ".join(where)
    total = db.scalar(
        f"SELECT COUNT(*) FROM stickers s LEFT JOIN asset_categories c ON c.id = s.category_id WHERE {clause}",
        tuple(params),
    ) or 0
    rows = db.query_all(
        "SELECT s.*, c.slug AS category_slug FROM stickers s"
        " LEFT JOIN asset_categories c ON c.id = s.category_id"
        f" WHERE {clause} ORDER BY s.sort_order, s.id LIMIT ? OFFSET ?",
        tuple(params + [per_page, (page - 1) * per_page]),
    )
    return {
        "items": [sticker_dict(r) for r in rows],
        "page": page,
        "per_page": per_page,
        "total": total,
        "has_more": page * per_page < total,
    }


@router.get("/fonts")
def list_fonts() -> dict[str, Any]:
    rows = db.query_all("SELECT * FROM fonts WHERE status = 'publish' ORDER BY sort_order, id")
    return {"items": [font_dict(r) for r in rows]}


@router.get("/face-effects")
def list_face_effects() -> dict[str, Any]:
    if appsettings.get("face_effects_enabled") != "1":
        return {"enabled": False, "items": []}
    rows = db.query_all(
        "SELECT * FROM face_effects WHERE status = 'publish' ORDER BY sort_order, id"
    )
    return {"enabled": True, "items": [face_effect_dict(r) for r in rows]}


@router.get("/announcements")
def list_announcements() -> dict[str, Any]:
    item = _active_announcement()
    return {"items": [item] if item else []}


@router.post("/usage")
async def track_usage(request: Request) -> dict[str, str]:
    """Hitungan pemakaian agregat (tanpa identitas pengguna)."""
    body = await request.json()
    if not isinstance(body, dict):
        raise bad_request("Permintaan tidak valid.")
    kind = body.get("type")
    asset_id = body.get("id")
    table = {"frame": "frames", "sticker": "stickers", "face_effect": "face_effects", "layout": "layouts"}.get(str(kind))
    if not table or not isinstance(asset_id, int):
        raise bad_request("Jenis aset tidak dikenal.")
    db.execute(f"UPDATE {table} SET usage_count = usage_count + 1 WHERE id = ?", (asset_id,))
    return {"status": "ok"}


@router.post("/contact")
async def submit_contact(request: Request) -> dict[str, str]:
    ip = security.client_ip(request)
    allowed, retry = security.rate_limit(f"contact:{security.ip_hash(ip)}", 3, 3600)
    if not allowed:
        raise too_many("Kamu sudah mengirim beberapa pesan. Coba lagi nanti, ya.", retry)

    try:
        body = await request.json()
    except Exception as exc:  # noqa: BLE001
        raise bad_request("Format pesan tidak valid.") from exc
    if not isinstance(body, dict):
        raise bad_request("Format pesan tidak valid.")

    # Honeypot: kolom tersembunyi yang hanya diisi bot.
    if str(body.get("website") or "").strip():
        return {"status": "terkirim"}

    name = require_text(body.get("name"), "Nama", min_len=2, max_len=80)
    email = require_email(body.get("email"))
    topic = require_choice(str(body.get("topic") or "pertanyaan").lower(), CONTACT_TOPICS, "Topik")
    message = validate_message_body(body.get("message"))

    recent = db.scalar(
        "SELECT COUNT(*) FROM contact_messages WHERE created_at >= ?", (clock.iso(clock.hours_from_now(-1)),)
    ) or 0
    if recent > 60:
        raise ApiError(429, "Pesan sedang padat. Coba lagi beberapa saat lagi.", "terlalu_banyak_permintaan")

    db.execute(
        "INSERT INTO contact_messages(name, email, topic, message, ip_hash, is_read, created_at)"
        " VALUES (?,?,?,?,?,0,?)",
        (name, email, topic, message, security.ip_hash(ip), clock.iso()),
    )
    return {"status": "terkirim"}
