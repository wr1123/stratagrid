use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use axum::{
    extract::{Path as AxumPath, State},
    routing::get,
    Json, Router,
};
use axum_extra::extract::CookieJar;
use regex::Regex;
use serde_json::{json, Value};

use crate::{
    auth_extra::{has_perm, optional_session_user},
    error::ApiError,
    state::AppState,
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_diagrams).post(save_diagram))
        .route("/{diagram_id}", get(load_diagram))
}

fn safe_slug(name: &str) -> String {
    let re = Regex::new(r"[^a-zA-Z0-9_-]+").unwrap();
    let slug = re
        .replace_all(&name.trim().to_ascii_lowercase(), "-")
        .trim_matches('-')
        .to_string();
    if slug.is_empty() {
        "diagram".into()
    } else {
        slug
    }
}

async fn user_dir(data_dir: &Path, user_id: i64) -> Result<PathBuf, ApiError> {
    let d = data_dir.join("diagrams").join(user_id.to_string());
    tokio::fs::create_dir_all(&d)
        .await
        .map_err(|_| ApiError::internal("No se pudo crear carpeta de diagramas"))?;
    Ok(d)
}

async fn list_diagrams(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Json<Value>, ApiError> {
    let user = optional_session_user(&state, &jar).await;
    if state.config.auth_required && user.is_none() {
        return Err(ApiError::unauthorized("Autenticación requerida"));
    }

    let base = match user {
        Some(u) => user_dir(&state.config.data_dir, u.id).await?,
        None => state.config.data_dir.clone(),
    };

    let mut entries = Vec::new();
    if let Ok(mut rd) = tokio::fs::read_dir(&base).await {
        while let Ok(Some(ent)) = rd.next_entry().await {
            let path = ent.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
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
            if let Ok(raw) = tokio::fs::read_to_string(&path).await {
                if let Ok(doc) = serde_json::from_str::<Value>(&raw) {
                    let stem = path
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("diagram")
                        .to_string();
                    let title = doc
                        .get("title")
                        .and_then(|v| v.as_str())
                        .unwrap_or(&stem)
                        .to_string();
                    let nodes = doc
                        .get("nodes")
                        .and_then(|v| v.as_array())
                        .map(|a| a.len())
                        .unwrap_or(0);
                    let edges = doc
                        .get("edges")
                        .and_then(|v| v.as_array())
                        .map(|a| a.len())
                        .unwrap_or(0);
                    entries.push((
                        mtime,
                        json!({
                            "id": stem,
                            "title": title,
                            "nodes": nodes,
                            "edges": edges,
                        }),
                    ));
                }
            }
        }
    }

    entries.sort_by_key(|a| std::cmp::Reverse(a.0));
    let diagrams: Vec<Value> = entries.into_iter().map(|(_, v)| v).collect();
    Ok(Json(json!({ "diagrams": diagrams })))
}

async fn save_diagram(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(mut doc): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    let user = optional_session_user(&state, &jar).await;
    if state.config.auth_required && user.is_none() {
        return Err(ApiError::unauthorized("Autenticación requerida"));
    }
    if state.config.read_only {
        return Err(ApiError::forbidden("Instancia en modo solo lectura (READ_ONLY=1)"));
    }
    if let Some(ref u) = user {
        if !has_perm(&u.role_permissions, "diagrams:write") {
            return Err(ApiError::forbidden("Tu rol no tiene permiso para guardar diagramas"));
        }
    }

    let raw_id = doc
        .get("id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .or_else(|| doc.get("title").and_then(|v| v.as_str()))
        .unwrap_or("diagram");
    let slug = safe_slug(raw_id);
    if let Some(obj) = doc.as_object_mut() {
        obj.insert("id".into(), json!(slug));
    }

    let base = match user {
        Some(u) => user_dir(&state.config.data_dir, u.id).await?,
        None => {
            tokio::fs::create_dir_all(&state.config.data_dir)
                .await
                .map_err(|_| ApiError::internal("No se pudo crear carpeta data"))?;
            state.config.data_dir.clone()
        }
    };

    let target = base.join(format!("{slug}.json"));
    let tmp = base.join(format!("{slug}.tmp"));
    let payload = serde_json::to_string_pretty(&doc)
        .map_err(|_| ApiError::bad_request("Documento JSON inválido"))?;

    tokio::fs::write(&tmp, payload)
        .await
        .map_err(|_| ApiError::internal("No se pudo escribir el diagrama"))?;
    tokio::fs::rename(&tmp, &target)
        .await
        .map_err(|_| ApiError::internal("No se pudo guardar el diagrama"))?;

    Ok(Json(json!({ "saved": true, "id": slug })))
}

async fn load_diagram(
    State(state): State<AppState>,
    jar: CookieJar,
    AxumPath(diagram_id): AxumPath<String>,
) -> Result<Json<Value>, ApiError> {
    let user = optional_session_user(&state, &jar).await;
    let slug = safe_slug(&diagram_id);

    let mut candidates = Vec::new();
    if let Some(u) = user {
        candidates.push(
            state
                .config
                .data_dir
                .join("diagrams")
                .join(u.id.to_string())
                .join(format!("{slug}.json")),
        );
    }
    candidates.push(state.config.data_dir.join(format!("{slug}.json")));

    for target in candidates {
        if let Ok(raw) = tokio::fs::read_to_string(&target).await {
            let doc: Value = serde_json::from_str(&raw)
                .map_err(|_| ApiError::internal("Archivo de diagrama corrupto"))?;
            return Ok(Json(doc));
        }
    }

    Err(ApiError::not_found("Diagrama no encontrado"))
}
