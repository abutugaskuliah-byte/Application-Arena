# Panduan Firebase untuk Rimbun

Firebase dipakai **hanya untuk identitas** (Google, email/sandi, HP/OTP).
Backend Rust memverifikasi `id_token` secara server-side — tidak ada secret
Firebase yang boleh masuk ke front-end atau repository.

## 1. Buat proyek

1. Buka <https://console.firebase.google.com> → **Add project** → namai
   (mis. `rimbun`) → lanjutkan (Analytics boleh dimatikan).
2. Di halaman proyek, klik ikon **Web** (`</>`) → daftarkan app web:
   - App nickname: `rimbun-web`
   - centang *Also set up Firebase Hosting* (opsional)
   - **Register app** → salim **apiKey**, **authDomain**,
     **messagingSenderId**, **appId**, **projectId**.

## 2. Aktifkan metode masuk

**Build → Authentication → Get started → Sign-in method:**

| Metode | Wajib? | Catatan |
|---|---|---|
| **Email/Password** | Ya | untuk login email + kata sandi |
| **Google** | Ya | tombol "Lanjutkan dengan Google" |
| **Phone** | Opsional | OTP SMS — **berbayar per SMS** oleh penyedia Firebase |

Setelah menyimpan, kembali ke tab konfigurasi untuk memastikan status
*Enable*.

## 3. Isi `.env`

Dari **Project settings → General → Your apps → SDK setup**:

```env
FIREBASE_PROJECT_ID=rimbun-xxxxx
FIREBASE_API_KEY=AIzaSy...          # Web API Key (bukan rahasia)
FIREBASE_AUTH_DOMAIN=rimbun-xxxxx.firebaseapp.com
FIREBASE_APP_ID=1:1234567890:web:abcdef
FIREBASE_SENDER_ID=1234567890
```

Front-end memuat Firebase SDK **compat** dari CDN resmi Google
(`firebase-app-compat.js` + `firebase-auth-compat.js` di `index.html`) lalu
memanggil bridge kecil `auth-bridge.js` (`window.RimbunAuth`) — logika
aplikasi tetap di Rust/WASM.

## 4. Verifikasi server-side (sudah diimplementasikan)

Alur `POST /api/auth/session`:

1. Terima `id_token` dari browser.
2. Server mengambil **JWKS** Firebase
   (`https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com`
   / `www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`)
   dan memverifikasi **signature**, `iss` = `https://securetoken.google.com/<PROJECT_ID>`,
   `aud` = `<PROJECT_ID>`, `exp` masih berlaku, dan `sub` (UID).
3. Server menautkan UID ke profil aplikasi (satu profil per UID) lalu
   menerbitkan **JWT sesi aplikasi** (`JWT_SIGNING_SECRET`) untuk API/WS.

## 5. VAPID untuk Web Push

**Project settings → Cloud Messaging → Web Push certificates → Generate key pair.**

```env
VAPID_PUBLIC_KEY=BEl...     # salin "Key pair" public
VAPID_PRIVATE_KEY=...       # jaga rahasia — hanya di server
VAPID_SUBJECT=mailto:admin@domainanda.com
```

Generate ulang lokal dengan `npx web-push generate-vapid-keys` juga boleh —
yang penting pasangan publik/privat cocok.

## 6. FCM server key (opsional)

**Project settings → Cloud Messaging → Cloud Messaging API (Legacy) → Server key**
→ `FCM_SERVER_KEY=`. Dipakai sebagai jalur notifikasi cadangan; Web Push
(VAPID) sudah cukup untuk peramban modern.

## 7. Phone OTP — perhatian biaya

- Firebase menagih **per SMS** ke penyedia telepon (Telefonica) — tidak
  masuk kuota gratis.
- Untuk uji coba, gunakan **test numbers** (Authentication → Phone →
  *Add testing number*) yang menerima kode statis tanpa biaya.
- Bila tidak dibutuhkan: biarkan metode Phone nonaktif — tombol HP akan
  menampilkan error jelas dari server, bukan tombol mati.

## 8. Checklist produksi

- [ ] Authentication: Email/Password + Google aktif
- [ ] Semua `FIREBASE_*` terisi di environment server
- [ ] `AUTH_DEV_MODE=false`
- [ ] Domain produksi ditambahkan ke **Authentication → Settings →
      Authorized domains** (untuk OAuth Google)
- [ ] OAuth consent screen Google: tambahkan domain (agar tombol Google
      tidak muncul "unverified" untuk pengguna awal)
- [ ] VAPID key pair terisi (bila notifikasi push dipakai)
