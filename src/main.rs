mod auth;
mod auth_extra;
mod email;
mod config;
mod crypto;
mod db;
mod diagrams;
mod error;
mod files;
mod parsers;
mod sessions;
mod state;

use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::{Arc, Mutex};

use axum::{
    extract::{DefaultBodyLimit, State},
    middleware::{self, Next},
    http::{HeaderValue, Request},
    http::{header, StatusCode},
    response::{Html, IntoResponse, Response},
    routing::get,
    Json, Router,
};
use axum_extra::extract::CookieJar;
use serde::Serialize;
use tower_http::{
    compression::CompressionLayer,
    services::{ServeDir, ServeFile},
    trace::TraceLayer,
};
use tracing_subscriber::EnvFilter;

use crate::config::{Config, APP_VERSION};
use crate::state::AppState;

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    version: &'static str,
    read_only: bool,
}

async fn health(State(state): State<AppState>) -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok",
        version: APP_VERSION,
        read_only: state.config.read_only,
    })
}

async fn index_page(State(state): State<AppState>, jar: CookieJar, axum::extract::Query(params): axum::extract::Query<std::collections::HashMap<String, String>>) -> Response {
    let is_embed = params
        .get("embed")
        .is_some_and(|v| matches!(v.trim().to_ascii_lowercase().as_str(), "1" | "true" | "yes"))
        || params.get("d").is_some_and(|v| !v.trim().is_empty())
        || params.get("doc").is_some_and(|v| !v.trim().is_empty());

    if state.config.auth_required && !is_embed && auth::resolve_user(&state, &jar).await.is_none() {
        return (StatusCode::FOUND, [(header::LOCATION, "/login")]).into_response();
    }

    let path = state.config.static_dir.join("index.html");
    match tokio::fs::read_to_string(&path).await {
        Ok(html) => Html(html).into_response(),
        Err(_) => (StatusCode::NOT_FOUND, "index.html no encontrado").into_response(),
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .init();

    let config = Arc::new(Config::from_env());
    let pool = db::connect_pool(&config.db_path()).await?;
    db::seed_defaults(&pool, &config).await?;

    let static_dir = config.static_dir.clone();
    let state = AppState {
        config: config.clone(),
        db: pool,
        login_fails: Arc::new(Mutex::new(HashMap::new())),
    };

    let app = Router::new()
        .route("/", get(index_page))
        .route("/api/health", get(health))
        .nest("/api/auth", auth::router())
        .nest("/api/diagrams", diagrams::router())
        .nest("/api/sessions", sessions::router())
        .nest("/api/files", files::router())
        .nest("/api/import", parsers::router())
        .route_service("/login", ServeFile::new(static_dir.join("login.html")))
        .route_service("/favicon.svg", ServeFile::new(static_dir.join("favicon.svg")))
        .route_service("/favicon.ico", ServeFile::new(static_dir.join("favicon.svg")))
        .nest_service("/static", ServeDir::new(static_dir))
        .layer(DefaultBodyLimit::max(12 * 1024 * 1024))
        .layer(middleware::from_fn(security_headers))
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let addr: SocketAddr = format!("{}:{}", config.host, config.port).parse()?;
    tracing::info!("StrataGrid {APP_VERSION} (Rust/Axum) escuchando en http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            sig.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}

async fn security_headers(req: Request<axum::body::Body>, next: Next) -> Response {
    let mut res = next.run(req).await;
    let h = res.headers_mut();
    h.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    h.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    h.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(
            "frame-ancestors 'self' https://portfolio.blackrose57.com https://projects.blackrose57.com https://dev.portfolio.blackrose57.com https://dev.projects.blackrose57.com",
        ),
    );
    res
}
