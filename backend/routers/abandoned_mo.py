"""Router for the Abandon MO(s) action.

Frontend flow:
  1. User selects one or more MOs in the unscheduled panel.
  2. A small dropdown next to "Add to Machine" offers "Abandon MO(s)".
  3. Choosing it opens a confirm dialog with a reason input.
  4. On confirm, the FE POSTs here. We insert one row per MO into
     rapid_canvas.inbound.abandoned_mo with the current UTC time.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException, Request

from models.requests import AbandonMOsRequest
from services.abandon_mo_service import abandon_mos

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/mo", tags=["abandoned-mo"])


def _resolve_user(request: Request, body_user: str | None) -> str:
    if body_user:
        return body_user.strip()
    header_user = request.headers.get("X-RC-User") or request.headers.get("x-rc-user")
    if header_user:
        return header_user.strip()
    return "unknown"


@router.post("/abandon")
async def abandon(request: Request, payload: AbandonMOsRequest):
    abandoned_by = _resolve_user(request, payload.abandoned_by)
    try:
        result = abandon_mos(
            mo_numbers=payload.mo_numbers,
            reason=payload.reason,
            abandoned_by=abandoned_by,
            mo_metadata=payload.mo_metadata,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        log.exception("Abandon MO insert failed")
        raise HTTPException(status_code=500, detail=f"Insert failed: {exc}")
    return {
        "status": "ok",
        "site": payload.site,
        "abandoned_by": abandoned_by,
        **result,
    }
