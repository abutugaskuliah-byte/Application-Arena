//! Panel Admin: statistik, pengguna, laporan, kata/username terlarang,
//! pengaturan aplikasi, mode pemeliharaan, log audit, pembersihan data.

use crate::api;
use crate::i18n::t;
use crate::state::Store;
use leptos::prelude::*;

#[component]
pub fn AdminPage(store: Store) -> impl IntoView {
    let tab = create_signal("stats");
    let err = create_signal(Option::<String>::None);

    view! {
        <section class="page">
            <header class="page-head">
                <h2>{t(store, "admin_panel")}</h2>
            </header>
            <div class="tabs pad">
                <button class=move || if tab.get() == "stats" { "chip on" } else { "chip" } on:click=move |_| tab.set("stats")>
                    {t(store, "stats")}
                </button>
                <button class=move || if tab.get() == "users" { "chip on" } else { "chip" } on:click=move |_| tab.set("users")>
                    {t(store, "users")}
                </button>
                <button class=move || if tab.get() == "reports" { "chip on" } else { "chip" } on:click=move |_| tab.set("reports")>
                    {t(store, "reports")}
                </button>
                <button class=move || if tab.get() == "moderation" { "chip on" } else { "chip" } on:click=move |_| tab.set("moderation")>
                    "Moderasi"
                </button>
                <button class=move || if tab.get() == "settings" { "chip on" } else { "chip" } on:click=move |_| tab.set("settings")>
                    {t(store, "app_settings")}
                </button>
                <button class=move || if tab.get() == "audit" { "chip on" } else { "chip" } on:click=move |_| tab.set("audit")>
                    {t(store, "audit_log")}
                </button>
                <button class=move || if tab.get() == "system" { "chip on" } else { "chip" } on:click=move |_| tab.set("system")>
                    {t(store, "maintenance")}
                </button>
            </div>
            <div class="page-body">
                {move || {
                    let e = err.get();
                    if let Some(e) = e {
                        view! { <div class="err center">{e}</div> }.into_any()
                    } else {
                        view! { <></> }.into_any()
                    }
                }}
                <Show when=move || tab.get() == "stats" fallback=move || view! { <></> }>
                    <StatsTab store=store err=err/>
                </Show>
                <Show when=move || tab.get() == "users" fallback=move || view! { <></> }>
                    <UsersTab store=store err=err/>
                </Show>
                <Show when=move || tab.get() == "reports" fallback=move || view! { <></> }>
                    <ReportsTab store=store err=err/>
                </Show>
                <Show when=move || tab.get() == "moderation" fallback=move || view! { <></> }>
                    <ModerationTab store=store err=err/>
                </Show>
                <Show when=move || tab.get() == "settings" fallback=move || view! { <></> }>
                    <SettingsTab store=store err=err/>
                </Show>
                <Show when=move || tab.get() == "audit" fallback=move || view! { <></> }>
                    <AuditTab store=store err=err/>
                </Show>
                <Show when=move || tab.get() == "system" fallback=move || view! { <></> }>
                    <SystemTab store=store err=err/>
                </Show>
            </div>
        </section>
    }
}

#[component]
fn StatsTab(store: Store, err: RwSignal<Option<String>>) -> impl IntoView {
    let stats = create_signal(Option::<serde_json::Value>::None);
    on_mount(move || {
        spawn_local(async move {
            match api::get::<serde_json::Value>("/admin/stats").await {
                Ok(s) => stats.set(Some(s)),
                Err(e) => err.set(Some(e.message)),
            }
        });
    });
    let card = |label: &'static str, key: &'static str| {
        let s = stats;
        view! {
            <div class="stat">
                <div class="stat-n">
                    {move || {
                        s.get()
                            .and_then(|v| v[key].as_u64())
                            .map(|n| n.to_string())
                            .unwrap_or_else(|| "—".into())
                    }}
                </div>
                <div class="stat-l">{label}</div>
            </div>
        }
    };
    view! {
        <div class="stats-grid">
            {card("Total pengguna", "users_total")}
            {card("Aktif 24 jam", "users_active_24h")}
            {card("Pengguna baru 7 hari", "users_new_7d")}
            {card("Percakapan", "conversations_total")}
            {card("Pesan total", "messages_total")}
            {card("Pesan 24 jam", "messages_24h")}
            {card("Laporan terbuka", "reports_open")}
            {card("Panggilan aktif", "calls_active")}
            {card("Panggilan total", "calls_total")}
            {card("Daring sekarang", "online_now")}
        </div>
    }
}

#[component]
fn UsersTab(store: Store, err: RwSignal<Option<String>>) -> impl IntoView {
    let q = create_signal(String::new());
    let items = create_signal(Vec::<serde_json::Value>::new());

    let load = move || {
        let query = q.get();
        spawn_local(async move {
            let path = if query.trim().is_empty() {
                "/admin/users?limit=50".to_string()
            } else {
                format!(
                    "/admin/users?limit=50&q={}",
                    api::urlencode(query.trim())
                )
            };
            match api::get::<serde_json::Value>(&path).await {
                Ok(v) => {
                    let list = v["items"].as_array().cloned().unwrap_or_default();
                    items.set(list);
                }
                Err(e) => err.set(Some(e.message)),
            }
        });
    };
    on_mount(load);

    view! {
        <div class="pad">
            <div class="search">
                <input
                    placeholder="Cari username / nama…"
                    prop:value=move || q.get()
                    on:input=move |ev| q.set(event_target_value(&ev))
                    on:keydown=move |ev| {
                        if ev.key() == "Enter" {
                            load();
                        }
                    }
                />
            </div>
            <button class="btn small outline" on:click=move |_| load()>
                {t(store, "search")}
            </button>
            <For
                each=move || items.get()
                key=|u| {
                    u["profile"]["id"].as_str().unwrap_or_default().to_string()
                }
                children=move |u| {
                    let store = store;
                    let uid = u["profile"]["id"].as_str().unwrap_or_default().to_string();
                    let uname = u["profile"]["username"]
                        .as_str()
                        .unwrap_or_default()
                        .to_string();
                    let dname = u["profile"]["display_name"]
                        .as_str()
                        .unwrap_or_default()
                        .to_string();
                    let role = u["role"].as_str().unwrap_or_default().to_string();
                    let status = u["status"].as_str().unwrap_or_default().to_string();
                    let uid_sel = uid.clone();
                    let uid_del = uid.clone();
                    view! {
                        <div class="srow wrap">
                            <div class="grow">
                                <div class="sname">{dname} " @" {uname}</div>
                                <div class="muted" style="font-size:12px">
                                    {t(store, "status")} ": " {status} " · " {t(store, "action")} ": " {role}
                                </div>
                            </div>
                            <select
                                class="mini"
                                on:change=move |ev| {
                                    let store = store;
                                    let action = event_target_value(&ev);
                                    if action.is_empty() {
                                        return;
                                    }
                                    spawn_local(async move {
                                        let body = if action.starts_with("role:") {
                                            serde_json::json!({
                                                "action": "set_role",
                                                "role": action.trim_start_matches("role:")
                                            })
                                        } else {
                                            serde_json::json!({
                                                "action": "set_status",
                                                "status": action
                                            })
                                        };
                                        match api::patch::<_, serde_json::Value>(
                                            &format!("/admin/users/{uid_sel}"),
                                            body,
                                        )
                                        .await
                                        {
                                            Ok(_) => store.toast("Diperbarui ✓"),
                                            Err(e) => err.set(Some(e.message)),
                                        }
                                    });
                                }
                            >
                                <option value="">"— aksi —"</option>
                                <option value="active">"Aktifkan"</option>
                                <option value="suspended">"Tangguhkan"</option>
                                <option value="frozen">"Bekukan"</option>
                                <option value="banned">"Ban"</option>
                                <option value="role:member">"Peran: member"</option>
                                <option value="role:moderator">"Peran: moderator"</option>
                                <option value="role:admin">"Peran: admin"</option>
                            </select>
                            <button
                                class="btn small danger"
                                on:click=move |_| {
                                    let store = store;
                                    let uid = uid_del.clone();
                                    spawn_local(async move {
                                        if let Some(win) = web_sys::window() {
                                            if !win
                                                .confirm(
                                                    "Hapus pengguna ini beserta datanya?",
                                                )
                                                .unwrap_or(false)
                                            {
                                                return;
                                            }
                                        }
                                        match api::delete::<serde_json::Value>(
                                            &format!("/admin/users/{uid}"),
                                        )
                                        .await
                                        {
                                            Ok(_) => store.toast("Pengguna dihapus"),
                                            Err(e) => err.set(Some(e.message)),
                                        }
                                    });
                                }
                            >
                                {t(store, "delete")}
                            </button>
                        </div>
                    }
                }
            />
        </div>
    }
}

#[component]
fn ReportsTab(store: Store, err: RwSignal<Option<String>>) -> impl IntoView {
    let items = create_signal(Vec::<serde_json::Value>::new());
    let load = move || {
        spawn_local(async move {
            match api::get::<serde_json::Value>("/admin/reports?status=open&limit=50").await {
                Ok(v) => {
                    let list = v["items"].as_array().cloned().unwrap_or_default();
                    items.set(list);
                }
                Err(e) => err.set(Some(e.message)),
            }
        });
    };
    on_mount(load);

    view! {
        <div class="pad">
            <button class="btn small outline" on:click=move |_| load()>
                {t(store, "retry")}
            </button>
            <Show
                when=move || !items.get().is_empty()
                fallback=move || { view! { <div class="muted">"Tidak ada laporan terbuka."</div> } }
            >
                <For
                    each=move || items.get()
                    key=|r| r["id"].as_str().unwrap_or_default().to_string()
                    children=move |r| {
                        let store = store;
                        let rid = r["id"].as_str().unwrap_or_default().to_string();
                        let reason = r["reason"].as_str().unwrap_or_default().to_string();
                        let ttype = r["target_type"].as_str().unwrap_or_default().to_string();
                        let target = r["target_user"]["username"]
                            .as_str()
                            .unwrap_or_default()
                            .to_string();
                        let reporter = r["reporter"]["username"]
                            .as_str()
                            .unwrap_or_default()
                            .to_string();
                        view! {
                            <div class="card">
                                <div class="sname">
                                    {ttype} " → " {if target.is_empty() { "—" } else { &target }}
                                </div>
                                <div class="muted" style="font-size:13px">
                                    "Oleh @" {reporter} " · " {reason}
                                </div>
                                <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px">
                                    <For
                                        each=move || {
                                            vec![
                                                ("dismiss", "Abaikan"),
                                                ("warn_user", "Peringatkan"),
                                                ("delete_content", "Hapus konten"),
                                                ("restrict_user", "Batasi"),
                                                ("ban_user", "Ban"),
                                            ]
                                                .into_iter()
                                                .map(|(a, l)| (a.to_string(), l.to_string()))
                                                .collect::<Vec<_>>()
                                        }
                                        key=|(a, _)| a.clone()
                                        children=move |(action, label)| {
                                            let store = store;
                                            let rid = rid.clone();
                                            view! {
                                                <button
                                                    class="btn small outline"
                                                    on:click=move |_| {
                                                        let store = store;
                                                        let rid = rid.clone();
                                                        let action = action.clone();
                                                        spawn_local(async move {
                                                            match api::patch::<_, serde_json::Value>(
                                                                &format!(
                                                                    "/admin/reports/{rid}"
                                                                ),
                                                                serde_json::json!({
                                                                    "action": action
                                                                }),
                                                            )
                                                            .await
                                                            {
                                                                Ok(_) => {
                                                                    store.toast("Selesai ✓");
                                                                    load();
                                                                }
                                                                Err(e) => err.set(Some(e.message)),
                                                            }
                                                        });
                                                    }
                                                >
                                                    {label}
                                                </button>
                                            }
                                        }
                                    />
                                </div>
                            </div>
                        }
                    }
                />
            </Show>
        </div>
    }
}

#[component]
fn ModerationTab(store: Store, err: RwSignal<Option<String>>) -> impl IntoView {
    let words = create_signal(Vec::<serde_json::Value>::new());
    let new_word = create_signal(String::new());
    let new_username = create_signal(String::new());
    let days = create_signal(String::new());

    let load = move || {
        spawn_local(async move {
            match api::get::<serde_json::Value>("/admin/banned-words").await {
                Ok(v) => {
                    let list = if let Some(a) = v.as_array() {
                        a.clone()
                    } else {
                        v["items"].as_array().cloned().unwrap_or_default()
                    };
                    words.set(list);
                }
                Err(e) => err.set(Some(e.message)),
            }
        });
    };
    on_mount(load);

    view! {
        <div class="pad">
            <h3>{t(store, "banned_words")}</h3>
            <div class="rowflex">
                <input
                    class="field"
                    placeholder="kata terlarang"
                    prop:value=move || new_word.get()
                    on:input=move |ev| new_word.set(event_target_value(&ev))
                />
                <button
                    class="btn small"
                    on:click=move |_| {
                        let w = new_word.get();
                        if w.trim().is_empty() {
                            return;
                        }
                        spawn_local(async move {
                            match api::post::<_, serde_json::Value>(
                                "/admin/banned-words",
                                serde_json::json!({ "word": w.trim() }),
                            )
                            .await
                            {
                                Ok(_) => {
                                    new_word.set(String::new());
                                    load();
                                }
                                Err(e) => err.set(Some(e.message)),
                            }
                        });
                    }
                >
                    "+"
                </button>
            </div>
            <div class="wrap-chips">
                <For
                    each=move || words.get()
                    key=|w| {
                        w["word"]
                            .as_str()
                            .map(|s| s.to_string())
                            .or_else(|| w.as_str().map(|s| s.to_string()))
                            .unwrap_or_default()
                    }
                    children=move |w| {
                        let store = store;
                        let word = w["word"]
                            .as_str()
                            .map(|s| s.to_string())
                            .or_else(|| w.as_str().map(|s| s.to_string()))
                            .unwrap_or_default();
                        let id = w["id"].as_str().unwrap_or_default().to_string();
                        view! {
                            <span class="chip">
                                {word.clone()}
                                <button
                                    class="iconbtn xs"
                                    aria-label="Hapus"
                                    on:click=move |_| {
                                        let store = store;
                                        let id = id.clone();
                                        spawn_local(async move {
                                            match api::delete::<serde_json::Value>(
                                                &format!("/admin/banned-words/{id}"),
                                            )
                                            .await
                                            {
                                                Ok(_) => load(),
                                                Err(e) => err.set(Some(e.message)),
                                            }
                                        });
                                    }
                                >
                                    "✕"
                                </button>
                            </span>
                        }
                    }
                />
            </div>

            <hr class="sep"/>
            <h3>{t(store, "banned_usernames")}</h3>
            <div class="rowflex">
                <input
                    class="field"
                    placeholder="username"
                    prop:value=move || new_username.get()
                    on:input=move |ev| new_username.set(event_target_value(&ev))
                />
                <input
                    class="field"
                    style="max-width:110px"
                    placeholder="hari (opsional)"
                    prop:value=move || days.get()
                    on:input=move |ev| days.set(event_target_value(&ev))
                />
                <button
                    class="btn small"
                    on:click=move |_| {
                        let u = new_username.get();
                        let d = days.get();
                        if u.trim().is_empty() {
                            return;
                        }
                        spawn_local(async move {
                            let body = match d.trim().parse::<i64>() {
                                Ok(n) => serde_json::json!({ "username": u.trim(), "days": n }),
                                Err(_) => serde_json::json!({ "username": u.trim() }),
                            };
                            match api::post::<_, serde_json::Value>("/admin/banned-usernames", body)
                                .await
                            {
                                Ok(_) => {
                                    new_username.set(String::new());
                                    store.toast("Ditambahkan ✓");
                                }
                                Err(e) => err.set(Some(e.message)),
                            }
                        });
                    }
                >
                    "+"
                </button>
            </div>
        </div>
    }
}

#[component]
fn SettingsTab(store: Store, err: RwSignal<Option<String>>) -> impl IntoView {
    let s = create_signal(Option::<rimbun_domain::AppSettingsDto>::None);

    on_mount(move || {
        spawn_local(async move {
            match api::get::<rimbun_domain::AppSettingsDto>("/admin/settings").await {
                Ok(v) => s.set(Some(v)),
                Err(e) => err.set(Some(e.message)),
            }
        });
    });

    let save = move || {
        let store = store;
        let cur = s.get_untracked();
        spawn_local(async move {
            let Some(cur) = cur else { return };
            match api::patch::<_, rimbun_domain::AppSettingsDto>("/admin/settings", cur).await {
                Ok(v) => {
                    s.set(Some(v));
                    store.toast("Pengaturan disimpan ✓");
                }
                Err(e) => err.set(Some(e.message)),
            }
        });
    };

    view! {
        <div class="pad">
            {move || {
                let Some(cur) = s.get() else {
                    return view! { <div class="muted">{t(store, "loading")}</div> }.into_any();
                };
                let mut cur = cur;
                view! {
                    <label class="row">
                        <span class="grow">"Pendaftaran terbuka"</span>
                        <span class="toggle">
                            <input
                                type="checkbox"
                                prop:checked=cur.signup_open
                                on:change=move |ev| {
                                    let mut c = s.get_untracked().unwrap_or_default();
                                    c.signup_open = event_target_value(&ev) == "true";
                                    s.set(Some(c.clone()));
                                    save();
                                }
                            />
                            <span class="track"></span>
                        </span>
                    </label>
                    <label class="row">
                        <span class="grow">{t(store, "maintenance")}</span>
                        <span class="toggle">
                            <input
                                type="checkbox"
                                prop:checked=cur.maintenance_mode
                                on:change=move |ev| {
                                    let mut c = s.get_untracked().unwrap_or_default();
                                    c.maintenance_mode = event_target_value(&ev) == "true";
                                    s.set(Some(c.clone()));
                                    save();
                                }
                            />
                            <span class="track"></span>
                        </span>
                    </label>
                    <div class="setrow static">
                        <span class="grow">"Mode registrasi"</span>
                        <select
                            class="mini"
                            prop:value=cur.registration_mode.clone()
                            on:change=move |ev| {
                                let mut c = s.get_untracked().unwrap_or_default();
                                c.registration_mode = event_target_value(&ev);
                                s.set(Some(c.clone()));
                                save();
                            }
                        >
                            <option value="open">"Terbuka"</option>
                            <option value="invite">"Undangan"</option>
                            <option value="closed">"Tertutup"</option>
                        </select>
                    </div>
                    <div class="rowflex">
                        <label class="label grow">
                            "Foto (MB)"
                            <input
                                class="field"
                                type="number"
                                prop:value=cur.max_photo_mb.to_string()
                                on:change=move |ev| {
                                    let mut c = s.get_untracked().unwrap_or_default();
                                    c.max_photo_mb = event_target_value(&ev).parse().unwrap_or(10);
                                    s.set(Some(c.clone()));
                                    save();
                                }
                            />
                        </label>
                        <label class="label grow">
                            "Video (MB)"
                            <input
                                class="field"
                                type="number"
                                prop:value=cur.max_video_mb.to_string()
                                on:change=move |ev| {
                                    let mut c = s.get_untracked().unwrap_or_default();
                                    c.max_video_mb = event_target_value(&ev).parse().unwrap_or(100);
                                    s.set(Some(c.clone()));
                                    save();
                                }
                            />
                        </label>
                        <label class="label grow">
                            "Dokumen (MB)"
                            <input
                                class="field"
                                type="number"
                                prop:value=cur.max_doc_mb.to_string()
                                on:change=move |ev| {
                                    let mut c = s.get_untracked().unwrap_or_default();
                                    c.max_doc_mb = event_target_value(&ev).parse().unwrap_or(25);
                                    s.set(Some(c.clone()));
                                    save();
                                }
                            />
                        </label>
                        <label class="label grow">
                            "Suara (MB)"
                            <input
                                class="field"
                                type="number"
                                prop:value=cur.max_voice_mb.to_string()
                                on:change=move |ev| {
                                    let mut c = s.get_untracked().unwrap_or_default();
                                    c.max_voice_mb = event_target_value(&ev).parse().unwrap_or(10);
                                    s.set(Some(c.clone()));
                                    save();
                                }
                            />
                        </label>
                    </div>
                    <label class="label">"Pengumuman"</label>
                    <input
                        class="field"
                        placeholder="Pengumuman opsional untuk semua pengguna"
                        prop:value=cur.announcement.clone().unwrap_or_default()
                        on:change=move |ev| {
                            let mut c = s.get_untracked().unwrap_or_default();
                            let v = event_target_value(&ev);
                            c.announcement = if v.trim().is_empty() { None } else { Some(v) };
                            s.set(Some(c.clone()));
                            save();
                        }
                    />
                    <label class="label">"Pesan pemeliharaan"</label>
                    <input
                        class="field"
                        prop:value=cur.maintenance_message.clone().unwrap_or_default()
                        on:change=move |ev| {
                            let mut c = s.get_untracked().unwrap_or_default();
                            let v = event_target_value(&ev);
                            c.maintenance_message = if v.trim().is_empty() { None } else { Some(v) };
                            s.set(Some(c.clone()));
                            save();
                        }
                    />
                }
                .into_any()
            }}
        </div>
    }
}

#[component]
fn AuditTab(store: Store, err: RwSignal<Option<String>>) -> impl IntoView {
    let items = create_signal(Vec::<serde_json::Value>::new());
    on_mount(move || {
        spawn_local(async move {
            match api::get::<Vec<serde_json::Value>>("/admin/audit?limit=100").await {
                Ok(v) => items.set(v),
                Err(e) => err.set(Some(e.message)),
            }
        });
    });
    view! {
        <div class="pad">
            <For
                each=move || items.get()
                key=|a| a["id"].as_str().unwrap_or_default().to_string()
                children=move |a| {
                    let action = a["action"].as_str().unwrap_or_default().to_string();
                    let target = format!(
                        "{} {}",
                        a["target_type"].as_str().unwrap_or_default(),
                        a["target_id"].as_str().unwrap_or_default()
                    );
                    let at = a["created_at"].as_str().unwrap_or_default().to_string();
                    let actor = a["actor"].as_str().unwrap_or_default().to_string();
                    view! {
                        <div class="srow">
                            <div class="grow">
                                <div class="sname" style="font-size:13.5px">{action}</div>
                                <div class="muted" style="font-size:12px">
                                    {target} " · " {actor}
                                </div>
                            </div>
                            <span class="muted" style="font-size:11.5px">{at}</span>
                        </div>
                    }
                }
            />
        </div>
    }
}

#[component]
fn SystemTab(store: Store, err: RwSignal<Option<String>>) -> impl IntoView {
    let maint_msg = create_signal(String::new());
    let enabled = create_signal(false);
    let status = create_signal(String::new());

    on_mount(move || {
        spawn_local(async move {
            if let Ok(cfg) = api::get::<rimbun_domain::AppSettingsDto>("/admin/settings").await {
                enabled.set(cfg.maintenance_mode);
                maint_msg.set(cfg.maintenance_message.unwrap_or_default());
            }
        });
    });

    let run_cleanup = move |kind: &'static str| {
        let store = store;
        spawn_local(async move {
            match api::post::<_, serde_json::Value>(
                "/admin/cleanup",
                serde_json::json!({ "type": kind }),
            )
            .await
            {
                Ok(v) => {
                    let n = v["purged"].as_i64().unwrap_or(0);
                    status.set(format!("{kind}: {n} baris dibersihkan"));
                }
                Err(e) => err.set(Some(e.message)),
            }
        });
    };

    view! {
        <div class="pad">
            <h3>{t(store, "maintenance")}</h3>
            <label class="row">
                <span class="grow">"Mode pemeliharaan aktif"</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || enabled.get()
                        on:change=move |ev| {
                            let on = event_target_value(&ev) == "true";
                            enabled.set(on);
                            let store = store;
                            let msg = maint_msg.get();
                            spawn_local(async move {
                                match api::post::<_, serde_json::Value>(
                                    "/admin/maintenance",
                                    serde_json::json!({
                                        "enabled": on,
                                        "message": if msg.trim().is_empty() {
                                            serde_json::Value::Null
                                        } else {
                                            serde_json::json!(msg)
                                        }
                                    }),
                                )
                                .await
                                {
                                    Ok(_) => store.toast("Diperbarui ✓"),
                                    Err(e) => err.set(Some(e.message)),
                                }
                            });
                        }
                    />
                    <span class="track"></span>
                </span>
            </label>
            <label class="label">"Pesan pemeliharaan"</label>
            <input
                class="field"
                prop:value=move || maint_msg.get()
                on:change=move |ev| {
                    let msg = event_target_value(&ev);
                    maint_msg.set(msg.clone());
                    let store = store;
                    let on = enabled.get();
                    spawn_local(async move {
                        let _ = api::post::<_, serde_json::Value>(
                            "/admin/maintenance",
                            serde_json::json!({ "enabled": on, "message": msg }),
                        )
                        .await;
                    });
                }
            />

            <hr class="sep"/>
            <h3>{t(store, "cleanup")}</h3>
            <div class="row" style="flex-wrap:wrap;gap:8px">
                <button class="btn small outline" on:click=move |_| run_cleanup("old_messages")>
                    "Pesan > 90 hari"
                </button>
                <button class="btn small outline" on:click=move |_| run_cleanup("expired_calls")>
                    "Panggilan kedaluwarsa"
                </button>
                <button
                    class="btn small outline"
                    on:click=move |_| run_cleanup("expired_sessions")
                >
                    "Sesi kedaluwarsa"
                </button>
            </div>
            {move || {
                let s = status.get();
                if s.is_empty() {
                    view! { <></> }.into_any()
                } else {
                    view! { <div class="ok">{s}</div> }.into_any()
                }
            }}
        </div>
    }
}
