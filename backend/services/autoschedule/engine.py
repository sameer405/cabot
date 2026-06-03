"""Auto-schedule engine — a faithful port of the v7 `by_step` notebooks.

The original logic lived in 10 Jupyter notebooks (northfield/waterbury ×
step_1..4 + all_steps), with ~90% duplicated code. This module collapses them
into ONE parameterised engine:

    run_autoschedule(site, step, set_id=None, token=None, context=None)

`site`  ∈ {"nfld", "wtby"}        → picks the artifact dir + factory tweaks
`step`  ∈ {1, 2, 3, 4}            → picks the single matching pass to run
`set_id`                          → reserved for Task 2 (machine-set filter);
                                     ignored for now.

What is a 1:1 faithful port (business logic unchanged):
  - df_setting capacity table (last end_time per machine, 20% downtime
    discount, MINIMAL_TIME_CAPACITY filter, available_quantity=3600)
  - the 4 matching passes (step1 direct sku→machine + same-sku 3600 bonus;
    steps 2/3/4 candidate-machine list + len<=3 skip + partial-fit idxmin split)
  - the config_id hard constraint
  - tail pipeline: append onto the existing schedule, Z001/Z002 dummies,
    per-machine time materialisation, changeover insertion, downtime split,
    remaining-capacity calc, and the 4 output CSVs.

What is adapted for this codebase (annotated inline with `# ADAPT:`):
  - I/O goes through services.artifact_client (LOCAL_MODE → data/<dir>/...),
    replacing Helpers.downloadArtifacts / save_output_dataset.
  - config_id is normalised (NFLD_/WTBY_ prefix stripped) before comparison,
    because machine-side and MO-side encodings differ in the real data.
  - df_setting's machine config_id / location / last-MO attributes are taken
    from the existing schedule's last `run` row per machine (same encoding as
    the MO queue) instead of df_machine, whose `configuration` column does not
    line up with the MO `config_id` strings.
  - Every run backs up the current output CSVs to `<name>.backup` BEFORE
    overwriting, so Task 3 (rollback) is a simple restore.

Only ONE step runs per call (matching the single-step notebooks): the chosen
step's matches are appended onto the current schedule, then the whole tail
pipeline re-materialises times / changeovers / downtime and writes back.
"""

import os
import re
import tempfile
import warnings

import numpy as np
import pandas as pd

from services.artifact_client import get_artifact_file, upload_artifact_file
from services.time_utils import vermont_now_str

warnings.filterwarnings(action="ignore")


# ─── Constants (verbatim from the notebooks) ────────────────────────────────

MINIMAL_TIME_CAPACITY = 3600
DOWNTIME_DISCOUNT = 0.2
INITIAL_AVAILABLE_QUANTITY = 3600
SAME_SKU_TIME_BONUS = 3600  # step 1 only: continuing the same SKU = no changeover
SCHEDULE_REFRESH_DAY = 15
SHORT_LIST_THRESHOLD = 3  # steps 2-4: skip groups of <= 3 MOs (2026-04-07 rule)

CHANGEOVER_STYLE_TIME = 240
CHANGEOVER_COLOR_TIME = 240
CHANGEOVER_SIZE_TIME = 240

NORMAL_PRIORITY = 5  # auto-schedule only ever runs against normal MOs

SCHEDULE_COLUMNS = [
    "mo", "machine_id", "seq", "duration_minutes",
    "sku", "style_color", "style_size", "style",
    "product_family", "ordered_qty",
    "program", "location", "config_id",
    "event_status", "event_type", "legacy_id",
]

STEP_MATCH_KEY = {1: "sku", 2: "style_color", 3: "style_size", 4: "product_family"}

# Output files this engine writes (and therefore backs up before each run).
OUTPUT_FILES = [
    "df_schedule_final.csv",
    "df_schedule_intermediate.csv",
    "df_unscheduled_mo.csv",
    "df_remaining_capacity.csv",
]

SITE_CONFIG = {
    "nfld": {"artifact_dir": "current_schedule_northfield", "location": "NFLD", "weekend_split": False},
    "wtby": {"artifact_dir": "current_schedule_waterbury", "location": "WTBY", "weekend_split": True},
}


def _norm_cfg(value) -> str:
    """Normalise a config_id for comparison: strip NFLD_/WTBY_ prefix.

    Machine-side and MO-side config_id encodings differ in the real data
    (e.g. 'NFLD_M07' vs 'M07'); both reduce to 'M07' here so the hard
    config constraint actually fires.
    """
    return re.sub(r"^(NFLD_|WTBY_)", "", str(value))


def _schedule_end_time() -> pd.Timestamp:
    """Month-after-next, day 2 23:59:59 — the cap for normal-MO scheduling.

    Verbatim from the notebook: if we're on/after the 15th we roll forward a
    month, otherwise we stay in the current cycle.
    """
    now = pd.Timestamp.now()
    if now.day >= SCHEDULE_REFRESH_DAY:
        month_after_next = (now.to_period("M") + 1).to_timestamp("M")
    else:
        month_after_next = (now.to_period("M")).to_timestamp("M")
    return month_after_next + pd.Timedelta(days=1, hours=23, minutes=59, seconds=59)


# ─── I/O (ADAPT: artifact_client instead of Helpers) ────────────────────────

def _load_csv(token, artifact_dir, name, context):
    local = get_artifact_file(token, f"{artifact_dir}/{name}", context)
    return pd.read_csv(local)


def _safe_load_csv(token, artifact_dir, name, context):
    """Load a CSV, returning None if it's missing (e.g. first run)."""
    try:
        return _load_csv(token, artifact_dir, name, context)
    except Exception as exc:  # noqa: BLE001
        print(f"[autoschedule] optional file {name} not found ({exc})")
        return None


def _save_csv(token, artifact_dir, name, df, context):
    tmp = os.path.join(tempfile.gettempdir(), f"_autosched_{name}")
    df.to_csv(tmp, index=False)
    upload_artifact_file(token, f"{artifact_dir}/{name}", tmp, context)


def _backup_outputs(token, artifact_dir, context):
    """Copy current output CSVs to `<name>.backup` before we overwrite them.

    This is the single-step rollback point for Task 3. Missing files (e.g.
    first run) are skipped silently.
    """
    for name in OUTPUT_FILES:
        try:
            local = get_artifact_file(token, f"{artifact_dir}/{name}", context)
        except Exception as exc:  # noqa: BLE001 — absent file is normal on first run
            print(f"[autoschedule] no current {name} to back up ({exc})")
            continue
        upload_artifact_file(token, f"{artifact_dir}/{name}.backup", local, context)
        print(f"[autoschedule] backed up {name} -> {name}.backup")


# ─── Data prep ──────────────────────────────────────────────────────────────

def _prepare_mo_queue(raw_mo, df_schedule_old):
    """Dedup, drop already-scheduled, keep normal MOs only, sort. (notebook verbatim)"""
    df_mo = raw_mo.drop_duplicates(subset=["mo"]).reset_index(drop=True)
    df_mo = df_mo[[
        "mo", "sku", "style_color", "style_size", "style", "product_family",
        "run_time", "ordered_qty", "program", "location", "config_id",
        "legacy_id", "batch", "priority",
    ]]
    df_mo = df_mo[~df_mo["mo"].isin(df_schedule_old["mo"].unique().tolist())].reset_index(drop=True)
    df_mo = df_mo[df_mo["priority"] == NORMAL_PRIORITY].reset_index(drop=True)
    df_mo.sort_values(by=["config_id", "sku"], inplace=True)
    df_mo = df_mo.reset_index(drop=True)
    return df_mo


def _calculate_available_minutes(row, downtime_df):
    """Window minutes minus overlapping downtime for this machine's location. (notebook verbatim)"""
    location = row["location"]
    start = row["start_time"]
    end = row["end_time"]
    downtimes = downtime_df[downtime_df["location"] == location].copy()
    downtimes["downtime_start"] = pd.to_datetime(downtimes["downtime_start"])
    downtimes["downtime_end"] = pd.to_datetime(downtimes["downtime_end"])
    relevant_dt = downtimes[(downtimes["downtime_end"] > start) & (downtimes["downtime_start"] < end)]
    total_downtime_minutes = 0
    for _, dt_row in relevant_dt.iterrows():
        overlap_start = max(start, dt_row["downtime_start"])
        overlap_end = min(end, dt_row["downtime_end"])
        overlap_minutes = (overlap_end - overlap_start).total_seconds() // 60
        total_downtime_minutes += max(0, overlap_minutes)
    total_window_minutes = (end - start).total_seconds() // 60
    available_minutes = total_window_minutes - total_downtime_minutes
    return max(0, int(available_minutes))


def _build_setting(df_schedule_old, df_downtime):
    """Per-machine schedulable-capacity table.

    ADAPT: the last-MO attributes AND config_id/location are sourced from the
    existing schedule's last `run` row per machine (same encoding as the MO
    queue), not from df_machine (whose `configuration` integer doesn't match
    the MO config_id strings).
    """
    schedule_end_time = _schedule_end_time()

    # last MO actually running on each machine — what we match new MOs against
    df_runs = df_schedule_old[df_schedule_old["event_type"] == "run"]
    df_last = (
        df_runs.sort_values("end_time")
        .drop_duplicates(["machine_id"], keep="last")
        [["machine_id", "sku", "style_color", "style_size", "style", "product_family", "config_id", "location"]]
        .reset_index(drop=True)
    )

    # each machine's append point = its last end_time in the existing schedule
    df_setting = df_schedule_old.groupby(["machine_id"])["end_time"].last().reset_index(name="start_time")
    df_setting = df_setting[~df_setting["machine_id"].isin(["Z001", "Z002"])].reset_index(drop=True)
    df_setting = df_setting.merge(df_last, on=["machine_id"], how="left")

    df_setting["end_time"] = schedule_end_time
    df_setting = df_setting[[
        "machine_id", "location", "config_id", "sku", "style_color",
        "style_size", "product_family", "start_time", "end_time",
    ]]
    df_setting = df_setting.dropna(subset=["start_time", "location"]).reset_index(drop=True)

    df_setting["total_time_minutes"] = df_setting.apply(
        lambda r: _calculate_available_minutes(r, df_downtime), axis=1
    )
    df_setting["average_downtime_minutes"] = (df_setting["total_time_minutes"] * DOWNTIME_DISCOUNT).astype(int)
    df_setting["available_time_minutes"] = (
        df_setting["total_time_minutes"] - df_setting["average_downtime_minutes"]
    ).astype(int)
    df_setting["available_quantity"] = INITIAL_AVAILABLE_QUANTITY

    df_setting = df_setting[df_setting["available_time_minutes"] > MINIMAL_TIME_CAPACITY].reset_index(drop=True)
    df_setting.drop(columns=["total_time_minutes", "average_downtime_minutes"], inplace=True)
    df_setting = df_setting.sort_values(
        by=["config_id", "available_time_minutes"], ascending=[True, False]
    ).reset_index(drop=True)
    # normalised config for comparison
    df_setting["config_norm"] = df_setting["config_id"].map(_norm_cfg)
    return df_setting


# ─── Record builders (notebook verbatim) ────────────────────────────────────

def _make_schedule_records(df_sku_subset, machine_id):
    n = len(df_sku_subset)
    return pd.DataFrame({
        "mo": df_sku_subset["mo"].values,
        "machine_id": [machine_id] * n,
        "seq": list(range(1, n + 1)),
        "duration_minutes": df_sku_subset["run_time"].values,
        "sku": df_sku_subset["sku"].values,
        "style_color": df_sku_subset["style_color"].values,
        "style_size": df_sku_subset["style_size"].values,
        "style": df_sku_subset["style"].values,
        "product_family": df_sku_subset["product_family"].values,
        "ordered_qty": df_sku_subset["ordered_qty"].values,
        "program": df_sku_subset["program"].values,
        "location": df_sku_subset["location"].values,
        "config_id": df_sku_subset["config_id"].values,
        "event_status": ["scheduled"] * n,
        "event_type": ["run"] * n,
        "legacy_id": df_sku_subset["legacy_id"].values,
    })


def _finalize_step_schedule(df_schedule):
    if df_schedule.empty:
        return pd.DataFrame(columns=SCHEDULE_COLUMNS)
    int_cols = ["mo", "seq", "duration_minutes", "ordered_qty", "program"]
    df_schedule[int_cols] = df_schedule[int_cols].astype("Int64")
    df_schedule["seq"] = df_schedule.groupby("machine_id").cumcount() + 1
    return df_schedule


# ─── Matching passes ────────────────────────────────────────────────────────

def _run_step_1(df_mo, df_setting):
    """STEP 1 — same SKU running on machine → assign directly. (notebook verbatim)"""
    df_mo_step = df_mo[df_mo["sku"].isin(df_setting["sku"])].reset_index(drop=True)
    df_schedule_step = pd.DataFrame()

    for sku in df_mo_step["sku"].unique().tolist():
        df_this_sku = df_mo_step[df_mo_step["sku"] == sku].reset_index(drop=True)
        this_sku_config_id = df_this_sku["config_id"].values[0]

        total_run_time = df_this_sku["run_time"].sum()
        total_quantity = df_this_sku["ordered_qty"].sum()

        this_machine = df_setting[df_setting["sku"] == sku]["machine_id"].values[0]
        this_machine_config_id = df_setting[df_setting["sku"] == sku]["config_id"].values[0]

        if _norm_cfg(this_machine_config_id) != _norm_cfg(this_sku_config_id):
            continue

        # same SKU = no changeover, so add the bonus back
        remaining_time = (
            df_setting[df_setting["machine_id"] == this_machine]["available_time_minutes"].values[0]
            + SAME_SKU_TIME_BONUS
        )
        remaining_qty = df_setting[df_setting["machine_id"] == this_machine]["available_quantity"].values[0]

        if (remaining_time - total_run_time >= 0) and (remaining_qty - total_quantity >= 0):
            remaining_time = remaining_time - total_run_time - CHANGEOVER_STYLE_TIME
            remaining_qty = remaining_qty - total_quantity
            df_this_schedule = _make_schedule_records(df_this_sku, this_machine)
        else:
            run_time_cumsum = df_this_sku["run_time"].cumsum()
            k = abs(run_time_cumsum - remaining_time).idxmin() + 1
            df_this_sku_1 = df_this_sku.iloc[:k].reset_index(drop=True)
            df_this_schedule = _make_schedule_records(df_this_sku_1, this_machine)
            remaining_time = remaining_time - df_this_sku_1["run_time"].sum()
            remaining_qty = remaining_qty - df_this_sku_1["ordered_qty"].sum()

        df_setting.loc[df_setting["machine_id"] == this_machine, "available_time_minutes"] = remaining_time
        df_setting.loc[df_setting["machine_id"] == this_machine, "available_quantity"] = remaining_qty
        df_schedule_step = pd.concat([df_schedule_step, df_this_schedule])

    return _finalize_step_schedule(df_schedule_step)


def _run_step_generic(df_mo, df_setting, match_key):
    """STEPS 2/3/4 — match on style_color / style_size / product_family.

    Identical structure across the three; only `match_key` differs. (notebook verbatim)
    """
    df_mo_step = df_mo[df_mo[match_key].isin(df_setting[match_key])].reset_index(drop=True)
    df_schedule_step = pd.DataFrame()

    for group_value in df_mo_step[match_key].unique().tolist():
        df_this_group = df_mo_step[df_mo_step[match_key] == group_value].reset_index(drop=True)
        this_matched_machine_list = (
            df_setting[df_setting[match_key] == group_value]["machine_id"].unique().tolist()
        )

        for sku in df_this_group["sku"].unique().tolist():
            df_this_sku = df_this_group[df_this_group["sku"] == sku].reset_index(drop=True)
            this_sku_config_id = df_this_sku["config_id"].values[0]

            if len(df_this_sku) <= SHORT_LIST_THRESHOLD:
                continue

            total_run_time = df_this_sku["run_time"].sum()
            total_quantity = df_this_sku["ordered_qty"].sum()

            if len(this_matched_machine_list) > 0:
                this_machine = this_matched_machine_list[0]
                remaining_time = df_setting[df_setting["machine_id"] == this_machine]["available_time_minutes"].values[0]
                remaining_qty = df_setting[df_setting["machine_id"] == this_machine]["available_quantity"].values[0]
            else:
                break

            this_machine_config_id = df_setting[df_setting["machine_id"] == this_machine]["config_id"].values[0]
            if _norm_cfg(this_machine_config_id) != _norm_cfg(this_sku_config_id):
                continue

            if (remaining_time - total_run_time - CHANGEOVER_STYLE_TIME >= 0) and (remaining_qty - total_quantity >= 0):
                remaining_time = remaining_time - total_run_time - CHANGEOVER_STYLE_TIME
                remaining_qty = remaining_qty - total_quantity
                df_this_schedule = _make_schedule_records(df_this_sku, this_machine)
                df_setting.loc[df_setting["machine_id"] == this_machine, "available_time_minutes"] = remaining_time
                df_setting.loc[df_setting["machine_id"] == this_machine, "available_quantity"] = remaining_qty
                df_schedule_step = pd.concat([df_schedule_step, df_this_schedule])
            else:
                run_time_cumsum = df_this_sku["run_time"].cumsum()
                k = abs(run_time_cumsum - remaining_time).idxmin() + 1
                df_this_sku_1 = df_this_sku.iloc[:k].reset_index(drop=True)
                if len(df_this_sku_1) <= SHORT_LIST_THRESHOLD:
                    continue
                df_this_schedule = _make_schedule_records(df_this_sku_1, this_machine)
                remaining_time = remaining_time - df_this_sku_1["run_time"].sum()
                remaining_qty = remaining_qty - df_this_sku_1["ordered_qty"].sum()
                df_setting.loc[df_setting["machine_id"] == this_machine, "available_time_minutes"] = remaining_time
                df_setting.loc[df_setting["machine_id"] == this_machine, "available_quantity"] = remaining_qty
                this_matched_machine_list.remove(this_machine)
                df_schedule_step = pd.concat([df_schedule_step, df_this_schedule])

    return _finalize_step_schedule(df_schedule_step)


def _run_single_step(step, df_mo, df_setting):
    """Run exactly one matching pass and return its schedule rows.

    For steps 2-4 we re-derive the match-key column on both sides the same way
    the notebook does (style_color = sku[:11]); style_size / product_family
    already exist on the MO rows.
    """
    if step == 1:
        return _run_step_1(df_mo, df_setting)

    if step == 2:
        df_mo = df_mo.copy()
        df_mo["style_color"] = df_mo["sku"].astype(str).str[:11]
        df_setting["style_color"] = df_setting["sku"].astype(str).str[:11]

    return _run_step_generic(df_mo, df_setting, STEP_MATCH_KEY[step])


# ─── Tail pipeline (notebook verbatim) ──────────────────────────────────────

def _get_changeover_type(prev_row, curr_row):
    if prev_row["sku"] == curr_row["sku"]:
        return None, 0
    style_changed = prev_row["style"] != curr_row["style"]
    size_changed = prev_row["style_size"] != curr_row["style_size"]
    color_changed = prev_row["style_color"] != curr_row["style_color"]
    if style_changed:
        return "changeover_style", CHANGEOVER_STYLE_TIME
    elif size_changed and color_changed:
        return "changeover_color", CHANGEOVER_COLOR_TIME
    elif size_changed:
        return "changeover_size", CHANGEOVER_SIZE_TIME
    return None, 0


def _insert_changeovers(df_schedule_v1):
    schedule_rows = []
    for _, group in df_schedule_v1.groupby("machine_id", sort=False):
        group_sorted = group.sort_values("seq").reset_index(drop=True)
        prev_row = None
        for _, row in group_sorted.iterrows():
            r = row.copy()
            if prev_row is not None:
                changeover_type, changeover_minutes = _get_changeover_type(prev_row, r)
                if changeover_type is not None:
                    changeover_start = prev_row["end_time"]
                    changeover_end = changeover_start + pd.Timedelta(minutes=changeover_minutes)
                    changeover_row = r.copy()
                    changeover_row["start_time"] = changeover_start
                    changeover_row["end_time"] = changeover_end
                    changeover_row["duration_minutes"] = changeover_minutes
                    changeover_row["event_type"] = changeover_type
                    schedule_rows.append(changeover_row)
                    r["start_time"] = changeover_end
                    r["end_time"] = r["start_time"] + pd.Timedelta(minutes=row["duration_minutes"])
                else:
                    r["start_time"] = prev_row["end_time"]
                    r["end_time"] = r["start_time"] + pd.Timedelta(minutes=row["duration_minutes"])
            else:
                r["start_time"] = r["start_time"]
                r["end_time"] = r["end_time"]
                r["event_type"] = "run"
            if "event_type" not in r or pd.isnull(r.get("event_type", None)):
                r["event_type"] = "run"
            schedule_rows.append(r)
            prev_row = r
    df_v2 = pd.DataFrame(schedule_rows).reset_index(drop=True)
    return df_v2.sort_values(["machine_id", "start_time", "seq"]).reset_index(drop=True)


def _find_next_downtime(start_time, location, df_downtime):
    mask = (df_downtime["location"] == location) & (df_downtime["downtime_end"] > start_time)
    if not mask.any():
        return None
    return df_downtime[mask].sort_values("downtime_start").iloc[0]


def _split_mo_by_downtime(row, df_downtime, fallback_location):
    mo_result = []
    mo_start = pd.to_datetime(row["start_time"])
    full_duration = int(row["duration_minutes"])
    location = row.get("location", None)
    if pd.isnull(location):
        location = fallback_location
    mo_fields = row.to_dict()
    remain_minutes = full_duration
    in_time = mo_start

    while remain_minutes > 0:
        next_dt = _find_next_downtime(in_time, location, df_downtime)
        if next_dt is None or pd.to_datetime(next_dt["downtime_start"]) >= (in_time + pd.Timedelta(minutes=remain_minutes)):
            seg_end = in_time + pd.Timedelta(minutes=remain_minutes)
            seg = mo_fields.copy()
            seg["start_time"] = in_time
            seg["end_time"] = seg_end
            seg["duration_minutes"] = remain_minutes
            seg["event_type"] = row.get("event_type", "run")
            mo_result.append(seg)
            remain_minutes = 0
        else:
            dt_start = pd.to_datetime(next_dt["downtime_start"])
            dt_end = pd.to_datetime(next_dt["downtime_end"])
            if dt_start > in_time:
                seg_end = min(dt_start, in_time + pd.Timedelta(minutes=remain_minutes))
                seg_minutes = int((seg_end - in_time).total_seconds() // 60)
                seg = mo_fields.copy()
                seg["start_time"] = in_time
                seg["end_time"] = seg_end
                seg["duration_minutes"] = seg_minutes
                seg["event_type"] = row.get("event_type", "run")
                mo_result.append(seg)
                remain_minutes -= seg_minutes
                in_time = seg_end
            if remain_minutes > 0 and dt_end > in_time:
                downtime_seg = mo_fields.copy()
                downtime_seg["start_time"] = max(in_time, dt_start)
                downtime_seg["end_time"] = dt_end
                downtime_seg["duration_minutes"] = int((dt_end - max(in_time, dt_start)).total_seconds() // 60)
                downtime_seg["event_type"] = "downtime"
                mo_result.append(downtime_seg)
                in_time = dt_end
    return mo_result


def _apply_downtime(df_schedule_v3, df_downtime, fallback_location):
    df_downtime = df_downtime.sort_values(["location", "downtime_start"]).reset_index(drop=True)
    adjusted_rows = []
    for _, group in df_schedule_v3.groupby("machine_id", sort=False):
        prev_end_time = None
        for _, row in group.iterrows():
            row = row.copy()
            original_start = pd.to_datetime(row["start_time"])
            if prev_end_time is not None and original_start != prev_end_time:
                row["start_time"] = prev_end_time
            split_rows = _split_mo_by_downtime(row, df_downtime, fallback_location)
            adjusted_rows.extend(split_rows)
            prev_end_time = split_rows[-1]["end_time"]
    return pd.DataFrame(adjusted_rows)


# ─── Machine sets (Task 2) ──────────────────────────────────────────────────

def get_machine_sets(site: str, person: str = None, token: str = None, context=None) -> dict:
    """List the machine sets for a site, with machine counts.

    Powers the front-end set picker. Reads df_machine.csv and groups by set_id.
    When `person` (kari/mark) is given, the roster is first narrowed to that
    planner's machines (df_machine.primary_user) so the picker shows only the
    sets they own and counts ONLY their machines in each set. Sets a planner has
    no machines in are dropped — picking them would reschedule nothing.
    """
    if site not in SITE_CONFIG:
        raise ValueError(f"unknown site '{site}' (expected one of {list(SITE_CONFIG)})")
    artifact_dir = SITE_CONFIG[site]["artifact_dir"]
    df_machine = _load_csv(token, artifact_dir, "df_machine.csv", context)
    if "set_id" not in df_machine.columns:
        return {"site": site, "sets": []}

    df_scoped = _filter_by_person(df_machine, person)

    grouped = (
        df_scoped.dropna(subset=["set_id"])
        .groupby("set_id")["machine_id"]
        .nunique()
        .reset_index(name="machine_count")
        .sort_values("set_id")
    )
    sets = [
        {"set_id": str(r["set_id"]), "machine_count": int(r["machine_count"])}
        for _, r in grouped.iterrows()
    ]
    return {"site": site, "sets": sets}


def _filter_by_person(df_machine, person):
    """Narrow df_machine to one planner's machines via the primary_user column.

    person is the front-end label ("Kari"/"Mark") or the lowercase identity;
    matched case-insensitively against primary_user. When person is falsy or the
    column is absent, the frame is returned unchanged (legacy whole-roster view).
    """
    if not person or "primary_user" not in df_machine.columns:
        return df_machine
    target = str(person).strip().lower()
    return df_machine[df_machine["primary_user"].astype(str).str.strip().str.lower() == target]


def _resolve_set_machines(df_machine, set_id, person=None):
    """Return the machine_id list for a set_id, or None when no set is given.

    When `person` is given, the set is further narrowed to that planner's
    machines (primary_user). This is the crux of the per-planner scoping: in a
    set that two planners share (e.g. NFLD A1 = Mark + Kari), Kari rescheduling
    set A1 only touches HER machines; Mark's rows in A1 are preserved verbatim.
    """
    if set_id is None or str(set_id).strip() == "":
        return None
    if "set_id" not in df_machine.columns:
        raise ValueError("df_machine has no set_id column")
    df_set = df_machine[df_machine["set_id"].astype(str) == str(set_id)]
    df_set = _filter_by_person(df_set, person)
    machines = df_set["machine_id"].astype(str).tolist()
    if not machines:
        who = f" for planner '{person}'" if person else ""
        raise ValueError(f"set_id '{set_id}'{who} matched no machines")
    return machines


# ─── Orchestrator ───────────────────────────────────────────────────────────

def run_autoschedule(site: str, step: int, set_id=None, person=None, token: str = None, context=None) -> dict:
    """Run ONE matching step for ONE factory and persist the updated schedule.

    When `set_id` is given (Task 2), only that machine set is (re)scheduled:
    matching, time materialisation, changeover and downtime run over the set's
    machines only, and every OTHER machine's rows are preserved verbatim from
    the current schedule. When `set_id` is None, the whole site runs (Task 1).

    `person` (Kari/Mark) is stamped, with the Vermont timestamp, onto the rows
    this run newly schedules — the schedule-log trail (schedule_logic /
    schedule_person / schedule_time). Carried-forward rows keep their log.
    """
    if site not in SITE_CONFIG:
        raise ValueError(f"unknown site '{site}' (expected one of {list(SITE_CONFIG)})")
    if step not in STEP_MATCH_KEY:
        raise ValueError(f"unknown step {step} (expected 1-4)")

    cfg = SITE_CONFIG[site]
    artifact_dir = cfg["artifact_dir"]
    fallback_location = cfg["location"]

    # ── load ──
    raw_mo = _load_csv(token, artifact_dir, "df_unscheduled_mo.csv", context)
    df_machine = _load_csv(token, artifact_dir, "df_machine.csv", context)
    df_schedule_old = _load_csv(token, artifact_dir, "df_schedule_final.csv", context)
    df_schedule_old["start_time"] = pd.to_datetime(df_schedule_old["start_time"])
    df_schedule_old["end_time"] = pd.to_datetime(df_schedule_old["end_time"])
    df_schedule_old = df_schedule_old.sort_values(
        by=["location", "machine_id", "start_time"], ascending=[True, True, True]
    ).reset_index(drop=True)

    df_downtime = _load_csv(token, artifact_dir, "df_downtime_merged_concatenated.csv", context)
    df_downtime["downtime_start"] = pd.to_datetime(df_downtime["downtime_start"])
    df_downtime["downtime_end"] = pd.to_datetime(df_downtime["downtime_end"])

    # ── resolve machine-set scope (Task 2) ──
    # Scope to the chosen set AND the running planner's machines, so a shared set
    # (e.g. NFLD A1 = Mark + Kari) only reschedules the caller's machines; the
    # other planner's rows in that set are carried forward untouched.
    machine_id_list = _resolve_set_machines(df_machine, set_id, person=person)
    scoped = machine_id_list is not None
    if scoped:
        df_old_scoped = df_schedule_old[
            df_schedule_old["machine_id"].astype(str).isin(machine_id_list)
        ].reset_index(drop=True)
    else:
        df_old_scoped = df_schedule_old

    # ── prep + capacity table ──
    # Queue excludes MOs already scheduled ANYWHERE (full schedule); the capacity
    # table only contains the participating (scoped) machines.
    df_mo = _prepare_mo_queue(raw_mo, df_schedule_old)
    df_setting = _build_setting(df_old_scoped, df_downtime)

    # ── run the requested matching pass ──
    df_schedule_step = _run_single_step(step, df_mo, df_setting)
    # Schedule-log trail: this run's rows get step_N + who + when (Vermont time).
    schedule_time = vermont_now_str()
    df_schedule_step["schedule_logic"] = f"step_{step}"
    df_schedule_step["schedule_person"] = person
    df_schedule_step["schedule_time"] = schedule_time

    matched_count = int(df_schedule_step["mo"].nunique()) if not df_schedule_step.empty else 0

    df_schedule_new = df_schedule_step.merge(df_mo[["mo", "batch", "priority"]], on="mo", how="left")

    # ── newly-unscheduled = queue minus what we just scheduled ──
    df_unscheduled_mo = df_mo[~df_mo["mo"].isin(df_schedule_new["mo"])].reset_index(drop=True)
    df_unscheduled_mo = df_unscheduled_mo.sort_values(
        by=["product_family", "style", "style_color", "sku", "mo"]
    ).reset_index(drop=True)

    # ── carry the participating schedule forward (one row per MO, run only) ──
    df_old_intermediate = (
        df_old_scoped[df_old_scoped["event_type"] == "run"]
        .drop_duplicates(subset=["mo"], keep="first")
        .reset_index(drop=True)
    )
    df_old_intermediate["duration_minutes"] = df_old_intermediate["duration_minutes_total"]
    df_old_intermediate.drop(columns=["duration_minutes_total"], inplace=True)
    if "priority" not in df_old_intermediate.columns:
        df_old_intermediate["priority"] = 5
    else:
        df_old_intermediate["priority"] = df_old_intermediate["priority"].fillna(5)
    if "schedule_logic" not in df_old_intermediate.columns:
        df_old_intermediate["schedule_logic"] = "manual"
    else:
        df_old_intermediate["schedule_logic"] = df_old_intermediate["schedule_logic"].fillna("manual")
    # Carried-forward rows keep their existing log; blank if the columns are new.
    for _log_col in ("schedule_person", "schedule_time"):
        if _log_col not in df_old_intermediate.columns:
            df_old_intermediate[_log_col] = pd.NA

    df_schedule_v0 = pd.concat([df_old_intermediate, df_schedule_new], ignore_index=True)
    df_schedule_v0 = df_schedule_v0.sort_values(by=["machine_id", "schedule_logic", "seq"]).reset_index(drop=True)
    df_schedule_v0["seq"] = df_schedule_v0.groupby("machine_id").cumcount() + 1

    # per-machine start anchor from the existing schedule
    df_machine_start_time = df_old_scoped.groupby("machine_id")["start_time"].min().reset_index()
    df_machine_start_time.dropna(inplace=True)
    machine_start_time_dict = dict(zip(df_machine_start_time["machine_id"], df_machine_start_time["start_time"]))

    # Z001/Z002 dummy machines — only when running the whole site. In a scoped
    # run they sit outside the chosen set and are preserved verbatim in the merge.
    if not scoped:
        df_z001 = df_schedule_v0.head(3).copy()
        df_z002 = df_schedule_v0.head(3).copy()
        df_z001["machine_id"] = "Z001"
        df_z002["machine_id"] = "Z002"
        df_z001["mo"] = [1, 2, 3]
        df_z002["mo"] = [4, 5, 6]
        df_z001["set_id"] = "Z0"
        df_z002["set_id"] = "Z0"
        df_schedule_v0 = pd.concat([df_schedule_v0, df_z001, df_z002], ignore_index=True)

    # ── materialise times per machine ──
    df_schedule_v0["start_time"] = pd.NaT
    df_schedule_v0["end_time"] = pd.NaT
    for machine_id in df_schedule_v0["machine_id"].unique().tolist():
        df_m = df_schedule_v0[df_schedule_v0["machine_id"] == machine_id].copy()
        if df_m.empty:
            continue
        machine_indices = df_m.sort_values(["seq", "mo"]).index
        current_time = pd.to_datetime(machine_start_time_dict.get(machine_id, pd.NaT))
        for idx in machine_indices:
            duration = df_schedule_v0.at[idx, "duration_minutes"]
            df_schedule_v0.at[idx, "start_time"] = current_time
            current_time = current_time + pd.Timedelta(minutes=duration)
            df_schedule_v0.at[idx, "end_time"] = current_time

    # ── intermediate (one row per MO) ──
    df_schedule_v1 = df_schedule_v0[[
        "mo", "machine_id", "seq", "start_time", "end_time", "duration_minutes",
        "sku", "style_color", "style_size", "style", "product_family", "ordered_qty",
        "program", "location", "config_id", "event_status", "event_type",
        "schedule_logic", "schedule_person", "schedule_time", "legacy_id", "batch", "priority",
    ]].copy()
    df_schedule_v1["ordered_qty"] = df_schedule_v1["ordered_qty"].astype(int)
    df_schedule_v1["seq"] = df_schedule_v1["seq"].astype(int)
    df_schedule_v1.sort_values(by=["machine_id", "seq"], inplace=True)
    df_schedule_v1 = df_schedule_v1.reset_index(drop=True)
    df_schedule_v1["event_status"] = "scheduled"
    df_schedule_v1["event_type"] = "run"
    df_schedule_v1["batch"] = df_schedule_v1["batch"].fillna(0).astype(int)
    df_schedule_v1 = df_schedule_v1.drop_duplicates(subset=["mo"]).reset_index(drop=True)

    # ── changeover + downtime ──
    df_schedule_v2 = _insert_changeovers(df_schedule_v1)
    df_schedule_v3 = df_schedule_v2.copy()
    df_schedule_v3["duration_minutes_total"] = df_schedule_v3.groupby("sku")["duration_minutes"].transform(
        lambda x: x.astype(int).max()
    )
    df_schedule_with_downtime = _apply_downtime(df_schedule_v3, df_downtime, fallback_location)

    columns = list(df_schedule_v3.columns)
    if "event_type" not in columns:
        columns.append("event_type")
    for col in df_schedule_with_downtime.columns:
        if col not in columns:
            columns.append(col)
    df_schedule_with_downtime = df_schedule_with_downtime[columns].reset_index(drop=True)
    df_schedule_with_downtime["day_of_week"] = df_schedule_with_downtime["start_time"].dt.day_name()

    # ── merge + dedup the shared unscheduled queue ──
    df_unscheduled_mo_old = raw_mo
    df_unscheduled_mo_new = pd.concat([df_unscheduled_mo_old, df_unscheduled_mo], axis=0)
    df_unscheduled_mo_new = df_unscheduled_mo_new.drop_duplicates(subset=["mo"]).reset_index(drop=True)
    df_unscheduled_mo_new = df_unscheduled_mo_new[
        ~df_unscheduled_mo_new["mo"].isin(df_schedule_v1["mo"])
    ].reset_index(drop=True)

    # ── remaining capacity per machine ──
    now = pd.Timestamp.now()
    end_of_month = now.to_period("M").to_timestamp("M") + pd.Timedelta(days=1) - pd.Timedelta(seconds=1)
    df_last_end = df_schedule_with_downtime.groupby("machine_id").agg(
        last_scheduled_end=("end_time", "max"),
        location=("location", "first"),
    ).reset_index()
    df_last_end["last_scheduled_end"] = df_last_end["last_scheduled_end"].clip(upper=end_of_month)

    def _calc_downtime_minutes(last_end, location, df_dt, eom):
        dt = df_dt[df_dt["location"] == location].copy()
        dt = dt[(dt["downtime_end"] > last_end) & (dt["downtime_start"] < eom)]
        if dt.empty:
            return 0.0
        dt["overlap_start"] = dt["downtime_start"].clip(lower=last_end)
        dt["overlap_end"] = dt["downtime_end"].clip(upper=eom)
        dt["overlap_min"] = (dt["overlap_end"] - dt["overlap_start"]).dt.total_seconds() / 60.0
        return dt["overlap_min"].clip(lower=0).sum()

    df_last_end["downtime_minutes"] = df_last_end.apply(
        lambda r: _calc_downtime_minutes(r["last_scheduled_end"], r["location"], df_downtime, end_of_month), axis=1
    )
    df_last_end["total_minutes"] = (end_of_month - df_last_end["last_scheduled_end"]).dt.total_seconds() / 60.0
    df_last_end["remaining_days"] = (
        ((df_last_end["total_minutes"] - df_last_end["downtime_minutes"]) / 1440.0).round(1).clip(lower=0)
    )
    df_remaining_capacity = df_last_end[["machine_id", "remaining_days"]].copy()

    # ── merge: in a scoped run, keep every non-set machine's rows untouched ──
    # The scoped pipeline above produced fresh rows ONLY for the set's machines;
    # here we graft them onto the verbatim rows of all other machines, pulled
    # from the current files. This is the "other machines don't move" guarantee.
    if scoped:
        in_set = lambda df: df["machine_id"].astype(str).isin(machine_id_list)  # noqa: E731

        df_final_out = pd.concat(
            [df_schedule_old[~in_set(df_schedule_old)], df_schedule_with_downtime],
            ignore_index=True,
        )

        df_inter_old = _safe_load_csv(token, artifact_dir, "df_schedule_intermediate.csv", context)
        if df_inter_old is not None:
            df_inter_out = pd.concat([df_inter_old[~in_set(df_inter_old)], df_schedule_v1], ignore_index=True)
        else:
            df_inter_out = df_schedule_v1

        df_rem_old = _safe_load_csv(token, artifact_dir, "df_remaining_capacity.csv", context)
        if df_rem_old is not None:
            df_rem_out = pd.concat([df_rem_old[~in_set(df_rem_old)], df_remaining_capacity], ignore_index=True)
        else:
            df_rem_out = df_remaining_capacity
    else:
        df_final_out = df_schedule_with_downtime
        df_inter_out = df_schedule_v1
        df_rem_out = df_remaining_capacity

    # ── back up current outputs, then write ──
    _backup_outputs(token, artifact_dir, context)
    _save_csv(token, artifact_dir, "df_schedule_final.csv", df_final_out, context)
    _save_csv(token, artifact_dir, "df_schedule_intermediate.csv", df_inter_out, context)
    _save_csv(token, artifact_dir, "df_unscheduled_mo.csv", df_unscheduled_mo_new, context)
    _save_csv(token, artifact_dir, "df_remaining_capacity.csv", df_rem_out, context)

    return {
        "status": "ok",
        "site": site,
        "step": step,
        "match_key": STEP_MATCH_KEY[step],
        "set_id": str(set_id) if scoped else None,
        "scoped_machine_count": len(machine_id_list) if scoped else None,
        "matched_mo_count": matched_count,
        "scheduled_rows": int(len(df_final_out)),
        "unscheduled_remaining": int(len(df_unscheduled_mo_new)),
    }


def rollback(site: str, token: str = None, context=None) -> dict:
    """Restore the most recent `<name>.backup` for each output file.

    Single-level undo: reverts to the state captured right before the last
    run_autoschedule() call. Wired by the Task 3 rollback endpoint.
    """
    if site not in SITE_CONFIG:
        raise ValueError(f"unknown site '{site}' (expected one of {list(SITE_CONFIG)})")
    artifact_dir = SITE_CONFIG[site]["artifact_dir"]

    restored, missing = [], []
    for name in OUTPUT_FILES:
        try:
            local = get_artifact_file(token, f"{artifact_dir}/{name}.backup", context)
        except Exception as exc:  # noqa: BLE001 — no backup yet
            print(f"[autoschedule] no backup for {name} ({exc})")
            missing.append(name)
            continue
        upload_artifact_file(token, f"{artifact_dir}/{name}", local, context)
        restored.append(name)

    return {
        "status": "ok" if restored else "nothing_to_restore",
        "site": site,
        "restored": restored,
        "missing": missing,
    }
