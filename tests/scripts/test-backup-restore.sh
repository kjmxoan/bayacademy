#!/usr/bin/env bash
set -euo pipefail

# Automated verification for deploy/backup.sh, deploy/restore.sh, and deploy/restore-drill.sh
# (E8-02 / AC-OPS-02). Simulates S3 via file:// local directory and stubs docker/age/curl so CI
# runs fast with zero real servers or cloud credentials.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKUP_SCRIPT="${ROOT_DIR}/deploy/backup.sh"
RESTORE_SCRIPT="${ROOT_DIR}/deploy/restore.sh"
DRILL_SCRIPT="${ROOT_DIR}/deploy/restore-drill.sh"

TMP_ROOT="$(mktemp -d)"
cleanup() {
  rm -rf -- "$TMP_ROOT"
}
trap cleanup EXIT

TEST_RECIPIENT="age1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq000000"
TEST_PRIVATE_KEY="AGE-SECRET-KEY-1TESTPRIVATEKEYVALUE000000000000000000000000000000"
TEST_CURRENT_SHA="005c419abcdef1234567890abcdef1234567890a"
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

assert_file_exists() {
  local path="$1"
  local label="$2"
  if [ ! -f "$path" ]; then
    printf 'FAIL [%s]: expected file to exist: %s\n' "$label" "$path" >&2
    exit 1
  fi
}

assert_file_missing() {
  local path="$1"
  local label="$2"
  if [ -f "$path" ]; then
    printf 'FAIL [%s]: expected file to be deleted: %s\n' "$label" "$path" >&2
    exit 1
  fi
}

assert_all_compose_runs_have_sha() {
  local log_file="$1"
  local expected_sha="$2"
  local label="$3"
  local run_count=0
  local line
  while IFS= read -r line; do
    if [[ "$line" == *"CMD=compose "*" run "* ]]; then
      run_count=$((run_count + 1))
      if [[ "$line" != *"IMAGE_TAG=${expected_sha} "* ]]; then
        printf 'FAIL [%s]: compose run missing expected IMAGE_TAG=%s\n  LINE: %s\n' "$label" "$expected_sha" "$line" >&2
        exit 1
      fi
      if [[ "$line" == *"IMAGE_TAG=latest"* ]] || [[ "$line" == *"IMAGE_TAG=<unset>"* ]]; then
        printf 'FAIL [%s]: compose run fell back to latest/unset\n  LINE: %s\n' "$label" "$line" >&2
        exit 1
      fi
    fi
  done < "$log_file"
  if [ "$run_count" -eq 0 ]; then
    printf 'FAIL [%s]: expected at least one compose run command in %s\n' "$label" "$log_file" >&2
    exit 1
  fi
}

pass() {
  PASS_COUNT=$((PASS_COUNT + 1))
  printf 'PASS: %s\n' "$1"
}

create_stub_env() {
  local dir="$1"
  mkdir -p "${dir}/bin" "${dir}/srv/backups" "${dir}/srv/state" "${dir}/remote" "${dir}/media_src/media"
  touch "${dir}/srv/docker-compose.prod.yml" "${dir}/srv/docker-compose.yml"
  printf '005c419abcdef1234567890abcdef1234567890a\n' > "${dir}/srv/CURRENT"
  printf 'sample-image-bytes\n' > "${dir}/media_src/media/hero.webp"
  printf '%s\n' "$TEST_PRIVATE_KEY" > "${dir}/private.key"
  chmod 600 "${dir}/private.key"
  : > "${dir}/docker.log"
  : > "${dir}/curl.log"

  # Stub `age`: reversible tagged envelope so we verify encrypt + decrypt + key matching
  cat > "${dir}/bin/age" <<'AGE_STUB'
#!/usr/bin/env bash
set -euo pipefail

mode="encrypt"
key_arg=""
out_file=""
in_file=""

while [ $# -gt 0 ]; do
  case "$1" in
    -r)
      mode="encrypt"
      key_arg="$2"
      shift 2
      ;;
    -d)
      mode="decrypt"
      shift
      ;;
    -i)
      key_arg="$2"
      shift 2
      ;;
    -o)
      out_file="$2"
      shift 2
      ;;
    *)
      in_file="$1"
      shift
      ;;
  esac
done

if [ "$mode" = "encrypt" ]; then
  if [[ "$key_arg" != age1* ]]; then
    printf 'age stub: invalid recipient\n' >&2
    exit 1
  fi
  {
    printf 'MOCK_AGE_V1:%s\n' "$key_arg"
    cat "$in_file"
  } > "$out_file"
else
  if ! grep -q '^AGE-SECRET-KEY-1TESTPRIVATEKEY' "$key_arg"; then
    printf 'age stub: wrong private key\n' >&2
    exit 1
  fi
  header="$(head -n 1 "$in_file")"
  if [[ "$header" != MOCK_AGE_V1:* ]]; then
    printf 'age stub: corrupt ciphertext\n' >&2
    exit 1
  fi
  tail -n +2 "$in_file" > "$out_file"
fi
AGE_STUB
  chmod +x "${dir}/bin/age"

  # Stub `docker`: supports compose exec db (pg_isready, pg_dump, pg_restore, psql), exec/run app (tar, health), stop/start/up
  cat > "${dir}/bin/docker" <<'DOCKER_STUB'
#!/usr/bin/env bash
set -euo pipefail

LOG_FILE="${STUB_DIR}/docker.log"
printf 'IMAGE_TAG=%s IMAGE_REPO=%s CMD=%s\n' "${IMAGE_TAG:-<unset>}" "${IMAGE_REPO:-<unset>}" "$*" >> "$LOG_FILE"

cmd="${1:-}"
shift || true
if [ "$cmd" != "compose" ]; then
  exit 0
fi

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
  up|stop|start)
    exit 0
    ;;
  run)
    # Extract media into stub dir on server overwrite
    if [[ "$*" == *"tar -xzf - -C /app"* ]]; then
      cat >/dev/null
      if [ "${STUB_FAIL_MEDIA_RESTORE:-0}" = "1" ]; then
        printf 'simulated media extract failure\n' >&2
        exit 1
      fi
      exit 0
    fi
    if [[ "$*" == *"tar -czf - -C /app media"* ]]; then
      tar -czf - -C "${STUB_DIR}/media_src" media
      exit 0
    fi
    exit 0
    ;;
  exec)
    [ "${1:-}" = "-T" ] && shift
    svc="${1:-}"
    shift || true
    if [ "$svc" = "db" ]; then
      if [[ "$*" == *"pg_isready"* ]]; then
        exit 0
      fi
      if [[ "$*" == *"pg_dump"* ]]; then
        if [ "${STUB_FAIL_PG_DUMP:-0}" = "1" ]; then
          printf 'simulated pg_dump failure\n' >&2
          exit 1
        fi
        printf 'PGDMP_MOCK_ARCHIVE_DATA\n'
        exit 0
      fi
      if [[ "$*" == *"pg_restore"* ]]; then
        # Consume stdin dump and verify non-empty
        dump_bytes="$(wc -c | tr -d '[:space:]')"
        if [ "$dump_bytes" -eq 0 ]; then
          exit 1
        fi
        if [ "${STUB_FAIL_PG_RESTORE:-0}" = "1" ]; then
          printf 'simulated pg_restore failure\n' >&2
          exit 1
        fi
        printf 'RESTORED_BYTES=%s ARGS=%s\n' "$dump_bytes" "$*" >> "$LOG_FILE"
        exit 0
      fi
      if [[ "$*" == *"psql"* ]]; then
        if [[ "$*" == *"public.registrations"* ]]; then
          printf '42|7|19|2026-12-10 01:45:00 +07\n'
        fi
        exit 0
      fi
      exit 0
    fi
    if [ "$svc" = "app" ]; then
      if [[ "$*" == *"tar -czf - -C /app media"* ]]; then
        if [ "${STUB_FAIL_EXEC_APP:-0}" = "1" ]; then
          printf 'simulated app container not running\n' >&2
          exit 1
        fi
        tar -czf - -C "${STUB_DIR}/media_src" media
        exit 0
      fi
      if [[ "$*" == *"/api/health"* ]]; then
        exit 0
      fi
    fi
    exit 0
    ;;
esac
exit 0
DOCKER_STUB
  chmod +x "${dir}/bin/docker"

  # Stub `curl`: records Telegram failure alert payload without making network calls
  cat > "${dir}/bin/curl" <<'CURL_STUB'
#!/usr/bin/env bash
set -euo pipefail
stdin_cfg=""
if [[ "$*" == *"--config -"* ]]; then
  stdin_cfg="$(cat)"
fi
printf 'CURL_ARGS=%s | HAS_CONFIG=%s\n' "$*" "$([ -n "$stdin_cfg" ] && printf yes || printf no)" >> "${STUB_DIR}/curl.log"
exit 0
CURL_STUB
  chmod +x "${dir}/bin/curl"
}

# ---------------------------------------------------------------------------
# Test 1: DRY_RUN=1 backup prints planned pipeline without writing state or leaking secrets
# ---------------------------------------------------------------------------
t1_dir="${TMP_ROOT}/t1"
create_stub_env "$t1_dir"
t1_out="$(
  DRY_RUN=1 \
    DEPLOY_DIR="${t1_dir}/srv" \
    BACKUP_S3_ENDPOINT="https://example.r2.cloudflarestorage.com" \
    BACKUP_S3_BUCKET="bayacademy-backups" \
    BACKUP_S3_ACCESS_KEY="ak_test_key" \
    BACKUP_S3_SECRET_KEY="sk_super_secret_never_log" \
    BACKUP_AGE_RECIPIENT="$TEST_RECIPIENT" \
    TELEGRAM_BOT_TOKEN="12345:super_secret_tg_token" \
    TELEGRAM_CHAT_ID="-100123456" \
    BACKUP_TIMESTAMP="20261210-0200" \
    bash "$BACKUP_SCRIPT" 2>&1
)"
assert_contains "$t1_out" "pg_dump -Fc" "t1-pgdump"
assert_contains "$t1_out" "media.tar.gz" "t1-media"
assert_contains "$t1_out" "age -r ${TEST_RECIPIENT}" "t1-age"
assert_contains "$t1_out" "bay-20261210-0200-005c419.tar.age" "t1-name"
assert_contains "$t1_out" "keep 14 daily + 4 recent Sundays" "t1-remote-retention"
assert_contains "$t1_out" "keeping 2 newest" "t1-local-retention"
assert_contains "$t1_out" "backup-status.json" "t1-status"
assert_not_contains "$t1_out" "sk_super_secret_never_log" "t1-no-s3-secret"
assert_not_contains "$t1_out" "super_secret_tg_token" "t1-no-tg-secret"
assert_file_missing "${t1_dir}/srv/state/backup-status.json" "t1-dry-no-status-file"
pass "DRY_RUN=1 backup prints full encrypted pipeline without mutating state or leaking secrets"

# ---------------------------------------------------------------------------
# Test 2: Full backup -> age encrypt -> upload (file:// S3 mock) -> checksum -> status.json
# ---------------------------------------------------------------------------
t2_dir="${TMP_ROOT}/t2"
create_stub_env "$t2_dir"
PATH="${t2_dir}/bin:${PATH}" \
  STUB_DIR="$t2_dir" \
  DEPLOY_DIR="${t2_dir}/srv" \
  BACKUP_S3_ENDPOINT="file://${t2_dir}/remote" \
  BACKUP_S3_BUCKET="bayacademy-backups" \
  BACKUP_AGE_RECIPIENT="$TEST_RECIPIENT" \
  BACKUP_TIMESTAMP="20261210-0200" \
  bash "$BACKUP_SCRIPT" >/dev/null 2>&1

enc_name="bay-20261210-0200-005c419.tar.age"
remote_prefix="${t2_dir}/remote/bayacademy-backups/backups"
assert_file_exists "${t2_dir}/srv/backups/${enc_name}" "t2-local-enc"
assert_file_exists "${t2_dir}/srv/backups/${enc_name}.sha256" "t2-local-sha"
assert_file_exists "${remote_prefix}/${enc_name}" "t2-remote-enc"
assert_file_exists "${remote_prefix}/${enc_name}.sha256" "t2-remote-sha"
assert_file_exists "${t2_dir}/srv/state/backup-status.json" "t2-status-file"
status_json="$(cat "${t2_dir}/srv/state/backup-status.json")"
assert_contains "$status_json" '"status": "success"' "t2-status-ok"
assert_contains "$status_json" '"backupName": "bay-20261210-0200-005c419"' "t2-status-name"
assert_contains "$status_json" '"error": null' "t2-status-no-err"
# Verify encrypted file is NOT plaintext tar/PGDMP
assert_not_contains "$(head -n 1 "${remote_prefix}/${enc_name}")" "PGDMP" "t2-encrypted"
pass "Full backup encrypts with age, uploads to S3 mock, verifies checksum, and writes backup-status.json"

# ---------------------------------------------------------------------------
# Test 3: Retention — keep 14 daily + 4 recent Sundays on remote, 2 local (leave pre-deploy dumps intact)
# ---------------------------------------------------------------------------
t3_dir="${TMP_ROOT}/t3"
create_stub_env "$t3_dir"
t3_remote="${t3_dir}/remote/bayacademy-backups/backups"
mkdir -p "$t3_remote"

# Populate 35 days from 2026-11-05 to 2026-12-09 (2026-12-10 will be created by backup.sh)
# Sundays in range: 2026-12-06 (#1), 2026-11-29 (#2), 2026-11-22 (#3), 2026-11-15 (#4), 2026-11-08 (#5 - should prune!)
mock_sha64="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
for ((offset = 1; offset <= 35; offset++)); do
  day="$(date -u -d "2026-12-10 -${offset} days" +%Y%m%d)"
  fname="bay-${day}-0200-abcdef1.tar.age"
  printf 'dummy-%s\n' "$day" > "${t3_remote}/${fname}"
  printf '%s  %s\n' "$mock_sha64" "$fname" > "${t3_remote}/${fname}.sha256"
done

# Populate 3 older local backups + 1 pre-deploy dump (must NOT be touched!)
for day in 20261207 20261208 20261209; do
  printf 'local-%s\n' "$day" > "${t3_dir}/srv/backups/bay-${day}-0200-abcdef1.tar.age"
  printf '%s  bay-%s-0200-abcdef1.tar.age\n' "$mock_sha64" "$day" > "${t3_dir}/srv/backups/bay-${day}-0200-abcdef1.tar.age.sha256"
done
printf 'pre-deploy-keep\n' > "${t3_dir}/srv/backups/pre-deploy-1234567.dump"

PATH="${t3_dir}/bin:${PATH}" \
  STUB_DIR="$t3_dir" \
  DEPLOY_DIR="${t3_dir}/srv" \
  BACKUP_S3_ENDPOINT="file://${t3_dir}/remote" \
  BACKUP_S3_BUCKET="bayacademy-backups" \
  BACKUP_AGE_RECIPIENT="$TEST_RECIPIENT" \
  BACKUP_TIMESTAMP="20261210-0200" \
  bash "$BACKUP_SCRIPT" >/dev/null 2>&1

# Check remote: 14 daily (Dec 10..Nov 27) + 2 older Sundays (Nov 22, Nov 15) = 16 kept!
remote_kept="$(find "$t3_remote" -maxdepth 1 -type f -name 'bay-*.tar.age' | wc -l | tr -d '[:space:]')"
assert_eq "$remote_kept" "16" "t3-remote-14-daily-plus-4-sundays"
assert_file_exists "${t3_remote}/bay-20261210-0200-005c419.tar.age" "t3-keep-today"
assert_file_exists "${t3_remote}/bay-20261127-0200-abcdef1.tar.age" "t3-keep-14th-day"
assert_file_missing "${t3_remote}/bay-20261126-0200-abcdef1.tar.age" "t3-prune-15th-weekday"
assert_file_exists "${t3_remote}/bay-20261122-0200-abcdef1.tar.age" "t3-keep-3rd-sunday"
assert_file_exists "${t3_remote}/bay-20261115-0200-abcdef1.tar.age" "t3-keep-4th-sunday"
assert_file_missing "${t3_remote}/bay-20261108-0200-abcdef1.tar.age" "t3-prune-5th-sunday"
assert_file_missing "${t3_remote}/bay-20261108-0200-abcdef1.tar.age.sha256" "t3-prune-5th-sunday-sha"

# Check local: 2 newest kept, older deleted, pre-deploy dump untouched
local_kept="$(find "${t3_dir}/srv/backups" -maxdepth 1 -type f -name 'bay-*.tar.age' | wc -l | tr -d '[:space:]')"
assert_eq "$local_kept" "2" "t3-local-keep-2"
assert_file_exists "${t3_dir}/srv/backups/bay-20261210-0200-005c419.tar.age" "t3-local-1"
assert_file_exists "${t3_dir}/srv/backups/bay-20261209-0200-abcdef1.tar.age" "t3-local-2"
assert_file_missing "${t3_dir}/srv/backups/bay-20261208-0200-abcdef1.tar.age" "t3-local-pruned"
assert_file_exists "${t3_dir}/srv/backups/pre-deploy-1234567.dump" "t3-keep-pre-deploy"
pass "Retention keeps 14 daily + 4 recent Sundays on remote and 2 local (preserving pre-deploy dumps)"

# ---------------------------------------------------------------------------
# Test 4: Backup failure writes error to backup-status.json (preserving lastSuccessAt), alerts Telegram, exits 1
# ---------------------------------------------------------------------------
t4_dir="${TMP_ROOT}/t4"
create_stub_env "$t4_dir"
cat > "${t4_dir}/srv/state/backup-status.json" <<'PREV'
{
  "schemaVersion": 1,
  "status": "success",
  "lastRunAt": "2026-12-09T19:00:00Z",
  "lastSuccessAt": "2026-12-09T19:00:00Z",
  "backupName": "bay-20261210-0200-005c419",
  "sizeBytes": 1234,
  "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "durationSeconds": 5,
  "remoteRetained": 14,
  "localRetained": 2,
  "error": null
}
PREV

set +e
PATH="${t4_dir}/bin:${PATH}" \
  STUB_DIR="$t4_dir" \
  STUB_FAIL_PG_DUMP=1 \
  DEPLOY_DIR="${t4_dir}/srv" \
  BACKUP_S3_ENDPOINT="file://${t4_dir}/remote" \
  BACKUP_S3_BUCKET="bayacademy-backups" \
  BACKUP_S3_SECRET_KEY="s3_secret_never_in_telegram" \
  BACKUP_AGE_RECIPIENT="$TEST_RECIPIENT" \
  TELEGRAM_BOT_TOKEN="999:tg_secret_never_in_args" \
  TELEGRAM_CHAT_ID="-100987654321" \
  BACKUP_TIMESTAMP="20261211-0200" \
  bash "$BACKUP_SCRIPT" >/dev/null 2>&1
t4_code=$?
set -e
assert_eq "$t4_code" "1" "t4-exit-1"
t4_status="$(cat "${t4_dir}/srv/state/backup-status.json")"
assert_contains "$t4_status" '"status": "error"' "t4-status-error"
assert_contains "$t4_status" '"lastSuccessAt": "2026-12-09T19:00:00Z"' "t4-preserve-last-success"
assert_contains "$t4_status" 'pg_dump' "t4-short-error"
t4_curl="$(cat "${t4_dir}/curl.log")"
assert_contains "$t4_curl" "HAS_CONFIG=yes" "t4-telegram-called"
assert_contains "$t4_curl" "-100987654321" "t4-telegram-chat-id"
assert_not_contains "$t4_curl" "tg_secret_never_in_args" "t4-no-tg-token-in-args"
assert_not_contains "$t4_curl" "s3_secret_never_in_telegram" "t4-no-s3-secret-in-telegram"
pass "Backup failure preserves lastSuccessAt, records error status, sends safe Telegram alert, and exits 1"

# ---------------------------------------------------------------------------
# Test 5: restore.sh safe default restores into temp DB bay_restore_check (key via file and stdin) & prints report
# ---------------------------------------------------------------------------
t5_out="$(
  PATH="${t2_dir}/bin:${PATH}" \
    STUB_DIR="$t2_dir" \
    DEPLOY_DIR="${t2_dir}/srv" \
    BACKUP_S3_ENDPOINT="file://${t2_dir}/remote" \
    BACKUP_S3_BUCKET="bayacademy-backups" \
    bash "$RESTORE_SCRIPT" "bay-20261210-0200-005c419" --target local --key "${t2_dir}/private.key" 2>&1
)"
assert_contains "$t5_out" "SHA-256 checksum verified" "t5-checksum"
assert_contains "$t5_out" "bay_restore_check" "t5-temp-db"
assert_contains "$t5_out" "Số phiếu đăng ký     : 42" "t5-reg-count"
assert_contains "$t5_out" "Số lớp học           : 7" "t5-class-count"
assert_contains "$t5_out" "Số khoản thu         : 19" "t5-pay-count"
assert_contains "$t5_out" "2026-12-10 01:45:00 +07" "t5-latest-vn"
assert_not_contains "$(cat "${t2_dir}/docker.log")" "stop app" "t5-no-stop-app"

# Also test reading private key via stdin (--key -)
t5_stdin_out="$(
  printf '%s\n' "$TEST_PRIVATE_KEY" | \
    PATH="${t2_dir}/bin:${PATH}" \
    STUB_DIR="$t2_dir" \
    DEPLOY_DIR="${t2_dir}/srv" \
    BACKUP_S3_ENDPOINT="file://${t2_dir}/remote" \
    BACKUP_S3_BUCKET="bayacademy-backups" \
    bash "$RESTORE_SCRIPT" "latest" --target local --key - --drop-temp-db 2>&1
)"
assert_contains "$t5_stdin_out" "Số phiếu đăng ký     : 42" "t5-stdin-key-ok"
pass "restore.sh verifies checksum, decrypts via file/stdin key, restores into bay_restore_check, and prints report"

# ---------------------------------------------------------------------------
# Test 6: restore.sh rejects corrupted archive on SHA-256 mismatch before decrypting
# ---------------------------------------------------------------------------
t6_dir="${TMP_ROOT}/t6"
create_stub_env "$t6_dir"
cp "${t2_dir}/srv/backups/${enc_name}" "${t6_dir}/tampered.tar.age"
cp "${t2_dir}/srv/backups/${enc_name}.sha256" "${t6_dir}/tampered.tar.age.sha256"
printf 'CORRUPT_BYTE' >> "${t6_dir}/tampered.tar.age"

set +e
t6_out="$(
  PATH="${t6_dir}/bin:${PATH}" \
    STUB_DIR="$t6_dir" \
    DEPLOY_DIR="${t6_dir}/srv" \
    bash "$RESTORE_SCRIPT" "${t6_dir}/tampered.tar.age" --target local --key "${t6_dir}/private.key" 2>&1
)"
t6_code=$?
set -e
assert_eq "$t6_code" "1" "t6-checksum-fail-code"
assert_contains "$t6_out" "SHA-256 checksum mismatch" "t6-checksum-fail-msg"
pass "restore.sh rejects tampered archive on SHA-256 checksum mismatch"

# ---------------------------------------------------------------------------
# Test 7: restore.sh --confirm-overwrite requires exact DB name, creates pre-restore dump, stops/starts app on server
# ---------------------------------------------------------------------------
t7_dir="${TMP_ROOT}/t7"
create_stub_env "$t7_dir"
mkdir -p "${t7_dir}/remote/bayacademy-backups/backups"
cp "${t2_dir}/srv/backups/${enc_name}" "${t7_dir}/remote/bayacademy-backups/backups/"
cp "${t2_dir}/srv/backups/${enc_name}.sha256" "${t7_dir}/remote/bayacademy-backups/backups/"

# 7a: Wrong confirmation text aborts BEFORE stopping app
set +e
t7_wrong="$(
  printf 'wrong_db_name\n' | \
    PATH="${t7_dir}/bin:${PATH}" \
    STUB_DIR="$t7_dir" \
    DEPLOY_DIR="${t7_dir}/srv" \
    BACKUP_S3_ENDPOINT="file://${t7_dir}/remote" \
    BACKUP_S3_BUCKET="bayacademy-backups" \
    POSTGRES_DB="bay" \
    bash "$RESTORE_SCRIPT" "latest" --target server --key "${t7_dir}/private.key" --confirm-overwrite 2>&1
)"
t7_wrong_code=$?
set -e
assert_eq "$t7_wrong_code" "1" "t7-wrong-confirm-abort"
assert_contains "$t7_wrong" "Confirmation mismatch" "t7-wrong-confirm-msg"
assert_not_contains "$(cat "${t7_dir}/docker.log")" "stop app" "t7-wrong-confirm-no-stop"

# 7b: Exact DB name confirmation creates pre-restore dump, stops app, restores DB+media, restarts app, prints report
t7_ok="$(
  printf 'bay\n' | \
    PATH="${t7_dir}/bin:${PATH}" \
    STUB_DIR="$t7_dir" \
    DEPLOY_DIR="${t7_dir}/srv" \
    BACKUP_S3_ENDPOINT="file://${t7_dir}/remote" \
    BACKUP_S3_BUCKET="bayacademy-backups" \
    POSTGRES_DB="bay" \
    HEALTH_TIMEOUT_SECONDS=4 \
    HEALTH_INTERVAL_SECONDS=1 \
    bash "$RESTORE_SCRIPT" "latest" --target server --key "${t7_dir}/private.key" --confirm-overwrite 2>&1
)"
assert_contains "$t7_ok" "pre-restore-" "t7-pre-restore-dump-msg"
assert_contains "$t7_ok" "Số phiếu đăng ký     : 42" "t7-report-ok"
pre_restore_count="$(find "${t7_dir}/srv/backups" -maxdepth 1 -type f -name 'pre-restore-*.dump' | wc -l | tr -d '[:space:]')"
assert_eq "$pre_restore_count" "1" "t7-pre-restore-file-created"
t7_docker_log="$(cat "${t7_dir}/docker.log")"
assert_contains "$t7_docker_log" "stop app" "t7-stopped-app"
assert_contains "$t7_docker_log" "pg_restore --clean --if-exists" "t7-restored-db"
assert_contains "$t7_docker_log" "IMAGE_TAG=${TEST_CURRENT_SHA} IMAGE_REPO=ghcr.io/kjmxoan/bay-academy CMD=compose" "t7-pinned-tag"
assert_contains "$t7_docker_log" "up -d app" "t7-restarted-app"
assert_all_compose_runs_have_sha "${t7_dir}/docker.log" "$TEST_CURRENT_SHA" "t7-compose-run-sha"
pass "restore.sh --confirm-overwrite enforces DB name confirmation, creates pre-restore dump, pins IMAGE_TAG on run/up, and stops/starts server app"

# ---------------------------------------------------------------------------
# Test 8: restore-drill.sh DRY_RUN=1 prints full local restore + migrate + /api/health drill flow
# ---------------------------------------------------------------------------
t8_out="$(
  DRY_RUN=1 \
    BACKUP_S3_ENDPOINT="file://${t2_dir}/remote" \
    BACKUP_S3_BUCKET="bayacademy-backups" \
    bash "$DRILL_SCRIPT" "latest" --key "${t2_dir}/private.key" 2>&1
)"
assert_contains "$t8_out" "docker-compose.yml up -d db" "t8-db-up"
assert_contains "$t8_out" "bay_restore_drill" "t8-drill-db"
assert_contains "$t8_out" "pnpm payload migrate" "t8-migrate"
assert_contains "$t8_out" "/api/health" "t8-health"
assert_contains "$t8_out" 'DROP DATABASE IF EXISTS "bay_restore_drill"' "t8-cleanup-drop"
pass "restore-drill.sh DRY_RUN=1 prints complete local restore, migrate, /api/health, and cleanup sequence"

# ---------------------------------------------------------------------------
# Test 9: restore.sh fails fast when /srv/bay/CURRENT is missing or invalid (no pg_dump, no stop app)
# ---------------------------------------------------------------------------
t9_dir="${TMP_ROOT}/t9"
create_stub_env "$t9_dir"
rm -f "${t9_dir}/srv/CURRENT"
mkdir -p "${t9_dir}/remote/bayacademy-backups/backups"
cp "${t2_dir}/srv/backups/${enc_name}" "${t9_dir}/remote/bayacademy-backups/backups/"
cp "${t2_dir}/srv/backups/${enc_name}.sha256" "${t9_dir}/remote/bayacademy-backups/backups/"

set +e
t9_out="$(
  printf 'bay\n' | \
    PATH="${t9_dir}/bin:${PATH}" \
    STUB_DIR="$t9_dir" \
    DEPLOY_DIR="${t9_dir}/srv" \
    BACKUP_S3_ENDPOINT="file://${t9_dir}/remote" \
    BACKUP_S3_BUCKET="bayacademy-backups" \
    POSTGRES_DB="bay" \
    bash "$RESTORE_SCRIPT" "latest" --target server --key "${t9_dir}/private.key" --confirm-overwrite 2>&1
)"
t9_code=$?
set -e
assert_eq "$t9_code" "1" "t9-missing-current-exit-1"
assert_contains "$t9_out" "Chưa có bản deploy nào (thiếu /srv/bay/CURRENT). Hãy chạy Deploy trước rồi mới khôi phục." "t9-missing-current-msg"
t9_docker_log="$(cat "${t9_dir}/docker.log")"
assert_not_contains "$t9_docker_log" "pg_dump" "t9-no-pg-dump"
assert_not_contains "$t9_docker_log" "stop app" "t9-no-stop-app"

# Also reject invalid SHA in CURRENT (e.g. 'latest')
printf 'latest\n' > "${t9_dir}/srv/CURRENT"
set +e
t9_bad_out="$(
  printf 'bay\n' | \
    PATH="${t9_dir}/bin:${PATH}" \
    STUB_DIR="$t9_dir" \
    DEPLOY_DIR="${t9_dir}/srv" \
    BACKUP_S3_ENDPOINT="file://${t9_dir}/remote" \
    BACKUP_S3_BUCKET="bayacademy-backups" \
    POSTGRES_DB="bay" \
    bash "$RESTORE_SCRIPT" "latest" --target server --key "${t9_dir}/private.key" --confirm-overwrite 2>&1
)"
t9_bad_code=$?
set -e
assert_eq "$t9_bad_code" "1" "t9-invalid-current-exit-1"
assert_contains "$t9_bad_out" "Chưa có bản deploy nào (thiếu /srv/bay/CURRENT). Hãy chạy Deploy trước rồi mới khôi phục." "t9-invalid-current-msg"
pass "restore.sh aborts upfront when CURRENT is missing or invalid without running pg_dump or stop app"

# ---------------------------------------------------------------------------
# Test 10: restore.sh restarts app with pinned IMAGE_TAG and prints pre-restore dump when pg_restore or media extract fails
# ---------------------------------------------------------------------------
t10_dir="${TMP_ROOT}/t10"
create_stub_env "$t10_dir"
mkdir -p "${t10_dir}/remote/bayacademy-backups/backups"
cp "${t2_dir}/srv/backups/${enc_name}" "${t10_dir}/remote/bayacademy-backups/backups/"
cp "${t2_dir}/srv/backups/${enc_name}.sha256" "${t10_dir}/remote/bayacademy-backups/backups/"

set +e
t10_out="$(
  printf 'bay\n' | \
    PATH="${t10_dir}/bin:${PATH}" \
    STUB_DIR="$t10_dir" \
    STUB_FAIL_PG_RESTORE=1 \
    DEPLOY_DIR="${t10_dir}/srv" \
    BACKUP_S3_ENDPOINT="file://${t10_dir}/remote" \
    BACKUP_S3_BUCKET="bayacademy-backups" \
    POSTGRES_DB="bay" \
    HEALTH_TIMEOUT_SECONDS=4 \
    HEALTH_INTERVAL_SECONDS=1 \
    bash "$RESTORE_SCRIPT" "latest" --target server --key "${t10_dir}/private.key" --confirm-overwrite 2>&1
)"
t10_code=$?
set -e
assert_eq "$t10_code" "1" "t10-pg-restore-fail-exit-1"
t10_docker_log="$(cat "${t10_dir}/docker.log")"
assert_contains "$t10_docker_log" "stop app" "t10-stopped-app"
assert_contains "$t10_docker_log" "IMAGE_TAG=${TEST_CURRENT_SHA} IMAGE_REPO=ghcr.io/kjmxoan/bay-academy CMD=compose --project-directory ${t10_dir}/srv -f ${t10_dir}/srv/docker-compose.prod.yml up -d app" "t10-restarted-app-with-pinned-sha"
assert_contains "$t10_docker_log" "/api/health" "t10-checked-health"
assert_contains "$t10_out" "pre-restore-" "t10-prints-pre-restore-path"
assert_contains "$t10_out" "pg_restore --clean --if-exists" "t10-prints-manual-restore-cmd"

# 10b: Also verify recovery trap fires when media extraction fails after pg_restore succeeds
t10b_dir="${TMP_ROOT}/t10b"
create_stub_env "$t10b_dir"
mkdir -p "${t10b_dir}/remote/bayacademy-backups/backups"
cp "${t2_dir}/srv/backups/${enc_name}" "${t10b_dir}/remote/bayacademy-backups/backups/"
cp "${t2_dir}/srv/backups/${enc_name}.sha256" "${t10b_dir}/remote/bayacademy-backups/backups/"

set +e
t10b_out="$(
  printf 'bay\n' | \
    PATH="${t10b_dir}/bin:${PATH}" \
    STUB_DIR="$t10b_dir" \
    STUB_FAIL_MEDIA_RESTORE=1 \
    DEPLOY_DIR="${t10b_dir}/srv" \
    BACKUP_S3_ENDPOINT="file://${t10b_dir}/remote" \
    BACKUP_S3_BUCKET="bayacademy-backups" \
    POSTGRES_DB="bay" \
    HEALTH_TIMEOUT_SECONDS=4 \
    HEALTH_INTERVAL_SECONDS=1 \
    bash "$RESTORE_SCRIPT" "latest" --target server --key "${t10b_dir}/private.key" --confirm-overwrite 2>&1
)"
t10b_code=$?
set -e
assert_eq "$t10b_code" "1" "t10b-media-fail-exit-1"
t10b_docker_log="$(cat "${t10b_dir}/docker.log")"
assert_contains "$t10b_docker_log" "IMAGE_TAG=${TEST_CURRENT_SHA} IMAGE_REPO=ghcr.io/kjmxoan/bay-academy CMD=compose --project-directory ${t10b_dir}/srv -f ${t10b_dir}/srv/docker-compose.prod.yml up -d app" "t10b-restarted-app-with-pinned-sha"
assert_all_compose_runs_have_sha "${t10b_dir}/docker.log" "$TEST_CURRENT_SHA" "t10b-compose-run-sha"
assert_contains "$t10b_out" "pre-restore-" "t10b-prints-pre-restore-path"
pass "restore.sh recovery trap restarts app with pinned IMAGE_TAG and prints pre-restore recovery commands on pg_restore or media failure"

# ---------------------------------------------------------------------------
# Test 11: backup.sh fallback (exec app fails) invokes compose run with pinned IMAGE_TAG (never latest)
# ---------------------------------------------------------------------------
t11_dir="${TMP_ROOT}/t11"
create_stub_env "$t11_dir"
PATH="${t11_dir}/bin:${PATH}" \
  STUB_DIR="$t11_dir" \
  STUB_FAIL_EXEC_APP=1 \
  DEPLOY_DIR="${t11_dir}/srv" \
  BACKUP_S3_ENDPOINT="file://${t11_dir}/remote" \
  BACKUP_S3_BUCKET="bayacademy-backups" \
  BACKUP_AGE_RECIPIENT="$TEST_RECIPIENT" \
  BACKUP_TIMESTAMP="20261212-0200" \
  bash "$BACKUP_SCRIPT" >/dev/null 2>&1

assert_all_compose_runs_have_sha "${t11_dir}/docker.log" "$TEST_CURRENT_SHA" "t11-backup-fallback-sha"
assert_not_contains "$(cat "${t11_dir}/docker.log")" "IMAGE_TAG=latest" "t11-no-latest"
pass "backup.sh archive_media fallback pins IMAGE_TAG from CURRENT on compose run (never latest)"

printf '\nAll %d backup/restore script tests passed!\n' "$PASS_COUNT"
