//! Rute percakapan: daftar, buat (pribadi/grup/komunitas), detail, anggota.

use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::routes::users::{contact_id_set, privacy_of, public_profile};
use crate::state::AppState;
use axum::extract::{Path, State};
use axum::Json;
use rimbun_db::{q_contacts, q_conv, q_users};
use rimbun_domain::*;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

// ---------------------------------------------------------------------------
// Helper penyusun DTO
// ---------------------------------------------------------------------------

/// Susun ConversationDto dari baris + data turunan.
pub fn build_dto(
    conv: &rimbun_db::ConversationRow,
    my_member: &rimbun_db::MemberRow,
    members: &[(rimbun_db::UserRow, rimbun_db::MemberRow)],
    last: Option<&rimbun_db::LastMessageInfo>,
    unread: u64,
    online: &HashSet<Uuid>,
    contacts: &HashSet<Uuid>,
    viewer: Uuid,
) -> ConversationDto {
    let member_count = members.len() as u64;

    let member_previews: Vec<MemberPreview> = members
        .iter()
        .take(MEMBER_PREVIEW_LIMIT)
        .map(|(u, m)| MemberPreview {
            user_id: u.id.to_string(),
            username: u.username.clone(),
            display_name: u.display_name.clone(),
            avatar_url: u.avatar_url.clone(),
            role: m.role.clone(),
            online: online.contains(&u.id),
        })
        .collect();

    // Chat pribadi: profil lawan bicara.
    let peer = if conv.conv_type == "private" {
        members
            .iter()
            .find(|(u, _)| u.id != viewer)
            .map(|(u, _)| {
                public_profile(u, online.contains(&u.id), Some(viewer), &privacy_of(u), contacts.contains(&u.id))
            })
    } else {
        None
    };

    let title = if conv.conv_type == "private" {
        peer.as_ref().map(|p| p.display_name.clone())
    } else {
        conv.title.clone()
    };
    let avatar = if conv.conv_type == "private" {
        peer.as_ref().and_then(|p| p.avatar_url.clone())
    } else {
        conv.avatar_url.clone()
    };

    let sender_name = last.and_then(|l| {
        l.sender_id
            .and_then(|sid| members.iter().find(|(u, _)| u.id == sid).map(|(u, _)| u.display_name.clone()))
    });

    ConversationDto {
        id: conv.id.to_string(),
        conv_type: conv.conv_type.clone(),
        title,
        avatar_url: avatar,
        description: conv.description.clone(),
        peer,
        members: member_previews,
        member_count,
        my_role: my_member.role.clone(),
        unread_count: unread,
        last_message: last.map(|l| MessagePreview {
            id: l.id.to_string(),
            kind: l.kind.clone(),
            body: if l.deleted_for_all { None } else { l.body.clone() },
            sender_name,
            created_at: l.created_at,
            deleted: l.deleted_for_all,
        }),
        last_message_at: last.map(|l| l.created_at).or(conv.last_message_at),
        pinned: my_member.pinned,
        archived: my_member.archived,
        muted_until: my_member.muted_until,
        parent_id: conv.parent_id.map(|p| p.to_string()),
        announcements_only: conv.announcements_only,
    }
}

/// Muat semua data yang dibutuhkan build_dto untuk SATU percakapan.
pub async fn load_dto(
    state: &AppState,
    conv: &rimbun_db::ConversationRow,
    viewer: Uuid,
) -> ApiResult<ConversationDto> {
    let my_member = q_conv::get_member(&state.db, conv.id, viewer)
        .await?
        .ok_or_else(|| ApiError::Forbidden("Bukan anggota percakapan ini".into()))?;

    let member_rows = q_conv::list_members(&state.db, conv.id).await?;
    let pairs: Vec<(rimbun_db::UserRow, rimbun_db::MemberRow)> = member_rows;

    let lasts = q_conv::last_messages(&state.db, &[conv.id]).await?;
    let last = lasts.get(&conv.id);
    let unread = q_conv::unread_count_for(&state.db, conv.id, viewer).await?;
    let online = state.hub.online_in_conv(conv.id);
    let contacts = contact_id_set(state, viewer).await?;

    Ok(build_dto(
        conv,
        &my_member,
        &pairs,
        last,
        unread,
        &online,
        &contacts,
        viewer,
    ))
}

// ---------------------------------------------------------------------------
// Daftar percakapan
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
pub struct ListQuery {
    #[serde(default)]
    pub include_archived: bool,
}

pub async fn list_conversations(
    State(state): State<AppState>,
    auth: AuthUser,
    axum::extract::Query(q): axum::extract::Query<ListQuery>,
) -> ApiResult<Json<Vec<ConversationDto>>> {
    let me = auth.require_user()?;
    let rows = q_conv::list_user_conversations(&state.db, me).await?;

    // Batch: anggota, pesan terakhir, belum dibaca.
    let conv_ids: Vec<Uuid> = rows.iter().map(|(c, _)| c.id).collect();
    let members = q_conv::members_for_convs(&state.db, &conv_ids).await?;
    let lasts = q_conv::last_messages(&state.db, &conv_ids).await?;
    let unreads = q_conv::unread_counts(&state.db, me, &conv_ids).await?;
    let online = state.hub.visible_online(me);
    let contacts = contact_id_set(&state, me).await?;

    // Kelompokkan anggota per percakapan.
    let mut by_conv: HashMap<Uuid, Vec<(rimbun_db::UserRow, rimbun_db::MemberRow)>> =
        HashMap::new();
    for (m, u) in members {
        by_conv.entry(m.conversation_id).or_default().push((u, m));
    }

    let mut out = Vec::with_capacity(rows.len());
    for (conv, my_member) in rows {
        if my_member.archived && !q.include_archived {
            continue;
        }
        let pairs = by_conv.remove(&conv.id).unwrap_or_default();
        let last = lasts.get(&conv.id);
        let unread = unreads.get(&conv.id).copied().unwrap_or(0);
        out.push(build_dto(
            &conv,
            &my_member,
            &pairs,
            last,
            unread,
            &online,
            &contacts,
            me,
        ));
    }
    Ok(Json(out))
}

pub async fn get_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<ConversationDetail>> {
    let me = auth.require_user()?;
    let conv = q_conv::get_conversation(&state.db, id).await?;
    let conversation = load_dto(&state, &conv, me).await?;
    let members_full = q_conv::list_members(&state.db, id)
        .await?
        .into_iter()
        .map(|(u, m)| MemberPreview {
            user_id: u.id.to_string(),
            username: u.username,
            display_name: u.display_name,
            avatar_url: u.avatar_url,
            role: m.role,
            online: state.hub.is_online(u.id),
        })
        .collect();

    Ok(Json(ConversationDetail {
        conversation,
        members_full,
        created_at: conv.created_at,
    }))
}

// ---------------------------------------------------------------------------
// Membuat percakapan
// ---------------------------------------------------------------------------

fn parse_usernames(v: &[String]) -> Vec<String> {
    v.iter()
        .map(|s| normalize_username(s))
        .filter(|s| !s.is_empty())
        .collect()
}

#[derive(Deserialize)]
pub struct CreatePrivateRequest {
    pub username: String,
    #[serde(default)]
    pub message: Option<String>,
}

pub async fn create_private(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreatePrivateRequest>,
) -> ApiResult<Json<ConversationDto>> {
    let me = auth.require_user()?;
    state
        .limiter
        .enforce(&format!("conv_create:{me}"), 30, std::time::Duration::from_secs(3600))
        .map_err(ApiError::TooManyRequests)?;

    let username = normalize_username(&req.username);
    let target = q_users::find_by_username(&state.db, &username)
        .await?
        .ok_or_else(|| ApiError::NotFound("Pengguna tidak ditemukan".into()))?;
    if target.id == me {
        return Err(ApiError::BadRequest("Tidak bisa mengobrol dengan diri sendiri.".into()));
    }
    if q_contacts::is_blocked_either(&state.db, me, target.id).await? {
        return Err(ApiError::Forbidden("Pengguna ini diblokir.".into()));
    }

    // Cek izin "siapa boleh mengirim pesan" milik target.
    let target_privacy = privacy_of(&target);
    if target_privacy.who_can_message == "contacts" && !q_contacts::are_contacts(&state.db, target.id, me).await? {
        return Err(ApiError::Forbidden(
            "Pengguna ini hanya menerima pesan dari kontaknya.".into(),
        ));
    }

    let conv = match q_conv::find_private(&state.db, me, target.id).await? {
        Some(c) => {
            // Pastikan langganan fanout aktif untuk kedua pihak.
            state.hub.subscribe_conv(me, c.id);
            state.hub.subscribe_conv(target.id, c.id);
            c
        }
        None => {
            let c = q_conv::insert_conversation(
                &state.db,
                q_conv::NewConversation {
                    conv_type: "private",
                    title: None,
                    avatar_url: None,
                    description: None,
                    parent_id: None,
                    created_by: me,
                    announcements_only: false,
                    members: vec![(me, "member"), (target.id, "member")],
                },
            )
            .await?;
            // Tandai saling kontak agar privasi "contacts" berlaku dua arah.
            q_contacts::upsert_contact(&state.db, me, target.id, "outgoing", None).await.ok();
            state.hub.subscribe_conv(me, c.id);
            state.hub.subscribe_conv(target.id, c.id);
            c
        }
    };

    let dto = load_dto(&state, &conv, me).await?;
    Ok(Json(dto))
}

#[derive(Deserialize)]
pub struct CreateGroupRequest {
    pub title: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub avatar_url: Option<String>,
    #[serde(default)]
    pub member_usernames: Vec<String>,
}

pub async fn create_group(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateGroupRequest>,
) -> ApiResult<Json<ConversationDto>> {
    let me = auth.require_user()?;
    state
        .limiter
        .enforce(&format!("conv_create:{me}"), 30, std::time::Duration::from_secs(3600))
        .map_err(ApiError::TooManyRequests)?;

    let title = validate_title(&req.title)
        .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;

    let mut members: Vec<(Uuid, &str)> = vec![(me, "owner")];
    for uname in parse_usernames(&req.member_usernames) {
        if let Some(u) = q_users::find_by_username(&state.db, &uname).await? {
            if u.id != me && !q_contacts::is_blocked_either(&state.db, me, u.id).await? {
                members.push((u.id, "member"));
            }
        }
    }

    let conv = q_conv::insert_conversation(
        &state.db,
        q_conv::NewConversation {
            conv_type: "group",
            title: Some(&title),
            avatar_url: req.avatar_url.as_deref(),
            description: req.description.as_deref(),
            parent_id: None,
            created_by: me,
            announcements_only: false,
            members,
        },
    )
    .await?;

    for (uid, _) in &members {
        state.hub.subscribe_conv(*uid, conv.id);
    }

    rimbun_db::q_admin::audit(
        &state.db,
        Some(me),
        "group.create",
        "conversation",
        &conv.id.to_string(),
        Some(serde_json::json!({ "title": title })),
    )
    .await
    .ok();

    let dto = load_dto(&state, &conv, me).await?;
    Ok(Json(dto))
}

#[derive(Deserialize)]
pub struct CreateCommunityRequest {
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
}

pub async fn create_community(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateCommunityRequest>,
) -> ApiResult<Json<ConversationDto>> {
    let me = auth.require_user()?;
    let name = validate_title(&req.name)
        .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;

    let conv = q_conv::insert_conversation(
        &state.db,
        q_conv::NewConversation {
            conv_type: "community",
            title: Some(&name),
            avatar_url: None,
            description: req.description.as_deref(),
            parent_id: None,
            created_by: me,
            announcements_only: false,
            members: vec![(me, "owner")],
        },
    )
    .await?;

    state.hub.subscribe_conv(me, conv.id);

    rimbun_db::q_admin::audit(
        &state.db,
        Some(me),
        "community.create",
        "conversation",
        &conv.id.to_string(),
        None,
    )
    .await
    .ok();

    let dto = load_dto(&state, &conv, me).await?;
    Ok(Json(dto))
}

#[derive(Deserialize)]
pub struct CommunityQuery {
    pub q: String,
}

pub async fn search_communities(
    State(state): State<AppState>,
    auth: AuthUser,
    axum::extract::Query(q): axum::extract::Query<CommunityQuery>,
) -> ApiResult<Json<Vec<ConversationDto>>> {
    let me = auth.require_user()?;
    let rows = q_conv::search_communities(&state.db, &q.q, 20).await?;
    let mut out = Vec::new();
    for conv in rows {
        // Hanya tampilkan bila publik atau saya anggota.
        if let Some(m) = q_conv::get_member(&state.db, conv.id, me).await? {
            out.push(load_dto(&state, &conv, me).await?);
            let _ = m;
        } else if conv.conv_type == "community" {
            // Komunitas publik: DTO tanpa keanggotaan (unread0, peran none).
            let fake_member = rimbun_db::MemberRow {
                conversation_id: conv.id,
                user_id: me,
                role: "none".into(),
                joined_at: conv.created_at,
                muted_until: None,
                pinned: false,
                archived: false,
                last_read_seq: 0,
                last_read_at: None,
            };
            out.push(build_dto(
                &conv,
                &fake_member,
                &[],
                None,
                0,
                &HashSet::new(),
                &HashSet::new(),
                me,
            ));
        }
    }
    Ok(Json(out))
}

// ---------------------------------------------------------------------------
// Anggota & pengaturan
// ---------------------------------------------------------------------------

/// Cek bahwa saya admin/owner percakapan.
async fn require_admin(state: &AppState, conv_id: Uuid, me: Uuid) -> ApiResult<rimbun_db::MemberRow> {
    let m = q_conv::get_member(&state.db, conv_id, me)
        .await?
        .ok_or_else(|| ApiError::Forbidden("Bukan anggota".into()))?;
    if !matches!(m.role.as_str(), "owner" | "admin") {
        return Err(ApiError::Forbidden("Hanya admin grup.".into()));
    }
    Ok(m)
}

pub async fn update_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<CreateGroupRequest>,
) -> ApiResult<Json<ConversationDto>> {
    let me = auth.require_user()?;
    require_admin(&state, id, me).await?;
    let title = validate_title(&req.title)
        .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;
    q_conv::update_conversation_meta(
        &state.db,
        id,
        Some(&title),
        req.avatar_url.as_deref(),
        req.description.as_deref(),
    )
    .await?;
    let conv = q_conv::get_conversation(&state.db, id).await?;
    Ok(Json(load_dto(&state, &conv, me).await?))
}

pub async fn leave_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let member = q_conv::get_member(&state.db, id, me)
        .await?
        .ok_or_else(|| ApiError::Forbidden("Bukan anggota".into()))?;

    let conv = q_conv::get_conversation(&state.db, id).await?;
    if conv.conv_type == "private" {
        return Err(ApiError::BadRequest(
            "Chat pribadi tidak bisa ditinggalkan — hapus percakapan.".into(),
        ));
    }
    if member.role == "owner" {
        // Owner terakhir tidak boleh keluar begitu saja.
        let admins = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM conversation_members
             WHERE conversation_id = $1 AND role IN ('owner','admin') AND user_id <> $2",
        )
        .bind(id)
        .bind(me)
        .fetch_one(&state.db)
        .await?;
        if admins == 0 {
            return Err(ApiError::BadRequest(
                "Pindahkan kepemilikan grup dulu sebelum keluar.".into(),
            ));
        }
    }

    q_conv::remove_member(&state.db, id, me).await?;
    rimbun_db::q_admin::audit(
        &state.db,
        Some(me),
        "group.leave",
        "conversation",
        &id.to_string(),
        None,
    )
    .await
    .ok();

    Ok(Json(serde_json::json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct AddMembersRequest {
    pub usernames: Vec<String>,
}

pub async fn add_members(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<AddMembersRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    require_admin(&state, id, me).await?;

    let conv = q_conv::get_conversation(&state.db, id).await?;
    if conv.conv_type == "private" {
        return Err(ApiError::BadRequest("Chat pribadi tidak bisa menambah anggota.".into()));
    }

    // Cek izin "siapa boleh menambah ke grup" milik tiap undangan.
    let mut added = 0;
    for uname in parse_usernames(&req.usernames) {
        if let Some(u) = q_users::find_by_username(&state.db, &uname).await? {
            if q_contacts::is_blocked_either(&state.db, me, u.id).await? {
                continue;
            }
            let privacy = privacy_of(&u);
            if privacy.who_can_add_groups == "nobody" {
                continue;
            }
            if privacy.who_can_add_groups == "contacts" && !q_contacts::are_contacts(&state.db, u.id, me).await? {
                continue;
            }
            q_conv::add_members(&state.db, id, &[(u.id, "member")]).await?;
            state.hub.subscribe_conv(u.id, id);
            added += 1;
        }
    }

    Ok(Json(serde_json::json!({ "ok": true, "added": added })))
}

pub async fn remove_member(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((id, user_id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    require_admin(&state, id, me).await?;

    let target = q_conv::get_member(&state.db, id, user_id)
        .await?
        .ok_or_else(|| ApiError::NotFound("Anggota tidak ditemukan".into()))?;
    if target.role == "owner" {
        return Err(ApiError::Forbidden("Kepala grup tidak bisa dikeluarkan.".into()));
    }
    q_conv::remove_member(&state.db, id, user_id).await?;
    rimbun_db::q_admin::audit(
        &state.db,
        Some(me),
        "group.remove_member",
        "conversation",
        &id.to_string(),
        Some(serde_json::json!({ "user": user_id })),
    )
    .await
    .ok();
    Ok(Json(serde_json::json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct RoleRequest {
    /// "member" | "moderator" | "admin"
    pub role: String,
}

pub async fn set_member_role(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((id, user_id)): Path<(Uuid, Uuid)>,
    Json(req): Json<RoleRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let my = require_admin(&state, id, me).await?;

    if !matches!(req.role.as_str(), "member" | "moderator" | "admin") {
        return Err(ApiError::BadRequest("role tidak dikenal".into()));
    }
    // Hanya owner yang boleh menetapkan admin.
    if req.role == "admin" && my.role != "owner" {
        return Err(ApiError::Forbidden("Hanya owner yang menetapkan admin.".into()));
    }
    if user_id == me && req.role != "owner" && my.role == "owner" {
        return Err(ApiError::BadRequest(
            "Owner tidak bisa diturunkan — pindahkan kepemilikan dulu.".into(),
        ));
    }

    q_conv::set_member_role(&state.db, id, user_id, &req.role).await?;
    rimbun_db::q_admin::audit(
        &state.db,
        Some(me),
        "group.set_role",
        "conversation",
        &id.to_string(),
        Some(serde_json::json!({ "user": user_id, "role": req.role })),
    )
    .await
    .ok();
    Ok(Json(serde_json::json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct MemberSettingsRequest {
    #[serde(default)]
    pub pinned: Option<bool>,
    #[serde(default)]
    pub archived: Option<bool>,
    /// null = tidak berubah; Some(null) = bisukan selamanya; Some(ts) = sampai waktu.
    #[serde(default)]
    pub muted_until: Option<Option<chrono::DateTime<chrono::Utc>>>,
}

pub async fn member_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<MemberSettingsRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    q_conv::update_member_flags(
        &state.db,
        id,
        me,
        req.pinned,
        req.archived,
        req.muted_until,
    )
    .await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}
