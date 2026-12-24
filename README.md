# 🗳️ VoteKu — Aplikasi Voting Modern (Siap Deploy ke Vercel)

> **Satu hal pertama yang harus kamu lakukan sesudah deploy:** buka alamat situs Vercel-mu (mis. `https://voteku.vercel.app`) — aplikasi langsung hidup dengan data contoh. Untuk menyimpan data permanen, sambungkan Neon Postgres lewat langkah di bawah, lalu jalankan `npm run db:migrate`.

VoteKu adalah aplikasi voting lengkap yang bisa langsung dipakai publik dari browser HP/komputer — tanpa download:

- **Buat voting**: pilih satu / pilih banyak (dengan batas) / peringkat — sampai 20 pilihan, emoji, gambar, deskripsi per pilihan, urutkan naik-turun.
- **Aturan fleksibel**: publik, kode gabung 6 karakter, khusus login, daftar email, atau wajib voucher. Hasil tampil langsung / sesudah memilih / sesudah selesai / hanya pembuat.
- **Halaman voting**: hitung mundur, kartu pilihan besar yang mudah diketuk, ganti/batalkan suara bila diizinkan, hasil bar animasi yang ter-update otomatis tiap 5 detik, peringkat & medali 🥇🥈🥉, komentar, laporkan, bagikan ke WhatsApp/Telegram, QR code (+ unduh PNG).
- **Voting Saya**: draft/aktif/selesai/arsip, statistik & grafik suara 7 hari, edit, salin jadi voting baru, ekspor CSV/ringkasan teks, tempat sampah 30 hari.
- **Sistem voucher lengkap**: akses 1×, premium, unggulan, hadiah, diskon, kredit — buat massal oleh admin, kode asli tampil sekali (sisanya ter-hash), anti dobel & anti brute-force.
- **Leaderboard**: voting terpopuler, pembuat teraktif, pemilih teraktif (poin), komunitas — filter hari/minggu/bulan/semua & kategori.
- **Akun**: Google & magic link (Auth.js, bila env diisi), profil, username unik, privasi leaderboard, notifikasi, hapus akun.
- **PWA**: bisa dipasang di HP (manifest + service worker), mode gelap, aksesibel (label, fokus keyboard, aria).

## Teknologi
Next.js 14 (App Router) · TypeScript · Tailwind CSS · Prisma (skema Postgres siap produksi) · Auth.js (Google + magic link, bila dikonfigurasi) · library `qrcode` · ikon Lucide.

> **Mode demo vs produksi:** agar aplikasi langsung bisa dicoba di mana pun (termasuk preview), data demo berjalan in-memory dengan data contoh (`src/lib/store.ts`). Untuk produksi persisten, sambungkan Neon Postgres — skema Prisma lengkap ada di `prisma/schema.prisma` dan tinggal `npm run db:migrate`. Semua kode gabung/kode admin/voucher disimpan **ter-hash** di kedua mode. Upload gambar memakai URL (Vercel Blob/Cloudinary di produksi bila `BLOB_READ_WRITE_TOKEN` diisi); tanpa itu pilihan tetap memakai emoji + warna + inisial.

## Demo kilat (tanpa instalasi apa pun)
| Kebutuhan | Nilai demo |
|---|---|
| Voting privat (kode gabung) | buka `/poll/destinasi-outing-kelas-2026`, kode gabung `KELAS6` |
| Voucher akses outing | `VOTE-AKSE-7Q2M` |
| Voucher premium 30 hari | `VOTE-PREM-8K2M` (perlu login) |
| Voucher unggulan 7 hari | `VOTE-FEAT-3H8P` (perlu login + slug voting milikmu) |
| Voucher hadiah | `VOTE-HADIAH25` |
| Admin aplikasi | masuk dengan email `admin@voteku.id` → menu Admin |
| Kode admin contoh | voting contoh memakai `ADM-DEMO-0001` saat dikelola dari halaman voting |

## Deploy ke Vercel — langkah klik demi klik (±10 menit)
1. **Buat repo GitHub** berisi kode ini (fork / push repo ini ke GitHub-mu).
2. **Import ke Vercel**: vercel.com → *Add New → Project* → pilih repo ini → *Import*. Framework terdeteksi otomatis (Next.js), tidak perlu mengubah pengaturan apa pun.
3. **Tambah database-from-Marketplace**: di halaman proyek Vercel → tab *Storage* → *Marketplace* → **Neon Postgres** → *Create*. Vercel akan mengisi `DATABASE_URL` otomatis. (Tanpa langkah ini aplikasi tetap jalan dalam mode demo in-memory.)
4. **Isi environment variables** (Project → *Settings → Environment Variables*), salin dari `.env.example`:
   - `DATABASE_URL` — terisi otomatis oleh Neon.
   - `AUTH_SECRET` — string acak panjang (hasilkan: `openssl rand -base64 32`).
   - `AUTH_GOOGLE_ID` & `AUTH_GOOGLE_SECRET` — *opsional*. Buat di Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client (Authorized redirect URI: `https://<domain-kamu>/api/auth/callback/google`). Kosongkan = login Google nonaktif jujur, email demo tetap jalan.
   - `BLOB_READ_WRITE_TOKEN` — *opsional*, untuk Vercel Blob (upload gambar).
   - `NEXT_PUBLIC_APP_URL` — domain finalmu, mis. `https://voteku.vercel.app`.
5. **Deploy**: klik *Deploy*. Tunggu build selesai (±1–2 menit).
6. **Migrasi database** (bila Neon terhubung): jalankan dari terminal lokal setelah `git clone` + `npm install`:
   ```bash
   npm run db:migrate   # membuat tabel dari prisma/schema.prisma
   npm run db:seed      # catatan data contoh
   ```
7. **Buka domain `*.vercel.app`-mu** — selesai! Bagikan tautan voting pertamamu.

Domain sendiri bersifat opsional: Project → *Settings → Domains* → tambahkan domainmu dan ikuti instruksi DNS dari Vercel.

### Batas gratis yang perlu diketahui sejak awal
- **Vercel Hobby (gratis)**: cukup untuk demo & komunitas kecil; ada batas bandwidth/fungsi serverless dan penggunaan non-komersial — cek halaman pricing Vercel untuk angka terkini sebelum dipakai komersial.
- **Neon (gratis)**: penyimpanan kecil (±0,5 GB) dan database *auto-suspend* saat idle (bangun lagi ±detik saat ada akses) — cukup untuk ribuan voting.
- **Vercel Blob (gratis)**: kuota penyimpanan/operasi terbatas; tanpa Blob aplikasi tetap berfungsi penuh dengan emoji sampul.
- **Google OAuth**: gratis dari Google Cloud Console, tidak ada biaya per login.
- Tidak ada layanan berbayar yang diaktifkan otomatis oleh repo ini.

## Menjalankan lokal
```bash
npm install
cp .env.example .env.local   # isi seperlunya (boleh kosong untuk mode demo)
npm run dev                  # http://localhost:3000
```
Perintah lain: `npm run build` · `npm run db:migrate` · `npm run db:seed`.

## Struktur folder
```
src/
  app/            halaman: beranda, buat, poll/[slug], saya, leaderboard,
                  voucher, masuk, profil, admin + semua API route
  components/     Header, PollCard, QrImage
  lib/            store (data demo + logika), auth (sesi), api-helpers, utils
prisma/           schema.prisma (produksi Neon) + seed-note
public/           manifest.webmanifest, sw.js, icon.svg (PWA)
```

## API utama
`POST/GET /api/polls` · `GET/PATCH/DELETE /api/polls/:slug` · `POST/DELETE /api/polls/:slug/vote` · `POST /api/polls/:slug/close` · `GET /api/polls/:slug/results|leaderboard|export` · `GET/POST/DELETE /api/polls/:slug/comments` · `POST /api/reports` · `POST /api/vouchers/redeem` · `GET /api/vouchers/mine` · `POST/GET /api/admin/vouchers` · `PATCH /api/admin/vouchers/:id` · `GET /api/admin/vouchers/export` · `GET /api/leaderboard?type=&period=&category=` · `POST /api/auth/demo` · `GET/PATCH/DELETE /api/auth/me`

## Keamanan & kejujuran anti-curang
- Satu akun = satu suara pada voting khusus login; suara dobel ditolak server.
- Voting publik tanpa login memakai cookie httpOnly + guest-hash + rate limit — **ini mengurangi, bukan menghilangkan, suara dobel**. Kami tidak mengklaim anti-curang sempurna. Untuk pemilihan penting, pakai aturan *khusus login*, *kode gabung*, *daftar email*, atau *voucher akses*.
- Semua input divalidasi & dibersihkan di server (anti-XSS dasar, anti-injeksi via Prisma terparameterisasi di produksi), rate limit untuk buat/vote/komentar/kode gabung/voucher, kode rahasia ter-hash, email pemilih tidak pernah tampil publik, dan percobaan voucher salah berulang dikunci sementara.
- Rahasia asli **tidak pernah** ditulis di source — semuanya lewat environment variable (`.env.example` hanya berisi placeholder).

## Checklist pengujian (sudah diverifikasi di mode demo)
✅ Pilih satu/banyak/peringkat · ✅ publik/kode gabung/login/email_list · ✅ satu orang satu suara · ✅ ganti pilihan ditolak bila tidak diizinkan · ✅ voting selesai menolak suara · ✅ aturan tampil hasil (langsung/sesudah memilih/sesudah selesai/hanya pembuat) · ✅ QR & tautan bagikan membuka voting yang benar · ✅ ekspor CSV benar · ✅ voucher 1× hangus, kedaluwarsa/nonaktif ditolak, premium & unggulan bekerja, redeem bersamaan tidak bisa dobel, admin buat massal/nonaktifkan/ekspor · ✅ leaderboard seri & filter periode benar, pengguna sembunyi tidak tampil publik, peringkat sendiri tetap terlihat · ✅ tampilan HP/desktop & mode gelap.

## Yang harus diisi pemilik sendiri
1. `AUTH_SECRET` (wajib untuk produksi) dan `DATABASE_URL` dari Neon.
2. Kredensial Google OAuth bila login Google ingin diaktifkan.
3. `BLOB_READ_WRITE_TOKEN` bila upload gambar ingin memakai Vercel Blob.
4. Nama aplikasi/logo/domain bila ingin rebrand (cari "VoteKu" di `src/`).
