# Deploy demo Vercel

URL: **https://lensastrip.vercel.app**

Project Vercel: `lensastrip` (team `abutugaskuliah-8395s-projects`), framework preset `python`.

## Status: demo, bukan produksi

Vercel Serverless/Fluid tidak memberi disk persisten. Aplikasi ini memakai SQLite + folder media di `DATA_DIR`, jadi di Vercel:

- `DATA_DIR=/tmp/lensastrip`; database di-seed ulang (45 frame, 20 stiker, 27 layout, 4 font, 10 efek, 1 pengumuman) setiap instance dingin dibuat.
- Login admin, perubahan konten, dan QR 24 jam **hanya hidup selama instance yang sama masih hangat**. Setelah idle/cold start, perubahan hilang dan QR lama tidak ditemukan lagi.
- Unggahan QR dibatasi platform ±4,5 MB per request (aplikasi mengizinkan 8 MB), cukup untuk strip PNG/JPG biasa.
- Rate limit dan lockout tetap berjalan, tetapi hitungannya per instance.

Untuk pemakaian nyata (QR 24 jam yang konsisten, admin yang awet, backup) pakai Docker/VPS dengan volume persisten seperti di README, atau port database ke Postgres dan media ke object storage.

## Cara deploy ini dibuat

Vercel di akun ini belum punya GitHub Login Connection, jadi deploy dari Git ditolak. Deployment dibuat lewat API dengan file bootstrap:

- `api/index.py` — entrypoint ASGI, menyiapkan database + seed saat import (lifespan tidak dijamin di serverless).
- `requirements.txt` — dependensi runtime.
- `bootstrap.sh` — mengambil source dari commit publik di GitHub (`codeload`), `npm ci` + build frontend, lalu menyalin `backend/app` ke `api/app` supaya ikut dipaketkan fungsi.
- Build command proyek: `bash bootstrap.sh`.
- Environment: `DATA_DIR=/tmp/lensastrip`, `APP_ENV=production`, `SECRET_KEY` acak, `ADMIN_EMAIL`, `ADMIN_PASSWORD` acak (hanya di Vercel, tidak di repo), `PUBLIC_BASE_URL=https://lensastrip.vercel.app`.

Karena build memakai SHA tetap, push baru **tidak** otomatis ter-deploy. Untuk update: ubah `SHA` di `bootstrap.sh` ke commit baru, lalu buat deployment baru/redeploy.

## Jika GitHub sudah dihubungkan ke Vercel

Import repo `abutugaskuliah-byte/Application-Arena` sebagai project Python. Repo sudah punya `vercel.json` (rewrite semua ke `api/index.py`) dan bootstrap yang sama. Set environment yang sama seperti di atas. Tetap ingat batas disk `/tmp` di atas.

## Verifikasi

- `GET /` 200, beranda lengkap dengan 45 frame/20 stiker/27 layout.
- `GET /booth` 200, halaman pemilihan layout.
- `GET /api/health` → `{"status":"ok"}`.
- `GET /api/public/bootstrap`, `/api/public/frames` mengembalikan data seed.
- `GET /assets/app.css`, `/favicon.svg`, `/manifest.webmanifest` 200.
- `GET /admin/login` 200, halaman login admin tampil.
- Belum diuji dari sini: login admin lewat POST, alur kamera/unggah, dan pembuatan QR di domain Vercel (sandbox hanya bisa GET ke domain luar). Login admin sudah diuji lokal dengan env yang sama; QR diuji lokal end-to-end.
