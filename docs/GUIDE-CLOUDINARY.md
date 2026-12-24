# Panduan Cloudinary untuk Rimbun

Cloudinary menyimpan foto/video/dokumen/suara. **API Secret tidak pernah
menginap di browser** — front-end hanya menerima *signature* dari backend.

## 1. Buat akun & ambil kredensial

1. Daftar di <https://cloudinary.com> (starter plan gratis).
2. **Dashboard** → salin:
   - *Cloud name* → `CLOUDINARY_CLOUD_NAME`
   - *API Key* → `CLOUDINARY_API_KEY`
   - *API Secret* → `CLOUDINARY_API_SECRET` (**rahasia — hanya `.env` server**)

## 2. Mode upload

Rimbun memakai **signed upload**:

1. Front-end memanggil `POST /api/media/sign` dengan jenis berkas
   (`image | video | voice | document`) & ukuran.
2. Server menghitung signature SHA-1 (parameter terurut + API Secret) lalu
   mengembalikan `timestamp`, `signature`, `api_key`, `public_id`, `url`.
3. Browser mengunggah **langsung** ke Cloudinary dengan FormData berisi
   berkas + parameter tadi.
4. Server menyimpan `public_id` pada pesan; tampilan memakai tautan turunan
   yang dibuat server (`POST /api/media/link` / derivatif bertanda tangan).

### Pengaturan yang disarankan

- **Settings → Upload → Upload presets**: tidak perlu preset *unsigned*
  (kita tidak memakainya). Bila ada preset lama *unsigned*, matikan agar
  orang tidak bisa mengunggah tanpa tanda tangan.
- **Settings → Security → Restricted media types**: aktifkan pemeriksaan
  konten bila tersedia di plan Anda.
- Batas ukuran ditegakkan ** dua kali**: oleh `max_*_MB` (Admin →
  Pengaturan) saat minta signature, dan (opsional) di Cloudinary sendiri.

## 3. Penyimpanan privat (opsional) — R2 / S3

Untuk dokumen sensitif dengan tautan kedaluwarsa, isi:

```env
S3_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_REGION=auto
S3_BUCKET=rimbun-media
```

Backend memberi **presigned URL** berumur pendek (`POST /api/media/link`) —
tidak ada URL publik permanen yang dibagikan.

## 4. Membersihkan media yang dihapus

Saat pesan dihapus untuk semua, front-end dapat meminta
`POST /api/media/sign-delete` → server menandatangani penghapusan.
Media lama juga bisa dibersihkan berkala lewat **Admin → Pembersihan**
atau cron Cloudinary (bulk deletion) sesuai kebijakan retensi Anda.

## 5. Checklist

- [ ] `CLOUDINARY_*` terisi di environment server (bukan di Pages!)
- [ ] Upload tanpa tanda tangan dimatikan
- [ ] `max_photo_mb` / `max_video_mb` / `max_doc_mb` sesuai kebutuhan
      (Admin → Pengaturan aplikasi)
- [ ] Tagihan Cloudinary dipantau (kuota bandwidth bulanan)
