"""BUG-009 backend: is_printed flip in mo_status_1.csv on cross-machine move.

Covers ps_recipes.multi_user_merge.apply_reprint_to_mo_status and _normalize_mo.
Artifact IO is fully mocked — no platform connectivity and no touching of the
real data/ folder. Run from the backend dir:

    ./.venv/bin/python -m pytest tests/test_reprint_mo_status.py -v
"""

import os
import sys

import pandas as pd
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from ps_recipes import multi_user_merge as mum  # noqa: E402


# ── _normalize_mo ───────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("3457076", "3457076"),       # plain string
        ("3457076.0", "3457076"),     # pandas float-string
        (3457076, "3457076"),         # int
        (3457076.0, "3457076"),       # float
        ("  3457076  ", "3457076"),   # whitespace
        ("3457076.00", "3457076"),    # trailing run of zeros stripped (matches frontend)
        ("3457076.5", "3457076.5"),   # non-zero decimal left intact
    ],
)
def test_normalize_mo(raw, expected):
    assert mum._normalize_mo(raw) == expected


# ── apply_reprint_to_mo_status ──────────────────────────────────────────────


@pytest.fixture
def status_df():
    # is_printed stored as the float-string the ERP emits ("1.0").
    return pd.DataFrame(
        {
            "mo": ["3457076", "3457076.0", "3460001", "3460002", "9999999"],
            "is_printed": ["1.0", "1.0", "1.0", "1.0", "1.0"],
            "m3_status": [60, 60, 20, 20, 60],
        }
    )


@pytest.fixture
def capture_upload(monkeypatch, status_df):
    """Mock download to return status_df and capture whatever gets uploaded."""
    captured = {}

    def fake_download(token, path, context):
        return status_df.copy()

    def fake_upload(token, artifact_path, local_path, context):
        captured["path"] = artifact_path
        captured["df"] = pd.read_csv(local_path)
        return True

    monkeypatch.setattr(mum, "safe_download_csv", fake_download)
    monkeypatch.setattr(mum, "upload_artifact_file", fake_upload)
    return captured


def test_flips_only_targeted_mos(capture_upload):
    # Frontend sends MO numbers (one per MO); 3457076 has two rows in the status
    # table (plain + float-string) — both must flip. Untargeted MOs stay printed.
    flipped = mum.apply_reprint_to_mo_status(
        "tok", "current_schedule_waterbury/mo_status_1.csv", ["3457076", "3460001"], context=None
    )
    assert flipped == 3  # two 3457076 rows + one 3460001
    out = capture_upload["df"]

    def norm(v):
        s = str(v).strip()
        return s[:-2] if s.endswith(".0") else s

    printed = {row["mo"]: norm(row["is_printed"]) for _, row in out.iterrows()}
    assert printed[3457076] == "0"   # flipped (both rows -> 0)
    assert printed[3460001] == "0"   # flipped
    assert printed[3460002] == "1"   # untouched
    assert printed[9999999] == "1"   # untouched
    assert capture_upload["path"] == "current_schedule_waterbury/mo_status_1.csv"


def test_handles_float_string_and_int_targets(capture_upload):
    # Targets may arrive as int or "x.0" — normalization must still match.
    flipped = mum.apply_reprint_to_mo_status(
        "tok", "p/mo_status_1.csv", [3460001, "3460002.0"], context=None
    )
    assert flipped == 1 + 1


def test_noop_when_no_reprint_mos(monkeypatch):
    # Empty list / missing path must not download or upload anything.
    called = {"download": False, "upload": False}
    monkeypatch.setattr(mum, "safe_download_csv", lambda *a, **k: called.__setitem__("download", True))
    monkeypatch.setattr(mum, "upload_artifact_file", lambda *a, **k: called.__setitem__("upload", True))
    assert mum.apply_reprint_to_mo_status("tok", "p/mo_status_1.csv", [], context=None) == 0
    assert mum.apply_reprint_to_mo_status("tok", None, ["3457076"], context=None) == 0
    assert called == {"download": False, "upload": False}


def test_noop_when_no_match(capture_upload):
    # A target not present in the table flips nothing and uploads nothing.
    flipped = mum.apply_reprint_to_mo_status("tok", "p/mo_status_1.csv", ["1111111"], context=None)
    assert flipped == 0
    assert "df" not in capture_upload  # upload never called


def test_missing_is_printed_column_is_safe(monkeypatch):
    monkeypatch.setattr(
        mum, "safe_download_csv", lambda *a, **k: pd.DataFrame({"mo": ["3457076"]})
    )
    uploaded = {"called": False}
    monkeypatch.setattr(mum, "upload_artifact_file", lambda *a, **k: uploaded.__setitem__("called", True))
    assert mum.apply_reprint_to_mo_status("tok", "p/mo_status_1.csv", ["3457076"], context=None) == 0
    assert uploaded["called"] is False


def test_missing_file_is_safe(monkeypatch):
    # safe_download_csv returns None when the artifact is absent/unreadable.
    monkeypatch.setattr(mum, "safe_download_csv", lambda *a, **k: None)
    monkeypatch.setattr(mum, "upload_artifact_file", lambda *a, **k: pytest.fail("should not upload"))
    assert mum.apply_reprint_to_mo_status("tok", "p/mo_status_1.csv", ["3457076"], context=None) == 0


def test_upload_failure_returns_zero(monkeypatch, status_df):
    monkeypatch.setattr(mum, "safe_download_csv", lambda *a, **k: status_df.copy())
    monkeypatch.setattr(mum, "upload_artifact_file", lambda *a, **k: False)
    # Rows match, but the upload fails → reports 0 flipped (best-effort, never raises).
    assert mum.apply_reprint_to_mo_status("tok", "p/mo_status_1.csv", ["3457076"], context=None) == 0
