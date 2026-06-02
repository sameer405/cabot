"""Vacation-mode endpoints — shared, cross-factory planner coverage.

GET    /api/v1/vacation  → list current vacation records
POST   /api/v1/vacation  → set/replace a planner's vacation
DELETE /api/v1/vacation  → cancel a planner's vacation

Either planner may set or clear either person's vacation (the front-end only
exposes the entry to Kari/Mark). See services.vacation_store for storage.
"""

import typing

from fastapi import APIRouter, HTTPException, Request
from utils.notebookhelpers.helpers import Helpers

from models.requests import VacationRequest, VacationClearRequest
from services.vacation_store import list_vacations, set_vacation, clear_vacation

router = APIRouter(tags=["vacation"])


def _token(request: Request):
    return request.headers.get("Authorization", "").removeprefix("Bearer ").strip() or None


@router.get("/api/v1/vacation", response_model=typing.Any)
async def get_vacation(request: Request):
    context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())
    return list_vacations(token=_token(request), context=context)


@router.post("/api/v1/vacation", response_model=typing.Any)
async def post_vacation(request: Request, payload: VacationRequest):
    context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())
    try:
        return set_vacation(
            payload.person,
            payload.start_date,
            payload.end_date,
            token=_token(request),
            context=context,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/api/v1/vacation", response_model=typing.Any)
async def delete_vacation(request: Request, payload: VacationClearRequest):
    context = Helpers.getOrCreateContext(contextId="contextId", localVars=locals())
    return clear_vacation(payload.person, token=_token(request), context=context)
