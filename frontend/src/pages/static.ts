/** Halaman statis: Tentang, Privasi, Ketentuan, Disclaimer, dan 404. */

import { getBootstrap } from '../lib/assets';
import { clearAllLocal } from '../lib/idb';
import { confirmDialog, h, toast } from '../lib/ui';
import { linkTo } from '../lib/shell';

function page(title: string, kicker: string, lead: string, content: Node[]): HTMLElement {
  return h(
    'div',
    { class: 'page wrap' },
    h(
      'div',
      { class: 'page-head' },
      h('span', { class: 'kicker', text: kicker }),
      h('h1', { text: title }),
      h('p', { class: 'muted', text: lead }),
    ),
    h('article', { class: 'prose' }, ...content),
  );
}

function p(text: string): HTMLParagraphElement {
  return h('p', { text });
}

function list(items: string[]): HTMLUListElement {
  return h('ul', {}, ...items.map((item) => h('li', { text: item })));
}

function section(title: string, ...children: Array<Node | string>): HTMLElement {
  return h(
    'section',
    {},
    h('h2', { text: title }),
    ...children.map((child) => (typeof child === 'string' ? p(child) : child)),
  );
}

export function aboutPage(): HTMLElement {
  return page(
    'Tentang LensaStrip',
    'Kenalan dulu',
    'LensaStrip adalah photobooth web yang dibuat agar orang bisa bergaya, bukan dibuat agar orang mendaftar akun.',
    [
      section(
        'Kenapa aplikasi ini ada',
        'Photobooth online sering kali meminta akun, menaruh watermark besar, atau menyimpan foto ke server tanpa penjelasan. LensaStrip mengambil arah sebaliknya: semua pengolahan foto terjadi di browser kamu, dan server hanya dipakai untuk dua hal — mengirim konten (frame, stiker, layout, font) dan menyimpan tautan QR 24 jam kalau kamu sendiri memintanya.',
      ),
      section(
        'Dua mode, satu editor',
        h(
          'div',
          { class: 'cards-2' },
          h(
            'div',
            { class: 'info-card' },
            h('h3', { text: 'Booth Mode' }),
            p(
              'Mode kamera otomatis. Sekali tekan tombol Ambil Foto, aplikasi memotret semua slot berurutan dengan hitung mundur. Cocok untuk sesi cepat bersama teman.',
            ),
          ),
          h(
            'div',
            { class: 'info-card' },
            h('h3', { text: 'Manual Mode' }),
            p(
              'Mode bebas: unggah foto lama dari galeri, ambil satu per satu dari kamera, atur urutan, geser, perbesar, putar, dan potong tiap slot sesukamu.',
            ),
          ),
        ),
        'Sesudah foto terkumpul, kedua mode memakai editor yang sama: layout, frame, stiker, teks, filter, dan footer. Jadi tidak ada fitur yang cuma ada di salah satu mode.',
      ),
      section(
        'Proses lokal itu artinya apa',
        'Artinya foto kamu digambar, difilter, dan diekspor oleh Canvas di perangkatmu. Tidak ada unggahan otomatis ke server. Saat kamu menekan unduh, berkas langsung dibuat di browser. Server baru tersentuh kalau kamu menekan tombol QR Download atau Share — dan saat itu hanya hasil akhir yang kamu pilih yang dikirim, disimpan maksimal 24 jam, lalu dihapus.',
      ),
      section(
        'QR Download 24 jam',
        'Tautan QR berisi token acak panjang, bukan nomor urut, jadi tidak bisa ditebak. Halaman unduhan menampilkan sisa waktu aktif. Kamu bisa mencabut tautan lebih awal dari halaman itu (tombol cabut hanya muncul di browser yang membuatnya). Setelah 24 jam, berkas dan catatannya dihapus oleh proses pembersihan otomatis.',
      ),
      section(
        'Ditopang apa',
        'Frontend TypeScript + Canvas 2D, backend FastAPI dengan database SQLite, semuanya berjalan di satu kontainer kecil. Tidak ada iklan, tidak ada analitik pihak ketiga, tidak ada feed media sosial. Konten (frame, stiker, layout, font, efek) diisi pemilik situs dari panel terpisah.',
      ),
      section(
        'Kontak',
        h(
          'p',
          {},
          'Ada masukan, laporan bug, atau ingin kerja sama? Tulis lewat ',
          linkTo('/kontak', 'halaman kontak'),
          '.',
        ),
      ),
    ],
  );
}

export function privacyPage(): HTMLElement {
  const clearButton = h('button', { class: 'btn ghost sm', text: 'Hapus semua data lokal' });
  clearButton.addEventListener('click', async () => {
    const confirmed = await confirmDialog({
      title: 'Hapus semua data lokal?',
      body: 'Draft sesi, frame, stiker, font, dan logo yang kamu simpan di browser ini akan dihapus. Foto yang sudah kamu unduh tidak terpengaruh.',
      confirmLabel: 'Ya, hapus',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await clearAllLocal();
      toast('Data lokal di browser ini sudah dihapus.', { type: 'success' });
    } catch {
      toast('Gagal menghapus data lokal. Coba bersihkan data situs dari pengaturan browser.', { type: 'error' });
    }
  });

  return page(
    'Privasi',
    'Terakhir diperbarui Desember 2026',
    'Ringkasnya: fotomu diproses di perangkatmu. Server hanya menyimpan yang benar-benar dibutuhkan.',
    [
      section(
        'Foto dan hasil',
        list([
          'Foto kamera dan unggahan diproses di memori browser memakai Canvas 2D.',
          'Tidak ada foto yang dikirim ke server saat kamu memotret, mengedit, atau mengunduh.',
          'Berkas hasil dibuat langsung di browser. Unduhan tidak melewati server.',
          'Foto sementara hilang saat tab ditutup, kecuali kamu memilih menyimpan draft lokal (lihat bagian Draft).',
        ]),
      ),
      section(
        'QR Download',
        list([
          'Hanya berkas hasil akhir yang kamu pilih yang diunggah, dan hanya saat kamu menekan tombol QR Download atau Share.',
          'Berkas disimpan dengan nama acak di folder terpisah dari aset admin, maksimal 24 jam sejak QR dibuat.',
          'Database hanya menyimpan hash token, nama berkas, tipe, ukuran, waktu dibuat, waktu kedaluwarsa, dan hash alamat IP untuk pembatasan penyalahgunaan.',
          'Halaman unduhan bisa dibuka siapa pun yang punya tautannya. Jangan bagikan tautan ke orang yang tidak kamu percaya.',
          'Admin tidak bisa melihat isi foto pengguna. Dashboard admin hanya menampilkan statistik agregat: jumlah QR aktif, total ukuran, dan waktu pembersihan terakhir.',
          'Kamu bisa mencabut tautan kapan saja. Berkas langsung dihapus saat dicabut, dan semua berkas kedaluwarsa dihapus otomatis.',
        ]),
      ),
      section(
        'Data yang disimpan server',
        list([
          'Konten aplikasi: frame, stiker, layout, font, efek wajah, kategori, pengumuman, dan pengaturan.',
          'Pesan kontak: nama, email, topik, isi pesan, waktu kirim. Dipertahankan sampai admin menghapusnya, supaya laporan tidak hilang.',
          'Catatan aktivitas admin: aksi seperti login, unggah aset, publish, hapus, dan ubah pengaturan beserta waktu dan hash IP.',
          'Metadata QR seperti dijelaskan di atas, dihapus otomatis setelah 24 jam.',
        ]),
      ),
      section(
        'Cookie',
        list([
          'Pengguna publik tidak mendapat cookie pelacak sama sekali.',
          'Satu-satunya cookie adalah sesi admin (HttpOnly, SameSite Strict) yang dibuat hanya setelah login di /admin.',
        ]),
      ),
      section(
        'Draft dan aset lokal',
        list([
          'Draft sesi disimpan di IndexedDB browser ini secara otomatis selama ada foto, supaya sesi tidak hilang saat halaman di-refresh.',
          'Frame, stiker, font, dan logo buatanmu disimpan di IndexedDB hanya jika kamu menekan tombol simpan.',
          'Draft dan aset lokal tidak pernah dikirim ke server, kecuali kamu membuat QR dari hasil akhir.',
          'Kamu bisa menghapus semuanya kapan saja dengan tombol di bawah, atau lewat pengaturan situs di browser.',
        ]),
        h('p', {}, clearButton),
      ),
      section(
        'Analitik dan pihak ketiga',
        'Tidak ada Google Analytics, tidak ada AdSense, tidak ada piksel pelacak, tidak ada feed media sosial, dan tidak ada permintaan ke domain pihak ketiga. Semua aset disajikan dari domain aplikasi ini. Aplikasi memakai MediaDevices (kamera) dan, bila tersedia, FaceDetector bawaan browser untuk efek wajah; keduanya berjalan lokal tanpa mengirim gambar ke mana pun.',
      ),
      section(
        'Keamanan',
        'Password admin disimpan sebagai hash Argon2id. Semua formulir admin memakai token CSRF. Unggahan diperiksa dari magic bytes, bukan ekstensi, dan SVG disanitasi ketat. Berkas pengguna tidak bisa diakses tanpa token, tidak diindeks mesin pencari, dan dikirim dengan header keamanan yang tepat.',
      ),
      section(
        'Hubungi kami',
        h('p', {}, 'Pertanyaan soal data? Kirim lewat ', linkTo('/kontak', 'halaman kontak'), '.'),
      ),
    ],
  );
}

export function termsPage(): HTMLElement {
  return page(
    'Ketentuan Layanan',
    'Aturan main',
    'Dengan memakai LensaStrip, kamu setuju dengan poin-poin berikut.',
    [
      section(
        'Layanan gratis',
        'LensaStrip gratis dipakai tanpa akun dan tanpa langganan. Tidak ada pembayaran, iklan, atau penjualan data. Kami boleh menambahkan batas wajar (misalnya jumlah QR per jam) agar layanan tetap sehat untuk semua orang.',
      ),
      section(
        'Tanggung jawab atas foto',
        list([
          'Kamu bertanggung jawab atas foto yang kamu pakai dan izin dari orang yang ada di dalamnya.',
          'Jangan memakai aplikasi untuk membuat atau menyebarkan konten melanggar hukum, melecehkan, menipu, atau melanggar hak orang lain.',
          'Kamu memegang hak atas hasil karyamu sendiri. LensaStrip tidak mengklaim kepemilikan atas foto pengguna.',
          'Konten admin (frame, stiker, layout, font) boleh dipakai untuk hasil photobooth di aplikasi ini. Jangan menjual ulang aset tersebut sebagai aset mandiri.',
        ]),
      ),
      section(
        'Tautan QR',
        'Tautan QR dapat dibuka siapa pun yang memilikinya. Kamu bertanggung jawab membagikannya dengan bijak. Tautan bisa dicabut kapan saja dan otomatis kedaluwarsa setelah 24 jam.',
      ),
      section(
        'Batas tanggung jawab',
        'Layanan disediakan apa adanya. Sejauh diizinkan hukum, LensaStrip tidak bertanggung jawab atas kerugian tidak langsung, kehilangan data, atau kehilangan hasil foto akibat perangkat, browser, atau koneksi yang bermasalah. Simpan sendiri hasil penting yang sudah kamu unduh.',
      ),
      section(
        'Perubahan',
        'Ketentuan dapat diperbarui bila ada perubahan fitur. Versi terbaru selalu ada di halaman ini.',
      ),
    ],
  );
}

export function disclaimerPage(): HTMLElement {
  const support = typeof MediaRecorder !== 'undefined' ? 'tersedia' : 'tidak tersedia';
  return page(
    'Disclaimer',
    'Jujur soal batasan',
    'Kami memilih menyebut batasan daripada menjanjikan hasil yang tidak bisa dipenuhi.',
    [
      section(
        'Hasil bergantung perangkat',
        list([
          'Kualitas foto bergantung kamera, pencahayaan, dan browser. Kamera laptop biasanya lebih lembut dari kamera ponsel.',
          'Filter dan efek digambar oleh Canvas; warna akhir bisa sedikit berbeda antar browser dan layar.',
          'Live Photo membutuhkan MediaRecorder. Di browser ini MediaRecorder ' + support + ', dan format hasil akan disebut apa adanya (MP4 bila didukung, WebM bila hanya itu yang tersedia).',
          'GIF dibuat di browser dengan encoder bawaan; jumlah warna dibatasi 256 warna supaya berkas tetap kecil.',
          'Efek wajah memakai FaceDetector bawaan browser bila tersedia. Jika tidak, posisi efek diatur manual dengan drag dan pinch.',
        ]),
      ),
      section(
        'Fitur bisa berubah',
        'Layanan gratis bisa berubah, dibatasi, atau dihentikan. Bila fitur dihapus, kami berusaha menampilkan penjelasan di halaman ini atau di pengumuman beranda.',
      ),
      section(
        'Bukan pengganti jasa cetak profesional',
        'PDF yang dihasilkan sudah siap cetak untuk ukuran strip, A6, dan A4, tetapi hasil cetak tetap bergantung printer, kertas, dan pengaturan margin. Untuk acara besar, uji cetak dulu.',
      ),
    ],
  );
}

export function notFoundPage(): HTMLElement {
  return h(
    'div',
    { class: 'page wrap' },
    h(
      'div',
      { class: 'page-head' },
      h('span', { class: 'kicker', text: '404' }),
      h('h1', { text: 'Halaman ini tidak ada' }),
      h('p', {
        class: 'muted',
        text: 'Mungkin tautannya salah ketik, atau halaman sudah dipindah. Tidak ada foto yang hilang — sesi di tab ini tetap aman selama kamu tidak menutupnya.',
      }),
    ),
    h(
      'div',
      { class: 'btn-row' },
      linkTo('/', 'Ke beranda', 'btn'),
      linkTo('/booth', 'Booth Mode', 'btn ghost'),
      linkTo('/manual', 'Manual Mode', 'btn ghost'),
    ),
  );
}

export async function maintenanceBanner(): Promise<HTMLElement | null> {
  const settings = (await getBootstrap()).settings;
  if (!settings.maintenance_mode) return null;
  return h(
    'div',
    { class: 'wrap' },
    h(
      'div',
      { class: 'announce', attrs: { role: 'status' } },
      h('strong', { text: 'Pemeliharaan:' }),
      h('span', { text: settings.maintenance_message }),
      linkTo('/kontak', 'Hubungi kami', 'btn sm ghost'),
    ),
  );
}
