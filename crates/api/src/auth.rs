//! Sesi aplikasi: JWT HS256 ditandatangani dengan JWT_SIGNING_SECRET.
//!
//! - `pending = true` → pengguna sudah login Firebase tapi BELUM punya profil;
//!   hanya boleh memanggil POST /api/auth/profile.
//! - `pending = false` → sesi penuh.

use crate::error::{ApiError, ApiResult};
use crate::state::AppState;
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const SESSION_TTL_HOURS: i64 = 30 * 24; //30 hari

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionClaims {
    /// user_id (uuid) bila sesi penuh; "pending" bila belum ada profil.
    pub sub: String,
    /// Firebase UID selalu ada.
    pub uid: String,
    pub pending: bool,
    /// role saat token dibuat (dicek ulang dari DB untuk akses admin).
    pub role: String,
    pub iat: i64,
    pub exp: i64,
    /// Email/HP tersamar untuk tampilan.
    #[serde(default)]
    pub email_masked: Option<String>,
    #[serde(default)]
    pub phone_masked: Option<String>,
}

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user_id: Option<Uuid>,
    pub firebase_uid: String,
    pub pending: bool,
    pub role: String,
    pub email_masked: Option<String>,
    pub phone_masked: Option<String>,
}

impl AuthUser {
    /// user_id untuk sesi penuh; error bila masih pending.
    pub fn require_user(&self) -> ApiResult<Uuid> {
        if self.pending {
            return Err(ApiError::Forbidden("profile_required".into()));
        }
        self.user_id
            .ok_or_else(|| ApiError::Unauthorized("sesi tidak valid".into()))
    }

    pub fn is_admin(&self) -> bool {
        matches!(self.role.as_str(), "admin" | "moderator" | "support")
    }

    pub fn is_admin_role(&self) -> bool {
        self.role == "admin"
    }
}

pub fn mint_session(
    secret: &str,
    firebase_uid: &str,
    user_id: Option<Uuid>,
    pending: bool,
    role: &str,
    email_masked: Option<String>,
    phone_masked: Option<String>,
) -> ApiResult<String> {
    let now = Utc::now();
    let claims = SessionClaims {
        sub: user_id
            .map(|u| u.to_string())
            .unwrap_or_else(|| "pending".into()),
        uid: firebase_uid.to_string(),
        pending,
        role: role.to_string(),
        iat: now.timestamp(),
        exp: (now + Duration::hours(SESSION_TTL_HOURS)).timestamp(),
        email_masked,
        phone_masked,
    };
    encode(
        &Header::new(Algorithm::HS256),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|e| {
        tracing::error!("session mint error: {e:?}");
        ApiError::Internal("session".into())
    })
}

pub fn verify_session(secret: &str, token: &str) -> ApiResult<SessionClaims> {
    let mut v = Validation::new(Algorithm::HS256);
    v.leeway = 30;
    let data = decode::<SessionClaims>(token, &DecodingKey::from_secret(secret.as_bytes()), &v)
        .map_err(|_| ApiError::Unauthorized("sesi kedaluwarsa".into()))?;
    Ok(data.claims)
}

/// Header Authorization: Bearer <token> ATAU query ?token= (untuk WebSocket).
pub fn extract_token(parts: &Parts) -> Option<String> {
    if let Some(auth) = parts.headers.get(axum::http::header::AUTHORIZATION) {
        if let Ok(s) = auth.to_str() {
            if let Some(t) = s.strip_prefix("Bearer ") {
                return Some(t.to_string());
            }
        }
    }
    // Query string (dipakai WS): ?token=...
    let uri = parts.uri.query().unwrap_or("");
    for pair in uri.split('&') {
        if let Some(v) = pair.strip_prefix("token=") {
            return Some(urldecode(v));
        }
    }
    None
}

fn urldecode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
                match u8::from_str_radix(hex, 16) {
                    Ok(b) => {
                        out.push(b as char);
                        i += 3;
                    }
                    Err(_) => {
                        out.push('%');
                        i += 1;
                    }
                }
            }
            b'+' => {
                out.push(' ');
                i += 1;
            }
            b => {
                out.push(b as char);
                i += 1;
            }
        }
    }
    out
}

// ---------------------------------------------------------------------------
// Extractor untuk handler
// ---------------------------------------------------------------------------

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = extract_token(parts).ok_or_else(|| {
            ApiError::Unauthorized("token tidak ditemukan".into())
        })?;
        let claims = verify_session(&state.config.jwt_secret, &token)?;

        Ok(AuthUser {
            user_id: Uuid::parse_str(&claims.sub).ok(),
            firebase_uid: claims.uid,
            pending: claims.pending,
            role: claims.role,
            email_masked: claims.email_masked,
            phone_masked: claims.phone_masked,
        })
    }
}
