//! Profil & pengaturan milik pengguna sendiri.

use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::routes::public::me_profile;
use crate::state::AppState;
use axum::extract::{Path, State};
use axum::Json;
use rimbun_db::q_users;
use rimbun_domain::*;
use serde::Deserialize;
use uuid::Uuid;

pub async fn get_me(State(state): State<AppState>, auth: AuthUser) -> ApiResult<Json<MeProfile>> {
    let id = auth.require_user()?;
    let user = q_users::find_by_id(&state.db, id)
        .await?
        .ok_or_else(|| ApiError::Unauthorized("Pengguna tidak ditemukan".into()))?;
    Ok(Json(me_profile(&state, &user).await?))
}

#[derive(Deserialize, Default)]
pub struct UpdateMeRequest {
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub bio: Option<String>,
    #[serde(default)]
    pub avatar_url: Option<String>,
    #[serde(default)]
    pub privacy: Option<PrivacySettings>,
    #[serde(default)]
    pub notifications: Option<NotificationSettings>,
    #[serde(default)]
    pub appearance: Option<AppearanceSettings>,
    #[serde(default)]
    pub calls: Option<CallSettings>,
    #[serde(default)]
    pub language: Option<String>,
    #[serde(default)]
    pub theme: Option<String>,
}

pub async fn update_me(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateMeRequest>,
) -> ApiResult<Json<MeProfile>> {
    let id = auth.require_user()?;

    let (display_name, bio, avatar) = match (&req.display_name, &req.bio, &req.avatar_url) {
        (None, None, None) => (None, None, None),
        _ => {
            let current = q_users::find_by_id(&state.db, id)
                .await?
                .ok_or_else(|| ApiError::NotFound("tidak ditemukan".into()))?;
            let dn = match &req.display_name {
                Some(s) => validate_display_name(s)
                    .map_err(|e| ApiError::BadRequest(e.message_id().into()))?,
                None => current.display_name,
            };
            let b = match &req.bio {
                Some(s) => Some(
                    validate_bio(s)
                        .map_err(|e| ApiError::BadRequest(e.message_id().into()))?,
                ),
                None => current.bio,
            };
            let a = req.avatar_url.clone().or(current.avatar_url);
            (Some(dn), Some(b), Some(a))
        }
    };

    if let (Some(dn), Some(b), Some(a)) = (&display_name, &bio, &avatar) {
        q_users::update_profile(&state.db, id, dn, b.as_deref(), a.as_deref()).await?;
    }

    q_users::update_settings(
        &state.db,
        id,
        req.privacy
            .as_ref()
            .and_then(|p| serde_json::to_value(p).ok()),
        req.notifications
            .as_ref()
            .and_then(|n| serde_json::to_value(n).ok()),
        req.appearance
            .as_ref()
            .and_then(|a| serde_json::to_value(a).ok()),
        req.calls.as_ref().and_then(|c| serde_json::to_value(c).ok()),
        req.language.as_deref(),
        req.theme.as_deref(),
    )
    .await?;

    let user = q_users::find_by_id(&state.db, id)
        .await?
        .ok_or_else(|| ApiError::NotFound("tidak ditemukan".into()))?;
    Ok(Json(me_profile(&state, &user).await?))
}

#[derive(Deserialize)]
pub struct ChangeUsernameRequest {
    pub username: String,
}

pub async fn change_username(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<ChangeUsernameRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let id = auth.require_user()?;
    let normalized = normalize_username(&req.username);

    let settings = state.settings.read().await.clone();
    rimbun_domain::username::validate_username_with_extra(&normalized, &settings.banned_usernames)
        .map_err(|e| match e {
            UsernameError::Reserved => ApiError::Conflict("username_taken".into()),
            other => ApiError::BadRequest(other.message_id().into()),
        })?;

    let user = q_users::change_username(
        &state.db,
        id,
        &normalized,
        rimbun_domain::USERNAME_CHANGE_COOLDOWN_SECS,
    )
    .await
    .map_err(|e| match e {
        rimbun_db::DbError::Conflict(c) => ApiError::Conflict(c),
        other => other.into(),
    })?;

    rimbun_db::q_admin::audit(
        &state.db,
        Some(id),
        "user.username_change",
        "user",
        &user.id.to_string(),
        Some(serde_json::json!({ "username": user.username })),
    )
    .await
    .ok();

    Ok(Json(serde_json::json!({
        "username": user.username,
        "username_changed_at": user.username_changed_at,
        "cooldown_days": 30,
    })))
}

#[derive(Deserialize)]
pub struct SetPasswordRequest {
    /// Wajib bila akun sudah punya kata sandi lokal.
    #[serde(default)]
    pub current_password: Option<String>,
    pub new_password: String,
}

pub async fn set_password(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SetPasswordRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let id = auth.require_user()?;
    let user = q_users::find_by_id(&state.db, id)
        .await?
        .ok_or_else(|| ApiError::NotFound("tidak ditemukan".into()))?;

    if req.new_password.len() < 8 || req.new_password.len() > 128 {
        return Err(ApiError::BadRequest(
            "Kata sandi harus8–128 karakter.".into(),
        ));
    }

    use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};

    if let Some(existing) = user.password_hash.as_deref() {
        let current = req
            .current_password
            .as_deref()
            .ok_or_else(|| ApiError::BadRequest("current_password diperlukan".into()))?;
        let parsed =
            PasswordHash::new(existing).map_err(|_| ApiError::Internal("argon2".into()))?;
        if argon2::Argon2::default()
            .verify_password(current.as_bytes(), &parsed)
            .is_err()
        {
            return Err(ApiError::Unauthorized("Kata sandi lama salah.".into()));
        }
    }

    // Salt dihasilkan dari UUID v4 (cukup acak untuk salt) — menghindari
    // fitur rand_core opsional pada password-hash.
    let salt = SaltString::encode_b64(uuid::Uuid::new_v4().as_bytes())
        .map_err(|_| ApiError::Internal("salt".into()))?;
    let hash = argon2::Argon2::default()
        .hash_password(req.new_password.as_bytes(), &salt)
        .map_err(|e| {
            tracing::error!("argon2 hash: {e:?}");
            ApiError::Internal("argon2".into())
        })?
        .to_string();

    q_users::set_password_hash(&state.db, id, &hash).await?;
    rimbun_db::q_admin::audit(
        &state.db,
        Some(id),
        "user.password_set",
        "user",
        &id.to_string(),
        None,
    )
    .await
    .ok();

    Ok(Json(serde_json::json!({ "ok": true })))
}

// ---------------- Perangkat ----------------

pub async fn list_devices(
    State(state): State<AppState>,
    auth: AuthUser,
) -> ApiResult<Json<Vec<serde_json::Value>>> {
    let id = auth.require_user()?;
    let devices = rimbun_db::q_admin::list_devices(&state.db, id).await?;
    Ok(Json(
        devices
            .into_iter()
            .map(|d| {
                serde_json::json!({
                    "id": d.id,
                    "device_name": d.device_name,
                    "last_active_at": d.last_active_at,
                    "created_at": d.created_at,
                    "has_push": d.push_endpoint.is_some(),
                })
            })
            .collect(),
    ))
}

#[derive(Deserialize)]
pub struct RegisterDeviceRequest {
    #[serde(default)]
    pub device_name: Option<String>,
    #[serde(default)]
    pub push_endpoint: Option<String>,
    #[serde(default)]
    pub push_keys: Option<serde_json::Value>,
}

pub async fn register_device(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<RegisterDeviceRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let id = auth.require_user()?;
    let token_hash = req
        .push_endpoint
        .as_deref()
        .map(crate::util::sha256_hex);
    rimbun_db::q_admin::upsert_device(
        &state.db,
        id,
        req.device_name.as_deref(),
        token_hash.as_deref(),
        req.push_endpoint.as_deref(),
        req.push_keys.clone(),
    )
    .await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn revoke_device(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(device_id): Path<i64>,
) -> ApiResult<Json<serde_json::Value>> {
    let id = auth.require_user()?;
    rimbun_db::q_admin::revoke_device(&state.db, id, device_id).await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

// ---------------- Hapus akun & ekspor data ----------------

#[derive(Deserialize)]
pub struct DeleteAccountRequest {
    /// Pengguna harus mengetik username untuk konfirmasi kuat.
    pub confirm_username: String,
}

/// Permintaan hapus akun: status → deletion_pending (masa tenggang),
/// data dihapus oleh job admin setelah masa tenggang (lihat README).
pub async fn delete_account_request(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<DeleteAccountRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let id = auth.require_user()?;
    let user = q_users::find_by_id(&state.db, id)
        .await?
        .ok_or_else(|| ApiError::NotFound("tidak ditemukan".into()))?;

    if user.username != normalize_username(&req.confirm_username) {
        return Err(ApiError::BadRequest(
            "Konfirmasi tidak cocok. Ketik username Anda.".into(),
        ));
    }

    sqlx::query("UPDATE users SET status = 'deletion_pending', updated_at = now() WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;

    rimbun_db::q_admin::audit(
        &state.db,
        Some(id),
        "user.delete_requested",
        "user",
        &id.to_string(),
        None,
    )
    .await
    .ok();

    Ok(Json(serde_json::json!({
        "ok": true,
        "grace_days": 30,
        "message": "Permintaan penghapusan diterima. Akun akan dihapus setelah masa tenggang30 hari."
    })))
}

/// Ekspor data (JSON) — profil + pesan yang dikirim pengguna.
pub async fn export_data(
    State(state): State<AppState>,
    auth: AuthUser,
) -> ApiResult<Json<serde_json::Value>> {
    let id = auth.require_user()?;
    let user = q_users::find_by_id(&state.db, id)
        .await?
        .ok_or_else(|| ApiError::NotFound("tidak ditemukan".into()))?;

    let messages: Vec<(String, Option<String>, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT m.kind, m.body, m.created_at FROM messages m
         WHERE m.sender_id = $1 ORDER BY m.created_at",
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;

    let convs = rimbun_db::q_conv::list_user_conversations(&state.db, id).await?;

    Ok(Json(serde_json::json!({
        "exported_at": chrono::Utc::now(),
        "profile": {
            "username": user.username,
            "display_name": user.display_name,
            "bio": user.bio,
            "created_at": user.created_at,
        },
        "conversations": convs.iter().map(|(c, _)| serde_json::json!({
            "id": c.id, "type": c.conv_type, "title": c.title,
        })).collect::<Vec<_>>(),
        "messages_sent": messages.iter().map(|(k, b, at)| serde_json::json!({
            "kind": k, "body": b, "created_at": at,
        })).collect::<Vec<_>>(),
        "note": "Ekspor berisi data non-sensitif milik Anda sendiri."
    })))
}
