//! Query percakapan & keanggotaan.

use crate::models::{ConversationRow, LastMessageInfo, MemberRow};
use crate::{DbError, DbResult};
use chrono::{DateTime, Utc};
use sqlx::PgPool;
use uuid::Uuid;

const CONV_COLS: &str = "id, type, title, avatar_url, description, parent_id, created_by, \
     settings_json, announcements_only, last_message_at, created_at";

const MEMBER_COLS: &str = "conversation_id, user_id, role, joined_at, muted_until, pinned, \
     archived, last_read_seq, last_read_at";

pub fn conv_cols() -> &'static str {
    CONV_COLS
}
pub fn member_cols() -> &'static str {
    MEMBER_COLS
}

/// Semua percakapan milik user, diurutkan: pinned dulu, lalu last_message_at.
pub async fn list_user_conversations(
    pool: &PgPool,
    user_id: Uuid,
) -> DbResult<Vec<(ConversationRow, MemberRow)>> {
    let members = sqlx::query_as::<_, MemberRow>(&format!(
        "SELECT {MEMBER_COLS} FROM conversation_members m
         JOIN conversations c ON c.id = m.conversation_id
         WHERE m.user_id = $1
         ORDER BY m.pinned DESC, COALESCE(c.last_message_at, c.created_at) DESC"
    ))
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    if members.is_empty() {
        return Ok(vec![]);
    }
    let ids: Vec<Uuid> = members.iter().map(|m| m.conversation_id).collect();
    let convs = sqlx::query_as::<_, ConversationRow>(&format!(
        "SELECT {CONV_COLS} FROM conversations WHERE id = ANY($1)"
    ))
    .bind(&ids)
    .fetch_all(pool)
    .await?;
    let mut out = Vec::with_capacity(members.len());
    for m in members {
        if let Some(c) = convs.iter().find(|c| c.id == m.conversation_id) {
            out.push((c.clone(), m));
        }
    }
    Ok(out)
}

pub async fn get_conversation(pool: &PgPool, id: Uuid) -> DbResult<ConversationRow> {
    sqlx::query_as::<_, ConversationRow>(&format!("SELECT {CONV_COLS} FROM conversations WHERE id = $1"))
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(DbError::NotFound)
}

pub async fn get_member(
    pool: &PgPool,
    conversation_id: Uuid,
    user_id: Uuid,
) -> DbResult<Option<MemberRow>> {
    Ok(sqlx::query_as::<_, MemberRow>(&format!(
        "SELECT {MEMBER_COLS} FROM conversation_members
         WHERE conversation_id = $1 AND user_id = $2"
    ))
    .bind(conversation_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?)
}

/// Anggota + profil, diurutkan peran lalu nama.
pub async fn list_members(
    pool: &PgPool,
    conversation_id: Uuid,
) -> DbResult<Vec<(crate::models::UserRow, MemberRow)>> {
    let members = sqlx::query_as::<_, MemberRow>(&format!(
        "SELECT {MEMBER_COLS} FROM conversation_members
         WHERE conversation_id = $1
         ORDER BY (role <> 'owner')::int DESC, (role <> 'admin')::int DESC, joined_at"
    ))
    .bind(conversation_id)
    .fetch_all(pool)
    .await?;
    if members.is_empty() {
        return Ok(vec![]);
    }
    let ids: Vec<Uuid> = members.iter().map(|m| m.user_id).collect();
    let users = sqlx::query_as::<_, crate::models::UserRow>(&format!(
        "SELECT {} FROM users WHERE id = ANY($1)",
        crate::q_users::user_cols()
    ))
    .bind(&ids)
    .fetch_all(pool)
    .await?;
    let mut out = Vec::with_capacity(members.len());
    for m in members {
        if let Some(u) = users.iter().find(|u| u.id == m.user_id) {
            out.push((u.clone(), m));
        }
    }
    Ok(out)
}

/// Cari chat pribadi dua orang (sekali arah saja cukup — kedua anggota selalu terdaftar).
pub async fn find_private(pool: &PgPool, a: Uuid, b: Uuid) -> DbResult<Option<ConversationRow>> {
    Ok(sqlx::query_as::<_, ConversationRow>(&format!(
        "SELECT {CONV_COLS} FROM conversations c
         WHERE c.type = 'private'
           AND EXISTS (SELECT 1 FROM conversation_members m
                        WHERE m.conversation_id = c.id AND m.user_id = $1)
           AND EXISTS (SELECT 1 FROM conversation_members m
                        WHERE m.conversation_id = c.id AND m.user_id = $2)
         LIMIT 1"
    ))
    .bind(a)
    .bind(b)
    .fetch_optional(pool)
    .await?)
}

pub struct NewConversation<'a> {
    pub conv_type: &'a str,
    pub title: Option<&'a str>,
    pub avatar_url: Option<&'a str>,
    pub description: Option<&'a str>,
    pub parent_id: Option<Uuid>,
    pub created_by: Uuid,
    pub announcements_only: bool,
    /// (user_id, role)
    pub members: Vec<(Uuid, &'a str)>,
}

/// Buat percakapan + semua anggota dalam SATU transaksi.
pub async fn insert_conversation(
    pool: &PgPool,
    n: NewConversation<'_>,
) -> DbResult<ConversationRow> {
    let mut tx = pool.begin().await?;
    let id = Uuid::new_v4();

    let conv = sqlx::query_as::<_, ConversationRow>(&format!(
        "INSERT INTO conversations
           (id, type, title, avatar_url, description, parent_id, created_by,
            announcements_only, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now())
         RETURNING {CONV_COLS}"
    ))
    .bind(id)
    .bind(n.conv_type)
    .bind(n.title)
    .bind(n.avatar_url)
    .bind(n.description)
    .bind(n.parent_id)
    .bind(n.created_by)
    .bind(n.announcements_only)
    .fetch_one(&mut *tx)
    .await?;

    for (uid, role) in &n.members {
        sqlx::query(
            "INSERT INTO conversation_members (conversation_id, user_id, role)
             VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        )
        .bind(id)
        .bind(uid)
        .bind(role)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(conv)
}

/// Tambah anggota (dalam transaksi bila banyak).
pub async fn add_members(
    pool: &PgPool,
    conversation_id: Uuid,
    members: &[(Uuid, &str)],
) -> DbResult<()> {
    let mut tx = pool.begin().await?;
    for (uid, role) in members {
        sqlx::query(
            "INSERT INTO conversation_members (conversation_id, user_id, role)
             VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        )
        .bind(conversation_id)
        .bind(uid)
        .bind(role)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

pub async fn remove_member(
    pool: &PgPool,
    conversation_id: Uuid,
    user_id: Uuid,
) -> DbResult<()> {
    sqlx::query(
        "DELETE FROM conversation_members WHERE conversation_id = $1 AND user_id = $2",
    )
    .bind(conversation_id)
    .bind(user_id)
    .execute(pool)
    .await?;
    Ok(())
}

/// Ubah peran anggota.
pub async fn set_member_role(
    pool: &PgPool,
    conversation_id: Uuid,
    user_id: Uuid,
    role: &str,
) -> DbResult<()> {
    sqlx::query(
        "UPDATE conversation_members SET role = $3
         WHERE conversation_id = $1 AND user_id = $2",
    )
    .bind(conversation_id)
    .bind(user_id)
    .bind(role)
    .execute(pool)
    .await?;
    Ok(())
}

/// Setelan per-anggota: mute, pin, archive.
pub async fn update_member_flags(
    pool: &PgPool,
    conversation_id: Uuid,
    user_id: Uuid,
    pinned: Option<bool>,
    archived: Option<bool>,
    muted_until: Option<Option<DateTime<Utc>>>,
) -> DbResult<()> {
    sqlx::query(
        "UPDATE conversation_members SET
            pinned    = COALESCE($3, pinned),
            archived  = COALESCE($4, archived),
            muted_until = CASE WHEN $5 THEN $6 ELSE muted_until END
         WHERE conversation_id = $1 AND user_id = $2",
    )
    .bind(conversation_id)
    .bind(user_id)
    .bind(pinned)
    .bind(archived)
    .bind(muted_until.is_some())
    .bind(muted_until.flatten())
    .execute(pool)
    .await?;
    Ok(())
}

/// Perbarui last_read_seq anggota (batch — dipanggil saat read receipt masuk).
pub async fn set_last_read(
    pool: &PgPool,
    conversation_id: Uuid,
    user_id: Uuid,
    up_to_seq: i64,
) -> DbResult<()> {
    sqlx::query(
        "UPDATE conversation_members SET
            last_read_seq = GREATEST(last_read_seq, $3),
            last_read_at  = now()
         WHERE conversation_id = $1 AND user_id = $2",
    )
    .bind(conversation_id)
    .bind(user_id)
    .bind(up_to_seq)
    .execute(pool)
    .await?;
    Ok(())
}

/// Perbarui waktu pesan terakhir (urutan daftar chat).
pub async fn touch_last_message(
    pool: &PgPool,
    conversation_id: Uuid,
    at: DateTime<Utc>,
) -> DbResult<()> {
    sqlx::query("UPDATE conversations SET last_message_at = $2 WHERE id = $1")
        .bind(conversation_id)
        .bind(at)
        .execute(pool)
        .await?;
    Ok(())
}

/// Perbarui judul/foto/deskripsi grup.
pub async fn update_conversation_meta(
    pool: &PgPool,
    id: Uuid,
    title: Option<&str>,
    avatar_url: Option<&str>,
    description: Option<&str>,
) -> DbResult<()> {
    sqlx::query(
        "UPDATE conversations SET
            title = COALESCE($2, title),
            avatar_url = COALESCE($3, avatar_url),
            description = COALESCE($4, description)
         WHERE id = $1",
    )
    .bind(id)
    .bind(title)
    .bind(avatar_url)
    .bind(description)
    .execute(pool)
    .await?;
    Ok(())
}

/// Pesan terakhir tiap percakapan (untuk daftar chat).
pub async fn last_messages(
    pool: &PgPool,
    conversation_ids: &[Uuid],
) -> DbResult<std::collections::HashMap<Uuid, LastMessageInfo>> {
    if conversation_ids.is_empty() {
        return Ok(Default::default());
    }
    let rows: Vec<(Uuid, Uuid, String, Option<String>, Option<Uuid>, DateTime<Utc>, bool)> =
        sqlx::query_as(
            "SELECT DISTINCT ON (conversation_id)
                    id, conversation_id, kind, body, sender_id, created_at, deleted_for_all
             FROM messages
             WHERE conversation_id = ANY($1)
             ORDER BY conversation_id, seq DESC",
        )
        .bind(conversation_ids)
        .fetch_all(pool)
        .await?;
    Ok(rows
        .into_iter()
        .map(|(id, conv, kind, body, sender, at, del)| {
            (
                conv,
                LastMessageInfo {
                    id,
                    kind,
                    body,
                    sender_id: sender,
                    created_at: at,
                    deleted_for_all: del,
                },
            )
        })
        .collect())
}

/// Jumlah anggota belum membaca pesan dengan seq > tertentu (untuk badge grup).
pub async fn unread_count_for(
    pool: &PgPool,
    conversation_id: Uuid,
    user_id: Uuid,
) -> DbResult<u64> {
    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM messages m
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
         WHERE m.conversation_id = $1
           AND cm.user_id = $2
           AND m.seq > cm.last_read_seq
           AND m.sender_id IS DISTINCT FROM $2
           AND m.deleted_at IS NULL",
    )
    .bind(conversation_id)
    .bind(user_id)
    .fetch_one(pool)
    .await?;
    Ok(count.max(0) as u64)
}

/// Anggota banyak percakapan sekaligus (batch untuk daftar chat).
pub async fn members_for_convs(
    pool: &PgPool,
    conv_ids: &[Uuid],
) -> DbResult<Vec<(MemberRow, crate::models::UserRow)>> {
    if conv_ids.is_empty() {
        return Ok(vec![]);
    }
    let members = sqlx::query_as::<_, MemberRow>(&format!(
        "SELECT {MEMBER_COLS} FROM conversation_members WHERE conversation_id = ANY($1)"
    ))
    .bind(conv_ids)
    .fetch_all(pool)
    .await?;
    if members.is_empty() {
        return Ok(vec![]);
    }
    let user_ids: Vec<Uuid> = members.iter().map(|m| m.user_id).collect();
    let users = sqlx::query_as::<_, crate::models::UserRow>(&format!(
        "SELECT {} FROM users WHERE id = ANY($1)",
        crate::q_users::user_cols()
    ))
    .bind(&user_ids)
    .fetch_all(pool)
    .await?;
    Ok(members
        .into_iter()
        .filter_map(|m| {
            users
                .iter()
                .find(|u| u.id == m.user_id)
                .map(|u| (m.clone(), u.clone()))
        })
        .collect())
}

/// Jumlah belum dibaca banyak percakapan sekaligus.
pub async fn unread_counts(
    pool: &PgPool,
    user_id: Uuid,
    conv_ids: &[Uuid],
) -> DbResult<std::collections::HashMap<Uuid, u64>> {
    if conv_ids.is_empty() {
        return Ok(Default::default());
    }
    let rows: Vec<(Uuid, i64)> = sqlx::query_as(
        "SELECT m.conversation_id, COUNT(*)::bigint FROM messages m
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
         WHERE cm.user_id = $1
           AND m.conversation_id = ANY($2)
           AND m.seq > cm.last_read_seq
           AND m.sender_id IS DISTINCT FROM $1
           AND m.deleted_at IS NULL
         GROUP BY m.conversation_id",
    )
    .bind(user_id)
    .bind(conv_ids)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(|(c, n)| (c, n.max(0) as u64)).collect())
}

/// Cari komunitas publik.
pub async fn search_communities(
    pool: &PgPool,
    q: &str,
    limit: i64,
) -> DbResult<Vec<ConversationRow>> {
    let like = format!("%{}%", q.trim().replace('%', "").replace('_', " "));
    let rows = sqlx::query_as::<_, ConversationRow>(&format!(
        "SELECT {CONV_COLS} FROM conversations
         WHERE type IN ('community', 'group')
           AND parent_id IS NULL
           AND (title IS NOT NULL AND lower(title) LIKE lower($1))
         ORDER BY last_message_at DESC NULLS LAST
         LIMIT $2"
    ))
    .bind(&like)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}
