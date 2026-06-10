import os
import uuid
import warnings

import pandas as pd

from utils.notebookhelpers.helpers import Helpers

import config
from ps_recipes.multi_user_merge import (
    apply_reprint_to_mo_status,
    build_conflict_response,
    derive_shared_queue,
    filter_edited_to_my_machines,
    find_mo_conflicts,
    merge_with_other_planners,
    safe_download_csv,
    stamp_manual_log,
)
from services.artifact_client import get_artifact_file, upload_artifact_file


warnings.filterwarnings(action="ignore")
pd.set_option("display.max_columns", 500)


def get_data_summary(df: pd.DataFrame):
    data_summary = df.dtypes.to_frame("dtypes")
    data_summary["non_null"] = df.count()
    data_summary["unique_values"] = df.apply(lambda srs: len(srs.unique()))
    data_summary["first_row"] = df.iloc[0]
    data_summary["last_row"] = df.iloc[-1]
    return data_summary


# ─── Changeover + downtime expansion ────────────────────────────────────────
#
# Pulled out of the request handler so we can call it on either the full edited
# table (legacy single-user path) or only the caller's machines (multi-user).
# The function does NOT mutate `df_schedule_edited`.

def _expand_changeover_and_downtime(
    df_schedule_edited: pd.DataFrame, local_downtime_path: str
) -> pd.DataFrame:
    CHANGEOVER_STYLE_TIME = 240
    CHANGEOVER_COLOR_TIME = 240
    CHANGEOVER_SIZE_TIME = 240

    def get_changeover_type(prev_row, curr_row):
        if prev_row["sku"] == curr_row["sku"]:
            return None, 0

        style_changed = prev_row["style"] != curr_row["style"]
        size_changed = prev_row["sku"] != curr_row["sku"]
        color_changed = prev_row["style_color"] != curr_row["style_color"]

        if style_changed:
            return "changeover_style", CHANGEOVER_STYLE_TIME
        elif size_changed and color_changed:
            return "changeover_color", CHANGEOVER_COLOR_TIME
        elif size_changed:
            return "changeover_size", CHANGEOVER_SIZE_TIME
        else:
            return None, 0

    schedule_rows = []
    for machine_id, group in df_schedule_edited.groupby("machine_id", sort=False):
        group_sorted = group.sort_values("seq").reset_index(drop=True)
        prev_row = None
        time_shift = pd.Timedelta(0)
        for idx, row in group_sorted.iterrows():
            r = row.copy()
            if prev_row is not None:
                changeover_type, changeover_minutes = get_changeover_type(prev_row, r)
                if changeover_type is not None:
                    changeover_start = prev_row["end_time"] + time_shift
                    changeover_end = changeover_start + pd.Timedelta(minutes=changeover_minutes)
                    changeover_row = r.copy()
                    changeover_row["start_time"] = changeover_start
                    changeover_row["end_time"] = changeover_end
                    changeover_row["duration_minutes"] = changeover_minutes
                    changeover_row["event_type"] = changeover_type
                    schedule_rows.append(changeover_row)
                    r["start_time"] = changeover_end
                    r["end_time"] = r["start_time"] + pd.Timedelta(minutes=row["duration_minutes"])
                    time_shift = changeover_end - row["end_time"] + pd.Timedelta(minutes=row["duration_minutes"])
                else:
                    r["start_time"] = prev_row["end_time"] + time_shift
                    r["end_time"] = r["start_time"] + pd.Timedelta(minutes=row["duration_minutes"])
                    time_shift = pd.Timedelta(0)
            else:
                r["start_time"] = r["start_time"]
                r["end_time"] = r["end_time"]
                r["event_type"] = "run"
            if "event_type" not in r or pd.isnull(r.get("event_type", None)):
                r["event_type"] = "run"
            schedule_rows.append(r)
            prev_row = r

    df_schedule_v2 = pd.DataFrame(schedule_rows).reset_index(drop=True)
    df_schedule_v2 = df_schedule_v2.sort_values(["machine_id", "seq", "start_time"]).reset_index(drop=True)

    df_downtime_merged = pd.read_csv(local_downtime_path)
    df_downtime_merged["downtime_start"] = pd.to_datetime(df_downtime_merged["downtime_start"])
    df_downtime_merged["downtime_end"] = pd.to_datetime(df_downtime_merged["downtime_end"])

    df_schedule_v3 = df_schedule_v2.copy()
    df_schedule_v3["duration_minutes_total"] = df_schedule_v3.groupby("sku")["duration_minutes"].transform(
        lambda x: x.astype(int).max()
    )

    def find_next_downtime(start_time, location, df_downtime):
        mask = (df_downtime["location"] == location) & (df_downtime["downtime_end"] > start_time)
        if not mask.any():
            return None
        next_dt_row = df_downtime[mask].sort_values("downtime_start").iloc[0]
        return next_dt_row

    def split_mo_by_downtime(row, df_downtime):
        mo_result = []
        mo_start = pd.to_datetime(row["start_time"])
        full_duration = int(row["duration_minutes"])
        location = row.get("location", None)
        if pd.isnull(location):
            location = "NFLD"

        mo_fields = row.to_dict()
        remain_minutes = full_duration
        in_time = mo_start

        while remain_minutes > 0:
            next_dt = find_next_downtime(in_time, location, df_downtime)
            if next_dt is None or pd.to_datetime(next_dt["downtime_start"]) >= (
                in_time + pd.Timedelta(minutes=remain_minutes)
            ):
                seg_end = in_time + pd.Timedelta(minutes=remain_minutes)
                seg_minutes = remain_minutes
                seg = mo_fields.copy()
                seg["start_time"] = in_time
                seg["end_time"] = seg_end
                seg["duration_minutes"] = seg_minutes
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
                    downtime_seg["duration_minutes"] = int(
                        (dt_end - max(in_time, dt_start)).total_seconds() // 60
                    )
                    downtime_seg["event_type"] = "downtime"
                    mo_result.append(downtime_seg)
                    in_time = dt_end
        return mo_result

    adjusted_rows = []
    df_downtime_merged = df_downtime_merged.sort_values(["location", "downtime_start"]).reset_index(drop=True)

    for machine_id, group in df_schedule_v3.groupby("machine_id", sort=False):
        prev_end_time = None
        for idx, row in group.iterrows():
            row = row.copy()
            original_start = pd.to_datetime(row["start_time"])
            if prev_end_time is not None and original_start > prev_end_time:
                row["start_time"] = prev_end_time
            elif prev_end_time is not None and original_start < prev_end_time:
                row["start_time"] = prev_end_time
            split_rows = split_mo_by_downtime(row, df_downtime_merged)
            adjusted_rows.extend(split_rows)
            prev_end_time = split_rows[-1]["end_time"]

    df_schedule_with_downtime = pd.DataFrame(adjusted_rows)

    columns = list(df_schedule_v3.columns)
    if "event_type" not in columns:
        columns.append("event_type")
    for col in df_schedule_with_downtime.columns:
        if col not in columns:
            columns.append(col)
    df_schedule_with_downtime = df_schedule_with_downtime[columns]

    df_schedule_with_downtime.reset_index(drop=True, inplace=True)
    df_schedule_with_downtime["day_of_week"] = df_schedule_with_downtime["start_time"].dt.day_name()
    return df_schedule_with_downtime


def _upload_dataframe(df: pd.DataFrame, artifact_path: str, token: str, context) -> None:
    unique_name = f"{uuid.uuid4().hex}.csv"
    local_path = os.path.join(config.TEMP_DIR, unique_name)
    df.to_csv(local_path, index=False)
    if not upload_artifact_file(token, artifact_path, local_path, context):
        raise RuntimeError(f"Failed to upload file to artifact: {artifact_path}")


class UpdateScheduleModel:

    def load(self, artifacts):
        pass

    def predict(self, model_input, context):
        token = model_input.pop("_rc_token", None) or Helpers.get_user_token(context)

        edited_schedule_path = model_input["edited_schedule_path"]
        downtime_path = model_input["downtime_path"]
        intermediate_path = model_input["intermediate_path"]
        final_path = model_input["final_path"]
        # Multi-user fields (Phase 4). machine_id_list empty → legacy single-user path.
        machine_id_list = model_input.get("machine_id_list") or []
        unscheduled_mos_path = model_input.get("unscheduled_mos_path")
        schedule_person = model_input.get("schedule_person")
        # BUG-009: MOs moved across machines this finalize → flip is_printed=0 in mo_status.
        mo_status_path = model_input.get("mo_status_path")
        reprint_mos = model_input.get("reprint_mos") or []

        local_edited_schedule_path = get_artifact_file(token, edited_schedule_path, context)
        local_downtime_path = get_artifact_file(token, downtime_path, context)

        df_schedule_edited = pd.read_csv(local_edited_schedule_path)
        df_schedule_edited["start_time"] = pd.to_datetime(df_schedule_edited["start_time"])
        df_schedule_edited["end_time"] = pd.to_datetime(df_schedule_edited["end_time"])

        # ──────────────────────────────────────────────────────────────────
        # Legacy single-user path: original behaviour, overwrites the whole site.
        # Triggered when the caller did not send machine_id_list.
        # ──────────────────────────────────────────────────────────────────
        if not machine_id_list:
            df_schedule_with_downtime = _expand_changeover_and_downtime(
                df_schedule_edited, local_downtime_path
            )
            _upload_dataframe(df_schedule_edited, intermediate_path, token, context)
            _upload_dataframe(df_schedule_with_downtime, final_path, token, context)
            reprinted = apply_reprint_to_mo_status(token, mo_status_path, reprint_mos, context)
            if reprinted:
                print(f"[update_edit_nfld] reprint: is_printed=0 for {reprinted} MO(s)")
            return {
                "status": "success",
                "file_path": final_path,
                "rows_modified": len(df_schedule_with_downtime),
                "columns": list(df_schedule_with_downtime.columns),
            }

        # ──────────────────────────────────────────────────────────────────
        # Multi-user path: filter, conflict-check, merge, derive shared queue.
        # ──────────────────────────────────────────────────────────────────
        df_edited_mine = filter_edited_to_my_machines(df_schedule_edited, machine_id_list)

        # Conflict check against the current authoritative final.csv.
        df_final_current = safe_download_csv(token, final_path, context)
        conflicts = find_mo_conflicts(df_edited_mine, df_final_current, machine_id_list)
        if conflicts:
            # Crucially: do NOT write anything. The caller is asked to resolve the
            # duplicates and finalize again.
            return build_conflict_response(conflicts)

        # Schedule-log trail: stamp manual + person + Vermont time on MOs the
        # planner newly placed/moved this finalize; unchanged MOs keep their log.
        df_edited_mine = stamp_manual_log(df_edited_mine, df_final_current, schedule_person)

        # Apply changeover + downtime to caller's machines only.
        df_schedule_with_downtime_mine = _expand_changeover_and_downtime(
            df_edited_mine, local_downtime_path
        )

        # Merge: keep other planners' machines as-is in final + intermediate.
        df_intermediate_current = safe_download_csv(token, intermediate_path, context)
        df_final_new = merge_with_other_planners(
            df_schedule_with_downtime_mine, df_final_current, machine_id_list
        )
        df_intermediate_new = merge_with_other_planners(
            df_edited_mine, df_intermediate_current, machine_id_list
        )

        _upload_dataframe(df_intermediate_new, intermediate_path, token, context)
        _upload_dataframe(df_final_new, final_path, token, context)

        # Derive the shared unscheduled queue from machine deltas, never from a
        # per-planner draft. See plan §6.2 step 6 + §9.6.
        if unscheduled_mos_path:
            df_unscheduled_current = safe_download_csv(token, unscheduled_mos_path, context)
            df_unscheduled_new = derive_shared_queue(
                df_unscheduled_current,
                df_final_current,
                df_edited_mine,
                machine_id_list,
            )
            _upload_dataframe(df_unscheduled_new, unscheduled_mos_path, token, context)

        reprinted = apply_reprint_to_mo_status(token, mo_status_path, reprint_mos, context)
        if reprinted:
            print(f"[update_edit_nfld] reprint: is_printed=0 for {reprinted} MO(s)")

        return {
            "status": "success",
            "file_path": final_path,
            "rows_modified": len(df_final_new),
            "columns": list(df_final_new.columns),
            "machines_updated": len(machine_id_list),
        }
