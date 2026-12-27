"""Seed konten awal: kategori, layout, frame, stiker, font, efek wajah.

Semua aset berasal dari `backend/app/seed_assets` yang dibuat sendiri oleh
tools/make_seed_assets.py (bebas lisensi). Seed aman dijalankan berkali-kali.
"""
from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any

from . import appsettings, clock, db
from .config import get_settings
from .validation import json_dumps

SEED_VERSION = "2026-12-27"
SEED_PREFIX = "seed-"

FRAME_CATEGORIES = [
    ("warna", "Warna Polos", 10),
    ("gradasi", "Gradasi", 20),
    ("pola", "Pola & Motif", 30),
    ("gambar", "Frame Gambar", 40),
    ("overlay", "Overlay Transparan", 50),
]
STICKER_CATEGORIES = [
    ("hewan", "Hewan", 10),
    ("bunga", "Bunga", 20),
    ("bintang", "Bintang", 30),
    ("cinta", "Cinta", 40),
    ("pita", "Pita", 50),
    ("ikan", "Ikan", 60),
    ("permata", "Permata", 70),
    ("retro", "Retro", 80),
    ("ulang-tahun", "Ulang Tahun", 90),
    ("wisuda", "Wisuda", 100),
    ("pernikahan", "Pernikahan", 110),
    ("musiman", "Musiman", 120),
    ("kata-kata", "Kata-kata", 130),
]
LAYOUT_CATEGORIES = [
    ("strip", "Strip", 10),
    ("grid", "Grid", 20),
    ("polaroid", "Polaroid", 30),
    ("kolase", "Kolase", 40),
    ("bebas", "Bebas", 50),
]
FONT_CATEGORIES = [
    ("sans", "Sans", 10),
    ("serif", "Serif", 20),
    ("display", "Display", 30),
    ("mono", "Mono", 40),
]


# --------------------------------------------------------------------------
# Media
# --------------------------------------------------------------------------
def copy_seed_media() -> None:
    settings = get_settings()
    source_root = settings.base_dir / "seed_assets"
    if not source_root.exists():
        return
    for folder in ("stickers", "frames", "face_effects", "fonts"):
        src_dir = source_root / folder
        dst_dir = settings.media_dir / folder
        dst_dir.mkdir(parents=True, exist_ok=True)
        for path in sorted(src_dir.glob("*")):
            target = dst_dir / f"{SEED_PREFIX}{path.name}"
            if not target.exists():
                shutil.copyfile(path, target)
    thumb_src = source_root / "thumbs"
    if thumb_src.exists():
        for folder in ("stickers", "frames", "face_effects"):
            dst_dir = settings.media_dir / "thumbs" / folder
            dst_dir.mkdir(parents=True, exist_ok=True)
            for path in sorted((thumb_src / folder).glob("*")):
                target = dst_dir / f"{SEED_PREFIX}{path.name}"
                if not target.exists():
                    shutil.copyfile(path, target)
    _ensure_paper_texture()


def _ensure_paper_texture() -> None:
    """Tekstur kertas krem untuk frame gambar (dibuat lokal, bukan diunduh)."""
    settings = get_settings()
    target = settings.media_dir / "frames" / f"{SEED_PREFIX}kertas-krem.webp"
    if target.exists():
        return
    try:
        from PIL import Image, ImageDraw, ImageFilter
    except ImportError:  # pragma: no cover
        return
    w, h = 900, 1400
    img = Image.new("RGBA", (w, h), (253, 244, 231, 255))
    draw = ImageDraw.Draw(img)
    for i in range(0, h, 6):
        alpha = 10 + (i * 7) % 14
        draw.line([(0, i), (w, i)], fill=(214, 194, 168, alpha), width=1)
    import random

    rng = random.Random(7)
    for _ in range(2200):
        x, y = rng.randrange(w), rng.randrange(h)
        shade = rng.choice([(216, 200, 176), (240, 226, 206), (206, 188, 164)])
        draw.point((x, y), fill=shade + (60,))
    img = img.filter(ImageFilter.GaussianBlur(0.4))
    target.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(target, "WEBP", quality=82, method=5)
    thumb = img.copy()
    thumb.thumbnail((220, 220))
    thumb_dir = settings.media_dir / "thumbs" / "frames"
    thumb_dir.mkdir(parents=True, exist_ok=True)
    thumb.convert("RGB").save(thumb_dir / f"{SEED_PREFIX}kertas-krem.webp", "WEBP", quality=78)


def seed_asset_path(folder: str, name: str, extension: str = "webp") -> str:
    return f"{folder}/{SEED_PREFIX}{name}.{extension}"


def seed_thumb_path(folder: str, name: str) -> str:
    return f"thumbs/{folder}/{SEED_PREFIX}{name}.webp"


# --------------------------------------------------------------------------
# Definisi layout
# --------------------------------------------------------------------------
def _slot(idx: int, x: int, y: int, w: int, h: int, *, radius: int = 6, mask: str = "rounded", rotate: float = 0) -> dict[str, Any]:
    return {"id": f"s{idx}", "x": x, "y": y, "w": w, "h": h, "radius": radius, "rotate": rotate, "mask": mask}


def _strip_vertical(n: int, *, width: int = 620, margin: int = 40, gap: int = 16, ratio: float = 0.75, footer_h: int = 90) -> dict[str, Any]:
    sw = width - margin * 2
    sh = int(sw * ratio)
    height = margin + n * sh + (n - 1) * gap + footer_h + 34
    slots = [_slot(i + 1, margin, margin + i * (sh + gap), sw, sh) for i in range(n)]
    return {
        "width": width,
        "height": height,
        "definition": {
            "background": {"type": "solid", "color": "#FFF6EC"},
            "gap": gap,
            "slots": slots,
            "footer": {"x": margin, "y": height - footer_h - 12, "w": sw, "h": footer_h, "align": "center"},
        },
    }


def _strip_horizontal(n: int, *, height: int = 640, margin: int = 40, gap: int = 16, footer_h: int = 86) -> dict[str, Any]:
    slot_h = height - margin * 2 - footer_h
    total_w = 620 * n
    sw = (total_w - margin * 2 - gap * (n - 1)) // n
    slots = [_slot(i + 1, margin + i * (sw + gap), margin, sw, slot_h) for i in range(n)]
    return {
        "width": total_w,
        "height": height,
        "definition": {
            "background": {"type": "solid", "color": "#FFF6EC"},
            "gap": gap,
            "slots": slots,
            "footer": {"x": margin, "y": height - footer_h - 10, "w": total_w - margin * 2, "h": footer_h, "align": "center"},
        },
    }


def builtin_layouts() -> list[dict[str, Any]]:
    layouts: list[dict[str, Any]] = []

    def add(name: str, slug: str, category: str, width: int, height: int, definition: dict[str, Any], order: int) -> None:
        layouts.append(
            {
                "name": name, "slug": slug, "category": category, "width": width, "height": height,
                "definition": definition, "sort_order": order,
            }
        )

    add("Polaroid", "polaroid-1", "polaroid", 620, 760, {
        "background": {"type": "solid", "color": "#FFF6EC"}, "gap": 0,
        "slots": [_slot(1, 50, 46, 520, 520, radius=2, mask="rect")],
        "footer": {"x": 50, "y": 596, "w": 520, "h": 120, "align": "center"},
    }, 10)

    add("Persegi", "persegi-1", "polaroid", 620, 700, {
        "background": {"type": "solid", "color": "#FFF6EC"}, "gap": 0,
        "slots": [_slot(1, 40, 40, 540, 520, radius=10, mask="rounded")],
        "footer": {"x": 40, "y": 576, "w": 540, "h": 90, "align": "center"},
    }, 20)

    add("Portrait", "portrait-1", "strip", 700, 940, {
        "background": {"type": "solid", "color": "#FFF6EC"}, "gap": 0,
        "slots": [_slot(1, 50, 46, 600, 750, radius=8, mask="rounded")],
        "footer": {"x": 50, "y": 812, "w": 600, "h": 90, "align": "center"},
    }, 30)

    two = _strip_vertical(2)
    add("Strip 2 Foto", "strip-2-v", "strip", two["width"], two["height"], two["definition"], 40)
    two_h = _strip_horizontal(2, height=660)
    add("Strip 2 Mendatar", "strip-2-h", "strip", two_h["width"], two_h["height"], two_h["definition"], 50)

    three = _strip_vertical(3)
    add("Strip 3 Foto", "strip-3-v", "strip", three["width"], three["height"], three["definition"], 60)
    three_h = _strip_horizontal(3, height=660)
    add("Strip 3 Mendatar", "strip-3-h", "strip", three_h["width"], three_h["height"], three_h["definition"], 70)

    add("Tiga Tegak Besar", "tiga-tegak", "strip", 880, 1280, {
        "background": {"type": "solid", "color": "#FFF6EC"}, "gap": 20,
        "slots": [
            _slot(1, 60, 50, 760, 340, radius=10),
            _slot(2, 60, 410, 760, 340, radius=10),
            _slot(3, 60, 770, 760, 340, radius=10),
        ],
        "footer": {"x": 60, "y": 1140, "w": 760, "h": 90, "align": "center"},
    }, 80)

    four = _strip_vertical(4)
    add("Strip 4 Foto", "strip-4-v", "strip", four["width"], four["height"], four["definition"], 90)

    add("Grid 2 x 2", "grid-2x2", "grid", 960, 1120, {
        "background": {"type": "solid", "color": "#FFF6EC"}, "gap": 20,
        "slots": [
            _slot(1, 40, 40, 430, 410, radius=14),
            _slot(2, 490, 40, 430, 410, radius=14),
            _slot(3, 40, 470, 430, 410, radius=14),
            _slot(4, 490, 470, 430, 410, radius=14),
        ],
        "footer": {"x": 40, "y": 910, "w": 880, "h": 120, "align": "center"},
    }, 100)

    add("Grid 2 x 3", "grid-2x3", "grid", 840, 1200, {
        "background": {"type": "solid", "color": "#FFF6EC"}, "gap": 18,
        "slots": [
            _slot(1, 40, 40, 360, 300, radius=12),
            _slot(2, 440, 40, 360, 300, radius=12),
            _slot(3, 40, 358, 360, 300, radius=12),
            _slot(4, 440, 358, 360, 300, radius=12),
            _slot(5, 40, 676, 360, 300, radius=12),
            _slot(6, 440, 676, 360, 300, radius=12),
        ],
        "footer": {"x": 40, "y": 1010, "w": 760, "h": 130, "align": "center"},
    }, 110)

    add("Grid 3 x 2", "grid-3x2", "grid", 1280, 940, {
        "background": {"type": "solid", "color": "#FFF6EC"}, "gap": 18,
        "slots": [
            _slot(1, 40, 40, 390, 340, radius=12),
            _slot(2, 448, 40, 390, 340, radius=12),
            _slot(3, 856, 40, 390, 340, radius=12),
            _slot(4, 40, 398, 390, 340, radius=12),
            _slot(5, 448, 398, 390, 340, radius=12),
            _slot(6, 856, 398, 390, 340, radius=12),
        ],
        "footer": {"x": 40, "y": 770, "w": 1200, "h": 120, "align": "center"},
    }, 120)

    add("Triptych", "triptych", "grid", 1340, 720, {
        "background": {"type": "solid", "color": "#2A211C"}, "gap": 14,
        "slots": [
            _slot(1, 40, 40, 400, 540, radius=4, mask="rect"),
            _slot(2, 470, 40, 400, 540, radius=4, mask="rect"),
            _slot(3, 900, 40, 400, 540, radius=4, mask="rect"),
        ],
        "footer": {"x": 40, "y": 604, "w": 1260, "h": 80, "align": "center"},
    }, 130)

    add("Roll Film", "roll-film", "strip", 660, 1900, {
        "background": {"type": "solid", "color": "#241D19"}, "gap": 16,
        "slots": [
            _slot(1, 64, 44, 532, 400, radius=2, mask="rect"),
            _slot(2, 64, 460, 532, 400, radius=2, mask="rect"),
            _slot(3, 64, 876, 532, 400, radius=2, mask="rect"),
            _slot(4, 64, 1292, 532, 400, radius=2, mask="rect"),
        ],
        "footer": {"x": 64, "y": 1720, "w": 532, "h": 130, "align": "center"},
    }, 140)

    add("Struk Belanja", "receipt", "strip", 500, 1200, {
        "background": {"type": "solid", "color": "#FBF7F0"}, "gap": 22,
        "slots": [
            _slot(1, 42, 44, 416, 300, radius=0, mask="rect"),
            _slot(2, 42, 366, 416, 300, radius=0, mask="rect"),
            _slot(3, 42, 688, 416, 300, radius=0, mask="rect"),
        ],
        "footer": {"x": 42, "y": 1016, "w": 416, "h": 140, "align": "center"},
    }, 150)

    add("Kartu Pos", "kartu-pos", "kolase", 1040, 760, {
        "background": {"type": "solid", "color": "#FFF6EC"}, "gap": 16,
        "slots": [
            _slot(1, 40, 40, 610, 500, radius=10),
            _slot(2, 668, 40, 332, 242, radius=10),
            _slot(3, 668, 298, 332, 242, radius=10),
        ],
        "footer": {"x": 40, "y": 570, "w": 960, "h": 150, "align": "left"},
    }, 160)

    add("Majalah", "majalah", "kolase", 1040, 1040, {
        "background": {"type": "solid", "color": "#FFF6EC"}, "gap": 16,
        "slots": [
            _slot(1, 40, 40, 620, 610, radius=8),
            _slot(2, 676, 40, 324, 192, radius=8),
            _slot(3, 676, 248, 324, 192, radius=8),
            _slot(4, 676, 456, 324, 194, radius=8),
        ],
        "footer": {"x": 40, "y": 700, "w": 960, "h": 300, "align": "center"},
    }, 170)

    add("Kolase Hati", "kolase-hati", "kolase", 820, 820, {
        "background": {"type": "solid", "color": "#FFF6EC"}, "gap": 10,
        "slots": [
            _slot(1, 170, 150, 220, 220, radius=0, mask="heart", rotate=-8),
            _slot(2, 430, 150, 220, 220, radius=0, mask="heart", rotate=8),
            _slot(3, 300, 250, 220, 220, radius=0, mask="heart", rotate=0),
            _slot(4, 130, 300, 200, 200, radius=0, mask="heart", rotate=-12),
            _slot(5, 490, 300, 200, 200, radius=0, mask="heart", rotate=12),
            _slot(6, 300, 430, 220, 220, radius=0, mask="heart", rotate=0),
            _slot(7, 300, 300, 220, 220, radius=0, mask="heart", rotate=0),
        ],
        "footer": {"x": 60, "y": 690, "w": 700, "h": 100, "align": "center"},
    }, 180)

    add("Kolase Bintang", "kolase-bintang", "kolase", 820, 840, {
        "background": {"type": "solid", "color": "#2A211C"}, "gap": 10,
        "slots": [
            _slot(1, 300, 150, 220, 220, radius=0, mask="star", rotate=0),
            _slot(2, 300, 130, 220, 220, radius=0, mask="star", rotate=0),
            _slot(3, 110, 320, 210, 210, radius=0, mask="star", rotate=-10),
            _slot(4, 500, 320, 210, 210, radius=0, mask="star", rotate=10),
            _slot(5, 180, 520, 200, 200, radius=0, mask="star", rotate=-6),
            _slot(6, 440, 520, 200, 200, radius=0, mask="star", rotate=6),
        ],
        "footer": {"x": 60, "y": 730, "w": 700, "h": 90, "align": "center"},
    }, 190)

    # Layout bebas 1..8 slot
    for n in range(1, 9):
        cols = 1 if n == 1 else (2 if n <= 4 else 3)
        rows = (n + cols - 1) // cols
        margin, gap = 36, 14
        width = 620 if cols < 3 else 900
        sw = (width - margin * 2 - gap * (cols - 1)) // cols
        sh = int(sw * 0.78)
        height = margin + rows * sh + (rows - 1) * gap + 130
        slots = []
        for i in range(n):
            r, c = divmod(i, cols)
            slots.append(_slot(i + 1, margin + c * (sw + gap), margin + r * (sh + gap), sw, sh, radius=10))
        add(f"Bebas {n} Slot", f"bebas-{n}", "bebas", width, height, {
            "background": {"type": "solid", "color": "#FFF6EC"}, "gap": gap, "slots": slots,
            "footer": {"x": margin, "y": height - 116, "w": width - margin * 2, "h": 96, "align": "center"},
        }, 200 + n)

    return layouts


# --------------------------------------------------------------------------
# Frame
# --------------------------------------------------------------------------
def builtin_frames() -> list[dict[str, Any]]:
    frames: list[dict[str, Any]] = []

    def color(name: str, slug: str, hex_color: str, order: int, category: str = "warna", badge: str | None = None) -> None:
        frames.append({
            "name": name, "slug": slug, "kind": "color", "category": category, "sort_order": order,
            "badge": badge, "tags": "polos,warna",
            "config": {"color": hex_color, "background": hex_color, "border": {"width": 0, "color": "#3B2A23", "radius": 18, "style": "solid"}, "shadow": True},
        })

    color("Krem Hangat", "krem-hangat", "#FFF6EC", 10, badge="rekomendasi")
    color("Pink Lembut", "pink-lembut", "#F7C9C1", 20, badge="populer")
    color("Putih Bersih", "putih-bersih", "#FFFFFF", 30)
    color("Cokelat Tua", "cokelat-tua", "#3B2A23", 40)
    color("Mint Segar", "mint-segar", "#DDEFE4", 50)
    color("Kuning Mentega", "kuning-mentega", "#FBEBC8", 60)
    color("Biru Awan", "biru-awan", "#E3EDF7", 70)
    color("Merah Ceri", "merah-ceri", "#C9484F", 80, badge="musiman")

    gradients = [
        ("Gradasi Fajar", "gradasi-fajar", "#FBD3C4", "#FFF6EC", 160, 90),
        ("Strawberry Milk", "strawberry-milk", "#F7C9C1", "#FFF1F0", 135, 100, "populer"),
        ("Karamel", "karamel", "#C68B59", "#F6E3C5", 115, 110),
        ("Mint Soda", "mint-soda", "#BEE3D0", "#F5FBF7", 145, 120),
        ("Senja", "senja", "#F2B33D", "#E9827A", 200, 130),
        ("Kertas Tua", "kertas-tua", "#EFE0C8", "#FFF9F0", 90, 140),
    ]
    for name, slug, start, end, angle, order, *badge in gradients:
        frames.append({
            "name": name, "slug": slug, "kind": "gradient", "category": "gradasi", "sort_order": order,
            "badge": badge[0] if badge else None, "tags": "gradasi",
            "config": {
                "from": start, "to": end, "angle": angle, "background": end,
                "border": {"width": 0, "color": "#3B2A23", "radius": 18, "style": "solid"}, "shadow": True,
            },
        })

    patterns = [
        ("Polka Pink", "polka-pink", "polka", "#E9827A", "#FFF6EC", 150, "populer"),
        ("Hati Kecil", "hati-kecil", "hearts", "#E9827A", "#FFF1F0", 160),
        ("Bintang Malam", "bintang-malam", "stars", "#F2B33D", "#2A211C", 170),
        ("Papan Catur", "papan-catur", "checker", "#3B2A23", "#FFF6EC", 180),
        ("Gingham Merah", "gingham-merah", "gingham", "#D9534F", "#FFF6EC", 190, "musiman"),
        ("Sakura", "sakura", "sakura", "#F2A9B8", "#FFF7F5", 200),
        ("Jejak Kucing", "jejak-kucing", "paw", "#C99A72", "#FFF6EC", 210, "baru"),
        ("Pernikahan", "pernikahan", "wedding", "#C9A227", "#FFFAF0", 220, "musiman"),
        ("Wisuda", "wisuda", "graduation", "#2F4A6D", "#F2F6FB", 230, "musiman"),
        ("Ulang Tahun", "ulang-tahun", "birthday", "#F2B33D", "#FFF6EC", 240, "populer"),
        ("Natal", "natal", "christmas", "#2E7D5B", "#FFF7EF", 250, "musiman"),
        ("Halloween", "halloween", "halloween", "#E9827A", "#2A211C", 260, "musiman"),
        ("Ramadan", "ramadan", "ramadan", "#0F6B5C", "#F4F8F2", 270, "musiman"),
        ("Idulfitri", "idulfitri", "eid", "#0F6B5C", "#FBF6E9", 280, "musiman"),
        ("Valentine", "valentine", "valentine", "#E4576F", "#FFF1F0", 290, "musiman"),
        ("Y2K Kilau", "y2k-kilau", "y2k", "#9BB7E8", "#F4F8FF", 300, "baru"),
        ("Film Strip", "pola-film", "filmstrip", "#241D19", "#FFF6EC", 310),
        ("Ceri Manis", "ceri-manis", "cherry", "#C9484F", "#FFF6EC", 320),
        ("Coquette", "coquette", "coquette", "#E6A0AE", "#FFF4F6", 330, "baru"),
        ("Pita Merah", "pita-merah", "ribbon", "#D9534F", "#FFF6EC", 340),
        ("Kertas Sobek", "kertas-sobek", "tornpaper", "#C8B49A", "#FBF7F0", 350),
        ("Denim", "denim", "denim", "#4A6E9B", "#DCE7F3", 360),
        ("Kayu", "kayu", "wood", "#8A5A3B", "#F0DEC8", 370),
        ("Marmer", "marmer", "marble", "#B9AFA4", "#FAF7F3", 380),
        ("Confetti", "confetti", "confetti", "#E9827A", "#FFF6EC", 390, "populer"),
    ]
    for name, slug, key, ink, bg, order, *badge in patterns:
        frames.append({
            "name": name, "slug": slug, "kind": "pattern", "category": "pola", "sort_order": order,
            "badge": badge[0] if badge else None, "tags": f"pola,{key}",
            "config": {
                "pattern": key, "patternColor": ink, "background": bg, "scale": 100,
                "border": {"width": 0, "color": "#3B2A23", "radius": 18, "style": "solid"}, "shadow": True,
            },
        })

    image_frames = [
        ("Kertas Krem", "kertas-krem", "frames/kertas-krem", "image", "gambar", 400, None),
        ("Renda Krem", "renda-krem", "frames/renda-krem", "overlay", "overlay", 410, "baru"),
        ("Roll Film Gelap", "roll-film-gelap", "frames/roll-film-gelap", "overlay", "overlay", 420, "populer"),
        ("Bunga Sudut", "bunga-sudut", "frames/bunga-sudut", "overlay", "overlay", 430, None),
        ("Selotip Krem", "selotip-krem", "frames/selotip-krem", "overlay", "overlay", 440, None),
        ("Hati Tepi", "hati-tepi", "frames/hati-tepi", "overlay", "overlay", 450, "musiman"),
    ]
    for name, slug, folder_name, kind, category, order, badge in image_frames:
        asset_name = folder_name.split("/")[1]
        frames.append({
            "name": name, "slug": slug, "kind": kind, "category": category, "sort_order": order,
            "badge": badge, "tags": "gambar,overlay",
            "asset": seed_asset_path("frames", asset_name),
            "thumb": seed_thumb_path("frames", asset_name),
            "config": {
                "background": "#FFF6EC", "opacity": 1.0, "mode": "cover",
                "border": {"width": 0, "color": "#3B2A23", "radius": 18, "style": "solid"}, "shadow": True,
            },
        })
    return frames


# --------------------------------------------------------------------------
# Stiker
# --------------------------------------------------------------------------
def builtin_stickers() -> list[dict[str, Any]]:
    data = [
        ("Hati Manis", "hati-manis", "cinta", "cinta,hati", 10, "populer"),
        ("Bintang Kuning", "bintang-kuning", "bintang", "bintang", 20, None),
        ("Kelip Kilau", "kelip-kilau", "bintang", "bintang,kilau", 30, "populer"),
        ("Bunga Pink", "bunga-pink", "bunga", "bunga", 40, None),
        ("Ceri Manis", "ceri-manis", "musiman", "buah,musim", 50, None),
        ("Pita Pink", "pita-pink", "pita", "pita", 60, "baru"),
        ("Jejak Kucing", "jejak-kucing", "hewan", "kucing,hewan", 70, None),
        ("Ikan Biru", "ikan-biru", "ikan", "ikan", 80, None),
        ("Permata Biru", "permata-biru", "permata", "permata", 90, "baru"),
        ("Wajah Senyum", "wajah-senyum", "retro", "senyum,retro", 100, None),
        ("Matahari", "matahari", "musiman", "matahari,musim", 110, None),
        ("Bulan Sabit", "bulan-sabit", "bintang", "bulan,malam", 120, None),
        ("Awan Lembut", "awan-lembut", "musiman", "awan", 130, None),
        ("Daun Hijau", "daun-hijau", "bunga", "daun", 140, None),
        ("Nada Musik", "nada-musik", "retro", "musik", 150, None),
        ("Pelangi", "pelangi", "musiman", "pelangi,warna", 160, "populer"),
        ("Kata Yay", "kata-yay", "kata-kata", "kata,seru", 170, None),
        ("Kata Besties", "kata-besties", "kata-kata", "kata,teman", 180, "populer"),
        ("Kata Love", "kata-love", "cinta", "kata,cinta", 190, None),
        ("Kata HBD", "kata-hbd", "ulang-tahun", "kata,ulang tahun", 200, "musiman"),
    ]
    return [
        {
            "name": name, "slug": slug, "category": cat, "tags": tags, "sort_order": order, "badge": badge,
            "asset": seed_asset_path("stickers", slug), "thumb": seed_thumb_path("stickers", slug),
        }
        for name, slug, cat, tags, order, badge in data
    ]


def builtin_fonts() -> list[dict[str, Any]]:
    return [
        {"name": "Sans Rapi", "family": "LS Sans Rapi", "category": "sans", "file": "sans-rapi", "weight": "400", "order": 10},
        {"name": "Sans Tebal", "family": "LS Sans Tebal", "category": "sans", "file": "sans-tebal", "weight": "700", "order": 20},
        {"name": "Serif Klasik", "family": "LS Serif Klasik", "category": "serif", "file": "serif-klasik", "weight": "400", "order": 30},
        {"name": "Mono Ketik", "family": "LS Mono Ketik", "category": "mono", "file": "mono-ketik", "weight": "400", "order": 40},
    ]


def builtin_face_effects() -> list[dict[str, Any]]:
    data = [
        ("Kuping Kucing", "kuping-kucing", "head", 1.5, 0.0, -0.42, 10, "populer"),
        ("Mahkota", "mahkota", "forehead", 1.15, 0.0, -0.22, 20, None),
        ("Kacamata Hati", "kacamata-hati", "face", 1.0, 0.0, -0.02, 30, "populer"),
        ("Kelip", "kelip", "face", 1.4, 0.0, -0.05, 40, None),
        ("Perona Pipi", "perona-pipi", "face", 1.0, 0.0, 0.08, 50, "baru"),
        ("Mahkota Bunga", "mahkota-bunga", "head", 1.3, 0.0, -0.32, 60, None),
        ("Kuping Kelinci", "kuping-kelinci", "head", 1.3, 0.0, -0.5, 70, None),
        ("Kuping Anjing", "kuping-anak-anjing", "face", 1.45, 0.0, -0.06, 80, None),
        ("Kacamata Hitam", "kacamata-hitam", "face", 1.05, 0.0, 0.0, 90, None),
        ("Kumis Lucu", "kumis-lucu", "mouth", 0.9, 0.0, 0.04, 100, "baru"),
    ]
    return [
        {
            "name": name, "slug": slug, "anchor": anchor, "scale": scale, "offset_x": ox, "offset_y": oy,
            "order": order, "badge": badge,
            "asset": seed_asset_path("face_effects", slug), "thumb": seed_thumb_path("face_effects", slug),
        }
        for name, slug, anchor, scale, ox, oy, order, badge in data
    ]


# --------------------------------------------------------------------------
# Eksekusi seed
# --------------------------------------------------------------------------
def _category_id(kind: str, slug: str) -> int | None:
    row = db.query_one("SELECT id FROM asset_categories WHERE kind = ? AND slug = ?", (kind, slug))
    return int(row["id"]) if row else None


def seed_categories() -> None:
    groups = [
        ("frame", FRAME_CATEGORIES),
        ("sticker", STICKER_CATEGORIES),
        ("layout", LAYOUT_CATEGORIES),
        ("font", FONT_CATEGORIES),
    ]
    now = clock.iso()
    for kind, items in groups:
        for slug, name, order in items:
            existing = _category_id(kind, slug)
            if existing is None:
                db.execute(
                    "INSERT INTO asset_categories(kind, name, slug, sort_order, is_active, created_at)"
                    " VALUES (?,?,?,?,1,?)",
                    (kind, name, slug, order, now),
                )


def seed_layouts() -> None:
    now = clock.iso()
    for item in builtin_layouts():
        existing = db.query_one("SELECT id FROM layouts WHERE slug = ?", (item["slug"],))
        definition = json_dumps({"width": item["width"], "height": item["height"], **item["definition"]})
        if existing:
            db.execute(
                "UPDATE layouts SET name = ?, category = ?, slot_count = ?, width = ?, height = ?,"
                " definition = ?, sort_order = ?, is_builtin = 1, status = 'publish', updated_at = ?"
                " WHERE id = ?",
                (
                    item["name"], item["category"], len(item["definition"]["slots"]), item["width"],
                    item["height"], definition, item["sort_order"], now, existing["id"],
                ),
            )
        else:
            db.execute(
                "INSERT INTO layouts(name, slug, category, slot_count, width, height, definition, status,"
                " sort_order, is_builtin, created_at, updated_at) VALUES (?,?,?,?,?,?,?,'publish',?,1,?,?)",
                (
                    item["name"], item["slug"], item["category"], len(item["definition"]["slots"]),
                    item["width"], item["height"], definition, item["sort_order"], now, now,
                ),
            )


def seed_frames() -> None:
    now = clock.iso()
    for item in builtin_frames():
        if db.query_one("SELECT id FROM frames WHERE name = ?", (item["name"],)):
            continue
        db.execute(
            "INSERT INTO frames(name, kind, category_id, tags, config, asset_path, thumb_path, sort_order,"
            " status, badge, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,'publish',?,?,?)",
            (
                item["name"], item["kind"], _category_id("frame", item["category"]), item.get("tags", ""),
                json_dumps(item["config"]), item.get("asset"), item.get("thumb"), item["sort_order"],
                item.get("badge"), now, now,
            ),
        )


def seed_stickers() -> None:
    now = clock.iso()
    for item in builtin_stickers():
        if db.query_one("SELECT id FROM stickers WHERE name = ?", (item["name"],)):
            continue
        db.execute(
            "INSERT INTO stickers(name, category_id, tags, asset_path, thumb_path, sort_order, status,"
            " created_at, updated_at) VALUES (?,?,?,?,?,?,'publish',?,?)",
            (
                item["name"], _category_id("sticker", item["category"]), item["tags"], item["asset"],
                item["thumb"], item["sort_order"], now, now,
            ),
        )


def seed_fonts() -> None:
    now = clock.iso()
    for item in builtin_fonts():
        if db.query_one("SELECT id FROM fonts WHERE name = ?", (item["name"],)):
            continue
        db.execute(
            "INSERT INTO fonts(name, family, category, asset_path, weight, status, sort_order, created_at)"
            " VALUES (?,?,?,?,?,'publish',?,?)",
            (
                item["name"], item["family"], item["category"],
                seed_asset_path("fonts", item["file"], "woff2"),
                item["weight"], item["order"], now,
            ),
        )


def seed_face_effects() -> None:
    now = clock.iso()
    for item in builtin_face_effects():
        if db.query_one("SELECT id FROM face_effects WHERE name = ?", (item["name"],)):
            continue
        db.execute(
            "INSERT INTO face_effects(name, asset_path, thumb_path, anchor, scale, offset_x, offset_y,"
            " rotate_with_face, status, sort_order, created_at) VALUES (?,?,?,?,?,?,?,1,'publish',?,?)",
            (
                item["name"], item["asset"], item["thumb"], item["anchor"], item["scale"],
                item["offset_x"], item["offset_y"], item["order"], now,
            ),
        )


def seed_announcement() -> None:
    if db.query_one("SELECT id FROM announcements LIMIT 1"):
        return
    now = clock.now()
    db.execute(
        "INSERT INTO announcements(text, link_label, link_url, starts_at, ends_at, is_active, created_at)"
        " VALUES (?,?,?,?,?,1,?)",
        (
            "Baru: 7 layout kolase hati, 20 stiker buatan sendiri, dan efek wajah. Semua tetap tanpa akun.",
            "Coba Booth Mode",
            "/booth",
            clock.iso(now),
            clock.iso(clock.hours_from_now(24 * 120)),
            clock.iso(now),
        ),
    )


def seed_all() -> None:
    copy_seed_media()
    seed_categories()
    seed_layouts()
    if appsettings.get("seed_version") == SEED_VERSION:
        return
    seed_frames()
    seed_stickers()
    seed_fonts()
    seed_face_effects()
    seed_announcement()
    appsettings.set_value("seed_version", SEED_VERSION)
