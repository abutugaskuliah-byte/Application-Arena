//! Query kontak & blokir.

use crate::models::{ContactRow, UserRow};
use crate::q_users::user_cols;
use crate::DbResult;
use sqlx::PgPool;
use uuid::Uuid;

/// Daftar kontak milik `owner` beserta baris profilnya (2 query, bukan N+1).
pub async fn list_contacts(pool: &PgPool, owner: Uuid) -> DbResult<Vec<(UserRow, ContactRow)>> {
    let contacts = sqlx::query_as::<_, ContactRow>(
        "SELECT owner_id, contact_id, nickname, favorite, state, created_at
         FROM contacts WHERE owner_id = $1
         ORDER BY favorite DESC, created_at ASC",
    )
    .bind(owner)
    .fetch_all(pool)
    .await?;
    if contacts.is_empty() {
        return Ok(vec![]);
    }
    let ids: Vec<Uuid> = contacts.iter().map(|c| c.contact_id).collect();
    let users = sqlx::query_as::<_, UserRow>(&format!(
        "SELECT {} FROM users WHERE id = ANY($1)",
        user_cols()
    ))
    .bind(&ids)
    .fetch_all(pool)
    .await?;
    let mut out = Vec::with_capacity(contacts.len());
    for c in contacts {
        if let Some(u) = users.iter().find(|u| u.id == c.contact_id) {
            out.push((u.clone(), c));
        }
    }
    Ok(out)
}

/// Tambah / perbarui kontak (permintaan pertemanan). `state`: outgoing|accepted.
pub async fn upsert_contact(
    pool: &PgPool,
    owner: Uuid,
    contact: Uuid,
    state: &str,
    nickname: Option<&str>,
) -> DbResult<()> {
    sqlx::query(
        "INSERT INTO contacts (owner_id, contact_id, state, nickname)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (owner_id, contact_id) DO UPDATE
           SET state = CASE WHEN contacts.state = 'accepted' THEN 'accepted' ELSE EXCLUDED.state END,
               nickname = COALESCE(EXCLUDED.nickname, contacts.nickname)",
    )
    .bind(owner)
    .bind(contact)
    .bind(state)
    .bind(nickname)
    .execute(pool)
    .await?;
    Ok(())
}

/// Terima permintaan kontak (dua arah jadi accepted).
pub async fn accept_contact(pool: &PgPool, owner: Uuid, contact: Uuid) -> DbResult<()> {
    let mut tx = pool.begin().await?;
    sqlx::query(
        "UPDATE contacts SET state = 'accepted'
         WHERE owner_id = $1 AND contact_id = $2",
    )
    .bind(owner)
    .bind(contact)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO contacts (owner_id, contact_id, state)
         VALUES ($1, $2, 'accepted')
         ON CONFLICT (owner_id, contact_id) DO UPDATE SET state = 'accepted'",
    )
    .bind(contact)
    .bind(owner)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

/// Tandai favorit / tidak.
pub async fn set_favorite(pool: &PgPool, owner: Uuid, contact: Uuid, fav: bool) -> DbResult<()> {
    sqlx::query("UPDATE contacts SET favorite = $3 WHERE owner_id = $1 AND contact_id = $2")
        .bind(owner)
        .bind(contact)
        .bind(fav)
        .execute(pool)
        .await?;
    Ok(())
}

/// Hapus kontak.
pub async fn remove_contact(pool: &PgPool, owner: Uuid, contact: Uuid) -> DbResult<()> {
    sqlx::query("DELETE FROM contacts WHERE owner_id = $1 AND contact_id = $2")
        .bind(owner)
        .bind(contact)
        .execute(pool)
        .await?;
    Ok(())
}

/// Apakah salah satu arah memblokir yang lain?
pub async fn is_blocked_either(pool: &PgPool, a: Uuid, b: Uuid) -> DbResult<bool> {
    let blocked: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM blocks
             WHERE (blocker_id = $1 AND blocked_id = $2)
                OR (blocker_id = $2 AND blocked_id = $1)
         )",
    )
    .bind(a)
    .bind(b)
    .fetch_one(pool)
    .await?;
    Ok(blocked)
}

pub async fn add_block(pool: &PgPool, blocker: Uuid, blocked: Uuid) -> DbResult<()> {
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)
         ON CONFLICT DO NOTHING",
    )
    .bind(blocker)
    .bind(blocked)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn remove_block(pool: &PgPool, blocker: Uuid, blocked: Uuid) -> DbResult<()> {
    sqlx::query("DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2")
        .bind(blocker)
        .bind(blocked)
        .execute(pool)
        .await?;
    Ok(())
}

/// Daftar pengguna yang saya blokir.
pub async fn list_blocks(pool: &PgPool, blocker: Uuid) -> DbResult<Vec<UserRow>> {
    let rows = sqlx::query_as::<_, UserRow>(&format!(
        "SELECT {cols} FROM users u
         JOIN blocks b ON b.blocked_id = u.id
         WHERE b.blocker_id = $1
         ORDER BY b.created_at DESC",
        cols = user_cols()
    ))
    .bind(blocker)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

/// Apakah `owner` menyimpan `contact` sebagai kontak diterima?
pub async fn are_contacts(pool: &PgPool, owner: Uuid, contact: Uuid) -> DbResult<bool> {
    let ok: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM contacts
             WHERE owner_id = $1 AND contact_id = $2 AND state = 'accepted'
         )",
    )
    .bind(owner)
    .bind(contact)
    .fetch_one(pool)
    .await?;
    Ok(ok)
}
