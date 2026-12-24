//! Halaman masuk/daftar (Firebase: Google, email/sandi, HP) + buat profil.

use crate::api;
use crate::i18n::t;
use crate::state::Store;
use crate::ui::Avatar;
use leptos::prelude::*;
use wasm_bindgen::JsCast;
use wasm_bindgen_futures::JsFuture;

fn bridge() -> Option<js_sys::Object> {
    web_sys::window()
        .and_then(|w| js_sys::Reflect::get(&w, &jstr("RimbunAuth")).ok())
        .and_then(|v| v.dyn_into::<js_sys::Object>().ok())
}

fn jstr(s: &str) -> wasm_bindgen::JsValue {
    wasm_bindgen::JsValue::from_str(s)
}

async fn call_bridge_raw(method: &str, args: &[&str]) -> Result<wasm_bindgen::JsValue, String> {
    let b = bridge().ok_or("Jembatan auth belum siap — muat ulang halaman.")?;
    let f = js_sys::Reflect::get(&b, &jstr(method))
        .ok()
        .and_then(|v| v.dyn_into::<js_sys::Function>().ok())
        .ok_or("fungsi auth tidak ada")?;
    let mut p = match args.len() {
        0 => f.call0(&b),
        1 => f.call1(&b, &wasm_bindgen::JsValue::from_str(args[0])),
        2 => f.call2(
            &b,
            &wasm_bindgen::JsValue::from_str(args[0]),
            &wasm_bindgen::JsValue::from_str(args[1]),
        ),
        _ => f.call3(
            &b,
            &wasm_bindgen::JsValue::from_str(args[0]),
            &wasm_bindgen::JsValue::from_str(args[1]),
            &wasm_bindgen::JsValue::from_str(args[2]),
        ),
    }
    .map_err(|e| format!("auth: {e:?}"))?;
    if let Ok(pr) = p.dyn_into::<js_sys::Promise>() {
        p = JsFuture::from(pr)
            .await
            .map_err(|e| format!("auth: {e:?}"))?;
    }
    Ok(p)
}

async fn call_bridge(method: &str, args: &[&str]) -> Result<String, String> {
    let v = call_bridge_raw(method, args).await?;
    v.as_string()
        .ok_or_else(|| "token tidak dikembalikan".to_string())
}

/// Terapkan sesi hasil login: simpan token, muat profil, sambungkan WS.
pub async fn finish_session(store: Store, res: api::SessionResult) -> Result<(), String> {
    api::set_token(Some(res.token.clone()));
    store.me.set(res.profile.clone());
    if res.pending {
        store.me.set(None);
        return Ok(());
    }
    // Sambungkan realtime + muat data awal.
    crate::ws::connect(store);
    store.reload_conversations().await;
    store.toast("Selamat datang di Rimbun 👋");
    Ok(())
}

#[component]
pub fn AuthPage(store: Store) -> impl IntoView {
    let mode = create_signal(if crate::api::ls_get("mode") == Some("signup".into()) {
        "signup"
    } else {
        "signin"
    });
    let email = create_signal(String::new());
    let password = create_signal(String::new());
    let phone = create_signal(String::new());
    let code = create_signal(String::new());
    let verif_id = create_signal(Option::<String>::None);
    let step = create_signal("main"); // main | phone | code | dev
    let error = create_signal(Option::<String>::None);
    let busy = create_signal(false);
    let show_dev = create_signal(false);

    // Cek mode dev saat mount.
    on_mount(move || {
        spawn_local(async move {
            if let Ok(cfg) = api::public_config().await {
                show_dev.set(cfg.auth_dev_mode);
                store.config.set(Some(cfg));
            }
        });
    });

    let set_err = move |m: String| error.set(Some(m));
    let clear_err = move || error.set(None);

    // Firebase config dari /api/config.
    let init_firebase = move || {
        let cfg = store.config.get_untracked();
        if let Some(cfg) = cfg {
            let Some(win) = web_sys::window() else { return };
            let Some(b) = bridge() else { return };
            let init = js_sys::Reflect::get(&b, &jstr("init"))
                .ok()
                .and_then(|v| v.dyn_into::<js_sys::Function>().ok());
            if let Some(f) = init {
                let o = js_sys::Object::new();
                let set = |k: &str, v: String| {
                    let _ = js_sys::Reflect::set(
                        &o,
                        &jstr(k),
                        &wasm_bindgen::JsValue::from_str(&v),
                    );
                };
                set("apiKey", cfg.firebase.api_key);
                set("authDomain", cfg.firebase.auth_domain);
                set("appId", cfg.firebase.app_id);
                set("messagingSenderId", cfg.firebase.messaging_sender_id);
                set("projectId", cfg.firebase.project_id);
                let _ = f.call1(&b, &o);
            }
            let _ = win;
        }
    };

    let login_with = move |id_token: String| {
        let store = store;
        clear_err();
        busy.set(true);
        spawn_local(async move {
            match api::session(&id_token).await {
                Ok(res) => match finish_session(store, res).await {
                    Ok(()) => {}
                    Err(e) => set_err(e),
                },
                Err(e) => set_err(e.message),
            }
            busy.set(false);
        });
    };

    view! {
        <div class="auth-page">
            <div class="auth-card">
                <div class="logo">
                    <div class="mark">"🌿"</div>
                    <h1>{t(store, "login_title")}</h1>
                    <div class="tag">{t(store, "login_tag")}</div>
                </div>

                <Show when=move || step.get() == "main" fallback=move || view! { <></> }>
                    <button
                        class="btn outline"
                        disabled=busy
                        on:click=move |_| {
                            clear_err();
                            init_firebase();
                            busy.set(true);
                            spawn_local(async move {
                                match call_bridge("signInGoogle", &[]).await {
                                    Ok(tok) => login_with(tok),
                                    Err(e) => {
                                        busy.set(false);
                                        set_err(e);
                                    }
                                }
                            });
                        }
                    >
                        <span>"G"</span> {t(store, "continue_google")}
                    </button>

                    <div class="divider">{t(store, "or")}</div>

                    <label class="label">{t(store, "email")}</label>
                    <input
                        class="field"
                        type="email"
                        placeholder="nama@email.com"
                        prop:value=move || email.get()
                        on:input=move |ev| email.set(event_target_value(&ev))
                    />
                    <label class="label">{t(store, "password")}</label>
                    <input
                        class="field"
                        type="password"
                        placeholder="••••••••"
                        prop:value=move || password.get()
                        on:input=move |ev| password.set(event_target_value(&ev))
                        on:keydown=move |ev| {
                            if ev.key() == "Enter" {
                                let store = store;
                                let id = email.get();
                                let pw = password.get();
                                if id.is_empty() || pw.is_empty() {
                                    set_err("Email & kata sandi wajib diisi.".into());
                                    return;
                                }
                                clear_err();
                                busy.set(true);
                                init_firebase();
                                spawn_local(async move {
                                    let res = if mode.get_untracked() == "signup" {
                                        call_bridge("signUpEmail", &[&id, &pw]).await
                                    } else {
                                        call_bridge("signInEmail", &[&id, &pw]).await
                                    };
                                    match res {
                                        Ok(tok) => login_with(tok),
                                        Err(e) => {
                                            busy.set(false);
                                            set_err(e);
                                        }
                                    }
                                });
                            }
                        }
                    />

                    <button
                        class="btn"
                        disabled=busy
                        on:click=move |_| {
                            let store = store;
                            let id = email.get();
                            let pw = password.get();
                            if id.is_empty() || pw.is_empty() {
                                set_err("Email & kata sandi wajib diisi.".into());
                                return;
                            }
                            if mode.get_untracked() == "signup" && pw.len() < 8 {
                                set_err("Kata sandi minimal 8 karakter.".into());
                                return;
                            }
                            clear_err();
                            busy.set(true);
                            init_firebase();
                            spawn_local(async move {
                                let res = if mode.get_untracked() == "signup" {
                                    call_bridge("signUpEmail", &[&id, &pw]).await
                                } else {
                                    call_bridge("signInEmail", &[&id, &pw]).await
                                };
                                match res {
                                    Ok(tok) => login_with(tok),
                                    Err(e) => {
                                        busy.set(false);
                                        set_err(e);
                                    }
                                }
                            });
                        }
                    >
                        {move || {
                            if mode.get() == "signup" {
                                t(store, "sign_up")
                            } else {
                                t(store, "sign_in")
                            }
                        }}
                    </button>

                    <div class="divider">{t(store, "or")}</div>
                    <button
                        class="btn ghost"
                        on:click=move |_| {
                            step.set("phone");
                            verif_id.set(None);
                            code.set(String::new());
                        }
                    >
                        "📱 " {t(store, "phone")}
                    </button>

                    <div class="center mt">
                        <span class="muted">
                            {move || {
                                if mode.get() == "signup" {
                                    t(store, "have_account")
                                } else {
                                    t(store, "no_account")
                                }
                            }}
                        </span>
                        " "
                        <a
                            href="#"
                            on:click=move |ev| {
                                ev.prevent_default();
                                let next = if mode.get_untracked() == "signup" {
                                    "signin"
                                } else {
                                    "signup"
                                };
                                mode.set(next);
                                api::ls_set("mode", next);
                                clear_err();
                            }
                        >
                            {move || {
                                if mode.get() == "signup" {
                                    t(store, "sign_in")
                                } else {
                                    t(store, "sign_up")
                                }
                            }}
                        </a>
                    </div>

                    <Show when=move || show_dev.get() fallback=move || view! { <></> }>
                        <div class="center mt">
                            <a
                                href="#"
                                on:click=move |ev| {
                                    ev.prevent_default();
                                    step.set("dev");
                                }
                            >
                                "🔧 " {t(store, "dev_login")}
                            </a>
                        </div>
                    </Show>
                </Show>

                <Show when=move || step.get() == "phone" fallback=move || view! { <></> }>
                    <h3 class="center">{t(store, "phone")}</h3>
                    <label class="label">"+62 …"</label>
                    <input
                        class="field"
                        placeholder="+6281234567890"
                        prop:value=move || phone.get()
                        on:input=move |ev| phone.set(event_target_value(&ev))
                    />
                    <div id="recaptcha-container"></div>
                    <button
                        class="btn"
                        disabled=busy
                        on:click=move |_| {
                            let store = store;
                            let p = phone.get();
                            if p.len() < 9 {
                                set_err("Nomor tidak valid.".into());
                                return;
                            }
                            clear_err();
                            busy.set(true);
                            init_firebase();
                            spawn_local(async move {
                                match call_bridge_raw("startPhone", &[&p]).await {
                                    Ok(v) => {
                                        let vid = js_sys::Reflect::get(&v, &jstr("verificationId"))
                                            .ok()
                                            .and_then(|x| x.as_string())
                                            .unwrap_or_default();
                                        if vid.is_empty() {
                                            set_err("Gagal mengirim kode.".into());
                                        } else {
                                            verif_id.set(Some(vid));
                                            step.set("code");
                                        }
                                    }
                                    Err(e) => set_err(e),
                                }
                                busy.set(false);
                            });
                        }
                    >
                        {t(store, "send_code")}
                    </button>
                    <button class="btn ghost" on:click=move |_| step.set("main")>
                        {t(store, "cancel")}
                    </button>
                </Show>

                <Show when=move || step.get() == "code" fallback=move || view! { <></> }>
                    <h3 class="center">{t(store, "code")}</h3>
                    <input
                        class="field"
                        placeholder="123456"
                        prop:value=move || code.get()
                        on:input=move |ev| code.set(event_target_value(&ev))
                    />
                    <button
                        class="btn"
                        disabled=busy
                        on:click=move |_| {
                            let store = store;
                            let vid = verif_id.get_untracked().unwrap_or_default();
                            let c = code.get();
                            clear_err();
                            busy.set(true);
                            spawn_local(async move {
                                match call_bridge("confirmPhone", &[&vid, &c]).await {
                                    Ok(tok) => login_with(tok),
                                    Err(e) => {
                                        busy.set(false);
                                        set_err(e);
                                    }
                                }
                            });
                        }
                    >
                        {t(store, "verify")}
                    </button>
                    <button class="btn ghost" on:click=move |_| step.set("phone")>
                        {t(store, "cancel")}
                    </button>
                </Show>

                <Show when=move || step.get() == "dev" fallback=move || view! { <></> }>
                    <h3 class="center">{t(store, "dev_login")}</h3>
                    <div class="muted center" style="font-size:13px">
                        {t(store, "dev_hint")}
                    </div>
                    <label class="label">{t(store, "username")}</label>
                    <input
                        class="field"
                        placeholder="budi"
                        prop:value=move || email.get()
                        on:input=move |ev| email.set(event_target_value(&ev))
                    />
                    <button
                        class="btn"
                        on:click=move |_| {
                            let store = store;
                            let u = email.get();
                            if u.len() < 3 {
                                set_err("Username minimal 3 karakter.".into());
                                return;
                            }
                            busy.set(true);
                            spawn_local(async move {
                                match api::dev_login(&u, None).await {
                                    Ok(res) => match finish_session(store, res).await {
                                        Ok(()) => {}
                                        Err(e) => set_err(e),
                                    },
                                    Err(e) => set_err(e.message),
                                }
                                busy.set(false);
                            });
                        }
                    >
                        {t(store, "sign_in")}
                    </button>
                    <button class="btn ghost" on:click=move |_| step.set("main")>
                        {t(store, "cancel")}
                    </button>
                </Show>

                {move || {
                    error
                        .get()
                        .map(|e| view! { <div class="err">{e}</div> })
                        .unwrap_or_else(|| view! { <></> })
                }}
            </div>
        </div>
    }
}

/// Langkah kedua: buat profil aplikasi (nama, username, bio).
#[component]
pub fn CreateProfilePage(store: Store) -> impl IntoView {
    let display_name = create_signal(String::new());
    let username = create_signal(String::new());
    let bio = create_signal(String::new());
    let agreed = create_signal(false);
    let avail = create_signal(Option::<bool>::None);
    let error = create_signal(Option::<String>::None);
    let busy = create_signal(false);

    // Cek username (debounce sederhana).
    create_effect(move |_| {
        let u = username.get();
        if u.len() < 3 {
            avail.set(None);
            return;
        }
        spawn_local(async move {
            gloo_timers::future::TimeoutFuture::new(450).await;
            if username.get_untracked() != u {
                return;
            }
            match api::username_available(&u).await {
                Ok(r) => avail.set(Some(r.available && r.valid)),
                Err(_) => avail.set(Some(false)),
            }
        });
    });

    view! {
        <div class="auth-page">
            <div class="auth-card">
                <div class="logo">
                    <Avatar name=Some(display_name.get_untracked()) large=true/>
                    <h1>{t(store, "create_profile")}</h1>
                </div>

                <label class="label">{t(store, "display_name")}</label>
                <input
                    class="field"
                    placeholder="Budi Santoso"
                    prop:value=move || display_name.get()
                    on:input=move |ev| display_name.set(event_target_value(&ev))
                />
                <label class="label">{t(store, "username")}</label>
                <div class="rowflex">
                    <input
                        class="field"
                        placeholder="budi.s"
                        prop:value=move || username.get()
                        on:input=move |ev| username.set(event_target_value(&ev))
                    />
                    {move || match avail.get() {
                        Some(true) => view! { <span class="ok">"✓"</span> }.into_any(),
                        Some(false) => view! { <span class="err">"✗"</span> }.into_any(),
                        None => view! { <></> }.into_any(),
                    }}
                </div>
                <div class="muted" style="font-size:12.5px">{t(store, "username_hint")}</div>
                <label class="label">{t(store, "bio")}</label>
                <textarea
                    class="field"
                    rows="2"
                    placeholder="Halo, saya di Rimbun."
                    prop:value=move || bio.get()
                    on:input=move |ev| bio.set(event_target_value(&ev))
                ></textarea>

                <label class="row" style="border:none;padding:14px 0">
                    <input
                        type="checkbox"
                        prop:checked=move || agreed.get()
                        on:change=move |ev| agreed.set(event_target_value(&ev) == "true")
                    />
                    <span class="grow" style="font-size:14px">{t(store, "agree_rules")}</span>
                </label>

                <button
                    class="btn"
                    disabled=busy
                    on:click=move |_| {
                        let store = store;
                        let dn = display_name.get();
                        let un = username.get();
                        let b = bio.get();
                        if dn.trim().len() < 2 {
                            error.set(Some("Nama tampilan minimal 2 karakter.".into()));
                            return;
                        }
                        if avail.get_untracked() != Some(true) {
                            error.set(Some("Username belum tersedia.".into()));
                            return;
                        }
                        if !agreed.get_untracked() {
                            error.set(Some("Persetujuan aturan diperlukan.".into()));
                            return;
                        }
                        error.set(None);
                        busy.set(true);
                        spawn_local(async move {
                            let body = api::CreateProfileBody {
                                display_name: dn,
                                username: un,
                                bio: if b.trim().is_empty() { None } else { Some(b) },
                                avatar_url: None,
                                language: Some(store.lang.get().code().to_string()),
                                agreed: true,
                            };
                            match api::create_profile(body).await {
                                Ok(res) => match finish_session(store, res).await {
                                    Ok(()) => {}
                                    Err(e) => error.set(Some(e)),
                                },
                                Err(e) => error.set(Some(e.message)),
                            }
                            busy.set(false);
                        });
                    }
                >
                    {t(store, "create")}
                </button>

                <div class="center mt">
                    <a
                        href="#"
                        on:click=move |ev| {
                            ev.prevent_default();
                            api::set_token(None);
                            store.me.set(None);
                        }
                    >
                        {t(store, "logout")}
                    </a>
                </div>

                {move || {
                    error
                        .get()
                        .map(|e| view! { <div class="err">{e}</div> })
                        .unwrap_or_else(|| view! { <></> })
                }}
            </div>
        </div>
    }
}
