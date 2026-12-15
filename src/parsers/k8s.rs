use std::collections::{BTreeMap, HashMap, HashSet};

use serde::Deserialize;
use serde_json::{json, Value};
use serde_yaml_ng::Value as YamlValue;

fn kind_meta(kind: &str) -> Option<(&'static str, &'static str, usize)> {
    match kind {
        "Ingress" => Some(("gateway", "#06b6d4", 0)),
        "Service" => Some(("nginx", "#10b981", 1)),
        "Deployment" => Some(("k8s", "#3b82f6", 2)),
        "StatefulSet" => Some(("database", "#8b5cf6", 2)),
        "DaemonSet" => Some(("server", "#6366f1", 2)),
        "CronJob" | "Job" => Some(("scheduler", "#f59e0b", 2)),
        "PersistentVolumeClaim" => Some(("storage", "#ec4899", 3)),
        "ConfigMap" => Some(("code", "#64748b", 3)),
        "Secret" => Some(("security", "#ef4444", 3)),
        _ => None,
    }
}

fn detect_icon(name: &str, image: &str, default_icon: &'static str) -> &'static str {
    let txt = format!("{name} {image}").to_ascii_lowercase();
    if ["postgres", "mysql", "mongo", "mariadb"].iter().any(|k| txt.contains(k)) {
        return "database";
    }
    if txt.contains("redis") { return "redis"; }
    if txt.contains("kafka") { return "kafka"; }
    if ["nginx", "traefik", "envoy", "haproxy"].iter().any(|k| txt.contains(k)) {
        return "nginx";
    }
    if ["fastapi", "django", "python"].iter().any(|k| txt.contains(k)) {
        return "python";
    }
    if ["ollama", "pytorch", "llm", "ai"].iter().any(|k| txt.contains(k)) {
        return "ai";
    }
    if ["minio", "s3", "garage"].iter().any(|k| txt.contains(k)) {
        return "storage";
    }
    default_icon
}

struct K8sRes {
    id: String,
    kind: String,
    name: String,
    ns: String,
    spec: YamlValue,
    labels: HashMap<String, String>,
    icon: &'static str,
    accent: &'static str,
    tier: usize,
    subtitle: String,
    badge: String,
}

fn extract_labels(val: Option<&YamlValue>) -> HashMap<String, String> {
    let mut out = HashMap::new();
    if let Some(map) = val.and_then(|v| v.as_mapping()) {
        for (k, v) in map {
            if let (Some(ks), Some(vs)) = (k.as_str(), v.as_str()) {
                out.insert(ks.to_string(), vs.to_string());
            }
        }
    }
    out
}

pub fn parse_k8s_to_diagram(yaml_text: &str, title: &str) -> Result<Value, String> {
    let mut docs = Vec::new();
    for doc in serde_yaml_ng::Deserializer::from_str(yaml_text) {
        if let Ok(val) = YamlValue::deserialize(doc) {
            if val.is_mapping() && val.get("kind").and_then(|v| v.as_str()).is_some() {
                docs.push(val);
            }
        }
    }
    if docs.is_empty() {
        return Err("No se encontraron manifiestos Kubernetes válidos (kind + metadata).".into());
    }

    let mut resources = Vec::new();
    for (idx, doc) in docs.into_iter().enumerate() {
        let kind = doc.get("kind").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let Some((def_icon, accent, tier)) = kind_meta(&kind) else { continue };

        let meta = doc.get("metadata");
        let name = meta
            .and_then(|m| m.get("name"))
            .and_then(|v| v.as_str())
            .map(String::from)
            .unwrap_or_else(|| format!("{}-{}", kind.to_ascii_lowercase(), idx + 1));
        let ns = meta
            .and_then(|m| m.get("namespace"))
            .and_then(|v| v.as_str())
            .unwrap_or("default")
            .to_string();
        let spec = doc.get("spec").cloned().unwrap_or(YamlValue::Null);

        let mut image = String::new();
        let mut badge = String::new();
        let mut subtitle = kind.clone();

        match kind.as_str() {
            "Deployment" | "StatefulSet" | "DaemonSet" => {
                if let Some(r) = spec.get("replicas").and_then(|v| v.as_i64()) {
                    badge = format!("{r}x");
                }
                if let Some(img) = spec
                    .get("template")
                    .and_then(|t| t.get("spec"))
                    .and_then(|s| s.get("containers"))
                    .and_then(|c| c.as_sequence())
                    .and_then(|seq| seq.first())
                    .and_then(|c| c.get("image"))
                    .and_then(|v| v.as_str())
                {
                    image = img.to_string();
                    subtitle = img.rsplit('/').next().unwrap_or(img).chars().take(28).collect();
                }
            }
            "Service" => {
                if let Some(p) = spec
                    .get("ports")
                    .and_then(|v| v.as_sequence())
                    .and_then(|s| s.first())
                    .and_then(|p| p.get("port"))
                    .and_then(|v| v.as_i64())
                {
                    badge = format!(":{p}");
                }
                let st = spec.get("type").and_then(|v| v.as_str()).unwrap_or("ClusterIP");
                subtitle = format!("Service ({st})");
            }
            "Ingress" => {
                if spec.get("tls").is_some_and(|v| !v.is_null()) {
                    badge = "TLS".into();
                }
                if let Some(h) = spec
                    .get("rules")
                    .and_then(|v| v.as_sequence())
                    .and_then(|s| s.first())
                    .and_then(|r| r.get("host"))
                    .and_then(|v| v.as_str())
                {
                    subtitle = h.chars().take(28).collect();
                }
            }
            "PersistentVolumeClaim" => {
                if let Some(req) = spec
                    .get("resources")
                    .and_then(|r| r.get("requests"))
                    .and_then(|r| r.get("storage"))
                    .and_then(|v| v.as_str())
                {
                    badge = req.to_string();
                }
                subtitle = "PVC Storage".into();
            }
            "CronJob" => {
                if let Some(sc) = spec.get("schedule").and_then(|v| v.as_str()) {
                    subtitle = format!("Cron: {sc}");
                }
            }
            _ => {}
        }

        let tpl_labels = extract_labels(
            spec.get("template")
                .and_then(|t| t.get("metadata"))
                .and_then(|m| m.get("labels")),
        );
        let labels = if !tpl_labels.is_empty() {
            tpl_labels
        } else {
            extract_labels(meta.and_then(|m| m.get("labels")))
        };

        resources.push(K8sRes {
            id: format!("k8s_{}", idx + 1),
            icon: detect_icon(&name, &image, def_icon),
            kind,
            name,
            ns,
            spec,
            labels,
            accent,
            tier,
            subtitle,
            badge,
        });
    }

    if resources.is_empty() {
        return Err("No se detectaron recursos soportados (Ingress, Service, Deployment, StatefulSet, PVC, etc.).".into());
    }

    let mut tiers: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for (i, r) in resources.iter().enumerate() {
        tiers.entry(r.tier).or_default().push(i);
    }

    let mut nodes = Vec::new();
    let mut ns_groups: BTreeMap<String, Vec<(i64, i64)>> = BTreeMap::new();
    let mut col_x: i64 = 120;

    for (_, indices) in tiers {
        let mut y: i64 = 120;
        for i in indices {
            let r = &resources[i];
            nodes.push(json!({
                "id": r.id,
                "kind": "node",
                "icon": r.icon,
                "title": r.name,
                "subtitle": r.subtitle,
                "badge": r.badge,
                "x": col_x,
                "y": y,
                "width": 168,
                "height": 88,
                "accent": r.accent,
                "glyphColor": "#ffffff",
                "locked": false,
                "z_index": 1,
            }));
            ns_groups.entry(r.ns.clone()).or_default().push((col_x, y));
            y += 130;
        }
        col_x += 250;
    }

    let mut group_nodes = Vec::new();
    let total_ns = ns_groups.len();
    for (g_idx, (ns, pts)) in ns_groups.into_iter().enumerate() {
        if pts.len() < 2 && total_ns == 1 {
            continue;
        }
        let min_x = pts.iter().map(|p| p.0).min().unwrap_or(0) - 28;
        let min_y = pts.iter().map(|p| p.1).min().unwrap_or(0) - 44;
        let max_x = pts.iter().map(|p| p.0).max().unwrap_or(0) + 168 + 28;
        let max_y = pts.iter().map(|p| p.1).max().unwrap_or(0) + 88 + 26;
        group_nodes.push(json!({
            "id": format!("ns_group_{}", g_idx + 1),
            "kind": "group",
            "icon": "k8s",
            "title": format!("namespace: {ns}"),
            "subtitle": "",
            "badge": "K8s",
            "x": min_x,
            "y": min_y,
            "width": max_x - min_x,
            "height": max_y - min_y,
            "accent": "#3b82f6",
            "glyphColor": "#ffffff",
            "locked": false,
            "z_index": 0,
        }));
    }

    let mut by_key: HashMap<(&str, &str, &str), &str> = HashMap::new();
    for r in &resources {
        by_key.insert((&r.kind, &r.name, &r.ns), &r.id);
    }

    let mut edges = Vec::new();
    let mut seen = HashSet::new();
    let mut add_edge = |src: &str, dst: &str, label: &str, style: &str| {
        if src == dst || !seen.insert((src.to_string(), dst.to_string())) {
            return;
        }
        edges.push(json!({
            "id": format!("e_{}", edges.len() + 1),
            "source": src,
            "target": dst,
            "source_port": "right",
            "target_port": "left",
            "routing": "bezier",
            "line_style": style,
            "arrow_start": "none",
            "arrow_end": "stealth",
            "label": label,
            "color": null,
            "animated": false,
        }));
    };

    for r in &resources {
        if r.kind == "Ingress" {
            if let Some(rules) = r.spec.get("rules").and_then(|v| v.as_sequence()) {
                for rule in rules {
                    if let Some(paths) = rule.get("http").and_then(|h| h.get("paths")).and_then(|v| v.as_sequence()) {
                        for p in paths {
                            let backend = p.get("backend");
                            let svc_name = backend
                                .and_then(|b| b.get("service"))
                                .and_then(|s| s.get("name"))
                                .and_then(|v| v.as_str())
                                .or_else(|| backend.and_then(|b| b.get("serviceName")).and_then(|v| v.as_str()));
                            if let Some(sn) = svc_name {
                                if let Some(&tid) = by_key.get(&("Service", sn, r.ns.as_str())) {
                                    let lbl = p.get("path").and_then(|v| v.as_str()).unwrap_or("HTTP");
                                    add_edge(&r.id, tid, lbl, "solid");
                                }
                            }
                        }
                    }
                }
            }
        } else if r.kind == "Service" {
            let sel = extract_labels(r.spec.get("selector"));
            if !sel.is_empty() {
                for w in &resources {
                    if matches!(w.kind.as_str(), "Deployment" | "StatefulSet" | "DaemonSet")
                        && w.ns == r.ns
                        && sel.iter().all(|(k, v)| w.labels.get(k) == Some(v))
                    {
                        let lbl = if r.badge.is_empty() { "route" } else { &r.badge };
                        add_edge(&r.id, &w.id, lbl, "solid");
                    }
                }
            }
        } else if matches!(r.kind.as_str(), "Deployment" | "StatefulSet" | "DaemonSet") {
            if let Some(vols) = r.spec.get("template").and_then(|t| t.get("spec")).and_then(|s| s.get("volumes")).and_then(|v| v.as_sequence()) {
                for vol in vols {
                    if let Some(pvc) = vol.get("persistentVolumeClaim").and_then(|p| p.get("claimName")).and_then(|v| v.as_str()) {
                        if let Some(&tid) = by_key.get(&("PersistentVolumeClaim", pvc, r.ns.as_str())) {
                            add_edge(&r.id, tid, "mount", "dashed");
                        }
                    }
                    if let Some(cm) = vol.get("configMap").and_then(|c| c.get("name")).and_then(|v| v.as_str()) {
                        if let Some(&tid) = by_key.get(&("ConfigMap", cm, r.ns.as_str())) {
                            add_edge(&r.id, tid, "config", "dashed");
                        }
                    }
                }
            }
        }
    }

    group_nodes.extend(nodes);
    Ok(json!({
        "id": "k8s-import",
        "title": title,
        "theme": "dark",
        "grid_size": 20,
        "nodes": group_nodes,
        "edges": edges,
    }))
}
