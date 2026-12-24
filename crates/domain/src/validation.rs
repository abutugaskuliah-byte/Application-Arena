//! Validasi input non-username (nama tampilan, bio, pesan, grup, laporan…).

use crate::limits::*;

/// Alasan validasi yang gagal — pesan `id` untuk i18n front-end.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ValidationError {
    Empty,
    TooShort(usize),
    TooLong(usize),
    ControlChar,
    BadKind,
}

impl ValidationError {
    pub fn message_id(&self) -> &'static str {
        match self {
            ValidationError::Empty => "validation.empty",
            ValidationError::TooShort(_) => "validation.too_short",
            ValidationError::TooLong(_) => "validation.too_long",
            ValidationError::ControlChar => "validation.control_char",
            ValidationError::BadKind => "validation.bad_kind",
        }
    }
}

fn has_control_chars(s: &str) -> bool {
    s.chars().any(|c| c.is_control() && c != '\n' && c != '\t')
}

/// Nama tampilan: 2–40 karakter setelah trim, tanpa karakter kontrol.
pub fn validate_display_name(raw: &str) -> Result<String, ValidationError> {
    let s = raw.trim();
    if s.is_empty() {
        return Err(ValidationError::Empty);
    }
    if has_control_chars(s) {
        return Err(ValidationError::ControlChar);
    }
    let n = s.chars().count();
    if n < 2 {
        return Err(ValidationError::TooShort(2));
    }
    if n > MAX_DISPLAY_NAME {
        return Err(ValidationError::TooLong(MAX_DISPLAY_NAME));
    }
    Ok(s.to_string())
}

/// Bio: opsional, maks 160 karakter.
pub fn validate_bio(raw: &str) -> Result<String, ValidationError> {
    let s = raw.trim();
    if s.is_empty() {
        return Ok(String::new());
    }
    if has_control_chars(s) {
        return Err(ValidationError::ControlChar);
    }
    if s.chars().count() > MAX_BIO {
        return Err(ValidationError::TooLong(MAX_BIO));
    }
    Ok(s.to_string())
}

/// Judul grup/komunitas: 2–50 karakter.
pub fn validate_title(raw: &str) -> Result<String, ValidationError> {
    let s = raw.trim();
    if s.is_empty() {
        return Err(ValidationError::Empty);
    }
    if has_control_chars(s) {
        return Err(ValidationError::ControlChar);
    }
    let n = s.chars().count();
    if n < 2 {
        return Err(ValidationError::TooShort(2));
    }
    if n > MAX_TITLE {
        return Err(ValidationError::TooLong(MAX_TITLE));
    }
    Ok(s.to_string())
}

/// Isi pesan teks: wajib ada isi, maks 4000 karakter.
pub fn validate_message_body(raw: &str) -> Result<String, ValidationError> {
    let s = raw.trim();
    if s.is_empty() {
        return Err(ValidationError::Empty);
    }
    if s.chars().count() > MAX_MESSAGE_CHARS {
        return Err(ValidationError::TooLong(MAX_MESSAGE_CHARS));
    }
    Ok(s.to_string())
}

/// Alasan laporan.
pub fn validate_report_reason(raw: &str) -> Result<String, ValidationError> {
    let s = raw.trim();
    if s.is_empty() {
        return Err(ValidationError::Empty);
    }
    if s.chars().count() > MAX_REPORT_REASON {
        return Err(ValidationError::TooLong(MAX_REPORT_REASON));
    }
    Ok(s.to_string())
}

/// Tipe pesan yang didukung.
pub const MESSAGE_KINDS: &[&str] = &[
    "text", "image", "video", "voice", "document", "location", "contact", "poll", "system",
];

pub fn message_kind_valid(kind: &str) -> bool {
    MESSAGE_KINDS.contains(&kind)
}

/// Emoji reaksi: izinkan emoji pendek saja (maks 16 karakter unicode,
/// tanpa spasi/teks panjang agar tidak disalahgunakan sebagai pesan).
pub fn validate_reaction_emoji(raw: &str) -> Result<String, ValidationError> {
    let s = raw.trim();
    if s.is_empty() {
        return Err(ValidationError::Empty);
    }
    if s.chars().count() > 8 || s.chars().any(|c| c.is_whitespace()) {
        return Err(ValidationError::TooLong(8));
    }
    Ok(s.to_string())
}

/// Cek daftar username/keywords terlarang (kata kasar sederhana dari admin).
pub fn contains_banned_word(text: &str, banned: &[String]) -> bool {
    let lower = text.to_lowercase();
    banned.iter().any(|b| !b.is_empty() && lower.contains(&b.to_lowercase()))
}

/// Payload jajak pendapat.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PollPayload {
    pub question: String,
    pub options: Vec<String>,
    #[serde(default)]
    pub multi: bool,
}

pub fn validate_poll(p: &PollPayload) -> Result<(), ValidationError> {
    let q = p.question.trim();
    if q.is_empty() {
        return Err(ValidationError::Empty);
    }
    if q.chars().count() > 200 {
        return Err(ValidationError::TooLong(200));
    }
    if p.options.len() < 2 {
        return Err(ValidationError::TooShort(2));
    }
    if p.options.len() > MAX_POLL_OPTIONS {
        return Err(ValidationError::TooLong(MAX_POLL_OPTIONS));
    }
    for o in &p.options {
        if o.trim().is_empty() {
            return Err(ValidationError::Empty);
        }
        if o.chars().count() > 100 {
            return Err(ValidationError::TooLong(100));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn display_name_rules() {
        assert!(validate_display_name("Abu Bakar Sidik").is_ok());
        assert!(validate_display_name("A").is_err());
        assert!(validate_display_name("   ").is_err());
        assert!(validate_display_name(&"x".repeat(41)).is_err());
        assert_eq!(validate_display_name("  Rimbun  ").unwrap(), "Rimbun");
    }

    #[test]
    fn message_body_rules() {
        assert!(validate_message_body("halo").is_ok());
        assert!(validate_message_body("   ").is_err());
        assert!(validate_message_body(&"a".repeat(4001)).is_err());
        assert!(validate_message_body(&"a".repeat(4000)).is_ok());
    }

    #[test]
    fn poll_rules() {
        let ok = PollPayload {
            question: "Makan siang di mana?".into(),
            options: vec!["Kantin".into(), "Warung".into()],
            multi: false,
        };
        assert!(validate_poll(&ok).is_ok());

        let bad = PollPayload {
            question: "Halo?".into(),
            options: vec!["Cuma satu".into()],
            multi: false,
        };
        assert!(validate_poll(&bad).is_err());
    }

    #[test]
    fn reaction_rules() {
        assert!(validate_reaction_emoji("👍").is_ok());
        assert!(validate_reaction_emoji("👍🏽").is_ok());
        assert!(validate_reaction_emoji("").is_err());
        assert!(validate_reaction_emoji("teks panjang sekali").is_err());
    }

    #[test]
    fn banned_words() {
        let banned = vec!["scam".to_string()];
        assert!(contains_banned_word("Ini SCAM", &banned));
        assert!(!contains_banned_word("halo dunia", &banned));
    }
}
