/**
 * Renderer Canvas 2D. Satu jalur gambar dipakai untuk pratinjau editor,
 * ekspor PNG/JPG, GIF, dan PDF — jadi hasil unduhan selalu sama dengan pratinjau.
 */

import { buildFilterString, getPreset } from './filters';
import { drawPattern } from './patterns';
import type {
  LayoutDefinition,
  Photo,
  SessionState,
  SlotDef,
  StickerLayer,
  TextLayer,
} from './types';
import { formatDateId, formatTimeId } from './ui';

export interface RenderAssets {
  images: Map<string, CanvasImageSource>;
  appName: string;
  logoMain: string | null;
  logoAlt: string | null;
  footerNote: string;
  fonts: Map<number, string>;
}

export interface RenderOptions {
  scale?: number;
  showSafeArea?: boolean;
  date?: Date;
  /** Untuk GIF: paksa semua slot memakai foto tertentu. */
  photoOverride?: (Photo | null)[];
  onlyPhotos?: boolean;
  hideEmptySlots?: boolean;
}

type Ctx = CanvasRenderingContext2D;

let noiseTile: HTMLCanvasElement | null = null;

function getNoiseTile(): HTMLCanvasElement {
  if (noiseTile) return noiseTile;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const data = ctx.createImageData(size, size);
    for (let i = 0; i < data.data.length; i += 4) {
      const value = 120 + Math.random() * 135;
      data.data[i] = value;
      data.data[i + 1] = value;
      data.data[i + 2] = value;
      data.data[i + 3] = 26 + Math.random() * 40;
    }
    ctx.putImageData(data, 0, 0);
  }
  noiseTile = canvas;
  return canvas;
}

/* ------------------------------------------------------------------ mask */
export function slotPath(ctx: Ctx, slot: SlotDef, offsetX = 0, offsetY = 0): void {
  const { x, y, w, h, radius, mask } = slot;
  const cx = x + w / 2 + offsetX;
  const cy = y + h / 2 + offsetY;
  ctx.beginPath();
  switch (mask) {
    case 'circle': {
      ctx.arc(cx, cy, Math.min(w, h) / 2, 0, Math.PI * 2);
      break;
    }
    case 'oval': {
      ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
      break;
    }
    case 'heart': {
      const s = Math.min(w, h) * 0.52;
      ctx.moveTo(cx, cy + s * 0.95);
      ctx.bezierCurveTo(cx - s * 1.72, cy - s * 0.36, cx - s * 0.62, cy - s * 1.6, cx, cy - s * 0.5);
      ctx.bezierCurveTo(cx + s * 0.62, cy - s * 1.6, cx + s * 1.72, cy - s * 0.36, cx, cy + s * 0.95);
      ctx.closePath();
      break;
    }
    case 'star': {
      const outer = Math.min(w, h) / 2;
      const inner = outer * 0.46;
      for (let i = 0; i < 10; i += 1) {
        const r = i % 2 === 0 ? outer : inner;
        const angle = (Math.PI / 5) * i - Math.PI / 2;
        const px = cx + Math.cos(angle) * r;
        const py = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }
    case 'rect': {
      ctx.rect(x + offsetX, y + offsetY, w, h);
      break;
    }
    default: {
      const r = Math.min(radius, w / 2, h / 2);
      ctx.roundRect(x + offsetX, y + offsetY, w, h, r);
    }
  }
}

/* --------------------------------------------------------------- helpers */
function drawImageCover(
  ctx: Ctx,
  image: CanvasImageSource,
  imageWidth: number,
  imageHeight: number,
  x: number,
  y: number,
  w: number,
  h: number,
  mode: 'cover' | 'contain' | 'stretch' = 'cover',
): void {
  if (mode === 'stretch') {
    ctx.drawImage(image, x, y, w, h);
    return;
  }
  const scale =
    mode === 'cover'
      ? Math.max(w / imageWidth, h / imageHeight)
      : Math.min(w / imageWidth, h / imageHeight);
  const dw = imageWidth * scale;
  const dh = imageHeight * scale;
  ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function applyPhotoEffects(
  ctx: Ctx,
  photo: Photo,
  slot: SlotDef,
): void {
  const preset = getPreset(photo.preset);
  const adjust = photo.adjust;

  if (preset.tint) {
    ctx.save();
    ctx.globalCompositeOperation = preset.tint.mode;
    ctx.globalAlpha = preset.tint.alpha;
    ctx.fillStyle = preset.tint.color;
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    ctx.restore();
  }

  if (adjust.temperature !== 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = Math.min(0.5, Math.abs(adjust.temperature) / 160);
    ctx.fillStyle = adjust.temperature > 0 ? '#F0A05A' : '#5B8FD6';
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    ctx.restore();
  }

  if (adjust.tint !== 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = Math.min(0.45, Math.abs(adjust.tint) / 170);
    ctx.fillStyle = adjust.tint > 0 ? '#E875A8' : '#6FBF9B';
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    ctx.restore();
  }

  const fade = Math.max(preset.fade ?? 0, adjust.fade / 100);
  if (fade > 0.01) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.55, fade * 0.6);
    ctx.fillStyle = '#FFF4E8';
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    ctx.restore();
  }

  const vignette = Math.max(preset.vignette ?? 0, adjust.vignette / 100);
  if (vignette > 0.01) {
    const gradient = ctx.createRadialGradient(
      slot.x + slot.w / 2,
      slot.y + slot.h / 2,
      Math.min(slot.w, slot.h) * 0.2,
      slot.x + slot.w / 2,
      slot.y + slot.h / 2,
      Math.max(slot.w, slot.h) * 0.75,
    );
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(1, `rgba(24,16,12,${Math.min(0.6, vignette * 0.75)})`);
    ctx.save();
    ctx.fillStyle = gradient;
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    ctx.restore();
  }

  const grain = Math.max(preset.grain ?? 0, adjust.grain / 100);
  if (grain > 0.02) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.35, grain * 0.42);
    const pattern = ctx.createPattern(getNoiseTile(), 'repeat');
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    }
    ctx.restore();
  }
}

/** Transformasi rotasi slot (dipakai layout miring seperti polaroid). */
function applySlotRotation(ctx: Ctx, slot: SlotDef): void {
  if (!slot.rotate) return;
  const cx = slot.x + slot.w / 2;
  const cy = slot.y + slot.h / 2;
  ctx.translate(cx, cy);
  ctx.rotate((slot.rotate * Math.PI) / 180);
  ctx.translate(-cx, -cy);
}

export function drawSlotPhoto(
  ctx: Ctx,
  photo: Photo,
  slot: SlotDef,
  showSafeArea = false,
): void {
  ctx.save();
  applySlotRotation(ctx, slot);
  slotPath(ctx, slot);
  ctx.clip();
  ctx.fillStyle = '#EFE3D8';
  ctx.fillRect(slot.x, slot.y, slot.w, slot.h);

  const base = Math.max(slot.w / photo.width, slot.h / photo.height);
  const drawW = photo.width * base * photo.zoom;
  const drawH = photo.height * base * photo.zoom;
  const cx = slot.x + slot.w / 2 + photo.offsetX * (slot.w / 2);
  const cy = slot.y + slot.h / 2 + photo.offsetY * (slot.h / 2);

  ctx.save();
  ctx.filter = buildFilterString(photo.preset, photo.adjust);
  ctx.translate(cx, cy);
  ctx.rotate((photo.rotate * Math.PI) / 180);
  ctx.scale(photo.flipH ? -1 : 1, 1);
  ctx.drawImage(photo.src as CanvasImageSource, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  applyPhotoEffects(ctx, photo, slot);
  ctx.restore();

  if (showSafeArea) {
    ctx.save();
    applySlotRotation(ctx, slot);
    ctx.strokeStyle = 'rgba(233, 130, 122, 0.9)';
    ctx.lineWidth = Math.max(1.5, slot.w * 0.006);
    ctx.setLineDash([8, 6]);
    slotPath(ctx, slot);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawEmptySlot(ctx: Ctx, slot: SlotDef, index: number): void {
  ctx.save();
  applySlotRotation(ctx, slot);
  slotPath(ctx, slot);
  ctx.fillStyle = '#F3E7DC';
  ctx.fill();
  ctx.setLineDash([9, 7]);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(46,33,27,0.28)';
  slotPath(ctx, slot);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  applySlotRotation(ctx, slot);
  ctx.fillStyle = 'rgba(46,33,27,0.45)';
  ctx.font = `700 ${Math.round(Math.min(slot.w, slot.h) * 0.16)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${index + 1}`, slot.x + slot.w / 2, slot.y + slot.h / 2);
  ctx.restore();
}

/* ------------------------------------------------------------------ frame */
function frameBase(
  ctx: Ctx,
  layout: LayoutDefinition,
  state: SessionState,
  assets: RenderAssets,
  width: number,
  height: number,
): void {
  const { frame } = state;
  const config = frame.config;
  if (state.transparentBackground) return;

  switch (frame.kind) {
    case 'none': {
      ctx.fillStyle = layout.background.color || '#FFF6EC';
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'color': {
      ctx.fillStyle = config.color ?? '#FFF6EC';
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'gradient': {
      const angle = ((config.angle ?? 160) * Math.PI) / 180;
      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.hypot(width, height) / 2;
      const gradient = ctx.createLinearGradient(
        cx - Math.cos(angle) * radius,
        cy - Math.sin(angle) * radius,
        cx + Math.cos(angle) * radius,
        cy + Math.sin(angle) * radius,
      );
      gradient.addColorStop(0, config.from ?? '#F7C9C1');
      gradient.addColorStop(1, config.to ?? '#FFF6EC');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'pattern': {
      drawPattern(ctx, config.pattern ?? 'polka', width, height, {
        ink: config.patternColor ?? '#E9827A',
        bg: config.background ?? '#FFF6EC',
        scale: config.scale ?? 100,
      });
      break;
    }
    case 'image': {
      const image = frame.asset ? assets.images.get(frame.asset) : null;
      if (image) {
        const naturalWidth = (image as HTMLImageElement).naturalWidth || width;
        const naturalHeight = (image as HTMLImageElement).naturalHeight || height;
        const shiftX = (config.offsetX ?? 0) * width;
        const shiftY = (config.offsetY ?? 0) * height;
        const rotation = ((config.rotate ?? 0) * Math.PI) / 180;
        if (shiftX || shiftY || rotation) {
          ctx.save();
          ctx.translate(width / 2 + shiftX, height / 2 + shiftY);
          if (rotation) ctx.rotate(rotation);
          drawImageCover(ctx, image, naturalWidth, naturalHeight, -width / 2, -height / 2, width, height, config.mode ?? 'cover');
          ctx.restore();
        } else {
          drawImageCover(ctx, image, naturalWidth, naturalHeight, 0, 0, width, height, config.mode ?? 'cover');
        }
      } else {
        ctx.fillStyle = config.background ?? '#FFF6EC';
        ctx.fillRect(0, 0, width, height);
      }
      break;
    }
    default: {
      ctx.fillStyle = layout.background.color || '#FFF6EC';
      ctx.fillRect(0, 0, width, height);
    }
  }
}

function frameOverlay(ctx: Ctx, state: SessionState, assets: RenderAssets, width: number, height: number): void {
  const { frame } = state;
  const config = frame.config;
  if (frame.kind === 'overlay' && frame.asset) {
    const image = assets.images.get(frame.asset);
    if (image) {
      ctx.save();
      ctx.globalAlpha = config.opacity ?? 1;
      const shiftX = (config.offsetX ?? 0) * width;
      const shiftY = (config.offsetY ?? 0) * height;
      const rotation = ((config.rotate ?? 0) * Math.PI) / 180;
      ctx.translate(width / 2 + shiftX, height / 2 + shiftY);
      if (rotation) ctx.rotate(rotation);
      drawImageCover(
        ctx,
        image,
        (image as HTMLImageElement).naturalWidth || width,
        (image as HTMLImageElement).naturalHeight || height,
        -width / 2,
        -height / 2,
        width,
        height,
        'stretch',
      );
      ctx.restore();
    }
  }

  const border = config.border;
  if (border && border.width > 0) {
    ctx.save();
    const inset = border.width / 2;
    ctx.strokeStyle = border.color;
    ctx.lineWidth = border.width;
    ctx.lineJoin = 'round';
    if (border.style === 'dashed') ctx.setLineDash([border.width * 3, border.width * 2]);
    if (border.style === 'dotted') ctx.setLineDash([border.width, border.width * 1.6]);
    if (border.style === 'double') {
      ctx.strokeRect(inset, inset, width - border.width, height - border.width);
      ctx.lineWidth = Math.max(1, border.width / 2.5);
      const second = border.width * 2.2;
      ctx.strokeRect(second, second, width - second * 2, height - second * 2);
    } else {
      const radius = Math.min(border.radius ?? 18, Math.min(width, height) / 2);
      ctx.beginPath();
      ctx.roundRect(inset, inset, width - border.width, height - border.width, radius);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/* --------------------------------------------------------------- sticker */
export function drawStickerLayer(ctx: Ctx, layer: StickerLayer, assets: RenderAssets): void {
  const image = assets.images.get(layer.src);
  if (!image) return;
  ctx.save();
  ctx.globalAlpha = layer.opacity;
  ctx.translate(layer.x, layer.y);
  ctx.rotate((layer.rotate * Math.PI) / 180);
  ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
  ctx.drawImage(image, -layer.w / 2, -layer.h / 2, layer.w, layer.h);
  ctx.restore();
}

/* ------------------------------------------------------------------ text */
function fontStack(layer: TextLayer, assets: RenderAssets): string {
  const family = assets.fonts.get(layer.fontId ?? -1) ?? layer.fontFamily ?? 'LS Sans Rapi';
  return `"${family}", ui-rounded, system-ui, sans-serif`;
}

function drawLine(
  ctx: Ctx,
  text: string,
  cx: number,
  y: number,
  layer: TextLayer,
  assets: RenderAssets,
  letterSpacing: number,
): void {
  const font = fontStack(layer, assets);
  ctx.font = `700 ${layer.fontSize}px ${font}`;
  const chars = Array.from(text);
  const widths = chars.map((char) => ctx.measureText(char).width + letterSpacing);
  const total = widths.reduce((sum, value) => sum + value, 0) - letterSpacing;
  let x = cx;
  if (layer.align === 'center') x = cx - total / 2;
  else if (layer.align === 'right') x = cx - total;

  if (layer.outlineWidth > 0) {
    ctx.strokeStyle = layer.outlineColor;
    ctx.lineWidth = layer.outlineWidth;
    ctx.lineJoin = 'round';
  }
  if (layer.shadow) {
    ctx.shadowColor = 'rgba(20,12,8,0.35)';
    ctx.shadowBlur = layer.fontSize * 0.18;
    ctx.shadowOffsetY = layer.fontSize * 0.08;
  }

  chars.forEach((char, index) => {
    if (layer.outlineWidth > 0) ctx.strokeText(char, x, y);
    ctx.fillText(char, x, y);
    x += widths[index];
  });
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

export function drawTextLayer(ctx: Ctx, layer: TextLayer, assets: RenderAssets): void {
  ctx.save();
  ctx.globalAlpha = layer.opacity;
  ctx.fillStyle = layer.color;
  ctx.textBaseline = 'middle';
  ctx.translate(layer.x, layer.y);
  ctx.rotate((layer.rotate * Math.PI) / 180);
  ctx.textAlign = 'left';

  const lines = layer.text.split('\n');
  const lineHeight = layer.fontSize * layer.lineHeight;
  const startY = -((lines.length - 1) * lineHeight) / 2;

  lines.forEach((line, lineIndex) => {
    const y = startY + lineIndex * lineHeight;
    if (Math.abs(layer.curve) < 1) {
      const cx = layer.align === 'left' ? -layer.width / 2 : layer.align === 'right' ? layer.width / 2 : 0;
      drawLine(ctx, line, cx, y, layer, assets, layer.letterSpacing);
      return;
    }
    // Teks melengkung sederhana di sepanjang busur.
    ctx.save();
    const totalAngle = (layer.curve * Math.PI) / 180;
    const radius = totalAngle !== 0 ? Math.max(layer.fontSize, layer.width / Math.abs(totalAngle)) : 0;
    ctx.font = `700 ${layer.fontSize}px ${fontStack(layer, assets)}`;
    const chars = Array.from(line);
    const widths = chars.map((char) => ctx.measureText(char).width + layer.letterSpacing);
    const totalWidth = widths.reduce((sum, value) => sum + value, 0);
    const total = (totalWidth / radius) * (layer.curve < 0 ? -1 : 1);
    let angle = -total / 2;
    const direction = layer.curve < 0 ? -1 : 1;
    for (let i = 0; i < chars.length; i += 1) {
      const char = chars[i];
      const charWidth = widths[i];
      const mid = angle + (charWidth / radius) * direction * 0.5;
      const px = Math.sin(mid) * radius;
      const py = -Math.cos(mid) * radius + radius;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(mid * direction);
      if (layer.outlineWidth > 0) {
        ctx.strokeStyle = layer.outlineColor;
        ctx.lineWidth = layer.outlineWidth;
        ctx.lineJoin = 'round';
        ctx.strokeText(char, 0, 0);
      }
      if (layer.shadow) {
        ctx.shadowColor = 'rgba(20,12,8,0.35)';
        ctx.shadowBlur = layer.fontSize * 0.15;
      }
      ctx.fillText(char, 0, 0);
      ctx.restore();
      angle += (charWidth / radius) * direction;
    }
    ctx.restore();
  });
  ctx.restore();
}

/* ---------------------------------------------------------------- footer */
function drawAppMark(ctx: Ctx, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#2E211B';
  ctx.beginPath();
  ctx.roundRect(0, 0, size * 0.62, size, size * 0.16);
  ctx.fill();
  ctx.fillStyle = '#F7C9C1';
  ctx.fillRect(size * 0.1, size * 0.12, size * 0.42, size * 0.22);
  ctx.fillStyle = '#F2B33D';
  ctx.fillRect(size * 0.1, size * 0.4, size * 0.42, size * 0.2);
  ctx.fillStyle = '#7BC4A4';
  ctx.fillRect(size * 0.1, size * 0.66, size * 0.42, size * 0.2);
  ctx.fillStyle = '#E9827A';
  const hx = size * 1.02;
  const hy = size * 0.46;
  const s = size * 0.26;
  ctx.beginPath();
  ctx.moveTo(hx, hy + s);
  ctx.bezierCurveTo(hx - s * 1.8, hy - s * 0.4, hx - s * 0.6, hy - s * 1.7, hx, hy - s * 0.55);
  ctx.bezierCurveTo(hx + s * 0.6, hy - s * 1.7, hx + s * 1.8, hy - s * 0.4, hx, hy + s);
  ctx.fill();
  ctx.restore();
}

function drawFooter(
  ctx: Ctx,
  state: SessionState,
  assets: RenderAssets,
  layout: LayoutDefinition,
  date: Date,
): void {
  const footer = state.footer;
  const area = layout.footer;
  if (!area) return;

  if (footer.bg === 'solid') {
    ctx.save();
    ctx.globalAlpha = footer.bgOpacity;
    ctx.fillStyle = '#FFFDF9';
    ctx.beginPath();
    ctx.roundRect(area.x, area.y, area.w, area.h, Math.min(14, area.h / 4));
    ctx.fill();
    ctx.restore();
  } else if (footer.bg === 'frame' && footer.bgOpacity > 0.02) {
    ctx.save();
    ctx.globalAlpha = footer.bgOpacity;
    ctx.fillStyle = 'rgba(46,33,27,0.78)';
    ctx.beginPath();
    ctx.roundRect(area.x, area.y, area.w, area.h, Math.min(14, area.h / 4));
    ctx.fill();
    ctx.restore();
  }

  const ink = footer.bg === 'frame' ? '#FFF6EC' : '#2E211B';
  const sub = footer.bg === 'frame' ? 'rgba(255,246,236,0.78)' : 'rgba(46,33,27,0.68)';
  const align = footer.align ?? area.align;
  const centerY = area.y + area.h / 2;
  const padding = Math.max(12, area.h * 0.14);

  const parts: Array<{ kind: 'logo' | 'text'; text?: string; size: number }> = [];
  const logoSize = Math.min(area.h * 0.46, 46);
  if (footer.logoMode !== 'none') parts.push({ kind: 'logo', size: logoSize });
  if (footer.customText) parts.push({ kind: 'text', text: footer.customText, size: Math.max(12, area.h * 0.2) });

  const dateText = [
    footer.dateOn ? formatDateId(date, footer.dateFormat) : '',
    footer.timeOn ? formatTimeId(date) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  // Hitung lebar total untuk perataan.
  ctx.save();
  ctx.textBaseline = 'middle';
  const logoWidth = footer.logoMode === 'none' ? 0 : footer.logoMode === 'text' ? 0 : logoSize * 1.45;
  const logoText = footer.logoMode === 'text' ? assets.appName : '';
  ctx.font = `800 ${Math.max(13, area.h * 0.24)}px "LS Sans Tebal", ui-rounded, system-ui, sans-serif`;
  const logoTextWidth = logoText ? ctx.measureText(logoText).width : 0;
  const customWidths = parts
    .filter((part) => part.kind === 'text')
    .map((part) => {
      ctx.font = `600 ${part.size}px "LS Sans Rapi", system-ui, sans-serif`;
      return ctx.measureText(part.text ?? '').width;
    });
  ctx.font = `600 ${Math.max(11, area.h * 0.18)}px "LS Sans Rapi", system-ui, sans-serif`;
  const dateWidth = dateText ? ctx.measureText(dateText).width : 0;

  const spacing = 12;
  const totalWidth =
    logoWidth +
    logoTextWidth +
    customWidths.reduce((a, b) => a + b + spacing, 0) +
    (dateWidth ? dateWidth + spacing : 0);
  let x = area.x + padding;
  if (align === 'center') x = area.x + (area.w - totalWidth) / 2;
  else if (align === 'right') x = area.x + area.w - padding - totalWidth;

  if (footer.logoMode === 'main' || footer.logoMode === 'alt' || footer.logoMode === 'custom') {
    const source = footer.logoMode === 'custom' ? footer.customLogo : footer.logoMode === 'main' ? assets.logoMain : assets.logoAlt;
    const image = source ? assets.images.get(source) : null;
    if (image) {
      const img = image as HTMLImageElement;
      const ratio = img.naturalWidth / img.naturalHeight || 1;
      const height = logoSize;
      const width = Math.min(height * ratio, area.w * 0.4);
      ctx.drawImage(img, x, centerY - height / 2, width, height);
      x += width + spacing;
    } else {
      drawAppMark(ctx, x, centerY - logoSize / 2, logoSize);
      x += logoWidth + spacing;
    }
  }

  if (footer.logoMode === 'text') {
    ctx.fillStyle = ink;
    ctx.font = `800 ${Math.max(13, area.h * 0.24)}px "LS Sans Tebal", ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(assets.appName, x, centerY);
    x += logoTextWidth + spacing;
  }

  parts
    .filter((part) => part.kind === 'text')
    .forEach((part) => {
      ctx.fillStyle = ink;
      ctx.font = `600 ${part.size}px "LS Sans Rapi", system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(part.text ?? '', x, centerY);
      ctx.font = `600 ${part.size}px "LS Sans Rapi", system-ui, sans-serif`;
      x += ctx.measureText(part.text ?? '').width + spacing;
    });

  if (dateText) {
    ctx.fillStyle = sub;
    ctx.font = `600 ${Math.max(11, area.h * 0.18)}px "LS Sans Rapi", system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(dateText, x, centerY);
  }
  ctx.restore();
}

/* --------------------------------------------------------------- pipeline */
export function renderSession(
  canvas: HTMLCanvasElement,
  state: SessionState,
  assets: RenderAssets,
  options: RenderOptions = {},
): void {
  const layout = state.layout;
  const scale = options.scale ?? 1;
  const width = layout.width;
  const height = layout.height;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (state.stripShadow && !state.transparentBackground) {
    ctx.save();
    ctx.shadowColor = 'rgba(30,20,14,0.28)';
    ctx.shadowBlur = 18 * Math.max(1, scale * 0.6);
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#FFF6EC';
    ctx.fillRect(6, 6, width - 12, height - 12);
    ctx.restore();
  }

  if (!options.onlyPhotos) frameBase(ctx, layout, state, assets, width, height);

  const photos = options.photoOverride ?? state.photos;
  layout.slots.forEach((slot, index) => {
    const photo = photos[index] ?? null;
    if (photo) drawSlotPhoto(ctx, photo, slot, options.showSafeArea);
    else if (!options.onlyPhotos && !options.hideEmptySlots) drawEmptySlot(ctx, slot, index);
  });

  if (state.faceEffect) {
    const image = assets.images.get(state.faceEffect.asset);
    if (image) {
      const effect = state.faceEffect;
      const size = width * 0.5 * effect.scale;
      ctx.save();
      ctx.globalAlpha = 0.96;
      ctx.translate(effect.x * width, effect.y * height);
      ctx.rotate((effect.rotate * Math.PI) / 180);
      ctx.drawImage(image, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }

  if (!options.onlyPhotos) {
    frameOverlay(ctx, state, assets, width, height);
    state.stickers.forEach((sticker) => drawStickerLayer(ctx, sticker, assets));
    state.texts.forEach((text) => drawTextLayer(ctx, text, assets));
    drawFooter(ctx, state, assets, layout, options.date ?? new Date());
  }

  if (options.showSafeArea) {
    ctx.save();
    ctx.strokeStyle = 'rgba(138,169,232,0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.strokeRect(4, 4, width - 8, height - 8);
    ctx.restore();
  }
}

/** Thumbnail layout untuk pemilih layout. */
export function renderLayoutThumb(
  canvas: HTMLCanvasElement,
  layout: LayoutDefinition,
  accent = '#E9827A',
): void {
  const maxWidth = 120;
  const scale = Math.min(maxWidth / layout.width, maxWidth / layout.height);
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.round(layout.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);
  ctx.fillStyle = layout.background.type === 'transparent' ? '#FFFFFF' : layout.background.color;
  ctx.fillRect(0, 0, layout.width, layout.height);
  layout.slots.forEach((slot) => {
    ctx.save();
    applySlotRotation(ctx, slot);
    slotPath(ctx, slot);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.35;
    ctx.fill();
    ctx.restore();
  });
  if (layout.footer) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#2E211B';
    ctx.beginPath();
    ctx.roundRect(layout.footer.x, layout.footer.y, layout.footer.w, layout.footer.h * 0.5, 8);
    ctx.fill();
    ctx.restore();
  }
}
