//! Rate limit in-memory per kunci (IP atau user_id).
//! Untuk deploy multi-instance, ganti dengan Redis (lihat REDIS_URL di README).

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[derive(Default)]
pub struct RateLimiter {
    windows: Mutex<HashMap<String, Vec<Instant>>>,
}

impl RateLimiter {
    pub fn new() -> Self {
        Self::default()
    }

    /// Cek & catat satu permintaan. false = melewati batas.
    /// `limit` maksimal `limit` kali dalam `window`.
    pub fn check(&self, key: &str, limit: usize, window: Duration) -> bool {
        let now = Instant::now();
        let mut map = self.windows.lock().expect("limiter lock");

        // Bersihkan kunci lama sesekali agar memori tidak membengkak.
        if map.len() > 50_000 {
            map.retain(|_, v| v.iter().any(|t| now.duration_since(*t) < window));
        }

        let entry = map.entry(key.to_string()).or_default();
        entry.retain(|t| now.duration_since(*t) < window);

        if entry.len() >= limit {
            return false;
        }
        entry.push(now);
        true
    }

    /// Bersihkan entri yang sudah kedaluwarsa (dipanggil task latar).
    pub fn cleanup(&self) {
        let now = Instant::now();
        let mut map = self.windows.lock().expect("limiter lock");
        map.retain(|_, v| {
            v.retain(|t| now.duration_since(*t) < Duration::from_secs(3600));
            !v.is_empty()
        });
    }

    /// Alias dengan pesan error umum.
    pub fn enforce(&self, key: &str, limit: usize, window: Duration) -> Result<(), String> {
        if self.check(key, limit, window) {
            Ok(())
        } else {
            Err("Terlalu banyak permintaan. Coba lagi sebentar lagi.".into())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limits_within_window() {
        let l = RateLimiter::new();
        let w = Duration::from_secs(60);
        for _ in 0..5 {
            assert!(l.check("k", 5, w));
        }
        assert!(!l.check("k", 5, w));
        // Kunci lain tidak terpengaruh.
        assert!(l.check("other", 5, w));
    }
}
