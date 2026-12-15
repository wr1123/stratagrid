use std::collections::{BTreeMap, HashMap, VecDeque};

use regex::Regex;
use serde_json::{json, Value};

const ICON_RULES: &[(&str, &str, &str)] = &[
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
];

fn detect_icon(text: &str) -> (&'static str, &'static str) {
    let low = text.to_ascii_lowercase();
    for (pat, icon, accent) in ICON_RULES {
        if Regex::new(pat).unwrap().is_match(&low) {
            return (icon, accent);
        }
    }
    ("code", "#38bdf8")
}

fn parse_node_token(raw: &str) -> (String, String, String) {
    let s = raw.trim();
    let re = Regex::new(
        r#"^([A-Za-z0-9_.-]+)\s*(?:\(\((.+?)\)\)|\[\((.+?)\)\]|\(\[(.+?)\]\)|\{\{(.+?)\}\}|\[(.+?)\]|\((.+?)\)|\{(.+?)\})?$"#,
    )
    .unwrap();
    let Some(caps) = re.captures(s) else {
        let re_clean = Regex::new(r"[^A-Za-z0-9_.-]+").unwrap();
        let nid = re_clean.replace_all(s, "_").to_string();
        return (if nid.is_empty() { "node".into() } else { nid }, s.to_string(), String::new());
    };
    let nid = caps[1].to_string();
    let label: String = (2..=8)
        .find_map(|i| caps.get(i).map(|m| m.as_str()))
        .unwrap_or(&nid)
        .trim()
        .trim_matches('"')
        .trim_matches('\'')
        .to_string();
    let br_re = Regex::new(r"(?i)<br\s*/?>|\\n").unwrap();
    let mut parts = br_re.splitn(&label, 2);
    let title = parts.next().unwrap_or("").trim().to_string();
    let subtitle = parts.next().unwrap_or("").trim().to_string();
    (
        nid.clone(),
        if title.is_empty() { nid } else { title },
        subtitle,
    )
}

struct MNode {
    id: String,
    icon: &'static str,
    title: String,
    subtitle: String,
    accent: &'static str,
    subgraph: Option<String>,
    x: i64,
    y: i64,
}

struct MEdge {
    id: String,
    source: String,
    target: String,
    line_style: &'static str,
    arrow_start: &'static str,
    arrow_end: &'static str,
    label: String,
    animated: bool,
}

pub fn parse_mermaid_to_diagram(code: &str, title: &str) -> Result<Value, String> {
    let hdr_re = Regex::new(r"(?i)^(?:flowchart|graph)\s+(LR|RL|TD|TB|BT)\b").unwrap();
    let sg_re = Regex::new(r"(?i)^subgraph\s+(.+)$").unwrap();
    let edge_re = Regex::new(
        r"^(.+?)\s*(?:--\s+([^->=]+?)\s+(-->|-.->|==>)|(-->|-.->|==>|<-->|---)\s*(?:\|([^|]+)\|)?)\s*(.+)$",
    )
    .unwrap();
    let standalone_re = Regex::new(r"^[A-Za-z0-9_.-]+\s*[\[\(\{]").unwrap();
    let slug_re = Regex::new(r"[^a-zA-Z0-9_]+").unwrap();

    let mut direction = "LR".to_string();
    let mut nodes_map: HashMap<String, MNode> = HashMap::new();
    let mut node_order: Vec<String> = Vec::new();
    let mut edges_raw: Vec<MEdge> = Vec::new();
    let mut subgraphs: Vec<(String, String)> = Vec::new();
    let mut sg_stack: Vec<String> = Vec::new();

    let ensure_node = |token: &str,
                       nodes_map: &mut HashMap<String, MNode>,
                       node_order: &mut Vec<String>,
                       sg_stack: &[String]|
     -> String {
        let (nid, lbl, sub) = parse_node_token(token);
        if let Some(existing) = nodes_map.get_mut(&nid) {
            if !lbl.is_empty() && lbl != nid && existing.title == nid {
                let (icon, accent) = detect_icon(&format!("{nid} {lbl} {sub}"));
                existing.title = lbl.chars().take(36).collect();
                existing.icon = icon;
                existing.accent = accent;
            }
            if !sub.is_empty() && existing.subtitle.is_empty() {
                existing.subtitle = sub.chars().take(40).collect();
            }
            if existing.subgraph.is_none() {
                existing.subgraph = sg_stack.last().cloned();
            }
        } else {
            let (icon, accent) = detect_icon(&format!("{nid} {lbl} {sub}"));
            node_order.push(nid.clone());
            nodes_map.insert(
                nid.clone(),
                MNode {
                    id: nid.clone(),
                    icon,
                    title: lbl.chars().take(36).collect(),
                    subtitle: sub.chars().take(40).collect(),
                    accent,
                    subgraph: sg_stack.last().cloned(),
                    x: 0,
                    y: 0,
                },
            );
        }
        nid
    };

    for raw_ln in code.lines() {
        let ln = raw_ln.trim();
        if ln.is_empty()
            || ln.starts_with("%%")
            || ln.starts_with("classDef ")
            || ln.starts_with("style ")
            || ln.starts_with("linkStyle ")
        {
            continue;
        }
        if let Some(c) = hdr_re.captures(ln) {
            direction = c[1].to_ascii_uppercase();
            continue;
        }
        if let Some(c) = sg_re.captures(ln) {
            let raw_sg = c[1].trim();
            let (mut sg_id, mut sg_title, _) = parse_node_token(raw_sg);
            if !raw_sg.contains('[') && raw_sg.contains('"') {
                sg_title = raw_sg.trim_matches('"').to_string();
                sg_id = slug_re.replace_all(&sg_title, "_").to_ascii_lowercase();
            }
            let full_id = format!("sg_{}_{}", subgraphs.len() + 1, sg_id);
            subgraphs.push((full_id.clone(), sg_title));
            sg_stack.push(full_id);
            continue;
        }
        if ln.eq_ignore_ascii_case("end") {
            sg_stack.pop();
            continue;
        }
        if let Some(c) = edge_re.captures(ln) {
            let lhs = c[1].trim();
            let op = c.get(3).or_else(|| c.get(4)).map(|m| m.as_str()).unwrap_or("-->");
            let edge_label = c
                .get(2)
                .or_else(|| c.get(5))
                .map(|m| m.as_str().trim().trim_matches('"'))
                .unwrap_or("")
                .to_string();
            let rhs = c[6].trim();

            let src_id = ensure_node(lhs, &mut nodes_map, &mut node_order, &sg_stack);
            let tgt_id = ensure_node(rhs, &mut nodes_map, &mut node_order, &sg_stack);

            let line_style = if op.contains("-.") {
                "dashed"
            } else if op.contains("==") {
                "thick"
            } else {
                "solid"
            };
            edges_raw.push(MEdge {
                id: format!("me_{}", edges_raw.len() + 1),
                source: src_id,
                target: tgt_id,
                line_style,
                arrow_start: if op == "<-->" { "stealth" } else { "none" },
                arrow_end: if op == "---" { "none" } else { "stealth" },
                label: edge_label,
                animated: line_style == "dashed",
            });
            continue;
        }
        if standalone_re.is_match(ln) {
            ensure_node(ln, &mut nodes_map, &mut node_order, &sg_stack);
        }
    }

    if nodes_map.is_empty() {
        return Err("No se encontraron nodos ni conexiones válidas en el código Mermaid.".into());
    }

    let mut adj: HashMap<String, Vec<String>> = HashMap::new();
    let mut indeg: HashMap<String, usize> = node_order.iter().map(|id| (id.clone(), 0)).collect();
    for e in &edges_raw {
        if e.source != e.target {
            adj.entry(e.source.clone()).or_default().push(e.target.clone());
            *indeg.entry(e.target.clone()).or_insert(0) += 1;
        }
    }

    let mut layer: HashMap<String, usize> = node_order.iter().map(|id| (id.clone(), 0)).collect();
    let mut q: VecDeque<String> = node_order
        .iter()
        .filter(|id| indeg.get(*id).copied().unwrap_or(0) == 0)
        .cloned()
        .collect();
    while let Some(u) = q.pop_front() {
        let lu = layer[&u];
        if let Some(nbrs) = adj.get(&u) {
            for v in nbrs {
                let lv = layer.entry(v.clone()).or_insert(0);
                if lu + 1 > *lv {
                    *lv = lu + 1;
                }
                let d = indeg.entry(v.clone()).or_insert(1);
                *d = d.saturating_sub(1);
                if *d == 0 {
                    q.push_back(v.clone());
                }
            }
        }
    }

    let mut buckets: BTreeMap<usize, Vec<String>> = BTreeMap::new();
    for id in &node_order {
        buckets.entry(layer[id]).or_default().push(id.clone());
    }

    let is_vertical = matches!(direction.as_str(), "TD" | "TB" | "BT");
    let (dx, dy): (i64, i64) = if is_vertical { (200, 160) } else { (220, 150) };
    let max_layer = buckets.keys().copied().max().unwrap_or(0);

    for (lyr, nids) in buckets {
        let eff_lyr = if matches!(direction.as_str(), "RL" | "BT") {
            max_layer - lyr
        } else {
            lyr
        } as i64;
        for (idx, nid) in nids.into_iter().enumerate() {
            if let Some(n) = nodes_map.get_mut(&nid) {
                if is_vertical {
                    n.x = 80 + (idx as i64) * dx;
                    n.y = 90 + eff_lyr * dy;
                } else {
                    n.x = 80 + eff_lyr * dx;
                    n.y = 90 + (idx as i64) * dy;
                }
            }
        }
    }

    let mut final_nodes = Vec::new();
    let sg_colors = ["#38bdf8", "#a855f7", "#10b981", "#f59e0b", "#ec4899"];
    for (i, (sg_id, sg_title)) in subgraphs.into_iter().enumerate() {
        let members: Vec<&MNode> = nodes_map
            .values()
            .filter(|n| n.subgraph.as_deref() == Some(sg_id.as_str()))
            .collect();
        if members.is_empty() {
            continue;
        }
        let min_x = members.iter().map(|n| n.x).min().unwrap() - 24;
        let min_y = members.iter().map(|n| n.y).min().unwrap() - 48;
        let max_x = members.iter().map(|n| n.x + 144).max().unwrap() + 24;
        let max_y = members.iter().map(|n| n.y + 94).max().unwrap() + 24;
        final_nodes.push(json!({
            "id": sg_id,
            "kind": "group",
            "icon": "stage",
            "title": sg_title,
            "subtitle": "Subgraph Mermaid",
            "x": min_x,
            "y": min_y,
            "width": (max_x - min_x).max(180),
            "height": (max_y - min_y).max(140),
            "accent": sg_colors[i % sg_colors.len()],
            "locked": false,
            "z_index": -1,
        }));
    }

    for id in &node_order {
        let n = &nodes_map[id];
        final_nodes.push(json!({
            "id": n.id,
            "kind": "node",
            "icon": n.icon,
            "title": n.title,
            "subtitle": n.subtitle,
            "accent": n.accent,
            "glyphColor": "#ffffff",
            "x": n.x,
            "y": n.y,
            "width": 144,
            "height": 94,
        }));
    }

    let (src_port, tgt_port) = match direction.as_str() {
        "RL" => ("left", "right"),
        "BT" => ("top", "bottom"),
        "TD" | "TB" => ("bottom", "top"),
        _ => ("right", "left"),
    };
    let routing = if edges_raw.len() > 5 { "orthogonal" } else { "bezier" };

    let final_edges: Vec<Value> = edges_raw
        .into_iter()
        .map(|e| {
            json!({
                "id": e.id,
                "source": e.source,
                "target": e.target,
                "source_port": src_port,
                "target_port": tgt_port,
                "routing": routing,
                "line_style": e.line_style,
                "arrow_start": e.arrow_start,
                "arrow_end": e.arrow_end,
                "label": e.label,
                "animated": e.animated,
            })
        })
        .collect();

    Ok(json!({
        "title": title,
        "theme": "dark",
        "grid_size": 20,
        "nodes": final_nodes,
        "edges": final_edges,
    }))
}
