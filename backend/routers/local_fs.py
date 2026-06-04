"""Local-mode file router: read/write data/ instead of platform artifacts.

Activated when `LOCAL_MODE=1` env var is set. The endpoints accept the same
relative path the frontend would have sent to platform artifacts and resolve
them under `<repo>/data/<path>`.
"""

import os
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse

router = APIRouter(tags=["local-fs"])

# data/ directory at the repo root
_DATA_ROOT = Path(__file__).resolve().parent.parent.parent / "data"


def _safe_local_path(rel_path: str) -> Path:
    """Resolve rel_path under data/ and reject any path escape attempt."""
    full = (_DATA_ROOT / rel_path).resolve()
    try:
        full.relative_to(_DATA_ROOT.resolve())
    except ValueError:
        raise HTTPException(status_code=400, detail="Path outside data/ is not allowed")
    return full


@router.get("/local/download/{path:path}")
async def local_download(path: str):
    """Serve a CSV from data/<path>. Returns 404 if not found.

    Browsers request these via signed-URL shims in dev mode.

    No-store headers: the data/ CSVs change on disk whenever the user re-syncs
    or the engine writes. The signed-URL shim returns the same URL every time, so
    without this the browser keeps serving a stale cached copy and a re-sync
    wouldn't show up until a hard refresh.
    """
    full = _safe_local_path(path)
    if not full.is_file():
        raise HTTPException(status_code=404, detail=f"File not found: {path}")
    return FileResponse(
        full,
        media_type="text/csv",
        headers={"Cache-Control": "no-store, no-cache, must-revalidate", "Pragma": "no-cache"},
    )


@router.put("/local/upload/{path:path}")
async def local_upload(path: str, request: Request):
    """Write a CSV to data/<path>. Body is the raw CSV content."""
    full = _safe_local_path(path)
    full.parent.mkdir(parents=True, exist_ok=True)
    body = await request.body()
    full.write_bytes(body)
    return JSONResponse({"status": "ok", "path": str(full.relative_to(_DATA_ROOT))})


# ─── Signed-URL shims ──────────────────────────────────────────────────────
#
# The frontend (`@rapidcanvas/rc-api-core`) does this dance:
#   1. POST /api/v2/artifacts/signed-url?path=X       → returns {signedUrl, headers}
#   2. PUT/GET against signedUrl
#
# In local mode we synthesize signedUrl values pointing at our own local
# endpoints above, so the existing frontend hooks work unchanged.


@router.get("/api/v2/artifacts/download-signed-url")
@router.post("/api/v2/artifacts/download-signed-url")
async def fake_download_signed_url(path: str, request: Request):
    # Return a RELATIVE URL so axios resolves it against the current origin.
    # Vite dev proxies /local/* to this backend, so the browser path works.
    return {"signedUrl": f"/local/download/{path}", "headers": {}}


@router.get("/api/v2/artifacts/signed-url")
@router.post("/api/v2/artifacts/signed-url")
async def fake_upload_signed_url(path: str, request: Request):
    return {"signedUrl": f"/local/upload/{path}", "headers": {}}


def is_local_mode() -> bool:
    return os.environ.get("LOCAL_MODE") == "1"


def data_root() -> Path:
    return _DATA_ROOT
