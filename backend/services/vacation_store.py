"""Shared vacation state — persisted so it's visible to BOTH planners.

Vacation can't live in the browser's localStorage: Kari declaring her vacation
on her machine must grant Mark edit rights on his. So the record is stored
server-side (one shared `vacation.json`) and both browsers poll it.

A vacation record is `{person, start_date, end_date}` (dates inclusive,
YYYY-MM-DD). At most one active record per person — POSTing again replaces it.

Storage goes through the same artifact_client the schedule recipes use:
  - LOCAL_MODE=1  → data/vacation.json
  - platform      → the `vacation.json` artifact

The backend only persists; whether a record is *currently* active (today in
range) and the resulting permission grant is computed on the frontend, which
already owns the planner→machine ownership rules.
"""

import json
import os
import tempfile

from services.artifact_client import get_artifact_file, upload_artifact_file

VACATION_FILE = "vacation.json"
VALID_PEOPLE = {"kari", "mark"}


def _read_raw(token, context):
    """Return the stored list of vacation records, or [] if none/unreadable."""
    try:
        local = get_artifact_file(token, VACATION_FILE, context)
    except Exception:
        # First run — the file doesn't exist yet.
        return []
    try:
        with open(local) as f:
            data = json.load(f)
    except Exception:
        return []
    # Tolerate both a bare list and a {"vacations": [...]} envelope.
    if isinstance(data, dict):
        data = data.get("vacations", [])
    return data if isinstance(data, list) else []


def _write_raw(records, token, context):
    fd, tmp = tempfile.mkstemp(suffix=".json")
    os.close(fd)
    try:
        with open(tmp, "w") as f:
            json.dump(records, f)
        upload_artifact_file(token, VACATION_FILE, tmp, context)
    finally:
        try:
            os.remove(tmp)
        except OSError:
            pass


def list_vacations(token=None, context=None) -> dict:
    return {"vacations": _read_raw(token, context)}


def set_vacation(person, start_date, end_date, token=None, context=None) -> dict:
    person = (person or "").strip().lower()
    if person not in VALID_PEOPLE:
        raise ValueError(f"person must be one of {sorted(VALID_PEOPLE)}")
    if not start_date or not end_date:
        raise ValueError("start_date and end_date are required")
    # Replace any existing record for this person — one active vacation each.
    records = [r for r in _read_raw(token, context) if str(r.get("person", "")).lower() != person]
    records.append({"person": person, "start_date": start_date, "end_date": end_date})
    _write_raw(records, token, context)
    return {"vacations": records}


def clear_vacation(person, token=None, context=None) -> dict:
    person = (person or "").strip().lower()
    records = [r for r in _read_raw(token, context) if str(r.get("person", "")).lower() != person]
    _write_raw(records, token, context)
    return {"vacations": records}
