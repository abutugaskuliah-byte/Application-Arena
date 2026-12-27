/** Ekspor hasil: PNG/JPG/GIF/PDF/ZIP, salin, bagikan, dan cetak. */

import { getBootstrap, loadAssetImage } from './assets';
import { buildPdf, type PdfPage } from './pdf';
import { renderSession, type RenderAssets } from './render';
import type { SessionState } from './types';
import { buildZip } from './zip';

export type SizePreset = 'standar' | 'tinggi' | 'sangat-tinggi';

const SIZE_SCALE: Record<SizePreset, number> = {
  standar: 1.6,
  tinggi: 2.3,
  'sangat-tinggi': 3.1,
};

export function scaleFor(preset: SizePreset, state: SessionState): number {
  const base = SIZE_SCALE[preset] ?? 1.6;
  const maxEdge = Math.max(state.layout.width, state.layout.height) * base;
  if (maxEdge <= 4096) return base;
  return 4096 / Math.max(state.layout.width, state.layout.height);
}

export function fileStamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function outputName(extension: string, date = new Date()): string {
  return `lensastrip-${fileStamp(date)}.${extension}`;
}

export async function buildRenderAssets(state: SessionState): Promise<RenderAssets> {
  const settings = (await getBootstrap()).settings;
  const urls = new Set<string>();
  if (state.frame.asset) urls.add(state.frame.asset);
  state.stickers.forEach((sticker) => urls.add(sticker.src));
  if (state.faceEffect?.asset) urls.add(state.faceEffect.asset);
  if (state.footer.customLogo) urls.add(state.footer.customLogo);
  if (settings.logo_main) urls.add(settings.logo_main);
  if (settings.logo_alt) urls.add(settings.logo_alt);
  urls.add('builtin-strip-mark');

  const images = new Map<string, CanvasImageSource>();
  await Promise.all(
    Array.from(urls).map(async (url) => {
      if (url === 'builtin-strip-mark') return;
      try {
        images.set(url, await loadAssetImage(url));
      } catch {
        /* aset opsional: tetap render tanpa gambar ini */
      }
    }),
  );

  const fonts = new Map<number, string>();
  const { getFonts } = await import('./assets');
  const fontsList = await getFonts();
  fontsList.forEach((font) => fonts.set(font.id, font.family));
  // Pastikan font yang dipakai lapisan teks sudah terdaftar.
  const usedFamilies = new Set(state.texts.map((text) => text.fontFamily));
  fontsList.forEach((font) => {
    if (usedFamilies.has(font.family)) fonts.set(font.id, font.family);
  });

  return {
    images,
    appName: settings.app_name,
    logoMain: settings.logo_main,
    logoAlt: settings.logo_alt,
    footerNote: settings.footer_note,
    fonts,
  };
}

export function renderToCanvas(
  state: SessionState,
  assets: RenderAssets,
  scale = 1,
  options: { hideEmptySlots?: boolean; photoOverride?: (SessionState['photos'][number])[]; onlyPhotos?: boolean } = {},
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  renderSession(canvas, state, assets, { scale, ...options });
  return canvas;
}

export async function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: 'png' | 'jpeg',
  quality = 0.94,
): Promise<Blob> {
  const target = canvas;
  if (format === 'jpeg') {
    // JPEG tidak mendukung transparan: ratakan ke krem.
    const flat = document.createElement('canvas');
    flat.width = canvas.width;
    flat.height = canvas.height;
    const ctx = flat.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFF7F0';
      ctx.fillRect(0, 0, flat.width, flat.height);
      ctx.drawImage(canvas, 0, 0);
    }
    return toBlob(flat, 'image/jpeg', quality);
  }
  return toBlob(target, 'image/png');
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality = 0.94): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Gagal membuat berkas gambar.'))),
      type,
      quality,
    );
  });
}

export async function exportStill(
  state: SessionState,
  assets: RenderAssets,
  options: { format: 'png' | 'jpeg'; size: SizePreset; quality?: number },
): Promise<{ blob: Blob; filename: string; width: number; height: number }> {
  const canvas = renderToCanvas(state, assets, scaleFor(options.size, state));
  const blob = await canvasToBlob(canvas, options.format, options.quality ?? 0.94);
  return {
    blob,
    filename: outputName(options.format === 'png' ? 'png' : 'jpg'),
    width: canvas.width,
    height: canvas.height,
  };
}

/* ------------------------------------------------------------------- GIF */
export async function exportGif(
  state: SessionState,
  assets: RenderAssets,
  options: { delayMs?: number; size?: SizePreset; onProgress?: (ratio: number) => void } = {},
): Promise<{ blob: Blob; filename: string }> {
  const photos = state.photos.filter(Boolean) as NonNullable<SessionState['photos'][number]>[];
  if (photos.length === 0) throw new Error('Belum ada foto untuk dibuat GIF.');
  if (typeof Worker === 'undefined') throw new Error('Browser ini tidak mendukung Web Worker untuk membuat GIF.');

  const scale = Math.min(scaleFor(options.size ?? 'standar', state), 2.2);
  const delay = options.delayMs ?? 800;
  const frames: Array<{ buffer: ArrayBuffer; delayMs: number }> = [];
  let width = 0;
  let height = 0;

  for (const photo of photos) {
    const override = state.photos.map(() => null as SessionState['photos'][number]);
    const index = state.photos.indexOf(photo);
    override[index] = photo;
    const canvas = renderToCanvas(state, assets, scale, { photoOverride: override, hideEmptySlots: true });
    width = canvas.width;
    height = canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    const data = ctx.getImageData(0, 0, width, height);
    frames.push({ buffer: data.data.buffer, delayMs: delay });
  }
  if (frames.length === 0) throw new Error('Gagal menyiapkan frame GIF.');
  if (frames.length === 1) frames.push({ ...frames[0] });

  const worker = new Worker('/assets/gif-worker.js');
  try {
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent) => {
        const data = event.data as { type: string; buffer?: ArrayBuffer; ratio?: number; message?: string };
        if (data.type === 'progress' && data.ratio !== undefined) options.onProgress?.(data.ratio);
        if (data.type === 'done' && data.buffer) resolve(data.buffer);
        if (data.type === 'error') reject(new Error(data.message ?? 'Gagal membuat GIF.'));
      };
      worker.onerror = () => reject(new Error('Encoder GIF gagal dimuat.'));
      worker.postMessage(
        { type: 'encode', width, height, frames },
        frames.map((frame) => frame.buffer),
      );
    });
    options.onProgress?.(1);
    return { blob: new Blob([buffer], { type: 'image/gif' }), filename: outputName('gif') };
  } finally {
    worker.terminate();
  }
}

/* ------------------------------------------------------------------- PDF */
export async function exportPdf(
  state: SessionState,
  assets: RenderAssets,
  options: { page: PdfPage; copies?: number; size?: SizePreset },
): Promise<{ blob: Blob; filename: string }> {
  const canvas = renderToCanvas(state, assets, scaleFor(options.size ?? 'sangat-tinggi', state));
  const jpegBlob = await canvasToBlob(canvas, 'jpeg', 0.92);
  const jpeg = new Uint8Array(await jpegBlob.arrayBuffer());
  const settings = (await getBootstrap()).settings;
  const blob = buildPdf({
    jpeg,
    imageWidth: canvas.width,
    imageHeight: canvas.height,
    page: options.page,
    copies: options.copies ?? (options.page === 'a4' ? 3 : 1),
    title: `${settings.app_name} - ${state.layoutName}`,
  });
  return { blob, filename: outputName('pdf') };
}

/* ------------------------------------------------------------------- ZIP */
export async function exportZip(
  state: SessionState,
  assets: RenderAssets,
  options: { size: SizePreset; quality: number },
): Promise<{ blob: Blob; filename: string }> {
  const entries: Array<{ name: string; data: Uint8Array }> = [];
  const stamp = fileStamp();

  const png = await exportStill(state, assets, { format: 'png', size: options.size });
  entries.push({ name: `lensastrip-${stamp}.png`, data: new Uint8Array(await png.blob.arrayBuffer()) });

  const jpg = await exportStill(state, assets, { format: 'jpeg', size: options.size, quality: options.quality });
  entries.push({ name: `lensastrip-${stamp}.jpg`, data: new Uint8Array(await jpg.blob.arrayBuffer()) });

  if (state.photos.some(Boolean)) {
    try {
      const gif = await exportGif(state, assets, { size: 'standar' });
      entries.push({ name: `lensastrip-${stamp}.gif`, data: new Uint8Array(await gif.blob.arrayBuffer()) });
    } catch {
      /* GIF opsional di ZIP */
    }
    try {
      const pdf = await exportPdf(state, assets, { page: 'a4' });
      entries.push({ name: `lensastrip-${stamp}.pdf`, data: new Uint8Array(await pdf.blob.arrayBuffer()) });
    } catch {
      /* PDF opsional di ZIP */
    }
  }
  if (state.liveClip) {
    const extension = state.liveClipFormat ?? 'webm';
    entries.push({
      name: `lensastrip-${stamp}-live.${extension}`,
      data: new Uint8Array(await state.liveClip.arrayBuffer()),
    });
  }

  return { blob: buildZip(entries), filename: outputName('zip') };
}

/* -------------------------------------------------- clipboard & share */
export async function copyImageToClipboard(blob: Blob): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    throw new Error('Browser ini belum mendukung menyalin gambar ke clipboard.');
  }
  await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
}

export function canShareFiles(): boolean {
  return typeof navigator.canShare === 'function' && typeof navigator.share === 'function';
}

export async function shareImage(blob: Blob, filename: string): Promise<boolean> {
  if (!canShareFiles()) return false;
  const file = new File([blob], filename, { type: blob.type });
  if (!navigator.canShare({ files: [file] })) return false;
  await navigator.share({
    files: [file],
    title: 'Hasil LensaStrip',
    text: 'Dibuat dengan LensaStrip',
  });
  return true;
}

export function openPrintView(state: SessionState, assets: RenderAssets): void {
  const canvas = renderToCanvas(state, assets, Math.min(scaleFor('sangat-tinggi', state), 2.4));
  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const area = document.createElement('div');
  area.className = 'print-area';
  const image = document.createElement('img');
  image.src = dataUrl;
  image.alt = 'Hasil LensaStrip siap cetak';
  area.append(image);
  document.body.append(area);
  const cleanup = () => {
    area.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  window.setTimeout(cleanup, 60_000);
}

/* ------------------------------------------------------------------ QR */
export async function uploadForQr(
  state: SessionState,
  assets: RenderAssets,
  options: { format: 'png' | 'jpeg' | 'gif' | 'pdf'; size: SizePreset; quality: number },
): Promise<{
  token: string;
  revoke_token: string;
  expires_at: string;
  remaining_seconds: number;
  page_url: string;
  file_name: string;
}> {
  const { api } = await import('./api');
  let blob: Blob;
  let filename: string;
  if (options.format === 'gif') {
    const gif = await exportGif(state, assets, { size: options.size });
    blob = gif.blob;
    filename = gif.filename;
  } else if (options.format === 'pdf') {
    const pdf = await exportPdf(state, assets, { page: 'a6' });
    blob = pdf.blob;
    filename = pdf.filename;
  } else {
    const still = await exportStill(state, assets, {
      format: options.format,
      size: options.size,
      quality: options.quality,
    });
    blob = still.blob;
    filename = still.filename;
  }
  const form = new FormData();
  form.append('file', blob, filename);
  form.append('file_name', filename);
  return api('/api/qr', { method: 'POST', form });
}
