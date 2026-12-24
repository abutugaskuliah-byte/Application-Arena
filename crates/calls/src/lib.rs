//! Lapisan panggilan Rimbun:
//! - `livekit` — mint token ruang panggilan (JWT HS256) untuk video grup (SFU).
//! - `ice` — daftar server STUN/TURN dari environment.
//! - `registry` — status panggilan 1-to-1 di memori untuk relay signaling.

pub mod ice;
pub mod livekit;
pub mod registry;

pub use ice::IceConfig;
pub use livekit::{mint_room_token, LiveKitConfig};
pub use registry::{CallInfo, CallRegistry};

use thiserror::Error;

#[derive(Debug, Error)]
pub enum CallError {
    #[error("livekit is not configured (LIVEKIT_URL/API_KEY/SECRET kosong)")]
    NotConfigured,
    #[error("token error: {0}")]
    Token(String),
    #[error("call not found")]
    NotFound,
    #[error("forbidden: {0}")]
    Forbidden(String),
}
