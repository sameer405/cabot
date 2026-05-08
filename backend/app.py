import traceback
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

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from db_setup import init_db, test_connection
from routers import abandoned_mo, nfld_schedule, wtby_schedule


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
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
app.include_router(abandoned_mo.router)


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
    result = test_connection()
    if result.get("status") == "connected":
        return {"status": "connected"}
    return result
