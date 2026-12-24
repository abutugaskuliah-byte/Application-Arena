//! Query panggilan & peserta.

use crate::models::{CallParticipantRow, CallRow};
use crate::{DbError, DbResult};
use chrono::{DateTime, Utc};
use sqlx::PgPool;
use uuid::Uuid;

const CALL_COLS: &str = "id, conversation_id, started_by, type, status, room, started_at, ended_at";

/// Buat rekaman panggilan (status ringing).
pub async fn create_call(
    pool: &PgPool,
    conversation_id: Uuid,
    started_by: Uuid,
    call_type: &str,
    room: Option<&str>,
) -> DbResult<CallRow> {
    let id = Uuid::new_v4();
    let row = sqlx::query_as::<_, CallRow>(&format!(
        "INSERT INTO calls (id, conversation_id, started_by, type, status, room, started_at)
         VALUES ($1,$2,$3,$4,'ringing',$5, now())
         RETURNING {CALL_COLS}"
    ))
    .bind(id)
    .bind(conversation_id)
    .bind(started_by)
    .bind(call_type)
    .bind(room)
    .fetch_one(pool)
    .await?;
    Ok(row)
}

pub async fn get_call(pool: &PgPool, id: Uuid) -> DbResult<CallRow> {
    sqlx::query_as::<_, CallRow>(&format!("SELECT {CALL_COLS} FROM calls WHERE id = $1"))
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(DbError::NotFound)
}

/// Status panggilan: ringing → active → completed|missed|rejected|failed.
pub async fn set_call_status(
    pool: &PgPool,
    id: Uuid,
    status: &str,
    ended: bool,
) -> DbResult<()> {
    sqlx::query(
        "UPDATE calls SET status = $2, ended_at = CASE WHEN $3 THEN now() ELSE ended_at END
         WHERE id = $1",
    )
    .bind(id)
    .bind(status)
    .bind(ended)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn add_participant(
    pool: &PgPool,
    call_id: Uuid,
    user_id: Uuid,
    joined: bool,
) -> DbResult<()> {
    if joined {
        sqlx::query(
            "INSERT INTO call_participants (call_id, user_id, joined_at)
             VALUES ($1, $2, now())
             ON CONFLICT (call_id, user_id) DO UPDATE SET joined_at = COALESCE(call_participants.joined_at, now()), left_at = NULL",
        )
        .bind(call_id)
        .bind(user_id)
        .execute(pool)
        .await?;
    } else {
        sqlx::query(
            "UPDATE call_participants SET left_at = now()
             WHERE call_id = $1 AND user_id = $2",
        )
        .bind(call_id)
        .bind(user_id)
        .execute(pool)
        .await?;
    }
    Ok(())
}

pub async fn update_participant_flags(
    pool: &PgPool,
    call_id: Uuid,
    user_id: Uuid,
    muted: bool,
    camera_off: bool,
) -> DbResult<()> {
    sqlx::query(
        "INSERT INTO call_participants (call_id, user_id, muted, camera_off)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (call_id, user_id) DO UPDATE
           SET muted = $3, camera_off = $4",
    )
    .bind(call_id)
    .bind(user_id)
    .bind(muted)
    .bind(camera_off)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn list_participants(pool: &PgPool, call_id: Uuid) -> DbResult<Vec<CallParticipantRow>> {
    let rows = sqlx::query_as::<_, CallParticipantRow>(
        "SELECT call_id, user_id, joined_at, left_at, muted, camera_off
         FROM call_participants WHERE call_id = $1",
    )
    .bind(call_id)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

/// Riwayat panggilan user (ikut percakapan yang dia anggota).
pub async fn call_history(
    pool: &PgPool,
    user_id: Uuid,
    conversation_id: Option<Uuid>,
    limit: i64,
) -> DbResult<Vec<CallRow>> {
    let mut sql = format!(
        "SELECT {CALL_COLS} FROM calls c
         WHERE EXISTS (
             SELECT 1 FROM conversation_members m
              WHERE m.conversation_id = c.conversation_id AND m.user_id = $1
         )"
    );
    if conversation_id.is_some() {
        sql.push_str(" AND c.conversation_id = $2");
    }
    sql.push_str(" ORDER BY c.started_at DESC LIMIT ");
    if conversation_id.is_some() {
        sql.push_str("$3");
    } else {
        sql.push_str("$2");
    }

    let rows = if let Some(cid) = conversation_id {
        sqlx::query_as::<_, CallRow>(&sql)
            .bind(user_id)
            .bind(cid)
            .bind(limit)
            .fetch_all(pool)
            .await?
    } else {
        sqlx::query_as::<_, CallRow>(&sql)
            .bind(user_id)
            .bind(limit)
            .fetch_all(pool)
            .await?
    };
    Ok(rows)
}

/// Statistik panggilan hari ini (admin).
pub async fn count_calls_since(pool: &PgPool, since: DateTime<Utc>) -> DbResult<u64> {
    let c: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM calls WHERE started_at >= $1")
            .bind(since)
            .fetch_one(pool)
            .await?;
    Ok(c.max(0) as u64)
}

/// Panggilan aktif (ringing/active) dalam sebuah percakapan.
pub async fn active_in_conversation(
    pool: &PgPool,
    conversation_id: Uuid,
) -> DbResult<Option<CallRow>> {
    let row = sqlx::query_as::<_, CallRow>(&format!(
        "SELECT {CALL_COLS} FROM calls
         WHERE conversation_id = $1 AND status IN ('ringing','active')
         ORDER BY started_at DESC LIMIT 1"
    ))
    .bind(conversation_id)
    .fetch_optional(pool)
    .await?;
    Ok(row)
}

/// Jumlah peserta yang masih tersambung (left_at IS NULL).
pub async fn count_joined(pool: &PgPool, call_id: Uuid) -> DbResult<u64> {
    let n: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM call_participants
         WHERE call_id = $1 AND joined_at IS NOT NULL AND left_at IS NULL",
    )
    .bind(call_id)
    .fetch_one(pool)
    .await?;
    Ok(n.max(0) as u64)
}

/// Peserta aktif panggilan (joined & belum keluar).
pub async fn joined_participants(pool: &PgPool, call_id: Uuid) -> DbResult<Vec<CallParticipantRow>> {
    let rows = list_participants(pool, call_id).await?;
    Ok(rows
        .into_iter()
        .filter(|p| p.joined_at.is_some() && p.left_at.is_none())
        .collect())
}
