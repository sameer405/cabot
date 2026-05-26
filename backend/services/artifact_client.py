"""Shared helpers for downloading/uploading artifacts via RapidCanvas signed URLs.

Both the NFLD and WTBY recipes used to carry identical copies of these helpers;
they now live in one place so the merged service has a single implementation.

When `LOCAL_MODE=1` is set, both upload and download short-circuit to direct
file I/O under `<repo>/data/<artifact_path>` so the recipes work locally with
no platform connectivity.
"""

import json
import os
import shutil
from pathlib import Path

import requests

import config


_LOCAL_DATA_ROOT = Path(__file__).resolve().parent.parent.parent / "data"


def _is_local_mode() -> bool:
    return os.environ.get("LOCAL_MODE") == "1"


def _local_path(artifact_path: str) -> Path:
    """Resolve `current_schedule_nfld/df_x.csv`-style paths under data/."""
    return (_LOCAL_DATA_ROOT / artifact_path).resolve()


def get_platform_base_url(context=None) -> str:
    """Return the RapidCanvas platform API base URL (with trailing slash)."""
    host = os.environ.get("RC_PYTHON_CLIENT_HOST", "https://app.rapidcanvas.ai/api")
    if not host.endswith("/"):
        host += "/"
    return host


def upload_artifact_file(token: str, artifact_path: str, file_path: str, context=None) -> bool:
    if not artifact_path or not file_path:
        print("usage: upload_artifact_file(<artifact_path>, <file_path>)")
        return False

    p = Path(file_path)
    if not p.is_file():
        print(f"error: file not found: {file_path}")
        return False

    # Local-mode shortcut: copy the locally-built file straight into data/.
    if _is_local_mode():
        dest = _local_path(artifact_path)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, dest)
        print(f"[LOCAL] copied {file_path} -> {dest}")
        return True

    base_url = get_platform_base_url(context)

    url = f"{base_url}v2/artifacts/signed-url"
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json",
    }

    try:
        resp = requests.get(url, headers=headers, params={"path": artifact_path}, timeout=30)
    except requests.RequestException as e:
        print(f"error: failed to fetch signed URL ({e})")
        return False

    if not (200 <= resp.status_code < 300):
        print(f"error: failed to fetch signed URL (HTTP {resp.status_code})")
        print(resp.text)
        return False

    try:
        body = resp.json()
    except ValueError:
        print("error: response was not valid JSON")
        print(resp.text)
        return False

    signed_url = body.get("signedUrl")
    upload_headers = body.get("headers") or {}

    if not signed_url:
        print("error: signedUrl missing in response")
        print(json.dumps(body, indent=2))
        return False

    if not isinstance(upload_headers, dict):
        upload_headers = {}

    print(f"Uploading '{file_path}' to signed URL...")

    def put_file() -> requests.Response:
        with p.open("rb") as fh:
            return requests.put(signed_url, headers=upload_headers, data=fh, timeout=120)

    def post_file() -> requests.Response:
        with p.open("rb") as fh:
            return requests.post(signed_url, headers=upload_headers, data=fh, timeout=120)

    try:
        up = put_file()
        print(f"HTTP {up.status_code}")
        if up.status_code == 405:
            print("PUT not allowed; retrying with POST...")
            up = post_file()
            print(f"HTTP {up.status_code}")
    except requests.RequestException as e:
        print(f"error: upload failed ({e})")
        return False

    return 200 <= up.status_code < 300


def get_artifact_file(token: str, file_name: str, context=None) -> str:
    # Local-mode shortcut: return the path under data/ directly.
    if _is_local_mode():
        src = _local_path(file_name)
        if not src.is_file():
            raise RuntimeError(f"[LOCAL] file not found: {src}")
        print(f"[LOCAL] reading {src}")
        return str(src)

    base_url = get_platform_base_url(context)
    url = f"{base_url}v2/artifacts/download-signed-url"
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    params = {"path": file_name}
    response = requests.get(url, params=params, headers=headers)
    response.raise_for_status()
    data = response.json()
    signed_url = data["signedUrl"]
    download_headers = data["headers"]
    response = requests.get(signed_url, headers=download_headers)

    output_path = os.path.join(config.TEMP_DIR, file_name)
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    if response.status_code == 200:
        with open(output_path, "wb") as f:
            f.write(response.content)
    else:
        raise RuntimeError(f"Failed to download file. Status code: {response.status_code}")
    return output_path
