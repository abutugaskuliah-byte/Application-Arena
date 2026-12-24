//! Query admin: statistik, pengaturan aplikasi, audit log, push subscription.

use crate::models::{AuditRow, DeviceRow, SettingRow, UserRow};
use crate::q_users::user_cols;
use crate::{DbError, DbResult};
use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

// ---------------- Statistik ----------------

pub async fn count_users(pool: &PgPool) -> DbResult<u64> {
    let c: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users").fetch_one(pool).await?;
    Ok(c.max(0) as u64)
}

pub async fn count_active_today(pool: &PgPool) -> DbResult<u64> {
    let c: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM users WHERE last_seen_at >= now() - interval '1 day'",
    )
    .fetch_one(pool)
    .await?;
    Ok(c.max(0) as u64)
}

// ---------------- Manajemen pengguna ----------------

pub async fn admin_list_users(
    pool: &PgPool,
    q: Option<&str>,
    limit: i64,
) -> DbResult<Vec<UserRow>> {
    let like = q.map(|s| format!("%{}%", s.trim().replace('%', "")));
    let rows = sqlx::query_as::<_, UserRow>(&format!(
        "SELECT {cols} FROM users
         WHERE $1::text IS NULL
            OR lower(username) LIKE lower($1)
            OR lower(display_name) LIKE lower($1)
         ORDER BY created_at DESC
         LIMIT $2",
        cols = user_cols()
    ))
    .bind(&like)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

pub async fn count_reports_against(pool: &PgPool, user_id: Uuid) -> DbResult<u64> {
    let c: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM reports
         WHERE target_type = 'user' AND target_id = $1",
    )
    .bind(user_id.to_string())
    .fetch_one(pool)
    .await?;
    Ok(c.max(0) as u64)
}

pub async fn count_messages_of(pool: &PgPool, user_id: Uuid) -> DbResult<u64> {
    let c: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM messages WHERE sender_id = $1")
        .bind(user_id)
        .fetch_one(pool)
        .await?;
    Ok(c.max(0) as u64)
}

// ---------------- Pengaturan aplikasi ----------------

pub async fn get_setting(pool: &PgPool, key: &str) -> DbResult<Option<Value>> {
    let row = sqlx::query_as::<_, SettingRow>(
        "SELECT key, value FROM app_settings WHERE key = $1",
    )
    .bind(key)
    .fetch_optional(pool)
    .await?;
    Ok(row.map(|r| r.value))
}

pub async fn get_settings_bulk(pool: &PgPool) -> DbResult<Vec<SettingRow>> {
    let rows = sqlx::query_as::<_, SettingRow>("SELECT key, value FROM app_settings")
        .fetch_all(pool)
        .await?;
    Ok(rows)
}

pub async fn set_setting(pool: &PgPool, key: &str, value: Value) -> DbResult<()> {
    sqlx::query(
        "INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, now())
         ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()",
    )
    .bind(key)
    .bind(value)
    .execute(pool)
    .await?;
    Ok(())
}

// ---------------- Audit log ----------------

pub async fn audit(
    pool: &PgPool,
    actor_id: Option<Uuid>,
    action: &str,
    target_type: &str,
    target_id: &str,
    meta: Option<Value>,
) -> DbResult<()> {
    sqlx::query(
        "INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta)
         VALUES ($1,$2,$3,$4,$5)",
    )
    .bind(actor_id)
    .bind(action)
    .bind(target_type)
    .bind(target_id)
    .bind(meta)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn audit_list(pool: &PgPool, limit: i64) -> DbResult<Vec<AuditRow>> {
    let rows = sqlx::query_as::<_, AuditRow>(
        "SELECT id, actor_id, action, target_type, target_id, meta, created_at
         FROM audit_logs ORDER BY created_at DESC LIMIT $1",
    )
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

// ---------------- Perangkat & push ----------------

pub async fn upsert_device(
    pool: &PgPool,
    user_id: Uuid,
    device_name: Option<&str>,
    push_token_hash: Option<&str>,
    push_endpoint: Option<&str>,
    push_keys: Option<Value>,
) -> DbResult<()> {
    if let Some(hash) = push_token_hash {
        sqlx::query(
            "INSERT INTO devices (user_id, device_name, push_token_hash, push_endpoint, push_keys, last_active_at)
             VALUES ($1,$2,$3,$4,$5, now())
             ON CONFLICT DO NOTHING",
        )
        .bind(user_id)
        .bind(device_name)
        .bind(hash)
        .bind(push_endpoint)
        .bind(push_keys)
        .execute(pool)
        .await?;
    } else {
        sqlx::query(
            "UPDATE devices SET last_active_at = now()
             WHERE user_id = $1 AND device_name IS NOT DISTINCT FROM $2",
        )
        .bind(user_id)
        .bind(device_name)
        .execute(pool)
        .await?;
    }
    Ok(())
}

pub async fn list_devices(pool: &PgPool, user_id: Uuid) -> DbResult<Vec<DeviceRow>> {
    let rows = sqlx::query_as::<_, DeviceRow>(
        "SELECT id, user_id, device_name, push_token_hash, push_endpoint, push_keys,
                last_active_at, created_at
         FROM devices WHERE user_id = $1 ORDER BY last_active_at DESC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

pub async fn revoke_device(pool: &PgPool, user_id: Uuid, device_id: i64) -> DbResult<()> {
    sqlx::query("DELETE FROM devices WHERE id = $1 AND user_id = $2")
        .bind(device_id)
        .bind(user_id)
        .execute(pool)
        .await?;
    Ok(())
}

/// Semua token push aktif milik user (untuk kirim notifikasi).
pub async fn push_targets(pool: &PgPool, user_id: Uuid) -> DbResult<Vec<DeviceRow>> {
    let rows = sqlx::query_as::<_, DeviceRow>(
        "SELECT id, user_id, device_name, push_token_hash, push_endpoint, push_keys,
                last_active_at, created_at
         FROM devices
         WHERE user_id = $1 AND push_endpoint IS NOT NULL",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

// ---------------- Util ----------------

/// Jalankan "vacuum ringan" log lama — dipanggil admin (tempat sampah 30 hari).
pub async fn purge_old_audit(pool: &PgPool, days: i64) -> DbResult<u64> {
    let res = sqlx::query("DELETE FROM audit_logs WHERE created_at < now() - make_interval(days => $1)")
        .bind(days)
        .execute(pool)
        .await?;
    Ok(res.rows_affected())
}

/// Pengguna yang dibekukan/diblokir tidak bisa login — cek status.
pub async fn login_allowed(pool: &PgPool, user: &UserRow) -> DbResult<Result<(), String>> {
    let maintenance: bool = matches!(
        crate::q_admin::get_setting(pool, "maintenance_mode").await?,
        Some(Value::Bool(true))
    );
    if maintenance && user.role == "user" {
        return Ok(Err("maintenance".into()));
    }
    match user.moderation_status.as_str() {
        "banned" => Ok(Err("banned".into())),
        "frozen" => Ok(Err("frozen".into())),
        _ => Ok(Ok(())),
    }
}

/// Cek mode pendaftaran: "open" | "invite" | "closed".
pub async fn registration_mode(pool: &PgPool) -> DbResult<String> {
    match get_setting(pool, "registration_mode").await? {
        Some(Value::String(s)) => Ok(s),
        _ => Ok("open".into()),
    }
}

pub async fn audit_actor_username(pool: &PgPool, actor_id: Option<Uuid>) -> DbResult<Option<String>> {
    let Some(id) = actor_id else { return Ok(None) };
    let name: Option<String> =
        sqlx::query_scalar("SELECT username FROM users WHERE id = $1").bind(id).fetch_optional(pool).await?;
    Ok(name)
}

pub fn not_found() -> DbError {
    DbError::NotFound
}

// ---------------- Statistik & pengaturan aplikasi ----------------

pub struct AdminStats {
    pub users_total: u64,
    pub users_active_24h: u64,
    pub users_new_7d: u64,
    pub conversations_total: u64,
    pub messages_total: u64,
    pub messages_24h: u64,
    pub reports_open: u64,
    pub calls_total: u64,
}

pub async fn admin_stats(pool: &PgPool) -> DbResult<AdminStats> {
    let one = sqlx::query_as::<_, (i64, i64, i64, i64, i64, i64, i64, i64)>(
        "SELECT
            (SELECT COUNT(*) FROM users),
            (SELECT COUNT(*) FROM users WHERE last_seen_at > now() - interval '24 hours'),
            (SELECT COUNT(*) FROM users WHERE created_at > now() - interval '7 days'),
            (SELECT COUNT(*) FROM conversations),
            (SELECT COUNT(*) FROM messages),
            (SELECT COUNT(*) FROM messages WHERE created_at > now() - interval '24 hours'),
            (SELECT COUNT(*) FROM reports WHERE status = 'open'),
            (SELECT COUNT(*) FROM calls)",
    )
    .fetch_one(pool)
    .await?;
    Ok(AdminStats {
        users_total: one.0.max(0) as u64,
        users_active_24h: one.1.max(0) as u64,
        users_new_7d: one.2.max(0) as u64,
        conversations_total: one.3.max(0) as u64,
        messages_total: one.4.max(0) as u64,
        messages_24h: one.5.max(0) as u64,
        reports_open: one.6.max(0) as u64,
        calls_total: one.7.max(0) as u64,
    })
}

/// Simpan seluruh pengaturan aplikasi (per-key, atomik per baris).
pub async fn save_settings(
    pool: &PgPool,
    s: &rimbun_domain::AppSettingsDto,
) -> DbResult<rimbun_domain::AppSettingsDto> {
    set_setting(pool, "maintenance_mode", Value::Bool(s.maintenance_mode)).await?;
    set_setting(pool, "signup_open", Value::Bool(s.signup_open)).await?;
    set_setting(pool, "registration_mode", Value::String(s.registration_mode.clone())).await?;
    set_setting(pool, "max_photo_mb", Value::from(s.max_photo_mb)).await?;
    set_setting(pool, "max_video_mb", Value::from(s.max_video_mb)).await?;
    set_setting(pool, "max_doc_mb", Value::from(s.max_doc_mb)).await?;
    set_setting(pool, "max_voice_mb", Value::from(s.max_voice_mb)).await?;
    set_setting(pool, "banned_usernames", serde_json::to_value(&s.banned_usernames).unwrap_or(Value::Null)).await?;
    set_setting(pool, "banned_words", serde_json::to_value(&s.banned_words).unwrap_or(Value::Null)).await?;
    set_setting(pool, "announcement", serde_json::to_value(&s.announcement).unwrap_or(Value::Null)).await?;
    set_setting(pool, "min_age", Value::from(s.min_age)).await?;
    set_setting(pool, "maintenance_message", serde_json::to_value(&s.maintenance_message).unwrap_or(Value::Null)).await?;
    Ok(s.clone())
}

// ---------------- Manajemen pengguna ----------------

pub async fn set_user_status(pool: &PgPool, user_id: Uuid, status: &str) -> DbResult<()> {
    // status aplikasi & moderasi diselaraskan.
    let mod_status = match status {
        "active" => "ok",
        "warned" => "warned",
        "restricted" => "restricted",
        "frozen" => "frozen",
        "banned" => "banned",
        "deletion_pending" => "frozen",
        other => other,
    };
    sqlx::query(
        "UPDATE users SET status = $2, moderation_status = $3, updated_at = now()
         WHERE id = $1",
    )
    .bind(user_id)
    .bind(status)
    .bind(mod_status)
    .execute(pool)
    .await?;
    Ok(())
}

/// Hapus pengguna (GDPR): pesan dianonimkan, baris dihapus.
pub async fn admin_delete_user(pool: &PgPool, user_id: &str) -> DbResult<u64> {
    let id: Uuid = user_id
        .parse()
        .map_err(|_| DbError::Forbidden("user id invalid".into()))?;
    let mut tx = pool.begin().await?;

    // Anonimkan pesan (sertakan pengirimannya, jangan hapus riwayat percakapan).
    sqlx::query(
        "UPDATE messages SET sender_id = NULL, body = NULL, media_json = NULL,
                deleted_at = COALESCE(deleted_at, now()), deleted_for_all = true
         WHERE sender_id = $1",
    )
    .bind(id)
    .execute(&mut *tx)
    .await?;

    // Anggota percakapan ditinggalkan; chat pribadi tanpa anggota otomatis usang.
    sqlx::query("DELETE FROM conversation_members WHERE user_id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;

    // Baris user dihapus → CASCADE membersihkan kontak/blokir/bintang/receipts.
    let res = sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;
    Ok(res.rows_affected())
}

// ---------------- Kata & username terlarang ----------------

/// Daftar kata terlarang disimpan di app_settings.banned_words (array string).
pub async fn list_banned_words(pool: &PgPool) -> DbResult<Vec<String>> {
    match get_setting(pool, "banned_words").await? {
        Some(Value::Array(a)) => Ok(a
            .into_iter()
            .filter_map(|v| v.as_str().map(|s| s.to_string()))
            .collect()),
        _ => Ok(vec![]),
    }
}

pub async fn add_banned_word(pool: &PgPool, word: &str) -> DbResult<()> {
    let mut list = list_banned_words(pool).await?;
    if !list.iter().any(|w| w == word) {
        list.push(word.to_string());
    }
    set_setting(pool, "banned_words", Value::Array(list)).await?;
    Ok(())
}

pub async fn remove_banned_word(pool: &PgPool, word: &str) -> DbResult<()> {
    let mut list = list_banned_words(pool).await?;
    list.retain(|w| w != word);
    set_setting(pool, "banned_words", Value::Array(list)).await?;
    Ok(())
}

pub async fn add_banned_username(pool: &PgPool, username: &str, days: i64) -> DbResult<()> {
    // Masuk ke daftar pengaturan (sekali pakai oleh validasi registrasi).
    let mut list: Vec<String> = match get_setting(pool, "banned_usernames").await? {
        Some(Value::Array(a)) => a
            .into_iter()
            .filter_map(|v| v.as_str().map(|s| s.to_string()))
            .collect(),
        _ => Vec::new(),
    };
    if !list.iter().any(|w| w == username) {
        list.push(username.to_string());
    }
    set_setting(pool, "banned_usernames", Value::Array(list)).await?;

    // Tahan juga di tabel usernames agar tidak bisa dipakai selama `days`.
    let uid: Option<Uuid> =
        sqlx::query_scalar("SELECT user_id FROM usernames WHERE username = $1")
            .bind(username)
            .fetch_optional(pool)
            .await?;
    if let Some(uid) = uid {
        sqlx::query(
            "UPDATE usernames SET reserved_until = now() + make_interval(days => $2)
             WHERE username = $1",
        )
        .bind(username)
        .bind(days)
        .execute(pool)
        .await?;
        let _ = uid;
    }
    Ok(())
}

// ---------------- Pembersihan ----------------

pub async fn purge_old_messages(pool: &PgPool, before: chrono::DateTime<chrono::Utc>) -> DbResult<u64> {
    let mut tx = pool.begin().await?;
    // Pesan lama (>90 hari) dihapus demi hemat biaya DB — kecuali disematkan.
    sqlx::query("DELETE FROM poll_votes WHERE message_id IN (
                    SELECT id FROM messages WHERE created_at < $1 AND pinned_at IS NULL)")
        .bind(before)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM reactions WHERE message_id IN (
                    SELECT id FROM messages WHERE created_at < $1 AND pinned_at IS NULL)")
        .bind(before)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM message_receipts WHERE message_id IN (
                    SELECT id FROM messages WHERE created_at < $1 AND pinned_at IS NULL)")
        .bind(before)
        .execute(&mut *tx)
        .await?;
    let res = sqlx::query("DELETE FROM messages WHERE created_at < $1 AND pinned_at IS NULL")
        .bind(before)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(res.rows_affected())
}

pub async fn purge_calls(pool: &PgPool) -> DbResult<u64> {
    let res = sqlx::query(
        "DELETE FROM calls WHERE status NOT IN ('ringing','active')
            AND started_at < now() - interval '24 hours'",
    )
    .execute(pool)
    .await?;
    Ok(res.rows_affected())
}

pub async fn purge_expired_sessions(pool: &PgPool) -> DbResult<u64> {
    // Sesi disimpan sebagai refresh token di devices bila ada; audit log dibersihkan.
    let res = sqlx::query(
        "DELETE FROM audit_logs WHERE created_at < now() - interval '180 days'",
    )
    .execute(pool)
    .await?;
    Ok(res.rows_affected())
}
