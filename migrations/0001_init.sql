-- ============================================================
-- Rimbun — skema awal PostgreSQL
-- Dijalankan otomatis oleh SQLx saat startup (sqlx::migrate!).
-- ============================================================

-- Pengguna --------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id                  UUID PRIMARY KEY,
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
    privacy_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
    notifications_json  JSONB NOT NULL DEFAULT '{}'::jsonb,
    appearance_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
    calls_json          JSONB NOT NULL DEFAULT '{}'::jsonb,
    password_hash       TEXT,               -- Argon2 utk login username+sandi (opsional)
    role                TEXT NOT NULL DEFAULT 'user', -- user|moderator|support|admin
    status              TEXT NOT NULL DEFAULT 'active', -- active|warned|restricted|frozen|banned
    moderation_status   TEXT NOT NULL DEFAULT 'ok',     -- ok|warned|restricted|frozen|banned
    last_seen_at        TIMESTAMPTZ,
    username_changed_at TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS usernames (
    username       TEXT PRIMARY KEY,
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reserved_until TIMESTAMPTZ,           -- username lama ditahan sementara setelah ganti
    changed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Kontak & blokir -------------------------------------------
CREATE TABLE IF NOT EXISTS contacts (
    owner_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    contact_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    nickname    TEXT,
    favorite    BOOLEAN NOT NULL DEFAULT false,
    state       TEXT NOT NULL DEFAULT 'accepted', -- outgoing|incoming|accepted
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, contact_id)
);

CREATE TABLE IF NOT EXISTS blocks (
    blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (blocker_id, blocked_id)
);

-- Percakapan -------------------------------------------------
CREATE TABLE IF NOT EXISTS conversations (
    id                 UUID PRIMARY KEY,
    type               TEXT NOT NULL, -- private|group|community|community_channel
    title              TEXT,
    avatar_url         TEXT,
    description        TEXT,
    parent_id          UUID REFERENCES conversations(id) ON DELETE CASCADE,
    created_by         UUID REFERENCES users(id) ON DELETE SET NULL,
    settings_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
    announcements_only BOOLEAN NOT NULL DEFAULT false,
    last_message_at    TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conversation_members (
    conversation_id     UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role                TEXT NOT NULL DEFAULT 'member', -- owner|admin|moderator|member
    joined_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    muted_until         TIMESTAMPTZ,
    pinned              BOOLEAN NOT NULL DEFAULT false,
    archived            BOOLEAN NOT NULL DEFAULT false,
    last_read_seq       BIGINT NOT NULL DEFAULT 0,
    last_read_at        TIMESTAMPTZ,
    PRIMARY KEY (conversation_id, user_id)
);

-- Pesan ------------------------------------------------------
CREATE TABLE IF NOT EXISTS messages (
    id                UUID PRIMARY KEY,
    conversation_id   UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id         UUID REFERENCES users(id) ON DELETE SET NULL,
    seq               BIGINT NOT NULL,           -- nomor urut server per percakapan
    client_message_id TEXT,                      -- idempotensi kirim-ulang
    kind              TEXT NOT NULL DEFAULT 'text',
    body              TEXT,
    media_json        JSONB,
    reply_to_id       UUID REFERENCES messages(id) ON DELETE SET NULL,
    edited_at         TIMESTAMPTZ,
    deleted_at        TIMESTAMPTZ,
    deleted_for_all   BOOLEAN NOT NULL DEFAULT false,
    pinned_at         TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (conversation_id, seq),
    UNIQUE (conversation_id, sender_id, client_message_id)
);

CREATE TABLE IF NOT EXISTS message_receipts (
    message_id    UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    delivered_at  TIMESTAMPTZ,
    read_at       TIMESTAMPTZ,
    PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS reactions (
    message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji      TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS message_stars (
    message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS poll_votes (
    message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    option_idx INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (message_id, user_id)
);

-- Panggilan --------------------------------------------------
CREATE TABLE IF NOT EXISTS calls (
    id              UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    started_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    type            TEXT NOT NULL, -- voice|video
    status          TEXT NOT NULL DEFAULT 'ringing', -- ringing|active|completed|missed|rejected|failed
    room            TEXT,          -- ruang SFU (LiveKit) utk panggilan grup
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at        TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS call_participants (
    call_id    UUID NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at  TIMESTAMPTZ,
    left_at    TIMESTAMPTZ,
    muted      BOOLEAN NOT NULL DEFAULT false,
    camera_off BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (call_id, user_id)
);

-- Laporan, perangkat, audit, push ----------------------------
CREATE TABLE IF NOT EXISTS reports (
    id          UUID PRIMARY KEY,
    reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL, -- user|message|group|community|avatar|call
    target_id   TEXT NOT NULL,
    reason      TEXT NOT NULL,
    evidence    JSONB,
    status      TEXT NOT NULL DEFAULT 'open', -- open|reviewing|resolved|rejected
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS devices (
    id             BIGSERIAL PRIMARY KEY,
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_name    TEXT,
    push_token_hash TEXT,
    push_endpoint  TEXT,
    push_keys      JSONB,
    last_active_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id          BIGSERIAL PRIMARY KEY,
    actor_id    UUID REFERENCES users(id) ON DELETE SET NULL,
    action      TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id   TEXT NOT NULL,
    meta        JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_settings (
    key        TEXT PRIMARY KEY,
    value      JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- Indeks (wajib untuk pencarian & query chat yang cepat)
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_users_username_lower   ON users (lower(username));
CREATE INDEX IF NOT EXISTS idx_users_display_name     ON users (lower(display_name));
CREATE INDEX IF NOT EXISTS idx_users_last_seen        ON users (last_seen_at);
CREATE INDEX IF NOT EXISTS idx_users_firebase_uid     ON users (firebase_uid);

CREATE INDEX IF NOT EXISTS idx_contacts_owner         ON contacts (owner_id);
CREATE INDEX IF NOT EXISTS idx_contacts_contact       ON contacts (contact_id);

CREATE INDEX IF NOT EXISTS idx_conv_members_user      ON conversation_members (user_id);
CREATE INDEX IF NOT EXISTS idx_conv_members_unread    ON conversation_members (user_id, last_read_seq);
CREATE INDEX IF NOT EXISTS idx_conversations_last_msg ON conversations (last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_parent   ON conversations (parent_id);

-- Pesan per percakapan & waktu/urutan
CREATE INDEX IF NOT EXISTS idx_messages_conv_seq      ON messages (conversation_id, seq DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conv_time     ON messages (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender        ON messages (sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_unread        ON messages (conversation_id, seq)
    WHERE deleted_at IS NULL;

-- Belum dibaca: anggota dengan last_read_seq < seq pesan
CREATE INDEX IF NOT EXISTS idx_receipts_read          ON message_receipts (message_id) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_reactions_msg          ON reactions (message_id);

-- Panggilan & laporan
CREATE INDEX IF NOT EXISTS idx_calls_conv             ON calls (conversation_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_calls_status           ON calls (status, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status         ON reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_target         ON reports (target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_audit_created          ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor            ON audit_logs (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_devices_user           ON devices (user_id);
