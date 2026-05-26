import json
import typing

from fastapi import APIRouter, HTTPException, Request
from utils.notebookhelpers.helpers import Helpers

from models.requests import FinalizeScheduleRequest
from services.schedule_service import finalize_schedule_nfld

router = APIRouter(tags=["nfld-schedule"])


def _raise_on_conflict(result: dict) -> dict:
    """Translate a recipe-level conflict response into HTTP 409.

    The recipe returns {"status": "conflict", "duplicates": [...], ...} when a MO
    the caller wants to schedule is already on another planner's machine. We
    surface that as a 409 so the frontend can render a clean error modal without
    inspecting status fields.
    """
    if isinstance(result, dict) and result.get("status") == "conflict":
        raise HTTPException(status_code=409, detail=result)
    return result


@router.post("/api/v1/schedule/nfld/finalize", response_model=typing.Any)
async def finalize(request: Request, payload: FinalizeScheduleRequest):
    context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())
    rc_token = request.headers.get("Authorization", "").removeprefix("Bearer ").strip() or None
    model_input = payload.model_dump()
    if rc_token:
        model_input["_rc_token"] = rc_token
    return _raise_on_conflict(finalize_schedule_nfld(model_input, context))


@router.post("/api/v2/predict/nfld/{slug}", response_model=typing.Any, include_in_schema=False)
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
    return _raise_on_conflict(finalize_schedule_nfld(body, context))
