//! Rimbun — aplikasi chat & panggilan (Leptos CSR).
//! Root aplikasi: bootstrapping sesi, routing hash, shell, overlay.

mod api;
mod i18n;
mod pages;
mod rtc;
mod state;
mod ui;
mod ws;

use leptos::prelude::*;
use pages::*;
use wasm_bindgen::JsCast;
use state::{Route, Sheet, Store};

/// Bootstrapping: muat token, verifikasi sesi, muat konfigurasi publik.
#[component]
pub fn App() -> impl IntoView {
    let store = Store::new();

    // Terapkan tema awal.
    create_effect(move |_| {
        store.theme.track();
        store.apply_theme();
    });

    // Status sesi: checking | anon | pending | authed
    let status = create_signal("checking");

    // Sinkronkan status dengan status login (masuk/keluar dari mana pun).
    create_effect(move |_| {
        let logged_in = store.me.get().is_some();
        match (logged_in, status.get_untracked()) {
            (true, "anon") => status.set("authed"),
            (false, "authed") => {
                status.set("anon");
                store.conversations.set(Vec::new());
                store.active_id.set(None);
            }
            _ => {}
        }
    });

    on_mount(move || {
        spawn_local(async move {
            // Konfigurasi publik.
            if let Ok(cfg) = api::public_config().await {
                store.config.set(Some(cfg));
            }

            // Token tersimpan?
            if let Some(token) = api::load_token() {
                match api::me().await {
                    Ok(me) => {
                        store.me.set(Some(me));
                        status.set("authed");
                        ws::connect(store);
                        store.reload_conversations().await;
                        // Sinkronkan bahasa dari profil.
                        if let Some(m) = store.me.get_untracked() {
                            if m.language == "en" {
                                store.lang.set(state::Lang::En);
                            } else {
                                store.lang.set(state::Lang::Id);
                            }
                        }
                    }
                    Err(e) if e.code == "unauthorized" || e.code == "unauthenticated" => {
                        api::set_token(None);
                        status.set("anon");
                    }
                    Err(e) => {
                        // Jaringan/ server error — jangan buang token.
                        log::warn!("me gagal: {}", e.message);
                        status.set("anon");
                        store.toast_err(e.message);
                    }
                }
            } else {
                status.set("anon");
            }

        });
    });

    // Router hash sederhana.
    let route_from_hash = || {
        let hash = web_sys::window()
            .and_then(|w| w.location())
            .and_then(|l| l.hash().ok())
            .unwrap_or_default();
        match hash.as_str() {
            "#contacts" => Route::Contacts,
            "#calls" => Route::Calls,
            "#settings" => Route::Settings,
            "#admin" => Route::Admin,
            _ => Route::Chats,
        }
    };
    store.route.set(route_from_hash());
    {
        let route = store.route;
        let closure = wasm_bindgen::closure::Closure::new(move |_e: web_sys::Event| {
            let r = match web_sys::window()
                .and_then(|w| w.location())
                .and_then(|l| l.hash().ok())
                .unwrap_or_default()
                .as_str()
            {
                "#contacts" => Route::Contacts,
                "#calls" => Route::Calls,
                "#settings" => Route::Settings,
                "#admin" => Route::Admin,
                _ => Route::Chats,
            };
            route.set(r);
        });
        if let Some(win) = web_sys::window() {
            let _ = win.add_event_listener_with_callback(
                "hashchange",
                closure.as_ref().unchecked_ref(),
            );
        }
        closure.forget();
    }

    let nav = move |r: Route, icon: &'static str, label_key: &'static str| {
        let store = store;
        let target = r;
        view! {
            <a
                class=move || {
                    if store.route.get() == target {
                        "navitem on"
                    } else {
                        "navitem"
                    }
                }
                href=match target {
                    Route::Chats => "#chats",
                    Route::Contacts => "#contacts",
                    Route::Calls => "#calls",
                    Route::Settings => "#settings",
                    Route::Admin => "#admin",
                }
                on:click=move |_| {
                    store.route.set(target);
                    if target == Route::Chats {
                        // tetap di daftar
                    }
                }
            >
                <span class="navicon">{icon}</span>
                <span>{i18n::t(store, label_key)}</span>
            </a>
        }
    };

    view! {
        <Show
            when=move || status.get() != "checking"
            fallback=move || {
                view! {
                    <div class="boot">
                        <div class="logo-mark">"🌿"</div>
                        <div class="muted">{i18n::t(store, "loading")}</div>
                    </div>
                }
            }
        >
            <Show
                when=move || status.get() == "anon"
                fallback=move || {
                    view! {
                        <Show
                            when=move || store.me.get().is_none()
                            fallback=move || { MainShell { store, nav_fn: nav } }
                        >
                            <pages::auth::CreateProfilePage store=store/>
                        </Show>
                    }
                }
            >
                <pages::auth::AuthPage store=store/>
            </Show>
        </Show>

        // Sheet global + toast + overlay panggilan.
        <ui::SheetHost store=store>
            <pages::chats::SidebarSheets store=store/>
        </ui::SheetHost>
        <ui::Toasts store=store/>
        <pages::calls::CallOverlay store=store/>
    }
}

/// Shell utama setelah login.
#[component]
fn MainShell(
    store: Store,
    nav_fn: impl Fn(Route, &'static str, &'static str) -> View + Copy + 'static,
) -> impl IntoView {
    // Muat profil awal bila perlu.
    on_mount(move || {
        spawn_local(async move {
            if store.me.get_untracked().is_none() {
                if let Ok(m) = api::me().await {
                    store.me.set(Some(m));
                }
            }
            store.reload_conversations().await;
        });
    });

    view! {
        <div class="shell">
            <nav class="bottomnav">
                {nav_fn(Route::Chats, "💬", "nav_chats")}
                {nav_fn(Route::Contacts, "👥", "nav_contacts")}
                {nav_fn(Route::Calls, "📞", "nav_calls")}
                {nav_fn(Route::Settings, "⚙", "nav_settings")}
                {move || {
                    let is_admin = store
                        .me
                        .get()
                        .map(|m| m.role == "admin" || m.role == "moderator")
                        .unwrap_or(false);
                    if is_admin {
                        nav_fn(Route::Admin, "🛡", "nav_admin")
                    } else {
                        view! { <></> }.into_any()
                    }
                }}
            </nav>

            <div class="content">
                // Kolom kiri (percakapan) — selalu ada di desktop.
                <pages::chats::Sidebar store=store/>

                // Panel utama sesuai rute.
                <main class="main">
                    {move || match store.route.get() {
                        Route::Chats => view! { <pages::chat::ChatView store=store/> }.into_any(),
                        Route::Contacts => {
                            view! { <pages::contacts::ContactsPage store=store/> }.into_any()
                        }
                        Route::Calls => {
                            view! { <pages::calls::CallsPage store=store/> }.into_any()
                        }
                        Route::Settings => {
                            view! { <pages::settings::SettingsPage store=store/> }.into_any()
                        }
                        Route::Admin => {
                            view! { <pages::admin::AdminPage store=store/> }.into_any()
                        }
                    }}
                </main>
            </div>
        </div>
    }
}

/// Dipanggil oleh komponen lain untuk membuka sheet tertentu.
pub fn open_sheet(store: Store, sheet: Sheet) {
    store.sheet.set(sheet);
}

/// Entry point trunk.
pub fn main() {
    console_error_panic_hook::set_once();
    wasm_logger::init(wasm_logger::Config::default());
    leptos::mount::mount_to_body(|| view! { <App/> });
}
