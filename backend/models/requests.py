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
    schedule_person: Optional[str] = Field(
        default=None,
        description="Planner finalizing (Kari/Mark). Stamped on MOs newly placed/moved this finalize.",
    )
    planner_id: Optional[str] = Field(
        default=None,
        description=(
            "Planner identity ('kari' | 'mark'). When provided, the route releases "
            "all of this planner's Layer 3 claims in the facility after a successful "
            "finalize. Optional for backward compatibility."
        ),
    )
    mo_status_path: Optional[str] = Field(
        default=None,
        description="mo_status_1.csv path. Required when reprint_mos is non-empty (BUG-009).",
    )
    reprint_mos: List[Union[int, str]] = Field(
        default_factory=list,
        description=(
            "MO numbers moved across machines this finalize. The recipe flips is_printed=0 "
            "for these in mo_status_1.csv so the invalidated ticket stays unprinted."
        ),
    )


class AutoScheduleRequest(BaseModel):
    """Payload for POST /api/v1/autoschedule/{site}.

    Runs ONE matching step for the site. When `set_id` is given, the run is
    scoped to that machine set AND `schedule_person`'s machines within it
    (df_machine.primary_user) — so a set shared by both planners only reschedules
    the caller's machines.
    """

    step: int = Field(..., ge=1, le=4, description="Matching step to run: 1=SKU, 2=style-color, 3=style-size, 4=product-family")
    set_id: Optional[str] = Field(
        None,
        description="Machine set to scope the run to. Combined with schedule_person to scope to the caller's machines in that set.",
    )
    schedule_person: Optional[str] = Field(
        None,
        description="Planner who ran it (Kari/Mark). Scopes a set run to their machines and is stamped on the rows this run schedules.",
    )


class VacationRequest(BaseModel):
    """Payload for POST /api/v1/vacation.

    Declares that a planner is on vacation for a date range. While today falls
    in [start_date, end_date], the OTHER planner gains edit rights over ALL
    machines (both factories) and the vacationing planner becomes read-only.
    """

    person: str = Field(..., description="Planner on vacation: 'kari' or 'mark'.")
    start_date: str = Field(..., description="Vacation start, inclusive (YYYY-MM-DD).")
    end_date: str = Field(..., description="Vacation end, inclusive (YYYY-MM-DD).")


class VacationClearRequest(BaseModel):
    """Payload for DELETE /api/v1/vacation — cancel a planner's vacation."""

    person: str = Field(..., description="Planner whose vacation to clear: 'kari' or 'mark'.")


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
