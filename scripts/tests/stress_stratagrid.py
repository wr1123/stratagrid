#!/usr/bin/env python3
import argparse, concurrent.futures, http.cookiejar, json, statistics, subprocess, sys, time, urllib.error, urllib.request

def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--base", default="http://127.0.0.1:8196")
    p.add_argument("--container", default="stratagrid-v2-test")
    p.add_argument("--user", default="admin")
    p.add_argument("--password", required=True)
    return p.parse_args()

def stats(container):
    out = subprocess.check_output(
        ["docker", "stats", "--no-stream", "--format", "{{.CPUPerc}} | {{.MemUsage}}", container],
        text=True,
    ).strip()
    return out

def main():
    args = parse_args()
    B = args.base.rstrip("/")

    # Login para obtener cookie sg_session
    cj = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    req = urllib.request.Request(
        f"{B}/api/auth/login",
        data=json.dumps({"username": args.user, "password": args.password}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with op.open(req, timeout=10) as r:
        assert r.status == 200
    cookie_hdr = "; ".join(f"{c.name}={c.value}" for c in cj)

    mermaid_body = json.dumps({"mermaid": "flowchart LR\n  U[Usuario] -->|HTTPS| A[FastAPI]\n  A --> DB[(PostgreSQL)]"}).encode()
    compose_body = json.dumps({"yaml": "services:\n  db:\n    image: postgres:16\n  api:\n    image: fastapi:latest\n    depends_on:\n      - db\n"}).encode()

    def hit(i):
        t0 = time.perf_counter()
        m = i % 4
        if m == 0:
            r = urllib.request.Request(f"{B}/api/auth/status", headers={"Cookie": cookie_hdr})
        elif m == 1:
            r = urllib.request.Request(f"{B}/api/files", headers={"Cookie": cookie_hdr})
        elif m == 2:
            r = urllib.request.Request(f"{B}/api/import/mermaid", data=mermaid_body, headers={"Cookie": cookie_hdr, "Content-Type": "application/json"}, method="POST")
        else:
            r = urllib.request.Request(f"{B}/api/import/compose", data=compose_body, headers={"Cookie": cookie_hdr, "Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(r, timeout=10) as resp:
                resp.read()
                return resp.status, (time.perf_counter() - t0) * 1000
        except urllib.error.HTTPError as e:
            e.read()
            return e.code, (time.perf_counter() - t0) * 1000
        except Exception:
            return 0, (time.perf_counter() - t0) * 1000

    print(f"Estado inicial {args.container}: {stats(args.container)}")
    print("\n=== 1. RAMP-UP (10 -> 30 -> 60 -> 100 HILOS) ===")
    for w, n in [(10, 200), (30, 400), (60, 600), (100, 800)]:
        t0 = time.perf_counter()
        with concurrent.futures.ThreadPoolExecutor(max_workers=w) as ex:
            res = list(ex.map(hit, range(n)))
        wall = time.perf_counter() - t0
        ok = sum(c == 200 for c, _ in res)
        err = n - ok
        lats = sorted(ms for _, ms in res)
        print(f"Ramp {w:3d} hilos | N={n:3d} | OK={ok:3d} ERR={err:2d} | {n/wall:7.1f} r/s | p50={statistics.median(lats):5.1f} p95={lats[int(0.95*n)-1]:5.1f} max={lats[-1]:5.1f} ms | {stats(args.container)}")

    print("\n=== 2. SPIKE BURST (150 CONEXIONES SIMULTÁNEAS) ===")
    t0 = time.perf_counter()
    with concurrent.futures.ThreadPoolExecutor(max_workers=150) as ex:
        res = list(ex.map(hit, range(150)))
    wall = time.perf_counter() - t0
    ok = sum(c == 200 for c, _ in res)
    lats = sorted(ms for _, ms in res)
    print(f"Spike 150      | N=150 | OK={ok:3d} ERR={150-ok:2d} | {150/wall:7.1f} r/s | p50={statistics.median(lats):5.1f} p95={lats[141]:5.1f} max={lats[-1]:5.1f} ms | {stats(args.container)}")

    print("\n=== 3. SOAK TEST (20s CARGA SOSTENIDA · FUGAS DE MEMORIA) ===")
    end = time.perf_counter() + 20.0
    total_ok = total_err = step = 0
    soak_lats = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=25) as ex:
        while time.perf_counter() < end:
            futs = [ex.submit(hit, k) for k in range(100)]
            for f in concurrent.futures.as_completed(futs):
                c, ms = f.result()
                if c == 200:
                    total_ok += 1
                    soak_lats.append(ms)
                else:
                    total_err += 1
            step += 1
            if step % 5 == 0:
                print(f"  [t+{20 - max(0, end - time.perf_counter()):4.1f}s] ok={total_ok} err={total_err} | {stats(args.container)}")

    soak_lats.sort()
    p95 = soak_lats[int(0.95 * len(soak_lats)) - 1] if soak_lats else 0
    print(f"Resumen Soak 20s: {total_ok} OK, {total_err} ERR, p50={statistics.median(soak_lats):.1f}ms, p95={p95:.1f}ms")
    print(f"Estado final {args.container}: {stats(args.container)}")

    logs = subprocess.check_output(["docker", "logs", "--tail", "40", args.container], stderr=subprocess.STDOUT, text=True)
    bad = [ln for ln in logs.splitlines() if any(k in ln.lower() for k in ("panic", "error", "fatal"))]
    print("\nLogs críticos:", "NINGUNO ✓" if not bad else "\n".join(bad[-10:]))
    sys.exit(1 if total_err else 0)

if __name__ == "__main__":
    main()
