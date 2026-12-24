//! WebRTC untuk Rimbun:
//! - Chat pribadi (1:1): P2P RTCPeerConnection + STUN/TURN, signaling via WS.
//! - Grup: LiveKit SFU lewat `livekit-shim.js` (token dari backend).

use crate::state::{IncomingCall, Store};
use crate::ws;
use js_sys::{Array, Promise};
use leptos::prelude::*;
use rimbun_domain::{CallDto, C2S, IceServerDto};
use std::cell::RefCell;
use wasm_bindgen::{closure::Closure, JsCast, JsValue};
use wasm_bindgen_futures::JsFuture;
use web_sys::{
    MediaStream, MediaStreamConstraints, RtcConfiguration, RtcIceCandidateInit,
    RtcIceServer, RtcPeerConnection, RtcSessionDescriptionInit, RtcSdpType,
};

struct Rtc {
    pc: RtcPeerConnection,
    call_id: String,
    peer_id: String,
    pending_ice: Vec<RtcIceCandidateInit>,
    remote_desc_set: bool,
    is_caller: bool,
    group: bool,
}

thread_local! {
    static RTC: RefCell<Option<Rtc>> = const { RefCell::new(None) };
}

// ---------------------------------------------------------------------------
// Util
// ---------------------------------------------------------------------------

fn ice_config(servers: &[IceServerDto]) -> RtcConfiguration {
    let arr = Array::new();
    for srv_dto in servers {
        let srv = RtcIceServer::new();
        let urls = Array::new();
        for u in &srv_dto.urls {
            urls.push(&JsValue::from_str(u));
        }
        srv.set_urls(&urls);
        if let Some(u) = &srv_dto.username {
            srv.set_username(u);
        }
        if let Some(c) = &srv_dto.credential {
            if !c.is_empty() {
                srv.set_credential(c);
            }
        }
        arr.push(&srv);
    }
    let mut cfg = RtcConfiguration::new();
    cfg.set_ice_servers(&arr);
    cfg
}

async fn get_media(kind: &str) -> Result<MediaStream, String> {
    let nav = web_sys::window()
        .and_then(|w| w.navigator())
        .ok_or("navigator tidak tersedia")?;
    let md = nav
        .media_devices()
        .ok_or("media_devices tidak tersedia")?;
    let mut c = MediaStreamConstraints::new();
    c.set_audio(&JsValue::TRUE);
    c.set_video(&JsValue::from_bool(kind == "video" || kind == "screen"));
    let p = md
        .get_user_media_with_constraints(&c)
        .map_err(|e| format!("izin kamera/mikrofon ditolak: {e:?}"))?;
    let stream = JsFuture::from(p)
        .await
        .map_err(|e| format!("gagal mengambil media: {e:?}"))?;
    Ok(stream.dyn_into::<MediaStream>().map_err(|e| e.to_string())?)
}

fn my_id(store: Store) -> String {
    store.me.get_untracked().map(|m| m.id).unwrap_or_default()
}

fn peer_of(call: &CallDto, me: &str) -> String {
    call.invited_user_ids
        .iter()
        .find(|u| u.as_str() != me)
        .cloned()
        .unwrap_or_default()
}

fn is_group(call: &CallDto) -> bool {
    // Grup bila lebih dari 2 undangan.
    call.invited_user_ids.len() > 2
}

fn send_ice(call_id: &str, to: &str, candidate: &str, mid: Option<String>, mline: Option<u16>) {
    ws::send(&C2S::CallIce {
        call_id: call_id.into(),
        to: to.into(),
        candidate: candidate.into(),
        sdp_mid: mid,
        sdp_m_line_index: mline,
    });
}

// ---------------------------------------------------------------------------
// Membuat PeerConnection
// ---------------------------------------------------------------------------

async fn build_pc(store: Store, call: &CallDto, is_caller: bool) -> Result<(), String> {
    let config = store.config.get_untracked();
    let servers = config
        .map(|c| c.turn_servers)
        .unwrap_or_default();
    let pc = RtcPeerConnection::new_with_configuration(&ice_config(&servers))
        .map_err(|e| format!("RTCPeerConnection: {e:?}"))?;

    let call_id = call.id.clone();
    let peer_id = peer_of(call, &my_id(store));

    // ICE candidate keluar → kirim ke lawan.
    {
        let call_id2 = call_id.clone();
        let peer2 = peer_id.clone();
        let cb = Closure::new(move |ev: web_sys::RtcIceCandidateEvent| {
            if let Some(c) = ev.candidate() {
                send_ice(
                    &call_id2,
                    &peer2,
                    &c.candidate(),
                    c.sdp_mid(),
                    c.sdp_m_line_index(),
                );
            }
        });
        pc.set_onicecandidate(Some(cb.as_ref().unchecked_ref()));
        cb.forget();
    }

    // Track remote masuk.
    {
        let cb = Closure::new(move |ev: web_sys::RtcTrackEvent| {
            let streams = ev.streams();
            if let Some(s) = streams.get(0).dyn_into::<MediaStream>().ok() {
                store.remote_stream.set(Some(s));
            }
        });
        pc.set_ontrack(Some(cb.as_ref().unchecked_ref()));
        cb.forget();
    }

    // Tambahkan track lokal.
    let local = get_media(&call.kind).await?;
    store.local_stream.set(Some(local.clone()));
    let tracks = local.get_tracks();
    for i in 0..tracks.length() {
        if let Ok(track) = tracks.get(i).dyn_into::<web_sys::MediaStreamTrack>() {
            pc.add_track(&track, &local);
        }
    }

    RTC.with(|r| {
        *r.borrow_mut() = Some(Rtc {
            pc,
            call_id,
            peer_id,
            pending_ice: Vec::new(),
            remote_desc_set: false,
            is_caller,
            group: is_group(call),
        });
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Alur pemanggil (caller)
// ---------------------------------------------------------------------------

pub async fn start_call(store: Store, conv_id: String, kind: &str) {
    store.loading.set(true);
    let result = async {
        let call = crate::api::create_call(&conv_id, kind).await.map_err(|e| e.message)?;

        if is_group(&call) {
            store.call.set(Some(call.clone()));
            join_group(store, &call).await?;
            return Ok(());
        }

        build_pc(store, &call, true).await?;
        store.call.set(Some(call.clone()));

        // Buat offer.
        let pc = RTC.with(|r| r.borrow().as_ref().map(|s| s.pc.clone())).unwrap();
        let p = JsFuture::from(pc.create_offer())
            .await
            .map_err(|e| format!("create_offer: {e:?}"))?;
        let p: web_sys::RtcSessionDescription =
            p.dyn_into().map_err(|e| format!("offer desc: {e:?}"))?;
        let init = RtcSessionDescriptionInit::new(RtcSdpType::Offer, &p.sdp().unwrap_or_default());
        JsFuture::from(pc.set_local_description(&init))
            .await
            .map_err(|e| format!("set_local: {e:?}"))?;

        let to = peer_of(&call, &my_id(store));
        ws::send(&C2S::CallOffer {
            call_id: call.id.clone(),
            to,
            sdp: p.sdp().unwrap_or_default(),
        });
        Ok::<(), String>(())
    }
    .await;
    store.loading.set(false);
    if let Err(e) = result {
        store.toast_err(e);
        cleanup(store);
    }
}

// ---------------------------------------------------------------------------
// Alur penerima (callee)
// ---------------------------------------------------------------------------

pub async fn accept_call(store: Store) {
    let Some(incoming) = store.incoming.get_untracked() else { return };
    store.loading.set(true);
    let result = async {
        let dto = crate::api::answer_call(&incoming.call_id, "accept")
            .await
            .map_err(|e| e.message)?;
        store.incoming.set(None);

        if is_group(&dto) || dto.invited_user_ids.len() > 2 {
            store.call.set(Some(dto.clone()));
            join_group(store, &dto).await?;
            return Ok(());
        }

        build_pc(store, &dto, false).await?;
        store.call.set(Some(dto));
        Ok::<(), String>(())
    }
    .await;
    store.loading.set(false);
    if let Err(e) = result {
        store.toast_err(e);
        cleanup(store);
    }
}

pub async fn decline_call(store: Store) {
    let incoming = store.incoming.get_untracked();
    if let Some(incoming) = incoming {
        let _ = crate::api::answer_call(&incoming.call_id, "reject").await;
        store.incoming.set(None);
        store.toast("Panggilan ditolak");
    }
}

// ---------------------------------------------------------------------------
// Event signaling masuk
// ---------------------------------------------------------------------------

pub fn on_remote_offer(store: Store, call_id: &str, _from: &str, sdp: &str) {
    spawn_local(async move {
        let ok = RTC.with(|r| {
            let st = r.borrow();
            st.as_ref().map(|s| s.call_id == call_id).unwrap_or(false)
        });
        if !ok {
            return;
        }
        let pc = RTC.with(|r| r.borrow().as_ref().map(|s| s.pc.clone()));
        let Some(pc) = pc else { return };

        let init = RtcSessionDescriptionInit::new(RtcSdpType::Offer, sdp);
        if JsFuture::from(pc.set_remote_description(&init)).await.is_err() {
            return;
        }
        RTC.with(|r| {
            if let Some(st) = r.borrow_mut().as_mut() {
                st.remote_desc_set = true;
            }
        });

        // Jawab.
        let answer = match JsFuture::from(pc.create_answer()).await {
            Ok(v) => match v.dyn_into::<web_sys::RtcSessionDescription>() {
                Ok(d) => d,
                Err(_) => return,
            },
            Err(_) => return,
        };
        let ainit =
            RtcSessionDescriptionInit::new(RtcSdpType::Answer, &answer.sdp().unwrap_or_default());
        if JsFuture::from(pc.set_local_description(&ainit)).await.is_err() {
            return;
        }
        let to = RTC.with(|r| r.borrow().as_ref().map(|s| s.peer_id.clone())).unwrap_or_default();
        ws::send(&C2S::CallAnswer {
            call_id: call_id.into(),
            to,
            sdp: answer.sdp().unwrap_or_default(),
        });

        // Flush antrean ICE.
        let pending: Vec<RtcIceCandidateInit> =
            RTC.with(|r| r.borrow_mut().as_mut().map(|s| std::mem::take(&mut s.pending_ice)).unwrap_or_default());
        for cand in pending {
            let _ = JsFuture::from(pc.add_ice_candidate_with_ice_candidate_init(&cand)).await;
        }
        let _ = store;
    });
}

pub fn on_remote_answer(store: Store, call_id: &str, _from: &str, sdp: &str) {
    let _ = store;
    spawn_local(async move {
        let pc = RTC.with(|r| {
            let st = r.borrow();
            st.as_ref()
                .filter(|s| s.call_id == call_id)
                .map(|s| s.pc.clone())
        });
        let Some(pc) = pc else { return };
        let init = RtcSessionDescriptionInit::new(RtcSdpType::Answer, sdp);
        let _ = JsFuture::from(pc.set_remote_description(&init)).await;
        RTC.with(|r| {
            if let Some(st) = r.borrow_mut().as_mut() {
                st.remote_desc_set = true;
            }
        });
        let pending: Vec<RtcIceCandidateInit> =
            RTC.with(|r| r.borrow_mut().as_mut().map(|s| std::mem::take(&mut s.pending_ice)).unwrap_or_default());
        for cand in pending {
            let _ = JsFuture::from(pc.add_ice_candidate_with_ice_candidate_init(&cand)).await;
        }
    });
}

pub fn on_remote_ice(
    _store: Store,
    call_id: &str,
    _from: &str,
    candidate: &str,
    sdp_mid: Option<String>,
    sdp_m_line_index: Option<u16>,
) {
    let mut init = RtcIceCandidateInit::new(candidate);
    init.set_sdp_mid(sdp_mid.as_deref());
    init.set_sdp_m_line_index(sdp_m_line_index);

    // Tentukan aksi tanpa menahan pinjaman saat menambahkan.
    let target_pc: Option<(RtcPeerConnection, bool)> = RTC.with(|r| {
        let st = r.borrow();
        let s = st.as_ref()?;
        if s.call_id != call_id {
            return None;
        }
        Some((s.pc.clone(), s.remote_desc_set))
    });

    match target_pc {
        Some((pc, true)) => {
            spawn_local(async move {
                let _ = JsFuture::from(pc.add_ice_candidate_with_ice_candidate_init(&init)).await;
            });
        }
        Some((_, false)) => {
            // Simpan sampai remote description terpasang.
            RTC.with(|r| {
                if let Some(s) = r.borrow_mut().as_mut() {
                    s.pending_ice.push(init);
                }
            });
        }
        None => {}
    }
}

// ---------------------------------------------------------------------------
// Mutasi panggilan
// ---------------------------------------------------------------------------

pub fn toggle_mic(store: Store) {
    let on = RTC.with(|r| {
        let st = r.borrow();
        let Some(st) = st.as_ref() else { return true };
        let senders = st.pc.get_senders();
        for i in 0..senders.length() {
            if let Ok(s) = senders.get(i).dyn_into::<web_sys::RtcRtpSender>() {
                if let Some(t) = s.track() {
                    if t.kind() == "audio" {
                        let next = !t.enabled();
                        t.set_enabled(next);
                        return next;
                    }
                }
            }
        }
        true
    });
    let _ = store;
    log::debug!("mic on = {on}");
}

pub fn toggle_camera(store: Store) {
    RTC.with(|r| {
        let st = r.borrow();
        let Some(st) = st.as_ref() else { return };
        let senders = st.pc.get_senders();
        for i in 0..senders.length() {
            if let Ok(s) = senders.get(i).dyn_into::<web_sys::RtcRtpSender>() {
                if let Some(t) = s.track() {
                    if t.kind() == "video" {
                        let next = !t.enabled();
                        t.set_enabled(next);
                        let _ = store;
                    }
                }
            }
        }
    });
}

/// Akhiri panggilan lokal (membersihkan PC & stream). REST end dipanggil UI.
pub fn hangup(store: Store) {
    cleanup(store);
}

fn cleanup(store: Store) {
    RTC.with(|r| {
        if let Some(st) = r.borrow_mut().take() {
            let _ = st.pc.close();
        }
    });
    if let Some(s) = store.local_stream.get_untracked() {
        for i in 0..s.get_tracks().length() {
            if let Ok(t) = s.get_tracks().get(i).dyn_into::<web_sys::MediaStreamTrack>() {
                t.stop();
            }
        }
    }
    store.local_stream.set(None);
    store.remote_stream.set(None);

    // Bila panggilan grup (LiveKit) — putuskan.
    leave_group();
}

// ---------------------------------------------------------------------------
// LiveKit (grup) — lewat livekit-shim.js
// ---------------------------------------------------------------------------

async fn join_group(store: Store, call: &CallDto) -> Result<(), String> {
    let token_resp = crate::api::call_token(&call.id).await.map_err(|e| e.message)?;
    let token = token_resp["token"]
        .as_str()
        .unwrap_or_default()
        .to_string();
    let room = token_resp["room"].as_str().unwrap_or_default().to_string();
    let url = store
        .config
        .get_untracked()
        .and_then(|c| c.livekit_url)
        .unwrap_or_default();

    ensure_shim().await?;
    let win = web_sys::window().ok_or("window")?;
    let shim = js_sys::Reflect::get(&win, &JsValue::from_str("RimbunLiveKit"))
        .map_err(|e| e.to_string())?;
    let join = js_sys::Reflect::get(&shim, &JsValue::from_str("join")).map_err(|e| e.to_string())?;
    let f: js_sys::Function = join.dyn_into().map_err(|e| e.to_string())?;
    let opts = js_sys::Object::new();
    let set = |k: &str, v: &str| {
        let _ = js_sys::Reflect::set(&opts, &JsValue::from_str(k), &JsValue::from_str(v));
    };
    set("url", &url);
    set("token", &token);
    set("room", &room);
    set("kind", &call.kind);
    let ret = f
        .call1(&shim, &opts)
        .map_err(|e| format!("join call: {e:?}"))?;
    let p: Promise = ret.dyn_into().map_err(|e| format!("join promise: {e:?}"))?;
    JsFuture::from(p)
        .await
        .map_err(|e| format!("LiveKit join: {e:?}"))?;
    Ok(())
}

async fn ensure_shim() -> Result<(), String> {
    let win = web_sys::window().ok_or("window")?;
    let has = js_sys::Reflect::has(&win, &JsValue::from_str("RimbunLiveKit")).unwrap_or(false);
    if has {
        return Ok(());
    }
    // Muat skrip LiveKit client + shim secara dinamis.
    load_script("https://unpkg.com/livekit-client@2.5.3/dist/livekit-client.umd.js").await?;
    load_script("livekit-shim.js").await?;
    Ok(())
}

async fn load_script(src: &str) -> Result<(), String> {
    let doc = web_sys::window().and_then(|w| w.document()).ok_or("document")?;
    let el = doc
        .create_script("script")
        .map_err(|e| format!("script: {e:?}"))?
        .dyn_into::<web_sys::HtmlScriptElement>()
        .map_err(|e| e.to_string())?;
    el.set_src(src);
    let body = doc.body().ok_or("body")?;
    body.append_with_node_1(&el)
        .map_err(|e| format!("append: {e:?}"))?;
    // Tunggu sebentar agar global tersedia.
    gloo_timers::future::TimeoutFuture::new(800).await;
    Ok(())
}

pub fn leave_group() {
    let Some(win) = web_sys::window() else { return };
    if let Ok(shim) = js_sys::Reflect::get(&win, &JsValue::from_str("RimbunLiveKit")) {
        if let Ok(leave) = js_sys::Reflect::get(&shim, &JsValue::from_str("leave")) {
            if let Ok(f) = leave.dyn_into::<js_sys::Function>() {
                let _ = f.call0(&shim);
            }
        }
    }
}

/// Dipanggil UI ketika tombol akhir panggilan ditekan.
pub async fn end_call_ui(store: Store) {
    let call = store.call.get_untracked();
    if let Some(call) = call {
        let _ = crate::api::end_call(&call.id).await;
    }
    store.incoming.set(None);
    store.call.set(None);
    cleanup(store);
}

/// Tipe yang diekspor untuk UI (menghindari warning unused).
pub type _Incoming = IncomingCall;
