#!/usr/bin/env bash
set -euo pipefail

# Automated verification for deploy/deploy.sh and deploy/rollback.sh (E8-01 / AC-OPS-03).
# Runs without a real server or Docker daemon by testing DRY_RUN=1 and stubbing `docker`.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DEPLOY_SCRIPT="${ROOT_DIR}/deploy/deploy.sh"
ROLLBACK_SCRIPT="${ROOT_DIR}/deploy/rollback.sh"

TMP_ROOT="$(mktemp -d)"
cleanup() {
  rm -rf -- "$TMP_ROOT"
}
trap cleanup EXIT

SHA_V1="1111111111111111111111111111111111111111"
SHA_V2="2222222222222222222222222222222222222222"
SHA_V3="3333333333333333333333333333333333333333"
SHA_BAD="4444444444444444444444444444444444444444"

PASS_COUNT=0

assert_contains() {
  local haystack="$1"
  local needle="$2"
  local label="$3"
  if [[ "$haystack" != *"$needle"* ]]; then
    printf 'FAIL [%s]: expected output to contain %q\n--- OUTPUT ---\n%s\n' "$label" "$needle" "$haystack" >&2
    exit 1
  fi
}

assert_not_contains() {
  local haystack="$1"
  local needle="$2"
  local label="$3"
  if [[ "$haystack" == *"$needle"* ]]; then
    printf 'FAIL [%s]: expected output NOT to contain %q\n--- OUTPUT ---\n%s\n' "$label" "$needle" "$haystack" >&2
    exit 1
  fi
}

assert_eq() {
  local actual="$1"
  local expected="$2"
  local label="$3"
  if [ "$actual" != "$expected" ]; then
    printf 'FAIL [%s]: expected %q, got %q\n' "$label" "$expected" "$actual" >&2
    exit 1
  fi
}

pass() {
  PASS_COUNT=$((PASS_COUNT + 1))
  printf 'PASS: %s\n' "$1"
}

create_stub_env() {
  local dir="$1"
  mkdir -p "${dir}/bin" "${dir}/srv/backups"
  touch "${dir}/srv/docker-compose.prod.yml"
  : > "${dir}/docker.log"
  : > "${dir}/active_sha"

  cat > "${dir}/bin/docker" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail

LOG_FILE="${STUB_DIR}/docker.log"
ACTIVE_SHA_FILE="${STUB_DIR}/active_sha"
printf 'IMAGE_TAG=%s CMD=%s\n' "${IMAGE_TAG:-}" "$*" >> "$LOG_FILE"

cmd="${1:-}"
shift || true

case "$cmd" in
  login)
    # Consume stdin password without logging it
    cat >/dev/null || true
    exit 0
    ;;
  pull)
    exit 0
    ;;
  image)
    if [ "${1:-}" = "inspect" ]; then
      if [ "${STUB_LOCAL_IMAGE_MISSING:-0}" = "1" ]; then
        exit 1
      fi
      exit 0
    fi
    exit 0
    ;;
  images)
    if [ -n "${STUB_IMAGE_TAGS:-}" ]; then
      printf '%b\n' "$STUB_IMAGE_TAGS"
    fi
    exit 0
    ;;
  rmi)
    printf 'RMI=%s\n' "$*" >> "$LOG_FILE"
    exit 0
    ;;
  compose)
    # Strip leading -f / --project-directory flags to find subcommand
    while [ $# -gt 0 ]; do
      case "$1" in
        -f|--project-directory)
          shift 2
          ;;
        *)
          break
          ;;
      esac
    done
    sub="${1:-}"
    shift || true
    case "$sub" in
      exec)
        # Skip -T
        [ "${1:-}" = "-T" ] && shift
        svc="${1:-}"
        shift || true
        if [ "$svc" = "db" ]; then
          if [[ "$*" == *"pg_dump"* ]]; then
            printf 'PGDMP_MOCK_CONTENT_%s\n' "$(date +%s)"
            exit 0
          fi
          exit 0
        fi
        if [ "$svc" = "app" ]; then
          # Last arg is expected_sha passed to node -e
          expected_sha="${*: -1}"
          active_sha="$(tr -d '[:space:]' < "$ACTIVE_SHA_FILE" 2>/dev/null || true)"
          if [ "${STUB_FAIL_HEALTH_FOR_SHA:-}" = "$active_sha" ]; then
            exit 1
          fi
          if [ "$active_sha" = "$expected_sha" ]; then
            exit 0
          fi
          exit 2
        fi
        ;;
      run)
        if [ "${STUB_FAIL_MIGRATE:-0}" = "1" ]; then
          printf 'Simulated migration failure\n' >&2
          exit 1
        fi
        exit 0
        ;;
      up)
        if [[ "$*" == *"app"* ]]; then
          printf '%s\n' "${IMAGE_TAG:-}" > "$ACTIVE_SHA_FILE"
        fi
        exit 0
        ;;
      logs)
        printf 'mock app logs\n'
        exit 0
        ;;
    esac
    ;;
esac
exit 0
STUB
  chmod +x "${dir}/bin/docker"
}

# Test 1: DRY_RUN=1 prints planned deploy commands without mutating state or leaking token
t1_dir="${TMP_ROOT}/t1"
mkdir -p "${t1_dir}/srv"
printf '%s\n' "$SHA_V1" > "${t1_dir}/srv/CURRENT"
t1_out="$(
  printf '%s\n' "ghp_super_secret_token_do_not_log" | \
    DRY_RUN=1 \
    DEPLOY_DIR="${t1_dir}/srv" \
    IMAGE_REPO="ghcr.io/kjmxoan/bay-academy" \
    GHCR_USER="kjmxoan" \
    GHCR_TOKEN_FROM_STDIN=1 \
    bash "$DEPLOY_SCRIPT" "$SHA_V2" 2>&1
)"
assert_contains "$t1_out" "[DRY_RUN] write '${SHA_V1}' -> ${t1_dir}/srv/PREVIOUS" "t1-previous"
assert_contains "$t1_out" "[DRY_RUN] docker login ghcr.io -u kjmxoan --password-stdin" "t1-login"
assert_contains "$t1_out" "[DRY_RUN] docker pull ghcr.io/kjmxoan/bay-academy:${SHA_V2}" "t1-pull"
assert_contains "$t1_out" "pg_dump -Fc" "t1-pgdump"
assert_contains "$t1_out" "pre-deploy-${SHA_V2}.dump" "t1-dump-name"
assert_contains "$t1_out" "node /app/scripts/migrate.mjs" "t1-migrate"
assert_contains "$t1_out" "IMAGE_TAG=${SHA_V2}" "t1-image-tag"
assert_contains "$t1_out" "up -d app" "t1-up-app"
assert_contains "$t1_out" "/api/health" "t1-health"
assert_contains "$t1_out" "[DRY_RUN] write '${SHA_V2}' -> ${t1_dir}/srv/CURRENT" "t1-current"
assert_not_contains "$t1_out" "ghp_super_secret_token_do_not_log" "t1-no-secret-leak"
assert_eq "$(tr -d '[:space:]' < "${t1_dir}/srv/CURRENT")" "$SHA_V1" "t1-dry-no-mutate"
pass "DRY_RUN=1 deploy prints full command plan without leaking secret or mutating state"

# Test 2: DRY_RUN=1 rollback defaults to PREVIOUS
t2_dir="${TMP_ROOT}/t2"
mkdir -p "${t2_dir}/srv"
printf '%s\n' "$SHA_V1" > "${t2_dir}/srv/PREVIOUS"
t2_out="$(
  DRY_RUN=1 \
    DEPLOY_DIR="${t2_dir}/srv" \
    IMAGE_REPO="ghcr.io/kjmxoan/bay-academy" \
    bash "$ROLLBACK_SCRIPT" 2>&1
)"
assert_contains "$t2_out" "IMAGE_TAG=${SHA_V1}" "t2-tag"
assert_contains "$t2_out" "up -d app" "t2-up"
assert_contains "$t2_out" "[DRY_RUN] write '${SHA_V1}' -> ${t2_dir}/srv/CURRENT" "t2-current"
pass "DRY_RUN=1 rollback defaults to PREVIOUS"

# Test 3: Happy path deploy with stubbed docker (records PREVIOUS/CURRENT, keeps 5 backups & 3 images)
t3_dir="${TMP_ROOT}/t3"
create_stub_env "$t3_dir"
printf '%s\n' "$SHA_V1" > "${t3_dir}/srv/CURRENT"
for n in 1 2 3 4 5; do
  printf 'old-dump-%s\n' "$n" > "${t3_dir}/srv/backups/pre-deploy-000000${n}.dump"
  touch -d "2026-01-0${n} 00:00:00 UTC" "${t3_dir}/srv/backups/pre-deploy-000000${n}.dump"
done

t3_out="$(
  printf '%s\n' "ghp_another_secret_value" | \
    PATH="${t3_dir}/bin:${PATH}" \
    STUB_DIR="$t3_dir" \
    STUB_IMAGE_TAGS="${SHA_V2}\n${SHA_V1}\naaaaaaa\nbbbbbbb\nccccccc" \
    DEPLOY_DIR="${t3_dir}/srv" \
    IMAGE_REPO="ghcr.io/kjmxoan/bay-academy" \
    GHCR_USER="kjmxoan" \
    GHCR_TOKEN_FROM_STDIN=1 \
    HEALTH_TIMEOUT_SECONDS=4 \
    HEALTH_INTERVAL_SECONDS=1 \
    bash "$DEPLOY_SCRIPT" "$SHA_V2" 2>&1
)"
assert_not_contains "$t3_out" "ghp_another_secret_value" "t3-no-secret"
assert_eq "$(tr -d '[:space:]' < "${t3_dir}/srv/PREVIOUS")" "$SHA_V1" "t3-previous"
assert_eq "$(tr -d '[:space:]' < "${t3_dir}/srv/CURRENT")" "$SHA_V2" "t3-current"
assert_eq "$(tr -d '[:space:]' < "${t3_dir}/active_sha")" "$SHA_V2" "t3-active"
if [ ! -s "${t3_dir}/srv/backups/pre-deploy-${SHA_V2}.dump" ]; then
  printf 'FAIL [t3-backup]: expected pre-deploy-%s.dump to exist and be non-empty\n' "$SHA_V2" >&2
  exit 1
fi
backup_count="$(find "${t3_dir}/srv/backups" -maxdepth 1 -type f -name 'pre-deploy-*.dump' | wc -l | tr -d '[:space:]')"
assert_eq "$backup_count" "5" "t3-keep-5-backups"
t3_docker_log="$(cat "${t3_dir}/docker.log")"
assert_contains "$t3_docker_log" "RMI=ghcr.io/kjmxoan/bay-academy:bbbbbbb" "t3-prune-img-1"
assert_contains "$t3_docker_log" "RMI=ghcr.io/kjmxoan/bay-academy:ccccccc" "t3-prune-img-2"
assert_not_contains "$t3_docker_log" "RMI=ghcr.io/kjmxoan/bay-academy:${SHA_V2}" "t3-keep-current-img"
assert_not_contains "$t3_docker_log" "RMI=ghcr.io/kjmxoan/bay-academy:${SHA_V1}" "t3-keep-prev-img"
assert_not_contains "$t3_docker_log" "RMI=ghcr.io/kjmxoan/bay-academy:aaaaaaa" "t3-keep-3rd-img"
pass "Happy path deploy updates PREVIOUS/CURRENT, retains 5 backups and 3 newest images"

# Test 4: Idempotent re-deploy of same SHA preserves PREVIOUS
PATH="${t3_dir}/bin:${PATH}" \
  STUB_DIR="$t3_dir" \
  DEPLOY_DIR="${t3_dir}/srv" \
  IMAGE_REPO="ghcr.io/kjmxoan/bay-academy" \
  HEALTH_TIMEOUT_SECONDS=4 \
  HEALTH_INTERVAL_SECONDS=1 \
  bash "$DEPLOY_SCRIPT" "$SHA_V2" >/dev/null 2>&1
assert_eq "$(tr -d '[:space:]' < "${t3_dir}/srv/PREVIOUS")" "$SHA_V1" "t4-preserve-previous"
assert_eq "$(tr -d '[:space:]' < "${t3_dir}/srv/CURRENT")" "$SHA_V2" "t4-keep-current"
pass "Idempotent re-deploy preserves PREVIOUS SHA"

# Test 5: Migration failure aborts BEFORE switching running app
t5_dir="${TMP_ROOT}/t5"
create_stub_env "$t5_dir"
printf '%s\n' "$SHA_V1" > "${t5_dir}/srv/CURRENT"
printf '%s\n' "$SHA_V1" > "${t5_dir}/active_sha"
set +e
t5_out="$(
  PATH="${t5_dir}/bin:${PATH}" \
    STUB_DIR="$t5_dir" \
    STUB_FAIL_MIGRATE=1 \
    DEPLOY_DIR="${t5_dir}/srv" \
    IMAGE_REPO="ghcr.io/kjmxoan/bay-academy" \
    HEALTH_TIMEOUT_SECONDS=4 \
    HEALTH_INTERVAL_SECONDS=1 \
    bash "$DEPLOY_SCRIPT" "$SHA_V3" 2>&1
)"
t5_code=$?
set -e
assert_eq "$t5_code" "1" "t5-exit-code"
assert_eq "$(tr -d '[:space:]' < "${t5_dir}/active_sha")" "$SHA_V1" "t5-app-untouched"
assert_eq "$(tr -d '[:space:]' < "${t5_dir}/srv/CURRENT")" "$SHA_V1" "t5-current-untouched"
assert_not_contains "$(cat "${t5_dir}/docker.log")" "up -d app" "t5-no-up-app"
assert_contains "$t5_out" "NOT changed" "t5-error-msg"
pass "Migration failure stops immediately without changing running app"

# Test 6: AC-OPS-03 — Healthcheck failure triggers automatic rollback to PREVIOUS and exits 1
t6_dir="${TMP_ROOT}/t6"
create_stub_env "$t6_dir"
printf '%s\n' "$SHA_V1" > "${t6_dir}/srv/CURRENT"
printf '%s\n' "$SHA_V1" > "${t6_dir}/active_sha"
set +e
t6_out="$(
  PATH="${t6_dir}/bin:${PATH}" \
    STUB_DIR="$t6_dir" \
    STUB_FAIL_HEALTH_FOR_SHA="$SHA_BAD" \
    DEPLOY_DIR="${t6_dir}/srv" \
    IMAGE_REPO="ghcr.io/kjmxoan/bay-academy" \
    HEALTH_TIMEOUT_SECONDS=2 \
    HEALTH_INTERVAL_SECONDS=1 \
    bash "$DEPLOY_SCRIPT" "$SHA_BAD" 2>&1
)"
t6_code=$?
set -e
assert_eq "$t6_code" "1" "t6-exit-1"
assert_eq "$(tr -d '[:space:]' < "${t6_dir}/active_sha")" "$SHA_V1" "t6-rolled-back-app"
assert_eq "$(tr -d '[:space:]' < "${t6_dir}/srv/CURRENT")" "$SHA_V1" "t6-rolled-back-current"
assert_contains "$t6_out" "Initiating automatic rollback to PREVIOUS SHA: ${SHA_V1}" "t6-rollback-msg"
pass "AC-OPS-03: healthcheck failure automatically rolls back to PREVIOUS and exits 1"

# Test 7: Manual rollback with explicit SHA (pulling when not cached locally)
t7_dir="${TMP_ROOT}/t7"
create_stub_env "$t7_dir"
printf '%s\n' "$SHA_V2" > "${t7_dir}/srv/CURRENT"
printf '%s\n' "$SHA_V2" > "${t7_dir}/active_sha"
PATH="${t7_dir}/bin:${PATH}" \
  STUB_DIR="$t7_dir" \
  STUB_LOCAL_IMAGE_MISSING=1 \
  DEPLOY_DIR="${t7_dir}/srv" \
  IMAGE_REPO="ghcr.io/kjmxoan/bay-academy" \
  HEALTH_TIMEOUT_SECONDS=2 \
  HEALTH_INTERVAL_SECONDS=1 \
  bash "$ROLLBACK_SCRIPT" "$SHA_V1" >/dev/null 2>&1
assert_eq "$(tr -d '[:space:]' < "${t7_dir}/active_sha")" "$SHA_V1" "t7-active"
assert_eq "$(tr -d '[:space:]' < "${t7_dir}/srv/CURRENT")" "$SHA_V1" "t7-current"
assert_contains "$(cat "${t7_dir}/docker.log")" "CMD=pull ghcr.io/kjmxoan/bay-academy:${SHA_V1}" "t7-pull-fallback"
pass "Manual rollback with explicit SHA pulls missing image, verifies health, and updates CURRENT"

# Test 8: Invalid SHA rejected by both deploy.sh and rollback.sh
set +e
DRY_RUN=1 bash "$DEPLOY_SCRIPT" "latest" >/dev/null 2>&1
t8_deploy_code=$?
DRY_RUN=1 bash "$ROLLBACK_SCRIPT" "../evil;rm" >/dev/null 2>&1
t8_rollback_code=$?
set -e
assert_eq "$t8_deploy_code" "1" "t8-deploy-invalid-sha"
assert_eq "$t8_rollback_code" "1" "t8-rollback-invalid-sha"
pass "Invalid SHAs are rejected by deploy.sh and rollback.sh"

printf '\nAll %d deploy/rollback script tests passed!\n' "$PASS_COUNT"
