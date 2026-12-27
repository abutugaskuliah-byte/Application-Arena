# LensaStrip

Photobooth web: pilih layout, potret berurutan atau unggah foto sendiri, beri frame, stiker, teks, filter, dan efek wajah — lalu unduh sebagai PNG, JPG, GIF, PDF, atau ZIP. Tanpa akun pengguna, tanpa langganan, tanpa watermark paksa.

Tampilan memakai arah scrapbook kertas: krem, tinta kakao, potongan foto bertape, tulisan tangan Caveat + body Nunito, dan set ikon SVG sendiri (tanpa emoji). Ringkasan palet, komponen, tangkapan layar, dan catatan responsif ada di [`docs/redesign.md`](docs/redesign.md).

Aplikasi ini **berjalan penuh** dengan dua bagian:

| Bagian | Teknologi | Alasan |
| --- | --- | --- |
| Backend | Python 3.11+ / FastAPI + SQLite (SQLx-style query, siap pindah Postgres) | Ringan, satu proses, tanpa server terpisah |
| Frontend | TypeScript + Canvas 2D + CSS tulis tangan + Web Worker | Tanpa framework, bundle publik ± **69 KB gzip** |

> Catatan stack: spesifikasi awal meminta Rust/Leptos/Axum. Toolchain Rust tidak tersedia di lingkungan build ini, sehingga implementasi memakai FastAPI + TypeScript dengan **cakupan fitur yang sama** (bukan dipangkas) dan struktur API yang setara. Lihat bagian [Migrasi ke Postgres/Rust](#migrasi-ke-postgresql).

---

## 1. Fitur

### Pengguna (tanpa akun)

- **Beranda** dengan galeri frame/stiker/layout asli dari server, pengumuman admin, FAQ, dan hitungan konten.
- **Booth Mode**: kamera + hitung mundur otomatis untuk semua slot, jeda antar jepretan, pilihan timer, cermin, grid, flash layar, suara rana, dan rekaman Live Photo.
- **Manual Mode**: unggah beberapa foto sekaligus, isi slot satu per satu, ambil satu jepretan tanpa urutan booth.
- **20 layout**: strip vertikal/horizontal, kolase, polaroid, serta mask hati, bintang, lingkaran, dan oval; 1–8 slot, termasuk layout bebas.
- **Frame**: warna solid, warna kustom, gradasi dua warna + sudut, 14 pola, gambar penuh, overlay transparan, bingkai tepi (solid/dashed/dotted/double), bayangan, latar transparan.
- **Stiker**: kategori & tag, geser/cubit/putar/balik, opasitas, duplikat, kunci, urutan lapisan, hapus, unggah stiker sendiri dengan pemotongan latar (chroma key) dan mask bentuk.
- **Teks**: font dari admin, ukuran, warna, outline, bayangan, perataan, jarak huruf/baris, lengkung, rotasi, opasitas, preset; footer dengan logo utama/alternatif/teks/unggahan sendiri, tanggal & waktu otomatis, perataan dan latar footer.
- **15 filter** (normal, hitam putih, sepia, bright, kontras, vintage, retro, soft, noise, warm, cool, pastel, film, neon ringan, kulit cerah) + **10 penyesuaian** (kecerahan, kontras, saturasi, suhu, tint, ketajaman, blur, vignette, grain, fade), pratinjau memakai foto pengguna sendiri.
- **Efek wajah**: 10 overlay bawaan, deteksi wajah memakai `FaceDetector` bawaan browser bila ada, selalu bisa digeser manual; pengolahan 100% di perangkat.
- **Unduhan**: PNG (transparan), JPG (kualitas diatur), GIF animasi (Web Worker), PDF (A6 + beberapa strip per A4), ZIP (semua format), Live Photo (MP4/WebM sesuai dukungan browser, diberi label jujur), cetak, salin ke clipboard, Web Share.
- **QR Download 24 jam**: tautan sekali pakai untuk membuka hasil di perangkat lain; bisa dicabut kapan saja; berkas dihapus otomatis setelah kedaluwarsa.
- **Draft lokal**: sesi disimpan di IndexedDB perangkat dan bisa dilanjutkan, bukan diunggah ke server.
- Halaman **Tentang, Privasi, Ketentuan, Disclaimer, Kontak** berbahasa Indonesia.

### Admin (hanya konten, bukan foto pengguna)

- Login Argon2id, sesi HttpOnly + SameSite Strict, CSRF per sesi, rate limit login, dan penguncian akun bertahap.
- **Ringkasan** (jumlah konten, statistik QR, pesan terbaru, log aktivitas).
- **Frame**, **Stiker**, **Font WOFF2**, **Efek Wajah** — CRUD + unggah satu/banyak berkas sekaligus, validasi gambar, penghapusan EXIF, kompresi otomatis, thumbnail WebP, sanitasi SVG, dan pratinjau di strip/ilustrasi wajah contoh.
- **Layout editor visual**: seret slot di kanvas, ubah ukuran dari sudut, pilih mask (persegi/sudut/lingkaran/oval/hati/bintang), atur gap, latar solid/transparan, dan area footer. Duplikat layout; layout bawaan tidak bisa dihapus.
- **Kategori & tag** per jenis aset, **Pengumuman** berjadwal, **Pesan kontak** (baca/tandai/hapus, balas lewat email), **Pengaturan** (nama, tagline, warna utama, logo, footer, efek wajah on/off, mode pemeliharaan, batas ukuran, pembersihan QR, ganti password).

---

## 2. Struktur repo

```
backend/app/
  main.py            app factory, CSP & header keamanan, penyajian SPA + /assets + /media
  config.py          konfigurasi dari environment (.env)
  db.py              koneksi SQLite, query `?` (adapter Postgres disiapkan)
  security.py        Argon2id, sesi, CSRF, rate limit, lockout
  storage.py         penyimpanan media lokal (siap diganti S3/objek storage)
  images.py          validasi gambar, EXIF strip, thumbnail, sanitasi SVG
  qr_service.py      QR 24 jam + cleanup berkas kedaluwarsa/yatim
  seed.py            konten bawaan (frame, stiker, layout, font, efek, pengumuman)
  routers/           public.py, qr.py, admin.py
  migrations/        0001_init.sql (skema SQLite)
  seed_assets/       aset bawaan (webp/woff2, dibuat lokal oleh tools/)
frontend/
  src/lib/           api, ui, render (Canvas), filters, patterns, exports, pdf, zip,
                     gif-encode, camera, state (undo/redo), assets, face, idb, shell
  src/studio/        langkah layout/foto/editor + panel layout, frame, stiker, teks,
                     foto, efek, selesai
  src/pages/         home, studio, qr, contact, static, admin/*
  src/admin/         dashboard admin (bundle terpisah)
  src/workers/       gif.worker.ts
  src/styles/        main.css, admin.css
  build.mjs          esbuild: app.js, admin.js, gif-worker.js, app.css, admin.css
tests/               pytest: publik, QR, admin, unit validasi (51 uji)
tools/               make_seed_assets.py, reset_admin_password.py, run_dev.sh
deploy/              docker-compose.yml, nginx.conf, lensastrip.service, backup, restore
```

---

## 3. Menjalankan lokal

Syarat: Python 3.11+, Node.js 20+.

```bash
# backend
python3 -m venv .venv
./.venv/bin/pip install -r requirements-dev.txt

# frontend
cd frontend && npm install && npm run build && cd ..

# jalankan (otomatis menyiapkan .env dari contoh)
bash tools/run_dev.sh
```

Atau manual:

```bash
cp .env.example .env          # edit SECRET_KEY & ADMIN_PASSWORD
export DATA_DIR=./data
(cd frontend && npm run build)
./.venv/bin/python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000
```

Buka <http://localhost:8000>. Dashboard admin di <http://localhost:8000/admin/login> — di situs publik, pintu masuknya hanya huruf **i** kecil di ujung kanan footer, tanpa label Admin, tanpa ikon gembok, dan tidak pernah muncul di navigasi.

Saat pertama dijalankan, aplikasi otomatis:

1. membuat skema database (`migrations/0001_init.sql`),
2. membuat akun admin dari `ADMIN_EMAIL`/`ADMIN_PASSWORD`,
3. menyalin aset bawaan ke `DATA_DIR/media/`,
4. mengisi konten contoh (45 frame, 20 stiker, 27 layout, 4 font, 10 efek wajah, 1 pengumuman),
5. menjalankan pembersihan QR dan pengosongan sesi kedaluwarsa.

**Kredensial bawaan pengembangan:** `admin@lensastrip.local` / `lensastrip-admin`.
Ganti sebelum produksi; akun hanya dibuat bila tabel `admin_users` masih kosong.

### Perintah build & cek

```bash
cd frontend
npm run typecheck     # tsc --noEmit (strict, noUnusedLocals/Parameters)
npm run build         # bundel produksi (minify) → backend/app/static_frontend
npm run size          # laporan ukuran + pemeriksaan anggaran gzip
npm run watch         # build ulang otomatis saat file berubah
```

`npm run size` mencetak total gzip dan gagal (exit 1) bila melewati batas:
halaman publik 500 KB, dashboard admin 400 KB (terpisah), worker GIF dimuat hanya saat membuat GIF.

### Pengujian

```bash
./.venv/bin/python -m pytest tests -q

# smoke DOM memakai jsdom terhadap server yang sedang jalan di :8000
cd frontend && npm install          # jsdom ikut sebagai devDependency
npm run smoke                       # booth → publik → admin (butuh server hidup)
```

51 uji pytest memakai `TestClient` (ASGI in-process, folder data sementara) dan benar-benar menjalankan lifespan, seeding, middleware, serta validasi:

- endpoint publik: bootstrap, layout (mask & jumlah slot), paginasi/filter frame, stiker, font, efek wajah (termasuk saklar admin), header cache media, CSP, SPA routing, robots.txt;
- QR: unggah, metadata, SVG QR, unduh berkas, pencabutan, kedaluwarsa, pembersihan, penolakan tipe berkas berbahaya;
- admin: wajib sesi, CSRF, login salah, CRUD frame/stiker/layout/efek/kategori/pengumuman, aturan publish, layout keluar kanvas, layout bawaan tidak bisa dihapus, unggah & sanitasi SVG, pengaturan memengaruhi API publik, pesan kontak, ganti password, log aktivitas;
- smoke DOM (jsdom) untuk alur nyata di browser tiruan: Booth Mode dengan kamera palsu (3 slot otomatis, konfirmasi sesi baru, unduh JPG), Manual Mode (unggah foto → 7 tab editor → unduh PNG → buat & cabut QR), beranda, dan tombol i footer; serta admin: semua bagian, unggah banyak frame, tayangkan lalu cek API publik, font/efek baru, dan pesan kontak;
- unit & keamanan: magic bytes tiap format, batas dimensi, font wajib WOFF2, sanitasi SVG (script/onload/javascript:/foreignObject), hash Argon2id, flag cookie `HttpOnly`/`Secure`/`SameSite`, daftar tabel wajib, QR kedaluwarsa 24 jam dengan waktu palsu, cleanup berkas, cabut tautan, halaman QR `noindex`.

---

## 4. Konfigurasi

Semua lewat environment (`.env` saat dev, `env_file` pada Docker):

| Variabel | Bawaan | Keterangan |
| --- | --- | --- |
| `APP_ENV` | `development` | `production` mengaktifkan cookie `Secure` |
| `PUBLIC_BASE_URL` | `http://localhost:8000` | Alamat publik untuk tautan QR |
| `DATA_DIR` | `./data` | Database + media + berkas QR sementara |
| `SECRET_KEY` | acak | **Wajib** di produksi; penanda tangan cookie sesi |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@lensastrip.local` / `lensastrip-admin` | Hanya dipakai saat tabel admin kosong |
| `MAX_ADMIN_ASSET_BYTES` | `2097152` | Batas unggahan aset admin (2 MB) |
| `MAX_QR_FILE_BYTES` | `8388608` | Batas satu berkas QR (8 MB) |
| `MAX_QR_STORAGE_BYTES` | `1073741824` | Batas total penyimpanan QR (1 GB) |
| `QR_RATE_LIMIT_PER_HOUR` | `12` | Batas pembuatan QR per IP per jam |
| `FACE_EFFECTS_ENABLED` | `1` | Saklar awal efek wajah (bisa diubah di admin) |
| `QR_CLEANUP_INTERVAL_SECONDS` | `300` | Interval pembersihan QR di latar belakang |

Masa aktif QR **dikunci 24 jam di kode** (`qr_service.TTL_HOURS`) dan tidak bisa diubah dari dashboard.

---

## 5. Privasi & keamanan

- Foto pengguna **tidak pernah** dikirim ke server kecuali pengguna sendiri menekan **Buat QR Download**; saat itu hanya hasil akhir yang diunggah.
- Berkas QR disimpan dengan nama acak, expiry 24 jam, dan dihapus oleh cleanup loop (juga saat aplikasi start). Admin tidak punya endpoint untuk melihat daftar/isi berkas QR pengguna.
- Token unduh & token cabut disimpan sebagai hash SHA-256; tanpa token, berkas tidak bisa diakses.
- Password admin: Argon2id. Sesi: token acak HttpOnly, `SameSite=Strict`, `Secure` di produksi, CSRF per sesi pada semua perubahan.
- Rate limit: login (12/10 menit per IP), pembuatan QR (12/jam per IP), plus penguncian akun setelah percobaan gagal berulang.
- CSP ketat (`script-src 'self'`, tanpa inline script), `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, dan `Permissions-Policy` yang hanya mengizinkan kamera/mikrofon untuk origin sendiri.
- Unggahan aset divalidasi ulang di server (Pillow/SVG sanitizer), EXIF dibuang, dan SVG dibersihkan dari script/event handler.
- Dashboard admin diberi `X-Robots-Tag: noindex, nofollow` dan diblokir di `robots.txt`.

---

## 6. Deploy

### Demo Vercel (sementara)

**https://lensastrip.vercel.app** — satu fungsi Python, `DATA_DIR=/tmp/lensastrip`. Cocok untuk demo publik, bukan produksi: Vercel tidak punya disk persisten, jadi perubahan admin dan QR 24 jam hilang saat instance dingin. Rincian, batasan, dan cara deploy ada di [`docs/deploy-vercel.md`](docs/deploy-vercel.md). Untuk data yang awet, pakai Docker/VPS di bawah.

### Docker Compose (disarankan)

```bash
cp .env.example .env
# edit SECRET_KEY, ADMIN_EMAIL, ADMIN_PASSWORD, PUBLIC_BASE_URL=https://domainmu
docker compose -f deploy/docker-compose.yml up -d --build
curl -fsS http://127.0.0.1:8000/api/health
```

Image multi-stage: Node hanya dipakai untuk membangun frontend, runtime akhir `python:3.12-slim` berjalan sebagai user non-root dengan volume `/data` dan healthcheck. Port hanya diikat ke `127.0.0.1`; taruh Nginx/Caddy di depannya untuk TLS.

### systemd + Nginx (tanpa Docker)

1. Salin repo ke `/opt/lensastrip`, build frontend (`npm ci && npm run build`), install Python ke `.venv`.
2. `sudo cp deploy/lensastrip.service /etc/systemd/system/ && sudo systemctl enable --now lensastrip`
3. `sudo cp deploy/nginx.conf /etc/nginx/sites-available/lensastrip`, sesuaikan domain & sertifikat, lalu `sudo nginx -t && sudo systemctl reload nginx`.

Kamera butuh HTTPS — pastikan TLS aktif sebelum memakai Booth Mode di produksi.

### Backup & restore

```bash
# backup (aman saat aplikasi berjalan; memakai SQLite backup API)
DATA_DIR=/var/lib/lensastrip bash deploy/backup.sh /var/backups/lensastrip

# restore (berhentikan layanan lebih dulu)
sudo systemctl stop lensastrip
DATA_DIR=/var/lib/lensastrip bash deploy/restore.sh /var/backups/lensastrip/lensastrip-20261227-1530.tar.gz
sudo systemctl start lensastrip
```

Backup berisi `lensastrip.db` + `media/` (frame, stiker, font, efek, branding) + `MANIFEST.txt`. Folder `qr/` sengaja tidak disertakan karena hanya berisi berkas sementara 24 jam. Jadwalkan lewat cron/systemd timer, dan simpan salinan di mesin berbeda.

### Lupa password admin

```bash
DATA_DIR=/data python tools/reset_admin_password.py --email admin@lensastrip.local
```

Perintah ini juga mencabut semua sesi admin lama.

---

## 7. Batasan yang dinyatakan jujur

- **Deteksi wajah** memakai `FaceDetector` bawaan browser. Chromium/Edge mendukung; Firefox/Safari belum. Bila tidak tersedia, posisi efek diatur manual (drag, pinch, slider) dan UI mengatakannya — tidak ada tombol yang pura-pura bekerja.
- **MediaPipe/TFLite tidak dibundel**. Efek wajah memakai overlay 2D + deteksi bawaan browser supaya bundle tetap ± 64 KB gzip. Titik jangkar diatur admin dan bisa dikoreksi manual.
- **Live Photo** direkam dengan `MediaRecorder` dan disimpan sesuai format yang didukung browser (MP4 di Safari, WebM di Chromium). Aplikasi tidak menyamar sebagai format Apple “Live Photo” asli; labelnya mengikuti ekstensi sebenarnya.
- GIF dibuat di Web Worker; untuk layout besar encoder bisa memakan beberapa detik. Progres ditampilkan, dan GIF masuk ke ZIP hanya bila berhasil (opsional, tidak membuat ZIP gagal).
- Gaya, warna, markup, dan nama brand **tidak** menyalin produk photobooth mana pun; seluruh CSS, ikon, dan aset bawaan dibuat dari nol.

---

## 8. Migrasi ke PostgreSQL

Skema SQLite sudah memakai tipe portabel dan seluruh query lewat `db.py` dengan placeholder `?`:

1. Tambahkan adapter pada `db.py` yang mengubah `?` menjadi `%s` (psycopg) dan menyediakan `query_all/query_one/scalar/execute`.
2. Konversi `migrations/0001_init.sql` ke PostgreSQL (`INTEGER PRIMARY KEY` → `BIGSERIAL`, `AUTOINCREMENT` dihapus).
3. Set `DATABASE_URL` dan ganti koneksi `sqlite3` dengan pool psycopg.
4. Ganti `storage.py` dengan implementasi S3/objek storage (antarmuka `save_bytes/path/delete/exists` sudah dipisah).

Tidak ada logika bisnis yang bergantung pada SQLite (`json_dumps`, ISO-8601, dan hash token semuanya portabel).

---

## 9. Lisensi & kredit

Kode aplikasi ditulis untuk proyek ini. Aset bawaan (frame, stiker, font, efek) dibuat secara lokal oleh `tools/make_seed_assets.py` (Pillow + fonttools), sehingga tidak ada lisensi pihak ketiga yang perlu diatribusikan selain dependensi runtime: FastAPI, Uvicorn, Pillow, argon2-cffi, python-multipart, segno, esbuild, TypeScript.
