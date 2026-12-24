//! Kolom kiri: cerita, pencarian, daftar percakapan, sheet obrolan/kontak/komunitas baru.

use crate::api;
use crate::i18n::t;
use crate::state::{Sheet, Store};
use crate::ui::{preview_text, Avatar, fmt_time};
use leptos::prelude::*;
use rimbun_domain::ConversationDto;

#[component]
pub fn Sidebar(store: Store) -> impl IntoView {
    let tab = create_signal("all"); // all | groups | communities
    let query = create_signal(String::new());

    // Muat percakapan saat pertama kali.
    on_mount(move || {
        spawn_local(async move {
            store.reload_conversations().await;
        });
    });

    let filtered = create_memo(move |_| {
        let q = query.get().to_lowercase();
        let tab = tab.get();
        let mut list: Vec<ConversationDto> = store
            .conversations
            .get()
            .into_iter()
            .filter(|c| {
                let kind_ok = match tab {
                    "groups" => c.conv_type == "group",
                    "communities" => c.conv_type == "community",
                    _ => true,
                };
                if !kind_ok {
                    return false;
                }
                if q.is_empty() {
                    return true;
                }
                let name = c
                    .title
                    .clone()
                    .or_else(|| c.peer.as_ref().map(|p| p.display_name.clone()))
                    .unwrap_or_default()
                    .to_lowercase();
                name.contains(&q)
                    || c
                        .last_message
                        .as_ref()
                        .and_then(|m| m.body.clone())
                        .map(|b| b.to_lowercase().contains(&q))
                        .unwrap_or(false)
            })
            .collect();
        list.sort_by(|a, b| {
            b.pinned
                .cmp(&a.pinned)
                .then(b.last_message_at.cmp(&a.last_message_at))
        });
        list
    });

    view! {
        <aside class="sidebar">
            <header class="side-head">
                <div class="row">
                    <h2>{t(store, "nav_chats")}</h2>
                    <span class="grow"></span>
                    <button
                        class="iconbtn"
                        title="Profil"
                        aria-label="Profil"
                        on:click=move |_| store.sheet.set(Sheet::ProfileMenu)
                    >
                        {move || {
                            store
                                .me
                                .get()
                                .map(|m| view! { <Avatar image=m.avatar_url name=Some(m.display_name)/> }.into_any())
                                .unwrap_or_else(|| view! { <Avatar name=Some("?".into())/> }.into_any())
                        }}
                    </button>
                </div>
                <div class="search">
                    <input
                        placeholder=move || t(store, "search_hint")
                        prop:value=move || query.get()
                        on:input=move |ev| query.set(event_target_value(&ev))
                    />
                </div>
                <div class="tabs">
                    <button
                        class=move || if tab.get() == "all" { "chip on" } else { "chip" }
                        on:click=move |_| tab.set("all")
                    >
                        {t(store, "all")}
                    </button>
                    <button
                        class=move || if tab.get() == "groups" { "chip on" } else { "chip" }
                        on:click=move |_| tab.set("groups")
                    >
                        {t(store, "groups")}
                    </button>
                    <button
                        class=move || if tab.get() == "communities" { "chip on" } else { "chip" }
                        on:click=move |_| tab.set("communities")
                    >
                        {t(store, "communities")}
                    </button>
                </div>
            </header>

            <div class="conv-list">
                <Show
                    when=move || !filtered.get().is_empty()
                    fallback=move || {
                        view! {
                            <div class="empty">
                                <div class="big">"💬"</div>
                                <p>{t(store, "no_chats")}</p>
                                <p class="muted">{t(store, "no_chats_hint")}</p>
                            </div>
                        }
                    }
                >
                    <For
                        each=move || filtered.get()
                        key=|c| c.id.clone()
                        children=move |c| {
                            let cid = c.id.clone();
                            let cid_a = cid.clone();
                            let cid_b = cid.clone();
                            let cid_c = cid.clone();
                            let title = c
                                .title
                                .clone()
                                .or_else(|| c.peer.as_ref().map(|p| p.display_name.clone()))
                                .unwrap_or_else(|| "Tanpa judul".into());
                            let avatar_img = c.peer.as_ref().and_then(|p| p.avatar_url.clone());
                            let online = c.peer.as_ref().map(|p| p.online).unwrap_or(false);
                            let unread = c.unread_count;
                            let pinned = c.pinned;
                            let archived = c.archived;
                            let last = c.last_message.clone();
                            let last_at = c.last_message_at;
                            let preview = preview_text(last.as_ref());
                            let sender = last
                                .as_ref()
                                .and_then(|p| p.sender_name.clone())
                                .unwrap_or_default();
                            let mine = sender
                                == store
                                    .me
                                    .get_untracked()
                                    .map(|m| m.display_name)
                                    .unwrap_or_default();
                            let preview_line = if c.conv_type != "private" && !mine && !sender.is_empty() {
                                format!("{sender}: {preview}")
                            } else {
                                preview
                            };
                            view! {
                                <div
                                    class=move || {
                                        let mut cls = "conv".to_string();
                                        if store.active_id.get().as_deref() == Some(cid_a.as_str()) {
                                            cls.push_str(" on");
                                        }
                                        if archived {
                                            cls.push_str(" arch");
                                        }
                                        cls
                                    }
                                    on:click=move |_| {
                                        let store = store;
                                        let cid = cid_c.clone();
                                        spawn_local(async move {
                                            store.open_conversation(cid).await;
                                            store.route.set(crate::state::Route::Chats);
                                        });
                                    }
                                >
                                    <Avatar image=avatar_img name=Some(title.clone()) online=online/>
                                    <div class="conv-main">
                                        <div class="row">
                                            <span class="name">
                                                {if pinned { "📌 " } else { "" }}{title}
                                            </span>
                                            <span class="grow"></span>
                                            <span class="time">
                                                {last_at.map(fmt_time).unwrap_or_default()}
                                            </span>
                                        </div>
                                        <div class="row">
                                            <span class="prev">{preview_line}</span>
                                            {move || {
                                                let is_active = store
                                                    .active_id
                                                    .get()
                                                    .as_deref()
                                                    == Some(cid_b.as_str());
                                                let u = if is_active { 0 } else { unread };
                                                if u > 0 {
                                                    view! { <span class="badge">{u}</span> }.into_any()
                                                } else {
                                                    view! { <></> }.into_any()
                                                }
                                            }}
                                        </div>
                                    </div>
                                </div>
                            }
                        }
                    />
                </Show>
            </div>

            <button
                class="fab"
                title=move || t(store, "new_chat")
                aria-label=move || t(store, "new_chat")
                on:click=move |_| store.sheet.set(Sheet::NewChat)
            >
                "✏️"
            </button>
        </aside>
    }
}

/// Isi sheet: obrolan baru (cari orang), kontak baru, komunitas baru.
#[component]
pub fn SidebarSheets(store: Store) -> impl IntoView {
    let q = create_signal(String::new());
    let results = create_signal(Vec::<rimbun_domain::PublicProfile>::new());
    let gname = create_signal(String::new());
    let cname = create_signal(String::new());
    let err = create_signal(Option::<String>::None);

    create_effect(move |_| {
        let query = q.get();
        if query.trim().len() < 2 {
            results.set(Vec::new());
            return;
        }
        spawn_local(async move {
            gloo_timers::future::TimeoutFuture::new(350).await;
            if q.get_untracked() != query {
                return;
            }
            match api::search_users(&query).await {
                Ok(r) => {
                    let mut all = r.exact;
                    for p in r.by_name {
                        if !all.iter().any(|x| x.id == p.id) {
                            all.push(p);
                        }
                    }
                    results.set(all);
                }
                Err(e) => err.set(Some(e.message)),
            }
        });
    });

    view! {
        // ---- Obrolan baru ----
        <Show when=move || store.sheet.get() == Sheet::NewChat>
            <div class="sheet-title">{t(store, "new_chat")}</div>
            <div class="search">
                <input
                    placeholder=move || t(store, "search_hint")
                    prop:value=move || q.get()
                    on:input=move |ev| q.set(event_target_value(&ev))
                />
            </div>
            <div class="sheet-list">
                <div
                    class="srow"
                    on:click=move |_| store.sheet.set(Sheet::NewCommunity)
                >
                    "🌐 " {t(store, "new_community")}
                </div>
                <div
                    class="srow"
                    on:click=move |_| store.sheet.set(Sheet::NewContact)
                >
                    "👤 " {t(store, "new_contact")}
                </div>
                <For
                    each=move || results.get()
                    key=|u| u.id.clone()
                    children=move |u| {
                        let store = store;
                        view! {
                            <div
                                class="srow"
                                on:click=move |_| {
                                    let store = store;
                                    let uname = u.username.clone();
                                    spawn_local(async move {
                                        match api::create_private(&uname).await {
                                            Ok(c) => {
                                                store.conversations.update(|l| {
                                                    if !l.iter().any(|x| x.id == c.id) {
                                                        l.push(c.clone());
                                                    }
                                                });
                                                store.open_conversation(c.id).await;
                                                store.sheet.set(Sheet::None);
                                            }
                                            Err(e) => err.set(Some(e.message)),
                                        }
                                    });
                                }
                            >
                                <Avatar
                                    image=u.avatar_url.clone()
                                    name=Some(u.display_name.clone())
                                    small=true
                                />
                                <div>
                                    <div class="sname">{u.display_name}</div>
                                    <div class="muted" style="font-size:12.5px">
                                        "@" {u.username}
                                    </div>
                                </div>
                            </div>
                        }
                    }
                />
                {move || {
                    if q.get().len() >= 2 && results.get().is_empty() {
                        view! { <div class="muted center">"Tidak ditemukan."</div> }.into_any()
                    } else {
                        view! { <></> }.into_any()
                    }
                }}
            </div>
            {move || {
                err.get()
                    .map(|e| view! { <div class="err">{e}</div> })
                    .unwrap_or_else(|| view! { <></> })
            }}
        </Show>

        // ---- Kontak baru ----
        <Show when=move || store.sheet.get() == Sheet::NewContact>
            <div class="sheet-title">{t(store, "new_contact")}</div>
            <input
                class="field"
                placeholder="@username"
                prop:value=move || cname.get()
                on:input=move |ev| cname.set(event_target_value(&ev))
            />
            <button
                class="btn"
                on:click=move |_| {
                    let uname = cname.get().trim().trim_start_matches('@').to_string();
                    if uname.len() < 3 {
                        err.set(Some("Username minimal 3 karakter.".into()));
                        return;
                    }
                    spawn_local(async move {
                        match api::add_contact(&uname, None).await {
                            Ok(_) => {
                                store.sheet.set(Sheet::None);
                                store.toast("Kontak ditambahkan");
                            }
                            Err(e) => err.set(Some(e.message)),
                        }
                    });
                }
            >
                {t(store, "add_contact")}
            </button>
            {move || {
                err.get()
                    .map(|e| view! { <div class="err">{e}</div> })
                    .unwrap_or_else(|| view! { <></> })
            }}
        </Show>

        // ---- Komunitas baru ----
        <Show when=move || store.sheet.get() == Sheet::NewCommunity>
            <div class="sheet-title">{t(store, "new_community")}</div>
            <input
                class="field"
                placeholder="Nama komunitas"
                prop:value=move || gname.get()
                on:input=move |ev| gname.set(event_target_value(&ev))
            />
            <button
                class="btn"
                on:click=move |_| {
                    let name = gname.get();
                    if name.trim().len() < 3 {
                        err.set(Some("Nama minimal 3 karakter.".into()));
                        return;
                    }
                    spawn_local(async move {
                        match api::create_community(
                            serde_json::json!({
                                "name": name,
                                "description": ""
                            }),
                        )
                        .await
                        {
                            Ok(c) => {
                                store.conversations.update(|l| l.push(c.clone()));
                                store.open_conversation(c.id).await;
                                store.sheet.set(Sheet::None);
                            }
                            Err(e) => err.set(Some(e.message)),
                        }
                    });
                }
            >
                {t(store, "create")}
            </button>
            {move || {
                err.get()
                    .map(|e| view! { <div class="err">{e}</div> })
                    .unwrap_or_else(|| view! { <></> })
            }}
        </Show>
    }
}
