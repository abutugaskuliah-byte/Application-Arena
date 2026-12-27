/** Kelola font WOFF2 yang bisa dipakai lapisan teks. */

import { h, mount, toast } from '../lib/ui';
import { adminApi, errorMessage, storedPath } from './api';
import type { AdminFont, UploadedAsset } from './types';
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

let cache: AdminFont[] = [];
const loadedFamilies = new Map<string, string>();

export async function fontsSection(host: HTMLElement): Promise<void> {
  await reload(host);
}

async function reload(host: HTMLElement): Promise<void> {
  mount(host, sectionHead('Font', 'Huruf untuk lapisan teks dan footer.', 'Font baru', () => openEditor(null)), loading());
  try {
    const data = await adminApi<{ items: AdminFont[] }>('/fonts');
    cache = data.items;
    await Promise.all(cache.map((font) => loadPreviewFamily(font)));
    render(host);
  } catch (error) {
    mount(host, sectionHead('Font', 'Huruf untuk lapisan teks dan footer.', 'Font baru', () => openEditor(null)), errorBox(errorMessage(error), () => void reload(host)));
  }
}

async function loadPreviewFamily(font: AdminFont): Promise<void> {
  if (!font.asset || loadedFamilies.has(font.family)) return;
  try {
    const face = new FontFace(font.family, `url("${font.asset}")`);
    await face.load();
    document.fonts.add(face);
    loadedFamilies.set(font.family, font.asset);
  } catch {
    /* font rusak: tetap tampil dengan fallback */
  }
}

function render(host: HTMLElement): void {
  const rows = cache.map((font) => [
    h('div', { class: 'adm-font-sample', attrs: { style: `font-family:"${font.family}",sans-serif` }, text: 'Aa Bb 123' }),
    h('div', {}, h('strong', { text: font.name }), h('span', { class: 'adm-hint', text: `family: ${font.family}` })),
    h('span', { text: font.category }),
    h('span', { text: font.weight }),
    statusBadge(font.status),
    h('span', { text: String(font.sort_order) }),
    h(
      'div',
      { class: 'adm-row-actions' },
      iconButton('Edit', 'Edit font', () => openEditor(font)),
      iconButton('Hapus', 'Hapus font', () => void remove(host, font), 'danger'),
    ),
  ]);

  mount(
    host,
    sectionHead('Font', 'Huruf untuk lapisan teks dan footer. Hanya WOFF2 yang diterima agar ringan.', 'Font baru', () => openEditor(null)),
    card(
      `${cache.length} font`,
      cache.length
        ? table(['Contoh', 'Nama', 'Kategori', 'Bobot', 'Status', 'Urutan', 'Aksi'], rows)
        : emptyState('Belum ada font. Unggah WOFF2 pertama.', 'Font baru', () => openEditor(null)),
    ),
    h('p', {
      class: 'adm-hint',
      text: 'Font dimuat oleh browser pengguna hanya ketika mereka memilihnya di tab Teks. Kalau berkas gagal dimuat, editor memakai huruf sistem sebagai cadangan.',
    }),
  );
}

async function remove(host: HTMLElement, font: AdminFont): Promise<void> {
  if (!(await askDelete(`font "${font.name}"`))) return;
  try {
    await adminApi(`/fonts/${font.id}`, { method: 'DELETE' });
    toast('Font dihapus.', { type: 'success' });
    await reload(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

function openEditor(font: AdminFont | null): void {
  const state = { asset: font?.asset ?? null };
  const nameInput = textInput({ value: font?.name ?? '', maxlength: 60, placeholder: 'Contoh: LS Sans Rapi' });
  const familyInput = textInput({ value: font?.family ?? '', maxlength: 60, placeholder: 'LS Sans Rapi' });
  const categorySelect = selectInput(
    [
      { value: 'display', label: 'Display' },
      { value: 'sans', label: 'Sans' },
      { value: 'serif', label: 'Serif' },
      { value: 'mono', label: 'Mono' },
      { value: 'handwriting', label: 'Tulisan tangan' },
    ],
    font?.category ?? 'display',
  );
  const weightSelect = selectInput(
    [
      { value: '400', label: 'Reguler (400)' },
      { value: '600', label: 'Semi tebal (600)' },
      { value: '700', label: 'Tebal (700)' },
      { value: '800', label: 'Ekstra tebal (800)' },
    ],
    font?.weight ?? '400',
  );
  const statusSelect = selectInput(
    [
      { value: 'publish', label: 'Tayang' },
      { value: 'draft', label: 'Draf' },
      { value: 'hidden', label: 'Disembunyikan' },
    ],
    font?.status ?? 'publish',
  );
  const sortInput = numberInput({ value: font?.sort_order ?? 100, min: 0, max: 9999 });
  const sample = h('p', { attrs: { style: 'font-size:1.6rem;margin:0' }, text: 'Pose dulu, akun belakangan' });

  const body = h(
    'div',
    { class: 'adm-form' },
    field('Nama font', nameInput),
    field('Nama keluarga CSS', familyInput, { hint: 'Dipakai di canvas dan CSS. Hindari karakter aneh.' }),
    field(
      'Berkas WOFF2',
      uploader({
        expect: 'font',
        accept: '.woff2,font/woff2',
        label: 'Unggah font',
        current: state.asset,
        hint: 'Konversi TTF/OTF ke WOFF2 lebih dulu. Maksimal 2 MB.',
        onUploaded: (asset: UploadedAsset) => {
          state.asset = asset.asset;
          if (!familyInput.value) familyInput.value = nameInput.value.trim() ? `LS ${nameInput.value.trim()}` : '';
          sample.style.fontFamily = `"${familyInput.value}", sans-serif`;
        },
      }),
    ),
    h('div', { class: 'adm-grid-2' }, field('Kategori', categorySelect), field('Bobot', weightSelect)),
    h('div', { class: 'adm-grid-2' }, field('Status', statusSelect), field('Urutan', sortInput)),
    h('div', { class: 'adm-card adm-card-inset' }, h('span', { class: 'adm-hint', text: 'Contoh tampilan' }), sample),
  );

  openModal({
    title: font ? `Edit font · ${font.name}` : 'Font baru',
    body,
    onSave: async () => {
      const payload = {
        name: nameInput.value.trim(),
        family: familyInput.value.trim() || `LS ${nameInput.value.trim()}`,
        category: categorySelect.value,
        weight: weightSelect.value,
        status: statusSelect.value,
        sort_order: Number(sortInput.value),
        asset: storedPath(state.asset),
      };
      if (!payload.name) throw new Error('Nama font wajib diisi.');
      if (!state.asset && !font) throw new Error('Unggah berkas WOFF2 dulu.');
      if (font) await adminApi(`/fonts/${font.id}`, { method: 'PATCH', body: payload });
      else await adminApi('/fonts', { method: 'POST', body: payload });
      toast('Font disimpan.', { type: 'success' });
      const host = document.getElementById('adm-content');
      if (host) await reload(host);
    },
  });
}
