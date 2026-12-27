/** Layar masuk admin. Tidak ada tautan reset password — akun dibuat lewat seed/CLI. */

import { h, mount } from '../lib/ui';
import { errorMessage, login } from './api';

export function renderLogin(onSuccess: () => void): void {
  const app = document.getElementById('admin-app');
  if (!app) return;

  const email = h('input', {
    class: 'adm-input',
    attrs: { type: 'email', autocomplete: 'username', placeholder: 'nama@domain.com', required: 'true' },
  }) as HTMLInputElement;
  const password = h('input', {
    class: 'adm-input',
    attrs: { type: 'password', autocomplete: 'current-password', placeholder: 'Password', required: 'true' },
  }) as HTMLInputElement;
  const errorHost = h('div', { class: 'adm-form-error', attrs: { role: 'alert' } });
  const submit = h('button', { class: 'adm-btn adm-btn-primary adm-btn-block', text: 'Masuk', attrs: { type: 'submit' } });

  const form = h(
    'form',
    { class: 'adm-login-card' },
    h('h1', { text: 'Masuk sebagai admin' }),
    h('p', { class: 'adm-hint', text: 'Dasbor ini hanya untuk mengelola konten: frame, stiker, layout, font, efek, pengumuman, dan pengaturan. Pengguna biasa tidak butuh akun dan tidak melihat halaman ini.' }),
    h('label', { class: 'adm-field' }, h('span', { text: 'Email' }), email),
    h('label', { class: 'adm-field' }, h('span', { text: 'Password' }), password),
    errorHost,
    submit,
    h('p', { class: 'adm-hint', text: 'Lupa password? Jalankan skrip reset di server (lihat README bagian Backup & pemulihan). Tidak ada tautan reset lewat email demi keamanan.' }),
    h('a', { class: 'adm-hint', attrs: { href: '/' }, text: '← Kembali ke aplikasi publik' }),
  );

  let busy = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    submit.disabled = true;
    submit.textContent = 'Memeriksa…';
    errorHost.replaceChildren();
    try {
      await login(email.value.trim(), password.value);
      onSuccess();
    } catch (error) {
      mount(errorHost, h('p', { text: errorMessage(error) }));
      password.value = '';
    } finally {
      busy = false;
      submit.disabled = false;
      submit.textContent = 'Masuk';
    }
  });

  mount(
    app,
    h(
      'div',
      { class: 'adm-login-wrap' },
      h('div', { class: 'adm-login-brand' }, h('span', { class: 'adm-logo-dot' }), h('span', { text: 'LensaStrip Admin' })),
      form,
    ),
  );
  email.focus();
}
