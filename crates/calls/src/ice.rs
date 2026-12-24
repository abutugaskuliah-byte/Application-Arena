//! Konfigurasi STUN/TURN — disusun dari environment variable.
//!
//! Untuk produksi WAJIB ada TURN (coturn / layanan berbayar) agar panggilan
//! tetap terhubung di jaringan NAT yang berbeda. Lihat README bagian TURN.

use rimbun_domain::IceServerDto;

#[derive(Debug, Clone, Default)]
pub struct IceConfig {
    /// Contoh: "turn:turn.example.com:3478?transport=udp"
    pub turn_url: Option<String>,
    pub turn_username: Option<String>,
    pub turn_credential: Option<String>,
    /// URL tambahan dipisah koma (opsional).
    pub extra_turn_urls: Option<String>,
    pub stun_url: Option<String>,
}

impl IceConfig {
    pub fn from_env(
        turn_url: Option<String>,
        turn_username: Option<String>,
        turn_credential: Option<String>,
        extra_turn_urls: Option<String>,
        stun_url: Option<String>,
    ) -> Self {
        Self {
            turn_url: turn_url.filter(|s| !s.trim().is_empty()),
            turn_username: turn_username.filter(|s| !s.trim().is_empty()),
            turn_credential: turn_credential.filter(|s| !s.trim().is_empty()),
            extra_turn_urls: extra_turn_urls.filter(|s| !s.trim().is_empty()),
            stun_url: stun_url
                .filter(|s| !s.trim().is_empty())
                .or_else(|| Some("stun:stun.l.google.com:19302".into())),
        }
    }

    /// Daftar ICE server untuk browser (WebRTC `RTCConfiguration.iceServers`).
    pub fn to_dto(&self) -> Vec<IceServerDto> {
        let mut out = Vec::new();

        if let Some(stun) = &self.stun_url {
            out.push(IceServerDto {
                urls: vec![stun.clone()],
                username: None,
                credential: None,
            });
        }

        if let Some(turn) = &self.turn_url {
            let mut urls = vec![turn.clone()];
            if let Some(extra) = &self.extra_turn_urls {
                urls.extend(
                    extra
                        .split(',')
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty()),
                );
            }
            out.push(IceServerDto {
                urls,
                username: self.turn_username.clone(),
                credential: self.turn_credential.clone(),
            });
        }

        out
    }

    pub fn is_configured(&self) -> bool {
        self.turn_url.is_some()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dto_contains_stun_and_turn() {
        let ice = IceConfig::from_env(
            Some("turn:t.example.com:3478".into()),
            Some("user".into()),
            Some("pass".into()),
            Some("turn:t.example.com:3478?transport=tcp".into()),
            None,
        );
        let dto = ice.to_dto();
        assert_eq!(dto.len(), 2);
        assert!(dto[0].urls[0].starts_with("stun:"));
        assert_eq!(dto[1].urls.len(), 2);
        assert_eq!(dto[1].username.as_deref(), Some("user"));
        assert!(ice.is_configured());
    }

    #[test]
    fn without_turn_only_stun() {
        let ice = IceConfig::from_env(None, None, None, None, None);
        let dto = ice.to_dto();
        assert_eq!(dto.len(), 1);
        assert!(!ice.is_configured());
    }
}
