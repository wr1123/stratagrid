use std::env;
use std::path::PathBuf;

pub const APP_VERSION: &str = "2.0.0-beta.1";
pub const COOKIE_NAME: &str = "sg_session";

#[derive(Clone, Debug)]
pub struct Config {
    pub host: String,
    pub port: u16,
    pub data_dir: PathBuf,
    pub static_dir: PathBuf,
    pub auth_required: bool,
    pub allow_public_signup: bool,
    pub signup_role: String,
    pub read_only: bool,
    pub cookie_secure: bool,
    pub session_days: i64,
    pub session_hours: i64,
    pub admin_user: String,
    pub admin_password: Option<String>,
    pub smtp_host: String,
    pub smtp_port: u16,
    pub smtp_user: String,
    pub smtp_password: String,
    pub smtp_from: String,
    pub public_base_url: String,
    pub feedback_to_email: String,
}

fn env_flag(key: &str, default: bool) -> bool {
    match env::var(key) {
        Ok(v) => matches!(v.trim().to_ascii_lowercase().as_str(), "1" | "true" | "yes" | "on"),
        Err(_) => default,
    }
}

fn env_i64(key: &str, default: i64) -> i64 {
    env::var(key)
        .ok()
        .and_then(|v| v.trim().parse().ok())
        .unwrap_or(default)
}

impl Config {
    pub fn from_env() -> Self {
        Self {
            host: env::var("HOST").unwrap_or_else(|_| "0.0.0.0".into()),
            port: env::var("PORT")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(8000),
            data_dir: PathBuf::from(env::var("DATA_DIR").unwrap_or_else(|_| "data".into())),
            static_dir: PathBuf::from(env::var("STATIC_DIR").unwrap_or_else(|_| "app/static".into())),
            auth_required: env_flag("AUTH_REQUIRED", false),
            allow_public_signup: env_flag("ALLOW_PUBLIC_SIGNUP", true),
            signup_role: env::var("SIGNUP_ROLE")
                .unwrap_or_else(|_| "editor".into())
                .trim()
                .to_ascii_lowercase(),
            read_only: env_flag("READ_ONLY", false),
            cookie_secure: env_flag("COOKIE_SECURE", false),
            session_days: env_i64("SESSION_DAYS", 7).max(1),
            session_hours: env_i64("SESSION_HOURS", 12).max(1),
            admin_user: env::var("ADMIN_USER")
                .unwrap_or_else(|_| "admin".into())
                .trim()
                .to_ascii_lowercase(),
            admin_password: env::var("ADMIN_PASSWORD")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            smtp_host: env::var("SMTP_HOST").unwrap_or_default().trim().to_string(),
            smtp_port: env::var("SMTP_PORT")
                .ok()
                .and_then(|v| v.trim().parse().ok())
                .unwrap_or(587),
            smtp_user: env::var("SMTP_USER").unwrap_or_default().trim().to_string(),
            smtp_password: env::var("SMTP_PASSWORD").unwrap_or_default(),
            smtp_from: env::var("SMTP_FROM")
                .unwrap_or_else(|_| "no-reply@stratagrid.app".into())
                .trim()
                .to_string(),
            public_base_url: env::var("PUBLIC_BASE_URL")
                .unwrap_or_else(|_| "http://127.0.0.1:8000".into())
                .trim()
                .trim_end_matches('/')
                .to_string(),
            feedback_to_email: env::var("FEEDBACK_TO_EMAIL")
                .unwrap_or_default()
                .trim()
                .to_string(),
        }
    }

    pub fn db_path(&self) -> PathBuf {
        self.data_dir.join("stratagrid.db")
    }
}
