//! Laporan milik pengguna sendiri (riwayat).

use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::state::AppState;
use axum::extract::{Path, Query, State};
use axum::Json;
use rimbun_db::{q_reports, ReportRow};
use serde::Deserialize;
use uuid::Uuid;

fn to_json(r: &ReportRow) -> serde_json::Value {
    serde_json::json!({
        "id": r.id,
        "target_type": r.target_type,
        "target_id": r.target_id,
        "reason": r.reason,
        "status": r.status,
        "resolved_at": r.resolved_at,
        "created_at": r.created_at,
    })
}

#[derive(Deserialize)]
pub struct MineQuery {
    #[serde(default = "default_limit")]
    pub limit: i64,
}

fn default_limit() -> i64 {
    50
}

pub async fn my_reports(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<MineQuery>,
) -> ApiResult<Json<Vec<serde_json::Value>>> {
    let me = auth.require_user()?;
    let rows = q_reports::list_reports_by(&state.db, me, q.limit.clamp(1, 100)).await?;
    Ok(Json(rows.iter().map(to_json).collect()))
}

pub async fn get_report(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<serde_json::Value>> {
    let me = auth.require_user()?;
    let report = q_reports::find_report(&state.db, id).await?;
    if report.reporter_id != me {
        return Err(ApiError::Forbidden("Bukan laporan Anda.".into()));
    }
    Ok(Json(to_json(&report)))
}
