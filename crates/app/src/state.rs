//! State terpusat front-end — sinyal Leptos yang di-copy & disediakan lewat context.

use leptos::prelude::*;
use rimbun_domain::*;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Route {
    Chats,
    Contacts,
    Calls,
    Settings,
    Admin,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lang {
    Id,
    En,
}

impl Lang {
    pub fn code(&self) -> &'static str {
        match self {
            Lang::Id => "id",
            Lang::En => "en",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Theme {
    Light,
    Dark,
    System,
}

/// Isi event `call.invited` (bukan CallDto penuh — token diambil saat join).
#[derive(Debug, Clone)]
pub struct IncomingCall {
    pub call_id: String,
    pub conversation_id: String,
    pub kind: String,
    pub from: PublicProfile,
}

#[derive(Debug, Clone)]
pub struct Toast {
    pub text: String,
    pub is_error: bool,
}

/// Semua sinyal aplikasi. Struct ini Copy — cukup dibuat sekali di <App/>.
#[derive(Clone, Copy)]
pub struct Store {
    pub route: RwSignal<Route>,
    pub me: RwSignal<Option<MeProfile>>,
    pub config: RwSignal<Option<PublicConfig>>,
    pub conversations: RwSignal<Vec<ConversationDto>>,
    pub active_id: RwSignal<Option<String>>,
    pub messages: RwSignal<Vec<MessageDto>>,
    /// user_id yang sedang mengetik di percakapan aktif.
    pub typing: RwSignal<Vec<String>>,
    pub toasts: RwSignal<Vec<Toast>>,
    pub ws_ready: RwSignal<bool>,
    /// Panggilan masuk (belum dijawab) — dari event `call.invited`.
    pub incoming: RwSignal<Option<IncomingCall>>,
    /// Panggilan aktif (sudah diterima/dibuat).
    pub call: RwSignal<Option<CallDto>>,
    pub lang: RwSignal<Lang>,
    pub theme: RwSignal<Theme>,
    /// Daftar hasil pencarian / keadaan sementara.
    pub search_q: RwSignal<String>,
    pub sheet: RwSignal<Sheet>,
    pub loading: RwSignal<bool>,
    /// Stream kamera/mikrofon lokal & remote (untuk render <video>).
    pub local_stream: RwSignal<Option<web_sys::MediaStream>>,
    pub remote_stream: RwSignal<Option<web_sys::MediaStream>>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Sheet {
    None,
    NewChat,
    NewContact,
    NewCommunity,
    Attach,
    Emoji,
    ConversationMenu,
    ProfileMenu,
}

impl Store {
    pub fn new() -> Self {
        let theme = match api_local("theme").as_deref() {
            Some("light") => Theme::Light,
            Some("dark") => Theme::Dark,
            _ => Theme::System,
        };
        let lang = match api_local("lang").as_deref() {
            Some("en") => Lang::En,
            _ => Lang::Id,
        };
        Self {
            route: create_signal(Route::Chats).0,
            me: create_signal(None).0,
            config: create_signal(None).0,
            conversations: create_signal(Vec::new()).0,
            active_id: create_signal(None).0,
            messages: create_signal(Vec::new()).0,
            typing: create_signal(Vec::new()).0,
            toasts: create_signal(Vec::new()).0,
            ws_ready: create_signal(false).0,
            incoming: create_signal(None).0,
            call: create_signal(None).0,
            lang: create_signal(lang).0,
            theme: create_signal(theme).0,
            search_q: create_signal(String::new()).0,
            sheet: create_signal(Sheet::None).0,
            loading: create_signal(false).0,
            local_stream: create_signal(None).0,
            remote_stream: create_signal(None).0,
        }
    }

    pub fn toast(&self, text: impl Into<String>) {
        self.toasts.update(|t| t.push(Toast { text: text.into(), is_error: false }));
    }

    pub fn toast_err(&self, text: impl Into<String>) {
        self.toasts.update(|t| t.push(Toast { text: text.into(), is_error: true }));
    }

    /// Muat ulang daftar percakapan.
    pub async fn reload_conversations(&self) {
        match crate::api::conversations().await {
            Ok(list) => self.conversations.set(list),
            Err(e) => self.toast_err(e.message),
        }
    }

    /// Buka percakapan: muat pesan + tandai dibaca.
    pub async fn open_conversation(&self, id: String) {
        self.active_id.set(Some(id.clone()));
        self.messages.set(Vec::new());
        self.typing.set(Vec::new());

        match crate::api::messages(&id, None).await {
            Ok(page) => {
                self.messages.set(page.messages.clone());
                if let Some(last) = page.messages.iter().rev().find(|m| !m.sender_id.is_empty()) {
                    let _ = crate::api::mark_read(&id, last.seq).await;
                }
                self.reload_conversations().await;
            }
            Err(e) => self.toast_err(e.message),
        }
    }

    pub fn active_conversation(&self) -> Option<ConversationDto> {
        let id = self.active_id.get_untracked()?;
        self.conversations
            .get_untracked()
            .into_iter()
            .find(|c| c.id == id)
    }

    /// Terapkan tema ke <html data-theme>.
    pub fn apply_theme(&self) {
        let theme = self.theme.get();
        let resolved = match theme {
            Theme::System => {
                let dark = web_sys::window()
                    .and_then(|w| w.match_media("(prefers-color-scheme: dark)").ok().flatten())
                    .map(|m| m.matches())
                    .unwrap_or(false);
                if dark { "dark" } else { "light" }
            }
            Theme::Light => "light",
            Theme::Dark => "dark",
        };
        if let Some(el) = web_sys::window().and_then(|w| w.document()) {
            if let Some(root) = el.document_element() {
                let _ = root.set_attribute("data-theme", resolved);
            }
        }
        crate::api::ls_set(
            "theme",
            match theme {
                Theme::Light => "light",
                Theme::Dark => "dark",
                Theme::System => "system",
            },
        );
    }
}

fn api_local(key: &str) -> Option<String> {
    crate::api::ls_get(key)
}
