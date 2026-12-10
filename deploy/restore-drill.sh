#!/usr/bin/env bash
set -euo pipefail

# BAY Academy 2.0 — Quarterly / pre-launch local restore drill script (E8-02 / AC-OPS-02)
# Restores the latest encrypted backup into a temporary local PostgreSQL database via
# docker-compose.yml, runs Payload migrations, boots the app against the temporary DB,
# verifies GET /api/health returns 200 OK, and cleans up automatically.
#
# Usage:
#   deploy/restore-drill.sh [backup-name|local-path|latest] [options]
#
# Options:
#   --key <path|->         age private key file path (or '-' for stdin; or BACKUP_AGE_KEY_FILE env)
#   --temp-db <name>       Temporary drill DB name (default: bay_restore_drill)
#   --port <port>          Local port for temporary Next.js app check (default: 3199)
#   --keep-db              Keep temporary drill DB after completion (default: drop on exit)
#   -h, --help             Show usage

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${ROOT_DIR}/docker-compose.yml}"
ENV_FILE="${ENV_FILE:-${ROOT_DIR}/.env}"

BACKUP_TARGET="latest"
KEY_SOURCE="${BACKUP_AGE_KEY_FILE:-}"
DRILL_DB_NAME="${DRILL_DB_NAME:-bay_restore_drill}"
DRILL_PORT="${DRILL_PORT:-3199}"
KEEP_DB=0
DB_READY_TIMEOUT_SECONDS="${DB_READY_TIMEOUT_SECONDS:-40}"
HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-60}"
DRY_RUN="${DRY_RUN:-0}"

APP_PID=""
DB_CREATED=0
DRILL_LOG=""

log() {
  printf '[restore-drill] %s\n' "$1"
}

log_err() {
  printf '[restore-drill] ERROR: %s\n' "$1" >&2
}

log_dry() {
  printf '[DRY_RUN] %s\n' "$1"
}

usage() {
  cat >&2 <<EOF
Usage: $0 [backup-name|local-path|latest] [options]

Options:
  --key <path|->         age private key path or '-' (or set BACKUP_AGE_KEY_FILE)
  --temp-db <name>       Temporary DB name (default: bay_restore_drill)
  --port <port>          Local port for /api/health check (default: 3199)
  --keep-db              Keep temporary drill DB after drill finishes
  -h, --help             Show this help
EOF
}

load_env_defaults() {
  local file="$1"
  [ -f "$file" ] || return 0
  local line key val
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ "$line" =~ ^[[:space:]]*$ ]] && continue
    [[ "$line" != *=* ]] && continue
    key="${line%%=*}"
    val="${line#*=}"
    key="$(printf '%s' "$key" | tr -d '[:space:]')"
    [[ ! "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] && continue
    if [[ "$val" =~ ^\"(.*)\"$ ]]; then
      val="${BASH_REMATCH[1]}"
    elif [[ "$val" =~ ^\'(.*)\'$ ]]; then
      val="${BASH_REMATCH[1]}"
    fi
    if [ -z "${!key+x}" ]; then
      printf -v "$key" '%s' "$val"
      export "${key?}"
    fi
  done < "$file"
}

cleanup() {
  if [ -n "$APP_PID" ] && kill -0 "$APP_PID" 2>/dev/null; then
    log "Stopping temporary drill app process (PID ${APP_PID})..."
    kill "$APP_PID" 2>/dev/null || true
    wait "$APP_PID" 2>/dev/null || true
  fi
  if [ "$DB_CREATED" = "1" ] && [ "$KEEP_DB" = "0" ] && [ "$DRY_RUN" != "1" ]; then
    log "Dropping temporary drill database '${DRILL_DB_NAME}'..."
    docker compose --project-directory "$ROOT_DIR" -f "$COMPOSE_FILE" exec -T db \
      psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-bay}" -d postgres \
      -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DRILL_DB_NAME}' AND pid <> pg_backend_pid();" >/dev/null 2>&1 || true
    docker compose --project-directory "$ROOT_DIR" -f "$COMPOSE_FILE" exec -T db \
      psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-bay}" -d postgres \
      -c "DROP DATABASE IF EXISTS \"${DRILL_DB_NAME}\";" >/dev/null 2>&1 || true
  fi
  if [ -n "$DRILL_LOG" ] && [ -f "$DRILL_LOG" ]; then
    rm -f -- "$DRILL_LOG"
  fi
}

trap cleanup EXIT

parse_args() {
  local positional_set=0
  while [ $# -gt 0 ]; do
    case "$1" in
      --key)
        [ $# -lt 2 ] && { log_err "--key requires a file path or '-'"; exit 1; }
        KEY_SOURCE="$2"
        shift 2
        ;;
      --temp-db)
        [ $# -lt 2 ] && { log_err "--temp-db requires a database name"; exit 1; }
        DRILL_DB_NAME="$2"
        shift 2
        ;;
      --port)
        [ $# -lt 2 ] && { log_err "--port requires a port number"; exit 1; }
        DRILL_PORT="$2"
        shift 2
        ;;
      --keep-db)
        KEEP_DB=1
        shift
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      -*)
        log_err "Unknown option: $1"
        usage
        exit 1
        ;;
      *)
        if [ "$positional_set" = "0" ]; then
          BACKUP_TARGET="$1"
          positional_set=1
        else
          log_err "Unexpected extra argument: $1"
          usage
          exit 1
        fi
        shift
        ;;
    esac
  done
}

wait_for_local_db() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "docker compose --project-directory ${ROOT_DIR} -f ${COMPOSE_FILE} up -d db"
    log_dry "wait for local PostgreSQL db service to be ready"
    return 0
  fi

  docker compose --project-directory "$ROOT_DIR" -f "$COMPOSE_FILE" up -d db
  local elapsed=0
  while ((elapsed < DB_READY_TIMEOUT_SECONDS)); do
    if docker compose --project-directory "$ROOT_DIR" -f "$COMPOSE_FILE" exec -T db \
      pg_isready -U "${POSTGRES_USER:-bay}" -d "${POSTGRES_DB:-bay}" >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
    elapsed=$((elapsed + 2))
  done

  log_err "Local PostgreSQL container did not become ready within ${DB_READY_TIMEOUT_SECONDS}s."
  exit 1
}

wait_for_drill_health() {
  local url="http://127.0.0.1:${DRILL_PORT}/api/health"
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "poll ${url} until HTTP 200 with status=ok and db=ok (timeout ${HEALTH_TIMEOUT_SECONDS}s)"
    return 0
  fi

  local elapsed=0
  while ((elapsed < HEALTH_TIMEOUT_SECONDS)); do
    if node -e '
      fetch(process.argv[1])
        .then(async (r) => {
          if (!r.ok) process.exit(1);
          const body = JSON.parse(await r.text());
          process.exit(body.status === "ok" && body.db === "ok" ? 0 : 2);
        })
        .catch(() => process.exit(1));
    ' "$url" >/dev/null 2>&1; then
      log "Drill app healthcheck passed: ${url} returned 200 OK."
      return 0
    fi
    if [ -n "$APP_PID" ] && ! kill -0 "$APP_PID" 2>/dev/null; then
      log_err "Temporary drill app exited prematurely. Last log lines:"
      tail -n 40 "$DRILL_LOG" >&2 || true
      exit 1
    fi
    sleep 2
    elapsed=$((elapsed + 2))
  done

  log_err "Drill app did not pass /api/health within ${HEALTH_TIMEOUT_SECONDS}s."
  tail -n 40 "$DRILL_LOG" >&2 || true
  exit 1
}

main() {
  parse_args "$@"
  load_env_defaults "$ENV_FILE"

  if [[ ! "$DRILL_DB_NAME" =~ ^[a-zA-Z0-9_]+$ ]]; then
    log_err "Invalid --temp-db name: '${DRILL_DB_NAME}'"
    exit 1
  fi
  if [[ ! "$DRILL_PORT" =~ ^[0-9]+$ ]]; then
    log_err "Invalid --port: '${DRILL_PORT}'"
    exit 1
  fi

  local pg_user="${POSTGRES_USER:-bay}"
  local pg_pass="${POSTGRES_PASSWORD:-bay_local_dev}"
  local drill_db_uri="postgres://${pg_user}:${pg_pass}@127.0.0.1:5432/${DRILL_DB_NAME}"

  log "Starting local restore drill (backup=${BACKUP_TARGET}, temp_db=${DRILL_DB_NAME}, port=${DRILL_PORT})..."

  wait_for_local_db

  local -a restore_args=("$BACKUP_TARGET" "--target" "local" "--temp-db" "$DRILL_DB_NAME")
  if [ -n "$KEY_SOURCE" ]; then
    restore_args+=("--key" "$KEY_SOURCE")
  fi

  if [ "$DRY_RUN" = "1" ]; then
    DRY_RUN=1 DEPLOY_DIR="$ROOT_DIR" COMPOSE_FILE="$COMPOSE_FILE" ENV_FILE="$ENV_FILE" \
      "${SCRIPT_DIR}/restore.sh" "${restore_args[@]}"
    log_dry "DATABASE_URI=postgres://${pg_user}:***@127.0.0.1:5432/${DRILL_DB_NAME} pnpm payload migrate"
    log_dry "start temporary app on http://127.0.0.1:${DRILL_PORT} with DRILL_DB '${DRILL_DB_NAME}'"
    wait_for_drill_health
    if [ "$KEEP_DB" = "0" ]; then
      log_dry "DROP DATABASE IF EXISTS \"${DRILL_DB_NAME}\""
    fi
    log "DRY_RUN restore drill completed."
    return 0
  fi

  DB_CREATED=1
  DEPLOY_DIR="$ROOT_DIR" COMPOSE_FILE="$COMPOSE_FILE" ENV_FILE="$ENV_FILE" \
    "${SCRIPT_DIR}/restore.sh" "${restore_args[@]}"

  log "Running Payload migrations against restored temp DB '${DRILL_DB_NAME}'..."
  (
    cd "$ROOT_DIR" || exit 1
    DATABASE_URI="$drill_db_uri" \
      PAYLOAD_SECRET="${PAYLOAD_SECRET:-local-restore-drill-secret-not-for-production-0123456789}" \
      PRIVACY_HASH_SALT="${PRIVACY_HASH_SALT:-local-restore-drill-salt-not-for-production-0123456789}" \
      pnpm payload migrate
  )

  DRILL_LOG="$(mktemp)"
  log "Starting temporary app on port ${DRILL_PORT} to verify /api/health..."
  (
    cd "$ROOT_DIR" || exit 1
    if [ ! -f "${ROOT_DIR}/.next/BUILD_ID" ]; then
      log "No local .next production build found; running pnpm build first..."
      pnpm build
    fi
    CI=true \
      SITE_ENV=local \
      NEXT_PUBLIC_SITE_URL="http://127.0.0.1:${DRILL_PORT}" \
      DATABASE_URI="$drill_db_uri" \
      PAYLOAD_SECRET="${PAYLOAD_SECRET:-local-restore-drill-secret-not-for-production-0123456789}" \
      PRIVACY_HASH_SALT="${PRIVACY_HASH_SALT:-local-restore-drill-salt-not-for-production-0123456789}" \
      exec pnpm exec next start -H 127.0.0.1 -p "$DRILL_PORT"
  ) > "$DRILL_LOG" 2>&1 &
  APP_PID="$!"

  wait_for_drill_health

  printf '\n[restore-drill] DIỄN TẬP KHÔI PHỤC THÀNH CÔNG (backup=%s, db=%s, /api/health=200 OK).\n' \
    "$BACKUP_TARGET" "$DRILL_DB_NAME"
}

main "$@"
