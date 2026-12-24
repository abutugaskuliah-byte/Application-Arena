//! Protokol event WebSocket Rimbun — SATU sumber kebenaran untuk front-end
//! dan back-end. Format frame: JSON dengan field `"event"` = nama titik
//! (contoh: `"message.send"`, `"call.invite"`).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::types::{MessageDto, PublicProfile};

// ---------------------------------------------------------------------------
// Client → Server
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "event", content = "data", rename_all = "snake_case")]
pub enum C2S {
    /// Jaga koneksi tetap hidup.
    #[serde(rename = "ping")]
    Ping { t: u64 },

    /// Minta pesan yang terlewat setelah reconnect.
    #[serde(rename = "sync")]
    Sync { conversation_id: String, since_seq: i64 },

    /// Kirim pesan (idempoten via client_message_id).
    #[serde(rename = "message.send")]
    MessageSend {
        conversation_id: String,
        /// UUID dari klien — kirim ulang tidak membuat dobel.
        client_message_id: String,
        kind: String,
        #[serde(default)]
        body: Option<String>,
        #[serde(default)]
        media: Option<Value>,
        #[serde(default)]
        reply_to_id: Option<String>,
    },

    #[serde(rename = "message.edit")]
    MessageEdit { message_id: String, body: String },

    /// scope: "me" (hapus untuk saya) | "all" (hapus untuk semua, batas waktu)
    #[serde(rename = "message.delete")]
    MessageDelete { message_id: String, scope: String },

    #[serde(rename = "message.pin")]
    MessagePin { message_id: String, pinned: bool },

    #[serde(rename = "message.star")]
    MessageStar { message_id: String, starred: bool },

    #[serde(rename = "message.read")]
    MessageRead {
        conversation_id: String,
        /// Tandai semua pesan dengan seq <= up_to_seq sudah dibaca.
        up_to_seq: i64,
    },

    #[serde(rename = "message.delivered")]
    MessageDelivered {
        conversation_id: String,
        up_to_seq: i64,
    },

    #[serde(rename = "typing.start")]
    TypingStart { conversation_id: String },

    #[serde(rename = "typing.stop")]
    TypingStop { conversation_id: String },

    #[serde(rename = "reaction.add")]
    ReactionAdd { message_id: String, emoji: String },

    #[serde(rename = "reaction.remove")]
    ReactionRemove { message_id: String, emoji: String },

    /// Pilih opsi jajak pendapat.
    #[serde(rename = "poll.vote")]
    PollVote { message_id: String, option: u32 },

    // ---- Panggilan (signaling) ----
    /// Mulai panggilan. Server membuat call_id lalu meneruskan ke lawan.
    #[serde(rename = "call.invite")]
    CallInvite { conversation_id: String, kind: String },

    #[serde(rename = "call.accept")]
    CallAccept { call_id: String },

    #[serde(rename = "call.reject")]
    CallReject { call_id: String },

    #[serde(rename = "call.end")]
    CallEnd { call_id: String },

    /// Relay SDP antar peer (1-to-1 P2P).
    #[serde(rename = "call.offer")]
    CallOffer { call_id: String, to: String, sdp: String },

    #[serde(rename = "call.answer")]
    CallAnswer { call_id: String, to: String, sdp: String },

    #[serde(rename = "call.ice")]
    CallIce {
        call_id: String,
        to: String,
        candidate: String,
        #[serde(default)]
        sdp_mid: Option<String>,
        #[serde(default)]
        sdp_m_line_index: Option<u16>,
    },

    #[serde(rename = "call.participant.update")]
    CallParticipantUpdate {
        call_id: String,
        muted: bool,
        camera_off: bool,
    },

    /// Aktivitas pengguna (mis. membuka aplikasi) — ringan, tidak ke DB.
    #[serde(rename = "presence.ping")]
    PresencePing { t: u64 },
}

// ---------------------------------------------------------------------------
// Server → Client
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "event", content = "data", rename_all = "snake_case")]
pub enum S2C {
    /// Konfirmasi koneksi siap + status awal.
    #[serde(rename = "ready")]
    Ready {
        user_id: String,
        server_time: DateTime<Utc>,
        unread_total: u64,
        /// Koneksi terbaru lain milik user ini (multi-perangkat).
        devices: u32,
    },

    #[serde(rename = "pong")]
    Pong { t: u64 },

    /// Ack pengiriman pesan: nomor urut final dari server.
    #[serde(rename = "ack")]
    Ack {
        client_message_id: String,
        message: MessageDto,
    },

    #[serde(rename = "message.new")]
    MessageNew { message: MessageDto },

    #[serde(rename = "message.updated")]
    MessageUpdated { message: MessageDto },

    #[serde(rename = "message.deleted")]
    MessageDeleted {
        message_id: String,
        conversation_id: String,
        scope: String,
        by: String,
    },

    #[serde(rename = "message.pinned")]
    MessagePinned {
        message_id: String,
        conversation_id: String,
        pinned: bool,
        by: String,
    },

    #[serde(rename = "typing")]
    Typing {
        conversation_id: String,
        user_id: String,
        is_typing: bool,
    },

    #[serde(rename = "presence")]
    Presence {
        user_id: String,
        online: bool,
        #[serde(default)]
        last_seen: Option<DateTime<Utc>>,
    },

    #[serde(rename = "receipt")]
    Receipt {
        conversation_id: String,
        user_id: String,
        up_to_seq: i64,
        /// "delivered" | "read"
        kind: String,
        at: DateTime<Utc>,
    },

    #[serde(rename = "reaction")]
    Reaction {
        message_id: String,
        conversation_id: String,
        user_id: String,
        emoji: String,
        added: bool,
        /// Snapshot reaksi terbaru agar front-end cukup ganti state.
        summaries: Vec<crate::types::ReactionSummary>,
    },

    #[serde(rename = "poll.voted")]
    PollVoted {
        message_id: String,
        conversation_id: String,
        /// Total suara per opsi.
        counts: Vec<u64>,
    },

    // ---- Panggilan ----
    #[serde(rename = "call.invited")]
    CallInvited {
        call_id: String,
        conversation_id: String,
        /// voice | video
        kind: String,
        from: PublicProfile,
    },

    #[serde(rename = "call.accepted")]
    CallAccepted { call_id: String, by: String },

    #[serde(rename = "call.rejected")]
    CallRejected { call_id: String, by: String },

    #[serde(rename = "call.ended")]
    CallEnded {
        call_id: String,
        #[serde(default)]
        reason: Option<String>,
    },

    #[serde(rename = "call.offer")]
    CallOffer { call_id: String, from: String, sdp: String },

    #[serde(rename = "call.answer")]
    CallAnswer { call_id: String, from: String, sdp: String },

    #[serde(rename = "call.ice")]
    CallIce {
        call_id: String,
        from: String,
        candidate: String,
        #[serde(default)]
        sdp_mid: Option<String>,
        #[serde(default)]
        sdp_m_line_index: Option<u16>,
    },

    #[serde(rename = "call.participant.update")]
    CallParticipantUpdate {
        call_id: String,
        user_id: String,
        muted: bool,
        camera_off: bool,
        #[serde(default)]
        joined: bool,
        #[serde(default)]
        left: bool,
    },

    /// Error terkontrol (rate limit, validasi, dsb.) — tanpa membocorkan secret.
    #[serde(rename = "error")]
    Error {
        /// Kode mesin: "rate_limited" | "forbidden" | "not_found" | ...
        code: String,
        message: String,
        #[serde(default)]
        ref_id: Option<String>,
    },

    /// Pengumuman sistem (mode perawatan, dsb.).
    #[serde(rename = "system")]
    System { message: String },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn c2s_wire_names_are_dotted() {
        let ev = C2S::CallInvite {
            conversation_id: "c1".into(),
            kind: "video".into(),
        };
        let json = serde_json::to_string(&ev).unwrap();
        assert!(json.contains("\"event\":\"call.invite\""), "{json}");

        let ev = C2S::MessageSend {
            conversation_id: "c1".into(),
            client_message_id: "m1".into(),
            kind: "text".into(),
            body: Some("halo".into()),
            media: None,
            reply_to_id: None,
        };
        let json = serde_json::to_string(&ev).unwrap();
        assert!(json.contains("\"event\":\"message.send\""), "{json}");
    }

    #[test]
    fn s2c_roundtrip() {
        let ev = S2C::Pong { t: 42 };
        let json = serde_json::to_string(&ev).unwrap();
        assert_eq!(json, "{\"event\":\"pong\",\"data\":{\"t\":42}}");
        let back: S2C = serde_json::from_str(&json).unwrap();
        match back {
            S2C::Pong { t } => assert_eq!(t, 42),
            _ => panic!("event salah"),
        }
    }

    #[test]
    fn error_event_roundtrip() {
        let ev = S2C::Error {
            code: "rate_limited".into(),
            message: "Terlalu cepat".into(),
            ref_id: None,
        };
        let json = serde_json::to_string(&ev).unwrap();
        assert!(json.contains("\"event\":\"error\""));
        let _back: S2C = serde_json::from_str(&json).unwrap();
    }
}
