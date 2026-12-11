import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.auth import get_current_user, has_perm
from app.db import DATA_DIR, User
from app.schemas import DiagramDocument

FORMAT = "stratagrid"
FORMAT_VERSION = 1
MAX_SVG_BYTES = 10 * 1024 * 1024
READ_ONLY = os.getenv("READ_ONLY", "0").strip().lower() in {"1", "true", "yes", "on"}
INVALID_NAME_RE = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
ALLOWED_CATEGORIES = {
    "mis_archivos": "Mis Archivos",
    "diagrams": "diagrams",
    "exports": "exports",
    "sessions": "sessions",
}

router = APIRouter(prefix="/api/files", tags=["files"])


def _need_user(user: User | None = Depends(get_current_user)) -> User:
    if user is None:
        raise HTTPException(401, "Autenticación requerida")
    return user


def _need_write(user: User = Depends(_need_user)) -> User:
    if READ_ONLY:
        raise HTTPException(403, "Instancia en modo solo lectura (READ_ONLY=1)")
    if not has_perm(user, "diagrams:write"):
        raise HTTPException(403, "Tu rol no tiene permiso para guardar, renombrar o eliminar archivos")
    return user


def _clean_name(name: str, fallback: str = "dibujo") -> str:
    cleaned = INVALID_NAME_RE.sub("", (name or "").strip())
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")
    if not cleaned or cleaned in {".", ".."} or ".." in cleaned:
        return fallback
    return cleaned[:100]


def _cat_root(user: User, category: str) -> Path:
    folder = ALLOWED_CATEGORIES.get(category)
    if not folder:
        raise HTTPException(400, "Categoría inválida")
    d = DATA_DIR / folder / str(user.id)
    d.mkdir(parents=True, exist_ok=True)
    return d.resolve()


def _resolve_rel(user: User, category: str, rel_path: str = "") -> Path:
    root = _cat_root(user, category)
    rel = (rel_path or "").strip().strip("/")
    if not rel:
        return root
    parts = [p for p in rel.split("/") if p]
    for part in parts:
        if part in {".", ".."} or INVALID_NAME_RE.search(part):
            raise HTTPException(400, "Ruta inválida")
    target = (root.joinpath(*parts)).resolve()
    if not target.is_relative_to(root):
        raise HTTPException(400, "Ruta fuera del espacio del usuario")
    return target


def _make_svg_responsive(svg_text: str) -> str:
    m = re.search(r"<svg\b[^>]*>", svg_text, flags=re.IGNORECASE | re.DOTALL)
    if not m:
        return svg_text
    tag = m.group(0)

    def _num(attr: str):
        mm = re.search(
            rf'\b{attr}\s*=\s*["\']\s*([0-9]+(?:\.[0-9]+)?)(?:px)?\s*["\']',
            tag,
            flags=re.IGNORECASE,
        )
        return mm.group(1) if mm else None

    w, h = _num("width"), _num("height")
    vb_m = re.search(
        r'\bviewBox\s*=\s*["\']\s*[-0-9.]+\s+[-0-9.]+\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+(?:\.[0-9]+)?)\s*["\']',
        tag,
        flags=re.IGNORECASE,
    )
    vb_w, vb_h = (vb_m.group(1), vb_m.group(2)) if vb_m else (w, h)

    new_tag = re.sub(r'\s+\b(?:width|height)\s*=\s*["\'][^"\']*["\']', "", tag, flags=re.IGNORECASE)

    extra = []
    if not vb_m and w and h:
        extra.append(f'viewBox="0 0 {w} {h}"')
    if re.search(r"\bpreserveAspectRatio\s*=", new_tag, flags=re.IGNORECASE) is None:
        extra.append('preserveAspectRatio="xMidYMid meet"')
    if vb_w and vb_h:
        extra.append(f'width="{vb_w}" height="{vb_h}"')
    else:
        extra.append('width="100%"')

    style_m = re.search(
        r'\bstyle\s*=\s*(?:"([^"]*)"|\'([^\']*)\')',
        new_tag,
        flags=re.IGNORECASE,
    )
    resp_css = "max-width:100%;height:auto;display:block;"
    if style_m:
        existing = (style_m.group(1) if style_m.group(1) is not None else style_m.group(2)).strip().rstrip(";")
        if "max-width:100%" in existing and "height:auto" in existing:
            merged = existing
        else:
            merged = f"{existing};{resp_css}" if existing else resp_css
        safe_merged = merged.replace('"', "'")
        new_tag = new_tag[:style_m.start()] + f'style="{safe_merged}"' + new_tag[style_m.end():]
    else:
        extra.append(f'style="{resp_css}"')

    if extra:
        insert_at = len(new_tag) - (2 if new_tag.endswith("/>") else 1)
        new_tag = new_tag[:insert_at] + " " + " ".join(extra) + new_tag[insert_at:]
    return svg_text[:m.start()] + new_tag + svg_text[m.end():]


def _write_sgrid(target: Path, doc: DiagramDocument) -> str:
    now = datetime.now(timezone.utc).isoformat()
    env = {
        "format": FORMAT,
        "format_version": FORMAT_VERSION,
        "kind": "diagram",
        "saved_at": now,
        "document": doc.model_dump(mode="json"),
    }
    tmp = target.with_suffix(target.suffix + ".tmp")
    tmp.write_text(json.dumps(env, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(target)
    return now


def _write_svg(target: Path, svg_text: str) -> None:
    svg_clean = (svg_text or "").strip()
    if "<svg" not in svg_clean.lower():
        raise HTTPException(400, "Contenido SVG inválido")
    if len(svg_clean.encode("utf-8")) > MAX_SVG_BYTES:
        raise HTTPException(413, "El archivo SVG supera el límite de 10 MB")
    tmp = target.with_suffix(target.suffix + ".tmp")
    tmp.write_text(_make_svg_responsive(svg_clean), encoding="utf-8")
    tmp.replace(target)


class SaveAsBody(BaseModel):
    filename: str
    format: Literal["svg", "sgrid", "both"] = "svg"
    subpath: str = ""
    document: DiagramDocument | None = None
    svg: str | None = None


class SaveSvgBody(BaseModel):
    title: str = "diagrama"
    svg: str


class MkdirBody(BaseModel):
    subpath: str = ""
    name: str


class RenameBody(BaseModel):
    category: Literal["mis_archivos", "diagrams", "exports", "sessions"] = "mis_archivos"
    path: str
    new_name: str


@router.get("/folders")
def list_folders(user: User = Depends(_need_user)):
    root = _cat_root(user, "mis_archivos")
    folders = [""]
    for cur, dirs, _ in os.walk(root):
        dirs.sort()
        cur_p = Path(cur)
        rel_cur = cur_p.relative_to(root)
        if len(rel_cur.parts) >= 4:
            dirs[:] = []
            continue
        for d in dirs:
            if d.startswith("."):
                continue
            rel = (rel_cur / d).as_posix()
            folders.append(rel)
    return {"root_label": "Mis Archivos", "folders": sorted(set(folders))}


@router.get("")
def list_user_files(
    category: Literal["mis_archivos", "diagrams", "exports", "sessions"] = Query("mis_archivos"),
    subpath: str = Query(""),
    ext: Literal["all", "svg", "sgrid"] = Query("all"),
    user: User = Depends(_need_user),
):
    root = _cat_root(user, category)
    cur = _resolve_rel(user, category, subpath)
    if not cur.exists() or not cur.is_dir():
        raise HTTPException(404, "Carpeta no encontrada")

    allowed_exts = {".svg"} if ext == "svg" else ({".sgrid", ".json"} if ext == "sgrid" else {".svg", ".sgrid", ".json"})
    folders = []
    files = []

    for entry in cur.iterdir():
        if entry.name.startswith("."):
            continue
        rel = entry.relative_to(root).as_posix()
        st = entry.stat()
        mod = datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat()
        if entry.is_dir() and category == "mis_archivos":
            folders.append({
                "name": entry.name,
                "path": rel,
                "category": category,
                "modified_at": mod,
            })
        elif entry.is_file() and entry.suffix.lower() in allowed_exts:
            files.append({
                "name": entry.name,
                "stem": entry.stem,
                "ext": entry.suffix.lower(),
                "path": rel,
                "category": category,
                "size": st.st_size,
                "modified_at": mod,
                "raw_url": f"/api/files/raw/{category}/{rel}",
            })

    folders.sort(key=lambda x: x["name"].lower())
    files.sort(key=lambda x: x["modified_at"], reverse=True)
    return {
        "user": user.username,
        "category": category,
        "subpath": cur.relative_to(root).as_posix() if cur != root else "",
        "extensions": {"vector": ".svg", "native": ".sgrid", "legacy": ".json"},
        "folders": folders,
        "files": files,
    }


@router.post("/save")
def save_as_file(body: SaveAsBody, user: User = Depends(_need_write)):
    dest_dir = _resolve_rel(user, "mis_archivos", body.subpath)
    dest_dir.mkdir(parents=True, exist_ok=True)

    raw_base = re.sub(r"\.(svg|sgrid|json)$", "", (body.filename or "").strip(), flags=re.IGNORECASE)
    base_name = _clean_name(raw_base, "dibujo")

    saved = []
    if body.format in {"svg", "both"}:
        if not body.svg:
            raise HTTPException(400, "Falta el contenido SVG para guardar")
        t_svg = dest_dir / f"{base_name}.svg"
        _write_svg(t_svg, body.svg)
        saved.append(t_svg.name)

    if body.format in {"sgrid", "both"}:
        if body.document is None:
            raise HTTPException(400, "Faltan los datos del diagrama para guardar .sgrid")
        t_sgrid = dest_dir / f"{base_name}.sgrid"
        _write_sgrid(t_sgrid, body.document)
        saved.append(t_sgrid.name)

    return {
        "saved": True,
        "folder": "Mis Archivos" + (f"/{body.subpath.strip('/')}" if body.subpath.strip("/") else ""),
        "files": saved,
    }


@router.post("/sgrid")
def save_sgrid_file(doc: DiagramDocument, user: User = Depends(_need_write)):
    base_name = _clean_name(doc.title or doc.id or "dibujo", "dibujo")
    target = _cat_root(user, "mis_archivos") / f"{base_name}.sgrid"
    now = _write_sgrid(target, doc)
    return {"saved": True, "filename": target.name, "category": "mis_archivos", "saved_at": now}


@router.post("/svg")
def save_svg_file(body: SaveSvgBody, user: User = Depends(_need_write)):
    base_name = _clean_name(body.title, "diagrama")
    target = _cat_root(user, "mis_archivos") / f"{base_name}.svg"
    _write_svg(target, body.svg)
    return {
        "saved": True,
        "filename": target.name,
        "category": "mis_archivos",
        "raw_url": f"/api/files/raw/mis_archivos/{target.name}",
    }


@router.post("/mkdir")
def create_folder(body: MkdirBody, user: User = Depends(_need_write)):
    parent = _resolve_rel(user, "mis_archivos", body.subpath)
    if not parent.exists() or not parent.is_dir():
        raise HTTPException(404, "Carpeta padre no encontrada")
    folder_name = _clean_name(body.name, "")
    if not folder_name:
        raise HTTPException(400, "Nombre de carpeta inválido")
    new_dir = (parent / folder_name).resolve()
    if not new_dir.is_relative_to(_cat_root(user, "mis_archivos")):
        raise HTTPException(400, "Ruta inválida")
    if new_dir.exists():
        raise HTTPException(409, "Ya existe una carpeta con ese nombre")
    new_dir.mkdir(parents=False, exist_ok=False)
    rel = new_dir.relative_to(_cat_root(user, "mis_archivos")).as_posix()
    return {"created": True, "name": folder_name, "path": rel}


@router.patch("/rename")
def rename_item(body: RenameBody, user: User = Depends(_need_write)):
    root = _cat_root(user, body.category)
    target = _resolve_rel(user, body.category, body.path)
    if target == root or not target.exists():
        raise HTTPException(404, "Archivo o carpeta no encontrado")

    if target.is_file():
        ext = target.suffix.lower()
        stem_input = re.sub(re.escape(ext) + r"$", "", (body.new_name or "").strip(), flags=re.IGNORECASE)
        clean_stem = _clean_name(stem_input, "")
        if not clean_stem:
            raise HTTPException(400, "Nombre de archivo inválido")
        final_name = f"{clean_stem}{ext}"
    else:
        final_name = _clean_name(body.new_name, "")
        if not final_name:
            raise HTTPException(400, "Nombre de carpeta inválido")

    dest = (target.parent / final_name).resolve()
    if not dest.is_relative_to(root):
        raise HTTPException(400, "Ruta inválida")
    if dest != target and dest.exists():
        raise HTTPException(409, f"Ya existe '{final_name}' en esta carpeta")

    target.rename(dest)
    return {
        "renamed": True,
        "name": dest.name,
        "path": dest.relative_to(root).as_posix(),
        "category": body.category,
    }


@router.get("/raw/{category}/{filepath:path}")
def get_raw_file(
    category: str,
    filepath: str,
    download: int = Query(0),
    user: User = Depends(_need_user),
):
    target = _resolve_rel(user, category, filepath)
    if not target.exists() or not target.is_file():
        raise HTTPException(404, "Archivo no encontrado")
    ext = target.suffix.lower()
    media = "image/svg+xml" if ext == ".svg" else "application/json"
    headers = {
        "Cache-Control": "private, no-store, no-cache, must-revalidate",
        "Pragma": "no-cache",
    }
    if download:
        headers["Content-Disposition"] = f'attachment; filename="{target.name}"'
    return FileResponse(target, media_type=media, headers=headers)


@router.delete("/{category}/{filepath:path}")
def delete_user_file(category: str, filepath: str, user: User = Depends(_need_write)):
    root = _cat_root(user, category)
    target = _resolve_rel(user, category, filepath)
    if target == root or not target.exists():
        raise HTTPException(404, "Archivo o carpeta no encontrado")
    if target.is_dir():
        try:
            target.rmdir()
        except OSError:
            raise HTTPException(400, "La carpeta no está vacía; borra su contenido primero")
        return {"deleted": True, "path": filepath, "kind": "folder"}
    target.unlink()
    return {"deleted": True, "path": filepath, "kind": "file"}
