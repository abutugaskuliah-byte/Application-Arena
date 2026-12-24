-- ============================================================
-- Rimbun — skema D1 / SQLite (jalur alternatif Cloudflare)
-- Dipakai HANYA bila pemilik memilih jalur Cloudflare Workers + D1.
-- Perbedaan vs PostgreSQL: TEXT utk UUID/JSON, AUTOINCREMENT utk id.
-- ============================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id                  TEXT PRIMARY KEY,
    firebase_uid        TEXT NOT NULL UNIQUE,
    display_name        TEXT NOT NULL,
    username            TEXT NOT NULL UNIQUE,
    avatar_url          TEXT,
    bio                 TEXT,
    email_hash          TEXT,
    email_masked        TEXT,
    phone_hash          TEXT,
    phone_masked        TEXT,
    language            TEXT NOT NULL DEFAULT 'id',
    theme               TEXT NOT NULL DEFAULT 'system',
    privacy_json        TEXT NOT NULL DEFAULT '{}',
    notifications_json  TEXT NOT NULL DEFAULT '{}',
    appearance_json     TEXT NOT NULL DEFAULT '{}',
    calls_json          TEXT NOT NULL DEFAULT '{}',
    password_hash       TEXT,
    role                TEXT NOT NULL DEFAULT 'user',
    status              TEXT NOT NULL DEFAULT 'active',
    moderation_status   TEXT NOT NULL DEFAULT 'ok',
    last_seen_at        TEXT,
    username_changed_at TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS usernames (
    username       TEXT PRIMARY KEY,
    user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reserved_until TEXT,
    changed_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS contacts (
    owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    contact_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    nickname    TEXT,
    favorite    INTEGER NOT NULL DEFAULT 0,
    state       TEXT NOT NULL DEFAULT 'accepted',
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (owner_id, contact_id)
);

CREATE TABLE IF NOT EXISTS blocks (
    blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS conversations (
    id                 TEXT PRIMARY KEY,
    type               TEXT NOT NULL,
    title              TEXT,
    avatar_url         TEXT,
    description        TEXT,
    parent_id          TEXT REFERENCES conversations(id) ON DELETE CASCADE,
    created_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
    settings_json      TEXT NOT NULL DEFAULT '{}',
    announcements_only INTEGER NOT NULL DEFAULT 0,
    last_message_at    TEXT,
    created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS conversation_members (
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role            TEXT NOT NULL DEFAULT 'member',
    joined_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    muted_until     TEXT,
    pinned          INTEGER NOT NULL DEFAULT 0,
    archived        INTEGER NOT NULL DEFAULT 0,
    last_read_seq   INTEGER NOT NULL DEFAULT 0,
    last_read_at    TEXT,
    PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS messages (
    id                TEXT PRIMARY KEY,
    conversation_id   TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id         TEXT REFERENCES users(id) ON DELETE SET NULL,
    seq               INTEGER NOT NULL,
    client_message_id TEXT,
    kind              TEXT NOT NULL DEFAULT 'text',
    body              TEXT,
    media_json        TEXT,
    reply_to_id       TEXT REFERENCES messages(id) ON DELETE SET NULL,
    edited_at         TEXT,
    deleted_at        TEXT,
    deleted_for_all   INTEGER NOT NULL DEFAULT 0,
    pinned_at         TEXT,
    created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (conversation_id, seq),
    UNIQUE (conversation_id, sender_id, client_message_id)
);

CREATE TABLE IF NOT EXISTS message_receipts (
    message_id   TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    delivered_at TEXT,
    read_at      TEXT,
    PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS reactions (
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji      TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS message_stars (
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS poll_votes (
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    option_idx INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS calls (
    id              TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    started_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    type            TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'ringing',
    room            TEXT,
    started_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    ended_at        TEXT
);

CREATE TABLE IF NOT EXISTS call_participants (
    call_id    TEXT NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at  TEXT,
    left_at    TEXT,
    muted      INTEGER NOT NULL DEFAULT 0,
    camera_off INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (call_id, user_id)
);

CREATE TABLE IF NOT EXISTS reports (
    id          TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL,
    target_id   TEXT NOT NULL,
    reason      TEXT NOT NULL,
    evidence    TEXT,
    status      TEXT NOT NULL DEFAULT 'open',
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS devices (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_name     TEXT,
    push_token_hash TEXT,
    push_endpoint   TEXT,
    push_keys       TEXT,
    last_active_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
    action      TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id   TEXT NOT NULL,
    meta        TEXT,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS app_settings (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_users_username_lower   ON users (username);
CREATE INDEX IF NOT EXISTS idx_users_display_name     ON users (display_name);
CREATE INDEX IF NOT EXISTS idx_conv_members_user      ON conversation_members (user_id);
CREATE INDEX IF NOT EXISTS idx_messages_conv_seq      ON messages (conversation_id, seq DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conv_time     ON messages (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_last_msg ON conversations (last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_calls_conv             ON calls (conversation_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status         ON reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created          ON audit_logs (created_at DESC);

INSERT INTO app_settings (key, value) VALUES
    ('maintenance_mode', 'false'),
    ('registration_mode', '"open"'),
    ('signup_open', 'true'),
    ('max_photo_mb', '20'),
    ('max_video_mb', '200'),
    ('max_doc_mb', '100'),
    ('max_voice_mb', '20'),
    ('banned_usernames', '["admin","root","rimbun"]'),
    ('banned_words', '[]'),
    ('announcement', 'null'),
    ('min_age', '13')
ON CONFLICT (key) DO NOTHING;
