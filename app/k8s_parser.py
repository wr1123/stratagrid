import yaml

KIND_META = {
    "Ingress": ("traefik", "#06b6d4"),
    "Service": ("network", "#10b981"),
    "Deployment": ("k8s", "#3b82f6"),
    "StatefulSet": ("postgres", "#8b5cf6"),
    "DaemonSet": ("docker", "#6366f1"),
    "CronJob": ("dagster", "#f59e0b"),
    "Job": ("airflow", "#f59e0b"),
    "PersistentVolumeClaim": ("s3", "#ec4899"),
    "ConfigMap": ("note", "#64748b"),
    "Secret": ("firewall", "#ef4444"),
}

TIER_ORDER = {
    "Ingress": 0,
    "Service": 1,
    "Deployment": 2,
    "StatefulSet": 2,
    "DaemonSet": 2,
    "CronJob": 2,
    "Job": 2,
    "PersistentVolumeClaim": 3,
    "ConfigMap": 3,
    "Secret": 3,
}


def _detect_icon(name: str, image: str, default_icon: str) -> str:
    txt = f"{name} {image}".lower()
    if any(k in txt for k in ("postgres", "mysql", "mongo", "mariadb")):
        return "postgres"
    if "redis" in txt:
        return "redis"
    if "kafka" in txt:
        return "kafka"
    if any(k in txt for k in ("nginx", "traefik", "envoy", "haproxy")):
        return "traefik"
    if any(k in txt for k in ("fastapi", "django", "python")):
        return "fastapi"
    if any(k in txt for k in ("ollama", "pytorch", "llm", "ai")):
        return "vector"
    if any(k in txt for k in ("minio", "s3", "garage")):
        return "s3"
    return default_icon


def parse_k8s_to_diagram(yaml_text: str, title: str = "Arquitectura Kubernetes") -> dict:
    docs = [d for d in yaml.safe_load_all(yaml_text) if isinstance(d, dict) and d.get("kind")]
    if not docs:
        raise ValueError("No se encontraron manifiestos Kubernetes válidos (kind + metadata).")

    resources = []
    for idx, doc in enumerate(docs):
        kind = str(doc.get("kind", "")).strip()
        if kind not in KIND_META:
            continue
        meta = doc.get("metadata") or {}
        name = str(meta.get("name") or f"{kind.lower()}-{idx + 1}")
        ns = str(meta.get("namespace") or "default")
        spec = doc.get("spec") or {}

        default_icon, accent = KIND_META[kind]
        image = ""
        badge = ""
        subtitle = kind

        if kind in ("Deployment", "StatefulSet", "DaemonSet"):
            replicas = spec.get("replicas")
            tpl = (spec.get("template") or {}).get("spec") or {}
            containers = tpl.get("containers") or []
            if containers and isinstance(containers[0], dict):
                image = str(containers[0].get("image") or "")
                subtitle = image.split("/")[-1][:28] if image else kind
            if replicas is not None:
                badge = f"{replicas}x"
        elif kind == "Service":
            ports = spec.get("ports") or []
            if ports and isinstance(ports[0], dict):
                p = ports[0].get("port")
                if p:
                    badge = f":{p}"
            svc_type = spec.get("type") or "ClusterIP"
            subtitle = f"Service ({svc_type})"
        elif kind == "Ingress":
            if spec.get("tls"):
                badge = "TLS"
            rules = spec.get("rules") or []
            hosts = [r.get("host") for r in rules if isinstance(r, dict) and r.get("host")]
            subtitle = hosts[0][:28] if hosts else "Ingress"
        elif kind == "PersistentVolumeClaim":
            req = ((spec.get("resources") or {}).get("requests") or {}).get("storage")
            if req:
                badge = str(req)
            subtitle = "PVC Storage"
        elif kind == "CronJob":
            sched = spec.get("schedule")
            if sched:
                subtitle = f"Cron: {sched}"

        labels = (
            ((spec.get("template") or {}).get("metadata") or {}).get("labels")
            or meta.get("labels")
            or {}
        )

        resources.append({
            "id": f"k8s_{idx + 1}",
            "kind": kind,
            "name": name,
            "ns": ns,
            "spec": spec,
            "labels": labels,
            "icon": _detect_icon(name, image, default_icon),
            "accent": accent,
            "subtitle": subtitle,
            "badge": badge,
        })

    if not resources:
        raise ValueError("No se detectaron recursos soportados (Ingress, Service, Deployment, StatefulSet, PVC, etc.).")

    # Agrupar por columna (tier) y calcular posiciones
    tiers = {}
    for r in resources:
        t = TIER_ORDER.get(r["kind"], 2)
        tiers.setdefault(t, []).append(r)

    nodes = []
    node_pos = {}
    col_x = 120
    for tier_idx in sorted(tiers.keys()):
        col = tiers[tier_idx]
        y = 120
        for r in col:
            nodes.append({
                "id": r["id"],
                "kind": "node",
                "icon": r["icon"],
                "title": r["name"],
                "subtitle": r["subtitle"],
                "badge": r["badge"],
                "x": col_x,
                "y": y,
                "width": 168,
                "height": 88,
                "accent": r["accent"],
                "glyphColor": "#ffffff",
                "locked": False,
                "z_index": 1,
            })
            node_pos[r["id"]] = (col_x, y, r["ns"])
            y += 130
        col_x += 250

    # Contenedores por namespace si hay más de un recurso
    ns_groups = {}
    for nid, (nx, ny, ns) in node_pos.items():
        ns_groups.setdefault(ns, []).append((nx, ny))

    group_nodes = []
    for g_idx, (ns, pts) in enumerate(ns_groups.items()):
        if len(pts) < 2 and len(ns_groups) == 1:
            continue
        min_x = min(p[0] for p in pts) - 28
        min_y = min(p[1] for p in pts) - 44
        max_x = max(p[0] for p in pts) + 168 + 28
        max_y = max(p[1] for p in pts) + 88 + 26
        group_nodes.append({
            "id": f"ns_group_{g_idx + 1}",
            "kind": "group",
            "icon": "k8s",
            "title": f"namespace: {ns}",
            "subtitle": "",
            "badge": "K8s",
            "x": min_x,
            "y": min_y,
            "width": max_x - min_x,
            "height": max_y - min_y,
            "accent": "#3b82f6",
            "glyphColor": "#ffffff",
            "locked": False,
            "z_index": 0,
        })

    # Conexiones automáticas: Ingress -> Service -> Workload -> PVC/ConfigMap
    edges = []
    seen = set()

    def add_edge(src, dst, label="", style="solid"):
        if src == dst or (src, dst) in seen:
            return
        seen.add((src, dst))
        edges.append({
            "id": f"e_{len(edges) + 1}",
            "source": src,
            "target": dst,
            "source_port": "right",
            "target_port": "left",
            "routing": "bezier",
            "line_style": style,
            "arrow_start": "none",
            "arrow_end": "stealth",
            "label": label,
            "color": None,
            "animated": False,
        })

    by_kind_name = {(r["kind"], r["name"], r["ns"]): r for r in resources}

    for r in resources:
        if r["kind"] == "Ingress":
            for rule in (r["spec"].get("rules") or []):
                for path in ((rule.get("http") or {}).get("paths") or []):
                    backend = path.get("backend") or {}
                    svc_name = (backend.get("service") or {}).get("name") or backend.get("serviceName")
                    target = by_kind_name.get(("Service", svc_name, r["ns"]))
                    if target:
                        add_edge(r["id"], target["id"], path.get("path") or "HTTP")
        elif r["kind"] == "Service":
            sel = r["spec"].get("selector") or {}
            if sel:
                for w in resources:
                    if w["kind"] in ("Deployment", "StatefulSet", "DaemonSet") and w["ns"] == r["ns"]:
                        if all(w["labels"].get(k) == v for k, v in sel.items()):
                            add_edge(r["id"], w["id"], r["badge"] or "route")
        elif r["kind"] in ("Deployment", "StatefulSet", "DaemonSet"):
            pod_spec = (r["spec"].get("template") or {}).get("spec") or {}
            for vol in (pod_spec.get("volumes") or []):
                pvc_name = (vol.get("persistentVolumeClaim") or {}).get("claimName")
                if pvc_name:
                    target = by_kind_name.get(("PersistentVolumeClaim", pvc_name, r["ns"]))
                    if target:
                        add_edge(r["id"], target["id"], "mount", "dashed")
                cm_name = (vol.get("configMap") or {}).get("name")
                if cm_name:
                    target = by_kind_name.get(("ConfigMap", cm_name, r["ns"]))
                    if target:
                        add_edge(r["id"], target["id"], "config", "dashed")

    return {
        "id": "k8s-import",
        "title": title,
        "theme": "dark",
        "grid_size": 20,
        "nodes": group_nodes + nodes,
        "edges": edges,
    }
