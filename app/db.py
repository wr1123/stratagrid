from typing import Optional
import os
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import (
    Boolean, DateTime, ForeignKey, Integer, String, Text, create_engine, event,
)
from sqlalchemy.engine import URL, make_url
from sqlalchemy.orm import (
    DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker,
)

DATA_DIR = Path(os.getenv("DATA_DIR", "/app/data" if Path("/app/data").exists() else "./data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)

# Alias sin driver -> driver instalado por defecto en requirements.txt
_DRIVER_ALIASES = {
    "postgres": "postgresql+psycopg2",
    "postgresql": "postgresql+psycopg2",
    "mysql": "mysql+pymysql",
    "mariadb": "mysql+pymysql",
}


def _normalize_db_url(raw_url: str) -> URL:
    url = make_url(raw_url.strip())
    if url.drivername in _DRIVER_ALIASES:
        url = url.set(drivername=_DRIVER_ALIASES[url.drivername])
    return url


DEFAULT_SQLITE = f"sqlite:///{(DATA_DIR / 'stratagrid.db').resolve()}"
DATABASE_URL: URL = _normalize_db_url(os.getenv("DATABASE_URL") or DEFAULT_SQLITE)
DB_BACKEND: str = DATABASE_URL.get_backend_name()
SAFE_DATABASE_URL: str = DATABASE_URL.render_as_string(hide_password=True)


def get_db_backend() -> str:
    return DB_BACKEND


engine_kwargs: dict = {"pool_pre_ping": True}
if DB_BACKEND == "sqlite":
    engine_kwargs["connect_args"] = {"check_same_thread": False}
elif DB_BACKEND == "mysql":
    engine_kwargs["pool_recycle"] = 3600  # evita "server has gone away"

engine = create_engine(DATABASE_URL, **engine_kwargs)

if DB_BACKEND == "sqlite":
    @event.listens_for(engine, "connect")
    def _sqlite_pragmas(dbapi_conn, _record):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")  # sin esto ondelete=CASCADE no funciona
        cur.execute("PRAGMA journal_mode=WAL")
        cur.close()

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    description: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    permissions: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    is_system: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)

    users: Mapped[list["User"]] = relationship(back_populates="role")


from sqlalchemy import Integer

class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)

    email: Mapped[str] = mapped_column(String(160), default="", nullable=False, index=True)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    verify_token_hash: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    verify_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    avatar_url: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    verify_code_hash: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    verify_code_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    verify_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    verify_activates: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    role: Mapped["Role"] = relationship(back_populates="users")
    sessions: Mapped[list["UserSession"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class UserSession(Base):
    __tablename__ = "user_sessions"

    token: Mapped[str] = mapped_column(String(128), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="sessions")


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_user_email_columns() -> None:
    from sqlalchemy import inspect, text

    try:
        insp = inspect(engine)
        if not insp.has_table("users"):
            return
        cols = {c["name"] for c in insp.get_columns("users")}
        with engine.begin() as conn:
            if "email" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN email VARCHAR(160) NOT NULL DEFAULT ''"))
            if "email_verified" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT 1"))
            if "verify_token_hash" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN verify_token_hash VARCHAR(128) NOT NULL DEFAULT ''"))
            if "verify_expires_at" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN verify_expires_at DATETIME NULL"))
            if "avatar_url" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN avatar_url VARCHAR(255) NOT NULL DEFAULT ''"))
            if "verify_code_hash" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN verify_code_hash VARCHAR(128) NOT NULL DEFAULT ''"))
            if "verify_code_expires_at" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN verify_code_expires_at DATETIME NULL"))
            if "verify_attempts" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN verify_attempts INTEGER NOT NULL DEFAULT 0"))
            if "verify_activates" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN verify_activates BOOLEAN NOT NULL DEFAULT 0"))
                conn.execute(text("UPDATE users SET verify_activates = 1 WHERE email_verified = 0 AND is_active = 0"))
    except Exception:
        pass


ensure_user_email_columns()
