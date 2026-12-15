use std::collections::BTreeSet;
use std::time::{SystemTime, UNIX_EPOCH};

use axum::{
    extract::{Path as AxumPath, Query, State},
    http::{header, StatusCode},
    response::{IntoResponse, Redirect, Response},
    routing::{get, patch, post},
    Json, Router,
};
use axum_extra::extract::CookieJar;
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use chrono::{Duration, Utc};
use rand::Rng;
use regex::Regex;
use scrypt::{scrypt, Params};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::{
    config::COOKIE_NAME,
    db::{format_sqlite_utc, parse_sqlite_utc},
    email::{build_email_html, deliver_email, html_escape, send_email_change_notice, send_verification_email},
    error::ApiError,
    state::AppState,
};

const MIN_PASSWORD: usize = 8;
const MAX_AVATAR_BYTES: usize = 512 * 1024;
const MAX_AVATAR_DATAURL: usize = 750 * 1024;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/register", post(register))
        .route("/verify-email", get(verify_email))
        .route("/verify-code", post(verify_code))
        .route("/resend-verification", post(resend_verification))
        .route("/admin/roles", get(admin_list_roles).post(admin_create_role))
        .route("/admin/users", get(admin_list_users).post(admin_create_user))
        .route("/admin/users/{user_id}", patch(admin_patch_user).delete(admin_delete_user))
        .route("/avatar", post(update_avatar))
        .route("/avatars/{filename}", get(get_avatar_file))
        .route("/feedback", post(send_feedback))
}

// --- Helpers internos ---

#[derive(sqlx::FromRow)]
pub struct SessionUser {
    pub id: i64,
    pub username: String,
    pub display_name: String,
    pub email: String,
    pub role_name: String,
    pub role_permissions: String,
}

fn sha256_hex(input: &str) -> String {
    hex::encode(Sha256::digest(input.as_bytes()))
}

fn random_urlsafe(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    rand::thread_rng().fill(&mut buf[..]);
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(buf)
}

fn random_6digit_code() -> String {
    let n: u32 = rand::thread_rng().gen_range(0..1_000_000);
    format!("{n:06}")
}

async fn hash_password(password: String) -> Result<String, ApiError> {
    tokio::task::spawn_blocking(move || {
        let mut salt = [0u8; 16];
        rand::thread_rng().fill(&mut salt);
        let params = Params::new(14, 8, 1, 32).map_err(|_| ApiError::internal("scrypt params"))?;
        let mut dk = [0u8; 32];
        scrypt(password.as_bytes(), &salt, &params, &mut dk)
            .map_err(|_| ApiError::internal("Error generando hash"))?;
        Ok(format!("scrypt$16384$8$1${}${}", B64.encode(salt), B64.encode(dk)))
    })
    .await
    .map_err(|_| ApiError::internal("Error interno"))?
}

fn parse_perms(raw: &str) -> Vec<String> {
    serde_json::from_str::<Vec<String>>(raw).unwrap_or_default()
}


pub fn has_perm(perms_raw: &str, perm: &str) -> bool {
    let perms = parse_perms(perms_raw);
    perms.iter().any(|p| p == "*" || p == perm)
}

pub async fn optional_session_user(state: &AppState, jar: &CookieJar) -> Option<SessionUser> {
    current_session_user(state, jar).await.ok()
}

fn is_admin_perms(raw: &str) -> bool {
    parse_perms(raw).iter().any(|p| p == "*")
}

fn is_valid_email(email: &str) -> bool {
    let re = Regex::new(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$").unwrap();
    email.len() <= 160 && re.is_match(email)
}

pub async fn current_session_user(state: &AppState, jar: &CookieJar) -> Result<SessionUser, ApiError> {
    let token = jar
        .get(COOKIE_NAME)
        .map(|c| c.value().to_string())
        .ok_or_else(|| ApiError::unauthorized("Autenticación requerida"))?;
    let th = sha256_hex(&token);

    let row: Option<(i64, String, String, String, String, String, String)> = sqlx::query_as(
        "SELECT u.id, u.username, u.display_name, u.email, r.name, r.permissions, s.expires_at
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
         JOIN roles r ON r.id = u.role_id
         WHERE s.token = ? AND u.is_active = 1",
    )
    .bind(th)
    .fetch_optional(&state.db)
    .await?;

    let Some((id, username, display_name, email, role_name, role_permissions, exp_raw)) = row else {
        return Err(ApiError::unauthorized("Autenticación requerida"));
    };
    if let Some(exp) = parse_sqlite_utc(&exp_raw) {
        if exp < Utc::now() {
            return Err(ApiError::unauthorized("Sesión expirada"));
        }
    }
    Ok(SessionUser {
        id,
        username,
        display_name,
        email,
        role_name,
        role_permissions,
    })
}

async fn require_admin(state: &AppState, jar: &CookieJar) -> Result<SessionUser, ApiError> {
    let u = current_session_user(state, jar).await?;
    if !is_admin_perms(&u.role_permissions) {
        return Err(ApiError::forbidden("Requiere permisos de administrador"));
    }
    Ok(u)
}

async fn other_active_admins(state: &AppState, exclude_user_id: i64) -> Result<bool, ApiError> {
    let rows: Vec<(String,)> = sqlx::query_as(
        "SELECT r.permissions FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.is_active = 1 AND u.id != ?",
    )
    .bind(exclude_user_id)
    .fetch_all(&state.db)
    .await?;
    Ok(rows.iter().any(|(p,)| is_admin_perms(p)))
}

// --- DTOs ---

#[derive(Deserialize)]
struct RegisterBody {
    username: String,
    email: String,
    password: String,
    #[serde(default)]
    display_name: String,
}

#[derive(Deserialize)]
struct VerifyEmailQuery {
    #[serde(default)]
    token: String,
}

#[derive(Deserialize)]
struct VerifyCodeBody {
    identifier: String,
    code: String,
}

#[derive(Deserialize)]
struct ResendBody {
    identifier: String,
}

#[derive(Deserialize)]
struct RoleCreateBody {
    name: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    permissions: Vec<String>,
}

#[derive(Deserialize)]
struct UserCreateBody {
    username: String,
    password: String,
    #[serde(default)]
    display_name: String,
    #[serde(default)]
    email: String,
    #[serde(default = "default_viewer")]
    role_name: String,
}
fn default_viewer() -> String {
    "viewer".into()
}

#[derive(Deserialize)]
struct UserPatchBody {
    role_name: Option<String>,
    is_active: Option<bool>,
    password: Option<String>,
    email: Option<String>,
    email_action: Option<String>,
}

#[derive(Deserialize)]
struct AvatarBody {
    #[serde(default)]
    data_url: String,
}

#[derive(Deserialize)]
struct FeedbackBody {
    #[serde(default)]
    categories: Vec<String>,
    #[serde(default)]
    message: String,
}

#[derive(Serialize, sqlx::FromRow)]
struct RoleRow {
    id: i64,
    name: String,
    description: String,
    permissions: String,
    is_system: bool,
}

#[derive(sqlx::FromRow)]
struct UserAdminRow {
    id: i64,
    username: String,
    display_name: String,
    avatar_url: String,
    email: String,
    email_verified: bool,
    role_name: String,
    is_active: bool,
}

impl UserAdminRow {
    fn to_json(&self) -> Value {
        json!({
            "id": self.id,
            "username": self.username,
            "display_name": self.display_name,
            "avatar_url": self.avatar_url,
            "email": self.email,
            "email_verified": self.email_verified,
            "role": self.role_name,
            "is_active": self.is_active,
        })
    }
}

// --- Registro y Verificación ---

async fn register(
    State(state): State<AppState>,
    Json(body): Json<RegisterBody>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    if !state.config.allow_public_signup {
        return Err(ApiError::forbidden("El registro público está deshabilitado"));
    }
    let uname = body.username.trim();
    let email = body.email.trim().to_ascii_lowercase();
    let re_u = Regex::new(r"^[A-Za-z0-9._-]{3,32}$").unwrap();
    if !re_u.is_match(uname) {
        return Err(ApiError::bad_request("Usuario inválido (3–32 caracteres: letras, números, . _ -)"));
    }
    if !is_valid_email(&email) {
        return Err(ApiError::bad_request("Correo electrónico inválido"));
    }
    if body.password.len() < MIN_PASSWORD {
        return Err(ApiError::bad_request(format!(
            "La contraseña debe tener al menos {MIN_PASSWORD} caracteres"
        )));
    }

    let dup_u: Option<(i64,)> =
        sqlx::query_as("SELECT id FROM users WHERE lower(username) = lower(?)")
            .bind(uname)
            .fetch_optional(&state.db)
            .await?;
    if dup_u.is_some() {
        return Err(ApiError::conflict("Ese usuario ya existe"));
    }
    let dup_e: Option<(i64,)> =
        sqlx::query_as("SELECT id FROM users WHERE lower(email) = lower(?)")
            .bind(&email)
            .fetch_optional(&state.db)
            .await?;
    if dup_e.is_some() {
        return Err(ApiError::conflict("Ese correo electrónico ya está registrado"));
    }

    let target_role = if state.config.signup_role.is_empty() || state.config.signup_role == "admin" {
        "editor"
    } else {
        state.config.signup_role.as_str()
    };
    let role_id: Option<i64> = sqlx::query_scalar("SELECT id FROM roles WHERE name = ?")
        .bind(target_role)
        .fetch_optional(&state.db)
        .await?;
    let role_id = role_id.ok_or_else(|| ApiError::service_unavailable("Rol de registro no disponible"))?;

    let raw_token = random_urlsafe(32);
    let code = random_6digit_code();
    let now = Utc::now();
    let pw_hash = hash_password(body.password).await?;
    let disp: String = body.display_name.trim().chars().take(80).collect();

    sqlx::query(
        "INSERT INTO users (username, display_name, password_hash, role_id, is_active, created_at, email, email_verified,
                            verify_token_hash, verify_expires_at, verify_code_hash, verify_code_expires_at,
                            verify_attempts, verify_activates, avatar_url)
         VALUES (?, ?, ?, ?, 0, ?, ?, 0, ?, ?, ?, ?, 0, 1, '')",
    )
    .bind(uname)
    .bind(disp)
    .bind(pw_hash)
    .bind(role_id)
    .bind(format_sqlite_utc(now))
    .bind(&email)
    .bind(sha256_hex(&raw_token))
    .bind(format_sqlite_utc(now + Duration::hours(24)))
    .bind(sha256_hex(&code))
    .bind(format_sqlite_utc(now + Duration::minutes(15)))
    .execute(&state.db)
    .await?;

    let verify_url = format!("{}/api/auth/verify-email?token={raw_token}", state.config.public_base_url);
    send_verification_email(&state.config, &email, uname, &verify_url, &code)
        .await
        .map_err(|e| {
            tracing::error!("SMTP error en register: {e}");
            ApiError::bad_gateway("No se pudo enviar el correo de verificación")
        })?;

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "pending_verification": true,
            "email": email,
            "message": "Cuenta creada. Revisa tu correo para verificar y activar tu cuenta."
        })),
    ))
}

async fn verify_email(State(state): State<AppState>, Query(q): Query<VerifyEmailQuery>) -> Redirect {
    let t = q.token.trim();
    if t.is_empty() {
        return Redirect::to("/login?verified=0");
    }
    let th = sha256_hex(t);
    let row: Option<(i64, Option<String>, bool)> = sqlx::query_as(
        "SELECT id, verify_expires_at, verify_activates FROM users WHERE verify_token_hash = ?",
    )
    .bind(th)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let Some((uid, exp_raw, activates)) = row else {
        return Redirect::to("/login?verified=expired");
    };
    let valid_exp = exp_raw
        .as_deref()
        .and_then(parse_sqlite_utc)
        .map(|dt| dt >= Utc::now())
        .unwrap_or(false);
    if !valid_exp {
        return Redirect::to("/login?verified=expired");
    }

    let _ = sqlx::query(
        "UPDATE users SET email_verified = 1, is_active = CASE WHEN ? THEN 1 ELSE is_active END,
         verify_token_hash = '', verify_expires_at = NULL, verify_code_hash = '', verify_code_expires_at = NULL,
         verify_attempts = 0, verify_activates = 0 WHERE id = ?",
    )
    .bind(activates)
    .bind(uid)
    .execute(&state.db)
    .await;

    Redirect::to("/login?verified=1")
}

async fn verify_code(
    State(state): State<AppState>,
    Json(body): Json<VerifyCodeBody>,
) -> Result<Json<Value>, ApiError> {
    let ident = body.identifier.trim().to_ascii_lowercase();
    let code = body.code.trim();
    if ident.is_empty() || code.len() != 6 || !code.chars().all(|c| c.is_ascii_digit()) {
        return Err(ApiError::bad_request("Código inválido (debe ser de 6 dígitos)"));
    }

    let row: Option<(i64, String, Option<String>, i64, bool)> = sqlx::query_as(
        "SELECT id, verify_code_hash, verify_code_expires_at, verify_attempts, verify_activates
         FROM users WHERE (lower(username) = ? OR lower(email) = ?) AND email_verified = 0",
    )
    .bind(&ident)
    .bind(&ident)
    .fetch_optional(&state.db)
    .await?;

    let Some((uid, stored_hash, exp_raw, attempts, activates)) = row else {
        return Err(ApiError::bad_request("Código inválido o cuenta ya verificada"));
    };
    if attempts >= 5 {
        return Err(ApiError::too_many_requests("Demasiados intentos. Solicita un nuevo código."));
    }
    let valid_exp = exp_raw
        .as_deref()
        .and_then(parse_sqlite_utc)
        .map(|dt| dt >= Utc::now())
        .unwrap_or(false);
    if !valid_exp || stored_hash != sha256_hex(code) {
        sqlx::query("UPDATE users SET verify_attempts = verify_attempts + 1 WHERE id = ?")
            .bind(uid)
            .execute(&state.db)
            .await?;
        return Err(ApiError::bad_request("Código incorrecto o expirado"));
    }

    sqlx::query(
        "UPDATE users SET email_verified = 1, is_active = CASE WHEN ? THEN 1 ELSE is_active END,
         verify_token_hash = '', verify_expires_at = NULL, verify_code_hash = '', verify_code_expires_at = NULL,
         verify_attempts = 0, verify_activates = 0 WHERE id = ?",
    )
    .bind(activates)
    .bind(uid)
    .execute(&state.db)
    .await?;

    Ok(Json(json!({
        "ok": true,
        "message": "✓ Correo verificado. Ya puedes iniciar sesión."
    })))
}

async fn resend_verification(
    State(state): State<AppState>,
    Json(body): Json<ResendBody>,
) -> Result<Json<Value>, ApiError> {
    let ident = body.identifier.trim().to_ascii_lowercase();
    if ident.is_empty() {
        return Err(ApiError::bad_request("Indica tu usuario o correo electrónico"));
    }

    let row: Option<(i64, String, String)> = sqlx::query_as(
        "SELECT id, username, email FROM users
         WHERE (lower(username) = ? OR lower(email) = ?) AND email_verified = 0 AND email != ''",
    )
    .bind(&ident)
    .bind(&ident)
    .fetch_optional(&state.db)
    .await?;

    if let Some((uid, username, email)) = row {
        let raw_token = random_urlsafe(32);
        let code = random_6digit_code();
        let now = Utc::now();
        sqlx::query(
            "UPDATE users SET verify_token_hash = ?, verify_expires_at = ?,
             verify_code_hash = ?, verify_code_expires_at = ?, verify_attempts = 0 WHERE id = ?",
        )
        .bind(sha256_hex(&raw_token))
        .bind(format_sqlite_utc(now + Duration::hours(24)))
        .bind(sha256_hex(&code))
        .bind(format_sqlite_utc(now + Duration::minutes(15)))
        .bind(uid)
        .execute(&state.db)
        .await?;

        let verify_url = format!("{}/api/auth/verify-email?token={raw_token}", state.config.public_base_url);
        send_verification_email(&state.config, &email, &username, &verify_url, &code)
            .await
            .map_err(|_| ApiError::bad_gateway("No se pudo reenviar el correo de verificación"))?;
    }

    Ok(Json(json!({
        "ok": true,
        "retry_after": 60,
        "message": "Si la cuenta existe y está pendiente, enviamos un nuevo código y enlace."
    })))
}

// --- Panel Admin (Roles y Usuarios) ---

async fn admin_list_roles(State(state): State<AppState>, jar: CookieJar) -> Result<Json<Value>, ApiError> {
    require_admin(&state, &jar).await?;
    let rows: Vec<RoleRow> =
        sqlx::query_as("SELECT id, name, description, permissions, is_system FROM roles ORDER BY id")
            .fetch_all(&state.db)
            .await?;
    let roles: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            json!({
                "id": r.id,
                "name": r.name,
                "description": r.description,
                "permissions": parse_perms(&r.permissions),
                "is_system": r.is_system,
            })
        })
        .collect();
    Ok(Json(json!({ "roles": roles })))
}

async fn admin_create_role(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<RoleCreateBody>,
) -> Result<Json<Value>, ApiError> {
    require_admin(&state, &jar).await?;
    let name = body.name.trim().to_ascii_lowercase();
    let re = Regex::new(r"^[a-z0-9_-]{2,32}$").unwrap();
    if !re.is_match(&name) {
        return Err(ApiError::bad_request("Nombre de rol inválido (2-32 caracteres: a-z, 0-9, _ -)"));
    }
    let exists: Option<i64> = sqlx::query_scalar("SELECT id FROM roles WHERE name = ?")
        .bind(&name)
        .fetch_optional(&state.db)
        .await?;
    if exists.is_some() {
        return Err(ApiError::bad_request("Ese rol ya existe"));
    }
    let perms: Vec<String> = body
        .permissions
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    if perms.iter().any(|p| p == "*") {
        return Err(ApiError::bad_request("El permiso '*' está reservado al rol admin"));
    }
    let perms_json = serde_json::to_string(&perms).unwrap_or_else(|_| "[]".into());
    let desc = body.description.trim().to_string();
    let res = sqlx::query(
        "INSERT INTO roles (name, description, permissions, is_system) VALUES (?, ?, ?, 0)",
    )
    .bind(&name)
    .bind(&desc)
    .bind(&perms_json)
    .execute(&state.db)
    .await?;

    Ok(Json(json!({
        "role": {
            "id": res.last_insert_rowid(),
            "name": name,
            "description": desc,
            "permissions": perms,
            "is_system": false
        }
    })))
}

async fn admin_list_users(State(state): State<AppState>, jar: CookieJar) -> Result<Json<Value>, ApiError> {
    require_admin(&state, &jar).await?;
    let rows: Vec<UserAdminRow> = sqlx::query_as(
        "SELECT u.id, u.username, u.display_name, u.avatar_url, u.email, u.email_verified, r.name AS role_name, u.is_active
         FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.id",
    )
    .fetch_all(&state.db)
    .await?;
    let users: Vec<Value> = rows.iter().map(UserAdminRow::to_json).collect();
    Ok(Json(json!({ "users": users })))
}

async fn admin_create_user(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<UserCreateBody>,
) -> Result<Json<Value>, ApiError> {
    require_admin(&state, &jar).await?;
    let username = body.username.trim().to_ascii_lowercase();
    let re_u = Regex::new(r"^[a-z0-9_.@-]{3,64}$").unwrap();
    if !re_u.is_match(&username) {
        return Err(ApiError::bad_request("Usuario inválido (3-64 caracteres: a-z, 0-9, _ . @ -)"));
    }
    if body.password.len() < MIN_PASSWORD || body.password.len() > 128 {
        return Err(ApiError::bad_request("La contraseña debe tener entre 8 y 128 caracteres"));
    }
    let display_name = body.display_name.trim().to_string();
    if display_name.chars().count() < 2 || display_name.chars().count() > 80 {
        return Err(ApiError::bad_request("El nombre completo es obligatorio (2-80 caracteres)"));
    }
    let email = body.email.trim().to_ascii_lowercase();
    if email.is_empty() {
        return Err(ApiError::bad_request("El correo electrónico es obligatorio"));
    }
    if !is_valid_email(&email) {
        return Err(ApiError::bad_request("Correo electrónico inválido"));
    }

    if sqlx::query_scalar::<_, i64>("SELECT id FROM users WHERE lower(username) = ?")
        .bind(&username)
        .fetch_optional(&state.db)
        .await?
        .is_some()
    {
        return Err(ApiError::bad_request("Ese usuario ya existe"));
    }
    if sqlx::query_scalar::<_, i64>("SELECT id FROM users WHERE lower(email) = ?")
        .bind(&email)
        .fetch_optional(&state.db)
        .await?
        .is_some()
    {
        return Err(ApiError::bad_request("Ese correo ya está registrado por otro usuario"));
    }

    let role_name = body.role_name.trim().to_ascii_lowercase();
    let role_id: Option<i64> = sqlx::query_scalar("SELECT id FROM roles WHERE name = ?")
        .bind(&role_name)
        .fetch_optional(&state.db)
        .await?;
    let role_id = role_id.ok_or_else(|| ApiError::bad_request("El rol indicado no existe"))?;

    let pw_hash = hash_password(body.password).await?;
    let res = sqlx::query(
        "INSERT INTO users (username, display_name, email, email_verified, password_hash, role_id, is_active, created_at,
                            verify_token_hash, verify_code_hash, verify_attempts, verify_activates, avatar_url)
         VALUES (?, ?, ?, 1, ?, ?, 1, ?, '', '', 0, 0, '')",
    )
    .bind(&username)
    .bind(&display_name)
    .bind(&email)
    .bind(pw_hash)
    .bind(role_id)
    .bind(format_sqlite_utc(Utc::now()))
    .execute(&state.db)
    .await?;

    let row = UserAdminRow {
        id: res.last_insert_rowid(),
        username,
        display_name,
        avatar_url: String::new(),
        email,
        email_verified: true,
        role_name,
        is_active: true,
    };
    Ok(Json(json!({ "user": row.to_json() })))
}

async fn admin_patch_user(
    State(state): State<AppState>,
    jar: CookieJar,
    AxumPath(user_id): AxumPath<i64>,
    Json(body): Json<UserPatchBody>,
) -> Result<Json<Value>, ApiError> {
    require_admin(&state, &jar).await?;

    let current: Option<(i64, String, String, bool)> = sqlx::query_as(
        "SELECT u.id, u.username, r.permissions, u.is_active
         FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?",
    )
    .bind(user_id)
    .fetch_optional(&state.db)
    .await?;
    let Some((_, uname, cur_perms, _)) = current else {
        return Err(ApiError::not_found("Usuario no encontrado"));
    };

    let new_role = if let Some(ref rname) = body.role_name {
        let r: Option<(i64, String)> =
            sqlx::query_as("SELECT id, permissions FROM roles WHERE name = ?")
                .bind(rname.trim().to_ascii_lowercase())
                .fetch_optional(&state.db)
                .await?;
        Some(r.ok_or_else(|| ApiError::bad_request("El rol indicado no existe"))?)
    } else {
        None
    };

    if let Some(ref pw) = body.password {
        if pw.len() < MIN_PASSWORD {
            return Err(ApiError::bad_request(format!(
                "Contraseña mínimo {MIN_PASSWORD} caracteres"
            )));
        }
    }

    let was_admin = is_admin_perms(&cur_perms);
    let mut stays_admin = match &new_role {
        Some((_, p)) => is_admin_perms(p),
        None => was_admin,
    };
    if body.is_active == Some(false) {
        stays_admin = false;
    }
    if was_admin && !stays_admin && !other_active_admins(&state, user_id).await? {
        return Err(ApiError::bad_request(
            "No puedes dejar el sistema sin un administrador activo",
        ));
    }

    if let Some((rid, _)) = new_role {
        sqlx::query("UPDATE users SET role_id = ? WHERE id = ?")
            .bind(rid)
            .bind(user_id)
            .execute(&state.db)
            .await?;
    }
    if let Some(active) = body.is_active {
        sqlx::query("UPDATE users SET is_active = ? WHERE id = ?")
            .bind(active)
            .bind(user_id)
            .execute(&state.db)
            .await?;
    }
    if let Some(pw) = body.password.clone().filter(|s| !s.is_empty()) {
        let h = hash_password(pw).await?;
        sqlx::query("UPDATE users SET password_hash = ? WHERE id = ?")
            .bind(h)
            .bind(user_id)
            .execute(&state.db)
            .await?;
    }

    let mut mail_warning: Option<&'static str> = None;
    if let Some(ref raw_email) = body.email {
        let clean = raw_email.trim().to_ascii_lowercase();
        if !clean.is_empty() {
            if !is_valid_email(&clean) {
                return Err(ApiError::bad_request("Correo electrónico inválido"));
            }
            if sqlx::query_scalar::<_, i64>(
                "SELECT id FROM users WHERE lower(email) = ? AND id != ?",
            )
            .bind(&clean)
            .bind(user_id)
            .fetch_optional(&state.db)
            .await?
            .is_some()
            {
                return Err(ApiError::bad_request("Ese correo ya está en uso por otro usuario"));
            }
        }

        let action = body.email_action.as_deref().unwrap_or("none").trim().to_ascii_lowercase();
        if clean.is_empty() || action == "none" {
            sqlx::query(
                "UPDATE users SET email = ?, email_verified = 1, verify_token_hash = '', verify_expires_at = NULL,
                 verify_code_hash = '', verify_code_expires_at = NULL, verify_attempts = 0, verify_activates = 0 WHERE id = ?",
            )
            .bind(&clean)
            .bind(user_id)
            .execute(&state.db)
            .await?;
        } else if action == "verify" {
            let raw_token = random_urlsafe(32);
            let code = random_6digit_code();
            let now = Utc::now();
            sqlx::query(
                "UPDATE users SET email = ?, email_verified = 0, verify_token_hash = ?, verify_expires_at = ?,
                 verify_code_hash = ?, verify_code_expires_at = ?, verify_attempts = 0, verify_activates = 0 WHERE id = ?",
            )
            .bind(&clean)
            .bind(sha256_hex(&raw_token))
            .bind(format_sqlite_utc(now + Duration::hours(24)))
            .bind(sha256_hex(&code))
            .bind(format_sqlite_utc(now + Duration::minutes(15)))
            .bind(user_id)
            .execute(&state.db)
            .await?;

            let verify_url = format!("{}/api/auth/verify-email?token={raw_token}", state.config.public_base_url);
            if send_verification_email(&state.config, &clean, &uname, &verify_url, &code).await.is_err() {
                mail_warning = Some("Correo guardado, pero falló el envío SMTP de validación");
            }
        } else if action == "notify" {
            sqlx::query(
                "UPDATE users SET email = ?, email_verified = 1, verify_token_hash = '', verify_expires_at = NULL WHERE id = ?",
            )
            .bind(&clean)
            .bind(user_id)
            .execute(&state.db)
            .await?;
            if send_email_change_notice(&state.config, &clean, &uname).await.is_err() {
                mail_warning = Some("Correo guardado, pero falló el envío SMTP de notificación");
            }
        }
    }

    if body.is_active == Some(false) || body.password.as_deref().is_some_and(|p| !p.is_empty()) {
        sqlx::query("DELETE FROM user_sessions WHERE user_id = ?")
            .bind(user_id)
            .execute(&state.db)
            .await?;
    }

    let updated: UserAdminRow = sqlx::query_as(
        "SELECT u.id, u.username, u.display_name, u.avatar_url, u.email, u.email_verified, r.name AS role_name, u.is_active
         FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?",
    )
    .bind(user_id)
    .fetch_one(&state.db)
    .await?;

    let mut out = json!({ "user": updated.to_json() });
    if let Some(w) = mail_warning {
        out["warning"] = json!(w);
    }
    Ok(Json(out))
}

async fn admin_delete_user(
    State(state): State<AppState>,
    jar: CookieJar,
    AxumPath(user_id): AxumPath<i64>,
) -> Result<Json<Value>, ApiError> {
    require_admin(&state, &jar).await?;
    let row: Option<(String,)> = sqlx::query_as(
        "SELECT r.permissions FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?",
    )
    .bind(user_id)
    .fetch_optional(&state.db)
    .await?;
    let Some((perms,)) = row else {
        return Err(ApiError::not_found("Usuario no encontrado"));
    };
    if is_admin_perms(&perms) && !other_active_admins(&state, user_id).await? {
        return Err(ApiError::bad_request("No puedes eliminar el último administrador activo"));
    }

    sqlx::query("DELETE FROM user_sessions WHERE user_id = ?").bind(user_id).execute(&state.db).await?;
    sqlx::query("DELETE FROM users WHERE id = ?").bind(user_id).execute(&state.db).await?;

    for sub in ["diagrams", "sessions"] {
        let _ = tokio::fs::remove_dir_all(state.config.data_dir.join(sub).join(user_id.to_string())).await;
    }
    delete_avatar_files(&state.config.data_dir, user_id).await;

    Ok(Json(json!({ "deleted": true, "id": user_id })))
}

// --- Avatares ---

async fn delete_avatar_files(data_dir: &std::path::Path, user_id: i64) {
    let dir = data_dir.join("avatars");
    for ext in ["png", "jpg", "webp"] {
        let _ = tokio::fs::remove_file(dir.join(format!("{user_id}.{ext}"))).await;
    }
}

async fn update_avatar(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<AvatarBody>,
) -> Result<Json<Value>, ApiError> {
    let user = current_session_user(&state, &jar).await?;
    let raw = body.data_url.trim();

    if raw.is_empty() {
        delete_avatar_files(&state.config.data_dir, user.id).await;
        sqlx::query("UPDATE users SET avatar_url = '' WHERE id = ?")
            .bind(user.id)
            .execute(&state.db)
            .await?;
        return Ok(Json(json!({ "ok": true, "avatar_url": "" })));
    }
    if raw.len() > MAX_AVATAR_DATAURL {
        return Err(ApiError::bad_request("La imagen supera el límite de 512 KB"));
    }
    let re = Regex::new(r"^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$").unwrap();
    let caps = re
        .captures(raw)
        .ok_or_else(|| ApiError::bad_request("Formato de imagen inválido (usa PNG, JPG o WebP)"))?;
    let mime_sub = &caps[1];
    let img = B64
        .decode(&caps[2])
        .map_err(|_| ApiError::bad_request("Imagen codificada inválida"))?;
    if img.is_empty() || img.len() > MAX_AVATAR_BYTES {
        return Err(ApiError::bad_request("La imagen supera el límite de 512 KB"));
    }

    let ext = if mime_sub == "png" && img.starts_with(b"\x89PNG\r\n\x1a\n") {
        "png"
    } else if mime_sub == "jpeg" && img.starts_with(b"\xff\xd8\xff") {
        "jpg"
    } else if mime_sub == "webp" && img.len() >= 12 && &img[..4] == b"RIFF" && &img[8..12] == b"WEBP" {
        "webp"
    } else {
        return Err(ApiError::bad_request("El archivo no coincide con una imagen válida"));
    };

    let dir = state.config.data_dir.join("avatars");
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|_| ApiError::internal("No se pudo crear carpeta de avatares"))?;
    delete_avatar_files(&state.config.data_dir, user.id).await;

    let final_name = format!("{}.{ext}", user.id);
    tokio::fs::write(dir.join(&final_name), img)
        .await
        .map_err(|_| ApiError::internal("No se pudo guardar el avatar"))?;

    let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    let url = format!("/api/auth/avatars/{final_name}?v={ts}");
    sqlx::query("UPDATE users SET avatar_url = ? WHERE id = ?")
        .bind(&url)
        .bind(user.id)
        .execute(&state.db)
        .await?;

    Ok(Json(json!({ "ok": true, "avatar_url": url })))
}

async fn get_avatar_file(
    State(state): State<AppState>,
    AxumPath(filename): AxumPath<String>,
) -> Result<Response, ApiError> {
    let re = Regex::new(r"^\d+\.(?:png|jpg|webp)$").unwrap();
    if !re.is_match(&filename) {
        return Err(ApiError::not_found("Avatar no encontrado"));
    }
    let path = state.config.data_dir.join("avatars").join(&filename);
    let bytes = tokio::fs::read(&path)
        .await
        .map_err(|_| ApiError::not_found("Avatar no encontrado"))?;
    let mime = if filename.ends_with(".png") {
        "image/png"
    } else if filename.ends_with(".jpg") {
        "image/jpeg"
    } else {
        "image/webp"
    };
    Ok((
        [
            (header::CONTENT_TYPE, mime),
            (header::CACHE_CONTROL, "private, max-age=31536000, immutable"),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        bytes,
    )
        .into_response())
}

// --- Buzón de mejoras (Feedback) ---

async fn send_feedback(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<FeedbackBody>,
) -> Result<Json<Value>, ApiError> {
    let user = current_session_user(&state, &jar).await?;

    let mut cats = Vec::new();
    for raw in &body.categories {
        let label = match raw.trim().to_ascii_lowercase().as_str() {
            "bug" => Some("Reporte de problema / Error"),
            "feature" => Some("Nueva funcionalidad"),
            "ui" => Some("Diseño / Interfaz"),
            "performance" => Some("Rendimiento"),
            "other" => Some("Otro"),
            _ => None,
        };
        if let Some(l) = label {
            if !cats.contains(&l) {
                cats.push(l);
            }
        }
    }
    if cats.is_empty() {
        return Err(ApiError::bad_request("Selecciona al menos un tipo de mejora o problema"));
    }
    let msg_text = body.message.trim();
    if msg_text.chars().count() < 10 {
        return Err(ApiError::bad_request("Describe tu mejora o problema con al menos 10 caracteres"));
    }
    if msg_text.chars().count() > 4000 {
        return Err(ApiError::bad_request("El mensaje no puede superar los 4000 caracteres"));
    }

    let mut recipients: Vec<String> = state
        .config
        .feedback_to_email
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| s.contains('@'))
        .collect();
    if recipients.is_empty() && state.config.smtp_user.contains('@') {
        recipients.push(state.config.smtp_user.clone());
    }
    if recipients.is_empty() {
        if state.config.smtp_host.is_empty() {
            recipients.push("dev-feedback@stratagrid.local".into());
        } else {
            return Err(ApiError::service_unavailable(
                "No hay un correo destinatario configurado en el servidor",
            ));
        }
    }

    let cats_joined = cats.join(", ");
    let tag = if cats.contains(&"Reporte de problema / Error") {
        "SOPORTE / ERROR"
    } else {
        "MEJORA"
    };
    let subject = format!("[StrataGrid · {tag}] {cats_joined} — {}", user.username);
    let user_label = if !user.display_name.is_empty() && user.display_name != user.username {
        format!("{} (@{})", user.display_name, user.username)
    } else {
        format!("@{}", user.username)
    };
    let text_body = format!(
        "Nuevo mensaje enviado desde StrataGrid\n\nUsuario: {user_label} (rol: {})\nCorreo: {}\nCategorías: {cats_joined}\n\nDetalle:\n{msg_text}\n",
        user.role_name,
        if user.email.is_empty() { "No registrado" } else { &user.email }
    );
    let html_body = build_email_html(
        "Nueva solicitud de mejora / soporte",
        &format!("Remitente: <strong>{}</strong> · Rol: <strong>{}</strong>", html_escape(&user_label), html_escape(&user.role_name)),
        &format!(
            "<div style='margin-bottom:10px;'>Categorías: <strong>{}</strong></div><div style='padding:14px;background:#0b0f19;border:1px solid #2a344d;border-radius:12px;'>{}</div>",
            html_escape(&cats_joined),
            html_escape(msg_text).replace('\n', "<br>")
        ),
        "",
        "",
        "Enviado desde el buzón de mejoras y soporte de StrataGrid.",
    );

    if state.config.smtp_host.is_empty() {
        tracing::warn!("[DEV FEEDBACK EMAIL] to={recipients:?} from={} cats={cats_joined} msg={msg_text}", user.username);
        return Ok(Json(json!({
            "ok": true,
            "message": "✓ Mensaje registrado (modo desarrollo sin SMTP)."
        })));
    }

    for dest in &recipients {
        deliver_email(
            &state.config,
            dest,
            &subject,
            &text_body,
            &html_body,
            if user.email.is_empty() { None } else { Some(&user.email) },
        )
        .await
        .map_err(|_| ApiError::bad_gateway("No se pudo enviar el correo en este momento. Intenta más tarde."))?;
    }

    Ok(Json(json!({
        "ok": true,
        "message": "✓ ¡Gracias! Tu mensaje fue enviado correctamente."
    })))
}
