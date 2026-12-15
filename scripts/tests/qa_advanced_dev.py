#!/usr/bin/env python3
"""Suite avanzada DEV para StrataGrid v2 (Rust/Axum):
1. Fuzzing de límites de payload (~9.5 MB PASS vs ~13 MB 413) y nombres Unicode/extremos
2. Caos SIGKILL (corte brusco bajo escrituras activas + integridad SQLite WAL)
3. Ciclo de vida Auth E2E (registro/creación, login, perfil/feedback, limpieza sin huérfanos)
4. Paridad frontend, /?embed=1, estáticos, ramas NN/LaTeX y cableado de todos los botones
5. Auditoría de restos Python en docker-compose.yml y .github/workflows/
"""
import argparse, http.cookiejar, json, os, re, sqlite3, subprocess, sys, threading, time, urllib.error, urllib.request
from pathlib import Path

def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--base", default="http://127.0.0.1:8196")
    p.add_argument("--container", default="stratagrid-v2-test")
    p.add_argument("--repo-dir", default=os.path.expanduser("~/docker/stratagrid-v2"))
    p.add_argument("--user", default="admin")
    p.add_argument("--password", required=True)
    return p.parse_args()

def make_client():
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    def req(method, url, body=None, headers=None, timeout=15):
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

def main():
    args = parse_args()
    B = args.base.rstrip("/")
    repo = Path(args.repo_dir)
    db_path = repo / "data" / "stratagrid.db"
    passed = warns = failed = 0

    def check(name, status, detail=""):
        nonlocal passed, warns, failed
        if status == "PASS":
            passed += 1
        elif status == "WARN":
            warns += 1
        else:
            failed += 1
        print(f"  [{status:4s}] {name}" + (f" -> {detail}" if detail else ""))

    anon, _ = make_client()
    adm, _ = make_client()
    st, _, _ = adm("POST", f"{B}/api/auth/login", {"username": args.user, "password": args.password})
    if st != 200:
        check("Login admin inicial", "FAIL", f"HTTP {st}")
        sys.exit(1)

    ts = int(time.time())

    print("=== 1. LÍMITES DE PAYLOAD (12 MB) Y FUZZING UNICODE ===")
    svg_9m = '<svg xmlns="http://www.w3.org/2000/svg">' + ("a" * 9_500_000) + "</svg>"
    st9, _, _ = adm("POST", f"{B}/api/files/svg", {"title": f"qa_9m_{ts}", "svg": svg_9m}, timeout=25)
    if st9 == 200:
        adm("DELETE", f"{B}/api/files/mis_archivos/qa_9m_{ts}.svg")
    check("Payload ~9.5 MB (<12 MB) aceptado -> 200", "PASS" if st9 == 200 else "FAIL", f"HTTP {st9}")

    svg_13m = '<svg xmlns="http://www.w3.org/2000/svg">' + ("a" * 13_000_000) + "</svg>"
    st13, _, _ = adm("POST", f"{B}/api/files/svg", {"title": f"qa_13m_{ts}", "svg": svg_13m}, timeout=25)
    check("Payload ~13 MB (>12 MB) rechazado -> 413", "PASS" if st13 == 413 else "FAIL", f"HTTP {st13}")

    for label, name in [
        ("Unicode + emojis + espacios", f"Diseño_🚀_ñandú  {ts}"),
        ("Caracteres reservados <>:\"|?*", f'bad<>:"|?*_{ts}'),
        ("Nombre 260 caracteres", "x" * 260),
    ]:
        st_u, _, raw_u = adm("POST", f"{B}/api/files/mkdir", {"subpath": "", "name": name})
        if st_u == 200:
            try:
                created = json.loads(raw_u).get("path") or json.loads(raw_u).get("name")
                if created:
                    adm("DELETE", f"{B}/api/files/mis_archivos/{urllib.parse.quote(created.lstrip('/'))}")
            except Exception:
                pass
        check(f"mkdir {label} (sin 500)", "PASS" if st_u in (200, 400, 409) else "FAIL", f"HTTP {st_u}")

    print("\n=== 2. CAOS SIGKILL (CORTE BRUSCO BAJO ESCRITURAS + WAL) ===")
    stop_ev = threading.Event()
    written_sids = []
    def chaos_writer():
        i = 0
        while not stop_ev.is_set() and i < 40:
            sid = f"chaos{ts}{i:02d}"
            c, _, _ = adm("PUT", f"{B}/api/sessions/{sid}", {"id": sid, "title": "chaos", "nodes": [], "edges": []}, timeout=2)
            if c == 200:
                written_sids.append(sid)
            i += 1
            time.sleep(0.03)

    t = threading.Thread(target=chaos_writer, daemon=True)
    t.start()
    time.sleep(0.25)
    subprocess.run(["docker", "kill", "-s", "SIGKILL", args.container], check=True, stdout=subprocess.DEVNULL)
    t0 = time.perf_counter()
    subprocess.run(["docker", "start", args.container], check=True, stdout=subprocess.DEVNULL)

    up_ms = None
    for _ in range(80):
        st_h, _, _ = anon("GET", f"{B}/api/health", timeout=2)
        if st_h == 200:
            up_ms = (time.perf_counter() - t0) * 1000
            break
        time.sleep(0.1)
    stop_ev.set()
    t.join(timeout=3)
    check("Recuperación tras SIGKILL abrupto", "PASS" if up_ms is not None and up_ms < 5000 else "FAIL", f"{up_ms:.0f} ms (escrituras previas={len(written_sids)})" if up_ms else "timeout")

    con = sqlite3.connect(str(db_path))
    integ = con.execute("PRAGMA integrity_check;").fetchone()[0]
    con.close()
    check("SQLite PRAGMA integrity_check tras SIGKILL", "PASS" if integ == "ok" else "FAIL", integ)

    st_as, _, raw_as = adm("GET", f"{B}/api/auth/status")
    check("Sesión admin sobrevive a SIGKILL", "PASS" if st_as == 200 and json.loads(raw_as).get("authenticated") else "FAIL", f"HTTP {st_as}")
    for sid in written_sids:
        adm("DELETE", f"{B}/api/sessions/{sid}")

    print("\n=== 3. CICLO DE VIDA AUTH E2E + REGISTRO + LIMPIEZA SQLITE ===")
    reg_u = f"qa_e2e_{ts}"
    reg_mail = f"{reg_u}@example.com"
    c_reg, _ = make_client()
    st_r, _, raw_r = c_reg("POST", f"{B}/api/auth/register", {
        "username": reg_u, "display_name": "QA E2E", "email": reg_mail, "password": "E2ePassword123!"
    })
    if st_r in (200, 201):
        check("POST /api/auth/register -> 200/201", "PASS", f"HTTP {st_r}")
        # Buscar código de 6 dígitos en logs DEV si se imprimió
        logs = subprocess.run(["docker", "logs", "--tail", "80", args.container], capture_output=True, text=True)
        comb = logs.stdout + logs.stderr
        m_code = re.findall(r"\b(\d{6})\b", comb)
        if m_code:
            st_v, _, _ = c_reg("POST", f"{B}/api/auth/verify-code", {"identifier": reg_mail, "code": m_code[-1]})
            check("Verificación por código 6 dígitos desde logs DEV", "PASS" if st_v == 200 else "WARN", f"HTTP {st_v}")
        # Limpiar usuario registrado buscando su id en SQLite
        con = sqlite3.connect(str(db_path))
        row = con.execute("SELECT id FROM users WHERE username = ?", (reg_u,)).fetchone()
        con.close()
        if row:
            st_del, _, _ = adm("DELETE", f"{B}/api/auth/admin/users/{row[0]}")
            check("Eliminación de usuario de prueba", "PASS" if st_del == 200 else "FAIL", f"HTTP {st_del}")
    elif st_r in (400, 403, 503):
        check("POST /api/auth/register (registro público desactivado o sin SMTP)", "WARN", f"HTTP {st_r}: {raw_r.decode('utf-8','ignore')[:90]}")
    else:
        check("POST /api/auth/register sin 500", "FAIL", f"HTTP {st_r}")

    # Verificar que no quedaron filas huérfanas en user_sessions
    con = sqlite3.connect(str(db_path))
    orphans = con.execute("SELECT COUNT(*) FROM user_sessions WHERE user_id NOT IN (SELECT id FROM users)").fetchone()[0]
    con.close()
    check("Sin sesiones huérfanas en SQLite", "PASS" if orphans == 0 else "FAIL", f"orphans={orphans}")

    print("\n=== 4. PARIDAD FRONTEND, /?embed=1, BOTONES Y RAMAS NN/LaTeX ===")
    st_em, _, raw_em = anon("GET", f"{B}/?embed=1")
    html = raw_em.decode("utf-8", errors="ignore")
    check("GET /?embed=1 sirve editor sin redirect login", "PASS" if st_em == 200 and 'id="docTitle"' in html else "FAIL", f"HTTP {st_em}, {len(html)} B")
    check("Editor incluye KaTeX + botones ∑ LaTeX y 🧠 NN", "PASS" if all(k in html for k in ("katex.min.js", "katex.min.css", 'id="btnAddLatex"', 'id="btnOpenNN"')) else "FAIL")

    static_eps = ["/static/css/studio.css", "/static/css/responsive.css", "/static/js/canvas.js", "/static/js/exporter.js", "/static/js/nn-generator.js"]
    ok_st = all(anon("GET", f"{B}{ep}")[0] == 200 for ep in static_eps)
    check(f"Estáticos clave ({len(static_eps)}) responden HTTP 200", "PASS" if ok_st else "FAIL")

    idx_html = (repo / "static" / "index.html").read_text(encoding="utf-8")
    js_files = sorted((repo / "static" / "js").glob("*.js"))
    js_all = "\n".join(p.read_text(encoding="utf-8") for p in js_files)
    btn_ids = re.findall(r'<button[^>]*\bid="([^"]+)"', idx_html)
    unwired = [bid for bid in btn_ids if not any(tok in js_all for tok in (f'"{bid}"', f"'{bid}'", f"#{bid}"))]
    check(f"Cableado de botones en static/index.html ({len(btn_ids)} botones)", "PASS" if not unwired else "FAIL", f"sin cablear={unwired}" if unwired else "100% cableados")

    for jn in ("canvas.js", "exporter.js"):
        txt = (repo / "static" / "js" / jn).read_text(encoding="utf-8")
        counts = tuple(txt.count(f'node.kind === "{k}"') for k in ("neuron", "nn_header", "nn_bracket", "formula"))
        check(f"{jn}: ramas NN/LaTeX únicas y sin vert{{}}", "PASS" if counts == (1, 1, 1, 1) and "vert{" not in txt else "FAIL", f"counts={counts}")

    print("\n=== 5. AUDITORÍA DE RESTOS PYTHON EN CI/CD Y COMPOSE (RAMA v2) ===")
    legacy_hits = []
    scan_files = [repo / "docker-compose.yml"] + sorted((repo / ".github" / "workflows").glob("*.y*ml"))
    for sf in scan_files:
        if not sf.exists():
            continue
        txt = sf.read_text(encoding="utf-8", errors="ignore")
        for tok in ("uvicorn", "pytest", "app/static", "requirements.txt", "Dockerfile.rust"):
            if tok in txt:
                legacy_hits.append(f"{sf.relative_to(repo)}:{tok}")
    check("docker-compose.yml y workflows sin referencias Python legadas", "PASS" if not legacy_hits else "WARN", ", ".join(legacy_hits) if legacy_hits else "limpio")

    print("\n" + "=" * 56)
    print(f"RESUMEN AVANZADO DEV: {passed} PASS | {warns} WARN | {failed} FAIL")
    print("=" * 56)
    sys.exit(1 if failed else 0)

if __name__ == "__main__":
    main()
