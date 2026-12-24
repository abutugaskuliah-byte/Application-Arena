-- Pengaturan aplikasi bawaan (varian SQLite/D1).
-- Untuk D1: wrangler d1 execute rimbun --file=migrations/d1/0001_init.sql
--           wrangler d1 execute rimbun --file=migrations/d1/0002_settings.sql

INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES
    ('maintenance_mode', 'false', datetime('now')),
    ('registration_mode', '"open"', datetime('now')),
    ('signup_open', 'true', datetime('now')),
    ('max_photo_mb', '20', datetime('now')),
    ('max_video_mb', '200', datetime('now')),
    ('max_doc_mb', '100', datetime('now')),
    ('max_voice_mb', '20', datetime('now')),
    ('banned_usernames', '["admin","root","rimbun"]', datetime('now')),
    ('banned_words', '[]', datetime('now')),
    ('announcement', 'null', datetime('now')),
    ('min_age', '13', datetime('now')),
    ('maintenance_message', 'null', datetime('now'));
