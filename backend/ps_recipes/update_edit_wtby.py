import os
import uuid
import warnings

import numpy as np
import pandas as pd

from utils.notebookhelpers.helpers import Helpers

import config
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


class UpdateScheduleModel:

    def load(self, artifacts):
        pass

    def predict(self, model_input, context):
        token = model_input.pop("_rc_token", None) or Helpers.get_user_token(context)

        edited_schedule_path = model_input["edited_schedule_path"]
        downtime_path = model_input["downtime_path"]
        intermediate_path = model_input["intermediate_path"]
        final_path = model_input["final_path"]

        local_edited_schedule_path = get_artifact_file(token, edited_schedule_path, context)
        local_downtime_path = get_artifact_file(token, downtime_path, context)

        df_schedule_edited = pd.read_csv(local_edited_schedule_path)
        df_schedule_edited["start_time"] = pd.to_datetime(df_schedule_edited["start_time"])
        df_schedule_edited["end_time"] = pd.to_datetime(df_schedule_edited["end_time"])

        ############################################################
        # add change over time
        ############################################################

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

        ############################################################
        # add downtime to existing schedule
        # separate weekend and no_weekend shift for waterbury
        # currently it is F/I set (weekend) vs rest (no_weekend)
        ############################################################

        df_downtime_merged = pd.read_csv(local_downtime_path)
        df_downtime_merged["downtime_start"] = pd.to_datetime(df_downtime_merged["downtime_start"])
        df_downtime_merged["downtime_end"] = pd.to_datetime(df_downtime_merged["downtime_end"])

        df_schedule_v3 = df_schedule_v2.copy()
        df_schedule_v3["duration_minutes_total"] = df_schedule_v3.groupby("sku")["duration_minutes"].transform(
            lambda x: x.astype(int).max()
        )

        # assign location by machine_id: F/I machines -> WTBY_WEEKEND, rest -> WTBY_NO_WEEKEND
        df_schedule_v3["location"] = np.where(
            df_schedule_v3["machine_id"].str.contains("F|I"), "WTBY_WEEKEND", "WTBY_NO_WEEKEND"
        )
        df_schedule_v3_weekend = df_schedule_v3[df_schedule_v3["location"] == "WTBY_WEEKEND"].reset_index(drop=True)
        df_schedule_v3_no_weekend = df_schedule_v3[df_schedule_v3["location"] == "WTBY_NO_WEEKEND"].reset_index(
            drop=True
        )

        df_downtime_merged = df_downtime_merged.sort_values(["location", "downtime_start"]).reset_index(drop=True)
        df_downtime_weekend = df_downtime_merged[df_downtime_merged["location"] == "WTBY_WEEKEND"].reset_index(
            drop=True
        )
        df_downtime_no_weekend = df_downtime_merged[df_downtime_merged["location"] == "WTBY_NO_WEEKEND"].reset_index(
            drop=True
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

        def add_downtime_main(df, df_dwontime):
            adjusted_rows = []
            for machine_id, group in df.groupby("machine_id", sort=False):
                prev_end_time = None
                for idx, row in group.iterrows():
                    row = row.copy()
                    original_start = pd.to_datetime(row["start_time"])
                    if prev_end_time is not None and original_start > prev_end_time:
                        row["start_time"] = prev_end_time
                    elif prev_end_time is not None and original_start < prev_end_time:
                        row["start_time"] = prev_end_time
                    split_rows = split_mo_by_downtime(row, df_dwontime)
                    adjusted_rows.extend(split_rows)
                    prev_end_time = split_rows[-1]["end_time"]
            df_schedule_with_downtime = pd.DataFrame(adjusted_rows)
            return df_schedule_with_downtime

        # Process weekend and no_weekend separately, then concat
        df_schedule_with_downtime_weekend = add_downtime_main(df_schedule_v3_weekend, df_downtime_weekend)
        df_schedule_with_downtime_no_weekend = add_downtime_main(df_schedule_v3_no_weekend, df_downtime_no_weekend)
        df_schedule_with_downtime = pd.concat([df_schedule_with_downtime_weekend, df_schedule_with_downtime_no_weekend])
        df_schedule_with_downtime = df_schedule_with_downtime.reset_index(drop=True)

        columns = list(df_schedule_v3.columns)
        if "event_type" not in columns:
            columns.append("event_type")
        for col in df_schedule_with_downtime.columns:
            if col not in columns:
                columns.append(col)
        df_schedule_with_downtime = df_schedule_with_downtime[columns]

        df_schedule_with_downtime.reset_index(drop=True, inplace=True)
        df_schedule_with_downtime["day_of_week"] = df_schedule_with_downtime["start_time"].dt.day_name()
        df_schedule_final = df_schedule_with_downtime.copy()
        df_schedule_final["location"] = "WTBY"

        ############################################################
        # save intermediate schedule
        ############################################################

        unique_name = f"{uuid.uuid4().hex}.csv"
        local_intermediate_path = os.path.join(config.TEMP_DIR, unique_name)
        df_schedule_edited.to_csv(local_intermediate_path, index=False)

        success = upload_artifact_file(token, intermediate_path, local_intermediate_path, context)
        if not success:
            raise RuntimeError("Failed to upload intermediate file to artifact")

        ############################################################
        # save final schedule
        ############################################################

        unique_name = f"{uuid.uuid4().hex}.csv"
        local_final_path = os.path.join(config.TEMP_DIR, unique_name)
        df_schedule_final.to_csv(local_final_path, index=False)

        success = upload_artifact_file(token, final_path, local_final_path, context)
        if not success:
            raise RuntimeError("Failed to upload final file to artifact")

        return {
            "status": "success",
            "file_path": final_path,
            "rows_modified": len(df_schedule_final),
            "columns": list(df_schedule_final.columns),
        }
