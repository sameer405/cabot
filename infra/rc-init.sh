#!/bin/bash
# RapidCanvas Init Script — creates project, DataApp, and FastAPI app via API
set +e

echo "=========================================="
echo "RapidCanvas Init Script"
echo "=========================================="

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR" && git rev-parse --show-toplevel)"
cd "$PROJECT_ROOT"

MAX_RETRIES="${MAX_RETRIES:-3}"
RETRY_DELAY="${RETRY_DELAY:-5}"

curl_with_retry() {
  local attempt=1
  local response
  local http_status
  local curl_exit

  while [ $attempt -le $MAX_RETRIES ]; do
    response=$(curl -s -w "\n[HTTP_STATUS]:%{http_code}" "$@" 2>&1)
    curl_exit=$?
    http_status=$(echo "$response" | grep "\[HTTP_STATUS\]" | cut -d':' -f2)

    if [ $curl_exit -eq 0 ] && [[ "$http_status" =~ ^2[0-9][0-9]$ ]]; then
      echo "$response"
      return 0
    fi

    if [ $curl_exit -ne 0 ] || [[ "$http_status" =~ ^5[0-9][0-9]$ ]] || [ "$http_status" = "429" ]; then
      echo "[RETRY] Attempt $attempt/$MAX_RETRIES failed (HTTP: $http_status, curl: $curl_exit)" >&2
      if [ $attempt -lt $MAX_RETRIES ]; then
        local delay=$((RETRY_DELAY * attempt))
        echo "[RETRY] Waiting ${delay}s before retry..." >&2
        sleep $delay
      fi
      ((attempt++))
    else
      echo "$response"
      return 1
    fi
  done

  echo "[ERROR] All $MAX_RETRIES attempts failed" >&2
  echo "$response"
  return 1
}

# Load .env
if [ -f "$PROJECT_ROOT/.env" ]; then
  export $(grep -v '^#' "$PROJECT_ROOT/.env" | xargs)
fi

API_HOST="${RAPIDCANVAS_API_HOST:-https://app.rapidcanvas.ai}"

if [ -z "$RAPIDCANVAS_API_KEY" ]; then
  echo "[ERROR] RAPIDCANVAS_API_KEY environment variable not set"
  exit 1
fi

# Defaults
PROJECT_NAME=""
PROJECT_ID=""
DATAAPP_NAME=""
FASTAPI_NAME=""
ENV_TYPE="SMALL"
SKIP_DATAAPP=false
SKIP_FASTAPI=false
APP_DIR=""
BACKEND_PATH_VAL="backend"
DASHBOARD_PATH_VAL="frontend"
ACCESS_TYPE="WORKSPACE" # [WORKSPACE, RAPIDCANVAS]

# Parse arguments
while [[ $# -gt 0 ]]; do
  case $1 in
    --project-name) PROJECT_NAME="$2"; shift 2 ;;
    --project-id) PROJECT_ID="$2"; shift 2 ;;
    --dataapp-name) DATAAPP_NAME="$2"; shift 2 ;;
    --fastapi-name) FASTAPI_NAME="$2"; shift 2 ;;
    --env-type) ENV_TYPE="$2"; shift 2 ;;
    --skip-dataapp) SKIP_DATAAPP=true; shift ;;
    --skip-fastapi) SKIP_FASTAPI=true; shift ;;
    --app-dir) APP_DIR="$2"; shift 2 ;;
    --backend-path) BACKEND_PATH_VAL="$2"; shift 2 ;;
    --dashboard-path) DASHBOARD_PATH_VAL="$2"; shift 2 ;;
    --access-type) ACCESS_TYPE="$2"; shift 2 ;;
    *) echo "[ERROR] Unknown argument: $1"; exit 1 ;;
  esac
done

if [[ "$ACCESS_TYPE" != "RAPIDCANVAS" && "$ACCESS_TYPE" != "WORKSPACE" ]]; then
  echo "[ERROR] --access-type must be RAPIDCANVAS or WORKSPACE"
  exit 1
fi

if [ -z "$PROJECT_NAME" ] && [ -z "$PROJECT_ID" ]; then
  echo "[ERROR] Provide --project-name or --project-id"
  exit 1
fi

# Default app names based on project name
BASE_NAME="${PROJECT_NAME:-project}"
DATAAPP_NAME="${DATAAPP_NAME:-${BASE_NAME}-frontend}"
FASTAPI_NAME="${FASTAPI_NAME:-${BASE_NAME}-backend}"

echo ""
echo "=========================================="
echo "Step 1: Get Bearer token"
echo "=========================================="

TOKEN_RESPONSE=$(curl_with_retry "$API_HOST/api/access_key/token" \
  -H "X-API-KEY: $RAPIDCANVAS_API_KEY" \
  -H "Accept: application/json")

if [ $? -ne 0 ]; then
  echo "[ERROR] Failed to get Bearer token"
  exit 1
fi

TOKEN_BODY=$(echo "$TOKEN_RESPONSE" | grep -v "\[HTTP_STATUS\]")
BEARER_TOKEN=$(echo "$TOKEN_BODY" | jq -r '.token // .access_token // .' 2>/dev/null)
if [ -z "$BEARER_TOKEN" ] || [ "$BEARER_TOKEN" == "null" ]; then
  BEARER_TOKEN=$(echo "$TOKEN_BODY" | tr -d '"')
fi

echo "[OK] Bearer token obtained"

# Step 2: Create or use project
echo ""
echo "=========================================="
echo "Step 2: Project"
echo "=========================================="

if [ -n "$PROJECT_NAME" ] && [ -z "$PROJECT_ID" ]; then
  echo "[INFO] Creating project: $PROJECT_NAME"

  PROJECT_RESPONSE=$(curl_with_retry -X POST "$API_HOST/api/v2/projects" \
    -H "Authorization: Bearer $BEARER_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"name\":\"$PROJECT_NAME\"}")

  if [ $? -ne 0 ]; then
    echo "[ERROR] Failed to create project"
    exit 1
  fi

  PROJECT_BODY=$(echo "$PROJECT_RESPONSE" | grep -v "\[HTTP_STATUS\]")
  PROJECT_ID=$(echo "$PROJECT_BODY" | jq -r '.id // .projectId // empty' 2>/dev/null)

  if [ -z "$PROJECT_ID" ] || [ "$PROJECT_ID" == "null" ]; then
    echo "[ERROR] Could not extract project ID from response:"
    echo "$PROJECT_BODY" | jq . 2>/dev/null || echo "$PROJECT_BODY"
    exit 1
  fi

  echo "[OK] Project created: $PROJECT_ID"

  # Share the project so it's visible to users.
  # Projects created via API key are owned by the RC default user and not visible to anyone else.
  echo "[INFO] Sharing project with tenant users..."
  SHARE_RESPONSE=$(curl_with_retry -X POST "$API_HOST/api/resource-access/add-or-update" \
    -H "Authorization: Bearer $BEARER_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"resourceId\":\"$PROJECT_ID\",\"resourceType\":\"PROJECT\",\"add\":[{\"accessType\":\"$ACCESS_TYPE\"}]}")

  if [ $? -ne 0 ]; then
    echo "[WARN] Failed to share project — it may not be visible in the UI. Share manually via Settings → Sharing."
  else
    echo "[OK] Project shared with tenant"
  fi
else
  echo "[INFO] Using existing project: $PROJECT_ID"
fi

# Step 3: Get or create REACTJS TENANT app template (needed for DataApp)
# IMPORTANT: DataApps MUST use a TENANT template, not a SYSTEM template.
# SYSTEM templates are read-only — the deploy script's PUT to update
# buildStatus will return 500 if the template is SYSTEM-owned.
TEMPLATE_ID=""
if [ "$SKIP_DATAAPP" = false ]; then
  echo ""
  echo "=========================================="
  echo "Step 3: Get DataApp template"
  echo "=========================================="

  TEMPLATE_RESPONSE=$(curl_with_retry "$API_HOST/api/app-templates" \
    -H "Authorization: Bearer $BEARER_TOKEN" \
    -H "Accept: application/json")

  if [ $? -ne 0 ]; then
    echo "[ERROR] Failed to fetch app templates"
    exit 1
  fi

  TEMPLATE_BODY=$(echo "$TEMPLATE_RESPONSE" | grep -v "\[HTTP_STATUS\]")

  # Priority 1: Find an existing TENANT REACTJS template
  TEMPLATE_ID=$(echo "$TEMPLATE_BODY" | jq -r '[.[] | select(.appType == "REACTJS" and .source == "TENANT")] | .[0].id // empty' 2>/dev/null)

  if [ -n "$TEMPLATE_ID" ] && [ "$TEMPLATE_ID" != "null" ]; then
    echo "[OK] Found existing TENANT template: $TEMPLATE_ID"
  else
    # Priority 2: No TENANT template exists — create one
    echo "[INFO] No TENANT REACTJS template found, creating one..."
    TEMPLATE_NAME="${BASE_NAME}_frontend_template"

    CREATE_TPL_RESPONSE=$(curl_with_retry -X POST "$API_HOST/api/app-templates" \
      -H "Authorization: Bearer $BEARER_TOKEN" \
      -H "Content-Type: application/json" \
      -d "{\"name\":\"$TEMPLATE_NAME\",\"appType\":\"REACTJS\",\"source\":\"TENANT\",\"status\":\"ACTIVE\",\"buildStatus\":\"UNBUILT\"}")

    if [ $? -ne 0 ]; then
      echo "[ERROR] Failed to create TENANT template"
      exit 1
    fi

    CREATE_TPL_BODY=$(echo "$CREATE_TPL_RESPONSE" | grep -v "\[HTTP_STATUS\]")
    TEMPLATE_ID=$(echo "$CREATE_TPL_BODY" | jq -r '.id // empty' 2>/dev/null)

    if [ -z "$TEMPLATE_ID" ] || [ "$TEMPLATE_ID" == "null" ]; then
      echo "[ERROR] Could not extract template ID from response:"
      echo "$CREATE_TPL_BODY" | jq . 2>/dev/null || echo "$CREATE_TPL_BODY"
      exit 1
    fi

    echo "[OK] Created TENANT template: $TEMPLATE_ID ($TEMPLATE_NAME)"
  fi
fi

# Step 4: Create DataApp
DATAAPP_ID=""
if [ "$SKIP_DATAAPP" = false ]; then
  echo ""
  echo "=========================================="
  echo "Step 4: Create DataApp"
  echo "=========================================="

  # Check for existing DataApps in this project
  echo "[INFO] Checking for existing DataApps in project..."
  EXISTING_DA_RESPONSE=$(curl_with_retry "$API_HOST/api/dataapps?projectId=$PROJECT_ID" \
    -H "Authorization: Bearer $BEARER_TOKEN" \
    -H "Accept: application/json")

  EXISTING_DA_LIST=""
  if [ $? -eq 0 ]; then
    EXISTING_DA_BODY=$(echo "$EXISTING_DA_RESPONSE" | grep -v "\[HTTP_STATUS\]")
    EXISTING_DA_LIST=$(echo "$EXISTING_DA_BODY" | jq -r '.[] | "\(.id)  \(.name)"' 2>/dev/null)
  fi

  if [ -n "$EXISTING_DA_LIST" ]; then
    echo "[INFO] Existing DataApps in this project:"
    echo "$EXISTING_DA_LIST" | while IFS= read -r line; do echo "  - $line"; done
    echo ""
    echo "  [R] Reuse an existing DataApp"
    echo "  [N] Create new DataApp (will use name: ${DATAAPP_NAME}-v2)"
    read -rp "  Choice [R/n]: " DA_CHOICE
    DA_CHOICE="${DA_CHOICE:-R}"

    if [[ "$DA_CHOICE" =~ ^[Rr]$ ]]; then
      MATCH_ID=$(echo "$EXISTING_DA_BODY" | jq -r --arg name "$DATAAPP_NAME" \
        '[.[] | select(.name == $name)] | .[0].id // empty' 2>/dev/null)
      if [ -n "$MATCH_ID" ] && [ "$MATCH_ID" != "null" ]; then
        DATAAPP_ID="$MATCH_ID"
        echo "[OK] Reusing DataApp '$DATAAPP_NAME': $DATAAPP_ID"
      else
        FIRST_ID=$(echo "$EXISTING_DA_BODY" | jq -r '.[0].id // empty' 2>/dev/null)
        FIRST_NAME=$(echo "$EXISTING_DA_BODY" | jq -r '.[0].name // empty' 2>/dev/null)
        read -rp "  No exact name match. Reuse '$FIRST_NAME' ($FIRST_ID)? [Y/n]: " REUSE_FIRST
        REUSE_FIRST="${REUSE_FIRST:-Y}"
        if [[ "$REUSE_FIRST" =~ ^[Yy]$ ]]; then
          DATAAPP_ID="$FIRST_ID"
          echo "[OK] Reusing DataApp '$FIRST_NAME': $DATAAPP_ID"
        else
          read -rp "  Enter DataApp ID to reuse: " DATAAPP_ID
          echo "[OK] Reusing DataApp: $DATAAPP_ID"
        fi
      fi
    else
      DATAAPP_NAME="${DATAAPP_NAME}-v2"
      echo "[INFO] Creating DataApp: $DATAAPP_NAME"
    fi
  fi

  if [ -z "$DATAAPP_ID" ] || [ "$DATAAPP_ID" == "null" ]; then
    echo "[INFO] Creating DataApp: $DATAAPP_NAME"

    DATAAPP_RESPONSE=$(curl_with_retry -X POST "$API_HOST/api/dataapps" \
      -H "Authorization: Bearer $BEARER_TOKEN" \
      -H "Content-Type: application/json" \
      -d "{\"name\":\"$DATAAPP_NAME\",\"projectId\":\"$PROJECT_ID\",\"appTemplateId\":\"$TEMPLATE_ID\",\"envType\":\"$ENV_TYPE\",\"params\":{}}")

    if [ $? -ne 0 ]; then
      echo "[ERROR] Failed to create DataApp. The API returns a generic 500 for name conflicts."
      echo "[HINT] Check existing apps: GET $API_HOST/api/dataapps?projectId=$PROJECT_ID"
      exit 1
    fi

    DATAAPP_BODY=$(echo "$DATAAPP_RESPONSE" | grep -v "\[HTTP_STATUS\]")
    DATAAPP_ID=$(echo "$DATAAPP_BODY" | jq -r '.id // empty' 2>/dev/null)

    if [ -z "$DATAAPP_ID" ] || [ "$DATAAPP_ID" == "null" ]; then
      echo "[ERROR] Could not extract DataApp ID from response:"
      echo "$DATAAPP_BODY" | jq . 2>/dev/null || echo "$DATAAPP_BODY"
      exit 1
    fi

    echo "[OK] DataApp created: $DATAAPP_ID"
  fi
else
  echo "[SKIP] DataApp creation skipped"
fi

# Step 5: Create FastAPI app
CREATED_FASTAPI_ID=""
if [ "$SKIP_FASTAPI" = false ]; then
  echo ""
  echo "=========================================="
  echo "Step 5: Create FastAPI app"
  echo "=========================================="

  # Check for existing FastAPI apps in this project
  echo "[INFO] Checking for existing FastAPI apps in project..."
  EXISTING_FA_RESPONSE=$(curl_with_retry "$API_HOST/api/fastapi?projectId=$PROJECT_ID" \
    -H "Authorization: Bearer $BEARER_TOKEN" \
    -H "Accept: application/json")

  EXISTING_FA_LIST=""
  if [ $? -eq 0 ]; then
    EXISTING_FA_BODY=$(echo "$EXISTING_FA_RESPONSE" | grep -v "\[HTTP_STATUS\]")
    EXISTING_FA_LIST=$(echo "$EXISTING_FA_BODY" | jq -r '.[] | "\(.id)  \(.name)"' 2>/dev/null)
  fi

  if [ -n "$EXISTING_FA_LIST" ]; then
    echo "[INFO] Existing FastAPI apps in this project:"
    echo "$EXISTING_FA_LIST" | while IFS= read -r line; do echo "  - $line"; done
    echo ""
    echo "  [R] Reuse an existing FastAPI app"
    echo "  [N] Create new FastAPI app (will use name: ${FASTAPI_NAME}-v2)"
    read -rp "  Choice [R/n]: " FA_CHOICE
    FA_CHOICE="${FA_CHOICE:-R}"

    if [[ "$FA_CHOICE" =~ ^[Rr]$ ]]; then
      MATCH_ID=$(echo "$EXISTING_FA_BODY" | jq -r --arg name "$FASTAPI_NAME" \
        '[.[] | select(.name == $name)] | .[0].id // empty' 2>/dev/null)
      if [ -n "$MATCH_ID" ] && [ "$MATCH_ID" != "null" ]; then
        CREATED_FASTAPI_ID="$MATCH_ID"
        echo "[OK] Reusing FastAPI app '$FASTAPI_NAME': $CREATED_FASTAPI_ID"
      else
        FIRST_ID=$(echo "$EXISTING_FA_BODY" | jq -r '.[0].id // empty' 2>/dev/null)
        FIRST_NAME=$(echo "$EXISTING_FA_BODY" | jq -r '.[0].name // empty' 2>/dev/null)
        read -rp "  No exact name match. Reuse '$FIRST_NAME' ($FIRST_ID)? [Y/n]: " REUSE_FIRST
        REUSE_FIRST="${REUSE_FIRST:-Y}"
        if [[ "$REUSE_FIRST" =~ ^[Yy]$ ]]; then
          CREATED_FASTAPI_ID="$FIRST_ID"
          echo "[OK] Reusing FastAPI app '$FIRST_NAME': $CREATED_FASTAPI_ID"
        else
          read -rp "  Enter FastAPI ID to reuse: " CREATED_FASTAPI_ID
          echo "[OK] Reusing FastAPI app: $CREATED_FASTAPI_ID"
        fi
      fi
    else
      FASTAPI_NAME="${FASTAPI_NAME}-v2"
      echo "[INFO] Creating FastAPI app: $FASTAPI_NAME"
    fi
  fi

  if [ -z "$CREATED_FASTAPI_ID" ] || [ "$CREATED_FASTAPI_ID" == "null" ]; then
    echo "[INFO] Creating FastAPI app: $FASTAPI_NAME"

    FASTAPI_RESPONSE=$(curl_with_retry -X POST "$API_HOST/api/fastapi" \
      -H "Authorization: Bearer $BEARER_TOKEN" \
      -H "Content-Type: application/json" \
      -d "{\"name\":\"$FASTAPI_NAME\",\"projectId\":\"$PROJECT_ID\",\"envType\":\"$ENV_TYPE\"}")

    if [ $? -ne 0 ]; then
      echo "[ERROR] Failed to create FastAPI app. The API returns a generic 500 for name conflicts."
      echo "[HINT] Check existing apps: GET $API_HOST/api/fastapi?projectId=$PROJECT_ID"
      exit 1
    fi

    FASTAPI_BODY=$(echo "$FASTAPI_RESPONSE" | grep -v "\[HTTP_STATUS\]")
    CREATED_FASTAPI_ID=$(echo "$FASTAPI_BODY" | jq -r '.id // empty' 2>/dev/null)

    if [ -z "$CREATED_FASTAPI_ID" ] || [ "$CREATED_FASTAPI_ID" == "null" ]; then
      echo "[ERROR] Could not extract FastAPI ID from response:"
      echo "$FASTAPI_BODY" | jq . 2>/dev/null || echo "$FASTAPI_BODY"
      exit 1
    fi

    echo "[OK] FastAPI app created: $CREATED_FASTAPI_ID"
  fi
else
  echo "[SKIP] FastAPI creation skipped"
fi

# Step 6: Write IDs to .rapidcanvas
echo ""
echo "=========================================="
echo "Step 6: Write config"
echo "=========================================="

if [ -n "$APP_DIR" ]; then
  CONFIG_DIR="$SCRIPT_DIR/$APP_DIR"
else
  CONFIG_DIR="$SCRIPT_DIR"
fi
CONFIG_FILE="$CONFIG_DIR/.rapidcanvas"
mkdir -p "$CONFIG_DIR"

cat > "$CONFIG_FILE" <<EOF
# RapidCanvas Configuration (auto-generated by rc-init.sh)

# Project
PROJECT_ID=$PROJECT_ID

# Backend (FastAPI)
backendPath=$BACKEND_PATH_VAL
FASTAPI_ID=$CREATED_FASTAPI_ID
API_PREFIX=

# Frontend (DataApp)
dashboardPath=$DASHBOARD_PATH_VAL
DATAAPP_ID=$DATAAPP_ID
EOF

echo "[OK] Config written to $CONFIG_FILE"
cat "$CONFIG_FILE"

echo ""
echo "=========================================="
echo "[SUCCESS] RapidCanvas init complete!"
echo "  Project ID:  $PROJECT_ID"
[ -n "$DATAAPP_ID" ] && echo "  DataApp ID:  $DATAAPP_ID"
[ -n "$CREATED_FASTAPI_ID" ] && echo "  FastAPI ID:  $CREATED_FASTAPI_ID"
echo "  Config:      $CONFIG_FILE"
echo "=========================================="
