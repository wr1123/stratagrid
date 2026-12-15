use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use axum::{
    extract::{Path as AxumPath, State},
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use axum_extra::extract::CookieJar;
use chrono::Utc;
use regex::Regex;
use serde_json::{json, Value};

use crate::{
    auth_extra::current_session_user,
    error::ApiError,
    state::AppState,
};

const FORMAT: &str = "stratagrid";
const FORMAT_VERSION: i32 = 1;
const MAX_SESSIONS_PER_USER: usize = 20;
const MAX_BYTES: usize = 5 * 1024 * 1024;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_sessions))
        .route("/{sid}", get(get_session).put(put_session).delete(delete_session))
        .route("/{sid}/flush", post(flush_session))
}

fn session_dir(data_dir: &Path, user_id: i64) -> PathBuf {
    data_dir.join("sessions").join(user_id.to_string())
}

fn session_path(data_dir: &Path, user_id: i64, sid: &str) -> Result<PathBuf, ApiError> {
    let re = Regex::new(r"^[a-z0-9]{12,40}$").unwrap();
    if !re.is_match(sid) {
        return Err(ApiError::bad_request("Id de sesión inválido"));
    }
    Ok(session_dir(data_dir, user_id).join(format!("{sid}.sgrid")))
}

async fn prune_sessions(dir: &Path) {
    let mut files = Vec::new();
    if let Ok(mut rd) = tokio::fs::read_dir(dir).await {
        while let Ok(Some(ent)) = rd.next_entry().await {
            let p = ent.path();
            if p.extension().and_then(|e| e.to_str()) != Some("sgrid") {
                continue;
            }
            let mtime = ent
                .metadata()
                .await
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            files.push((mtime, p));
        }
    }
    files.sort_by_key(|a| std::cmp::Reverse(a.0));
    for (_, old) in files.into_iter().skip(MAX_SESSIONS_PER_USER) {
        let _ = tokio::fs::remove_file(old).await;
    }
}

async fn list_sessions(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Json<Value>, ApiError> {
    let user = current_session_user(&state, &jar).await?;
    let dir = session_dir(&state.config.data_dir, user.id);

    let mut rows = Vec::new();
    if let Ok(mut rd) = tokio::fs::read_dir(&dir).await {
        while let Ok(Some(ent)) = rd.next_entry().await {
            let p = ent.path();
            if p.extension().and_then(|e| e.to_str()) != Some("sgrid") {
                continue;
            }
            let mtime = ent
                .metadata()
                .await
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            if let Ok(raw) = tokio::fs::read_to_string(&p).await {
                if let Ok(env) = serde_json::from_str::<Value>(&raw) {
                    let doc = env.get("document").cloned().unwrap_or_else(|| json!({}));
                    let sid = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
                    rows.push((
                        mtime,
                        json!({
                            "id": sid,
                            "title": doc.get("title").and_then(|v| v.as_str()).unwrap_or(""),
                            "nodes": doc.get("nodes").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
                            "edges": doc.get("edges").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
                            "saved_at": env.get("saved_at").cloned().unwrap_or(Value::Null),
                        }),
                    ));
                }
            }
        }
    }

    rows.sort_by_key(|a| std::cmp::Reverse(a.0));
    let sessions: Vec<Value> = rows.into_iter().map(|(_, v)| v).collect();
    Ok(Json(json!({ "sessions": sessions })))
}

async fn get_session(
    State(state): State<AppState>,
    jar: CookieJar,
    AxumPath(sid): AxumPath<String>,
) -> Result<Json<Value>, ApiError> {
    let user = current_session_user(&state, &jar).await?;
    let path = session_path(&state.config.data_dir, user.id, &sid)?;
    let raw = tokio::fs::read_to_string(&path)
        .await
        .map_err(|_| ApiError::not_found("Sesión no encontrada"))?;
    let val: Value = serde_json::from_str(&raw)
        .map_err(|_| ApiError::internal("Sesión corrupta"))?;
    Ok(Json(val))
}

async fn write_session(
    state: &AppState,
    jar: &CookieJar,
    sid: String,
    doc: Value,
) -> Result<Json<Value>, ApiError> {
    let user = current_session_user(state, jar).await?;
    if state.config.read_only {
        return Err(ApiError::forbidden("Instancia en modo solo lectura (READ_ONLY=1)"));
    }
    let path = session_path(&state.config.data_dir, user.id, &sid)?;
    let now = Utc::now().to_rfc3339();
    let env = json!({
        "format": FORMAT,
        "format_version": FORMAT_VERSION,
        "kind": "session",
        "saved_at": now,
        "document": doc,
    });
    let data = serde_json::to_string(&env)
        .map_err(|_| ApiError::bad_request("Documento inválido"))?;
    if data.len() > MAX_BYTES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Diagrama demasiado grande",
        ));
    }

    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|_| ApiError::internal("No se pudo crear carpeta de sesiones"))?;
        let tmp = parent.join(format!("{sid}.tmp"));
        tokio::fs::write(&tmp, data)
            .await
            .map_err(|_| ApiError::internal("No se pudo escribir sesión"))?;
        tokio::fs::rename(&tmp, &path)
            .await
            .map_err(|_| ApiError::internal("No se pudo guardar sesión"))?;
        prune_sessions(parent).await;
    }

    Ok(Json(json!({ "saved": true, "id": sid, "saved_at": now })))
}

async fn put_session(
    State(state): State<AppState>,
    jar: CookieJar,
    AxumPath(sid): AxumPath<String>,
    Json(doc): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    write_session(&state, &jar, sid, doc).await
}

async fn flush_session(
    State(state): State<AppState>,
    jar: CookieJar,
    AxumPath(sid): AxumPath<String>,
    Json(doc): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    write_session(&state, &jar, sid, doc).await
}

async fn delete_session(
    State(state): State<AppState>,
    jar: CookieJar,
    AxumPath(sid): AxumPath<String>,
) -> Result<Json<Value>, ApiError> {
    let user = current_session_user(&state, &jar).await?;
    let path = session_path(&state.config.data_dir, user.id, &sid)?;
    let _ = tokio::fs::remove_file(path).await;
    Ok(Json(json!({ "deleted": true })))
}
