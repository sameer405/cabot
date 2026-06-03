"""Northfield auto-schedule endpoints.

One parameterised endpoint replaces the old 4-RC-project-per-step pipeline.
The caller picks the matching step (1-4); the engine runs that single pass,
appends the matches onto the current schedule, and persists the result.
"""

import typing

from fastapi import APIRouter, Request
from utils.notebookhelpers.helpers import Helpers

from models.requests import AutoScheduleRequest
from services.autoschedule.engine import run_autoschedule, rollback, get_machine_sets

router = APIRouter(tags=["nfld-autoschedule"])

_SITE = "nfld"


def _token(request: Request):
    return request.headers.get("Authorization", "").removeprefix("Bearer ").strip() or None


@router.get("/api/v1/autoschedule/nfld/sets", response_model=typing.Any)
async def autoschedule_sets(request: Request, person: str = None):
    context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())
    return get_machine_sets(site=_SITE, person=person, token=_token(request), context=context)


@router.post("/api/v1/autoschedule/nfld", response_model=typing.Any)
async def autoschedule(request: Request, payload: AutoScheduleRequest):
    context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())
    return run_autoschedule(
        site=_SITE,
        step=payload.step,
        set_id=payload.set_id,
        person=payload.schedule_person,
        token=_token(request),
        context=context,
    )


@router.post("/api/v1/autoschedule/nfld/rollback", response_model=typing.Any)
async def autoschedule_rollback(request: Request):
    context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())
    return rollback(site=_SITE, token=_token(request), context=context)
