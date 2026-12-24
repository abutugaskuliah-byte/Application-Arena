//! Aturan username unik — berlaku identik di front-end dan back-end.
//!
//! Aturan (dari spesifikasi produk):
//! - 3 sampai 24 karakter
//! - hanya `a-z`, `0-9`, titik `.`, dan garis bawah `_`
//! - diawali huruf atau angka
//! - tidak boleh diawali/diakhiri titik, tidak ada dua titik berurutan
//! - tidak boleh spasi, huruf kapital, atau simbol lain
//! - disimpan selalu huruf kecil
//! - tidak boleh sama dengan nama terlarang / nama admin / nama aplikasi

/// Kesalahan validasi username (pesan siap tampil ke pengguna, berbahasa Indonesia).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UsernameError {
    TooShort,
    TooLong,
    InvalidChar(char),
    MustStartAlnum,
    StartsWithDot,
    EndsWithDot,
    DoubleDot,
    Reserved,
    Empty,
}

impl UsernameError {
    /// Pesan error siap ditampilkan (id).
    pub fn message_id(&self) -> &'static str {
        match self {
            UsernameError::TooShort => "username.too_short",
            UsernameError::TooLong => "username.too_long",
            UsernameError::InvalidChar(_) => "username.invalid_char",
            UsernameError::MustStartAlnum => "username.must_start_alnum",
            UsernameError::StartsWithDot => "username.starts_dot",
            UsernameError::EndsWithDot => "username.ends_dot",
            UsernameError::DoubleDot => "username.double_dot",
            UsernameError::Reserved => "username.reserved",
            UsernameError::Empty => "username.empty",
        }
    }

    /// Pesan error (id) + detail teknis untuk log.
    pub fn technical(&self) -> String {
        match self {
            UsernameError::InvalidChar(c) => format!("invalid character {c:?}"),
            other => format!("{other:?}"),
        }
    }
}

/// Nama aplikasi & kata terlarang bawaan. Pemilik bisa menambah lewat
/// tabel `app_settings` (kunci `banned_usernames`) — lihat back-end.
pub const RESERVED_USERNAMES: &[&str] = &[
    "rimbun",
    "admin",
    "administrator",
    "root",
    "support",
    "help",
    "helpdesk",
    "official",
    "system",
    "moderator",
    "mod",
    "security",
    "noreply",
    "no_reply",
    "team",
    "staff",
    "superuser",
    "superadmin",
    "api",
    "www",
    "mail",
    "email",
    "firebase",
    "cloudinary",
    "livekit",
    "me",
    "you",
    "self",
    "kontak",
    "grup",
    "komunitas",
];

/// Normalisasi: huruf kapital → huruf kecil, potong spasi di ujung.
/// (Panggil `validate_username` setelah ini sebelum menyimpan.)
pub fn normalize_username(raw: &str) -> String {
    raw.trim().to_lowercase()
}

/// Validasi username terhadap SEMUA aturan + daftar reserved bawaan.
pub fn validate_username(username: &str) -> Result<(), UsernameError> {
    validate_username_with_extra(username, &[])
}

/// Validasi username dengan daftar reserved tambahan (mis. kata terlarang
/// dari pengaturan admin).
pub fn validate_username_with_extra(
    username: &str,
    extra_reserved: &[String],
) -> Result<(), UsernameError> {
    if username.is_empty() {
        return Err(UsernameError::Empty);
    }

    let chars: Vec<char> = username.chars().collect();
    if chars.len() < 3 {
        return Err(UsernameError::TooShort);
    }
    if chars.len() > 24 {
        return Err(UsernameError::TooLong);
    }

    // Karakter yang diizinkan.
    for &c in &chars {
        let ok = c.is_ascii_lowercase() || c.is_ascii_digit() || c == '.' || c == '_';
        if !ok {
            return Err(UsernameError::InvalidChar(c));
        }
    }

    // Diawali huruf atau angka.
    let first = chars[0];
    if !(first.is_ascii_lowercase() || first.is_ascii_digit()) {
        if first == '.' {
            return Err(UsernameError::StartsWithDot);
        }
        return Err(UsernameError::MustStartAlnum);
    }

    // Tidak diawali/diakhiri titik, tanpa dua titik berurutan.
    if *chars.last().unwrap() == '.' {
        return Err(UsernameError::EndsWithDot);
    }
    for w in chars.windows(2) {
        if w[0] == '.' && w[1] == '.' {
            return Err(UsernameError::DoubleDot);
        }
    }

    // Reserved (nama aplikasi, admin, dst).
    if RESERVED_USERNAMES.contains(&username) {
        return Err(UsernameError::Reserved);
    }
    for r in extra_reserved {
        if r.eq_ignore_ascii_case(username) {
            return Err(UsernameError::Reserved);
        }
    }

    Ok(())
}

/// Cek cepat kelayakan format (tanpa akses DB) — dipakai front-end untuk
/// umpan balik real-time. Ketersediaan akhir tetap dicek di server.
pub fn username_format_ok(username: &str) -> bool {
    validate_username(username).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn valid_usernames() {
        for u in ["abu.bakar", "abu_2413012", "bbk.r3", "alice", "a1b2c3", "0ok"] {
            assert!(validate_username(u).is_ok(), "{u} seharusnya valid");
        }
    }

    #[test]
    fn lowercase_only() {
        assert_eq!(normalize_username("  Abu.Bakar "), "abu.bakar");
        assert!(validate_username("AbuBakar").is_err()); // huruf kapital ditolak
    }

    #[test]
    fn length_bounds() {
        assert!(matches!(
            validate_username("ab"),
            Err(UsernameError::TooShort)
        ));
        assert!(validate_username("abcdefghijklmnopqrstuvwxyz").is_err()); // 26 > 24
        assert!(validate_username("abcd").is_ok()); // 4 >= 3
    }

    #[test]
    fn symbols_and_spacing_rejected() {
        assert!(validate_username("ab u").is_err());
        assert!(validate_username("ab-u").is_err());
        assert!(validate_username("ab@u").is_err());
        assert!(validate_username("ab!u").is_err());
    }

    #[test]
    fn dot_rules() {
        assert!(matches!(
            validate_username(".abc"),
            Err(UsernameError::StartsWithDot)
        ));
        assert!(matches!(
            validate_username("abc."),
            Err(UsernameError::EndsWithDot)
        ));
        assert!(matches!(
            validate_username("ab..cd"),
            Err(UsernameError::DoubleDot)
        ));
        assert!(validate_username("ab._cd").is_ok());
    }

    #[test]
    fn must_start_with_alnum() {
        assert!(matches!(
            validate_username("_abc"),
            Err(UsernameError::MustStartAlnum)
        ));
    }

    #[test]
    fn reserved_names() {
        for u in ["admin", "rimbun", "support", "official"] {
            assert!(matches!(
                validate_username(u),
                Err(UsernameError::Reserved)
            ));
        }
        assert!(validate_username_with_extra("goreng", &["GORENG".into()]).is_err());
    }

    #[test]
    fn empty() {
        assert!(matches!(validate_username(""), Err(UsernameError::Empty)));
        assert!(matches!(validate_username("   "), Err(UsernameError::Empty)));
    }
}
