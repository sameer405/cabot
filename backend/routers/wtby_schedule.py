import json
import logging
import typing

from fastapi import APIRouter, HTTPException, Request
from utils.notebookhelpers.helpers import Helpers

from models.requests import FinalizeScheduleRequest
from services.claim_service import get_claim_service
from services.schedule_service import finalize_schedule_wtby

log = logging.getLogger(__name__)

router = APIRouter(tags=["wtby-schedule"])


def _raise_on_conflict(result: dict) -> dict:
    """Translate a recipe-level conflict response into HTTP 409."""
    if isinstance(result, dict) and result.get("status") == "conflict":
        raise HTTPException(status_code=409, detail=result)
    return result


async def _release_claims_after_finalize(planner_id: typing.Optional[str], facility: str) -> None:
    """Best-effort claim cleanup after finalize. See nfld_schedule.py for rationale."""
    if not planner_id:
        return
    try:
        count = await get_claim_service().release_all(planner_id, facility)
        if count:
            log.info("claim.release_after_finalize planner=%s facility=%s count=%d", planner_id, facility, count)
    except Exception:  # noqa: BLE001
        log.exception("claim.release_after_finalize failed planner=%s facility=%s", planner_id, facility)


@router.post("/api/v1/schedule/wtby/finalize", response_model=typing.Any)
async def finalize(request: Request, payload: FinalizeScheduleRequest):
    context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())
    rc_token = request.headers.get("Authorization", "").removeprefix("Bearer ").strip() or None
    model_input = payload.model_dump()
    if rc_token:
        model_input["_rc_token"] = rc_token
    result = _raise_on_conflict(finalize_schedule_wtby(model_input, context))
    await _release_claims_after_finalize(payload.planner_id, facility="WTBY")
    return result


@router.post("/api/v2/predict/wtby/{slug}", response_model=typing.Any, include_in_schema=False)
async def compat_predict(slug: str, request: Request):
    """Backward-compat shim: accepts the old PS predict path."""
    context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())
    raw = await request.body()
    body = json.loads(raw) if raw else {}
    if isinstance(body, str):
        body = json.loads(body)
    rc_token = request.headers.get("Authorization", "").removeprefix("Bearer ").strip() or None
    if rc_token:
        body["_rc_token"] = rc_token
    return _raise_on_conflict(finalize_schedule_wtby(body, context))
