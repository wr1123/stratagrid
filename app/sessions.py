import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException

from app.auth import get_current_user
from app.db import DATA_DIR, User
from app.schemas import DiagramDocument

FORMAT = "stratagrid"
FORMAT_VERSION = 1
MAX_SESSIONS_PER_USER = 20
MAX_BYTES = 5 * 1024 * 1024
SID_RE = re.compile(r"[a-z0-9]{12,40}")
READ_ONLY = os.getenv("READ_ONLY", "0").strip().lower() in {"1", "true", "yes", "on"}

router = APIRouter(prefix="/api/sessions", tags=["sessions"])


def _need_user(user: User | None = Depends(get_current_user)) -> User:
    if user is None:
        raise HTTPException(401, "Autenticación requerida")
    return user


def _dir(user: User) -> Path:
    return DATA_DIR / "sessions" / str(user.id)


def _path(user: User, sid: str) -> Path:
    if not SID_RE.fullmatch(sid):
        raise HTTPException(400, "Id de sesión inválido")
    return _dir(user) / f"{sid}.sgrid"


def _prune(d: Path) -> None:
    files = sorted(d.glob("*.sgrid"), key=lambda p: p.stat().st_mtime, reverse=True)
    for old in files[MAX_SESSIONS_PER_USER:]:
        old.unlink(missing_ok=True)


@router.get("")
def list_sessions(user: User = Depends(_need_user)):
    d = _dir(user)
    out = []
    if d.exists():
        for f in sorted(d.glob("*.sgrid"), key=lambda p: p.stat().st_mtime, reverse=True):
            try:
                env = json.loads(f.read_text(encoding="utf-8"))
                doc = env.get("document", {})
                out.append({
                    "id": f.stem,
                    "title": doc.get("title", ""),
                    "nodes": len(doc.get("nodes", [])),
                    "edges": len(doc.get("edges", [])),
                    "saved_at": env.get("saved_at"),
                })
            except Exception:
                continue
    return {"sessions": out}


@router.get("/{sid}")
def get_session(sid: str, user: User = Depends(_need_user)):
    p = _path(user, sid)
    if not p.exists():
        raise HTTPException(404, "Sesión no encontrada")
    return json.loads(p.read_text(encoding="utf-8"))


@router.put("/{sid}")
def put_session(sid: str, doc: DiagramDocument, user: User = Depends(_need_user)):
    if READ_ONLY:
        raise HTTPException(403, "Instancia en modo solo lectura (READ_ONLY=1)")
    p = _path(user, sid)
    now = datetime.now(timezone.utc).isoformat()
    env = {
        "format": FORMAT,
        "format_version": FORMAT_VERSION,
        "kind": "session",
        "saved_at": now,
        "document": doc.model_dump(mode="json"),
    }
    data = json.dumps(env, ensure_ascii=False)
    if len(data.encode("utf-8")) > MAX_BYTES:
        raise HTTPException(413, "Diagrama demasiado grande")
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(data, encoding="utf-8")
    tmp.replace(p)
    _prune(p.parent)
    return {"saved": True, "id": sid, "saved_at": now}


@router.delete("/{sid}")
def delete_session(sid: str, user: User = Depends(_need_user)):
    _path(user, sid).unlink(missing_ok=True)
    return {"deleted": True}

@router.post("/{sid}/flush")
def flush_session(sid: str, doc: DiagramDocument, user: User = Depends(_need_user)):
    return put_session(sid, doc, user)
