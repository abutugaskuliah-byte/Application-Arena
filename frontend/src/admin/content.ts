/** Kategori, pengumuman, dan pesan kontak. */

import { h, mount, toast } from '../lib/ui';
import { adminApi, errorMessage } from './api';
import type { AdminAnnouncement, AdminCategory, AdminMessage } from './types';
import {
  areaInput,
  askDelete,
  card,
  checkRow,
  emptyState,
  errorBox,
  field,
  iconButton,
  loading,
  numberInput,
  openModal,
  sectionHead,
  selectInput,
  table,
  textInput,
  timeAgo,
} from './ui';

/* ------------------------------------------------------------- kategori */
const KINDS: Array<{ value: AdminCategory['kind']; label: string }> = [
  { value: 'frame', label: 'Frame' },
  { value: 'sticker', label: 'Stiker' },
  { value: 'layout', label: 'Layout' },
  { value: 'font', label: 'Font' },
];

let categories: AdminCategory[] = [];
let activeKind: AdminCategory['kind'] = 'frame';

export async function categoriesSection(host: HTMLElement): Promise<void> {
  await reloadCategories(host);
}

async function reloadCategories(host: HTMLElement): Promise<void> {
  mount(host, sectionHead('Kategori & tag', 'Pengelompokan konten di galeri pengguna.', 'Kategori baru', () => openCategory(null)), loading());
  try {
    const data = await adminApi<{ items: AdminCategory[] }>('/categories');
    categories = data.items;
    renderCategories(host);
  } catch (error) {
    mount(host, sectionHead('Kategori & tag', 'Pengelompokan konten di galeri pengguna.', 'Kategori baru', () => openCategory(null)), errorBox(errorMessage(error), () => void reloadCategories(host)));
  }
}

function renderCategories(host: HTMLElement): void {
  const tabs = h('div', { class: 'adm-tabs' });
  KINDS.forEach((kind) => {
    tabs.append(
      h('button', {
        class: `adm-tab${activeKind === kind.value ? ' is-active' : ''}`,
        text: kind.label,
        attrs: { type: 'button' },
        on: {
          click: () => {
            activeKind = kind.value;
            renderCategories(host);
          },
        },
      }),
    );
  });

  const rows = categories
    .filter((category) => category.kind === activeKind)
    .map((category) => [
      h('div', {}, h('strong', { text: category.name }), h('span', { class: 'adm-hint', text: category.slug })),
      h('span', { text: String(category.sort_order) }),
      h('span', { text: category.is_active ? 'Aktif' : 'Nonaktif' }),
      h('span', { text: category.used ? 'Dipakai' : 'Kosong' }),
      h(
        'div',
        { class: 'adm-row-actions' },
        iconButton('Edit', 'Edit kategori', () => openCategory(category)),
        iconButton('Hapus', 'Hapus kategori', () => void removeCategory(host, category), 'danger'),
      ),
    ]);

  mount(
    host,
    sectionHead('Kategori & tag', 'Pengelompokan konten di galeri pengguna. Tag bebas diisi pada tiap aset.', 'Kategori baru', () => openCategory(null)),
    tabs,
    card(
      `Kategori ${KINDS.find((kind) => kind.value === activeKind)?.label ?? ''}`,
      rows.length ? table(['Nama', 'Urutan', 'Status', 'Dipakai', 'Aksi'], rows) : emptyState('Belum ada kategori untuk jenis ini.', 'Tambah kategori', () => openCategory(null)),
    ),
    h('p', { class: 'adm-hint', text: 'Kategori yang masih dipakai aset tidak bisa dihapus. Pindahkan asetnya dulu supaya galeri tidak kosong.' }),
  );
}

function openCategory(category: AdminCategory | null): void {
  const kindSelect = selectInput(KINDS, category?.kind ?? activeKind);
  const nameInput = textInput({ value: category?.name ?? '', maxlength: 60, placeholder: 'Contoh: Elegan' });
  const slugInput = textInput({ value: category?.slug ?? '', maxlength: 60, placeholder: 'otomatis dari nama' });
  const sortInput = numberInput({ value: category?.sort_order ?? 100, min: 0, max: 9999 });
  const activeCheck = checkRow('Aktif (tampil di aplikasi)', category?.is_active ?? true);

  const body = h(
    'div',
    { class: 'adm-form' },
    category ? field('Jenis', h('p', { class: 'adm-hint', text: category.kind })) : field('Jenis', kindSelect),
    field('Nama kategori', nameInput),
    field('Slug', slugInput, { hint: 'Kosongkan agar dibuat otomatis oleh server.' }),
    h('div', { class: 'adm-grid-2' }, field('Urutan', sortInput), activeCheck.row),
  );

  openModal({
    title: category ? `Edit kategori · ${category.name}` : 'Kategori baru',
    body,
    onSave: async () => {
      const payload: Record<string, unknown> = {
        name: nameInput.value.trim(),
        sort_order: Number(sortInput.value),
        is_active: activeCheck.input.checked,
      };
      if (!payload.name) throw new Error('Nama kategori wajib diisi.');
      if (!category) {
        payload.kind = kindSelect.value;
        if (slugInput.value.trim()) payload.slug = slugInput.value.trim();
        await adminApi('/categories', { method: 'POST', body: payload });
      } else {
        await adminApi(`/categories/${category.id}`, { method: 'PATCH', body: payload });
      }
      toast('Kategori disimpan.', { type: 'success' });
      const host = document.getElementById('adm-content');
      if (host) await reloadCategories(host);
    },
  });
}

async function removeCategory(host: HTMLElement, category: AdminCategory): Promise<void> {
  if (!(await askDelete(`kategori "${category.name}"`))) return;
  try {
    await adminApi(`/categories/${category.id}`, { method: 'DELETE' });
    toast('Kategori dihapus.', { type: 'success' });
    await reloadCategories(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

/* ----------------------------------------------------------- pengumuman */
let announcements: AdminAnnouncement[] = [];

export async function announcementsSection(host: HTMLElement): Promise<void> {
  await reloadAnnouncements(host);
}

async function reloadAnnouncements(host: HTMLElement): Promise<void> {
  mount(host, sectionHead('Pengumuman', 'Pesan singkat di beranda, hanya satu yang aktif tayang.', 'Pengumuman baru', () => openAnnouncement(null)), loading());
  try {
    const data = await adminApi<{ items: AdminAnnouncement[] }>('/announcements');
    announcements = data.items;
    renderAnnouncements(host);
  } catch (error) {
    mount(host, sectionHead('Pengumuman', 'Pesan singkat di beranda.', 'Pengumuman baru', () => openAnnouncement(null)), errorBox(errorMessage(error), () => void reloadAnnouncements(host)));
  }
}

function renderAnnouncements(host: HTMLElement): void {
  const rows = announcements.map((item) => [
    h('div', {}, h('span', { text: item.text }), item.link_url ? h('span', { class: 'adm-hint', text: `tautan: ${item.link_label ?? item.link_url}` }) : null),
    h('span', { text: item.is_active ? 'Aktif' : 'Nonaktif' }),
    h('span', { text: item.starts_at || item.ends_at ? `${item.starts_at ?? '—'} sampai ${item.ends_at ?? '—'}` : 'Selalu' }),
    h(
      'div',
      { class: 'adm-row-actions' },
      iconButton('Edit', 'Edit pengumuman', () => openAnnouncement(item)),
      iconButton(item.is_active ? 'Matikan' : 'Aktifkan', 'Ubah status', () => void toggleAnnouncement(host, item), 'primary'),
      iconButton('Hapus', 'Hapus pengumuman', () => void removeAnnouncement(host, item), 'danger'),
    ),
  ]);

  mount(
    host,
    sectionHead('Pengumuman', 'Pesan singkat di beranda. Hanya pengumuman aktif terbaru yang ditampilkan.', 'Pengumuman baru', () => openAnnouncement(null)),
    card(
      `${announcements.length} pengumuman`,
      announcements.length ? table(['Isi', 'Status', 'Periode', 'Aksi'], rows) : emptyState('Belum ada pengumuman.', 'Buat pengumuman', () => openAnnouncement(null)),
    ),
  );
}

async function toggleAnnouncement(host: HTMLElement, item: AdminAnnouncement): Promise<void> {
  try {
    await adminApi(`/announcements/${item.id}`, { method: 'PATCH', body: { is_active: !item.is_active } });
    toast('Status pengumuman diperbarui.', { type: 'success' });
    await reloadAnnouncements(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

async function removeAnnouncement(host: HTMLElement, item: AdminAnnouncement): Promise<void> {
  if (!(await askDelete('pengumuman ini'))) return;
  try {
    await adminApi(`/announcements/${item.id}`, { method: 'DELETE' });
    toast('Pengumuman dihapus.', { type: 'success' });
    await reloadAnnouncements(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

function openAnnouncement(item: AdminAnnouncement | null): void {
  const text = areaInput({ value: item?.text ?? '', maxlength: 280, rows: 3 });
  const linkLabel = textInput({ value: item?.link_label ?? '', maxlength: 40, placeholder: 'Contoh: Lihat detail' });
  const linkUrl = textInput({ value: item?.link_url ?? '', maxlength: 300, placeholder: 'https://contoh.com/info' });
  const starts = textInput({ value: toLocal(item?.starts_at), type: 'datetime-local' });
  const ends = textInput({ value: toLocal(item?.ends_at), type: 'datetime-local' });
  const active = checkRow('Tayangkan sekarang', item?.is_active ?? true);

  const body = h(
    'div',
    { class: 'adm-form' },
    field('Isi pengumuman', text, { hint: 'Maksimal 280 karakter. Tulis singkat dan jelas.' }),
    field('Label tautan (opsional)', linkLabel),
    field('URL tautan (opsional)', linkUrl, { hint: 'Hanya http/https. Kosongkan bila tidak perlu tautan.' }),
    h('div', { class: 'adm-grid-2' }, field('Mulai tampil (opsional)', starts), field('Berhenti tampil (opsional)', ends)),
    active.row,
  );

  openModal({
    title: item ? 'Edit pengumuman' : 'Pengumuman baru',
    body,
    onSave: async () => {
      const payload = {
        text: text.value.trim(),
        link_label: linkLabel.value.trim() || null,
        link_url: linkUrl.value.trim() || null,
        starts_at: fromLocal(starts.value),
        ends_at: fromLocal(ends.value),
        is_active: active.input.checked,
      };
      if (!payload.text) throw new Error('Isi pengumuman wajib diisi.');
      if (item) await adminApi(`/announcements/${item.id}`, { method: 'PATCH', body: payload });
      else await adminApi('/announcements', { method: 'POST', body: payload });
      toast('Pengumuman disimpan.', { type: 'success' });
      const host = document.getElementById('adm-content');
      if (host) await reloadAnnouncements(host);
    },
  });
}

function toLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromLocal(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/* ---------------------------------------------------------------- pesan */
let messages: AdminMessage[] = [];
let unreadOnly = false;

export async function messagesSection(host: HTMLElement): Promise<void> {
  await reloadMessages(host);
}

async function reloadMessages(host: HTMLElement): Promise<void> {
  mount(host, sectionHead('Pesan kontak', 'Pesan dari halaman Kontak. Kamu tidak bisa membalas dari sini — balas lewat email.', undefined), loading());
  try {
    const data = await adminApi<{ items: AdminMessage[]; unread: number }>(`/messages${unreadOnly ? '?unread=true' : ''}`);
    messages = data.items;
    renderMessages(host, data.unread);
  } catch (error) {
    mount(host, sectionHead('Pesan kontak', 'Pesan dari halaman Kontak.', undefined), errorBox(errorMessage(error), () => void reloadMessages(host)));
  }
}

function renderMessages(host: HTMLElement, unread: number): void {
  const filterRow = h(
    'div',
    { class: 'adm-tabs' },
    h('button', { class: `adm-tab${unreadOnly ? '' : ' is-active'}`, text: 'Semua', attrs: { type: 'button' }, on: { click: () => { unreadOnly = false; void reloadMessages(host); } } }),
    h('button', { class: `adm-tab${unreadOnly ? ' is-active' : ''}`, text: `Belum dibaca (${unread})`, attrs: { type: 'button' }, on: { click: () => { unreadOnly = true; void reloadMessages(host); } } }),
  );

  const rows = messages.map((message) => [
    h('div', {}, h('strong', { text: message.name }), h('span', { class: 'adm-hint', text: message.email })),
    h('span', { text: message.topic }),
    h('span', { text: timeAgo(message.created_at) }),
    h('span', { class: `adm-badge ${message.is_read ? 'adm-badge-publish' : 'adm-badge-draft'}`, text: message.is_read ? 'Dibaca' : 'Baru' }),
    h(
      'div',
      { class: 'adm-row-actions' },
      iconButton('Baca', 'Buka pesan', () => void openMessage(message), 'primary'),
      iconButton('Hapus', 'Hapus pesan', () => void removeMessage(host, message), 'danger'),
    ),
  ]);

  mount(
    host,
    sectionHead('Pesan kontak', 'Pesan dari halaman Kontak. Balas lewat email, bukan dari panel ini.', undefined),
    filterRow,
    card(`${messages.length} pesan`, messages.length ? table(['Pengirim', 'Topik', 'Diterima', 'Status', 'Aksi'], rows) : emptyState('Belum ada pesan masuk.')),
    h('p', { class: 'adm-hint', text: 'Pesan berisi data pribadi pengirim. Jangan menyalinnya ke tempat publik, dan hapus bila sudah selesai ditangani.' }),
  );
}

async function openMessage(message: AdminMessage): Promise<void> {
  try {
    const detail = await adminApi<AdminMessage>(`/messages/${message.id}`, { method: 'POST', body: { is_read: true } }).catch(async () => {
      const all = await adminApi<{ items: AdminMessage[] }>('/messages');
      return all.items.find((item) => item.id === message.id) ?? message;
    });
    const body = h(
      'div',
      { class: 'adm-form' },
      h('p', {}, h('strong', { text: 'Dari: ' }), h('span', { text: `${detail.name} · ${detail.email}` })),
      h('p', {}, h('strong', { text: 'Topik: ' }), h('span', { text: detail.topic })),
      h('p', {}, h('strong', { text: 'Diterima: ' }), h('span', { text: `${timeAgo(detail.created_at)} (${detail.created_at})` })),
      h('div', { class: 'adm-card adm-card-inset' }, h('p', { attrs: { style: 'white-space:pre-wrap;margin:0' }, text: detail.message ?? '(isi pesan tidak tersedia)' })),
      h('div', { class: 'adm-row-actions' },
        h('a', { class: 'adm-btn adm-btn-sm', text: 'Balas lewat email', attrs: { href: `mailto:${detail.email}?subject=Balasan%20LensaStrip%20-%20${encodeURIComponent(detail.topic)}` } }),
        h('button', {
          class: 'adm-btn adm-btn-sm',
          text: detail.is_read ? 'Tandai belum dibaca' : 'Tandai dibaca',
          attrs: { type: 'button' },
          on: {
            click: async () => {
              await adminApi(`/messages/${detail.id}/read`, { method: 'POST', body: { is_read: !detail.is_read } });
              toast('Status pesan diperbarui.', 'success');
              const host = document.getElementById('adm-content');
              if (host) await reloadMessages(host);
            },
          },
        }),
      ),
    );
    openModal({
      title: 'Pesan masuk',
      body,
      saveLabel: 'Tutup',
      onSave: () => {
        const host = document.getElementById('adm-content');
        if (host) void reloadMessages(host);
      },
    });
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

async function removeMessage(host: HTMLElement, message: AdminMessage): Promise<void> {
  if (!(await askDelete(`pesan dari ${message.name}`))) return;
  try {
    await adminApi(`/messages/${message.id}`, { method: 'DELETE' });
    toast('Pesan dihapus.', 'success');
    await reloadMessages(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}
