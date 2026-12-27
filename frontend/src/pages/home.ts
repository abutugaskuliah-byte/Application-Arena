/** Halaman beranda: meja photobooth, dua mode, contoh layout, isi lemari, FAQ singkat. */

import { getBootstrap, getFrames, getLayouts, getStickers } from '../lib/assets';
import { h, mount, toast } from '../lib/ui';
import { linkTo, navigate } from '../lib/shell';
import { icon, type IconName } from '../lib/icons';
import type { FrameAsset, Layout, StickerAsset } from '../lib/types';

const FAQ = [
  {
    q: 'Perlu bikin akun?',
    a: 'Nggak. Nggak ada akun, nggak ada langganan. Buka halaman, pilih mode, jepret, beres.',
  },
  {
    q: 'Fotonya dikirim ke server?',
    a: 'Nggak, kecuali kamu sendiri menekan Buat QR Download di tab Selesai. Saat itu hasil akhir diunggah supaya bisa dibuka di HP lain, lalu berkasnya dihapus paling lambat 24 jam kemudian.',
  },
  {
    q: 'Kenapa hasil terasa lebih tajam di layar HP?',
    a: 'Pratinjau ikut ukuran layar. Waktu mengunduh, pilih ukuran Tinggi atau Sangat tinggi supaya detail wajah dan tulisan tetap enak dilihat saat dicetak.',
  },
  {
    q: 'Bisa dipakai tanpa internet?',
    a: 'Setelah halaman terbuka, kamera dan editor jalan di browser. Yang butuh koneksi cuma memuat frame baru dan membuat tautan QR.',
  },
  {
    q: 'Ada watermark?',
    a: 'Nggak ada watermark paksa. Logo kecil di bagian bawah bisa dimatikan di tab Teks, jadi hasilnya bisa benar-benar bersih.',
  },
];

const EDITOR_BITS: Array<{ icon: IconName; text: string }> = [
  { icon: 'layout', text: '27 layout, 1–8 slot, termasuk potongan hati dan bintang' },
  { icon: 'frame', text: 'Frame warna, pola, gambar transparan, plus border' },
  { icon: 'sticker', text: 'Stiker bisa digeser, diputar, dibalik, dan dikunci' },
  { icon: 'type', text: 'Tulisan dengan font pilihan, outline, dan bayangan' },
  { icon: 'filter', text: '15 filter dan 10 penyesuaian, langsung di browser' },
  { icon: 'face', text: 'Efek wajah lokal: kuping kucing, mahkota, kacamata' },
  { icon: 'download', text: 'Unduh PNG, JPG, GIF, PDF, atau ZIP' },
  { icon: 'qr', text: 'QR 24 jam buat pindah hasil ke perangkat lain' },
];

export async function homePage(): Promise<HTMLElement> {
  const page = h('div', { class: 'home' });

  /* --------------------------------------------------------------- hero */
  const hero = h(
    'section',
    { class: 'hero wrap' },
    h(
      'div',
      { class: 'hero-copy' },
      h('span', { class: 'kicker', text: 'Photobooth kertas, tanpa akun' }),
      h(
        'h1',
        {},
        h('span', { text: 'Pose dulu.' }),
        h('br'),
        h('span', { class: 'swoop', text: 'Akunnya nggak ada.' }),
      ),
      h('p', {
        class: 'hero-lead',
        text: 'Pilih layout, jepret berurutan, tempel stiker dan tulisan, lalu simpan. Semua diproses di browsermu. Kalau mau pindah ke HP lain, baru pakai QR yang umurnya 24 jam.',
      }),
      h(
        'div',
        { class: 'hero-actions' },
        h('button', { class: 'btn lg', attrs: { type: 'button' }, on: { click: () => navigate('/booth') } }, icon('camera'), 'Mulai Booth Mode'),
        h('button', { class: 'btn ghost lg', attrs: { type: 'button' }, on: { click: () => navigate('/manual') } }, icon('upload'), 'Unggah foto sendiri'),
      ),
      h(
        'ul',
        { class: 'hero-note' },
        ...['Tanpa daftar', 'Foto tinggal di browser', 'QR mati sendiri 24 jam'].map((text) =>
          h('li', {}, icon('check', { size: 15 }), h('span', { text })),
        ),
      ),
    ),
    h(
      'div',
      { class: 'hero-collage', attrs: { 'aria-hidden': 'true' } },
      h(
        'figure',
        { class: 'strip strip-a' },
        h('span', { class: 'tape tape-top' }),
        h('div', { class: 'strip-mini' }, doodleFace('pink')),
        h('div', { class: 'strip-mini' }, doodleFace('butter')),
        h('div', { class: 'strip-mini' }, doodleFace('sage')),
        h('figcaption', { class: 'strip-foot', text: 'LensaStrip · 2026' }),
      ),
      h(
        'figure',
        { class: 'strip strip-b' },
        h('span', { class: 'tape tape-side' }),
        h('div', { class: 'strip-mini' }, doodleFace('sage')),
        h('div', { class: 'strip-mini' }, doodleFace('pink')),
        h('figcaption', { class: 'strip-foot', text: 'jepretan ke-2' }),
      ),
      h(
        'div',
        { class: 'polaroid' },
        h('div', { class: 'polaroid-photo' }, doodleFace('butter')),
        h('span', { class: 'polaroid-cap', text: 'buat di meja' }),
      ),
      h('span', { class: 'scribble scr-a', text: 'tiga pose, satu strip' }),
      h('span', { class: 'doodle doodle-star' }, icon('star', { size: 34 })),
      h('span', { class: 'doodle doodle-heart' }, icon('heart', { size: 26 })),
      h('span', { class: 'doodle doodle-spark' }, icon('sparkle', { size: 24 })),
    ),
  );
  page.append(hero);

  /* ---------------------------------------------------- dua pintu masuk */
  page.append(
    h(
      'section',
      { class: 'section wrap' },
      h(
        'div',
        { class: 'section-head' },
        h('div', {}, h('span', { class: 'kicker', text: 'Dua pintu masuk' }), h('h2', { text: 'Mau jepret sekarang, atau pakai foto lama?' })),
        h('p', { class: 'section-aside', text: 'Dua-duanya berakhir di editor yang sama. Pilih yang paling gampang buatmu hari ini.' }),
      ),
      h(
        'div',
        { class: 'mode-grid' },
        h(
          'article',
          { class: 'mode-card mode-booth' },
          h('span', { class: 'tape tape-top' }),
          h('span', { class: 'mode-tag', text: 'Mode 01 · kamera' }),
          h('h3', {}, icon('camera', { size: 24 }), 'Booth Mode'),
          h('p', { class: 'muted', text: 'Kamera menyala, hitung mundur jalan, satu tekan langsung mengambil semua slot berurutan.' }),
          h(
            'ul',
            {},
            h('li', { text: 'Hitung mundur 3–10 detik' }),
            h('li', { text: 'Grid, cermin, flash, dan suara rana' }),
            h('li', { text: 'Ulangi satu slot tanpa mengulang semuanya' }),
          ),
          h('button', { class: 'btn', attrs: { type: 'button' }, on: { click: () => navigate('/booth') } }, icon('camera'), 'Buka Booth Mode'),
        ),
        h(
          'article',
          { class: 'mode-card mode-manual' },
          h('span', { class: 'tape tape-top' }),
          h('span', { class: 'mode-tag', text: 'Mode 02 · unggah' }),
          h('h3', {}, icon('upload', { size: 24 }), 'Manual Mode'),
          h('p', { class: 'muted', text: 'Sudah punya foto di galeri? Unggah beberapa sekaligus, pilih layout, lalu rapikan di editor yang sama.' }),
          h(
            'ul',
            {},
            h('li', { text: 'Unggah banyak foto sekali jalan' }),
            h('li', { text: 'Isi slot 1–8 sesuai layout' }),
            h('li', { text: 'Potongan, filter, dan efek per foto' }),
          ),
          h('button', { class: 'btn butter', attrs: { type: 'button' }, on: { click: () => navigate('/manual') } }, icon('upload'), 'Buka Manual Mode'),
        ),
      ),
    ),
  );

  /* ------------------------------------------------------ rak layout */
  const layoutHost = h('div', {}, h('div', { class: 'skeleton', attrs: { style: 'height:150px' } }));
  page.append(
    h(
      'section',
      { class: 'section wrap', attrs: { id: 'layout' } },
      h(
        'div',
        { class: 'section-head' },
        h('div', {}, h('span', { class: 'kicker', text: 'Rak layout' }), h('h2', { text: 'Mulai dari bentuk yang kamu suka' })),
        h('p', { class: 'section-aside', text: 'Semua bentuk ini ada di editor. Masuk Booth Mode, lalu pilih layout di langkah pertama.' }),
      ),
      layoutHost,
    ),
  );

  const renderLayouts = async (): Promise<void> => {
    try {
      const layouts = await getLayouts();
      mount(layoutHost, buildLayoutShelf(layouts.slice(0, 9)));
    } catch (error) {
      mount(
        layoutHost,
        h('div', { class: 'gallery-empty' }, h('p', { text: (error as Error).message }), h('button', { class: 'btn sm', text: 'Coba lagi', attrs: { type: 'button' }, on: { click: () => void renderLayouts() } })),
      );
    }
  };
  void renderLayouts();

  /* --------------------------------------------------------- isi lemari */
  const galleryHost = h('div', {});
  const galleryBar = h('div', { class: 'gallery-bar', attrs: { role: 'tablist', 'aria-label': 'Isi lemari' } });
  page.append(
    h(
      'section',
      { class: 'section wrap', attrs: { id: 'galeri' } },
      h(
        'div',
        { class: 'section-head' },
        h('div', {}, h('span', { class: 'kicker', text: 'Isi lemari' }), h('h2', { text: 'Frame dan stiker buat ditempel' })),
        h('p', { class: 'section-aside', text: 'Koleksi ini tersimpan di server, jadi isinya bisa bertambah tanpa kamu muat ulang halaman.' }),
      ),
      galleryBar,
      galleryHost,
    ),
  );

  type GalleryTab = 'frame' | 'sticker';
  const tabs: Array<{ id: GalleryTab; label: string; icon: IconName }> = [
    { id: 'frame', label: 'Frame', icon: 'frame' },
    { id: 'sticker', label: 'Stiker', icon: 'sticker' },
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
        const result = await getFrames({ perPage: 9 });
        mount(galleryHost, buildFrameGallery(result.items));
      } else {
        const result = await getStickers({ perPage: 12 });
        mount(galleryHost, buildStickerGallery(result.items));
      }
    } catch (error) {
      mount(
        galleryHost,
        h('div', { class: 'gallery-empty' }, h('p', { text: (error as Error).message }), h('button', { class: 'btn sm', text: 'Coba lagi', attrs: { type: 'button' }, on: { click: () => void renderGallery(active) } })),
      );
    }
  };

  tabs.forEach((tab) => {
    const button = h(
      'button',
      { class: 'chip', attrs: { type: 'button', role: 'tab', 'data-tab': tab.id, 'aria-selected': String(tab.id === active) } },
      icon(tab.icon, { size: 17 }),
      h('span', { text: tab.label }),
    );
    button.addEventListener('click', () => {
      if (active === tab.id) return;
      void renderGallery(tab.id);
    });
    galleryBar.append(button);
  });
  void renderGallery('frame');

  /* ---------------------------------------------------- meja editor */
  page.append(
    h(
      'section',
      { class: 'section wrap' },
      h(
        'div',
        { class: 'editor-note' },
        h('span', { class: 'tape tape-top' }),
        h('span', { class: 'kicker', text: 'Di atas meja editor' }),
        h('h2', { text: 'Semua alatnya di satu layar' }),
        h(
          'ul',
          { class: 'scribble-list' },
          ...EDITOR_BITS.map((item) => h('li', {}, icon(item.icon, { size: 18 }), h('span', { text: item.text }))),
        ),
        h('p', { class: 'tiny muted', text: 'Pratinjau hasil selalu kelihatan sementara kamu mengatur. Kalau ada yang salah, Ctrl+Z masih menyelamatkan.' }),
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
      { class: 'section wrap', attrs: { id: 'faq' } },
      h(
        'div',
        { class: 'section-head' },
        h('div', {}, h('span', { class: 'kicker', text: 'Tanya dulu, boleh' }), h('h2', { text: 'Lima hal yang paling sering ditanya' })),
        h('p', { class: 'section-aside', text: 'Kalau masih ada yang mengganjal, ada halaman kontak. Dibalas manusia, bukan bot.' }),
      ),
      faq,
    ),
  );

  /* --------------------------------------------------------------- pamit */
  const countsLine = h('p', { class: 'tiny muted', text: 'Menghitung isi lemari…' });
  page.append(
    h(
      'section',
      { class: 'section wrap' },
      h(
        'div',
        { class: 'closing-note' },
        h('span', { class: 'tape tape-side' }),
        h('p', { class: 'scribble scr-c', text: 'udah, gitu aja.' }),
        h('h2', { text: 'Nggak perlu daftar buat bikin strip.' }),
        h('p', { class: 'muted', text: 'Buka salah satu mode, dan editor langsung siap. Kalau bingung, mulai dari layout tiga foto.' }),
        countsLine,
        h(
          'div',
          { class: 'btn-row' },
          h('button', { class: 'btn', attrs: { type: 'button' }, on: { click: () => navigate('/booth') } }, icon('camera'), 'Mulai Booth Mode'),
          linkTo('/manual', 'Unggah foto dulu', 'btn ghost'),
        ),
      ),
    ),
  );

  void getBootstrap()
    .then((bootstrap) => {
      const { counts } = bootstrap;
      countsLine.textContent = `Isi lemari sekarang: ${counts.frames} frame · ${counts.stickers} stiker · ${counts.layouts} layout.`;
      if (bootstrap.announcement?.is_active) {
        const announcement = h(
          'div',
          { class: 'announce wrap' },
          icon('sparkle', { size: 18 }),
          h('strong', { text: 'Catatan: ' }),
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

/* -------------------------------------------------------------- potongan */

/** Wajah coretan sederhana untuk contoh strip. Bukan emoji, digambar garis. */
function doodleFace(tone: 'pink' | 'butter' | 'sage'): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 80 80');
  svg.setAttribute('class', `doodle-face tone-${tone}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML =
    '<path d="M14 78c2-11 10-17 26-17s24 6 26 17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' +
    '<path d="M27 38c0-12 6-19 13-19s13 7 13 19c0 10-5 18-13 18s-13-8-13-18Z" fill="#FBF3E3" stroke="currentColor" stroke-width="2.4"/>' +
    '<path d="M26 32c2-9 9-14 14-14 6 0 11 3 14 9-4-2-8-3-12-2-6 1-11 4-16 7Z" fill="currentColor" opacity=".75"/>' +
    '<path d="M34 38h.01M46 38h.01" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>' +
    '<path d="M35 45c2.6 2.2 7.4 2.2 10 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
    '<circle cx="30" cy="43" r="2.4" fill="#E8A3AA" opacity=".8"/><circle cx="50" cy="43" r="2.4" fill="#E8A3AA" opacity=".8"/>';
  return svg;
}

function buildLayoutShelf(items: Layout[]): HTMLElement {
  if (!items.length) return h('div', { class: 'gallery-empty' }, h('p', { text: 'Belum ada layout aktif. Coba muat ulang halaman sebentar lagi.' }));
  const shelf = h('div', { class: 'contact-sheet' });
  items.forEach((layout, index) => {
    const art = h('span', { class: 'sheet-art' });
    const rows = layout.definition.slots.length;
    art.style.setProperty('--rows', String(rows));
    art.style.setProperty('--aspect', (layout.definition.width / layout.definition.height).toFixed(3));
    layout.definition.slots.forEach(() => art.append(h('span', { class: 'sheet-slot' })));
    const button = h(
      'button',
      { class: 'sheet-layout', attrs: { type: 'button', title: `${layout.name} · ${layout.slot_count} foto` } },
      art,
      h('span', { class: 'sheet-name', text: layout.name }),
      h('span', { class: 'tiny muted', text: `${layout.slot_count} foto` }),
    );
    button.style.setProperty('--tilt', `${index % 2 === 0 ? -1.4 : 1.1}deg`);
    button.addEventListener('click', () => navigate('/booth'));
    shelf.append(button);
  });
  return shelf;
}

function buildFrameGallery(items: FrameAsset[]): HTMLElement {
  if (!items.length) return h('div', { class: 'gallery-empty' }, h('p', { text: 'Belum ada frame aktif. Coba muat ulang halaman sebentar lagi.' }));
  const gallery = h('div', { class: 'gallery' });
  items.forEach((frame, index) => {
    const thumb = h('div', { class: 'thumb' });
    if (frame.thumb || frame.asset) {
      thumb.append(h('img', { attrs: { src: frame.thumb ?? frame.asset ?? '', alt: frame.name, loading: 'lazy' } }));
    } else {
      const swatch = h('span', { class: 'frame-swatch' });
      const config = frame.config;
      swatch.style.background =
        frame.kind === 'gradient'
          ? `linear-gradient(160deg, ${config.from ?? '#F6D6D5'}, ${config.to ?? '#FBF4E5'})`
          : frame.kind === 'pattern'
            ? config.background ?? '#FBF4E5'
            : config.color ?? '#F6D6D5';
      thumb.append(swatch);
    }
    const item = h(
      'button',
      { class: 'gallery-item', attrs: { type: 'button', title: `Pakai frame ${frame.name}` } },
      thumb,
      h('span', { class: 'name', text: frame.name }),
    );
    item.style.setProperty('--tilt', `${index % 3 === 0 ? -1.6 : index % 3 === 1 ? 1.2 : -0.6}deg`);
    item.addEventListener('click', () => navigate('/manual'));
    gallery.append(item);
  });
  return gallery;
}

function buildStickerGallery(items: StickerAsset[]): HTMLElement {
  if (!items.length) return h('div', { class: 'gallery-empty' }, h('p', { text: 'Belum ada stiker aktif.' }));
  const gallery = h('div', { class: 'gallery sticker-sheet' });
  items.forEach((sticker, index) => {
    const item = h(
      'button',
      { class: 'gallery-item', attrs: { type: 'button', title: `Pakai stiker ${sticker.name}` } },
      h('div', { class: 'thumb' }, h('img', { attrs: { src: sticker.asset, alt: sticker.name, loading: 'lazy' } })),
      h('span', { class: 'name', text: sticker.name }),
    );
    item.style.setProperty('--tilt', `${index % 4 === 0 ? 2.2 : index % 4 === 1 ? -1.8 : index % 4 === 2 ? 1.1 : -0.9}deg`);
    item.addEventListener('click', () => navigate('/manual'));
    gallery.append(item);
  });
  return gallery;
}
