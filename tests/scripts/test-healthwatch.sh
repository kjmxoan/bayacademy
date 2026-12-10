#!/usr/bin/env bash
set -euo pipefail

# Automated verification for deploy/healthwatch.sh (E8-03).
# Uses stubbed docker/df/openssl/curl and mock /proc/meminfo so no real server is needed.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
HEALTHWATCH_SCRIPT="${ROOT_DIR}/deploy/healthwatch.sh"

TMP_ROOT="$(mktemp -d)"
cleanup() {
  rm -rf -- "$TMP_ROOT"
}
trap cleanup EXIT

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
  mkdir -p "${dir}/bin" "${dir}/srv/state" "${dir}/srv/certs"
  touch "${dir}/srv/docker-compose.prod.yml"
  printf 'MOCK_CERT\n' > "${dir}/srv/certs/origin.pem"
  : > "${dir}/curl.log"

  cat > "${dir}/meminfo" <<'MEM'
MemTotal:        2048000 kB
MemFree:          400000 kB
MemAvailable:    1024000 kB
SwapTotal:       2097152 kB
SwapFree:        1992294 kB
MEM

  cat > "${dir}/srv/state/backup-status.json" <<'BKP'
{
  "schemaVersion": 1,
  "status": "success",
  "lastRunAt": "2026-12-10T01:00:00Z",
  "lastSuccessAt": "2026-12-10T01:00:00Z",
  "backupName": "bay-20261210-0800-8d0116b",
  "sizeBytes": 12345678,
  "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "durationSeconds": 10,
  "remoteRetained": 14,
  "localRetained": 2,
  "error": null
}
BKP

  cat > "${dir}/bin/docker" <<'DOCKER_STUB'
#!/usr/bin/env bash
set -euo pipefail

cmd="${1:-}"
shift || true

  if [ "$cmd" = "inspect" ]; then
    cid="${*: -1}"
    case "$cid" in
      cid_app*)
        printf '%s|%s|%s\n' "${STUB_APP_STATE:-running}" "${STUB_APP_RESTARTS:-0}" "${STUB_APP_HEALTH:-healthy}"
        ;;
      cid_db*)
        printf '%s|%s|%s\n' "${STUB_DB_STATE:-running}" "${STUB_DB_RESTARTS:-0}" "${STUB_DB_HEALTH:-healthy}"
        ;;
      cid_caddy*)
        printf '%s|%s|%s\n' "${STUB_CADDY_STATE:-running}" "${STUB_CADDY_RESTARTS:-0}" "${STUB_CADDY_HEALTH:-none}"
        ;;
    esac
    exit 0
  fi

if [ "$cmd" = "compose" ]; then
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
  if [ "$sub" = "ps" ]; then
    svc="${*: -1}"
    if [ "${STUB_MISSING_SVC:-}" = "$svc" ]; then
      exit 0
    fi
    if [ "$svc" = "app" ] && [ -n "${STUB_APP_CID:-}" ]; then
      printf '%s\n' "$STUB_APP_CID"
    else
      printf 'cid_%s\n' "$svc"
    fi
    exit 0
  fi
  if [ "$sub" = "exec" ]; then
    if [ "${STUB_API_FAIL:-0}" = "1" ]; then
      printf '503|error|error||25\n'
      exit 0
    fi
    printf '200|ok|ok|8d0116b000000000000000000000000000000000|14\n'
    exit 0
  fi
fi
exit 0
DOCKER_STUB
  chmod +x "${dir}/bin/docker"

  cat > "${dir}/bin/df" <<'DF_STUB'
#!/usr/bin/env bash
set -euo pipefail
pct="${STUB_DISK_PCT:-42}"
printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\n'
printf '/dev/xvda1 62914560 26424115 36490445 %s%% /srv/bay\n' "$pct"
DF_STUB
  chmod +x "${dir}/bin/df"

  cat > "${dir}/bin/openssl" <<'OSSL_STUB'
#!/usr/bin/env bash
set -euo pipefail
printf 'notAfter=%s\n' "${STUB_CERT_NOT_AFTER:-Dec 10 00:00:00 2030 GMT}"
OSSL_STUB
  chmod +x "${dir}/bin/openssl"

  cat > "${dir}/bin/curl" <<'CURL_STUB'
#!/usr/bin/env bash
set -euo pipefail
stdin_cfg=""
if [[ "$*" == *"--config -"* ]]; then
  stdin_cfg="$(cat)"
fi
flat_args="${*//$'\n'/ | }"
printf 'HAS_CFG=%s ARGS=%s\n' "$([ -n "$stdin_cfg" ] && printf yes || printf no)" "$flat_args" >> "${STUB_DIR}/curl.log"
exit 0
CURL_STUB
  chmod +x "${dir}/bin/curl"
}

# Test 1: DRY_RUN=1 prints planned checks without writing state files or leaking secrets
t1_dir="${TMP_ROOT}/t1"
create_stub_env "$t1_dir"
t1_out="$(
  DRY_RUN=1 \
    DEPLOY_DIR="${t1_dir}/srv" \
    TELEGRAM_BOT_TOKEN="999:secret_hw_tg_token" \
    TELEGRAM_CHAT_ID="-100111222" \
    bash "$HEALTHWATCH_SCRIPT" 2>&1
)"
assert_contains "$t1_out" "/api/health" "t1-api"
assert_contains "$t1_out" "df -Pk" "t1-disk"
assert_contains "$t1_out" "openssl x509" "t1-cert"
assert_contains "$t1_out" "system-status.json" "t1-json"
assert_not_contains "$t1_out" "secret_hw_tg_token" "t1-no-secret"
if [ -f "${t1_dir}/srv/state/system-status.json" ]; then
  printf 'FAIL [t1-dry]: should not write system-status.json in DRY_RUN\n' >&2
  exit 1
fi
pass "DRY_RUN=1 healthwatch prints checks without mutating state or leaking secrets"

# Test 2: Happy path writes valid system-status.json (ok) and sends zero Telegram alerts
t2_dir="${TMP_ROOT}/t2"
create_stub_env "$t2_dir"
BASE_EPOCH="$(date -u -d '2026-12-10T06:00:00Z' +%s)"

PATH="${t2_dir}/bin:${PATH}" \
  STUB_DIR="$t2_dir" \
  DEPLOY_DIR="${t2_dir}/srv" \
  PROC_MEMINFO_FILE="${t2_dir}/meminfo" \
  NOW_EPOCH="$BASE_EPOCH" \
  TELEGRAM_BOT_TOKEN="999:secret_hw_tg_token" \
  TELEGRAM_CHAT_ID="-100111222" \
  bash "$HEALTHWATCH_SCRIPT" >/dev/null 2>&1

status_file="${t2_dir}/srv/state/system-status.json"
status_json="$(cat "$status_file")"
assert_contains "$status_json" '"schemaVersion": 1' "t2-schema"
assert_contains "$status_json" '"overallStatus": "ok"' "t2-overall-ok"
assert_contains "$status_json" '"httpStatus": 200' "t2-http-200"
assert_contains "$status_json" '"usedPercent": 42' "t2-disk-42"
assert_contains "$status_json" '"ramUsedPercent": 50' "t2-ram-50"
# Verify valid JSON via node
node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' "$status_file"
assert_eq "$(wc -l < "${t2_dir}/curl.log" | tr -d '[:space:]')" "0" "t2-no-alert-on-ok"
pass "Healthy run writes valid system-status.json (overallStatus=ok) with zero Telegram alerts"

# Test 3: Transition ok -> error sends alert via curl --config - (no token leak); repeat 15m later is suppressed; +6h reminds; recovery -> ok sends recovery
# 3a: API fails + disk 88% (warn) at BASE_EPOCH + 900s (15 min later)
PATH="${t2_dir}/bin:${PATH}" \
  STUB_DIR="$t2_dir" \
  STUB_API_FAIL=1 \
  STUB_DISK_PCT=88 \
  DEPLOY_DIR="${t2_dir}/srv" \
  PROC_MEMINFO_FILE="${t2_dir}/meminfo" \
  NOW_EPOCH="$((BASE_EPOCH + 900))" \
  TELEGRAM_BOT_TOKEN="999:secret_hw_tg_token" \
  TELEGRAM_CHAT_ID="-100111222" \
  bash "$HEALTHWATCH_SCRIPT" >/dev/null 2>&1

assert_contains "$(cat "$status_file")" '"overallStatus": "error"' "t3a-overall-error"
assert_eq "$(wc -l < "${t2_dir}/curl.log" | tr -d '[:space:]')" "1" "t3a-alert-sent"
curl_content="$(cat "${t2_dir}/curl.log")"
assert_contains "$curl_content" "HAS_CFG=yes" "t3a-curl-config"
assert_not_contains "$curl_content" "secret_hw_tg_token" "t3a-no-token-in-args"
assert_contains "$curl_content" "Website" "t3a-mentions-website"
assert_contains "$curl_content" "88%" "t3a-mentions-disk"

# 3b: Same error 15m later (BASE_EPOCH + 1800s) -> anti-spam suppresses duplicate alert!
PATH="${t2_dir}/bin:${PATH}" \
  STUB_DIR="$t2_dir" \
  STUB_API_FAIL=1 \
  STUB_DISK_PCT=88 \
  DEPLOY_DIR="${t2_dir}/srv" \
  PROC_MEMINFO_FILE="${t2_dir}/meminfo" \
  NOW_EPOCH="$((BASE_EPOCH + 1800))" \
  TELEGRAM_BOT_TOKEN="999:secret_hw_tg_token" \
  TELEGRAM_CHAT_ID="-100111222" \
  bash "$HEALTHWATCH_SCRIPT" >/dev/null 2>&1
assert_eq "$(wc -l < "${t2_dir}/curl.log" | tr -d '[:space:]')" "1" "t3b-suppressed-within-6h"

# 3c: Same error after 6 hours (BASE_EPOCH + 900 + 21600s) -> reminder alert allowed!
PATH="${t2_dir}/bin:${PATH}" \
  STUB_DIR="$t2_dir" \
  STUB_API_FAIL=1 \
  STUB_DISK_PCT=88 \
  DEPLOY_DIR="${t2_dir}/srv" \
  PROC_MEMINFO_FILE="${t2_dir}/meminfo" \
  NOW_EPOCH="$((BASE_EPOCH + 900 + 21600))" \
  TELEGRAM_BOT_TOKEN="999:secret_hw_tg_token" \
  TELEGRAM_CHAT_ID="-100111222" \
  bash "$HEALTHWATCH_SCRIPT" >/dev/null 2>&1
assert_eq "$(wc -l < "${t2_dir}/curl.log" | tr -d '[:space:]')" "2" "t3c-reminder-after-6h"

# 3d: Recovery back to ok -> sends "đã phục hồi" Telegram notice!
PATH="${t2_dir}/bin:${PATH}" \
  STUB_DIR="$t2_dir" \
  STUB_API_FAIL=0 \
  STUB_DISK_PCT=42 \
  DEPLOY_DIR="${t2_dir}/srv" \
  PROC_MEMINFO_FILE="${t2_dir}/meminfo" \
  NOW_EPOCH="$((BASE_EPOCH + 900 + 22500))" \
  TELEGRAM_BOT_TOKEN="999:secret_hw_tg_token" \
  TELEGRAM_CHAT_ID="-100111222" \
  bash "$HEALTHWATCH_SCRIPT" >/dev/null 2>&1
assert_contains "$(cat "$status_file")" '"overallStatus": "ok"' "t3d-recovered-ok"
assert_eq "$(wc -l < "${t2_dir}/curl.log" | tr -d '[:space:]')" "3" "t3d-recovery-alert-sent"
assert_contains "$(tail -n 1 "${t2_dir}/curl.log")" "phục hồi" "t3d-recovery-text"
pass "Transitions ok -> error -> suppressed (15m) -> reminder (6h) -> recovery (ok) work with anti-spam"

# Test 4: Stale backup (> 26h) and expiring origin cert trigger warn properly
t4_dir="${TMP_ROOT}/t4"
create_stub_env "$t4_dir"
STALE_NOW="$(date -u -d '2026-12-11T05:00:00Z' +%s)" # 28 hours after backup lastSuccessAt (2026-12-10T01:00:00Z)
PATH="${t4_dir}/bin:${PATH}" \
  STUB_DIR="$t4_dir" \
  STUB_APP_RESTARTS=5 \
  STUB_CERT_NOT_AFTER="Dec 20 00:00:00 2026 GMT" \
  DEPLOY_DIR="${t4_dir}/srv" \
  PROC_MEMINFO_FILE="${t4_dir}/meminfo" \
  NOW_EPOCH="$STALE_NOW" \
  bash "$HEALTHWATCH_SCRIPT" >/dev/null 2>&1

t4_json="$(cat "${t4_dir}/srv/state/system-status.json")"
assert_contains "$t4_json" '"overallStatus": "warn"' "t4-overall-warn"
assert_contains "$t4_json" '"restarts": 5' "t4-restarts-5"
assert_contains "$t4_json" '"restartDelta": 0' "t4-baseline-delta-0"
assert_contains "$t4_json" '"ageHours": 28.0' "t4-backup-stale-28h"
assert_contains "$t4_json" '"daysRemaining": 8' "t4-cert-8d"
node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' "${t4_dir}/srv/state/system-status.json"
pass "Stale backup (>26h), expiring Origin cert, and baseline capture (delta=0) produce valid warn JSON"

# Test 5 (E8-04 Part D): Delta restart counting — cumulative restarts do NOT alert; sudden spike alerts; stabilizing recovers; container recreate tracks new restarts
t5_dir="${TMP_ROOT}/t5"
create_stub_env "$t5_dir"
T5_EPOCH="$(date -u -d '2026-12-10T06:00:00Z' +%s)"

# 5a: First run with historical cumulative RestartCount=10 -> captures baseline (delta=0), overallStatus=ok, 0 alerts
PATH="${t5_dir}/bin:${PATH}" \
  STUB_DIR="$t5_dir" \
  STUB_APP_RESTARTS=10 \
  DEPLOY_DIR="${t5_dir}/srv" \
  PROC_MEMINFO_FILE="${t5_dir}/meminfo" \
  NOW_EPOCH="$T5_EPOCH" \
  TELEGRAM_BOT_TOKEN="999:secret_hw_tg_token" \
  TELEGRAM_CHAT_ID="-100111222" \
  bash "$HEALTHWATCH_SCRIPT" >/dev/null 2>&1
assert_contains "$(cat "${t5_dir}/srv/state/system-status.json")" '"overallStatus": "ok"' "t5a-baseline-ok"
assert_contains "$(cat "${t5_dir}/srv/state/system-status.json")" '"restartDelta": 0' "t5a-delta-0"
assert_eq "$(wc -l < "${t5_dir}/curl.log" | tr -d '[:space:]')" "0" "t5a-no-alert"

# 5b: Second run still at cumulative RestartCount=10 -> delta=0 -> still ok, 0 alerts
PATH="${t5_dir}/bin:${PATH}" \
  STUB_DIR="$t5_dir" \
  STUB_APP_RESTARTS=10 \
  DEPLOY_DIR="${t5_dir}/srv" \
  PROC_MEMINFO_FILE="${t5_dir}/meminfo" \
  NOW_EPOCH="$((T5_EPOCH + 900))" \
  TELEGRAM_BOT_TOKEN="999:secret_hw_tg_token" \
  TELEGRAM_CHAT_ID="-100111222" \
  bash "$HEALTHWATCH_SCRIPT" >/dev/null 2>&1
assert_contains "$(cat "${t5_dir}/srv/state/system-status.json")" '"overallStatus": "ok"' "t5b-unchanged-ok"
assert_eq "$(wc -l < "${t5_dir}/curl.log" | tr -d '[:space:]')" "0" "t5b-no-alert"

# 5c: Third run jumps 10 -> 13 (delta=+3 >= warn threshold) -> warn + 1 Telegram alert!
PATH="${t5_dir}/bin:${PATH}" \
  STUB_DIR="$t5_dir" \
  STUB_APP_RESTARTS=13 \
  DEPLOY_DIR="${t5_dir}/srv" \
  PROC_MEMINFO_FILE="${t5_dir}/meminfo" \
  NOW_EPOCH="$((T5_EPOCH + 1800))" \
  TELEGRAM_BOT_TOKEN="999:secret_hw_tg_token" \
  TELEGRAM_CHAT_ID="-100111222" \
  bash "$HEALTHWATCH_SCRIPT" >/dev/null 2>&1
t5c_json="$(cat "${t5_dir}/srv/state/system-status.json")"
assert_contains "$t5c_json" '"overallStatus": "warn"' "t5c-spike-warn"
assert_contains "$t5c_json" '"restartDelta": 3' "t5c-delta-3"
assert_contains "$t5c_json" '+3 lần restart' "t5c-msg-delta"
assert_eq "$(wc -l < "${t5_dir}/curl.log" | tr -d '[:space:]')" "1" "t5c-alert-sent"

# 5d: Fourth run stays at 13 (delta=0) -> recovers to ok and sends recovery notice!
PATH="${t5_dir}/bin:${PATH}" \
  STUB_DIR="$t5_dir" \
  STUB_APP_RESTARTS=13 \
  DEPLOY_DIR="${t5_dir}/srv" \
  PROC_MEMINFO_FILE="${t5_dir}/meminfo" \
  NOW_EPOCH="$((T5_EPOCH + 2700))" \
  TELEGRAM_BOT_TOKEN="999:secret_hw_tg_token" \
  TELEGRAM_CHAT_ID="-100111222" \
  bash "$HEALTHWATCH_SCRIPT" >/dev/null 2>&1
t5d_json="$(cat "${t5_dir}/srv/state/system-status.json")"
assert_contains "$t5d_json" '"overallStatus": "ok"' "t5d-stabilized-ok"
assert_contains "$t5d_json" '"restartDelta": 0' "t5d-delta-0"
assert_eq "$(wc -l < "${t5_dir}/curl.log" | tr -d '[:space:]')" "2" "t5d-recovery-sent"
assert_contains "$(tail -n 1 "${t5_dir}/curl.log")" "phục hồi" "t5d-recovery-text"

# 5e: Container recreated with new CID and already restarted 4 times -> delta=4 -> warn!
PATH="${t5_dir}/bin:${PATH}" \
  STUB_DIR="$t5_dir" \
  STUB_APP_CID="cid_app_recreated" \
  STUB_APP_RESTARTS=4 \
  DEPLOY_DIR="${t5_dir}/srv" \
  PROC_MEMINFO_FILE="${t5_dir}/meminfo" \
  NOW_EPOCH="$((T5_EPOCH + 3600))" \
  TELEGRAM_BOT_TOKEN="999:secret_hw_tg_token" \
  TELEGRAM_CHAT_ID="-100111222" \
  bash "$HEALTHWATCH_SCRIPT" >/dev/null 2>&1
t5e_json="$(cat "${t5_dir}/srv/state/system-status.json")"
assert_contains "$t5e_json" '"overallStatus": "warn"' "t5e-recreated-warn"
assert_contains "$t5e_json" '"restartDelta": 4' "t5e-recreated-delta-4"
assert_eq "$(wc -l < "${t5_dir}/curl.log" | tr -d '[:space:]')" "3" "t5e-recreated-alert-sent"
pass "Delta restart count ignores unchanged cumulative restarts, alerts on +delta spike, recovers when stable, and detects recreated container crashes"

printf '\nAll %d healthwatch script tests passed!\n' "$PASS_COUNT"
