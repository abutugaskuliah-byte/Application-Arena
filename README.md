# 🌿 Rimbun — Chat & Panggilan yang Tenang

Aplikasi web chat, panggilan suara, dan video-call modern. **PWA** yang bisa
di-install, ringan, tanpa iklan, tanpa neon — mengikuti palet **Calm Kit**
(Sage `#6B7F6E`, Moss `#A7B8A7`, Mist `#D9E1D9`, Ivory `#F4EFE8`, Sand `#C9BDAF`).

| Lapisan | Teknologi |
|---|---|
| Backend | **Rust** — Axum · Tokio · SQLx · PostgreSQL (SQLite dev) · Redis |
| Realtime | WebSocket (pesan, mengetik, tanda baca, reaksi, presence, signaling panggilan) |
| Auth | **Firebase Auth** (Google, email/sandi, HP/OTP) diverifikasi server-side → sesi JWT aplikasi |
| Media | **Cloudinary** (upload tanda-tangan, secret tidak pernah ke browser) · R2/S3 (tautan presigned) |
| Panggilan 1:1 | **WebRTC P2P** + STUN/TURN (coturn) |
| Panggilan grup | **LiveKit SFU** (token di-mint oleh backend) |
| Notifikasi | **Web Push (VAPID)** + FCM (opsional) |
| Front-end | **Leptos (Rust → WASM)** CSR, tanpa React |

> **Kejujuran enkripsi:** komunikasi terenkripsi **in-transit (TLS)** dan data
> sensitif terenkripsi **at-rest** di server. Rimbun **tidak** mengklaim
> enkripsi end-to-end (E2EE).

---

## Struktur folder

```
.
├── Cargo.toml              # workspace Rust
├── migrations/             # skema SQLx (PostgreSQL)
│   ├── 0001_init.sql
│   └── 0002_settings.sql
├── migrations-d1/          # varian skema untuk Cloudflare D1 (SQLite)
├── crates/
│   ├── domain/             # aturan bisnis, DTO, event WS (+ unit test)
│   ├── db/                 # SQLx pool, query, migrasi
│   ├── realtime/           # Hub koneksi WebSocket (+ test)
│   ├── calls/              # registry panggilan, STUN/TURN, token LiveKit (+ test)
│   ├── api/                # Axum: handler, auth, rate-limit, middleware
│   └── app/                # front-end Leptos (WASM)
│       ├── index.html
│       ├── Trunk.toml
│       ├── public/         # app.css, sw.js, manifest, auth-bridge, push-bridge, ikon
│       └── src/            # api.rs, ws.rs, rtc.rs, i18n.rs, state.rs, pages/
├── worker/                 # Cloudflare Worker (proxy /api → server Rust, termasuk WS)
├── wrangler.toml           # konfigurasi Cloudflare Pages (build front-end)
├── Dockerfile              # build & jalankan backend
├── docker-compose.yml      # postgres + redis + api (satu perintah)
├── .env.example            # SEMUA variabel env (tanpa rahasia)
├── docs/
│   ├── GUIDE-FIREBASE.md
│   ├── GUIDE-CLOUDINARY.md
│   └── GUIDE-TURN.md
└── store-listing.md        # metadata listing toko aplikasi
```

---

## Fitur (semua berfungsi, tanpa tombol mati)

- **Obrolan pribadi, grup, komunitas** (grup + kanal pengumuman).
- **Pesan**: teks, foto, video, dokumen, suara (rekam langsung), lokasi,
  jajak pendapat, kartu kontak — edit, hapus (saya/semua), balas, reaksi,
  sematkan, bintang, teruskan.
- **Cursor pagination** (`before` + `next_cursor`), **pengiriman idempoten**
  (`client_message_id` — kirim ulang tidak dobel).
- **Tanda**: delivered ✓, read ✓✓ (pribadi), jumlah pembaca (grup).
- **Mengetik**, **presence daring/terakhir dilihat**, daftar cerita.
- **Kontak**: tambah, favorit, blokir, laporkan, permintaan kontak.
- **Panggilan**: 1:1 WebRTC (STUN/TURN), grup via LiveKit — riwayat, terima/
  tolak, bisukan mic, kamera on/off, akhiri.
- **Notifikasi push** (Web Push VAPID; FCM opsional).
- **Admin**: statistik langsung, manajemen pengguna (status/peran/hapus),
  moderasi laporan, kata & username terlarang, pengaturan aplikasi, mode
  pemeliharaan, log audit, pembersihan data retensi.
- **Profil & Pengaturan lengkap**: kelola profil, ganti username (cooldown),
  atur kata sandi, keamanan, notifikasi, privasi (siapa boleh mengirim/
  menelepon/menambah grup), tema terang/gelap/sistem, bahasa **id** (utama)
  & **en**, penyimpanan & data, perangkat tertaut, ekspor data, hapus akun.
- **PWA**: installable (manifest + service worker + ikon), offline shell.

---

## 1. Prasyarat

- Rust **1.85+** (`rustup target add wasm32-unknown-unknown`)
- [Trunk](https://trunkrs.dev/) — `cargo install trunk --locked`
- Docker & Docker Compose (untuk backend) — atau PostgreSQL + Redis manual
- Node.js opsional (untuk `wrangler` & `web-push`)

---

## 2. Jalankan lokal (termudah)

```bash
# 2.1 Salin environment
cp .env.example .env
# isi minimal: JWT_SIGNING_SECRET (openssl rand -hex 32), FIREBASE_*, ADMIN_USERNAMES

# 2.2 Backend + Postgres + Redis (satu perintah)
docker compose up --build
# API berjalan di http://localhost:8080 — cek: curl localhost:8080/api/health

# 2.3 Front-end (dev, auto-reload)
cd crates/app && trunk serve --open
# atau build produksi:
trunk build --release
```

> **Dev tanpa Firebase:** set `AUTH_DEV_MODE=true` → tombol *Masuk mode
> pengembang* muncul di halaman login. **WAJIB `false` di produksi.**

### Login pertama (admin)

1. Masuk dengan akun Firebase Anda (atau dev-login).
2. Buat profil (nama, username unik).
3. Karena username ada di `ADMIN_USERNAMES`, role otomatis menjadi `admin`
   saat login pertama → tab **Admin** muncul di navigasi.

---

## 3. Setup Firebase (wajib untuk produksi)

Langkah lengkap + screenshot lokasi menu: **[docs/GUIDE-FIREBASE.md](docs/GUIDE-FIREBASE.md)**.

Ringkas:

1. Buat project di [console.firebase.google.com](https://console.firebase.google.com).
2. **Authentication → Sign-in method**: aktifkan **Email/Password**,
   **Google**, dan (opsional) **Phone**.
3. **Project settings → General → Your apps → Web app** → salin
   `apiKey`, `authDomain`, `appId`, `messagingSenderId`, `projectId`
   ke `.env` (`FIREBASE_*`).
4. **Cloud Messaging**: generate **Web Push certificate (VAPID)** →
   `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`.
5. (Opsional) **Server key legacy** → `FCM_SERVER_KEY`.
6. Backend memverifikasi `id_token` Firebase via JWKS (issuer/audience/expiry/UID)
   — secret Firebase **tidak** pernah ada di front-end.

---

## 4. Setup Cloudinary (media)

Langkah lengkap: **[docs/GUIDE-CLOUDINARY.md](docs/GUIDE-CLOUDINARY.md)**.

1. Buat akun Cloudinary → salin *Cloud name*, *API Key*, *API Secret*
   ke `.env` (`CLOUDINARY_*`) — **hanya di server**.
2. Set **Upload preset** → *Unsigned* = **OFF** (kita pakai tanda-tangan dari
   backend). Bila perlu, atur folder & batas ukuran.
3. Front-end meminta tanda tangan ke `POST /api/media/sign`, mengunggah
   langsung ke Cloudinary, lalu menyimpan `public_id` ke pesan.
4. Tautan tampilan dibuat server (signed/derivated) — URL rahasia tidak
   dibagikan permanen.

---

## 5. Setup PostgreSQL & Redis

**Docker (otomatis):** `docker compose up` sudah menjalankan keduanya.

**Manual:**

```bash
createdb rimbun
# .env: DATABASE_URL=postgres://user:pass@localhost:5432/rimbun
# Redis: REDIS_URL=redis://localhost:6379  (opsional — tanpa Redis,
#        presence/rate-limit memakai memori proses, cukup untuk 1 instance)
```

Migrasi berjalan otomatis saat server start (`sqlx::migrate!`).

**Cloudflare D1 (opsional):** skema SQLiterdapat di `migrations-d1/`:

```bash
wrangler d1 execute rimbun --file=migrations-d1/0001_init.sql
wrangler d1 execute rimbun --file=migrations-d1/0002_settings.sql
```

---

## 6. Deploy front-end ke Cloudflare Pages

```bash
cd crates/app && trunk build --release   # hasil di crates/app/dist
cd ../..
wrangler pages deploy crates/app/dist --project-name rimbun
```

`wrangler.toml` di root sudah menunjuk `pages_build_output_dir =
"crates/app/dist"`. Set environment variabel Pages bila perlu
(hanya `APP_PUBLIC_URL` dsb. — **tanpa secret**).

**Proxy API di Cloudflare:** deploy Worker pendamping agar `/api` (termasuk
upgrade WebSocket) diteruskan ke server Rust Anda:

```bash
cd worker && wrangler deploy
```

Worker membaca `API_ORIGIN` (diatur di `worker/wrangler.toml` atau Wrangler
secrets) dan meneruskan header `cf-connecting-ip` untuk rate-limit.

---

## 7. Deploy backend (Docker) ke VPS

```bash
# Di VPS:
git clone <repo> && cd <repo>
cp .env.example .env        # isi semua wajib — JANGAN commit .env
docker compose up -d --build
# API: :8080 — healthcheck: curl localhost:8080/api/health
```

`Dockerfile` membangun stage `builder` (rust:1.85-slim) lalu runtime ringan.
`docker-compose.yml` memuat **postgres**, **redis**, dan **api**.

Di balik HTTPS (wajib untuk Web Push & kamera mikrofon): pasang **Caddy** atau
nginx reverse-proxy ke `:8080`, atau gunakan Cloudflare sebagai proxy.

---

## 8. Panggilan: STUN/TURN & LiveKit

Panduan lengkap coturn (termasuk TLS 443): **[docs/GUIDE-TURN.md](docs/GUIDE-TURN.md)**.

- **1:1** → WebRTC P2P. Isi `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`
  (coturn Anda). STUN publik sudah ada sebagai default.
- **Grup (≥3 orang)** → LiveKit. Isi `LIVEKIT_URL`, `LIVEKIT_API_KEY`,
  `LIVEKIT_API_SECRET` (LiveKit Cloud gratis untuk uji coba, atau self-host).
- Tanpa LiveKit, panggilan grup memberi pesan jelas (bukan tombol mati).

### Uji panggilan di dua jaringan berbeda

1. Buka Rimbun di **laptop (Wi-Fi kantor)** dan **HP (data seluler)**.
2. Login dua akun berbeda → mulai **panggilan suara/video**.
3. Verifikasi: dering → terima → gambar/suara mengalir → berakhir.
4. Uji lagi dengan **satu perangkat memakai VPN** (simulasi NAT ketat) —
   inilah gunanya TURN: bila P2P gagal, trafik harus tetap lewat TURN.
5. Grup: buat grup ≥3 akun → tombol **Gabung panggilan** → semua melihat
   & terdengar (SFU LiveKit).

---

## 9. Peringatan biaya (tier gratis)

| Layanan | Gratis sampai | Yang bisa mendadak berbayar |
|---|---|---|
| Cloudflare Pages | Unlimited request | — |
| Cloudflare Worker | 100rb req/hari | Proxy API meledak bila dipakai banyak |
| Firebase Auth | 50rb verifikasi/bulan | Phone OTP (Telefonika) — **berbayar per SMS** |
| Cloudinary | ~25 GB penyimpanan + bandwidth/bulan | Foto/video besar menumpuk |
| LiveKit Cloud | Kuota bulanan kecil | Panggilan grup panjang & banyak |
| VPS + Postgres | tergantung provider | Backup & pertumbuhan data |
| Web Push (VAPID) | Gratis selamanya | — |
| coturn/VPS TURN | 1 VPS | Trafik relay TURN bila P2P sering gagal |

**Tips:** aktifkan retensi pembersihan admin (pesan > 90 hari), batasi
`max_video_mb`, dan pantau tab **Admin → Statistik**.

---

## 10. Variabel environment

Semua variabel ada di **[.env.example](.env.example)** — salin menjadi `.env`.
Tidak ada rahasia nyata di repo. Yang **wajib** di produksi:

```
DATABASE_URL, JWT_SIGNING_SECRET, FIREBASE_* (5 var),
ADMIN_USERNAMES, AUTH_DEV_MODE=false,
CLOUDINARY_* (bila fitur media aktif),
TURN_* (bila panggilan 1:1 di belakang NAT),
LIVEKIT_* (bila panggilan grup),
VAPID_* (bila notifikasi push)
```

---

## 11. Perintah berguna

```bash
cargo test                       # unit test backend (domain, db, hub, calls)
trunk build --release            # build front-end
docker compose up --build        # backend lengkap
wrangler pages deploy crates/app/dist
cd worker && wrangler deploy
cargo run -p rimbun-api          # jalankan API tanpa Docker (butuh .env)
```

---

## 12. Keamanan & privasi

- Verifikasi token Firebase **server-side** (JWKS, issuer, audience, expiry, UID).
- Sesi aplikasi: JWT sendiri (`JWT_SIGNING_SECRET`), expiry wajar.
- Rate-limit per-IP & per-aksi (Redis bila tersedia).
- Secret (Cloudinary, S3, LiveKit, FCM) **hanya di server**.
- Pesan/error tidak pernah membocorkan secret atau data user lain.
- Email/HP orang lain ditampilkan **tersamar** (`ab***@gmail.com`).
- Username: 3–24 karakter `a-z0-9._`, tanpa titik ganda/pinggir, dicek
  saat tersedia, ganti maksimal 1×/30 hari, kata terlarang bisa diblokir admin.
- **Tidak ada klaim E2EE** — hanya TLS + enkripsi at-rest.

---

## Lisensi

Sesuai repositori ini. Logo & nama "Rimbun" siap dipakai untuk listing toko
(lihat [store-listing.md](store-listing.md)).
