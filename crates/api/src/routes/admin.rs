//! Panel admin: statistik, moderasi, pengaturan, log audit, pembersihan.

use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::routes::users::public_profile;
use crate::state::AppState;
use axum::extract::{Path, Query, State};
use axum::Json;
use rimbun_db::{q_admin, q_msg, q_reports, q_users};
use rimbun_domain::*;
use serde::Deserialize;
use uuid::Uuid;

// ---------------------------------------------------------------------------
// Pemeriksaan role
// ---------------------------------------------------------------------------

pub async fn require_admin(state: &AppState, user_id: Uuid) -> ApiResult<String> {
    let user = q_users::find_by_id(&state.db, user_id)
        .await?
        .ok_or_else(|| ApiError::Unauthorized("tidak ditemukan".into()))?;
    match user.role.as_str() {
        "admin" | "moderator" => Ok(user.role.clone()),
        _ => {
            // Fallback: daftar admin usernames dari env (bootstrap admin).
            let is_env_admin = state
                .config
                .admin_usernames
                .iter()
                .any(|u| *u == user.username);
            if is_env_admin {
                q_users::set_role(&state.db, user_id, "admin").await.ok();
                return Ok("admin".into());
            }
            Err(ApiError::Forbidden("Akses admin diperlukan.".into()))
        }
    }
}

async fn require_full_admin(state: &AppState, user_id: Uuid) -> ApiResult<()> {
    let role = require_admin(state, user_id).await?;
    if role != "admin" {
        return Err(ApiError::Forbidden("Hanya admin penuh.".into()));
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Statistik
// ---------------------------------------------------------------------------

pub async fn stats(
    State(state): State<AppState>,
    auth: AuthUser,
) -> ApiResult<Json<serde_json::Value>> {
    require_admin(&state, auth.require_user()?).await?;
    let s = q_admin::admin_stats(&state.db).await?;
    let online = state.hub.online_count();
    let calls_active = state.calls.active_count();
    Ok(Json(serde_json::json!({
        "users_total": s.users_total,
        "users_active_24h": s.users_active_24h,
        "users_new_7d": s.users_new_7d,
        "conversations_total": s.conversations_total,
        "messages_total": s.messages_total,
        "messages_24h": s.messages_24h,
        "reports_open": s.reports_open,
        "calls_active": calls_active,
        "calls_total": s.calls_total,
        "online_now": online,
        "server_time": chrono::Utc::now(),
    })))
}

// ---------------------------------------------------------------------------
// Manajemen pengguna
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
pub struct AdminUsersQuery {
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default = "default_limit")]
    pub limit: i64,
}

fn default_limit() -> i64 {
    50
}

pub async fn admin_users(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<AdminUsersQuery>,
) -> ApiResult<Json<serde_json::Value>> {
    require_admin(&state, auth.require_user()?).await?;
    let rows = q_admin::admin_list_users(&state.db, q.q.as_deref(), q.limit.clamp(1, 100)).await?;
    let online = state.hub.online_all();

    let users: Vec<serde_json::Value> = rows
        .iter()
        .map(|u| {
            let privacy = serde_json::from_value(u.privacy_json.clone()).unwrap_or_default();
            let p = public_profile(u, online.contains(&u.id), None, &privacy, false);
            serde_json::json!({
                "profile": p,
                "role": u.role,
                "status": u.status,
                "email_masked": u.email_masked,
                "phone_masked": u.phone_masked,
                "moderation_status": u.moderation_status,
                "username_changed_at": u.username_changed_at,
                "created_at": u.created_at,
                "last_seen_at": u.last_seen_at,
                "has_local_password": u.password_hash.is_some(),
            })
        })
        .collect();

    Ok(Json(serde_json::json!({ "items": users, "limit": q.limit })))
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum AdminUserAction {
    SetStatus { status: String },
    SetRole { role: String },
    SetUsername { username: String },
    AddNote { note: String },
}

pub async fn admin_update_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
    Json(req): Json<AdminUserAction>,
) -> ApiResult<Json<serde_json::Value>> {
    let actor = auth.require_user()?;
    require_admin(&state, actor).await?;

    match req {
        AdminUserAction::SetStatus { status } => {
            if !matches!(
                status.as_str(),
                "active" | "warned" | "restricted" | "frozen" | "banned" | "deletion_pending"
            ) {
                return Err(ApiError::BadRequest("status tidak dikenal".into()));
            }
            q_admin::set_user_status(&state.db, user_id, &status).await?;
            audit(&state, actor, "admin.set_status", "user", &user_id, Some(&status)).await;
            Ok(Json(serde_json::json!({ "ok": true, "status": status })))
        }
        AdminUserAction::SetRole { role } => {
            require_full_admin(&state, actor).await?;
            if !matches!(role.as_str(), "user" | "moderator" | "admin") {
                return Err(ApiError::BadRequest("role tidak dikenal".into()));
            }
            q_users::set_role(&state.db, user_id, &role).await?;
            audit(&state, actor, "admin.set_role", "user", &user_id, Some(&role)).await;
            Ok(Json(serde_json::json!({ "ok": true, "role": role })))
        }
        AdminUserAction::SetUsername { username } => {
            require_full_admin(&state, actor).await?;
            let normalized = normalize_username(&username);
            let settings = state.settings.read().await.clone();
            rimbun_domain::username::validate_username_with_extra(
                &normalized,
                &settings.banned_usernames,
            )
            .map_err(|e| match e {
                UsernameError::Reserved => ApiError::Conflict("username_taken".into()),
                other => ApiError::BadRequest(other.message_id().into()),
            })?;
            q_users::admin_set_username(&state.db, user_id, &normalized).await?;
            audit(
                &state,
                actor,
                "admin.set_username",
                "user",
                &user_id,
                Some(&normalized),
            )
            .await;
            Ok(Json(serde_json::json!({ "ok": true, "username": normalized })))
        }
        AdminUserAction::AddNote { note } => {
            // Catatan admin disimpan sebagai log audit (users tidak punya kolom note).
            audit(&state, actor, "admin.add_note", "user", &user_id, Some(&note)).await;
            Ok(Json(serde_json::json!({ "ok": true })))
        }
    }
}

/// Hapus pengguna (GDPR): pesan dianonimkan, data pribadi dihapus.
pub async fn admin_delete_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
) -> ApiResult<Json<serde_json::Value>> {
    let actor = auth.require_user()?;
    require_full_admin(&state, actor).await?;

    let user = q_users::find_by_id(&state.db, user_id)
        .await?
        .ok_or_else(|| ApiError::NotFound("Pengguna tidak ditemukan".into()))?;

    q_admin::admin_delete_user(&state.db, &user.id.to_string()).await?;

    audit(
        &state,
        actor,
        "admin.delete_user",
        "user",
        &user_id,
        Some(&user.username),
    )
    .await;
    Ok(Json(serde_json::json!({ "ok": true })))
}

// ---------------------------------------------------------------------------
// Laporan & moderasi
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
pub struct ReportsQuery {
    #[serde(default = "default_status")]
    pub status: String,
    #[serde(default = "default_limit")]
    pub limit: i64,
}

fn default_status() -> String {
    "open".into()
}
fn default_limit() -> i64 {
    50
}

pub async fn admin_reports(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<ReportsQuery>,
) -> ApiResult<Json<serde_json::Value>> {
    require_admin(&state, auth.require_user()?).await?;
    let status = if q.status == "all" { None } else { Some(q.status.as_str()) };
    let rows = q_reports::list_reports(&state.db, status, q.limit.clamp(1, 100)).await?;

    let mut items = Vec::new();
    for r in rows {
        let reporter = q_users::find_by_id(&state.db, r.reporter_id).await?;
        // target mungkin UUID (user) atau username.
        let target_profile = match Uuid::parse_str(&r.target_id) {
            Ok(id) => q_users::find_by_id(&state.db, id).await?,
            Err(_) => q_users::find_by_username(&state.db, &r.target_id).await?,
        };

        items.push(serde_json::json!({
            "id": r.id,
            "reporter": reporter.as_ref().map(|u| serde_json::json!({
                "username": u.username, "display_name": u.display_name
            })),
            "target_type": r.target_type,
            "target_id": r.target_id,
            "target_user": target_profile.as_ref().map(|u| serde_json::json!({
                "username": u.username, "display_name": u.display_name, "status": u.status
            })),
            "reason": r.reason,
            "evidence": r.evidence,
            "status": r.status,
            "resolved_at": r.resolved_at,
            "created_at": r.created_at,
        }));
    }
    Ok(Json(serde_json::json!({ "items": items })))
}

#[derive(Deserialize)]
pub struct ResolveReportRequest {
    /// delete_content | warn_user | restrict_user | ban_user | dismiss
    pub action: String,
    #[serde(default)]
    pub note: Option<String>,
}

pub async fn admin_resolve_report(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<ResolveReportRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let actor = auth.require_user()?;
    require_admin(&state, actor).await?;

    let report = q_reports::find_report(&state.db, id).await?;
    if report.status != "open" {
        return Err(ApiError::Conflict("Laporan sudah diproses.".into()));
    }

    // Aksi nyata terhadap konten/pengguna.
    match req.action.as_str() {
        "delete_content" => {
            if report.target_type == "message" {
                if let Ok(mid) = Uuid::parse_str(&report.target_id) {
                    if let Ok(row) = q_msg::get_message(&state.db, mid).await {
                        let sender = row.sender_id.unwrap_or(actor);
                        let (_r, _) = q_msg::soft_delete_message(&state.db, mid, sender, true).await?;
                        state.hub.deliver_to_conv(
                            row.conversation_id,
                            &S2C::MessageDeleted {
                                message_id: mid.to_string(),
                                conversation_id: row.conversation_id.to_string(),
                                scope: "all".into(),
                                by: actor.to_string(),
                            },
                            None,
                        );
                    }
                }
            }
        }
        "warn_user" | "restrict_user" | "ban_user" => {
            if let Some(target_id) =
                resolve_target_user(&state, &report.target_type, &report.target_id).await?
            {
                let status = match req.action.as_str() {
                    "warn_user" => "warned",
                    "restrict_user" => "restricted",
                    _ => "banned",
                };
                q_admin::set_user_status(&state.db, target_id, status).await?;
            }
        }
        "dismiss" => {}
        other => return Err(ApiError::BadRequest(format!("action {other} tidak dikenal"))),
    }

    q_reports::resolve_report(&state.db, id, &req.action, actor).await?;
    audit(
        &state,
        actor,
        "admin.resolve_report",
        "report",
        &id,
        Some(&req.action),
    )
    .await;

    if let Some(note) = &req.note {
        audit(&state, actor, "admin.report_note", "report", &id, Some(note)).await;
    }

    Ok(Json(serde_json::json!({ "ok": true })))
}

/// Bawa target laporan menjadi user_id.
async fn resolve_target_user(
    state: &AppState,
    target_type: &str,
    target_id: &str,
) -> ApiResult<Option<Uuid>> {
    if target_type == "user" {
        if let Ok(id) = Uuid::parse_str(target_id) {
            return Ok(Some(id));
        }
        let u = q_users::find_by_username(&state.db, target_id)
            .await
            .ok()
            .flatten();
        return Ok(u.map(|x| x.id));
    }
    if target_type == "message" {
        if let Ok(mid) = Uuid::parse_str(target_id) {
            if let Ok(row) = q_msg::get_message(&state.db, mid).await {
                return Ok(row.sender_id);
            }
        }
    }
    Ok(None)
}

// ---------------------------------------------------------------------------
// Kata terlarang & username terlarang
// ---------------------------------------------------------------------------

pub async fn list_banned_words(
    State(state): State<AppState>,
    auth: AuthUser,
) -> ApiResult<Json<Vec<String>>> {
    require_admin(&state, auth.require_user()?).await?;
    let rows = q_admin::list_banned_words(&state.db).await?;
    Ok(Json(rows))
}

#[derive(Deserialize)]
pub struct WordRequest {
    pub word: String,
}

pub async fn add_banned_word(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<WordRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let actor = auth.require_user()?;
    require_full_admin(&state, actor).await?;
    let word = req.word.trim().to_lowercase();
    if word.is_empty() || word.len() > 64 {
        return Err(ApiError::BadRequest("Kata tidak valid.".into()));
    }
    q_admin::add_banned_word(&state.db, &word).await?;
    audit(&state, actor, "admin.add_banned_word", "word", &word, Some(&word)).await;
    let _ = crate::routes::public::reload_settings(&state).await;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn remove_banned_word(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(word): Path<String>,
) -> ApiResult<Json<serde_json::Value>> {
    let actor = auth.require_user()?;
    require_full_admin(&state, actor).await?;
    let word = word.trim().to_lowercase();
    q_admin::remove_banned_word(&state.db, &word).await?;
    audit(&state, actor, "admin.remove_banned_word", "word", &word, None).await;
    let _ = crate::routes::public::reload_settings(&state).await;
    Ok(Json(serde_json::json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct BannedUsernameRequest {
    pub username: String,
    #[serde(default)]
    pub days: Option<i64>,
}

pub async fn add_banned_username(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<BannedUsernameRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let actor = auth.require_user()?;
    require_full_admin(&state, actor).await?;
    let normalized = normalize_username(&req.username);
    q_admin::add_banned_username(&state.db, &normalized, req.days.unwrap_or(30)).await?;
    audit(
        &state,
        actor,
        "admin.add_banned_username",
        "username",
        &normalized,
        None,
    )
    .await;
    let _ = crate::routes::public::reload_settings(&state).await;
    Ok(Json(serde_json::json!({ "ok": true })))
}

// ---------------------------------------------------------------------------
// Pengaturan aplikasi & mode pemeliharaan
// ---------------------------------------------------------------------------

pub async fn get_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> ApiResult<Json<AppSettingsDto>> {
    require_admin(&state, auth.require_user()?).await?;
    let s = state.settings.read().await.clone();
    Ok(Json(s))
}

pub async fn update_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<AppSettingsDto>,
) -> ApiResult<Json<AppSettingsDto>> {
    let actor = auth.require_user()?;
    require_full_admin(&state, actor).await?;
    let updated = q_admin::save_settings(&state.db, &req).await?;
    audit(
        &state,
        actor,
        "admin.update_settings",
        "settings",
        "app",
        Some(&serde_json::to_value(&updated).unwrap_or_default()),
    )
    .await;
    let _ = crate::routes::public::reload_settings(&state).await;
    Ok(Json(updated))
}

#[derive(Deserialize)]
pub struct MaintenanceRequest {
    pub enabled: bool,
    #[serde(default)]
    pub message: Option<String>,
}

pub async fn set_maintenance(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<MaintenanceRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let actor = auth.require_user()?;
    require_full_admin(&state, actor).await?;

    let mut settings = state.settings.read().await.clone();
    settings.maintenance_mode = req.enabled;
    if let Some(m) = &req.message {
        settings.maintenance_message = m.clone();
    }
    let updated = q_admin::save_settings(&state.db, &settings).await?;
    *state.settings.write().await = updated.clone();

    audit(
        &state,
        actor,
        if req.enabled {
            "admin.maintenance_on"
        } else {
            "admin.maintenance_off"
        },
        "settings",
        "app",
        None,
    )
    .await;

    // Kabarkan ke semua koneksi aktif.
    state.hub.broadcast(&S2C::System {
        message: if req.enabled {
            updated
                .maintenance_message
                .clone()
                .unwrap_or_else(|| "Aplikasi sedang dalam perawatan.".into())
        } else {
            "Perawatan selesai. Selamat datang kembali!".into()
        },
    });

    Ok(Json(serde_json::json!({
        "ok": true,
        "maintenance_mode": updated.maintenance_mode,
        "message": updated.maintenance_message,
    })))
}

// ---------------------------------------------------------------------------
// Log audit
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
pub struct AuditQuery {
    #[serde(default)]
    pub action: Option<String>,
    #[serde(default = "default_limit2")]
    pub limit: i64,
}

fn default_limit2() -> i64 {
    100
}

pub async fn admin_audit(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<AuditQuery>,
) -> ApiResult<Json<Vec<serde_json::Value>>> {
    require_admin(&state, auth.require_user()?).await?;
    let rows = q_admin::audit_list(&state.db, q.limit.clamp(1, 500)).await?;
    let rows: Vec<_> = rows
        .into_iter()
        .filter(|a| match &q.action {
            Some(f) => a.action.contains(f.as_str()),
            None => true,
        })
        .collect();

    Ok(Json(
        rows.into_iter()
            .map(|a| {
                serde_json::json!({
                    "id": a.id,
                    "actor": a.actor_id.map(|x| x.to_string()),
                    "action": a.action,
                    "target_type": a.target_type,
                    "target_id": a.target_id,
                    "detail": a.meta,
                    "created_at": a.created_at,
                })
            })
            .collect(),
    ))
}

// ---------------------------------------------------------------------------
// Pembersihan data (sesuai kebijakan retensi)
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
pub struct CleanupRequest {
    /// old_messages | expired_calls | expired_sessions
    pub r#type: String,
}

pub async fn admin_cleanup(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CleanupRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let actor = auth.require_user()?;
    require_full_admin(&state, actor).await?;

    let result = match req.r#type.as_str() {
        "old_messages" => {
            let before = chrono::Utc::now() - chrono::Duration::days(90);
            q_admin::purge_old_messages(&state.db, before).await?
        }
        "expired_calls" => q_admin::purge_calls(&state.db).await?,
        "expired_sessions" => q_admin::purge_expired_sessions(&state.db).await?,
        other => return Err(ApiError::BadRequest(format!("type {other} tidak dikenal"))),
    };

    audit(
        &state,
        actor,
        "admin.cleanup",
        "system",
        &req.r#type,
        Some(&result.to_string()),
    )
    .await;

    Ok(Json(serde_json::json!({
        "ok": true,
        "purged": result,
        "type": req.r#type,
    })))
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

async fn audit(
    state: &AppState,
    actor: Uuid,
    action: &str,
    target_type: &str,
    target_id: impl std::fmt::Display,
    detail: Option<&str>,
) {
    let d = detail.map(|s| serde_json::json!({ "note": s }));
    q_admin::audit(&state.db, Some(actor), action, target_type, &target_id.to_string(), d)
        .await
        .ok();
}

/// Dipakai handler lain untuk mengecek role cepat.
pub async fn is_admin(state: &AppState, user_id: Uuid) -> bool {
    require_admin(state, user_id).await.is_ok()
}
