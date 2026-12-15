use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use axum::{
    extract::{Path as AxumPath, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::{delete, get, patch, post},
    Json, Router,
};
use axum_extra::extract::CookieJar;
use chrono::{DateTime, Utc};
use regex::Regex;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{
    auth_extra::{current_session_user, has_perm, SessionUser},
    error::ApiError,
    state::AppState,
};

const FORMAT: &str = "stratagrid";
const FORMAT_VERSION: i32 = 1;
const MAX_SVG_BYTES: usize = 10 * 1024 * 1024;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_user_files))
        .route("/folders", get(list_folders))
        .route("/save", post(save_as_file))
        .route("/sgrid", post(save_sgrid_file))
        .route("/svg", post(save_svg_file))
        .route("/mkdir", post(create_folder))
        .route("/rename", patch(rename_item))
        .route("/raw/{category}/{*filepath}", get(get_raw_file))
        .route("/{category}/{*filepath}", delete(delete_user_file))
}

async fn need_write(state: &AppState, jar: &CookieJar) -> Result<SessionUser, ApiError> {
    let user = current_session_user(state, jar).await?;
    if state.config.read_only {
        return Err(ApiError::forbidden("Instancia en modo solo lectura (READ_ONLY=1)"));
    }
    if !has_perm(&user.role_permissions, "diagrams:write") {
        return Err(ApiError::forbidden(
            "Tu rol no tiene permiso para guardar, renombrar o eliminar archivos",
        ));
    }
    Ok(user)
}

fn category_folder(category: &str) -> Result<&'static str, ApiError> {
    match category {
        "mis_archivos" => Ok("Mis Archivos"),
        "diagrams" => Ok("diagrams"),
        "exports" => Ok("exports"),
        "sessions" => Ok("sessions"),
        _ => Err(ApiError::bad_request("Categoría inválida")),
    }
}

fn has_invalid_chars(s: &str) -> bool {
    s.chars().any(|c| {
        matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || (c as u32) < 32
    })
}

fn clean_name(name: &str, fallback: &str) -> String {
    let filtered: String = name
        .trim()
        .chars()
        .filter(|&c| {
            !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') && (c as u32) >= 32
        })
        .collect();
    let collapsed = filtered.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed.trim_matches(|c| c == ' ' || c == '.');
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." || trimmed.contains("..") {
        return fallback.to_string();
    }
    trimmed.chars().take(100).collect()
}

async fn cat_root(data_dir: &Path, user_id: i64, category: &str) -> Result<PathBuf, ApiError> {
    let folder = category_folder(category)?;
    let dir = data_dir.join(folder).join(user_id.to_string());
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|_| ApiError::internal("No se pudo preparar carpeta del usuario"))?;
    tokio::fs::canonicalize(&dir)
        .await
        .map_err(|_| ApiError::internal("No se pudo resolver carpeta del usuario"))
}

async fn resolve_rel(
    data_dir: &Path,
    user_id: i64,
    category: &str,
    rel_path: &str,
) -> Result<(PathBuf, PathBuf), ApiError> {
    let root = cat_root(data_dir, user_id, category).await?;
    let rel = rel_path.trim().trim_matches('/');
    if rel.is_empty() {
        return Ok((root.clone(), root));
    }
    let mut target = root.clone();
    for part in rel.split('/').filter(|p| !p.is_empty()) {
        if part == "." || part == ".." || has_invalid_chars(part) {
            return Err(ApiError::bad_request("Ruta inválida"));
        }
        target.push(part);
    }
    if !target.starts_with(&root) {
        return Err(ApiError::bad_request("Ruta fuera del espacio del usuario"));
    }
    Ok((root, target))
}

fn make_svg_responsive(svg_text: &str) -> String {
    let re_tag = Regex::new(r"(?is)<svg\b[^>]*>").unwrap();
    let Some(m) = re_tag.find(svg_text) else {
        return svg_text.to_string();
    };
    let tag = m.as_str();

    let extract_num = |attr: &str| -> Option<String> {
        let pat = format!(r#"(?i)\b{attr}\s*=\s*["']\s*([0-9]+(?:\.[0-9]+)?)(?:px)?\s*["']"#);
        let re = Regex::new(&pat).ok()?;
        re.captures(tag).map(|c| c[1].to_string())
    };
    let w = extract_num("width");
    let h = extract_num("height");
    let has_vb = Regex::new(r"(?i)\bviewBox\s*=").unwrap().is_match(tag);

    let re_wh = Regex::new(r#"(?i)\s+\b(?:width|height)\s*=\s*["'][^"']*["']"#).unwrap();
    let mut new_tag = re_wh.replace_all(tag, "").to_string();

    let mut extra = Vec::new();
    if !has_vb {
        if let (Some(wv), Some(hv)) = (w, h) {
            extra.push(format!(r#"viewBox="0 0 {wv} {hv}""#));
        }
    }
    if !Regex::new(r"(?i)\bpreserveAspectRatio\s*=").unwrap().is_match(&new_tag) {
        extra.push(r#"preserveAspectRatio="xMidYMid meet""#.to_string());
    }
    extra.push(r#"width="100%""#.to_string());

    let resp_css = "max-width:100%;height:auto;display:block;";
    let re_style = Regex::new(r#"(?i)\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')"#).unwrap();
    if let Some(caps) = re_style.captures(&new_tag) {
        let full = caps.get(0).unwrap();
        let existing = caps
            .get(1)
            .or_else(|| caps.get(2))
            .map(|m| m.as_str())
            .unwrap_or("")
            .trim()
            .trim_end_matches(';');
        let merged = if existing.contains("max-width:100%") && existing.contains("height:auto") {
            existing.to_string()
        } else if existing.is_empty() {
            resp_css.to_string()
        } else {
            format!("{existing};{resp_css}")
        };
        let safe_merged = merged.replace('"', "'");
        new_tag = format!(
            "{}style=\"{safe_merged}\"{}",
            &new_tag[..full.start()],
            &new_tag[full.end()..]
        );
    } else {
        extra.push(format!(r#"style="{resp_css}""#));
    }

    if !extra.is_empty() {
        let insert_at = new_tag.len() - if new_tag.ends_with("/>") { 2 } else { 1 };
        new_tag = format!(
            "{} {}{}",
            &new_tag[..insert_at],
            extra.join(" "),
            &new_tag[insert_at..]
        );
    }

    format!("{}{new_tag}{}", &svg_text[..m.start()], &svg_text[m.end()..])
}

async fn write_sgrid(target: &Path, doc: &Value) -> Result<String, ApiError> {
    let now = Utc::now().to_rfc3339();
    let env = json!({
        "format": FORMAT,
        "format_version": FORMAT_VERSION,
        "kind": "diagram",
        "saved_at": now,
        "document": doc,
    });
    let payload = serde_json::to_string_pretty(&env)
        .map_err(|_| ApiError::bad_request("Documento inválido"))?;
    let tmp = target.with_extension("sgrid.tmp");
    tokio::fs::write(&tmp, payload)
        .await
        .map_err(|_| ApiError::internal("No se pudo escribir archivo .sgrid"))?;
    tokio::fs::rename(&tmp, target)
        .await
        .map_err(|_| ApiError::internal("No se pudo guardar archivo .sgrid"))?;
    Ok(now)
}

async fn write_svg(target: &Path, svg_text: &str) -> Result<(), ApiError> {
    let clean = svg_text.trim();
    if !clean.to_ascii_lowercase().contains("<svg") {
        return Err(ApiError::bad_request("Contenido SVG inválido"));
    }
    if clean.len() > MAX_SVG_BYTES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "El archivo SVG supera el límite de 10 MB",
        ));
    }
    let responsive = make_svg_responsive(clean);
    let tmp = target.with_extension("svg.tmp");
    tokio::fs::write(&tmp, responsive)
        .await
        .map_err(|_| ApiError::internal("No se pudo escribir archivo .svg"))?;
    tokio::fs::rename(&tmp, target)
        .await
        .map_err(|_| ApiError::internal("No se pudo guardar archivo .svg"))?;
    Ok(())
}

// --- DTOs ---

#[derive(Deserialize)]
struct ListQuery {
    #[serde(default = "default_cat")]
    category: String,
    #[serde(default)]
    subpath: String,
    #[serde(default = "default_ext")]
    ext: String,
}
fn default_cat() -> String { "mis_archivos".into() }
fn default_ext() -> String { "all".into() }

#[derive(Deserialize)]
struct SaveAsBody {
    filename: String,
    #[serde(default = "default_svg_fmt")]
    format: String,
    #[serde(default)]
    subpath: String,
    document: Option<Value>,
    svg: Option<String>,
}
fn default_svg_fmt() -> String { "svg".into() }

#[derive(Deserialize)]
struct SaveSvgBody {
    #[serde(default = "default_title")]
    title: String,
    svg: String,
}
fn default_title() -> String { "diagrama".into() }

#[derive(Deserialize)]
struct MkdirBody {
    #[serde(default)]
    subpath: String,
    name: String,
}

#[derive(Deserialize)]
struct RenameBody {
    #[serde(default = "default_cat")]
    category: String,
    path: String,
    new_name: String,
}

#[derive(Deserialize)]
struct RawQuery {
    #[serde(default)]
    download: i32,
}

// --- Handlers ---

fn walk_folders(root: &Path, cur: &Path, depth: usize, out: &mut BTreeSet<String>) {
    if depth >= 4 {
        return;
    }
    let Ok(rd) = std::fs::read_dir(cur) else { return };
    for ent in rd.flatten() {
        let p = ent.path();
        if !p.is_dir() {
            continue;
        }
        let name = ent.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if let Ok(rel) = p.strip_prefix(root) {
            let rel_str = rel.to_string_lossy().replace('\\', "/");
            out.insert(rel_str);
            walk_folders(root, &p, depth + 1, out);
        }
    }
}

async fn list_folders(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Json<Value>, ApiError> {
    let user = current_session_user(&state, &jar).await?;
    let root = cat_root(&state.config.data_dir, user.id, "mis_archivos").await?;
    let folders: Vec<String> = tokio::task::spawn_blocking(move || {
        let mut set = BTreeSet::new();
        set.insert(String::new());
        walk_folders(&root, &root, 0, &mut set);
        set.into_iter().collect()
    })
    .await
    .map_err(|_| ApiError::internal("Error listando carpetas"))?;

    Ok(Json(json!({
        "root_label": "Mis Archivos",
        "folders": folders,
    })))
}

async fn list_user_files(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(q): Query<ListQuery>,
) -> Result<Json<Value>, ApiError> {
    let user = current_session_user(&state, &jar).await?;
    let (root, cur) = resolve_rel(&state.config.data_dir, user.id, &q.category, &q.subpath).await?;
    if !cur.exists() || !cur.is_dir() {
        return Err(ApiError::not_found("Carpeta no encontrada"));
    }

    let allowed: &[&str] = match q.ext.as_str() {
        "svg" => &[".svg"],
        "sgrid" => &[".sgrid", ".json"],
        _ => &[".svg", ".sgrid", ".json"],
    };

    let mut folders = Vec::new();
    let mut files = Vec::new();

    if let Ok(mut rd) = tokio::fs::read_dir(&cur).await {
        while let Ok(Some(ent)) = rd.next_entry().await {
            let name = ent.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            let p = ent.path();
            let Ok(meta) = ent.metadata().await else { continue };
            let rel = p
                .strip_prefix(&root)
                .map(|r| r.to_string_lossy().replace('\\', "/"))
                .unwrap_or_else(|_| name.clone());
            let mod_iso = meta
                .modified()
                .ok()
                .map(|t| DateTime::<Utc>::from(t).to_rfc3339())
                .unwrap_or_default();

            if meta.is_dir() && q.category == "mis_archivos" {
                folders.push(json!({
                    "name": name,
                    "path": rel,
                    "category": q.category,
                    "modified_at": mod_iso,
                }));
            } else if meta.is_file() {
                let ext = p
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|e| format!(".{}", e.to_ascii_lowercase()))
                    .unwrap_or_default();
                if allowed.contains(&ext.as_str()) {
                    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or(&name).to_string();
                    files.push((
                        mod_iso.clone(),
                        json!({
                            "name": name,
                            "stem": stem,
                            "ext": ext,
                            "path": rel,
                            "category": q.category,
                            "size": meta.len(),
                            "modified_at": mod_iso,
                            "raw_url": format!("/api/files/raw/{}/{rel}", q.category),
                        }),
                    ));
                }
            }
        }
    }

    folders.sort_by(|a, b| {
        a["name"].as_str().unwrap_or("").to_ascii_lowercase()
            .cmp(&b["name"].as_str().unwrap_or("").to_ascii_lowercase())
    });
    files.sort_by(|a, b| b.0.cmp(&a.0));
    let files_out: Vec<Value> = files.into_iter().map(|(_, v)| v).collect();

    let subpath_out = if cur == root {
        String::new()
    } else {
        cur.strip_prefix(&root)
            .map(|r| r.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default()
    };

    Ok(Json(json!({
        "user": user.username,
        "category": q.category,
        "subpath": subpath_out,
        "extensions": { "vector": ".svg", "native": ".sgrid", "legacy": ".json" },
        "folders": folders,
        "files": files_out,
    })))
}

async fn save_as_file(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<SaveAsBody>,
) -> Result<Json<Value>, ApiError> {
    let user = need_write(&state, &jar).await?;
    let (_, dest_dir) = resolve_rel(&state.config.data_dir, user.id, "mis_archivos", &body.subpath).await?;
    tokio::fs::create_dir_all(&dest_dir)
        .await
        .map_err(|_| ApiError::internal("No se pudo crear carpeta destino"))?;

    let re_ext = Regex::new(r"(?i)\.(svg|sgrid|json)$").unwrap();
    let raw_base = re_ext.replace(body.filename.trim(), "");
    let base_name = clean_name(&raw_base, "dibujo");

    let mut saved = Vec::new();
    if body.format == "svg" || body.format == "both" {
        let svg = body
            .svg
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| ApiError::bad_request("Falta el contenido SVG para guardar"))?;
        let t_svg = dest_dir.join(format!("{base_name}.svg"));
        write_svg(&t_svg, svg).await?;
        saved.push(format!("{base_name}.svg"));
    }
    if body.format == "sgrid" || body.format == "both" {
        let doc = body
            .document
            .as_ref()
            .ok_or_else(|| ApiError::bad_request("Faltan los datos del diagrama para guardar .sgrid"))?;
        let t_sgrid = dest_dir.join(format!("{base_name}.sgrid"));
        write_sgrid(&t_sgrid, doc).await?;
        saved.push(format!("{base_name}.sgrid"));
    }

    let sub = body.subpath.trim().trim_matches('/');
    let folder_label = if sub.is_empty() {
        "Mis Archivos".to_string()
    } else {
        format!("Mis Archivos/{sub}")
    };

    Ok(Json(json!({
        "saved": true,
        "folder": folder_label,
        "files": saved,
    })))
}

async fn save_sgrid_file(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(doc): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    let user = need_write(&state, &jar).await?;
    let raw = doc
        .get("title")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .or_else(|| doc.get("id").and_then(|v| v.as_str()))
        .unwrap_or("dibujo");
    let base_name = clean_name(raw, "dibujo");
    let root = cat_root(&state.config.data_dir, user.id, "mis_archivos").await?;
    let target = root.join(format!("{base_name}.sgrid"));
    let now = write_sgrid(&target, &doc).await?;
    Ok(Json(json!({
        "saved": true,
        "filename": format!("{base_name}.sgrid"),
        "category": "mis_archivos",
        "saved_at": now,
    })))
}

async fn save_svg_file(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<SaveSvgBody>,
) -> Result<Json<Value>, ApiError> {
    let user = need_write(&state, &jar).await?;
    let base_name = clean_name(&body.title, "diagrama");
    let root = cat_root(&state.config.data_dir, user.id, "mis_archivos").await?;
    let filename = format!("{base_name}.svg");
    write_svg(&root.join(&filename), &body.svg).await?;
    Ok(Json(json!({
        "saved": true,
        "filename": filename,
        "category": "mis_archivos",
        "raw_url": format!("/api/files/raw/mis_archivos/{filename}"),
    })))
}

async fn create_folder(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<MkdirBody>,
) -> Result<Json<Value>, ApiError> {
    let user = need_write(&state, &jar).await?;
    let (root, parent) = resolve_rel(&state.config.data_dir, user.id, "mis_archivos", &body.subpath).await?;
    if !parent.exists() || !parent.is_dir() {
        return Err(ApiError::not_found("Carpeta padre no encontrada"));
    }
    let folder_name = clean_name(&body.name, "");
    if folder_name.is_empty() {
        return Err(ApiError::bad_request("Nombre de carpeta inválido"));
    }
    let new_dir = parent.join(&folder_name);
    if !new_dir.starts_with(&root) {
        return Err(ApiError::bad_request("Ruta inválida"));
    }
    if new_dir.exists() {
        return Err(ApiError::conflict("Ya existe una carpeta con ese nombre"));
    }
    tokio::fs::create_dir(&new_dir)
        .await
        .map_err(|_| ApiError::internal("No se pudo crear la carpeta"))?;
    let rel = new_dir
        .strip_prefix(&root)
        .map(|r| r.to_string_lossy().replace('\\', "/"))
        .unwrap_or_else(|_| folder_name.clone());
    Ok(Json(json!({ "created": true, "name": folder_name, "path": rel })))
}

async fn rename_item(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<RenameBody>,
) -> Result<Json<Value>, ApiError> {
    let user = need_write(&state, &jar).await?;
    let (root, target) = resolve_rel(&state.config.data_dir, user.id, &body.category, &body.path).await?;
    if target == root || !target.exists() {
        return Err(ApiError::not_found("Archivo o carpeta no encontrado"));
    }

    let final_name = if target.is_file() {
        let ext = target
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| format!(".{}", e.to_ascii_lowercase()))
            .unwrap_or_default();
        let trimmed = body.new_name.trim();
        let stem_in = if !ext.is_empty() && trimmed.to_ascii_lowercase().ends_with(&ext) {
            &trimmed[..trimmed.len() - ext.len()]
        } else {
            trimmed
        };
        let clean_stem = clean_name(stem_in, "");
        if clean_stem.is_empty() {
            return Err(ApiError::bad_request("Nombre de archivo inválido"));
        }
        format!("{clean_stem}{ext}")
    } else {
        let name = clean_name(&body.new_name, "");
        if name.is_empty() {
            return Err(ApiError::bad_request("Nombre de carpeta inválido"));
        }
        name
    };

    let dest = target
        .parent()
        .ok_or_else(|| ApiError::bad_request("Ruta inválida"))?
        .join(&final_name);
    if !dest.starts_with(&root) {
        return Err(ApiError::bad_request("Ruta inválida"));
    }
    if dest != target && dest.exists() {
        return Err(ApiError::conflict(format!(
            "Ya existe '{final_name}' en esta carpeta"
        )));
    }

    tokio::fs::rename(&target, &dest)
        .await
        .map_err(|_| ApiError::internal("No se pudo renombrar el elemento"))?;

    let rel = dest
        .strip_prefix(&root)
        .map(|r| r.to_string_lossy().replace('\\', "/"))
        .unwrap_or_else(|_| final_name.clone());
    Ok(Json(json!({
        "renamed": true,
        "name": final_name,
        "path": rel,
        "category": body.category,
    })))
}

async fn get_raw_file(
    State(state): State<AppState>,
    jar: CookieJar,
    AxumPath((category, filepath)): AxumPath<(String, String)>,
    Query(q): Query<RawQuery>,
) -> Result<Response, ApiError> {
    let user = current_session_user(&state, &jar).await?;
    let (_, target) = resolve_rel(&state.config.data_dir, user.id, &category, &filepath).await?;
    if !target.exists() || !target.is_file() {
        return Err(ApiError::not_found("Archivo no encontrado"));
    }
    let bytes = tokio::fs::read(&target)
        .await
        .map_err(|_| ApiError::not_found("Archivo no encontrado"))?;

    let is_svg = target
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("svg"));
    let media = if is_svg { "image/svg+xml" } else { "application/json" };

    let mut headers = HeaderMap::new();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(media));
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, no-store, no-cache, must-revalidate"),
    );
    headers.insert(header::PRAGMA, HeaderValue::from_static("no-cache"));
    if q.download != 0 {
        let fname = target
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("archivo");
        if let Ok(val) = HeaderValue::from_str(&format!(r#"attachment; filename="{fname}""#)) {
            headers.insert(header::CONTENT_DISPOSITION, val);
        }
    }

    Ok((headers, bytes).into_response())
}

async fn delete_user_file(
    State(state): State<AppState>,
    jar: CookieJar,
    AxumPath((category, filepath)): AxumPath<(String, String)>,
) -> Result<Json<Value>, ApiError> {
    let user = need_write(&state, &jar).await?;
    let (root, target) = resolve_rel(&state.config.data_dir, user.id, &category, &filepath).await?;
    if target == root || !target.exists() {
        return Err(ApiError::not_found("Archivo o carpeta no encontrado"));
    }
    if target.is_dir() {
        tokio::fs::remove_dir(&target).await.map_err(|_| {
            ApiError::bad_request("La carpeta no está vacía; borra su contenido primero")
        })?;
        return Ok(Json(json!({ "deleted": true, "path": filepath, "kind": "folder" })));
    }
    tokio::fs::remove_file(&target)
        .await
        .map_err(|_| ApiError::internal("No se pudo eliminar el archivo"))?;
    Ok(Json(json!({ "deleted": true, "path": filepath, "kind": "file" })))
}
