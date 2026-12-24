//! Query laporan pengguna.

use crate::models::ReportRow;
use crate::{DbError, DbResult};
use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

const REPORT_COLS: &str = "id, reporter_id, target_type, target_id, reason, evidence, status, \
     created_at, resolved_by, resolved_at";

pub async fn insert_report(
    pool: &PgPool,
    reporter_id: Uuid,
    target_type: &str,
    target_id: &str,
    reason: &str,
    evidence: Option<Value>,
) -> DbResult<ReportRow> {
    let id = Uuid::new_v4();
    let row = sqlx::query_as::<_, ReportRow>(&format!(
        "INSERT INTO reports (id, reporter_id, target_type, target_id, reason, evidence)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING {REPORT_COLS}"
    ))
    .bind(id)
    .bind(reporter_id)
    .bind(target_type)
    .bind(target_id)
    .bind(reason)
    .bind(evidence)
    .fetch_one(pool)
    .await?;
    Ok(row)
}

pub async fn list_reports(
    pool: &PgPool,
    status: Option<&str>,
    limit: i64,
) -> DbResult<Vec<ReportRow>> {
    let rows = sqlx::query_as::<_, ReportRow>(&format!(
        "SELECT {REPORT_COLS} FROM reports
         WHERE ($1::text IS NULL OR status = $1)
         ORDER BY created_at DESC
         LIMIT $2"
    ))
    .bind(status)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

pub async fn set_report_status(
    pool: &PgPool,
    id: Uuid,
    status: &str,
    resolved_by: Option<Uuid>,
) -> DbResult<ReportRow> {
    let row = sqlx::query_as::<_, ReportRow>(&format!(
        "UPDATE reports SET
            status = $2,
            resolved_by = CASE WHEN $2 IN ('resolved','rejected') THEN $3 ELSE resolved_by END,
            resolved_at = CASE WHEN $2 IN ('resolved','rejected') THEN now() ELSE resolved_at END
         WHERE id = $1
         RETURNING {REPORT_COLS}"
    ))
    .bind(id)
    .bind(status)
    .bind(resolved_by)
    .fetch_optional(pool)
    .await?
    .ok_or(DbError::NotFound)?;
    Ok(row)
}

pub async fn count_open(pool: &PgPool) -> DbResult<u64> {
    let c: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM reports WHERE status = 'open'")
        .fetch_one(pool)
        .await?;
    Ok(c.max(0) as u64)
}

/// Laporan terkait suatu target (mis. pesan yang dilaporkan).
pub async fn count_for_target(pool: &PgPool, target_type: &str, target_id: &str) -> DbResult<u64> {
    let c: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM reports WHERE target_type = $1 AND target_id = $2",
    )
    .bind(target_type)
    .bind(target_id)
    .fetch_one(pool)
    .await?;
    Ok(c.max(0) as u64)
}

/// Cari laporan berdasar ID.
pub async fn find_report(pool: &PgPool, id: Uuid) -> DbResult<ReportRow> {
    sqlx::query_as::<_, ReportRow>(&format!(
        "SELECT {REPORT_COLS} FROM reports WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or(DbError::NotFound)
}

/// Laporan yang dibuat oleh pengguna tertentu.
pub async fn list_reports_by(
    pool: &PgPool,
    reporter_id: Uuid,
    limit: i64,
) -> DbResult<Vec<ReportRow>> {
    let rows = sqlx::query_as::<_, ReportRow>(&format!(
        "SELECT {REPORT_COLS} FROM reports WHERE reporter_id = $1
         ORDER BY created_at DESC LIMIT $2"
    ))
    .bind(reporter_id)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

/// Tandai laporan selesai diproses + catat aksinya.
pub async fn resolve_report(
    pool: &PgPool,
    id: Uuid,
    action: &str,
    resolved_by: Uuid,
) -> DbResult<()> {
    sqlx::query(
        "UPDATE reports SET status = 'resolved', resolved_action = $2,
                resolved_by = $3, resolved_at = now()
         WHERE id = $1",
    )
    .bind(id)
    .bind(action)
    .bind(resolved_by)
    .execute(pool)
    .await?;
    Ok(())
}

/// Filter laporan untuk admin (opsional status).
pub async fn list_reports_filtered(
    pool: &PgPool,
    status: Option<&str>,
    limit: i64,
) -> DbResult<Vec<ReportRow>> {
    list_reports(pool, status, limit).await
}
