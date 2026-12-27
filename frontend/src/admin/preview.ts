/** Pratinjau kecil di dasbor admin: strip contoh, frame, stiker, dan wajah ilustrasi. */

import { h } from '../lib/ui';
import { icon } from '../lib/icons';
import { PATTERN_OPTIONS } from '../lib/patterns';

interface FramePreviewState {
  kind: string;
  asset: string | null;
  config: {
    color?: string;
    from?: string;
    to?: string;
    angle?: number;
    pattern?: string;
    patternColor?: string;
    background?: string;
    mode?: string;
    opacity?: number;
    shadow?: boolean;
    border?: { width?: number; color?: string; radius?: number; style?: string };
  };
}

function photoBlock(label: string): HTMLElement {
  return h(
    'div',
    { class: 'adm-sample-photo' },
    h('span', { class: 'adm-sample-face' }, icon('face', { size: 40 })),
    h('span', { class: 'adm-sample-label', text: label }),
  );
}

export function sampleStrip(labels = ['1', '2', '3']): HTMLElement {
  return h('div', { class: 'adm-sample-strip' }, ...labels.map((label) => photoBlock(label)));
}

function patternBackground(key: string, ink: string, bg: string): string {
  const dot = (size: number, color: string) =>
    `radial-gradient(circle at ${size / 2}px ${size / 2}px, ${color} 2px, transparent 2.6px) 0 0 / ${size}px ${size}px`;
  switch (key) {
    case 'polka':
      return `${dot(16, ink)}, ${bg}`;
    case 'checker':
      return `repeating-conic-gradient(${ink} 0% 25%, ${bg} 0% 50%) 0 0 / 20px 20px`;
    case 'gingham':
      return `repeating-linear-gradient(0deg, ${ink}40 0 6px, transparent 6px 12px), repeating-linear-gradient(90deg, ${ink}40 0 6px, transparent 6px 12px), ${bg}`;
    case 'filmstrip':
      return `repeating-linear-gradient(90deg, ${ink} 0 8px, transparent 8px 22px), ${bg}`;
    case 'tornpaper':
      return `linear-gradient(135deg, ${bg} 0 8px, ${ink}22 8px 12px, ${bg} 12px) 0 0 / 24px 24px`;
    default:
      return `${dot(18, ink)}, ${bg}`;
  }
}

/** Pratinjau frame di atas strip 3 foto contoh. */
export function framePreview(state: FramePreviewState): HTMLElement {
  const config = state.config ?? {};
  const strip = sampleStrip();
  const frameStyle: Record<string, string> = {};
  const background = config.background ?? '#FFF6EC';
  if (state.kind === 'color') frameStyle.background = config.color ?? '#FFF6EC';
  else if (state.kind === 'gradient')
    frameStyle.background = `linear-gradient(${config.angle ?? 160}deg, ${config.from ?? '#F7C9C1'}, ${config.to ?? '#FFF6EC'})`;
  else if (state.kind === 'pattern')
    frameStyle.background = patternBackground(config.pattern ?? 'polka', config.patternColor ?? '#E9827A', background);
  else frameStyle.background = background;

  if (state.kind === 'image' && state.asset) {
    frameStyle.backgroundImage = `url("${state.asset}")`;
    frameStyle.backgroundSize = 'cover';
    frameStyle.backgroundPosition = 'center';
  }

  const border = config.border ?? {};
  if ((border.width ?? 0) > 0) {
    frameStyle.border = `${border.width}px ${border.style ?? 'solid'} ${border.color ?? '#3B2A23'}`;
    frameStyle.borderRadius = `${border.radius ?? 18}px`;
  }
  if (config.shadow) frameStyle.boxShadow = '6px 6px 0 rgba(46,33,27,0.28)';

  const cover = h('div', { class: 'adm-sample-frame', attrs: { style: Object.entries(frameStyle).map(([k, v]) => `${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}:${v}`).join(';') } });
  cover.append(strip);

  if (state.kind === 'overlay' && state.asset) {
    cover.append(
      h('img', {
        class: 'adm-sample-overlay',
        attrs: {
          src: state.asset,
          alt: 'Overlay frame',
          style: `opacity:${config.opacity ?? 1};object-fit:${config.mode === 'stretch' ? 'fill' : config.mode ?? 'contain'}`,
        },
      }),
    );
  }

  const label = PATTERN_OPTIONS.find((option) => option.key === config.pattern)?.label;
  return h(
    'div',
    { class: 'adm-preview-box' },
    h('span', { class: 'adm-preview-caption', text: `Pratinjau di strip contoh${label ? ` · pola ${label}` : ''}` }),
    h('div', { class: 'adm-preview-stage' }, cover),
  );
}

/** Pratinjau stiker di atas strip contoh. */
export function stickerPreview(asset: string | null, name = 'Stiker'): HTMLElement {
  const strip = sampleStrip();
  if (asset) {
    strip.append(
      h('img', {
        class: 'adm-sample-sticker',
        attrs: { src: asset, alt: name, style: 'left:52%;top:34%;width:34%;height:34%;object-fit:contain' },
      }),
    );
  }
  return h(
    'div',
    { class: 'adm-preview-box' },
    h('span', { class: 'adm-preview-caption', text: 'Pratinjau di strip contoh' }),
    h('div', { class: 'adm-preview-stage' }, strip),
  );
}

/** Ilustrasi wajah bawaan untuk pratinjau efek (bukan foto pengguna). */
export function faceIllustration(): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'adm-face-illustration';
  wrapper.innerHTML =
    '<svg viewBox="0 0 200 200" role="img" aria-label="Ilustrasi wajah untuk pratinjau">' +
    '<rect width="200" height="200" rx="18" fill="#FFF1E4"/>' +
    '<ellipse cx="100" cy="108" rx="56" ry="66" fill="#F7C9C1"/>' +
    '<circle cx="80" cy="96" r="6" fill="#3B2A23"/>' +
    '<circle cx="120" cy="96" r="6" fill="#3B2A23"/>' +
    '<path d="M84 128 q16 14 32 0" stroke="#3B2A23" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<path d="M62 68 q38 -26 76 0" stroke="#8A5A4A" stroke-width="7" fill="none" stroke-linecap="round"/>' +
    '</svg>';
  return wrapper;
}

const ANCHOR_POSITION: Record<string, { x: number; y: number }> = {
  head: { x: 50, y: 18 },
  forehead: { x: 50, y: 33 },
  left_eye: { x: 40, y: 48 },
  right_eye: { x: 60, y: 48 },
  nose: { x: 50, y: 55 },
  mouth: { x: 50, y: 66 },
  face: { x: 50, y: 50 },
};

/** Pratinjau efek wajah memakai ilustrasi bawaan. */
export function effectPreview(asset: string | null, anchor: string, scale: number, offsetX: number, offsetY: number): HTMLElement {
  const stage = h('div', { class: 'adm-effect-stage' }, faceIllustration());
  const spot = ANCHOR_POSITION[anchor] ?? ANCHOR_POSITION.face;
  if (asset) {
    const size = 34 * (scale || 1);
    stage.append(
      h('img', {
        class: 'adm-effect-overlay',
        attrs: {
          src: asset,
          alt: 'Overlay efek wajah',
          style: `left:${spot.x + offsetX * 100}%;top:${spot.y + offsetY * 100}%;width:${size}%;height:${size}%;transform:translate(-50%,-50%)`,
        },
      }),
    );
  }
  return h(
    'div',
    { class: 'adm-preview-box' },
    h('span', { class: 'adm-preview-caption', text: 'Pratinjau di ilustrasi wajah 200×200' }),
    stage,
  );
}
