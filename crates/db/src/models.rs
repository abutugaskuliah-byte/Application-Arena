//! Struct baris database (FromRow) — dipetakan manual agar kolom eksplisit.

use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, FromRow)]
pub struct UserRow {
    pub id: Uuid,
    pub firebase_uid: String,
    pub display_name: String,
    pub username: String,
    pub avatar_url: Option<String>,
    pub bio: Option<String>,
    pub email_hash: Option<String>,
    pub email_masked: Option<String>,
    pub phone_hash: Option<String>,
    pub phone_masked: Option<String>,
    pub language: String,
    pub theme: String,
    pub privacy_json: Value,
    pub notifications_json: Value,
    pub appearance_json: Value,
    pub calls_json: Value,
    pub password_hash: Option<String>,
    pub role: String,
    pub status: String,
    pub moderation_status: String,
    pub last_seen_at: Option<DateTime<Utc>>,
    pub username_changed_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, FromRow)]
pub struct ConversationRow {
    pub id: Uuid,
    #[sqlx(rename = "type")]
    pub conv_type: String,
    pub title: Option<String>,
    pub avatar_url: Option<String>,
    pub description: Option<String>,
    pub parent_id: Option<Uuid>,
    pub created_by: Option<Uuid>,
    pub settings_json: Value,
    pub announcements_only: bool,
    pub last_message_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, FromRow)]
pub struct MemberRow {
    pub conversation_id: Uuid,
    pub user_id: Uuid,
    pub role: String,
    pub joined_at: DateTime<Utc>,
    pub muted_until: Option<DateTime<Utc>>,
    pub pinned: bool,
    pub archived: bool,
    pub last_read_seq: i64,
    pub last_read_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, FromRow)]
pub struct MessageRow {
    pub id: Uuid,
    pub conversation_id: Uuid,
    pub sender_id: Option<Uuid>,
    pub seq: i64,
    pub client_message_id: Option<String>,
    pub kind: String,
    pub body: Option<String>,
    pub media_json: Option<Value>,
    pub reply_to_id: Option<Uuid>,
    pub edited_at: Option<DateTime<Utc>>,
    pub deleted_at: Option<DateTime<Utc>>,
    pub deleted_for_all: bool,
    pub pinned_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, FromRow)]
pub struct ContactRow {
    pub owner_id: Uuid,
    pub contact_id: Uuid,
    pub nickname: Option<String>,
    pub favorite: bool,
    pub state: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, FromRow)]
pub struct ReportRow {
    pub id: Uuid,
    pub reporter_id: Uuid,
    pub target_type: String,
    pub target_id: String,
    pub reason: String,
    pub evidence: Option<Value>,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub resolved_by: Option<Uuid>,
    pub resolved_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, FromRow)]
pub struct CallRow {
    pub id: Uuid,
    pub conversation_id: Uuid,
    pub started_by: Option<Uuid>,
    #[sqlx(rename = "type")]
    pub call_type: String,
    pub status: String,
    pub room: Option<String>,
    pub started_at: DateTime<Utc>,
    pub ended_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, FromRow)]
pub struct CallParticipantRow {
    pub call_id: Uuid,
    pub user_id: Uuid,
    pub joined_at: Option<DateTime<Utc>>,
    pub left_at: Option<DateTime<Utc>>,
    pub muted: bool,
    pub camera_off: bool,
}

#[derive(Debug, Clone, FromRow)]
pub struct DeviceRow {
    pub id: i64,
    pub user_id: Uuid,
    pub device_name: Option<String>,
    pub push_token_hash: Option<String>,
    pub push_endpoint: Option<String>,
    pub push_keys: Option<Value>,
    pub last_active_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, FromRow)]
pub struct AuditRow {
    pub id: i64,
    pub actor_id: Option<Uuid>,
    pub action: String,
    pub target_type: String,
    pub target_id: String,
    pub meta: Option<Value>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, FromRow)]
pub struct SettingRow {
    pub key: String,
    pub value: Value,
}

/// Ringkasan "pesan terakhir" untuk daftar chat.
#[derive(Debug, Clone)]
pub struct LastMessageInfo {
    pub id: Uuid,
    pub kind: String,
    pub body: Option<String>,
    pub sender_id: Option<Uuid>,
    pub created_at: DateTime<Utc>,
    pub deleted_for_all: bool,
}
