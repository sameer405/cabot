---
title: "Cabot Hosiery Mills — Multi-User Scheduling Functional Spec"
type: analysis
client: Cabot Hosiery Mills
last_updated: 2026-05-26
tags: [analysis, cabot, multi-user, scheduling, spec, CI-2617, CI-3415, CI-3430]
---

# Cabot Hosiery Mills — Multi-User Scheduling Functional Spec

**Version:** 1.0
**Date:** 2026-05-26
**Author:** Davis Gallagher
**Audience:** Sameer Patil (primary implementer), Fuge Zou (architecture review), Tony Harris (middleware/data)
**Jira:** CI-2617 (umbrella), CI-3415 (implementation), CI-3430 (manual schedule support)
**Target:** Complete before June 2-3 validation sessions; ship for June 8 go-live
**Related:** [[compiled/projects/cabot-scheduling-solution]], [[compiled/people/fuge-zou]], [[compiled/people/kari-cappetta]]

---

## 1. Background & Problem Statement

The Cabot Scheduling Solution currently operates with facility-level separation: Northfield and Waterbury are separate tabs within one data app. This was sufficient when Kari Cappetta scheduled Northfield and Mark Lester scheduled Waterbury exclusively. However, the actual machine assignments are more granular — Kari handles Waterbury **plus some Northfield machines**, and Mark handles a different subset of Northfield machines. Their machines do not overlap.

Without multi-user support, two schedulers working in the same facility tab risk:

- **Overwriting each other's schedule changes** on the 5-minute sync cycle
- **Auto-schedule running across all machines** in a facility, including machines assigned to the other scheduler
- **Stale unscheduled MO lists** — when one scheduler places an MO, the other still sees it as unscheduled until the next sync
- **Duplicate MO scheduling** — both schedulers grab the same MO before sync catches up, resulting in the same MO on two different machines

Fuge Zou built the initial multi-user branch (`multiuser-local`) and tested locally on 2026-05-25/26. That branch converts the app into a role-based system where users identify as Kari, Mark, or Other. This spec defines the full functional behavior for that system.

---

## 2. User Roles & Permissions

### 2.1 Role Definitions

| Role | User(s) | Facilities | Permissions |
|------|---------|------------|-------------|
| **Scheduler (Kari)** | Kari Cappetta | Waterbury (all machines) + assigned Northfield machines | Full edit: manual drag-and-drop, auto-schedule, finalize, abandon MO |
| **Scheduler (Mark)** | Mark Lester | Assigned Northfield machines (no overlap with Kari's Northfield set) | Full edit: manual drag-and-drop, auto-schedule, finalize, abandon MO |
| **Supervisor (Other)** | Steve Rozendaal | All machines, both facilities | **Read-only**: can view all Gantt charts, capacity, KPIs, and unscheduled MOs. Cannot move MOs, run auto-schedule, finalize, or abandon. |

### 2.2 Role Selection

On app load, the user's identity is detected and assigned.

### 2.3 Future Scalability Note

Steve expressed concern (5/19 meeting) that if the scheduling team expands, machine-level user restrictions shouldn't require RC intervention to change. The current design relies on Tony's middleware machine config table as the source of truth for assignments (see Section 3), which means Cabot IT can update assignments without RC involvement. If the team grows beyond Kari and Mark, additional scheduler roles can be added by creating new user entries in the machine config table — the app should not hardcode the number of schedulers.

---

## 3. Machine Assignment — Data Model

### 3.1 Source of Truth

**Tony's middleware machine configuration table** is the single source of truth for machine-to-user assignments. Tony is adding a `user_id` (or equivalent) column to the existing machine config table that the RC app already consumes.

### 3.2 Expected Data Shape

The machine config table currently contains fields like machine_id, config_type, facility, effective_start_date, effective_end_date, and set_id (being added per CI-3372). The multi-user extension adds:

| Field | Type | Description |
|-------|------|-------------|
| `assigned_user` | string | Identifier matching the app role (e.g., `"kari"`, `"mark"`). Null or empty = unassigned (visible to Supervisor only). |

### 3.3 Consumption Rules

- The app reads machine assignments on load and on each 5-minute sync cycle
- A machine with no `assigned_user` value should be visible to the Supervisor role
- If Tony changes a machine's assignment mid-session, the change takes effect at the next sync cycle — no real-time push required

### 3.4 Dependency

**This spec assumes Tony delivers the `assigned_user` column in the machine config table before the June 2-3 validation sessions.** If this is delayed, the fallback is a static config mapping on the RC side (a JSON object mapping machine IDs to user roles), but this is less maintainable and should be avoided.

---

## 4. UI Behavior by Role

### 4.1 Scheduler View (Kari or Mark)

#### 4.1.1 Gantt Chart — Own Machines

- The scheduler sees **only their assigned machines** in the Gantt chart by default, but can select to view all machines as well
- All existing functionality works as-is on their machines: drag-and-drop scheduling, manual MO placement, capacity display, changeover indicators, filter/search

#### 4.1.2 Gantt Chart — Other Scheduler's Machines

- A toggle, tab, or button allows the scheduler to **view** the other scheduler's Gantt chart in **read-only mode**
- In read-only view:
  - MOs are visible on the Gantt chart with all normal information (SKU, quantity, changeover type, progress)
  - MOs **cannot** be dragged, moved, or edited
  - Right-click context menu is disabled (no abandon, no reschedule)
  - Auto-schedule button is hidden or disabled
  - Finalize button is hidden or disabled
  - Visual treatment should differentiate read-only view from edit view (e.g., slight opacity change, a banner reading "Viewing [Other Scheduler]'s Schedule — Read Only", or a lock icon on MO cards)

**Rationale:** Kari and Mark need visibility into each other's schedules for coordination (e.g., checking if an MO was already scheduled on the other side, understanding overall facility capacity). But editing permissions must stay separated to prevent accidental overwrites.

**Open question for Steve/Kari:** Should there be an emergency override that allows one scheduler to edit another's machines? If yes, this should be behind a confirmation dialog with audit logging. For V1, recommend shipping with hard read-only boundaries and revisiting based on user feedback during July/August manual scheduling period.

#### 4.1.3 Unscheduled MO List

- **Critical behavior change:** When the other scheduler schedules an MO, the current scheduler's unscheduled MO list must update to remove that MO **without waiting for the 5-minute sync**. This requires either:
  - (a) A shorter polling interval for the unscheduled MO list specifically (e.g., 30 seconds), or
  - (b) A WebSocket/SSE push when an MO state changes, or
  - (c) At minimum, an explicit "Refresh" button on the unscheduled MO panel that the scheduler can click to pull the latest state

  **Fuge/Sameer to determine:** Whether the backend can support option (a) without performance concerns on the RC platform. If feasible, a 30-60 second poll on the unscheduled MO list would be ideal.

#### 4.1.4 Facility Navigation

- The existing Northfield / Waterbury tabs remain
- When Kari selects Northfield, she sees only her assigned Northfield machines (not Mark's)
- When Kari selects Waterbury, she sees all Waterbury machines (all assigned to her)
- Mark sees only his Northfield machines on the Northfield tab; Waterbury tab shows Kari's machines in read-only mode (or is hidden from Mark entirely — **confirm with Steve**)

### 4.2 Supervisor View (Steve / Other)

- All machines across both facilities are visible in a unified read-only view
- No edit controls: no drag-and-drop, no auto-schedule, no finalize, no abandon
- Capacity KPIs show facility-wide totals
- Unscheduled MO list shows all unscheduled MOs across both facilities
- This view is essentially a monitoring/oversight dashboard for the scheduling tool

---

## 5. Auto-Schedule in Multi-User Mode

### 5.1 Scope Rule

**Auto-schedule runs ONLY on the current scheduler's assigned machines.** It never touches another scheduler's machines, even if those machines are in the same facility.

### 5.2 User Flow

When a scheduler clicks an auto-schedule step:

1. The system filters the eligible machine pool to only the scheduler's assigned machines
2. The system filters the eligible MO pool to only MOs that are:
   - Unscheduled
   - Compatible with the scheduler's machines (by SKU/config match)
   - Not currently scheduled on another scheduler's machine
1. Auto-schedule runs against this filtered pool
2. Results are displayed on the scheduler's Gantt chart
3. The other scheduler's view is unaffected

### 5.3 Auto-Schedule Rollback

Per the 5/26 meeting, the system stores the last 300 syncs. When auto-schedule fires, an automatic backup snapshot is created. Add a **one-click rollback** button that appears after auto-schedule completes:

> **Auto-schedule complete.** [X] MOs scheduled across [Y] machines.
> **[Undo] [Keep]**

Rollback restores only the current scheduler's machines to their pre-auto-schedule state. It does not affect the other scheduler's machines.

---

## 6. Conflict Detection & Resolution

### 6.1 Duplicate MO Scenario

Because the unscheduled MO list doesn't update in real-time across users, the following race condition is possible:

1. MO #12345 appears in both Kari's and Mark's unscheduled MO lists
2. Kari drags MO #12345 onto Machine A (her machine)
3. Before Mark's list syncs, Mark drags MO #12345 onto Machine B (his machine)
4. On the next sync, MO #12345 is scheduled on two machines — a conflict

### 6.2 Detection

On each sync cycle, the backend checks for MOs that appear on more than one machine across the entire schedule. If duplicates are found, the system flags them.

### 6.3 User Notification

When a conflict is detected, the affected scheduler(s) see a notification banner:

> **Schedule Conflict Detected**
> [X] MO(s) are scheduled on multiple machines. [Review Conflicts]

Clicking "Review Conflicts" opens a conflict resolution panel.

### 6.4 Conflict Resolution Panel

The panel lists each conflicting MO with:

| MO # | SKU | Your Machine | Other Machine | Other Scheduler | Scheduled At |
|-------|-----|-------------|---------------|-----------------|--------------|

**Actions available:**

- **Keep Mine** — Remove the MO from the other scheduler's machine (only if the current user scheduled it first, based on timestamp)
- **Remove Mine** — Remove the MO from the current scheduler's machine
- **Remove All Conflicts** — Bulk action to remove all duplicate MOs from the current scheduler's machines (this addresses Davis's text file requirement: "allow a user to remove duplicately scheduled MOs en masse")

**Important:** A scheduler can only remove MOs from their own machines. They cannot force-remove an MO from another scheduler's machine. If both schedulers need to coordinate, they communicate offline (Slack, in-person) and each removes from their own side.

### 6.5 Prevention (Preferred)

The best UX is to prevent duplicates rather than resolve them:

- When a scheduler drags an MO onto a machine, the backend immediately marks that MO as "in-progress" or "claimed" so the other scheduler's next sync/refresh excludes it
- If the other scheduler tries to schedule a claimed MO before their list refreshes, the drop action fails with a toast notification: "This MO was just scheduled by [other scheduler]. Your MO list will update shortly."

**Fuge/Sameer to evaluate:** Whether the current backend architecture supports an immediate "claim" write on MO placement. If not, the conflict resolution panel is the fallback.

---

## 7. Finalize Behavior in Multi-User Mode

### 7.1 Current Behavior

The Finalize button writes the current schedule state to the backend (FastAPI dual-write), syncs with the 5-minute cycle, and locks the schedule for downstream consumption (printing, middleware push-back).

### 7.2 Multi-User Behavior

- Each scheduler can finalize **only their own machines'** schedule
- Finalizing does not affect the other scheduler's machines or schedule state
- The Supervisor (Other) role cannot finalize
- When one scheduler finalizes, the other scheduler sees the finalized MOs as locked/frozen on their read-only view of that scheduler's machines

---

## 8. Data Flow & Sync Behavior

### 8.1 Current Sync Architecture

- Backend syncs every 5 minutes (machine status, MO status, schedule state)
- MO Open data flows from Tony's middleware → RC backend
- Schedule Final data flows from RC backend → Tony's middleware

### 8.2 Multi-User Sync Additions

| Event | Behavior |
|-------|----------|
| Scheduler places MO on own machine | Immediate local UI update + backend write. Other scheduler sees change on next sync or manual refresh. |
| Scheduler runs auto-schedule | Backend processes only their machines. Results written immediately. Other scheduler sees on next sync. |
| Scheduler finalizes | Backend writes only their machines' schedule. Other scheduler sees finalized state on next sync. |
| Scheduler abandons MO | MO returns to unscheduled pool. Other scheduler sees it become available on next sync or manual refresh. |
| Tony changes machine assignment | Takes effect on next sync cycle (no real-time push). |

### 8.3 Unscheduled MO List Sync (Critical)

The unscheduled MO list must respect multi-user state:

- An MO scheduled by **either** scheduler is removed from **both** schedulers' unscheduled lists
- An MO abandoned by either scheduler returns to both lists (if compatible with both schedulers' machines)
- The "Sync MO List" button (Section 4.1.3) triggers an immediate backend query to get the latest unscheduled MO state

---

## 9. Implementation Notes for Sameer

### 9.1 What Fuge Has Built

Fuge's `multiuser-local` branch contains the core backend logic:

- Role-based user identification (Kari, Mark, Other)
- Machine-to-user filtering (Kari = Waterbury + designated Northfield machines, Mark = designated Northfield machines)
- Schedule isolation (saves only touch the user's machines)

### 9.2 What Sameer Needs to Build

| Area                       | Work                                                                              |
| -------------------------- | --------------------------------------------------------------------------------- |
| **Role selector**          | User identification on app load                                                   |
| **Gantt chart filtering**  | Filter displayed machines based on selected role + machine assignment data        |
| **Read-only view**         | Toggle/tab to view other scheduler's machines with all edit controls disabled     |
| **Auto-schedule scoping**  | Ensure auto-schedule button passes user role to backend; backend filters machines |
| **Conflict detection UI**  | Notification banner + conflict resolution panel for duplicate MOs                 |
| **Bulk conflict removal**  | "Remove All Conflicts" button in conflict panel                                   |
| **Unscheduled MO sync**    | "Sync MO List" button + filtering to exclude MOs claimed by other scheduler       |
| **Finalize scoping**       | Finalize button writes only current user's machines                               |
| **Supervisor view**        | Read-only mode for "Other" role with all edit controls hidden/disabled            |

### 9.3 Deployment Plan

1. **Sameer deploys Fuge's `multiuser-local` branch to platform** (this week — per Fuge's 5/26 Slack message)
2. **Sameer tests role selection, machine filtering, and schedule isolation** on the Dev DataApp
3. **Davis and Fuge verify** core multi-user functionality
4. **Sameer builds front-end additions** (read-only view, conflict panel, sync button, supervisor mode)
5. **June 2-3 validation sessions** — Kari and Mark test multi-user workflows simultaneously
6. **June 8 go-live** — multi-user live in production

### 9.4 Testing Checklist

| # | Test Case | Expected Result |
|---|-----------|-----------------|
| 1 | Kari logs in → Northfield tab | Sees only her assigned Northfield machines |
| 2 | Kari logs in → Waterbury tab | Sees all Waterbury machines (all hers) |
| 3 | Mark logs in → Northfield tab | Sees only his assigned Northfield machines (no overlap with Kari) |
| 4 | Mark logs in → Waterbury tab | Sees Kari's Waterbury schedule in read-only (or tab is hidden) |
| 5 | Kari schedules MO → Mark refreshes MO list | MO disappears from Mark's unscheduled list |
| 6 | Kari runs auto-schedule → checks Mark's machines | Mark's machines are unaffected |
| 7 | Both schedule same MO before sync | Conflict notification appears on next sync; bulk removal available |
| 8 | Steve logs in as Other | Sees all machines, all facilities, all read-only, no edit controls |
| 9 | Kari finalizes → Mark views Kari's machines | Finalized MOs show as locked on Mark's read-only view |
| 10 | Tony changes machine assignment in middleware | Change reflected in app after next sync cycle |

---

## 10. Open Questions & Decisions Needed

| # | Question | Owner | Notes |
|---|----------|-------|-------|
| 1 | Should Mark see Waterbury tab at all (Kari's territory), or should it be hidden for him? | Steve / Kari / Mark | Recommend: show in read-only for visibility |
| 2 | Emergency override — should a scheduler ever be able to edit another's machines? | Steve | Recommend: defer to post-go-live; ship V1 with hard boundaries |
| 3 | Can the backend support an immediate "claim" write when an MO is placed, to prevent duplicates proactively? | Fuge | If yes, preferable to post-hoc conflict resolution |
| 4 | Shorter polling interval for unscheduled MO list (30-60 sec) — platform performance concern? | Fuge / Sameer | If infeasible, manual "Sync" button is the fallback |
| 5 | Tony's `assigned_user` column delivery date — confirmed before June 2? | Tony / Davis | Blocking dependency; fallback is static config |
| 6 | How should the auto-schedule rollback interact with multi-user? Does rollback restore only the current user's machines? | Fuge / Davis | Recommend: yes, user-scoped rollback only |
| 7 | When Kari views Mark's schedule (read-only), should she see his unscheduled MOs too, or only the Gantt? | Kari | Recommend: Gantt only; MO list stays scoped to own machines |

---

## 11. Out of Scope (V1)

The following are explicitly NOT part of this spec and should not be built for June 8 go-live:

- **Real-time collaborative editing** (Google Docs-style live cursors / simultaneous edits on same machine)
- **Role-based access control for non-scheduling features** (changeover dashboard, AskAI chatbot — these remain accessible to all users)
- **Admin UI for machine assignment changes** (managed by Tony in middleware)
- **Multi-user support for more than 2 schedulers + 1 supervisor** (architecture supports it, but not tested or UX-designed for N schedulers)
- **Auto-schedule cross-user coordination** (e.g., "Kari's auto-schedule considers Mark's schedule state" — each runs independently on their own machines)

---

## 12. Success Criteria

Multi-user is ready for go-live when:

1. Kari and Mark can schedule **simultaneously** on their respective machines without overwriting each other
2. Auto-schedule is scoped to the active user's machines only
3. Each scheduler can **view** the other's schedule in read-only mode
4. Duplicate MOs are either prevented or detectable with a bulk-resolution workflow
5. The unscheduled MO list reflects both schedulers' actions within a reasonable window (manual refresh or <60 sec poll)
6. Steve can view the full schedule across both facilities without edit capability
7. All of the above validated in the June 2-3 sessions with Kari, Mark, and Steve

---

**Spec prepared by Davis Gallagher, 2026-05-26. Based on: Fuge Zou's `multiuser-local` branch (5/25-26), 5/26 weekly touchbase decisions (machine-level assignment, auto-schedule scoping), Davis-Fuge implementation considerations session, and project vault context.**
