//! Tipe error API → respons HTTP. Pesan tidak membocorkan secret/internal.

use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;

#[derive(Debug)]
pub enum ApiError {
    BadRequest(String),
    Unauthorized(String),
    Forbidden(String),
    NotFound(String),
    Gone(String),
    Conflict(String),
    TooManyRequests(String),
    ServiceUnavailable(String),
    /// Fitur belum dikonfigurasi oleh pemilik (env kosong) — bukan bug.
    Unavailable(String),
    Internal(String),
}

pub type ApiResult<T> = Result<T, ApiError>;

impl ApiError {
    pub fn status(&self) -> StatusCode {
        match self {
            ApiError::BadRequest(_) => StatusCode::BAD_REQUEST,
            ApiError::Unauthorized(_) => StatusCode::UNAUTHORIZED,
            ApiError::Forbidden(_) => StatusCode::FORBIDDEN,
            ApiError::NotFound(_) => StatusCode::NOT_FOUND,
            ApiError::Gone(_) => StatusCode::GONE,
            ApiError::Conflict(_) => StatusCode::CONFLICT,
            ApiError::TooManyRequests(_) => StatusCode::TOO_MANY_REQUESTS,
            ApiError::ServiceUnavailable(_) | ApiError::Unavailable(_) => {
                StatusCode::SERVICE_UNAVAILABLE
            }
            ApiError::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }

    /// Kode mesin untuk front-end (i18n).
    pub fn code(&self) -> &'static str {
        match self {
            ApiError::BadRequest(_) => "bad_request",
            ApiError::Unauthorized(_) => "unauthorized",
            ApiError::Forbidden(_) => "forbidden",
            ApiError::NotFound(_) => "not_found",
            ApiError::Conflict(c) => match c.as_str() {
                "username_taken" => "username_taken",
                "username_cooldown" => "username_cooldown",
                "maintenance" => "maintenance",
                "banned" => "banned",
                "frozen" => "frozen",
                "duplicate" => "duplicate",
                _ => "conflict",
            },
            ApiError::Gone(_) => "gone",
            ApiError::TooManyRequests(_) => "rate_limited",
            ApiError::Unavailable(_) => "unconfigured",
            ApiError::ServiceUnavailable(_) => "unavailable",
            ApiError::Internal(_) => "internal",
        }
    }

    /// Pesan ramah untuk klien (tanpa detail internal).
    pub fn message(&self) -> String {
        match self {
            ApiError::Internal(_) => "Terjadi kesalahan server".to_string(),
            ApiError::BadRequest(m)
            | ApiError::Unauthorized(m)
            | ApiError::Forbidden(m)
            | ApiError::NotFound(m)
            | ApiError::Gone(m)
            | ApiError::Conflict(m)
            | ApiError::TooManyRequests(m)
            | ApiError::ServiceUnavailable(m)
            | ApiError::Unavailable(m) => m.clone(),
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let status = self.status();
        let code = self.code().to_string();
        // Pesan internal tidak ikut dipublikasikan.
        let message = match &self {
            ApiError::Internal(_) => "Terjadi kesalahan server".to_string(),
            other => match other {
                ApiError::BadRequest(m)
                | ApiError::Unauthorized(m)
                | ApiError::Forbidden(m)
                | ApiError::NotFound(m)
                | ApiError::Gone(m)
                | ApiError::Conflict(m)
                | ApiError::TooManyRequests(m)
                | ApiError::ServiceUnavailable(m)
                | ApiError::Unavailable(m) => m.clone(),
                ApiError::Internal(_) => unreachable!(),
            },
        };
        if status == StatusCode::INTERNAL_SERVER_ERROR {
            tracing::error!(code = %code, "api error: {self:?}");
        }
        (status, Json(json!({ "error": { "code": code, "message": message } }))).into_response()
    }
}

impl From<rimbun_db::DbError> for ApiError {
    fn from(e: rimbun_db::DbError) -> Self {
        match e {
            rimbun_db::DbError::NotFound => ApiError::NotFound("tidak ditemukan".into()),
            rimbun_db::DbError::Conflict(c) => ApiError::Conflict(c),
            rimbun_db::DbError::Forbidden(f) => ApiError::Forbidden(f),
            rimbun_db::DbError::Sqlx(err) => {
                tracing::error!("database error: {err:?}");
                ApiError::Internal("database".into())
            }
        }
    }
}

impl From<anyhow::Error> for ApiError {
    fn from(e: anyhow::Error) -> Self {
        tracing::error!("internal error: {e:?}");
        ApiError::Internal("anyhow".into())
    }
}

impl From<serde_json::Error> for ApiError {
    fn from(e: serde_json::Error) -> Self {
        ApiError::BadRequest(format!("invalid json: {e}"))
    }
}
