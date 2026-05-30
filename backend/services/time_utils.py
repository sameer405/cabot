"""Shared time helpers.

The customer's mill is in Vermont, so all schedule-log timestamps are stamped
in Vermont local time (US Eastern, `America/New_York`, DST handled automatically)
to keep the factory's records unambiguous and consistent.
"""

from zoneinfo import ZoneInfo

import pandas as pd

VERMONT_TZ = ZoneInfo("America/New_York")

SCHEDULE_TIME_FORMAT = "%Y-%m-%d %H:%M:%S"


def vermont_now_str() -> str:
    """Current Vermont (US Eastern) time as 'YYYY-MM-DD HH:MM:SS'."""
    return pd.Timestamp.now(tz=VERMONT_TZ).strftime(SCHEDULE_TIME_FORMAT)
