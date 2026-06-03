from typing import Any, List, Optional, Union

from pydantic import BaseModel, Field


class FinalizeScheduleRequest(BaseModel):
    edited_schedule_path: str
    downtime_path: str
    intermediate_path: str
    final_path: str
    # Multi-user fields. machine_id_list scopes the caller's writes to their owned
    # machines; unscheduled_mos_path lets the recipe re-derive the shared queue.
    machine_id_list: List[str] = Field(
        default_factory=list,
        description=(
            "Machine IDs the caller is finalizing. Empty list = legacy single-user "
            "behaviour (overwrites the whole site)."
        ),
    )
    unscheduled_mos_path: Optional[str] = Field(
        default=None,
        description="Shared unscheduled MOs CSV path. Required when machine_id_list is non-empty.",
    )
    planner_id: Optional[str] = Field(
        default=None,
        description=(
            "Planner identity ('kari' | 'mark'). When provided, the route releases "
            "all of this planner's Layer 3 claims in the facility after a successful "
            "finalize. Optional for backward compatibility."
        ),
    )


class AbandonMOsRequest(BaseModel):
    """Payload for POST /api/v1/mo/abandon.

    mo_numbers may be ints or strings like 'MO3441162' — they're normalized
    to bigint on the backend.
    """

    mo_numbers: List[Union[int, str]] = Field(..., min_length=1)
    reason: str = Field(..., min_length=1, description="Reason the user entered")
    abandoned_by: Optional[str] = Field(
        None,
        description=(
            "User who triggered the action. Falls back to the X-RC-User header "
            "or 'unknown' when not supplied."
        ),
    )
    mo_metadata: Optional[List[dict[str, Any]]] = Field(
        None,
        description=(
            "Optional per-MO extra columns, index-aligned with mo_numbers. "
            "Keys outside the abandoned_mo schema are ignored."
        ),
    )
    site: Optional[str] = Field(
        None,
        description="Optional 'nfld' or 'wtby' — informational only for now.",
    )
