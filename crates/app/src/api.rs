//! Client REST Rimbun — semua panggilan lewat relative `/api` (aman di
//! Pages, Worker proxy, dan Docker). Token sesi disimpan di localStorage.

use rimbun_domain::*;
use serde::de::DeserializeOwned;
use serde::Serialize;
use std::cell::RefCell;
use std::rc::Rc;

/// Base API: dibaca dari <meta name="rimbun-api"> di index.html.
/// Default "/api" (proxy same-origin — Cloudflare Worker / dev).
/// Untuk hosting tanpa proxy (mis. Vercel), isi meta dengan URL absolut
/// backend, contoh: https://rimbun-api.onrender.com/api
fn api_base() -> String {
    web_sys::window()
        .and_then(|w| w.document())
        .and_then(|d| d.query_selector("meta[name=rimbun-api]").ok().flatten())
        .and_then(|m| m.get_attribute("content"))
        .map(|c| c.trim().trim_end_matches('/').to_string())
        .filter(|c| !c.is_empty())
        .unwrap_or_else(|| "/api".to_string())
}

thread_local! {
    static TOKEN: RefCell<Option<String>> = const { RefCell::new(None) };
}

pub fn set_token(token: Option<String>) {
    TOKEN.with(|t| {
        *t.borrow() = token.clone();
    });
    let storage = web_sys::window().and_then(|w| w.local_storage().ok().flatten());
    match (&token, storage) {
        (Some(tok), Some(ls)) => {
            let _ = ls.set_item("rimbun_token", tok);
        }
        (None, Some(ls)) => {
            let _ = ls.remove_item("rimbun_token");
        }
        _ => {}
    }
}

pub fn load_token() -> Option<String> {
    TOKEN.with(|t| {
        let cached = t.borrow().clone();
        if cached.is_some() {
            return cached;
        }
        let from_ls = web_sys::window()
            .and_then(|w| w.local_storage().ok().flatten())
            .and_then(|ls| ls.get_item("rimbun_token").ok().flatten());
        if let Some(tok) = &from_ls {
            *t.borrow_mut() = Some(tok.clone());
        }
        from_ls
    })
}

/// Error API terstruktur dari server.
#[derive(Debug, Clone)]
pub struct ApiError {
    pub code: String,
    pub message: String,
}

impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

type AResult<T> = Result<T, ApiError>;

fn network_err(e: impl std::fmt::Display) -> ApiError {
    ApiError {
        code: "network".into(),
        message: format!("Koneksi gagal: {e}"),
    }
}

async fn send<B: Serialize, T: DeserializeOwned>(
    method: &str,
    path: &str,
    body: Option<B>,
    auth: bool,
) -> AResult<T> {
    let mut req =
        gloo_net::http::Request::new(&format!("{}{path}", api_base())).method(method);
    if auth {
        if let Some(tok) = load_token() {
            req = req.header("Authorization", &format!("Bearer {tok}"));
        }
    }
    if let Some(b) = body {
        req = req.json(&b).map_err(network_err)?;
    }
    let resp = req.send().await.map_err(network_err)?;
    let status = resp.status();
    let text = resp.text().await.map_err(network_err)?;

    if (200..300).contains(&status) {
        if text.is_empty() {
            // respons tanpa badan — kembalikan default
            return serde_json::from_str("null")
                .map_err(|e| ApiError { code: "parse".into(), message: e.to_string() })
                .and_then(|v| {
                    serde_json::from_value(v).map_err(|e| ApiError {
                        code: "parse".into(),
                        message: e.to_string(),
                    })
                });
        }
        serde_json::from_str(&text).map_err(|e| ApiError {
            code: "parse".into(),
            message: format!("Respons tidak valid: {e}"),
        })
    } else {
        // { error: { code, message } }
        let err: serde_json::Value = serde_json::from_str(&text).unwrap_or_default();
        let e = &err["error"];
        Err(ApiError {
            code: e["code"].as_str().unwrap_or("error").to_string(),
            message: e["message"]
                .as_str()
                .map(|s| s.to_string())
                .unwrap_or_else(|| format!("Permintaan gagal ({status})")),
        })
    }
}

pub async fn get<T: DeserializeOwned>(path: &str) -> AResult<T> {
    send("GET", path, None::<serde_json::Value>, true).await
}

pub async fn get_pub<T: DeserializeOwned>(path: &str) -> AResult<T> {
    send("GET", path, None::<serde_json::Value>, false).await
}

pub async fn post<B: Serialize, T: DeserializeOwned>(path: &str, body: B) -> AResult<T> {
    send("POST", path, Some(body), true).await
}

pub async fn post_pub<B: Serialize, T: DeserializeOwned>(path: &str, body: B) -> AResult<T> {
    send("POST", path, Some(body), false).await
}

pub async fn patch<B: Serialize, T: DeserializeOwned>(path: &str, body: B) -> AResult<T> {
    send("PATCH", path, Some(body), true).await
}

pub async fn delete<T: DeserializeOwned>(path: &str) -> AResult<T> {
    send("DELETE", path, None::<serde_json::Value>, true).await
}

pub async fn delete_body<B: Serialize, T: DeserializeOwned>(path: &str, body: B) -> AResult<T> {
    send("DELETE", path, Some(body), true).await
}

// ---------------------------------------------------------------------------
// Endpoint khusus (menghindari boilerplate)
// ---------------------------------------------------------------------------

pub async fn health() -> AResult<serde_json::Value> {
    get_pub("/health").await
}

pub async fn public_config() -> AResult<PublicConfig> {
    get_pub("/config").await
}

pub async fn session(id_token: &str) -> AResult<SessionResult> {
    post_pub(
        "/auth/session",
        serde_json::json!({ "id_token": id_token }),
    )
    .await
}

#[derive(serde::Deserialize, Debug)]
pub struct SessionResult {
    pub token: String,
    pub profile: Option<MeProfile>,
    pub pending: bool,
}

pub async fn create_profile(req: CreateProfileBody) -> AResult<SessionResult> {
    post("/auth/profile", req).await
}

#[derive(serde::Serialize)]
pub struct CreateProfileBody {
    pub display_name: String,
    pub username: String,
    pub bio: Option<String>,
    pub avatar_url: Option<String>,
    pub language: Option<String>,
    pub agreed: bool,
}

pub async fn password_login(identifier: &str, password: &str) -> AResult<SessionResult> {
    post_pub(
        "/auth/password-login",
        serde_json::json!({ "identifier": identifier, "password": password }),
    )
    .await
}

pub async fn dev_login(username: &str, display_name: Option<String>) -> AResult<SessionResult> {
    post_pub(
        "/auth/dev-login",
        serde_json::json!({ "username": username, "display_name": display_name }),
    )
    .await
}

pub async fn username_available(username: &str) -> AResult<UsernameCheck> {
    get_pub(&format!(
        "/auth/username-available?username={}",
        urlencode(username)
    ))
    .await
}

#[derive(serde::Deserialize)]
pub struct UsernameCheck {
    pub username: String,
    pub available: bool,
    pub valid: bool,
    pub reason: Option<String>,
}

pub async fn me() -> AResult<MeProfile> {
    get("/me").await
}

pub async fn update_me(body: serde_json::Value) -> AResult<MeProfile> {
    patch("/me", body).await
}

pub async fn conversations() -> AResult<Vec<ConversationDto>> {
    get("/conversations").await
}

pub async fn conversation(id: &str) -> AResult<ConversationDetail> {
    get(&format!("/conversations/{id}")).await
}

pub async fn messages(id: &str, before: Option<i64>) -> AResult<MessagePage> {
    let mut path = format!("/conversations/{id}/messages?limit=50");
    if let Some(b) = before {
        path.push_str(&format!("&before={b}"));
    }
    get(&path).await
}

pub async fn send_message(id: &str, body: serde_json::Value) -> AResult<MessageDto> {
    post(&format!("/conversations/{id}/messages"), body).await
}

pub async fn create_private(username: &str) -> AResult<ConversationDto> {
    post(
        "/conversations/private",
        serde_json::json!({ "username": username }),
    )
    .await
}

pub async fn create_group(body: serde_json::Value) -> AResult<ConversationDto> {
    post("/conversations/group", body).await
}

pub async fn create_community(body: serde_json::Value) -> AResult<ConversationDto> {
    post("/conversations/community", body).await
}

pub async fn mark_read(id: &str, up_to_seq: i64) -> AResult<serde_json::Value> {
    post(
        &format!("/conversations/{id}/read"),
        serde_json::json!({ "up_to_seq": up_to_seq }),
    )
    .await
}

pub async fn search_users(q: &str) -> AResult<UserSearchResult> {
    get(&format!("/users/search?q={}", urlencode(q))).await
}

pub async fn contacts() -> AResult<Vec<ContactEntry>> {
    get("/contacts").await
}

pub async fn blocks() -> AResult<Vec<PublicProfile>> {
    get("/blocks").await
}

/// kind: image | video | voice | document
pub async fn sign_upload(kind: &str, size: Option<u64>) -> AResult<serde_json::Value> {
    post(
        "/media/sign",
        serde_json::json!({ "kind": kind, "size": size }),
    )
    .await
}

pub async fn add_contact(username: &str, nickname: Option<String>) -> AResult<serde_json::Value> {
    post(
        &format!("/contacts/{username}"),
        serde_json::json!({ "nickname": nickname }),
    )
    .await
}

pub async fn set_favorite(username: &str, favorite: bool) -> AResult<serde_json::Value> {
    post(
        &format!("/contacts/{username}/favorite"),
        serde_json::json!({ "favorite": favorite }),
    )
    .await
}

pub async fn block_user(username: &str) -> AResult<serde_json::Value> {
    post(
        &format!("/users/{username}/block"),
        serde_json::json!({}),
    )
    .await
}

pub async fn unblock_user(username: &str) -> AResult<serde_json::Value> {
    delete(&format!("/users/{username}/block")).await
}

pub async fn report_user(
    username: &str,
    target_type: &str,
    target_id: &str,
    reason: &str,
) -> AResult<serde_json::Value> {
    post(
        &format!("/users/{username}/report"),
        serde_json::json!({
            "target_type": target_type,
            "target_id": target_id,
            "reason": reason,
        }),
    )
    .await
}

pub async fn signed_link(public_id: &str) -> AResult<serde_json::Value> {
    post(
        "/media/link",
        serde_json::json!({ "public_id": public_id, "expires_minutes": 60 }),
    )
    .await
}

pub async fn ice_servers() -> AResult<Vec<IceServerDto>> {
    get("/calls/ice").await
}

pub async fn create_call(conversation_id: &str, kind: &str) -> AResult<CallDto> {
    post(
        "/calls/create",
        serde_json::json!({ "conversation_id": conversation_id, "kind": kind }),
    )
    .await
}

pub async fn active_calls() -> AResult<Vec<CallDto>> {
    get("/calls").await
}

pub async fn call_token(call_id: &str) -> AResult<serde_json::Value> {
    post(&format!("/calls/{call_id}/token"), serde_json::json!({})).await
}

pub async fn answer_call(call_id: &str, decision: &str) -> AResult<CallDto> {
    post(
        &format!("/calls/{call_id}/answer"),
        serde_json::json!({ "decision": decision }),
    )
    .await
}

pub async fn leave_call(call_id: &str) -> AResult<serde_json::Value> {
    post(&format!("/calls/{call_id}/leave"), serde_json::json!({})).await
}

pub async fn end_call(call_id: &str) -> AResult<CallDto> {
    post(&format!("/calls/{call_id}/end"), serde_json::json!({})).await
}

pub async fn register_device(device_name: &str, endpoint: &str, keys: serde_json::Value) -> AResult<serde_json::Value> {
    post(
        "/me/devices",
        serde_json::json!({
            "device_name": device_name,
            "push_endpoint": endpoint,
            "push_keys": keys,
        }),
    )
    .await
}

pub fn urlencode(s: &str) -> String {
    let mut out = String::new();
    for c in s.chars() {
        match c {
            'A'..='Z' | 'a'..='z' | '0'..='9' | '-' | '_' | '.' | '~' => out.push(c),
            _ => out.push_str(&format!("%{:02X}", c as u32)),
        }
    }
    out
}

pub fn base() -> String {
    api_base()
}

/// Helper untuk membungkus closure error → pesan tampilan.
pub fn msg(e: &ApiError) -> String {
    e.message.clone()
}

/// Penyimpanan sederhana (localStorage) untuk preferensi lokal.
pub fn ls_get(key: &str) -> Option<String> {
    web_sys::window()
        .and_then(|w| w.local_storage().ok().flatten())
        .and_then(|ls| ls.get_item(key).ok().flatten())
}

pub fn ls_set(key: &str, value: &str) {
    if let Some(ls) = web_sys::window().and_then(|w| w.local_storage().ok().flatten()) {
        let _ = ls.set_item(key, value);
    }
}

/// Jumlah entri untuk Rc counter (dipakai beberapa tempat).
pub fn rc_none<T>() -> Rc<RefCell<Option<T>>> {
    Rc::new(RefCell::new(None))
}
