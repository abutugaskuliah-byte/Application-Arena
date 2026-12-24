//! Endpoint WebSocket: koneksi siap, presensi, typing, pesan via WS,
//! dan relay sinyal panggilan. Semua mutasi memvalidasi keanggotaan dulu.

use crate::auth;
use crate::error::ApiError;
use crate::routes::{calls, messages as msg};
use crate::state::AppState;
use axum::extract::ws::{Message as WsMessage, WebSocket, WebSocketUpgrade};
use axum::extract::{Query, State};
use axum::response::{IntoResponse, Response};
use futures::SinkExt;
use rimbun_db::{q_calls, q_conv, q_msg, q_users};
use rimbun_domain::{C2S, S2C};
use serde::Deserialize;
use tokio::sync::mpsc;
use tokio_stream::StreamExt;
use uuid::Uuid;

#[derive(Deserialize)]
pub struct WsQuery {
    pub token: String,
}

const MAX_CONNS_PER_USER: usize = 8;

pub async fn ws_handler(
    State(state): State<AppState>,
    Query(q): Query<WsQuery>,
    upgrade: WebSocketUpgrade,
) -> Result<Response, ApiError> {
    // Token diverifikasi sebelum upgrade — tanpa sesi valid tidak ada koneksi.
    let claims = auth::verify_session(&state.config.jwt_secret, &q.token)
        .map_err(|_| ApiError::Unauthorized("Sesi tidak valid.".into()))?;
    let user_id: Uuid = claims
        .sub
        .parse()
        .map_err(|_| ApiError::Unauthorized("Sesi tidak valid.".into()))?;

    if state.hub.conn_count(user_id) >= MAX_CONNS_PER_USER {
        return Err(ApiError::TooManyRequests(
            "Terlalu banyak koneksi WebSocket.".into(),
        ));
    }

    let st = state.clone();
    Ok(upgrade
        .on_upgrade(move |socket| handle_socket(socket, st, user_id))
        .into_response())
}

async fn handle_socket(socket: WebSocket, state: AppState, user_id: Uuid) {
    let (mut sink, mut stream) = socket.split();
    let (conn, mut rx) = state.hub.register(user_id);
    let conn_id = conn.id;
    let first_conn = state.hub.conn_count(user_id) == 1;

    // Langgankan ke seluruh percakapan user agar fanout sampai ke koneksi ini.
    let conv_ids: Vec<Uuid> = sqlx::query_scalar(
        "SELECT conversation_id FROM conversation_members WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();
    state.hub.subscribe_convs(user_id, &conv_ids);

    state.hub.heartbeat(user_id);

    // Sapaan awal: koneksi siap.
    let unread = q_users::unread_total(&state.db, user_id).await.unwrap_or(0);
    let ready = S2C::Ready {
        user_id: user_id.to_string(),
        server_time: chrono::Utc::now(),
        unread_total: unread,
        devices: state.hub.conn_count(user_id) as u32,
    };
    if let Ok(text) = serde_json::to_string(&ready) {
        if sink.send(WsMessage::Text(text.into())).await.is_err() {
            let _ = state.hub.unregister(conn_id);
            return;
        }
    }

    // Presence: bila ini koneksi pertama → semua anggota percakapan tahu.
    if first_conn {
        broadcast_presence(&state, user_id, true).await;
    }

    // Task keluaran: teruskan pesan Hub ke socket.
    let mut outbound = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            let text = match serde_json::to_string(&msg) {
                Ok(t) => t,
                Err(_) => continue,
            };
            if sink.send(WsMessage::Text(text.into())).await.is_err() {
                break;
            }
        }
    });

    // Loop masukan.
    while let Some(Ok(msg)) = stream.next().await {
        match msg {
            WsMessage::Text(t) => {
                handle_c2s(&state, user_id, &t).await;
            }
            WsMessage::Ping(_) | WsMessage::Pong(_) => {
                state.hub.heartbeat(user_id);
            }
            WsMessage::Close(_) => break,
            _ => {}
        }
    }

    let _ = state.hub.unregister(conn_id);
    outbound.abort();

    if !state.hub.is_online(user_id) {
        broadcast_presence(&state, user_id, false).await;
    }
}

// ---------------------------------------------------------------------------
// Penanganan frame klien
// ---------------------------------------------------------------------------

async fn handle_c2s(state: &AppState, user_id: Uuid, text: &str) {
    let msg: C2S = match serde_json::from_str(text) {
        Ok(m) => m,
        Err(_) => return, // frame tidak dikenal — abaikan tanpa membocorkan detail
    };

    let result: Result<(), ApiError> = match msg {
        C2S::Ping { .. } | C2S::PresencePing { .. } => {
            state.hub.heartbeat(user_id);
            Ok(())
        }
        C2S::Sync {
            conversation_id,
            since_seq,
        } => sync_conversation(state, user_id, &conversation_id, since_seq).await,

        C2S::MessageSend {
            conversation_id,
            client_message_id,
            kind,
            body,
            media,
            reply_to_id,
        } => {
            let conv = match Uuid::parse_str(&conversation_id) {
                Ok(c) => c,
                Err(_) => return,
            };
            let reply = match reply_to_id.as_deref() {
                Some(s) => Uuid::parse_str(s).ok(),
                None => None,
            };
            match msg::send_message_inner(
                state,
                user_id,
                conv,
                &client_message_id,
                &kind,
                body.as_deref(),
                media,
                reply,
            )
            .await
            {
                Ok(dto) => {
                    // Ack hanya ke pengirim (semua perangkatnya).
                    state.hub.deliver_to_user(
                        user_id,
                        &S2C::Ack {
                            client_message_id,
                            message: dto,
                        },
                    );
                    Ok(())
                }
                Err(e) => Err(e),
            }
        }
        C2S::MessageEdit { message_id, body } => match Uuid::parse_str(&message_id) {
            Ok(id) => msg::edit_for(state, user_id, id, &body).await.map(|_| ()),
            Err(_) => Ok(()),
        },
        C2S::MessageDelete { message_id, scope } => match Uuid::parse_str(&message_id) {
            Ok(id) => msg::delete_for(state, user_id, id, &scope).await.map(|_| ()),
            Err(_) => Ok(()),
        },
        C2S::MessagePin { message_id, pinned } => match Uuid::parse_str(&message_id) {
            Ok(id) => msg::pin_for(state, user_id, id, pinned).await,
            Err(_) => Ok(()),
        },
        C2S::MessageStar { message_id, starred } => match Uuid::parse_str(&message_id) {
            Ok(id) => msg::star_for(state, user_id, id, starred).await,
            Err(_) => Ok(()),
        },
        C2S::MessageRead {
            conversation_id,
            up_to_seq,
        } => match Uuid::parse_str(&conversation_id) {
            Ok(id) => msg::mark_read_for(state, user_id, id, up_to_seq).await,
            Err(_) => Ok(()),
        },
        C2S::MessageDelivered {
            conversation_id,
            up_to_seq,
        } => match Uuid::parse_str(&conversation_id) {
            Ok(id) => msg::mark_delivered_for(state, user_id, id, up_to_seq).await,
            Err(_) => Ok(()),
        },
        C2S::TypingStart { conversation_id } => {
            typing(state, user_id, &conversation_id, true).await
        }
        C2S::TypingStop { conversation_id } => {
            typing(state, user_id, &conversation_id, false).await
        }
        C2S::ReactionAdd { message_id, emoji } => match Uuid::parse_str(&message_id) {
            Ok(id) => msg::react_for(state, user_id, id, &emoji, true).await,
            Err(_) => Ok(()),
        },
        C2S::ReactionRemove { message_id, emoji } => match Uuid::parse_str(&message_id) {
            Ok(id) => msg::react_for(state, user_id, id, &emoji, false).await,
            Err(_) => Ok(()),
        },
        C2S::PollVote { message_id, option } => match Uuid::parse_str(&message_id) {
            Ok(id) => msg::vote_for(state, user_id, id, option).await,
            Err(_) => Ok(()),
        },

        // ---- Panggilan ----
        C2S::CallInvite {
            conversation_id,
            kind,
        } => match Uuid::parse_str(&conversation_id) {
            Ok(conv) => calls::create_call_for(state, user_id, conv, &kind).await.map(|_| ()),
            Err(_) => Ok(()),
        },
        C2S::CallAccept { call_id } => match Uuid::parse_str(&call_id) {
            Ok(id) => calls::answer_call_for(state, user_id, id, true, "accept")
                .await
                .map(|_| ()),
            Err(_) => Ok(()),
        },
        C2S::CallReject { call_id } => match Uuid::parse_str(&call_id) {
            Ok(id) => calls::answer_call_for(state, user_id, id, false, "reject")
                .await
                .map(|_| ()),
            Err(_) => Ok(()),
        },
        C2S::CallEnd { call_id } => match Uuid::parse_str(&call_id) {
            Ok(id) => calls::end_call_for(state, user_id, id, "completed", "ended")
                .await
                .map(|_| ()),
            Err(_) => Ok(()),
        },
        C2S::CallOffer { call_id, to, sdp } => {
            let ev = S2C::CallOffer {
                call_id: call_id.clone(),
                from: user_id.to_string(),
                sdp,
            };
            relay_to_peer(state, user_id, &call_id, &to, &ev).await
        }
        C2S::CallAnswer { call_id, to, sdp } => {
            let ev = S2C::CallAnswer {
                call_id: call_id.clone(),
                from: user_id.to_string(),
                sdp,
            };
            relay_to_peer(state, user_id, &call_id, &to, &ev).await
        }
        C2S::CallIce {
            call_id,
            to,
            candidate,
            sdp_mid,
            sdp_m_line_index,
        } => {
            let ev = S2C::CallIce {
                call_id: call_id.clone(),
                from: user_id.to_string(),
                candidate,
                sdp_mid,
                sdp_m_line_index,
            };
            relay_to_peer(state, user_id, &call_id, &to, &ev).await
        }
        C2S::CallParticipantUpdate {
            call_id,
            muted,
            camera_off,
        } => match Uuid::parse_str(&call_id) {
            Ok(id) => calls::participant_flags_for(state, user_id, id, muted, camera_off).await,
            Err(_) => Ok(()),
        },
    };

    // Error terkontrol ke pengirim (tanpa detail internal).
    if let Err(e) = result {
        state.hub.deliver_to_user(
            user_id,
            &S2C::Error {
                code: e.code().to_string(),
                message: e.message(),
                ref_id: None,
            },
        );
    }
}

async fn typing(
    state: &AppState,
    user_id: Uuid,
    conversation_id: &str,
    on: bool,
) -> Result<(), ApiError> {
    let conv = match Uuid::parse_str(conversation_id) {
        Ok(c) => c,
        Err(_) => return Ok(()),
    };
    let member = q_conv::get_member(&state.db, conv, user_id)
        .await?
        .ok_or_else(|| ApiError::Forbidden("Bukan anggota percakapan ini".into()))?;
    if member.role == "none" {
        return Err(ApiError::Forbidden("Bukan anggota".into()));
    }

    state.hub.typing(conv, user_id, on);
    state.hub.deliver_to_conv(
        conv,
        &S2C::Typing {
            conversation_id: conv.to_string(),
            user_id: user_id.to_string(),
            is_typing: on,
        },
        None,
    );
    Ok(())
}

/// Minta pesan yang terlewat setelah reconnect (dikirim ke perangkat ini).
async fn sync_conversation(
    state: &AppState,
    user_id: Uuid,
    conversation_id: &str,
    since_seq: i64,
) -> Result<(), ApiError> {
    let conv = match Uuid::parse_str(conversation_id) {
        Ok(c) => c,
        Err(_) => return Ok(()),
    };
    q_conv::get_member(&state.db, conv, user_id)
        .await?
        .ok_or_else(|| ApiError::Forbidden("Bukan anggota percakapan ini".into()))?;

    let rows = q_msg::list_messages_after(&state.db, conv, since_seq, 100).await?;
    for row in rows {
        if let Ok(dto) = msg::load_single_message(state, row.id, user_id).await {
            state.hub.deliver_to_user(user_id, &S2C::MessageNew { message: dto });
        }
    }
    Ok(())
}

/// Relay sinyal WebRTC: pengirim & penerima harus anggota panggilan yang sama.
async fn relay_to_peer(
    state: &AppState,
    sender: Uuid,
    call_id: &str,
    to: &str,
    event: &S2C,
) -> Result<(), ApiError> {
    let call_uuid = match Uuid::parse_str(call_id) {
        Ok(id) => id,
        Err(_) => return Ok(()),
    };
    let target = match Uuid::parse_str(to) {
        Ok(id) => id,
        Err(_) => return Ok(()),
    };
    if target == sender {
        return Ok(()); // tidak perlu relay ke diri sendiri
    }

    let call = match q_calls::get_call(&state.db, call_uuid).await {
        Ok(c) => c,
        Err(_) => return Ok(()),
    };
    if !matches!(call.status.as_str(), "ringing" | "active") {
        return Err(ApiError::Gone("Panggilan sudah berakhir.".into()));
    }

    let members = q_conv::list_members(&state.db, call.conversation_id).await?;
    if !members.iter().any(|(u, _)| u.id == sender) {
        return Err(ApiError::Forbidden("Bukan peserta panggilan.".into()));
    }
    if !members.iter().any(|(u, _)| u.id == target) {
        return Err(ApiError::NotFound("Tujuan bukan peserta panggilan.".into()));
    }

    state.hub.deliver_to_user(target, event);
    Ok(())
}

// ---------------------------------------------------------------------------
// Presence
// ---------------------------------------------------------------------------

/// Kabarkan presence ke anggota percakapan yang berbagi percakapan dengan `user`.
async fn broadcast_presence(state: &AppState, user_id: Uuid, online: bool) {
    let conv_ids: Vec<Uuid> = sqlx::query_scalar(
        "SELECT DISTINCT m1.conversation_id
         FROM conversation_members m1
         JOIN conversation_members m2 ON m1.conversation_id = m2.conversation_id
         WHERE m1.user_id = $1 AND m2.user_id <> $1",
    )
    .bind(user_id)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let last_seen = if !online {
        // Catat terakhir terlihat (hanya saat offline — hemat tulis DB).
        let _ = q_users::touch_last_seen(&state.db, user_id).await;
        q_users::find_by_id(&state.db, user_id)
            .await
            .ok()
            .flatten()
            .and_then(|u| u.last_seen_at)
    } else {
        None
    };

    let event = S2C::Presence {
        user_id: user_id.to_string(),
        online,
        last_seen,
    };

    for conv in conv_ids {
        state.hub.deliver_to_conv(conv, &event, None);
    }
}
