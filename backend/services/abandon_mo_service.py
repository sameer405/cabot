"""Insert abandoned MOs into rapid_canvas.inbound.abandoned_mo.

Target schema (rapid_canvas.inbound.abandoned_mo):
    mo               bigint
    sku              varchar(256)
    style_color      varchar(256)
    style_size       varchar(256)
    style            varchar(256)
    product_family   varchar(256)
    run_time         int
    ordered_qty      bigint
    program          float
    location         varchar(256)
    config_id        varchar(256)
    legacy_id        varchar(256)
    batch            float
    priority         int
    abandoned_time   datetime
    abandoned_reason varchar(256)
    abandoned_by     varchar(256)

Only a subset is required for the "Abandon MO(s)" action: mo, abandoned_time,
abandoned_reason, abandoned_by. The rest stay NULL unless the caller sends
per-MO metadata alongside.

DB access is done via the shared db_setup module (created from the
rc-fastapi-sqldb skill): get_session() + the AbandonedMO ORM model.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any, Iterable

from sqlalchemy import insert

from db_setup import AbandonedMO, get_session

log = logging.getLogger(__name__)

_KNOWN_COLUMNS: tuple[str, ...] = tuple(c.name for c in AbandonedMO.__table__.columns)

# mo is bigint — strip the "MO" prefix the frontend uses (e.g. "MO3441162").
_MO_NUM_RE = re.compile(r"(\d+)")


def _to_mo_bigint(mo_value: Any) -> int:
    """Accept ints or strings like 'MO3441162' and return 3441162 as int."""
    if isinstance(mo_value, int):
        return mo_value
    if mo_value is None:
        raise ValueError("mo value is required")
    s = str(mo_value).strip()
    match = _MO_NUM_RE.search(s)
    if not match:
        raise ValueError(f"Could not parse MO number from {mo_value!r}")
    return int(match.group(1))


def _build_row(
    mo_value: Any,
    reason: str,
    abandoned_by: str,
    abandoned_time: datetime,
    extra: dict[str, Any] | None,
) -> dict[str, Any]:
    row: dict[str, Any] = {
        "mo": _to_mo_bigint(mo_value),
        "abandoned_time": abandoned_time,
        "abandoned_reason": reason,
        "abandoned_by": abandoned_by,
    }
    if extra:
        for key, value in extra.items():
            if key in _KNOWN_COLUMNS and key not in row:
                row[key] = value
    return row


def abandon_mos(
    mo_numbers: Iterable[Any],
    reason: str,
    abandoned_by: str,
    mo_metadata: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Insert one row per MO into inbound.abandoned_mo.

    Args:
        mo_numbers: list of MO identifiers (ints or strings like 'MO3441162').
        reason:     human-readable reason entered by the user.
        abandoned_by: user identity (email / display name).
        mo_metadata: optional per-MO extra columns, aligned to mo_numbers
                     by index. Keys outside the known schema are dropped.

    Returns:
        {"inserted": N, "abandoned_time": iso, "mos": [parsed ints]}
    """
    reason = (reason or "").strip()
    abandoned_by = (abandoned_by or "").strip()
    if not reason:
        raise ValueError("reason is required")
    if not abandoned_by:
        raise ValueError("abandoned_by is required")

    mo_list = list(mo_numbers or [])
    if not mo_list:
        raise ValueError("mo_numbers must contain at least one MO")

    metadata = list(mo_metadata or [])

    # SQL Server `datetime` can't hold timezone info — strip tzinfo after
    # computing UTC so we still log an accurate iso string but the DB value
    # stays naive and compatible with the column type.
    now_aware = datetime.now(timezone.utc)
    now = now_aware.replace(tzinfo=None)
    rows: list[dict[str, Any]] = []
    parsed: list[int] = []
    for idx, mo_value in enumerate(mo_list):
        extra = metadata[idx] if idx < len(metadata) and isinstance(metadata[idx], dict) else None
        row = _build_row(mo_value, reason, abandoned_by, now, extra)
        rows.append(row)
        parsed.append(row["mo"])

    try:
        with get_session() as session:
            session.execute(insert(AbandonedMO), rows)
            session.commit()
    except Exception:
        log.exception("Failed to insert abandoned MOs (%d rows)", len(rows))
        raise

    log.info("Inserted %d abandoned MO rows by %s", len(rows), abandoned_by)
    return {
        "inserted": len(rows),
        "abandoned_time": now_aware.isoformat(),
        "mos": parsed,
    }
