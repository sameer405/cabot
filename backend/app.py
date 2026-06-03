import os
import sys
import traceback
import types
from contextlib import asynccontextmanager

# CRITICAL: load_dotenv() must run BEFORE importing db_setup so that the engine
# is built against the right env vars. On RC the platform injects secrets, so
# load_dotenv() is a no-op there — it still matters for local dev.
try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    # python-dotenv is an optional convenience for local dev; not required on RC
    pass

# Local-mode shim for the platform-only `utils.notebookhelpers.helpers` module.
# On RC, the platform injects this; locally it doesn't exist, so we register a
# minimal stub in sys.modules BEFORE any router/db_setup import tries to use it.
if os.environ.get("LOCAL_MODE") == "1":
    _utils_pkg = types.ModuleType("utils")
    _nb_pkg = types.ModuleType("utils.notebookhelpers")
    _helpers_mod = types.ModuleType("utils.notebookhelpers.helpers")

    class _LocalHelpers:
        @staticmethod
        def getOrCreateContext(**_kwargs):
            return {}

        @staticmethod
        def get_user_token(_ctx):
            return "local-token"

        @staticmethod
        def get_secret(_ctx, key):
            return os.environ.get(key)

    _helpers_mod.Helpers = _LocalHelpers
    sys.modules["utils"] = _utils_pkg
    sys.modules["utils.notebookhelpers"] = _nb_pkg
    sys.modules["utils.notebookhelpers.helpers"] = _helpers_mod
    print("[LOCAL_MODE=1] injected stub for utils.notebookhelpers.helpers")

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

# The abandoned-MO feature and db_setup pull in the platform SQL Server stack
# (SQLAlchemy 2.0+, pymssql). LOCAL_MODE never touches the DB, so skip the
# entire DB import chain to keep the local stack runnable without those deps.
_LOCAL_MODE = os.environ.get("LOCAL_MODE") == "1"
if not _LOCAL_MODE:
    from db_setup import init_db, test_connection
    from routers import abandoned_mo
from routers import nfld_schedule, wtby_schedule, local_fs
from routers import nfld_autoschedule, wtby_autoschedule
from routers import vacation
# Layer 3 — multi-user MO claims (in-memory in Phase A; SQL Server in Phase B).
from routers import claims


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Skip platform-bound DB init when running purely locally so the app boots
    # without a database in front of it.
    import os as _os
    if _os.environ.get("LOCAL_MODE") != "1":
        init_db()
    else:
        print("[LOCAL_MODE=1] skipping init_db (no DB required)")
    yield


app = FastAPI(
    title="Cabot DataApp FastAPI (merged)",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    traceback.print_exc()
    return JSONResponse(
        status_code=500,
        content={"error": str(exc)},
    )


app.include_router(nfld_schedule.router)
app.include_router(wtby_schedule.router)
app.include_router(nfld_autoschedule.router)
app.include_router(wtby_autoschedule.router)
if not _LOCAL_MODE:
    app.include_router(abandoned_mo.router)
app.include_router(vacation.router)
# Layer 3 — multi-user MO claims (in-memory store in Phase A; SQL Server in Phase B).
app.include_router(claims.router)
# Local-mode routes: /local/download|upload + signed-URL shims. Harmless to
# mount unconditionally — only operates on the data/ folder.
app.include_router(local_fs.router)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "cabot-dataapp-fastapi"}


@app.get("/db-health")
async def db_health():
    """Live DB connectivity check.

    On success: returns `{"status": "connected"}` (no internals leaked).
    On failure: returns `{"status": "error", "message": ..., "diagnostics": {...}}`
    so operators can see what's misconfigured.
    """
    if os.environ.get("LOCAL_MODE") == "1":
        return {"status": "skipped", "message": "LOCAL_MODE: no DB configured"}
    result = test_connection()
    if result.get("status") == "connected":
        return {"status": "connected"}
    return result
