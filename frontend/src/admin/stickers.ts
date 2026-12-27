/** Kelola stiker (PNG transparan dengan kategori dan tag). */

import { h, mount, toast } from '../lib/ui';
import { adminApi, errorMessage, storedPath } from './api';
import type { AdminCategory, AdminSticker, UploadedAsset } from './types';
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

let cache: AdminSticker[] = [];
let categories: AdminCategory[] = [];

export async function stickersSection(host: HTMLElement): Promise<void> {
  await reload(host);
}

async function reload(host: HTMLElement): Promise<void> {
  mount(host, sectionHead('Stiker', 'Tempelan lucu untuk mempercantik strip.', 'Stiker baru', () => openEditor(null)), loading());
  try {
    const [items, cats] = await Promise.all([
      adminApi<{ items: AdminSticker[] }>('/stickers'),
      adminApi<{ items: AdminCategory[] }>('/categories'),
    ]);
    cache = items.items;
    categories = cats.items.filter((category) => category.kind === 'sticker');
    render(host);
  } catch (error) {
    mount(host, sectionHead('Stiker', 'Tempelan lucu untuk mempercantik strip.', 'Stiker baru', () => openEditor(null)), errorBox(errorMessage(error), () => void reload(host)));
  }
}

function render(host: HTMLElement): void {
  const rows = cache.map((sticker) => [
    h('div', { class: 'adm-cell-preview' }, h('img', { attrs: { src: sticker.thumb ?? sticker.asset ?? '', alt: sticker.name } })),
    h('div', {}, h('strong', { text: sticker.name }), h('span', { class: 'adm-hint', text: sticker.tags.join(', ') || 'tanpa tag' })),
    h('span', { text: sticker.category ?? '—' }),
    statusBadge(sticker.status),
    h('span', { text: String(sticker.sort_order) }),
    h('span', { text: sticker.usage_count ? `${sticker.usage_count}×` : '—' }),
    h(
      'div',
      { class: 'adm-row-actions' },
      iconButton('Edit', 'Edit stiker', () => openEditor(sticker)),
      iconButton(sticker.status === 'publish' ? 'Sembunyikan' : 'Tayangkan', 'Ubah status', () => void setStatus(host, sticker), 'primary'),
      iconButton('Hapus', 'Hapus stiker', () => void remove(host, sticker), 'danger'),
    ),
  ]);

  mount(
    host,
    sectionHead('Stiker', 'Tempelan lucu untuk mempercantik strip.', 'Stiker baru', () => openEditor(null)),
    card(
      `${cache.length} stiker`,
      cache.length
        ? table(['Pratinjau', 'Nama', 'Kategori', 'Status', 'Urutan', 'Dipakai', 'Aksi'], rows)
        : emptyState('Belum ada stiker. Unggah PNG transparan pertamamu.', 'Stiker baru', () => openEditor(null)),
    ),
    h('p', { class: 'adm-hint', text: 'Stiker wajib punya berkas sebelum bisa ditayangkan. Server otomatis membuat thumbnail dan menghapus latar putih hanya bila kamu memintanya di editor pengguna.' }),
  );
}

async function setStatus(host: HTMLElement, sticker: AdminSticker): Promise<void> {
  const next = sticker.status === 'publish' ? 'draft' : 'publish';
  try {
    await adminApi(`/stickers/${sticker.id}`, { method: 'PATCH', body: { status: next } });
    toast(next === 'publish' ? 'Stiker ditayangkan.' : 'Stiker disembunyikan.', { type: 'success' });
    await reload(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

async function remove(host: HTMLElement, sticker: AdminSticker): Promise<void> {
  if (!(await askDelete(`stiker "${sticker.name}"`))) return;
  try {
    await adminApi(`/stickers/${sticker.id}`, { method: 'DELETE' });
    toast('Stiker dihapus.', { type: 'success' });
    await reload(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

function openEditor(sticker: AdminSticker | null): void {
  const state = {
    asset: sticker?.asset ?? null,
    thumb: sticker?.thumb ?? null,
  };
  const nameInput = textInput({ value: sticker?.name ?? '', maxlength: 80, placeholder: 'Contoh: Bintang Kuning' });
  const categorySelect = selectInput(
    [{ value: '', label: 'Tanpa kategori' }, ...categories.map((category) => ({ value: String(category.id), label: category.name }))],
    sticker?.category_id ? String(sticker.category_id) : '',
  );
  const tagInput = textInput({ value: sticker?.tags.join(', ') ?? '', placeholder: 'kuning, bintang, cute', maxlength: 120 });
  const statusSelect = selectInput(
    [
      { value: 'draft', label: 'Draf (tidak tampil)' },
      { value: 'publish', label: 'Tayang' },
      { value: 'hidden', label: 'Disembunyikan' },
    ],
    sticker?.status ?? 'draft',
  );
  const sortInput = numberInput({ value: sticker?.sort_order ?? 300, min: 0, max: 9999 });

  const body = h(
    'div',
    { class: 'adm-form' },
    field('Nama stiker', nameInput),
    field(
      'Berkas stiker',
      uploader({
        expect: 'sticker',
        accept: 'image/png,image/webp,image/svg+xml',
        label: 'Unggah berkas',
        current: state.asset,
        hint: 'Gunakan PNG transparan. Maksimal 2 MB, otomatis dikompres.',
        onUploaded: (asset: UploadedAsset) => {
          state.asset = asset.asset;
          state.thumb = asset.thumb ?? asset.asset;
        },
      }),
    ),
    h('div', { class: 'adm-grid-2' }, field('Kategori', categorySelect), field('Status', statusSelect)),
    field('Tag', tagInput, { hint: 'Pisahkan dengan koma, dipakai pada filter galeri.' }),
    field('Urutan', sortInput),
  );

  openModal({
    title: sticker ? `Edit stiker · ${sticker.name}` : 'Stiker baru',
    description: 'Stiker dipakai pengguna di dalam sesi. Jangan unggah gambar berhak cipta tanpa izin.',
    body,
    onSave: async () => {
      const payload = {
        name: nameInput.value.trim(),
        category_id: categorySelect.value ? Number(categorySelect.value) : null,
        tags: tagInput.value.split(',').map((tag) => tag.trim()).filter(Boolean),
        status: statusSelect.value,
        sort_order: Number(sortInput.value),
        asset: storedPath(state.asset),
        thumb: storedPath(state.thumb),
      };
      if (!payload.name) throw new Error('Nama stiker wajib diisi.');
      if (!state.asset) throw new Error('Unggah berkas stiker dulu.');
      if (sticker) await adminApi(`/stickers/${sticker.id}`, { method: 'PATCH', body: payload });
      else await adminApi('/stickers', { method: 'POST', body: payload });
      toast('Stiker disimpan.', { type: 'success' });
      const host = document.getElementById('adm-content');
      if (host) await reload(host);
    },
  });
}
