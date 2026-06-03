"""Router for the Layer 3 MO claim API.

See 2026-05-28-cabot-atomic-claims-layer3-design.md for design rationale.

Endpoints (all under /api/v1/claims):
  POST   /acquire          - acquire a claim on a single MO
  DELETE /{mo_id}          - release a claim (must be owner)
  PUT    /{mo_id}/heartbeat - extend TTL on caller's claim
  GET    /active           - list all live claims (optionally filtered by facility)
  POST   /batch-acquire    - bulk acquire (auto-schedule / bulk move)
  POST   /batch-release    - bulk release
  POST   /release-all      - release every claim owned by the caller in a facility

Identity model (Phase A — MVP): trust the `planner_id` in the request body.
The RC platform Auth header is still required but its identity claim is not
cross-checked against `planner_id`. Documented as a trust boundary in §13 of
the design doc. Phase B can layer real verification on top.
"""

from __future__ import annotations

import logging
from typing import List, Literal, Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from services.claim_service import (
    AcquireConflict,
    AcquireOk,
    ClaimRecord,
    IdentityError,
    get_claim_service,
)

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/claims", tags=["claims"])


# ───── Pydantic request/response models ─────


class AcquireRequest(BaseModel):
    mo_id: str = Field(..., min_length=1)
    machine_id: str = Field(..., min_length=1)
    facility: Literal["NFLD", "WTBY"]
    planner_id: str = Field(..., min_length=1)


class BatchAcquireItem(BaseModel):
    mo_id: str = Field(..., min_length=1)
    machine_id: str = Field(..., min_length=1)


class BatchAcquireRequest(BaseModel):
    planner_id: str = Field(..., min_length=1)
    facility: Literal["NFLD", "WTBY"]
    items: List[BatchAcquireItem]


class BatchReleaseRequest(BaseModel):
    planner_id: str = Field(..., min_length=1)
    mo_ids: List[str]


class ReleaseAllRequest(BaseModel):
    planner_id: str = Field(..., min_length=1)
    facility: Optional[Literal["NFLD", "WTBY"]] = None


# ───── helpers ─────


def _record_dict(record: ClaimRecord) -> dict:
    return record.to_dict()


# ───── endpoints ─────


@router.post("/acquire")
async def acquire(payload: AcquireRequest):
    service = get_claim_service()
    try:
        result = await service.acquire(
            mo_id=payload.mo_id,
            planner_id=payload.planner_id,
            machine_id=payload.machine_id,
            facility=payload.facility,
        )
    except IdentityError as exc:
        raise HTTPException(status_code=403, detail=str(exc))

    if isinstance(result, AcquireOk):
        return {
            "status": result.status,
            "machine_id": result.record.machine_id,
            "expires_at": result.record.expires_at.isoformat().replace("+00:00", "Z"),
        }
    # AcquireConflict
    raise HTTPException(
        status_code=409,
        detail={
            "status": "conflict",
            "claimed_by": result.existing.claimed_by,
            "machine_id": result.existing.machine_id,
            "claimed_at": result.existing.claimed_at.isoformat().replace("+00:00", "Z"),
            "expires_at": result.existing.expires_at.isoformat().replace("+00:00", "Z"),
            "message": (
                f"MO {payload.mo_id} is currently held by {result.existing.claimed_by} "
                f"on {result.existing.machine_id}."
            ),
        },
    )


@router.delete("/{mo_id}")
async def release(mo_id: str, planner_id: str = Query(..., min_length=1)):
    service = get_claim_service()
    status, existing = await service.release(mo_id, planner_id)
    if status == "released":
        return {"status": "released"}
    if status == "not_found":
        raise HTTPException(status_code=404, detail="No active claim for this MO.")
    # forbidden
    raise HTTPException(
        status_code=403,
        detail={
            "message": "This claim is owned by another planner.",
            "claimed_by": existing.claimed_by if existing else None,
        },
    )


@router.put("/{mo_id}/heartbeat")
async def heartbeat(mo_id: str, planner_id: str = Query(..., min_length=1)):
    service = get_claim_service()
    status, existing = await service.heartbeat(mo_id, planner_id)
    if status == "refreshed":
        assert existing is not None
        return {
            "status": "refreshed",
            "expires_at": existing.expires_at.isoformat().replace("+00:00", "Z"),
        }
    if status == "not_found":
        raise HTTPException(status_code=404, detail="No active claim for this MO.")
    raise HTTPException(
        status_code=403,
        detail={
            "message": "This claim is owned by another planner.",
            "claimed_by": existing.claimed_by if existing else None,
        },
    )


@router.get("/active")
async def list_active(facility: Optional[Literal["NFLD", "WTBY"]] = None):
    service = get_claim_service()
    records = await service.list_active(facility)
    return {"claims": [_record_dict(r) for r in records]}


@router.post("/batch-acquire")
async def batch_acquire(payload: BatchAcquireRequest):
    service = get_claim_service()
    try:
        acquired, conflicts = await service.batch_acquire(
            items=[(item.mo_id, item.machine_id) for item in payload.items],
            planner_id=payload.planner_id,
            facility=payload.facility,
        )
    except IdentityError as exc:
        raise HTTPException(status_code=403, detail=str(exc))

    return {
        "acquired": [
            {
                "mo_id": r.mo_id,
                "machine_id": r.machine_id,
                "expires_at": r.expires_at.isoformat().replace("+00:00", "Z"),
            }
            for r in acquired
        ],
        "conflicts": [
            {
                "mo_id": r.mo_id,
                "claimed_by": r.claimed_by,
                "machine_id": r.machine_id,
                "claimed_at": r.claimed_at.isoformat().replace("+00:00", "Z"),
                "expires_at": r.expires_at.isoformat().replace("+00:00", "Z"),
            }
            for r in conflicts
        ],
    }


@router.post("/batch-release")
async def batch_release(payload: BatchReleaseRequest):
    service = get_claim_service()
    released, skipped = await service.batch_release(payload.mo_ids, payload.planner_id)
    return {
        "released": released,
        "skipped": [{"mo_id": m, "reason": r} for m, r in skipped],
    }


@router.post("/release-all")
async def release_all(payload: ReleaseAllRequest):
    service = get_claim_service()
    count = await service.release_all(payload.planner_id, payload.facility)
    return {"released_count": count}
