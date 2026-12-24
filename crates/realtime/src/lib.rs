//! Hub realtime Rimbun.
//!
//! Desain:
//! - Satu koneksi WS = satu `Conn` dengan channel mpsc ke task penulisnya.
//! - `Hub` menyimpan peta koneksi, langganan percakapan, dan status online
//!   HANYA di memori (presence tidak menulis DB tiap detik — lihat `touch_last_seen`).
//! - Fanout percakapan: saat pesan masuk, semua koneksi anggota yang sedang
//!   langganan percakapan tersebut menerima event.
//! - Multi-perangkat: satu user boleh punya banyak koneksi; user dianggap
//!   online bila minimal satu koneksi masih hidup.

use rimbun_domain::{C2S, S2C};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, RwLock};
use tokio::sync::mpsc;
use uuid::Uuid;

/// Handle satu koneksi WebSocket.
#[derive(Debug)]
pub struct Conn {
    pub id: Uuid,
    pub user_id: Uuid,
    tx: mpsc::UnboundedSender<S2C>,
}

#[derive(Default)]
struct Inner {
    /// conn_id → handle
    conns: HashMap<Uuid, Conn>,
    /// user_id → conn_id yang terbuka
    user_conns: HashMap<Uuid, HashSet<Uuid>>,
    /// conversation_id → user_id yang punya koneksi aktif & langganan
    conv_subs: HashMap<Uuid, HashSet<Uuid>>,
    /// user_id → percakapan yang diikutinya (untuk fanout presence)
    user_convs: HashMap<Uuid, HashSet<Uuid>>,
    /// user_id → waktu terakhir heartbeat
    last_heartbeat: HashMap<Uuid, chrono::DateTime<chrono::Utc>>,
    /// conversation_id → user_id → waktu terakhir "typing"
    conv_typing: HashMap<Uuid, HashMap<Uuid, chrono::DateTime<chrono::Utc>>>,
}

/// Hub bersama (Arc) — aman dipakai lintas task.
#[derive(Clone, Default)]
pub struct Hub {
    inner: Arc<RwLock<Inner>>,
}

impl Hub {
    pub fn new() -> Self {
        Self::default()
    }

    /// Daftarkan koneksi baru. Mengembalikan (conn, receiver event).
    pub fn register(&self, user_id: Uuid) -> (Conn, mpsc::UnboundedReceiver<S2C>) {
        let (tx, rx) = mpsc::unbounded_channel();
        let conn = Conn {
            id: Uuid::new_v4(),
            user_id,
            tx,
        };
        let mut g = self.inner.write().expect("hub lock");
        g.user_conns.entry(user_id).or_default().insert(conn.id);
        g.conns.insert(conn.id, Conn {
            id: conn.id,
            user_id,
            tx: conn.tx.clone(),
        });
        g.last_heartbeat.insert(user_id, chrono::Utc::now());
        (conn, rx)
    }

    /// Lepas koneksi. Mengembalikan user_id dan true bila user kini offline total.
    pub fn unregister(&self, conn_id: Uuid) -> Option<(Uuid, bool)> {
        let mut g = self.inner.write().expect("hub lock");
        let conn = g.conns.remove(&conn_id)?;
        let user_id = conn.user_id;

        if let Some(set) = g.user_conns.get_mut(&user_id) {
            set.remove(&conn_id);
            if set.is_empty() {
                g.user_conns.remove(&user_id);
                g.last_heartbeat.remove(&user_id);
                // Bersihkan langganan percakapan user ini.
                if let Some(convs) = g.user_convs.remove(&user_id) {
                    for c in convs {
                        if let Some(subs) = g.conv_subs.get_mut(&c) {
                            subs.remove(&user_id);
                            if subs.is_empty() {
                                g.conv_subs.remove(&c);
                            }
                        }
                    }
                }
                return Some((user_id, true));
            }
        }
        Some((user_id, false))
    }

    /// Koneksi menyatakan siap: langgankan ke daftar percakapannya.
    pub fn subscribe_convs(&self, user_id: Uuid, conv_ids: &[Uuid]) {
        let mut g = self.inner.write().expect("hub lock");
        for cid in conv_ids {
            g.conv_subs.entry(*cid).or_default().insert(user_id);
            g.user_convs.entry(user_id).or_default().insert(*cid);
        }
    }

    /// Tambah langganan percakapan (mis. saat membuka halaman chat).
    pub fn subscribe_conv(&self, user_id: Uuid, conv_id: Uuid) {
        let mut g = self.inner.write().expect("hub lock");
        g.conv_subs.entry(conv_id).or_default().insert(user_id);
        g.user_convs.entry(user_id).or_default().insert(conv_id);
    }

    /// Kirim event ke SEMUA koneksi sebuah percakapan.
    /// `except_conn` dipakai bila pengirim tidak butuh echo (opsional).
    pub fn deliver_to_conv(&self, conv_id: Uuid, event: &S2C, except_conn: Option<Uuid>) {
        let targets: Vec<Uuid> = {
            let g = self.inner.read().expect("hub lock");
            g.conv_subs
                .get(&conv_id)
                .map(|users| {
                    users
                        .iter()
                        .flat_map(|u| g.user_conns.get(u).into_iter().flatten().copied())
                        .filter(|c| Some(*c) != except_conn)
                        .collect()
                })
                .unwrap_or_default()
        };
        self.send_to_conns(&targets, event);
    }

    /// Kirim event ke SEMUA koneksi satu user (multi-perangkat).
    pub fn deliver_to_user(&self, user_id: Uuid, event: &S2C) {
        let targets: Vec<Uuid> = {
            let g = self.inner.read().expect("hub lock");
            g.user_conns
                .get(&user_id)
                .map(|s| s.iter().copied().collect())
                .unwrap_or_default()
        };
        self.send_to_conns(&targets, event);
    }

    /// Kirim event ke banyak user sekaligus (duplikat user diabaikan).
    pub fn deliver_to_users(&self, users: &[Uuid], event: &S2C) {
        let mut targets: Vec<Uuid> = Vec::new();
        {
            let g = self.inner.read().expect("hub lock");
            for u in users {
                if let Some(set) = g.user_conns.get(u) {
                    targets.extend(set.iter().copied());
                }
            }
        }
        self.send_to_conns(&targets, event);
    }

    /// Kirim ke semua koneksi (broadcast sistem).
    pub fn broadcast(&self, event: &S2C) {
        let targets: Vec<Uuid> = {
            let g = self.inner.read().expect("hub lock");
            g.conns.keys().copied().collect()
        };
        self.send_to_conns(&targets, event);
    }

    fn send_to_conns(&self, conn_ids: &[Uuid], event: &S2C) {
        if conn_ids.is_empty() {
            return;
        }
        let senders: Vec<mpsc::UnboundedSender<S2C>> = {
            let g = self.inner.read().expect("hub lock");
            conn_ids
                .iter()
                .filter_map(|id| g.conns.get(id).map(|c| c.tx.clone()))
                .collect()
        };
        for tx in senders {
            // Channel penuh/tertutup → abaikan; koneksi akan dibersihkan oleh task baca.
            let _ = tx.send(event.clone());
        }
    }

    // ---------------- Presence ----------------

    pub fn heartbeat(&self, user_id: Uuid) {
        let mut g = self.inner.write().expect("hub lock");
        g.last_heartbeat.insert(user_id, chrono::Utc::now());
    }

    pub fn is_online(&self, user_id: Uuid) -> bool {
        let g = self.inner.read().expect("hub lock");
        g.user_conns.contains_key(&user_id)
    }

    pub fn online_count(&self) -> usize {
        let g = self.inner.read().expect("hub lock");
        g.user_conns.len()
    }

    /// Pengguna yang "terlihat online" oleh `user_id`:
    /// anggota percakapan bersama (bisa dipakai daftar chat & kontak).
    pub fn visible_online(&self, user_id: Uuid) -> HashSet<Uuid> {
        let g = self.inner.read().expect("hub lock");
        let mut out = HashSet::new();
        if let Some(convs) = g.user_convs.get(&user_id) {
            for c in convs {
                if let Some(subs) = g.conv_subs.get(c) {
                    for other in subs {
                        if *other != user_id && g.user_conns.contains_key(other) {
                            out.insert(*other);
                        }
                    }
                }
            }
        }
        out
    }

    /// Anggota aktif sebuah percakapan.
    pub fn online_in_conv(&self, conv_id: Uuid) -> HashSet<Uuid> {
        let g = self.inner.read().expect("hub lock");
        g.conv_subs
            .get(&conv_id)
            .map(|s| {
                s.iter()
                    .filter(|u| g.user_conns.contains_key(u))
                    .copied()
                    .collect()
            })
            .unwrap_or_default()
    }

    /// Anggota yang sedang mengetik (typing terakhir < 3 detik lalu).
    pub fn typing_in_conv(&self, conv_id: Uuid) -> Vec<Uuid> {
        let g = self.inner.read().expect("hub lock");
        let cutoff = chrono::Utc::now() - chrono::Duration::seconds(3);
        g.conv_typing
            .get(&conv_id)
            .map(|m| {
                m.iter()
                    .filter(|(_, t)| **t > cutoff)
                    .map(|(u, _)| *u)
                    .collect()
            })
            .unwrap_or_default()
    }

    /// Semua user yang sedang online (untuk panel admin).
    pub fn online_all(&self) -> HashSet<Uuid> {
        let g = self.inner.read().expect("hub lock");
        g.user_conns.keys().copied().collect()
    }

    /// Jumlah koneksi aktif milik satu user (batas multi-perangkat).
    pub fn conn_count(&self, user_id: Uuid) -> usize {
        let g = self.inner.read().expect("hub lock");
        g.user_conns.get(&user_id).map(|s| s.len()).unwrap_or(0)
    }

    /// Tandai pengguna sedang mengetik di sebuah percakapan (exp3 detik).
    pub fn typing(&self, conv_id: Uuid, user_id: Uuid, on: bool) {
        let mut g = self.inner.write().expect("hub lock");
        if on {
            g.conv_typing
                .entry(conv_id)
                .or_default()
                .insert(user_id, chrono::Utc::now());
        } else if let Some(set) = g.conv_typing.get_mut(&conv_id) {
            set.remove(&user_id);
            if set.is_empty() {
                g.conv_typing.remove(&conv_id);
            }
        }
    }

    pub fn conn_user(&self, conn_id: Uuid) -> Option<Uuid> {
        let g = self.inner.read().expect("hub lock");
        g.conns.get(&conn_id).map(|c| c.user_id)
    }

    pub fn connection_count(&self) -> usize {
        let g = self.inner.read().expect("hub lock");
        g.conns.len()
    }
}

/// Validasi frame klien secara struktural (validasi berat dilakukan di handler).
pub fn parse_client_event(raw: &str) -> Result<C2S, serde_json::Error> {
    serde_json::from_str::<C2S>(raw)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn register_deliver_unregister() {
        let hub = Hub::new();
        let (conn, mut rx) = hub.register(Uuid::new_v4());
        hub.subscribe_conv(conn.user_id, Uuid::new_v4());

        hub.deliver_to_conv(
            Uuid::new_v4(), // langganan memakai conv berbeda — tidak sampai
            &S2C::Pong { t: 1 },
            None,
        );
        assert!(rx.try_recv().is_err());

        hub.deliver_to_user(conn.user_id, &S2C::Pong { t: 2 });
        match rx.try_recv().unwrap() {
            S2C::Pong { t } => assert_eq!(t, 2),
            _ => panic!("event salah"),
        }

        let (uid, offline) = hub.unregister(conn.id).unwrap();
        assert_eq!(uid, conn.user_id);
        assert!(offline);
        assert!(!hub.is_online(uid));
    }

    #[test]
    fn multi_device_online() {
        let hub = Hub::new();
        let user = Uuid::new_v4();
        let (c1, _r1) = hub.register(user);
        let (c2, mut r2) = hub.register(user);
        assert!(hub.is_online(user));

        hub.deliver_to_user(user, &S2C::Pong { t: 9 });
        assert!(r2.try_recv().is_ok());

        let (_, offline) = hub.unregister(c1.id).unwrap();
        assert!(!offline, "masih ada koneksi kedua");
        let (_, offline) = hub.unregister(c2.id).unwrap();
        assert!(offline);
    }
}
