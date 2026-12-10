"""Analizador de diagramas Mermaid (flowchart / graph) a formato Arch Diagram Studio."""

from __future__ import annotations

import re
from collections import defaultdict, deque

ICON_RULES = [
    (r"postgres|psql|pg\b", "postgres", "#3b82f6"),
    (r"mysql|mariadb", "mysql", "#0284c7"),
    (r"mongo", "mongo", "#16a34a"),
    (r"redis|cache|valkey", "redis", "#dc2626"),
    (r"chroma|qdrant|pinecone|weaviate|vector", "vector", "#8b5cf6"),
    (r"ollama|llm|openai|claude|gemini|gpt", "ollama", "#ec4899"),
    (r"rag|agent|agente", "rag", "#a855f7"),
    (r"pytorch|torch", "pytorch", "#ee4c2c"),
    (r"sklearn|lightgbm|xgboost|ml\b", "ml", "#f59e0b"),
    (r"kafka|redpanda|event|stream|queue|rabbit", "kafka", "#0f172a"),
    (r"pyspark", "pyspark", "#e25a1c"),
    (r"spark", "spark", "#e25a1c"),
    (r"duckdb", "duckdb", "#eab308"),
    (r"dbt", "dbt", "#ff694b"),
    (r"dagster", "dagster", "#4f46e5"),
    (r"airflow", "airflow", "#017cee"),
    (r"bronze", "bronze", "#b45309"),
    (r"silver", "silver", "#64748b"),
    (r"gold", "gold", "#ca8a04"),
    (r"s3|minio|garage|bucket|lake|parquet", "s3", "#f97316"),
    (r"fastapi", "fastapi", "#0d9488"),
    (r"django", "django", "#092e20"),
    (r"spring", "spring", "#6db33f"),
    (r"laravel", "laravel", "#ef4444"),
    (r"traefik|nginx|proxy|gateway|ingress", "traefik", "#10b981"),
    (r"k8s|kube", "k8s", "#326ce5"),
    (r"docker|container", "docker", "#2496ed"),
    (r"proxmox", "proxmox", "#e57000"),
    (r"aws", "aws", "#ff9900"),
    (r"gcp|bigquery", "gcp", "#4285f4"),
    (r"azure", "azure", "#0078d4"),
    (r"grafana|prom|metric|observ", "grafana", "#f46800"),
    (r"git|github|gitea|ci/cd|cicd", "git", "#f05032"),
    (r"auth|sso|keycloak|authentik", "sso", "#fd4b2d"),
    (r"firewall|waf", "firewall", "#ef4444"),
    (r"vpn|tailscale", "vpn", "#475569"),
    (r"user|client|usuario|browser|web|front|echarts|dashboard", "echarts", "#6366f1"),
    (r"api|rest|graphql", "api", "#0ea5e9"),
]


def _detect_icon(text: str) -> tuple[str, str]:
    low = text.lower()
    for pat, icon, accent in ICON_RULES:
        if re.search(pat, low):
            return icon, accent
    return "code", "#38bdf8"


def _parse_node_token(raw: str) -> tuple[str, str, str]:
    """Devuelve (node_id, title, subtitle) desde un token Mermaid como A[FastAPI<br/>API]."""
    s = raw.strip()
    m = re.match(
        r"^([A-Za-z0-9_.-]+)\s*(?:\(\((.+?)\)\)|\[\((.+?)\)\]|\(\[(.+?)\]\)|\{\{(.+?)\}\}|\[(.+?)\]|\((.+?)\)|\{(.+?)\})?$",
        s,
    )
    if not m:
        nid = re.sub(r"[^A-Za-z0-9_.-]+", "_", s) or "node"
        return nid, s, ""
    nid = m.group(1)
    label = next((g for g in m.groups()[1:] if g is not None), nid).strip()
    label = label.strip('"').strip("'")
    parts = re.split(r"<br\s*/?>|\n", label, maxsplit=1)
    title = parts[0].strip() or nid
    subtitle = parts[1].strip() if len(parts) > 1 else ""
    return nid, title, subtitle


def parse_mermaid_to_diagram(code: str, title: str = "Diagrama Mermaid") -> dict:
    lines = [ln.strip() for ln in code.splitlines()]
    direction = "LR"
    nodes_map: dict[str, dict] = {}
    edges_raw: list[dict] = []
    subgraphs: list[dict] = []
    sg_stack: list[dict] = []

    edge_re = re.compile(
        r"^(.+?)\s*(?:--\s+([^->=]+?)\s+(-->|-.->|==>)|(-->|-.->|==>|<-->|---)\s*(?:\|([^|]+)\|)?)\s*(.+)$"
    )

    def ensure_node(token: str) -> str:
        nid, lbl, sub = _parse_node_token(token)
        if nid not in nodes_map:
            icon, accent = _detect_icon(f"{nid} {lbl} {sub}")
            nodes_map[nid] = {
                "id": nid,
                "kind": "node",
                "icon": icon,
                "title": lbl[:36],
                "subtitle": sub[:40],
                "accent": accent,
                "glyphColor": "#ffffff",
                "width": 144,
                "height": 94,
                "subgraph": sg_stack[-1]["id"] if sg_stack else None,
            }
        else:
            if lbl and lbl != nid and nodes_map[nid]["title"] == nid:
                nodes_map[nid]["title"] = lbl[:36]
                icon, accent = _detect_icon(f"{nid} {lbl} {sub}")
                nodes_map[nid]["icon"] = icon
                nodes_map[nid]["accent"] = accent
            if sub and not nodes_map[nid]["subtitle"]:
                nodes_map[nid]["subtitle"] = sub[:40]
            if sg_stack and not nodes_map[nid].get("subgraph"):
                nodes_map[nid]["subgraph"] = sg_stack[-1]["id"]
        return nid

    for ln in lines:
        if not ln or ln.startswith("%%") or ln.startswith("classDef ") or ln.startswith("style ") or ln.startswith("linkStyle "):
            continue
        m_hdr = re.match(r"^(?:flowchart|graph)\s+(LR|RL|TD|TB|BT)", ln, re.I)
        if m_hdr:
            direction = m_hdr.group(1).upper()
            continue

        m_sg = re.match(r"^subgraph\s+(.+)$", ln, re.I)
        if m_sg:
            raw_sg = m_sg.group(1).strip()
            sg_id, sg_title, _ = _parse_node_token(raw_sg)
            if "[" not in raw_sg and '"' in raw_sg:
                sg_title = raw_sg.strip('"')
                sg_id = re.sub(r"[^a-zA-Z0-9_]+", "_", sg_title).lower()
            sg = {"id": f"sg_{len(subgraphs)+1}_{sg_id}", "title": sg_title, "nodes": []}
            subgraphs.append(sg)
            sg_stack.append(sg)
            continue

        if ln.lower() == "end":
            if sg_stack:
                sg_stack.pop()
            continue

        m_edge = edge_re.match(ln)
        if m_edge:
            lhs = m_edge.group(1).strip()
            lbl1 = m_edge.group(2)
            op1 = m_edge.group(3)
            op2 = m_edge.group(4)
            lbl2 = m_edge.group(5)
            rhs = m_edge.group(6).strip()

            op = (op1 or op2 or "-->").strip()
            edge_label = (lbl1 or lbl2 or "").strip().strip('"')
            src_id = ensure_node(lhs)
            tgt_id = ensure_node(rhs)

            line_style = "dashed" if "-." in op else ("thick" if "==" in op else "solid")
            arrow_start = "stealth" if op == "<-->" else "none"
            arrow_end = "none" if op == "---" else "stealth"

            edges_raw.append({
                "id": f"me_{len(edges_raw)+1}",
                "source": src_id,
                "target": tgt_id,
                "line_style": line_style,
                "arrow_start": arrow_start,
                "arrow_end": arrow_end,
                "label": edge_label,
                "animated": line_style == "dashed",
            })
            continue

        # Declaración suelta de nodo
        if re.match(r"^[A-Za-z0-9_.-]+\s*[\[\(\{]", ln):
            ensure_node(ln)

    if not nodes_map:
        raise ValueError("No se encontraron nodos ni conexiones válidas en el código Mermaid.")

    # Ordenamiento topológico por capas (Kahn)
    adj = defaultdict(list)
    indeg = {nid: 0 for nid in nodes_map}
    for e in edges_raw:
        if e["source"] != e["target"]:
            adj[e["source"]].append(e["target"])
            indeg[e["target"]] += 1

    layer = {nid: 0 for nid in nodes_map}
    q = deque([nid for nid, d in indeg.items() if d == 0])
    visited = set()
    while q:
        u = q.popleft()
        visited.add(u)
        for v in adj[u]:
            layer[v] = max(layer[v], layer[u] + 1)
            indeg[v] -= 1
            if indeg[v] == 0:
                q.append(v)

    buckets = defaultdict(list)
    for nid in nodes_map:
        buckets[layer[nid]].append(nid)

    is_vertical = direction in ("TD", "TB", "BT")
    dx, dy = (220, 150) if not is_vertical else (200, 160)
    start_x, start_y = 80, 90

    max_layer = max(buckets.keys()) if buckets else 0
    for lyr, nids in sorted(buckets.items()):
        eff_lyr = (max_layer - lyr) if direction in ("RL", "BT") else lyr
        for idx, nid in enumerate(nids):
            n = nodes_map[nid]
            if is_vertical:
                n["x"] = start_x + idx * dx
                n["y"] = start_y + eff_lyr * dy
            else:
                n["x"] = start_x + eff_lyr * dx
                n["y"] = start_y + idx * dy

    # Construir grupos (subgraphs) envolviendo sus nodos
    final_nodes = []
    sg_colors = ["#38bdf8", "#a855f7", "#10b981", "#f59e0b", "#ec4899"]
    for i, sg in enumerate(subgraphs):
        members = [n for n in nodes_map.values() if n.get("subgraph") == sg["id"]]
        if not members:
            continue
        min_x = min(n["x"] for n in members) - 24
        min_y = min(n["y"] for n in members) - 48
        max_x = max(n["x"] + n["width"] for n in members) + 24
        max_y = max(n["y"] + n["height"] for n in members) + 24
        final_nodes.append({
            "id": sg["id"],
            "kind": "group",
            "icon": "stage",
            "title": sg["title"],
            "subtitle": "Subgraph Mermaid",
            "x": min_x,
            "y": min_y,
            "width": max(180, max_x - min_x),
            "height": max(140, max_y - min_y),
            "accent": sg_colors[i % len(sg_colors)],
            "locked": False,
            "z_index": -1,
        })

    for n in nodes_map.values():
        n.pop("subgraph", None)
        final_nodes.append(n)

    src_port, tgt_port = ("bottom", "top") if is_vertical else ("right", "left")
    if direction == "RL":
        src_port, tgt_port = "left", "right"
    elif direction == "BT":
        src_port, tgt_port = "top", "bottom"

    final_edges = [
        {
            **e,
            "source_port": src_port,
            "target_port": tgt_port,
            "routing": "orthogonal" if len(edges_raw) > 5 else "bezier",
        }
        for e in edges_raw
    ]

    return {
        "title": title,
        "theme": "dark",
        "grid_size": 20,
        "nodes": final_nodes,
        "edges": final_edges,
    }
