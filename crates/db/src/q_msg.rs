//! Query pesan: pengiriman idempoten, urutan seq per server, reaksi, receipt.

use crate::models::{MessageRow, UserRow};
use crate::q_users::user_cols;
use crate::{DbError, DbResult};
use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

const MSG_COLS: &str = "id, conversation_id, sender_id, seq, client_message_id, kind, body, \
     media_json, reply_to_id, edited_at, deleted_at, deleted_for_all, pinned_at, created_at";

/// Nomor urut berikutnya untuk sebuah percakapan (dipanggil DALAM transaksi
/// bersama INSERT pesan agar tidak ada gap/dobel).
pub async fn next_seq(tx: &mut sqlx::Transaction<'_, sqlx::Postgres>, conv: Uuid) -> DbResult<i64> {
    let seq: i64 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(seq), 0) + 1 FROM messages WHERE conversation_id = $1",
    )
    .bind(conv)
    .fetch_one(&mut **tx)
    .await?;
    Ok(seq)
}

pub struct InsertMessage<'a> {
    pub conversation_id: Uuid,
    pub sender_id: Uuid,
    pub client_message_id: &'a str,
    pub kind: &'a str,
    pub body: Option<&'a str>,
    pub media: Option<Value>,
    pub reply_to_id: Option<Uuid>,
}

/// Kirim pesan. Idempoten: bila (conversation, sender, client_message_id)
/// sudah ada, pesan lama dikembalikan — kirim ulang saat reconnect tidak dobel.
pub async fn insert_message(
    pool: &PgPool,
    m: InsertMessage<'_>,
) -> DbResult<(MessageRow, bool)> {
    let mut tx = pool.begin().await?;

    // Cek idempotensi dulu.
    if let Some(existing) = sqlx::query_as::<_, MessageRow>(&format!(
        "SELECT {MSG_COLS} FROM messages
         WHERE conversation_id = $1 AND sender_id = $2 AND client_message_id = $3"
    ))
    .bind(m.conversation_id)
    .bind(m.sender_id)
    .bind(m.client_message_id)
    .fetch_optional(&mut *tx)
    .await?
    {
        tx.rollback().await?;
        return Ok((existing, false));
    }

    let seq = next_seq(&mut tx, m.conversation_id).await?;
    let id = Uuid::new_v4();

    let row = sqlx::query_as::<_, MessageRow>(&format!(
        "INSERT INTO messages
           (id, conversation_id, sender_id, seq, client_message_id, kind, body,
            media_json, reply_to_id, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())
         ON CONFLICT (conversation_id, sender_id, client_message_id) DO NOTHING
         RETURNING {MSG_COLS}"
    ))
    .bind(id)
    .bind(m.conversation_id)
    .bind(m.sender_id)
    .bind(seq)
    .bind(m.client_message_id)
    .bind(m.kind)
    .bind(m.body)
    .bind(m.media)
    .bind(m.reply_to_id)
    .fetch_optional(&mut *tx)
    .await?;

    let row = match row {
        Some(r) => r,
        None => {
            // Balapan dengan kirim ulang paralel — ambil yang sudah ada.
            sqlx::query_as::<_, MessageRow>(&format!(
                "SELECT {MSG_COLS} FROM messages
                 WHERE conversation_id = $1 AND sender_id = $2 AND client_message_id = $3"
            ))
            .bind(m.conversation_id)
            .bind(m.sender_id)
            .bind(m.client_message_id)
            .fetch_one(&mut *tx)
            .await?
        }
    };

    sqlx::query("UPDATE conversations SET last_message_at = now() WHERE id = $1")
        .bind(m.conversation_id)
        .execute(&mut *tx)
        .await?;

    // Pengirim otomatis "sudah membaca" pesannya sendiri.
    sqlx::query(
        "INSERT INTO message_receipts (message_id, user_id, delivered_at, read_at)
         VALUES ($1, $2, now(), now())
         ON CONFLICT DO NOTHING",
    )
    .bind(row.id)
    .bind(m.sender_id)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok((row, true))
}

/// Ambil satu pesan.
pub async fn get_message(pool: &PgPool, id: Uuid) -> DbResult<MessageRow> {
    sqlx::query_as::<_, MessageRow>(&format!("SELECT {MSG_COLS} FROM messages WHERE id = $1"))
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(DbError::NotFound)
}

/// Halaman pesan ke belakang (cursor = seq). Hasil diurutkan menaik.
pub async fn list_messages_before(
    pool: &PgPool,
    conversation_id: Uuid,
    before_seq: Option<i64>,
    limit: i64,
) -> DbResult<Vec<MessageRow>> {
    let before = before_seq.unwrap_or(i64::MAX);
    let rows = sqlx::query_as::<_, MessageRow>(&format!(
        "SELECT {MSG_COLS} FROM messages
         WHERE conversation_id = $1 AND seq < $2
         ORDER BY seq DESC
         LIMIT $3"
    ))
    .bind(conversation_id)
    .bind(before)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    // Balik jadi menaik (lama → baru).
    let mut rows = rows;
    rows.reverse();
    Ok(rows)
}

/// Pesan dengan seq >= since (sinkronisasi setelah reconnect).
pub async fn list_messages_after(
    pool: &PgPool,
    conversation_id: Uuid,
    since_seq: i64,
    limit: i64,
) -> DbResult<Vec<MessageRow>> {
    sqlx::query_as::<_, MessageRow>(&format!(
        "SELECT {MSG_COLS} FROM messages
         WHERE conversation_id = $1 AND seq > $2
         ORDER BY seq ASC
         LIMIT $3"
    ))
    .bind(conversation_id)
    .bind(since_seq)
    .bind(limit)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|mut m| {
        // Bila dihapus untuk semua, sembunyikan isi.
        if m.deleted_for_all {
            m.body = None;
            m.media_json = None;
        }
        Ok(m)
    })
    .collect()
}

/// Edit isi pesan (hanya milik pengirim).
pub async fn update_message_body(
    pool: &PgPool,
    id: Uuid,
    sender_id: Uuid,
    body: &str,
) -> DbResult<MessageRow> {
    let row = sqlx::query_as::<_, MessageRow>(&format!(
        "UPDATE messages SET body = $3, edited_at = now()
         WHERE id = $1 AND sender_id = $2 AND deleted_at IS NULL AND kind = 'text'
         RETURNING {MSG_COLS}"
    ))
    .bind(id)
    .bind(sender_id)
    .bind(body)
    .fetch_optional(pool)
    .await?
    .ok_or(DbError::Forbidden("not_editable".into()))?;
    Ok(row)
}

/// Hapus pesan: soft-delete. `for_all` membutuhkan batas waktu dari sisi
/// aplikasi (dihitung pemanggil) dan hanya pesan milik sendiri.
pub async fn soft_delete_message(
    pool: &PgPool,
    id: Uuid,
    sender_id: Uuid,
    for_all: bool,
) -> DbResult<MessageRow> {
    let row = sqlx::query_as::<_, MessageRow>(&format!(
        "UPDATE messages SET
            deleted_at = now(),
            deleted_for_all = $3,
            body = CASE WHEN $3 THEN NULL ELSE body END,
            media_json = CASE WHEN $3 THEN NULL ELSE media_json END
         WHERE id = $1 AND sender_id = $2 AND deleted_at IS NULL
         RETURNING {MSG_COLS}"
    ))
    .bind(id)
    .bind(sender_id)
    .bind(for_all)
    .fetch_optional(pool)
    .await?
    .ok_or(DbError::Forbidden("not_deletable".into()))?;
    Ok(row)
}

/// Sematkan / lepas sematan pesan.
pub async fn set_pinned(pool: &PgPool, id: Uuid, pinned: bool) -> DbResult<()> {
    sqlx::query("UPDATE messages SET pinned_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE id = $1")
        .bind(id)
        .bind(pinned)
        .execute(pool)
        .await?;
    Ok(())
}

/// Tandai bintang untuk saya.
pub async fn set_starred(pool: &PgPool, id: Uuid, user_id: Uuid, starred: bool) -> DbResult<()> {
    if starred {
        sqlx::query(
            "INSERT INTO message_stars (message_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        )
        .bind(id)
        .bind(user_id)
        .execute(pool)
        .await?;
    } else {
        sqlx::query("DELETE FROM message_stars WHERE message_id = $1 AND user_id = $2")
            .bind(id)
            .bind(user_id)
            .execute(pool)
            .await?;
    }
    Ok(())
}

/// Ganti reaksi saya (tambah bila belum, hapus bila sudah).
pub async fn toggle_reaction(
    pool: &PgPool,
    message_id: Uuid,
    user_id: Uuid,
    emoji: &str,
    add: bool,
) -> DbResult<()> {
    if add {
        sqlx::query(
            "INSERT INTO reactions (message_id, user_id, emoji) VALUES ($1,$2,$3)
             ON CONFLICT DO NOTHING",
        )
        .bind(message_id)
        .bind(user_id)
        .bind(emoji)
        .execute(pool)
        .await?;
    } else {
        sqlx::query(
            "DELETE FROM reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3",
        )
        .bind(message_id)
        .bind(user_id)
        .bind(emoji)
        .execute(pool)
        .await?;
    }
    Ok(())
}

/// Ringkasan reaksi sebuah pesan: [(emoji, count)].
pub async fn reaction_summaries(
    pool: &PgPool,
    message_id: Uuid,
    user_id: Uuid,
) -> DbResult<Vec<(String, u64, bool)>> {
    let rows: Vec<(String, i64, bool)> = sqlx::query_as(
        "SELECT emoji, COUNT(*)::bigint,
                BOOL_OR(user_id = $2) AS mine
         FROM reactions WHERE message_id = $1
         GROUP BY emoji ORDER BY COUNT(*) DESC, emoji",
    )
    .bind(message_id)
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(e, c, mine)| (e, c.max(0) as u64, mine))
        .collect())
}

/// Receipt terkirim (batch) — tandai semua pesan seq <= up_to milik user ini.
pub async fn mark_delivered(
    pool: &PgPool,
    conversation_id: Uuid,
    user_id: Uuid,
    up_to_seq: i64,
) -> DbResult<u64> {
    let res = sqlx::query(
        "INSERT INTO message_receipts (message_id, user_id, delivered_at)
         SELECT m.id, $2, now() FROM messages m
         WHERE m.conversation_id = $1
           AND m.seq <= $3
           AND m.sender_id IS DISTINCT FROM $2
         ON CONFLICT (message_id, user_id) DO UPDATE
           SET delivered_at = COALESCE(message_receipts.delivered_at, now())",
    )
    .bind(conversation_id)
    .bind(user_id)
    .bind(up_to_seq)
    .execute(pool)
    .await?;
    Ok(res.rows_affected())
}

/// Receipt dibaca (batch) — sekaligus perbarui last_read_seq anggota.
pub async fn mark_read(
    pool: &PgPool,
    conversation_id: Uuid,
    user_id: Uuid,
    up_to_seq: i64,
) -> DbResult<u64> {
    let mut tx = pool.begin().await?;
    let res = sqlx::query(
        "INSERT INTO message_receipts (message_id, user_id, delivered_at, read_at)
         SELECT m.id, $2, COALESCE(now(), now()), now() FROM messages m
         WHERE m.conversation_id = $1
           AND m.seq <= $3
           AND m.sender_id IS DISTINCT FROM $2
         ON CONFLICT (message_id, user_id) DO UPDATE
           SET read_at = COALESCE(message_receipts.read_at, now()),
               delivered_at = COALESCE(message_receipts.delivered_at, now())",
    )
    .bind(conversation_id)
    .bind(user_id)
    .bind(up_to_seq)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "UPDATE conversation_members SET
            last_read_seq = GREATEST(last_read_seq, $3),
            last_read_at = now()
         WHERE conversation_id = $1 AND user_id = $2",
    )
    .bind(conversation_id)
    .bind(user_id)
    .bind(up_to_seq)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(res.rows_affected())
}

/// Jumlah pesan sudah dibaca lawan dalam chat pribadi (untuk centang).
pub async fn read_count(pool: &PgPool, conversation_id: Uuid) -> DbResult<u64> {
    let c: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM message_receipts r
         JOIN messages m ON m.id = r.message_id
         WHERE m.conversation_id = $1 AND r.read_at IS NOT NULL",
    )
    .bind(conversation_id)
    .fetch_one(pool)
    .await?;
    Ok(c.max(0) as u64)
}

/// Apakah lawan sudah membaca pesan terakhir chat ini?
pub async fn peer_has_read_latest(
    pool: &PgPool,
    conversation_id: Uuid,
    viewer: Uuid,
) -> DbResult<bool> {
    let ok: Option<bool> = sqlx::query_scalar(
        "SELECT BOOL_AND(r.read_at IS NOT NULL) FROM messages m
         LEFT JOIN message_receipts r ON r.message_id = m.id AND r.user_id <> $3
         WHERE m.conversation_id = $1 AND m.sender_id = $2
           AND m.seq = (SELECT MAX(seq) FROM messages WHERE conversation_id = $1 AND sender_id = $2)",
    )
    .bind(conversation_id)
    .bind(viewer)
    .fetch_optional(pool)
    .await?;
    Ok(ok.unwrap_or(true))
}

// ---- Jajak pendapat ----

pub async fn vote_poll(
    pool: &PgPool,
    message_id: Uuid,
    user_id: Uuid,
    option: u32,
) -> DbResult<()> {
    sqlx::query(
        "INSERT INTO poll_votes (message_id, user_id, option_idx) VALUES ($1,$2,$3)
         ON CONFLICT (message_id, user_id) DO UPDATE SET option_idx = $3",
    )
    .bind(message_id)
    .bind(user_id)
    .bind(option as i32)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn poll_counts(pool: &PgPool, message_id: Uuid) -> DbResult<Vec<u64>> {
    let rows: Vec<(i32, i64)> =
        sqlx::query_as("SELECT option_idx, COUNT(*)::bigint FROM poll_votes WHERE message_id = $1 GROUP BY option_idx")
            .bind(message_id)
            .fetch_all(pool)
            .await?;
    let max = rows.iter().map(|(i, _)| *i).max().unwrap_or(-1);
    let mut counts = vec![0u64; (max + 1).max(0) as usize];
    for (i, c) in rows {
        if i >= 0 {
            counts[i as usize] = c.max(0) as u64;
        }
    }
    Ok(counts)
}

// ---- Bantuan pemetaan DTO ----

/// Ambil nama & foto pengguna untuk pesan (batch).
pub async fn sender_info(
    pool: &PgPool,
    ids: &[Uuid],
) -> DbResult<std::collections::HashMap<Uuid, (String, Option<String>)>> {
    if ids.is_empty() {
        return Ok(Default::default());
    }
    let rows: Vec<(Uuid, String, Option<String>)> = sqlx::query_as(
        "SELECT id, display_name, avatar_url FROM users WHERE id = ANY($1)",
    )
    .bind(ids)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(|(id, n, a)| (id, (n, a))).collect())
}

/// Cari `reply_to` untuk beberapa pesan.
pub async fn reply_targets(
    pool: &PgPool,
    ids: &[Uuid],
) -> DbResult<std::collections::HashMap<Uuid, (String, Option<String>, String)>> {
    if ids.is_empty() {
        return Ok(Default::default());
    }
    let rows: Vec<(Uuid, String, Option<String>, String)> = sqlx::query_as(
        "SELECT m.id, COALESCE(u.display_name, 'Pengguna'), m.body, m.kind
         FROM messages m LEFT JOIN users u ON u.id = m.sender_id
         WHERE m.id = ANY($1)",
    )
    .bind(ids)
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(id, name, body, kind)| (id, (name, body, kind)))
        .collect())
}

/// Pesan milik saya yang diberi bintang.
pub async fn starred_ids(pool: &PgPool, user_id: Uuid) -> DbResult<Vec<Uuid>> {
    let ids: Vec<Uuid> =
        sqlx::query_scalar("SELECT message_id FROM message_stars WHERE user_id = $1")
            .bind(user_id)
            .fetch_all(pool)
            .await?;
    Ok(ids)
}

/// Emoji yang saya pilih untuk kumpulan pesan.
pub async fn my_reactions(
    pool: &PgPool,
    user_id: Uuid,
    message_ids: &[Uuid],
) -> DbResult<std::collections::HashMap<Uuid, Vec<String>>> {
    if message_ids.is_empty() {
        return Ok(Default::default());
    }
    let rows: Vec<(Uuid, String)> = sqlx::query_as(
        "SELECT message_id, emoji FROM reactions
         WHERE user_id = $1 AND message_id = ANY($2)",
    )
    .bind(user_id)
    .bind(message_ids)
    .fetch_all(pool)
    .await?;
    let mut map: std::collections::HashMap<Uuid, Vec<String>> = Default::default();
    for (mid, emoji) in rows {
        map.entry(mid).or_default().push(emoji);
    }
    Ok(map)
}

/// Read status per pesan untuk chat pribadi: set pesan yang dibaca lawan.
pub async fn read_by_peer(
    pool: &PgPool,
    conversation_id: Uuid,
    viewer: Uuid,
) -> DbResult<std::collections::HashSet<Uuid>> {
    let rows: Vec<Uuid> = sqlx::query_scalar(
        "SELECT m.id FROM messages m
         JOIN message_receipts r ON r.message_id = m.id
         WHERE m.conversation_id = $1 AND m.sender_id = $2 AND r.read_at IS NOT NULL",
    )
    .bind(conversation_id)
    .bind(viewer)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().collect())
}

/// Info pembuat pesan dari profil (untuk menyusun DTO tanpa query ganda).
pub async fn profiles_by_id(
    pool: &PgPool,
    ids: &[Uuid],
) -> DbResult<std::collections::HashMap<Uuid, UserRow>> {
    if ids.is_empty() {
        return Ok(Default::default());
    }
    let rows = sqlx::query_as::<_, UserRow>(&format!(
        "SELECT {} FROM users WHERE id = ANY($1)",
        user_cols()
    ))
    .bind(ids)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(|u| (u.id, u)).collect())
}

/// Ringkasan reaksi untuk BANYAK pesan sekaligus: msg_id → [(emoji, count, mine)].
pub async fn reaction_summaries_batch(
    pool: &PgPool,
    user_id: Uuid,
    message_ids: &[Uuid],
) -> DbResult<std::collections::HashMap<Uuid, Vec<(String, u64, bool)>>> {
    if message_ids.is_empty() {
        return Ok(Default::default());
    }
    let rows: Vec<(Uuid, String, i64, bool)> = sqlx::query_as(
        "SELECT message_id, emoji, COUNT(*)::bigint, BOOL_OR(user_id = $2) AS mine
         FROM reactions WHERE message_id = ANY($1)
         GROUP BY message_id, emoji
         ORDER BY COUNT(*) DESC, emoji",
    )
    .bind(message_ids)
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    let mut map: std::collections::HashMap<Uuid, Vec<(String, u64, bool)>> = Default::default();
    for (mid, emoji, count, mine) in rows {
        map.entry(mid).or_default().push((emoji, count.max(0) as u64, mine));
    }
    Ok(map)
}

/// Jumlah pembaca per pesan (batch): msg_id → read_count.
pub async fn read_counts_batch(
    pool: &PgPool,
    message_ids: &[Uuid],
) -> DbResult<std::collections::HashMap<Uuid, u64>> {
    if message_ids.is_empty() {
        return Ok(Default::default());
    }
    let rows: Vec<(Uuid, i64)> = sqlx::query_as(
        "SELECT message_id, COUNT(*)::bigint FROM message_receipts
         WHERE message_id = ANY($1) AND read_at IS NOT NULL
         GROUP BY message_id",
    )
    .bind(message_ids)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(|(id, c)| (id, c.max(0) as u64)).collect())
}

/// Pesan-pesan yang sudah dibaca lawan (batch untuk chat pribadi).
pub async fn read_by_peer_batch(
    pool: &PgPool,
    conversation_id: Uuid,
    viewer: Uuid,
) -> DbResult<std::collections::HashSet<Uuid>> {
    let rows: Vec<Uuid> = sqlx::query_scalar(
        "SELECT m.id FROM messages m
         JOIN message_receipts r ON r.message_id = m.id
         WHERE m.conversation_id = $1 AND m.sender_id = $2 AND r.read_at IS NOT NULL",
    )
    .bind(conversation_id)
    .bind(viewer)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().collect())
}

/// Jumlah pesan per pengguna (statistik admin).
pub async fn count_messages_since(pool: &PgPool, since: DateTime<Utc>) -> DbResult<u64> {
    let c: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM messages WHERE created_at >= $1 AND sender_id IS NOT NULL")
            .bind(since)
            .fetch_one(pool)
            .await?;
    Ok(c.max(0) as u64)
}
