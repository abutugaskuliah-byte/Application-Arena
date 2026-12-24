//! Binary Rimbun API — bootstrap Axum, migrasi DB, task latar belakang.

use rimbun_api::routes;
use rimbun_api::state::{refresh_settings, AppState};
use std::sync::atomic::AtomicU64;
use std::time::Duration;

/// Muat `.env` manual (tanpa dependensi tambahan).
/// Variabel yang SUDAH ada di environment tidak ditimpa.
fn load_dotenv() {
    let Ok(content) = std::fs::read_to_string(".env") else {
        return;
    };
    for line in content.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim();
        let value = value
            .trim()
            .trim_matches('"')
            .trim_matches('\'');
        if key.is_empty() || std::env::var(key).is_ok() {
            continue;
        }
        // Jangan menimpa environment yang sudah diset host (mis. Docker/K8s).
        std::env::set_var(key, value);
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    load_dotenv();

    // Logging: format ringkas, tanpa membocorkan header/token.
    tracing_subscriber::fmt()
        .with_env_filter(
            std::env::var("RUST_LOG")
                .unwrap_or_else(|_| "info,rimbun_api=debug,rimbun_db=info".into()),
        )
        .with_target(false)
        .init();

    let config = rimbun_api::config::Config::from_env()?;
    tracing::info!(
        "Rimbun API v{} — port {}, dev_auth={}",
        env!("CARGO_PKG_VERSION"),
        config.port,
        config.auth_dev_mode
    );

    // Koneksi database + migrasi.
    let pool = rimbun_db::connect(&config.database_url).await?;
    rimbun_db::run_migrations(&pool).await?;
    tracing::info!("migrasi database selesai");

    let state = AppState {
        db: pool.clone(),
        hub: rimbun_realtime::Hub::new(),
        calls: rimbun_calls::CallRegistry::new(),
        limiter: std::sync::Arc::new(rimbun_api::ratelimit::RateLimiter::default()),
        http: reqwest::Client::new(),
        settings: std::sync::Arc::new(tokio::sync::RwLock::new(
            rimbun_domain::AppSettingsDto::default(),
        )),
        metrics: std::sync::Arc::new(rimbun_api::state::Metrics {
            http_requests: AtomicU64::new(0),
            messages_sent: AtomicU64::new(0),
            ws_connections: AtomicU64::new(0),
            calls_started: AtomicU64::new(0),
            auth_attempts: AtomicU64::new(0),
        }),
        jwks: std::sync::Arc::new(tokio::sync::RwLock::new(
            rimbun_api::state::firebase_jwks::JwksCache::default(),
        )),
        config: config.clone(),
    };

    refresh_settings(&state).await?;
    rimbun_api::notify::validate_vapid(&state);

    // Task latar: refresh pengaturan berkala (mode perawatan / banned words).
    {
        let st = state.clone();
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(Duration::from_secs(60));
            loop {
                tick.tick().await;
                if let Err(e) = refresh_settings(&st).await {
                    tracing::warn!("refresh settings: {e:?}");
                }
            }
        });
    }

    // Task latar: panggilan berdering terlalu lama → missed.
    {
        let st = state.clone();
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(Duration::from_secs(5));
            loop {
                tick.tick().await;
                routes::calls::expire_ringing(&st).await;
            }
        });
    }

    // Task latar: bersihkan rate-limiter yang kedaluwarsa.
    {
        let st = state.clone();
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(Duration::from_secs(120));
            loop {
                tick.tick().await;
                st.limiter.cleanup();
            }
        });
    }

    let app = routes::router(state.clone());
    let addr = format!("0.0.0.0:{}", state.config.port);
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    tracing::info!("API mendengarkan di {addr}");

    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<std::net::SocketAddr>(),
    )
    .with_graceful_shutdown(async {
        let _ = tokio::signal::ctrl_c().await;
        tracing::info!("shutdown diminta — menghentikan API");
    })
    .await?;

    Ok(())
}
