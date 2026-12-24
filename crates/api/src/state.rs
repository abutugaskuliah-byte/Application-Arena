//! Status aplikasi bersama (di-clone ke setiap handler lewat State).

use crate::config::Config;
use crate::ratelimit::RateLimiter;
use rimbun_calls::CallRegistry;
use rimbun_realtime::Hub;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use tokio::sync::RwLock;

#[derive(Clone)]
pub struct AppState {
    pub config: Config,
    pub db: sqlx::PgPool,
    pub hub: Hub,
    pub calls: CallRegistry,
    pub limiter: Arc<RateLimiter>,
    pub http: reqwest::Client,
    /// Cache pengaturan admin (di-refresh berkala / saat diubah).
    pub settings: Arc<RwLock<rimbun_domain::AppSettingsDto>>,
    pub metrics: Arc<Metrics>,
    /// Firebase JWKS cache (diisi on-demand).
    pub jwks: Arc<RwLock<firebase_jwks::JwksCache>>,
}

pub mod firebase_jwks {
    use std::time::Instant;

    #[derive(Default)]
    pub struct JwksCache {
        pub keys: Option<serde_json::Value>,
        pub fetched_at: Option<Instant>,
    }

    impl JwksCache {
        pub fn is_fresh(&self) -> bool {
            self.fetched_at
                .map(|t| t.elapsed().as_secs() < 3600)
                .unwrap_or(false)
        }
    }
}

/// Counter sederhana untuk /api/metrics.
#[derive(Default)]
pub struct Metrics {
    pub http_requests: AtomicU64,
    pub messages_sent: AtomicU64,
    pub ws_connections: AtomicU64,
    pub calls_started: AtomicU64,
    pub auth_attempts: AtomicU64,
}

impl Metrics {
    pub fn inc(&self, m: &AtomicU64) {
        m.fetch_add(1, Ordering::Relaxed);
    }
}

/// Muat pengaturan admin dari DB ke cache.
pub async fn refresh_settings(state: &AppState) -> anyhow::Result<()> {
    let rows = rimbun_db::q_admin::get_settings_bulk(&state.db).await?;
    let mut s = rimbun_domain::AppSettingsDto::default();
    for row in rows {
        match (row.key.as_str(), row.value) {
            ("maintenance_mode", serde_json::Value::Bool(b)) => s.maintenance_mode = b,
            ("registration_mode", serde_json::Value::String(m)) => s.registration_mode = m,
            ("signup_open", serde_json::Value::Bool(b)) => s.signup_open = b,
            ("max_photo_mb", serde_json::Value::Number(n)) => s.max_photo_mb = n.as_u64().unwrap_or(20),
            ("max_video_mb", serde_json::Value::Number(n)) => s.max_video_mb = n.as_u64().unwrap_or(200),
            ("max_doc_mb", serde_json::Value::Number(n)) => s.max_doc_mb = n.as_u64().unwrap_or(100),
            ("max_voice_mb", serde_json::Value::Number(n)) => s.max_voice_mb = n.as_u64().unwrap_or(20),
            ("banned_usernames", serde_json::Value::Array(a)) => {
                s.banned_usernames = a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()
            }
            ("banned_words", serde_json::Value::Array(a)) => {
                s.banned_words = a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()
            }
            ("announcement", v) => s.announcement = v.as_str().map(str::to_string),
            ("min_age", serde_json::Value::Number(n)) => s.min_age = n.as_u64().unwrap_or(13),
            ("maintenance_message", v) => s.maintenance_message = v.as_str().map(str::to_string),
            _ => {}
        }
    }
    *state.settings.write().await = s;
    Ok(())
}
