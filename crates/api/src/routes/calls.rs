//! Panggilan: 1:1 & grup via LiveKit (token dari backend), lifecycle registry.
//! Inti logika dipakai REST dan WebSocket (ws.rs) agar perilaku sama.

use crate::error::{ApiError, ApiResult};
use crate::routes::users::{contact_id_set, public_profile};
use crate::state::AppState;
use rimbun_db::{q_calls, q_conv, q_msg, q_users};
use rimbun_domain::*;
use std::collections::HashSet;
use std::time::Duration;
use uuid::Uuid;

// ---------------------------------------------------------------------------
// DTO & token
// ---------------------------------------------------------------------------

/// Bangun CallDto dari baris DB.
pub async fn call_dto(state: &AppState, row: &rimbun_db::CallRow, viewer: Uuid) -> ApiResult<CallDto> {
    let members = q_conv::list_members(&state.db, row.conversation_id).await?;
    let invited: Vec<String> = members.iter().map(|(u, _)| u.id.to_string()).collect();

    let token = if matches!(row.status.as_str(), "ringing" | "active") {
        mint_token(state, row, viewer).await?
    } else {
        None
    };

    let kind = match row.call_type.as_str() {
        t if t.contains("audio") => "audio".to_string(),
        t if t.contains("video") => "video".to_string(),
        other => other.to_string(),
    };

    Ok(CallDto {
        id: row.id.to_string(),
        conversation_id: row.conversation_id.to_string(),
        caller_id: row.started_by.unwrap_or_default().to_string(),
        status: row.status.clone(),
        kind,
        livekit_room: row.room.clone().unwrap_or_default(),
        ice_servers: state.config.ice.to_dto(),
        started_at: row.started_at,
        answered_at: None,
        ended_at: row.ended_at,
        end_reason: None,
        invited_user_ids: invited,
        token,
    })
}

/// Mencetak token LiveKit bila konfigurasi tersedia; None bila tidak.
async fn mint_token(
    state: &AppState,
    row: &rimbun_db::CallRow,
    user: Uuid,
) -> ApiResult<Option<String>> {
    let Some(cfg) = state.config.livekit.as_ref() else {
        return Ok(None);
    };
    let display_name = q_users::find_by_id(&state.db, user)
        .await?
        .map(|u| u.username)
        .unwrap_or_else(|| user.to_string());
    let video = row.call_type.contains("video");
    let room = row
        .room
        .clone()
        .unwrap_or_else(|| format!("rimbun-{}", row.id));
    rimbun_calls::livekit::mint_room_token(cfg, &room, &user.to_string(), &display_name, video, 3600)
        .map(Some)
        .map_err(|e| ApiError::Internal(format!("livekit token: {e}")))
}

// ---------------------------------------------------------------------------
// Inti logika — dipanggil REST handler DAN WebSocket
// ---------------------------------------------------------------------------

/// Mulai panggilan baru (atau kembalikan yang masih aktif).
pub async fn create_call_for(
    state: &AppState,
    me: Uuid,
    conv_id: Uuid,
    kind: &str,
) -> ApiResult<CallDto> {
    state
        .limiter
        .enforce(&format!("call_create:{me}"), 20, Duration::from_secs(3600))
        .map_err(ApiError::TooManyRequests)?;

    let member = q_conv::get_member(&state.db, conv_id, me)
        .await?
        .ok_or_else(|| ApiError::Forbidden("Bukan anggota percakapan ini".into()))?;
    if member.role == "none" {
        return Err(ApiError::Forbidden("Bukan anggota".into()));
    }
    if !matches!(kind, "audio" | "video" | "screen") {
        return Err(ApiError::BadRequest("kind harus audio|video|screen".into()));
    }

    if let Some(existing) = q_calls::active_in_conversation(&state.db, conv_id).await? {
        return call_dto(state, &existing, me).await;
    }

    let room = format!("rimbun-{}", Uuid::new_v4());
    let row = q_calls::create_call(&state.db, conv_id, me, kind, Some(&room)).await?;
    q_calls::add_participant(&state.db, row.id, me, true).await?;
    state.calls.create(row.id, conv_id, me, None, kind);
    state.metrics.inc(&state.metrics.calls_started);

    let dto = call_dto(state, &row, me).await?;
    broadcast_call(state, &row, "call.invited", &dto, me).await;

    rimbun_db::q_admin::audit(
        &state.db,
        Some(me),
        "call.create",
        "call",
        &row.id.to_string(),
        Some(serde_json::json!({ "conversation_id": conv_id, "kind": kind })),
    )
    .await
    .ok();

    Ok(dto)
}

/// Jawab panggilan: accept → active; reject/busy → rejected.
pub async fn answer_call_for(
    state: &AppState,
    me: Uuid,
    call_id: Uuid,
    accept: bool,
    decision: &str,
) -> ApiResult<CallDto> {
    let row = q_calls::get_call(&state.db, call_id).await?;
    let members = q_conv::list_members(&state.db, row.conversation_id).await?;
    if !members.iter().any(|(u, _)| u.id == me) {
        return Err(ApiError::Forbidden("Anda tidak diundang ke panggilan ini.".into()));
    }
    if matches!(row.status.as_str(), "completed" | "rejected" | "missed" | "failed") {
        return Err(ApiError::Gone("Panggilan sudah berakhir.".into()));
    }

    let event;
    if accept {
        let _ = state.calls.accept(call_id, me);
        if row.status == "ringing" {
            q_calls::set_call_status(&state.db, call_id, "active", false).await?;
        }
        q_calls::add_participant(&state.db, call_id, me, true).await?;
        event = "call.accepted";
    } else {
        let _ = state.calls.end(call_id);
        q_calls::set_call_status(&state.db, call_id, "rejected", true).await?;
        event = "call.rejected";
    }

    let updated = q_calls::get_call(&state.db, call_id).await?;
    let dto = call_dto(state, &updated, me).await?;
    broadcast_call(state, &updated, event, &dto, me).await;
    insert_call_system_message(state, &updated, me, if accept { "accepted" } else { "rejected" })
        .await;

    Ok(dto)
}

/// Gabung panggilan (untuk peserta yang menerima setelah berdering).
pub async fn join_call_for(state: &AppState, me: Uuid, call_id: Uuid) -> ApiResult<CallDto> {
    let row = q_calls::get_call(&state.db, call_id).await?;
    if !matches!(row.status.as_str(), "ringing" | "active") {
        return Err(ApiError::Gone("Panggilan sudah berakhir.".into()));
    }
    let members = q_conv::list_members(&state.db, row.conversation_id).await?;
    if !members.iter().any(|(u, _)| u.id == me) {
        return Err(ApiError::Forbidden("Anda tidak diundang ke panggilan ini.".into()));
    }

    q_calls::add_participant(&state.db, call_id, me, true).await?;
    let _ = state.calls.join(call_id, me);

    let dto = call_dto(state, &row, me).await?;
    for (u, _m) in &members {
        state.hub.deliver_to_user(
            u.id,
            &S2C::CallParticipantUpdate {
                call_id: call_id.to_string(),
                user_id: me.to_string(),
                muted: false,
                camera_off: false,
                joined: true,
                left: false,
            },
        );
    }
    Ok(dto)
}

/// Peserta keluar. Chat pribadi → panggilan selesai; grup → update peserta.
pub async fn leave_call_for(state: &AppState, me: Uuid, call_id: Uuid) -> ApiResult<()> {
    let row = q_calls::get_call(&state.db, call_id).await?;
    q_calls::add_participant(&state.db, call_id, me, false).await?;
    let _ = state.calls.leave(call_id, me);

    let conv = q_conv::get_conversation(&state.db, row.conversation_id).await?;
    let still_joined = q_calls::count_joined(&state.db, call_id).await?;

    if conv.conv_type == "private" && still_joined <= 1 {
        end_call_for(state, me, call_id, "completed", "left").await?;
    } else {
        for (u, _m) in q_conv::list_members(&state.db, row.conversation_id).await? {
            state.hub.deliver_to_user(
                u.id,
                &S2C::CallParticipantUpdate {
                    call_id: call_id.to_string(),
                    user_id: me.to_string(),
                    muted: false,
                    camera_off: false,
                    joined: false,
                    left: true,
                },
            );
        }
    }
    Ok(())
}

/// Akhiri panggilan (status `completed`).
pub async fn end_call_for(
    state: &AppState,
    me: Uuid,
    call_id: Uuid,
    status: &str,
    reason: &str,
) -> ApiResult<CallDto> {
    let row = q_calls::get_call(&state.db, call_id).await?;
    if matches!(row.status.as_str(), "completed" | "rejected" | "missed" | "failed") {
        return call_dto(state, &row, me).await; // sudah selesai — idempoten
    }

    // Grup: hanya pembuat / admin grup yang boleh mengakhiri untuk semua.
    let conv = q_conv::get_conversation(&state.db, row.conversation_id).await?;
    if conv.conv_type != "private" {
        let member = q_conv::get_member(&state.db, row.conversation_id, me).await?;
        let role = member.map(|m| m.role).unwrap_or_default();
        let is_caller = row.started_by == Some(me);
        if !is_caller && !matches!(role.as_str(), "owner" | "admin" | "moderator") {
            return Err(ApiError::Forbidden(
                "Hanya pembuat panggilan/admin grup yang bisa mengakhiri panggilan grup.".into(),
            ));
        }
    }

    let _ = state.calls.end(call_id);
    q_calls::set_call_status(&state.db, call_id, status, true).await?;

    let updated = q_calls::get_call(&state.db, call_id).await?;
    let dto = call_dto(state, &updated, me).await?;
    broadcast_call(state, &updated, "call.ended", &dto, me).await;
    insert_call_system_message(state, &row, me, reason).await;

    rimbun_db::q_admin::audit(
        &state.db,
        Some(me),
        "call.end",
        "call",
        &call_id.to_string(),
        Some(serde_json::json!({ "reason": reason })),
    )
    .await
    .ok();

    Ok(dto)
}

/// Update flag mikrofon/kamera peserta + siarkan.
pub async fn participant_flags_for(
    state: &AppState,
    me: Uuid,
    call_id: Uuid,
    muted: bool,
    camera_off: bool,
) -> ApiResult<()> {
    let row = q_calls::get_call(&state.db, call_id).await?;
    if !matches!(row.status.as_str(), "ringing" | "active") {
        return Err(ApiError::Gone("Panggilan sudah berakhir.".into()));
    }
    q_calls::update_participant_flags(&state.db, call_id, me, muted, camera_off).await?;
    for (u, _m) in q_conv::list_members(&state.db, row.conversation_id).await? {
        state.hub.deliver_to_user(
            u.id,
            &S2C::CallParticipantUpdate {
                call_id: call_id.to_string(),
                user_id: me.to_string(),
                muted,
                camera_off,
                joined: false,
                left: false,
            },
        );
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Broadcasting helper
// ---------------------------------------------------------------------------

async fn broadcast_call(
    state: &AppState,
    row: &rimbun_db::CallRow,
    event: &str,
    dto: &CallDto,
    from: Uuid,
) {
    let members = match q_conv::list_members(&state.db, row.conversation_id).await {
        Ok(m) => m,
        Err(_) => return,
    };

    // Profil pengirim untuk call.invited.
    let from_profile = match q_users::find_by_id(&state.db, from).await {
        Ok(Some(u)) => {
            let contacts: HashSet<Uuid> = contact_id_set(state, from).await.unwrap_or_default();
            let privacy: PrivacySettings = serde_json::from_value(u.privacy_json.clone())
                .unwrap_or_default();
            let online = state.hub.is_online(from);
            public_profile(&u, online, Some(from), &privacy, contacts.contains(&from.id))
        }
        _ => return,
    };

    for (u, _m) in members {
        let ev = match event {
            "call.invited" => S2C::CallInvited {
                call_id: dto.id.clone(),
                conversation_id: dto.conversation_id.clone(),
                kind: dto.kind.clone(),
                from: from_profile.clone(),
            },
            "call.accepted" => S2C::CallAccepted {
                call_id: dto.id.clone(),
                by: from.to_string(),
            },
            "call.rejected" => S2C::CallRejected {
                call_id: dto.id.clone(),
                by: from.to_string(),
            },
            "call.ended" => S2C::CallEnded {
                call_id: dto.id.clone(),
                reason: Some(dto.status.clone()),
            },
            _ => return,
        };
        state.hub.deliver_to_user(u.id, &ev);
    }
}

// ---------------------------------------------------------------------------
// REST handler
// ---------------------------------------------------------------------------

use axum::extract::{Path, State};
use axum::Json;
use crate::auth::AuthUser;
use serde::Deserialize;

#[derive(Deserialize)]
pub struct CreateCallRequest {
    pub conversation_id: String,
    #[serde(default = "default_kind")]
    pub kind: String,
}

fn default_kind() -> String {
    "video".into()
}

pub async fn ice_servers(
    State(state): State<AppState>,
    auth: AuthUser,
) -> ApiResult<Json<IceConfigDto>> {
    auth.require_user()?;
    Ok(Json(state.config.ice.to_dto()))
}

pub async fn create_call(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateCallRequest>,
) -> ApiResult<Json<CallDto>> {
    let me = auth.require_user()?;
    let conv_id = Uuid::parse_str(&req.conversation_id)
        .map_err(|_| ApiError::BadRequest("conversation_id invalid".into()))?;
    Ok(Json(create_call_for(&state, me, conv_id, &req.kind).await?))
}

#[derive(Deserialize)]
pub struct DecisionRequest {
    /// accept | reject | busy
    pub decision: String,
}

pub async fn answer_call(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(call_id): Path<Uuid>,
    Json(req): Json<DecisionRequest>,
) -> ApiResult<Json<CallDto>> {
    let me = auth.require_user()?;
    if !matches!(req.decision.as_str(), "accept" | "reject" | "busy") {
        return Err(ApiError::BadRequest("decision harus accept|reject|busy".into()));
    }
    Ok(Json(
        answer_call_for(&state, me, call_id, req.decision == "accept", &req.decision).await?,
    ))
}

pub async fn join_call(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(call_id): Path<Uuid>,
) -> ApiResult<Json<CallDto>> {
    let me = auth.require_user()?;
    Ok(Json(join_call_for(&state, me, call_id).await?))
}

pub async fn leave_call(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(call_id): Path<Uuid>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    leave_call_for(&state, me, call_id).await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn end_call(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(call_id): Path<Uuid>,
) -> ApiResult<Json<CallDto>> {
    let me = auth.require_user()?;
    Ok(Json(end_call_for(&state, me, call_id, "completed", "ended").await?))
}

pub async fn call_token(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(call_id): Path<Uuid>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let row = q_calls::get_call(&state.db, call_id).await?;
    if !matches!(row.status.as_str(), "ringing" | "active") {
        return Err(ApiError::Gone("Panggilan sudah berakhir.".into()));
    }
    let members = q_conv::list_members(&state.db, row.conversation_id).await?;
    if !members.iter().any(|(u, _)| u.id == me) {
        return Err(ApiError::Forbidden("Bukan peserta panggilan.".into()));
    }
    match mint_token(&state, &row, me).await? {
        Some(t) => Ok(Json(serde_json::json!({
            "token": t,
            "room": row.room.clone().unwrap_or_default(),
        }))),
        None => Err(ApiError::Unavailable(
            "LiveKit belum dikonfigurasi (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET).".into(),
        )),
    }
}

/// Panggilan aktif (untuk pulihkan UI setelah reload).
pub async fn active_calls(
    State(state): State<AppState>,
    auth: AuthUser,
) -> ApiResult<Json<Vec<CallDto>>> {
    let me = auth.require_user()?;
    let rows = q_calls::call_history(&state.db, me, None, 50).await?;
    let mut out = Vec::new();
    for row in rows {
        if matches!(row.status.as_str(), "ringing" | "active") {
            out.push(call_dto(&state, &row, me).await?);
        }
    }
    Ok(Json(out))
}

/// Riwayat panggilan (termasuk yang selesai).
pub async fn call_history(
    State(state): State<AppState>,
    auth: AuthUser,
) -> ApiResult<Json<Vec<serde_json::Value>>> {
    let me = auth.require_user()?;
    let rows = q_calls::call_history(&state.db, me, None, 50).await?;
    let mut out = Vec::new();
    for row in rows {
        out.push(serde_json::json!({
            "id": row.id,
            "conversation_id": row.conversation_id,
            "caller_id": row.started_by,
            "status": row.status,
            "kind": row.call_type,
            "started_at": row.started_at,
            "ended_at": row.ended_at,
        }));
    }
    Ok(Json(out))
}

// ---------------------------------------------------------------------------
// Pesan sistem panggilan & expiry
// ---------------------------------------------------------------------------

async fn insert_call_system_message(
    state: &AppState,
    row: &rimbun_db::CallRow,
    actor: Uuid,
    status: &str,
) {
    let body = match status {
        "accepted" => "Panggilan diterima.",
        "rejected" | "busy" => "Panggilan ditolak.",
        "completed" | "ended" | "left" => "Panggilan berakhir.",
        "missed" => "Panggilan tak terjawab.",
        other => other,
    };
    let client_id = format!("call-sys-{}-{}", row.id, status);
    let insert = q_msg::InsertMessage {
        conversation_id: row.conversation_id,
        sender_id: actor,
        client_message_id: &client_id,
        kind: "call",
        body: Some(body),
        media: Some(serde_json::json!({ "call_id": row.id.to_string(), "status": status })),
        reply_to_id: None,
    };
    match q_msg::insert_message(&state.db, insert).await {
        Ok((msg, _inserted)) => {
            if let Ok(dto) = crate::routes::messages::load_single_message(state, msg.id, actor).await
            {
                state.hub.deliver_to_conv(
                    row.conversation_id,
                    &S2C::MessageNew { message: dto },
                    None,
                );
            }
        }
        Err(e) => tracing::warn!("call system message: {e}"),
    }
}

/// Panggilan berdering >45 detik tanpa jawaban → missed (dipakai task di main).
pub async fn expire_ringing(state: &AppState) {
    let expired = state.calls.expire_ringing(45);
    for info in expired {
        if let Ok(row) = q_calls::get_call(&state.db, info.call_id).await {
            let _ = q_calls::set_call_status(&state.db, info.call_id, "missed", true).await;
            if let Ok(dto) = call_dto(state, &row, info.caller).await {
                broadcast_call(state, &row, "call.ended", &dto, info.caller).await;
            }
            insert_call_system_message(state, &row, info.caller, "missed").await;
        }
    }
}
