#!/usr/bin/env bash
set -euo pipefail

# BAY Academy 2.0 — Idempotent production deploy script (E8-01 / AC-OPS-03)
# Usage: deploy/deploy.sh <commit-sha>
# Optional env:
#   DEPLOY_DIR=/srv/bay
#   COMPOSE_FILE=/srv/bay/docker-compose.prod.yml
#   BACKUP_DIR=/srv/bay/backups
#   IMAGE_REPO=ghcr.io/<owner>/bay-academy
#   GHCR_REGISTRY=ghcr.io
#   GHCR_USER=<owner>
#   GHCR_TOKEN=<token>             # or GHCR_TOKEN_FROM_STDIN=1 (preferred for CI SSH)
#   HEALTH_TIMEOUT_SECONDS=60
#   HEALTH_INTERVAL_SECONDS=2
#   KEEP_BACKUPS=5
#   KEEP_IMAGES=3
#   DRY_RUN=0                      # set DRY_RUN=1 to print commands without executing

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="${DEPLOY_DIR:-/srv/bay}"
COMPOSE_FILE="${COMPOSE_FILE:-${DEPLOY_DIR}/docker-compose.prod.yml}"
BACKUP_DIR="${BACKUP_DIR:-${DEPLOY_DIR}/backups}"
CURRENT_FILE="${CURRENT_FILE:-${DEPLOY_DIR}/CURRENT}"
PREVIOUS_FILE="${PREVIOUS_FILE:-${DEPLOY_DIR}/PREVIOUS}"
LOCK_FILE="${LOCK_FILE:-${DEPLOY_DIR}/.deploy.lock}"
IMAGE_REPO="${IMAGE_REPO:-ghcr.io/kjmxoan/bay-academy}"
GHCR_REGISTRY="${GHCR_REGISTRY:-ghcr.io}"
GHCR_USER="${GHCR_USER:-kjmxoan}"
GHCR_TOKEN_FROM_STDIN="${GHCR_TOKEN_FROM_STDIN:-0}"
HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-60}"
HEALTH_INTERVAL_SECONDS="${HEALTH_INTERVAL_SECONDS:-2}"
DB_READY_TIMEOUT_SECONDS="${DB_READY_TIMEOUT_SECONDS:-30}"
KEEP_BACKUPS="${KEEP_BACKUPS:-5}"
KEEP_IMAGES="${KEEP_IMAGES:-3}"
DRY_RUN="${DRY_RUN:-0}"

BACKUP_TMP=""

log() {
  printf '[deploy] %s\n' "$1"
}

log_err() {
  printf '[deploy] ERROR: %s\n' "$1" >&2
}

log_dry() {
  printf '[DRY_RUN] %s\n' "$1"
}

cleanup() {
  if [ -n "$BACKUP_TMP" ] && [ -f "$BACKUP_TMP" ]; then
    rm -f -- "$BACKUP_TMP"
  fi
}

trap cleanup EXIT

usage() {
  printf 'Usage: %s <commit-sha>\n' "$0" >&2
}

validate_sha() {
  local raw="$1"
  local normalized
  normalized="$(printf '%s' "$raw" | tr '[:upper:]' '[:lower:]')"
  if [[ ! "$normalized" =~ ^[0-9a-f]{7,40}$ ]]; then
    log_err "Invalid commit SHA: '${raw}' (expected 7-40 hex characters)."
    return 1
  fi
  printf '%s' "$normalized"
}

write_state_file() {
  local target_file="$1"
  local value="$2"
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "write '${value}' -> ${target_file}"
    return 0
  fi
  local tmp_file="${target_file}.tmp.$$"
  printf '%s\n' "$value" > "$tmp_file"
  mv -f -- "$tmp_file" "$target_file"
}

acquire_lock() {
  if [ "$DRY_RUN" = "1" ] || [ "${BAY_DEPLOY_LOCK_HELD:-0}" = "1" ]; then
    return 0
  fi
  if command -v flock >/dev/null 2>&1; then
    mkdir -p "$DEPLOY_DIR"
    exec 9>"$LOCK_FILE"
    if ! flock -n 9; then
      log_err "Another deploy or rollback is already running (lock: ${LOCK_FILE})."
      exit 1
    fi
    export BAY_DEPLOY_LOCK_HELD=1
  fi
}

docker_login_ghcr() {
  local token="${GHCR_TOKEN:-}"
  if [ -z "$token" ] && [ "$GHCR_TOKEN_FROM_STDIN" = "1" ]; then
    IFS= read -r token || true
  fi

  if [ -n "$token" ]; then
    if [ "$DRY_RUN" = "1" ]; then
      log_dry "docker login ${GHCR_REGISTRY} -u ${GHCR_USER} --password-stdin"
    else
      log "Logging in to ${GHCR_REGISTRY} as ${GHCR_USER}..."
      printf '%s\n' "$token" | docker login "$GHCR_REGISTRY" -u "$GHCR_USER" --password-stdin >/dev/null
    fi
    unset token
  elif [ "$DRY_RUN" = "1" ]; then
    log_dry "docker login ${GHCR_REGISTRY} -u ${GHCR_USER} --password-stdin (skipped if already logged in)"
  else
    log "GHCR_TOKEN not provided; reusing existing Docker credentials for ${GHCR_REGISTRY}."
  fi
}

wait_for_db() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} up -d db"
    log_dry "wait for PostgreSQL db service to be ready (timeout ${DB_READY_TIMEOUT_SECONDS}s)"
    return 0
  fi

  docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" up -d db

  local elapsed=0
  while ((elapsed < DB_READY_TIMEOUT_SECONDS)); do
    # shellcheck disable=SC2016
    if docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T db \
      sh -c 'pg_isready -U "${POSTGRES_USER:-bay}" -d "${POSTGRES_DB:-bay}"' >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
    elapsed=$((elapsed + 2))
  done

  log_err "PostgreSQL db service did not become ready within ${DB_READY_TIMEOUT_SECONDS}s."
  return 1
}

prune_backups() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "prune pre-deploy-*.dump in ${BACKUP_DIR}, keeping ${KEEP_BACKUPS} newest"
    return 0
  fi

  local -a files=()
  local entry path_only
  while IFS= read -r entry; do
    [ -z "$entry" ] && continue
    path_only="${entry#* }"
    files+=("$path_only")
  done < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'pre-deploy-*.dump' -printf '%T@ %p\n' 2>/dev/null | sort -rn)

  local idx
  for ((idx = KEEP_BACKUPS; idx < ${#files[@]}; idx++)); do
    log "Removing old pre-deploy backup: ${files[$idx]}"
    rm -f -- "${files[$idx]}"
  done
}

backup_database() {
  local target_sha="$1"
  local backup_file="${BACKUP_DIR}/pre-deploy-${target_sha}.dump"

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "mkdir -p ${BACKUP_DIR} && chmod 700 ${BACKUP_DIR}"
    log_dry "docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} exec -T db sh -c 'pg_dump -Fc -U \"\${POSTGRES_USER:-bay}\" -d \"\${POSTGRES_DB:-bay}\"' > ${backup_file}"
    prune_backups
    return 0
  fi

  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"
  BACKUP_TMP="${backup_file}.tmp.$$"

  log "Creating pre-deploy PostgreSQL backup: ${backup_file}"
  # shellcheck disable=SC2016
  docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T db \
    sh -c 'pg_dump -Fc -U "${POSTGRES_USER:-bay}" -d "${POSTGRES_DB:-bay}"' > "$BACKUP_TMP"

  if [ ! -s "$BACKUP_TMP" ]; then
    log_err "Pre-deploy backup file is empty; aborting before migration."
    return 1
  fi

  chmod 600 "$BACKUP_TMP"
  mv -f -- "$BACKUP_TMP" "$backup_file"
  BACKUP_TMP=""
  prune_backups
}

run_migrations() {
  local target_sha="$1"
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "IMAGE_REPO=${IMAGE_REPO} IMAGE_TAG=${target_sha} docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} run --rm --no-deps -T app node /app/scripts/migrate.mjs"
    return 0
  fi

  log "Running database migrations in one-off container for image ${IMAGE_REPO}:${target_sha}..."
  if ! IMAGE_REPO="$IMAGE_REPO" IMAGE_TAG="$target_sha" \
    docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" \
    run --rm --no-deps -T app node /app/scripts/migrate.mjs; then
    log_err "Database migration failed for ${target_sha}. Running app container was NOT changed."
    log_err "Pre-deploy DB backup is saved at: ${BACKUP_DIR}/pre-deploy-${target_sha}.dump"
    return 1
  fi
}

check_app_health() {
  local expected_sha="$1"
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} exec -T app node -e '<fetch http://127.0.0.1:3000/api/health and verify HTTP 200 + sha === ${expected_sha}>'"
    return 0
  fi

  docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T app \
    node -e '
      const expectedSha = process.argv[1];
      fetch("http://127.0.0.1:3000/api/health")
        .then(async (res) => {
          if (!res.ok) process.exit(1);
          const body = JSON.parse(await res.text());
          if (body.status !== "ok" || body.db !== "ok" || body.sha !== expectedSha) {
            process.exit(2);
          }
          process.exit(0);
        })
        .catch(() => process.exit(1));
    ' "$expected_sha" >/dev/null 2>&1
}

wait_for_health() {
  local expected_sha="$1"
  if [ "$DRY_RUN" = "1" ]; then
    check_app_health "$expected_sha"
    return 0
  fi

  log "Waiting for /api/health to return 200 with sha=${expected_sha} (timeout ${HEALTH_TIMEOUT_SECONDS}s)..."
  local elapsed=0
  while ((elapsed < HEALTH_TIMEOUT_SECONDS)); do
    if check_app_health "$expected_sha"; then
      log "Healthcheck passed for sha=${expected_sha}."
      return 0
    fi
    sleep "$HEALTH_INTERVAL_SECONDS"
    elapsed=$((elapsed + HEALTH_INTERVAL_SECONDS))
  done

  if check_app_health "$expected_sha"; then
    log "Healthcheck passed for sha=${expected_sha}."
    return 0
  fi

  return 1
}

prune_images() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "prune old Docker images for ${IMAGE_REPO}, keeping ${KEEP_IMAGES} newest"
    return 0
  fi

  local current_sha="" previous_sha=""
  if [ -f "$CURRENT_FILE" ]; then
    current_sha="$(tr -d '[:space:]' < "$CURRENT_FILE")"
  fi
  if [ -f "$PREVIOUS_FILE" ]; then
    previous_sha="$(tr -d '[:space:]' < "$PREVIOUS_FILE")"
  fi

  local -a tags=()
  local tag
  while IFS= read -r tag; do
    [ -z "$tag" ] && continue
    [ "$tag" = "<none>" ] && continue
    tags+=("$tag")
  done < <(docker images --format '{{.Tag}}' "$IMAGE_REPO" 2>/dev/null || true)

  local kept=0
  for tag in "${tags[@]}"; do
    if [ "$tag" = "$current_sha" ] || [ "$tag" = "$previous_sha" ]; then
      kept=$((kept + 1))
      continue
    fi
    if ((kept < KEEP_IMAGES)); then
      kept=$((kept + 1))
      continue
    fi
    log "Removing old image tag: ${IMAGE_REPO}:${tag}"
    docker rmi "${IMAGE_REPO}:${tag}" >/dev/null 2>&1 || true
  done
}

main() {
  if [ $# -lt 1 ] || [ -z "${1:-}" ]; then
    usage
    exit 1
  fi

  local target_sha
  target_sha="$(validate_sha "$1")"

  if [ "$DRY_RUN" != "1" ] && [ ! -f "$COMPOSE_FILE" ]; then
    log_err "Compose file not found: ${COMPOSE_FILE}"
    exit 1
  fi

  acquire_lock
  log "Starting deploy of ${IMAGE_REPO}:${target_sha} in ${DEPLOY_DIR}..."

  # Step 3a: Record current SHA into PREVIOUS (preserving PREVIOUS on idempotent re-deploy),
  # then login to GHCR and pull target image.
  local current_sha=""
  if [ -f "$CURRENT_FILE" ]; then
    current_sha="$(tr -d '[:space:]' < "$CURRENT_FILE")"
  fi
  if [ -n "$current_sha" ] && [ "$current_sha" != "$target_sha" ]; then
    log "Recording current SHA (${current_sha}) into ${PREVIOUS_FILE}."
    write_state_file "$PREVIOUS_FILE" "$current_sha"
  elif [ -n "$current_sha" ]; then
    log "Target SHA matches CURRENT (${current_sha}); preserving existing ${PREVIOUS_FILE}."
  else
    log "No existing ${CURRENT_FILE} found (first deploy)."
  fi

  docker_login_ghcr

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "docker pull ${IMAGE_REPO}:${target_sha}"
  else
    log "Pulling image ${IMAGE_REPO}:${target_sha}..."
    docker pull "${IMAGE_REPO}:${target_sha}"
  fi

  # Step 3b: Fast DB backup before running migrations (keep last 5).
  wait_for_db
  backup_database "$target_sha"

  # Step 3c: Run Payload migrations via one-off container of the new image.
  run_migrations "$target_sha"

  # Step 3d: Ensure state directory exists (owned by deploy, readable by app container)
  # before compose bind-mounts ./state:/srv/bay/state:ro, then recreate app with IMAGE_TAG=<sha>.
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "mkdir -p ${DEPLOY_DIR}/state && chmod 755 ${DEPLOY_DIR}/state"
    log_dry "IMAGE_REPO=${IMAGE_REPO} IMAGE_TAG=${target_sha} docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} up -d app"
  else
    mkdir -p "${DEPLOY_DIR}/state"
    chmod 755 "${DEPLOY_DIR}/state"
    log "Switching app container to IMAGE_TAG=${target_sha}..."
    IMAGE_REPO="$IMAGE_REPO" IMAGE_TAG="$target_sha" \
      docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" up -d app
  fi

  # Step 3e: Verify healthcheck -> OK: write CURRENT; FAIL: auto-rollback to PREVIOUS and exit 1.
  if wait_for_health "$target_sha"; then
    write_state_file "$CURRENT_FILE" "$target_sha"
    if [ "$DRY_RUN" = "1" ]; then
      log_dry "IMAGE_REPO=${IMAGE_REPO} IMAGE_TAG=${target_sha} docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} up -d caddy"
    else
      IMAGE_REPO="$IMAGE_REPO" IMAGE_TAG="$target_sha" \
        docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" up -d caddy
    fi
  else
    log_err "Healthcheck FAILED for ${target_sha} after ${HEALTH_TIMEOUT_SECONDS}s."
    if [ "$DRY_RUN" != "1" ]; then
      docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" logs --tail=50 app >&2 || true
    fi

    local previous_sha=""
    if [ -f "$PREVIOUS_FILE" ]; then
      previous_sha="$(tr -d '[:space:]' < "$PREVIOUS_FILE")"
    fi

    if [ -n "$previous_sha" ] && [ "$previous_sha" != "$target_sha" ]; then
      log_err "Initiating automatic rollback to PREVIOUS SHA: ${previous_sha}"
      if ! DEPLOY_DIR="$DEPLOY_DIR" \
        COMPOSE_FILE="$COMPOSE_FILE" \
        CURRENT_FILE="$CURRENT_FILE" \
        PREVIOUS_FILE="$PREVIOUS_FILE" \
        IMAGE_REPO="$IMAGE_REPO" \
        GHCR_REGISTRY="$GHCR_REGISTRY" \
        GHCR_USER="$GHCR_USER" \
        HEALTH_TIMEOUT_SECONDS="$HEALTH_TIMEOUT_SECONDS" \
        HEALTH_INTERVAL_SECONDS="$HEALTH_INTERVAL_SECONDS" \
        DRY_RUN="$DRY_RUN" \
        "${SCRIPT_DIR}/rollback.sh" "$previous_sha"; then
        log_err "Automatic rollback to ${previous_sha} ALSO FAILED! Manual intervention required."
      fi
    else
      log_err "No valid PREVIOUS SHA available for automatic rollback."
    fi
    exit 1
  fi

  # Step 3f: Prune old local images, keeping 3 most recent.
  prune_images
  log "Deploy completed successfully. CURRENT=${target_sha}"
}

main "$@"
