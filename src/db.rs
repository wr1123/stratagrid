use std::path::Path;
use std::time::Duration;

use chrono::{DateTime, NaiveDateTime, Utc};
use serde::Serialize;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions};
use sqlx::{FromRow, SqlitePool};

use crate::config::Config;
use crate::crypto;

#[derive(Debug, Clone, Serialize)]
pub struct AuthUser {
    pub id: i64,
    pub username: String,
    pub display_name: String,
    pub email: String,
    pub email_verified: bool,
    pub role: String,
    pub permissions: Vec<String>,
    pub avatar_url: String,
}

#[derive(Debug, FromRow)]
pub struct LoginUserRow {
    pub id: i64,
    pub username: String,
    pub display_name: String,
    pub email: String,
    pub email_verified: bool,
    pub is_active: bool,
    pub password_hash: String,
    pub avatar_url: String,
    pub role_name: String,
    pub role_permissions: String,
}

impl LoginUserRow {
    pub fn into_auth_user(self) -> AuthUser {
        let permissions: Vec<String> =
            serde_json::from_str(&self.role_permissions).unwrap_or_default();
        AuthUser {
            id: self.id,
            username: self.username,
            display_name: self.display_name,
            email: self.email,
            email_verified: self.email_verified,
            role: self.role_name,
            permissions,
            avatar_url: self.avatar_url,
        }
    }
}

#[derive(Debug, FromRow)]
struct SessionUserRow {
    id: i64,
    username: String,
    display_name: String,
    email: String,
    email_verified: bool,
    is_active: bool,
    avatar_url: String,
    role_name: String,
    role_permissions: String,
    expires_at: String,
}

pub fn format_sqlite_utc(dt: DateTime<Utc>) -> String {
    dt.format("%Y-%m-%d %H:%M:%S%.6f").to_string()
}

pub fn parse_sqlite_utc(raw: &str) -> Option<DateTime<Utc>> {
    if let Ok(dt) = DateTime::parse_from_rfc3339(raw) {
        return Some(dt.with_timezone(&Utc));
    }
    for fmt in [
        "%Y-%m-%d %H:%M:%S%.f",
        "%Y-%m-%dT%H:%M:%S%.f",
        "%Y-%m-%d %H:%M:%S",
    ] {
        if let Ok(naive) = NaiveDateTime::parse_from_str(raw.trim(), fmt) {
            return Some(DateTime::<Utc>::from_naive_utc_and_offset(naive, Utc));
        }
    }
    None
}

pub async fn connect_pool(db_path: &Path) -> Result<SqlitePool, sqlx::Error> {
    if let Some(parent) = db_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }

    let opts = SqliteConnectOptions::new()
        .filename(db_path)
        .create_if_missing(true)
        .journal_mode(SqliteJournalMode::Wal)
        .foreign_keys(true)
        .busy_timeout(Duration::from_secs(5));

    let pool = SqlitePoolOptions::new()
        .max_connections(8)
        .connect_with(opts)
        .await?;

    ensure_schema(&pool).await?;
    Ok(pool)
}

async fn ensure_schema(pool: &SqlitePool) -> Result<(), sqlx::Error> {
    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS roles (
            id INTEGER PRIMARY KEY,
            name VARCHAR(64) NOT NULL UNIQUE,
            description VARCHAR(255) NOT NULL DEFAULT '',
            permissions TEXT NOT NULL DEFAULT '[]',
            is_system BOOLEAN NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        "#,
    )
    .execute(pool)
    .await?;

    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY,
            username VARCHAR(64) NOT NULL UNIQUE,
            display_name VARCHAR(120) NOT NULL DEFAULT '',
            password_hash VARCHAR(255) NOT NULL,
            role_id INTEGER NOT NULL REFERENCES roles(id),
            is_active BOOLEAN NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            email VARCHAR(160) NOT NULL DEFAULT '',
            email_verified BOOLEAN NOT NULL DEFAULT 1,
            verify_token_hash VARCHAR(128) NOT NULL DEFAULT '',
            verify_expires_at DATETIME NULL,
            verify_code_hash VARCHAR(128) NOT NULL DEFAULT '',
            verify_code_expires_at DATETIME NULL,
            verify_attempts INTEGER NOT NULL DEFAULT 0,
            verify_activates BOOLEAN NOT NULL DEFAULT 0,
            avatar_url VARCHAR(255) NOT NULL DEFAULT ''
        )
        "#,
    )
    .execute(pool)
    .await?;

    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS user_sessions (
            token VARCHAR(128) PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at DATETIME NOT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        "#,
    )
    .execute(pool)
    .await?;

    let existing_cols: Vec<String> =
        sqlx::query_scalar("SELECT name FROM pragma_table_info('users')")
            .fetch_all(pool)
            .await?;

    let migrations = [
        ("email", "ALTER TABLE users ADD COLUMN email VARCHAR(160) NOT NULL DEFAULT ''"),
        ("email_verified", "ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT 1"),
        ("verify_token_hash", "ALTER TABLE users ADD COLUMN verify_token_hash VARCHAR(128) NOT NULL DEFAULT ''"),
        ("verify_expires_at", "ALTER TABLE users ADD COLUMN verify_expires_at DATETIME NULL"),
        ("verify_code_hash", "ALTER TABLE users ADD COLUMN verify_code_hash VARCHAR(128) NOT NULL DEFAULT ''"),
        ("verify_code_expires_at", "ALTER TABLE users ADD COLUMN verify_code_expires_at DATETIME NULL"),
        ("verify_attempts", "ALTER TABLE users ADD COLUMN verify_attempts INTEGER NOT NULL DEFAULT 0"),
        ("verify_activates", "ALTER TABLE users ADD COLUMN verify_activates BOOLEAN NOT NULL DEFAULT 0"),
        ("avatar_url", "ALTER TABLE users ADD COLUMN avatar_url VARCHAR(255) NOT NULL DEFAULT ''"),
    ];

    for (col, ddl) in migrations {
        if !existing_cols.iter().any(|c| c == col) {
            sqlx::query(ddl).execute(pool).await?;
        }
    }

    Ok(())
}

pub async fn seed_defaults(pool: &SqlitePool, config: &Config) -> Result<(), sqlx::Error> {
    let now = format_sqlite_utc(Utc::now());
    let default_roles = [
        ("admin", "Acceso completo y gestión de usuarios", r#"["*"]"#),
        ("viewer", "Solo lectura de diagramas", r#"["diagrams:read"]"#),
        (
            "editor",
            "Lectura y escritura de diagramas",
            r#"["diagrams:read", "diagrams:write"]"#,
        ),
    ];

    for (name, desc, perms) in default_roles {
        sqlx::query(
            r#"
            INSERT OR IGNORE INTO roles (name, description, permissions, is_system, created_at)
            VALUES (?, ?, ?, 1, ?)
            "#,
        )
        .bind(name)
        .bind(desc)
        .bind(perms)
        .bind(&now)
        .execute(pool)
        .await?;
    }

    let (count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM users")
        .fetch_one(pool)
        .await?;

    if count == 0 {
        let (admin_role_id,): (i64,) =
            sqlx::query_as("SELECT id FROM roles WHERE name = 'admin' LIMIT 1")
                .fetch_one(pool)
                .await?;

        let (password, generated) = match &config.admin_password {
            Some(p) => (p.clone(), false),
            None => (crypto::random_token(12), true),
        };
        let hash = crypto::hash_password(&password);

        sqlx::query(
            r#"
            INSERT INTO users (username, display_name, password_hash, role_id, is_active, created_at, email_verified)
            VALUES (?, 'Administrador', ?, ?, 1, ?, 1)
            "#,
        )
        .bind(&config.admin_user)
        .bind(&hash)
        .bind(admin_role_id)
        .bind(&now)
        .execute(pool)
        .await?;

        if generated {
            tracing::warn!(
                "Usuario admin inicial creado -> usuario: '{}' | contraseña generada: '{}'",
                config.admin_user,
                password
            );
        }
    }

    Ok(())
}

pub async fn find_user_for_login(
    pool: &SqlitePool,
    identifier: &str,
) -> Result<Option<LoginUserRow>, sqlx::Error> {
    let ident = identifier.trim().to_ascii_lowercase();
    sqlx::query_as::<_, LoginUserRow>(
        r#"
        SELECT
            u.id, u.username, u.display_name, u.email, u.email_verified,
            u.is_active, u.password_hash, u.avatar_url,
            r.name AS role_name, r.permissions AS role_permissions
        FROM users u
        JOIN roles r ON r.id = u.role_id
        WHERE LOWER(u.username) = ? OR (u.email != '' AND LOWER(u.email) = ?)
        LIMIT 1
        "#,
    )
    .bind(&ident)
    .bind(&ident)
    .fetch_optional(pool)
    .await
}

pub async fn get_password_hash_by_id(
    pool: &SqlitePool,
    user_id: i64,
) -> Result<Option<String>, sqlx::Error> {
    let row: Option<(String,)> =
        sqlx::query_as("SELECT password_hash FROM users WHERE id = ? LIMIT 1")
            .bind(user_id)
            .fetch_optional(pool)
            .await?;
    Ok(row.map(|(h,)| h))
}

pub async fn create_session(
    pool: &SqlitePool,
    user_id: i64,
    token_hash: &str,
    expires_at: DateTime<Utc>,
) -> Result<(), sqlx::Error> {
    let now = format_sqlite_utc(Utc::now());
    let exp = format_sqlite_utc(expires_at);
    sqlx::query(
        "INSERT INTO user_sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    )
    .bind(token_hash)
    .bind(user_id)
    .bind(exp)
    .bind(now)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn delete_session(pool: &SqlitePool, token_hash: &str) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM user_sessions WHERE token = ?")
        .bind(token_hash)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn get_user_by_session_hash(pool: &SqlitePool, token_hash: &str) -> Option<AuthUser> {
    let row = sqlx::query_as::<_, SessionUserRow>(
        r#"
        SELECT
            u.id, u.username, u.display_name, u.email, u.email_verified,
            u.is_active, u.avatar_url,
            r.name AS role_name, r.permissions AS role_permissions,
            s.expires_at
        FROM user_sessions s
        JOIN users u ON u.id = s.user_id
        JOIN roles r ON r.id = u.role_id
        WHERE s.token = ?
        LIMIT 1
        "#,
    )
    .bind(token_hash)
    .fetch_optional(pool)
    .await
    .ok()??;

    let expired = parse_sqlite_utc(&row.expires_at)
        .map(|exp| exp <= Utc::now())
        .unwrap_or(true);

    if expired || !row.is_active {
        let _ = delete_session(pool, token_hash).await;
        return None;
    }

    let permissions: Vec<String> =
        serde_json::from_str(&row.role_permissions).unwrap_or_default();

    Some(AuthUser {
        id: row.id,
        username: row.username,
        display_name: row.display_name,
        email: row.email,
        email_verified: row.email_verified,
        role: row.role_name,
        permissions,
        avatar_url: row.avatar_url,
    })
}
