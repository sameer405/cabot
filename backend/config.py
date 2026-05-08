import os
import tempfile

TEMP_DIR = os.environ.get("TEMP_DIR", os.path.join(tempfile.gettempdir(), "cabot_fastapi"))
os.makedirs(TEMP_DIR, exist_ok=True)

# SQL Server connection config lives in `db_setup.py` (env vars / RC Secrets)
# per the rc-fastapi-sqldb skill. The schema/table below are kept here as
# app-level constants for anything that wants to log or render a fully-qualified
# table reference.
ABANDONED_MO_SCHEMA = os.environ.get("ABANDONED_MO_SCHEMA", "inbound")
ABANDONED_MO_TABLE = os.environ.get("ABANDONED_MO_TABLE", "abandoned_mo")
