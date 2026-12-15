use std::time::{Duration as StdDuration, Instant};

use axum::{
    extract::State,
    routing::{get, post},
    Json, Router,
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use chrono::{Duration as ChronoDuration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use time::Duration as CookieDuration;

use crate::config::COOKIE_NAME;
use crate::crypto;
use crate::db::{self, AuthUser};
use crate::error::ApiError;
use crate::state::AppState;

const THROTTLE_WINDOW_SECS: u64 = 300;
const THROTTLE_MAX_FAILS: usize = 5;

#[derive(Deserialize)]
struct LoginBody {
    username: String,
    password: String,
    #[serde(default)]
    remember: bool,
}

#[derive(Deserialize)]
struct ChangePasswordBody {
    current_password: String,
    new_password: String,
}

#[derive(Deserialize)]
struct DeleteAccountBody {
    password: String,
}

#[derive(Serialize)]
struct AuthStatusResponse {
    auth_required: bool,
    authenticated: bool,
    allow_signup: bool,
    user: Option<AuthUser>,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/status", get(status))
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route("/change-password", post(change_password))
        .route("/delete-account", post(delete_own_account))
        .merge(crate::auth_extra::router())
}

pub async fn resolve_user(state: &AppState, jar: &CookieJar) -> Option<AuthUser> {
    let raw = jar.get(COOKIE_NAME)?.value();
    let thash = crypto::token_hash(raw);
    db::get_user_by_session_hash(&state.db, &thash).await
}

async fn require_user(state: &AppState, jar: &CookieJar) -> Result<AuthUser, ApiError> {
    resolve_user(state, jar)
        .await
        .ok_or_else(|| ApiError::unauthorized("Autenticación requerida"))
}

fn build_session_cookie(token: String, max_age_secs: i64, secure: bool) -> Cookie<'static> {
    Cookie::build((COOKIE_NAME, token))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .secure(secure)
        .max_age(CookieDuration::seconds(max_age_secs))
        .build()
}

fn build_clear_cookie(secure: bool) -> Cookie<'static> {
    Cookie::build((COOKIE_NAME, ""))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .secure(secure)
        .max_age(CookieDuration::ZERO)
        .build()
}

fn check_throttle(state: &AppState, key: &str) -> Result<(), ApiError> {
    let mut map = state
        .login_fails
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    let now = Instant::now();
    let window = StdDuration::from_secs(THROTTLE_WINDOW_SECS);
    let entry = map.entry(key.to_string()).or_default();
    entry.retain(|t| now.duration_since(*t) < window);
    if entry.len() >= THROTTLE_MAX_FAILS {
        return Err(ApiError::too_many_requests(
            "Demasiados intentos fallidos. Espera 5 minutos.",
        ));
    }
    Ok(())
}

fn record_fail(state: &AppState, key: &str) {
    let mut map = state
        .login_fails
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    let now = Instant::now();
    let window = StdDuration::from_secs(THROTTLE_WINDOW_SECS);
    let entry = map.entry(key.to_string()).or_default();
    entry.retain(|t| now.duration_since(*t) < window);
    entry.push(now);
}

fn clear_fails(state: &AppState, key: &str) {
    let mut map = state
        .login_fails
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    map.remove(key);
}

async fn verify_password_async(password: String, hash: String) -> Result<bool, ApiError> {
    tokio::task::spawn_blocking(move || crypto::verify_password(&password, &hash))
        .await
        .map_err(|_| ApiError::internal("Error verificando contraseña"))
}

async fn hash_password_async(password: String) -> Result<String, ApiError> {
    tokio::task::spawn_blocking(move || crypto::hash_password(&password))
        .await
        .map_err(|_| ApiError::internal("Error generando hash de contraseña"))
}

async fn status(State(state): State<AppState>, jar: CookieJar) -> Json<AuthStatusResponse> {
    let user = resolve_user(&state, &jar).await;
    Json(AuthStatusResponse {
        auth_required: state.config.auth_required,
        authenticated: user.is_some(),
        allow_signup: state.config.allow_public_signup,
        user,
    })
}

async fn login(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<LoginBody>,
) -> Result<(CookieJar, Json<Value>), ApiError> {
    let key = body.username.trim().to_ascii_lowercase();
    check_throttle(&state, &key)?;

    let user_row = db::find_user_for_login(&state.db, &key).await?;
    let stored_hash = user_row
        .as_ref()
        .map(|u| u.password_hash.clone())
        .unwrap_or_else(|| crypto::dummy_hash().to_string());

    let ok = verify_password_async(body.password, stored_hash).await?;
    let Some(user_row) = user_row else {
        record_fail(&state, &key);
        return Err(ApiError::unauthorized("Usuario o contraseña incorrectos"));
    };

    if !ok {
        record_fail(&state, &key);
        return Err(ApiError::unauthorized("Usuario o contraseña incorrectos"));
    }

    if !user_row.is_active {
        if !user_row.email_verified {
            return Err(ApiError::forbidden(
                "Tu cuenta aún no está verificada. Revisa tu correo para activarla.",
            ));
        }
        return Err(ApiError::forbidden("Tu cuenta está desactivada"));
    }

    clear_fails(&state, &key);

    let ttl_secs = if body.remember {
        state.config.session_days * 86_400
    } else {
        state.config.session_hours * 3_600
    };
    let expires_at = Utc::now() + ChronoDuration::seconds(ttl_secs);
    let raw_token = crypto::random_token(32);
    let thash = crypto::token_hash(&raw_token);

    db::create_session(&state.db, user_row.id, &thash, expires_at).await?;

    let cookie = build_session_cookie(raw_token, ttl_secs, state.config.cookie_secure);
    let user = user_row.into_auth_user();

    Ok((jar.add(cookie), Json(json!({ "user": user }))))
}

async fn logout(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<(CookieJar, Json<Value>), ApiError> {
    if let Some(c) = jar.get(COOKIE_NAME) {
        let thash = crypto::token_hash(c.value());
        db::delete_session(&state.db, &thash).await?;
    }
    let clear = build_clear_cookie(state.config.cookie_secure);
    Ok((jar.add(clear), Json(json!({ "ok": true }))))
}

async fn change_password(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<ChangePasswordBody>,
) -> Result<(CookieJar, Json<Value>), ApiError> {
    let user = require_user(&state, &jar).await?;
    if body.new_password.len() < 8 {
        return Err(ApiError::bad_request(
            "La nueva contraseña debe tener al menos 8 caracteres",
        ));
    }

    let current_hash = db::get_password_hash_by_id(&state.db, user.id)
        .await?
        .ok_or_else(|| ApiError::unauthorized("Usuario no encontrado"))?;

    if !verify_password_async(body.current_password, current_hash).await? {
        return Err(ApiError::unauthorized("La contraseña actual es incorrecta"));
    }

    let new_hash = hash_password_async(body.new_password).await?;
    sqlx::query("UPDATE users SET password_hash = ? WHERE id = ?")
        .bind(&new_hash)
        .bind(user.id)
        .execute(&state.db)
        .await?;

    sqlx::query("DELETE FROM user_sessions WHERE user_id = ?")
        .bind(user.id)
        .execute(&state.db)
        .await?;

    let ttl_secs = state.config.session_hours * 3_600;
    let raw_token = crypto::random_token(32);
    db::create_session(
        &state.db,
        user.id,
        &crypto::token_hash(&raw_token),
        Utc::now() + ChronoDuration::seconds(ttl_secs),
    )
    .await?;

    let cookie = build_session_cookie(raw_token, ttl_secs, state.config.cookie_secure);
    Ok((jar.add(cookie), Json(json!({ "ok": true }))))
}

async fn delete_own_account(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<DeleteAccountBody>,
) -> Result<(CookieJar, Json<Value>), ApiError> {
    let user = require_user(&state, &jar).await?;

    let current_hash = db::get_password_hash_by_id(&state.db, user.id)
        .await?
        .ok_or_else(|| ApiError::unauthorized("Usuario no encontrado"))?;

    if !verify_password_async(body.password, current_hash).await? {
        return Err(ApiError::unauthorized("Contraseña incorrecta"));
    }

    if user.role == "admin" {
        let (admins,): (i64,) = sqlx::query_as(
            r#"
            SELECT COUNT(*) FROM users u
            JOIN roles r ON r.id = u.role_id
            WHERE r.name = 'admin' AND u.is_active = 1
            "#,
        )
        .fetch_one(&state.db)
        .await?;
        if admins <= 1 {
            return Err(ApiError::forbidden(
                "No puedes eliminar la última cuenta de administrador activa",
            ));
        }
    }

    let uid = user.id.to_string();
    for sub in ["Mis Archivos", "diagrams", "exports", "sessions"] {
        let dir = state.config.data_dir.join(sub).join(&uid);
        let _ = tokio::fs::remove_dir_all(&dir).await;
    }

    sqlx::query("DELETE FROM users WHERE id = ?")
        .bind(user.id)
        .execute(&state.db)
        .await?;

    let clear = build_clear_cookie(state.config.cookie_secure);
    Ok((jar.add(clear), Json(json!({ "deleted": true }))))
}
