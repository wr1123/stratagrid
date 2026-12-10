from fastapi.testclient import TestClient

import app.main as main_mod

client = TestClient(main_mod.app)


def test_health_and_favicon():
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert "read_only" in body

    assert client.get("/favicon.svg").status_code == 200
    assert client.get("/favicon.ico").status_code == 200


def test_import_compose():
    sample = """
services:
  traefik:
    image: traefik:v3.0
  api:
    image: fastapi-app:latest
    depends_on:
      - postgres
  postgres:
    image: postgres:16
"""
    r = client.post("/api/import/compose", json={"yaml": sample, "title": "Test Compose"})
    assert r.status_code == 200
    data = r.json()
    assert data["title"] == "Test Compose"
    assert len(data["nodes"]) >= 3
    assert len(data["edges"]) >= 1


def test_import_mermaid():
    sample = """
flowchart LR
  U[Usuario] -->|HTTPS| T[Traefik]
  subgraph Backend
    T --> A[FastAPI]
    A --> DB[(PostgreSQL)]
  end
"""
    r = client.post("/api/import/mermaid", json={"mermaid": sample, "title": "Test Mermaid"})
    assert r.status_code == 200
    data = r.json()
    kinds = {n["kind"] for n in data["nodes"]}
    assert "group" in kinds
    assert "node" in kinds
    assert len(data["edges"]) == 3


def test_save_and_read_only(tmp_path, monkeypatch):
    monkeypatch.setattr(main_mod, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main_mod, "READ_ONLY", False)

    payload = {"id": "demo-ci", "title": "Demo CI", "theme": "dark", "nodes": [], "edges": []}
    r = client.post("/api/diagrams", json=payload)
    assert r.status_code == 200
    assert r.json()["id"] == "demo-ci"

    r_get = client.get("/api/diagrams/demo-ci")
    assert r_get.status_code == 200
    assert r_get.json()["title"] == "Demo CI"

    monkeypatch.setattr(main_mod, "READ_ONLY", True)
    r_ro = client.post("/api/diagrams", json=payload)
    assert r_ro.status_code == 403
