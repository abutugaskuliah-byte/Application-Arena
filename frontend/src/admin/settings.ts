/** Pengaturan aplikasi, logo, keamanan akun, dan pembersihan QR. */

import { formatBytes, h, mount, toast } from '../lib/ui';
import { adminApi, errorMessage, publicPath, storedPath } from './api';
import type { AdminSettingsPayload, UploadedAsset } from './types';
import {
  areaInput,
  card,
  checkRow,
  colorInput,
  errorBox,
  field,
  loading,
  numberInput,
  sectionHead,
  selectInput,
  textInput,
  uploader,
} from './ui';

export async function settingsSection(host: HTMLElement): Promise<void> {
  mount(host, sectionHead('Pengaturan', 'Identitas aplikasi, batas berkas, dan pemeliharaan.'), loading());
  try {
    const data = await adminApi<AdminSettingsPayload>('/settings');
    render(host, data);
  } catch (error) {
    mount(host, sectionHead('Pengaturan', 'Identitas aplikasi, batas berkas, dan pemeliharaan.'), errorBox(errorMessage(error), () => void settingsSection(host)));
  }
}

function render(host: HTMLElement, data: AdminSettingsPayload): void {
  const values = data.settings;
  const appName = textInput({ value: values.app_name, maxlength: 60 });
  const tagline = textInput({ value: values.tagline, maxlength: 160 });
  const footerNote = textInput({ value: values.footer_note, maxlength: 120 });
  const contactNotice = areaInput({ value: values.contact_notice, maxlength: 280, rows: 2 });
  const primaryColor = colorInput(values.primary_color || '#E9827A');
  const logoMode = selectInput(
    [
      { value: 'main', label: 'Logo utama' },
      { value: 'alt', label: 'Logo alternatif' },
      { value: 'text', label: 'Nama aplikasi (teks)' },
      { value: 'none', label: 'Tanpa logo' },
    ],
    values.logo_mode_default,
  );
  const faceEffects = checkRow('Aktifkan efek wajah', values.face_effects_enabled === '1');
  const maintenance = checkRow('Mode pemeliharaan', values.maintenance_mode === '1');
  const maintenanceMessage = areaInput({ value: values.maintenance_message, maxlength: 280, rows: 3 });
  const maxAsset = numberInput({ value: Number(values.max_admin_asset_bytes), min: 100_000, max: 20 * 1024 * 1024, step: 100_000 });
  const maxQr = numberInput({ value: Number(values.max_qr_file_bytes), min: 100_000, max: 20 * 1024 * 1024, step: 100_000 });

  const logos = { main: values.logo_main ?? '', alt: values.logo_alt ?? '' };

  const logoMainField = field(
    'Logo utama',
    uploader({
      expect: 'logo',
      accept: 'image/png,image/webp,image/svg+xml',
      label: 'Unggah logo utama',
      current: publicPath(logos.main),
      hint: 'PNG transparan, tinggi minimal 120 px.',
      onUploaded: (asset: UploadedAsset) => {
        logos.main = asset.asset;
      },
    }),
  );
  const logoAltField = field(
    'Logo alternatif',
    uploader({
      expect: 'logo',
      accept: 'image/png,image/webp,image/svg+xml',
      label: 'Unggah logo alternatif',
      current: publicPath(logos.alt),
      hint: 'Dipakai sebagai variasi, misalnya versi gelap.',
      onUploaded: (asset: UploadedAsset) => {
        logos.alt = asset.asset;
      },
    }),
  );

  const saveButton = h('button', { class: 'adm-btn adm-btn-primary', text: 'Simpan pengaturan', attrs: { type: 'button' } });
  saveButton.addEventListener('click', async () => {
    saveButton.disabled = true;
    saveButton.textContent = 'Menyimpan…';
    try {
      await adminApi('/settings', {
        method: 'PATCH',
        body: {
          settings: {
            app_name: appName.value.trim(),
            tagline: tagline.value.trim(),
            footer_note: footerNote.value.trim(),
            contact_notice: contactNotice.value.trim(),
            primary_color: primaryColor.value,
            logo_mode_default: logoMode.value,
            logo_main: storedPath(logos.main) ?? '',
            logo_alt: storedPath(logos.alt) ?? '',
            face_effects_enabled: faceEffects.input.checked,
            maintenance_mode: maintenance.input.checked,
            maintenance_message: maintenanceMessage.value.trim(),
            max_admin_asset_bytes: Number(maxAsset.value),
            max_qr_file_bytes: Number(maxQr.value),
          },
        },
      });
      toast('Pengaturan tersimpan. Nilai baru langsung dipakai API publik.', 'success');
      await settingsSection(host);
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = 'Simpan pengaturan';
    }
  });

  /* ------------------------------------------------------------ password */
  const currentPassword = textInput({ type: 'password', maxlength: 200, placeholder: 'Password sekarang' });
  const newPassword = textInput({ type: 'password', maxlength: 200, placeholder: 'Password baru (min 12 karakter)' });
  const repeatPassword = textInput({ type: 'password', maxlength: 200, placeholder: 'Ulangi password baru' });
  const passwordError = h('p', { class: 'adm-hint' });
  const changePassword = h('button', { class: 'adm-btn', text: 'Ganti password', attrs: { type: 'button' } });
  changePassword.addEventListener('click', async () => {
    passwordError.textContent = '';
    if (newPassword.value !== repeatPassword.value) {
      passwordError.textContent = 'Password baru dan ulangannya tidak sama.';
      return;
    }
    changePassword.disabled = true;
    try {
      await adminApi('/password', {
        method: 'POST',
        body: { current_password: currentPassword.value, new_password: newPassword.value },
      });
      toast('Password diganti. Sesi lain otomatis dikeluarkan.', 'success');
      currentPassword.value = '';
      newPassword.value = '';
      repeatPassword.value = '';
    } catch (error) {
      passwordError.textContent = errorMessage(error);
    } finally {
      changePassword.disabled = false;
    }
  });

  /* ----------------------------------------------------------------- QR */
  const qrStatsHost = h('div', { class: 'adm-stat-row' });
  const cleanupButton = h('button', { class: 'adm-btn adm-btn-sm', text: 'Jalankan pembersihan sekarang', attrs: { type: 'button' } });
  const loadQrStats = async (): Promise<void> => {
    try {
      const stats = await adminApi<{ active: number; expired: number; total_files: number; storage_bytes: number; created_24h: number }>('/qr/stats');
      mount(
        qrStatsHost,
        stat('QR aktif', String(stats.active)),
        stat('Kedaluwarsa menunggu bersih', String(stats.expired)),
        stat('Berkas tersimpan', String(stats.total_files)),
        stat('Ukuran penyimpanan', formatBytes(stats.storage_bytes)),
        stat('Dibuat 24 jam terakhir', String(stats.created_24h)),
      );
    } catch (error) {
      mount(qrStatsHost, h('p', { class: 'adm-hint', text: errorMessage(error) }));
    }
  };
  cleanupButton.addEventListener('click', async () => {
    cleanupButton.disabled = true;
    try {
      const result = await adminApi<{ expired: number; orphans: number; freed_bytes: number }>('/qr/cleanup', { method: 'POST' });
      toast(`Pembersihan selesai: ${result.expired} QR kedaluwarsa, ${result.orphans} berkas yatim, ${formatBytes(result.freed_bytes)} terbebas.`, 'success');
      await loadQrStats();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      cleanupButton.disabled = false;
    }
  });
  void loadQrStats();

  host.replaceChildren(
    sectionHead('Pengaturan', 'Identitas aplikasi, batas berkas, dan pemeliharaan.'),
    card(
      'Identitas aplikasi',
      h('div', { class: 'adm-grid-2' }, field('Nama aplikasi', appName), field('Tagline', tagline)),
      h('div', { class: 'adm-grid-2' }, field('Catatan footer', footerNote), field('Warna utama', primaryColor)),
      h('div', { class: 'adm-grid-2' }, logoMainField, logoAltField),
      h('div', { class: 'adm-grid-2' }, field('Logo bawaan', logoMode), faceEffects.row),
      field('Catatan di halaman Kontak', contactNotice, { hint: 'Tampil di atas formulir kontak, misalnya jam respons.' }),
      saveButton,
    ),
    card(
      'Batas berkas',
      h('div', { class: 'adm-grid-2' }, field('Ukuran maksimum aset admin', maxAsset, { hint: `Saat ini ${formatBytes(Number(values.max_admin_asset_bytes))}. Unggahan lebih besar ditolak.` }), field('Ukuran maksimum berkas QR', maxQr, { hint: `Saat ini ${formatBytes(Number(values.max_qr_file_bytes))}.` })),
      h('p', { class: 'adm-hint', text: `Batas keras server: aset ${formatBytes(data.limits.max_admin_asset_bytes)}, QR ${formatBytes(data.limits.max_qr_file_bytes)}, total penyimpanan QR ${formatBytes(data.limits.max_qr_storage_bytes)}, ${data.limits.qr_rate_limit_per_hour} QR per jam per IP.` }),
    ),
    card(
      'Pemeliharaan',
      maintenance.row,
      field('Pesan pemeliharaan', maintenanceMessage, { hint: 'Tampil sebagai banner di semua halaman publik saat mode pemeliharaan aktif.' }),
    ),
    card(
      'Keamanan akun',
      h('div', { class: 'adm-grid-2' }, field('Password sekarang', currentPassword), field('Password baru', newPassword)),
      h('div', { class: 'adm-grid-2' }, field('Ulangi password baru', repeatPassword), changePassword),
      passwordError,
      h('p', { class: 'adm-hint', text: 'Password disimpan sebagai Argon2id. Setelah diganti, semua sesi lain langsung dikeluarkan.' }),
    ),
    card(
      'QR 24 jam',
      qrStatsHost,
      h('div', { class: 'adm-row-actions' }, cleanupButton),
      h('p', { class: 'adm-hint', text: 'Server menjalankan pembersihan otomatis setiap 15 menit. Tombol di atas memaksa pembersihan tanpa menunggu jadwal.' }),
    ),
  );
}

function stat(label: string, value: string): HTMLElement {
  return h('div', { class: 'adm-stat' }, h('span', { class: 'adm-stat-value', text: value }), h('span', { class: 'adm-stat-label', text: label }));
}
