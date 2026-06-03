"""In-memory MO claim service for Layer 3 multi-user coordination.

Phase A implementation: a thread-safe in-process dict. Claims are ephemeral —
they're a fast overlay on top of the 5-min middleware sync, NOT a replacement
for it. See 2026-05-28-cabot-atomic-claims-layer3-design.md.

Trade-offs of in-memory storage:
  - Lost on backend restart (acceptable for dev; 30-min TTL bounds the impact)
  - Single-worker only (single asyncio loop serializes writes via the Lock)
Phase B will swap this for inbound.mo_claims in SQL Server, behind the same
interface.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Iterable, List, Literal, Optional, Tuple

log = logging.getLogger(__name__)

# Default time-to-live for an unattended claim. Heartbeats extend it.
DEFAULT_TTL = timedelta(minutes=30)

# Identities that are allowed to acquire claims. "other" (supervisor) is read-only.
_ALLOWED_PLANNERS = frozenset({"kari", "mark"})


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class ClaimRecord:
    mo_id: str
    claimed_by: str
    machine_id: str
    facility: str
    claimed_at: datetime
    expires_at: datetime
    last_heartbeat: datetime

    def is_expired(self, now: Optional[datetime] = None) -> bool:
        return self.expires_at < (now or _utcnow())

    def to_dict(self) -> dict:
        return {
            "mo_id": self.mo_id,
            "claimed_by": self.claimed_by,
            "machine_id": self.machine_id,
            "facility": self.facility,
            "claimed_at": self.claimed_at.isoformat().replace("+00:00", "Z"),
            "expires_at": self.expires_at.isoformat().replace("+00:00", "Z"),
        }


@dataclass
class AcquireOk:
    status: Literal["acquired", "refreshed"]
    record: ClaimRecord


@dataclass
class AcquireConflict:
    status: Literal["conflict"]
    existing: ClaimRecord


AcquireResult = AcquireOk | AcquireConflict


class IdentityError(ValueError):
    """Raised when a non-scheduler ('other' or unknown) tries to write a claim."""


class ClaimService:
    """Module-scoped singleton. Use `get_claim_service()`."""

    def __init__(self, ttl: timedelta = DEFAULT_TTL) -> None:
        self._claims: dict[str, ClaimRecord] = {}
        self._lock = asyncio.Lock()
        self._ttl = ttl

    # ───── single-MO operations ─────

    async def acquire(
        self, mo_id: str, planner_id: str, machine_id: str, facility: str
    ) -> AcquireResult:
        if planner_id not in _ALLOWED_PLANNERS:
            raise IdentityError(
                f"planner_id={planner_id!r} cannot acquire claims (read-only role)"
            )
        async with self._lock:
            now = _utcnow()
            existing = self._claims.get(mo_id)

            # Existing claim by another planner that is still alive → conflict.
            if existing and not existing.is_expired(now) and existing.claimed_by != planner_id:
                log.info(
                    "claim.conflict mo=%s requested_by=%s held_by=%s",
                    mo_id,
                    planner_id,
                    existing.claimed_by,
                )
                return AcquireConflict(status="conflict", existing=existing)

            # Same planner re-acquiring (e.g., moving between own machines) → refresh.
            if existing and not existing.is_expired(now) and existing.claimed_by == planner_id:
                existing.machine_id = machine_id
                existing.expires_at = now + self._ttl
                existing.last_heartbeat = now
                log.info(
                    "claim.refreshed mo=%s planner=%s machine=%s", mo_id, planner_id, machine_id
                )
                return AcquireOk(status="refreshed", record=existing)

            # No claim, or it's expired → write a fresh one.
            record = ClaimRecord(
                mo_id=mo_id,
                claimed_by=planner_id,
                machine_id=machine_id,
                facility=facility,
                claimed_at=now,
                expires_at=now + self._ttl,
                last_heartbeat=now,
            )
            self._claims[mo_id] = record
            log.info(
                "claim.acquired mo=%s planner=%s machine=%s facility=%s",
                mo_id,
                planner_id,
                machine_id,
                facility,
            )
            return AcquireOk(status="acquired", record=record)

    async def release(self, mo_id: str, planner_id: str) -> Tuple[Literal["released", "not_found", "forbidden"], Optional[ClaimRecord]]:
        async with self._lock:
            existing = self._claims.get(mo_id)
            if existing is None or existing.is_expired():
                return "not_found", None
            if existing.claimed_by != planner_id:
                return "forbidden", existing
            del self._claims[mo_id]
            log.info("claim.released mo=%s planner=%s", mo_id, planner_id)
            return "released", existing

    async def heartbeat(self, mo_id: str, planner_id: str) -> Tuple[Literal["refreshed", "not_found", "forbidden"], Optional[ClaimRecord]]:
        async with self._lock:
            existing = self._claims.get(mo_id)
            if existing is None or existing.is_expired():
                return "not_found", None
            if existing.claimed_by != planner_id:
                return "forbidden", existing
            now = _utcnow()
            existing.expires_at = now + self._ttl
            existing.last_heartbeat = now
            return "refreshed", existing

    # ───── read ─────

    async def list_active(self, facility: Optional[str] = None) -> List[ClaimRecord]:
        async with self._lock:
            now = _utcnow()
            # Opportunistically prune expired entries during reads.
            expired_keys = [mo_id for mo_id, c in self._claims.items() if c.is_expired(now)]
            for k in expired_keys:
                del self._claims[k]
            records = list(self._claims.values())
            if facility is not None:
                records = [r for r in records if r.facility == facility]
            return records

    # ───── batch operations ─────

    async def batch_acquire(
        self,
        items: Iterable[Tuple[str, str]],  # (mo_id, machine_id)
        planner_id: str,
        facility: str,
    ) -> Tuple[List[ClaimRecord], List[ClaimRecord]]:
        """Returns (acquired_records, conflicting_existing_records).

        Best-effort: every item is attempted independently. Unlike a SQL
        transaction, partial success is allowed — caller surfaces conflicts.
        """
        acquired: List[ClaimRecord] = []
        conflicts: List[ClaimRecord] = []
        for mo_id, machine_id in items:
            result = await self.acquire(mo_id, planner_id, machine_id, facility)
            if isinstance(result, AcquireOk):
                acquired.append(result.record)
            else:
                conflicts.append(result.existing)
        return acquired, conflicts

    async def batch_release(
        self, mo_ids: Iterable[str], planner_id: str
    ) -> Tuple[List[str], List[Tuple[str, str]]]:
        """Returns (released_mo_ids, skipped[(mo_id, reason)])."""
        released: List[str] = []
        skipped: List[Tuple[str, str]] = []
        for mo_id in mo_ids:
            status, _ = await self.release(mo_id, planner_id)
            if status == "released":
                released.append(mo_id)
            else:
                skipped.append((mo_id, status))
        return released, skipped

    async def release_all(self, planner_id: str, facility: Optional[str] = None) -> int:
        async with self._lock:
            to_delete = [
                mo_id
                for mo_id, c in self._claims.items()
                if c.claimed_by == planner_id
                and (facility is None or c.facility == facility)
            ]
            for k in to_delete:
                del self._claims[k]
            if to_delete:
                log.info(
                    "claim.release_all planner=%s facility=%s count=%d",
                    planner_id,
                    facility or "*",
                    len(to_delete),
                )
            return len(to_delete)

    async def release_for_finalized_mos(
        self, planner_id: str, mo_ids: Iterable[str]
    ) -> int:
        """Called by the finalize endpoint after a successful schedule write.
        Best-effort — failures should not block the finalize response."""
        released, _ = await self.batch_release(mo_ids, planner_id)
        return len(released)


# ───── module singleton ─────

_service: Optional[ClaimService] = None


def get_claim_service() -> ClaimService:
    global _service
    if _service is None:
        _service = ClaimService()
    return _service


def reset_claim_service_for_tests() -> None:
    """Used by unit tests / dev scripts to start from a clean state."""
    global _service
    _service = None
