# Cabot Scheduler — Unified Deploy Runbook

The `unified` branch is one merged app:
- **Backend** — a single FastAPI at repo-root `backend/`, serving both factories
  (NFLD/WTBY) plus auto-schedule, atomic MO claims, and vacation mode.
- **Frontend** — one DataApp at repo-root `frontend/`.

Canonical deploy path is the **infra scripts** (API-based) in `infra/unified/`,
**not** the `rc` CLI (`rc deploy` has a known "Data app not found" bug — see the
team notes; the scripts are the reliable path).

---

## 1. Readiness — already verified on this branch ✅

| Check | Status |
|---|---|
| `frontend` typechecks (`tsc --noEmit`) | ✅ 0 errors |
| `backend` imports in `LOCAL_MODE`, all routes mounted (autoschedule + claims + vacation + finalize) | ✅ |
| Required CSVs present in `data/current_schedule_{northfield,waterbury}/` | ✅ |
| `df_machine.csv` has the `set_id` column (both factories) | ✅ |
| `LOCAL_MODE` is purely env-gated — nothing forces it on; not set in `.env`/scripts | ✅ |
| `VITE_API_URL` baked at build time by `deploy-frontend.sh` (from `FASTAPI_ID`) | ✅ |

## 2. MUST DO before deploying ⚠️

1. **Enable claims.** The atomic-claims feature is behind a flag and ships
   **OFF** unless set. Add to `frontend/.env` before the frontend build:
   ```
   VITE_CLAIMS_ENABLED=true
   ```
   (The deploy script does **not** set this — only `VITE_API_URL`/`VITE_BASE_URL`.)

2. **Set the deploy target** (your platform-cleanup step). Either run the init
   script, which creates the project/FastAPI/DataApp and writes the config:
   ```
   RAPIDCANVAS_API_KEY=... bash infra/rc-init.sh --app-dir unified
   ```
   …or copy `infra/unified/.rapidcanvas.template` → `infra/unified/.rapidcanvas`
   and fill `PROJECT_ID`, `FASTAPI_ID`, `DATAAPP_ID`.

3. **Update the hardcoded API fallback.** `frontend/src/utils/fastapiConfig.ts`
   has a prod fallback pointing at the **demo** project
   (`/fastapiapps/d7f3a4aa…/cabot-fastapi-multiuser`). It's only used if
   `VITE_API_URL` is unset — `deploy-frontend.sh` sets it, so the fallback is a
   safety net — but update it to the unified target to avoid a stale-demo footgun.

4. **Do NOT set `LOCAL_MODE=1`** on the platform. It shims artifacts to the local
   `data/` folder and skips DB init — local-dev only.

5. **Platform artifact folders.** Ensure each of `current_schedule_northfield`
   and `current_schedule_waterbury` contains: `df_unscheduled_mo.csv`,
   `df_machine.csv` (**with `set_id`**), `df_schedule_final.csv`,
   `df_downtime_merged_concatenated.csv`. The engine writes back
   `df_schedule_final.csv`, `df_schedule_intermediate.csv`, `df_unscheduled_mo.csv`,
   `df_remaining_capacity.csv` (+ `.backup` copies for rollback).

> `rc.yaml` note: it still carries the **demo** project IDs and `backend: {}`
> (empty). It only matters for the `rc` CLI path, which we're not using. If you
> ever switch to the CLI, declare the backend component and update the IDs.

## 3. Deploy sequence (infra scripts)

All scripts read `infra/unified/.rapidcanvas` and need `RAPIDCANVAS_API_KEY` in
`.env` (or the environment).

```
# 1. (once) create target + write .rapidcanvas
bash infra/rc-init.sh --app-dir unified

# 2. deploy the FastAPI backend
bash infra/unified/deploy-backend.sh

# 3. deploy the DataApp (resolves FastAPI URL, bakes VITE_API_URL, triggers rebuild)
bash infra/unified/deploy-frontend.sh

# 4. verify + tail logs
bash infra/unified/verify-deployment.sh
bash infra/unified/fetch-logs.sh
```

## 4. Environment variables

| Var | Where | Set by | Notes |
|---|---|---|---|
| `RAPIDCANVAS_API_KEY` | `.env` (repo root) | you | required by all infra scripts |
| `VITE_API_URL` | `frontend/.env` | `deploy-frontend.sh` | points DataApp at deployed FastAPI |
| `VITE_CLAIMS_ENABLED` | `frontend/.env` | **you (manual)** | `true` to enable atomic claims |
| `VITE_PUBLIC_POSTHOG_KEY` / `_HOST` | `frontend/.env` | optional | analytics, if used |
| `LOCAL_MODE` | platform env | — | **must be unset** on platform |

## 5. Legacy

`infra/demo/` and `infra/multiuser/` are the old single-feature deploy targets
(demo, multi-user). They're superseded by `infra/unified/` and can be removed
once the unified target is live.
