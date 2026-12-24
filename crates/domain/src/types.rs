//! Tipe data DTO bersama (Serde) — dipakai front-end dan back-end.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;

// ---------------------------------------------------------------------------
// Profil
// ---------------------------------------------------------------------------

/// Profil publik (boleh dilihat semua pengguna).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PublicProfile {
    pub id: String,
    pub username: String,
    pub display_name: String,
    #[serde(default)]
    pub avatar_url: Option<String>,
    #[serde(default)]
    pub bio: Option<String>,
    /// "active" | "suspended" | "frozen" | "banned"
    pub status: String,
    #[serde(default)]
    pub last_seen: Option<DateTime<Utc>>,
    pub online: bool,
}

/// Pengaturan privasi pengguna (disimpan sebagai JSON di `users.privacy_json`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct PrivacySettings {
    /// Tampilkan "terakhir dilihat" ke siapa pun.
    pub last_seen: bool,
    /// Tampilkan status online.
    pub online: bool,
    /// Kirim & terima tanda dibaca.
    pub read_receipts: bool,
    /// Foto profil terlihat oleh: everyone | contacts | nobody
    pub avatar_visibility: String,
    /// Bio terlihat oleh: everyone | contacts | nobody
    pub bio_visibility: String,
    /// Siapa yang boleh menelepon: everyone | contacts | nobody
    pub who_can_call: String,
    /// Siapa yang boleh menambahkan ke grup: everyone | contacts | nobody
    pub who_can_add_groups: String,
    /// Siapa yang boleh mengirim pesan pertama: everyone | contacts
    pub who_can_message: String,
    /// Sembunyikan isi pesan di notifikasi.
    pub hide_notification_content: bool,
}

impl Default for PrivacySettings {
    fn default() -> Self {
        Self {
            last_seen: true,
            online: true,
            read_receipts: true,
            avatar_visibility: "everyone".into(),
            bio_visibility: "everyone".into(),
            who_can_call: "everyone".into(),
            who_can_add_groups: "contacts".into(),
            who_can_message: "everyone".into(),
            hide_notification_content: false,
        }
    }
}

/// Pengaturan notifikasi.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct NotificationSettings {
    pub sound: bool,
    pub vibrate: bool,
    pub preview: bool,
    pub calls: bool,
    pub groups: bool,
    pub communities: bool,
    pub mentions: bool,
}

impl Default for NotificationSettings {
    fn default() -> Self {
        Self {
            sound: true,
            vibrate: true,
            preview: true,
            calls: true,
            groups: true,
            communities: true,
            mentions: true,
        }
    }
}

/// Pengaturan tampilan.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppearanceSettings {
    /// "light" | "dark" | "system"
    pub theme: String,
    /// "id" | "en"
    pub language: String,
    /// Skala teks pesan: "sm" | "md" | "lg"
    pub text_size: String,
    /// "default" | "mint" (latar percakapan)
    pub chat_background: String,
}

impl Default for AppearanceSettings {
    fn default() -> Self {
        Self {
            theme: "system".into(),
            language: "id".into(),
            text_size: "md".into(),
            chat_background: "default".into(),
        }
    }
}

/// Pengaturan panggilan.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct CallSettings {
    pub camera_on_by_default: bool,
    pub mic_on_by_default: bool,
    pub speaker: bool,
    /// "auto" | "data_saver" | "hd"
    pub video_quality: String,
    pub data_saver: bool,
}

impl Default for CallSettings {
    fn default() -> Self {
        Self {
            camera_on_by_default: true,
            mic_on_by_default: true,
            speaker: true,
            video_quality: "auto".into(),
            data_saver: false,
        }
    }
}

/// Profil lengkap milik pengguna yang sedang login (`GET /api/me`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MeProfile {
    pub id: String,
    pub firebase_uid: String,
    pub username: String,
    pub display_name: String,
    #[serde(default)]
    pub avatar_url: Option<String>,
    #[serde(default)]
    pub bio: Option<String>,
    /// Email tersamar, contoh: "ab***@gmail.com"
    #[serde(default)]
    pub email_masked: Option<String>,
    /// Nomor HP tersamar, contoh: "+62812****3456"
    #[serde(default)]
    pub phone_masked: Option<String>,
    pub language: String,
    pub theme: String,
    /// "user" | "moderator" | "support" | "admin"
    pub role: String,
    pub privacy: PrivacySettings,
    pub notifications: NotificationSettings,
    pub appearance: AppearanceSettings,
    pub calls: CallSettings,
    pub created_at: DateTime<Utc>,
    #[serde(default)]
    pub username_changed_at: Option<DateTime<Utc>>,
    /// Sisa detik sebelum boleh ganti username lagi (0 = boleh).
    pub username_change_cooldown: i64,
    /// True bila akun punya kata sandi lokal (Argon2) — untuk login username+sandi.
    pub has_local_password: bool,
    /// Total percakapan belum dibaca (badge global).
    pub unread_total: u64,
}

// ---------------------------------------------------------------------------
// Kontak
// ---------------------------------------------------------------------------

/// Item kontak / hasil pencarian.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContactEntry {
    pub profile: PublicProfile,
    #[serde(default)]
    pub nickname: Option<String>,
    pub favorite: bool,
    pub blocked: bool,
    /// "none" | "outgoing" | "incoming" | "accepted"
    pub state: String,
}

// ---------------------------------------------------------------------------
// Percakapan
// ---------------------------------------------------------------------------

/// Anggota (pratinjau) dalam percakapan.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemberPreview {
    pub user_id: String,
    pub username: String,
    pub display_name: String,
    #[serde(default)]
    pub avatar_url: Option<String>,
    /// "member" | "admin" | "moderator" | "owner"
    pub role: String,
    pub online: bool,
}

/// Ringkasan pesan untuk daftar chat.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MessagePreview {
    pub id: String,
    pub kind: String,
    pub body: Option<String>,
    pub sender_name: Option<String>,
    pub created_at: DateTime<Utc>,
    /// True bila pesan sudah dihapus untuk semua.
    pub deleted: bool,
}

/// Ringkasan percakapan (daftar chat).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConversationDto {
    pub id: String,
    /// "private" | "group" | "community" | "community_channel"
    pub conv_type: String,
    pub title: Option<String>,
    #[serde(default)]
    pub avatar_url: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    /// Untuk chat pribadi: profil lawan bicara.
    #[serde(default)]
    pub peer: Option<PublicProfile>,
    pub members: Vec<MemberPreview>,
    pub member_count: u64,
    pub my_role: String,
    pub unread_count: u64,
    pub last_message: Option<MessagePreview>,
    pub last_message_at: Option<DateTime<Utc>>,
    pub pinned: bool,
    pub archived: bool,
    pub muted_until: Option<DateTime<Utc>>,
    #[serde(default)]
    pub parent_id: Option<String>,
    /// Hanya admin yang boleh mengirim (kanal pengumuman).
    pub announcements_only: bool,
}

/// Detail percakapan (halaman percakapan).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConversationDetail {
    pub conversation: ConversationDto,
    /// Anggota lengkap (untuk grup/komunitas).
    pub members_full: Vec<MemberPreview>,
    pub created_at: DateTime<Utc>,
}

// ---------------------------------------------------------------------------
// Pesan
// ---------------------------------------------------------------------------

/// Balasan (kutipan) yang menempel di atas gelembung.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplyPreview {
    pub id: String,
    pub sender_name: String,
    pub body: Option<String>,
    pub kind: String,
}

/// Pesan dalam API.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MessageDto {
    pub id: String,
    pub conversation_id: String,
    pub sender_id: String,
    pub sender_name: String,
    #[serde(default)]
    pub sender_avatar: Option<String>,
    /// Nomor urut server per percakapan (basis urutan & unread).
    pub seq: i64,
    pub client_message_id: Option<String>,
    /// "text" | "image" | "video" | "voice" | "document" | "location" |
    /// "contact" | "poll" | "system"
    pub kind: String,
    pub body: Option<String>,
    /// Payload media/poll/lokasi/kontak (JSON bebas, schema per-kind).
    #[serde(default)]
    pub media: Option<Value>,
    #[serde(default)]
    pub reply_to: Option<ReplyPreview>,
    #[serde(default)]
    pub edited_at: Option<DateTime<Utc>>,
    /// True bila dihapus untuk semua (isi disembunyikan).
    pub deleted_for_all: bool,
    pub created_at: DateTime<Utc>,
    /// Emoji yang DIPILIH OLEH SAYA.
    pub my_reactions: Vec<String>,
    /// Semua reaksi: [{emoji, count, reacted_by_me}]
    pub reactions: Vec<ReactionSummary>,
    pub pinned: bool,
    pub starred: bool,
    /// Jumlah anggota yang sudah membaca (untuk grup).
    pub read_count: u64,
    /// Sudah dibaca lawan (chat pribadi).
    pub read_by_peer: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReactionSummary {
    pub emoji: String,
    pub count: u64,
    pub reacted_by_me: bool,
}

/// Hasil halaman pesan (cursor pagination ke belakang).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MessagePage {
    /// Pesan diurutkan menaik (lama → baru).
    pub messages: Vec<MessageDto>,
    /// Cursor untuk memuat lebih lama (None = sudah di awal).
    pub next_cursor: Option<i64>,
    pub has_more: bool,
}

// ---------------------------------------------------------------------------
// Panggilan
// ---------------------------------------------------------------------------

/// Tipe panggilan.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CallKind {
    Voice,
    Video,
}

/// Entri riwayat panggilan.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CallHistoryEntry {
    pub id: String,
    pub conversation_id: String,
    #[serde(default)]
    pub peer: Option<PublicProfile>,
    pub kind: String,       // voice | video
    pub direction: String,  // incoming | outgoing | missed
    /// "completed" | "missed" | "rejected" | "ended" | "failed"
    pub status: String,
    pub started_at: DateTime<Utc>,
    #[serde(default)]
    pub ended_at: Option<DateTime<Utc>>,
    /// Durasi detik.
    pub duration_secs: u64,
}

/// Token untuk bergabung ruang SFU (LiveKit) — panggilan grup.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SfuTokenResponse {
    pub token: String,
    pub room: String,
    pub url: String,
    /// Server STUN/TURN untuk konfigurasi browser.
    pub ice_servers: Vec<IceServerDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IceServerDto {
    pub urls: Vec<String>,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub credential: Option<String>,
}

/// Daftar server ICE (STUN/TURN) untuk konfigurasi browser.
pub type IceConfigDto = Vec<IceServerDto>;

/// Panggilan (untuk REST: buat/jawab/gabung) — front-end memakai ini
/// bersama event WS `call.invited/accepted/rejected/ended`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CallDto {
    pub id: String,
    pub conversation_id: String,
    pub caller_id: String,
    /// "ringing" | "active" | "completed" | "missed" | "rejected" | "failed"
    pub status: String,
    /// "audio" | "video" | "screen"
    pub kind: String,
    pub livekit_room: String,
    pub ice_servers: Vec<IceServerDto>,
    pub started_at: DateTime<Utc>,
    #[serde(default)]
    pub answered_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub ended_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub end_reason: Option<String>,
    /// user_id semua anggota percakapan (penerima undangan).
    pub invited_user_ids: Vec<String>,
    /// Token LiveKit (hanya bila LiveKit terkonfigurasi & panggilan aktif).
    #[serde(default)]
    pub token: Option<String>,
}

// ---------------------------------------------------------------------------
// Laporan & Admin
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReportDto {
    pub id: String,
    pub reporter_id: String,
    #[serde(default)]
    pub reporter_username: Option<String>,
    pub target_type: String, // user | message | group | community | avatar | call
    pub target_id: String,
    pub reason: String,
    pub status: String, // open | reviewing | resolved | rejected
    pub created_at: DateTime<Utc>,
    #[serde(default)]
    pub evidence: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdminUserRow {
    pub profile: PublicProfile,
    pub email_masked: Option<String>,
    pub message_count: u64,
    pub report_count: u64,
    pub created_at: DateTime<Utc>,
    /// "ok" | "warned" | "restricted" | "frozen" | "banned"
    pub moderation_status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdminStats {
    pub total_users: u64,
    pub active_today: u64,
    pub messages_today: u64,
    pub calls_today: u64,
    pub open_reports: u64,
    pub ws_connections: u64,
    pub maintenance_mode: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettingsDto {
    pub maintenance_mode: bool,
    pub signup_open: bool,
    /// "open" | "invite" | "closed"
    pub registration_mode: String,
    pub max_photo_mb: u64,
    pub max_video_mb: u64,
    pub max_doc_mb: u64,
    pub max_voice_mb: u64,
    pub banned_usernames: Vec<String>,
    pub banned_words: Vec<String>,
    pub announcement: Option<String>,
    pub min_age: u64,
    /// Pesan yang tampil saat mode pemeliharaan aktif.
    pub maintenance_message: Option<String>,
}

impl Default for AppSettingsDto {
    fn default() -> Self {
        Self {
            maintenance_mode: false,
            signup_open: true,
            registration_mode: "open".into(),
            max_photo_mb: 20,
            max_video_mb: 200,
            max_doc_mb: 100,
            max_voice_mb: 20,
            banned_usernames: vec![],
            banned_words: vec![],
            announcement: None,
            min_age: 13,
            maintenance_message: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditLogEntry {
    pub id: String,
    #[serde(default)]
    pub actor_id: Option<String>,
    #[serde(default)]
    pub actor_username: Option<String>,
    pub action: String,
    pub target_type: String,
    pub target_id: String,
    pub created_at: DateTime<Utc>,
    #[serde(default)]
    pub meta: Option<Value>,
}

// ---------------------------------------------------------------------------
// Pencarian
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserSearchResult {
    pub exact: Vec<PublicProfile>,
    pub by_name: Vec<PublicProfile>,
}

// ---------------------------------------------------------------------------
// Config publik untuk front-end (tanpa secret)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PublicConfig {
    pub app_name: String,
    pub app_version: String,
    /// Konfigurasi publik Firebase (API key bukan rahasia).
    pub firebase: FirebasePublicConfig,
    /// true hanya di environment development/demo.
    pub auth_dev_mode: bool,
    pub cloudinary_cloud_name: Option<String>,
    pub livekit_url: Option<String>,
    pub turn_servers: Vec<IceServerDto>,
    pub vapid_public_key: Option<String>,
    /// true bila Web Push aktif.
    pub push_enabled: bool,
    pub max_photo_bytes: u64,
    pub max_video_bytes: u64,
    pub max_doc_bytes: u64,
    pub max_voice_bytes: u64,
    pub username_change_cooldown_days: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FirebasePublicConfig {
    pub api_key: String,
    pub auth_domain: String,
    pub project_id: String,
    pub app_id: String,
    pub messaging_sender_id: String,
    pub measurement_id: Option<String>,
}
