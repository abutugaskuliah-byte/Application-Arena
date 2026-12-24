//! Query pengguna: profil, username, pencarian, pengaturan.

use crate::models::UserRow;
use crate::{DbError, DbResult};
use chrono::{DateTime, Duration, Utc};
use rimbun_domain::USERNAME_CHANGE_COOLDOWN_SECS;
use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

const USER_COLS: &str = "id, firebase_uid, display_name, username, avatar_url, bio, \
     email_hash, email_masked, phone_hash, phone_masked, language, theme, \
     privacy_json, notifications_json, appearance_json, calls_json, password_hash, \
     role, status, moderation_status, last_seen_at, username_changed_at, created_at, updated_at";

pub fn user_cols() -> &'static str {
    USER_COLS
}

/// Cari pengguna lewat Firebase UID.
pub async fn find_by_firebase_uid(pool: &PgPool, uid: &str) -> DbResult<Option<UserRow>> {
    Ok(sqlx::query_as::<_, UserRow>(&format!(
        "SELECT {USER_COLS} FROM users WHERE firebase_uid = $1"
    ))
    .bind(uid)
    .fetch_optional(pool)
    .await?)
}

/// Cari pengguna lewat username (persis, sudah dinormalisasi huruf kecil).
pub async fn find_by_username(pool: &PgPool, username: &str) -> DbResult<Option<UserRow>> {
    Ok(sqlx::query_as::<_, UserRow>(&format!(
        "SELECT {USER_COLS} FROM users WHERE lower(username) = lower($1)"
    ))
    .bind(username)
    .fetch_optional(pool)
    .await?)
}

/// Cari pengguna lewat id.
pub async fn find_by_id(pool: &PgPool, id: Uuid) -> DbResult<Option<UserRow>> {
    Ok(sqlx::query_as::<_, UserRow>(&format!(
        "SELECT {USER_COLS} FROM users WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(pool)
    .await?)
}

/// Username sudah dipakai ATAU ditahan (reserved_until masih berlaku)?
/// Generic executor — bisa dipanggil dengan `&PgPool` maupun `&mut tx`.
pub async fn username_taken<'e, E>(executor: E, username: &str) -> DbResult<bool>
where
    E: sqlx::Executor<'e, Database = sqlx::Postgres>,
{
    let used: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM users WHERE lower(username) = lower($1)
            UNION
            SELECT 1 FROM usernames
              WHERE lower(username) = lower($1)
                AND (reserved_until IS NULL OR reserved_until > now())
         )",
    )
    .bind(username)
    .fetch_one(executor)
    .await?;
    Ok(used)
}

/// Username tersedia? (dipakai endpoint cek real-time)
pub async fn username_available(pool: &PgPool, username: &str) -> DbResult<bool> {
    Ok(!username_taken(pool, username).await?)
}

#[allow(clippy::too_many_arguments)]
pub struct NewUser<'a> {
    pub firebase_uid: &'a str,
    pub display_name: &'a str,
    pub username: &'a str,
    pub email_hash: Option<&'a str>,
    pub email_masked: Option<&'a str>,
    pub phone_hash: Option<&'a str>,
    pub phone_masked: Option<&'a str>,
    pub avatar_url: Option<&'a str>,
    pub bio: Option<&'a str>,
    pub language: &'a str,
    pub role: &'a str,
    pub privacy: Value,
    pub notifications: Value,
    pub appearance: Value,
    pub calls: Value,
}

/// Buat profil aplikasi baru. Satu Firebase UID hanya boleh punya satu profil —
/// unique constraint di `users.firebase_uid` menjamin ini di level database.
pub async fn insert_user(pool: &PgPool, n: NewUser<'_>) -> DbResult<UserRow> {
    let mut tx = pool.begin().await?;

    // Satu akun hanya satu profil: bila sudah ada, kembalikan yang lama.
    if let Some(existing) = sqlx::query_as::<_, UserRow>(&format!(
        "SELECT {USER_COLS} FROM users WHERE firebase_uid = $1 FOR UPDATE"
    ))
    .bind(n.firebase_uid)
    .fetch_optional(&mut *tx)
    .await?
    {
        tx.rollback().await?;
        return Ok(existing);
    }

    if username_taken(&mut *tx, n.username).await? {
        return Err(DbError::Conflict("username_taken".into()));
    }

    let id = Uuid::new_v4();
    let user = sqlx::query_as::<_, UserRow>(&format!(
        "INSERT INTO users (id, firebase_uid, display_name, username, avatar_url, bio, \
          email_hash, email_masked, phone_hash, phone_masked, language, \
          privacy_json, notifications_json, appearance_json, calls_json, role, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16, now(), now())
         RETURNING {USER_COLS}"
    ))
    .bind(id)
    .bind(n.firebase_uid)
    .bind(n.display_name)
    .bind(n.username)
    .bind(n.avatar_url)
    .bind(n.bio)
    .bind(n.email_hash)
    .bind(n.email_masked)
    .bind(n.phone_hash)
    .bind(n.phone_masked)
    .bind(n.language)
    .bind(n.privacy)
    .bind(n.notifications)
    .bind(n.appearance)
    .bind(n.calls)
    .bind(n.role)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query("INSERT INTO usernames (username, user_id) VALUES ($1, $2)")
        .bind(n.username)
        .bind(id)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;
    Ok(user)
}

/// Perbarui nama tampilan / bio / foto.
pub async fn update_profile(
    pool: &PgPool,
    id: Uuid,
    display_name: &str,
    bio: Option<&str>,
    avatar_url: Option<&str>,
) -> DbResult<UserRow> {
    let user = sqlx::query_as::<_, UserRow>(&format!(
        "UPDATE users SET display_name=$2, bio=$3, avatar_url=$4, updated_at=now()
         WHERE id=$1 RETURNING {USER_COLS}"
    ))
    .bind(id)
    .bind(display_name)
    .bind(bio)
    .bind(avatar_url)
    .fetch_one(pool)
    .await?;
    Ok(user)
}

/// Perbarui satu set pengaturan (privacy/notifications/appearance/calls + language/theme).
pub async fn update_settings(
    pool: &PgPool,
    id: Uuid,
    privacy: Option<Value>,
    notifications: Option<Value>,
    appearance: Option<Value>,
    calls: Option<Value>,
    language: Option<&str>,
    theme: Option<&str>,
) -> DbResult<()> {
    sqlx::query(
        "UPDATE users SET
            privacy_json      = COALESCE($2, privacy_json),
            notifications_json= COALESCE($3, notifications_json),
            appearance_json   = COALESCE($4, appearance_json),
            calls_json        = COALESCE($5, calls_json),
            language          = COALESCE($6, language),
            theme             = COALESCE($7, theme),
            updated_at        = now()
         WHERE id = $1",
    )
    .bind(id)
    .bind(privacy)
    .bind(notifications)
    .bind(appearance)
    .bind(calls)
    .bind(language)
    .bind(theme)
    .execute(pool)
    .await?;
    Ok(())
}

/// Ganti username dengan cooldown30 hari + penahanan username lama.
pub async fn change_username(
    pool: &PgPool,
    id: Uuid,
    new_username: &str,
    cooldown_secs: i64,
) -> DbResult<UserRow> {
    let mut tx = pool.begin().await?;

    let current: Option<(String, Option<DateTime<Utc>>)> =
        sqlx::query_as("SELECT username, username_changed_at FROM users WHERE id = $1 FOR UPDATE")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
    let (old_username, changed_at) = current.ok_or(DbError::NotFound)?;

    if let Some(at) = changed_at {
        let next_ok = at + Duration::seconds(cooldown_secs.max(USERNAME_CHANGE_COOLDOWN_SECS));
        if Utc::now() < next_ok {
            tx.rollback().await?;
            return Err(DbError::Conflict("username_cooldown".into()));
        }
    }

    if username_taken(&mut *tx, new_username).await? {
        return Err(DbError::Conflict("username_taken".into()));
    }

    // Tahan username lama30 hari supaya tidak diambil orang lain.
    let hold_until = Utc::now() + Duration::seconds(USERNAME_CHANGE_COOLDOWN_SECS);
    sqlx::query(
        "UPDATE usernames SET reserved_until = $2, changed_at = now() WHERE username = $1",
    )
    .bind(&old_username)
    .bind(hold_until)
    .execute(&mut *tx)
    .await?;

    let user = sqlx::query_as::<_, UserRow>(&format!(
        "UPDATE users SET username=$2, username_changed_at=now(), updated_at=now()
         WHERE id=$1 RETURNING {USER_COLS}"
    ))
    .bind(id)
    .bind(new_username)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query("INSERT INTO usernames (username, user_id) VALUES ($1, $2)
                 ON CONFLICT (username) DO UPDATE SET user_id = EXCLUDED.user_id, reserved_until = NULL")
        .bind(new_username)
        .bind(id)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;
    Ok(user)
}

/// Simpan hash kata sandi lokal (Argon2) — untuk login username+sandi.
pub async fn set_password_hash(pool: &PgPool, id: Uuid, hash: &str) -> DbResult<()> {
    sqlx::query("UPDATE users SET password_hash=$2, updated_at=now() WHERE id=$1")
        .bind(id)
        .bind(hash)
        .execute(pool)
        .await?;
    Ok(())
}

/// Perbarui terakhir aktif — DIBATASI (hanya bila >60 detik sejak terakhir).
pub async fn touch_last_seen(pool: &PgPool, id: Uuid) -> DbResult<()> {
    sqlx::query(
        "UPDATE users SET last_seen_at = now()
         WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '60 seconds')",
    )
    .bind(id)
    .execute(pool)
    .await?;
    Ok(())
}

/// Cari pengguna: username persis dulu, lalu nama tampilan LIKE.
pub async fn search(pool: &PgPool, q: &str, limit: i64) -> DbResult<Vec<UserRow>> {
    let like = format!("%{}%", q.trim().replace('%', "").replace('_', " "));
    let rows = sqlx::query_as::<_, UserRow>(&format!(
        "SELECT {USER_COLS} FROM users
         WHERE status <> 'banned'
           AND (lower(username) = lower($1) OR lower(display_name) LIKE lower($2))
         ORDER BY (lower(username) = lower($1)) DESC, display_name
         LIMIT $3"
    ))
    .bind(q.trim())
    .bind(&like)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

/// Hash email/telepon (SHA-256 hex) — tidak menyimpan PII mentah.
pub async fn set_contact_visibility(
    pool: &PgPool,
    id: Uuid,
    email_hash: Option<&str>,
    email_masked: Option<&str>,
    phone_hash: Option<&str>,
    phone_masked: Option<&str>,
) -> DbResult<()> {
    sqlx::query(
        "UPDATE users SET
            email_hash   = COALESCE($2, email_hash),
            email_masked = COALESCE($3, email_masked),
            phone_hash   = COALESCE($4, phone_hash),
            phone_masked = COALESCE($5, phone_masked),
            updated_at = now()
         WHERE id = $1",
    )
    .bind(id)
    .bind(email_hash)
    .bind(email_masked)
    .bind(phone_hash)
    .bind(phone_masked)
    .execute(pool)
    .await?;
    Ok(())
}

/// Tandai status moderasi pengguna.
pub async fn set_moderation_status(
    pool: &PgPool,
    id: Uuid,
    status: &str,
) -> DbResult<()> {
    sqlx::query("UPDATE users SET moderation_status=$2, status=$2, updated_at=now() WHERE id=$1")
        .bind(id)
        .bind(status)
        .execute(pool)
        .await?;
    Ok(())
}

/// Total percakapan belum dibaca milik user.
pub async fn unread_total(pool: &PgPool, user_id: Uuid) -> DbResult<u64> {
    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM messages m
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
         WHERE cm.user_id = $1
           AND m.seq > cm.last_read_seq
           AND m.sender_id IS DISTINCT FROM $1
           AND m.deleted_at IS NULL",
    )
    .bind(user_id)
    .fetch_one(pool)
    .await?;
    Ok(count.max(0) as u64)
}

/// Ganti role (admin/moderator/user).
pub async fn set_role(pool: &PgPool, id: Uuid, role: &str) -> DbResult<()> {
    sqlx::query("UPDATE users SET role = $2, updated_at = now() WHERE id = $1")
        .bind(id)
        .bind(role)
        .execute(pool)
        .await?;
    Ok(())
}

/// Admin mengganti username pengguna (tanpa cooldown, langsung ke tabel).
pub async fn admin_set_username(pool: &PgPool, id: Uuid, username: &str) -> DbResult<()> {
    let mut tx = pool.begin().await?;
    if username_taken(&mut *tx, username).await? {
        tx.rollback().await?;
        return Err(DbError::Conflict("username_taken".into()));
    }
    let old: Option<String> = sqlx::query_scalar("SELECT username FROM users WHERE id = $1 FOR UPDATE")
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?;
    if let Some(old) = old {
        // Username lama ditahan30 hari agar tak langsung dipakai orang lain.
        sqlx::query(
            "INSERT INTO usernames (username, user_id, reserved_until)
             VALUES ($1, $2, now() + interval '30 days')
             ON CONFLICT (username) DO UPDATE
               SET reserved_until = now() + interval '30 days', user_id = $2",
        )
        .bind(&old)
        .bind(id)
        .execute(&mut *tx)
        .await
        .ok();
    }
    sqlx::query("UPDATE users SET username = $2, updated_at = now() WHERE id = $1")
        .bind(id)
        .bind(username)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "INSERT INTO usernames (username, user_id) VALUES ($1, $2)
         ON CONFLICT (username) DO UPDATE SET user_id = $2, reserved_until = NULL",
    )
    .bind(username)
    .bind(id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}
