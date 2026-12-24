//! Koneksi & health-check pool PostgreSQL.

use sqlx::postgres::PgPoolOptions;
use std::time::Duration;

/// Buat pool koneksi. `DATABASE_URL` wajib terisi (lihat .env.example).
pub async fn connect(database_url: &str) -> Result<sqlx::PgPool, sqlx::Error> {
    PgPoolOptions::new()
        .max_connections(20)
        .min_connections(2)
        .acquire_timeout(Duration::from_secs(10))
        .idle_timeout(Duration::from_secs(600))
        .max_lifetime(Duration::from_secs(1800))
        .after_connect(|conn, _meta| {
            Box::pin(async move {
                // Larang statement yang tidak terencana berlebihan; search_path default.
                sqlx::query("SET statement_timeout = '15s'")
                    .execute(conn)
                    .await?;
                Ok(())
            })
        })
        .connect(database_url)
        .await
}

/// Health check sederhana untuk /api/health.
pub async fn healthcheck(pool: &sqlx::PgPool) -> bool {
    sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(pool)
        .await
        .is_ok()
}
