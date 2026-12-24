//! Lapisan data Rimbun — SQLx runtime queries (aman dari SQL injection,
//! tanpa macro compile-time supaya bisa jalan di CI tanpa DATABASE_URL).

pub mod models;
pub mod pool;
pub mod q_admin;
pub mod q_calls;
pub mod q_contacts;
pub mod q_conv;
pub mod q_msg;
pub mod q_reports;
pub mod q_users;

pub use models::*;
pub use pool::{connect, healthcheck};

use thiserror::Error;

#[derive(Debug, Error)]
pub enum DbError {
    #[error("database error: {0}")]
    Sqlx(#[from] sqlx::Error),
    #[error("not found")]
    NotFound,
    #[error("conflict: {0}")]
    Conflict(String),
    #[error("forbidden: {0}")]
    Forbidden(String),
}

pub type DbResult<T> = Result<T, DbError>;

/// Jalankan semua migrasi (dipanggil sekali saat startup).
pub async fn run_migrations(pool: &sqlx::PgPool) -> Result<(), sqlx::Error> {
    sqlx::migrate!("../../migrations").run(pool).await
}
