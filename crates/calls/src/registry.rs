//! Registry panggilan 1-to-1 di memori — target relay signaling & status.
//!
//! Rekaman panggilan tetap disimpan di PostgreSQL (riwayat); registry ini
//! hanya untuk routing event `call.offer/answer/ice` antar peer yang sedang
//! aktif, plus deteksi kedaluwarsa (ringing tanpa jawaban → missed).

use chrono::{Duration, Utc};
use std::collections::HashMap;
use std::sync::{Arc, RwLock};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct CallInfo {
    pub call_id: Uuid,
    pub conversation_id: Uuid,
    /// Caller (yang mengirim call.invite).
    pub caller: Uuid,
    /// Calon penerima (chat pribadi) — untuk grup diisi saat accept.
    pub callee: Option<Uuid>,
    /// voice | video
    pub kind: String,
    /// Peserta yang sudah bergabung.
    pub participants: Vec<Uuid>,
    pub ringing_since: chrono::DateTime<Utc>,
    pub accepted: bool,
    pub ended: bool,
}

#[derive(Clone, Default)]
pub struct CallRegistry {
    inner: Arc<RwLock<HashMap<Uuid, CallInfo>>>,
}

impl CallRegistry {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create(
        &self,
        call_id: Uuid,
        conversation_id: Uuid,
        caller: Uuid,
        callee: Option<Uuid>,
        kind: &str,
    ) {
        let mut g = self.inner.write().expect("call registry");
        g.insert(
            call_id,
            CallInfo {
                call_id,
                conversation_id,
                caller,
                callee,
                kind: kind.to_string(),
                participants: vec![caller],
                ringing_since: Utc::now(),
                accepted: false,
                ended: false,
            },
        );
    }

    pub fn get(&self, call_id: Uuid) -> Option<CallInfo> {
        let g = self.inner.read().expect("call registry");
        g.get(&call_id).cloned()
    }

    /// Pasang callee (dari call.accept).
    pub fn accept(&self, call_id: Uuid, user_id: Uuid) -> Option<CallInfo> {
        let mut g = self.inner.write().expect("call registry");
        let info = g.get_mut(&call_id)?;
        info.callee = Some(user_id);
        info.accepted = true;
        if !info.participants.contains(&user_id) {
            info.participants.push(user_id);
        }
        Some(info.clone())
    }

    /// Tambah peserta (mis. setelah bergabung lewat link undangan).
    pub fn join(&self, call_id: Uuid, user_id: Uuid) -> Option<CallInfo> {
        let mut g = self.inner.write().expect("call registry");
        let info = g.get_mut(&call_id)?;
        if !info.participants.contains(&user_id) {
            info.participants.push(user_id);
        }
        Some(info.clone())
    }

    pub fn leave(&self, call_id: Uuid, user_id: Uuid) -> Option<CallInfo> {
        let mut g = self.inner.write().expect("call registry");
        let info = g.get_mut(&call_id)?;
        info.participants.retain(|p| *p != user_id);
        Some(info.clone())
    }

    /// Akhiri panggilan; hapus dari registry.
    pub fn end(&self, call_id: Uuid) -> Option<CallInfo> {
        let mut g = self.inner.write().expect("call registry");
        let mut info = g.remove(&call_id)?;
        info.ended = true;
        Some(info)
    }

    /// Panggilan yang berdering > `ring_timeout` detik tanpa dijawab.
    pub fn expire_ringing(&self, ring_timeout_secs: i64) -> Vec<CallInfo> {
        let cutoff = Utc::now() - Duration::seconds(ring_timeout_secs);
        let mut g = self.inner.write().expect("call registry");
        let expired: Vec<Uuid> = g
            .values()
            .filter(|c| !c.accepted && c.ringing_since < cutoff)
            .map(|c| c.call_id)
            .collect();
        let mut out = Vec::new();
        for id in expired {
            if let Some(mut info) = g.remove(&id) {
                info.ended = true;
                out.push(info);
            }
        }
        out
    }

    pub fn active_count(&self) -> usize {
        let g = self.inner.read().expect("call registry");
        g.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lifecycle() {
        let reg = CallRegistry::new();
        let call = Uuid::new_v4();
        let a = Uuid::new_v4();
        let b = Uuid::new_v4();
        reg.create(call, Uuid::new_v4(), a, Some(b), "video");

        assert!(!reg.get(call).unwrap().accepted);
        let info = reg.accept(call, b).unwrap();
        assert!(info.accepted);
        assert!(info.participants.contains(&b));

        reg.leave(call, b);
        assert_eq!(reg.get(call).unwrap().participants, vec![a]);

        assert!(reg.end(call).is_some());
        assert!(reg.get(call).is_none());
    }

    #[test]
    fn expire_ringing_works() {
        let reg = CallRegistry::new();
        let call = Uuid::new_v4();
        reg.create(call, Uuid::new_v4(), Uuid::new_v4(), None, "voice");
        // Belum lewat timeout → tidak kedaluwarsa.
        assert!(reg.expire_ringing(30).is_empty());
        assert!(reg.get(call).is_some());
    }
}
