//! Riwayat panggilan + overlay panggilan masuk/aktif.

use crate::api;
use crate::i18n::t;
use crate::state::Store;
use crate::ui::{fmt_duration, fmt_time, Avatar};
use leptos::prelude::*;
use rimbun_domain::CallDto;

#[component]
pub fn CallsPage(store: Store) -> impl IntoView {
    let calls = create_signal(Vec::<CallDto>::new());

    on_mount(move || {
        spawn_local(async move {
            match api::active_calls().await {
                Ok(c) => calls.set(c),
                Err(e) => store.toast_err(e.message),
            }
        });
    });

    view! {
        <section class="page">
            <header class="page-head">
                <h2>{t(store, "call_history")}</h2>
            </header>
            <div class="page-body">
                <Show
                    when=move || !calls.get().is_empty()
                    fallback=move || {
                        view! { <div class="empty muted">{t(store, "no_calls")}</div> }
                    }
                >
                    <For
                        each=move || calls.get()
                        key=|c| c.id.clone()
                        children=move |c| {
                            let store = store;
                            let peer = c
                                .invited_user_ids
                                .first()
                                .cloned()
                                .unwrap_or_default();
                            let kind_icon = match c.kind.as_str() {
                                "video" => "🎥",
                                _ => "📞",
                            };
                            let status = c.status.clone();
                            let started = c.started_at;
                            let dur = c
                                .ended_at
                                .map(|e| (e - started).num_seconds())
                                .unwrap_or(0);
                            view! {
                                <div class="srow">
                                    <div class="avatar">
                                        <span>{kind_icon}</span>
                                    </div>
                                    <div class="grow">
                                        <div class="sname">
                                            {kind_icon} " " {peer}
                                        </div>
                                        <div class="muted" style="font-size:12.5px">
                                            {status} " · " {fmt_time(started)} " · " {fmt_duration(dur)}
                                        </div>
                                    </div>
                                    {move || {
                                        if status == "active" || status == "ringing" {
                                            view! {
                                                <button
                                                    class="btn small"
                                                    on:click=move |_| {
                                                        let store = store;
                                                        let cid = c.id.clone();
                                                        spawn_local(async move {
                                                            match api::call_token(&cid).await {
                                                                Ok(_) => {
                                                                    store.toast("Gabung…");
                                                                    // UI panggilan aktif muncul dari store.call
                                                                    if let Ok(list) =
                                                                        api::active_calls().await
                                                                    {
                                                                        if let Some(c) = list
                                                                            .into_iter()
                                                                            .find(|x| x.id == cid)
                                                                        {
                                                                            store.call.set(Some(c));
                                                                        }
                                                                    }
                                                                }
                                                                Err(e) => store.toast_err(e.message),
                                                            }
                                                        });
                                                    }
                                                >
                                                    {t(store, "join_call")}
                                                </button>
                                            }
                                                .into_any()
                                        } else {
                                            view! { <></> }.into_any()
                                        }
                                    }}
                                </div>
                            }
                        }
                    />
                </Show>
            </div>
        </section>
    }
}

/// Overlay panggilan — dirender di root aplikasi.
#[component]
pub fn CallOverlay(store: Store) -> impl IntoView {
    view! {
        // Panggilan masuk.
        <Show when=move || store.incoming.get().is_some() fallback=move || view! { <></> }>
            <div class="call-overlay incoming">
                {move || {
                    let inc = store.incoming.get();
                    inc.map(|i| {
                        let kind = i.kind.clone();
                        view! {
                            <div class="call-card">
                                <Avatar
                                    image=i.from.avatar_url.clone()
                                    name=Some(i.from.display_name.clone())
                                    large=true
                                />
                                <h3>{i.from.display_name}</h3>
                                <div class="muted">
                                    {if kind == "video" {
                                        t(store, "video_call")
                                    } else {
                                        t(store, "audio_call")
                                    }}
                                </div>
                                <div class="muted" style="font-size:13px">
                                    {t(store, "incoming_call")}
                                </div>
                                <div class="call-actions">
                                    <button
                                        class="callbtn red"
                                        aria-label=move || t(store, "decline")
                                        on:click=move |_| {
                                            spawn_local(async move {
                                                crate::rtc::decline_call(store).await;
                                            });
                                        }
                                    >
                                        "📵"
                                    </button>
                                    <button
                                        class="callbtn green"
                                        aria-label=move || t(store, "accept")
                                        on:click=move |_| {
                                            spawn_local(async move {
                                                crate::rtc::accept_call(store).await;
                                            });
                                        }
                                    >
                                        {if kind == "video" { "🎥" } else { "📞" }}
                                    </button>
                                </div>
                            </div>
                        }
                    })
                }}
            </div>
        </Show>

        // Panggilan aktif.
        <Show when=move || store.call.get().is_some() fallback=move || view! { <></> }>
            <div class="call-overlay active">
                <div class="call-stage">
                    <video
                        class="remote"
                        autoplay
                        playsinline
                        prop:srcObject=move || store.remote_stream.get()
                    ></video>
                    <video
                        class="local"
                        autoplay
                        playsinline
                        muted
                        prop:srcObject=move || store.local_stream.get()
                    ></video>
                    // Kontainer LiveKit (grup).
                    <div id="lk-stage"></div>
                    <div id="lk-local"></div>
                </div>
                <div class="call-info">
                    {move || {
                        store
                            .call
                            .get()
                            .map(|c| {
                                let kind = c.kind.clone();
                                view! { <span>{kind}</span> }
                            })
                            .unwrap_or_else(|| view! { <></> })
                }}
                </div>
                <div class="call-actions">
                    <button
                        class="callbtn"
                        aria-label=move || t(store, "mute_mic")
                        on:click=move |_| crate::rtc::toggle_mic(store)
                    >
                        "🎤"
                    </button>
                    <button
                        class="callbtn"
                        aria-label=move || t(store, "camera_on")
                        on:click=move |_| crate::rtc::toggle_camera(store)
                    >
                        "📷"
                    </button>
                    <button
                        class="callbtn red"
                        aria-label=move || t(store, "end_call")
                        on:click=move |_| {
                            spawn_local(async move {
                                crate::rtc::end_call_ui(store).await;
                            });
                        }
                    >
                        "📞"
                    </button>
                </div>
            </div>
        </Show>
    }
}
