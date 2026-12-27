/** Ringkasan: angka penting, QR, pesan terbaru, dan log aktivitas. */

import { formatBytes, h, mount, toast } from '../lib/ui';
import { adminApi, errorMessage } from './api';
import type { AdminDashboard } from './types';
import { card, errorBox, iconButton, loading, sectionHead, table, timeAgo } from './ui';

export async function dashboardSection(host: HTMLElement, goTo: (section: string) => void): Promise<void> {
  mount(host, sectionHead('Ringkasan', 'Kondisi katalog, penyimpanan QR, dan aktivitas admin terakhir.'), loading());
  try {
    const data = await adminApi<AdminDashboard>('/dashboard');
    render(host, data, goTo);
  } catch (error) {
    mount(host, sectionHead('Ringkasan', 'Kondisi katalog dan aktivitas admin.'), errorBox(errorMessage(error), () => void dashboardSection(host, goTo)));
  }
}

function render(host: HTMLElement, data: AdminDashboard, goTo: (section: string) => void): void {
  const counts = data.counts;
  const stats = h(
    'div',
    { class: 'adm-stat-grid' },
    statCard('Frame tayang', String(counts.frames_published ?? 0), `${counts.frames_draft ?? 0} draf`, () => goTo('frames')),
    statCard('Stiker tayang', String((counts.stickers ?? 0) - (counts.stickers_draft ?? 0)), `${counts.stickers_draft ?? 0} draf`, () => goTo('stickers')),
    statCard('Layout', String(counts.layouts ?? 0), `${counts.layouts_draft ?? 0} draf`, () => goTo('layouts')),
    statCard('Pesan belum dibaca', String(counts.messages_unread ?? 0), `${counts.messages ?? 0} total`, () => goTo('messages')),
  );

  const qrHost = h('div', { class: 'adm-stat-row' });
  const cleanupButton = h('button', { class: 'adm-btn adm-btn-sm', text: 'Bersihkan QR kedaluwarsa', attrs: { type: 'button' } });
  cleanupButton.addEventListener('click', async () => {
    cleanupButton.disabled = true;
    try {
      const result = await adminApi<{ expired: number; orphans: number; freed_bytes: number }>('/qr/cleanup', { method: 'POST' });
      toast(`Bersih: ${result.expired} QR kedaluwarsa, ${result.orphans} berkas yatim, ${formatBytes(result.freed_bytes)} terbebas.`, 'success');
      await dashboardSection(host, goTo);
    } catch (error) {
      toast(errorMessage(error), 'error');
      cleanupButton.disabled = false;
    }
  });

  const qrStats = data.qr;
  mount(
    qrHost,
    stat('QR aktif', String(qrStats.active)),
    stat('Berkas QR', String(qrStats.total_files)),
    stat('Penyimpanan QR', formatBytes(qrStats.storage_bytes)),
    stat('Dibuat 24 jam terakhir', String(qrStats.created_24h)),
  );

  const messageRows = data.messages.map((message) => [
    h('div', {}, h('strong', { text: message.name }), h('span', { class: 'adm-hint', text: message.email })),
    h('span', { text: message.topic }),
    h('span', { text: timeAgo(message.created_at) }),
    h('span', { class: message.is_read ? 'adm-hint' : 'adm-badge adm-badge-draft', text: message.is_read ? 'dibaca' : 'baru' }),
  ]);

  const activityRows = data.activity.map((item) => [
    h('span', { text: item.action.replace(/_/g, ' ') }),
    h('span', { text: item.detail }),
    h('span', { class: 'adm-hint', text: timeAgo(item.created_at) }),
  ]);

  host.replaceChildren(
    sectionHead('Ringkasan', 'Kondisi katalog, penyimpanan QR, dan aktivitas admin terakhir.'),
    stats,
    h(
      'div',
      { class: 'adm-grid-2' },
      card(
        'QR 24 jam',
        qrHost,
        h('div', { class: 'adm-row-actions' }, cleanupButton),
        h('p', { class: 'adm-hint', text: `Pembersihan terakhir: ${data.cleanup.last_at ? timeAgo(String(data.cleanup.last_at)) : 'belum pernah'} · ${data.cleanup.removed ?? 0} berkas terhapus.` }),
      ),
      card(
        'Konten',
        h('div', { class: 'adm-stat-row' }, stat('Font', String(counts.fonts ?? 0)), stat('Efek wajah', String(counts.face_effects ?? 0)), stat('Pengumuman', String(counts.announcements ?? 0))),
        h(
          'div',
          { class: 'adm-row-actions' },
          iconButton('Kelola font', 'Buka font', () => goTo('fonts'), 'primary'),
          iconButton('Kelola efek', 'Buka efek', () => goTo('effects'), 'primary'),
          iconButton('Pengaturan', 'Buka pengaturan', () => goTo('settings'), 'primary'),
        ),
      ),
    ),
    card(
      'Pesan terbaru',
      messageRows.length === 0
        ? h('p', { class: 'adm-hint', text: 'Belum ada pesan kontak.' })
        : table(['Pengirim', 'Topik', 'Diterima', 'Status'], messageRows),
      h('button', { class: 'adm-btn adm-btn-sm', text: 'Lihat semua pesan', attrs: { type: 'button' }, on: { click: () => goTo('messages') } }),
    ),
    card(
      'Aktivitas admin',
      activityRows.length === 0
        ? h('p', { class: 'adm-hint', text: 'Belum ada aktivitas tercatat.' })
        : table(['Aksi', 'Detail', 'Waktu'], activityRows),
    ),
  );
}

function statCard(label: string, value: string, sub: string, onClick: () => void): HTMLElement {
  const cardEl = h(
    'button',
    { class: 'adm-stat-card', attrs: { type: 'button' } },
    h('span', { class: 'adm-stat-label', text: label }),
    h('span', { class: 'adm-stat-value', text: value }),
    h('span', { class: 'adm-hint', text: sub }),
  );
  cardEl.addEventListener('click', onClick);
  return cardEl;
}

function stat(label: string, value: string): HTMLElement {
  return h('div', { class: 'adm-stat' }, h('span', { class: 'adm-stat-value', text: value }), h('span', { class: 'adm-stat-label', text: label }));
}
