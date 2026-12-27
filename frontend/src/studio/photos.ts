/** Utilitas foto: unggahan, penempatan slot, urutan, dan transformasi. */

import { makePhoto, nextEmptySlot } from '../lib/state';
import type { Photo, SessionState } from '../lib/types';
import type { StudioCtx } from './context';

const WORK_MAX_EDGE = 2048;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];

export function acceptString(): string {
  return ACCEPTED.join(',');
}

async function downscale(source: CanvasImageSource, width: number, height: number): Promise<HTMLCanvasElement> {
  const scale = Math.min(1, WORK_MAX_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

function thumbOf(canvas: HTMLCanvasElement): string {
  const thumb = document.createElement('canvas');
  const scale = 320 / Math.max(canvas.width, canvas.height);
  thumb.width = Math.round(canvas.width * scale);
  thumb.height = Math.round(canvas.height * scale);
  thumb.getContext('2d')?.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  return thumb.toDataURL('image/jpeg', 0.72);
}

export async function fileToPhoto(file: File): Promise<Photo> {
  if (!ACCEPTED.includes(file.type)) {
    throw new Error(`${file.name}: format tidak didukung. Pakai JPG, PNG, WebP, atau AVIF.`);
  }
  if (file.size > 25 * 1024 * 1024) {
    throw new Error(`${file.name}: ukuran lebih dari 25 MB. Perkecil dulu, ya.`);
  }
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await createImageBitmap(file);
  } catch {
    source = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      const url = URL.createObjectURL(file);
      image.onload = () => {
        resolve(image);
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      };
      image.onerror = () => reject(new Error(`${file.name}: gambar tidak bisa dibaca.`));
      image.src = url;
    });
  }
  const width = 'naturalWidth' in source ? source.naturalWidth : source.width;
  const height = 'naturalHeight' in source ? source.naturalHeight : source.height;
  if (!width || !height) throw new Error(`${file.name}: gambar kosong.`);
  const canvas = await downscale(source, width, height);
  const bitmap = await createImageBitmap(canvas);
  return makePhoto({
    src: bitmap,
    width: bitmap.width,
    height: bitmap.height,
    thumb: thumbOf(canvas),
    origin: 'upload',
    blob: file,
  });
}

export function photoFromCapture(capture: { bitmap: ImageBitmap; blob: Blob; thumb: string; width: number; height: number }): Photo {
  return makePhoto({
    src: capture.bitmap,
    width: capture.width,
    height: capture.height,
    thumb: capture.thumb,
    origin: 'camera',
    blob: capture.blob,
  });
}

/** Tambah foto ke slot kosong berikutnya. */
export function addPhotos(ctx: StudioCtx, photos: Photo[], startIndex?: number): number {
  const state = ctx.state();
  const slots = state.layout.slots.length;
  const preset = state.filterPreset ?? 'normal';
  let filled = 0;
  ctx.mutate((draft) => {
    let index = startIndex ?? nextEmptySlot(draft);
    for (const photo of photos) {
      if (index < 0) index = nextEmptySlot(draft);
      if (index < 0 || index >= slots) break;
      if (photo.preset === 'normal') photo.preset = preset;
      draft.photos[index] = photo;
      filled += 1;
      index = nextEmptySlot(draft);
    }
  }, 'tambah-foto');
  return filled;
}

export function setPhotoAt(ctx: StudioCtx, index: number, photo: Photo | null): void {
  ctx.mutate((draft) => {
    if (index >= 0 && index < draft.photos.length) draft.photos[index] = photo;
  }, 'foto-slot');
}

export function removePhoto(ctx: StudioCtx, index: number): void {
  ctx.mutate((draft) => {
    draft.photos[index] = null;
  }, 'hapus-foto');
}

export function swapPhotos(ctx: StudioCtx, from: number, to: number): void {
  if (from === to) return;
  ctx.mutate((draft) => {
    const temp = draft.photos[from];
    draft.photos[from] = draft.photos[to];
    draft.photos[to] = temp;
  }, 'tukar-foto');
}

export function movePhoto(ctx: StudioCtx, from: number, to: number): void {
  ctx.mutate((draft) => {
    const list = draft.photos.slice();
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    draft.photos = list;
  }, 'urut-foto');
}

export function updatePhoto(ctx: StudioCtx, index: number, mutator: (photo: Photo) => void, reason = 'ubah-foto'): void {
  ctx.mutate((draft) => {
    const photo = draft.photos[index];
    if (photo) mutator(photo);
  }, reason);
}

export function updatePhotoLive(ctx: StudioCtx, index: number, mutator: (photo: Photo) => void): void {
  ctx.live((draft) => {
    const photo = draft.photos[index];
    if (photo) mutator(photo);
  }, 'ubah-foto');
}

export function fitPhoto(photo: Photo): void {
  photo.zoom = 1;
  photo.offsetX = 0;
  photo.offsetY = 0;
  photo.rotate = 0;
}

export function slotIndexHint(state: SessionState): number {
  return nextEmptySlot(state);
}

export function collectPhotoFiles(files: FileList | File[]): File[] {
  return Array.from(files);
}
