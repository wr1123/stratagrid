import yaml

TECH_RULES = [
    (["postgres", "postgis", "timescale"], ("postgres", "PostgreSQL", "#336791")),
    (["mysql", "mariadb"], ("mysql", "MySQL", "#00758f")),
    (["mongo"], ("mongo", "MongoDB", "#47a248")),
    (["redis", "valkey"], ("redis", "Redis", "#dc382d")),
    (["chroma", "qdrant", "milvus", "weaviate"], ("vector", "Vector DB", "#a855f7")),
    (["kafka", "redpanda"], ("kafka", "Kafka", "#14b8a6")),
    (["spark"], ("spark", "Apache Spark", "#ea580c")),
    (["dagster"], ("dagster", "Dagster", "#6366f1")),
    (["airflow"], ("airflow", "Airflow", "#0ea5e9")),
    (["dbt"], ("dbt", "dbt", "#ff694b")),
    (["duckdb"], ("duckdb", "DuckDB", "#facc15")),
    (["minio", "garage", "localstack"], ("s3", "S3 Storage", "#f97316")),
    (["traefik", "nginx", "caddy", "haproxy"], ("traefik", "Reverse Proxy", "#10b981")),
    (["fastapi", "uvicorn"], ("fastapi", "FastAPI", "#009688")),
    (["django", "gunicorn"], ("django", "Django", "#092e20")),
    (["spring", "java", "openjdk"], ("spring", "Spring Boot", "#6db33f")),
    (["laravel", "php"], ("laravel", "Laravel", "#ff2d20")),
    (["ollama", "vllm", "open-webui"], ("ollama", "Ollama / LLM", "#ec4899")),
    (["pytorch", "tensorflow", "cuda"], ("pytorch", "PyTorch / ML", "#ee4c2c")),
    (["grafana", "prometheus"], ("grafana", "Grafana", "#f46800")),
    (["gitea", "gitlab", "github"], ("git", "Git / CI", "#f05032")),
    (["authentik", "keycloak"], ("sso", "SSO / Auth", "#fd4b2d")),
    (["tailscale", "wireguard"], ("vpn", "Tailscale VPN", "#6d28d9")),
]

def detect_tech(name: str, cfg: dict):
    haystack = f"{name} {cfg.get('image', '')} {cfg.get('container_name', '')}".lower()
    for keywords, meta in TECH_RULES:
        if any(k in haystack for k in keywords):
            return meta
    return ("docker", "Docker Service", "#2496ed")

def parse_compose_to_diagram(yaml_text: str, title: str = "Arquitectura Docker Compose") -> dict:
    data = yaml.safe_load(yaml_text) or {}
    services = data.get("services") or {}
    if not isinstance(services, dict) or not services:
        raise ValueError("El YAML no contiene un bloque 'services' válido.")

    deps_map = {}
    for svc_name, cfg in services.items():
        cfg = cfg or {}
        raw_deps = cfg.get("depends_on") or []
        if isinstance(raw_deps, dict):
            deps_map[svc_name] = list(raw_deps.keys())
        elif isinstance(raw_deps, list):
            deps_map[svc_name] = [str(d) for d in raw_deps]
        else:
            deps_map[svc_name] = []

    # Calcular nivel topológico (columnas de izquierda a derecha)
    levels = {}
    def get_level(s, visiting=None):
        if s in levels:
            return levels[s]
        visiting = visiting or set()
        if s in visiting:
            return 0
        visiting.add(s)
        parents = [d for d in deps_map.get(s, []) if d in services]
        lvl = 0 if not parents else max(get_level(p, visiting) + 1 for p in parents)
        levels[s] = lvl
        return lvl

    for s in services:
        get_level(s)

    by_col = {}
    for s, lvl in levels.items():
        by_col.setdefault(lvl, []).append(s)

    nodes = []
    node_ids = {}
    for col_idx in sorted(by_col.keys()):
        col_services = by_col[col_idx]
        for row_idx, svc_name in enumerate(col_services):
            cfg = services[svc_name] or {}
            icon, tech_label, accent = detect_tech(svc_name, cfg)
            ports = cfg.get("ports") or []
            port_str = f" · :{str(ports[0]).split(':')[0].strip('\"')}" if ports else ""
            sub = f"{tech_label}{port_str}"
            nid = f"svc_{svc_name}"
            node_ids[svc_name] = nid
            nodes.append({
                "id": nid,
                "kind": "node",
                "icon": icon,
                "title": svc_name,
                "subtitle": sub,
                "accent": accent,
                "x": 80 + col_idx * 220,
                "y": 90 + row_idx * 140,
                "width": 150,
                "height": 96,
            })

    edges = []
    edge_idx = 1
    for svc_name, deps in deps_map.items():
        for dep in deps:
            if dep in node_ids:
                edges.append({
                    "id": f"e_comp_{edge_idx}",
                    "source": node_ids[dep],
                    "target": node_ids[svc_name],
                    "sourcePort": "right",
                    "targetPort": "left",
                    "routing": "bezier",
                    "lineStyle": "solid",
                    "arrowStart": "none",
                    "arrowEnd": "stealth",
                    "label": "depends_on",
                    "animated": False,
                })
                edge_idx += 1

    return {
        "title": title,
        "nodes": nodes,
        "edges": edges,
    }
