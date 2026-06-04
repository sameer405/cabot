"""Waterbury auto-schedule endpoints.

Mirror of the Northfield router — kept as a separate file so the two factories
stay isolated. The shared engine handles the (minor) WTBY-specific tweaks via
its site config.
"""

import typing

from fastapi import APIRouter, Request
from utils.notebookhelpers.helpers import Helpers

from models.requests import AutoScheduleRequest
from services.autoschedule.engine import run_autoschedule, rollback, get_machine_sets

router = APIRouter(tags=["wtby-autoschedule"])

_SITE = "wtby"


def _token(request: Request):
    return request.headers.get("Authorization", "").removeprefix("Bearer ").strip() or None


@router.get("/api/v1/autoschedule/wtby/sets", response_model=typing.Any)
async def autoschedule_sets(request: Request, person: str = None):
    context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())
    return get_machine_sets(site=_SITE, person=person, token=_token(request), context=context)


@router.post("/api/v1/autoschedule/wtby", response_model=typing.Any)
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


@router.post("/api/v1/autoschedule/wtby/rollback", response_model=typing.Any)
async def autoschedule_rollback(request: Request):
    context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())
    return rollback(site=_SITE, token=_token(request), context=context)
