//! Media: tanda tangan upload Cloudinary (secret tidak pernah ke browser),
//! tanda tangan hapus, dan tautan privat R2/S3 (presigned GET).

use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::state::AppState;
use axum::extract::State;
use axum::Json;
use serde::Deserialize;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Deserialize)]
pub struct SignUploadRequest {
    /// image | video | voice | document
    pub kind: String,
    #[serde(default)]
    pub size: Option<u64>,
}

fn kind_dir(kind: &str) -> &'static str {
    match kind {
        "image" => "images",
        "video" => "videos",
        "voice" => "voice",
        "document" => "docs",
        _ => "misc",
    }
}

/// Batas ukuran per jenis dari pengaturan aplikasi.
fn max_size(kind: &str, s: &rimbun_domain::AppSettingsDto) -> u64 {
    match kind {
        "image" => s.max_photo_mb,
        "video" => s.max_video_mb,
        "voice" => s.max_voice_mb,
        "document" => s.max_doc_mb,
        _ => 5,
    }
}

pub async fn sign_upload(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SignUploadRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    auth.require_user()?;

    let cfg = &state.config;
    let cloud_name = cfg
        .cloudinary_cloud_name
        .clone()
        .filter(|s| !s.is_empty())
        .unwrap_or_default();
    let api_key = cfg
        .cloudinary_api_key
        .clone()
        .unwrap_or_default();
    let api_secret = cfg
        .cloudinary_api_secret
        .clone()
        .filter(|s| !s.is_empty())
        .unwrap_or_default();
    if cloud_name.is_empty() || api_secret.is_empty() {
        return Err(ApiError::Unavailable(
            "Cloudinary belum dikonfigurasi (CLOUDINARY_CLOUD_NAME & CLOUDINARY_API_SECRET).".into(),
        ));
    }

    let kind = match req.kind.as_str() {
        k @ ("image" | "video" | "voice" | "document") => k,
        _ => return Err(ApiError::BadRequest("kind harus image|video|voice|document".into())),
    };

    let settings = state.settings.read().await.clone();
    let limit_mb = max_size(kind, &settings);
    if let Some(size) = req.size {
        if size > limit_mb * 1024 * 1024 {
            return Err(ApiError::BadRequest(format!(
                "Ukuran maksimum {kind} adalah {limit_mb} MB."
            )));
        }
    }

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| ApiError::Internal("clock".into()))?
        .as_secs() as i64;

    let folder = format!("rimbun/{}", kind_dir(kind));
    // Parameter yang ditandatangani (harus identis saat upload).
    let mut params: Vec<(String, String)> = vec![
        ("folder".into(), folder.clone()),
        ("timestamp".into(), timestamp.to_string()),
    ];
    params.sort();
    let refs: Vec<(&str, String)> = params
        .iter()
        .map(|(k, v)| (k.as_str(), v.clone()))
        .collect();
    let signature = crate::util::cloudinary_signature(&refs, &api_secret);

    tracing::debug!("upload signed for {}", auth.uid);

    Ok(Json(serde_json::json!({
        "cloud_name": cloud_name,
        "api_key": api_key,
        "folder": folder,
        "timestamp": timestamp,
        "signature": signature,
        "upload_url": format!("https://api.cloudinary.com/v1_1/{}/auto/upload", cloud_name),
        "max_bytes": limit_mb * 1024 * 1024,
        "public_id_hint": format!("{}/{}", folder, uuid::Uuid::new_v4().simple()),
    })))
}

#[derive(Deserialize)]
pub struct SignDeleteRequest {
    pub public_id: String,
    /// jenis (untuk folder) — opsional
    #[serde(default)]
    pub kind: Option<String>,
}

pub async fn sign_delete(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SignDeleteRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    auth.require_user()?;

    let cfg = &state.config;
    let api_secret = cfg
        .cloudinary_api_secret
        .clone()
        .filter(|s| !s.is_empty())
        .unwrap_or_default();
    let cloud_name = cfg
        .cloudinary_cloud_name
        .clone()
        .unwrap_or_default();
    let api_key = cfg.cloudinary_api_key.clone().unwrap_or_default();
    if api_secret.is_empty() {
        return Err(ApiError::Unavailable("Cloudinary belum dikonfigurasi.".into()));
    }
    if req.public_id.contains("..") || req.public_id.starts_with('/') {
        return Err(ApiError::BadRequest("public_id tidak valid".into()));
    }

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| ApiError::Internal("clock".into()))?
        .as_secs() as i64;
    let refs: [(&str, String); 2] = [
        ("public_id", req.public_id.clone()),
        ("timestamp", timestamp.to_string()),
    ];
    let signature = crate::util::cloudinary_signature(&refs, &api_secret);

    Ok(Json(serde_json::json!({
        "public_id": req.public_id,
        "timestamp": timestamp,
        "signature": signature,
        "api_key": api_key,
        "destroy_url": format!("https://api.cloudinary.com/v1_1/{}/image/destroy", cloud_name),
    })))
}

// ---------------------------------------------------------------------------
// Tautan privat R2 / S3 (AWS SigV4 presigned GET)
// ---------------------------------------------------------------------------

fn url_encode(s: &str) -> String {
    // RFC 3986: A-Za-z0-9-_.~ tidak diencode.
    let mut out = String::with_capacity(s.len() * 2);
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[derive(Deserialize)]
pub struct SignedLinkRequest {
    /// public_id file (mis. rimbun/images/<uuid>)
    pub public_id: String,
    #[serde(default = "default_expiry")]
    pub expires_minutes: u64,
}

fn default_expiry() -> u64 {
    30
}

pub async fn signed_link(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SignedLinkRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    auth.require_user()?;
    let cfg = &state.config;

    let (endpoint, access_key, secret, region, bucket) = match (
        cfg.s3_endpoint.as_deref().filter(|s| !s.is_empty()),
        cfg.s3_access_key.as_deref().filter(|s| !s.is_empty()),
        cfg.s3_secret_key.as_deref().filter(|s| !s.is_empty()),
    ) {
        (Some(e), Some(a), Some(s)) => (
            e.trim_end_matches('/').to_string(),
            a.to_string(),
            s.to_string(),
            cfg.s3_region
                .clone()
                .filter(|r| !r.is_empty())
                .unwrap_or_else(|| "auto".into()),
            cfg.s3_bucket
                .clone()
                .filter(|b| !b.is_empty())
                .unwrap_or_else(|| "rimbun-media".into()),
        ),
        _ => {
            return Err(ApiError::Unavailable(
                "Penyimpanan privat (R2/S3) belum dikonfigurasi (S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)."
                    .into(),
            ))
        }
    };

    if req.public_id.contains("..") || req.public_id.starts_with('/') {
        return Err(ApiError::BadRequest("public_id tidak valid".into()));
    }
    let expires = req.expires_minutes.clamp(1, 60 * 24 * 7);

    let url = crate::util::presign_get(
        &endpoint,
        &bucket,
        &req.public_id,
        &access_key,
        &secret,
        &region,
        expires,
    )?;

    Ok(Json(serde_json::json!({ "url": url, "expires_in": expires * 60 })))
}

/// Info kesiapan media (dipakai UI untuk menampilkan placeholder konfigurasi).
pub async fn media_status(
    State(state): State<AppState>,
    auth: AuthUser,
) -> ApiResult<Json<serde_json::Value>> {
    auth.require_user()?;
    let cfg = &state.config;
    let s = state.settings.read().await;
    Ok(Json(serde_json::json!({
        "cloudinary": cfg.cloudinary_cloud_name.is_some()
            && cfg.cloudinary_api_secret.as_deref().is_some_and(|v| !v.is_empty()),
        "r2": cfg.s3_endpoint.as_deref().is_some_and(|v| !v.is_empty()),
        "max_photo_mb": s.max_photo_mb,
        "max_video_mb": s.max_video_mb,
        "max_voice_mb": s.max_voice_mb,
        "max_doc_mb": s.max_doc_mb,
        "_note": "Saat env belum diisi, unggahan ditolak dengan pesan konfigurasi — tidak ada tombol mati."
    })))
}
