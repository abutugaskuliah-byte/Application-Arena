/** Halaman kontak: formulir dengan honeypot + validasi klien dan server. */

import { api, ApiError } from '../lib/api';
import { getBootstrap } from '../lib/assets';
import { h, mount, toast } from '../lib/ui';

const TOPICS = [
  { value: 'pertanyaan', label: 'Pertanyaan umum' },
  { value: 'masukan', label: 'Masukan / ide fitur' },
  { value: 'laporan', label: 'Laporan masalah' },
  { value: 'kerja sama', label: 'Kerja sama' },
  { value: 'lainnya', label: 'Lainnya' },
];

export function contactPage(): HTMLElement {
  const container = h('div', { class: 'page wrap' });
  const nameInput = h('input', { attrs: { type: 'text', id: 'c-name', maxlength: 80, autocomplete: 'name', required: 'true' } });
  const emailInput = h('input', { attrs: { type: 'email', id: 'c-email', maxlength: 180, autocomplete: 'email', required: 'true' } });
  const topicSelect = h('select', { attrs: { id: 'c-topic' } }, ...TOPICS.map((topic) => h('option', { text: topic.label, attrs: { value: topic.value } })));
  const messageInput = h('textarea', { attrs: { id: 'c-message', maxlength: 2000, required: 'true', rows: '6' } });
  const honeypot = h('input', { attrs: { type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off' } });
  honeypot.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;opacity:0';
  const errorBox = h('p', { class: 'error', attrs: { role: 'alert' } });
  const counter = h('span', { class: 'hint', text: '0 / 2000' });
  const submit = h('button', { class: 'btn', text: 'Kirim pesan', attrs: { type: 'submit' } });

  messageInput.addEventListener('input', () => {
    counter.textContent = `${messageInput.value.length} / 2000`;
  });

  const form = h(
    'form',
    { class: 'panel', attrs: { novalidate: 'true' } },
    h(
      'div',
      { class: 'row-2' },
      h('div', { class: 'field' }, h('label', { text: 'Nama', attrs: { for: 'c-name' } }), nameInput),
      h('div', { class: 'field' }, h('label', { text: 'Email', attrs: { for: 'c-email' } }), emailInput, h('span', { class: 'hint', text: 'Wajib, supaya kami bisa membalas.' })),
    ),
    h('div', { class: 'field' }, h('label', { text: 'Topik', attrs: { for: 'c-topic' } }), topicSelect),
    h(
      'div',
      { class: 'field' },
      h('label', { text: 'Pesan', attrs: { for: 'c-message' } }),
      messageInput,
      h('div', { class: 'slider-head' }, h('span', { class: 'hint', text: 'Minimal 10 karakter, tulis jelas supaya mudah dibantu.' }), counter),
    ),
    honeypot,
    h('div', { class: 'field' }, errorBox),
    h('div', { class: 'btn-row' }, submit),
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.textContent = '';
    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const message = messageInput.value.trim();

    if (name.length < 2) {
      errorBox.textContent = 'Nama minimal 2 karakter.';
      nameInput.focus();
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[a-zA-Z]{2,}$/.test(email)) {
      errorBox.textContent = 'Email belum benar. Contoh: nama@email.com';
      emailInput.focus();
      return;
    }
    if (message.length < 10) {
      errorBox.textContent = 'Pesan minimal 10 karakter, ya.';
      messageInput.focus();
      return;
    }

    submit.disabled = true;
    submit.textContent = 'Mengirim…';
    try {
      await api('/api/public/contact', {
        method: 'POST',
        body: {
          name,
          email,
          topic: topicSelect.value,
          message,
          website: honeypot.value,
        },
      });
      mount(
        container,
        h(
          'div',
          { class: 'page-head' },
          h('span', { class: 'kicker', text: 'Terkirim' }),
          h('h1', { text: 'Pesanmu sudah masuk' }),
          h('p', {
            class: 'muted',
            text: 'Admin bisa membaca pesan ini di dashboard dan akan membalas ke email yang kamu isi. Karena layanan ini gratis dan dijalankan kecil-kecilan, balasan bisa butuh beberapa hari.',
          }),
        ),
        h(
          'div',
          { class: 'panel' },
          h('p', { text: `Terima kasih, ${name}. Kalau perlu mengirim info tambahan, kirim pesan baru lewat halaman ini.` }),
          h(
            'div',
            { class: 'btn-row' },
            h('a', { class: 'btn ghost', text: 'Kirim pesan lain', attrs: { href: '/kontak' } }),
            h('a', { class: 'btn', text: 'Mulai foto', attrs: { href: '/booth' } }),
          ),
        ),
      );
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'Pesan gagal dikirim. Coba lagi.';
      errorBox.textContent = message;
      toast(message, { type: 'error' });
    } finally {
      submit.disabled = false;
      submit.textContent = 'Kirim pesan';
    }
  });

  const renderPage = (notice: string): void => {
    mount(
      container,
      h(
        'div',
        { class: 'page-head' },
        h('span', { class: 'kicker', text: 'Kontak' }),
        h('h1', { text: 'Bicara ke manusia' }),
        h('p', {
          class: 'muted',
          text: 'Pesan masuk ke pengelola situs beserta emailmu. Kami tidak memakai formulir ini untuk mengirim promo apa pun.',
        }),
      ),
      notice ? h('div', { class: 'announce' }, h('strong', { text: 'Catatan:' }), h('span', { text: notice })) : null,
      h(
        'div',
        { class: 'cards-2' },
        form,
        h(
          'div',
          { class: 'info-card' },
          h('h3', { text: 'Sebelum mengirim' }),
          h('ul', { class: 'muted' }, ...[
            'Masalah kamera? Cek izin kamera di pengaturan situs browser.',
            'Foto tidak muncul di hasil? Coba tekan "Muat ulang aset" di editor, lalu cek koneksi internetmu.',
            'Pertanyaan soal data? Halaman Privasi menjelaskan apa saja yang disimpan server.',
            'Bug atau saran fitur sangat membantu. Sertakan tipe perangkat dan browser.',
          ].map((item) => h('li', { text: item }))),
          h('p', { class: 'tiny muted', text: 'Formulir dilindungi honeypot, batas panjang pesan, dan batas 3 pesan per jam per alamat IP.' }),
        ),
      ),
    );
  };

  void getBootstrap()
    .then((bootstrap) => renderPage(bootstrap.settings.contact_notice))
    .catch(() => renderPage(''));

  mount(container, h('div', { class: 'loading-block' }, h('span', { class: 'spinner' }), h('span', { text: 'Menyiapkan formulir…' })));
  return container;
}
