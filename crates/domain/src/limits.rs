//! Batas ukuran & panjang global (dipakai back-end untuk validasi server-side,
//! front-end untuk umpan balik lebih awal).

/// Maksimum karakter isi pesan teks.
pub const MAX_MESSAGE_CHARS: usize = 4000;
/// Maksimum karakter nama tampilan.
pub const MAX_DISPLAY_NAME: usize = 40;
/// Maksimum karakter bio.
pub const MAX_BIO: usize = 160;
/// Maksimum karakter judul grup/komunitas.
pub const MAX_TITLE: usize = 50;
/// Maksimum karakter deskripsi grup.
pub const MAX_GROUP_DESC: usize = 500;
/// Maksimum karakter alasan laporan.
pub const MAX_REPORT_REASON: usize = 500;
/// Maksimum jumlah opsi jajak pendapat.
pub const MAX_POLL_OPTIONS: usize = 8;
/// Maksimum jumlah anggota pratinjau yang dikirim per percakapan.
pub const MEMBER_PREVIEW_LIMIT: usize = 5;
/// Batas username ganti: sekali dalam 30 hari (detik).
pub const USERNAME_CHANGE_COOLDOWN_SECS: i64 = 30 * 24 * 60 * 60;

// --- Batas ukuran file (byte). Bisa dioverride admin lewat app_settings. ---
pub const DEFAULT_MAX_PHOTO_BYTES: u64 = 20 * 1024 * 1024; // 20 MB
pub const DEFAULT_MAX_VIDEO_BYTES: u64 = 200 * 1024 * 1024; // 200 MB
pub const DEFAULT_MAX_DOC_BYTES: u64 = 100 * 1024 * 1024; // 100 MB
pub const DEFAULT_MAX_VOICE_BYTES: u64 = 20 * 1024 * 1024; // 20 MB

/// Tipe media yang dikenal.
pub fn media_kind_max_bytes(kind: &str) -> u64 {
    match kind {
        "image" => DEFAULT_MAX_PHOTO_BYTES,
        "video" => DEFAULT_MAX_VIDEO_BYTES,
        "document" | "file" => DEFAULT_MAX_DOC_BYTES,
        "voice" => DEFAULT_MAX_VOICE_BYTES,
        _ => DEFAULT_MAX_DOC_BYTES,
    }
}

/// Format yang diizinkan untuk unggahan (dicek server terhadap ekstensi +
/// MIME yang diklaim; pemindaian file berbahaya tetap wajib di produksi).
pub const ALLOWED_IMAGE_EXTS: &[&str] = &["jpg", "jpeg", "png", "webp", "gif", "avif"];
pub const ALLOWED_VIDEO_EXTS: &[&str] = &["mp4", "webm", "mov", "m4v"];
pub const ALLOWED_DOC_EXTS: &[&str] = &[
    "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "zip", "rar", "7z",
];
pub const ALLOWED_AUDIO_EXTS: &[&str] = &["mp3", "ogg", "opus", "m4a", "webm", "aac", "wav"];

pub fn extension_allowed(kind: &str, ext: &str) -> bool {
    let ext = ext.trim_start_matches('.').to_lowercase();
    match kind {
        "image" => ALLOWED_IMAGE_EXTS.contains(&ext.as_str()),
        "video" => ALLOWED_VIDEO_EXTS.contains(&ext.as_str()),
        "voice" | "audio" => ALLOWED_AUDIO_EXTS.contains(&ext.as_str()),
        _ => ALLOWED_DOC_EXTS.contains(&ext.as_str()),
    }
}
