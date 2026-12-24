//! Halaman Pengaturan lengkap: Profil, Keamanan, Notifikasi, Bahasa, Tema,
//! Privasi, Obrolan, Panggilan, Penyimpanan, Blokir, Perangkat, Cadangan,
//! Bantuan, Tentang — semua benar-benar berfungsi ke backend.

use crate::api;
use crate::i18n::t;
use crate::state::{Sheet, Store, Theme};
use crate::ui::Avatar;
use leptos::prelude::*;

#[component]
pub fn SettingsPage(store: Store) -> impl IntoView {
    let section = create_signal("main"); // main | profile | security | notif | privacy | chat | calls | storage | devices | about
    let me = store.me;

    let save_patch = |body: serde_json::Value| {
        let store = store;
        spawn_local(async move {
            match api::update_me(body).await {
                Ok(p) => {
                    store.me.set(Some(p));
                    store.toast(t(store, "save") + " ✓");
                }
                Err(e) => store.toast_err(e.message),
            }
        });
    };

    view! {
        <section class="page">
            <header class="page-head">
                {move || {
                    if section.get() == "main" {
                        view! { <h2>{t(store, "settings")}</h2> }.into_any()
                    } else {
                        view! {
                            <button
                                class="iconbtn"
                                aria-label="Kembali"
                                on:click=move |_| section.set("main")
                            >
                                "‹"
                            </button>
                            <h2>
                                {move || match section.get() {
                                    "profile" => t(store, "manage_profile"),
                                    "security" => t(store, "password_security"),
                                    "notif" => t(store, "notifications"),
                                    "privacy" => t(store, "privacy"),
                                    "chat" => t(store, "chats_setting"),
                                    "calls" => t(store, "calls_setting"),
                                    "storage" => t(store, "storage_data"),
                                    "devices" => t(store, "linked_devices"),
                                    "about" => t(store, "about"),
                                    _ => t(store, "settings"),
                                }}
                            </h2>
                        }
                            .into_any()
                    }
                }}
            </header>

            <div class="page-body">
                <Show when=move || section.get() == "main" fallback=move || view! { <></> }>
                    <div class="profile-card">
                        {move || {
                            let m = me.get();
                            m.map(|m| {
                                view! {
                                    <Avatar
                                        image=m.avatar_url.clone()
                                        name=Some(m.display_name.clone())
                                        large=true
                                    />
                                    <div>
                                        <div class="sname">{m.display_name}</div>
                                        <div class="muted" style="font-size:13px">
                                            "@" {m.username}
                                        </div>
                                    </div>
                                }
                            })
                                .unwrap_or_else(|| view! { <></> })
                        }}
                    </div>

                    <Row icon="👤" label=move || t(store, "manage_profile") on_click=move || section.set("profile")/>
                    <Row icon="🔒" label=move || t(store, "password_security") on_click=move || section.set("security")/>
                    <Row icon="🔔" label=move || t(store, "notifications") on_click=move || section.set("notif")/>
                    <Row icon="🌐" label=move || t(store, "language") on_click=move || {
                        let next = if store.lang.get() == crate::state::Lang::Id {
                            crate::state::Lang::En
                        } else {
                            crate::state::Lang::Id
                        };
                        api::ls_set("lang", next.code());
                        store.lang.set(next);
                        save_patch(serde_json::json!({ "language": next.code() }));
                    }/>
                    <Row icon="🎨" label=move || t(store, "theme") value=move || match store.theme.get() {
                        Theme::Light => t(store, "theme_light"),
                        Theme::Dark => t(store, "theme_dark"),
                        Theme::System => t(store, "theme_system"),
                    } on_click=move || {
                        let next = match store.theme.get() {
                            Theme::Light => Theme::Dark,
                            Theme::Dark => Theme::System,
                            Theme::System => Theme::Light,
                        };
                        store.theme.set(next);
                        store.apply_theme();
                        let code = match next {
                            Theme::Light => "light",
                            Theme::Dark => "dark",
                            Theme::System => "system",
                        };
                        save_patch(serde_json::json!({ "theme": code }));
                    }/>
                    <Row icon="🛡" label=move || t(store, "privacy") on_click=move || section.set("privacy")/>
                    <Row icon="💬" label=move || t(store, "chats_setting") on_click=move || section.set("chat")/>
                    <Row icon="📞" label=move || t(store, "calls_setting") on_click=move || section.set("calls")/>
                    <Row icon="🗄" label=move || t(store, "storage_data") on_click=move || section.set("storage")/>
                    <Row icon="🚫" label=move || t(store, "blocked_contacts") on_click=move || {
                        spawn_local(async move {
                            match api::blocks().await {
                                Ok(list) => {
                                    let names = list
                                        .iter()
                                        .map(|b| format!("@{}", b.username))
                                        .join(", ");
                                    store.toast(if names.is_empty() {
                                        "Belum ada yang diblokir.".into()
                                    } else {
                                        format!("Diblokir: {names}")
                                    });
                                }
                                Err(e) => store.toast_err(e.message),
                            }
                        });
                    }/>
                    <Row icon="💻" label=move || t(store, "linked_devices") on_click=move || section.set("devices")/>
                    <Row icon="⬇" label=move || t(store, "backup") on_click=move || {
                        spawn_local(async move {
                            match api::get::<serde_json::Value>("/me/export").await {
                                Ok(data) => {
                                    let text = serde_json::to_string_pretty(&data)
                                        .unwrap_or_default();
                                    if let Some(c) = web_sys::window()
                                        .and_then(|w| w.navigator().clipboard())
                                    {
                                        let _ = c.write_text(&text);
                                        store.toast("Data disalin ke clipboard ✓");
                                    } else {
                                        store.toast("Ekspor selesai");
                                    }
                                }
                                Err(e) => store.toast_err(e.message),
                            }
                        });
                    }/>
                    <Row icon="❓" label=move || t(store, "help_center") on_click=move || {
                        if let Some(w) = web_sys::window() {
                            let _ = w.open_with_url_and_target(
                                "https://github.com/abutugaskuliah-byte/Application-Arena#readme",
                                "_blank",
                            );
                        }
                    }/>
                    <Row icon="✉" label=move || t(store, "contact_us") on_click=move || {
                        if let Some(w) = web_sys::window() {
                            let _ = w.open_with_url(
                                "mailto:support@rimbun.example?subject=Masalah%20Rimbun",
                            );
                        }
                    }/>
                    <Row icon="🚩" label=move || t(store, "report_problem") on_click=move || {
                        let store = store;
                        spawn_local(async move {
                            if let Some(m) = store.me.get_untracked() {
                                match api::report_user(
                                    &m.username,
                                    "user",
                                    &m.id,
                                    "other",
                                )
                                .await
                                {
                                    Ok(_) => store.toast(t(store, "report_sent")),
                                    Err(e) => store.toast_err(e.message),
                                }
                            }
                        });
                    }/>
                    <Row icon="ℹ" label=move || t(store, "about") on_click=move || section.set("about")/>

                    <div class="pad">
                        <button
                            class="btn danger wide"
                            on:click=move |_| {
                                let store = store;
                                spawn_local(async move {
                                    let Some(win) = web_sys::window() else { return };
                                    let Some(doc) = win.document() else { return };
                                    let conf = doc
                                        .create_element("div")
                                        .ok()
                                        .unwrap();
                                    conf.set_class_name("overlay");
                                    let modal = doc.create_element("div").ok().unwrap();
                                    modal.set_class_name("modal");
                                    let h = doc.create_element("h3").ok().unwrap();
                                    h.set_text_content(Some(&t(store, "delete_account")));
                                    modal.append_child(&h).ok();
                                    let p = doc.create_element("p").ok().unwrap();
                                    p.set_class_name("muted");
                                    p.set_text_content(Some(&t(store, "delete_account_hint")));
                                    modal.append_child(&p).ok();
                                    let input = doc.create_element("input").ok().unwrap();
                                    input.set_class_name("field");
                                    if let Some(i) = input.dyn_ref::<web_sys::HtmlInputElement>() {
                                        i.set_placeholder("Ketik username untuk konfirmasi");
                                    }
                                    modal.append_child(&input).ok();
                                    let row = doc.create_element("div").ok().unwrap();
                                    row.set_class_name("row");
                                    let cancel = doc.create_element("button").ok().unwrap();
                                    cancel.set_class_name("btn ghost");
                                    cancel.set_text_content(Some("Batal"));
                                    let ok = doc.create_element("button").ok().unwrap();
                                    ok.set_class_name("btn danger");
                                    ok.set_text_content(Some("Hapus Akun"));
                                    row.append_child(&cancel).ok();
                                    row.append_child(&ok).ok();
                                    modal.append_child(&row).ok();
                                    conf.append_child(&modal).ok();
                                    doc.body().unwrap().append_child(&conf).ok();

                                    use wasm_bindgen::JsCast;
                                    let c1 = conf.clone();
                                    let hc: wasm_bindgen::closure::Closure<
                                        dyn FnMut(web_sys::Event),
                                    > = wasm_bindgen::closure::Closure::new(
                                        move |_e: web_sys::Event| {
                                            c1.remove();
                                        },
                                    );
                                    cancel
                                        .add_event_listener_with_callback(
                                            "click",
                                            hc.as_ref().unchecked_ref(),
                                        )
                                        .ok();
                                    hc.forget();
                                    let c2 = conf.clone();
                                    let uname = input
                                        .dyn_ref::<web_sys::HtmlInputElement>()
                                        .map(|i| i.value())
                                        .unwrap_or_default();
                                    let store2 = store;
                                    let hc2: wasm_bindgen::closure::Closure<
                                        dyn FnMut(web_sys::Event),
                                    > = wasm_bindgen::closure::Closure::new(
                                        move |_e: web_sys::Event| {
                                            if uname.trim().is_empty() {
                                                return;
                                            }
                                            let uname = uname.clone();
                                            let store = store2;
                                            let c2 = c2.clone();
                                            spawn_local(async move {
                                                match api::post::<_, serde_json::Value>(
                                                    "/me/delete-request",
                                                    serde_json::json!({
                                                        "confirm_username": uname
                                                    }),
                                                )
                                                .await
                                                {
                                                    Ok(_) => {
                                                        api::set_token(None);
                                                        store.me.set(None);
                                                        store.toast("Permintaan hapus akun dikirim.");
                                                    }
                                                    Err(e) => store.toast_err(e.message),
                                                }
                                                c2.remove();
                                            });
                                        },
                                    );
                                    ok.add_event_listener_with_callback(
                                        "click",
                                        hc2.as_ref().unchecked_ref(),
                                    )
                                    .ok();
                                    hc2.forget();
                                });
                            }
                        >
                            {t(store, "delete_account")}
                        </button>
                        <button
                            class="btn danger wide"
                            style="margin-top:10px"
                            on:click=move |_| {
                                api::set_token(None);
                                store.me.set(None);
                                store.conversations.set(Vec::new());
                                store.active_id.set(None);
                            }
                        >
                            {t(store, "logout_row")}
                        </button>
                    </div>
                </Show>

                // ---------- Profil ----------
                <Show when=move || section.get() == "profile" fallback=move || view! { <></> }>
                    <ProfileSection store=store save_patch=save_patch/>
                </Show>

                // ---------- Keamanan ----------
                <Show when=move || section.get() == "security" fallback=move || view! { <></> }>
                    <SecuritySection store=store save_patch=save_patch/>
                </Show>

                // ---------- Notifikasi ----------
                <Show when=move || section.get() == "notif" fallback=move || view! { <></> }>
                    <NotifSection store=store save_patch=save_patch/>
                </Show>

                // ---------- Privasi ----------
                <Show when=move || section.get() == "privacy" fallback=move || view! { <></> }>
                    <PrivacySection store=store save_patch=save_patch/>
                </Show>

                // ---------- Obrolan ----------
                <Show when=move || section.get() == "chat" fallback=move || view! { <></> }>
                    <ChatSection store=store save_patch=save_patch/>
                </Show>

                // ---------- Panggilan ----------
                <Show when=move || section.get() == "calls" fallback=move || view! { <></> }>
                    <CallsSection store=store save_patch=save_patch/>
                </Show>

                // ---------- Penyimpanan ----------
                <Show when=move || section.get() == "storage" fallback=move || view! { <></> }>
                    <StorageSection store=store/>
                </Show>

                // ---------- Perangkat ----------
                <Show when=move || section.get() == "devices" fallback=move || view! { <></> }>
                    <DevicesSection store=store/>
                </Show>

                // ---------- Tentang ----------
                <Show when=move || section.get() == "about" fallback=move || view! { <></> }>
                    <div class="pad">
                        <div class="about">
                            <div class="logo-mark">"🌿"</div>
                            <h3>{t(store, "app_name")}</h3>
                            <div class="muted" style="font-size:13px">
                                {t(store, "version")}{" "}
                                {move || {
                                    store
                                        .config
                                        .get()
                                        .map(|c| c.app_version)
                                        .unwrap_or_default()
                                }}
                            </div>
                            <p class="muted" style="font-size:14px;text-align:center">
                                {t(store, "about_text")}
                            </p>
                            <p class="muted" style="font-size:12.5px;text-align:center">
                                "Enkripsi dalam transit (TLS) & saat disimpan di server. "
                                "Rimbun tidak mengklaim enkripsi end-to-end."
                            </p>
                        </div>
                    </div>
                </Show>
            </div>
        </section>
    }
}

// ---------------------------------------------------------------------------

#[component]
fn Row(
    icon: &'static str,
    label: impl Fn() -> String + 'static + Copy,
    #[prop(optional)] value: Option<impl Fn() -> String + 'static + Copy>,
    on_click: impl Fn() + 'static + Copy,
) -> impl IntoView {
    view! {
        <div class="setrow" on:click=move |_| on_click()>
            <span class="ico">{icon}</span>
            <span class="grow">{label}</span>
            {value.map(|v| view! { <span class="muted">{v}</span> })}
            <span class="chev">›</span>
        </div>
    }
}

#[component]
fn ProfileSection(
    store: Store,
    save_patch: impl Fn(serde_json::Value) + 'static + Copy,
) -> impl IntoView {
    let name = create_signal(
        store.me.get_untracked().map(|m| m.display_name).unwrap_or_default(),
    );
    let bio = create_signal(
        store.me.get_untracked().and_then(|m| m.bio).unwrap_or_default(),
    );
    let avatar = create_signal(
        store.me.get_untracked().and_then(|m| m.avatar_url).unwrap_or_default(),
    );
    let new_username = create_signal(String::new());
    let avail = create_signal(Option::<bool>::None);
    let err = create_signal(Option::<String>::None);

    create_effect(move |_| {
        let u = new_username.get();
        if u.len() < 3 {
            avail.set(None);
            return;
        }
        spawn_local(async move {
            gloo_timers::future::TimeoutFuture::new(400).await;
            if new_username.get_untracked() != u {
                return;
            }
            match api::username_available(&u).await {
                Ok(r) => avail.set(Some(r.available && r.valid)),
                Err(_) => avail.set(Some(false)),
            }
        });
    });

    view! {
        <div class="pad">
            <label class="label">{t(store, "display_name")}</label>
            <input
                class="field"
                prop:value=move || name.get()
                on:input=move |ev| name.set(event_target_value(&ev))
            />
            <label class="label">{t(store, "bio")}</label>
            <textarea
                class="field"
                rows="2"
                prop:value=move || bio.get()
                on:input=move |ev| bio.set(event_target_value(&ev))
            ></textarea>
            <label class="label">"URL foto profil"</label>
            <input
                class="field"
                placeholder="https://…"
                prop:value=move || avatar.get()
                on:input=move |ev| avatar.set(event_target_value(&ev))
            />
            <button
                class="btn"
                on:click=move |_| {
                    save_patch(serde_json::json!({
                        "display_name": name.get(),
                        "bio": bio.get(),
                        "avatar_url": if avatar.get().trim().is_empty() {
                            serde_json::Value::Null
                        } else {
                            serde_json::json!(avatar.get())
                        },
                    }));
                }
            >
                {t(store, "save")}
            </button>

            <hr class="sep"/>

            <label class="label">{t(store, "change_username")}</label>
            <div class="rowflex">
                <input
                    class="field"
                    placeholder="username.baru"
                    prop:value=move || new_username.get()
                    on:input=move |ev| new_username.set(event_target_value(&ev))
                />
                {move || match avail.get() {
                    Some(true) => view! { <span class="ok">"✓"</span> }.into_any(),
                    Some(false) => view! { <span class="err">"✗"</span> }.into_any(),
                    None => view! { <></> }.into_any(),
                }}
            </div>
            <div class="muted" style="font-size:12.5px">
                {move || {
                    let cd = store
                        .me
                        .get()
                        .map(|m| m.username_change_cooldown)
                        .unwrap_or(0);
                    if cd > 0 {
                        crate::i18n::fill(
                            &t(store, "cooldown_days"),
                            (cd + 86399) / 86400,
                        )
                    } else {
                        t(store, "username_hint")
                    }
                }}
            </div>
            <button
                class="btn outline"
                disabled=move || avail.get() != Some(true)
                on:click=move |_| {
                    let store = store;
                    let u = new_username.get();
                    spawn_local(async move {
                        match api::post::<_, serde_json::Value>(
                            "/me/username",
                            serde_json::json!({ "username": u }),
                        )
                        .await
                        {
                            Ok(_) => {
                                store.toast(t(store, "username_changed"));
                                new_username.set(String::new());
                                if let Ok(m) = api::me().await {
                                    store.me.set(Some(m));
                                }
                            }
                            Err(e) => err.set(Some(e.message)),
                        }
                    });
                }
            >
                {t(store, "save")}
            </button>

            {move || {
                err.get()
                    .map(|e| view! { <div class="err">{e}</div> })
                    .unwrap_or_else(|| view! { <></> })
            }}
        </div>
    }
}

#[component]
fn SecuritySection(
    store: Store,
    save_patch: impl Fn(serde_json::Value) + 'static + Copy,
) -> impl IntoView {
    let current = create_signal(String::new());
    let new_pw = create_signal(String::new());
    let confirm = create_signal(String::new());
    let err = create_signal(Option::<String>::None);
    let ok = create_signal(Option::<String>::None);
    let _ = save_patch;

    view! {
        <div class="pad">
            <label class="label">{t(store, "set_password")}</label>
            <label class="label" style="font-weight:400">
                {t(store, "current_password")}
            </label>
            <input
                class="field"
                type="password"
                prop:value=move || current.get()
                on:input=move |ev| current.set(event_target_value(&ev))
            />
            <label class="label" style="font-weight:400">
                {t(store, "new_password")}
            </label>
            <input
                class="field"
                type="password"
                prop:value=move || new_pw.get()
                on:input=move |ev| new_pw.set(event_target_value(&ev))
            />
            <label class="label" style="font-weight:400">"Ulangi kata sandi baru"</label>
            <input
                class="field"
                type="password"
                prop:value=move || confirm.get()
                on:input=move |ev| confirm.set(event_target_value(&ev))
            />
            <button
                class="btn"
                on:click=move |_| {
                    let store = store;
                    let cur = current.get();
                    let np = new_pw.get();
                    let cf = confirm.get();
                    if np.len() < 8 {
                        err.set(Some("Kata sandi minimal 8 karakter.".into()));
                        return;
                    }
                    if np != cf {
                        err.set(Some("Konfirmasi tidak cocok.".into()));
                        return;
                    }
                    err.set(None);
                    spawn_local(async move {
                        match api::post::<_, serde_json::Value>(
                            "/me/password",
                            serde_json::json!({
                                "current_password": if cur.is_empty() {
                                    serde_json::Value::Null
                                } else {
                                    serde_json::json!(cur)
                                },
                                "new_password": np,
                            }),
                        )
                        .await
                        {
                            Ok(_) => {
                                ok.set(Some(t(store, "password_set")));
                                current.set(String::new());
                                new_pw.set(String::new());
                                confirm.set(String::new());
                            }
                            Err(e) => err.set(Some(e.message)),
                        }
                    });
                }
            >
                {t(store, "save")}
            </button>
            {move || {
                ok.get()
                    .map(|m| view! { <div class="ok">{m}</div> })
                    .unwrap_or_else(|| view! { <></> })
            }}
            {move || {
                err.get()
                    .map(|e| view! { <div class="err">{e}</div> })
                    .unwrap_or_else(|| view! { <></> })
            }}

            <hr class="sep"/>
            <button
                class="btn outline wide"
                on:click=move |_| {
                    // Hapus sesi perangkat lain: revoke semua kecuali pertama —
                    // sederhana: biarkan daftar di bawah yang mengatur.
                    spawn_local(async move {
                        match api::get::<Vec<serde_json::Value>>("/me/devices").await {
                            Ok(list) => store
                                .toast(format!("{} perangkat tertaut", list.len())),
                            Err(e) => store.toast_err(e.message),
                        }
                    });
                }
            >
                "Periksa sesi aktif"
            </button>
        </div>
    }
}

#[component]
fn NotifSection(
    store: Store,
    save_patch: impl Fn(serde_json::Value) + 'static + Copy,
) -> impl IntoView {
    let get = move || {
        store
            .me
            .get()
            .map(|m| m.notifications)
            .unwrap_or_default()
    };

    let flip = move |field: &'static str, val: bool| {
        let mut n = get();
        match field {
            "sound" => n.sound = val,
            "vibrate" => n.vibrate = val,
            "preview" => n.preview = val,
            "calls" => n.calls = val,
            "groups" => n.groups = val,
            "communities" => n.communities = val,
            "mentions" => n.mentions = val,
            _ => {}
        }
        save_patch(serde_json::json!({ "notifications": n }));
    };

    let push_status = create_signal(String::new());

    view! {
        <div class="pad">
            <label class="row">
                <span class="grow">{t(store, "sound")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().sound
                        on:change=move |ev| {
                            flip("sound", event_target_value(&ev) == "true")
                        }
                    />
                    <span class="track"></span>
                </span>
            </label>
            <label class="row">
                <span class="grow">{t(store, "vibrate")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().vibrate
                        on:change=move |ev| {
                            flip("vibrate", event_target_value(&ev) == "true")
                        }
                    />
                    <span class="track"></span>
                </span>
            </label>
            <label class="row">
                <span class="grow">{t(store, "preview")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().preview
                        on:change=move |ev| {
                            flip("preview", event_target_value(&ev) == "true")
                        }
                    />
                    <span class="track"></span>
                </span>
            </label>
            <label class="row">
                <span class="grow">{t(store, "call_notifications")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().calls
                        on:change=move |ev| flip("calls", event_target_value(&ev) == "true")
                    />
                    <span class="track"></span>
                </span>
            </label>
            <label class="row">
                <span class="grow">{t(store, "group_notifications")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().groups
                        on:change=move |ev| flip("groups", event_target_value(&ev) == "true")
                    />
                    <span class="track"></span>
                </span>
            </label>
            <label class="row">
                <span class="grow">{t(store, "mention_notifications")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().mentions
                        on:change=move |ev| flip("mentions", event_target_value(&ev) == "true")
                    />
                    <span class="track"></span>
                </span>
            </label>

            <hr class="sep"/>
            <button
                class="btn outline wide"
                on:click=move |_| {
                    let store = store;
                    spawn_local(async move {
                        let cfg = store.config.get_untracked();
                        let Some(vapid) = cfg.and_then(|c| c.vapid_public_key) else {
                            store.toast_err("Push belum dikonfigurasi (VAPID). Lihat README.");
                            return;
                        };
                        let win = match web_sys::window() {
                            Some(w) => w,
                            None => return,
                        };
                        let push = js_sys::Reflect::get(&win, &wasm_bindgen::JsValue::from_str("RimbunPush"))
                            .ok()
                            .and_then(|v| v.dyn_into::<js_sys::Object>().ok());
                        let Some(push) = push else {
                            store.toast_err("push-bridge.js belum dimuat.");
                            return;
                        };
                        let f = js_sys::Reflect::get(&push, &wasm_bindgen::JsValue::from_str("subscribe"))
                            .ok()
                            .and_then(|v| v.dyn_into::<js_sys::Function>().ok());
                        let Some(f) = f else { return };
                        match f.call2(
                            &push,
                            &wasm_bindgen::JsValue::from_str(&vapid),
                            &wasm_bindgen::JsValue::from_str("Rimbun Web"),
                        ) {
                            Ok(p) => {
                                if let Ok(pr) = p.dyn_into::<js_sys::Promise>() {
                                    let store2 = store;
                                    wasm_bindgen_futures::spawn_local(async move {
                                        match wasm_bindgen_futures::JsFuture::from(pr).await {
                                            Ok(v) => {
                                                if let Ok(obj) = v.dyn_into::<js_sys::Object>() {
                                                    let endpoint = js_sys::Reflect::get(
                                                        &obj,
                                                        &wasm_bindgen::JsValue::from_str(
                                                            "push_endpoint",
                                                        ),
                                                    )
                                                    .ok()
                                                    .and_then(|x| x.as_string())
                                                    .unwrap_or_default();
                                                    let keys = js_sys::Reflect::get(
                                                        &obj,
                                                        &wasm_bindgen::JsValue::from_str(
                                                            "push_keys",
                                                        ),
                                                    )
                                                    .unwrap_or_default();
                                                    let dname = js_sys::Reflect::get(
                                                        &obj,
                                                        &wasm_bindgen::JsValue::from_str(
                                                            "device_name",
                                                        ),
                                                    )
                                                    .ok()
                                                    .and_then(|x| x.as_string())
                                                    .unwrap_or_default();
                                                    match api::register_device(
                                                        &dname,
                                                        &endpoint,
                                                        keys,
                                                    )
                                                    .await
                                                    {
                                                        Ok(_) => push_status
                                                            .set("Notifikasi aktif ✓".into()),
                                                        Err(e) => store2.toast_err(e.message),
                                                    }
                                                }
                                            }
                                            Err(e) => {
                                                store2.toast_err(format!("Push gagal: {e:?}"))
                                            }
                                        }
                                    });
                                }
                            }
                            Err(e) => store.toast_err(format!("{e:?}")),
                        }
                    });
                }
            >
                "🔔 Aktifkan notifikasi push"
            </button>
            {move || {
                let s = push_status.get();
                if s.is_empty() {
                    view! { <></> }.into_any()
                } else {
                    view! { <div class="ok">{s}</div> }.into_any()
                }
            }}
        </div>
    }
}

#[component]
fn PrivacySection(
    store: Store,
    save_patch: impl Fn(serde_json::Value) + 'static + Copy,
) -> impl IntoView {
    let get = move || store.me.get().map(|m| m.privacy).unwrap_or_default();

    let save = move |p: rimbun_domain::PrivacySettings| {
        save_patch(serde_json::json!({ "privacy": p }));
    };

    let opt_row = move |label: String,
                        cur: String,
                        set: fn(&mut rimbun_domain::PrivacySettings, String)| {
        let options = ["everyone", "contacts", "nobody"];
        let store2 = store;
        let label2 = label.clone();
        view! {
            <div class="setrow static">
                <span class="grow">{label}</span>
                <select
                    class="mini"
                    prop:value=move || {
                        let c = cur.clone();
                        c
                    }
                    on:change=move |ev| {
                        let mut p = get();
                        set(&mut p, event_target_value(&ev));
                        save(p);
                        let _ = store2;
                    }
                >
                    <option value="everyone" selected=cur == "everyone">
                        "Semua orang"
                    </option>
                    <option value="contacts" selected=cur == "contacts">
                        "Kontak"
                    </option>
                    <option value="nobody" selected=cur == "nobody">
                        "Tidak ada"
                    </option>
                </select>
            </div>
        }
    };

    let p0 = get();
    view! {
        <div class="pad">
            {opt_row(
                t(store, "who_can_message"),
                p0.who_can_message.clone(),
                |p, v| p.who_can_message = v,
            )}
            {opt_row(
                t(store, "who_can_call"),
                p0.who_can_call.clone(),
                |p, v| p.who_can_call = v,
            )}
            {opt_row(
                t(store, "who_can_add_groups"),
                p0.who_can_add_groups.clone(),
                |p, v| p.who_can_add_groups = v,
            )}
            {opt_row(
                t(store, "avatar_visibility"),
                p0.avatar_visibility.clone(),
                |p, v| p.avatar_visibility = v,
            )}

            <label class="row">
                <span class="grow">{t(store, "last_seen_visibility")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().last_seen
                        on:change=move |ev| {
                            let mut p = get();
                            p.last_seen = event_target_value(&ev) == "true";
                            save(p);
                        }
                    />
                    <span class="track"></span>
                </span>
            </label>
            <label class="row">
                <span class="grow">{t(store, "online_visibility")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().online
                        on:change=move |ev| {
                            let mut p = get();
                            p.online = event_target_value(&ev) == "true";
                            save(p);
                        }
                    />
                    <span class="track"></span>
                </span>
            </label>
            <label class="row">
                <span class="grow">{t(store, "read_receipts")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().read_receipts
                        on:change=move |ev| {
                            let mut p = get();
                            p.read_receipts = event_target_value(&ev) == "true";
                            save(p);
                        }
                    />
                    <span class="track"></span>
                </span>
            </label>
            <label class="row">
                <span class="grow">{t(store, "hide_notification")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().hide_notification_content
                        on:change=move |ev| {
                            let mut p = get();
                            p.hide_notification_content = event_target_value(&ev) == "true";
                            save(p);
                        }
                    />
                    <span class="track"></span>
                </span>
            </label>
        </div>
    }
}

#[component]
fn ChatSection(
    store: Store,
    save_patch: impl Fn(serde_json::Value) + 'static + Copy,
) -> impl IntoView {
    let get = move || store.me.get().map(|m| m.appearance).unwrap_or_default();

    view! {
        <div class="pad">
            <div class="setrow static">
                <span class="grow">{t(store, "text_size")}</span>
                <select
                    class="mini"
                    prop:value=move || get().text_size
                    on:change=move |ev| {
                        let mut a = get();
                        a.text_size = event_target_value(&ev);
                        save_patch(serde_json::json!({ "appearance": a }));
                    }
                >
                    <option value="sm">"Kecil"</option>
                    <option value="md">"Sedang"</option>
                    <option value="lg">"Besar"</option>
                </select>
            </div>
            <div class="setrow static">
                <span class="grow">{t(store, "chat_background")}</span>
                <select
                    class="mini"
                    prop:value=move || get().chat_background
                    on:change=move |ev| {
                        let mut a = get();
                        a.chat_background = event_target_value(&ev);
                        save_patch(serde_json::json!({ "appearance": a }));
                    }
                >
                    <option value="default">"Default"</option>
                    <option value="mint">"Mint"</option>
                </select>
            </div>
            <div class="setrow static">
                <span class="grow">{t(store, "language")}</span>
                <select
                    class="mini"
                    prop:value=move || get().language
                    on:change=move |ev| {
                        let lang = event_target_value(&ev);
                        let mut a = get();
                        a.language = lang.clone();
                        save_patch(serde_json::json!({ "appearance": a }));
                        if lang == "en" {
                            store.lang.set(crate::state::Lang::En);
                        } else {
                            store.lang.set(crate::state::Lang::Id);
                        }
                        api::ls_set("lang", &lang);
                    }
                >
                    <option value="id">"Bahasa Indonesia"</option>
                    <option value="en">"English"</option>
                </select>
            </div>
        </div>
    }
}

#[component]
fn CallsSection(
    store: Store,
    save_patch: impl Fn(serde_json::Value) + 'static + Copy,
) -> impl IntoView {
    let get = move || store.me.get().map(|m| m.calls).unwrap_or_default();

    view! {
        <div class="pad">
            <label class="row">
                <span class="grow">{t(store, "camera_default")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().camera_on_by_default
                        on:change=move |ev| {
                            let mut c = get();
                            c.camera_on_by_default = event_target_value(&ev) == "true";
                            save_patch(serde_json::json!({ "calls": c }));
                        }
                    />
                    <span class="track"></span>
                </span>
            </label>
            <label class="row">
                <span class="grow">{t(store, "mic_default")}</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().mic_on_by_default
                        on:change=move |ev| {
                            let mut c = get();
                            c.mic_on_by_default = event_target_value(&ev) == "true";
                            save_patch(serde_json::json!({ "calls": c }));
                        }
                    />
                    <span class="track"></span>
                </span>
            </label>
            <div class="setrow static">
                <span class="grow">{t(store, "video_quality")}</span>
                <select
                    class="mini"
                    prop:value=move || get().video_quality
                    on:change=move |ev| {
                        let mut c = get();
                        c.video_quality = event_target_value(&ev);
                        save_patch(serde_json::json!({ "calls": c }));
                    }
                >
                    <option value="auto">"Otomatis"</option>
                    <option value="data_saver">"Hemat data"</option>
                    <option value="hd">"HD"</option>
                </select>
            </div>
            <label class="row">
                <span class="grow">"Hemat data saat panggilan"</span>
                <span class="toggle">
                    <input
                        type="checkbox"
                        prop:checked=move || get().data_saver
                        on:change=move |ev| {
                            let mut c = get();
                            c.data_saver = event_target_value(&ev) == "true";
                            save_patch(serde_json::json!({ "calls": c }));
                        }
                    />
                    <span class="track"></span>
                </span>
            </label>
        </div>
    }
}

#[component]
fn StorageSection(store: Store) -> impl IntoView {
    let usage = create_signal(String::new());

    on_mount(move || {
        spawn_local(async move {
            let win = match web_sys::window() {
                Some(w) => w,
                None => return,
            };
            let nav = win.navigator();
            let storage = js_sys::Reflect::get(&nav, &wasm_bindgen::JsValue::from_str("storage"))
                .ok()
                .and_then(|v| v.dyn_into::<js_sys::Object>().ok());
            if let Some(st) = storage {
                if let Ok(f) = js_sys::Reflect::get(&st, &wasm_bindgen::JsValue::from_str("estimate"))
                {
                    if let Ok(func) = f.dyn_into::<js_sys::Function>() {
                        if let Ok(p) = func.call0(&st) {
                            if let Ok(pr) = p.dyn_into::<js_sys::Promise>() {
                                if let Ok(v) =
                                    wasm_bindgen_futures::JsFuture::from(pr).await.ok()
                                {
                                    let used = js_sys::Reflect::get(
                                        &v,
                                        &wasm_bindgen::JsValue::from_str("usage"),
                                    )
                                    .ok()
                                    .and_then(|x| x.as_f64())
                                    .unwrap_or(0.0);
                                    usage.set(format!("{:.2} MB terpakai", used / 1_048_576.0));
                                }
                            }
                        }
                    }
                }
            }
            if usage.get_untracked().is_empty() {
                usage.set("Perkiraan penyimpanan tidak tersedia.".into());
            }
        });
    });

    view! {
        <div class="pad">
            <div class="muted">{move || usage.get()}</div>
            <button
                class="btn outline wide"
                style="margin-top:14px"
                on:click=move |_| {
                    let store = store;
                    spawn_local(async move {
                        // Bersihkan cache service worker.
                        if let Some(win) = web_sys::window() {
                            let nav = win.navigator();
                            let _ = nav;
                        }
                        if let Ok(caches) = js_sys::Reflect::get(
                            &js_sys::global(),
                            &wasm_bindgen::JsValue::from_str("caches"),
                        ) {
                            if let Ok(obj) = caches.dyn_into::<js_sys::Object>() {
                                if let Ok(f) = js_sys::Reflect::get(
                                    &obj,
                                    &wasm_bindgen::JsValue::from_str("keys"),
                                ) {
                                    if let Ok(func) = f.dyn_into::<js_sys::Function>() {
                                        if let Ok(p) = func.call0(&obj) {
                                            if let Ok(pr) = p.dyn_into::<js_sys::Promise>() {
                                                if let Ok(arr) =
                                                    wasm_bindgen_futures::JsFuture::from(pr)
                                                        .await
                                                {
                                                    if let Ok(arr) = arr.dyn_into::<js_sys::Array>() {
                                                        for i in 0..arr.length() {
                                                            if let Ok(key) = arr.get(i).dyn_into::<js_sys::Object>() {
                                                                let del = js_sys::Reflect::get(
                                                                    &obj,
                                                                    &wasm_bindgen::JsValue::from_str("delete"),
                                                                )
                                                                .ok()
                                                                .and_then(|d| d.dyn_into::<js_sys::Function>().ok());
                                                                if let Some(d) = del {
                                                                    let _ = d.call1(&obj, &key);
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        store.toast("Cache dibersihkan ✓");
                    });
                }
            >
                "Bersihkan cache"
            </button>
        </div>
    }
}

#[component]
fn DevicesSection(store: Store) -> impl IntoView {
    let devices = create_signal(Vec::<serde_json::Value>::new());

    on_mount(move || {
        spawn_local(async move {
            match api::get::<Vec<serde_json::Value>>("/me/devices").await {
                Ok(d) => devices.set(d),
                Err(e) => store.toast_err(e.message),
            }
        });
    });

    view! {
        <div class="pad">
            <Show
                when=move || !devices.get().is_empty()
                fallback=move || {
                    view! { <div class="muted">"Belum ada perangkat tertaut."</div> }
                }
            >
                <For
                    each=move || devices.get()
                    key=|d| {
                        d["id"].as_str().unwrap_or_default().to_string()
                    }
                    children=move |d| {
                        let store = store;
                        let id = d["id"].as_str().unwrap_or_default().to_string();
                        let name = d["device_name"]
                            .as_str()
                            .unwrap_or("Perangkat")
                            .to_string();
                        let last = d["last_seen_at"].as_str().unwrap_or_default().to_string();
                        view! {
                            <div class="srow">
                                <span class="ico">"💻"</span>
                                <div class="grow">
                                    <div class="sname">{name}</div>
                                    <div class="muted" style="font-size:12px">{last}</div>
                                </div>
                                <button
                                    class="btn small outline"
                                    on:click=move |_| {
                                        let store = store;
                                        let id = id.clone();
                                        spawn_local(async move {
                                            match api::delete::<serde_json::Value>(
                                                &format!("/me/devices/{id}"),
                                            )
                                            .await
                                            {
                                                Ok(_) => {
                                                    store.toast("Perangkat dicabut");
                                                    match api::get::<Vec<serde_json::Value>>(
                                                        "/me/devices",
                                                    )
                                                    .await
                                                    {
                                                        Ok(d) => devices.set(d),
                                                        Err(e) => store.toast_err(e.message),
                                                    }
                                                }
                                                Err(e) => store.toast_err(e.message),
                                            }
                                        });
                                    }
                                >
                                    "Cabut"
                                </button>
                            </div>
                        }
                    }
                />
            </Show>
        </div>
    }
}
