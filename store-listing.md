# Metadata Listing Toko Aplikasi — Rimbun

Salin-tempel siap pakai untuk Google Play Console / Apple App Store Connect /
Web Store. **Tidak ada rahasia/secret di sini.**

---

## Nama & identitas

- **Nama aplikasi:** Rimbun
- **Subjudul / tagline:** Obrolan tenang, panggilan jernih.
- **Nama pendek (icon label):** Rimbun
- **Kategori:** Komunikasi / Communications
- **URL website:** `https://<domain-anda>.pages.dev`
- **Email dukungan:** `support@<domain-anda>.com`
- **Kebijakan privasi:** `https://<domain-anda>.pages.dev/privacy.html`
  *(wajib diisi sebelum publish)*

---

## Deskripsi pendek (80 karakter)

```
Chat pribadi, grup & komunitas dengan panggilan suara/video yang tenang.
```

## Deskripsi panjang

```
Rimbun adalah aplikasi chat dan panggilan yang tenang: tanpa iklan, tanpa
aurora neon, tanpa feed yang memaksa Anda berjam-jam. Hanya obrolan yang
rapi dan panggilan yang jernih.

OBROLAN
• Chat pribadi, grup, dan komunitas (termasuk kanal pengumuman)
• Pesan teks, foto, video, dokumen, rekaman suara, lokasi, dan jajak pendapat
• Balas, edit, hapus, reaksi emoji, sematkan, bintang, teruskan
• Tanda terkirim & terbaca, sedang mengetik, status daring
• Kirim ulang aman (tidak pernah dobel), riwayat termuat perlahan

PANGGILAN
• Panggilan suara & video 1:1 (WebRTC) dengan STUN/TURN agar tetap
  terhubung di jaringan sulit
• Panggilan grup via SFU — ajak banyak teman sekaligus
• Terima/tolak, bisukan mikrofon, nyalakan/matikan kamera, akhiri

PRIVASI DI TANGAN ANDA
• Enkripsi dalam transit (TLS) dan saat disimpan di server
• Atur siapa boleh mengirim pesan, menelepon, dan menambahkan Anda ke grup
• Tampilkan/sembunyikan status daring & terakhir dilihat
• Blokir dan laporkan pengguna dengan mudah
• Ekspor data Anda kapan saja; hapus akun dengan masa tenggang

TENANG & RINGAN
• Palet Calm Kit yang lembut — terang, gelap, atau ikuti sistem
• Bahasa Indonesia (utama) dan Inggris
• PWA: pasang langsung dari peramban, ringan di penyimpanan

Rimbun tidak mengklaim enkripsi end-to-end. Komunikasi terlindungi TLS di
perjalanan dan enkripsi saat tersimpan di server.
```

---

## Ikon / grafis

Aset di `crates/app/public/icons/`:

| Berkas | Ukuran |
|---|---|
| `icon-192.png` | 192×192 |
| `icon-512.png` | 512×512 |
| `maskable-512.png` | 512×512 (aman untuk mask Android) |
| `apple-touch-icon.png` | 180×180 |
| `favicon-32.png` / `favicon-16.png` | 32 & 16 |

**Caption screenshot (usulan, 4–8 layar):**
1. Daftar obrolan — "Semua obrolan dalam satu tempat yang tenang"
2. Percakapan — "Balas, reaksi, jajak pendapat, dan lampiran"
3. Panggilan masuk — "Panggilan suara & video 1:1 dan grup"
4. Pengaturan → Privasi — "Anda yang menentukan siapa boleh menghubungi"
5. Tema gelap — "Terang atau gelap, sesuai kenyamanan"
6. Admin — "Panel moderasi lengkap untuk pengelola"

---

## Klasifikasi konten (Google Play / App Store)

- **Tidak mengandung** kekerasan, seksual, judi, narkoba, atau uang sungguhan.
- **Unggahan pengguna** (foto/video/pesan) dapat memuat konten bermacam —
  tersedia **moderasi admin** & pelaporan.
- **Izin yang diminta:** Kamera, Mikrofon, Lokasi (hanya saat Anda mengirim
  lokasi), Notifikasi, Penyimpanan (unduhan berkas).
- **Akun:** daftar/masuk dengan Google, email, atau nomor HP (Firebase).

---

## Pernyataan kejujuran (wajib konsisten dengan aplikasi)

```
Enkripsi: TLS dalam transit + enkripsi at-rest di server.
Rimbun TIDAK menyediakan enkripsi end-to-end (E2EE).
```

---

## Privasi — poin kebijakan (untuk halaman privacy.html)

- Data akun: username, nama tampilan, bio, avatar, (opsional) email & nomor
  HP **tersamar** di tampilan publik.
- Pesan disimpan di server untuk sinkronisasi lintas perangkat.
- Media disimpan di Cloudinary/R2 dengan akses terkontrol.
- Tidak ada iklan, tidak ada penjualan data pihak ketiga.
- Pengguna dapat mengekspor dan menghapus akun dari dalam aplikasi.
- Kontak pelaporan: `support@<domain-anda>.com`.
