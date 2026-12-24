//! Komponen bersama: avatar, toast, sheet, toggle, format waktu.

use crate::state::{Sheet, Store};
use leptos::prelude::*;
use rimbun_domain::PublicProfile;

/// Avatar bulat (huruf awal atau gambar) + titik daring opsional.
#[component]
pub fn Avatar(
    #[prop(optional)] image: Option<String>,
    #[prop(optional)] name: Option<String>,
    #[prop(optional)] online: bool,
    #[prop(optional)] small: bool,
    #[prop(optional)] large: bool,
) -> impl IntoView {
    let initials = |n: &str| -> String {
        n.chars()
            .filter(|c| c.is_alphanumeric())
            .take(2)
            .map(|c| c.to_uppercase().to_string())
            .collect::<Vec<_>>()
            .join("")
    };
    let cls = if large {
        "avatar lg"
    } else if small {
        "avatar sm"
    } else {
        "avatar"
    };
    view! {
        <div class=cls>
            {match image {
                Some(src) if !src.is_empty() => view! { <img src=src alt=""/> }.into_any(),
                _ => {
                    let n = name.clone().unwrap_or_default();
                    view! { <span>{initials(&n)}</span> }.into_any()
                }
            }}
            {if online { view! { <span class="dot"></span> }.into_any() } else { view! { <></> }.into_any() }}
        </div>
    }
}

/// Toast container.
#[component]
pub fn Toasts(store: Store) -> impl IntoView {
    view! {
        <div class="toasts">
            <For
                each=move || store.toasts.get()
                key=|t| (t.text.clone(), t.is_error)
                children=move |t| {
                    let text = t.text.clone();
                    let is_error = t.is_error;
                    // Hilangkan otomatis.
                    let toasts = store.toasts;
                    spawn_local(async move {
                        gloo_timers::future::TimeoutFuture::new(3200).await;
                        toasts.update(|list| {
                            list.retain(|x| !(x.text == text && x.is_error == is_error));
                        });
                    });
                    view! {
                        <div class=move || if is_error { "toast err" } else { "toast" }>{text}</div>
                    }
                }
            />
        </div>
    }
}

/// Bottom sheet generik (dipakai untuk New Chat, lampiran, menu, dll).
#[component]
pub fn SheetHost(store: Store, children: Children) -> impl IntoView {
    view! {
        <Show when=move || store.sheet.get() != Sheet::None fallback=move || view! { <></> }>
            <div
                class="overlay"
                on:click=move |_| store.sheet.set(Sheet::None)
                on:keydown=move |_| {}
            >
                <div class="sheet" on:click:stop_propagation=|_| {}>
                    <div class="grab"></div>
                    {children()}
                </div>
            </div>
        </Show>
    }
}

/// Toggle Calm Kit (sage saat aktif).
#[component]
pub fn Toggle(
    #[prop(optional, into)] value: MaybeSignal<bool>,
    #[prop(optional, into)] on_change: Option<Callback<bool>>,
    #[prop(optional)] label: String,
) -> impl IntoView {
    let lbl = label.clone();
    view! {
        <label class="row" on:click=move |ev| {
            ev.stop_propagation();
            let next = !value.get_untracked();
            if let Some(cb) = on_change {
                cb.run(next);
            }
        }>
            <span class="grow">{move || lbl.clone()}</span>
            <span class="toggle">
                <input type="checkbox" prop:checked=move || value.get()/>
                <span class="track"></span>
            </span>
        </label>
    }
}

/// Format jam: "09:41" / "kemarin" / tanggal pendek.
pub fn fmt_time(iso: chrono::DateTime<chrono::Utc>) -> String {
    let local = iso.with_timezone(&chrono::Local);
    let now = chrono::Local::now();
    if local.date_naive() == now.date_naive() {
        local.format("%H:%M").to_string()
    } else if local.date_naive() == (now - chrono::Duration::days(1)).date_naive() {
        "Kemarin".to_string()
    } else if local.year() == now.year() {
        local.format("%d %b").to_string()
    } else {
        local.format("%d %b %Y").to_string()
    }
}

/// Label hari untuk pemisah tanggal di timeline.
pub fn fmt_day(iso: chrono::DateTime<chrono::Utc>) -> String {
    let local = iso.with_timezone(&chrono::Local);
    let now = chrono::Local::now();
    if local.date_naive() == now.date_naive() {
        "Hari ini".to_string()
    } else if local.date_naive() == (now - chrono::Duration::days(1)).date_naive() {
        "Kemarin".to_string()
    } else {
        local.format("%d %B %Y").to_string()
    }
}

pub fn fmt_duration(secs: i64) -> String {
    let m = secs / 60;
    let s = secs % 60;
    format!("{m:02}:{s:02}")
}

/// Ringkasan preview pesan untuk daftar chat.
pub fn preview_text(p: Option<&rimbun_domain::MessagePreview>) -> String {
    match p {
        None => "Belum ada pesan".to_string(),
        Some(m) if m.deleted => "Pesan dihapus".to_string(),
        Some(m) => match m.kind.as_str() {
            "image" => "📷 Foto".into(),
            "video" => "🎬 Video".into(),
            "voice" => "🎤 Pesan suara".into(),
            "document" => "📄 Dokumen".into(),
            "location" => "📍 Lokasi".into(),
            "poll" => "📊 Jajak pendapat".into(),
            "contact" => "👤 Kontak".into(),
            "call" => m.body.clone().unwrap_or_else(|| "📞 Panggilan".into()),
            _ => m.body.clone().unwrap_or_default(),
        },
    }
}

/// Profil → inisial + label.
pub fn profile_name(p: &PublicProfile) -> String {
    p.display_name.clone()
}

/// Tombol ikon kecil dengan aria-label.
#[component]
pub fn IconBtn(
    icon: &'static str,
    #[prop(optional, into)] title: String,
    #[prop(optional)] class: String,
    on_click: Box<dyn Fn()>,
) -> impl IntoView {
    let cb = Callback::new(move |_: ()| on_click());
    view! {
        <button
            class=move || format!("iconbtn {}", class)
            title=title
            aria-label=title
            on:click=move |_| cb.run(())
        >
            {icon}
        </button>
    }
}
