//! Utilitas: masking PII, hash, signature Cloudinary, IP klien.

use axum::extract::ConnectInfo;
use axum::http::HeaderMap;
use std::net::SocketAddr;

/// "abubakar@gmail.com" → "ab***ar@gmail.com"
pub fn mask_email(email: &str) -> String {
    let (local, domain) = match email.split_once('@') {
        Some((l, d)) => (l, d),
        None => return "***".into(),
    };
    let chars: Vec<char> = local.chars().collect();
    let masked = if chars.len() <= 2 {
        "*".repeat(chars.len().max(1))
    } else {
        format!("{}***{}", chars[0], chars[chars.len() - 1])
    };
    format!("{masked}@{domain}")
}

/// "+6281234567890" → "+62812****7890"
pub fn mask_phone(phone: &str) -> String {
    let digits: Vec<char> = phone.chars().collect();
    if digits.len() <= 6 {
        return "*".repeat(digits.len());
    }
    let head: String = digits[..6].iter().collect();
    let tail: String = digits[digits.len() - 4..].iter().collect();
    format!("{head}****{tail}")
}

/// SHA-256 hex — untuk hash email/HP yang tidak boleh disimpan mentah.
pub fn sha256_hex(input: &str) -> String {
    use sha2::{Digest, Sha256};
    let mut h = Sha256::new();
    h.update(input.as_bytes());
    hex::encode(h.finalize())
}

/// Signature Cloudinary: sha1(sorted_params + api_secret).
/// Dokumentasi: https://cloudinary.com/documentation/upload_images#signed_upload
pub fn cloudinary_signature(params: &[(&str, String)], api_secret: &str) -> String {
    use sha1::{Digest, Sha1};
    let mut sorted: Vec<(String, String)> = params
        .iter()
        .map(|(k, v)| ((*k).to_string(), v.clone()))
        .collect();
    sorted.sort();
    let to_sign = sorted
        .iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("&");
    let mut h = Sha1::new();
    h.update(to_sign.as_bytes());
    h.update(api_secret.as_bytes());
    hex::encode(h.finalize())
}

/// IP klien untuk rate limit ( hormati X-Forwarded-For dari proxy tepercaya).
pub fn client_ip(headers: &HeaderMap, addr: Option<&SocketAddr>) -> String {
    if let Some(forwarded) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
        if let Some(first) = forwarded.split(',').next() {
            let ip = first.trim();
            if !ip.is_empty() {
                return ip.to_string();
            }
        }
    }
    addr.map(|a| a.ip().to_string()).unwrap_or_else(|| "unknown".into())
}

/// Ambil IP dari ConnectInfo extractor (opsional).
pub fn ip_from_connect_info(ci: Option<ConnectInfo<SocketAddr>>) -> Option<SocketAddr> {
    ci.map(|ConnectInfo(a)| a)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masking() {
        assert_eq!(mask_email("abubakar@gmail.com"), "ab***r@gmail.com");
        assert_eq!(mask_email("ab@gmail.com"), "a*@gmail.com");
        assert!(mask_phone("+6281234567890").ends_with("7890"));
        assert!(!mask_phone("+6281234567890").contains("345678"));
    }

    #[test]
    fn sha256_stable() {
        assert_eq!(
            sha256_hex("abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn cloudinary_sig_deterministic() {
        let params = [
            ("timestamp", "1700000000".to_string()),
            ("folder", "rimbun/u1".to_string()),
        ];
        let a = cloudinary_signature(&params, "secret");
        let b = cloudinary_signature(&params, "secret");
        assert_eq!(a, b);
        assert_eq!(a.len(), 40); // sha1 hex
        assert_ne!(a, cloudinary_signature(&params, "other"));
    }
}
