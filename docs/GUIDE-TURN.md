# Panduan TURN (coturn) untuk panggilan 1:1 Rimbun

Panggilan suara/video 1:1 memakai **WebRTC P2P**. Banyak jaringan (NAT
ketat, kampus, operator seluler, VPN) membuat koneksi P2P gagal — di situ
**TURN** berperan sebagai relay. Tanpa TURN, panggilan hanya bekerja di
jaringan "mudah" (uji dua jaringan di README bisa gagal).

## 1. Pasang coturn di VPS

```bash
sudo apt-get install -y coturn
sudo systemctl enable --now coturn
```

`/etc/turnserver.conf` minimal (ganti domain & rahasia):

```
listening-port=3478
fingerprint
use-auth-secret
static-auth-secret=GANTI-random-32-char-hex
realm=turn.domainanda.com

# TLS 443 — penting bila port 3478 diblokir (lihat bagian 3)
cert=/etc/letsencrypt/live/turn.domainanda.com/fullchain.pem
pkey=/etc/letsencrypt/live/turn.domainanda.com/privkey.pem
listening-port=3478
min-port=49152
max-port=65535

# Relayed port range (buka firewall UDP 49152-65535)
```

Firewall:

```bash
ufw allow 3478/tcp
ufw allow 3478/udp
ufw allow 49152:65535/udp
```

Catatan: `use-auth-secret` + `static-auth-secret` menghasilkan kredensial
**temporary**; Rimbun mengirim `TURN_USERNAME`/`TURN_CREDENTIAL` statis ke
klien. Bila Anda memakai mode statis, hapus `use-auth-secret` dan tentukan
user lewat `userdb` atau `user=username:password`.

## 2. Isi `.env` Rimbun

```env
TURN_URL=turn:turn.domainanda.com:3478?transport=udp
TURN_USERNAME=rimbun
TURN_CREDENTIAL=rahasia-anda
STUN_URL=stun:stun.l.google.com:19302
# opsional:
EXTRA_TURN_URLS=turn:turn.domainanda.com:3478?transport=tcp
```

Backend menyampaikan daftar ini ke browser via `GET /api/calls/ice` lalu
`RTCPeerConnection` memakainya sebagai `iceServers`.

## 3. Bila 3478 diblokir: TURN lewat TLS 443

Beberapa jaringan hanya mengizinkan 443. Dengan cert TLS di atas:

```
turns:turn.domainanda.com:443?transport=tcp
```

tambahkan ke `TURN_URL`/`EXTRA_TURN_URLS`. Service `turns:` memakai TLS.

## 4. LiveKit (panggilan grup)

Grup (≥3 orang) memakai SFU LiveKit — bukan TURN:

```env
LIVEKIT_URL=wss://project.livekit.cloud
LIVEKIT_API_KEY=APIxxxx
LIVEKIT_API_SECRET=xxxx
```

- **LiveKit Cloud**: daftar di <https://cloud.livekit.io> → project →
  *Keys* → salin. Kuota gratis untuk pengembangan.
- **Self-host**: <https://docs.livekit.io/deploy/> (butuh server sendiri).

Backend menerbitkan token join per panggilan (`POST /api/calls/:id/token`).

## 5. Uji dua jaringan (checklist)

- [ ] Perangkat A (Wi-Fi kantor) ↔ Perangkat B (data seluler): panggilan
      suara & video terhubung, tidak ada delay aneh.
- [ ] Matikan Wi-Fi → pakai VPN (NAT ketat): panggilan **tetap** hidup
      (artinya relay TURN bekerja — cek log coturn `turnsession`).
- [ ] Grup ≥3 akun: semua melihat/mendengar, keluar-masuk lancar.
- [ ] `curl -s turn:turn.domainanda.com:3478` dari luar tidak perlu —
      cukup uji lewat aplikasi + log coturn.

## 6. Peringatan biaya

TURN meneruskan **seluruh** trafik media bila P2P gagal → trafik VPS
(terutama keluar) membengkak. Pantau bandwidth VPS; untuk penggunaan
massal pertimbangkan layanan TURN berbayar atau biarkan LiveKit Cloud
yang sudah menangani relay.
