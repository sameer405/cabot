"""
SQL Database setup for the cabot-dataapp-fastapi service.

Generated from the rc-fastapi-sqldb skill, extended with an MSSQL branch for
the existing rapid_canvas SQL Server integration.

Supported DB_TYPE values: mssql | mysql | postgresql | sqlite

IMPORTANT: Ensure load_dotenv() has been called BEFORE importing this module,
otherwise env vars will be empty and the engine will be None.
"""

from __future__ import annotations

import logging
import os
from contextlib import contextmanager
from urllib.parse import quote_plus

import sqlalchemy

_sa_major = int(sqlalchemy.__version__.split(".")[0])
if _sa_major < 2:
    raise ImportError(
        f"SQLAlchemy 2.0+ is required (found {sqlalchemy.__version__}). "
        "Run: pip install 'sqlalchemy>=2.0.36'"
    )
del _sa_major

from sqlalchemy import BigInteger, Column, DateTime, Float, Integer, String, create_engine
from sqlalchemy.orm import DeclarativeBase, Session

log = logging.getLogger(__name__)


def _is_rc_environment() -> bool:
    """Detect if running on RapidCanvas platform."""
    try:
        from utils.notebookhelpers.helpers import Helpers  # noqa: F401
        return True
    except ImportError:
        return False


# ============================================================================
# RC Secrets → env var mapping.
# Keys  = env var names used by _build_database_url()
# Values = RC Secret key names configured in the workspace (Settings → Secrets)
#
# Edit a line to map to a different secret name, or set to None to skip that
# variable (falls back to env var only).
# ============================================================================
RC_SECRET_MAP: dict[str, str | None] = {
    "DB_TYPE": "DB_TYPE",

    # MSSQL (rapid_canvas). Only MSSQL_PASSWORD is required — the rest
    # have code-side defaults and only need a Secret when overriding.
    "MSSQL_HOST": "MSSQL_HOST",
    "MSSQL_PORT": "MSSQL_PORT",
    "MSSQL_USER": "MSSQL_USER",
    "MSSQL_PASSWORD": "MSSQL_PASSWORD",
    "MSSQL_DATABASE": "MSSQL_DATABASE",

    # MySQL (kept in case a future use case needs it; safe to leave as-is)
    "MYSQL_HOST": "MYSQL_HOST",
    "MYSQL_PORT": "MYSQL_PORT",
    "MYSQL_USER": "MYSQL_USER",
    "MYSQL_PASSWORD": "MYSQL_PASSWORD",
    "MYSQL_DATABASE": "MYSQL_DATABASE",

    # PostgreSQL
    "PG_HOST": "PG_HOST",
    "PG_PORT": "PG_PORT",
    "PG_USER": "PG_USER",
    "PG_PASSWORD": "PG_PASSWORD",
    "PG_DATABASE": "PG_DATABASE",

    # SQLite
    "SQLITE_PATH": "SQLITE_PATH",
}


def _load_rc_secrets() -> None:
    """Load DB credentials from RC Secrets into env vars.

    Only runs on RC platform. Uses RC_SECRET_MAP to map env var names to
    RC Secret key names. Skips any entry set to None. Falls back to existing
    env vars for any secret that isn't configured.
    """
    try:
        from utils.notebookhelpers.helpers import Helpers
        context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())

        loaded: list[str] = []
        for env_key, secret_key in RC_SECRET_MAP.items():
            if secret_key is None:
                continue
            if os.getenv(env_key):
                continue  # don't overwrite an explicit env var
            try:
                value = Helpers.get_secret(context, secret_key)
                if value:
                    os.environ[env_key] = value
                    loaded.append(env_key)
            except Exception:
                # secret simply not configured for this key — fine
                pass
        if loaded:
            log.info("RC Secrets loaded: %s", ", ".join(loaded))
        else:
            log.info("No RC Secrets loaded — using env vars only")
    except Exception as exc:
        log.warning("Failed to load RC Secrets: %s — using env vars", exc)


# ============================================================================
# URL builder (supports mssql / mysql / postgresql / sqlite)
# ============================================================================
def _build_database_url() -> str | None:
    if _is_rc_environment():
        _load_rc_secrets()

    db_type = os.getenv("DB_TYPE", "mssql").lower()

    if db_type == "mssql":
        # Sensible defaults for the Cabot rapid_canvas RDS instance — only the
        # password must come from a Secret / env var. Override any of these
        # via env var or RC Secret if the deployment targets a different DB.
        #
        # Uses pymssql (pure-Python, self-contained wheel) so BYOF images do
        # NOT need msodbcsql18 / unixODBC installed at the OS level.
        host = os.getenv(
            "MSSQL_HOST",
            "apps-database-01.cn1bn6utijsz.us-east-2.rds.amazonaws.com",
        )
        port = os.getenv("MSSQL_PORT", "1433")
        user = os.getenv("MSSQL_USER", "rapid_canvas_user")
        password = os.getenv("MSSQL_PASSWORD", "")
        database = os.getenv("MSSQL_DATABASE", "rapid_canvas")
        if not password:
            return None
        return (
            f"mssql+pymssql://{user}:{quote_plus(password)}@{host}:{port}/{database}"
            f"?charset=utf8"
        )

    if db_type == "mysql":
        host = os.getenv("MYSQL_HOST", "")
        port = os.getenv("MYSQL_PORT", "3306")
        user = os.getenv("MYSQL_USER", "")
        password = os.getenv("MYSQL_PASSWORD", "")
        database = os.getenv("MYSQL_DATABASE", "")
        if not all([host, user, password, database]):
            return None
        return f"mysql+pymysql://{user}:{quote_plus(password)}@{host}:{port}/{database}"

    if db_type == "postgresql":
        host = os.getenv("PG_HOST", "")
        port = os.getenv("PG_PORT", "5432")
        user = os.getenv("PG_USER", "")
        password = os.getenv("PG_PASSWORD", "")
        database = os.getenv("PG_DATABASE", "")
        if not all([host, user, password, database]):
            return None
        return f"postgresql+psycopg2://{user}:{quote_plus(password)}@{host}:{port}/{database}"

    if db_type == "sqlite":
        path = os.getenv("SQLITE_PATH", "./app.db")
        return f"sqlite:///{path}"

    return None


# Last driver-check failure message (populated by _check_driver). Exposed
# through test_connection() diagnostics so /db-health can tell the operator
# what driver is missing without taking the whole app down.
_last_driver_error: str | None = None


def _check_driver(db_type: str) -> bool:
    """Return True if the required DB driver is importable; False otherwise.

    Never raises — missing drivers should fail /db-health and DB routes, not
    the entire app. The real ImportError message is stashed in
    _last_driver_error for diagnostics.
    """
    global _last_driver_error
    _last_driver_error = None

    if db_type == "mssql":
        try:
            import pymssql  # noqa: F401
            return True
        except ImportError as exc:
            _last_driver_error = (
                f"pymssql import failed: {exc}. Add `pymssql` to requirements.txt "
                "and trigger a BYOF deps cache rebuild. pymssql is pure-Python "
                "and does NOT need any OS-level ODBC packages."
            )
            return False
    if db_type == "mysql":
        try:
            import pymysql  # noqa: F401
            return True
        except ImportError as exc:
            _last_driver_error = f"pymysql import failed: {exc}"
            return False
    if db_type == "postgresql":
        try:
            import psycopg2  # noqa: F401
            return True
        except ImportError as exc:
            _last_driver_error = f"psycopg2 import failed: {exc}"
            return False
    # sqlite has no extra driver
    return True


def _get_engine():
    url = _build_database_url()
    if url is None:
        return None

    db_type = os.getenv("DB_TYPE", "mssql").lower()
    if not _check_driver(db_type):
        log.warning("DB driver unavailable for db_type=%s — %s", db_type, _last_driver_error)
        return None
    kwargs: dict = {}

    if db_type == "mssql":
        kwargs["pool_pre_ping"] = True
        kwargs["pool_recycle"] = 1800
        kwargs["future"] = True
    elif db_type == "mysql":
        kwargs["pool_pre_ping"] = True
        kwargs["pool_recycle"] = 3600
        if os.getenv("MYSQL_SSL_DISABLED", "").lower() not in ("true", "1"):
            kwargs["connect_args"] = {"ssl": {"ssl_mode": "REQUIRED"}}
    elif db_type == "postgresql":
        kwargs["pool_pre_ping"] = True
        kwargs["pool_recycle"] = 3600
    elif db_type == "sqlite":
        kwargs["connect_args"] = {"check_same_thread": False}

    return create_engine(url, **kwargs)


def _get_engine_with_fallback():
    """Try primary DB; if DB_LOCAL_FALLBACK=true and it's unreachable, use SQLite."""
    primary = _get_engine()
    if primary is None:
        return None

    if os.getenv("DB_LOCAL_FALLBACK", "").lower() not in ("true", "1"):
        return primary

    try:
        with primary.connect() as conn:
            from sqlalchemy import text
            conn.execute(text("SELECT 1"))
        return primary
    except Exception as exc:
        fallback_path = os.getenv("SQLITE_FALLBACK_PATH", "./local_dev.db")
        log.warning(
            "Primary DB unreachable (%s) — falling back to SQLite: %s",
            exc, fallback_path,
        )
        return create_engine(
            f"sqlite:///{fallback_path}",
            connect_args={"check_same_thread": False},
        )


engine = _get_engine_with_fallback()


def _ensure_engine():
    """Rebuild the engine on-demand if it was None at import time.

    Handy when an RC Secret is added AFTER the service booted — next call to
    /db-health or get_session() will retry instead of staying dead.
    """
    global engine
    if engine is not None:
        return engine
    engine = _get_engine_with_fallback()
    return engine


def _diagnose_connection() -> dict:
    """Explain why the engine is still None after a rebuild attempt.

    Returned as part of test_connection() so operators can see at a glance
    whether RC secrets loaded, which env vars are populated, and which are
    missing.
    """
    db_type = os.getenv("DB_TYPE", "mssql").lower()
    diag: dict = {
        "db_type": db_type,
        "rc_environment": _is_rc_environment(),
    }
    if _last_driver_error:
        diag["driver_error"] = _last_driver_error

    if db_type == "mssql":
        # "env_override" = key has an env var / RC Secret set. Missing keys
        # other than MSSQL_PASSWORD just mean "using the code-side default",
        # not "misconfigured". MSSQL_PASSWORD is the only required one.
        diag["env_override"] = {
            "MSSQL_HOST": bool(os.getenv("MSSQL_HOST")),
            "MSSQL_USER": bool(os.getenv("MSSQL_USER")),
            "MSSQL_PASSWORD": bool(os.getenv("MSSQL_PASSWORD")),
            "MSSQL_DATABASE": bool(os.getenv("MSSQL_DATABASE")),
        }
        if not os.getenv("MSSQL_PASSWORD"):
            diag["missing_required"] = ["MSSQL_PASSWORD"]
            diag["hint"] = (
                "MSSQL_PASSWORD is not set. On RC, create a workspace Secret "
                "named 'MSSQL_PASSWORD' (Settings → Secrets). Locally, export "
                "it as an env var or put it in .env."
            )
    return diag


# ============================================================================
# Models
# ============================================================================
class Base(DeclarativeBase):
    pass


class AbandonedMO(Base):
    """Maps to rapid_canvas.inbound.abandoned_mo.

    The table is externally managed (created + altered by the data team); we
    never run create_all() against it. The ORM mapping is here so the service
    layer can use session.add(AbandonedMO(...)) instead of raw SQL.

    The real table has no primary key; we declare `mo` as primary_key=True so
    SQLAlchemy's ORM is happy. Only used for INSERT — duplicate `mo` values in
    the DB won't confuse reads because we never do session.get() here.
    """

    __tablename__ = "abandoned_mo"
    __table_args__ = {"schema": os.getenv("ABANDONED_MO_SCHEMA", "inbound")}

    # `mo` is NOT an identity / auto-increment column in MSSQL — it holds the
    # caller-supplied MO number. autoincrement=False stops the MSSQL dialect
    # from emitting `SET IDENTITY_INSERT … ON` during bulk inserts.
    mo = Column(BigInteger, primary_key=True, autoincrement=False)
    sku = Column(String(256))
    style_color = Column(String(256))
    style_size = Column(String(256))
    style = Column(String(256))
    product_family = Column(String(256))
    run_time = Column(Integer)
    ordered_qty = Column(BigInteger)
    program = Column(Float)
    location = Column(String(256))
    config_id = Column(String(256))
    legacy_id = Column(String(256))
    batch = Column(Float)
    priority = Column(Integer)
    abandoned_time = Column(DateTime)
    abandoned_reason = Column(String(256))
    abandoned_by = Column(String(256))


# ============================================================================
# Lifecycle / helpers
# ============================================================================
def init_db() -> None:
    """Verify connectivity and log known tables. Safe to call on every startup.

    Deliberately does NOT call create_all() for the rapid_canvas schema — that
    table is owned by the data team. We just open a connection to fail loud if
    something's misconfigured at startup time.
    """
    if engine is None:
        log.warning("Database not configured — check DB_TYPE and connection env vars")
        return

    try:
        from sqlalchemy import inspect, text
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))

        inspector = inspect(engine)
        schema = os.getenv("ABANDONED_MO_SCHEMA", "inbound")
        try:
            db_tables = inspector.get_table_names(schema=schema)
            log.info("DB reachable. Tables in '%s': %s", schema, ", ".join(db_tables) or "(none)")
        except Exception:
            log.info("DB reachable (could not list tables in schema %s).", schema)
    except Exception as exc:
        log.exception("init_db connectivity check failed: %s", exc)


@contextmanager
def get_session():
    """Yield a SQLAlchemy session inside a transaction-safe `with` block.

    Auto-rolls back on exception. Caller must commit() explicitly on success.
    """
    eng = _ensure_engine()
    if eng is None:
        raise RuntimeError(
            "Database not configured — check DB_TYPE and connection env vars"
        )
    with Session(eng) as session:
        try:
            yield session
        except Exception:
            session.rollback()
            raise


def is_db_available() -> bool:
    return _ensure_engine() is not None


def test_connection() -> dict:
    """Return live connection status + tables. Suitable for a /db-health route.

    Retries engine construction before giving up, and on failure includes a
    diagnostic block (`diagnostics`) so the caller can see whether we're on
    RC, which env vars are populated, and which are missing.
    """
    from sqlalchemy import inspect, text

    eng = _ensure_engine()
    result: dict = {"status": "error", "engine_configured": eng is not None}
    if eng is None:
        result["message"] = (
            "Database not configured — check DB_TYPE and connection env vars"
        )
        result["diagnostics"] = _diagnose_connection()
        return result

    try:
        with eng.connect() as conn:
            conn.execute(text("SELECT 1"))
        result["status"] = "connected"
    except Exception as exc:
        result["message"] = f"Connection failed: {exc}"
        result["diagnostics"] = _diagnose_connection()
        return result

    try:
        inspector = inspect(eng)
        schema = os.getenv("ABANDONED_MO_SCHEMA", "inbound")
        result["database_url"] = eng.url.render_as_string(hide_password=True)
        result["model_tables"] = [
            f"{t.schema}.{t.name}" if t.schema else t.name
            for t in Base.metadata.tables.values()
        ]
        result["all_database_tables"] = inspector.get_table_names(schema=schema)
        result["schema"] = schema
        result["total_tables"] = len(result["all_database_tables"])
    except Exception as exc:
        result["inspector_error"] = f"Could not list tables: {exc}"
    return result
