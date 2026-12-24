//! Perakitan seluruh rute API.

pub mod admin;
pub mod calls;
pub mod conversations;
pub mod media;
pub mod me;
pub mod messages;
pub mod public;
pub mod reports;
pub mod users;

use crate::state::AppState;
use axum::response::IntoResponse;
use axum::routing::{delete, get, patch, post};
use axum::Router;
use tower_http::compression::CompressionLayer;
use tower_http::cors::{Any, CorsLayer};
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::trace::TraceLayer;

pub fn router(state: AppState) -> Router {
    // CORS: hanya domain aplikasi yang diizinkan (APP_PUBLIC_URL, pisah koma;
    // "*" untuk mengizinkan semua — hanya untuk pengembangan).
    let allowed: Vec<String> = state
        .config
        .app_public_url
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    let cors = if allowed.iter().any(|o| o == "*") {
        CorsLayer::new()
            .allow_origin(Any)
            .allow_methods(Any)
            .allow_headers(Any)
    } else {
        let origins: Vec<axum::http::HeaderValue> = allowed
            .iter()
            .filter_map(|o| o.parse().ok())
            .collect();
        CorsLayer::new()
            .allow_origin(origins)
            .allow_methods([
                axum::http::Method::GET,
                axum::http::Method::POST,
                axum::http::Method::PATCH,
                axum::http::Method::DELETE,
                axum::http::Method::OPTIONS,
            ])
            .allow_headers([
                axum::http::header::AUTHORIZATION,
                axum::http::header::CONTENT_TYPE,
            ])
    };

    let api = Router::new()
        // --- publik ---
        .route("/health", get(public::health))
        .route("/metrics", get(public::metrics))
        .route("/config", get(public::config))
        .route("/auth/session", post(public::auth_session))
        .route("/auth/profile", post(public::create_profile))
        .route("/auth/username-available", get(public::username_available))
        .route("/auth/password-login", post(public::password_login))
        .route("/auth/dev-login", post(public::dev_login))
        // --- profil & pengaturan milik sendiri ---
        .route("/me", get(me::get_me).patch(me::update_me))
        .route("/me/username", post(me::change_username))
        .route("/me/password", post(me::set_password))
        .route("/me/devices", get(me::list_devices).post(me::register_device))
        .route("/me/devices/{id}", delete(me::revoke_device))
        .route("/me/delete-request", post(me::delete_account_request))
        .route("/me/export", get(me::export_data))
        // --- pengguna & kontak ---
        .route("/users/search", get(users::search_users))
        .route("/users/{username}", get(users::get_user))
        .route(
            "/users/{username}/block",
            post(users::block_user).delete(users::unblock_user),
        )
        .route("/users/{username}/report", post(users::report_user))
        .route("/contacts", get(users::list_contacts))
        .route(
            "/contacts/{username}",
            post(users::add_contact).delete(users::remove_contact),
        )
        .route("/contacts/{username}/accept", post(users::accept_contact))
        .route("/contacts/{username}/favorite", post(users::set_favorite))
        .route("/blocks", get(users::list_blocks))
        // --- percakapan ---
        .route("/conversations", get(conversations::list_conversations))
        .route("/conversations/private", post(conversations::create_private))
        .route("/conversations/group", post(conversations::create_group))
        .route("/conversations/community", post(conversations::create_community))
        .route("/communities/search", get(conversations::search_communities))
        .route(
            "/conversations/{id}",
            get(conversations::get_conversation).patch(conversations::update_conversation),
        )
        .route(
            "/conversations/{id}/messages",
            get(messages::list_messages).post(messages::send_message),
        )
        .route("/conversations/{id}/read", post(messages::mark_read))
        .route("/conversations/{id}/delivered", post(messages::mark_delivered))
        .route("/conversations/{id}/leave", post(conversations::leave_conversation))
        .route("/conversations/{id}/members", post(conversations::add_members))
        .route(
            "/conversations/{id}/members/{user_id}",
            delete(conversations::remove_member),
        )
        .route(
            "/conversations/{id}/members/{user_id}/role",
            patch(conversations::set_member_role),
        )
        .route("/conversations/{id}/settings", patch(conversations::member_settings))
        // --- pesan ---
        .route(
            "/messages/{id}",
            patch(messages::edit_message).delete(messages::delete_message),
        )
        .route("/messages/{id}/pin", post(messages::pin_message))
        .route("/messages/{id}/star", post(messages::star_message))
        .route("/messages/{id}/reactions", post(messages::react_message))
        .route("/messages/{id}/poll", post(messages::vote_poll))
        // --- media ---
        .route("/media/sign", post(media::sign_upload))
        .route("/media/sign-delete", post(media::sign_delete))
        .route("/media/link", post(media::signed_link))
        .route("/media/status", get(media::media_status))
        // --- panggilan ---
        .route("/calls/ice", get(calls::ice_servers))
        .route("/calls", get(calls::active_calls))
        .route("/calls/create", post(calls::create_call))
        .route("/calls/{id}/answer", post(calls::answer_call))
        .route("/calls/{id}/join", post(calls::join_call))
        .route("/calls/{id}/leave", post(calls::leave_call))
        .route("/calls/{id}/end", post(calls::end_call))
        .route("/calls/{id}/token", post(calls::call_token))
        // --- laporan milik sendiri ---
        .route("/reports", get(reports::my_reports))
        .route("/reports/{id}", get(reports::get_report))
        // --- admin ---
        .route("/admin/stats", get(admin::stats))
        .route("/admin/users", get(admin::admin_users))
        .route("/admin/users/{id}", patch(admin::admin_update_user))
        .route("/admin/users/{id}", delete(admin::admin_delete_user))
        .route("/admin/reports", get(admin::admin_reports))
        .route("/admin/reports/{id}", patch(admin::admin_resolve_report))
        .route("/admin/banned-words", get(admin::list_banned_words).post(admin::add_banned_word))
        .route("/admin/banned-words/{id}", delete(admin::remove_banned_word))
        .route("/admin/banned-usernames", post(admin::add_banned_username))
        .route("/admin/settings", get(admin::get_settings).patch(admin::update_settings))
        .route("/admin/maintenance", post(admin::set_maintenance))
        .route("/admin/audit", get(admin::admin_audit))
        .route("/admin/cleanup", post(admin::admin_cleanup))
        // --- realtime ---
        .route("/realtime", get(crate::ws::ws_handler));

    Router::new()
        .nest("/api", api)
        .layer(axum::middleware::from_fn_with_state(
            state.clone(),
            middleware,
        ))
        .layer(CompressionLayer::new())
        .layer(RequestBodyLimitLayer::new(16 * 1024 * 1024))
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(state)
}

/// Middleware global: hitung metrik, terapkan mode pemeliharaan.
pub async fn middleware(
    axum::extract::State(state): axum::extract::State<AppState>,
    req: axum::extract::Request,
    next: axum::middleware::Next,
) -> axum::response::Response {
    state.metrics.inc(&state.metrics.http_requests);

    let path = req.uri().path().to_string();

    // Mode pemeliharaan: blokir API (kecuali health, config, auth, admin, metrics).
    let exempt = path.starts_with("/api/health")
        || path.starts_with("/api/config")
        || path.starts_with("/api/auth/")
        || path.starts_with("/api/admin/")
        || path.starts_with("/api/metrics");
    if !exempt {
        let maintenance = state.settings.read().await.maintenance_mode;
        if maintenance {
            return crate::error::ApiError::ServiceUnavailable(
                "Aplikasi sedang dalam perawatan. Silakan coba lagi nanti.".into(),
            )
            .into_response();
        }
    }

    next.run(req).await
}
