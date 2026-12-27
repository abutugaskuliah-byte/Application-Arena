/** Pemuatan konten admin secara malas (bootstrap, layout, frame, stiker, font). */

import { api } from './api';
import type {
  Bootstrap,
  FaceEffectAsset,
  FontAsset,
  FrameAsset,
  Layout,
  PagedList,
  StickerAsset,
} from './types';

let bootstrapCache: Bootstrap | null = null;
let layoutsCache: Layout[] | null = null;
let fontsCache: FontAsset[] | null = null;
let effectsCache: { enabled: boolean; items: FaceEffectAsset[] } | null = null;
const framePages = new Map<string, PagedList<FrameAsset>>();
const stickerPages = new Map<string, PagedList<StickerAsset>>();
const imageCache = new Map<string, Promise<HTMLImageElement>>();
const fontLoads = new Map<number, Promise<string>>();

export async function getBootstrap(force = false): Promise<Bootstrap> {
  if (bootstrapCache && !force) return bootstrapCache;
  bootstrapCache = await api<Bootstrap>('/api/public/bootstrap');
  return bootstrapCache;
}

export function cachedBootstrap(): Bootstrap | null {
  return bootstrapCache;
}

export async function getLayouts(force = false): Promise<Layout[]> {
  if (layoutsCache && !force) return layoutsCache;
  const data = await api<{ items: Layout[] }>('/api/public/layouts');
  layoutsCache = data.items;
  return layoutsCache;
}

export async function getFonts(force = false): Promise<FontAsset[]> {
  if (fontsCache && !force) return fontsCache;
  const data = await api<{ items: FontAsset[] }>('/api/public/fonts');
  fontsCache = data.items;
  return fontsCache;
}

export async function getFaceEffects(force = false): Promise<{ enabled: boolean; items: FaceEffectAsset[] }> {
  if (effectsCache && !force) return effectsCache;
  effectsCache = await api<{ enabled: boolean; items: FaceEffectAsset[] }>('/api/public/face-effects');
  return effectsCache;
}

export async function getFrames(params: {
  kind?: string;
  category?: string;
  q?: string;
  page?: number;
  perPage?: number;
  force?: boolean;
}): Promise<PagedList<FrameAsset>> {
  const query = new URLSearchParams();
  if (params.kind) query.set('kind', params.kind);
  if (params.category && params.category !== 'semua') query.set('category', params.category);
  if (params.q) query.set('q', params.q);
  query.set('page', String(params.page ?? 1));
  query.set('per_page', String(params.perPage ?? 36));
  const key = query.toString();
  if (!params.force && framePages.has(key)) return framePages.get(key)!;
  const data = await api<PagedList<FrameAsset>>(`/api/public/frames?${key}`);
  framePages.set(key, data);
  return data;
}

export async function getAllFrames(params: { kind?: string; category?: string; q?: string } = {}): Promise<FrameAsset[]> {
  const items: FrameAsset[] = [];
  let page = 1;
  for (;;) {
    const result = await getFrames({ ...params, page, perPage: 60, force: page === 1 });
    items.push(...result.items);
    if (!result.has_more || page > 6) break;
    page += 1;
  }
  return items;
}

export async function getStickers(params: {
  category?: string;
  q?: string;
  page?: number;
  perPage?: number;
  force?: boolean;
}): Promise<PagedList<StickerAsset>> {
  const query = new URLSearchParams();
  if (params.category && params.category !== 'semua') query.set('category', params.category);
  if (params.q) query.set('q', params.q);
  query.set('page', String(params.page ?? 1));
  query.set('per_page', String(params.perPage ?? 36));
  const key = query.toString();
  if (!params.force && stickerPages.has(key)) return stickerPages.get(key)!;
  const data = await api<PagedList<StickerAsset>>(`/api/public/stickers?${key}`);
  stickerPages.set(key, data);
  return data;
}

export function clearAssetCaches(): void {
  bootstrapCache = null;
  layoutsCache = null;
  fontsCache = null;
  effectsCache = null;
  framePages.clear();
  stickerPages.clear();
}

/** Muat gambar aset dengan cache; URL sama hanya diunduh sekali. */
export function loadAssetImage(url: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(url);
  if (cached) return cached;
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => {
      imageCache.delete(url);
      reject(new Error(`Aset gagal dimuat: ${url}`));
    };
    image.src = url;
  });
  imageCache.set(url, promise);
  return promise;
}

export function preloadAssets(urls: Array<string | null | undefined>): Promise<void> {
  const list = urls.filter((url): url is string => !!url);
  return Promise.all(list.map((url) => loadAssetImage(url).catch(() => undefined))).then(() => undefined);
}

/** Daftarkan font WOFF2 ke dokumen hanya saat benar-benar dipakai. */
export async function ensureFont(font: FontAsset): Promise<string> {
  const existing = fontLoads.get(font.id);
  if (existing) return existing;
  const promise = (async () => {
    try {
      const face = new FontFace(font.family, `url(${font.asset})`, {
        weight: font.weight || '400',
        display: 'swap',
      });
      await face.load();
      document.fonts.add(face);
      return font.family;
    } catch {
      return font.family;
    }
  })();
  fontLoads.set(font.id, promise);
  return promise;
}

export async function ensureDefaultFonts(): Promise<void> {
  const fonts = await getFonts();
  await Promise.all(fonts.slice(0, 2).map((font) => ensureFont(font)));
}

export function usagePing(type: 'frame' | 'sticker' | 'face_effect' | 'layout', id: number): void {
  void api('/api/public/usage', { method: 'POST', body: { type, id } }).catch(() => undefined);
}
