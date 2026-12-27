"""Validasi input di sisi server (frontend tidak boleh jadi satu-satunya penjaga)."""
from __future__ import annotations

import json
import re
from typing import Any

from .errors import bad_request

HEX_COLOR = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[a-zA-Z]{2,}$")

FRAME_KINDS = {"color", "gradient", "pattern", "image", "overlay"}
ASSET_STATUS = {"draft", "publish", "hidden"}
MASK_SHAPES = {"rect", "rounded", "circle", "oval", "heart", "star"}
ANCHORS = {"left_eye", "right_eye", "nose", "mouth", "forehead", "head", "face"}
CATEGORY_KINDS = {"frame", "sticker", "layout", "font"}
CONTACT_TOPICS = {"pertanyaan", "masukan", "laporan", "kerja sama", "lainnya"}

PATTERN_KEYS = {
    "polka", "hearts", "stars", "checker", "gingham", "sakura", "paw", "wedding",
    "graduation", "birthday", "christmas", "halloween", "ramadan", "eid",
    "valentine", "y2k", "filmstrip", "cherry", "coquette", "ribbon", "tornpaper",
    "denim", "wood", "marble", "confetti",
}

MAX_LAYOUT_SLOTS = 8


def require_text(value: Any, field: str, *, min_len: int = 1, max_len: int = 120) -> str:
    if not isinstance(value, str):
        raise bad_request(f"{field} harus berupa teks.")
    text = value.strip()
    if len(text) < min_len:
        raise bad_request(f"{field} wajib diisi.")
    if len(text) > max_len:
        raise bad_request(f"{field} maksimal {max_len} karakter.")
    return text


def optional_text(value: Any, field: str, *, max_len: int = 500) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise bad_request(f"{field} harus berupa teks.")
    text = value.strip()
    if not text:
        return None
    if len(text) > max_len:
        raise bad_request(f"{field} maksimal {max_len} karakter.")
    return text


def require_choice(value: Any, choices: set[str], field: str) -> str:
    if value not in choices:
        opsi = ", ".join(sorted(choices))
        raise bad_request(f"{field} harus salah satu dari: {opsi}.")
    return str(value)


def require_hex(value: Any, field: str, default: str | None = None) -> str:
    if value in (None, "") and default is not None:
        return default
    if not isinstance(value, str) or not HEX_COLOR.match(value.strip()):
        raise bad_request(f"{field} harus warna hex, contoh #FFF6EC.")
    return value.strip()


def require_int(value: Any, field: str, *, minimum: int, maximum: int) -> int:
    try:
        number = int(value)
    except (TypeError, ValueError) as exc:
        raise bad_request(f"{field} harus berupa angka.") from exc
    if not minimum <= number <= maximum:
        raise bad_request(f"{field} harus antara {minimum} dan {maximum}.")
    return number


def require_float(value: Any, field: str, *, minimum: float, maximum: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError) as exc:
        raise bad_request(f"{field} harus berupa angka.") from exc
    if not minimum <= number <= maximum:
        raise bad_request(f"{field} harus antara {minimum} dan {maximum}.")
    return number


def require_email(value: Any, field: str = "Email") -> str:
    if not isinstance(value, str) or not EMAIL.match(value.strip()):
        raise bad_request(f"{field} tidak valid.")
    email = value.strip()
    if len(email) > 180:
        raise bad_request(f"{field} terlalu panjang.")
    return email.lower()


def validate_layout_definition(definition: Any, width: int, height: int) -> dict[str, Any]:
    """Validasi JSON layout yang nanti digambar oleh renderer Canvas."""
    if isinstance(definition, str):
        try:
            definition = json.loads(definition)
        except json.JSONDecodeError as exc:
            raise bad_request("Definisi layout bukan JSON valid.") from exc
    if not isinstance(definition, dict):
        raise bad_request("Definisi layout harus berupa objek JSON.")

    slots = definition.get("slots")
    if not isinstance(slots, list) or not (1 <= len(slots) <= MAX_LAYOUT_SLOTS):
        raise bad_request(f"Layout harus punya 1 sampai {MAX_LAYOUT_SLOTS} slot.")

    clean_slots: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for index, raw in enumerate(slots):
        if not isinstance(raw, dict):
            raise bad_request(f"Slot {index + 1} tidak valid.")
        slot_id = str(raw.get("id") or f"s{index + 1}")
        if slot_id in seen_ids:
            raise bad_request("ID slot tidak boleh kembar.")
        seen_ids.add(slot_id)
        x = require_int(raw.get("x"), f"Posisi X slot {index + 1}", minimum=0, maximum=width)
        y = require_int(raw.get("y"), f"Posisi Y slot {index + 1}", minimum=0, maximum=height)
        w = require_int(raw.get("w"), f"Lebar slot {index + 1}", minimum=40, maximum=width)
        h = require_int(raw.get("h"), f"Tinggi slot {index + 1}", minimum=40, maximum=height)
        if x + w > width + 1 or y + h > height + 1:
            raise bad_request(f"Slot {index + 1} keluar dari kanvas layout.")
        mask = raw.get("mask", "rect")
        if mask not in MASK_SHAPES:
            raise bad_request(f"Bentuk mask slot {index + 1} tidak dikenal.")
        clean_slots.append(
            {
                "id": slot_id,
                "x": x,
                "y": y,
                "w": w,
                "h": h,
                "radius": require_int(raw.get("radius", 0), f"Radius slot {index + 1}", minimum=0, maximum=min(w, h) // 2),
                "rotate": require_float(raw.get("rotate", 0), f"Rotasi slot {index + 1}", minimum=-45, maximum=45),
                "mask": mask,
            }
        )

    background = definition.get("background") or {"type": "solid", "color": "#FFF6EC"}
    if not isinstance(background, dict):
        raise bad_request("Latar layout tidak valid.")
    clean_background: dict[str, Any] = {"type": background.get("type", "solid")}
    if clean_background["type"] not in {"solid", "transparent"}:
        raise bad_request("Tipe latar layout harus solid atau transparent.")
    clean_background["color"] = require_hex(background.get("color", "#FFF6EC"), "Warna latar layout")

    footer = definition.get("footer")
    clean_footer = None
    if isinstance(footer, dict):
        clean_footer = {
            "x": require_int(footer.get("x", 0), "Footer X", minimum=0, maximum=width),
            "y": require_int(footer.get("y", height - 90), "Footer Y", minimum=0, maximum=height),
            "w": require_int(footer.get("w", width), "Footer lebar", minimum=40, maximum=width),
            "h": require_int(footer.get("h", 90), "Footer tinggi", minimum=24, maximum=height),
            "align": footer.get("align", "center")
            if footer.get("align") in {"left", "center", "right"}
            else "center",
        }

    return {
        "background": clean_background,
        "slots": clean_slots,
        "footer": clean_footer,
        "gap": require_int(definition.get("gap", 14), "Jarak antar slot", minimum=0, maximum=80),
    }


def validate_frame_config(kind: str, config: Any) -> dict[str, Any]:
    if isinstance(config, str):
        try:
            config = json.loads(config or "{}")
        except json.JSONDecodeError as exc:
            raise bad_request("Konfigurasi frame bukan JSON valid.") from exc
    if config is None:
        config = {}
    if not isinstance(config, dict):
        raise bad_request("Konfigurasi frame tidak valid.")

    clean: dict[str, Any] = {
        "background": require_hex(config.get("background", "#FFF6EC"), "Warna latar frame"),
        "border": {
            "width": require_int(
                (config.get("border") or {}).get("width", 0), "Ketebalan bingkai", minimum=0, maximum=80
            ),
            "color": require_hex((config.get("border") or {}).get("color", "#3B2A23"), "Warna bingkai"),
            "radius": require_int(
                (config.get("border") or {}).get("radius", 18), "Radius bingkai", minimum=0, maximum=120
            ),
            "style": (config.get("border") or {}).get("style", "solid"),
        },
        "shadow": bool(config.get("shadow", True)),
    }
    if clean["border"]["style"] not in {"solid", "dashed", "dotted", "double"}:
        raise bad_request("Gaya bingkai harus solid, dashed, dotted, atau double.")

    if kind == "color":
        clean["color"] = require_hex(config.get("color", "#FFF6EC"), "Warna frame")
    elif kind == "gradient":
        clean["from"] = require_hex(config.get("from", "#F7C9C1"), "Warna awal gradasi")
        clean["to"] = require_hex(config.get("to", "#FFF6EC"), "Warna akhir gradasi")
        clean["angle"] = require_int(config.get("angle", 160), "Arah gradasi", minimum=0, maximum=360)
    elif kind == "pattern":
        key = config.get("pattern") or "polka"
        if key not in PATTERN_KEYS:
            raise bad_request("Pola frame tidak dikenal.")
        clean["pattern"] = key
        clean["patternColor"] = require_hex(config.get("patternColor", "#E9827A"), "Warna pola")
        clean["scale"] = require_int(config.get("scale", 100), "Skala pola", minimum=40, maximum=220)
    elif kind in {"image", "overlay"}:
        mode = config.get("mode") or ("cover" if kind == "image" else "contain")
        clean["mode"] = mode if mode in {"cover", "contain", "stretch"} else "cover"
        clean["opacity"] = require_float(config.get("opacity", 1.0), "Opasitas frame", minimum=0.0, maximum=1.0)
        if "offsetX" in config:
            clean["offsetX"] = require_float(config.get("offsetX"), "Geser horizontal", minimum=-1.0, maximum=1.0)
        if "offsetY" in config:
            clean["offsetY"] = require_float(config.get("offsetY"), "Geser vertikal", minimum=-1.0, maximum=1.0)
        if "rotate" in config:
            clean["rotate"] = require_int(config.get("rotate"), "Rotasi frame", minimum=-180, maximum=180)
    return clean


def validate_status(value: Any, *, default: str = "draft") -> str:
    if value in (None, ""):
        return default
    return require_choice(value, ASSET_STATUS, "Status")


def validate_publish_requirements(*, status: str, asset_path: str | None, kind_label: str) -> None:
    """Aturan publish: aset wajib ada berkasnya."""
    if status == "publish" and not asset_path:
        raise bad_request(f"{kind_label} belum punya berkas; unggah dulu sebelum publish.")


def validate_slug(value: Any, field: str = "Slug") -> str:
    if not isinstance(value, str) or not SLUG.match(value.strip()):
        raise bad_request(f"{field} hanya boleh huruf kecil, angka, dan tanda hubung.")
    return value.strip()


def validate_message_body(value: Any) -> str:
    text = require_text(value, "Pesan", min_len=10, max_len=2000)
    if len(text.split()) < 3:
        raise bad_request("Pesan terlalu pendek, tulis minimal beberapa kata.")
    return text


def validate_optional_url(value: Any, field: str = "Tautan") -> str | None:
    if value in (None, ""):
        return None
    if not isinstance(value, str) or len(value) > 500:
        raise bad_request(f"{field} tidak valid.")
    url = value.strip()
    if not re.match(r"^https?://[^\s]+$", url):
        raise bad_request(f"{field} harus diawali http:// atau https://.")
    return url


def json_dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
