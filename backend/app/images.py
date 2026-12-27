"""Validasi & pemrosesan berkas unggahan.

Semua pemeriksaan memakai magic bytes, bukan ekstensi. Gambar raster di-decode
ulang oleh Pillow sehingga metadata EXIF (termasuk GPS) otomatis hilang, lalu
disimpan sebagai WebP untuk menghemat ruang. SVG disanitasi ketat.
"""
from __future__ import annotations

import io
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass

from PIL import Image, ImageOps, UnidentifiedImageError

RASTER_TYPES = {"png", "webp", "jpeg"}
ALLOWED_ASSET_TYPES = {"png", "webp", "jpeg", "svg", "woff2"}
QR_TYPES = {"png", "jpeg", "pdf", "gif", "mp4", "webm"}

MAX_DIMENSION = 4096
THUMB_MAX_EDGE = 260


class UploadError(ValueError):
    """Error yang aman ditampilkan ke pengguna."""


@dataclass
class DetectedFile:
    kind: str
    mime: str
    extension: str


def sniff(data: bytes) -> DetectedFile | None:
    if len(data) < 12:
        return None
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return DetectedFile("png", "image/png", "png")
    if data.startswith(b"\xff\xd8\xff"):
        return DetectedFile("jpeg", "image/jpeg", "jpg")
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return DetectedFile("webp", "image/webp", "webp")
    if data[4:8] == b"ftyp" and data[8:12] in {b"avif", b"avis"}:
        return DetectedFile("avif", "image/avif", "avif")
    if data.startswith(b"GIF87a") or data.startswith(b"GIF89a"):
        return DetectedFile("gif", "image/gif", "gif")
    if data[:4] == b"%PDF":
        return DetectedFile("pdf", "application/pdf", "pdf")
    if data[4:8] == b"ftyp":
        return DetectedFile("mp4", "video/mp4", "mp4")
    if data.startswith(b"\x1aE\xdf\xa3"):
        return DetectedFile("webm", "video/webm", "webm")
    if data[:4] == b"wOF2":
        return DetectedFile("woff2", "font/woff2", "woff2")
    head = data[:400].lstrip()
    if head.startswith(b"<?xml") or head.startswith(b"<svg"):
        return DetectedFile("svg", "image/svg+xml", "svg")
    return None


# --------------------------------------------------------------------------
# SVG sanitasi
# --------------------------------------------------------------------------
_FORBIDDEN_TAGS = {
    "script", "foreignobject", "iframe", "object", "embed", "audio", "video",
    "animate", "set", "handler", "listener", "style",
}
_EVENT_ATTR = re.compile(r"^on", re.IGNORECASE)
_DANGEROUS_VALUE = re.compile(
    r"(javascript:|data:text/html|data:image/svg|vbscript:|&#x?0*j|expression\()", re.IGNORECASE
)
_URL_ATTRS = {"href", "xlink:href", "src", "action", "formaction", "poster", "fill", "stroke", "filter"}


def sanitize_svg(data: bytes) -> bytes:
    """Hapus script, event handler, foreignObject, dan referensi eksternal."""
    try:
        text = data.decode("utf-8", errors="strict")
    except UnicodeDecodeError as exc:
        raise UploadError("SVG harus berupa teks UTF-8 yang valid.") from exc
    if "<!ENTITY" in text.upper() or "<!DOCTYPE" in text.upper():
        text = re.sub(r"<!DOCTYPE[^>]*>", "", text, flags=re.IGNORECASE)
        text = re.sub(r"<!ENTITY[^>]*>", "", text, flags=re.IGNORECASE)

    try:
        root = ET.fromstring(text)
    except ET.ParseError as exc:
        raise UploadError("SVG tidak bisa dibaca (XML tidak valid).") from exc

    def local_name(tag: str) -> str:
        return tag.rsplit("}", 1)[-1].lower()

    if local_name(root.tag) != "svg":
        raise UploadError("Berkas bukan SVG yang valid.")

    def walk(node: ET.Element) -> None:
        for child in list(node):
            name = local_name(child.tag)
            if name in _FORBIDDEN_TAGS:
                node.remove(child)
                continue
            walk(child)
        for attr, value in list(node.attrib.items()):
            attr_local = attr.rsplit("}", 1)[-1].lower()
            if _EVENT_ATTR.match(attr_local) or attr_local in {"style"}:
                del node.attrib[attr]
                continue
            if _DANGEROUS_VALUE.search(value or ""):
                del node.attrib[attr]
                continue
            if attr_local in _URL_ATTRS and re.match(r"^\s*(https?:)?//", value or "", re.IGNORECASE):
                del node.attrib[attr]

    walk(root)
    # Hindari awalan ns0: di hasil akhir supaya SVG tetap rapi dan dikenali
    # sebagai SVG biasa oleh semua browser.
    ET.register_namespace("", "http://www.w3.org/2000/svg")
    ET.register_namespace("xlink", "http://www.w3.org/1999/xlink")
    return ET.tostring(root, encoding="utf-8", xml_declaration=False)


# --------------------------------------------------------------------------
# Raster
# --------------------------------------------------------------------------
def _open_raster(data: bytes) -> Image.Image:
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except (UnidentifiedImageError, OSError) as exc:
        raise UploadError("Gambar tidak bisa dibaca atau rusak.") from exc
    if img.width > MAX_DIMENSION or img.height > MAX_DIMENSION:
        raise UploadError(f"Dimensi gambar maksimal {MAX_DIMENSION} piksel per sisi.")
    if img.width < 8 or img.height < 8:
        raise UploadError("Gambar terlalu kecil (minimal 8 x 8 piksel).")
    return img


def _flatten(img: Image.Image, background: tuple[int, int, int, int]) -> Image.Image:
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        canvas = Image.new("RGBA", img.size, background)
        canvas.alpha_composite(img)
        return canvas
    return img.convert("RGB")


def process_raster(
    data: bytes, *, keep_alpha: bool, max_edge: int | None = None, quality: int = 82
) -> tuple[bytes, tuple[int, int]]:
    """Re-encode ke WebP (atau PNG bila butuh alpha) tanpa metadata EXIF."""
    img = _open_raster(data)
    img = ImageOps.exif_transpose(img)
    if max_edge and max(img.size) > max_edge:
        img.thumbnail((max_edge, max_edge), Image.LANCZOS)
    has_alpha = keep_alpha and (
        img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
    )
    out = io.BytesIO()
    if has_alpha:
        rgba = img.convert("RGBA")
        rgba.save(out, format="PNG", optimize=True)
        return out.getvalue(), rgba.size
    rgb = _flatten(img, (255, 246, 236, 255)).convert("RGB")
    rgb.save(out, format="WEBP", quality=quality, method=4)
    return out.getvalue(), rgb.size


def make_thumbnail(data: bytes, *, size: int = THUMB_MAX_EDGE, keep_alpha: bool = True) -> bytes:
    img = _open_raster(data)
    img = ImageOps.exif_transpose(img)
    img.thumbnail((size, size), Image.LANCZOS)
    out = io.BytesIO()
    if keep_alpha:
        rgba = img.convert("RGBA")
        rgba.save(out, format="WEBP", quality=80, method=4)
    else:
        img.convert("RGB").save(out, format="WEBP", quality=78, method=4)
    return out.getvalue()


def image_dimensions(data: bytes) -> tuple[int, int]:
    img = _open_raster(data)
    return img.size


def validate_admin_asset(data: bytes, *, expect: str) -> DetectedFile:
    """expect: frame | sticker | font | logo"""
    if not data:
        raise UploadError("Berkas kosong.")
    detected = sniff(data)
    if detected is None:
        raise UploadError("Format berkas tidak dikenali. Gunakan PNG, WebP, JPG, SVG, atau WOFF2.")
    if expect == "font":
        if detected.kind != "woff2":
            raise UploadError("Font harus berformat WOFF2.")
        return detected
    if detected.kind not in {"png", "webp", "jpeg", "svg"}:
        raise UploadError("Aset harus PNG, WebP, JPG, atau SVG.")
    if detected.kind == "svg":
        sanitize_svg(data)
    else:
        _open_raster(data)
    return detected


def validate_qr_file(data: bytes, max_bytes: int) -> DetectedFile:
    if not data:
        raise UploadError("Berkas kosong.")
    if len(data) > max_bytes:
        raise UploadError(
            f"Ukuran hasil melebihi batas {bytes_to_human(max_bytes)}. "
            "Coba turunkan ukuran hasil di tab Selesai."
        )
    detected = sniff(data)
    if detected is None or detected.kind not in QR_TYPES:
        raise UploadError("Hanya PNG, JPG, PDF, GIF, MP4, atau WebM yang bisa dibagikan lewat QR.")
    return detected


def bytes_to_human(size: int) -> str:
    if size >= 1024 * 1024:
        return f"{size / (1024 * 1024):.1f} MB"
    if size >= 1024:
        return f"{size / 1024:.0f} KB"
    return f"{size} byte"
