/** Halaman unduhan QR 24 jam. */

import { api, ApiError } from '../lib/api';
import { confirmDialog, copyText, formatBytes, formatDuration, h, mount, toast } from '../lib/ui';
import { linkTo, navigate } from '../lib/shell';
import { icon } from '../lib/icons';

interface QrMeta {
  token: string;
  file_name: string;
  mime: string;
  size_bytes: number;
  created_at: string;
  expires_at: string;
  remaining_seconds: number;
  preview_url: string | null;
  download_url: string;
  code_url: string;
}

const STORAGE_KEY = 'lensastrip-qr-revoke';

export function saveRevokeToken(token: string, revokeToken: string): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[token] = revokeToken;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* localStorage bisa diblokir; fitur cabut jadi tidak tersedia */
  }
}

function getRevokeToken(token: string): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[token] ?? null;
  } catch {
    return null;
  }
}

function forgetRevokeToken(token: string): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, string>;
    delete map[token];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* diabaikan */
  }
}

export function qrPage(token: string): { node: HTMLElement; cleanup: () => void } {
  const container = h('div', { class: 'qr-page wrap' });
  let timer = 0;
  let remaining = 0;

  const cleanup = () => {
    window.clearInterval(timer);
  };

  const renderError = (title: string, message: string) => {
    cleanup();
    mount(
      container,
      h(
        'div',
        { class: 'qr-card' },
        h('span', { class: 'kicker', text: 'QR Download' }),
        h('h1', { text: title }),
        h('p', { class: 'muted', text: message }),
        h(
          'div',
          { class: 'qr-actions' },
          linkTo('/booth', 'Buat hasil baru di Booth Mode', 'btn'),
          linkTo('/manual', 'Atau pakai Manual Mode', 'btn ghost'),
        ),
      ),
    );
  };

  const load = async () => {
    try {
      const meta = await api<QrMeta>(`/api/qr/${encodeURIComponent(token)}`);
      remaining = meta.remaining_seconds;
      render(meta);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      if (status === 410) {
        renderError(
          'Tautan sudah tidak aktif',
          'QR Download hanya berlaku 24 jam. Berkas dan catatannya sudah dihapus dari server.',
        );
      } else if (status === 404) {
        renderError('Tautan tidak ditemukan', 'Tautan mungkin salah ketik atau sudah dihapus oleh pembuatnya.');
      } else {
        renderError('Tidak bisa memuat tautan', (error as Error).message);
      }
    }
  };

  const countdownEl = h('span', { class: 'countdown-pill', text: '—' });

  const render = (meta: QrMeta) => {
    const preview = meta.preview_url
      ? h('img', {
          class: 'qr-preview',
          attrs: { src: meta.preview_url, alt: 'Pratinjau hasil yang dibagikan', loading: 'eager' },
        })
      : h(
          'div',
          { class: 'qr-box' },
          icon('film', { size: 30 }),
          h('strong', { text: meta.file_name }),
          h('span', { class: 'tiny muted', text: 'Pratinjau hanya tersedia untuk berkas gambar.' }),
        );

    const downloadButton = h('a', {
      class: 'btn',
      text: 'Unduh hasil',
      attrs: { href: meta.download_url, download: meta.file_name },
    });

    const shareButton = h('button', { class: 'btn ghost', text: 'Salin tautan' });
    shareButton.addEventListener('click', async () => {
      try {
        await copyText(`${window.location.origin}/qr/${meta.token}`);
        toast('Tautan disalin.', { type: 'success' });
      } catch {
        toast('Browser menolak menyalin. Salin manual dari bilah alamat.', { type: 'error' });
      }
    });

    const revokeButton = h('button', { class: 'btn danger sm', text: 'Cabut tautan QR' });
    revokeButton.style.display = getRevokeToken(meta.token) ? 'inline-flex' : 'none';
    revokeButton.addEventListener('click', async () => {
      const confirmed = await confirmDialog({
        title: 'Cabut tautan ini?',
        body: 'Berkas akan langsung dihapus dan tautan berhenti berfungsi. Tindakan ini tidak bisa dibatalkan.',
        confirmLabel: 'Ya, cabut',
        danger: true,
      });
      if (!confirmed) return;
      const revokeToken = getRevokeToken(meta.token);
      if (!revokeToken) {
        toast('Token cabut tidak ditemukan di browser ini.', { type: 'error' });
        return;
      }
      try {
        await api(`/api/qr/${meta.token}/revoke`, { method: 'POST', body: { revoke_token: revokeToken } });
        forgetRevokeToken(meta.token);
        renderError('Tautan dicabut', 'Kamu sudah mencabut tautan ini dan berkasnya sudah dihapus dari server.');
      } catch (error) {
        toast((error as Error).message, { type: 'error' });
      }
    });

    const metaRows = h(
      'div',
      { class: 'qr-meta' },
      h('span', { text: `Nama berkas: ${meta.file_name}` }),
      h('span', { text: `Ukuran: ${formatBytes(meta.size_bytes)} · ${meta.mime}` }),
      h('div', {}, h('span', { text: 'Sisa waktu aktif: ' }), countdownEl),
    );

    mount(
      container,
      h(
        'div',
        { class: 'qr-card' },
        h('span', { class: 'kicker', text: 'QR Download · 24 jam' }),
        h('h1', { text: 'Hasil kamu siap diambil' }),
        h('p', { class: 'muted tiny', text: 'Tautan ini bisa dibuka siapa pun yang memilikinya. Jangan bagikan ke orang yang tidak kamu percaya.' }),
        preview,
        metaRows,
        h('div', { class: 'qr-actions' }, downloadButton, shareButton, h('button', { class: 'btn ghost', text: 'Buat QR baru', attrs: { id: 'new-qr' } })),
        h('div', { class: 'warn-box', attrs: { style: 'margin-top:16px;text-align:left' } }, icon('timer', { className: 'warn-icon' }), h('span', { text: 'Setelah 24 jam berkas dihapus otomatis dan tautan berhenti berfungsi. Unduh sekarang dan simpan di perangkatmu.' })),
        revokeButton,
      ),
    );

    const newQrButton = container.querySelector<HTMLButtonElement>('#new-qr');
    newQrButton?.addEventListener('click', () => navigate('/manual'));

    const tick = () => {
      remaining -= 1;
      if (remaining <= 0) {
        cleanup();
        countdownEl.textContent = 'kedaluwarsa';
        renderError('Tautan kedaluwarsa', 'Waktu 24 jam sudah habis dan berkas dihapus dari server.');
        return;
      }
      countdownEl.textContent = formatDuration(remaining);
    };
    countdownEl.textContent = formatDuration(remaining);
    timer = window.setInterval(tick, 1000);
  };

  mount(container, h('div', { class: 'loading-block' }, h('span', { class: 'spinner lg' }), h('span', { text: 'Memuat tautan…' })));
  void load();

  return { node: container, cleanup };
}

export { getRevokeToken };
