//! Endpoint publik: health, metrics, config, dan alur autentikasi.

use crate::auth::mint_session;
use crate::error::{ApiError, ApiResult};
use crate::state::{refresh_settings, AppState};
use crate::util::{mask_email, mask_phone, sha256_hex};
use axum::extract::{ConnectInfo, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::Json;
use rimbun_db::q_users::{self, NewUser};
use rimbun_domain::*;
use serde::Deserialize;
use std::net::SocketAddr;
use std::time::Duration;

// ---------------- Kesehatan & metrik ----------------

pub async fn health(State(state): State<AppState>) -> impl axum::response::IntoResponse {
    let db_ok = rimbun_db::healthcheck(&state.db).await;
    let body = serde_json::json!({
        "status": if db_ok { "ok" } else { "degraded" },
        "db": db_ok,
        "ws_connections": state.hub.connection_count(),
        "active_calls": state.calls.active_count(),
        "version": env!("CARGO_PKG_VERSION"),
    });
    let status = if db_ok { StatusCode::OK } else { StatusCode::SERVICE_UNAVAILABLE };
    (status, Json(body))
}

pub async fn metrics(State(state): State<AppState>) -> impl axum::response::IntoResponse {
    let m = &state.metrics;
    let text = format!(
        "# HELP rimbun_http_requests_total Total HTTP requests\n\
         # TYPE rimbun_http_requests_total counter\n\
         rimbun_http_requests_total {}\n\
         # HELP rimbun_messages_sent_total Messages accepted\n\
         # TYPE rimbun_messages_sent_total counter\n\
         rimbun_messages_sent_total {}\n\
         # HELP rimbun_ws_connections Current WebSocket connections\n\
         # TYPE rimbun_ws_connections gauge\n\
         rimbun_ws_connections {}\n\
         # HELP rimbun_calls_started_total Calls started\n\
         # TYPE rimbun_calls_started_total counter\n\
         rimbun_calls_started_total {}\n\
         # HELP rimbun_auth_attempts_total Auth attempts\n\
         # TYPE rimbun_auth_attempts_total counter\n\
         rimbun_auth_attempts_total {}\n",
        m.http_requests.load(std::sync::atomic::Ordering::Relaxed),
        m.messages_sent.load(std::sync::atomic::Ordering::Relaxed),
        state.hub.connection_count(),
        m.calls_started.load(std::sync::atomic::Ordering::Relaxed),
        m.auth_attempts.load(std::sync::atomic::Ordering::Relaxed),
    );
    (StatusCode::OK, [("content-type", "text/plain; version=0.0.4")], text)
}

/// Konfigurasi publik untuk front-end (tanpa secret).
pub async fn config(State(state): State<AppState>) -> ApiResult<Json<PublicConfig>> {
    let settings = state.settings.read().await.clone();
    Ok(Json(state.config.public_config(&settings)))
}

// ---------------- Cek username ----------------

#[derive(Deserialize)]
pub struct UsernameQuery {
    pub username: String,
}

pub async fn username_available(
    State(state): State<AppState>,
    Query(q): Query<UsernameQuery>,
) -> ApiResult<Json<serde_json::Value>> {
    let normalized = normalize_username(&q.username);

    // Format dulu (tanpa query DB).
    let settings = state.settings.read().await.clone();
    if let Err(e) = rimbun_domain::username::validate_username_with_extra(
        &normalized,
        &settings.banned_usernames,
    ) {
        return Ok(Json(serde_json::json!({
            "username": normalized,
            "available": false,
            "valid": false,
            "reason": e.message_id(),
        })));
    }

    let available = q_users::username_available(&state.db, &normalized).await?;
    Ok(Json(serde_json::json!({
        "username": normalized,
        "available": available,
        "valid": true,
        "reason": if available { serde_json::Value::Null } else { "username_taken".into() },
    })))
}

// ---------------- Login / sesi ----------------

#[derive(Deserialize)]
pub struct SessionRequest {
    /// Firebase ID token dari front-end.
    pub id_token: String,
}

#[derive(serde::Serialize)]
pub struct SessionResponse {
    pub token: String,
    /// Null bila pengguna belum membuat profil aplikasi.
    pub profile: Option<MeProfile>,
    pub pending: bool,
}

/// Tukar Firebase ID token → sesi aplikasi.
/// Bila belum ada profil, `pending = true` (hanya boleh POST /auth/profile).
pub async fn auth_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    addr: Option<ConnectInfo<SocketAddr>>,
    Json(req): Json<SessionRequest>,
) -> ApiResult<Json<SessionResponse>> {
    state.metrics.inc(&state.metrics.auth_attempts);

    let ip = crate::util::client_ip(&headers, addr.as_ref().map(|ConnectInfo(a)| a));
    state
        .limiter
        .enforce(&format!("session:{ip}"), 30, Duration::from_secs(300))
        .map_err(ApiError::TooManyRequests)?;

    let claims = crate::firebase::verify_id_token(&state, &req.id_token).await?;

    let existing = q_users::find_by_firebase_uid(&state.db, &claims.sub).await?;

    match existing {
        Some(user) => {
            rimbun_db::q_admin::login_allowed(&state.db, &user)
        .await?
        .map_err(ApiError::Conflict)?;
            q_users::touch_last_seen(&state.db, user.id).await?;
            let token = mint_session(
                &state.config.jwt_secret,
                &claims.sub,
                Some(user.id),
                false,
                &user.role,
                user.email_masked.clone(),
                user.phone_masked.clone(),
            )?;
            let profile = me_profile(&state, &user).await?;
            Ok(Json(SessionResponse {
                token,
                profile: Some(profile),
                pending: false,
            }))
        }
        None => {
            // Belum ada profil aplikasi → sesi pending.
            if !state.settings.read().await.signup_open {
                return Err(ApiError::Forbidden("Pendaftaran sedang ditutup.".into()));
            }
            let token = mint_session(
                &state.config.jwt_secret,
                &claims.sub,
                None,
                true,
                "user",
                claims.email.as_deref().map(mask_email),
                claims.phone_number.as_deref().map(mask_phone),
            )?;
            Ok(Json(SessionResponse {
                token,
                profile: None,
                pending: true,
            }))
        }
    }
}

#[derive(Deserialize)]
pub struct CreateProfileRequest {
    pub display_name: String,
    pub username: String,
    #[serde(default)]
    pub bio: Option<String>,
    #[serde(default)]
    pub avatar_url: Option<String>,
    #[serde(default)]
    pub language: Option<String>,
    /// Persetujuan aturan (wajib true).
    #[serde(default)]
    pub agreed: bool,
}

/// Buat profil aplikasi setelah Firebase login (sesi pending).
pub async fn create_profile(
    State(state): State<AppState>,
    auth: crate::auth::AuthUser,
    Json(req): Json<CreateProfileRequest>,
) -> ApiResult<Json<SessionResponse>> {
    if !auth.pending {
        return Err(ApiError::Conflict("Profil sudah dibuat.".into()));
    }
    if !req.agreed {
        return Err(ApiError::BadRequest(
            "Persetujuan aturan diperlukan.".into(),
        ));
    }

    let display_name = validate_display_name(&req.display_name)
        .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;
    let bio = validate_bio(req.bio.as_deref().unwrap_or(""))
        .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;
    let username = normalize_username(&req.username);

    let settings = state.settings.read().await.clone();
    rimbun_domain::username::validate_username_with_extra(&username, &settings.banned_usernames)
        .map_err(|e| match e {
            UsernameError::Reserved => ApiError::Conflict("username_taken".into()),
            other => ApiError::BadRequest(other.message_id().into()),
        })?;

    if !q_users::username_available(&state.db, &username).await? {
        return Err(ApiError::Conflict("username_taken".into()));
    }

    let registration_mode = rimbun_db::q_admin::registration_mode(&state.db).await?;
    if registration_mode == "closed" {
        return Err(ApiError::Forbidden("Pendaftaran sedang ditutup.".into()));
    }

    let user = q_users::insert_user(
        &state.db,
        NewUser {
            firebase_uid: &auth.firebase_uid,
            display_name: &display_name,
            username: &username,
            email_hash: None,
            email_masked: auth.email_masked.as_deref(),
            phone_hash: None,
            phone_masked: auth.phone_masked.as_deref(),
            avatar_url: req.avatar_url.as_deref(),
            bio: if bio.is_empty() { None } else { Some(bio.as_str()) },
            language: req.language.as_deref().unwrap_or("id"),
            role: if state.config.admin_usernames.contains(&username) {
                "admin"
            } else {
                "user"
            },
            privacy: serde_json::to_value(PrivacySettings::default()).unwrap_or_default(),
            notifications: serde_json::to_value(NotificationSettings::default()).unwrap_or_default(),
            appearance: serde_json::to_value(AppearanceSettings::default()).unwrap_or_default(),
            calls: serde_json::to_value(CallSettings::default()).unwrap_or_default(),
        },
    )
    .await?;

    // Simpan hash email/HP bila ada.
    if let Some(masked) = &auth.email_masked {
        // Email asli tidak disimpan — hanya hash dari masked tidak berguna;
        // hash dihitung saat login password memakai email yang dikirim klien.
        let _ = masked;
    }

    let token = mint_session(
        &state.config.jwt_secret,
        &auth.firebase_uid,
        Some(user.id),
        false,
        &user.role,
        user.email_masked.clone(),
        user.phone_masked.clone(),
    )?;
    let profile = me_profile(&state, &user).await?;
    Ok(Json(SessionResponse {
        token,
        profile: Some(profile),
        pending: false,
    }))
}

#[derive(Deserialize)]
pub struct PasswordLoginRequest {
    /// Username ATAU email.
    pub identifier: String,
    pub password: String,
}

/// Login alternatif username/email + kata sandi lokal (Argon2).
pub async fn password_login(
    State(state): State<AppState>,
    headers: HeaderMap,
    addr: Option<ConnectInfo<SocketAddr>>,
    Json(req): Json<PasswordLoginRequest>,
) -> ApiResult<Json<SessionResponse>> {
    state.metrics.inc(&state.metrics.auth_attempts);
    let ip = crate::util::client_ip(&headers, addr.as_ref().map(|ConnectInfo(a)| a));
    state
        .limiter
        .enforce(&format!("pwlogin:{ip}"), 10, Duration::from_secs(300))
        .map_err(ApiError::TooManyRequests)?;

    let ident = req.identifier.trim().to_lowercase();
    let user = if ident.contains('@') {
        // Cari lewat hash email (disimpan saat profile dibuat / ditambahkan).
        let hash = sha256_hex(&ident);
        sqlx::query_as::<_, rimbun_db::UserRow>(&format!(
            "SELECT {} FROM users WHERE email_hash = $1",
            q_users::user_cols()
        ))
        .bind(&hash)
        .fetch_optional(&state.db)
        .await?
    } else {
        q_users::find_by_username(&state.db, &ident).await?
    };

    let user = user.ok_or_else(|| ApiError::Unauthorized("Kata sandi salah.".into()))?;
    let hash = user
        .password_hash
        .as_deref()
        .ok_or_else(|| ApiError::Unauthorized("Akun ini belum memiliki kata sandi lokal.".into()))?;

    use argon2::password_hash::{PasswordHash, PasswordVerifier};
    let parsed =
        PasswordHash::new(hash).map_err(|_| ApiError::Internal("argon2 parse".into()))?;
    let ok = argon2::Argon2::default()
        .verify_password(req.password.as_bytes(), &parsed)
        .is_ok();
    if !ok {
        return Err(ApiError::Unauthorized("Kata sandi salah.".into()));
    }

    rimbun_db::q_admin::login_allowed(&state.db, &user)
        .await?
        .map_err(ApiError::Conflict)?;
    q_users::touch_last_seen(&state.db, user.id).await?;

    let token = mint_session(
        &state.config.jwt_secret,
        &user.firebase_uid,
        Some(user.id),
        false,
        &user.role,
        user.email_masked.clone(),
        user.phone_masked.clone(),
    )?;
    let profile = me_profile(&state, &user).await?;
    Ok(Json(SessionResponse {
        token,
        profile: Some(profile),
        pending: false,
    }))
}

#[derive(Deserialize)]
pub struct DevLoginRequest {
    /// Username profil yang ingin dibuat/dipakai (dev mode saja).
    pub username: String,
    #[serde(default)]
    pub display_name: Option<String>,
}

/// Login pengembangan — HANYA bila AUTH_DEV_MODE=true.
/// Memudahkan pengujian tanpa project Firebase.
pub async fn dev_login(
    State(state): State<AppState>,
    Json(req): Json<DevLoginRequest>,
) -> ApiResult<Json<SessionResponse>> {
    if !state.config.auth_dev_mode {
        return Err(ApiError::NotFound("Not found".into()));
    }
    state.metrics.inc(&state.metrics.auth_attempts);

    let username = normalize_username(&req.username);
    validate_username(&username)
        .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;

    let user = match q_users::find_by_username(&state.db, &username).await? {
        Some(u) => u,
        None => {
            let display_name = validate_display_name(
                req.display_name.as_deref().unwrap_or(&username),
            )
            .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;
            q_users::insert_user(
                &state.db,
                NewUser {
                    firebase_uid: &format!("dev:{username}"),
                    display_name: &display_name,
                    username: &username,
                    email_hash: None,
                    email_masked: None,
                    phone_hash: None,
                    phone_masked: None,
                    avatar_url: None,
                    bio: None,
                    language: "id",
                    role: if state.config.admin_usernames.contains(&username) || username == "admin"
                    {
                        "admin"
                    } else {
                        "user"
                    },
                    privacy: serde_json::to_value(PrivacySettings::default()).unwrap_or_default(),
                    notifications: serde_json::to_value(NotificationSettings::default())
                        .unwrap_or_default(),
                    appearance: serde_json::to_value(AppearanceSettings::default())
                        .unwrap_or_default(),
                    calls: serde_json::to_value(CallSettings::default()).unwrap_or_default(),
                },
            )
            .await?
        }
    };

    rimbun_db::q_admin::login_allowed(&state.db, &user)
        .await?
        .map_err(ApiError::Conflict)?;
    let token = mint_session(
        &state.config.jwt_secret,
        &user.firebase_uid,
        Some(user.id),
        false,
        &user.role,
        user.email_masked.clone(),
        user.phone_masked.clone(),
    )?;
    let profile = me_profile(&state, &user).await?;
    Ok(Json(SessionResponse {
        token,
        profile: Some(profile),
        pending: false,
    }))
}

// ---------------- Helper ----------------

/// Susun MeProfile dari baris user + cache status online.
pub async fn me_profile(state: &AppState, user: &rimbun_db::UserRow) -> ApiResult<MeProfile> {
    let privacy: PrivacySettings = serde_json::from_value(user.privacy_json.clone())
        .unwrap_or_default();
    let notifications: NotificationSettings = serde_json::from_value(user.notifications_json.clone())
        .unwrap_or_default();
    let appearance: AppearanceSettings = serde_json::from_value(user.appearance_json.clone())
        .unwrap_or_default();
    let calls: CallSettings =
        serde_json::from_value(user.calls_json.clone()).unwrap_or_default();

    let cooldown = user
        .username_changed_at
        .map(|at| {
            let next = at + chrono::Duration::seconds(rimbun_domain::USERNAME_CHANGE_COOLDOWN_SECS);
            (next - chrono::Utc::now()).num_seconds().max(0)
        })
        .unwrap_or(0);

    let unread_total = rimbun_db::q_users::unread_total(&state.db, user.id).await?;

    Ok(MeProfile {
        id: user.id.to_string(),
        firebase_uid: user.firebase_uid.clone(),
        username: user.username.clone(),
        display_name: user.display_name.clone(),
        avatar_url: user.avatar_url.clone(),
        bio: user.bio.clone(),
        email_masked: user.email_masked.clone(),
        phone_masked: user.phone_masked.clone(),
        language: user.language.clone(),
        theme: user.theme.clone(),
        role: user.role.clone(),
        privacy,
        notifications,
        appearance,
        calls,
        created_at: user.created_at,
        username_changed_at: user.username_changed_at,
        username_change_cooldown: cooldown,
        has_local_password: user.password_hash.is_some(),
        unread_total,
    })
}

/// Refresh cache pengaturan (dipanggil setelah admin mengubah).
pub async fn reload_settings(state: &AppState) -> ApiResult<()> {
    refresh_settings(state)
        .await
        .map_err(|e| {
            tracing::error!("refresh settings failed: {e:?}");
            ApiError::Internal("settings".into())
        })
}
