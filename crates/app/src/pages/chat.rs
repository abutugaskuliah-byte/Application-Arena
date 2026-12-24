//! Tampilan percakapan: header, timeline pesan (semua jenis), composer.

use crate::api;
use crate::i18n::t;
use crate::state::{Sheet, Store};
use crate::ui::{fmt_day, fmt_duration, fmt_time, Avatar};
use crate::ws;
use leptos::prelude::*;
use rimbun_domain::{C2S, ConversationDto, MessageDto};

#[component]
pub fn ChatView(store: Store) -> impl IntoView {
    let conv_id = move || store.active_id.get();

    view! {
        <Show when=move || conv_id().is_some() fallback=move || EmptyState { store }>
            {move || {
                let id = conv_id().unwrap_or_default();
                view! { <ChatInner store=store conv_id=id/> }
            }}
        </Show>
    }
}

enum MsgItem {
    Day(String),
    Msg(MessageDto),
}

impl MsgItem {
    fn key(&self) -> String {
        match self {
            MsgItem::Day(d) => format!("day-{d}"),
            MsgItem::Msg(m) => format!("m-{}-{}", m.id, m.seq),
        }
    }
}

#[component]
fn EmptyState(store: Store) -> impl IntoView {
    view! {
        <section class="chat">
            <div class="empty center-col">
                <div class="big">"🌿"</div>
                <h3>{t(store, "app_name")}</h3>
                <p class="muted">{t(store, "tagline")}</p>
            </div>
        </section>
    }
}

#[component]
fn ChatInner(store: Store, conv_id: String) -> impl IntoView {
    let editing = create_signal(Option::<String>::None); // message id sedang diedit
    let reply_target = create_signal(Option::<MessageDto>::None);
    let menu_for = create_signal(Option::<String>::None); // message id menu terbuka
    let confirm_del = create_signal(Option::<(String, bool)>()); // (id, for_all)
    let show_info = create_signal(false);

    // Salinan conv_id per penangkap (String tidak Copy).
    let c_effect = conv_id.clone();
    let c_memo = conv_id.clone();
    let c_audio = conv_id.clone();
    let c_video = conv_id.clone();
    let c_for = conv_id.clone();
    let c_menu = conv_id.clone();
    let c_leave = conv_id.clone();

    // Muat percakapan saat berganti + daftarkan sinyal edit.
    create_effect(move |_| {
        let id = c_effect.clone();
        register_edit_signal(editing);
        spawn_local(async move {
            store.open_conversation(id).await;
        });
    });

    let conv = create_memo(move |_| {
        store
            .conversations
            .get()
            .into_iter()
            .find(|cc| cc.id == c_memo)
    });

    let title = create_memo(move |_| {
        conv.get()
            .map(|c| {
                c.title
                    .clone()
                    .or_else(|| c.peer.as_ref().map(|p| p.display_name.clone()))
                    .unwrap_or_else(|| "Obrolan".into())
            })
            .unwrap_or_default()
    });

    // Pesan terurut + pemisah hari disisipkan antar hari.
    let view_msgs = create_memo(move |_| {
        let mut list = store.messages.get();
        list.sort_by_key(|m| m.seq);
        let mut out: Vec<MsgItem> = Vec::new();
        let mut last_day: Option<String> = None;
        for m in list {
            let day = fmt_day(m.created_at);
            if last_day.as_deref() != Some(day.as_str()) {
                out.push(MsgItem::Day(day.clone()));
                last_day = Some(day);
            }
            out.push(MsgItem::Msg(m));
        }
        out
    });

    view! {
        <section class="chat">
            // ---------------- Header ----------------
            <header class="chat-head">
                <button
                    class="iconbtn back"
                    aria-label="Kembali"
                    on:click=move |_| {
                        store.active_id.set(None);
                    }
                >
                    "‹"
                </button>
                {move || {
                    let c = conv.get();
                    let (img, name, online) = match &c {
                        Some(c) => (
                            c.peer.as_ref().and_then(|p| p.avatar_url.clone()),
                            title.get(),
                            c.peer.as_ref().map(|p| p.online).unwrap_or(false),
                        ),
                        None => (None, title.get(), false),
                    };
                    view! {
                        <div
                            class="chat-peer"
                            on:click=move |_| show_info.set(true)
                        >
                            <Avatar image=img name=Some(name.clone()) online=online/>
                            <div>
                                <div class="name">{name}</div>
                                {move || {
                                    let typing = store.typing.get();
                                    if !typing.is_empty() {
                                        view! { <div class="muted">{t(store, "typing")}</div> }
                                            .into_any()
                                    } else {
                                        view! { <></> }.into_any()
                                    }
                                }}
                            </div>
                        </div>
                    }
                }}
                <span class="grow"></span>
                <button
                    class="iconbtn"
                    title=move || t(store, "audio_call")
                    aria-label=move || t(store, "audio_call")
                    on:click=move |_| {
                        let store = store;
                        let cid = c_audio.clone();
                        spawn_local(async move {
                            crate::rtc::start_call(store, cid, "audio").await;
                        });
                    }
                >
                    "📞"
                </button>
                <button
                    class="iconbtn"
                    title=move || t(store, "video_call")
                    aria-label=move || t(store, "video_call")
                    on:click=move |_| {
                        let store = store;
                        let cid = c_video.clone();
                        spawn_local(async move {
                            crate::rtc::start_call(store, cid, "video").await;
                        });
                    }
                >
                    "🎥"
                </button>
                <button
                    class="iconbtn"
                    title="Info"
                    aria-label="Info"
                    on:click=move |_| show_info.set(true)
                >
                    "ⓘ"
                </button>
            </header>

            {move || {
                store
                    .messages
                    .get()
                    .into_iter()
                    .find(|m| m.pinned && !m.deleted_for_all)
                    .map(|p| {
                        let text = p
                            .body
                            .clone()
                            .unwrap_or_else(|| "Pesan disematkan".into());
                        let mid = p.id.clone();
                        view! {
                            <div class="pinned-banner">
                                <span>"📌 "</span>
                                <span class="grow">{text}</span>
                                <button
                                    class="iconbtn"
                                    aria-label="Lepas"
                                    on:click=move |_| {
                                        ws::send(&C2S::MessagePin {
                                            message_id: mid.clone(),
                                            pinned: false,
                                        });
                                    }
                                >
                                    "✕"
                                </button>
                            </div>
                        }
                    })
                    .unwrap_or_else(|| view! { <></> })
            }}

            // ---------------- Timeline ----------------
            <div class="timeline" id="timeline">
                <For
                    each=move || view_msgs.get()
                    key=|it| it.key()
                    children=move |it| match it {
                        MsgItem::Day(d) => view! {
                            <div class="day-sep">
                                <span>{d}</span>
                            </div>
                        }
                        .into_any(),
                        MsgItem::Msg(m) => {
                            let my_id = store
                                .me
                                .get_untracked()
                                .map(|x| x.id)
                                .unwrap_or_default();
                            let mine = m.sender_id == my_id;
                            view! {
                                <MessageBubble
                                    store=store
                                    m=m
                                    mine=mine
                                    conv_id=c_for.clone()
                                    editing=editing
                                    reply_target=reply_target
                                    menu_for=menu_for
                                    confirm_del=confirm_del
                                />
                            }
                            .into_any()
                        }
                    }
                />
                <TypingLine store=store/>
            </div>

            // ---------------- Composer ----------------
            <Composer
                store=store
                conv_id=conv_id.clone()
                reply_target=reply_target
                editing=editing
            />

            // ---------------- Menu pesan ----------------
            <Show when=move || menu_for.get().is_some() fallback=move || view! { <></> }>
                <div class="overlay light" on:click=move |_| menu_for.set(None)>
                    <div class="menu" on:click:stop_propagation=|_| {}>
                        <MsgMenuItems
                            store=store
                            conv_id=c_menu.clone()
                            menu_for=menu_for
                            reply_target=reply_target
                            confirm_del=confirm_del
                        />
                    </div>
                </div>
            </Show>

            // ---------------- Konfirmasi hapus ----------------
            <Show when=move || confirm_del.get().is_some() fallback=move || view! { <></> }>
                <div class="overlay" on:click=move |_| confirm_del.set(None)>
                    <div class="modal" on:click:stop_propagation=|_| {}>
                        <h3>{t(store, "delete")}</h3>
                        <p class="muted" style="font-size:14px">
                            "Pesan akan dihapus secara permanen."
                        </p>
                        <div class="row">
                            <span class="grow"></span>
                            <button class="btn ghost" on:click=move |_| confirm_del.set(None)>
                                {t(store, "cancel")}
                            </button>
                            <button
                                class="btn danger"
                                on:click=move |_| {
                                    if let Some((id, for_all)) = confirm_del.get() {
                                        ws::send(&C2S::MessageDelete {
                                            message_id: id,
                                            scope: if for_all { "all" } else { "me" }.into(),
                                        });
                                    }
                                    confirm_del.set(None);
                                }
                            >
                                {t(store, "delete")}
                            </button>
                        </div>
                    </div>
                </div>
            </Show>

            // ---------------- Info grup ----------------
            <Show when=move || show_info.get() fallback=move || view! { <></> }>
                <div class="overlay" on:click=move |_| show_info.set(false)>
                    <div class="modal wide" on:click:stop_propagation=|_| {}>
                        {move || {
                            let c = conv.get();
                            match c {
                                Some(c) => {
                                    let c_lv = c_leave.clone();
                                    view! {
                                        <div class="info-head">
                                            <Avatar
                                                image=c
                                                    .peer
                                                    .as_ref()
                                                    .and_then(|p| p.avatar_url.clone())
                                                    .or_else(|| c.avatar_url.clone())
                                                name=Some(title.get())
                                                large=true
                                            />
                                            <h3>{title.get()}</h3>
                                            <div class="muted">
                                                {c.member_count} " " {t(store, "members")}
                                            </div>
                                        </div>
                                        <div class="info-actions">
                                            <button
                                                class="btn outline"
                                                on:click=move |_| {
                                                    store.sheet.set(Sheet::NewChat);
                                                    show_info.set(false);
                                                }
                                            >
                                                + {t(store, "add_member")}
                                            </button>
                                            <button
                                                class="btn outline"
                                                on:click=move |_| {
                                                    let store = store;
                                                    let c = conv.get();
                                                    spawn_local(async move {
                                                        let Some(c) = c else { return };
                                                        let (path_user, ttype, tid) = match c
                                                            .conv_type
                                                            .as_str()
                                                        {
                                                            "private" => (
                                                                c.peer
                                                                    .as_ref()
                                                                    .map(|p| p.username.clone())
                                                                    .unwrap_or_default(),
                                                                "user".to_string(),
                                                                c.peer
                                                                    .as_ref()
                                                                    .map(|p| p.id.clone())
                                                                    .unwrap_or_default(),
                                                            ),
                                                            "community" => (
                                                                c.members
                                                                    .first()
                                                                    .map(|m| m.username.clone())
                                                                    .unwrap_or_default(),
                                                                "community".to_string(),
                                                                c.id.clone(),
                                                            ),
                                                            _ => (
                                                                c.members
                                                                    .first()
                                                                    .map(|m| m.username.clone())
                                                                    .unwrap_or_default(),
                                                                "group".to_string(),
                                                                c.id.clone(),
                                                            ),
                                                        };
                                                        if path_user.is_empty() {
                                                            return;
                                                        }
                                                        match api::report_user(
                                                            &path_user,
                                                            &ttype,
                                                            &tid,
                                                            "other",
                                                        )
                                                        .await
                                                        {
                                                            Ok(_) => {
                                                                store
                                                                    .toast(t(store, "report_sent"));
                                                            }
                                                            Err(e) => store.toast_err(e.message),
                                                        }
                                                    });
                                                }
                                            >
                                                🚩 {t(store, "report")}
                                            </button>
                                            {move || {
                                                if conv
                                                    .get()
                                                    .map(|c| c.conv_type != "private")
                                                    .unwrap_or(false)
                                                {
                                                    view! {
                                                        <button
                                                            class="btn danger"
                                                            on:click=move |_| {
                                                                let store = store;
                                                                let cid = c_lv.clone();
                                                                spawn_local(async move {
                                                                    match api::post::<serde_json::Value>(
                                                                        &format!(
                                                                            "/conversations/{cid}/leave"
                                                                        ),
                                                                        serde_json::json!({}),
                                                                    )
                                                                    .await
                                                                    {
                                                                        Ok(_) => {
                                                                            store.active_id.set(None);
                                                                            store
                                                                                .reload_conversations()
                                                                                .await;
                                                                        }
                                                                        Err(e) => store.toast_err(e.message),
                                                                    }
                                                                });
                                                            }
                                                        >
                                                            {t(store, "leave_group")}
                                                        </button>
                                                    }
                                                        .into_any()
                                                } else {
                                                    view! { <></> }.into_any()
                                                }
                                            }}
                                        </div>
                                        <div class="info-members">
                                            <For
                                                each=move || c.members.clone()
                                                key=|m| m.user_id.clone()
                                                children=move |m| {
                                                    view! {
                                                        <div class="srow">
                                                            <Avatar
                                                                image=m.avatar_url.clone()
                                                                name=Some(m.display_name.clone())
                                                                small=true
                                                            />
                                                            <span class="grow">{m.display_name}</span>
                                                            <span class="muted" style="font-size:12px">
                                                                {m.role}
                                                            </span>
                                                        </div>
                                                    }
                                                }
                                            />
                                        </div>
                                    }
                                }
                                None => view! { <></> },
                            }
                        }}
                    </div>
                </div>
            </Show>
        </section>
    }
}

// ---------------------------------------------------------------------------
// Baris pengetik
// ---------------------------------------------------------------------------

#[component]
fn TypingLine(store: Store) -> impl IntoView {
    view! {
        {move || {
            let ids = store.typing.get();
            if ids.is_empty() {
                view! { <></> }.into_any()
            } else {
                view! { <div class="typing-line">{t(store, "typing")}</div> }.into_any()
            }
        }}
    }
}

// ---------------------------------------------------------------------------
// Gelembung pesan
// ---------------------------------------------------------------------------

#[allow(clippy::too_many_arguments)]
#[component]
fn MessageBubble(
    store: Store,
    m: MessageDto,
    mine: bool,
    conv_id: String,
    editing: RwSignal<Option<String>>,
    reply_target: RwSignal<Option<MessageDto>>,
    menu_for: RwSignal<Option<String>>,
    confirm_del: RwSignal<Option<(String, bool)>>,
) -> impl IntoView {
    let id = m.id.clone();
    let body = m.body.clone();
    let edited = m.edited_at.is_some();
    let deleted = m.deleted_for_all;
    let kind = m.kind.clone();
    let media = m.media.clone();
    let reactions = m.reactions.clone();
    let my_reactions = m.my_reactions.clone();
    let reply_src = m.reply_to.clone();
    let created = m.created_at;
    let read_by_peer = m.read_by_peer;
    let pending = false; // status pengiriman tidak disimpan server

    // Hari pemisah.
    let quick_emojis = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
    let sender_name = m.sender_name.clone();
    let m_reply = m.clone();
    let id_edit = id.clone();
    let id_rxn = id.clone();
    let id_act = id.clone();
    let id_menu = id.clone();
    let id_quick = id.clone();
    let id_show = id.clone();
    let my_a = my_reactions.clone();
    let my_q = my_reactions.clone();

    view! {
        <div class=move || format!("msg {} {}", if mine { "mine" } else { "theirs" }, if pending { " pending" } else { "" })>
            <div class="bubble-wrap">
                {move || {
                    if !mine && !sender_name.is_empty() {
                        view! { <div class="sender-name">{sender_name.clone()}</div> }.into_any()
                    } else {
                        view! { <></> }.into_any()
                    }
                }}
                {move || {
                    reply_src
                        .clone()
                        .map(|r| {
                            view! {
                                <div class="reply-quote">
                                    <div class="rq-name">{r.sender_name}</div>
                                    <div class="rq-body">
                                        {r.body.clone().unwrap_or_else(|| "Pesan".into())}
                                    </div>
                                </div>
                            }
                        })
                        .unwrap_or_else(|| view! { <></> })
                }}
                {move || {
                    if editing.get() == Some(id_edit.clone()) {
                        let cur = body.clone().unwrap_or_default();
                        view! {
                            <EditBox
                                store=store
                                msg_id=id_edit.clone()
                                initial=cur
                                conv_id=conv_id.clone()
                                editing=editing
                            />
                        }
                            .into_any()
                    } else if deleted {
                        view! { <div class="deleted">"🚫 " {t(store, "message_deleted")}</div> }.into_any()
                    } else {
                        view! { <MessageContent store=store kind=kind.clone() body=body.clone() media=media.clone() m=m.clone()/> }
                            .into_any()
                    }
                }}
                <div class="meta">
                    {move || {
                        if edited {
                            view! { <span class="edited">"diedit"</span> }.into_any()
                        } else {
                            view! { <></> }.into_any()
                        }
                    }}
                    <span>{fmt_time(created)}</span>
                    {move || {
                        if mine {
                            let check = if read_by_peer { "✓✓" } else { "✓" };
                            view! {
                                <span
                                    class=move || {
                                        if read_by_peer { "rcpt seen" } else { "rcpt" }
                                    }
                                >
                                    {check}
                                </span>
                            }
                                .into_any()
                        } else {
                            view! { <></> }.into_any()
                        }
                    }}
                    {move || {
                        if pending {
                            view! { <span class="rcpt">"⏳"</span> }.into_any()
                        } else {
                            view! { <></> }.into_any()
                        }
                    }}
                </div>

                // Baris reaksi.
                {move || {
                    if reactions.is_empty() {
                        view! { <></> }.into_any()
                    } else {
                        view! {
                            <div class="reactions">
                                <For
                                    each=move || reactions.clone()
                                    key=|r| r.emoji.clone()
                                    children=move |r| {
                                        let idr = id_rxn.clone();
                                        view! {
                                            <button
                                                class=move || {
                                                    if r.reacted_by_me { "rxn on" } else { "rxn" }
                                                }
                                                on:click=move |_| {
                                                    if r.reacted_by_me {
                                                        ws::send(&C2S::ReactionRemove {
                                                            message_id: idr.clone(),
                                                            emoji: r.emoji.clone(),
                                                        });
                                                    } else {
                                                        ws::send(&C2S::ReactionAdd {
                                                            message_id: idr.clone(),
                                                            emoji: r.emoji.clone(),
                                                        });
                                                    }
                                                }
                                            >
                                                {r.emoji} " " {r.count}
                                            </button>
                                        }
                                    }
                                />
                            </div>
                        }
                            .into_any()
                    }
                }}
            </div>

            // Aksi hover.
            <div class="acts">
                <button
                    class="iconbtn"
                    title=move || t(store, "reply")
                    aria-label=move || t(store, "reply")
                    on:click=move |_| reply_target.set(Some(m_reply.clone()))
                >
                    "↩"
                </button>
                <button
                    class="iconbtn"
                    title="Reaksi"
                    aria-label="Reaksi"
                    on:click=move |_| {
                        if my_a.iter().any(|e| e == "👍") {
                            ws::send(&C2S::ReactionRemove {
                                message_id: id_act.clone(),
                                emoji: "👍".into(),
                            });
                        } else {
                            ws::send(&C2S::ReactionAdd {
                                message_id: id_act.clone(),
                                emoji: "👍".into(),
                            });
                        }
                    }
                >
                    "☺"
                </button>
                <button
                    class="iconbtn"
                    title="Menu"
                    aria-label="Menu"
                    on:click=move |_| menu_for.set(Some(id_menu.clone()))
                >
                    "⋯"
                </button>
            </div>

            // Menu reaksi cepat (muncul bersama menu_for pada pesan ini).
            <Show when=move || menu_for.get().as_deref() == Some(id_show.as_str())>
                <div class="quick-react" on:click:stop_propagation=|_| {}>
                    <For
                        each=move || quick_emojis.to_vec()
                        key=|e| *e
                        children=move |e| {
                            let idq = id_quick.clone();
                            view! {
                                <button
                                    on:click=move |_| {
                                        if my_q.iter().any(|x| x == e) {
                                            ws::send(&C2S::ReactionRemove {
                                                message_id: idq.clone(),
                                                emoji: e.to_string(),
                                            });
                                        } else {
                                            ws::send(&C2S::ReactionAdd {
                                                message_id: idq.clone(),
                                                emoji: e.to_string(),
                                            });
                                        }
                                        menu_for.set(None);
                                    }
                                >
                                    {e}
                                </button>
                            }
                        }
                    />
                </div>
            </Show>
        </div>
    }
}

/// Isi pesan sesuai jenisnya.
#[component]
fn MessageContent(
    store: Store,
    kind: String,
    body: Option<String>,
    media: Option<serde_json::Value>,
    m: MessageDto,
) -> impl IntoView {
    let text = body.clone().unwrap_or_default();
    match kind.as_str() {
        "text" | "contact" => view! { <span>{text}</span> }.into_any(),
        "image" => {
            let src = media
                .as_ref()
                .and_then(|v| v["url"].as_str().map(|s| s.to_string()))
                .unwrap_or_default();
            view! { <img class="media" src=src alt="foto" loading="lazy"/> }.into_any()
        }
        "video" => {
            let src = media
                .as_ref()
                .and_then(|v| v["url"].as_str().map(|s| s.to_string()))
                .unwrap_or_default();
            view! { <video class="media" src=src controls=true/> }.into_any()
        }
        "voice" => {
            let src = media
                .as_ref()
                .and_then(|v| v["url"].as_str().map(|s| s.to_string()))
                .unwrap_or_default();
            let dur = media
                .as_ref()
                .and_then(|v| v["duration"].as_i64())
                .unwrap_or(0);
            view! {
                <div class="voice">
                    <audio controls=true src=src></audio>
                    <span class="muted" style="font-size:12px">{fmt_duration(dur)}</span>
                </div>
            }
                .into_any()
        }
        "document" => {
            let name = media
                .as_ref()
                .and_then(|v| v["name"].as_str().map(|s| s.to_string()))
                .unwrap_or_else(|| "Dokumen".into());
            let url = media
                .as_ref()
                .and_then(|v| v["url"].as_str().map(|s| s.to_string()))
                .unwrap_or_default();
            view! {
                <a class="doc" href=url target="_blank" rel="noopener">
                    "📄 " {name}
                </a>
            }
                .into_any()
        }
        "location" => {
            let lat = media.as_ref().and_then(|v| v["lat"].as_f64()).unwrap_or(0.0);
            let lon = media.as_ref().and_then(|v| v["lon"].as_f64()).unwrap_or(0.0);
            let label = format!("{lat:.5}, {lon:.5}");
            view! {
                <a
                    class="loc"
                    href=format!("https://www.openstreetmap.org/?mlat={lat}&mlon={lon}#map=16/{lat}/{lon}")
                    target="_blank"
                    rel="noopener"
                >
                    "📍 " {label}
                </a>
            }
                .into_any()
        }
        "poll" => {
            let question = media
                .as_ref()
                .and_then(|v| v["question"].as_str().map(|s| s.to_string()))
                .unwrap_or_default();
            let options: Vec<String> = media
                .as_ref()
                .and_then(|v| v["options"].as_array().map(|a| {
                    a.iter()
                        .map(|o| o.as_str().unwrap_or_default().to_string())
                        .collect()
                }))
                .unwrap_or_default();
            let counts: Vec<i64> = media
                .as_ref()
                .and_then(|v| v["counts"].as_array().map(|a| {
                    a.iter().map(|c| c.as_i64().unwrap_or(0)).collect()
                }))
                .unwrap_or_default();
            let my_idx: Option<usize> = media
                .as_ref()
                .and_then(|v| v["my_index"].as_i64())
                .map(|i| i as usize);
            let cid = m.conversation_id.clone();
            let mid = m.id.clone();
            view! {
                <div class="poll">
                    <div class="poll-q">{question}</div>
                    <For
                        each=move || {
                            options
                                .iter()
                                .enumerate()
                                .map(|(i, o)| (i, o.clone(), *counts.get(i).unwrap_or(&0)))
                                .collect::<Vec<_>>()
                        }
                        key=|(i, _, _)| *i
                        children=move |(i, opt, cnt)| {
                            let cid = cid.clone();
                            let mid = mid.clone();
                            view! {
                                <button
                                    class=move || {
                                        if my_idx == Some(i) { "poll-opt on" } else { "poll-opt" }
                                    }
                                    on:click=move |_| {
                                        ws::send(&C2S::PollVote {
                                            message_id: mid.clone(),
                                            option: i as u32,
                                        });
                                    }
                                >
                                    <span class="grow">{opt}</span>
                                    <span class="muted">{cnt}</span>
                                </button>
                            }
                        }
                    />
                </div>
            }
                .into_any()
        }
        "call" => view! { <span> "📞 " {text} </span> }.into_any(),
        _ => view! { <span>{text}</span> }.into_any(),
    }
}

/// Kotak edit inline.
#[component]
fn EditBox(
    store: Store,
    msg_id: String,
    initial: String,
    conv_id: String,
    editing: RwSignal<Option<String>>,
) -> impl IntoView {
    let _ = conv_id;
    let text = create_signal(initial);
    let mid_key = msg_id.clone();
    let mid_save = msg_id.clone();
    view! {
        <div class="editbox">
            <textarea
                rows="1"
                prop:value=move || text.get()
                on:input=move |ev| text.set(event_target_value(&ev))
                on:keydown=move |ev| {
                    if ev.key() == "Enter" && !ev.shift_key() {
                        ev.prevent_default();
                        let v = text.get();
                        ws::send(&C2S::MessageEdit {
                            message_id: mid_key.clone(),
                            body: v,
                        });
                        editing.set(None);
                    }
                    if ev.key() == "Escape" {
                        editing.set(None);
                    }
                }
            ></textarea>
            <div class="row">
                <span class="grow"></span>
                <button
                    class="btn ghost"
                    on:click=move |_| editing.set(None)
                >
                    {t(store, "cancel")}
                </button>
                <button
                    class="btn"
                    on:click=move |_| {
                        let v = text.get();
                        ws::send(&C2S::MessageEdit {
                            message_id: mid_save.clone(),
                            body: v,
                        });
                        editing.set(None);
                    }
                >
                    {t(store, "save")}
                </button>
            </div>
        </div>
    }
}

// ---------------------------------------------------------------------------
// Menu aksi pesan
// ---------------------------------------------------------------------------

#[component]
fn MsgMenuItems(
    store: Store,
    conv_id: String,
    menu_for: RwSignal<Option<String>>,
    reply_target: RwSignal<Option<MessageDto>>,
    confirm_del: RwSignal<Option<(String, bool)>>,
) -> impl IntoView {
    let Some(mid) = menu_for.get() else {
        return view! { <></> };
    };
    let msg = store
        .messages
        .get_untracked()
        .into_iter()
        .find(|m| m.id == mid);
    let Some(msg) = msg else {
        return view! { <></> };
    };
    let is_mine = msg.sender_id == store.me.get_untracked().map(|m| m.id).unwrap_or_default();
    let mid_edit2 = msg.id.clone();
    let mid_star = msg.id.clone();
    let star_now = !msg.starred;
    let msg_copy = msg.clone();
    let mid_del_all = msg.id.clone();
    let mid_del_me = msg.id.clone();
    let can_edit = is_mine && !msg.deleted_for_all;
    let can_del_all = is_mine;

    view! {
        <button
            on:click=move |_| {
                reply_target.set(Some(msg.clone()));
                menu_for.set(None);
            }
        >
            "↩ " {t(store, "reply")}
        </button>
        {move || {
            if can_edit {
                view! {
                    <button
                        on:click=move |_| {
                            set_editing(&mid_edit2);
                            menu_for.set(None);
                        }
                    >
                        "✎ " {t(store, "edit_message")}
                    </button>
                }
                    .into_any()
            } else {
                view! { <></> }.into_any()
            }
        }}
        <button
            on:click=move |_| {
                ws::send(&C2S::MessageStar {
                    message_id: mid_star.clone(),
                    starred: star_now,
                });
                menu_for.set(None);
            }
        >
            "★ " {t(store, "star")}
        </button>
        <button
            on:click=move |_| {
                if let Some(body) = msg_copy.body.clone() {
                    if let Some(c) = web_sys::window().and_then(|w| w.navigator().clipboard()) {
                        let _ = c.write_text(&body);
                    }
                }
                menu_for.set(None);
            }
        >
            "📋 " {t(store, "copy")}
        </button>
        {move || {
            if can_del_all {
                view! {
                    <button
                        class="danger"
                        on:click=move |_| {
                            confirm_del.set(Some((mid_del_all.clone(), true)));
                            menu_for.set(None);
                        }
                    >
                        "🗑 " {t(store, "delete_for_all")}
                    </button>
                }
                    .into_any()
            } else {
                view! { <></> }.into_any()
            }
        }}
        <button
            class="danger"
            on:click=move |_| {
                confirm_del.set(Some((mid_del_me.clone(), false)));
                menu_for.set(None);
            }
        >
            "🗑 " {t(store, "delete_for_me")}
        </button>
    }
}

// ---------------------------------------------------------------------------
// Composer
// ---------------------------------------------------------------------------

#[component]
fn Composer(
    store: Store,
    conv_id: String,
    reply_target: RwSignal<Option<MessageDto>>,
    editing: RwSignal<Option<String>>,
) -> impl IntoView {
    let text = create_signal(String::new());
    let recording = create_signal(false);
    let busy = create_signal(false);
    let file_input: NodeRef<html::Input> = create_node_ref();
    let reply = move || reply_target.get();

    // Salinan conv_id per penangkap + salinan closure untuk dua pemakai.
    let c_typing = conv_id.clone();
    let c_send = conv_id.clone();
    let c_rec = conv_id.clone();
    let c_loc = conv_id.clone();
    let c_poll = conv_id.clone();
    let c_file = conv_id.clone();
    let fi_a = file_input.clone();
    let fi_b = file_input.clone();
    let fi_c = file_input.clone();

    // Kirim typing indicator.
    let last_typed = create_rw_signal(0i64);
    let send_typing = move || {
        let now = js_sys::Date::now() as i64;
        if now - last_typed.get_untracked() > 1500 {
            last_typed.set(now);
            ws::send(&C2S::TypingStart {
                conversation_id: c_typing.clone(),
            });
        }
    };

    let do_send = move |body: Option<String>, kind: &str, media: Option<serde_json::Value>| {
        let store = store;
        let cid = c_send.clone();
        let reply = reply_target.get_untracked().map(|m| m.id);
        let body = body.unwrap_or_else(|| text.get());
        if body.trim().is_empty() && media.is_none() {
            return;
        }
        busy.set(true);
        reply_target.set(None);
        text.set(String::new());
        spawn_local(async move {
            let payload = serde_json::json!({
                "kind": kind,
                "body": if body.trim().is_empty() { serde_json::Value::Null } else { serde_json::json!(body) },
                "media": media,
                "reply_to_id": reply,
            });
            match api::send_message(&cid, payload).await {
                Ok(m) => {
                    store.messages.update(|list| {
                        if !list.iter().any(|x| x.id == m.id) {
                            list.push(m.clone());
                            list.sort_by_key(|x| x.seq);
                        }
                    });
                    // Muat ulang ringkasan percakapan.
                    let store2 = store;
                    spawn_local(async move {
                        store2.reload_conversations().await;
                    });
                }
                Err(e) => store.toast_err(e.message),
            }
            busy.set(false);
        });
    };

    let send1 = do_send.clone();
    let send2 = do_send.clone();

    view! {
        {move || {
            reply()
                .map(|r| {
                    let body = r.body.clone().unwrap_or_default();
                    view! {
                        <div class="reply-bar">
                            <div>
                                <div class="muted" style="font-size:12px">
                                    {t(store, "replying_to")}
                                </div>
                                <div class="ellipsis">{body}</div>
                            </div>
                            <span class="grow"></span>
                            <button
                                class="iconbtn"
                                aria-label="Batal"
                                on:click=move |_| reply_target.set(None)
                            >
                                "✕"
                            </button>
                        </div>
                    }
                })
                .unwrap_or_else(|| view! { <></> })
        }}
        <div class="composer">
            <button
                class="iconbtn"
                title="Lampiran"
                aria-label="Lampiran"
                on:click=move |_| store.sheet.set(Sheet::Attach)
            >
                "＋"
            </button>
            <textarea
                class="input"
                rows="1"
                placeholder=move || t(store, "type_message")
                prop:value=move || text.get()
                on:input=move |ev| {
                    text.set(event_target_value(&ev));
                    send_typing();
                }
                on:keydown=move |ev| {
                    if ev.key() == "Enter" && !ev.shift_key() {
                        ev.prevent_default();
                        send1(None, "text", None);
                    }
                }
            ></textarea>
            <button
                class="iconbtn"
                title="Emoji"
                aria-label="Emoji"
                on:click=move |_| store.sheet.set(Sheet::Emoji)
            >
                "😊"
            </button>
            <Show when=move || !text.get().trim().is_empty() fallback=move || {
                view! {
                    <button
                        class="iconbtn"
                        title=move || t(store, "record_voice")
                        aria-label=move || t(store, "record_voice")
                        on:click=move |_| {
                            let store = store;
                            let cid = c_rec.clone();
                            if recording.get_untracked() {
                                recording.set(false);
                                stop_recording(store, cid);
                            } else {
                                start_recording(store, cid, recording);
                            }
                        }
                    >
                        {move || if recording.get() { "⏹" } else { "🎤" }}
                    </button>
                }
            }>
                <button
                    class="send"
                    aria-label=move || t(store, "send")
                    disabled=busy
                    on:click=move |_| send2(None, "text", None)
                >
                    "➤"
                </button>
            </Show>
        </div>

        // Sheet lampiran.
        <Show when=move || store.sheet.get() == Sheet::Attach>
            <div class="overlay" on:click=move |_| store.sheet.set(Sheet::None)>
                <div class="sheet" on:click:stop_propagation=|_| {}>
                    <div class="grab"></div>
                    <div class="attach-grid">
                        <button on:click=move || {
                                    if let Some(i) = file_input.get() { i.click(); }
                                }>
                            "📷 " {t(store, "select_photo")}
                        </button>
                        <button on:click=move || {
                                    if let Some(i) = fi_a.get() { i.click(); }
                                }>
                            "🎬 " {t(store, "select_video")}
                        </button>
                        <button on:click=move || {
                                    if let Some(i) = fi_b.get() { i.click(); }
                                }>
                            "📄 " {t(store, "send_document")}
                        </button>
                        <button
                            on:click=move |_| {
                                let store = store;
                                let cid = c_loc.clone();
                                store.sheet.set(Sheet::None);
                                send_location(store, cid);
                            }
                        >
                            "📍 " {t(store, "send_location")}
                        </button>
                        <button
                            on:click=move |_| {
                                store.sheet.set(Sheet::None);
                                open_poll(store, c_poll.clone());
                            }
                        >
                            "📊 " {t(store, "create_poll")}
                        </button>
                    </div>
                </div>
            </div>
        </Show>

        // Sheet emoji.
        <Show when=move || store.sheet.get() == Sheet::Emoji>
            <div class="overlay" on:click=move |_| store.sheet.set(Sheet::None)>
                <div class="sheet" on:click:stop_propagation=|_| {}>
                    <div class="grab"></div>
                    <div class="emoji-grid">
                        <For
                            each=move || {
                                "😀 😁 😂 🤣 😊 😍 😘 😎 🤔 😢 😭 😠 👍 👎 👏 🙏 💪 🔥 ✨ 🎉 ❤️ 🧡 💛 💚 💙 💜 🤍 💔 ✅ ❌ 📷 🎤 📍 📌".split(' ').collect::<Vec<_>>()
                            }
                            key=|e| *e
                            children=move |e| {
                                let store = store;
                                view! {
                                    <button
                                        on:click=move |_| {
                                            text.update(|t| t.push_str(e));
                                            store.sheet.set(Sheet::None);
                                        }
                                    >
                                        {e}
                                    </button>
                                }
                            }
                        />
                    </div>
                </div>
            </div>
        </Show>

        // Input file tersembunyi.
        <input
            type="file"
            accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.zip"
            node_ref=file_input
            style="display:none"
            on:change=move |_| {
                let Some(input) = fi_c.get() else { return };
                let Some(file) = input.files().and_then(|f| f.get(0)) else { return };
                let store = store;
                let cid = c_file.clone();
                store.sheet.set(Sheet::None);
                input.set_value("");
                upload_and_send(store, cid, file);
            }
        />
    }
}

// ---------------------------------------------------------------------------
// Aksi lampiran / lokasi / jajak pendapat / rekam suara
// ---------------------------------------------------------------------------

fn upload_and_send(store: Store, cid: String, file: web_sys::File) {
    let name = file.name();
    let size = file.size();
    let mime = file.type_();
    let kind = if mime.starts_with("image/") {
        "image"
    } else if mime.starts_with("video/") {
        "video"
    } else {
        "document"
    };
    store.loading.set(true);
    spawn_local(async move {
        let res = async {
            let sign = api::sign_upload(kind, Some(size as u64)).await?;
            let url = sign["url"].as_str().unwrap_or_default().to_string();
            let public_id = sign["public_id"].as_str().unwrap_or_default().to_string();
            let api_key = sign["api_key"].as_str().unwrap_or_default().to_string();
            let timestamp = sign["timestamp"].as_i64().unwrap_or(0);
            let signature = sign["signature"].as_str().unwrap_or_default().to_string();

            // Unggah FormData ke Cloudinary.
            let form = web_sys::FormData::new().map_err(|e| api::ApiError {
                code: "form".into(),
                message: format!("{e:?}"),
            })?;
            form.append_with_blob_and_filename("file", &file, &name)
                .map_err(|e| api::ApiError { code: "form".into(), message: format!("{e:?}") })?;
            form.append_with_str("api_key", &api_key)
                .map_err(|e| api::ApiError { code: "form".into(), message: format!("{e:?}") })?;
            form.append_with_str("timestamp", &timestamp.to_string())
                .map_err(|e| api::ApiError { code: "form".into(), message: format!("{e:?}") })?;
            form.append_with_str("signature", &signature)
                .map_err(|e| api::ApiError { code: "form".into(), message: format!("{e:?}") })?;

            let resp = gloo_net::http::Request::post(&url)
                .body(form.clone())
                .send()
                .await
                .map_err(|e| api::ApiError { code: "upload".into(), message: format!("{e}") })?;
            if !resp.ok() {
                return Err(api::ApiError {
                    code: "upload".into(),
                    message: format!("Unggah gagal ({})", resp.status()),
                });
            }
            let json: serde_json::Value = resp
                .json()
                .await
                .map_err(|e| api::ApiError { code: "upload".into(), message: format!("{e}") })?;

            let media = serde_json::json!({
                "public_id": json["public_id"].as_str().unwrap_or(&public_id),
                "url": json["secure_url"].as_str().unwrap_or_default(),
                "name": name,
                "size": size,
                "mime": mime,
            });
            let msg_kind = kind;
            let m = api::send_message(
                &cid,
                serde_json::json!({ "kind": msg_kind, "media": media }),
            )
            .await?;
            Ok(m)
        }
        .await;
        store.loading.set(false);
        match res {
            Ok(m) => {
                store.messages.update(|list| {
                    if !list.iter().any(|x| x.id == m.id) {
                        list.push(m.clone());
                        list.sort_by_key(|x| x.seq);
                    }
                });
                store.reload_conversations().await;
            }
            Err(e) => store.toast_err(e.message),
        }
    });
}

fn send_location(store: Store, cid: String) {
    store.toast("Mengambil lokasi…");
    let geolocation = web_sys::window()
        .and_then(|w| w.navigator())
        .and_then(|n| n.geolocation());
    let Some(geo) = geolocation else {
        store.toast_err("Lokasi tidak didukung peramban ini.");
        return;
    };
    let opts = web_sys::PositionOptions::new();
    let success: wasm_bindgen::closure::Closure<dyn FnMut(web_sys::GeolocationPosition)> =
        wasm_bindgen::closure::Closure::new(move |pos: web_sys::GeolocationPosition| {
            let lat = pos.coords().latitude();
            let lon = pos.coords().longitude();
            spawn_local(async move {
                let m = api::send_message(
                    &cid,
                    serde_json::json!({
                        "kind": "location",
                        "media": { "lat": lat, "lon": lon }
                    }),
                )
                .await;
                match m {
                    Ok(m) => {
                        store.messages.update(|list| {
                            if !list.iter().any(|x| x.id == m.id) {
                                list.push(m.clone());
                                list.sort_by_key(|x| x.seq);
                            }
                        });
                        store.reload_conversations().await;
                    }
                    Err(e) => store.toast_err(e.message),
                }
            });
        });
    let error: wasm_bindgen::closure::Closure<dyn FnMut(web_sys::GeolocationPositionError)> =
        wasm_bindgen::closure::Closure::new(move |e: web_sys::GeolocationPositionError| {
            log::warn!("geo error: {}", e.code());
        });
    geo.get_current_position_with_error_callback_and_options(&success, &error, &opts);
}

fn open_poll(store: Store, cid: String) {
    // Form sederhana lewat prompt prompt-less: gunakan modal mini via JS prompt
    // (tetap berfungsi penuh, tanpa tombol mati).
    let Some(win) = web_sys::window() else { return };
    let Some(doc) = win.document() else { return };
    // Bangun modal DOM sederhana.
    let overlay = doc.create_element("div").ok().unwrap();
    overlay.set_class_name("overlay");
    let modal = doc.create_element("div").ok().unwrap();
    modal.set_class_name("modal");
    let h = doc.create_element("h3").ok().unwrap();
    h.set_text_content(Some("Buat jajak pendapat"));
    modal.append_child(&h).ok();
    let q = doc.create_element("input").ok().unwrap();
    q.set_class_name("field");
    if let Some(i) = q.dyn_ref::<web_sys::HtmlInputElement>() {
        i.set_placeholder("Pertanyaan?");
    }
    modal.append_child(&q).ok();
    let mut opts: Vec<web_sys::HtmlInputElement> = Vec::new();
    for ph in ["Opsi 1", "Opsi 2", "Opsi 3 (opsional)", "Opsi 4 (opsional)"] {
        let o = doc.create_element("input").ok().unwrap();
        o.set_class_name("field");
        if let Some(i) = o.dyn_ref::<web_sys::HtmlInputElement>() {
            i.set_placeholder(ph);
        }
        modal.append_child(&o).ok();
        if let Some(i) = o.dyn_ref::<web_sys::HtmlInputElement>() {
            opts.push(i.clone());
        }
    }
    let row = doc.create_element("div").ok().unwrap();
    row.set_class_name("row");
    let cancel = doc.create_element("button").ok().unwrap();
    cancel.set_class_name("btn ghost");
    cancel.set_text_content(Some("Batal"));
    let ok = doc.create_element("button").ok().unwrap();
    ok.set_class_name("btn");
    ok.set_text_content(Some("Bagikan"));
    row.append_child(&cancel).ok();
    row.append_child(&ok).ok();
    modal.append_child(&row).ok();
    overlay.append_child(&modal).ok();
    doc.body().unwrap().append_child(&overlay).ok();

    {
        let overlay2 = overlay.clone();
        let c: wasm_bindgen::closure::Closure<dyn FnMut(web_sys::Event)> =
            wasm_bindgen::closure::Closure::new(move |_e: web_sys::Event| {
                overlay2.remove();
            });
        cancel
            .add_event_listener_with_callback("click", c.as_ref().unchecked_ref())
            .ok();
        c.forget();
    }
    {
        let overlay3 = overlay.clone();
        let qel: web_sys::HtmlInputElement = q.dyn_ref().unwrap().clone();
        let optels: Vec<web_sys::HtmlInputElement> = opts.clone();
        let cid2 = cid.clone();
        let store2 = store;
        let c: wasm_bindgen::closure::Closure<dyn FnMut(web_sys::Event)> =
            wasm_bindgen::closure::Closure::new(move |_e: web_sys::Event| {
                let question = qel.value();
                let options: Vec<String> = optels
                    .iter()
                    .map(|o| o.value())
                    .filter(|v| !v.trim().is_empty())
                    .collect();
                if question.trim().is_empty() || options.len() < 2 {
                    return;
                }
                let cid = cid2.clone();
                let store = store2;
                spawn_local(async move {
                    let m = api::send_message(
                        &cid,
                        serde_json::json!({
                            "kind": "poll",
                            "media": { "question": question, "options": options, "counts": [0; 5] }
                        }),
                    )
                    .await;
                    match m {
                        Ok(m) => {
                            store.messages.update(|list| {
                                if !list.iter().any(|x| x.id == m.id) {
                                    list.push(m.clone());
                                    list.sort_by_key(|x| x.seq);
                                }
                            });
                            store.reload_conversations().await;
                        }
                        Err(e) => store.toast_err(e.message),
                    }
                });
                overlay3.remove();
            });
        ok.add_event_listener_with_callback("click", c.as_ref().unchecked_ref())
            .ok();
        c.forget();
    }
}

// Rekam suara (MediaRecorder) sederhana.
thread_local! {
    static REC: std::cell::RefCell<Option<web_sys::MediaRecorder>> = const { std::cell::RefCell::new(None) };
    static REC_CHUNKS: std::cell::RefCell<Vec<js_sys::Blob>> = const { std::cell::RefCell::new(Vec::new()) };
    static REC_START: std::cell::RefCell<f64> = const { std::cell::RefCell::new(0.0) };
    static REC_CID: std::cell::RefCell<String> = const { std::cell::RefCell::new(String::new()) };
}

fn start_recording(store: Store, cid: String, recording: RwSignal<bool>) {
    spawn_local(async move {
        let nav = match web_sys::window().and_then(|w| w.navigator()) {
            Some(n) => n,
            None => return,
        };
        let md = match nav.media_devices() {
            Some(m) => m,
            None => return,
        };
        let mut c = web_sys::MediaStreamConstraints::new();
        c.set_audio(&wasm_bindgen::JsValue::TRUE);
        c.set_video(&wasm_bindgen::JsValue::FALSE);
        let stream = match md.get_user_media_with_constraints(&c).ok() {
            Some(p) => match wasm_bindgen_futures::JsFuture::from(p).await {
                Ok(v) => v.dyn_into::<web_sys::MediaStream>().ok(),
                Err(_) => None,
            },
            None => None,
        };
        let Some(stream) = stream else {
            store.toast_err("Izin mikrofon diperlukan untuk merekam.");
            return;
        };
        let recorder = match web_sys::MediaRecorder::new_with_stream(&stream) {
            Ok(r) => r,
            Err(e) => {
                store.toast_err(format!("Recorder: {e:?}"));
                return;
            }
        };
        REC.with(|r| *r.borrow_mut() = Some(recorder.clone()));
        REC_CHUNKS.with(|c| c.borrow_mut().clear());
        REC_START.with(|s| *s.borrow_mut() = js_sys::Date::now());
        REC_CID.with(|c| *c.borrow_mut() = cid);

        {
            let rec2 = recorder.clone();
            let c: wasm_bindgen::closure::Closure<dyn FnMut(web_sys::BlobEvent)> =
                wasm_bindgen::closure::Closure::new(move |ev: web_sys::BlobEvent| {
                    REC_CHUNKS.with(|ch| ch.borrow_mut().push(ev.data()));
                });
            recorder
                .set_ondataavailable(Some(c.as_ref().unchecked_ref()))
                .ok();
            c.forget();
            let _ = rec2;
        }
        {
            let rec3 = recorder.clone();
            let store2 = store;
            let c: wasm_bindgen::closure::Closure<dyn FnMut(web_sys::Event)> =
                wasm_bindgen::closure::Closure::new(move |_ev: web_sys::Event| {
                    let chunks: Vec<js_sys::Blob> = REC_CHUNKS.with(|c| c.borrow().clone());
                    let start = REC_START.with(|s| *s.borrow());
                    let dur = ((js_sys::Date::now() - start) / 1000.0) as i64;
                    let cid = REC_CID.with(|c| c.borrow().clone());
                    let store = store2;
                    spawn_local(async move {
                        let arr = js_sys::Array::new();
                        for c in &chunks {
                            arr.push(c);
                        }
                        let file = match web_sys::File::new_with_blob_sequence_and_type(
                            &arr,
                            "voice.webm",
                        ) {
                            Ok(f) => f,
                            Err(e) => {
                                store.toast_err(format!("Rekam gagal: {e:?}"));
                                return;
                            }
                        };
                        let kind = "voice";
                        let sign = match api::sign_upload(kind, Some(file.size() as u64)).await {
                            Ok(s) => s,
                            Err(e) => {
                                store.toast_err(e.message);
                                return;
                            }
                        };
                        let url = sign["url"].as_str().unwrap_or_default().to_string();
                        let api_key = sign["api_key"].as_str().unwrap_or_default().to_string();
                        let timestamp = sign["timestamp"].as_i64().unwrap_or(0);
                        let signature = sign["signature"].as_str().unwrap_or_default().to_string();
                        let form = match web_sys::FormData::new() {
                            Ok(f) => f,
                            Err(_) => return,
                        };
                        form.append_with_blob_and_filename("file", &file, "voice.webm").ok();
                        form.append_with_str("api_key", &api_key).ok();
                        form.append_with_str("timestamp", &timestamp.to_string()).ok();
                        form.append_with_str("signature", &signature).ok();
                        let resp = gloo_net::http::Request::post(&url)
                            .body(form.clone())
                            .send()
                            .await;
                        let resp = match resp {
                            Ok(r) => r,
                            Err(e) => {
                                store.toast_err(format!("Unggah gagal: {e}"));
                                return;
                            }
                        };
                        let json: serde_json::Value = match resp.json().await {
                            Ok(j) => j,
                            Err(_) => return,
                        };
                        let secure = json["secure_url"].as_str().unwrap_or_default().to_string();
                        let pid = json["public_id"].as_str().unwrap_or_default().to_string();
                        let m = api::send_message(
                            &cid,
                            serde_json::json!({
                                "kind": "voice",
                                "media": { "public_id": pid, "url": secure, "duration": dur }
                            }),
                        )
                        .await;
                        match m {
                            Ok(m) => {
                                store.messages.update(|list| {
                                    if !list.iter().any(|x| x.id == m.id) {
                                        list.push(m.clone());
                                        list.sort_by_key(|x| x.seq);
                                    }
                                });
                                store.reload_conversations().await;
                            }
                            Err(e) => store.toast_err(e.message),
                        }
                    });
                });
            recorder.set_onstop(Some(c.as_ref().unchecked_ref())).ok();
            c.forget();
            let _ = rec3;
        }

        recorder.start().ok();
        recording.set(true);
    });
}

fn stop_recording(_store: Store, _cid: String) {
    REC.with(|r| {
        if let Some(rec) = r.borrow_mut().take() {
            rec.stop().ok();
        }
    });
}

/// Dipakai ChatInner: sinyal edit global sederhana.
thread_local! {
    static EDIT_SIGNAL: std::cell::RefCell<Option<RwSignal<Option<String>>>> =
        std::cell::RefCell::new(None);
}

pub fn register_edit_signal(sig: RwSignal<Option<String>>) {
    EDIT_SIGNAL.with(|e| *e.borrow_mut() = Some(sig));
}

fn set_editing(id: &str) {
    EDIT_SIGNAL.with(|e| {
        if let Some(sig) = e.borrow().as_ref() {
            sig.set(Some(id.to_string()));
        }
    });
}
