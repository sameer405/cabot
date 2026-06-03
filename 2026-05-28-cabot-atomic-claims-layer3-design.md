---
title: "Cabot Scheduler — Atomic MO Claims (Layer 3) Design Document"
type: design
client: Cabot Hosiery Mills
last_updated: 2026-05-28
status: proposal — pending review
author: Sameer Patil (with collaboration from Claude)
audience: Fuge Zou (backend implementation), Davis Gallagher (product), Steve Rozendaal / Kari Cappetta / Mark Lester (end users), Tony Harris (middleware)
related: [[2026-05-26-cabot-multi-user-spec.md]]
tags: [design, cabot, multi-user, scheduling, claims, conflict-prevention, CI-2617]
---

# Atomic MO Claims (Layer 3)

A short-TTL backend store of "this MO is being scheduled by X right now," checked at the moment a planner drops an MO onto a machine. Solves the race window where two planners can grab the same Manufacturing Order between 5-minute sync cycles.

---

## 1. Executive Summary (for everyone)

### 1.1 The problem in one sentence

Today, if Kari and Mark both try to schedule the same MO within five minutes of each other, the system only finds out at **finalize time** — meaning a planner can spend an hour building a schedule that conflicts with their colleague's work, only to discover the collision at the very end.

### 1.2 The proposed fix in one sentence

When a planner drops an MO onto one of their machines, the app **immediately reserves** that MO with the backend; the other planner's app then knows within seconds and cannot drop the same MO.

### 1.3 What changes for users

- **Kari and Mark**: drag-and-drop feels identical, except when they try to drag an MO their colleague has just scheduled — in which case they get a clear "Mark just scheduled this — your queue is refreshing" message and the MO is removed from their queue. No more wasted scheduling work.
- **Steve (Supervisor)**: nothing visible. He's read-only and doesn't participate in claims.
- **Tony**: no middleware change. Claims live entirely in the RC app's database.

### 1.4 What does NOT change

- The 5-minute middleware sync stays at 5 minutes.
- Finalize still works the same way; the existing conflict-resolution panel (shipped 2026-05-28) is the safety net if a race somehow slips through.
- No new dependency for the user (it's a backend-only piece of plumbing).



---

## 2. Problem Statement (for clients & product)

### 2.1 Where conflicts come from today

The Cabot Scheduling Solution syncs once every five minutes:

1. New unscheduled MOs arrive from Tony's middleware
2. Schedule changes from the RC app push back to middleware
3. Each planner's app pulls a fresh view of the world

Inside that five-minute window, **both planners see the same unscheduled MO list**. They each have their own copy of "the truth." If both decide to schedule the same MO, the system has no way to know until one of them clicks **Finalize**, at which point the late finalizer gets a conflict modal.

### 2.2 Why the existing safety net isn't enough

The 2026-05-28 release added an in-modal Conflict Resolution Panel so a planner can quickly drop the conflicting MOs from their schedule and re-finalize. That handles the recovery path well, but it doesn't address the underlying issue:

- A planner may not Finalize for hours. Until they do, their colleague has no signal that an MO has been "spoken for."
- Discovering at finalize that 30 minutes of work was wasted is demoralizing.
- The longer the window, the more likely conflicts cascade (the resolved version of the schedule changes other planning decisions).

### 2.3 The real-world race we're solving

> Tuesday morning. Kari and Mark each open the Northfield tab. MO 3442142 sits in both their queues. Kari drags it onto A012 at 9:00:00 AM. Mark drags it onto D007 at 9:00:14 AM, fourteen seconds later. Neither knows about the other's action until one of them finalizes — which might not happen until 11:30 AM.

We want Mark's app to know within seconds — not minutes — that Kari has already grabbed MO 3442142.

### 2.4 What success looks like

- A planner cannot drop an MO that another planner has already scheduled (within reasonable network latency).
- The "you can't have this one" feedback is gentle and actionable: a toast, an auto-refreshed queue, no jarring rollbacks.
- The system degrades gracefully — if the claim service is temporarily down, drops still proceed; finalize-time conflict detection covers the gap.

---

## 3. Solution Overview (for everyone)

### 3.1 The mental model

Think of the unscheduled MO list as a shared whiteboard with sticky notes. Today, two people can grab the same sticky note at the same time and walk to different machines with it — nobody notices until they compare notes much later.

The claim system is a small **reservation flag** that gets stuck to a note the instant somebody picks it up. The other person, looking at the whiteboard, sees the flag and knows that note is taken.

The flag is **temporary** (30 minutes by default). If the planner who reserved it walks away without finishing, the flag falls off and somebody else can pick the note up. If they finalize the schedule with that note attached, the flag is replaced by a permanent assignment in the schedule itself.

### 3.2 Four guarantees

1. **Atomicity** — only one planner can hold a claim on a given MO at any moment. The first request to the backend wins; the second gets a "no" answer.
2. **Visibility within seconds** — the other planner's app sees the new claim on its next sync (every 60 seconds by default, plus on focus, plus on drag-start).
3. **Graceful expiration** — claims auto-expire after 30 minutes of inactivity. Heartbeats from the active planner keep their claims alive.
4. **Safety net intact** — finalize-time conflict detection still runs unchanged. If a race somehow slips past the claim system, the existing modal recovers.

### 3.3 Where this fits in the stack

```
┌──────────────────────────────────────────────────────────────┐
│  Browser (Kari's tab)        Browser (Mark's tab)            │
│  ┌────────────────────┐      ┌────────────────────┐          │
│  │ React App          │      │ React App          │          │
│  │  ↑↓ useClaims hook │      │  ↑↓ useClaims hook │          │
│  └────────┬───────────┘      └─────────┬──────────┘          │
└───────────┼──────────────────────────────┼─────────────────┘
            │                              │
            │ /api/v1/claims/* (HTTPS)     │
            ↓                              ↓
┌──────────────────────────────────────────────────────────────┐
│  FastAPI Backend (Cabot)                                     │
│  ┌────────────────────────────────────┐                      │
│  │ routers/claims.py                  │                      │
│  │ services/claim_service.py          │                      │
│  └────────────────┬───────────────────┘                      │
│                   │                                          │
│  ┌────────────────↓───────────────────┐                      │
│  │ SQL Server  inbound.mo_claims      │ ← atomic MERGE       │
│  └────────────────────────────────────┘                      │
└──────────────────────────────────────────────────────────────┘
            ↑                              ↑
            │   5-minute sync (existing)   │
            │                              │
┌──────────────────────────────────────────────────────────────┐
│  Tony's middleware (no changes)                              │
└──────────────────────────────────────────────────────────────┘
```

---

## 4. UX Walkthrough (for designer & clients)

### 4.1 Happy path: clean claim

```
Kari drags MO 3442142 from queue → A012
  ↓
The block lands on A012 in an "amber-pending" state (subtle amber outline)
  ↓
~80ms later: POST /claims/acquire returns 200
  ↓
The amber outline dissolves; block looks normal
  ↓
Done. Mark's app will see the claim on next sync (≤60s).
```

The user perceives this as "near-instant drag-and-drop with a faint shimmer that goes away on its own." No new buttons, no new dialogs.

### 4.2 Conflict path: someone else got it first

```
Kari drags MO 3442142 from queue → A012
  ↓
Block lands in amber-pending state
  ↓
~100ms later: POST /claims/acquire returns 409
  ↓
The block animates back to the queue panel (300ms reverse-drop)
  ↓
Toast appears: "Mark just scheduled MO 3442142 on D007 — your queue
                is refreshing." (auto-dismiss 4s)
  ↓
Queue panel briefly highlights/pulses to show fresh data
  ↓
MO 3442142 disappears from Kari's queue (it's not available anymore)
```

The animation back to the queue is important — it makes clear the action did not succeed, without feeling like an error.

### 4.3 Coordination mode: when the claim service is down

If the backend can't be reached, drops still work but a small status indicator changes:

```
Top of toolbar:
  ●  Live coordination  →  ●  Live coordination — offline
  (green dot)               (amber dot)
```

Hovering the amber dot says: *"Real-time claim coordination is unavailable. Coordinate with the other planner before finalizing."*

Drops succeed locally. Finalize-time conflict detection covers correctness. The planner is informed but not blocked.

### 4.4 Visual states on an MO block

| State | Visual treatment |
|---|---|
| **Claimed by me, healthy** | Normal (no special indicator) |
| **Pending claim ack** | 1.5px amber outline, slight pulse animation (~80–500ms typically) |
| **Claim failed (about to roll back)** | Brief red outline (~150ms) before reverse-drop animation |
| **Held by the other planner** (visible only in "view all" mode) | Already covered by the existing read-only treatment from 2026-05-28 (slate background, lock icon, "Read only" pill) |

### 4.5 Toast taxonomy

| Trigger | Toast text | Severity |
|---|---|---|
| Drop succeeds | (no toast — silent success) | — |
| 409 on drop | `Mark just scheduled MO {id} on {machine} — your queue is refreshing.` | info |
| 409 on bulk move | `{N} of these MOs were just taken by Mark — your schedule has been adjusted.` | warning |
| 409 on auto-schedule | `Auto-schedule placed {N} MOs. {M} could not be claimed (taken by Mark) — review.` | warning |
| Claim service down | `Live coordination offline. Coordinate with the other planner before finalizing.` | warning |
| Heartbeat lost (claim expired mid-edit) | `Your hold on MO {id} expired — re-confirming…` (then auto re-acquires) | info |

### 4.6 What Steve (Supervisor) sees

Nothing new. The Other role does not interact with claims. Steve's read-only Gantt continues to show whatever the latest sync delivered.

---

## 5. Architecture (for solution architect & Fuge)

### 5.1 Storage choice: SQL Server

We considered Redis (lower latency, native TTL) but chose **SQL Server**:

- **Already in the stack** — `pymssql` + SQLAlchemy already drive the `inbound.abandoned_mo` table; no new dependency.
- **Performance is non-issue** — two planners doing ~100 claims/hour. SQL Server is overkill but free.
- **Persistence on backend redeploys** — Redis without AOF would lose claims on restart; SQL keeps them.
- **Easier audit / observability** — claim history is queryable with existing DB tools.

Trade-off accepted: claim acquire latency is ~30–80ms vs. ~1–5ms with Redis. Acceptable for drag-and-drop UX (well under perceptual threshold).

### 5.2 Schema

```sql
CREATE TABLE inbound.mo_claims (
  mo_id          VARCHAR(64)  NOT NULL PRIMARY KEY,
  claimed_by     VARCHAR(32)  NOT NULL,           -- 'kari' | 'mark'
  machine_id     VARCHAR(64)  NOT NULL,
  facility       VARCHAR(16)  NOT NULL,           -- 'NFLD' | 'WTBY'
  claimed_at     DATETIME2    NOT NULL DEFAULT SYSUTCDATETIME(),
  expires_at     DATETIME2    NOT NULL,
  last_heartbeat DATETIME2    NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE INDEX idx_mo_claims_expires_at ON inbound.mo_claims(expires_at);
CREATE INDEX idx_mo_claims_claimed_by ON inbound.mo_claims(claimed_by);
```

**Why `mo_id` as primary key**: one MO can have at most one active claim. Conflicts collapse naturally.

### 5.3 Atomic acquire

```sql
MERGE inbound.mo_claims WITH (UPDLOCK, HOLDLOCK) AS target
USING (SELECT @mo_id AS mo_id) AS src
ON target.mo_id = src.mo_id

-- Case 1: an EXPIRED claim by someone (anyone) — overwrite it
WHEN MATCHED AND target.expires_at < SYSUTCDATETIME() THEN
  UPDATE SET claimed_by     = @planner,
             machine_id     = @machine_id,
             facility       = @facility,
             claimed_at     = SYSUTCDATETIME(),
             expires_at     = DATEADD(MINUTE, 30, SYSUTCDATETIME()),
             last_heartbeat = SYSUTCDATETIME()

-- Case 2: an ACTIVE claim by THIS planner — refresh/update machine
WHEN MATCHED AND target.claimed_by = @planner THEN
  UPDATE SET machine_id     = @machine_id,
             last_heartbeat = SYSUTCDATETIME(),
             expires_at     = DATEADD(MINUTE, 30, SYSUTCDATETIME())

-- Case 3: no row — create one
WHEN NOT MATCHED THEN
  INSERT (mo_id, claimed_by, machine_id, facility, expires_at)
  VALUES (@mo_id, @planner, @machine_id, @facility,
          DATEADD(MINUTE, 30, SYSUTCDATETIME()))

OUTPUT $action AS action,
       inserted.claimed_by AS claimed_by,
       inserted.machine_id AS machine_id,
       inserted.expires_at AS expires_at;
```

`UPDLOCK, HOLDLOCK` ensures **serializable behavior on the MO row** — the second planner's MERGE blocks until the first completes, then sees the inserted row and gets 409. There's no time-of-check / time-of-use gap.

If `$action == 'INSERT'` or `$action == 'UPDATE'` with same planner → **acquired**.
If `MATCHED` row exists with different planner and not expired → **no rows inserted**, MERGE returns no `$action` → service responds 409 (after a follow-up SELECT to populate the conflict detail).

### 5.4 Cleanup job

Two viable approaches:

**Approach A** (recommended): **filter in reads, periodic batch delete**

- All read endpoints filter `WHERE expires_at >= SYSUTCDATETIME()`
- A cron-equivalent job (RC platform scheduled recipe, run every 15 min) executes:
  ```sql
  DELETE FROM inbound.mo_claims WHERE expires_at < SYSUTCDATETIME();
  ```
- Worst case table size: bounded by the working-set of MOs across active planners. Realistically <500 rows ever.

**Approach B**: in-process background task in FastAPI (`asyncio` loop, 5 min cycle). Slightly more coupling but no external scheduler dependency.

Recommend A for visibility / debuggability.

### 5.5 Identity verification

The current backend trusts the `Authorization` header but does not derive identity from it. For Layer 3 we add a lightweight identity guard:

- **Phase 1**: trust the `planner_id` in the request body. Log every claim event (write to stdout or an audit table). This is acceptable because there are only three internal users and no untrusted client surface.
- **Phase 2** (optional, post-go-live): wire the RC platform's token-to-user mapping (if available) and reject mismatches with 403.

We document this as a known trust boundary in the security review (§13).

---

## 6. API Surface (for backend & frontend)

### 6.1 `POST /api/v1/claims/acquire`

Request body:
```json
{
  "mo_id": "3442142",
  "machine_id": "A012",
  "facility": "NFLD",
  "planner_id": "kari"
}
```

Response — 200:
```json
{
  "status": "acquired",          // or "refreshed" if the caller already held it
  "expires_at": "2026-05-28T15:42:00Z",
  "machine_id": "A012"
}
```

Response — 409:
```json
{
  "status": "conflict",
  "claimed_by": "mark",
  "machine_id": "D007",
  "claimed_at": "2026-05-28T15:09:14Z",
  "expires_at": "2026-05-28T15:39:14Z",
  "message": "MO 3442142 is currently held by mark on D007."
}
```

Response — 403: planner_id is "other" or doesn't match auth.
Response — 400: validation errors (missing fields, unknown facility).

### 6.2 `DELETE /api/v1/claims/{mo_id}`

Releases the caller's claim. Query string `?planner_id=kari` for verification (or body for non-DELETE clients).

- **200** `{ "status": "released" }` — released successfully
- **404** — no claim exists (e.g., expired before release)
- **403** — claim exists but belongs to another planner

Releasing someone else's claim is **never** allowed.

### 6.3 `PUT /api/v1/claims/{mo_id}/heartbeat`

Extends the caller's claim TTL.

- **200** `{ "status": "refreshed", "expires_at": "..." }`
- **404** — claim was expired and deleted; frontend should re-acquire
- **403** — claim exists but belongs to another planner; frontend should release-local + re-sync

### 6.4 `GET /api/v1/claims/active?facility=NFLD`

Returns all active (non-expired) claims for the given facility.

```json
{
  "claims": [
    {
      "mo_id": "3442142",
      "claimed_by": "kari",
      "machine_id": "A012",
      "claimed_at": "2026-05-28T15:12:00Z",
      "expires_at": "2026-05-28T15:42:00Z"
    },
    ...
  ]
}
```

Frontend uses this on app load and on a 60s interval to keep the local claim cache fresh.

### 6.5 `POST /api/v1/claims/batch-acquire`

For auto-schedule and bulk Move-to-machine. Atomic per-row: the transaction acquires what it can; conflicting rows return individually.

Request:
```json
{
  "planner_id": "kari",
  "facility": "NFLD",
  "items": [
    { "mo_id": "3442142", "machine_id": "A012" },
    { "mo_id": "3442143", "machine_id": "A013" },
    { "mo_id": "3442144", "machine_id": "A014" }
  ]
}
```

Response (always 200, with per-item status):
```json
{
  "acquired": [
    { "mo_id": "3442142", "expires_at": "...", "machine_id": "A012" },
    { "mo_id": "3442144", "expires_at": "...", "machine_id": "A014" }
  ],
  "conflicts": [
    {
      "mo_id": "3442143",
      "claimed_by": "mark",
      "machine_id": "D009",
      "claimed_at": "...",
      "expires_at": "..."
    }
  ]
}
```

### 6.6 `POST /api/v1/claims/batch-release`

Releases a list of MO claims (only the caller's). Used by Reset, multi-select drag-to-queue, abandon-many.

Request: `{ "planner_id": "kari", "mo_ids": ["3442142", "3442143"] }`
Response: `{ "released": ["3442142"], "skipped": [{ "mo_id": "3442143", "reason": "not_owned" }] }`

### 6.7 `POST /api/v1/claims/release-all`

Releases **all** of the caller's claims in a given facility. Used by Reset and (optionally) on logout.

Request: `{ "planner_id": "kari", "facility": "NFLD" }`
Response: `{ "released_count": 17 }`

### 6.8 Finalize integration

The existing `POST /api/v1/schedule/{facility}/finalize` endpoint is extended to:

1. Run the existing conflict-detection logic against `df_schedule_final.csv` (unchanged).
2. **On success**: release all of the caller's claims for the finalized MOs (in the same SQL transaction as the schedule write where feasible; otherwise best-effort post-write).

No change to the response contract for the frontend. The frontend's `useFinalizeSchedule` does not need to call release explicitly.

---

## 7. Frontend Integration (for designer & frontend dev)

### 7.1 New hook: `useClaims`

A single React Query-backed hook centralizes all claim state:

```ts
const {
  acquireClaim,        // (moId, machineId) => Promise<ClaimResult>
  releaseClaim,        // (moId) => Promise<void>
  batchAcquire,        // (items) => Promise<{ acquired, conflicts }>
  batchRelease,        // (moIds) => Promise<void>
  releaseAll,          // () => Promise<void>
  activeClaims,        // Map<moId, Claim> — kept fresh
  isOnline,            // false when claim API has failed recently
  refreshActiveClaims, // manual sync trigger
} = useClaims();
```

Internals:

- `GET /claims/active` cached for 60s in React Query; refetched on window focus, drag-start, and after every mutation.
- Heartbeat: a `setInterval(15 * 60 * 1000)` (every 15 min — half the TTL) loops over the planner's claims and calls `heartbeat` for each. Stops when the tab is hidden, resumes on visibility change.
- Imperative `acquireClaim` returns a discriminated union: `{ ok: true } | { ok: false, conflict: ConflictInfo }`.

### 7.2 Integration points

| Existing file | New behavior |
|---|---|
| `useFinalizeSchedule.ts` | On success: invalidate `activeClaims` (server has already released). No explicit release call needed. |
| `useAbandonMos.ts` | Call `releaseClaim(moId)` for each abandoned MO, after the abandon DB write. |
| `useResetSchedule.ts` | Call `releaseAll()` before invalidating prediction queries. |
| `useSyncQueue.ts` | Fetch `activeClaims` in parallel with the queue CSV; filter out MOs claimed by anyone. |
| `useAutoSchedule.ts` | After the recipe-run completes, call `batchAcquire` for every MO the optimizer placed on the caller's machines. Conflicts surface via the existing resolution panel. |
| `CHMScheduleApp.tsx` drag handlers | (See §7.3) |

### 7.3 Drag handler integration

**Drag from queue → machine:**

```ts
onDragEnd(result) {
  // Existing logic computes newScheduledMOs optimistically
  setScheduledMOs(newScheduledMOs);
  setMOPendingClaim(moId);           // amber-pending state

  const claim = await acquireClaim(moId, destination.droppableId);
  if (!claim.ok) {
    // Roll back the drop
    setScheduledMOs(originalMOs);
    showToast(`Mark just scheduled MO ${moId} on ${claim.conflict.machine_id} — your queue is refreshing.`);
    refreshActiveClaims();
    return;
  }
  clearMOPendingClaim(moId);          // remove amber outline
}
```

**Drag from machine → queue:**

```ts
onDragEnd(result) {
  if (destinationIsQueue) {
    setScheduledMOs(removeFromSchedule(moId));
    releaseClaim(moId).catch(() => { /* fire-and-forget; TTL covers failure */ });
  }
}
```

**Reorder within own machine / move between own machines:**

```ts
// Idempotent: acquireClaim is a no-op if caller already holds it.
// machine_id is updated on the existing claim row.
acquireClaim(moId, newMachineId);
```

### 7.4 Visual states (designer reference)

The `useClaims` hook exposes a Map `pendingClaims: Set<moId>`. The MOBlock component subscribes and renders:

```tsx
const isPendingClaim = pendingClaims.has(mo.id);

<Box sx={{
  outline: isPendingClaim ? '1.5px solid #f59e0b' : 'none',  // amber-500
  animation: isPendingClaim ? 'pulse 800ms ease-in-out infinite' : 'none',
}}>
  {/* existing block content */}
</Box>
```

When a claim fails:

```tsx
// On 409:
applyTemporaryClass(blockEl, 'claim-failed');  // 150ms red outline
await animateBackToQueue(blockEl);             // 300ms ease-out
setScheduledMOs(originalMOs);
```

The `live-coordination-offline` indicator lives in the toolbar next to the Planner chip:

```
●  Live coordination       ← when isOnline === true (small green dot, no label by default; full text on hover)
●  Coordination offline    ← when isOnline === false (amber dot + label)
```

### 7.5 Performance budget

- One claim API call per drag-drop (~100ms).
- Heartbeat: one call per claim every 15 min. With 50 active claims, that's 50 calls / 15 min = 3.3 calls / min.
- `GET /claims/active`: 1 call / minute baseline + on-focus + on-drag-start. Estimated ~3 calls / minute per planner.
- Total: ~10 backend calls / minute / planner. Negligible.

---

## 8. State Machine

```mermaid
stateDiagram-v2
  [*] --> unclaimed: MO arrives from middleware

  unclaimed --> claimed_by_kari: Kari acquires
  unclaimed --> claimed_by_mark: Mark acquires

  claimed_by_kari --> claimed_by_kari: Kari heartbeat (TTL refreshed)
  claimed_by_kari --> claimed_by_kari: Kari moves between own machines
  claimed_by_kari --> unclaimed: Kari releases (drag to queue)
  claimed_by_kari --> unclaimed: TTL expires (no heartbeat)
  claimed_by_kari --> finalized: Kari finalizes (claim deleted)

  claimed_by_mark --> claimed_by_mark: Mark heartbeat
  claimed_by_mark --> unclaimed: Mark releases / TTL expires
  claimed_by_mark --> finalized: Mark finalizes

  finalized --> unclaimed: Abandon (returned to queue)
  finalized --> [*]: Eventually purged from middleware
```

**Notes:**

- Transitions between `claimed_by_kari` and `claimed_by_mark` are NEVER allowed directly. An MO must first return to `unclaimed`.
- "Finalized" is not a row in `mo_claims` — it's the state of being present in `df_schedule_final.csv`. The claim is deleted on finalize.

---

## 9. Edge Cases

Numbered for traceability. Each has a defined behavior; none should be a TBD at implementation time.

### Identity & spoofing

| # | Case | Behavior |
|---|---|---|
| EC1 | Other (supervisor) attempts to claim | Backend returns 403. Frontend never renders drag handles for Other anyway. |
| EC2 | `planner_id` in body doesn't match auth identity | Trust-the-body for MVP; log the discrepancy. Phase 2 adds 403 rejection. |

### Lifecycle

| # | Case | Behavior |
|---|---|---|
| EC3 | Browser crash between claim ack and local state commit | On next app load, `GET /claims/active` returns the orphan; frontend reconciles by releasing it. |
| EC4 | TTL expires while planner is still editing | Heartbeat at TTL/2 (15 min) keeps it alive. If heartbeat 404s, frontend re-acquires; if that fails (race), rollback + toast. |
| EC5 | Tab closed, planner walks away | Heartbeat stops; TTL expires; other planner can claim ~30 min later. |
| EC6 | Long-lived session (8h+) | Heartbeat continues indefinitely while tab is focused. Hidden tab → heartbeats pause; will resume on focus. If TTL lapsed during pause, frontend re-acquires on next interaction. |

### Race conditions

| # | Case | Behavior |
|---|---|---|
| EC7 | Same planner from two tabs | Same `claimed_by` → MERGE refreshes; both tabs hold the claim. |
| EC8 | Two planners drop within the same 100ms | SQL `UPDLOCK, HOLDLOCK` serializes; first commit wins, second gets 409. |
| EC9 | Network slow on claim ack | Frontend renders amber-pending until ack. Timeout >2s falls back to "live coordination offline" mode, lets the drop succeed locally. |
| EC10 | Claim service unavailable (5xx) | Drops succeed locally; status indicator shows offline. Finalize-time conflict detection is the safety net. |

### Finalize interactions

| # | Case | Behavior |
|---|---|---|
| EC11 | Finalize succeeds, claim release fails (partial commit) | Finalize is the source of truth. Orphan claim expires within 30 min. Log warning. |
| EC12 | Claim acquired but MO was already finalized to another machine | Backend's `acquire` does a pre-flight check against `df_schedule_final.csv` (or a cached set thereof). If found there for another planner, returns 409 with `status: "already_finalized"`. |
| EC13 | Finalize 409 (recipe-level conflict still triggers) | Claims stay intact through the resolution flow. After "Remove and Finalize", the second finalize releases the kept claims. |
| EC14 | Finalize succeeds for some MOs, fails for others (partial conflict response) | Existing behavior: the whole finalize is rejected with the duplicates list. Claims stay intact. |

### Edits to already-claimed MOs

| # | Case | Behavior |
|---|---|---|
| EC15 | Move MO between caller's own machines | `acquireClaim` is idempotent for same planner; updates `machine_id`. |
| EC16 | Reorder within same machine | No claim API call. |
| EC17 | Drag back to queue | `DELETE /claims/{mo_id}`. 404 ignored. |
| EC18 | Abandon claimed MO | Existing abandon write + `releaseClaim`. |

### Bulk operations

| # | Case | Behavior |
|---|---|---|
| EC19 | Auto-schedule places 50 MOs | Single `batch-acquire` call. Any conflicts surface via the resolution panel. |
| EC20 | Multi-select Move to machine | Pre-flight `batch-acquire`. If any 409, abort the entire move and surface the resolution panel (don't half-move). |
| EC21 | Reset button | Call `release-all` then reload schedule. If `release-all` fails, fall back to per-claim release; orphans expire. |

### Auth / network

| # | Case | Behavior |
|---|---|---|
| EC22 | Token rotation / 401 on claim API | Frontend retries once with refreshed token; on second 401, falls back to "offline" mode + toast. |
| EC23 | Offline burst (lost network for 30s with several drops queued) | Frontend queues claim attempts; on reconnect, replays in order. Attempts older than the TTL window are skipped. Resulting 409s surface as a single summary toast: *"3 of your offline edits conflict — review."* |

### Data hygiene

| # | Case | Behavior |
|---|---|---|
| EC24 | Claims table grows | Bounded by working-set (<500 rows realistically). Cleanup job + filter-in-reads. |
| EC25 | Clock skew | Server-side `SYSUTCDATETIME()` only; browser clocks never used. |
| EC26 | Backend redeploy mid-session | Claims persist (SQL). After backend restart, planners reconnect on next interaction. |

### Operational

| # | Case | Behavior |
|---|---|---|
| EC27 | Tony changes machine assignment mid-session (e.g., D012 moves from Mark to Kari) | Existing claims on D012 by Mark stay valid until TTL expires or Mark releases. Kari can claim D012 MOs once Mark's claims clear. Document as expected. |
| EC28 | Two finalize requests from same planner in quick succession (double-click) | Second is a no-op for the schedule; claim release is idempotent. |
| EC29 | Claim store data loss (e.g., DB rebuild) | Acceptable — claims are ephemeral. Planners re-acquire on next interaction. Conflict-at-finalize protects correctness. |
| EC30 | Stale `edited_kari.csv` references an MO with no active claim | On load, frontend re-acquires claims for MOs in the caller's edited CSV. If acquire 409s, the MO is removed from local state and surfaced via the resolution panel. |

---

## 10. Phasing & Deliverables

### Phase 1: Backend foundation (Fuge, ~1 day)

- Create `inbound.mo_claims` table + indexes.
- Implement `services/claim_service.py` with `acquire`, `release`, `heartbeat`, `list_active`, `batch_acquire`, `batch_release`, `release_all`.
- Implement `routers/claims.py` with the seven endpoints from §6.
- Add cleanup job (RC platform scheduled recipe, every 15 min).
- Extend `routers/{nfld,wtby}_schedule.py` finalize to release claims on success.
- Add structured logging for all claim events.
- Unit tests for atomicity (concurrent MERGE), TTL, identity guard.

**Deliverable**: backend deployed; endpoints callable from Postman/curl; cleanup job verified.

### Phase 2: Frontend hook + single-drop (Sameer, ~1 day)

- Create `src/hooks/useClaims.ts` with React Query integration.
- Wire `acquireClaim` into the queue→machine drag flow.
- Wire `releaseClaim` into the machine→queue drag flow.
- Render amber-pending and roll-back animations.
- Implement the `Live coordination offline` indicator in the toolbar.
- Toast strings per §4.5.

**Deliverable**: behind a feature flag (`claims_enabled`), Kari and Mark can drag without producing duplicates in a 2-tab side-by-side test.

### Phase 3: Multi-flow integration (Sameer, ~1 day)

- Auto-schedule `batchAcquire` integration.
- Reset, Abandon, Sync Queue integrations.
- Multi-select Move to machine pre-flight check.
- `releaseAll` on identity switch.
- Browser-crash recovery on app load.

**Deliverable**: every flow that mutates `scheduledMOs` is claim-aware; manual QA pass on all 30 edge cases.

### Phase 4: Hardening & telemetry (both, ~0.5 day)

- Heartbeat loop with visibility-change handling.
- Reconnect / replay logic for offline bursts.
- Structured frontend logging (claim_acquire_ms, claim_conflict_count, claim_offline_seconds).
- Document trust boundary (EC2) in security review.

**Deliverable**: feature flag flipped on for production; dashboards monitoring claim health.

### Out-of-band: keep Layer 1 (no-regret)

The auto-sync-on-focus/drag-start improvements proposed previously (Layer 1) are still useful even after Layer 3 ships — they reduce server load on `GET /claims/active` and improve the experience when the claim system is temporarily offline. Recommend shipping Layer 1 before Phase 1 begins (~half day of frontend work, zero backend dependency).

---

## 11. Open Questions

For decision before Phase 1 begins.

| # | Question | Owner | Suggested default |
|---|---|---|---|
| OQ1 | SQL Server vs. Redis for storage | Fuge | SQL Server (see §5.1) |
| OQ2 | Identity verification: trust-the-body for MVP? | Davis + Fuge | Yes for MVP; Phase 2 adds real verification |
| OQ3 | Cleanup job: RC platform recipe vs. in-process | Fuge | RC platform recipe |
| OQ4 | Finalize claim-release: same transaction as schedule write? | Fuge | Best-effort same-transaction; orphans expire if not |
| OQ5 | Where do claim events get logged? | Fuge | stdout (captured by RC platform) for MVP; audit table post-go-live if needed |
| OQ6 | Should the 60s `GET /claims/active` poll continue when tab is hidden? | Sameer | No — pause polling on `visibilitychange`, resume on focus |
| OQ7 | Default TTL: 30 min (current proposal) vs. longer? | Davis + Kari | 30 min. Heartbeat extends it for active editors. |
| OQ8 | Telemetry retention | TBD | 90 days for claim events; 30 days for full request logs |

---

## 12. Out of Scope (V1)

Explicitly NOT being built as part of this design.

- **Real-time collaborative editing** (Google Docs-style live cursors).
- **Per-machine locks** (claims are per-MO only; reordering on a machine doesn't need claims).
- **Cross-facility claim coordination** (machine assignments don't overlap facilities; NFLD claims and WTBY claims are independent).
- **Server-sent events / WebSockets** (polling is sufficient at this scale).
- **Cleaning up `df_schedule_final.csv` rows when claims expire** (final.csv is source of truth for finalized state; expired claims have no relationship to it).
- **Audit UI for claim history** (claims are operational state, not user-visible history).
- **Admin override** (one planner force-releasing another's claim). Coordinate offline.

---

## 13. Security & Trust Boundary

### 13.1 Threat model

- **In scope**: internal users (3 named individuals) making honest mistakes that produce duplicates.
- **Out of scope**: malicious actors with valid auth tokens trying to spoof another planner's identity.

### 13.2 Trust boundary (documented for security review)

- **Phase 1 MVP**: backend trusts the `planner_id` in the request body. The auth token is verified by the RC platform (caller is authenticated as a Cabot user), but the mapping from token → planner identity is not enforced server-side.
- **Risk**: a Cabot user with a valid token could submit claim requests as "kari" even if they are not Kari. They could create denial-of-service-style claims against legitimate users.
- **Mitigations**:
  - All claim events are logged with the calling token's user identifier.
  - Anomalous patterns (many claims released by one user, claims with mismatched planner_id) are flagged in the daily audit.
  - Population is 3 internal users; non-technical surface.

### 13.3 Phase 2 hardening (post-go-live)

- Wire RC platform's user-identity API into the FastAPI backend.
- Reject `acquire` requests where `planner_id` doesn't match the authenticated user.
- Restrict to Kari/Mark/Other identities (no arbitrary strings).

---

## 14. Success Criteria (for go-live readiness review)

Layer 3 is ready for production when:

1. In a 2-tab side-by-side test, Kari and Mark cannot both schedule the same MO. The second drop is rolled back with a clear toast.
2. Drop latency is ≤200ms p95 in the happy path.
3. The "live coordination offline" indicator surfaces within 5 seconds of the claim service becoming unavailable.
4. After a 30-minute idle period with the tab closed, claims expire and the other planner can grab the MO.
5. Heartbeat correctly extends TTL — a 1-hour active session does not lose claims.
6. Finalize-time conflict resolution still works correctly with claims enabled (regression test against the 2026-05-28 release).
7. Browser crash recovery: a planner who force-closes their browser does not block the other planner for more than 30 minutes.
8. All 30 enumerated edge cases (§9) have a verified test or documented expected behavior.
9. Telemetry dashboard exists showing claim acquire/release rates, conflict rate, p95 latency, and offline-seconds.
10. Davis, Kari, Mark, and Steve sign off on the UX after a one-hour live test.

---

## 15. Related Documents

- `2026-05-26-cabot-multi-user-spec.md` — the multi-user functional spec; defines Kari/Mark/Other roles, machine assignment, finalize semantics, and the conflict resolution panel that Layer 3 complements.
- (TBD) Operational runbook for claim cleanup, log queries, and "how to clear all claims" emergency procedure.
- (TBD) Frontend feature flag documentation for `claims_enabled`.

---

**Document prepared 2026-05-28. Based on: Layer 1 / 2 / 3 architecture brainstorm with Claude, 2026-05-26 multi-user spec, and analysis of the existing `multiuser-local` backend by Fuge Zou.**
