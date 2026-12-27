/** Halaman beranda: penjelasan singkat, dua mode, galeri konten asli, dan FAQ. */

import { getBootstrap, getFrames, getLayouts, getStickers } from '../lib/assets';
import { h, mount, toast } from '../lib/ui';
import { linkTo, navigate } from '../lib/shell';
import type { FrameAsset, Layout, StickerAsset } from '../lib/types';

const FAQ = [
  {
    q: 'Apakah saya harus bikin akun?',
    a: 'Tidak. LensaStrip tidak punya akun pengguna. Kamu bisa langsung memilih mode, memotret, mengedit, lalu mengunduh hasilnya.',
  },
  {
    q: 'Foto saya dikirim ke server?',
    a: 'Tidak, kecuali kamu sendiri menekan tombol Buat QR Download di tab Selesai. Saat itu saja hasil akhir diunggah supaya bisa dibuka di perangkat lain, dan berkasnya dihapus maksimal 24 jam kemudian.',
  },
  {
    q: 'Kenapa hasilnya terlihat lebih tajam di layar HP?',
    a: 'Karena pratinjau mengikuti ukuran layar. Saat mengunduh, pilih ukuran Tinggi atau Sangat tinggi supaya detail wajah dan teks tetap bagus saat dicetak.',
  },
  {
    q: 'Bisa dipakai tanpa internet setelah halaman terbuka?',
    a: 'Sebagian besar pengeditan berjalan di browser, jadi kamera dan editor tetap jalan. Konten baru seperti frame dari admin memerlukan koneksi. Unduhan yang sudah tersimpan aman di perangkatmu.',
  },
  {
    q: 'Apakah ada watermark?',
    a: 'Tidak ada watermark paksa. Logo di footer bisa dimatikan di tab Teks, jadi hasil bisa benar-benar bersih.',
  },
  {
    q: 'Kenapa efek wajah kadang tidak otomatis menempel di kepala?',
    a: 'Deteksi wajah memakai fitur bawaan browser, dan tidak semua browser punya. Kalau tidak terdeteksi, geser efek secara manual — hasilnya tetap bisa rapi.',
  },
];

const MARQUEE = ['Tanpa akun', 'Tanpa watermark', 'Foto tetap di browser', 'QR 24 jam', 'Booth & manual', '20+ layout', 'Filter lengkap', 'GIF & PDF'];

export async function homePage(): Promise<HTMLElement> {
  const page = h('div', { class: 'home' });

  const hero = h(
    'section',
    { class: 'hero wrap' },
    h(
      'div',
      {},
      h('span', { class: 'kicker', text: 'Photobooth web, tanpa drama' }),
      h('h1', {}, h('span', { text: 'Pose dulu,' }), h('br'), h('span', { class: 'swoop', text: 'akun belakangan.' })),
      h('p', {
        class: 'hero-lead',
        text: 'LensaStrip membuat strip foto langsung di browser: pilih layout, potret berurutan, tempel stiker dan teks, lalu unduh dalam PNG, JPG, GIF, PDF, atau ZIP. Tanpa daftar, tanpa langganan.',
      }),
      h(
        'div',
        { class: 'hero-actions' },
        h('button', { class: 'btn', text: 'Mulai Booth Mode', attrs: { type: 'button' }, on: { click: () => navigate('/booth') } }),
        h('button', { class: 'btn ghost', text: 'Pakai foto sendiri', attrs: { type: 'button' }, on: { click: () => navigate('/manual') } }),
      ),
      h(
        'div',
        { class: 'hero-note' },
        h('span', { text: 'Di server hanya ada konten admin' }),
        h('span', { text: 'Batas QR 24 jam' }),
        h('span', { text: 'Ringan di HP' }),
      ),
    ),
    h(
      'div',
      { class: 'hero-art' },
      h(
        'div',
        { class: 'hero-strip' },
        h('div', { class: 'mini' }),
        h('div', { class: 'mini' }),
        h('div', { class: 'mini' }),
        h('div', { class: 'strip-foot', text: 'LensaStrip · 2026' }),
      ),
      h('div', { class: 'hero-photo-2' }, h('div', { class: 'mini' }), h('div', { class: 'mini' })),
      h('span', { class: 'hero-sticker one', text: 'tanpa akun' }),
      h('span', { class: 'hero-sticker two', text: 'gratis, kok' }),
    ),
  );
  page.append(hero);

  const marquee = h('div', { class: 'marquee', attrs: { 'aria-hidden': 'true' } });
  const track = h('div', { class: 'marquee-track' });
  [...MARQUEE, ...MARQUEE].forEach((text) => track.append(h('span', { text })));
  marquee.append(track);
  page.append(marquee);

  /* ------------------------------------------------------------ dua mode */
  const modeSection = h(
    'section',
    { class: 'section wrap' },
    h(
      'div',
      { class: 'section-head' },
      h('div', {}, h('span', { class: 'kicker', text: 'Mulai dari mana' }), h('h2', { text: 'Dua cara memotret, satu editor' })),
      h('p', { class: 'muted', text: 'Booth Mode untuk sesi cepat dengan hitung mundur otomatis. Manual Mode untuk mengunggah foto yang sudah ada.' }),
    ),
    h(
      'div',
      { class: 'mode-grid' },
      h(
        'article',
        { class: 'mode-card' },
        h('span', { class: 'mode-tag', text: 'Mode 01' }),
        h('h3', { text: 'Booth Mode' }),
        h('p', { class: 'muted', text: 'Kamera menyala, hitung mundur jalan, semua slot terisi berurutan. Ada jeda, flash, suara rana, dan opsi rekam Live Photo.' }),
        h(
          'ul',
          {},
          h('li', { text: 'Hitung mundur 3–10 detik' }),
          h('li', { text: 'Grid, cermin, dan flash layar' }),
          h('li', { text: 'Retake satu slot tanpa mengulang semua' }),
        ),
        h('button', { class: 'btn', text: 'Buka Booth Mode', attrs: { type: 'button' }, on: { click: () => navigate('/booth') } }),
      ),
      h(
        'article',
        { class: 'mode-card' },
        h('span', { class: 'mode-tag', text: 'Mode 02' }),
        h('h3', { text: 'Manual Mode' }),
        h('p', { class: 'muted', text: 'Punya foto di galeri? Unggah beberapa sekaligus, pilih layout, lalu rapikan potongan dan filternya di editor yang sama.' }),
        h(
          'ul',
          {},
          h('li', { text: 'Unggah banyak foto sekaligus' }),
          h('li', { text: 'Pilih slot bebas 1–8' }),
          h('li', { text: 'Filter dan penyesuaian per foto' }),
        ),
        h('button', { class: 'btn ghost', text: 'Buka Manual Mode', attrs: { type: 'button' }, on: { click: () => navigate('/manual') } }),
      ),
    ),
  );
  page.append(modeSection);

  /* --------------------------------------------------------- galeri konten */
  const galleryHost = h('div', {});
  const galleryBar = h('div', { class: 'gallery-bar', attrs: { role: 'tablist', 'aria-label': 'Galeri konten' } });
  const gallerySection = h(
    'section',
    { class: 'section wrap', attrs: { id: 'galeri' } },
    h(
      'div',
      { class: 'section-head' },
      h('div', {}, h('span', { class: 'kicker', text: 'Isi lemari' }), h('h2', { text: 'Frame, stiker, dan layout asli' })),
      h('p', { class: 'muted', text: 'Semua item di bawah ini dilayani server dan bisa dipakai langsung di editor. Admin menambah konten baru, aplikasi ikut diperbarui.' }),
    ),
    galleryBar,
    galleryHost,
  );
  page.append(gallerySection);

  type GalleryTab = 'frame' | 'sticker' | 'layout';
  const tabs: Array<{ id: GalleryTab; label: string }> = [
    { id: 'frame', label: 'Frame' },
    { id: 'sticker', label: 'Stiker' },
    { id: 'layout', label: 'Layout' },
  ];
  let active: GalleryTab = 'frame';

  const renderGallery = async (tab: GalleryTab): Promise<void> => {
    active = tab;
    Array.from(galleryBar.children).forEach((child) => {
      const button = child as HTMLButtonElement;
      button.setAttribute('aria-selected', String(button.dataset.tab === tab));
      button.classList.toggle('is-active', button.dataset.tab === tab);
    });
    mount(galleryHost, h('div', { class: 'skeleton', attrs: { style: 'height:140px' } }));
    try {
      if (tab === 'frame') {
        const result = await getFrames({ perPage: 8 });
        mount(galleryHost, buildFrameGallery(result.items));
      } else if (tab === 'sticker') {
        const result = await getStickers({ perPage: 8 });
        mount(galleryHost, buildStickerGallery(result.items));
      } else {
        const items = await getLayouts();
        mount(galleryHost, buildLayoutGallery(items.slice(0, 8)));
      }
    } catch (error) {
      mount(
        galleryHost,
        h('div', { class: 'gallery-empty' }, h('p', { text: (error as Error).message }), h('button', { class: 'btn sm', text: 'Coba lagi', attrs: { type: 'button' }, on: { click: () => void renderGallery(active) } })),
      );
    }
  };

  tabs.forEach((tab) => {
    const button = h('button', { class: 'chip', text: tab.label, attrs: { type: 'button', role: 'tab', 'data-tab': tab.id, 'aria-selected': String(tab.id === active) } });
    button.addEventListener('click', () => {
      if (active === tab.id) return;
      void renderGallery(tab.id);
    });
    galleryBar.append(button);
  });
  void renderGallery('frame');

  /* --------------------------------------------------------------- fitur */
  const features = [
    { title: '20 layout siap pakai', body: 'Termasuk mask hati, bintang, lingkaran, dan strip 1–8 slot. Semua layout bisa diatur ulang admin lewat editor visual.' },
    { title: 'Frame berlapis', body: 'Warna solid, gradasi, pola, gambar, sampai overlay transparan. Bisa tambah border tepi dan bayangan.' },
    { title: 'Stiker yang bisa diatur', body: 'Geser, cubit untuk zoom, putar, balik, atur opasitas, kunci posisi, dan susun urutan lapisan.' },
    { title: 'Teks lengkap', body: 'Pilih font admin, outline, bayangan, lengkung, jarak huruf, plus footer logo dan tanggal otomatis.' },
    { title: '15 filter + 10 penyesuaian', body: 'Dari hitam putih sampai grain dan vignette, dengan pratinjau memakai fotomu sendiri.' },
    { title: 'Efek wajah lokal', body: 'Kuping kucing, mahkota, kacamata, dan lainnya. Pengolahan di browser, bukan di server.' },
    { title: 'Unduhan fleksibel', body: 'PNG transparan, JPG, GIF animasi, PDF cetak, ZIP semua format, sampai Live Photo sesuai dukungan browser.' },
    { title: 'QR 24 jam', body: 'Butuh membuka hasil di HP lain? Buat tautan sekali pakai yang mati sendiri dan bisa dicabut kapan saja.' },
  ];
  const featureGrid = h('div', { class: 'feature-grid' });
  features.forEach((feature) => {
    featureGrid.append(h('article', { class: 'feature' }, h('h3', { text: feature.title }), h('p', { text: feature.body })));
  });
  page.append(
    h(
      'section',
      { class: 'section wrap' },
      h('div', { class: 'section-head' }, h('div', {}, h('span', { class: 'kicker', text: 'Yang bisa kamu lakukan' }), h('h2', { text: 'Semua di satu layar editor' }))),
      featureGrid,
    ),
  );

  /* -------------------------------------------------------------- langkah */
  page.append(
    h(
      'section',
      { class: 'section wrap' },
      h('div', { class: 'section-head' }, h('div', {}, h('span', { class: 'kicker', text: 'Alurnya' }), h('h2', { text: 'Tiga langkah, tidak ada pendaftaran' }))),
      h(
        'div',
        { class: 'cards-2' },
        h('div', { class: 'info-card' }, h('span', { class: 'step-pill', text: '1' }), h('h3', { text: 'Pilih mode & layout' }), h('p', { text: 'Tentukan mau memotret sekarang atau memakai foto sendiri, lalu pilih layout dan jumlah slot.' })),
        h('div', { class: 'info-card' }, h('span', { class: 'step-pill', text: '2' }), h('h3', { text: 'Bereskan gaya' }), h('p', { text: 'Atur potongan foto, tambah frame, stiker, teks, filter, dan efek wajah.' })),
        h('div', { class: 'info-card' }, h('span', { class: 'step-pill', text: '3' }), h('h3', { text: 'Unduh atau bagikan' }), h('p', { text: 'Pilih format, unduh langsung, cetak, atau buat QR 24 jam untuk perangkat lain.' })),
      ),
    ),
  );

  /* ----------------------------------------------------------------- faq */
  const faq = h('div', { class: 'faq' });
  FAQ.forEach((item, index) => {
    faq.append(
      h(
        'details',
        { attrs: index === 0 ? { open: 'true' } : {} },
        h('summary', { text: item.q }),
        h('div', { class: 'answer' }, h('p', { text: item.a })),
      ),
    );
  });
  page.append(
    h(
      'section',
      { class: 'section wrap' },
      h('div', { class: 'section-head' }, h('div', {}, h('span', { class: 'kicker', text: 'Pertanyaan yang sering muncul' }), h('h2', { text: 'Jawaban singkat, tanpa jebakan' }))),
      faq,
    ),
  );

  /* ----------------------------------------------------------------- cta */
  const countsLine = h('p', { class: 'tiny muted', text: 'Memuat katalog konten…' });
  page.append(
    h(
      'section',
      { class: 'section wrap' },
      h(
        'div',
        { class: 'panel center' },
        h('h2', { text: 'Siap bergaya?' }),
        h('p', { class: 'muted', text: 'Pilih salah satu mode, dan editor langsung terbuka. Tidak ada langkah tambahan yang bikin bingung.' }),
        countsLine,
        h(
          'div',
          { class: 'btn-row', attrs: { style: 'justify-content:center' } },
          h('button', { class: 'btn', text: 'Mulai sekarang', attrs: { type: 'button' }, on: { click: () => navigate('/booth') } }),
          linkTo('/manual', 'Unggah foto dulu', 'btn ghost'),
        ),
      ),
    ),
  );

  void getBootstrap()
    .then((bootstrap) => {
      const { counts } = bootstrap;
      countsLine.textContent = `Katalog saat ini: ${counts.frames} frame · ${counts.stickers} stiker · ${counts.layouts} layout. Diperbarui lewat panel admin.`;
      if (bootstrap.announcement?.is_active) {
        const announcement = h(
          'div',
          { class: 'announce wrap' },
          h('strong', { text: 'Pengumuman: ' }),
          h('span', { text: bootstrap.announcement.text }),
          bootstrap.announcement.link_url && bootstrap.announcement.link_label
            ? h('a', { class: 'chip', text: bootstrap.announcement.link_label, attrs: { href: bootstrap.announcement.link_url } })
            : null,
        );
        page.insertBefore(announcement, page.firstChild);
      }
    })
    .catch((error: Error) => {
      countsLine.textContent = `Katalog belum bisa dimuat: ${error.message}`;
      toast('Katalog konten belum bisa dimuat. Kamu masih bisa memakai editor dengan konten bawaan browser.', { type: 'info' });
    });

  return page;
}

function buildFrameGallery(items: FrameAsset[]): HTMLElement {
  if (!items.length) return h('div', { class: 'gallery-empty' }, h('p', { text: 'Belum ada frame aktif. Admin bisa menambahkannya dari panel admin.' }));
  const gallery = h('div', { class: 'gallery' });
  items.forEach((frame) => {
    const thumb = h('div', { class: 'thumb' });
    if (frame.thumb || frame.asset) {
      thumb.append(h('img', { attrs: { src: frame.thumb ?? frame.asset ?? '', alt: frame.name, loading: 'lazy' } }));
    } else {
      thumb.append(h('span', { class: 'tiny muted', text: 'Frame warna' }));
    }
    const item = h(
      'button',
      { class: 'gallery-item', attrs: { type: 'button', title: `Pakai frame ${frame.name}` } },
      thumb,
      h('span', { class: 'name', text: frame.name }),
    );
    item.addEventListener('click', () => navigate('/manual'));
    gallery.append(item);
  });
  return gallery;
}

function buildStickerGallery(items: StickerAsset[]): HTMLElement {
  if (!items.length) return h('div', { class: 'gallery-empty' }, h('p', { text: 'Belum ada stiker aktif.' }));
  const gallery = h('div', { class: 'gallery' });
  items.forEach((sticker) => {
    const item = h(
      'button',
      { class: 'gallery-item', attrs: { type: 'button', title: `Pakai stiker ${sticker.name}` } },
      h('div', { class: 'thumb' }, h('img', { attrs: { src: sticker.asset, alt: sticker.name, loading: 'lazy' } })),
      h('span', { class: 'name', text: sticker.name }),
    );
    item.addEventListener('click', () => navigate('/manual'));
    gallery.append(item);
  });
  return gallery;
}

function buildLayoutGallery(items: Layout[]): HTMLElement {
  if (!items.length) return h('div', { class: 'gallery-empty' }, h('p', { text: 'Belum ada layout aktif.' }));
  const gallery = h('div', { class: 'gallery' });
  items.forEach((layout) => {
    const aspect = layout.definition.width / layout.definition.height;
    const art = h('div', {
      class: 'thumb',
      attrs: { style: `aspect-ratio:${aspect.toFixed(3)};max-width:76px;margin-inline:auto;background:#fff;border:2px solid var(--ink);border-radius:6px;display:grid;gap:2px;padding:3px;grid-template-rows:repeat(${layout.definition.slots.length},1fr)` },
    });
    layout.definition.slots.forEach(() => art.append(h('span', { attrs: { style: 'background:#F3E0D4;border-radius:2px;min-height:6px' } })));
    const item = h(
      'button',
      { class: 'gallery-item layout-item', attrs: { type: 'button', title: `Pakai layout ${layout.name}` } },
      art,
      h('span', { class: 'name', text: layout.name }),
      h('span', { class: 'tiny muted', text: `${layout.slot_count} slot` }),
    );
    item.addEventListener('click', () => navigate('/booth'));
    gallery.append(item);
  });
  return gallery;
}
