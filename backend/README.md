# Cabot DataApp FastAPI (merged, BYOF)

Single FastAPI app that merges the Northfield (NFLD) and Waterbury (WTBY)
schedule finalization backends into one deployable service.

## Routes

The site is embedded in the URL path so both sites can live side by side:

- Northfield: `/api/v1/schedule/nfld/finalize` (+ legacy `/api/v2/predict/nfld/{slug}`)
- Waterbury:  `/api/v1/schedule/wtby/finalize` (+ legacy `/api/v2/predict/wtby/{slug}`)
- Abandon MOs: `POST /api/v1/mo/abandon`
- Health:     `/health`
- DB health:  `/db-health` (live connection + table listing — remove / protect before production)

### Abandon MOs

Writes one row per MO into `rapid_canvas.inbound.abandoned_mo`.

Request body (JSON):

```json
{
  "mo_numbers": ["MO3441162", 3441163],
  "reason": "Yarn shortage",
  "abandoned_by": "ravi@rapidcanvas.ai",   // optional, falls back to X-RC-User header then "unknown"
  "site": "nfld",                           // optional, informational
  "mo_metadata": [                          // optional, aligned with mo_numbers by index
    {"sku": "A", "ordered_qty": 120},
    {}
  ]
}
```

The service populates `abandoned_time` automatically with UTC now and
normalizes `"MO3441162"` → bigint `3441162` before insert.

All string columns on `inbound.abandoned_mo` are `varchar(256)`; multi-char
reasons / usernames / sku values land intact.

## Run

```bash
pip install -r requirements.txt
uvicorn app:app --reload --host 0.0.0.0 --port 8000
```

BYOF: set `CONTEXT_PATH` and platform env per RapidCanvas docs.

### SQL Server configuration (rc-fastapi-sqldb skill)

DB access lives in `db_setup.py` at the project root. On RapidCanvas, the
module auto-detects the platform and pulls credentials from **workspace
Secrets** (`RC_SECRET_MAP` in `db_setup.py`); locally it falls back to env
vars loaded from `.env` via `python-dotenv`.

Create these Secrets in the RC workspace (Settings → Secrets):

| Secret key | Required? | Notes |
| --- | --- | --- |
| `MSSQL_PASSWORD` | **yes** | the only one that must be a Secret |
| `MSSQL_USER` | optional | defaults to `rapid_canvas_user` |
| `MSSQL_HOST` | optional | defaults to the Cabot RDS instance |
| `MSSQL_PORT` | optional | defaults to `1433` |
| `MSSQL_DATABASE` | optional | defaults to `rapid_canvas` |
| `DB_TYPE` | optional | defaults to `mssql` (skill also supports `mysql`/`postgresql`/`sqlite`) |

Local `.env` example:

```env
DB_TYPE=mssql
MSSQL_HOST=apps-database-01.cn1bn6utijsz.us-east-2.rds.amazonaws.com
MSSQL_PORT=1433
MSSQL_USER=rapid_canvas_user
MSSQL_PASSWORD=<your-password>
MSSQL_DATABASE=rapid_canvas
# optional: if the DB is only reachable from the RC VPC, uncomment this
# to fall back to a local SQLite file during local dev
# DB_LOCAL_FALLBACK=true
```

> If you change `RC_SECRET_MAP` so a Secret has a different name in the RC UI
> (e.g. workspace Secret is `CABOT_DB_PASS`), point the mapping to it:
> `"MSSQL_PASSWORD": "CABOT_DB_PASS"`.

Verify with `curl http://localhost:8000/db-health` — a working setup returns
`"status": "connected"` plus the masked URL and the list of tables visible
in the `inbound` schema.

### SQL Server driver — `pymssql` (no OS install)

The service uses `pymssql` (SQLAlchemy dialect `mssql+pymssql`) rather than
`pyodbc`. The `pymssql` wheel is self-contained — no `msodbcsql18`, no
`unixodbc`, nothing to `apt-get` on the BYOF image. Just make sure the
Python process has network access to `MSSQL_HOST:MSSQL_PORT` (1433).

If you previously had a deps cache that pinned `pyodbc`, trigger a cold
rebuild on BYOF (bump the `requirements.txt` hash) so `pymssql` actually
lands in `/app/data/.deps`.

## Layout

- `app.py` — FastAPI app, mounts all routers, wires `init_db()` in the lifespan.
- `db_setup.py` — SQLAlchemy engine + `get_session()` + `AbandonedMO` ORM model
  + `test_connection()`. Generated from the `rc-fastapi-sqldb` skill, extended
  with an MSSQL branch.
- `routers/nfld_schedule.py`, `routers/wtby_schedule.py` — per-site routes.
- `routers/abandoned_mo.py` — `POST /api/v1/mo/abandon`.
- `services/schedule_service.py` — dispatches to the right recipe per site.
- `services/abandon_mo_service.py` — inserts one row per MO via `get_session()`.
- `services/artifact_client.py` — shared artifact upload/download helpers.
- `ps_recipes/update_edit_nfld.py`, `ps_recipes/update_edit_wtby.py` —
  per-site scheduling logic (unchanged business logic).
- `models/requests.py` — shared request schemas.
