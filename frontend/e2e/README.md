# E2E tests (Playwright)

Browser tests that drive the real scheduler UI against the **local** stack and assert
the go-live bug fixes end-to-end.

## Prerequisites

The local stack must be running, with fresh artifacts in `../data/current_schedule_*`:

```bash
# backend (repo root)
cd backend && LOCAL_MODE=1 ./.venv/bin/python -m uvicorn app:app --host 0.0.0.0 --port 8000

# frontend
cd frontend && yarn dev    # http://localhost:5173
```

The Playwright config reuses an already-running dev server (`reuseExistingServer`).

## Run

```bash
cd frontend
npx playwright test                      # all specs
npx playwright test bug009-printed-flip  # one spec
npx playwright test --headed             # watch it drive the browser
```

## What's covered

- `smoke.spec.ts` — app boots (MemoryRouter + seeded localStorage) and the Gantt renders.
- `bug003-month-label.spec.ts` — MO month label shows the **release** month (from the
  `batch` column), not the scheduled month. Reads the schedule CSV to find MOs whose
  release month differs from their scheduled month and asserts the rendered label; the
  test fails if no discriminating case is exercised.
- `bug009-printed-flip.spec.ts` — as Kari, selects a printed run MO and moves it to a
  different Kari-owned machine via the bulk "Add to Machine" flow (same cross-machine
  code path as drag), then asserts the PRINTED badge clears across **every** segment of
  that MO. Drag-and-drop pixel interaction is intentionally avoided (flaky with
  @hello-pangea/dnd); the shared flip logic is also covered by `utils.test.ts`.

## Notes

- The app uses `MemoryRouter`, so the site is chosen by seeding `localStorage`
  (`cabot.chm.scheduleSite`, `cabot.chm.plannerIdentity`) — see `fixtures.ts`.
- Tests rely on `data-*` hooks on the MO block (`data-testid="mo-block"`, `data-mo`,
  `data-printed`, `data-mo-month`, `data-machine`, `data-past`, `data-locked`).
- These tests never write to the RC platform; the bulk move mutates in-memory state
  only (no save/finalize), so local `data/` is left untouched.
