"""Shared helpers for multi-user Finalize.

Both `update_edit_nfld` and `update_edit_wtby` call into this module to:

1. Filter the caller's edited schedule down to machines they own.
2. Detect duplicate MOs (a MO the caller wants to schedule that another planner
   has already scheduled to a different machine).
3. Merge the caller's edits with the existing authoritative `final.csv` /
   `intermediate.csv`, leaving non-caller machines untouched.
4. Derive the new shared `unscheduled_mos.csv` from machine deltas instead of
   trusting any per-planner draft (see plan §6.2 step 6 + §9.6).

The recipes themselves still own changeover + downtime expansion, which differs
between NFLD and WTBY.
"""

import os
import re
import uuid
from typing import Dict, List, Optional, Sequence, Set

import pandas as pd

import config
from services.artifact_client import get_artifact_file, upload_artifact_file
from services.time_utils import vermont_now_str


# Event types that are not real MOs — they are inserted by the recipe itself and
# must be excluded from conflict checks and queue derivation.
_NON_MO_EVENT_TYPES = {
    "downtime",
    "changeover_style",
    "changeover_color",
    "changeover_size",
}


def safe_download_csv(token: str, path: str, context) -> Optional[pd.DataFrame]:
    """Download a CSV artifact. Returns None if the file is missing or unreadable.

    First-finalize scenarios will not have a pre-existing final/intermediate/
    unscheduled file, so absent files are normal and must not crash.
    """
    try:
        local = get_artifact_file(token, path, context)
        return pd.read_csv(local)
    except Exception as exc:  # noqa: BLE001 — log and treat as empty
        print(f"[multi_user_merge] could not download {path}: {exc}")
        return None


def _normalize_mo(value) -> str:
    """Normalize an MO id so '3436507.0' (pandas float) and '3436507' compare equal.

    Mirrors the frontend's normalizeMoKey (useMOStatus.ts): trim, then drop a trailing
    run of decimal zeros ('.0', '.00', …). A non-zero decimal is left intact — MO
    numbers are integers, so only pandas float formatting introduces the '.0' tail.
    """
    return re.sub(r"\.0+$", "", str(value).strip())


def apply_reprint_to_mo_status(
    token: str,
    mo_status_path: Optional[str],
    reprint_mos: Sequence,
    context,
) -> int:
    """Flip is_printed → 0 in mo_status_1.csv for MOs moved across machines (BUG-009).

    A cross-machine move invalidates the printed shop-floor ticket, so the schedule
    must show the MO as un-printed until it is reprinted. is_printed is NOT a column
    on the schedule CSV — it lives in this status table, joined by MO id — so the flip
    is persisted here rather than in the schedule write.

    Best-effort and side-channel: returns the number of rows flipped and never raises,
    so a status-table hiccup can't fail an otherwise-good finalize. Caller logs the count.
    """
    if not reprint_mos or not mo_status_path:
        return 0

    df = safe_download_csv(token, mo_status_path, context)
    if df is None or df.empty or "mo" not in df.columns:
        print(f"[multi_user_merge] reprint flip skipped — no usable mo_status at {mo_status_path}")
        return 0
    if "is_printed" not in df.columns:
        print("[multi_user_merge] reprint flip skipped — mo_status has no is_printed column")
        return 0

    targets = {_normalize_mo(m) for m in reprint_mos if str(m).strip()}
    if not targets:
        return 0

    mask = df["mo"].map(_normalize_mo).isin(targets)
    flipped = int(mask.sum())
    if flipped == 0:
        return 0

    df.loc[mask, "is_printed"] = 0

    unique_name = f"{uuid.uuid4().hex}.csv"
    local_path = os.path.join(config.TEMP_DIR, unique_name)
    df.to_csv(local_path, index=False)
    if not upload_artifact_file(token, mo_status_path, local_path, context):
        print(f"[multi_user_merge] reprint flip upload failed for {mo_status_path}")
        return 0
    return flipped


def _valid_mo_strings(df: Optional[pd.DataFrame]) -> Set[str]:
    """Return the set of real MO identifiers (as strings) in df.

    Skips:
      - downtime / changeover rows (event_type in _NON_MO_EVENT_TYPES)
      - null / empty / dash placeholder MOs
    """
    if df is None or df.empty or "mo" not in df.columns:
        return set()

    work = df
    if "event_type" in work.columns:
        work = work[~work["event_type"].fillna("run").isin(_NON_MO_EVENT_TYPES)]

    s = work["mo"].dropna().astype(str).str.strip()
    s = s[(s != "") & (s != "-") & (s.str.lower() != "nan")]
    return set(s)


def filter_edited_to_my_machines(
    df_edited: pd.DataFrame, machine_id_list: List[str]
) -> pd.DataFrame:
    """Return the slice of the caller's edited schedule that they own."""
    if not machine_id_list:
        return df_edited.iloc[0:0]
    return df_edited[df_edited["machine_id"].isin(machine_id_list)].reset_index(drop=True)


def find_mo_conflicts(
    df_edited_mine: pd.DataFrame,
    df_final_current: Optional[pd.DataFrame],
    machine_id_list: List[str],
) -> List[Dict]:
    """Detect MOs the caller wants to schedule that already live on another planner's machine.

    Returns a list of {"mo": <str>, "scheduled_on": <machine_id>} descriptors.
    Empty list means "no conflict — safe to finalize".

    Algorithm:
      new_mos       = MOs on caller's machines in edited
      existing_mos  = MOs in current final that sit on non-caller machines
      conflicts     = new_mos ∩ existing_mos
    """
    if df_final_current is None or df_final_current.empty:
        return []

    new_mos = _valid_mo_strings(df_edited_mine)
    if not new_mos:
        return []

    df_final_others = df_final_current[~df_final_current["machine_id"].isin(machine_id_list)]
    existing_mos = _valid_mo_strings(df_final_others)

    overlap = new_mos & existing_mos
    if not overlap:
        return []

    conflicts: List[Dict] = []
    for mo in sorted(overlap):
        mask = df_final_others["mo"].astype(str).str.strip() == mo
        if mask.any():
            machine = df_final_others.loc[mask, "machine_id"].iloc[0]
            conflicts.append({"mo": mo, "scheduled_on": str(machine)})
    return conflicts


def merge_with_other_planners(
    df_caller_new: pd.DataFrame,
    df_existing: Optional[pd.DataFrame],
    machine_id_list: List[str],
    sort_columns: Optional[List[str]] = None,
) -> pd.DataFrame:
    """Return a dataframe combining other planners' rows (untouched) with the caller's new rows.

    `df_caller_new` is the caller's updated content for their machines (post
    changeover + downtime for the final file; raw edited for intermediate).
    `df_existing` is the current authoritative file; rows on non-caller
    machines are preserved verbatim.
    """
    sort_columns = sort_columns or ["machine_id", "seq", "start_time"]

    if df_existing is None or df_existing.empty:
        df_others = pd.DataFrame(columns=df_caller_new.columns)
    else:
        df_others = df_existing[~df_existing["machine_id"].isin(machine_id_list)].copy()

    df_merged = pd.concat([df_others, df_caller_new], ignore_index=True, sort=False)
    sort_cols_present = [c for c in sort_columns if c in df_merged.columns]
    if sort_cols_present:
        df_merged = df_merged.sort_values(sort_cols_present).reset_index(drop=True)
    return df_merged


def derive_shared_queue(
    df_unscheduled_current: Optional[pd.DataFrame],
    df_final_current: Optional[pd.DataFrame],
    df_edited_mine: pd.DataFrame,
    machine_id_list: List[str],
) -> pd.DataFrame:
    """Re-compute the shared unscheduled queue from machine deltas.

    new_queue = (current_queue ∪ mos_back_to_queue) − mos_off_queue

    The deltas are computed only across the caller's machines:
      mos_back_to_queue = MOs that were on caller's machines and are no longer
      mos_off_queue     = MOs newly on caller's machines that weren't there before

    Rows for MOs entering the queue (back_to_queue) are projected from the
    *previous* `final.csv` row of that MO, keeping only columns that the queue
    file already has. Schedule-only columns (start_time, end_time, seq, etc.)
    are dropped.

    Never trusts a caller's per-planner draft of the queue — that would let
    one planner overwrite the other's changes (plan §9.6).
    """
    # If the queue file is missing, build an empty one shaped like edited's projection.
    if df_unscheduled_current is None:
        df_unscheduled_current = pd.DataFrame()

    queue_columns = list(df_unscheduled_current.columns)

    # If queue has never been populated and the schema is unknown, fall back to
    # the edited columns minus schedule-only fields. This keeps first-finalize
    # working without a pre-existing queue.
    if not queue_columns:
        schedule_only = {"machine_id", "seq", "start_time", "end_time", "duration_minutes", "event_type"}
        queue_columns = [c for c in df_edited_mine.columns if c not in schedule_only]
        df_unscheduled_current = pd.DataFrame(columns=queue_columns)

    if df_final_current is None or df_final_current.empty:
        old_caller_mos: Set[str] = set()
    else:
        df_old_caller = df_final_current[df_final_current["machine_id"].isin(machine_id_list)]
        old_caller_mos = _valid_mo_strings(df_old_caller)

    new_caller_mos = _valid_mo_strings(df_edited_mine)
    mos_back_to_queue = old_caller_mos - new_caller_mos
    mos_off_queue = new_caller_mos - old_caller_mos

    # Keep existing queue rows whose MO is still unscheduled.
    if "mo" in df_unscheduled_current.columns and not df_unscheduled_current.empty:
        keep_mask = (
            df_unscheduled_current["mo"]
            .astype(str)
            .str.strip()
            .pipe(lambda s: ~s.isin(mos_off_queue))
        )
        df_kept = df_unscheduled_current[keep_mask].copy()
    else:
        df_kept = df_unscheduled_current.copy()

    # Add rows for MOs returning to the queue. Source their metadata from the
    # pre-finalize `final.csv` (the most recent place they lived).
    rows_to_add = []
    if mos_back_to_queue and df_final_current is not None and not df_final_current.empty:
        for mo in mos_back_to_queue:
            mask = (
                (df_final_current["mo"].astype(str).str.strip() == mo)
                & (df_final_current["machine_id"].isin(machine_id_list))
            )
            if not mask.any():
                continue
            scheduled_row = df_final_current[mask].iloc[0]
            projected = {}
            for col in queue_columns:
                if col in scheduled_row.index:
                    projected[col] = scheduled_row[col]
                else:
                    projected[col] = None
            projected["mo"] = mo
            rows_to_add.append(projected)

    if rows_to_add:
        df_added = pd.DataFrame(rows_to_add, columns=queue_columns)
        df_new_queue = pd.concat([df_kept, df_added], ignore_index=True)
    else:
        df_new_queue = df_kept.reset_index(drop=True)

    return df_new_queue


def stamp_manual_log(
    df_edited_mine: pd.DataFrame,
    df_final_current: Optional[pd.DataFrame],
    person: Optional[str],
) -> pd.DataFrame:
    """Stamp the schedule-log trail on a planner's edited rows.

    A MO that is newly placed on the caller's machines, or moved to a different
    machine vs the current final, is treated as a fresh manual action:
        schedule_logic='manual', schedule_person=<person>, schedule_time=<Vermont now>.

    A MO that is unchanged (same machine as before) keeps its existing log —
    so an auto-scheduled MO that's just re-finalized stays step_N with its
    original person/time. Returns a copy with the three log columns present.
    """
    df = df_edited_mine.copy()
    if df.empty:
        for col in ("schedule_logic", "schedule_person", "schedule_time"):
            if col not in df.columns:
                df[col] = pd.Series(dtype="object")
        return df

    for col in ("schedule_logic", "schedule_person", "schedule_time"):
        if col not in df.columns:
            df[col] = pd.NA

    # Build "MO -> its prior log + machine" from the current final's run rows.
    prev: Dict[str, Dict] = {}
    if df_final_current is not None and not df_final_current.empty and "mo" in df_final_current.columns:
        runs = df_final_current
        if "event_type" in runs.columns:
            runs = runs[~runs["event_type"].fillna("run").isin(_NON_MO_EVENT_TYPES)]
        runs = runs.drop_duplicates(subset=["mo"], keep="first")
        for _, r in runs.iterrows():
            prev[str(r["mo"]).strip()] = {
                "machine_id": str(r.get("machine_id")),
                "schedule_logic": r.get("schedule_logic"),
                "schedule_person": r.get("schedule_person"),
                "schedule_time": r.get("schedule_time"),
            }

    now = vermont_now_str()

    def _stamp(row):
        mo = str(row["mo"]).strip()
        machine = str(row.get("machine_id"))
        before = prev.get(mo)
        if before is not None and before["machine_id"] == machine:
            # Unchanged placement — keep the original log.
            row["schedule_logic"] = before["schedule_logic"]
            row["schedule_person"] = before["schedule_person"]
            row["schedule_time"] = before["schedule_time"]
        else:
            # Newly placed or moved by hand this finalize.
            row["schedule_logic"] = "manual"
            row["schedule_person"] = person
            row["schedule_time"] = now
        return row

    return df.apply(_stamp, axis=1)


def build_conflict_response(conflicts: List[Dict]) -> Dict:
    """Wrap a non-empty conflict list into the canonical recipe response shape.

    Routers detect this shape and translate it to HTTP 409.
    """
    return {
        "status": "conflict",
        "error": "DUPLICATE_MO",
        "duplicates": conflicts,
        "message": (
            "These MOs are already scheduled by another planner. "
            "Remove them from your edits and finalize again."
        ),
    }
