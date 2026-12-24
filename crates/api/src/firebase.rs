//! Verifikasi Firebase ID token (RS256) memakai JWKS Google.
//!
//! Alur: front-end login via Firebase SDK → kirim ID token ke sini →
//! back-end verifikasi signature, `iss` = https://securetoken.google.com/<project>,
//! `aud` = <project id>, `exp`, dan `sub` (firebase uid) sebelum membuat sesi.

use crate::error::{ApiError, ApiResult};
use crate::state::AppState;
use jsonwebtoken::{
    decode, decode_header, Algorithm, DecodingKey, Validation,
};
use serde::Deserialize;

const JWKS_URL: &str =
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

#[derive(Debug, Deserialize)]
pub struct FirebaseClaims {
    pub sub: String,
    pub aud: String,
    pub iss: String,
    pub exp: u64,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub phone_number: Option<String>,
    #[serde(default)]
    pub firebase: Option<FirebaseSignatures>,
}

#[derive(Debug, Deserialize)]
pub struct FirebaseSignatures {
    #[serde(default)]
    pub sign_in_provider: Option<String>,
}

/// Verifikasi ID token; mengembalikan UID Firebase bila valid.
pub async fn verify_id_token(state: &AppState, id_token: &str) -> ApiResult<FirebaseClaims> {
    let header = decode_header(id_token)
        .map_err(|_| ApiError::Unauthorized("token tidak valid".into()))?;

    if header.alg != Algorithm::RS256 {
        return Err(ApiError::Unauthorized("algoritma token tidak didukung".into()));
    }
    let kid = header
        .kid
        .ok_or_else(|| ApiError::Unauthorized("token tanpa kid".into()))?;

    let jwk = find_jwk(state, &kid).await?;

    let n = jwk["n"]
        .as_str()
        .ok_or_else(|| ApiError::Internal("jwks malformed".into()))?;
    let e = jwk["e"]
        .as_str()
        .ok_or_else(|| ApiError::Internal("jwks malformed".into()))?;

    let key = DecodingKey::from_rsa_components(n, e)
        .map_err(|e| {
            tracing::error!("jwks key error: {e:?}");
            ApiError::Internal("jwks key".into())
        })?;

    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_audience(&[&state.config.firebase_project_id]);
    validation.set_issuer(&[&format!(
        "https://securetoken.google.com/{}",
        state.config.firebase_project_id
    )]);
    validation.leeway = 60;

    let data = decode::<FirebaseClaims>(id_token, &key, &validation).map_err(|e| {
        tracing::debug!("firebase token decode failed: {e:?}");
        ApiError::Unauthorized("token kedaluwarsa atau tidak valid".into())
    })?;

    if data.claims.sub.is_empty() {
        return Err(ApiError::Unauthorized("sub kosong".into()));
    }
    Ok(data.claims)
}

async fn find_jwk(state: &AppState, kid: &str) -> ApiResult<serde_json::Value> {
    // Coba cache dulu.
    if state.jwks.read().await.is_fresh() {
        if let Some(keys) = &state.jwks.read().await.keys {
            if let Some(found) = lookup(keys, kid) {
                return Ok(found);
            }
        }
    }

    // Ambil ulang dari Google.
    let resp = state
        .http
        .get(JWKS_URL)
        .send()
        .await
        .map_err(|e| {
            tracing::warn!("jwks fetch failed: {e:?}");
            ApiError::ServiceUnavailable("verifikasi login sementara tidak tersedia".into())
        })?;

    if !resp.status().is_success() {
        return Err(ApiError::ServiceUnavailable(
            "verifikasi login sementara tidak tersedia".into(),
        ));
    }

    let jwks: serde_json::Value = resp
        .json()
        .await
        .map_err(|_| ApiError::Internal("jwks parse".into()))?;

    let found = lookup(&jwks, kid).ok_or_else(|| {
        ApiError::Unauthorized("kunci verifikasi tidak ditemukan".into())
    })?;

    let mut cache = state.jwks.write().await;
    cache.keys = Some(jwks);
    cache.fetched_at = Some(std::time::Instant::now());
    Ok(found)
}

fn lookup(jwks: &serde_json::Value, kid: &str) -> Option<serde_json::Value> {
    jwks["keys"]
        .as_array()?
        .iter()
        .find(|k| k["kid"].as_str() == Some(kid))
        .cloned()
}
