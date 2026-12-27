/** Interaksi drag & pinch pada pratinjau (stiker, teks, efek wajah). */

import type { StudioCtx } from './context';
import type { StickerLayer, TextLayer } from '../lib/types';

type Point = { x: number; y: number };

function rotatePoint(px: number, py: number, cx: number, cy: number, angleDeg: number): Point {
  const angle = (angleDeg * Math.PI) / 180;
  const dx = px - cx;
  const dy = py - cy;
  return {
    x: cx + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: cy + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
}

function hitSticker(sticker: StickerLayer, point: Point): boolean {
  const local = rotatePoint(point.x, point.y, sticker.x, sticker.y, -sticker.rotate);
  return (
    Math.abs(local.x - sticker.x) <= sticker.w / 2 &&
    Math.abs(local.y - sticker.y) <= sticker.h / 2
  );
}

function textBounds(layer: TextLayer): { x: number; y: number; w: number; h: number } {
  const lines = layer.text.split('\n').length;
  const height = Math.max(layer.fontSize, lines * layer.fontSize * layer.lineHeight);
  return { x: layer.x, y: layer.y, w: Math.max(layer.width, 60), h: height };
}

function hitText(layer: TextLayer, point: Point): boolean {
  const bounds = textBounds(layer);
  const local = rotatePoint(point.x, point.y, bounds.x, bounds.y, -layer.rotate);
  return (
    Math.abs(local.x - bounds.x) <= bounds.w / 2 && Math.abs(local.y - bounds.y) <= bounds.h / 2
  );
}

export function attachPreviewInteractions(ctx: StudioCtx): () => void {
  const canvas = ctx.canvas;
  let dragging: { kind: 'sticker' | 'text' | 'effect'; id: string; offsetX: number; offsetY: number } | null = null;
  const pointers = new Map<number, Point>();
  let pinchStart: { distance: number; angle: number; scale: number; rotation: number; center: Point } | null = null;

  const toLayout = (event: PointerEvent): Point => {
    const rect = canvas.getBoundingClientRect();
    const state = ctx.state();
    const scaleX = state.layout.width / rect.width;
    const scaleY = state.layout.height / rect.height;
    return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const point = toLayout(event);
    pointers.set(event.pointerId, point);
    canvas.setPointerCapture(event.pointerId);
    const state = ctx.state();

    if (pointers.size === 2) {
      const [a, b] = Array.from(pointers.values());
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const target = getTarget(state, ctx);
      if (target) {
        ctx.beginGesture();
        pinchStart = {
          distance,
          angle: Math.atan2(b.y - a.y, b.x - a.x),
          scale: target.kind === 'sticker' ? target.sticker.w : target.kind === 'effect' ? (state.faceEffect?.scale ?? 1) : 1,
          rotation: target.kind === 'sticker' ? target.sticker.rotate : target.kind === 'text' ? target.text.rotate : (state.faceEffect?.rotate ?? 0),
          center: target.kind === 'sticker'
            ? { x: target.sticker.x, y: target.sticker.y }
            : target.kind === 'text'
              ? { x: target.text.x, y: target.text.y }
              : { x: (state.faceEffect?.x ?? 0.5) * state.layout.width, y: (state.faceEffect?.y ?? 0.5) * state.layout.height },
        };
      }
      return;
    }

    // Prioritas: stiker teratas → teks teratas → efek wajah.
    for (let index = state.stickers.length - 1; index >= 0; index -= 1) {
      const sticker = state.stickers[index];
      if (sticker.locked) continue;
      if (hitSticker(sticker, point)) {
        ctx.select('sticker', sticker.id);
        dragging = { kind: 'sticker', id: sticker.id, offsetX: point.x - sticker.x, offsetY: point.y - sticker.y };
        ctx.beginGesture();
        ctx.rerenderPanel();
        return;
      }
    }
    for (let index = state.texts.length - 1; index >= 0; index -= 1) {
      const text = state.texts[index];
      if (hitText(text, point)) {
        ctx.select('text', text.id);
        dragging = { kind: 'text', id: text.id, offsetX: point.x - text.x, offsetY: point.y - text.y };
        ctx.beginGesture();
        ctx.rerenderPanel();
        return;
      }
    }
    if (state.faceEffect) {
      const fx = state.faceEffect.x * state.layout.width;
      const fy = state.faceEffect.y * state.layout.height;
      const size = state.layout.width * 0.5 * state.faceEffect.scale;
      if (Math.abs(point.x - fx) <= size / 2 && Math.abs(point.y - fy) <= size / 2) {
        dragging = { kind: 'effect', id: 'effect', offsetX: point.x - fx, offsetY: point.y - fy };
        ctx.beginGesture();
        ctx.rerenderPanel();
        return;
      }
    }
    ctx.select(null);
    ctx.rerenderPanel();
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    const point = toLayout(event);
    pointers.set(event.pointerId, point);
    const state = ctx.state();

    if (pointers.size === 2 && pinchStart) {
      const [a, b] = Array.from(pointers.values());
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const ratio = distance / Math.max(1, pinchStart.distance);
      const rotationDelta = ((angle - pinchStart.angle) * 180) / Math.PI;
      const target = getTarget(state, ctx);
      if (!target) return;
      if (target.kind === 'sticker') {
        ctx.live((draft) => {
          const sticker = draft.stickers.find((item) => item.id === target.sticker.id);
          if (!sticker) return;
          const base = target.sticker;
          const newWidth = Math.max(28, Math.min(draft.layout.width * 1.6, base.w * ratio));
          const newHeight = (base.h / base.w) * newWidth;
          sticker.w = newWidth;
          sticker.h = newHeight;
          sticker.rotate = pinchStart!.rotation + rotationDelta;
          const rotated = rotatePoint(sticker.x, sticker.y, pinchStart!.center.x, pinchStart!.center.y, 0);
          sticker.x = rotated.x;
          sticker.y = rotated.y;
        }, 'pinch');
      } else if (target.kind === 'text') {
        ctx.live((draft) => {
          const text = draft.texts.find((item) => item.id === target.text.id);
          if (!text) return;
          text.fontSize = Math.max(10, Math.min(draft.layout.width * 0.4, target.text.fontSize * ratio));
          text.rotate = pinchStart!.rotation + rotationDelta;
        }, 'pinch');
      } else if (state.faceEffect) {
        ctx.live((draft) => {
          if (!draft.faceEffect) return;
          draft.faceEffect.scale = Math.max(0.15, Math.min(3, pinchStart!.scale * ratio));
          draft.faceEffect.rotate = pinchStart!.rotation + rotationDelta;
        }, 'pinch');
      }
      ctx.renderPreview();
      return;
    }

    if (!dragging) return;
    const layout = state.layout;
    ctx.live((draft) => {
      if (dragging!.kind === 'sticker') {
        const sticker = draft.stickers.find((item) => item.id === dragging!.id);
        if (!sticker) return;
        sticker.x = Math.max(-layout.width * 0.2, Math.min(layout.width * 1.2, point.x - dragging!.offsetX));
        sticker.y = Math.max(-layout.height * 0.2, Math.min(layout.height * 1.2, point.y - dragging!.offsetY));
      } else if (dragging!.kind === 'text') {
        const text = draft.texts.find((item) => item.id === dragging!.id);
        if (!text) return;
        text.x = Math.max(-layout.width * 0.2, Math.min(layout.width * 1.2, point.x - dragging!.offsetX));
        text.y = Math.max(-layout.height * 0.2, Math.min(layout.height * 1.2, point.y - dragging!.offsetY));
      } else if (draft.faceEffect) {
        draft.faceEffect.x = Math.max(0, Math.min(1, (point.x - dragging!.offsetX) / layout.width));
        draft.faceEffect.y = Math.max(0, Math.min(1, (point.y - dragging!.offsetY) / layout.height));
      }
    }, 'drag');
    ctx.renderPreview();
  };

  const onPointerUp = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinchStart = null;
    if (dragging) {
      dragging = null;
      ctx.endGesture();
      ctx.rerenderPanel();
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.style.touchAction = 'none';

  return () => {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
  };
}

interface Target {
  kind: 'sticker';
  sticker: StickerLayer;
}
interface TargetText {
  kind: 'text';
  text: TextLayer;
}
interface TargetEffect {
  kind: 'effect';
}

type AnyTarget = Target | TargetText | TargetEffect;

function getTarget(state: ReturnType<StudioCtx['state']>, ctx: StudioCtx): AnyTarget | null {
  if (ctx.selection.stickerId) {
    const sticker = state.stickers.find((item) => item.id === ctx.selection.stickerId);
    if (sticker) return { kind: 'sticker', sticker };
  }
  if (ctx.selection.textId) {
    const text = state.texts.find((item) => item.id === ctx.selection.textId);
    if (text) return { kind: 'text', text };
  }
  if (state.faceEffect) return { kind: 'effect' };
  return null;
}
