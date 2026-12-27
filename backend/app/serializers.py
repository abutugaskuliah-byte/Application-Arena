"""Konversi baris database menjadi bentuk JSON yang dipakai frontend."""
from __future__ import annotations

import json
from typing import Any

from . import appsettings


def _json(value: str | None, default: Any) -> Any:
    if not value:
        return default
    try:
        return json.loads(value)
    except json.JSONDecodeError:
        return default


def media_url(path: str | None) -> str | None:
    if not path:
        return None
    return f"/media/{path.lstrip('/')}"


def category_dict(row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "kind": row["kind"],
        "name": row["name"],
        "slug": row["slug"],
        "sort_order": row["sort_order"],
        "is_active": bool(row["is_active"]),
    }


def frame_dict(row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "kind": row["kind"],
        "category_id": row["category_id"],
        "category": row["category_slug"] if "category_slug" in row.keys() else None,
        "tags": [t for t in (row["tags"] or "").split(",") if t],
        "config": _json(row["config"], {}),
        "asset": media_url(row["asset_path"]),
        "thumb": media_url(row["thumb_path"]),
        "status": row["status"],
        "badge": row["badge"],
        "sort_order": row["sort_order"],
        "usage_count": row["usage_count"],
    }


def sticker_dict(row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "category_id": row["category_id"],
        "category": row["category_slug"] if "category_slug" in row.keys() else None,
        "tags": [t for t in (row["tags"] or "").split(",") if t],
        "asset": media_url(row["asset_path"]),
        "thumb": media_url(row["thumb_path"]),
        "status": row["status"],
        "sort_order": row["sort_order"],
        "usage_count": row["usage_count"],
    }


def layout_dict(row, *, include_definition: bool = True) -> dict[str, Any]:
    definition = _json(row["definition"], {})
    data = {
        "id": row["id"],
        "name": row["name"],
        "slug": row["slug"],
        "category": row["category"],
        "slot_count": row["slot_count"],
        "width": row["width"],
        "height": row["height"],
        "status": row["status"],
        "sort_order": row["sort_order"],
        "is_builtin": bool(row["is_builtin"]),
        "thumb": media_url(row["thumb_path"]),
    }
    if include_definition:
        data["definition"] = definition
        slots = definition.get("slots", [])
        data["slot_count"] = len(slots) if slots else row["slot_count"]
    return data


def font_dict(row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "family": row["family"],
        "category": row["category"],
        "asset": media_url(row["asset_path"]),
        "weight": row["weight"],
        "status": row["status"],
        "sort_order": row["sort_order"],
    }


def face_effect_dict(row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "asset": media_url(row["asset_path"]),
        "thumb": media_url(row["thumb_path"]),
        "anchor": row["anchor"],
        "scale": row["scale"],
        "offset_x": row["offset_x"],
        "offset_y": row["offset_y"],
        "rotate_with_face": bool(row["rotate_with_face"]),
        "status": row["status"],
        "sort_order": row["sort_order"],
    }


def announcement_dict(row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "text": row["text"],
        "link_label": row["link_label"],
        "link_url": row["link_url"],
        "starts_at": row["starts_at"],
        "ends_at": row["ends_at"],
        "is_active": bool(row["is_active"]),
    }


def message_dict(row, *, include_body: bool = True) -> dict[str, Any]:
    data = {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "topic": row["topic"],
        "is_read": bool(row["is_read"]),
        "created_at": row["created_at"],
    }
    if include_body:
        data["message"] = row["message"]
    return data


def public_settings() -> dict[str, Any]:
    values = appsettings.all_settings()
    return {
        "app_name": values["app_name"],
        "tagline": values["tagline"],
        "primary_color": values["primary_color"],
        "logo_main": media_url(values["logo_main"]) if values.get("logo_main") else None,
        "logo_alt": media_url(values["logo_alt"]) if values.get("logo_alt") else None,
        "logo_mode_default": values["logo_mode_default"],
        "footer_note": values["footer_note"],
        "face_effects_enabled": values["face_effects_enabled"] == "1",
        "maintenance_mode": values["maintenance_mode"] == "1",
        "maintenance_message": values["maintenance_message"],
        "contact_notice": values["contact_notice"],
        "max_admin_asset_bytes": int(values["max_admin_asset_bytes"]),
        "max_qr_file_bytes": int(values["max_qr_file_bytes"]),
        "qr_ttl_hours": 24,
    }
