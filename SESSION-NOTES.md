---
title: "Cabot Scheduler — Merge + Deploy Session Notes"
date: 2026-06-03
audience: Davis Gallagher, Fuge Zou
author: Sameer Patil
---

# Cabot Scheduler — Unified Merge & Deploy

**TL;DR:** Per Davis & Fuge's ask, all in-flight work is now merged into **one backend + one frontend** (`unified` branch), deployed and verified on the **Demo** project's **Dev** DataApp. A few integration items still need Tony/Fuge input before go-live (flagged below).

## 1. What was merged

Everything forks cleanly from base `0def1a7`. The `unified` branch = Fuge's `misc-local` **+** our atomic MO claims:

- **Fuge — `auto-schedule-local` (d4e1fc7):** parameterized FastAPI per factory, step param, machine-set filter, one-step rollback, schedule logging (`schedule_logic` / `schedule_person` / `schedule_time`), toolbar cleanup.
- **Fuge — `misc-local` (c0a2908):** vacation mode, schedule shows all machines (`useMachineList`), `LOCAL_MODE` import guard.
- **Sameer — atomic MO claims (Phase A):** in-memory claim service + 7 REST endpoints, `useClaims` hook, drag/finalize/exit wiring, 60s sync, 30-min TTL.

**4 merge conflicts, all resolved keeping both feature sets** — notably:
- `app.py`: kept Fuge's `LOCAL_MODE` guard + all routers **and** added the claims router.
- `FinalizeScheduleRequest` keeps **both** `schedule_person` (Fuge) and `planner_id` (claims release); finalize now stamps the log **and** releases the caller's claims.

Validated: frontend `tsc` 0 errors; backend imports all routes; claims two-browser test (2026-05-28) still holds.

## 2. Where it's deployed

Project **Cabot Hosiery Mills - Demo** (`d7f3a4aa`):

| Component | Target | Status |
|---|---|---|
| Backend (FastAPI) | `cabot-fastapi-multiuser` (`e06073cd`) | ✅ RUNNING |
| Frontend (DataApp) | **Cabot DataApp - Dev** (`a807a13c`) | ✅ RUNNING |

App URL: `https://app.rapidcanvas.ai/dataapps/636f7359-c873-4386-a4cc-dade815107a3/`
Code: `github.com/sameer405/cabot` → branch `unified` (origin `rapidcanvasai/rc-cust-cabot-scheduler` is read-only for my account, so work lives on my fork for now).

**Deployed to Dev intentionally** — validate there, then flip `DATAAPP_ID` to promote to the main Cabot DataApp.

## 3. Notes on Fuge & Davis's comments

- **`LOCAL_MODE` not set on platform** ✅ — verified: `/autoschedule/nfld/sets` returns real artifact data, so it's reading platform artifacts, not the local `data/` shim.
- **`df_machine.csv` with `set_id` in both factory folders** ✅ — the live `sets` endpoint returns A0/A1/A2/B0… for NFLD, so the column is present on-platform.
- **`schedule_person` / `schedule_time` extra columns** — preserved; finalize stamps `schedule_person` (manual) and auto-schedule stamps `step_N` + planner + Vermont time, exactly as Fuge built it. Claims release rides alongside via `planner_id`.
- **`VITE_API_URL` → deployed FastAPI** ✅ — baked at build to `…/d7f3a4aa…/cabot-fastapi-multiuser`. `VITE_CLAIMS_ENABLED=true` set (claims ship OFF without it).
- **Gantt design** — reverted to **classic** (solid MO cards + legacy machine rows) per request; our `new` redesign is gated behind a single constant and left dormant. **Printed indicator preserved** (corner fold + PRINTED badge); the placeholder client-side simulation was removed so it now reads only the real flag.

## 4. Open items before go-live (need your input)

1. **Machine → planner assignment (for Fuge/Tony):** the app currently assigns NFLD machines by **hardcoded machine-ID prefix** (Kari `A–C`, Mark `D–Z`) and WTBY = Kari-only — **not** driven by Tony's SQL "machine assignment column" (checklist 2.2 item #1). Decision needed: confirm the prefixes match reality, or wire the SQL column as source of truth.
2. **`is_printed` data source:** the UI is ready and reads `printed` / `is_printed` / `printed_flag`, but nothing is populating it yet — needs the SQL sync to supply the column. Also: the "reset to no on move" is currently client-side; persistence across refresh needs back-end write-back (or accept as fix-forward per remediation §4.2).
3. **Claims durability:** Phase A is **in-memory, single-worker** (fine on the RC DataApp, but claims reset if the backend restarts; 30-min TTL bounds staleness). Confirm acceptable for June 8, or prioritize Fuge's Phase B (SQL Server backing store).
4. **5-min sync / MO ingestion / ERP(M3) alignment** (checklist 2.4–2.5): platform + Tony's middleware — outside the app; validate during the June 1–4 windows.

## 5. Suggested next steps

- Kari/Mark click through the **Dev** app (manual scheduling, filters, set breakout, auto-schedule steps, rollback, vacation, multi-user claim sync).
- Fuge: confirm the machine-assignment approach + whether `is_printed` is in the sync feed.
- Once Dev is signed off, promote the same build to the main Cabot DataApp.
