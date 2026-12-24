//! Pembuatan token ruang panggilan LiveKit (JWT HS256).
//!
//! Token berisi identitas peserta + izin ruang. Secret TIDAK PERNAH
//! dikirim ke front-end — hanya back-end yang bisa menandatangani.

use crate::CallError;
use chrono::{Duration, Utc};
use jsonwebtoken::{encode, Algorithm, EncodingKey, Header};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone)]
pub struct LiveKitConfig {
    pub url: String,
    pub api_key: String,
    pub api_secret: String,
}

impl LiveKitConfig {
    /// Buat dari environment; `None` bila salah satu kosong.
    pub fn from_env(
        url: Option<String>,
        api_key: Option<String>,
        api_secret: Option<String>,
    ) -> Option<Self> {
        match (url, api_key, api_secret) {
            (Some(url), Some(api_key), Some(api_secret))
                if !url.trim().is_empty()
                    && !api_key.trim().is_empty()
                    && !api_secret.trim().is_empty() =>
            {
                Some(Self {
                    url: url.trim().trim_end_matches('/').to_string(),
                    api_key: api_key.trim().to_string(),
                    api_secret: api_secret.trim().to_string(),
                })
            }
            _ => None,
        }
    }
}

#[derive(Serialize, Deserialize)]
struct Claims {
    iss: String,   // API key
    sub: String,   // identity peserta (user_id)
    nbf: i64,
    exp: i64,
    iat: i64,
    jti: String,
    name: String,  // nama tampilan
    #[serde(rename = "roomJoin")]
    room_join: bool,
    room: String,
    video: bool,
    #[serde(rename = "videoPublish")]
    video_publish: bool,
    #[serde(rename = "videoSubscribe")]
    video_subscribe: bool,
    #[serde(rename = "canPublish")]
    can_publish: bool,
    #[serde(rename = "canSubscribe")]
    can_subscribe: bool,
}

/// Tandatangani token peserta untuk ruang `room`.
///
/// * `video` — true untuk panggilan video (izin kamera), false untuk suara.
pub fn mint_room_token(
    cfg: &LiveKitConfig,
    room: &str,
    user_id: &str,
    display_name: &str,
    video: bool,
    ttl_secs: i64,
) -> Result<String, CallError> {
    let now = Utc::now();
    let nbf = now - Duration::seconds(30);
    let exp = now + Duration::seconds(ttl_secs.clamp(60, 24 * 3600));

    let claims = Claims {
        iss: cfg.api_key.clone(),
        sub: user_id.to_string(),
        nbf: nbf.timestamp(),
        exp: exp.timestamp(),
        iat: now.timestamp(),
        jti: uuid::Uuid::new_v4().to_string(),
        name: display_name.to_string(),
        room_join: true,
        room: room.to_string(),
        video,
        video_publish: video,
        video_subscribe: true,
        can_publish: video,
        can_subscribe: true,
    };

    let mut header = Header::new(Algorithm::HS256);
    header.typ = Some("JWT".into());

    encode(&header, &claims, &EncodingKey::from_secret(cfg.api_secret.as_bytes()))
        .map_err(|e| CallError::Token(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_is_mintable_and_structured() {
        let cfg = LiveKitConfig {
            url: "wss://example.livekit.cloud".into(),
            api_key: "APIKEY".into(),
            api_secret: "secret-secret-secret".into(),
        };
        let token = mint_room_token(&cfg, "room-1", "user-1", "Budi", true, 3600).unwrap();
        let parts: Vec<&str> = token.split('.').collect();
        assert_eq!(parts.len(), 3, "JWT harus 3 bagian");

        // Decode tanpa verifikasi hanya untuk memastikan klaim ada.
        use jsonwebtoken::{decode, DecodingKey, Validation};
        let data = decode::<serde_json::Value>(
            &token,
            &DecodingKey::from_secret(cfg.api_secret.as_bytes()),
            &Validation::new(Algorithm::HS256),
        )
        .unwrap();
        assert_eq!(data.claims["room"], "room-1");
        assert_eq!(data.claims["sub"], "user-1");
        assert_eq!(data.claims["video"], true);
    }

    #[test]
    fn from_env_requires_all() {
        assert!(LiveKitConfig::from_env(None, Some("k".into()), Some("s".into())).is_none());
        assert!(LiveKitConfig::from_env(
            Some("wss://x".into()),
            Some("k".into()),
            Some("s".into())
        )
        .is_some());
    }
}
