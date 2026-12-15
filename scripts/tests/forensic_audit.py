#!/usr/bin/env python3
import argparse, concurrent.futures, datetime, http.cookiejar, json, os, sqlite3, subprocess, sys, time, urllib.error, urllib.request
from pathlib import Path

def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--base", default="http://127.0.0.1:8196")
    p.add_argument("--container", default="stratagrid-v2-test")
    p.add_argument("--data-dir", default=os.path.expanduser("~/docker/stratagrid-v2/data"))
    p.add_argument("--user", default="admin")
    p.add_argument("--password", required=True)
    return p.parse_args()

def make_client():
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    def req(method, url, body=None, headers=None, timeout=10):
        hdrs = dict(headers or {})
        data = None
        if isinstance(body, (dict, list)):
            data = json.dumps(body).encode("utf-8")
            hdrs.setdefault("Content-Type", "application/json")
        elif isinstance(body, str):
            data = body.encode("utf-8")
        elif isinstance(body, bytes):
            data = body
        r = urllib.request.Request(url, data=data, headers=hdrs, method=method)
        try:
            with opener.open(r, timeout=timeout) as resp:
                return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
        except urllib.error.HTTPError as e:
            return e.code, {k.lower(): v for k, v in e.headers.items()}, e.read()
        except Exception as e:
            return 0, {}, str(e).encode()
    return req, cj

def sh(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    return p.returncode, (p.stdout or "").strip(), (p.stderr or "").strip()

def main():
    args = parse_args()
    B = args.base.rstrip("/")
    findings = []

    def rec(section, name, status, detail=""):
        # status: PASS | WARN | FAIL
        findings.append({"section": section, "name": name, "status": status, "detail": detail})
        print(f"  [{status:4s}] {name}" + (f" -> {detail}" if detail else ""))

    print("=== 1. FORENSE DE CONTENEDOR Y BINARIO ===")
    _, uid_out, _ = sh(["docker", "exec", args.container, "id"])
    rec("container", "Proceso no-root (uid=1000 appuser)", "PASS" if "uid=1000(appuser)" in uid_out else "FAIL", uid_out)

    _, tools_out, _ = sh(["docker", "exec", args.container, "sh", "-c", "for b in python3 pip cargo gcc sh; do command -v $b 2>/dev/null || true; done"])
    has_py = "python" in tools_out or "cargo" in tools_out or "gcc" in tools_out
    rec("container", "Runtime mínimo sin Python/Cargo/GCC", "PASS" if not has_py else "WARN", tools_out.replace("\n", ", "))

    _, bin_out, _ = sh(["docker", "exec", args.container, "ls", "-lh", "/usr/local/bin/stratagrid"])
    rec("container", "Binario Rust compilado y presente", "PASS" if "stratagrid" in bin_out else "FAIL", bin_out)

    _, img_size, _ = sh(["docker", "images", "--format", "{{.Repository}}:{{.Tag}} -> {{.Size}}", "stratagrid:2.0.0-beta.1"])
    rec("container", "Tamaño de imagen Docker", "PASS", img_size)

    print("\n=== 2. FORENSE DE SQLITE (INTEGRIDAD Y WAL) ===")
    db_path = Path(args.data_dir) / "stratagrid.db"
    if db_path.exists():
        con = sqlite3.connect(str(db_path))
        integ = con.execute("PRAGMA integrity_check;").fetchone()[0]
        jmode = con.execute("PRAGMA journal_mode;").fetchone()[0]
        users_n = con.execute("SELECT COUNT(*) FROM users;").fetchone()[0]
        sess_n = con.execute("SELECT COUNT(*) FROM user_sessions;").fetchone()[0]
        con.close()
        rec("sqlite", "PRAGMA integrity_check", "PASS" if integ == "ok" else "FAIL", integ)
        rec("sqlite", "Modo WAL activo", "PASS" if jmode.lower() == "wal" else "WARN", jmode)
        rec("sqlite", "Conteo de usuarios y sesiones", "PASS", f"users={users_n}, sessions={sess_n}, size={db_path.stat().st_size} B")
    else:
        rec("sqlite", "Archivo stratagrid.db localizado", "FAIL", str(db_path))

    print("\n=== 3. CABECERAS HTTP DE SEGURIDAD ===")
    anon, _ = make_client()
    st, hdrs, _ = anon("GET", f"{B}/login")
    rec("headers", "GET /login disponible", "PASS" if st == 200 else "FAIL", f"HTTP {st}")
    for h in ("x-content-type-options", "content-security-policy", "referrer-policy"):
        val = hdrs.get(h, "")
        rec("headers", f"Cabecera {h}", "PASS" if val else "WARN", val or "ausente (recomendado añadir en Axum o Cloudflare)")
    srv = hdrs.get("server", "")
    rec("headers", "Sin fuga de versión en cabecera Server", "PASS" if not srv else "WARN", srv or "no expuesta")

    print("\n=== 4. IDOR / AISLAMIENTO MULTI-USUARIO ===")
    adm, _ = make_client()
    st, _, _ = adm("POST", f"{B}/api/auth/login", {"username": args.user, "password": args.password})
    if st != 200:
        rec("idor", "Login admin", "FAIL", f"HTTP {st}")
        sys.exit(1)

    ts = int(time.time())
    ua, ub = f"qa_a_{ts}", f"qa_b_{ts}"
    ids = []
    for u in (ua, ub):
        st, _, raw = adm("POST", f"{B}/api/auth/admin/users", {
            "username": u, "display_name": u, "email": f"{u}@example.com",
            "password": "UserPass123!", "role_name": "editor"
        })
        if st == 200:
            ids.append(json.loads(raw)["user"]["id"])

    if len(ids) == 2:
        ca, _ = make_client()
        cb, _ = make_client()
        ca("POST", f"{B}/api/auth/login", {"username": ua, "password": "UserPass123!"})
        cb("POST", f"{B}/api/auth/login", {"username": ub, "password": "UserPass123!"})

        secret_id = f"secreto_{ts}"
        ca("POST", f"{B}/api/diagrams", {"id": secret_id, "title": "Secreto A", "nodes": [], "edges": []})
        ca("POST", f"{B}/api/files/sgrid", {"id": secret_id, "title": "Secreto A", "nodes": [], "edges": []})

        st_d, _, raw_d = cb("GET", f"{B}/api/diagrams/{secret_id}")
        rec("idor", "Usuario B NO puede leer diagrama de A", "PASS" if st_d == 404 else "FAIL", f"HTTP {st_d}")

        st_l, _, raw_l = cb("GET", f"{B}/api/diagrams")
        rec("idor", "Usuario B NO ve diagrama de A en listado", "PASS" if secret_id not in raw_l.decode() else "FAIL", f"HTTP {st_l}")

        st_f, _, _ = cb("GET", f"{B}/api/files/raw/mis_archivos/Secreto%20A.sgrid")
        rec("idor", "Usuario B NO puede leer .sgrid de A", "PASS" if st_f == 404 else "FAIL", f"HTTP {st_f}")

        st_del, _, _ = cb("DELETE", f"{B}/api/files/mis_archivos/Secreto%20A.sgrid")
        rec("idor", "Usuario B NO puede borrar .sgrid de A", "PASS" if st_del == 404 else "FAIL", f"HTTP {st_del}")

        for uid in ids:
            adm("DELETE", f"{B}/api/auth/admin/users/{uid}")
    else:
        rec("idor", "Creación de usuarios A/B", "FAIL", f"creados={len(ids)}")

    print("\n=== 5. CONCURRENCIA DE ESCRITURA (SQLITE + DISCO) ===")
    doc = {"id": "conc", "title": "Conc", "nodes": [{"id": "n1"}], "edges": []}
    def write_sess(i):
        sid = f"concsess{ts}{i:02d}"
        st, _, _ = adm("PUT", f"{B}/api/sessions/{sid}", doc)
        adm("DELETE", f"{B}/api/sessions/{sid}")
        return st

    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as ex:
        codes = list(ex.map(write_sess, range(20)))
    ok20 = sum(c == 200 for c in codes)
    rec("concurrency", "20 escrituras simultáneas PUT /api/sessions", "PASS" if ok20 == 20 else "FAIL", f"{ok20}/20 HTTP 200")

    print("\n=== 6. RATE LIMITING (FUERZA BRUTA EN LOGIN) ===")
    bf, _ = make_client()
    bf_codes = []
    for _ in range(12):
        st, _, _ = bf("POST", f"{B}/api/auth/login", {"username": f"ghost_{ts}", "password": "wrongpassword"})
        bf_codes.append(st)
    rec("bruteforce", "Bloqueo 429 tras múltiples intentos fallidos", "PASS" if 429 in bf_codes else "WARN", f"codes={bf_codes}")

    print("\n=== 7. LÍMITE DE PAYLOAD (AXUM BODY LIMIT) ===")
    big_svg = '<svg xmlns="http://www.w3.org/2000/svg">' + ("<!--" + "x" * 1000 + "-->") * 2500 + "</svg>"
    st_big, _, _ = adm("POST", f"{B}/api/files/svg", {"title": f"qa_big_{ts}", "svg": big_svg})
    if st_big == 200:
        adm("DELETE", f"{B}/api/files/mis_archivos/qa_big_{ts}.svg")
        rec("limits", "SVG de ~2.5 MB aceptado (límite > 2 MB)", "PASS", "HTTP 200")
    elif st_big == 413:
        rec("limits", "SVG de ~2.5 MB cortado por Axum DefaultBodyLimit (2 MB)", "WARN", "HTTP 413 (subir DefaultBodyLimit::max(12*1024*1024) en /api/files)")
    else:
        rec("limits", "SVG de ~2.5 MB", "WARN", f"HTTP {st_big}")

    # Guardar reporte forense JSON + Markdown
    out_dir = Path(__file__).resolve().parent
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    counts = {k: sum(1 for f in findings if f["status"] == k) for k in ("PASS", "WARN", "FAIL")}
    report = {"timestamp": now, "target": B, "container": args.container, "summary": counts, "findings": findings}
    (out_dir / "forensic_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    md = [f"# Análisis Forense StrataGrid v2\n", f"- **Fecha (UTC):** {now}", f"- **Target:** `{B}` (`{args.container}`)",
          f"- **Resumen:** `{counts['PASS']} PASS` | `{counts['WARN']} WARN` | `{counts['FAIL']} FAIL`\n",
          "| Sección | Prueba | Estado | Detalle |", "|---|---|---|---|"]
    for f in findings:
        md.append(f"| {f['section']} | {f['name']} | **{f['status']}** | `{f['detail']}` |")
    (out_dir / "forensic_report.md").write_text("\n".join(md) + "\n", encoding="utf-8")

    print("\n" + "=" * 54)
    print(f"RESUMEN FORENSE: {counts['PASS']} PASS | {counts['WARN']} WARN | {counts['FAIL']} FAIL")
    print(f"Reportes guardados en: {out_dir}/forensic_report.{{md,json}}")
    print("=" * 54)
    sys.exit(1 if counts["FAIL"] else 0)

if __name__ == "__main__":
    main()
