//! Rimbun — domain crate.
//!
//! Crate ini berisi aturan bisnis yang dipakai BERSAMA oleh back-end (Axum)
//! dan front-end (Leptos WASM) supaya validasi username, pesan, grup, dan
//! panggilan selalu konsisten. Crate ini bebas dependensi berat dan bebas
//! akses jaringan/database.

pub mod events;
pub mod limits;
pub mod types;
pub mod username;
pub mod validation;

pub use events::{C2S, S2C};
pub use limits::*;
pub use types::*;
pub use username::{normalize_username, validate_username, UsernameError};
pub use validation::*;
