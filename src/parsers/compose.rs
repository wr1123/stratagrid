use std::collections::{BTreeMap, HashMap, HashSet};

use serde_json::{json, Value};
use serde_yaml_ng::Value as YamlValue;

type TechRule = (&'static [&'static str], (&'static str, &'static str, &'static str));

const TECH_RULES: &[TechRule] = &[
    (&["postgres", "postgis", "timescale"], ("postgres", "PostgreSQL", "#336791")),
    (&["mysql", "mariadb"], ("mysql", "MySQL", "#00758f")),
    (&["mongo"], ("mongo", "MongoDB", "#47a248")),
    (&["redis", "valkey"], ("redis", "Redis", "#dc382d")),
    (&["chroma", "qdrant", "milvus", "weaviate"], ("vector", "Vector DB", "#a855f7")),
    (&["kafka", "redpanda"], ("kafka", "Kafka", "#14b8a6")),
    (&["spark"], ("spark", "Apache Spark", "#ea580c")),
    (&["dagster"], ("dagster", "Dagster", "#6366f1")),
    (&["airflow"], ("airflow", "Airflow", "#0ea5e9")),
    (&["dbt"], ("dbt", "dbt", "#ff694b")),
    (&["duckdb"], ("duckdb", "DuckDB", "#facc15")),
    (&["minio", "garage", "localstack"], ("s3", "S3 Storage", "#f97316")),
    (&["traefik", "nginx", "caddy", "haproxy"], ("traefik", "Reverse Proxy", "#10b981")),
    (&["fastapi", "uvicorn"], ("fastapi", "FastAPI", "#009688")),
    (&["django", "gunicorn"], ("django", "Django", "#092e20")),
    (&["spring", "java", "openjdk"], ("spring", "Spring Boot", "#6db33f")),
    (&["laravel", "php"], ("laravel", "Laravel", "#ff2d20")),
    (&["ollama", "vllm", "open-webui"], ("ollama", "Ollama / LLM", "#ec4899")),
    (&["pytorch", "tensorflow", "cuda"], ("pytorch", "PyTorch / ML", "#ee4c2c")),
    (&["grafana", "prometheus"], ("grafana", "Grafana", "#f46800")),
    (&["gitea", "gitlab", "github"], ("git", "Git / CI", "#f05032")),
    (&["authentik", "keycloak"], ("sso", "SSO / Auth", "#fd4b2d")),
    (&["tailscale", "wireguard"], ("vpn", "Tailscale VPN", "#6d28d9")),
];

fn detect_tech(name: &str, cfg: &YamlValue) -> (&'static str, &'static str, &'static str) {
    let img = cfg.get("image").and_then(|v| v.as_str()).unwrap_or("");
    let cname = cfg.get("container_name").and_then(|v| v.as_str()).unwrap_or("");
    let hay = format!("{name} {img} {cname}").to_ascii_lowercase();
    for (keys, meta) in TECH_RULES {
        if keys.iter().any(|k| hay.contains(k)) {
            return *meta;
        }
    }
    ("docker", "Docker Service", "#2496ed")
}

fn get_level(
    svc: &str,
    services: &HashSet<String>,
    deps_map: &HashMap<String, Vec<String>>,
    levels: &mut HashMap<String, usize>,
    visiting: &mut HashSet<String>,
) -> usize {
    if let Some(&lvl) = levels.get(svc) {
        return lvl;
    }
    if !visiting.insert(svc.to_string()) {
        return 0;
    }
    let lvl = deps_map
        .get(svc)
        .map(|deps| {
            deps.iter()
                .filter(|d| services.contains(d.as_str()))
                .map(|p| get_level(p, services, deps_map, levels, visiting) + 1)
                .max()
                .unwrap_or(0)
        })
        .unwrap_or(0);
    visiting.remove(svc);
    levels.insert(svc.to_string(), lvl);
    lvl
}

pub fn parse_compose_to_diagram(yaml_text: &str, title: &str) -> Result<Value, String> {
    let data: YamlValue =
        serde_yaml_ng::from_str(yaml_text).map_err(|e| format!("YAML inválido: {e}"))?;
    let services_map = data
        .get("services")
        .and_then(|v| v.as_mapping())
        .filter(|m| !m.is_empty())
        .ok_or_else(|| "El YAML no contiene un bloque 'services' válido.".to_string())?;

    let mut svc_names = Vec::new();
    let mut svc_cfgs: HashMap<String, &YamlValue> = HashMap::new();
    let mut deps_map: HashMap<String, Vec<String>> = HashMap::new();

    for (k, v) in services_map {
        let Some(name) = k.as_str() else { continue };
        let name_s = name.to_string();
        svc_names.push(name_s.clone());
        svc_cfgs.insert(name_s.clone(), v);

        let mut deps = Vec::new();
        if let Some(raw) = v.get("depends_on") {
            if let Some(seq) = raw.as_sequence() {
                for item in seq {
                    if let Some(s) = item.as_str() {
                        deps.push(s.to_string());
                    }
                }
            } else if let Some(map) = raw.as_mapping() {
                for (dk, _) in map {
                    if let Some(s) = dk.as_str() {
                        deps.push(s.to_string());
                    }
                }
            }
        }
        deps_map.insert(name_s, deps);
    }

    let svc_set: HashSet<String> = svc_names.iter().cloned().collect();
    let mut levels = HashMap::new();
    for s in &svc_names {
        let mut visiting = HashSet::new();
        get_level(s, &svc_set, &deps_map, &mut levels, &mut visiting);
    }

    let mut by_col: BTreeMap<usize, Vec<String>> = BTreeMap::new();
    for s in &svc_names {
        let lvl = *levels.get(s).unwrap_or(&0);
        by_col.entry(lvl).or_default().push(s.clone());
    }

    let mut nodes = Vec::new();
    let mut node_ids = HashMap::new();
    for (col_idx, col_services) in by_col {
        for (row_idx, svc_name) in col_services.into_iter().enumerate() {
            let cfg = svc_cfgs[&svc_name];
            let (icon, tech_label, accent) = detect_tech(&svc_name, cfg);
            let port_str = cfg
                .get("ports")
                .and_then(|v| v.as_sequence())
                .and_then(|seq| seq.first())
                .and_then(|p| {
                    p.as_str()
                        .map(|s| s.to_string())
                        .or_else(|| p.as_i64().map(|n| n.to_string()))
                })
                .map(|p| {
                    let first = p.split(':').next().unwrap_or(&p).trim_matches('"');
                    format!(" · :{first}")
                })
                .unwrap_or_default();

            let nid = format!("svc_{svc_name}");
            node_ids.insert(svc_name.clone(), nid.clone());
            nodes.push(json!({
                "id": nid,
                "kind": "node",
                "icon": icon,
                "title": svc_name,
                "subtitle": format!("{tech_label}{port_str}"),
                "accent": accent,
                "x": 80 + col_idx * 220,
                "y": 90 + row_idx * 140,
                "width": 150,
                "height": 96,
            }));
        }
    }

    let mut edges = Vec::new();
    for svc_name in &svc_names {
        if let Some(deps) = deps_map.get(svc_name) {
            for dep in deps {
                if let (Some(src), Some(tgt)) = (node_ids.get(dep), node_ids.get(svc_name)) {
                    edges.push(json!({
                        "id": format!("e_comp_{}", edges.len() + 1),
                        "source": src,
                        "target": tgt,
                        "source_port": "right",
                        "target_port": "left",
                        "routing": "bezier",
                        "line_style": "solid",
                        "arrow_start": "none",
                        "arrow_end": "stealth",
                        "label": "depends_on",
                        "animated": false,
                    }));
                }
            }
        }
    }

    Ok(json!({
        "title": title,
        "theme": "dark",
        "grid_size": 20,
        "nodes": nodes,
        "edges": edges,
    }))
}
