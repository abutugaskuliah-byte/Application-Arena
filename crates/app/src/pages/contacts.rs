//! Halaman Kontak: daftar, tambah, favorit, blokir, laporkan.

use crate::api;
use crate::i18n::t;
use crate::state::{Sheet, Store};
use crate::ui::Avatar;
use leptos::prelude::*;

#[component]
pub fn ContactsPage(store: Store) -> impl IntoView {
    let tab = create_signal("all"); // all | fav | blocked
    let contacts = create_signal(Vec::<rimbun_domain::ContactEntry>::new());
    let blocked = create_signal(Vec::<rimbun_domain::PublicProfile>::new());
    let q = create_signal(String::new());
    let err = create_signal(Option::<String>::None);

    let load = move || {
        spawn_local(async move {
            match api::contacts().await {
                Ok(c) => contacts.set(c),
                Err(e) => err.set(Some(e.message)),
            }
            match api::blocks().await {
                Ok(b) => blocked.set(b),
                Err(e) => err.set(Some(e.message)),
            }
        });
    };
    on_mount(load);

    let filtered = create_memo(move |_| {
        let q = q.get().to_lowercase();
        contacts
            .get()
            .into_iter()
            .filter(|c| {
                let fav_ok = tab.get() != "fav" || c.favorite;
                fav_ok
                    && (q.is_empty()
                        || c.profile.username.to_lowercase().contains(&q)
                        || c.profile.display_name.to_lowercase().contains(&q))
            })
            .collect::<Vec<_>>()
    });

    view! {
        <section class="page">
            <header class="page-head">
                <h2>{t(store, "contacts")}</h2>
                <span class="grow"></span>
                <button class="btn small" on:click=move |_| store.sheet.set(Sheet::NewContact)>
                    "+ " {t(store, "add_contact")}
                </button>
            </header>

            <div class="search pad">
                <input
                    placeholder=move || t(store, "search")
                    prop:value=move || q.get()
                    on:input=move |ev| q.set(event_target_value(&ev))
                />
            </div>

            <div class="tabs pad">
                <button
                    class=move || if tab.get() == "all" { "chip on" } else { "chip" }
                    on:click=move |_| tab.set("all")
                >
                    {t(store, "contacts")}
                </button>
                <button
                    class=move || if tab.get() == "fav" { "chip on" } else { "chip" }
                    on:click=move |_| tab.set("fav")
                >
                    {t(store, "favorites")}
                </button>
                <button
                    class=move || if tab.get() == "blocked" { "chip on" } else { "chip" }
                    on:click=move |_| tab.set("blocked")
                >
                    {t(store, "blocked")}
                </button>
            </div>

            <div class="page-body">
                {move || {
                    if tab.get() == "blocked" {
                        let list = blocked.get();
                        if list.is_empty() {
                            return view! { <div class="empty muted">"Belum ada yang diblokir."</div> }
                                .into_any();
                        }
                        return view! {
                            <For
                                each=move || blocked.get()
                                key=|b| b.id.clone()
                                children=move |b| {
                                    view! {
                                        <div class="srow">
                                            <Avatar
                                                image=b.avatar_url.clone()
                                                name=Some(b.display_name.clone())
                                                small=true
                                            />
                                            <div class="grow">
                                                <div class="sname">{b.display_name}</div>
                                                <div class="muted" style="font-size:12.5px">
                                                    "@" {b.username}
                                                </div>
                                            </div>
                                            <button
                                                class="btn small outline"
                                                on:click=move |_| {
                                                    let store = store;
                                                    let uname = b.username.clone();
                                                    spawn_local(async move {
                                                        match api::unblock_user(&uname).await {
                                                            Ok(_) => {
                                                                store.toast("Dibuka");
                                                                load();
                                                            }
                                                            Err(e) => store.toast_err(e.message),
                                                        }
                                                    });
                                                }
                                            >
                                                {t(store, "unblock")}
                                            </button>
                                        </div>
                                    }
                                }
                            />
                        }
                        .into_any();
                    }
                    let list = filtered.get();
                    if list.is_empty() {
                        return view! { <div class="empty muted">{t(store, "no_contacts")}</div> }
                            .into_any();
                    }
                    view! {
                        <For
                            each=move || filtered.get()
                            key=|c| c.profile.id.clone()
                            children=move |c| {
                                let p = c.profile.clone();
                                let p_msg = p.clone();
                                let p_fav = p.clone();
                                let p_blk = p.clone();
                                let p_rep = p.clone();
                                let is_fav = c.favorite;
                                let store2 = store;
                                view! {
                                    <div class="srow">
                                        <Avatar
                                            image=p.avatar_url.clone()
                                            name=Some(p.display_name.clone())
                                            online=p.online
                                            small=true
                                        />
                                        <div class="grow">
                                            <div class="sname">
                                                {if c.favorite { "⭐ " } else { "" }}
                                                {p.display_name.clone()}
                                            </div>
                                            <div class="muted" style="font-size:12.5px">
                                                "@" {p.username.clone()}
                                            </div>
                                        </div>
                                        <button
                                            class="iconbtn"
                                            title=move || t(store2, "send_message")
                                            aria-label=move || t(store2, "send_message")
                                            on:click=move |_| {
                                                let store = store2;
                                                let uname = p_msg.username.clone();
                                                spawn_local(async move {
                                                    match api::create_private(&uname).await {
                                                        Ok(c) => {
                                                            store.conversations.update(|l| {
                                                                if !l.iter().any(|x| x.id == c.id) {
                                                                    l.push(c.clone());
                                                                }
                                                            });
                                                            store.open_conversation(c.id).await;
                                                            store
                                                                .route
                                                                .set(crate::state::Route::Chats);
                                                        }
                                                        Err(e) => store.toast_err(e.message),
                                                    }
                                                });
                                            }
                                        >
                                            "💬"
                                        </button>
                                        <button
                                            class="iconbtn"
                                            title=move || t(store2, "favorite")
                                            aria-label=move || t(store2, "favorite")
                                            on:click=move |_| {
                                                let store = store2;
                                                let uname = p_fav.username.clone();
                                                let fav = !is_fav;
                                                spawn_local(async move {
                                                    match api::set_favorite(&uname, fav).await {
                                                        Ok(_) => load(),
                                                        Err(e) => store.toast_err(e.message),
                                                    }
                                                });
                                            }
                                        >
                                            {if c.favorite { "★" } else { "☆"}}
                                        </button>
                                        <button
                                            class="iconbtn"
                                            title=move || t(store2, "block")
                                            aria-label=move || t(store2, "block")
                                            on:click=move |_| {
                                                let store = store2;
                                                let uname = p_blk.username.clone();
                                                spawn_local(async move {
                                                    match api::block_user(&uname).await {
                                                        Ok(_) => {
                                                            store.toast("Diblokir");
                                                            load();
                                                        }
                                                        Err(e) => store.toast_err(e.message),
                                                    }
                                                });
                                            }
                                        >
                                            "🚫"
                                        </button>
                                        <button
                                            class="iconbtn"
                                            title=move || t(store2, "report")
                                            aria-label=move || t(store2, "report")
                                            on:click=move |_| {
                                                let store = store2;
                                                let uname = p_rep.username.clone();
                                                let uid = p_rep.id.clone();
                                                spawn_local(async move {
                                                    match api::report_user(
                                                        &uname,
                                                        "user",
                                                        &uid,
                                                        "other",
                                                    )
                                                    .await
                                                    {
                                                        Ok(_) => {
                                                            store.toast(t(store, "report_sent"));
                                                        }
                                                        Err(e) => store.toast_err(e.message),
                                                    }
                                                });
                                            }
                                        >
                                            "🚩"
                                        </button>
                                    </div>
                                }
                            }
                        />
                    }
                    .into_any()
                }}

                {move || {
                    err.get()
                        .map(|e| view! { <div class="err center">{e}</div> })
                        .unwrap_or_else(|| view! { <></> })
                }}
            </div>
        </section>
    }
}
