/** Kelola efek wajah: overlay + titik jangkar untuk penempatan otomatis. */

import { h, mount, toast } from '../lib/ui';
import { adminApi, errorMessage, storedPath } from './api';
import type { AdminEffect, UploadedAsset } from './types';
import { effectPreview } from './preview';
import {
  askDelete,
  card,
  emptyState,
  errorBox,
  field,
  iconButton,
  loading,
  numberInput,
  openModal,
  sectionHead,
  selectInput,
  statusBadge,
  table,
  textInput,
  uploader,
} from './ui';

const ANCHORS = [
  { value: 'face', label: 'Tengah wajah' },
  { value: 'head', label: 'Atas kepala (mahkota, kuping)' },
  { value: 'forehead', label: 'Dahi' },
  { value: 'left_eye', label: 'Mata kiri' },
  { value: 'right_eye', label: 'Mata kanan' },
  { value: 'nose', label: 'Hidung (kacamata)' },
  { value: 'mouth', label: 'Mulut' },
];

let cache: AdminEffect[] = [];

export async function effectsSection(host: HTMLElement): Promise<void> {
  await reload(host);
}

async function reload(host: HTMLElement): Promise<void> {
  mount(host, sectionHead('Efek wajah', 'Overlay AR yang digambar di browser, bukan di server.', 'Efek baru', () => openEditor(null)), loading());
  try {
    const data = await adminApi<{ items: AdminEffect[] }>('/face-effects');
    cache = data.items;
    render(host);
  } catch (error) {
    mount(host, sectionHead('Efek wajah', 'Overlay AR yang digambar di browser, bukan di server.', 'Efek baru', () => openEditor(null)), errorBox(errorMessage(error), () => void reload(host)));
  }
}

function render(host: HTMLElement): void {
  const rows = cache.map((effect) => [
    h('div', { class: 'adm-cell-preview' }, h('img', { attrs: { src: effect.thumb ?? effect.asset ?? '', alt: effect.name } })),
    h('div', {}, h('strong', { text: effect.name }), h('span', { class: 'adm-hint', text: `jangkar: ${effect.anchor}` })),
    h('span', { text: `${effect.scale.toFixed(2)}×` }),
    h('span', { text: `${effect.offset_x.toFixed(2)} / ${effect.offset_y.toFixed(2)}` }),
    h('span', { text: effect.rotate_with_face ? 'Ikut rotasi' : 'Tetap' }),
    statusBadge(effect.status),
    h(
      'div',
      { class: 'adm-row-actions' },
      iconButton('Edit', 'Edit efek', () => openEditor(effect)),
      iconButton('Hapus', 'Hapus efek', () => void remove(host, effect), 'danger'),
    ),
  ]);

  mount(
    host,
    sectionHead('Efek wajah', 'Overlay AR yang digambar di browser, bukan di server.', 'Efek baru', () => openEditor(null)),
    card(
      `${cache.length} efek`,
      cache.length
        ? table(['Pratinjau', 'Nama', 'Skala', 'Offset X/Y', 'Rotasi', 'Status', 'Aksi'], rows)
        : emptyState('Belum ada efek wajah.', 'Efek baru', () => openEditor(null)),
    ),
    h('p', {
      class: 'adm-hint',
      text: 'Deteksi wajah bergantung pada FaceDetector bawaan browser. Titik jangkar menentukan posisi awal overlay; pengguna tetap bisa menggeser manual. Efek wajah bisa dimatikan total di halaman Pengaturan.',
    }),
  );
}

async function remove(host: HTMLElement, effect: AdminEffect): Promise<void> {
  if (!(await askDelete(`efek "${effect.name}"`))) return;
  try {
    await adminApi(`/face-effects/${effect.id}`, { method: 'DELETE' });
    toast('Efek dihapus.', { type: 'success' });
    await reload(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

function openEditor(effect: AdminEffect | null): void {
  const state = { asset: effect?.asset ?? null, thumb: effect?.thumb ?? null };
  const nameInput = textInput({ value: effect?.name ?? '', maxlength: 60, placeholder: 'Contoh: Kuping Kucing' });
  const anchorSelect = selectInput(ANCHORS, effect?.anchor ?? 'head');
  const scaleInput = numberInput({ value: effect?.scale ?? 1, min: 0.2, max: 4, step: 0.05 });
  const offsetXInput = numberInput({ value: effect?.offset_x ?? 0, min: -2, max: 2, step: 0.05 });
  const offsetYInput = numberInput({ value: effect?.offset_y ?? 0, min: -2, max: 2, step: 0.05 });
  const rotateSelect = selectInput(
    [
      { value: '1', label: 'Ikut rotasi wajah' },
      { value: '0', label: 'Tidak ikut rotasi' },
    ],
    effect ? (effect.rotate_with_face ? '1' : '0') : '1',
  );
  const statusSelect = selectInput(
    [
      { value: 'draft', label: 'Draf (tidak tampil)' },
      { value: 'publish', label: 'Tayang' },
      { value: 'hidden', label: 'Disembunyikan' },
    ],
    effect?.status ?? 'draft',
  );
  const sortInput = numberInput({ value: effect?.sort_order ?? 100, min: 0, max: 9999 });

  const previewHost = h('div', {});
  const refreshPreview = () => {
    mount(
      previewHost,
      effectPreview(
        state.thumb ?? state.asset,
        anchorSelect.value,
        Number(scaleInput.value),
        Number(offsetXInput.value),
        Number(offsetYInput.value),
      ),
    );
  };

  const body = h(
    'div',
    { class: 'adm-form' },
    field('Nama efek', nameInput),
    previewHost,
    field(
      'Berkas overlay',
      uploader({
        expect: 'face_effect',
        accept: 'image/png,image/webp,image/svg+xml',
        label: 'Unggah overlay',
        current: state.asset,
        hint: 'PNG transparan berukuran lebar 512–1024 px lebih ideal.',
        onUploaded: (asset: UploadedAsset) => {
          state.asset = asset.asset;
          state.thumb = asset.thumb ?? asset.asset;
          refreshPreview();
        },
      }),
    ),
    h('div', { class: 'adm-grid-2' }, field('Titik jangkar', anchorSelect), field('Skala', scaleInput)),
    h('div', { class: 'adm-grid-2' }, field('Offset X', offsetXInput, { hint: 'Relatif terhadap lebar wajah.' }), field('Offset Y', offsetYInput)),
    h('div', { class: 'adm-grid-2' }, field('Rotasi', rotateSelect), field('Status', statusSelect)),
    field('Urutan', sortInput),
  );
  for (const input of [anchorSelect, scaleInput, offsetXInput, offsetYInput]) {
    input.addEventListener('input', refreshPreview);
    input.addEventListener('change', refreshPreview);
  }
  refreshPreview();

  openModal({
    title: effect ? `Edit efek · ${effect.name}` : 'Efek wajah baru',
    description: 'Semua overlay digambar di canvas pengguna. Jangan unggah aset yang melanggar hak cipta.',
    body,
    onSave: async () => {
      const payload = {
        name: nameInput.value.trim(),
        anchor: anchorSelect.value,
        scale: Number(scaleInput.value),
        offset_x: Number(offsetXInput.value),
        offset_y: Number(offsetYInput.value),
        rotate_with_face: rotateSelect.value === '1',
        status: statusSelect.value,
        sort_order: Number(sortInput.value),
        asset: storedPath(state.asset),
        thumb: storedPath(state.thumb),
      };
      if (!payload.name) throw new Error('Nama efek wajib diisi.');
      if (!state.asset) throw new Error('Unggah overlay dulu.');
      if (effect) await adminApi(`/face-effects/${effect.id}`, { method: 'PATCH', body: payload });
      else await adminApi('/face-effects', { method: 'POST', body: payload });
      toast('Efek disimpan.', { type: 'success' });
      const host = document.getElementById('adm-content');
      if (host) await reload(host);
    },
  });
}
