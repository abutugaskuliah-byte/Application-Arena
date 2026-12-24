//! Notifikasi: FCM HTTP legacy (server key) + Web Push (VAPID) — best-effort.
//! Bila env terkait belum diisi, fungsi menjadi no-op aman (tanpa error).

use crate::error::ApiResult;
use rimbun_domain::S2C;
use serde_json::json;

/// Kirim push ke semua perangkat milik `user_id`. Selalu best-effort:
/// kegagalan push tidak menggagalkan operasi utama (tidak ada yang rusak).
pub async fn push_to_user(
    state: &crate::state::AppState,
    user_id: uuid::Uuid,
    payload: &S2C,
) -> ApiResult<()> {
    let (mut title, mut body) = summarize(payload);
    if title.is_empty() && body.is_empty() {
        return Ok(()); // event teknis — jangan spam notifikasi
    }

    // Privasi: sembunyikan isi pesan bila pengguna memilih begitu.
    if let S2C::MessageNew { .. } = payload {
        if let Ok(Some(u)) = rimbun_db::q_users::find_by_id(&state.db, user_id).await {
            let privacy: rimbun_domain::PrivacySettings =
                serde_json::from_value(u.privacy_json).unwrap_or_default();
            if privacy.hide_notification_content {
                body = "Pesan baru".into();
            }
        }
    }

    let data = serde_json::to_string(payload).unwrap_or_else(|_| "{}".into());

    let devices = rimbun_db::q_admin::push_targets(&state.db, user_id).await?;
    if devices.is_empty() {
        return Ok(());
    }

    // 1) FCM legacy HTTP API (token FCM = endpoint tanpa skema URL).
    if let Some(server_key) = state
        .config
        .fcm_server_key
        .as_ref()
        .filter(|k| !k.is_empty())
    {
        for d in &devices {
            let token = d.push_endpoint.clone().unwrap_or_default();
            if token.is_empty() || token.contains("://") {
                continue; // URL → langganan web-push, bukan token FCM
            }
            let body_json = json!({
                "to": token,
                "priority": "high",
                "notification": { "title": title, "body": body },
                "data": { "event": data },
            });
            let client = reqwest::Client::new();
            let resp = client
                .post("https://fcm.googleapis.com/fcm/send")
                .bearer_auth(server_key)
                .json(&body_json)
                .send()
                .await;
            match resp {
                Ok(r) if !r.status().is_success() => {
                    tracing::debug!("FCM menolak push: {}", r.status());
                }
                Ok(_) => {}
                Err(e) => tracing::debug!("FCM gagal (best-effort): {e}"),
            }
        }
    }

    // 2) Web Push browser (langganan browser, provider = 'webpush') bila VAPID siap.
    let (Some(public_key), Some(private_key)) = (
        state.config.vapid_public_key.as_ref(),
        state.config.vapid_private_key.as_ref(),
    ) else {
        return Ok(());
    };
    if public_key.is_empty() || private_key.is_empty() {
        return Ok(());
    }

    for d in &devices {
        let endpoint = d.push_endpoint.clone().unwrap_or_default();
        if !endpoint.contains("://") {
            continue; // token FCM, bukan langganan browser
        }
        let keys = d.push_keys.clone().unwrap_or(json!({}));
        let p256dh = keys.get("p256dh").and_then(|v| v.as_str()).unwrap_or("");
        let auth = keys.get("auth").and_then(|v| v.as_str()).unwrap_or("");
        if endpoint.is_empty() || p256dh.is_empty() || auth.is_empty() {
            continue;
        }

        let sub = serde_json::json!({
            "endpoint": endpoint,
            "keys": { "p256dh": p256dh, "auth": auth }
        });

        let subject = state
            .config
            .vapid_subject
            .clone()
            .unwrap_or_else(|| "mailto:admin@localhost".into());

        if let Err(e) = send_web_push(
            private_key,
            &sub,
            &json!({ "title": title, "body": body, "data": data }),
            &subject,
        )
        .await
        {
            tracing::debug!("web push gagal (best-effort): {e}");
        }
    }

    Ok(())
}

/// Satu pengiriman web-push; semua error dikembalikan sebagai String (log saja).
async fn send_web_push(
    vapid_private_b64: &str,
    subscription: &serde_json::Value,
    payload: &serde_json::Value,
    subject: &str,
) -> Result<(), String> {
    use web_push::{ContentEncoding, Payload, VapidKeys, WebPushClient, WebPushMessageBuilder};

    let keys = VapidKeys::from_base64url(vapid_private_b64)
        .map_err(|e| format!("vapid keys: {e:?}"))?;

    let payload_str = payload.to_string();
    let payload = Payload::json(&payload_str).map_err(|e| format!("payload: {e:?}"))?;

    let mut builder = WebPushMessageBuilder::new();
    builder
        .set_payload(payload, ContentEncoding::aes128gcm)
        .map_err(|e| format!("set_payload: {e:?}"))?;
    builder.set_vapid(keys);

    if let Ok(sub) = serde_json::from_value::<web_push::Subscription>(subscription.clone()) {
        builder.set_subscription(sub);
    }

    let message = builder.build().map_err(|e| format!("build: {e:?}"))?;
    let client = WebPushClient::new();
    let response = client
        .send(&message)
        .await
        .map_err(|e| format!("send: {e:?}"))?;
    if response.status_code() >= 400 {
        return Err(format!("server menolak: {}", response.status_code()));
    }
    let _ = subject;
    Ok(())
}

/// Validasi kunci VAPID saat startup (non-fatal).
pub fn validate_vapid(state: &crate::state::AppState) {
    if let (Some(p), Some(s)) = (
        state.config.vapid_public_key.as_ref(),
        state.config.vapid_private_key.as_ref(),
    ) {
        if !p.is_empty() && !s.is_empty() {
            if web_push::VapidKeys::from_base64url(s).is_err() {
                tracing::warn!("VAPID_PRIVATE_KEY tidak valid — Web Push akan nonaktif.");
            }
        }
    }
}

fn summarize(payload: &S2C) -> (String, String) {
    match payload {
        S2C::MessageNew { message } => (
            message.sender_name.clone(),
            message.body.clone().unwrap_or_else(|| "[Pesan]".into()),
        ),
        S2C::CallInvited { kind, from, .. } => (
            "Panggilan masuk".into(),
            format!("{} — {}", from.display_name, kind),
        ),
        S2C::CallAccepted { .. } => ("Panggilan diterima".into(), String::new()),
        S2C::CallRejected { .. } => ("Panggilan ditolak".into(), String::new()),
        S2C::CallEnded { .. } => ("Panggilan berakhir".into(), String::new()),
        S2C::System { message } => ("Pemberitahuan".into(), message.clone()),
        S2C::Error { message, .. } => ("Pemberitahuan".into(), message.clone()),
        // Event teknis / realtime — tidak dikirim sebagai push.
        _ => (String::new(), String::new()),
    }
}
