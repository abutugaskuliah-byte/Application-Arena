#!/usr/bin/env python3
"""Pembuat aset seed LensaStrip.

Semua bentuk digambar sendiri memakai Pillow (tidak mengambil gambar dari
internet), jadi bebas lisensi. Hasilnya kecil: stiker WebP transparan, frame
overlay WebP, efek wajah, dan font WOFF2 hasil subset.

Jalankan:  python3 tools/make_seed_assets.py
"""
from __future__ import annotations

import math
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "backend" / "app" / "seed_assets"
SS = 4  # supersampling
FONT_DIR = Path("/usr/share/fonts/truetype/dejavu")

BROWN = (59, 42, 35, 255)
PINK = (233, 130, 122, 255)
PINK_SOFT = (247, 201, 193, 255)
CREAM = (255, 246, 236, 255)
MINT = (123, 196, 164, 255)
BUTTER = (242, 179, 61, 255)
BLUSH = (233, 130, 122, 160)
WHITE = (255, 255, 255, 255)


def canvas(size: int) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGBA", (size * SS, size * SS), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def finish(img: Image.Image, size: int) -> Image.Image:
    return img.resize((size, size), Image.LANCZOS)


def heart_points(cx: float, cy: float, r: float, steps: int = 120) -> list[tuple[float, float]]:
    pts = []
    for i in range(steps):
        t = 2 * math.pi * i / steps
        x = 16 * math.sin(t) ** 3
        y = -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))
        pts.append((cx + x * r / 16, cy + y * r / 16))
    return pts


def star_points(cx: float, cy: float, outer: float, inner: float, points: int = 5, rot: float = -math.pi / 2):
    pts = []
    for i in range(points * 2):
        r = outer if i % 2 == 0 else inner
        a = rot + i * math.pi / points
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def sparkle_points(cx: float, cy: float, r: float) -> list[tuple[float, float]]:
    k = r * 0.28
    return [
        (cx, cy - r), (cx + k, cy - k), (cx + r, cy), (cx + k, cy + k),
        (cx, cy + r), (cx - k, cy + k), (cx - r, cy), (cx - k, cy - k),
    ]


# --------------------------------------------------------------------------
# Stiker
# --------------------------------------------------------------------------
def sticker_heart(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    d.polygon(heart_points(s * 0.5, s * 0.52, s * 0.42), fill=PINK)
    d.polygon(heart_points(s * 0.5, s * 0.52, s * 0.34), fill=(244, 158, 150, 255))
    d.ellipse([s * 0.28, s * 0.26, s * 0.40, s * 0.36], fill=(255, 255, 255, 120))
    return finish(img, size)


def sticker_star(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    d.polygon(star_points(s * 0.5, s * 0.52, s * 0.44, s * 0.19), fill=BUTTER)
    d.polygon(star_points(s * 0.5, s * 0.52, s * 0.30, s * 0.13), fill=(250, 205, 110, 255))
    return finish(img, size)


def sticker_sparkle(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    d.polygon(sparkle_points(s * 0.5, s * 0.5, s * 0.46), fill=(255, 226, 160, 255))
    d.polygon(sparkle_points(s * 0.28, s * 0.26, s * 0.10), fill=WHITE)
    d.polygon(sparkle_points(s * 0.74, s * 0.72, s * 0.08), fill=WHITE)
    return finish(img, size)


def sticker_flower(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    cx, cy = s * 0.5, s * 0.5
    for i in range(6):
        a = i * math.pi / 3
        px, py = cx + math.cos(a) * s * 0.2, cy + math.sin(a) * s * 0.2
        d.ellipse([px - s * 0.16, py - s * 0.16, px + s * 0.16, py + s * 0.16], fill=PINK_SOFT)
    d.ellipse([cx - s * 0.13, cy - s * 0.13, cx + s * 0.13, cy + s * 0.13], fill=BUTTER)
    d.ellipse([cx - s * 0.05, cy - s * 0.05, cx + s * 0.05, cy + s * 0.05], fill=BROWN)
    return finish(img, size)


def sticker_cherry(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    d.arc([s * 0.30, s * 0.18, s * 0.72, s * 0.60], start=200, end=340, fill=(107, 142, 90, 255), width=int(s * 0.035))
    d.line([(s * 0.50, s * 0.34), (s * 0.42, s * 0.62)], fill=(107, 142, 90, 255), width=int(s * 0.035))
    d.line([(s * 0.50, s * 0.34), (s * 0.62, s * 0.60)], fill=(107, 142, 90, 255), width=int(s * 0.035))
    for cx in (s * 0.40, s * 0.64):
        d.ellipse([cx - s * 0.13, s * 0.58, cx + s * 0.13, s * 0.86], fill=(214, 68, 80, 255))
        d.ellipse([cx - s * 0.07, s * 0.64, cx - s * 0.01, s * 0.70], fill=(255, 160, 160, 160))
    d.ellipse([s * 0.60, s * 0.22, s * 0.76, s * 0.36], fill=(123, 196, 164, 255))
    return finish(img, size)


def sticker_bow(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    d.polygon([(s * 0.48, s * 0.50), (s * 0.16, s * 0.28), (s * 0.14, s * 0.72)], fill=PINK_SOFT)
    d.polygon([(s * 0.52, s * 0.50), (s * 0.84, s * 0.28), (s * 0.86, s * 0.72)], fill=PINK_SOFT)
    d.polygon([(s * 0.48, s * 0.56), (s * 0.30, s * 0.86), (s * 0.44, s * 0.82)], fill=PINK_SOFT)
    d.polygon([(s * 0.52, s * 0.56), (s * 0.70, s * 0.86), (s * 0.56, s * 0.82)], fill=PINK_SOFT)
    d.ellipse([s * 0.40, s * 0.40, s * 0.60, s * 0.60], fill=PINK)
    return finish(img, size)


def sticker_paw(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    d.ellipse([s * 0.30, s * 0.44, s * 0.70, s * 0.84], fill=(190, 140, 110, 255))
    for dx, dy, r in ((-0.28, -0.24, 0.10), (-0.10, -0.34, 0.10), (0.10, -0.34, 0.10), (0.28, -0.24, 0.10)):
        cx, cy = s * (0.5 + dx), s * (0.52 + dy)
        d.ellipse([cx - s * r, cy - s * r, cx + s * r, cy + s * r], fill=(210, 158, 126, 255))
    return finish(img, size)


def sticker_fish(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    d.ellipse([s * 0.18, s * 0.30, s * 0.70, s * 0.70], fill=(126, 176, 214, 255))
    d.polygon([(s * 0.68, s * 0.50), (s * 0.90, s * 0.30), (s * 0.90, s * 0.70)], fill=(96, 146, 190, 255))
    d.ellipse([s * 0.26, s * 0.42, s * 0.34, s * 0.50], fill=WHITE)
    d.ellipse([s * 0.28, s * 0.44, s * 0.32, s * 0.48], fill=BROWN)
    d.arc([s * 0.30, s * 0.30, s * 0.62, s * 0.60], start=200, end=260, fill=(255, 255, 255, 130), width=int(s * 0.02))
    return finish(img, size)


def sticker_gem(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    d.polygon([(s * 0.5, s * 0.16), (s * 0.82, s * 0.42), (s * 0.5, s * 0.86), (s * 0.18, s * 0.42)], fill=(155, 176, 224, 255))
    d.polygon([(s * 0.5, s * 0.16), (s * 0.66, s * 0.42), (s * 0.5, s * 0.86), (s * 0.34, s * 0.42)], fill=(196, 210, 240, 255))
    d.polygon([(s * 0.5, s * 0.16), (s * 0.34, s * 0.42), (s * 0.5, s * 0.42)], fill=(255, 255, 255, 170))
    return finish(img, size)


def sticker_smiley(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    d.ellipse([s * 0.14, s * 0.14, s * 0.86, s * 0.86], fill=BUTTER)
    d.ellipse([s * 0.32, s * 0.36, s * 0.42, s * 0.48], fill=BROWN)
    d.ellipse([s * 0.58, s * 0.36, s * 0.68, s * 0.48], fill=BROWN)
    d.arc([s * 0.32, s * 0.42, s * 0.68, s * 0.74], start=20, end=160, fill=BROWN, width=int(s * 0.045))
    return finish(img, size)


def sticker_sun(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    for i in range(12):
        a = i * math.pi / 6
        x1, y1 = s * 0.5 + math.cos(a) * s * 0.28, s * 0.5 + math.sin(a) * s * 0.28
        x2, y2 = s * 0.5 + math.cos(a) * s * 0.46, s * 0.5 + math.sin(a) * s * 0.46
        d.line([(x1, y1), (x2, y2)], fill=BUTTER, width=int(s * 0.055))
    d.ellipse([s * 0.26, s * 0.26, s * 0.74, s * 0.74], fill=(248, 198, 92, 255))
    d.ellipse([s * 0.38, s * 0.40, s * 0.44, s * 0.48], fill=BROWN)
    d.ellipse([s * 0.56, s * 0.40, s * 0.62, s * 0.48], fill=BROWN)
    d.arc([s * 0.40, s * 0.46, s * 0.60, s * 0.66], start=20, end=160, fill=BROWN, width=int(s * 0.035))
    return finish(img, size)


def sticker_moon(size: int = 512) -> Image.Image:
    s = size * SS
    mask = Image.new("L", (s, s), 0)
    md = ImageDraw.Draw(mask)
    md.ellipse([s * 0.16, s * 0.10, s * 0.86, s * 0.90], fill=255)
    md.ellipse([s * 0.44, s * 0.00, s * 1.10, s * 0.72], fill=0)
    color_layer = Image.new("RGBA", (s, s), (246, 216, 138, 255))
    color_layer.putalpha(mask)
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    img.alpha_composite(color_layer)
    d = ImageDraw.Draw(img)
    for cx, cy, r in ((0.30, 0.72, 0.035), (0.22, 0.52, 0.025), (0.38, 0.86, 0.022)):
        d.ellipse([s * (cx - r), s * (cy - r), s * (cx + r), s * (cy + r)], fill=(232, 196, 112, 255))
    return finish(img, size)


def sticker_cloud(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    for cx, cy, r in ((0.34, 0.56, 0.18), (0.52, 0.46, 0.22), (0.70, 0.58, 0.16), (0.50, 0.62, 0.18)):
        d.ellipse([s * (cx - r), s * (cy - r), s * (cx + r), s * (cy + r)], fill=(226, 238, 246, 255))
    return finish(img, size)


def sticker_leaf(size: int = 512) -> Image.Image:
    s = size * SS
    base = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    bd = ImageDraw.Draw(base)
    bd.ellipse([s * 0.30, s * 0.16, s * 0.70, s * 0.84], fill=(126, 176, 128, 255))
    base = base.rotate(-38, resample=Image.BICUBIC, center=(s / 2, s / 2))
    d = ImageDraw.Draw(base)
    d.line([(s * 0.30, s * 0.74), (s * 0.52, s * 0.52)], fill=(86, 132, 88, 255), width=int(s * 0.028))
    d.line([(s * 0.40, s * 0.62), (s * 0.50, s * 0.46)], fill=(86, 132, 88, 220), width=int(s * 0.018))
    d.line([(s * 0.40, s * 0.62), (s * 0.30, s * 0.50)], fill=(86, 132, 88, 220), width=int(s * 0.018))
    return finish(base, size)


def sticker_note(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    d.ellipse([s * 0.18, s * 0.62, s * 0.40, s * 0.82], fill=BROWN)
    d.ellipse([s * 0.54, s * 0.54, s * 0.76, s * 0.74], fill=BROWN)
    d.rectangle([s * 0.34, s * 0.22, s * 0.40, s * 0.72], fill=BROWN)
    d.rectangle([s * 0.70, s * 0.16, s * 0.76, s * 0.64], fill=BROWN)
    d.rectangle([s * 0.34, s * 0.16, s * 0.76, s * 0.28], fill=BROWN)
    return finish(img, size)


def sticker_rainbow(size: int = 512) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    colors = [(233, 130, 122), (242, 179, 61), (246, 216, 138), (123, 196, 164), (126, 176, 214)]
    for i, color in enumerate(colors):
        pad = s * (0.10 + i * 0.07)
        d.arc([pad, pad, s - pad, s * 1.6 - pad], start=180, end=360, fill=color + (255,), width=int(s * 0.065))
    return finish(img, size)


def sticker_word(text: str, color, size: int = 512, bg=None) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    font_path = FONT_DIR / "DejaVuSans-Bold.ttf"
    fsize = int(s * 0.34)
    font = ImageFont.truetype(str(font_path), fsize)
    while d.textbbox((0, 0), text, font=font)[2] > s * 0.86 and fsize > 40:
        fsize -= 6
        font = ImageFont.truetype(str(font_path), fsize)
    box = d.textbbox((0, 0), text, font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    cx, cy = (s - tw) / 2 - box[0], (s - th) / 2 - box[1]
    if bg:
        d.rounded_rectangle(
            [cx - s * 0.07, cy - s * 0.08, cx + tw + s * 0.07, cy + th + s * 0.08],
            radius=s * 0.10, fill=bg,
        )
    d.text((cx, cy), text, font=font, fill=color)
    return finish(img, size)


def make_stickers() -> dict[str, Image.Image]:
    return {
        "hati-manis": sticker_heart(),
        "bintang-kuning": sticker_star(),
        "kelip-kilau": sticker_sparkle(),
        "bunga-pink": sticker_flower(),
        "ceri-manis": sticker_cherry(),
        "pita-pink": sticker_bow(),
        "jejak-kucing": sticker_paw(),
        "ikan-biru": sticker_fish(),
        "permata-biru": sticker_gem(),
        "wajah-senyum": sticker_smiley(),
        "matahari": sticker_sun(),
        "bulan-sabit": sticker_moon(),
        "awan-lembut": sticker_cloud(),
        "daun-hijau": sticker_leaf(),
        "nada-musik": sticker_note(),
        "pelangi": sticker_rainbow(),
        "kata-yay": sticker_word("yay!", CREAM, bg=PINK),
        "kata-besties": sticker_word("besties", BROWN, bg=PINK_SOFT),
        "kata-love": sticker_word("love", CREAM, bg=PINK),
        "kata-hbd": sticker_word("HBD", BROWN, bg=(246, 216, 138, 255)),
    }


# --------------------------------------------------------------------------
# Frame overlay
# --------------------------------------------------------------------------
def frame_lace(w: int = 900, h: int = 1400) -> Image.Image:
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    step = 44
    for x in range(0, w, step):
        for y in (0, h - step // 2):
            d.ellipse([x, y, x + step, y + step], fill=(255, 250, 244, 235))
    for y in range(0, h, step):
        for x in (0, w - step):
            d.ellipse([x, y, x + step, y + step], fill=(255, 250, 244, 235))
    inner = 26
    d.rounded_rectangle([inner, inner, w - inner, h - inner], radius=18, outline=(233, 130, 122, 200), width=5)
    for i in range(0, w, 120):
        d.ellipse([i + 30, h // 2 - 6, i + 42, h // 2 + 6], fill=(233, 130, 122, 120))
    return img


def frame_film(w: int = 900, h: int = 1400) -> Image.Image:
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 78, h], fill=(38, 30, 26, 245))
    d.rectangle([w - 78, 0, w, h], fill=(38, 30, 26, 245))
    for y in range(18, h - 40, 70):
        d.rounded_rectangle([16, y, 62, y + 40], radius=8, fill=(255, 246, 236, 255))
        d.rounded_rectangle([w - 62, y, w - 16, y + 40], radius=8, fill=(255, 246, 236, 255))
    d.rectangle([0, 0, w, 26], fill=(38, 30, 26, 245))
    d.rectangle([0, h - 26, w, h], fill=(38, 30, 26, 245))
    return img


def frame_floral(w: int = 900, h: int = 1400) -> Image.Image:
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    def flower(cx, cy, r, petal, center):
        for i in range(5):
            a = i * 2 * math.pi / 5
            px, py = cx + math.cos(a) * r, cy + math.sin(a) * r
            d.ellipse([px - r * 0.85, py - r * 0.85, px + r * 0.85, py + r * 0.85], fill=petal)
        d.ellipse([cx - r * 0.55, cy - r * 0.55, cx + r * 0.55, cy + r * 0.55], fill=center)

    d.line([(40, 40), (260, 40)], fill=(123, 160, 120, 180), width=6)
    d.line([(40, 40), (40, 300)], fill=(123, 160, 120, 180), width=6)
    for cx, cy, r, petal in (
        (80, 80, 34, (247, 201, 193, 255)),
        (180, 52, 26, (233, 130, 122, 255)),
        (52, 190, 24, (240, 200, 220, 255)),
        (w - 80, h - 80, 34, (247, 201, 193, 255)),
        (w - 180, h - 52, 26, (233, 130, 122, 255)),
        (w - 52, h - 190, 24, (240, 200, 220, 255)),
    ):
        flower(cx, cy, r, petal, (246, 216, 138, 255))
    for i in range(6):
        d.ellipse([100 + i * 26, 96 + i * 10, 118 + i * 26, 114 + i * 10], fill=(123, 196, 164, 200))
    return img


def frame_tape(w: int = 900, h: int = 1400) -> Image.Image:
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for x0 in (0, w - 150):
        d.rectangle([x0, 0, x0 + 150, 54], fill=(242, 216, 190, 220))
        d.rectangle([x0, h - 54, x0 + 150, h], fill=(242, 216, 190, 220))
    d.rounded_rectangle([16, 16, w - 16, h - 16], radius=14, outline=(59, 42, 35, 120), width=3)
    return img


def frame_hearts(w: int = 900, h: int = 1400) -> Image.Image:
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i in range(0, w, 90):
        for cx, cy in ((i + 45, 44), (i + 45, h - 44)):
            d.polygon(heart_points(cx, cy, 26), fill=(233, 130, 122, 225))
    for j in range(90, h - 90, 90):
        for cx in (44, w - 44):
            d.polygon(heart_points(cx, j + 45, 22), fill=(247, 201, 193, 225))
    return img


# --------------------------------------------------------------------------
# Efek wajah (desain relatif kotak wajah 1024x1024)
# --------------------------------------------------------------------------
def effect_cat_ears(size: int = 640) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    for side in (-1, 1):
        cx = s * (0.5 + side * 0.24)
        d.polygon(
            [(cx - s * 0.11, s * 0.34), (cx, s * 0.06), (cx + s * 0.11, s * 0.34)],
            fill=BROWN,
        )
        d.polygon(
            [(cx - s * 0.062, s * 0.31), (cx, s * 0.125), (cx + s * 0.062, s * 0.31)],
            fill=PINK_SOFT,
        )
    return finish(img, size)


def effect_crown(size: int = 640) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    pts = [(s * 0.16, s * 0.30), (s * 0.24, s * 0.10), (s * 0.38, s * 0.26), (s * 0.50, s * 0.06),
           (s * 0.62, s * 0.26), (s * 0.76, s * 0.10), (s * 0.84, s * 0.30)]
    d.polygon(pts + [(s * 0.84, s * 0.36), (s * 0.16, s * 0.36)], fill=(246, 216, 138, 255))
    d.rectangle([s * 0.16, s * 0.33, s * 0.84, s * 0.39], fill=(230, 190, 100, 255))
    d.ellipse([s * 0.47, s * 0.28, s * 0.53, s * 0.34], fill=PINK)
    return finish(img, size)


def effect_heart_glasses(size: int = 640) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    for cx in (s * 0.32, s * 0.68):
        d.polygon(heart_points(cx, s * 0.50, s * 0.17), fill=(233, 90, 110, 235))
        d.polygon(heart_points(cx, s * 0.50, s * 0.12), fill=(255, 170, 180, 200))
    d.line([(s * 0.44, s * 0.46), (s * 0.56, s * 0.46)], fill=(233, 90, 110, 235), width=int(s * 0.02))
    return finish(img, size)


def effect_sparkles(size: int = 640) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    for cx, cy, r in ((0.18, 0.22, 0.07), (0.82, 0.18, 0.05), (0.12, 0.62, 0.045), (0.88, 0.66, 0.065),
                      (0.28, 0.08, 0.035), (0.70, 0.06, 0.03)):
        d.polygon(sparkle_points(s * cx, s * cy, s * r), fill=(255, 228, 150, 255))
    return finish(img, size)


def effect_blush(size: int = 640) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    for cx in (0.28, 0.72):
        d.ellipse([s * (cx - 0.10), s * 0.52, s * (cx + 0.10), s * 0.68], fill=(240, 140, 150, 110))
    img = img.filter(ImageFilter.GaussianBlur(radius=SS * 5))
    return finish(img, size)


def effect_flower_crown(size: int = 640) -> Image.Image:
    img, d = canvas(size)
    s = size * SS

    def flower(cx, cy, r, petal):
        for i in range(5):
            a = i * 2 * math.pi / 5
            px, py = cx + math.cos(a) * r, cy + math.sin(a) * r
            d.ellipse([px - r * 0.8, py - r * 0.8, px + r * 0.8, py + r * 0.8], fill=petal)
        d.ellipse([cx - r * 0.5, cy - r * 0.5, cx + r * 0.5, cy + r * 0.5], fill=(246, 216, 138, 255))

    for i in range(5):
        t = i / 4
        cx = s * (0.2 + t * 0.6)
        cy = s * (0.30 - math.sin(t * math.pi) * 0.16)
        flower(cx, cy, s * 0.055, (247, 201, 193, 255) if i % 2 == 0 else (240, 190, 220, 255))
    d.arc([s * 0.18, s * 0.12, s * 0.82, s * 0.52], start=200, end=340, fill=(123, 160, 120, 200), width=int(s * 0.012))
    return finish(img, size)


def effect_bunny_ears(size: int = 640) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    for side in (-1, 1):
        cx = s * (0.5 + side * 0.20)
        d.ellipse([cx - s * 0.075, s * 0.02, cx + s * 0.075, s * 0.40], fill=(250, 240, 238, 255))
        d.ellipse([cx - s * 0.035, s * 0.09, cx + s * 0.035, s * 0.34], fill=PINK_SOFT)
    return finish(img, size)


def effect_puppy_ears(size: int = 640) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    for side in (-1, 1):
        cx = s * (0.5 + side * 0.26)
        d.ellipse([cx - s * 0.14, s * 0.18, cx + s * 0.14, s * 0.62], fill=(176, 128, 96, 250))
        d.ellipse([cx - s * 0.07, s * 0.28, cx + s * 0.07, s * 0.50], fill=(206, 164, 132, 220))
    return finish(img, size)


def effect_glasses(size: int = 640) -> Image.Image:
    img, d = canvas(size)
    s = size * SS
    d.rounded_rectangle([s * 0.18, s * 0.40, s * 0.46, s * 0.56], radius=s * 0.03, fill=(40, 34, 30, 230))
    d.rounded_rectangle([s * 0.54, s * 0.40, s * 0.82, s * 0.56], radius=s * 0.03, fill=(40, 34, 30, 230))
    d.line([(s * 0.46, s * 0.45), (s * 0.54, s * 0.45)], fill=(40, 34, 30, 230), width=int(s * 0.018))
    d.line([(s * 0.18, s * 0.43), (s * 0.06, s * 0.38)], fill=(40, 34, 30, 230), width=int(s * 0.014))
    d.line([(s * 0.82, s * 0.43), (s * 0.94, s * 0.38)], fill=(40, 34, 30, 230), width=int(s * 0.014))
    return finish(img, size)


def effect_mustache(size: int = 640) -> Image.Image:
    """Kumis melengkung klasik untuk titik anchor mulut."""
    img, d = canvas(size)
    s = size * SS
    brown = (72, 48, 38, 245)
    for side in (-1, 1):
        cx = s * (0.5 + side * 0.12)
        d.ellipse([cx - s * 0.14, s * 0.50, cx + s * 0.14, s * 0.64], fill=brown)
        # ujung melengkung naik
        d.ellipse([cx + side * s * 0.10 - s * 0.045, s * 0.46, cx + side * s * 0.10 + s * 0.045, s * 0.56], fill=brown)
    d.ellipse([s * 0.46, s * 0.52, s * 0.54, s * 0.60], fill=brown)
    return finish(img, size)


def save_asset(img: Image.Image, folder: str, name: str, quality: int = 88) -> None:
    target_dir = OUT / folder
    target_dir.mkdir(parents=True, exist_ok=True)
    path = target_dir / f"{name}.webp"
    img.save(path, format="WEBP", quality=quality, method=6)
    thumb = img.copy()
    thumb.thumbnail((160, 160), Image.LANCZOS)
    thumb_dir = OUT / "thumbs" / folder
    thumb_dir.mkdir(parents=True, exist_ok=True)
    thumb.save(thumb_dir / f"{name}.webp", format="WEBP", quality=80, method=6)
    size_kb = path.stat().st_size / 1024
    if size_kb > (30 if folder in {"stickers", "face_effects"} else 400):
        print(f"  ! {folder}/{name}.webp {size_kb:.1f} KB (di atas target)")


def make_fonts() -> list[tuple[str, str, str]]:
    """Subset DejaVu ke Latin dasar lalu konversi ke WOFF2."""
    try:
        from fontTools import subset
    except ImportError:
        print("fonttools tidak tersedia, lewati font", file=sys.stderr)
        return []
    out_dir = OUT / "fonts"
    out_dir.mkdir(parents=True, exist_ok=True)
    specs = [
        ("Sans Rapi", "DejaVuSans.ttf", "sans-rapi"),
        ("Sans Tebal", "DejaVuSans-Bold.ttf", "sans-tebal"),
        ("Serif Klasik", "DejaVuSerif.ttf", "serif-klasik"),
        ("Mono Ketik", "DejaVuSansMono.ttf", "mono-ketik"),
    ]
    made = []
    for label, src, slug in specs:
        source = FONT_DIR / src
        if not source.exists():
            continue
        target = out_dir / f"{slug}.woff2"
        args = [
            sys.executable, "-m", "fontTools.subset", str(source),
            f"--output-file={target}", "--flavor=woff2",
            "--unicodes=U+0020-007E,U+00A0-00FF,U+2018-201D,U+2013-2014,U+2022,U+2026,U+00A9,U+2665,U+2605,U+00B7",
            "--layout-features=kern,liga", "--no-hinting", "--desubroutinize",
        ]
        subprocess.run(args, check=True, capture_output=True)
        made.append((label, f"fonts/{slug}.woff2", slug))
        print(f"  font {slug}.woff2 {target.stat().st_size / 1024:.1f} KB")
    return made


def main() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True, exist_ok=True)

    print("stiker...")
    for name, img in make_stickers().items():
        save_asset(img, "stickers", name)

    print("frame overlay...")
    save_asset(frame_lace(), "frames", "renda-krem", quality=90)
    save_asset(frame_film(), "frames", "roll-film-gelap", quality=90)
    save_asset(frame_floral(), "frames", "bunga-sudut", quality=90)
    save_asset(frame_tape(), "frames", "selotip-krem", quality=90)
    save_asset(frame_hearts(), "frames", "hati-tepi", quality=90)

    print("efek wajah...")
    for name, img in {
        "kuping-kucing": effect_cat_ears(),
        "mahkota": effect_crown(),
        "kacamata-hati": effect_heart_glasses(),
        "kelip": effect_sparkles(),
        "perona-pipi": effect_blush(),
        "mahkota-bunga": effect_flower_crown(),
        "kuping-kelinci": effect_bunny_ears(),
        "kuping-anak-anjing": effect_puppy_ears(),
        "kacamata-hitam": effect_glasses(),
        "kumis-lucu": effect_mustache(),
    }.items():
        save_asset(img, "face_effects", name)

    print("font...")
    make_fonts()

    total = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    print(f"selesai. total aset seed: {total / 1024 / 1024:.2f} MB")


if __name__ == "__main__":
    main()
