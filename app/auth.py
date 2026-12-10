import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.db import Base, Role, SessionLocal, User, UserSession, engine, get_db, DATA_DIR

COOKIE_NAME = "sg_session"
SESSION_DAYS = int(os.getenv("SESSION_DAYS", "7"))
IDLE_TIMEOUT_SECONDS = int(os.getenv("SESSION_IDLE_SECONDS", "300"))  # 5 minutos por defecto
      # con "Mantener sesión"
SESSION_HOURS = int(os.getenv("SESSION_HOURS", "12"))   # sin marcarlo


def _flag(name: str) -> bool:
    return os.getenv(name, "0").strip().lower() in {"1", "true", "yes", "on"}


AUTH_REQUIRED = _flag("AUTH_REQUIRED")
COOKIE_SECURE = _flag("COOKIE_SECURE")  # actívalo si sirves por HTTPS
ALLOW_PUBLIC_SIGNUP = os.getenv("ALLOW_PUBLIC_SIGNUP", "1").strip().lower() in {"1", "true", "yes", "on"}
SIGNUP_ROLE = os.getenv("SIGNUP_ROLE", "editor").strip().lower()

DEFAULT_ROLES = [
    ("admin", "Acceso total", ["*"]),
    ("editor", "Crea y guarda sus propios diagramas", ["diagrams:read", "diagrams:write"]),
    ("viewer", "Solo lectura", ["diagrams:read"]),
]

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


# --- contraseñas (scrypt, stdlib) ---
def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    n, r, p = 2**14, 8, 1
    dk = hashlib.scrypt(password.encode(), salt=salt, n=n, r=r, p=p, dklen=32)
    b64 = lambda b: base64.b64encode(b).decode()
    return f"scrypt${n}${r}${p}${b64(salt)}${b64(dk)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, dk = stored.split("$")
        calc = hashlib.scrypt(
            password.encode(), salt=base64.b64decode(salt),
            n=int(n), r=int(r), p=int(p), dklen=32,
        )
        return hmac.compare_digest(calc, base64.b64decode(dk))
    except Exception:
        return False


_DUMMY_HASH = hash_password("dummy")  # para igualar tiempos si el usuario no existe


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# --- anti fuerza bruta básico (en memoria) ---
_FAILS: dict[str, list[float]] = defaultdict(list)


def _throttle(key: str, add: bool = False):
    now = time.time()
    _FAILS[key] = [t for t in _FAILS[key] if now - t < 300]
    if add:
        _FAILS[key].append(now)
    elif len(_FAILS[key]) >= 5:
        raise HTTPException(429, "Demasiados intentos, espera unos minutos")


# --- arranque: crea tablas, roles y primer admin ---
def init_auth():
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        roles = {}
        for name, desc, perms in DEFAULT_ROLES:
            role = db.scalar(select(Role).where(Role.name == name))
            if not role:
                role = Role(name=name, description=desc,
                            permissions=json.dumps(perms), is_system=True)
                db.add(role)
                db.flush()
            roles[name] = role
        if not db.scalar(select(User).limit(1)):
            username = os.getenv("ADMIN_USER", "admin").strip().lower()
            password = os.getenv("ADMIN_PASSWORD")
            generated = not password
            if generated:
                password = secrets.token_urlsafe(12)
            db.add(User(username=username, display_name="Administrador",
                        password_hash=hash_password(password),
                        role_id=roles["admin"].id))
            if generated:
                print(f"[auth] Admin inicial -> usuario: {username}  contraseña: {password}",
                      flush=True)
        db.commit()


# --- dependencias ---
def get_current_user(request: Request, db: Session = Depends(get_db)) -> Optional[User]:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        auth = request.headers.get("authorization", "")
        if auth.lower().startswith("bearer "):
            token = auth[7:].strip()
    if not token:
        return None
    thash = _token_hash(token)
    sess = db.get(UserSession, thash)
    if not sess or sess.expires_at < _now():
        if sess:
            db.execute(delete(UserSession).where(UserSession.token == thash))
            db.commit()
        return None
    user = sess.user
    if not user or not user.is_active:
        return None

    # Control de inactividad de 5 minutos (guardado en expires_at como ventana deslizante)
    now = _now()
    idle_deadline = now + timedelta(seconds=IDLE_TIMEOUT_SECONDS)
    remaining = (sess.expires_at - now).total_seconds()
    # Si la sesión tenía ventana de inactividad corta (<= 5 min) y ya venció, cerrar sesión
    if remaining <= 0:
        db.execute(delete(UserSession).where(UserSession.token == thash))
        db.commit()
        return None

    # Renovar ventana de 5 minutos en actividad real (evitando escrituras excesivas cada segundo)
    if request.headers.get("x-sg-passive") != "1":
        sess.expires_at = idle_deadline
        db.commit()
    return user


def require_auth(user: Optional[User] = Depends(get_current_user)) -> Optional[User]:
    """401 solo si AUTH_REQUIRED=1; si no, deja pasar."""
    if AUTH_REQUIRED and user is None:
        raise HTTPException(401, "Autenticación requerida")
    return user


def _public(user: User) -> dict:
    return {"username": user.username, "display_name": user.display_name, "avatar_url": getattr(user, "avatar_url", "") or "",
            "role": user.role.name}


# --- rutas ---
class LoginBody(BaseModel):
    username: str
    password: str
    remember: bool = False


@router.post("/login")
def login(body: LoginBody, request: Request, response: Response,
          db: Session = Depends(get_db)):
    key = f"{request.client.host if request.client else '?'}|{body.username.lower()}"
    _throttle(key)
    user = db.scalar(select(User).where(func.lower(User.username) == body.username.strip().lower()))
    ok = verify_password(body.password, user.password_hash if user else _DUMMY_HASH)
    if not user or not ok:
        _throttle(key, add=True)
        raise HTTPException(401, "Usuario o contraseña incorrectos")
    if not getattr(user, "email_verified", True):
        raise HTTPException(403, "Debes verificar tu correo electrónico antes de iniciar sesión")
    if not user.is_active:
        _throttle(key, add=True)
        raise HTTPException(401, "Usuario o contraseña incorrectos")

    db.execute(delete(UserSession).where(UserSession.expires_at < _now()))
    token = secrets.token_urlsafe(48)
    life = timedelta(days=SESSION_DAYS) if body.remember else timedelta(hours=SESSION_HOURS)
    db.add(UserSession(token=_token_hash(token), user_id=user.id,
                       expires_at=_now() + life))
    db.commit()
    response.set_cookie(COOKIE_NAME, token, httponly=True, samesite="lax",
                        secure=COOKIE_SECURE, path="/",
                        max_age=SESSION_DAYS * 86400 if body.remember else None)
    return {"user": _public(user)}


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    token = request.cookies.get(COOKIE_NAME)
    if token:
        db.execute(delete(UserSession).where(UserSession.token == _token_hash(token)))
        db.commit()
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/status")
def status(user: Optional[User] = Depends(get_current_user)):
    return {"auth_required": AUTH_REQUIRED, "authenticated": user is not None,
            "allow_signup": ALLOW_PUBLIC_SIGNUP,
            "user": _public(user) if user else None}


# --- Roles y Usuarios (Administración) ---
import re

MIN_PASSWORD = 8


class RoleCreateBody(BaseModel):
    name: str
    description: str = ""
    permissions: list[str] = ["diagrams:read"]


class UserCreateBody(BaseModel):
    username: str
    password: str
    display_name: str = ""
    email: str = ""
    role_name: str = "viewer"


class UserPatchBody(BaseModel):
    role_name: Optional[str] = None
    is_active: Optional[bool] = None
    password: Optional[str] = None
    email: Optional[str] = None
    email_action: Optional[str] = None  # "none" | "notify" | "verify"


def _perms(role: Role) -> list:
    return json.loads(role.permissions or "[]")


def _is_admin(user: User) -> bool:
    return "*" in _perms(user.role)


def _other_active_admins(db: Session, exclude_user_id: int) -> bool:
    admins = db.scalars(select(User).where(User.id != exclude_user_id, User.is_active.is_(True))).all()
    return any(_is_admin(u) for u in admins)


def _cleanup_user_data(user_id: int) -> None:
    _delete_user_avatar_files(user_id)
    import shutil
    from app.db import DATA_DIR

    for sub in ("diagrams", "sessions"):
        target = (DATA_DIR / sub / str(user_id)).resolve()
        base = (DATA_DIR / sub).resolve()
        if target != base and str(target).startswith(str(base) + "/") and target.exists():
            shutil.rmtree(target, ignore_errors=True)


class DeleteAccountBody(BaseModel):
    password: str


@router.post("/delete-account")
def delete_own_account(body: DeleteAccountBody, response: Response,
                       user: Optional[User] = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    if not AUTH_REQUIRED:
        raise HTTPException(400, "Activa AUTH_REQUIRED=1 para gestionar cuentas")
    if user is None:
        raise HTTPException(401, "Autenticación requerida")
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(400, "Contraseña incorrecta")
    if _is_admin(user) and not _other_active_admins(db, user.id):
        raise HTTPException(400, "No puedes eliminar el último administrador activo")

    uid = user.id
    db_user = db.get(User, uid)
    if db_user:
        db.execute(delete(UserSession).where(UserSession.user_id == uid))
        db.delete(db_user)
        db.commit()
    _cleanup_user_data(uid)
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"deleted": True}



def _send_email_change_notice(to_email: str, username: str) -> None:
    subject = "Actualización de correo en StrataGrid"
    text_body = (
        f"Hola {username},\n\n"
        f"Un administrador ha registrado este correo electrónico ({to_email}) en tu cuenta de StrataGrid.\n"
        f"Si no reconoces este cambio, contacta al administrador del sistema.\n"
    )
    if not SMTP_HOST:
        _mail_log.warning("[DEV EMAIL NOTICE] to=%s user=%s", to_email, username)
        return
    html_body = _build_email_html(
        title="Correo actualizado en tu cuenta",
        greeting=f"Hola <strong style='color:#f8fafc;'>{_h(username)}</strong>,",
        intro=f"Un administrador ha asociado esta dirección de correo (<strong style='color:#38bdf8;'>{_h(to_email)}</strong>) a tu cuenta de <strong>StrataGrid</strong>.",
        cta_text="Ir a StrataGrid",
        cta_url=PUBLIC_BASE_URL,
        footer_note="Si no reconoces esta modificación, comunícate con el administrador de tu espacio.",
    )
    _deliver_email(to_email, subject, text_body, html_body)


class RegisterBody(BaseModel):
    username: str
    password: str
    display_name: str = ""


class ChangePasswordBody(BaseModel):
    current_password: str
    new_password: str


def _get_signup_role(db: Session) -> Role:
    target = SIGNUP_ROLE if SIGNUP_ROLE and SIGNUP_ROLE != "admin" else "editor"
    role = db.scalar(select(Role).where(Role.name == target))
    if not role:
        role = Role(
            name="editor",
            description="Crea y guarda sus propios diagramas",
            permissions=json.dumps(["diagrams:read", "diagrams:write"]),
            is_system=True,
        )
        db.add(role)
        db.flush()
    if role.name == "admin" or "*" in _perms(role):
        raise HTTPException(500, "Configuración de rol de registro inválida")
    return role


import logging
import smtplib
from email.message import EmailMessage
from fastapi.responses import FileResponse, RedirectResponse

_mail_log = logging.getLogger("stratagrid.email")

SMTP_HOST = os.getenv("SMTP_HOST", "").strip()
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "").strip()
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
SMTP_FROM = os.getenv("SMTP_FROM", "no-reply@stratagrid.app").strip()
FEEDBACK_TO_EMAIL = os.getenv("FEEDBACK_TO_EMAIL", "").strip()
PUBLIC_BASE_URL = os.getenv("PUBLIC_BASE_URL", "http://100.123.36.58:8195").strip().rstrip("/")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")


from html import escape as _h

_RESEND_COOLDOWN_SECONDS = 60


def _build_email_html(title: str, greeting: str, intro: str, cta_text: str = "", cta_url: str = "", footer_note: str = "") -> str:
    cta_block = ""
    if cta_text and cta_url:
        u = _h(cta_url, quote=True)
        cta_block = f"""
        <tr><td style="padding:24px 0 18px 0;text-align:center;">
          <a href="{u}" target="_blank" style="display:inline-block;background:linear-gradient(135deg,#38bdf8,#6366f1);color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:13px 28px;border-radius:10px;">{_h(cta_text)}</a>
        </td></tr>
        <tr><td style="padding:0 0 18px 0;font-size:12px;line-height:1.5;color:#94a3b8;word-break:break-all;">
          Si el botón no funciona, copia y pega este enlace en tu navegador:<br>
          <a href="{u}" style="color:#38bdf8;text-decoration:underline;">{u}</a>
        </td></tr>"""
    return f"""<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#0b0f19;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e2e8f0;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0b0f19;padding:32px 14px;"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#131826;border:1px solid #242c40;border-radius:16px;overflow:hidden;">
  <tr><td style="padding:24px 28px;background:#0f172a;border-bottom:1px solid #242c40;">
    <table role="presentation" cellspacing="0" cellpadding="0"><tr>
      <td style="width:38px;height:38px;border-radius:10px;background:linear-gradient(135deg,#38bdf8,#818cf8 55%,#10b981);text-align:center;vertical-align:middle;font-weight:800;font-size:18px;color:#0f172a;">SG</td>
      <td style="padding-left:12px;"><div style="font-size:18px;font-weight:700;color:#f8fafc;">StrataGrid</div>
      <div style="font-size:11.5px;color:#38bdf8;">Arquitectura &amp; Diagramas Cloud</div></td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:28px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">
    <tr><td style="font-size:20px;font-weight:700;color:#f8fafc;padding-bottom:12px;">{title}</td></tr>
    <tr><td style="font-size:14.5px;line-height:1.6;color:#cbd5e1;padding-bottom:10px;">{greeting}</td></tr>
    <tr><td style="font-size:14.5px;line-height:1.6;color:#cbd5e1;">{intro}</td></tr>
    {cta_block}
    <tr><td style="padding-top:16px;border-top:1px solid #242c40;font-size:12.5px;line-height:1.5;color:#64748b;">{footer_note}</td></tr>
  </table></td></tr>
</table></td></tr></table></body></html>"""


def _deliver_email(to_email: str, subject: str, text_body: str, html_body: str, reply_to: str = "") -> None:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"StrataGrid <{SMTP_FROM}>" if "<" not in SMTP_FROM else SMTP_FROM
    msg["To"] = to_email
    if reply_to:
        msg["Reply-To"] = reply_to
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")
    if SMTP_PORT == 465:
        with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=15) as srv:
            if SMTP_USER:
                srv.login(SMTP_USER, SMTP_PASSWORD)
            srv.send_message(msg)
    else:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as srv:
            srv.ehlo()
            srv.starttls()
            srv.ehlo()
            if SMTP_USER:
                srv.login(SMTP_USER, SMTP_PASSWORD)
            srv.send_message(msg)


_LINK_TTL = timedelta(minutes=30)
_CODE_TTL = timedelta(minutes=10)
_MAX_CODE_ATTEMPTS = 5
_CODE_ERR = "Código inválido o expirado. Solicita uno nuevo."


def _naive(dt):
    return dt.replace(tzinfo=None) if dt else None


def _code_hash(user_id: int, code: str) -> str:
    return _token_hash(f"{user_id}:{code}")


def _clear_verification(user: User, reset_activate: bool = True) -> None:
    user.verify_token_hash = ""
    user.verify_code_hash = ""
    user.verify_expires_at = None
    user.verify_code_expires_at = None
    user.verify_attempts = 0
    if reset_activate:
        user.verify_activates = False


def _issue_verification_credentials(user: User, activate=None) -> tuple:
    raw_token = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(1_000_000):06d}"
    now = _now()
    user.verify_token_hash = _token_hash(raw_token)
    user.verify_code_hash = _code_hash(user.id, code)
    user.verify_expires_at = now + _LINK_TTL
    user.verify_code_expires_at = now + _CODE_TTL
    user.verify_attempts = 0
    if activate is not None:
        user.verify_activates = bool(activate)
    return raw_token, code


def _send_verification_email(to_email: str, username: str, verify_url: str, code: str = "") -> None:
    subject = "Verifica tu cuenta en StrataGrid"
    text_body = (
        f"Hola {username},\n\n"
        f"Tu código de verificación de 6 dígitos (válido 10 minutos):\n{code}\n\n"
        f"O abre este enlace (válido 30 minutos):\n{verify_url}\n\n"
        f"Si no solicitaste esto, ignora este mensaje.\n"
    )
    if not SMTP_HOST:
        _mail_log.warning("[DEV VERIFY EMAIL] to=%s user=%s code=%s url=%s", to_email, username, code, verify_url)
        return
    code_block = (
        "<div style='margin:18px 0 6px 0;padding:16px;background:#0b0f19;border:1px solid #2a344d;border-radius:12px;text-align:center;'>"
        "<div style='font-size:11.5px;text-transform:uppercase;letter-spacing:1.2px;color:#94a3b8;margin-bottom:6px;'>Código de verificación (válido 10 min)</div>"
        f"<div style='font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:30px;font-weight:800;letter-spacing:8px;color:#38bdf8;'>{_h(code)}</div>"
        "</div>"
    ) if code else ""
    html_body = _build_email_html(
        title="Verifica tu correo electrónico",
        greeting=f"Hola <strong style='color:#f8fafc;'>{_h(username)}</strong>,",
        intro=("Confirma tu correo en <strong>StrataGrid</strong> con el método que prefieras: "
               "ingresa este código de 6 dígitos en la pantalla de acceso, o usa el botón (el enlace dura <strong>30 minutos</strong>)."
               + code_block),
        cta_text="Verificar con un clic",
        cta_url=verify_url,
        footer_note="El código caduca en 10 minutos y el enlace en 30. Si no solicitaste esto, ignora este mensaje.",
    )
    _deliver_email(to_email, subject, text_body, html_body)


def _issue_and_send_verification(db: Session, user: User, activate=None) -> None:
    raw_token, code = _issue_verification_credentials(user, activate)
    db.commit()
    verify_url = f"{PUBLIC_BASE_URL}/api/auth/verify-email?token={raw_token}"
    _send_verification_email(user.email, user.username, verify_url, code=code)


class RegisterBody(BaseModel):
    username: str
    email: str
    password: str
    display_name: str = ""


class ResendVerificationBody(BaseModel):
    identifier: str


@router.post("/register", status_code=201)
def register(body: RegisterBody, request: Request, response: Response,
             db: Session = Depends(get_db)):
    if not ALLOW_PUBLIC_SIGNUP:
        raise HTTPException(403, "El registro público está deshabilitado")
    ip = request.client.host if request.client else "?"
    tkey = f"reg|{ip}"
    _throttle(tkey)

    uname = body.username.strip()
    email = body.email.strip().lower()
    if not re.fullmatch(r"[A-Za-z0-9._-]{3,32}", uname):
        raise HTTPException(400, "Usuario inválido (3–32 caracteres: letras, números, . _ -)")
    if not EMAIL_RE.fullmatch(email) or len(email) > 160:
        raise HTTPException(400, "Correo electrónico inválido")
    if len(body.password) < MIN_PASSWORD:
        raise HTTPException(400, f"La contraseña debe tener al menos {MIN_PASSWORD} caracteres")

    if db.scalar(select(User).where(func.lower(User.username) == uname.lower())):
        _throttle(tkey, add=True)
        raise HTTPException(409, "Ese usuario ya existe")
    if db.scalar(select(User).where(func.lower(User.email) == email)):
        _throttle(tkey, add=True)
        raise HTTPException(409, "Ese correo electrónico ya está registrado")

    role = _get_signup_role(db)
    raw_token = secrets.token_urlsafe(32)
    user = User(
        username=uname,
        email=email,
        email_verified=False,
        verify_token_hash=_token_hash(raw_token),
        verify_expires_at=_now() + timedelta(hours=24),
        display_name=body.display_name.strip()[:80],
        password_hash=hash_password(body.password),
        role=role,
        is_active=False,
    )
    db.add(user)
    db.commit()
    _throttle(tkey, add=True)

    verify_url = f"{PUBLIC_BASE_URL}/api/auth/verify-email?token={raw_token}"
    try:
        _issue_and_send_verification(db, user, activate=True)
    except Exception:
        _mail_log.exception("Error enviando correo de verificación a %s", email)
        raise HTTPException(502, "No se pudo enviar el correo de verificación")

    return {
        "pending_verification": True,
        "email": email,
        "message": "Cuenta creada. Revisa tu correo para verificar y activar tu cuenta.",
    }


@router.post("/change-password")
def change_password(body: ChangePasswordBody, response: Response,
                    user: Optional[User] = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    if not user:
        raise HTTPException(401, "Debes iniciar sesión")
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "La contraseña actual es incorrecta")
    if len(body.new_password) < MIN_PASSWORD:
        raise HTTPException(400, f"La nueva contraseña debe tener al menos {MIN_PASSWORD} caracteres")
    if body.new_password == body.current_password:
        raise HTTPException(400, "La nueva contraseña debe ser diferente a la actual")

    db_user = db.get(User, user.id)
    db_user.password_hash = hash_password(body.new_password)
    db.execute(delete(UserSession).where(UserSession.user_id == user.id))
    token = secrets.token_urlsafe(48)
    db.add(UserSession(token=_token_hash(token), user_id=user.id,
                       expires_at=_now() + timedelta(hours=SESSION_HOURS)))
    db.commit()
    response.set_cookie(COOKIE_NAME, token, httponly=True, samesite="lax",
                        secure=COOKIE_SECURE, path="/")
    return {"ok": True}


def _require_admin(user: Optional[User] = Depends(get_current_user)) -> User:
    if user is None:
        raise HTTPException(401, "Autenticación requerida")
    if not _is_admin(user):
        raise HTTPException(403, "Se requieren permisos de administrador")
    return user


def _other_active_admins(db: Session, exclude_id: int) -> int:
    others = db.scalars(select(User).where(User.is_active.is_(True), User.id != exclude_id)).all()
    return sum(1 for u in others if _is_admin(u))


def _user_out(u: User) -> dict:
    return {"id": u.id, "username": u.username, "display_name": u.display_name, "avatar_url": getattr(u, "avatar_url", "") or "",
            "email": getattr(u, "email", "") or "",
            "email_verified": bool(getattr(u, "email_verified", True)),
            "role": u.role.name, "is_active": u.is_active}


def _role_out(r: Role) -> dict:
    return {"id": r.id, "name": r.name, "description": r.description,
            "permissions": _perms(r), "is_system": r.is_system}


@router.get("/admin/roles")
def admin_list_roles(_a: User = Depends(_require_admin), db: Session = Depends(get_db)):
    return {"roles": [_role_out(r) for r in db.scalars(select(Role).order_by(Role.id))]}


@router.post("/admin/roles")
def admin_create_role(body: RoleCreateBody, _a: User = Depends(_require_admin),
                      db: Session = Depends(get_db)):
    name = body.name.strip().lower()
    if not re.fullmatch(r"[a-z0-9_-]{2,32}", name):
        raise HTTPException(400, "Nombre de rol inválido (2-32 caracteres: a-z, 0-9, _ -)")
    if db.scalar(select(Role).where(Role.name == name)):
        raise HTTPException(400, "Ese rol ya existe")
    perms = sorted({x.strip() for x in body.permissions if x.strip()})
    if "*" in perms:
        raise HTTPException(400, "El permiso '*' está reservado al rol admin")
    role = Role(name=name, description=body.description.strip(),
                permissions=json.dumps(perms), is_system=False)
    db.add(role)
    db.commit()
    db.refresh(role)
    return {"role": _role_out(role)}


@router.get("/admin/users")
def admin_list_users(_a: User = Depends(_require_admin), db: Session = Depends(get_db)):
    return {"users": [_user_out(u) for u in db.scalars(select(User).order_by(User.id))]}


@router.post("/admin/users")
def admin_create_user(body: UserCreateBody, _a: User = Depends(_require_admin),
                      db: Session = Depends(get_db)):
    username = body.username.strip().lower()
    if not re.fullmatch(r"[a-z0-9_.@-]{3,64}", username):
        raise HTTPException(400, "Usuario inválido (3-64 caracteres: a-z, 0-9, _ . @ -)")
    if len(body.password) < MIN_PASSWORD:
        raise HTTPException(400, f"Contraseña mínimo {MIN_PASSWORD} caracteres")
    if db.scalar(select(User).where(func.lower(User.username) == username)):
        raise HTTPException(400, "Ese usuario ya existe")
    role = db.scalar(select(Role).where(Role.name == body.role_name.strip().lower()))
    if not role:
        raise HTTPException(400, "El rol indicado no existe")
    display_name = (body.display_name or "").strip()
    if len(display_name) < 2 or len(display_name) > 80:
        raise HTTPException(400, "El nombre completo es obligatorio (2-80 caracteres)")
    new_email = (body.email or "").strip().lower()
    if not new_email:
        raise HTTPException(400, "El correo electrónico es obligatorio")
    if not EMAIL_RE.fullmatch(new_email) or len(new_email) > 160:
        raise HTTPException(400, "Correo electrónico inválido")
    if db.scalar(select(User).where(func.lower(User.email) == new_email)):
        raise HTTPException(400, "Ese correo ya está registrado por otro usuario")
    if not body.password or len(body.password) < 8 or len(body.password) > 128:
        raise HTTPException(400, "La contraseña debe tener entre 8 y 128 caracteres")
    user = User(username=username, display_name=display_name,
                email=new_email, email_verified=True,
                password_hash=hash_password(body.password), role_id=role.id, is_active=True)
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"user": _user_out(user)}


@router.patch("/admin/users/{user_id}")
def admin_patch_user(user_id: int, body: UserPatchBody, _a: User = Depends(_require_admin),
                     db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "Usuario no encontrado")

    new_role = None
    if body.role_name is not None:
        new_role = db.scalar(select(Role).where(Role.name == body.role_name.strip().lower()))
        if not new_role:
            raise HTTPException(400, "El rol indicado no existe")
    if body.password is not None and len(body.password) < MIN_PASSWORD:
        raise HTTPException(400, f"Contraseña mínimo {MIN_PASSWORD} caracteres")

    stays_admin = _is_admin(user) if new_role is None else "*" in _perms(new_role)
    if body.is_active is False:
        stays_admin = False
    if _is_admin(user) and not stays_admin and not _other_active_admins(db, user.id):
        raise HTTPException(400, "No puedes dejar el sistema sin un administrador activo")

    if new_role:
        user.role_id = new_role.id
    if body.is_active is not None:
        user.is_active = body.is_active
    if body.password:
        user.password_hash = hash_password(body.password)
    mail_warning = None
    if body.email is not None:
        clean_email = body.email.strip().lower()
        if clean_email:
            if not EMAIL_RE.fullmatch(clean_email) or len(clean_email) > 160:
                raise HTTPException(400, "Correo electrónico inválido")
            dup = db.scalar(select(User).where(func.lower(User.email) == clean_email, User.id != user.id))
            if dup:
                raise HTTPException(400, "Ese correo ya está en uso por otro usuario")
        user.email = clean_email
        action = (body.email_action or "none").strip().lower()
        if not clean_email:
            user.email_verified = True
            _clear_verification(user)
        elif action == "verify":
            user.email_verified = False
            raw_token, code = _issue_verification_credentials(user, activate=False)
            verify_url = f"{PUBLIC_BASE_URL}/api/auth/verify-email?token={raw_token}"
            try:
                _send_verification_email(clean_email, user.username, verify_url, code=code)
            except Exception:
                _mail_log.exception("Error enviando validación a %s", clean_email)
                mail_warning = "Correo guardado, pero falló el envío SMTP de validación"
        elif action == "notify":
            user.email_verified = True
            _clear_verification(user)
            try:
                _send_email_change_notice(clean_email, user.username)
            except Exception:
                _mail_log.exception("Error enviando notificación a %s", clean_email)
                mail_warning = "Correo guardado, pero falló el envío SMTP de notificación"
        else:
            user.email_verified = True
            _clear_verification(user)

    if body.is_active is False or body.password:
        db.execute(delete(UserSession).where(UserSession.user_id == user.id))
    db.commit()
    db.refresh(user)
    out = {"user": _user_out(user)}
    if mail_warning:
        out["warning"] = mail_warning
    return out


def has_valid_session(request: Request) -> bool:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        return False
    with SessionLocal() as db:
        s = db.get(UserSession, _token_hash(token))
        return bool(s and s.expires_at >= _now() and s.user and s.user.is_active)


def has_valid_session(request: Request) -> bool:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        return False
    with SessionLocal() as db:
        s = db.get(UserSession, _token_hash(token))
        return bool(s and s.expires_at >= _now() and s.user and s.user.is_active)

# --- Permisos por rol ---
def has_perm(user: User, perm: str) -> bool:
    perms = json.loads(user.role.permissions or "[]")
    return "*" in perms or perm in perms


def require_perm(perm: str):
    def dep(user: Optional[User] = Depends(require_auth)) -> Optional[User]:
        if user is not None and not has_perm(user, perm):
            raise HTTPException(403, "Tu rol no tiene permiso para esta acción")
        return user
    return dep


@router.delete("/admin/users/{user_id}")
def admin_delete_user(user_id: int, _a: User = Depends(_require_admin),
                      db: Session = Depends(get_db)):
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(404, "Usuario no encontrado")
    if _is_admin(target) and not _other_active_admins(db, target.id):
        raise HTTPException(400, "No puedes eliminar el último administrador activo")

    uid = target.id
    db.execute(delete(UserSession).where(UserSession.user_id == uid))
    db.delete(target)
    db.commit()
    _cleanup_user_data(uid)
    return {"deleted": True, "id": uid}


class VerifyCodeBody(BaseModel):
    identifier: str
    code: str


def _complete_verification(db: Session, user: User) -> None:
    user.email_verified = True
    if user.verify_activates:
        user.is_active = True
    _clear_verification(user)
    db.commit()


@router.get("/verify-email")
def verify_email(token: str, db: Session = Depends(get_db)):
    t = (token or "").strip()
    if not t:
        return RedirectResponse(url="/login?verified=0", status_code=302)
    user = db.scalar(select(User).where(User.verify_token_hash == _token_hash(t)))
    if (not user or not user.verify_expires_at
            or _naive(user.verify_expires_at) < _naive(_now())):
        return RedirectResponse(url="/login?verified=expired", status_code=302)
    _complete_verification(db, user)
    return RedirectResponse(url="/login?verified=1", status_code=302)


@router.post("/verify-code")
def verify_code(body: VerifyCodeBody, request: Request, db: Session = Depends(get_db)):
    tkey = "vcode|" + (request.client.host if request.client else "?")
    _throttle(tkey)

    ident = (body.identifier or "").strip().lower()
    code = re.sub(r"\s+", "", body.code or "")
    if not ident:
        raise HTTPException(400, "Ingresa tu usuario o correo electrónico")
    if not re.fullmatch(r"\d{6}", code):
        raise HTTPException(400, "El código debe tener exactamente 6 dígitos")

    user = db.scalar(
        select(User).where((func.lower(User.username) == ident) | (func.lower(User.email) == ident))
    )
    ok = False
    if (user and not user.email_verified and user.verify_code_hash and user.verify_code_expires_at
            and _naive(user.verify_code_expires_at) >= _naive(_now())):
        if secrets.compare_digest(user.verify_code_hash, _code_hash(user.id, code)):
            ok = True
        else:
            user.verify_attempts = (user.verify_attempts or 0) + 1
            if user.verify_attempts >= _MAX_CODE_ATTEMPTS:
                _clear_verification(user, reset_activate=False)
            db.commit()
    if not ok:
        _throttle(tkey, add=True)
        raise HTTPException(400, _CODE_ERR)

    _complete_verification(db, user)
    return {"ok": True, "message": "✓ Correo verificado. Ya puedes iniciar sesión."}


@router.post("/resend-verification")
def resend_verification(body: ResendVerificationBody, request: Request, db: Session = Depends(get_db)):
    key = "resend|" + (request.client.host if request.client else "?")
    _throttle(key)
    _throttle(key, add=True)

    ident = body.identifier.strip().lower()
    if not ident:
        raise HTTPException(400, "Indica tu usuario o correo electrónico")
    retry_after = _RESEND_COOLDOWN_SECONDS
    user = db.scalar(
        select(User).where((func.lower(User.username) == ident) | (func.lower(User.email) == ident))
    )
    if user and not user.email_verified and user.email:
        remaining = 0
        if user.verify_token_hash and user.verify_expires_at:
            last_sent = _naive(user.verify_expires_at) - _LINK_TTL
            elapsed = (_naive(_now()) - last_sent).total_seconds()
            if 0 <= elapsed < _RESEND_COOLDOWN_SECONDS:
                remaining = min(_RESEND_COOLDOWN_SECONDS, int(_RESEND_COOLDOWN_SECONDS - elapsed) + 1)
        if remaining > 0:
            retry_after = remaining
        else:
            try:
                _issue_and_send_verification(db, user)
            except Exception:
                _mail_log.exception("Error reenviando correo a %s", user.email)
                raise HTTPException(502, "No se pudo reenviar el correo de verificación")

    return {"ok": True, "retry_after": retry_after,
            "message": "Si la cuenta existe y está pendiente, enviamos un nuevo código y enlace."}


# --- Foto de perfil ---
from pathlib import Path as _Path

_AVATAR_RE = re.compile(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})")
_AVATAR_FILE_RE = re.compile(r"\d+\.(?:png|jpg|webp)")
_AVATAR_MEDIA = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}
_MAX_AVATAR_BYTES = 512 * 1024
_MAX_AVATAR_DATAURL = 720_000


class AvatarBody(BaseModel):
    data_url: str = ""


def _avatar_dir() -> _Path:
    return _Path(DATA_DIR) / "avatars"


def _delete_user_avatar_files(user_id: int, keep: str = "") -> None:
    d = _avatar_dir()
    if not d.is_dir():
        return
    for f in d.glob(f"{int(user_id)}.*"):
        if keep and f.name == keep:
            continue
        try:
            f.unlink()
        except OSError:
            pass


@router.post("/avatar")
def update_avatar(body: AvatarBody, user: Optional[User] = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    if user is None:
        raise HTTPException(401, "Autenticación requerida")
    db_user = db.get(User, user.id)
    if not db_user:
        raise HTTPException(404, "Usuario no encontrado")

    raw = (body.data_url or "").strip()
    if not raw:
        _delete_user_avatar_files(db_user.id)
        db_user.avatar_url = ""
        db.commit()
        return {"ok": True, "avatar_url": ""}

    if len(raw) > _MAX_AVATAR_DATAURL:
        raise HTTPException(400, "La imagen supera el límite de 512 KB")
    m = _AVATAR_RE.fullmatch(raw)
    if not m:
        raise HTTPException(400, "Formato de imagen inválido (usa PNG, JPG o WebP)")
    mime_sub, b64 = m.group(1), m.group(2)
    try:
        img = base64.b64decode(b64, validate=True)
    except Exception:
        raise HTTPException(400, "Imagen codificada inválida")
    if not img or len(img) > _MAX_AVATAR_BYTES:
        raise HTTPException(400, "La imagen supera el límite de 512 KB")

    if mime_sub == "png" and img.startswith(b"\x89PNG\r\n\x1a\n"):
        ext = "png"
    elif mime_sub == "jpeg" and img.startswith(b"\xff\xd8\xff"):
        ext = "jpg"
    elif mime_sub == "webp" and len(img) >= 12 and img[:4] == b"RIFF" and img[8:12] == b"WEBP":
        ext = "webp"
    else:
        raise HTTPException(400, "El archivo no coincide con una imagen válida")

    d = _avatar_dir()
    d.mkdir(parents=True, exist_ok=True)
    final = f"{db_user.id}.{ext}"
    tmp = d / f"{final}.{secrets.token_hex(4)}.tmp"
    tmp.write_bytes(img)
    _delete_user_avatar_files(db_user.id, keep=tmp.name)
    tmp.replace(d / final)

    url = f"/api/auth/avatars/{final}?v={int(time.time())}"
    db_user.avatar_url = url
    db.commit()
    return {"ok": True, "avatar_url": url}


@router.get("/avatars/{filename}")
def get_avatar_file(filename: str, _u: Optional[User] = Depends(require_auth)):
    if not _AVATAR_FILE_RE.fullmatch(filename or ""):
        raise HTTPException(404, "Avatar no encontrado")
    target = _avatar_dir() / filename
    if not target.is_file():
        raise HTTPException(404, "Avatar no encontrado")
    return FileResponse(
        target, media_type=_AVATAR_MEDIA[target.suffix.lstrip(".")],
        headers={"Cache-Control": "private, max-age=31536000, immutable",
                 "X-Content-Type-Options": "nosniff"})


# --- Buzón de mejoras y reporte de problemas ---
_ALLOWED_FEEDBACK_TYPES = {
    "feature": "Nueva funcionalidad",
    "bug": "Reporte de problema / Error",
    "ui": "Diseño e interfaz",
    "nodes": "Nodos / Plantillas / Importadores",
    "perf": "Rendimiento",
    "other": "Otro",
}


class FeedbackBody(BaseModel):
    categories: list[str]
    message: str


@router.post("/feedback")
def send_feedback(body: FeedbackBody, request: Request,
                  user: Optional[User] = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    if user is None:
        raise HTTPException(401, "Autenticación requerida")

    ip = request.client.host if request.client else "?"
    tkey = f"fb|{user.id}|{ip}"
    _throttle(tkey)

    cats = []
    for raw_c in (body.categories or []):
        key = str(raw_c or "").strip().lower()
        if key in _ALLOWED_FEEDBACK_TYPES and _ALLOWED_FEEDBACK_TYPES[key] not in cats:
            cats.append(_ALLOWED_FEEDBACK_TYPES[key])
    if not cats:
        raise HTTPException(400, "Selecciona al menos un tipo de mejora o problema")

    msg_text = (body.message or "").strip()
    if len(msg_text) < 10:
        raise HTTPException(400, "Describe tu mejora o problema con al menos 10 caracteres")
    if len(msg_text) > 4000:
        raise HTTPException(400, "El mensaje no puede superar los 4000 caracteres")

    recipients: list[str] = []
    for raw_r in FEEDBACK_TO_EMAIL.split(","):
        em = raw_r.strip()
        if em and "@" in em and em not in recipients:
            recipients.append(em)
    if not recipients and SMTP_USER and "@" in SMTP_USER:
        recipients.append(SMTP_USER)
    if not recipients:
        for adm in db.scalars(select(User).where(User.is_active.is_(True))).all():
            if _is_admin(adm) and adm.email and "@" in adm.email and adm.email not in recipients:
                recipients.append(adm.email)
    if not recipients:
        if not SMTP_HOST:
            recipients.append("dev-feedback@stratagrid.local")
        else:
            raise HTTPException(503, "No hay un correo destinatario configurado en el servidor")

    _throttle(tkey, add=True)

    user_email = (getattr(user, "email", "") or "").strip()
    user_label = f"{user.display_name} (@{user.username})" if user.display_name and user.display_name != user.username else f"@{user.username}"
    cats_joined = ", ".join(cats)
    is_bug = "Reporte de problema / Error" in cats
    tag = "SOPORTE / ERROR" if is_bug else "MEJORA"
    subject = f"[StrataGrid · {tag}] {cats_joined} — {user.username}"

    text_body = (
        f"Nuevo mensaje enviado desde StrataGrid\n\n"
        f"Usuario: {user_label} (rol: {user.role.name})\n"
        f"Correo del usuario: {user_email or 'No registrado'}\n"
        f"Categorías: {cats_joined}\n\n"
        f"Detalle:\n{msg_text}\n"
    )

    badges_html = " ".join(
        f"<span style='display:inline-block;margin:2px 4px 2px 0;padding:3px 10px;border-radius:999px;"
        f"background:#172554;border:1px solid #38bdf8;color:#7dd3fc;font-size:12px;font-weight:600;'>{_h(c)}</span>"
        for c in cats
    )
    escaped_detail = _h(msg_text).replace("\n", "<br>")
    html_body = _build_email_html(
        title="Nueva solicitud de mejora / soporte",
        greeting=f"Remitente: <strong style='color:#f8fafc;'>{_h(user_label)}</strong> · Rol: <strong style='color:#38bdf8;'>{_h(user.role.name)}</strong>",
        intro=(
            f"<div style='margin-bottom:10px;'>Correo de contacto: <strong style='color:#e2e8f0;'>{_h(user_email or 'No registrado')}</strong></div>"
            f"<div style='margin-bottom:14px;'>{badges_html}</div>"
            f"<div style='padding:14px 16px;background:#0b0f19;border:1px solid #2a344d;border-radius:12px;"
            f"color:#f1f5f9;font-size:14px;line-height:1.6;'>{escaped_detail}</div>"
        ),
        cta_text="",
        cta_url="",
        footer_note="Enviado desde el buzón de mejoras y soporte de StrataGrid.",
    )

    if not SMTP_HOST:
        _mail_log.warning("[DEV FEEDBACK EMAIL] to=%s from=%s cats=%s msg=%s", recipients, user.username, cats_joined, msg_text)
        return {"ok": True, "message": "✓ Mensaje registrado (modo desarrollo sin SMTP)."}

    try:
        for dest in recipients:
            _deliver_email(dest, subject, text_body, html_body, reply_to=user_email)
    except Exception:
        _mail_log.exception("Error enviando correo de feedback de %s", user.username)
        raise HTTPException(502, "No se pudo enviar el correo en este momento. Intenta más tarde.")

    return {"ok": True, "message": "✓ ¡Gracias! Tu mensaje fue enviado correctamente."}
