-- Pengaturan aplikasi bawaan (bisa diubah lewat panel admin).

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
