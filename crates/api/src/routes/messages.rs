//! Rute pesan: daftar (cursor), kirim, edit/hapus, reaksi, receipt, poll.
//! Logika inti berupa fungsi `*_for` — dipakai REST handler DAN WebSocket.

use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::state::AppState;
use axum::extract::{Path, Query, State};
use axum::Json;
use rimbun_db::{q_conv, q_msg, q_users};
use rimbun_domain::*;
use serde::Deserialize;
use std::collections::HashSet;
use std::time::Duration;
use uuid::Uuid;

// ---------------------------------------------------------------------------
// Penyusun DTO pesan (dipakai REST & WebSocket)
// ---------------------------------------------------------------------------

/// Susun satu MessageDto dari baris + data turunan yang sudah di-cache.
#[allow(clippy::too_many_arguments)]
pub fn assemble_message(
    row: &rimbun_db::MessageRow,
    sender: Option<&(String, Option<String>)>,
    reply: Option<&ReplyPreview>,
    my_reactions: &[String],
    reactions: &[(String, u64, bool)],
    starred: bool,
    read_count: u64,
    read_by_peer: bool,
) -> MessageDto {
    let deleted = row.deleted_for_all || row.deleted_at.is_some();
    let (sender_name, sender_avatar) = match sender {
        Some((n, a)) => (n.clone(), a.clone()),
        None => ("Pengguna".to_string(), None),
    };
    MessageDto {
        id: row.id.to_string(),
        conversation_id: row.conversation_id.to_string(),
        sender_id: row
            .sender_id
            .map(|s| s.to_string())
            .unwrap_or_default(),
        sender_name,
        sender_avatar,
        seq: row.seq,
        client_message_id: row.client_message_id.clone(),
        kind: row.kind.clone(),
        body: if deleted { None } else { row.body.clone() },
        media: if deleted { None } else { row.media_json.clone() },
        reply_to: reply.cloned(),
        edited_at: row.edited_at,
        deleted_for_all: deleted,
        created_at: row.created_at,
        my_reactions: my_reactions.to_vec(),
        reactions: reactions
            .iter()
            .map(|(emoji, count, mine)| ReactionSummary {
                emoji: emoji.clone(),
                count: *count,
                reacted_by_me: *mine,
            })
            .collect(),
        pinned: row.pinned_at.is_some(),
        starred,
        read_count,
        read_by_peer,
    }
}

/// Muat satu halaman pesan + semua data turunan (batch query).
pub async fn load_message_page(
    state: &AppState,
    conversation_id: Uuid,
    viewer: Uuid,
    before_seq: Option<i64>,
    limit: i64,
) -> ApiResult<MessagePage> {
    let rows = q_msg::list_messages_before(&state.db, conversation_id, before_seq, limit).await?;
    let has_more = rows.len() as i64 >= limit;
    let next_cursor = rows.first().map(|r| r.seq);

    let ids: Vec<Uuid> = rows.iter().map(|r| r.id).collect();
    let sender_ids: Vec<Uuid> = rows.iter().filter_map(|r| r.sender_id).collect();
    let senders = q_msg::sender_info(&state.db, &sender_ids).await?;
    let reply_ids: Vec<Uuid> = rows.iter().filter_map(|r| r.reply_to_id).collect();
    let replies = q_msg::reply_targets(&state.db, &reply_ids).await?;
    let my_rx = q_msg::my_reactions(&state.db, viewer, &ids).await?;
    let rx_summaries = q_msg::reaction_summaries_batch(&state.db, viewer, &ids).await?;
    let starred: HashSet<Uuid> = q_msg::starred_ids(&state.db, viewer).await?.into_iter().collect();
    let read_counts = q_msg::read_counts_batch(&state.db, &ids).await?;
    let read_by_peer = q_msg::read_by_peer_batch(&state.db, conversation_id, viewer).await?;

    let conv = q_conv::get_conversation(&state.db, conversation_id).await?;
    let is_private = conv.conv_type == "private";

    let messages: Vec<MessageDto> = rows
        .iter()
        .map(|row| {
            let sender = row.sender_id.and_then(|sid| senders.get(&sid));
            let reply = row.reply_to_id.and_then(|rid| {
                replies.get(&rid).map(|(name, body, kind)| ReplyPreview {
                    id: rid.to_string(),
                    sender_name: name.clone(),
                    body: body.clone(),
                    kind: kind.clone(),
                })
            });
            assemble_message(
                row,
                sender,
                reply.as_ref(),
                my_rx.get(&row.id).map(|v| v.as_slice()).unwrap_or(&[]),
                rx_summaries.get(&row.id).map(|v| v.as_slice()).unwrap_or(&[]),
                starred.contains(&row.id),
                read_counts.get(&row.id).copied().unwrap_or(0),
                if is_private {
                    row.sender_id != Some(viewer) && read_by_peer.contains(&row.id)
                } else {
                    false
                },
            )
        })
        .collect();

    Ok(MessagePage {
        messages,
        next_cursor,
        has_more,
    })
}

/// Susun DTO untuk SATU pesan (dipakai setelah kirim/update).
pub async fn load_single_message(
    state: &AppState,
    message_id: Uuid,
    viewer: Uuid,
) -> ApiResult<MessageDto> {
    let row = q_msg::get_message(&state.db, message_id).await?;
    let sender = row.sender_id.and_then(|sid| {
        q_msg::sender_info(&state.db, &[sid])
            .ok()
            .and_then(|m| m.get(&sid).cloned())
    });
    let reply = match row.reply_to_id {
        Some(rid) => {
            let map = q_msg::reply_targets(&state.db, &[rid]).await?;
            map.get(&rid).map(|(name, body, kind)| ReplyPreview {
                id: rid.to_string(),
                sender_name: name.clone(),
                body: body.clone(),
                kind: kind.clone(),
            })
        }
        None => None,
    };
    let my_rx = q_msg::my_reactions(&state.db, viewer, &[row.id]).await?;
    let rx = q_msg::reaction_summaries_batch(&state.db, viewer, &[row.id]).await?;
    let starred = q_msg::starred_ids(&state.db, viewer).await?.contains(&row.id);
    let read_counts = q_msg::read_counts_batch(&state.db, &[row.id]).await?;
    let is_private = q_conv::get_conversation(&state.db, row.conversation_id).await?.conv_type == "private";
    let read_by_peer = if is_private && row.sender_id == Some(viewer) {
        let set = q_msg::read_by_peer_batch(&state.db, row.conversation_id, viewer).await?;
        set.contains(&row.id)
    } else {
        false
    };

    Ok(assemble_message(
        &row,
        sender.as_ref(),
        reply.as_ref(),
        my_rx.get(&row.id).map(|v| v.as_slice()).unwrap_or(&[]),
        rx.get(&row.id).map(|v| v.as_slice()).unwrap_or(&[]),
        starred,
        read_counts.get(&row.id).copied().unwrap_or(0),
        read_by_peer,
    ))
}

// ---------------------------------------------------------------------------
// Inti logika — dipanggil REST handler DAN WebSocket
// ---------------------------------------------------------------------------

fn parse_id(s: &str) -> ApiResult<Uuid> {
    Uuid::parse_str(s).map_err(|_| ApiError::BadRequest("id tidak valid".into()))
}

/// Kirim pesan (idempoten via client_message_id). Mengembalikan DTO final.
pub async fn send_message_inner(
    state: &AppState,
    me: Uuid,
    conversation_id: Uuid,
    client_message_id: &str,
    kind: &str,
    body: Option<&str>,
    media: Option<serde_json::Value>,
    reply_to_id: Option<Uuid>,
) -> ApiResult<MessageDto> {
    state
        .limiter
        .enforce(&format!("msg_send:{me}"), 40, Duration::from_secs(1))
        .map_err(ApiError::TooManyRequests)?;

    let member = q_conv::get_member(&state.db, conversation_id, me)
        .await?
        .ok_or_else(|| ApiError::Forbidden("Bukan anggota percakapan ini".into()))?;

    let conv = q_conv::get_conversation(&state.db, conversation_id).await?;
    if conv.announcements_only && !matches!(member.role.as_str(), "owner" | "admin" | "moderator") {
        return Err(ApiError::Forbidden(
            "Hanya admin yang bisa mengirim di kanal pengumuman.".into(),
        ));
    }

    if !message_kind_valid(kind) {
        return Err(ApiError::BadRequest("Jenis pesan tidak dikenal".into()));
    }

    let settings = state.settings.read().await.clone();
    let banned = settings.banned_words.clone();

    let final_body = match kind {
        "text" => {
            let b = validate_message_body(body.unwrap_or(""))
                .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;
            if rimbun_domain::validation::contains_banned_word(&b, &banned) {
                return Err(ApiError::BadRequest("Pesan mengandung kata terlarang.".into()));
            }
            Some(b)
        }
        "poll" => {
            let payload: PollPayload = media
                .clone()
                .and_then(|v| serde_json::from_value(v).ok())
                .ok_or_else(|| ApiError::BadRequest("poll payload invalid".into()))?;
            validate_poll(&payload)
                .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;
            Some(payload.question)
        }
        "location" | "contact" => {
            if media.is_none() {
                return Err(ApiError::BadRequest("media wajib untuk jenis ini".into()));
            }
            body.map(|b| b.to_string())
        }
        _ => {
            // image | video | voice | document — wajib ada media_json.
            if media.is_none() {
                return Err(ApiError::BadRequest("media wajib untuk pesan ini".into()));
            }
            body.map(|b| b.to_string())
        }
    };

    let (row, inserted) = q_msg::insert_message(
        &state.db,
        q_msg::InsertMessage {
            conversation_id,
            sender_id: me,
            client_message_id,
            kind,
            body: final_body.as_deref(),
            media,
            reply_to_id,
        },
    )
    .await?;

    let dto = load_single_message(state, row.id, me).await?;

    if inserted {
        state.metrics.inc(&state.metrics.messages_sent);
        state
            .hub
            .deliver_to_conv(conversation_id, &S2C::MessageNew { message: dto.clone() }, None);
    }
    Ok(dto)
}

/// Edit pesan (hanya pengirim, hanya kind text, batas waktu).
pub async fn edit_for(
    state: &AppState,
    me: Uuid,
    message_id: Uuid,
    body: &str,
) -> ApiResult<MessageDto> {
    let body = validate_message_body(body)
        .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;
    let existing = q_msg::get_message(&state.db, message_id).await?;
    if existing.sender_id != Some(me) {
        return Err(ApiError::Forbidden("Hanya pengirim yang bisa mengedit.".into()));
    }
    let age = chrono::Utc::now().signed_duration_since(existing.created_at);
    if age.num_hours() > 6 {
        return Err(ApiError::Forbidden("Batas waktu edit sudah lewat (6 jam).".into()));
    }

    let row = q_msg::update_message_body(&state.db, message_id, me, &body).await?;
    let dto = load_single_message(state, row.id, me).await?;
    state.hub.deliver_to_conv(
        row.conversation_id,
        &S2C::MessageUpdated { message: dto.clone() },
        None,
    );
    Ok(dto)
}

/// Hapus pesan (scope: "me" | "all"; "all" hanya pesan sendiri & <6 jam).
pub async fn delete_for(
    state: &AppState,
    me: Uuid,
    message_id: Uuid,
    scope: &str,
) -> ApiResult<MessageDto> {
    if !matches!(scope, "me" | "all") {
        return Err(ApiError::BadRequest("scope harus me|all".into()));
    }
    let existing = q_msg::get_message(&state.db, message_id).await?;
    if existing.sender_id != Some(me) {
        return Err(ApiError::Forbidden("Hanya pengirim yang bisa menghapus.".into()));
    }
    let for_all = scope == "all";
    if for_all {
        let age = chrono::Utc::now().signed_duration_since(existing.created_at);
        if age.num_hours() > 6 {
            return Err(ApiError::Forbidden(
                "Batas waktu hapus untuk semua sudah lewat (6 jam).".into(),
            ));
        }
    }

    let row = q_msg::soft_delete_message(&state.db, message_id, me, for_all).await?;
    let dto = load_single_message(state, row.id, me).await?;
    state.hub.deliver_to_conv(
        row.conversation_id,
        &S2C::MessageDeleted {
            message_id: row.id.to_string(),
            conversation_id: row.conversation_id.to_string(),
            scope: scope.to_string(),
            by: me.to_string(),
        },
        None,
    );
    Ok(dto)
}

pub async fn pin_for(
    state: &AppState,
    me: Uuid,
    message_id: Uuid,
    pinned: bool,
) -> ApiResult<()> {
    let row = q_msg::get_message(&state.db, message_id).await?;
    q_msg::set_pinned(&state.db, message_id, pinned).await?;
    state.hub.deliver_to_conv(
        row.conversation_id,
        &S2C::MessagePinned {
            message_id: message_id.to_string(),
            conversation_id: row.conversation_id.to_string(),
            pinned,
            by: me.to_string(),
        },
        None,
    );
    Ok(())
}

pub async fn star_for(
    state: &AppState,
    me: Uuid,
    message_id: Uuid,
    starred: bool,
) -> ApiResult<()> {
    q_msg::set_starred(&state.db, message_id, me, starred).await?;
    Ok(())
}

pub async fn react_for(
    state: &AppState,
    me: Uuid,
    message_id: Uuid,
    emoji: &str,
    add: bool,
) -> ApiResult<()> {
    let emoji = validate_reaction_emoji(emoji)
        .map_err(|e| ApiError::BadRequest(e.message_id().into()))?;

    state
        .limiter
        .enforce(&format!("reaction:{me}"), 60, Duration::from_secs(10))
        .map_err(ApiError::TooManyRequests)?;

    let row = q_msg::get_message(&state.db, message_id).await?;
    q_msg::toggle_reaction(&state.db, message_id, me, &emoji, add).await?;

    let summaries: Vec<ReactionSummary> = q_msg::reaction_summaries(&state.db, message_id, me)
        .await?
        .into_iter()
        .map(|(emoji, count, reacted_by_me)| ReactionSummary {
            emoji,
            count,
            reacted_by_me,
        })
        .collect();

    state.hub.deliver_to_conv(
        row.conversation_id,
        &S2C::Reaction {
            message_id: message_id.to_string(),
            conversation_id: row.conversation_id.to_string(),
            user_id: me.to_string(),
            emoji,
            added: add,
            summaries,
        },
        None,
    );
    Ok(())
}

pub async fn vote_for(
    state: &AppState,
    me: Uuid,
    message_id: Uuid,
    option: u32,
) -> ApiResult<()> {
    let row = q_msg::get_message(&state.db, message_id).await?;
    if row.kind != "poll" {
        return Err(ApiError::BadRequest("Bukan jajak pendapat".into()));
    }
    q_msg::vote_poll(&state.db, message_id, me, option).await?;
    let counts = q_msg::poll_counts(&state.db, message_id).await?;
    state.hub.deliver_to_conv(
        row.conversation_id,
        &S2C::PollVoted {
            message_id: message_id.to_string(),
            conversation_id: row.conversation_id.to_string(),
            counts,
        },
        None,
    );
    Ok(())
}

pub async fn mark_read_for(
    state: &AppState,
    me: Uuid,
    conversation_id: Uuid,
    up_to_seq: i64,
) -> ApiResult<()> {
    q_conv::get_member(&state.db, conversation_id, me)
        .await?
        .ok_or_else(|| ApiError::Forbidden("Bukan anggota percakapan ini".into()))?;
    q_msg::mark_read(&state.db, conversation_id, me, up_to_seq.max(0)).await?;
    state.hub.deliver_to_conv(
        conversation_id,
        &S2C::Receipt {
            conversation_id: conversation_id.to_string(),
            user_id: me.to_string(),
            up_to_seq: up_to_seq.max(0),
            kind: "read".into(),
            at: chrono::Utc::now(),
        },
        None,
    );
    Ok(())
}

pub async fn mark_delivered_for(
    state: &AppState,
    me: Uuid,
    conversation_id: Uuid,
    up_to_seq: i64,
) -> ApiResult<()> {
    q_conv::get_member(&state.db, conversation_id, me)
        .await?
        .ok_or_else(|| ApiError::Forbidden("Bukan anggota percakapan ini".into()))?;
    q_msg::mark_delivered(&state.db, conversation_id, me, up_to_seq.max(0)).await?;
    state.hub.deliver_to_conv(
        conversation_id,
        &S2C::Receipt {
            conversation_id: conversation_id.to_string(),
            user_id: me.to_string(),
            up_to_seq: up_to_seq.max(0),
            kind: "delivered".into(),
            at: chrono::Utc::now(),
        },
        None,
    );
    Ok(())
}

// ---------------------------------------------------------------------------
// REST handler
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
pub struct ListMessagesQuery {
    #[serde(default)]
    pub before: Option<i64>,
    #[serde(default)]
    pub limit: Option<i64>,
}

pub async fn list_messages(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Query(q): Query<ListMessagesQuery>,
) -> ApiResult<Json<MessagePage>> {
    let me = auth.require_user()?;
    q_conv::get_member(&state.db, id, me)
        .await?
        .ok_or_else(|| ApiError::Forbidden("Bukan anggota percakapan ini".into()))?;
    let limit = q.limit.unwrap_or(50).clamp(1, 100);
    Ok(Json(load_message_page(&state, id, me, q.before, limit).await?))
}

#[derive(Deserialize)]
pub struct SendMessageRequest {
    #[serde(default)]
    pub client_message_id: Option<String>,
    pub kind: String,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub media: Option<serde_json::Value>,
    #[serde(default)]
    pub reply_to_id: Option<String>,
}

pub async fn send_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<SendMessageRequest>,
) -> ApiResult<Json<MessageDto>> {
    let me = auth.require_user()?;
    let client_id = req
        .client_message_id
        .clone()
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let reply = match &req.reply_to_id {
        Some(s) => Some(parse_id(s)?),
        None => None,
    };
    let dto = send_message_inner(
        &state,
        me,
        id,
        &client_id,
        &req.kind,
        req.body.as_deref(),
        req.media.clone(),
        reply,
    )
    .await?;
    Ok(Json(dto))
}

#[derive(Deserialize)]
pub struct ReadRequest {
    pub up_to_seq: i64,
}

pub async fn mark_read(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<ReadRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    mark_read_for(&state, me, id, req.up_to_seq).await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn mark_delivered(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<ReadRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    mark_delivered_for(&state, me, id, req.up_to_seq).await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct EditRequest {
    pub body: String,
}

pub async fn edit_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<EditRequest>,
) -> ApiResult<Json<MessageDto>> {
    let me = auth.require_user()?;
    Ok(Json(edit_for(&state, me, id, &req.body).await?))
}

#[derive(Deserialize)]
pub struct DeleteRequest {
    #[serde(default = "default_scope")]
    pub scope: String,
}

fn default_scope() -> String {
    "me".into()
}

pub async fn delete_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<DeleteRequest>,
) -> ApiResult<Json<MessageDto>> {
    let me = auth.require_user()?;
    Ok(Json(delete_for(&state, me, id, &req.scope).await?))
}

#[derive(Deserialize)]
pub struct FlagRequest {
    #[serde(default)]
    pub pinned: Option<bool>,
    #[serde(default)]
    pub starred: Option<bool>,
}

pub async fn pin_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<serde_json::Value>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let pinned = req.get("pinned").and_then(|v| v.as_bool()).unwrap_or(true);
    pin_for(&state, me, id, pinned).await?;
    Ok(Json(serde_json::json!({ "ok": true, "pinned": pinned })))
}

pub async fn star_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<serde_json::Value>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let starred = req.get("starred").and_then(|v| v.as_bool()).unwrap_or(true);
    star_for(&state, me, id, starred).await?;
    Ok(Json(serde_json::json!({ "ok": true, "starred": starred })))
}

#[derive(Deserialize)]
pub struct ReactionRequest {
    pub emoji: String,
    #[serde(default = "default_true")]
    pub add: bool,
}

fn default_true() -> bool {
    true
}

pub async fn react_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<ReactionRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    react_for(&state, me, id, &req.emoji, req.add).await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct VoteRequest {
    pub option: u32,
}

pub async fn vote_poll(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<VoteRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    vote_for(&state, me, id, req.option).await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}
