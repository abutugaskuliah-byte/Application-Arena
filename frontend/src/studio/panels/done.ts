/** Tab Selesai: unduhan semua format, QR 24 jam, cetak, dan sesi baru. */

import { buildRenderAssets, canShareFiles, copyImageToClipboard, exportGif, exportPdf, exportStill, exportZip, openPrintView, outputName, shareImage, uploadForQr, type SizePreset } from '../../lib/exports';
import { saveRevokeToken } from '../../pages/qr';
import type { RenderAssets } from '../../lib/render';
import { confirmDialog, copyText, downloadBlob, formatBytes, formatDuration, h, toast } from '../../lib/ui';
import type { StudioCtx } from '../context';
import { button, section, segmented, slider } from '../ui-kit';
import { icon } from '../../lib/icons';


type DownloadFormat = 'png' | 'jpeg' | 'gif' | 'pdf' | 'zip';

interface DoneState {
  format: DownloadFormat;
  size: SizePreset;
  quality: number;
  qrFormat: 'png' | 'jpeg' | 'gif' | 'pdf';
  qr: { token: string; revokeToken: string; pageUrl: string; expiresAt: number } | null;
  progress: number | null;
}

const doneStates = new WeakMap<StudioCtx, DoneState>();
let timer: number | null = null;

function doneState(ctx: StudioCtx): DoneState {
  let state = doneStates.get(ctx);
  if (!state) {
    state = { format: 'png', size: 'tinggi', quality: 92, qrFormat: 'png', qr: null, progress: null };
    doneStates.set(ctx, state);
  }
  return state;
}

async function fullAssets(ctx: StudioCtx): Promise<RenderAssets> {
  const assets = await buildRenderAssets(ctx.state());
  ctx.images.forEach((image, url) => assets.images.set(url, image));
  ctx.fonts.forEach((family, id) => assets.fonts.set(id, family));
  return assets;
}

export function donePanel(ctx: StudioCtx): HTMLElement {
  const state = ctx.state();
  const local = doneState(ctx);
  const filled = state.photos.filter(Boolean).length;
  const container = h(
    'div',
    {},
    h('h2', { text: 'Selesai' }),
    h('p', {
      class: 'panel-lead',
      text: `${filled} dari ${state.photos.length} slot terisi. Pratinjau di kiri adalah hasil persis yang akan kamu unduh.`,
    }),
  );

  if (filled === 0) {
    container.append(
      h('div', { class: 'warn-box error' }, icon('warning', { className: 'warn-icon' }), h('span', { text: 'Belum ada foto. Kembali ke langkah foto untuk mengambil atau mengunggah gambar.' })),
      button('Kembali ke langkah foto', () => ctx.setStep('photos'), { icon: 'camera' }),
    );
    return container;
  }

  const formatItems: Array<{ value: DownloadFormat; label: string }> = [
    { value: 'png', label: 'PNG' },
    { value: 'jpeg', label: 'JPG' },
    { value: 'gif', label: 'GIF' },
    { value: 'pdf', label: 'PDF' },
    { value: 'zip', label: 'ZIP' },
  ];

  container.append(
    section(
      'Format hasil',
      segmented({
        value: local.format,
        items: formatItems,
        onChange: (value) => {
          local.format = value as DownloadFormat;
          ctx.rerenderPanel();
        },
      }),
      segmented({
        label: 'Ukuran',
        value: local.size,
        items: [
          { value: 'standar', label: 'Standar' },
          { value: 'tinggi', label: 'Tinggi' },
          { value: 'sangat-tinggi', label: 'Sangat tinggi' },
        ],
        onChange: (value) => {
          local.size = value as SizePreset;
          ctx.rerenderPanel();
        },
      }),
      local.format === 'jpeg' || local.format === 'zip'
        ? slider({
            label: 'Kualitas JPG',
            min: 60,
            max: 100,
            value: local.quality,
            format: (value) => `${value}%`,
            onInput: (value) => {
              local.quality = value;
            },
          })
        : null,
      h('p', {
        class: 'tiny muted',
        text:
          local.format === 'gif'
            ? 'GIF dibuat dari setiap foto berurutan memakai Web Worker, jadi editor tetap responsif. Encoder baru dimuat saat kamu menekan tombol unduh.'
            : local.format === 'pdf'
              ? 'PDF memakai ukuran A6 dengan beberapa strip per halaman pada pilihan A4 — siap dicetak tanpa aplikasi tambahan.'
              : local.format === 'zip'
                ? 'ZIP berisi PNG, JPG, GIF, dan PDF sekaligus. Berguna kalau kamu ingin semua format dalam satu berkas.'
                : 'Unduhan dibuat di browser. Tidak ada berkas yang melewati server.',
      }),
      h('p', { class: 'tiny muted', text: `Nama berkas otomatis: ${outputName(local.format === 'jpeg' ? 'jpg' : local.format)}` }),
    ),
  );

  const progressText = h('p', { class: 'tiny muted', text: local.progress !== null ? `Membuat GIF… ${Math.round(local.progress * 100)}%` : '' });
  const downloadButton = button(
    local.progress !== null ? 'Sedang membuat…' : 'Unduh hasil',
    async () => {
      if (local.progress !== null) return;
      await downloadCurrent(ctx, local, progressText);
    },
    { icon: 'download', disabled: local.progress !== null },
  );

  const clipboardButton = button('Salin gambar', async () => {
    try {
      const assets = await fullAssets(ctx);
      const result = await exportStill(ctx.state(), assets, { format: 'png', size: local.size });
      await copyImageToClipboard(result.blob);
      toast('Gambar disalin ke clipboard.', { type: 'success' });
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  }, { variant: 'ghost', icon: 'copy' });

  const shareButton = button('Bagikan', async () => {
    try {
      const assets = await fullAssets(ctx);
      const result = await exportStill(ctx.state(), assets, { format: 'jpeg', size: local.size, quality: local.quality / 100 });
      const shared = await shareImage(result.blob, result.filename);
      if (!shared) {
        toast('Perangkat ini belum mendukung Web Share untuk berkas. Pakai tombol Unduh.', 'info');
        return;
      }
      ctx.markDownloaded();
    } catch (error) {
      const message = (error as Error).message;
      if (!message.includes('cancel')) toast(message, 'error');
    }
  }, { variant: 'ghost', icon: 'share', disabled: !canShareFiles() });

  const printButton = button('Cetak', async () => {
    const assets = await fullAssets(ctx);
    openPrintView(ctx.state(), assets);
  }, { variant: 'ghost', icon: 'print' });

  container.append(
    section(
      'Unduh & bagikan',
      h('div', { class: 'btn-row' }, downloadButton, clipboardButton, shareButton, printButton),
      progressText,
      h('p', { class: 'tiny muted', text: 'Tombol salin dan bagikan mengikuti dukungan browser. Bila tidak tersedia, tombolnya dinonaktifkan dengan jujur, bukan pura-pura bekerja.' }),
    ),
  );

  if (state.liveClip) {
    const extension = state.liveClipFormat ?? 'webm';
    container.append(
      section(
        'Live Photo',
        h('p', { class: 'tiny muted', text: `Rekaman pendek dari sesi kamera. Formatnya ${extension.toUpperCase()} sesuai dukungan browser ini, bukan dikonversi paksa.` }),
        h(
          'div',
          { class: 'tool-row' },
          h('video', {
            attrs: {
              src: URL.createObjectURL(state.liveClip),
              controls: 'true',
              playsinline: 'true',
              style: 'max-height:120px;border:2px solid var(--ink);border-radius:10px',
            },
          }),
          button(`Unduh Live Photo (.${extension})`, () => {
            downloadBlob(state.liveClip as Blob, outputName(extension));
            ctx.markDownloaded();
          }, { small: true, icon: 'film' }),
        ),
      ),
    );
  }

  container.append(qrSection(ctx, local));
  container.append(
    section(
      'Sesi',
      h('div', { class: 'btn-row' },
        button('Edit lagi', () => ctx.setTab('layout'), { variant: 'ghost', icon: 'scissors' }),
        button('Sesi baru', () => void ctx.requestNewSession(), { variant: 'ghost', icon: 'refresh' }),
      ),
      h('p', { class: 'tiny muted', text: 'Sesi baru akan mengosongkan kanvas. Unduhan yang sudah tersimpan di perangkatmu tidak terpengaruh.' }),
    ),
  );

  return container;
}

async function downloadCurrent(ctx: StudioCtx, local: DoneState, progressText: HTMLElement): Promise<void> {
  try {
    const assets = await ctx.busy('Menyiapkan hasil…', () => fullAssets(ctx));
    let blob: Blob;
    let filename: string;

    if (local.format === 'gif') {
      local.progress = 0;
      progressText.textContent = 'Membuat GIF… 0%';
      const result = await exportGif(ctx.state(), assets, {
        size: local.size,
        onProgress: (ratio) => {
          local.progress = ratio;
          progressText.textContent = `Membuat GIF… ${Math.round(ratio * 100)}%`;
        },
      });
      blob = result.blob;
      filename = result.filename;
    } else if (local.format === 'pdf') {
      const result = await ctx.busy('Menyiapkan PDF…', () => exportPdf(ctx.state(), assets, { page: 'a6', copies: 1 }));
      blob = result.blob;
      filename = result.filename;
    } else if (local.format === 'zip') {
      const result = await ctx.busy('Membuat ZIP…', () =>
        exportZip(ctx.state(), assets, { size: local.size, quality: local.quality / 100 }),
      );
      blob = result.blob;
      filename = result.filename;
    } else {
      const result = await ctx.busy('Merender gambar…', () =>
        exportStill(ctx.state(), assets, {
          format: local.format === 'png' ? 'png' : 'jpeg',
          size: local.size,
          quality: local.quality / 100,
        }),
      );
      blob = result.blob;
      filename = result.filename;
    }

    downloadBlob(blob, filename);
    ctx.markDownloaded();
    ctx.notify(`Tersimpan: ${filename} (${formatBytes(blob.size)})`, 'success');
  } catch (error) {
    ctx.notify((error as Error).message || 'Gagal membuat berkas.', 'error');
  } finally {
    local.progress = null;
    progressText.textContent = '';
    ctx.rerenderPanel();
  }
}

/* ------------------------------------------------------------------- QR */
function qrSection(ctx: StudioCtx, local: DoneState): HTMLElement {
  const host = h('div', { class: 'stack' });
  const note = h('p', {
    class: 'tiny muted',
    text: 'QR Download mengunggah hasil akhir pilihanmu ke server selama maksimal 24 jam. Hanya lakukan bila kamu memang ingin membuka hasil di perangkat lain atau membagikannya.',
  });

  if (!local.qr) {
    host.append(
      segmented({
        label: 'Format QR',
        value: local.qrFormat,
        items: [
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPG' },
          { value: 'gif', label: 'GIF' },
          { value: 'pdf', label: 'PDF' },
        ],
        onChange: (value) => {
          local.qrFormat = value as DoneState['qrFormat'];
          ctx.rerenderPanel();
        },
      }),
      button('Buat QR Download 24 jam', () => void createQr(ctx, local), { icon: 'link' }),
      note,
    );
    return section('QR Download 24 jam', host);
  }

  const remaining = Math.max(0, Math.floor((local.qr.expiresAt - Date.now()) / 1000));
  const countdown = h('span', { class: 'countdown-pill', text: formatDuration(remaining) });
  const qrImage = h('img', {
    attrs: { src: `/api/qr/${local.qr.token}/code.svg`, alt: 'QR code tautan unduhan', width: '220', height: '220' },
  });
  const pageUrl = `${window.location.origin}${local.qr.pageUrl}`;

  host.append(
    h(
      'div',
      { class: 'qr-box' },
      qrImage,
      h('span', { class: 'tiny muted', text: 'Pindai untuk membuka halaman unduhan' }),
      h('span', { class: 'tiny', text: `Sisa waktu aktif: `, attrs: {} }),
      countdown,
      h('a', { class: 'btn sm ghost', text: 'Buka halaman unduhan', attrs: { href: local.qr.pageUrl } }),
      button('Salin tautan', async () => {
        try {
          await copyText(pageUrl);
          toast('Tautan disalin.', { type: 'success' });
        } catch {
          toast('Browser menolak menyalin. Salin manual dari halaman unduhan.', 'error');
        }
      }, { variant: 'ghost', small: true }),
      button('Cabut tautan', async () => {
        const confirmed = await confirmDialog({
          title: 'Cabut tautan QR?',
          body: 'Berkas di server akan langsung dihapus dan tautan berhenti berfungsi.',
          confirmLabel: 'Cabut sekarang',
          danger: true,
        });
        if (!confirmed) return;
        try {
          const { api } = await import('../../lib/api');
          await api(`/api/qr/${local.qr!.token}/revoke`, {
            method: 'POST',
            body: { revoke_token: local.qr!.revokeToken },
          });
          local.qr = null;
          toast('Tautan sudah dicabut dan berkas dihapus.', { type: 'success' });
          ctx.rerenderPanel();
        } catch (error) {
          toast((error as Error).message, 'error');
        }
      }, { variant: 'danger', small: true }),
      button('Buat QR baru', () => void createQr(ctx, local), { variant: 'quiet', small: true }),
    ),
    h('div', { class: 'warn-box' }, icon('unlock', { className: 'warn-icon' }), h('span', { text: 'Siapa pun yang punya tautan bisa membuka hasil. Tautan otomatis mati setelah 24 jam dan berkas dihapus.' })),
    note,
  );

  if (timer) window.clearInterval(timer);
  timer = window.setInterval(() => {
    if (!countdown.isConnected) {
      // Panel sudah diganti; hentikan timer supaya tidak bocor.
      if (timer) window.clearInterval(timer);
      timer = null;
      return;
    }
    const seconds = Math.max(0, Math.floor((local.qr!.expiresAt - Date.now()) / 1000));
    countdown.textContent = formatDuration(seconds);
    if (seconds <= 0) {
      if (timer) window.clearInterval(timer);
      timer = null;
      local.qr = null;
      toast('QR sudah kedaluwarsa dan berkasnya dihapus server.', 'info');
      ctx.rerenderPanel();
    }
  }, 1000);

  return section('QR Download 24 jam', host);
}

async function createQr(ctx: StudioCtx, local: DoneState): Promise<void> {
  try {
    const result = await ctx.busy('Mengunggah hasil untuk QR…', async () => {
      const assets = await fullAssets(ctx);
      return uploadForQr(ctx.state(), assets, {
        format: local.qrFormat,
        size: local.size,
        quality: local.quality / 100,
      });
    });
    saveRevokeToken(result.token, result.revoke_token);
    local.qr = {
      token: result.token,
      revokeToken: result.revoke_token,
      pageUrl: result.page_url,
      expiresAt: Date.now() + result.remaining_seconds * 1000,
    };
    ctx.notify('QR dibuat. Tautan aktif 24 jam.', 'success');
    ctx.rerenderPanel();
  } catch (error) {
    toast((error as Error).message, 'error');
  }
}

export function cleanupDoneTimers(): void {
  if (timer) window.clearInterval(timer);
  timer = null;
}

