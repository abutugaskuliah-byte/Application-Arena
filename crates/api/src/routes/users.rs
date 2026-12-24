//! Pencarian pengguna, profil publik, kontak, blokir, laporan.

use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::state::AppState;
use axum::extract::{Path, Query, State};
use axum::Json;
use rimbun_db::{q_contacts, q_users};
use rimbun_domain::*;
use serde::Deserialize;
use std::time::Duration;
use uuid::Uuid;

/// Susun PublicProfile sesuai privasi pemilik (`viewer` = pengguna yang melihat).
/// `is_contact` = apakah viewer tersimpan di kontak pemilik profil.
pub fn public_profile(
    u: &rimbun_db::UserRow,
    online: bool,
    viewer: Option<Uuid>,
    privacy: &PrivacySettings,
    is_contact: bool,
) -> PublicProfile {
    let is_self = viewer == Some(u.id);

    let show_avatar = is_self
        || match privacy.avatar_visibility.as_str() {
            "everyone" => true,
            "contacts" => is_contact,
            _ => false,
        };
    let show_bio = is_self
        || match privacy.bio_visibility.as_str() {
            "everyone" => true,
            "contacts" => is_contact,
            _ => false,
        };
    let show_last_seen = is_self || privacy.last_seen;
    let show_online = is_self || privacy.online;

    PublicProfile {
        id: u.id.to_string(),
        username: u.username.clone(),
        display_name: u.display_name.clone(),
        avatar_url: if show_avatar { u.avatar_url.clone() } else { None },
        bio: if show_bio { u.bio.clone() } else { None },
        status: u.moderation_status.clone(),
        last_seen: if show_last_seen { u.last_seen_at } else { None },
        online: show_online && online,
    }
}

pub fn privacy_of(u: &rimbun_db::UserRow) -> PrivacySettings {
    serde_json::from_value(u.privacy_json.clone()).unwrap_or_default()
}

/// Set ID pengguna yang tersimpan sebagai kontak diterima milik `me`.
pub async fn contact_id_set(state: &AppState, me: Uuid) -> ApiResult<std::collections::HashSet<Uuid>> {
    let rows: Vec<Uuid> = sqlx::query_scalar(
        "SELECT contact_id FROM contacts WHERE owner_id = $1 AND state = 'accepted'",
    )
    .bind(me)
    .fetch_all(&state.db)
    .await?;
    Ok(rows.into_iter().collect())
}

// ---------------- Pencarian ----------------

#[derive(Deserialize)]
pub struct SearchQuery {
    pub q: String,
}

pub async fn search_users(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<SearchQuery>,
) -> ApiResult<Json<UserSearchResult>> {
    let viewer = auth.require_user()?;
    let query = q.q.trim();
    if query.is_empty() {
        return Ok(Json(UserSearchResult {
            exact: vec![],
            by_name: vec![],
        }));
    }

    let rows = q_users::search(&state.db, query, 25).await?;
    let online = state.hub.visible_online(viewer);
    let contacts = contact_id_set(&state, viewer).await?;

    let mut exact = Vec::new();
    let mut by_name = Vec::new();
    for u in rows {
        let p = public_profile(
            &u,
            online.contains(&u.id),
            Some(viewer),
            &privacy_of(&u),
            contacts.contains(&u.id),
        );
        if p.username.eq_ignore_ascii_case(query.trim_start_matches('@')) {
            exact.push(p);
        } else {
            by_name.push(p);
        }
    }
    Ok(Json(UserSearchResult { exact, by_name }))
}

pub async fn get_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(username): Path<String>,
) -> ApiResult<Json<PublicProfile>> {
    let viewer = auth.require_user()?;
    let user = q_users::find_by_username(&state.db, &username)
        .await?
        .ok_or_else(|| ApiError::NotFound("Pengguna tidak ditemukan".into()))?;
    let online = state.hub.is_online(user.id);
    let is_contact =
        q_contacts::are_contacts(&state.db, viewer, user.id).await?;
    Ok(Json(public_profile(
        &user,
        online,
        Some(viewer),
        &privacy_of(&user),
        is_contact,
    )))
}

// ---------------- Blokir ----------------

pub async fn block_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(username): Path<String>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let target = q_users::find_by_username(&state.db, &username)
        .await?
        .ok_or_else(|| ApiError::NotFound("Pengguna tidak ditemukan".into()))?;
    if target.id == me {
        return Err(ApiError::BadRequest("Tidak bisa memblokir diri sendiri.".into()));
    }
    q_contacts::add_block(&state.db, me, target.id).await?;
    rimbun_db::q_admin::audit(
        &state.db,
        Some(me),
        "user.block",
        "user",
        &target.id.to_string(),
        None,
    )
    .await
    .ok();
    Ok(Json(serde_json::json!({ "ok": true, "blocked": true })))
}

pub async fn unblock_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(username): Path<String>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let target = q_users::find_by_username(&state.db, &username)
        .await?
        .ok_or_else(|| ApiError::NotFound("Pengguna tidak ditemukan".into()))?;
    q_contacts::remove_block(&state.db, me, target.id).await?;
    Ok(Json(serde_json::json!({ "ok": true, "blocked": false })))
}

pub async fn list_blocks(
    State(state): State<AppState>,
    auth: AuthUser,
) -> ApiResult<Json<Vec<PublicProfile>>> {
    let me = auth.require_user()?;
    let rows = q_contacts::list_blocks(&state.db, me).await?;
    let online = state.hub.visible_online(me);
    Ok(Json(
        rows.iter()
            .map(|u| {
                public_profile(u, online.contains(&u.id), Some(me), &privacy_of(u), false)
            })
            .collect(),
    ))
}

// ---------------- Laporan ----------------

#[derive(Deserialize)]
pub struct ReportRequest {
    pub target_type: String,
    pub target_id: String,
    pub reason: String,
    #[serde(default)]
    pub evidence: Option<serde_json::Value>,
}

pub async fn report_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(username): Path<String>,
    Json(mut req): Json<ReportRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    // Untuk target user, target_id diambil dari username di URL.
    if req.target_type == "user" {
        let target = q_users::find_by_username(&state.db, &username)
            .await?
            .ok_or_else(|| ApiError::NotFound("Pengguna tidak ditemukan".into()))?;
        req.target_id = target.id.to_string();
    }
    report_internal(state, auth, req).await.map(Json)
}

async fn report_internal(
    state: AppState,
    auth: AuthUser,
    req: ReportRequest,
) -> ApiResult<serde_json::Value> {
    let me = auth.require_user()?;
    state
        .limiter
        .enforce(&format!("report:{me}"), 10, Duration::from_secs(3600))
        .map_err(ApiError::TooManyRequests)?;

    let reason = validate_report_reason(&req.reason)
        .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;

    let allowed = ["user", "message", "group", "community", "avatar", "call"];
    if !allowed.contains(&req.target_type.as_str()) {
        return Err(ApiError::BadRequest("target_type tidak dikenal".into()));
    }

    let report = rimbun_db::q_reports::insert_report(
        &state.db,
        me,
        &req.target_type,
        &req.target_id,
        &reason,
        req.evidence.clone(),
    )
    .await?;

    rimbun_db::q_admin::audit(
        &state.db,
        Some(me),
        "report.create",
        &req.target_type,
        &req.target_id,
        Some(serde_json::json!({ "report_id": report.id })),
    )
    .await
    .ok();

    Ok(serde_json::json!({ "ok": true, "id": report.id }))
}

// ---------------- Kontak ----------------

pub async fn list_contacts(
    State(state): State<AppState>,
    auth: AuthUser,
) -> ApiResult<Json<Vec<ContactEntry>>> {
    let me = auth.require_user()?;
    let rows = q_contacts::list_contacts(&state.db, me).await?;
    let online = state.hub.visible_online(me);
    let mut out = Vec::with_capacity(rows.len());
    for (u, c) in rows {
        out.push(ContactEntry {
            profile: public_profile(&u, online.contains(&u.id), Some(me), &privacy_of(&u), true),
            nickname: c.nickname,
            favorite: c.favorite,
            blocked: false,
            state: c.state,
        });
    }
    Ok(Json(out))
}

#[derive(Deserialize, Default)]
pub struct AddContactRequest {
    #[serde(default)]
    pub nickname: Option<String>,
}

pub async fn add_contact(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(username): Path<String>,
    Json(req): Json<AddContactRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let target = q_users::find_by_username(&state.db, &username)
        .await?
        .ok_or_else(|| ApiError::NotFound("Pengguna tidak ditemukan".into()))?;
    if target.id == me {
        return Err(ApiError::BadRequest("Tidak bisa menambah diri sendiri.".into()));
    }
    if q_contacts::is_blocked_either(&state.db, me, target.id).await? {
        return Err(ApiError::Forbidden("Pengguna ini diblokir.".into()));
    }

    // Bila dia sudah menambah saya → langsung accepted dua arah.
    let mutual = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM contacts WHERE owner_id = $1 AND contact_id = $2
                       AND state = 'accepted')",
    )
    .bind(target.id)
    .bind(me)
    .fetch_one(&state.db)
    .await?;

    let state_str = if mutual { "accepted" } else { "outgoing" };
    q_contacts::upsert_contact(&state.db, me, target.id, state_str, req.nickname.as_deref())
        .await?;
    if mutual {
        q_contacts::upsert_contact(&state.db, target.id, me, "accepted", None).await?;
    }

    Ok(Json(serde_json::json!({ "ok": true, "state": state_str })))
}

pub async fn accept_contact(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(username): Path<String>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let target = q_users::find_by_username(&state.db, &username)
        .await?
        .ok_or_else(|| ApiError::NotFound("Pengguna tidak ditemukan".into()))?;
    q_contacts::accept_contact(&state.db, me, target.id).await?;
    Ok(Json(serde_json::json!({ "ok": true, "state": "accepted" })))
}

pub async fn remove_contact(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(username): Path<String>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let target = q_users::find_by_username(&state.db, &username)
        .await?
        .ok_or_else(|| ApiError::NotFound("Pengguna tidak ditemukan".into()))?;
    q_contacts::remove_contact(&state.db, me, target.id).await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct FavoriteRequest {
    pub favorite: bool,
}

pub async fn set_favorite(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(username): Path<String>,
    Json(req): Json<FavoriteRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let target = q_users::find_by_username(&state.db, &username)
        .await?
        .ok_or_else(|| ApiError::NotFound("Pengguna tidak ditemukan".into()))?;
    q_contacts::set_favorite(&state.db, me, target.id, req.favorite).await?;
    Ok(Json(serde_json::json!({ "ok": true, "favorite": req.favorite })))
}
