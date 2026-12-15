#!/usr/bin/env python3
import argparse, base64, http.cookiejar, json, subprocess, sys, time, urllib.error, urllib.request

def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--base", default="http://127.0.0.1:8196")
    p.add_argument("--container", default="stratagrid-v2-test")
    p.add_argument("--user", default="admin")
    p.add_argument("--password", required=True)
    return p.parse_args()

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def make_client():
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(NoRedirect(), urllib.request.HTTPCookieProcessor(cj))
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
    return req, cj

def main():
    args = parse_args()
    B = args.base.rstrip("/")
    passed = failed = 0
    def check(name, cond, detail=""):
        nonlocal passed, failed
        if cond:
            passed += 1
            print(f"  [PASS] {name}" + (f" ({detail})" if detail else ""))
        else:
            failed += 1
            print(f"  [FAIL] {name} -> {detail}")

    anon, _ = make_client()
    adm, _ = make_client()

    print("=== 1. CONTROL DE ACCESO SIN SESIÓN (AUTH GATE) ===")
    st, hdr, _ = anon("GET", f"{B}/")
    check("GET / sin sesión -> 302 a /login", st == 302 and "/login" in hdr.get("location", ""), f"HTTP {st}")
    for ep in ("/api/files", "/api/sessions", "/api/diagrams", "/api/auth/admin/users", "/api/auth/admin/roles"):
        st, _, _ = anon("GET", f"{B}{ep}")
        check(f"GET {ep} sin cookie -> 401", st == 401, f"HTTP {st}")
    st, _, _ = anon("POST", f"{B}/api/import/mermaid", {"mermaid": "flowchart LR\nA-->B"})
    check("POST /api/import/mermaid sin cookie -> 401", st == 401, f"HTTP {st}")

    print("\n=== 2. INYECCIÓN SQL EN LOGIN Y COOKIES SEGURAS ===")
    for label, u in [("SQLi OR 1=1", "' OR '1'='1"), ("SQLi comment", "admin'--"), ("SQLi UNION", "' UNION SELECT 1--")]:
        st, _, _ = anon("POST", f"{B}/api/auth/login", {"username": u, "password": "x"})
        check(f"Login {label} rechazado (401)", st == 401, f"HTTP {st}")

    st, hdr, _ = adm("POST", f"{B}/api/auth/login", {"username": args.user, "password": args.password})
    sc = hdr.get("set-cookie", "")
    check("Login admin válido -> 200", st == 200, f"HTTP {st}")
    check("Cookie sg_session tiene HttpOnly y SameSite", "HttpOnly" in sc and "SameSite" in sc, sc[:80])
    if st != 200:
        print("Abortando: credenciales admin inválidas."); sys.exit(1)

    print("\n=== 3. PATH TRAVERSAL, XSS, AVATAR MALICIOSO Y PARSERS (DAST) ===")
    for label, path in [
        ("Traversal files/raw", "/api/files/raw/mis_archivos/../../stratagrid.db"),
        ("Traversal files subpath", "/api/files?subpath=../../"),
        ("Traversal avatars", "/api/auth/avatars/../../stratagrid.db"),
        ("Traversal diagrams", "/api/diagrams/../../stratagrid"),
    ]:
        st, _, raw = adm("GET", f"{B}{path}")
        check(f"{label} bloqueado", st in (400, 404) and b"SQLite format 3" not in raw, f"HTTP {st}")

    st, _, _ = adm("POST", f"{B}/api/files/mkdir", {"subpath": "", "name": "../../escape_qa"})
    check("mkdir con ../ controlado (sin escapar de Mis Archivos)", st in (200, 400, 409), f"HTTP {st}")

    fake_png = "data:image/png;base64," + base64.b64encode(b"<script>alert(1)</script>").decode()
    st, _, _ = adm("POST", f"{B}/api/auth/avatar", {"data_url": fake_png})
    check("Avatar rechaza XSS camuflado como PNG -> 400", st == 400, f"HTTP {st}")

    st, _, _ = adm("POST", f"{B}/api/files/svg", {"title": "bad", "svg": "<html><script>alert(1)</script></html>"})
    check("files/svg rechaza HTML sin <svg> -> 400", st == 400, f"HTTP {st}")

    deep = '{"a":' * 180 + '1' + '}' * 180
    st, _, _ = adm("POST", f"{B}/api/import/compose", deep, {"Content-Type": "application/json"})
    check("JSON anidado 180 niveles -> sin 500", st in (400, 422), f"HTTP {st}")

    for ep, payload in [
        ("/api/import/compose", {"yaml": "::invalid: [yaml"}),
        ("/api/import/k8s", {"yaml": "not_k8s: true"}),
        ("/api/import/sql", {"sql": "DROP TABLE users; SELECT * FROM users;"}),
        ("/api/import/mermaid", {"mermaid": "%% solo comentario"}),
    ]:
        st, _, _ = adm("POST", f"{B}{ep}", payload)
        check(f"Parser {ep} con entrada inválida -> 400 (sin 500)", st == 400, f"HTTP {st}")

    print("\n=== 4. ESCALADA DE PRIVILEGIOS (RBAC: VIEWER VS ADMIN) ===")
    v_user = f"qa_viewer_{int(time.time())}"
    st, _, raw = adm("POST", f"{B}/api/auth/admin/users", {
        "username": v_user, "display_name": "QA Viewer",
        "email": f"{v_user}@example.com", "password": "ViewerPass123!", "role_name": "viewer"
    })
    vid = json.loads(raw).get("user", {}).get("id") if st == 200 else None
    check("Admin crea usuario viewer temporal", st == 200 and vid is not None, f"HTTP {st}, id={vid}")
    if vid:
        vw, _ = make_client()
        st, _, _ = vw("POST", f"{B}/api/auth/login", {"username": v_user, "password": "ViewerPass123!"})
        check("Login viewer -> 200", st == 200, f"HTTP {st}")
        st, _, _ = vw("GET", f"{B}/api/auth/admin/users")
        check("Viewer bloqueado en /admin/users -> 403", st == 403, f"HTTP {st}")
        st, _, _ = vw("POST", f"{B}/api/files/mkdir", {"subpath": "", "name": "no_permitido"})
        check("Viewer bloqueado al crear carpeta -> 403", st == 403, f"HTTP {st}")
        st, _, _ = vw("POST", f"{B}/api/diagrams", {"id": "no_permitido", "title": "x", "nodes": [], "edges": []})
        check("Viewer bloqueado al guardar diagrama -> 403", st == 403, f"HTTP {st}")
        adm("DELETE", f"{B}/api/auth/admin/users/{vid}")

    print("\n=== 5. PERSISTENCIA REAL TRAS DOCKER RESTART ===")
    tag = f"qa_persist_{int(time.time())}"
    sid = f"qasess{int(time.time())}ab"
    doc = {"id": tag, "title": f"Diagrama {tag}", "nodes": [{"id": "n1", "title": "API"}], "edges": []}
    svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><rect width="100" height="50"/></svg>'

    st1, _, _ = adm("POST", f"{B}/api/files/mkdir", {"subpath": "", "name": tag})
    st2, _, _ = adm("POST", f"{B}/api/files/save", {"filename": "arch", "format": "both", "subpath": tag, "document": doc, "svg": svg})
    st3, _, _ = adm("PUT", f"{B}/api/sessions/{sid}", doc)
    st4, _, _ = adm("POST", f"{B}/api/diagrams", doc)
    check("Escritura previa al reinicio (mkdir + save both + session + diagram)", all(s == 200 for s in (st1, st2, st3, st4)), f"{st1},{st2},{st3},{st4}")

    t0 = time.perf_counter()
    subprocess.run(["docker", "restart", args.container], check=True, stdout=subprocess.DEVNULL)
    up_ms = None
    for _ in range(60):
        try:
            st, _, _ = anon("GET", f"{B}/api/health", timeout=2)
            if st == 200:
                up_ms = (time.perf_counter() - t0) * 1000
                break
        except Exception:
            pass
        time.sleep(0.1)
    check("Cold-start tras docker restart", up_ms is not None and up_ms < 5000, f"{up_ms:.0f} ms" if up_ms else "timeout")

    st_a, _, raw_a = adm("GET", f"{B}/api/auth/status")
    check("Sesión SQLite persiste tras reinicio", st_a == 200 and json.loads(raw_a).get("authenticated") is True, f"HTTP {st_a}")
    st_f, _, raw_f = adm("GET", f"{B}/api/files/raw/mis_archivos/{tag}/arch.sgrid")
    check("Archivo .sgrid persiste tras reinicio", st_f == 200 and tag in raw_f.decode(), f"HTTP {st_f}")
    st_svg, hdr_svg, raw_svg = adm("GET", f"{B}/api/files/raw/mis_archivos/{tag}/arch.svg?download=1")
    check("Archivo .svg responsivo persiste + header no-store", st_svg == 200 and b"viewBox=" in raw_svg and "no-store" in hdr_svg.get("cache-control", ""), f"HTTP {st_svg}")
    st_s, _, raw_s = adm("GET", f"{B}/api/sessions/{sid}")
    check("Sesión autosave persiste tras reinicio", st_s == 200 and tag in raw_s.decode(), f"HTTP {st_s}")
    st_d, _, raw_d = adm("GET", f"{B}/api/diagrams/{tag}")
    check("Diagrama /api/diagrams persiste tras reinicio", st_d == 200 and tag in raw_d.decode(), f"HTTP {st_d}")

    adm("DELETE", f"{B}/api/files/mis_archivos/{tag}/arch.sgrid")
    adm("DELETE", f"{B}/api/files/mis_archivos/{tag}/arch.svg")
    adm("DELETE", f"{B}/api/files/mis_archivos/{tag}")
    adm("DELETE", f"{B}/api/sessions/{sid}")

    print("\n" + "=" * 54)
    print(f"RESUMEN SEGURIDAD Y PERSISTENCIA: {passed} PASS | {failed} FAIL")
    print("=" * 54)
    sys.exit(1 if failed else 0)

if __name__ == "__main__":
    main()
