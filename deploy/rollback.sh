#!/usr/bin/env bash
set -euo pipefail

# BAY Academy 2.0 — Production rollback script (E8-01 / AC-OPS-03)
# Usage: deploy/rollback.sh [commit-sha]
# Defaults to the SHA recorded in /srv/bay/PREVIOUS when no argument is supplied.
# Note: Migrations must be backward-compatible by at least 1 version.
# If an incompatible migration was applied, restore /srv/bay/backups/pre-deploy-<new-sha>.dump
# before running rollback.sh (see docs/06-deployment-ops.md section 8).

DEPLOY_DIR="${DEPLOY_DIR:-/srv/bay}"
COMPOSE_FILE="${COMPOSE_FILE:-${DEPLOY_DIR}/docker-compose.prod.yml}"
CURRENT_FILE="${CURRENT_FILE:-${DEPLOY_DIR}/CURRENT}"
PREVIOUS_FILE="${PREVIOUS_FILE:-${DEPLOY_DIR}/PREVIOUS}"
LOCK_FILE="${LOCK_FILE:-${DEPLOY_DIR}/.deploy.lock}"
IMAGE_REPO="${IMAGE_REPO:-ghcr.io/kjmxoan/bay-academy}"
GHCR_REGISTRY="${GHCR_REGISTRY:-ghcr.io}"
GHCR_USER="${GHCR_USER:-kjmxoan}"
HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-60}"
HEALTH_INTERVAL_SECONDS="${HEALTH_INTERVAL_SECONDS:-2}"
DRY_RUN="${DRY_RUN:-0}"

log() {
  printf '[rollback] %s\n' "$1"
}

log_err() {
  printf '[rollback] ERROR: %s\n' "$1" >&2
}

log_dry() {
  printf '[DRY_RUN] %s\n' "$1"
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

ensure_image_available() {
  local target_sha="$1"
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "docker image inspect ${IMAGE_REPO}:${target_sha} || docker pull ${IMAGE_REPO}:${target_sha}"
    return 0
  fi

  if docker image inspect "${IMAGE_REPO}:${target_sha}" >/dev/null 2>&1; then
    log "Using locally cached image ${IMAGE_REPO}:${target_sha}."
    return 0
  fi

  log "Image ${IMAGE_REPO}:${target_sha} not cached locally; pulling from ${GHCR_REGISTRY}..."
  if [ -n "${GHCR_TOKEN:-}" ]; then
    printf '%s\n' "$GHCR_TOKEN" | docker login "$GHCR_REGISTRY" -u "$GHCR_USER" --password-stdin >/dev/null
  fi
  docker pull "${IMAGE_REPO}:${target_sha}"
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
      log "Rollback healthcheck passed for sha=${expected_sha}."
      return 0
    fi
    sleep "$HEALTH_INTERVAL_SECONDS"
    elapsed=$((elapsed + HEALTH_INTERVAL_SECONDS))
  done

  if check_app_health "$expected_sha"; then
    log "Rollback healthcheck passed for sha=${expected_sha}."
    return 0
  fi

  return 1
}

main() {
  local raw_sha=""
  if [ $# -ge 1 ] && [ -n "${1:-}" ]; then
    raw_sha="$1"
  elif [ -f "$PREVIOUS_FILE" ]; then
    raw_sha="$(tr -d '[:space:]' < "$PREVIOUS_FILE")"
  fi

  if [ -z "$raw_sha" ]; then
    log_err "No target SHA supplied and ${PREVIOUS_FILE} is missing or empty."
    printf 'Usage: %s [commit-sha]\n' "$0" >&2
    exit 1
  fi

  local target_sha
  target_sha="$(validate_sha "$raw_sha")"

  if [ "$DRY_RUN" != "1" ] && [ ! -f "$COMPOSE_FILE" ]; then
    log_err "Compose file not found: ${COMPOSE_FILE}"
    exit 1
  fi

  acquire_lock
  log "Rolling back app to ${IMAGE_REPO}:${target_sha}..."

  ensure_image_available "$target_sha"

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "mkdir -p ${DEPLOY_DIR}/state && chmod 755 ${DEPLOY_DIR}/state"
    log_dry "IMAGE_REPO=${IMAGE_REPO} IMAGE_TAG=${target_sha} docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} up -d app"
  else
    mkdir -p "${DEPLOY_DIR}/state"
    chmod 755 "${DEPLOY_DIR}/state"
    IMAGE_REPO="$IMAGE_REPO" IMAGE_TAG="$target_sha" \
      docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" up -d app
  fi

  if wait_for_health "$target_sha"; then
    write_state_file "$CURRENT_FILE" "$target_sha"
    log "Rollback completed successfully. CURRENT=${target_sha}"
    return 0
  fi

  log_err "Rollback healthcheck FAILED for ${target_sha} after ${HEALTH_TIMEOUT_SECONDS}s."
  if [ "$DRY_RUN" != "1" ]; then
    docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" logs --tail=50 app >&2 || true
  fi
  log_err "If an incompatible migration was applied, restore /srv/bay/backups/pre-deploy-<new-sha>.dump (see docs/06-deployment-ops.md)."
  exit 1
}

main "$@"
