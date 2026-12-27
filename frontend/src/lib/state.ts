/** Status sesi photobooth + undo/redo + draft lokal. */

import { saveDraft } from './idb';
import type {
  FilterPreset,
  FooterConfig,
  Layout,
  LayoutDefinition,
  Photo,
  SessionState,
  StickerLayer,
  TextLayer,
} from './types';
import { ZERO_ADJUSTMENT } from './types';
import { uid } from './ui';

export const EMPTY_FOOTER: FooterConfig = {
  logoMode: 'main',
  customLogo: null,
  dateOn: true,
  timeOn: false,
  dateFormat: 'id-short',
  align: 'center',
  bg: 'transparent',
  bgOpacity: 0.65,
  customText: '',
};

export function cloneLayout(definition: LayoutDefinition): LayoutDefinition {
  return JSON.parse(JSON.stringify(definition)) as LayoutDefinition;
}

export function cloneState(state: SessionState): SessionState {
  return {
    ...state,
    layout: cloneLayout(state.layout),
    photos: state.photos.map((photo) => (photo ? { ...photo, adjust: { ...photo.adjust } } : null)),
    frame: { ...state.frame, config: JSON.parse(JSON.stringify(state.frame.config)) },
    stickers: state.stickers.map((sticker) => ({ ...sticker })),
    texts: state.texts.map((text) => ({ ...text })),
    footer: { ...state.footer },
    faceEffect: state.faceEffect ? { ...state.faceEffect } : null,
  };
}

export function createSession(layout: Layout, mode: 'booth' | 'manual'): SessionState {
  const definition = cloneLayout(layout.definition);
  return {
    mode,
    layoutId: layout.id,
    layoutName: layout.name,
    layout: definition,
    photos: Array.from({ length: definition.slots.length }, () => null),
    frame: {
      id: null,
      kind: 'color',
      config: {
        color: definition.background.color === 'transparent' ? '#FFF6EC' : definition.background.color,
        background: definition.background.color,
        border: { width: 0, color: '#3B2A23', radius: 18, style: 'solid' },
        shadow: true,
      },
      asset: null,
      name: 'Warna dasar',
    },
    stickers: [],
    texts: [],
    footer: { ...EMPTY_FOOTER },
    transparentBackground: definition.background.type === 'transparent',
    stripShadow: false,
    faceEffect: null,
    filterPreset: 'normal',
    liveClip: null,
    liveClipFormat: null,
    downloaded: false,
    createdAt: new Date().toISOString(),
  };
}

export function makePhoto(init: Partial<Photo> & Pick<Photo, 'src' | 'width' | 'height'>): Photo {
  return {
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    rotate: 0,
    flipH: false,
    preset: 'normal',
    adjust: { ...ZERO_ADJUSTMENT },
    origin: 'upload',
    thumb: '',
    ...init,
  };
}

export function newStickerLayer(src: string, name: string, canvasWidth: number): StickerLayer {
  const size = canvasWidth * 0.24;
  return {
    id: uid('sticker'),
    src,
    name,
    x: canvasWidth / 2,
    y: canvasWidth / 2,
    w: size,
    h: size,
    rotate: 0,
    opacity: 1,
    flipH: false,
    flipV: false,
    locked: false,
  };
}

export function newTextLayer(canvasWidth: number, canvasHeight: number, family = 'LS Sans Tebal'): TextLayer {
  return {
    id: uid('text'),
    text: 'Tulis di sini',
    fontId: null,
    fontFamily: family,
    fontSize: Math.round(canvasWidth * 0.075),
    color: '#2E211B',
    outlineColor: '#FFF6EC',
    outlineWidth: 0,
    shadow: false,
    opacity: 1,
    rotate: 0,
    align: 'center',
    letterSpacing: 0,
    lineHeight: 1.15,
    curve: 0,
    x: canvasWidth / 2,
    y: canvasHeight * 0.12,
    width: canvasWidth * 0.7,
  };
}

type Listener = (state: SessionState, reason: string) => void;
export type Mutator = (draft: SessionState) => void;

export class SessionStore {
  state: SessionState;
  private past: SessionState[] = [];
  private future: SessionState[] = [];
  private listeners = new Set<Listener>();
  private saveTimer = 0;
  readonly historyLimit = 40;

  constructor(state: SessionState) {
    this.state = state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(reason: string): void {
    this.listeners.forEach((listener) => listener(this.state, reason));
    this.scheduleDraftSave();
  }

  private gestureOpen = false;

  /** Tandai awal satu gerakan (mis. geser slider) supaya undo tidak membanjir. */
  beginGesture(): void {
    if (this.gestureOpen) return;
    this.gestureOpen = true;
    this.past.push(cloneState(this.state));
    if (this.past.length > this.historyLimit) this.past.shift();
    this.future = [];
  }

  endGesture(): void {
    this.gestureOpen = false;
  }

  /** Ubah status tanpa menyentuh riwayat (dipakai selama gerakan berlangsung). */
  live(mutator: Mutator, reason = 'ubah'): void {
    mutator(this.state);
    this.notify(reason);
  }

  /** Ubah status; otomatis tercatat di riwayat undo. */
  mutate(mutator: Mutator, reason = 'ubah'): void {
    this.past.push(cloneState(this.state));
    if (this.past.length > this.historyLimit) this.past.shift();
    this.future = [];
    mutator(this.state);
    this.notify(reason);
  }

  /** Ganti status tanpa menambah riwayat (mis. memuat draft). */
  replace(state: SessionState, reason = 'ganti'): void {
    this.past = [];
    this.future = [];
    this.state = state;
    this.notify(reason);
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  undo(): void {
    const previous = this.past.pop();
    if (!previous) return;
    this.future.push(cloneState(this.state));
    this.state = previous;
    this.notify('undo');
  }

  redo(): void {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(cloneState(this.state));
    this.state = next;
    this.notify('redo');
  }

  /** Refresh tampilan tanpa mengubah riwayat. */
  touch(reason = 'render'): void {
    this.listeners.forEach((listener) => listener(this.state, reason));
  }

  markDownloaded(): void {
    this.state.downloaded = true;
    this.touch('unduh');
    this.scheduleDraftSave(true);
  }

  private scheduleDraftSave(immediate = false): void {
    window.clearTimeout(this.saveTimer);
    const persist = () => {
      void saveDraftForState(this.state).catch(() => undefined);
    };
    if (immediate) persist();
    else this.saveTimer = window.setTimeout(persist, 1500);
  }
}

/* ---------------------------------------------------- draft serialisasi */
export interface SerializedSession {
  version: 1;
  mode: 'booth' | 'manual';
  layoutId: number;
  layout: LayoutDefinition;
  layoutName: string;
  photos: Array<string | null>;
  frame: SessionState['frame'];
  stickers: Array<Omit<StickerLayer, 'id'> & { id: string }>;
  texts: TextLayer[];
  footer: FooterConfig;
  transparentBackground: boolean;
  stripShadow: boolean;
  faceEffect: SessionState['faceEffect'];
  filterPreset?: FilterPreset;
  createdAt: string;
  savedAt: string;
}

const DRAFT_PHOTO_MAX = 1400;

async function sourceToDataUrl(photo: Photo): Promise<string> {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, DRAFT_PHOTO_MAX / Math.max(photo.width, photo.height));
  canvas.width = Math.round(photo.width * scale);
  canvas.height = Math.round(photo.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return photo.thumb;
  ctx.drawImage(photo.src as CanvasImageSource, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

export async function serializeSession(state: SessionState): Promise<SerializedSession> {
  const photos = await Promise.all(
    state.photos.map(async (photo) => (photo ? await sourceToDataUrl(photo) : null)),
  );
  return {
    version: 1,
    mode: state.mode,
    layoutId: state.layoutId,
    layout: state.layout,
    layoutName: state.layoutName,
    photos,
    frame: state.frame,
    stickers: state.stickers,
    texts: state.texts,
    footer: state.footer,
    transparentBackground: state.transparentBackground,
    stripShadow: state.stripShadow,
    faceEffect: state.faceEffect,
    filterPreset: state.filterPreset,
    createdAt: state.createdAt,
    savedAt: new Date().toISOString(),
  };
}

export async function saveDraftForState(state: SessionState): Promise<void> {
  if (!state.photos.some(Boolean)) return;
  await saveDraft(await serializeSession(state));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Gagal memuat foto draft'));
    image.src = src;
  });
}

export async function hydrateSession(data: SerializedSession): Promise<SessionState> {
  const photos: (Photo | null)[] = [];
  for (const source of data.photos) {
    if (!source) {
      photos.push(null);
      continue;
    }
    const image = await loadImage(source);
    photos.push(
      makePhoto({
        src: image,
        thumb: source,
        width: image.naturalWidth,
        height: image.naturalHeight,
        origin: 'upload',
      }),
    );
  }
  return {
    mode: data.mode,
    layoutId: data.layoutId,
    layout: data.layout,
    layoutName: data.layoutName,
    photos,
    frame: data.frame,
    stickers: data.stickers,
    texts: data.texts,
    footer: data.footer,
    transparentBackground: data.transparentBackground,
    stripShadow: data.stripShadow,
    faceEffect: data.faceEffect ?? null,
    filterPreset: data.filterPreset ?? 'normal',
    liveClip: null,
    liveClipFormat: null,
    downloaded: false,
    createdAt: data.createdAt ?? new Date().toISOString(),
  };
}

/** Nomor slot kosong berikutnya, atau -1 bila penuh. */
export function nextEmptySlot(state: SessionState): number {
  return state.photos.findIndex((photo) => !photo);
}

export function countFilled(state: SessionState): number {
  return state.photos.filter(Boolean).length;
}
