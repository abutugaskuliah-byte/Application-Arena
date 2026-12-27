# Redesign LensaStrip — catatan tampilan

Tampilan baru dibuat ulang dari nol: CSS, komponen, ikon, dan aset dekoratif tidak memakai UI kit atau ikon stok. Yang berubah hanya lapisan visual; alur Booth, Manual, editor, QR 24 jam, dan panel admin tetap memakai logika yang sama.

## Arah rasa

Meja scrapbook / photobooth kertas: latar krem seperti kertas tua, tinta cokelat kakao, potongan foto yang ditempel tape, garis putus-putus, coretan tangan, bintang dan hati secukupnya. Tidak ada gradasi ungu-biru, glassmorphism, neon, bayangan melayang, kartu generik seragam, atau hero kosong raksasa.

Palet:

| Token | Nilai | Dipakai untuk |
| --- | --- | --- |
| `--paper` | `#f3e8d6` | latar halaman |
| `--paper-2` / `--paper-3` | krem lebih terang | lapisan kertas, garis |
| `--card` | `#fbf4e5` | panel, kartu, label |
| `--ink` | `#3b2a21` | teks utama, garis tegas |
| `--ink-soft` | cokelat pudar | teks sekunder |
| `--pink` / `--pink-deep` | `#e7a5ab` / `#b96b74` | aksen utama, tombol |
| `--brick` | `#b85c46` | kicker, penanda |
| `--butter` | `#e7bd63` | tombol sekunder, sorotan |
| `--sage` | `#93a17e` | aksen hemat |
| `--tape` | `#e8d5aa` | selotip kertas |

Tipografi: **Caveat** untuk judul, nama kartu, dan tulisan tangan; **Nunito** untuk body, tombol, dan formulir. Keduanya di-host sendiri: build menyalin woff2 (latin) dari paket `@fontsource` ke `backend/app/static_frontend/assets/fonts/`, tanpa CDN.

Ikon: satu set SVG inline di `frontend/src/lib/icons.ts` — grid 24 px, stroke 1.7, ujung membulat, ukuran 18–20 px, selalu sejajar teks. Tidak ada emoji di UI, termasuk admin dan halaman login. Emoji hanya mungkin muncul kalau pengunjung mengetiknya sendiri di teks foto.

## Per komponen

- **Header**: kertas dengan garis putus-putus, brand mark potongan strip, tombol paper-label. Di layar sempit nav jadi menu gulir, bukan disembunyikan tanpa akses.
- **Tombol utama**: label kertas merah muda dengan bayangan tipis; saat ditekan turun 1 px dan bayangannya menipis. Tombol sekunder memakai butter, aksi tenang memakai garis tinta.
- **Home**: hero dengan contoh strip tiga pose + polaroid miring dan tape; dua pintu (Booth/Manual) sebagai kartu asimetris; rak 9 layout; sampel 9 frame/12 stiker; catatan meja editor; FAQ slip; catatan penutup; footer kertas dengan pintu "i" kecil.
- **Booth**: kamera sebagai meja utama, bingkai kamera bergaya viewfinder, tombol "Ambil Foto" besar, strip slot di samping, pengaturan lipat (grid, cermin, flash, suara) tanpa menghilangkan kontrol.
- **Manual**: langkah Layout → Foto → Editor tetap; dropzone, slot foto, dan tombol lanjut jadi prioritas; kamera satu-per-satu tersedia di bawahnya.
- **Editor**: pratinjau selalu terlihat (sticky) di kiri, meja alat di kanan; 7 tab termasuk Selesai; panel layout/frame/stiker/teks/foto/efek memakai lembar stiker dan kontrol kertas; tombol "Lanjut ke hasil" dan "Ambil lagi" menempel di bawah pratinjau.
- **QR & hasil**: kartu kertas untuk tautan 24 jam, pratinjau strip proporsional, tombol unduh/salin/cetak, status kedaluwarsa jelas.
- **Admin**: bahasa visual sama (krem, kertas, Caveat), dekorasi minimal, tabel dan form tetap rapat dan mudah dipindai. Pintu masuk tetap hanya huruf "i" kecil di footer.

## Responsif

- ≥1081 px: editor dua kolom (pratinjau sticky + panel); 1201–1366 px tab tetap satu baris; 1081–1200 px ikon tab disembunyikan agar tujuh tab tetap satu baris.
- ≤1080 px: grid studio dan booth satu kolom; pratinjau di atas panel.
- ≤860 px: hero satu kolom, footer satu kolom, nav jadi menu.
- ≤600 px: langkah studio jadi pil ringkas (Layout · Foto · Editor), target sentuh membesar, tombol aksi penuh lebar.
- Tinggi ≤560 px landscape: grid 0.86/1.14, pratinjau lebih pendek, tab tetap terjangkau; tidak ada scroll horizontal di 390, 820, 844×390, dan 1366 px.

## Bukti tangkapan layar

Semua diambil dari aplikasi yang berjalan (bukan mockup), memakai foto contoh nyata lewat unggahan file.

| Berkas | Isi |
| --- | --- |
| `01-home-desktop.jpg` | beranda 1366 px, penuh |
| `02-home-phone.jpg` | beranda 390 px, penuh |
| `03-home-tablet.jpg` | beranda 820 px, penuh |
| `04-booth-camera.jpg` | Booth, kamera menyala |
| `05-booth-filled.jpg` | Booth, slot terisi |
| `06-manual-photos.jpg` | Manual, tiga foto terunggah |
| `07-editor-desktop.jpg` | editor 1366 px, tab Layout |
| `08-editor-sticker.jpg` | editor, lembar stiker |
| `09-editor-done.jpg` | editor, tab Selesai |
| `10-qr-inline.jpg` | bagian QR di panel Selesai |
| `11-qr-page.jpg` | halaman `/qr/<token>` nyata |
| `12-manual-phone.jpg` | Manual 390 px |
| `13-editor-phone.jpg` | editor 390 px |
| `14-editor-landscape.jpg` | editor 844×390 |
| `15-admin-login.jpg` | login admin |
| `16-admin-dashboard.jpg` | ringkasan admin |
| `17-admin-frames.jpg` | kelola frame |
| `18-admin-login-phone.jpg` | login admin 390 px |
| `19-admin-layouts.jpg` | kelola layout |
| `20-contact.jpg` | halaman kontak |
| `21-admin-phone.jpg` | ringkasan admin 390 px |

## Yang tidak diubah

API, skema database, seed, aturan QR 24 jam (12/jam/IP, cabut → 410), Argon2id, cookie sesi, CSRF, rate limit, lockout, dan seluruh alur fitur. Perubahan terbatas pada markup presentasi, CSS, ikon SVG, font, dan teks tampilan.

## Verifikasi

- `npx tsc --noEmit` bersih; `node build.mjs` sukses; `npm run size` di bawah budget.
- `pytest` 51 tes lulus; `npm run smoke` (jsdom) lulus untuk booth, publik, admin.
- Pemeriksaan browser: tanpa error konsol, tanpa scroll horizontal di empat viewport, seluruh tab/panel editor dapat dibuka, QR nyata dibuat dan dibuka.
- Belum diuji di perangkat fisik (iOS Safari, Android Chrome) dan pembaca layar nyata; lihat laporan akhir untuk rincian.
