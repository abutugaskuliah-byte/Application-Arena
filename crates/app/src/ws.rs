//! Klien WebSocket Rimbun — koneksi otomatis, reconnect, dispatch event S2C
//! ke sinyal state. Mengirim frame C2S lewat `send()`.

use crate::state::{IncomingCall, Store};
use futures::{SinkExt, StreamExt};
use gloo_net::websocket::{Message as WsMsg, WebSocket};
use leptos::prelude::*;
use rimbun_domain::{C2S, S2C};
use std::cell::RefCell;
use std::rc::Rc;

thread_local! {
    static TX: RefCell<Option<futures::channel::mpsc::UnboundedSender<String>>> =
        const { RefCell::new(None) };
}

/// Kirim frame C2S (diam bila belum tersambung).
pub fn send(msg: &C2S) {
    let Ok(text) = serde_json::to_string(msg) else { return };
    TX.with(|tx| {
        if let Some(t) = tx.borrow().as_ref() {
            let _ = t.unbounded_send(text);
        }
    });
}

/// Mulai koneksi dengan auto-reconnect (dipanggil setelah login).
pub fn connect(store: Store) {
    spawn_local(async move {
        loop {
            let token = match crate::api::load_token() {
                Some(t) => t,
                None => {
                    gloo_timers::future::TimeoutFuture::new(1500).await;
                    continue;
                }
            };
            run_once(store, token).await;
            store.ws_ready.set(false);
            gloo_timers::future::TimeoutFuture::new(2000).await;
        }
    });
}

async fn run_once(store: Store, token: String) {
    let ws_url = ws_url(&token);
    let ws = match WebSocket::open(&ws_url) {
        Ok(w) => w,
        Err(e) => {
            log::warn!("ws open gagal: {e:?}");
            return;
        }
    };
    let (mut sink, mut stream) = ws.split();
    let (tx, mut rx) = futures::channel::mpsc::unbounded::<String>();
    TX.with(|t| *t.borrow_mut() = Some(tx));

    // Task pengirim.
    let _writer = spawn_local(async move {
        while let Some(text) = rx.next().await {
            if sink.send(WsMsg::Text(text)).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(msg)) = stream.next().await {
        if let WsMsg::Text(text) = msg {
            if let Ok(ev) = serde_json::from_str::<S2C>(&text) {
                dispatch(store, ev);
            }
        }
    }
    TX.with(|t| *t.borrow_mut() = None);
}

fn ws_url(token: &str) -> String {
    let base = crate::api::base();
    // URL absolut dari meta (https://host/api) → wss://host/api/realtime
    if base.starts_with("http://") || base.starts_with("https://") {
        let ws_base = base.replacen("https://", "wss://", 1).replacen("http://", "ws://", 1);
        return format!("{ws_base}/realtime?token={token}");
    }
    // Same-origin: ikuti protokol & host halaman.
    let loc = web_sys::window().and_then(|w| w.location());
    let (proto, host) = match loc {
        Some(l) => {
            let p = l.protocol().unwrap_or_default();
            let proto = if p.starts_with("https") { "wss" } else { "ws" };
            let h = l.host().unwrap_or_default();
            (proto, h)
        }
        None => ("ws".to_string(), "localhost:8080".to_string()),
    };
    format!("{proto}://{host}{base}/realtime?token={token}")
}

// ---------------------------------------------------------------------------
// Dispatch event server → state
// ---------------------------------------------------------------------------

fn dispatch(store: Store, ev: S2C) {
    match ev {
        S2C::Ready { .. } => {
            store.ws_ready.set(true);
        }
        S2C::Pong { .. } => {}
        S2C::Ack { client_message_id, message } => {
            // Pesan milik saya terkonfirmasi — ganti sementara (by client id).
            store.messages.update(|list| {
                if let Some(pos) = list.iter().position(|m| {
                    m.client_message_id.as_deref() == Some(&client_message_id) && m.id != message.id
                }) {
                    list[pos] = message;
                } else if !list.iter().any(|m| m.id == message.id) {
                    list.push(message);
                    list.sort_by_key(|m| m.seq);
                }
            });
            refresh_preview(store, &message);
        }
        S2C::MessageNew { message } => {
            let active = store.active_id.get_untracked().as_deref();
            let mine = message.sender_id == store.me.get_untracked().map(|m| m.id).unwrap_or_default();
            if active == Some(message.conversation_id.as_str()) {
                let exists = store
                    .messages
                    .get_untracked()
                    .iter()
                    .any(|m| m.id == message.id);
                if !exists {
                    store.messages.update(|list| {
                        list.push(message.clone());
                        list.sort_by_key(|m| m.seq);
                    });
                    // Tandai dibaca bila tab aktif.
                    if !mine {
                        let cid = message.conversation_id.clone();
                        let seq = message.seq;
                        spawn_local(async move {
                            let _ = crate::api::mark_read(&cid, seq).await;
                        });
                    }
                }
            } else if !mine {
                store.conversations.update(|list| {
                    if let Some(c) = list.iter_mut().find(|c| c.id == message.conversation_id) {
                        c.unread_count += 1;
                        c.last_message = Some(rimbun_domain::MessagePreview {
                            id: message.id.clone(),
                            kind: message.kind.clone(),
                            body: message.body.clone(),
                            sender_name: Some(message.sender_name.clone()),
                            created_at: message.created_at,
                            deleted: message.deleted_for_all,
                        });
                        c.last_message_at = Some(message.created_at);
                    }
                });
            }
            refresh_preview(store, &message);
        }
        S2C::MessageUpdated { message } => {
            store.messages.update(|list| {
                if let Some(m) = list.iter_mut().find(|m| m.id == message.id) {
                    *m = message.clone();
                }
            });
        }
        S2C::MessageDeleted {
            message_id,
            scope,
            ..
        } => {
            store.messages.update(|list| {
                if let Some(m) = list.iter_mut().find(|m| m.id == message_id) {
                    if scope == "all" {
                        m.deleted_for_all = true;
                        m.body = None;
                        m.media = None;
                    } else {
                        // "me" — server mengirim hanya ke pengirim; sembunyikan lokal.
                        m.deleted_for_all = true;
                        m.body = None;
                    }
                }
            });
        }
        S2C::MessagePinned {
            message_id, pinned, ..
        } => {
            store.messages.update(|list| {
                if let Some(m) = list.iter_mut().find(|m| m.id == message_id) {
                    m.pinned = pinned;
                }
            });
        }
        S2C::Typing {
            conversation_id,
            user_id,
            is_typing,
        } => {
            if store.active_id.get_untracked().as_deref() == Some(conversation_id.as_str()) {
                store.typing.update(|list| {
                    if is_typing {
                        if !list.contains(&user_id) {
                            list.push(user_id);
                        }
                    } else {
                        list.retain(|u| *u != user_id);
                    }
                });
            }
        }
        S2C::Presence {
            user_id, online, last_seen
        } => {
            store.conversations.update(|list| {
                for c in list.iter_mut() {
                    if let Some(p) = c.peer.as_mut() {
                        if p.id == user_id {
                            p.online = online;
                            if !online {
                                p.last_seen = last_seen;
                            }
                        }
                    }
                    for m in c.members.iter_mut() {
                        if m.user_id == user_id {
                            m.online = online;
                        }
                    }
                }
            });
        }
        S2C::Receipt {
            conversation_id,
            user_id,
            up_to_seq,
            kind,
            ..
        } => {
            if store.active_id.get_untracked().as_deref() == Some(conversation_id.as_str()) {
                let my_id = store.me.get_untracked().map(|m| m.id).unwrap_or_default();
                store.messages.update(|list| {
                    for m in list.iter_mut() {
                        if m.seq > up_to_seq {
                            break;
                        }
                        if m.sender_id == my_id {
                            if kind == "read" {
                                m.read_by_peer = true;
                            }
                            m.read_count = m.read_count.max(1);
                        }
                    }
                });
            }
            store.conversations.update(|list| {
                if let Some(c) = list.iter_mut().find(|c| c.id == conversation_id) {
                    if kind == "read" && c.unread_count > 0 {
                        c.unread_count = 0;
                    }
                }
            });
        }
        S2C::Reaction {
            message_id,
            summaries,
            ..
        } => {
            store.messages.update(|list| {
                if let Some(m) = list.iter_mut().find(|m| m.id == message_id) {
                    m.reactions = summaries;
                    let my_id = store.me.get_untracked().map(|x| x.id).unwrap_or_default();
                    m.my_reactions = m
                        .reactions
                        .iter()
                        .filter(|r| r.reacted_by_me)
                        .map(|r| r.emoji.clone())
                        .collect();
                    let _ = my_id;
                }
            });
        }
        S2C::PollVoted {
            message_id,
            counts,
            ..
        } => {
            store.messages.update(|list| {
                if let Some(m) = list.iter_mut().find(|m| m.id == message_id) {
                    if let Some(media) = m.media.as_mut() {
                        media["counts"] = serde_json::json!(counts);
                    }
                }
            });
        }
        S2C::CallInvited {
            call_id,
            conversation_id,
            kind,
            from,
        } => {
            // Hanya tampilkan bila saya di percakapan ini.
            let known = store
                .conversations
                .get_untracked()
                .iter()
                .any(|c| c.id == conversation_id);
            if known {
                store.incoming.set(Some(IncomingCall {
                    call_id,
                    conversation_id,
                    kind,
                    from,
                }));
            }
        }
        S2C::CallAccepted { call_id, .. } => {
            store.call.update(|c| {
                if let Some(call) = c.as_mut() {
                    if call.id == call_id {
                        call.status = "active".into();
                    }
                }
            });
        }
        S2C::CallRejected { call_id, .. } => {
            let current = store.call.get_untracked();
            if current.map(|c| c.id) == Some(call_id.clone()) {
                store.call.set(None);
                crate::rtc::hangup(store);
                store.toast("Panggilan ditolak");
            }
        }
        S2C::CallEnded { call_id, .. } => {
            let current = store.call.get_untracked();
            if current.map(|c| c.id) == Some(call_id.clone()) {
                store.call.set(None);
                crate::rtc::hangup(store);
                store.toast("Panggilan berakhir");
            }
            if store.incoming.get_untracked().map(|i| i.call_id) == Some(call_id.clone()) {
                store.incoming.set(None);
            }
        }
        S2C::CallOffer { call_id, from, sdp } => {
            crate::rtc::on_remote_offer(store, &call_id, &from, &sdp);
        }
        S2C::CallAnswer { call_id, from, sdp } => {
            crate::rtc::on_remote_answer(store, &call_id, &from, &sdp);
        }
        S2C::CallIce {
            call_id,
            from,
            candidate,
            sdp_mid,
            sdp_m_line_index,
        } => {
            crate::rtc::on_remote_ice(store, &call_id, &from, &candidate, sdp_mid, sdp_m_line_index);
        }
        S2C::CallParticipantUpdate { call_id, .. } => {
            let _ = call_id;
            // UI menyegarkan lewat active_calls bila perlu.
        }
        S2C::System { message } => store.toast(message),
        S2C::Error { message, .. } => store.toast_err(message),
    }
}

fn refresh_preview(store: Store, message: &rimbun_domain::MessageDto) {
    store.conversations.update(|list| {
        if let Some(c) = list.iter_mut().find(|c| c.id == message.conversation_id) {
            c.last_message = Some(rimbun_domain::MessagePreview {
                id: message.id.clone(),
                kind: message.kind.clone(),
                body: message.body.clone(),
                sender_name: Some(message.sender_name.clone()),
                created_at: message.created_at,
                deleted: message.deleted_for_all,
            });
            c.last_message_at = Some(message.created_at);
            // Urutkan: menyematkan dulu, lalu pesan terbaru.
            list.sort_by(|a, b| {
                b.pinned
                    .cmp(&a.pinned)
                    .then(b.last_message_at.cmp(&a.last_message_at))
            });
        }
    });
}

/// Bersihkan typing setelah jeda (dipanggil UI).
pub fn clear_typing_after(store: Store, user_id: String, ms: u32) {
    spawn_local(async move {
        gloo_timers::future::TimeoutFuture::new(ms).await;
        store.typing.update(|l| l.retain(|u| *u != user_id));
    });
}

/// Penanda Rc yang dipakai beberapa komponen.
pub type SharedRc<T> = Rc<RefCell<T>>;
