use std::collections::{HashMap, HashSet};

use regex::Regex;
use serde_json::{json, Value};

pub fn parse_sql_to_diagram(sql_text: &str, title: &str) -> Result<Value, String> {
    let table_re = Regex::new(
        r#"(?is)CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"\[]?(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)[`"\]]?\s*\((.*?)\)\s*;"#,
    )
    .unwrap();
    let fk_re = Regex::new(
        r#"(?i)REFERENCES\s+[`"\[]?(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)[`"\]]?(?:\s*\(([^)]+)\))?"#,
    )
    .unwrap();

    let mut tables: HashMap<String, (String, Vec<String>, bool)> = HashMap::new();
    let mut order = Vec::new();
    let mut fks = Vec::new();

    for cap in table_re.captures_iter(sql_text) {
        let tname = cap[1].to_string();
        let body = &cap[2];
        let mut cols = Vec::new();
        let mut has_pk = false;

        for raw_line in body.lines() {
            let line = raw_line.trim().trim_end_matches(',');
            if line.is_empty() || line.starts_with("--") {
                continue;
            }
            let upper = line.to_ascii_uppercase();
            for fk_cap in fk_re.captures_iter(line) {
                fks.push((tname.clone(), fk_cap[1].to_string()));
            }
            if ["PRIMARY KEY", "FOREIGN KEY", "CONSTRAINT", "UNIQUE", "INDEX", "KEY", "CHECK"]
                .iter()
                .any(|kw| upper.starts_with(kw))
            {
                if upper.starts_with("PRIMARY KEY") {
                    has_pk = true;
                }
                continue;
            }
            if let Some(first) = line.split_whitespace().next() {
                let col_name = first.trim_matches(|c| matches!(c, '`' | '"' | '[' | ']'));
                if !col_name.is_empty() {
                    cols.push(col_name.to_string());
                    if upper.contains("PRIMARY KEY") {
                        has_pk = true;
                    }
                }
            }
        }

        let key = tname.to_ascii_lowercase();
        if !tables.contains_key(&key) {
            order.push(key.clone());
        }
        tables.insert(key, (tname, cols, has_pk));
    }

    if order.is_empty() {
        return Err("No se encontraron sentencias CREATE TABLE (...) terminadas en ';'.".into());
    }

    let mut nodes = Vec::new();
    let mut id_map = HashMap::new();
    for (idx, key) in order.iter().enumerate() {
        let (tname, cols, has_pk) = &tables[key];
        let nid = format!("tbl_{}", idx + 1);
        id_map.insert(key.clone(), nid.clone());
        let row = idx / 3;
        let col = idx % 3;
        let preview = if cols.is_empty() {
            "Tabla SQL".to_string()
        } else {
            let head: Vec<&str> = cols.iter().take(3).map(String::as_str).collect();
            format!("{}{}", head.join(", "), if cols.len() > 3 { "…" } else { "" })
        };
        nodes.push(json!({
            "id": nid,
            "kind": "node",
            "icon": "database",
            "title": tname,
            "subtitle": preview,
            "badge": format!("{} cols", cols.len()),
            "x": 100 + col * 250,
            "y": 100 + row * 150,
            "width": 176,
            "height": 88,
            "accent": if *has_pk { "#8b5cf6" } else { "#3b82f6" },
            "glyphColor": "#ffffff",
            "locked": false,
            "z_index": 1,
        }));
    }

    let mut edges = Vec::new();
    let mut seen = HashSet::new();
    for (src_name, ref_name) in fks {
        let s_id = id_map.get(&src_name.to_ascii_lowercase());
        let t_id = id_map.get(&ref_name.to_ascii_lowercase());
        if let (Some(s), Some(t)) = (s_id, t_id) {
            if s != t && seen.insert((s.clone(), t.clone())) {
                edges.push(json!({
                    "id": format!("fk_{}", edges.len() + 1),
                    "source": s,
                    "target": t,
                    "source_port": "right",
                    "target_port": "left",
                    "routing": "bezier",
                    "line_style": "solid",
                    "arrow_start": "none",
                    "arrow_end": "stealth",
                    "label": "FK",
                    "color": null,
                    "animated": false,
                }));
            }
        }
    }

    Ok(json!({
        "id": "sql-import",
        "title": title,
        "theme": "dark",
        "grid_size": 20,
        "nodes": nodes,
        "edges": edges,
    }))
}
