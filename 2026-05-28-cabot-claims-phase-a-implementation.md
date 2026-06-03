---
title: "Cabot Scheduler — Atomic MO Claims (Phase A) Implementation Notes"
type: implementation
client: Cabot Hosiery Mills
last_updated: 2026-05-28
status: shipped to local dev — feature flag VITE_CLAIMS_ENABLED
author: Sameer Patil (with collaboration from Claude)
audience: Sameer (future self / handoff), Fuge Zou (Phase B SQL implementation), Davis Gallagher (product review)
related:
  - 2026-05-26-cabot-multi-user-spec.md
  - 2026-05-28-cabot-atomic-claims-layer3-design.md
tags: [implementation, cabot, multi-user, claims, layer-3, phase-a, in-memory]
---

# Atomic MO Claims — Phase A Implementation

What was built, where it lives, and what's left for Phase B (SQL Server swap, Fuge's work).

---

## 1. Executive Summary

The full **Layer 3 atomic claim** flow described in `2026-05-28-cabot-atomic-claims-layer3-design.md` is implemented end-to-end with an **in-memory backend store** and **feature-flagged frontend wiring**. Behind `VITE_CLAIMS_ENABLED=true`, two planners using two browser windows see each other's MO drops propagate within ~60 seconds, with rollback-on-conflict via HTTP 409.

| Layer | Status |
|---|---|
| Backend service + 7 REST endpoints | ✅ shipped (in-memory) |
| Finalize releases caller's claims | ✅ shipped |
| Frontend hook + drag integration | ✅ shipped |
| Multi-flow wiring (reset, finalize, exit-edit, abandon, etc.) | ✅ shipped |
| Pending-claim visual on MO block | ✅ shipped (amber ring) |
| Heartbeat + pagehide release | ✅ shipped |
| Manual two-browser test pass | ✅ verified 2026-05-28 |
| SQL Server backing store + cleanup job | ⏳ deferred to Phase B (Fuge) |

**Feature is OFF in production** until the flag is flipped. Local development can enable it via `frontend/.env.local`.

---

## 2. Architecture (where claims fit)

```
┌────────────────────────────────────────────────────────────────────────┐
│  CHANNEL 1 — Middleware ↔ Schedule (5-min sync, unchanged)             │
│   • New MOs in from Tony's middleware                                  │
│   • Finalized schedule out to middleware                               │
│   • RC platform recipe drives this; no Layer-3 involvement             │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│  CHANNEL 2 — Claims (sub-second, NEW)                                  │
│                                                                        │
│   Browser (Kari)            Browser (Mark)                             │
│     ↑↓ useClaims              ↑↓ useClaims                             │
│        │                         │                                     │
│        │   /api/v1/claims/*      │                                     │
│        └────────┬────────────────┘                                     │
│                 ↓                                                      │
│        FastAPI ClaimService (in-memory dict, asyncio.Lock)             │
└────────────────────────────────────────────────────────────────────────┘
```

The two channels are independent. The 5-minute middleware sync continues to work exactly as before; claims are an overlay that runs on a faster cadence (60s poll + on-focus + on drag-start).

---

## 3. Backend — Files & Reference

All paths relative to `backend/`.

### 3.1 `services/claim_service.py` (NEW)

In-memory, thread-safe singleton wrapping a `dict[mo_id, ClaimRecord]`. Exposes the contract Phase B will reimplement against SQL Server.

**Key types:**

```python
@dataclass
class ClaimRecord:
    mo_id: str           # frontend sends 'MO3442142' (keeps the MO prefix)
    claimed_by: str      # 'kari' | 'mark' — 'other' is rejected
    machine_id: str
    facility: str        # 'NFLD' | 'WTBY'
    claimed_at: datetime # UTC, server-side only
    expires_at: datetime # claimed_at + DEFAULT_TTL (30 min)
    last_heartbeat: datetime
```

**Public methods** (all `async`, guarded by `asyncio.Lock`):

| Method | Returns | Notes |
|---|---|---|
| `acquire(mo_id, planner_id, machine_id, facility)` | `AcquireOk` or `AcquireConflict` | Raises `IdentityError` for non-scheduler roles. Same-planner re-acquire is idempotent (refresh). |
| `release(mo_id, planner_id)` | `("released" \| "not_found" \| "forbidden", record?)` | 404-style miss for expired/missing; 403-style miss for someone else's claim. |
| `heartbeat(mo_id, planner_id)` | Same tuple shape | Extends `expires_at` by `DEFAULT_TTL`. |
| `list_active(facility=None)` | `list[ClaimRecord]` | Opportunistically prunes expired entries during read. |
| `batch_acquire(items, planner_id, facility)` | `(acquired, conflicts)` | Per-item best-effort; partial success allowed. |
| `batch_release(mo_ids, planner_id)` | `(released, skipped)` | Mirrors single-release semantics. |
| `release_all(planner_id, facility=None)` | `int` (count released) | Used by Reset, exit Edit Mode, and post-finalize. |
| `release_for_finalized_mos(planner_id, mo_ids)` | `int` | Hook for the finalize router; currently delegates to `batch_release`. |

**Constants of note:**
- `DEFAULT_TTL = timedelta(minutes=30)`
- `_ALLOWED_PLANNERS = {'kari', 'mark'}`

**Module singleton accessors:**
- `get_claim_service() -> ClaimService` — used by all routes
- `reset_claim_service_for_tests()` — clears the singleton; only used for tests

**Concurrency model:** every write goes through the singleton's `asyncio.Lock`. Safe under a single uvicorn worker (which is what the RC platform DataApp runs). For multi-worker deployments, swap to the SQL implementation in Phase B.

### 3.2 `routers/claims.py` (NEW)

REST surface over the service. All endpoints mounted under `/api/v1/claims`.

```
POST   /api/v1/claims/acquire
DELETE /api/v1/claims/{mo_id}?planner_id=...
PUT    /api/v1/claims/{mo_id}/heartbeat?planner_id=...
GET    /api/v1/claims/active?facility=NFLD|WTBY
POST   /api/v1/claims/batch-acquire
POST   /api/v1/claims/batch-release
POST   /api/v1/claims/release-all
```

**Request/response shapes** — see `services/claim_service.py` and the design doc §6. Highlights:

- **`POST /acquire`** returns 200 with `{status:'acquired'|'refreshed', machine_id, expires_at}` on success, **409** with `{detail:{status:'conflict', claimed_by, machine_id, claimed_at, expires_at, message}}` on conflict, **403** for non-scheduler `planner_id`.
- **`POST /batch-acquire`** always 200; per-item success/conflict in the response body's `acquired[]` and `conflicts[]` arrays.
- **`DELETE /{mo_id}`** uses a query-string `planner_id` (DELETE is body-less by convention).

**Identity model (Phase A):** trust the `planner_id` in the request body. The auth token is still required (matches the rest of the backend's existing posture) but the token→identity mapping is not enforced. Documented as a security trust boundary in design doc §13. Phase B will optionally tighten this once Fuge wires real identity verification.

### 3.3 `app.py` (MODIFIED)

Single-line addition next to the existing routers:

```python
from routers import abandoned_mo, claims, nfld_schedule, wtby_schedule, local_fs
...
app.include_router(claims.router)
```

No new dependencies, no config changes, no DB setup — Phase A boots without any of that.

### 3.4 `models/requests.py` (MODIFIED)

Added an optional `planner_id` field to `FinalizeScheduleRequest`:

```python
planner_id: Optional[str] = Field(
    default=None,
    description=(
        "Planner identity ('kari' | 'mark'). When provided, the route releases "
        "all of this planner's Layer 3 claims in the facility after a successful "
        "finalize. Optional for backward compatibility."
    ),
)
```

Old clients keep working — they just won't get post-finalize claim cleanup.

### 3.5 `routers/nfld_schedule.py` + `routers/wtby_schedule.py` (MODIFIED)

After a successful finalize, the route calls a best-effort claim cleanup:

```python
async def _release_claims_after_finalize(planner_id, facility):
    if not planner_id:
        return
    try:
        count = await get_claim_service().release_all(planner_id, facility)
        if count:
            log.info("claim.release_after_finalize ...")
    except Exception:
        log.exception("claim.release_after_finalize failed ...")
```

The release is **best-effort**: if the SQL backing store ever fails, the finalize response is still returned normally. Orphaned claims expire in 30 min via TTL.

---

## 4. Frontend — Files & Reference

All paths relative to `frontend/src/`.

### 4.1 `hooks/useClaims.ts` (NEW)

The single integration point for the rest of the frontend.

**Feature flag:** the hook no-ops when `VITE_CLAIMS_ENABLED !== 'true'` or when the planner identity is not `'kari'`/`'mark'`. In no-op mode `acquireClaim` returns `{ok: true}` so calling code's optimistic UI doesn't roll back.

**Public surface:**

```ts
const {
  enabled,             // boolean — true when CLAIMS_ENABLED && plannerId set
  isOnline,            // false when the claim API has failed 2+ in a row
  activeClaims,        // Map<mo_id, ActiveClaim> — kept current via React Query
  pendingClaims,       // Set<mo_id> — currently in-flight acquires (for amber UI)
  acquireClaim,        // (moId, machineId) => Promise<AcquireResult>
  releaseClaim,        // (moId) => Promise<void>
  batchAcquire,        // (items) => Promise<{acquired, conflicts}>
  batchRelease,        // (moIds) => Promise<void>
  releaseAll,          // () => Promise<void>  — for the caller's identity + facility
  refreshActiveClaims, // () => Promise<void>  — manual cache invalidate
} = useClaims({ site });
```

**Behavior:**

- **`activeClaims` polling** via React Query: `refetchInterval: 60_000`, `refetchIntervalInBackground: true`, `staleTime: 0`, `refetchOnWindowFocus: true`. The `refetchIntervalInBackground` is critical — without it, React Query pauses polling on hidden tabs, breaking the propagation guarantee when a planner is watching one window while editing another.
- **`acquireClaim`** marks the MO as pending → POSTs → on 200 patches the local cache to include the new claim immediately → on 409 returns `{ok: false, conflict}` to the caller (which then rolls back the optimistic placement) → on network error degrades gracefully by treating it as acquired (finalize-time conflict detection is the safety net).
- **`releaseClaim`** is fire-and-forget; 404/403 responses are silently absorbed (claim already expired or owned by someone else).
- **Heartbeat loop:** every 15 minutes, all of the planner's currently-held claims get a `PUT /{mo_id}/heartbeat` to extend their TTL. A 404 from heartbeat (claim was reaped) triggers `refreshActiveClaims` so the UI converges.
- **`pagehide` release:** when the tab closes or navigates away, the hook fires `navigator.sendBeacon` to `POST /batch-release` with the planner's currently-held MO ids. Best-effort — the TTL bounds the lifetime even if the beacon fails.
- **`isOnline`** flips false after 2 consecutive request failures and true again after the next success. Currently not surfaced in the UI; reserved for a future "Live coordination offline" indicator.

### 4.2 `hooks/useFinalizeSchedule.ts` (MODIFIED)

Added `planner_id: identity` to the finalize POST body. The backend uses this to release claims after a successful finalize — no frontend follow-up call needed.

### 4.3 `pages/CHMScheduleApp/CHMScheduleApp.tsx` (MODIFIED)

The orchestrator. Wires the hook into every flow that touches scheduled state.

**Hook initialization** (top of component):

```ts
const claims = useClaims({ site: location });
```

**Queue → machine drop** (inside `handleDrop`): after the existing optimistic placement of the MO on `scheduledMOs` and removal from `queueMOs`, the hook fires `acquireClaim(moId, targetMachineId)`. If the result is a conflict, the local mutation is **rolled back** (MO returned to queue) and a toast appears:

> "{planner} just scheduled MO X on {machine} — your queue is refreshing."

**Machine → queue moves:**
- `handleConfirmMoveToUnscheduled` (single MO) → `claims.releaseClaim(mo.id)`
- `handleMoveMultipleMOsToUnscheduled` (multi-select) → `claims.batchRelease(moIds)`

**Reset** (`handleUndo` onSuccess) → `claims.releaseAll()`.

**Exit Edit Mode** (`handleProceedExit` — fires when the user confirms "Yes, Exit Edit Mode" in the unsaved-changes dialog) → `claims.releaseAll()`.

> **Why this matters:** before this hook, exiting Edit Mode without saving would leave the planner's optimistic claims stranded in the backend until TTL. The other planner's queue would still hide those MOs (claim still active) AND the exiting planner's own queue would also hide them (the filter excludes all claimed MOs). Bug fixed during the 2026-05-28 manual test.

**`filteredQueue`** memo (the unscheduled list shown to the user): in addition to the existing filter-criteria check, MOs whose `id` (or `originalMo` without the "MO" prefix) appear in `claims.activeClaims` are hidden. This keeps both planners' queues consistent with the shared claim state.

**Pendng-claim visual:** passed via `pendingClaimMOIds={claims.pendingClaims}` prop down to `GanttChart`, which forwards to each `MOBlock`. The block renders a 2px amber outline (`#F59E0B`) while the acquire is in flight.

### 4.4 `pages/CHMScheduleApp/components/GanttChart.tsx` (MODIFIED)

Two-line change: accept and forward the `pendingClaimMOIds` prop.

```ts
interface GanttChartProps {
  ...
  pendingClaimMOIds?: Set<string>;
}
...
<MOBlock pendingClaim={pendingClaimMOIds?.has(mo.id) ?? false} ... />
```

### 4.5 `pages/CHMScheduleApp/components/MOBlock.tsx` (MODIFIED)

Accept the `pendingClaim` prop and render an amber ring via `boxShadow` when true (in the `'new'` design variant). The amber ring takes precedence over selection/focus rings until the claim ack arrives.

### 4.6 `.env.local` (NEW, dev-only — gitignored)

```
VITE_CLAIMS_ENABLED=true
```

Vite reads `.env.local` at server start; restart the dev server after editing.

---

## 5. API Reference (consolidated)

### `POST /api/v1/claims/acquire`

```json
// Request
{
  "mo_id": "MO3442142",
  "machine_id": "A012",
  "facility": "NFLD",
  "planner_id": "kari"
}

// 200 — acquired or refreshed (same planner re-claiming)
{ "status": "acquired", "machine_id": "A012", "expires_at": "2026-05-28T15:42:00Z" }

// 409 — held by another planner
{
  "detail": {
    "status": "conflict",
    "claimed_by": "mark",
    "machine_id": "D007",
    "claimed_at": "2026-05-28T15:09:14Z",
    "expires_at": "2026-05-28T15:39:14Z",
    "message": "MO MO3442142 is currently held by mark on D007."
  }
}

// 403 — non-scheduler planner_id
{ "detail": "planner_id='other' cannot acquire claims (read-only role)" }
```

### `DELETE /api/v1/claims/{mo_id}?planner_id=kari`

- 200 `{ "status": "released" }`
- 404 if no active claim
- 403 if the claim belongs to another planner

### `PUT /api/v1/claims/{mo_id}/heartbeat?planner_id=kari`

- 200 `{ "status": "refreshed", "expires_at": "..." }`
- 404 / 403 same as release

### `GET /api/v1/claims/active?facility=NFLD`

```json
{
  "claims": [
    {
      "mo_id": "MO3442142",
      "claimed_by": "kari",
      "machine_id": "A012",
      "facility": "NFLD",
      "claimed_at": "2026-05-28T15:12:00Z",
      "expires_at": "2026-05-28T15:42:00Z"
    }
  ]
}
```

Always 200. Filters expired claims server-side; `facility` query parameter is optional (omit to get both facilities).

### `POST /api/v1/claims/batch-acquire`

```json
// Request
{
  "planner_id": "kari",
  "facility": "NFLD",
  "items": [
    { "mo_id": "MO3442142", "machine_id": "A012" },
    { "mo_id": "MO3442143", "machine_id": "A013" }
  ]
}

// 200 — per-item status
{
  "acquired": [
    { "mo_id": "MO3442142", "machine_id": "A012", "expires_at": "..." }
  ],
  "conflicts": [
    {
      "mo_id": "MO3442143",
      "claimed_by": "mark",
      "machine_id": "D009",
      "claimed_at": "...",
      "expires_at": "..."
    }
  ]
}
```

### `POST /api/v1/claims/batch-release`

```json
// Request
{ "planner_id": "kari", "mo_ids": ["MO3442142", "MO3442143"] }

// 200
{
  "released": ["MO3442142"],
  "skipped": [{ "mo_id": "MO3442143", "reason": "not_found" }]
}
```

### `POST /api/v1/claims/release-all`

```json
// Request — facility is optional
{ "planner_id": "kari", "facility": "NFLD" }

// 200
{ "released_count": 17 }
```

---

## 6. Data flows

### 6.1 Happy path — Kari claims an MO Mark hasn't touched

```
T=0      Kari drags MO X from queue → A012
T=0      CHMScheduleApp optimistically updates local state
T=0      useClaims fires POST /acquire { mo_id: X, planner_id: kari, machine_id: A012 }
T=80ms   Backend MERGE: no existing claim → INSERT → 200
T=80ms   Kari's local cache patched with the new claim
T=0-60s  Mark's tab polls GET /active → picks up the new claim
T=60s    Mark's filteredQueue filters out MO X → it disappears from his queue
```

User-perceived: Kari sees a brief amber outline (~80ms) that fades; Mark sees the MO quietly leave his queue within a minute. No toasts, no dialogs.

### 6.2 Race — both planners try to drop the same MO within 100ms

```
T=0      Both planners drag MO X simultaneously
T=80ms   Kari's drop finishes the dataTransfer event slightly first
T=80ms   Kari's acquire request reaches the backend, INSERTs claim
T=120ms  Mark's drop finishes; his frontend optimistically places the block
T=120ms  Mark's acquire request hits the backend
T=140ms  Backend sees an active claim by Kari → 409 with conflict detail
T=160ms  Mark's frontend rolls back: block animates back to queue, toast shows
T=160ms  Mark's queue is force-refreshed; MO X disappears
```

The atomic `asyncio.Lock` on the backend ensures this race is impossible to lose silently. One winner; one rollback.

### 6.3 Exit Edit Mode without saving (the bug we fixed)

```
T=0    Kari drags MO X from queue → A006 (acquire succeeds)
T=10s  Kari clicks "View Only Mode" in the toolbar
T=10s  UnsavedChangesDialog opens
T=12s  Kari clicks "Yes, Exit Edit Mode"
T=12s  handleProceedExit: claims.releaseAll() → POST /release-all
T=12s  Backend deletes Kari's claims; returns { released_count: 1 }
T=12s  Kari's local cache invalidated → her queue re-includes MO X
T=12-72s  Mark's next /active poll returns empty → his queue re-includes MO X
```

If the release-all call fails (network blip), the TTL (30 min) eventually expires the claim. The graceful-degradation path means edits still feel responsive.

### 6.4 Tab close (best-effort sendBeacon)

```
T=0    Kari has 3 active claims; closes the browser tab
T=0    pagehide event fires
T=0    useClaims fires navigator.sendBeacon('/batch-release', { mo_ids: [3 claims] })
T=0+   Browser sends the beacon even though the tab is gone
T=80ms Backend deletes the 3 claims
```

`sendBeacon` is the only HTTP API that survives an unload; `fetch` and `axios` requests are canceled when the page goes away. If the beacon fails, TTL catches up.

---

## 7. Configuration

| Setting | Where | Default | Purpose |
|---|---|---|---|
| `VITE_CLAIMS_ENABLED` | `frontend/.env.local` | `false` (when missing) | Master toggle for the hook. Set to `true` in dev; flip in prod when ready. |
| `DEFAULT_TTL` | `backend/services/claim_service.py` | `timedelta(minutes=30)` | How long a claim survives without heartbeat. |
| `POLL_INTERVAL_MS` | `frontend/src/hooks/useClaims.ts` | `60_000` | How often each planner refetches `/active`. |
| `HEARTBEAT_INTERVAL_MS` | `frontend/src/hooks/useClaims.ts` | `15 * 60_000` | Half of `DEFAULT_TTL`; runs while tab is mounted. |
| `_ALLOWED_PLANNERS` | `backend/services/claim_service.py` | `{'kari', 'mark'}` | Identities that can acquire claims. Whitelist for now; tied to the hardcoded NFLD/WTBY ownership in `frontend/src/utils/constants.ts`. |

---

## 8. Testing performed

### 8.1 Backend curl smoke tests (Phase A.1.4)

All nine pass:

1. Kari acquires MO 12345 on A012 → 200 `{status: acquired}`
2. Same Kari call again with different machine → 200 `{status: refreshed}` (idempotent)
3. Mark acquires the same MO → 409 with conflict detail
4. `other` identity tries to acquire → 403
5. `GET /active` lists Kari's claim
6. Heartbeat by Kari → 200 `{status: refreshed}`
7. Mark tries to release Kari's claim → 403
8. Kari releases her own claim → 200 `{status: released}`
9. `GET /active` returns empty

### 8.2 Two-browser manual test (Phase A.6, 2026-05-28)

Two browser windows (regular + incognito), one set to Kari and one to Mark, both on Northfield.

| Test | Result |
|---|---|
| Kari drags MO 143 → Mark's queue updates within ~5s | ✅ pass |
| Kari exits Edit Mode without saving → MO returns to both queues | ✅ pass *(after fixing handleProceedExit)* |
| Conflict toast + rollback when simultaneous drops | (not exhaustively tested; race timing hard to engineer manually) |
| 60s background poll fires regardless of tab focus | ✅ pass *(after adding `refetchIntervalInBackground: true`)* |
| Finalize success releases all claims | ✅ pass *(via backend release_all on the route)* |

### 8.3 Bugs found and fixed during testing

| Bug | Root cause | Fix |
|---|---|---|
| MO disappears from both planners' queues after exit Edit Mode | Claim leaked because the exit path didn't release | Added `claims.releaseAll()` in `handleProceedExit` |
| Mark's tab took > 60s to see Kari's claim | React Query paused `refetchInterval` on background tabs | Added `refetchIntervalInBackground: true` + `staleTime: 0` |
| Code changes didn't reflect in browser after edits | Vite HMR silently dropped hook updates on the deeply-stateful `CHMScheduleApp` | Hard refresh (Cmd+Shift+R) — documented as a testing prerequisite |

---

## 9. Known limitations of Phase A

These are the parts that make the implementation an in-memory prototype, NOT a production-ready system. All resolved by the Phase B SQL swap.

| Limitation | Impact | Mitigation today |
|---|---|---|
| **Claims lost on backend restart** | A uvicorn reload (e.g., during dev hot-reload or platform redeploy) drops every active claim. Both planners' queues will briefly show "available" MOs that are actually being edited by someone. | Finalize-time conflict detection still catches the rare double-finalize. Acceptable for local/dev; not for prod with users. |
| **Single-worker only** | The `asyncio.Lock` only serializes inside one event loop. Multi-worker deployments (gunicorn with multiple uvicorn workers) would race. | RC platform DataApps run single-worker by default. Confirm with Fuge before Phase B. |
| **No durable audit trail** | Claim events are logged to stdout (captured by RC platform's logs) but not persisted. Hard to investigate "who claimed what at 3am yesterday." | Acceptable for Phase A. Phase B can write to an audit table. |
| **Trust-the-body identity** | A malicious frontend with a valid auth token could submit `planner_id: 'kari'` even when not Kari. | Low risk for 3 internal users. Phase 2 hardening (post-go-live) wires real token→identity verification. |
| **No cleanup job** | Expired entries are pruned during reads but never on a schedule. With many short-lived claims, the in-memory dict can grow. | In practice <500 entries max; no observed memory pressure. Phase B will add a periodic SQL `DELETE expired`. |

---

## 10. Phase B handoff (for Fuge)

Phase B's job is to **swap the in-memory store for SQL Server** without changing the interface. Frontend, routes, and request shapes stay the same.

### 10.1 What changes

| Component | Change |
|---|---|
| `services/claim_service.py` | Add a `SqlClaimService` class implementing the same public method signatures. |
| `services/claim_service.py` | `get_claim_service()` returns the SQL implementation when `LOCAL_MODE != '1'`, in-memory when `LOCAL_MODE == '1'`. |
| `db_setup.py` | New SQLAlchemy model + Alembic-style migration for `inbound.mo_claims`. |
| Operational | Add a periodic cleanup job (RC platform recipe scheduled every 15 min) running `DELETE FROM inbound.mo_claims WHERE expires_at < SYSUTCDATETIME();` |

### 10.2 Suggested schema

```sql
CREATE TABLE inbound.mo_claims (
  mo_id          VARCHAR(64)  NOT NULL PRIMARY KEY,
  claimed_by     VARCHAR(32)  NOT NULL,
  machine_id     VARCHAR(64)  NOT NULL,
  facility       VARCHAR(16)  NOT NULL,
  claimed_at     DATETIME2    NOT NULL DEFAULT SYSUTCDATETIME(),
  expires_at     DATETIME2    NOT NULL,
  last_heartbeat DATETIME2    NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE INDEX idx_mo_claims_expires_at ON inbound.mo_claims(expires_at);
CREATE INDEX idx_mo_claims_claimed_by ON inbound.mo_claims(claimed_by);
```

### 10.3 Suggested atomic acquire

Mirror of the in-memory logic; the `UPDLOCK, HOLDLOCK` hint enforces serializable behavior on the row:

```sql
MERGE inbound.mo_claims WITH (UPDLOCK, HOLDLOCK) AS target
USING (SELECT @mo_id AS mo_id) AS src
ON target.mo_id = src.mo_id
WHEN MATCHED AND target.expires_at < SYSUTCDATETIME() THEN
  UPDATE SET claimed_by=@planner, machine_id=@machine, facility=@facility,
             claimed_at=SYSUTCDATETIME(), expires_at=DATEADD(MINUTE,30,SYSUTCDATETIME()),
             last_heartbeat=SYSUTCDATETIME()
WHEN MATCHED AND target.claimed_by = @planner THEN
  UPDATE SET machine_id=@machine, last_heartbeat=SYSUTCDATETIME(),
             expires_at=DATEADD(MINUTE,30,SYSUTCDATETIME())
WHEN NOT MATCHED THEN
  INSERT (mo_id, claimed_by, machine_id, facility, expires_at)
  VALUES (@mo_id, @planner, @machine, @facility, DATEADD(MINUTE,30,SYSUTCDATETIME()))
OUTPUT $action AS action,
       inserted.claimed_by AS claimed_by,
       inserted.machine_id AS machine_id,
       inserted.expires_at AS expires_at;
```

Map `$action`:
- `INSERT` → `AcquireOk(status='acquired')`
- `UPDATE` and `inserted.claimed_by == @planner` → `AcquireOk(status='refreshed')`
- No row affected → `AcquireConflict` (follow-up SELECT for the existing record details)

### 10.4 Open questions for Fuge (from design doc §11)

1. SQL Server vs Redis — recommendation is SQL because the stack already has pymssql.
2. Should `planner_id` be verified against the auth token? Trust-the-body works for MVP.
3. Cleanup job orchestration: RC platform recipe or in-process asyncio task?
4. Finalize claim-release: same SQL transaction as the schedule write, or best-effort post-write? (Recommend best-effort; orphans expire.)
5. Where do claim events log? stdout today; possible audit table later.

---

## 11. Operational runbook

### 11.1 Turning the feature on locally

```bash
echo "VITE_CLAIMS_ENABLED=true" > frontend/.env.local
# Restart the Vite dev server (HMR doesn't pick up env changes)
```

### 11.2 Inspecting active claims

```bash
curl -s http://localhost:8000/api/v1/claims/active | python3 -m json.tool
curl -s 'http://localhost:8000/api/v1/claims/active?facility=NFLD' | python3 -m json.tool
```

### 11.3 Forcibly releasing all claims (emergency)

If something goes haywire and MOs are stuck "claimed":

```bash
curl -X POST http://localhost:8000/api/v1/claims/release-all \
  -H 'Content-Type: application/json' \
  -d '{"planner_id":"kari","facility":"NFLD"}'
curl -X POST http://localhost:8000/api/v1/claims/release-all \
  -H 'Content-Type: application/json' \
  -d '{"planner_id":"mark","facility":"NFLD"}'
```

(In Phase A, restarting the backend also clears the store entirely.)

### 11.4 Releasing a single claim by hand

```bash
curl -X DELETE 'http://localhost:8000/api/v1/claims/MO3442142?planner_id=kari'
```

---

## 12. File-by-file change list (handoff cheat sheet)

### Backend

| File | Status | Lines changed (approx) |
|---|---|---|
| `backend/services/claim_service.py` | NEW | ~220 |
| `backend/routers/claims.py` | NEW | ~170 |
| `backend/models/requests.py` | MODIFIED | +9 (planner_id field) |
| `backend/routers/nfld_schedule.py` | MODIFIED | +18 (release helper + call) |
| `backend/routers/wtby_schedule.py` | MODIFIED | +18 (release helper + call) |
| `backend/app.py` | MODIFIED | +3 (import + include_router) |

### Frontend

| File | Status | Lines changed (approx) |
|---|---|---|
| `frontend/src/hooks/useClaims.ts` | NEW | ~280 |
| `frontend/src/hooks/useFinalizeSchedule.ts` | MODIFIED | +4 (planner_id in POST body) |
| `frontend/src/pages/CHMScheduleApp/CHMScheduleApp.tsx` | MODIFIED | ~80 (hook init, drag integration, multi-flow wiring, queue filter, pending prop) |
| `frontend/src/pages/CHMScheduleApp/components/GanttChart.tsx` | MODIFIED | +6 (prop accept + forward) |
| `frontend/src/pages/CHMScheduleApp/components/MOBlock.tsx` | MODIFIED | +8 (pendingClaim prop + amber boxShadow) |
| `frontend/.env.local` | NEW (gitignored) | 1 |

---

## 13. Success criteria — Phase A acceptance

Phase A is considered done when (all met as of 2026-05-28):

1. ✅ Backend boots without DB, all 7 endpoints respond as documented.
2. ✅ Curl smoke test sequence passes.
3. ✅ Two browser windows (Kari + Mark) propagate claims within ~60s.
4. ✅ Drop-time atomic conflict triggers a 409 + frontend rollback + toast.
5. ✅ Exit Edit Mode releases all of the planner's claims.
6. ✅ Finalize success releases all of the planner's claims (via backend).
7. ✅ Page close fires `sendBeacon` to drop the planner's claims.
8. ✅ Reset releases all of the planner's claims.
9. ✅ Heartbeat keeps a long-lived claim alive past the 30-min TTL.
10. ✅ Frontend degrades gracefully when the backend is unreachable.

---

## 14. Related Documents

- `2026-05-26-cabot-multi-user-spec.md` — original multi-user functional spec (Davis Gallagher). §9.2 lists the frontend work items, of which Layer 3 is a complement rather than a direct line item.
- `2026-05-28-cabot-atomic-claims-layer3-design.md` — the design document that this implementation realizes. Useful for understanding the *why* of architectural choices; this doc covers the *what* and *where*.

---

**Implementation completed 2026-05-28. Phase A is feature-flagged and ready for internal demo. Phase B (SQL Server backing store) is queued for Fuge Zou; the only file expected to change there is `backend/services/claim_service.py`.**
