import json
import os
import re
from pathlib import Path

from fastapi import Body, Depends, FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.compose_parser import parse_compose_to_diagram
from app.k8s_parser import parse_k8s_to_diagram
from app.mermaid_parser import parse_mermaid_to_diagram
from app.sql_parser import parse_sql_to_diagram
from app.auth import init_auth, require_auth, router as auth_router
from app.sessions import router as sessions_router
from app.schemas import DiagramDocument

APP_VERSION = "1.6.0"
BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DATA_DIR = Path(os.getenv("DATA_DIR", str(BASE_DIR.parent / "data")))
DATA_DIR.mkdir(parents=True, exist_ok=True)
READ_ONLY = os.getenv("READ_ONLY", "0").strip().lower() in {"1", "true", "yes", "on"}

app = FastAPI(title="StrataGrid", version=APP_VERSION)
app.include_router(auth_router)
app.include_router(sessions_router)


@app.on_event("startup")
def _startup():
    init_auth()
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


def _safe_slug(name: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "-", name.strip().lower()).strip("-")
    return slug or "diagram"


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/favicon.svg")
@app.get("/favicon.ico")
def favicon():
    return FileResponse(STATIC_DIR / "favicon.svg", media_type="image/svg+xml")


@app.get("/api/health")
def health():
    return {"status": "ok", "version": APP_VERSION, "read_only": READ_ONLY}


@app.get("/api/diagrams")
def list_diagrams():
    items = []
    for f in sorted(DATA_DIR.glob("*.json")):
        try:
            doc = json.loads(f.read_text(encoding="utf-8"))
            items.append({
                "id": f.stem,
                "title": doc.get("title", f.stem),
                "nodes": len(doc.get("nodes", [])),
                "edges": len(doc.get("edges", [])),
            })
        except Exception:
            continue
    return {"diagrams": items}


@app.post("/api/diagrams", dependencies=[Depends(require_auth)])
def save_diagram(doc: DiagramDocument):
    if READ_ONLY:
        raise HTTPException(
            status_code=403,
            detail="Instancia en modo solo lectura (READ_ONLY=1)",
        )
    slug = _safe_slug(doc.id or doc.title)
    doc.id = slug
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    target = DATA_DIR / f"{slug}.json"
    target.write_text(doc.model_dump_json(indent=2), encoding="utf-8")
    return {"saved": True, "id": slug}


@app.get("/api/diagrams/{diagram_id}")
def load_diagram(diagram_id: str):
    slug = _safe_slug(diagram_id)
    target = DATA_DIR / f"{slug}.json"
    if not target.exists():
        raise HTTPException(status_code=404, detail="Diagrama no encontrado")
    return json.loads(target.read_text(encoding="utf-8"))


@app.post("/api/import/compose", dependencies=[Depends(require_auth)])
def import_docker_compose(payload: dict = Body(...)):
    yaml_text = (payload.get("yaml") or "").strip()
    title = (payload.get("title") or "Arquitectura Docker Compose").strip()
    if not yaml_text:
        raise HTTPException(status_code=400, detail="Pega el contenido de un docker-compose.yml")
    try:
        return parse_compose_to_diagram(yaml_text, title=title)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/import/mermaid", dependencies=[Depends(require_auth)])
def import_mermaid(payload: dict = Body(...)):
    code = (payload.get("mermaid") or "").strip()
    title = (payload.get("title") or "Arquitectura Mermaid").strip()
    if not code:
        raise HTTPException(status_code=400, detail="Pega un diagrama Mermaid válido (ej. flowchart LR)")
    try:
        return parse_mermaid_to_diagram(code, title=title)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

@app.post("/api/import/k8s", dependencies=[Depends(require_auth)])
def import_k8s(payload: dict = Body(...)):
    yaml_text = (payload.get("yaml") or "").strip()
    title = (payload.get("title") or "Arquitectura Kubernetes").strip()
    if not yaml_text:
        raise HTTPException(status_code=400, detail="Pega uno o más manifiestos Kubernetes YAML")
    try:
        return parse_k8s_to_diagram(yaml_text, title=title)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/import/sql", dependencies=[Depends(require_auth)])
def import_sql(payload: dict = Body(...)):
    sql_text = (payload.get("sql") or "").strip()
    title = (payload.get("title") or "Esquema SQL").strip()
    if not sql_text:
        raise HTTPException(status_code=400, detail="Pega sentencias SQL CREATE TABLE")
    try:
        return parse_sql_to_diagram(sql_text, title=title)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/login", include_in_schema=False)
def login_page():
    return FileResponse(STATIC_DIR / "login.html")


from fastapi import Request  # noqa: E402
from fastapi.responses import RedirectResponse  # noqa: E402
from app.auth import AUTH_REQUIRED, has_valid_session  # noqa: E402


@app.middleware("http")
async def _login_gate(request: Request, call_next):
    if (AUTH_REQUIRED and request.url.path == "/"
            and request.query_params.get("embed") != "1"
            and not has_valid_session(request)):
        return RedirectResponse("/login", status_code=302)
    return await call_next(request)


from fastapi import Request  # noqa: E402
from fastapi.responses import RedirectResponse  # noqa: E402
from app.auth import AUTH_REQUIRED, has_valid_session  # noqa: E402


@app.middleware("http")
async def _login_gate(request: Request, call_next):
    if (AUTH_REQUIRED and request.url.path == "/"
            and request.query_params.get("embed") != "1"
            and not has_valid_session(request)):
        return RedirectResponse("/login", status_code=302)
    return await call_next(request)
