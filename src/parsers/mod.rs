pub mod compose;
pub mod k8s;
pub mod mermaid;
pub mod sql;

use axum::{extract::State, routing::post, Json, Router};
use axum_extra::extract::CookieJar;
use serde_json::Value;

use crate::{auth_extra::optional_session_user, error::ApiError, state::AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/compose", post(import_compose))
        .route("/mermaid", post(import_mermaid))
        .route("/k8s", post(import_k8s))
        .route("/sql", post(import_sql))
}

async fn check_auth(state: &AppState, jar: &CookieJar) -> Result<(), ApiError> {
    if state.config.auth_required && optional_session_user(state, jar).await.is_none() {
        return Err(ApiError::unauthorized("Autenticación requerida"));
    }
    Ok(())
}

async fn import_compose(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    check_auth(&state, &jar).await?;
    let yaml_text = payload
        .get("yaml")
        .or_else(|| payload.get("compose"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if yaml_text.is_empty() {
        return Err(ApiError::bad_request("Pega un archivo docker-compose.yml válido"));
    }
    let title = payload
        .get("title")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Arquitectura Docker Compose");
    let doc = compose::parse_compose_to_diagram(yaml_text, title).map_err(ApiError::bad_request)?;
    Ok(Json(doc))
}

async fn import_mermaid(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    check_auth(&state, &jar).await?;
    let code = payload
        .get("mermaid")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if code.is_empty() {
        return Err(ApiError::bad_request("Pega un diagrama Mermaid válido (ej. flowchart LR)"));
    }
    let title = payload
        .get("title")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Arquitectura Mermaid");
    let doc = mermaid::parse_mermaid_to_diagram(code, title).map_err(ApiError::bad_request)?;
    Ok(Json(doc))
}

async fn import_k8s(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    check_auth(&state, &jar).await?;
    let yaml_text = payload
        .get("yaml")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if yaml_text.is_empty() {
        return Err(ApiError::bad_request("Pega uno o más manifiestos Kubernetes YAML"));
    }
    let title = payload
        .get("title")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Arquitectura Kubernetes");
    let doc = k8s::parse_k8s_to_diagram(yaml_text, title).map_err(ApiError::bad_request)?;
    Ok(Json(doc))
}

async fn import_sql(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    check_auth(&state, &jar).await?;
    let sql_text = payload
        .get("sql")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if sql_text.is_empty() {
        return Err(ApiError::bad_request("Pega sentencias SQL CREATE TABLE"));
    }
    let title = payload
        .get("title")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Esquema SQL");
    let doc = sql::parse_sql_to_diagram(sql_text, title).map_err(ApiError::bad_request)?;
    Ok(Json(doc))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compose() {
        let y = "services:\n  db:\n    image: postgres:16\n  api:\n    image: fastapi:latest\n    depends_on:\n      - db\n";
        let d = compose::parse_compose_to_diagram(y, "Test").unwrap();
        assert_eq!(d["nodes"].as_array().unwrap().len(), 2);
        assert_eq!(d["edges"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn test_sql() {
        let s = "CREATE TABLE users (id INT PRIMARY KEY); CREATE TABLE orders (id INT PRIMARY KEY, user_id INT REFERENCES users(id));";
        let d = sql::parse_sql_to_diagram(s, "SQL").unwrap();
        assert_eq!(d["nodes"].as_array().unwrap().len(), 2);
        assert_eq!(d["edges"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn test_mermaid() {
        let m = "flowchart LR\n  U[Usuario] -->|HTTPS| A[FastAPI]\n  A --> DB[(PostgreSQL)]";
        let d = mermaid::parse_mermaid_to_diagram(m, "Mermaid").unwrap();
        assert_eq!(d["nodes"].as_array().unwrap().len(), 3);
        assert_eq!(d["edges"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn test_k8s() {
        let y = "apiVersion: v1\nkind: Service\nmetadata:\n  name: api-svc\n  namespace: prod\nspec:\n  selector:\n    app: api\n  ports:\n    - port: 8000\n---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api-deploy\n  namespace: prod\nspec:\n  replicas: 2\n  template:\n    metadata:\n      labels:\n        app: api\n    spec:\n      containers:\n        - name: api\n          image: fastapi:latest\n";
        let d = k8s::parse_k8s_to_diagram(y, "K8s").unwrap();
        assert!(d["nodes"].as_array().unwrap().len() >= 2);
        assert_eq!(d["edges"].as_array().unwrap().len(), 1);
    }
}
