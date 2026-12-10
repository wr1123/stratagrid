import re

TABLE_RE = re.compile(
    r'CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"\[]?(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)[`"\]]?\s*\((.*?)\)\s*;',
    re.IGNORECASE | re.DOTALL,
)
FK_RE = re.compile(
    r'REFERENCES\s+[`"\[]?(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)[`"\]]?(?:\s*\(([^)]+)\))?',
    re.IGNORECASE,
)


def parse_sql_to_diagram(sql_text: str, title: str = "Esquema SQL") -> dict:
    matches = list(TABLE_RE.finditer(sql_text))
    if not matches:
        raise ValueError("No se encontraron sentencias CREATE TABLE (...) terminadas en ';'.")

    tables = {}
    order = []
    fks = []

    for m in matches:
        tname = m.group(1)
        body = m.group(2)
        cols = []
        pks = []

        for raw_line in body.splitlines():
            line = raw_line.strip().rstrip(",")
            if not line or line.startswith("--"):
                continue
            upper = line.upper()
            for fk_m in FK_RE.finditer(line):
                ref_table = fk_m.group(1)
                fks.append((tname, ref_table))
            if upper.startswith(("PRIMARY KEY", "FOREIGN KEY", "CONSTRAINT", "UNIQUE", "INDEX", "KEY", "CHECK")):
                continue
            col_name = line.split()[0].strip('`"[]')
            cols.append(col_name)
            if "PRIMARY KEY" in upper:
                pks.append(col_name)

        tables[tname.lower()] = {
            "name": tname,
            "cols": cols,
            "pks": pks,
        }
        order.append(tname.lower())

    nodes = []
    id_map = {}
    cols_per_row = 3
    for idx, key in enumerate(order):
        t = tables[key]
        nid = f"tbl_{idx + 1}"
        id_map[key] = nid
        row, col = divmod(idx, cols_per_row)
        preview = ", ".join(t["cols"][:3]) + ("…" if len(t["cols"]) > 3 else "")
        nodes.append({
            "id": nid,
            "kind": "node",
            "icon": "postgres",
            "title": t["name"],
            "subtitle": preview or "Tabla SQL",
            "badge": f"{len(t['cols'])} cols",
            "x": 100 + col * 250,
            "y": 100 + row * 150,
            "width": 176,
            "height": 88,
            "accent": "#8b5cf6" if t["pks"] else "#3b82f6",
            "glyphColor": "#ffffff",
            "locked": False,
            "z_index": 1,
        })

    edges = []
    seen = set()
    for src_name, ref_name in fks:
        s_id = id_map.get(src_name.lower())
        t_id = id_map.get(ref_name.lower())
        if s_id and t_id and s_id != t_id and (s_id, t_id) not in seen:
            seen.add((s_id, t_id))
            edges.append({
                "id": f"fk_{len(edges) + 1}",
                "source": s_id,
                "target": t_id,
                "source_port": "right",
                "target_port": "left",
                "routing": "bezier",
                "line_style": "solid",
                "arrow_start": "none",
                "arrow_end": "stealth",
                "label": "FK",
                "color": None,
                "animated": False,
            })

    return {
        "id": "sql-import",
        "title": title,
        "theme": "dark",
        "grid_size": 20,
        "nodes": nodes,
        "edges": edges,
    }
