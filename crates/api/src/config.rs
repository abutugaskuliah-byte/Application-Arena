//! Konfigurasi dari environment variable — SEMUA secret diisi lewat env,
//! tidak ada yang ditulis di source code (lihat .env.example & README).

use anyhow::{bail, Context, Result};
use rimbun_calls::{IceConfig, LiveKitConfig};
use rimbun_domain::{FirebasePublicConfig, PublicConfig};

#[derive(Clone)]
pub struct Config {
    pub port: u16,
    pub database_url: String,
    pub redis_url: Option<String>,
    pub jwt_secret: String,
    pub app_public_url: String,
    pub api_public_url: String,
    pub auth_dev_mode: bool,
    pub admin_usernames: Vec<String>,

    // Firebase (publik) + project id untuk verifikasi issuer/audience
    pub firebase: FirebasePublicConfig,
    pub firebase_project_id: String,

    // Cloudinary
    pub cloudinary_cloud_name: Option<String>,
    pub cloudinary_api_key: Option<String>,
    pub cloudinary_api_secret: Option<String>,

    // LiveKit
    pub livekit: Option<LiveKitConfig>,

    // TURN/STUN
    pub ice: IceConfig,

    // Penyimpanan privat R2/S3 (tautan unduhan)
    pub s3_endpoint: Option<String>,
    pub s3_access_key: Option<String>,
    pub s3_secret_key: Option<String>,
    pub s3_region: Option<String>,
    pub s3_bucket: Option<String>,

    // FCM (notifikasi) — opsional
    pub fcm_server_key: Option<String>,

    // Web Push (opsional)
    pub vapid_public_key: Option<String>,
    pub vapid_private_key: Option<String>,
    pub vapid_subject: String,
}

fn env(key: &str) -> Option<String> {
    std::env::var(key).ok().filter(|v| !v.trim().is_empty())
}

fn env_required(key: &str) -> Result<String> {
    env(key).with_context(|| format!("environment variable {key} wajib diisi (lihat .env.example)"))
}

impl Config {
    pub fn from_env() -> Result<Self> {
        let port = env("PORT").map(|v| v.parse()).transpose().context("PORT harus angka")?.unwrap_or(8080);

        let database_url = env_required("DATABASE_URL")?;
        let jwt_secret = env_required("JWT_SIGNING_SECRET")?;
        if jwt_secret.len() < 16 {
            bail!("JWT_SIGNING_SECRET minimal 16 karakter");
        }

        let project_id = env_required("FIREBASE_PROJECT_ID")?;
        let firebase = FirebasePublicConfig {
            api_key: env("FIREBASE_API_KEY").unwrap_or_default(),
            auth_domain: env("FIREBASE_AUTH_DOMAIN").unwrap_or_default(),
            project_id: project_id.clone(),
            app_id: env("FIREBASE_APP_ID").unwrap_or_default(),
            messaging_sender_id: env("FIREBASE_SENDER_ID").unwrap_or_default(),
            measurement_id: env("FIREBASE_MEASUREMENT_ID"),
        };

        let auth_dev_mode = matches!(
            env("AUTH_DEV_MODE").as_deref(),
            Some("true") | Some("1") | Some("yes")
        );

        let admin_usernames = env("ADMIN_USERNAMES")
            .map(|v| v.split(',').map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty()).collect())
            .unwrap_or_default();

        Ok(Self {
            port,
            database_url,
            redis_url: env("REDIS_URL"),
            jwt_secret,
            app_public_url: env("APP_PUBLIC_URL").unwrap_or_else(|| "http://localhost:8080".into()),
            api_public_url: env("API_PUBLIC_URL").unwrap_or_else(|| "http://localhost:8080".into()),
            auth_dev_mode,
            admin_usernames,
            firebase_project_id: project_id,
            firebase,
            cloudinary_cloud_name: env("CLOUDINARY_CLOUD_NAME"),
            cloudinary_api_key: env("CLOUDINARY_API_KEY"),
            cloudinary_api_secret: env("CLOUDINARY_API_SECRET"),
            livekit: LiveKitConfig::from_env(env("LIVEKIT_URL"), env("LIVEKIT_API_KEY"), env("LIVEKIT_API_SECRET")),
            ice: IceConfig::from_env(
                env("TURN_URL"),
                env("TURN_USERNAME"),
                env("TURN_CREDENTIAL"),
                env("EXTRA_TURN_URLS"),
                env("STUN_URL"),
            ),
            s3_endpoint: env("S3_ENDPOINT"),
            s3_access_key: env("S3_ACCESS_KEY_ID"),
            s3_secret_key: env("S3_SECRET_ACCESS_KEY"),
            s3_region: env("S3_REGION"),
            s3_bucket: env("S3_BUCKET"),
            fcm_server_key: env("FCM_SERVER_KEY"),
            vapid_public_key: env("VAPID_PUBLIC_KEY"),
            vapid_private_key: env("VAPID_PRIVATE_KEY"),
            vapid_subject: env("VAPID_SUBJECT").unwrap_or_else(|| "mailto:admin@example.com".into()),
        })
    }

    /// Konfigurasi publik untuk front-end (tanpa secret apa pun).
    pub fn public_config(&self, settings: &rimbun_domain::AppSettingsDto) -> PublicConfig {
        PublicConfig {
            app_name: "Rimbun".into(),
            app_version: env!("CARGO_PKG_VERSION").to_string(),
            firebase: self.firebase.clone(),
            auth_dev_mode: self.auth_dev_mode,
            cloudinary_cloud_name: self.cloudinary_cloud_name.clone(),
            livekit_url: self.livekit.as_ref().map(|l| l.url.clone()),
            turn_servers: self.ice.to_dto(),
            vapid_public_key: self.vapid_public_key.clone(),
            push_enabled: self.vapid_public_key.is_some() && self.vapid_private_key.is_some(),
            max_photo_bytes: settings.max_photo_mb * 1024 * 1024,
            max_video_bytes: settings.max_video_mb * 1024 * 1024,
            max_doc_bytes: settings.max_doc_mb * 1024 * 1024,
            max_voice_bytes: settings.max_voice_mb * 1024 * 1024,
            username_change_cooldown_days: 30,
        }
    }
}
