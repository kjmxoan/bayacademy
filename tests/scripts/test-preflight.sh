#!/usr/bin/env bash
set -euo pipefail

# Automated verification for deploy/preflight.sh (E8-04).
# Uses mock .env, certs, crontab, systemctl, sshd, stat, openssl, and state files.
# Guarantees secret values NEVER appear in preflight output.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PREFLIGHT_SCRIPT="${ROOT_DIR}/deploy/preflight.sh"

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

assert_matches() {
  local haystack="$1"
  local pattern="$2"
  local label="$3"
  if ! grep -Eq "$pattern" <<< "$haystack"; then
    printf 'FAIL [%s]: expected output to match regex %q\n--- OUTPUT ---\n%s\n' "$label" "$pattern" "$haystack" >&2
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

SECRET_PAYLOAD="SUPER_SECRET_PAYLOAD_KEY_0123456789ABCDEF0123456789"
SECRET_PRIVACY="SUPER_SECRET_PRIVACY_SALT_0123456789ABCDEF0123456789"
SECRET_DB_PASS="SuperSecretDbPass!2026#Bay"
SECRET_R2_AK="AKIA_SUPER_SECRET_R2_ACCESS_KEY"
SECRET_R2_SK="SUPER_SECRET_R2_SECRET_KEY_VALUE"
SECRET_TG_TOKEN="123456789:AAH_SUPER_SECRET_TELEGRAM_TOKEN"
SECRET_TG_CHAT="-100999888777666"
SAMPLE_AGE_PUB="age1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqsample"

create_healthy_fixture() {
  local dir="$1"
  local site_env="${2:-production}"
  mkdir -p "${dir}/bin" "${dir}/srv/state" "${dir}/srv/certs" "${dir}/etc/logrotate.d" "${dir}/etc/docker"

  cat > "${dir}/srv/.env" <<EOF
NODE_ENV=production
SITE_ENV=${site_env}
NEXT_PUBLIC_SITE_URL=https://bayacademy.com.vn
PAYLOAD_SECRET=${SECRET_PAYLOAD}
PRIVACY_HASH_SALT=${SECRET_PRIVACY}
POSTGRES_USER=bay
POSTGRES_PASSWORD=${SECRET_DB_PASS}
POSTGRES_DB=bay
DATABASE_URI=postgres://bay:${SECRET_DB_PASS}@db:5432/bay
BACKUP_S3_ENDPOINT=https://account123.r2.cloudflarestorage.com
BACKUP_S3_BUCKET=bayacademy-backups
BACKUP_S3_ACCESS_KEY=${SECRET_R2_AK}
BACKUP_S3_SECRET_KEY=${SECRET_R2_SK}
BACKUP_AGE_RECIPIENT=${SAMPLE_AGE_PUB}
TELEGRAM_BOT_TOKEN=${SECRET_TG_TOKEN}
TELEGRAM_CHAT_ID=${SECRET_TG_CHAT}
EOF

  printf 'MOCK_ORIGIN_CERT\n' > "${dir}/srv/certs/origin.pem"
  printf 'MOCK_ORIGIN_KEY\n' > "${dir}/srv/certs/origin-key.pem"
  printf '/srv/bay/backups/cron.log {}\n' > "${dir}/etc/logrotate.d/bay-academy"

  cat > "${dir}/etc/docker/daemon.json" <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
EOF

  cat > "${dir}/swaps" <<'EOF'
Filename				Type		Size		Used		Priority
/swapfile                               file		2097148		0		-2
EOF

  cat > "${dir}/srv/state/backup-status.json" <<'EOF'
{
  "schemaVersion": 1,
  "status": "success",
  "lastRunAt": "2026-12-10T01:00:00Z",
  "lastSuccessAt": "2026-12-10T01:00:00Z",
  "backupName": "bay-20261210-0800-abc1234",
  "sizeBytes": 12345678,
  "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "durationSeconds": 10,
  "remoteRetained": 14,
  "localRetained": 2,
  "error": null
}
EOF

  cat > "${dir}/srv/state/system-status.json" <<'EOF'
{
  "schemaVersion": 1,
  "checkedAt": "2026-12-10T05:50:00Z",
  "overallStatus": "ok",
  "checks": {
    "apiHealth": { "status": "ok" },
    "containers": { "status": "ok" },
    "disk": { "status": "ok" },
    "memory": { "status": "ok" },
    "backup": { "status": "ok" },
    "originCert": { "status": "ok" }
  }
}
EOF

  # Stub stat so POSIX permissions are deterministic on both Linux CI and Windows Git Bash
  cat > "${dir}/bin/stat" <<'STAT_STUB'
#!/usr/bin/env bash
set -euo pipefail
target="${*: -1}"
case "$(basename "$target")" in
  .env)
    printf '%s\n' "${STUB_ENV_MODE:-600}"
    ;;
  origin.pem)
    printf '%s\n' "${STUB_CERT_MODE:-644}"
    ;;
  origin-key.pem)
    printf '%s\n' "${STUB_KEY_MODE:-600}"
    ;;
  *)
    printf '644\n'
    ;;
esac
STAT_STUB
  chmod +x "${dir}/bin/stat"

  cat > "${dir}/bin/openssl" <<'OSSL_STUB'
#!/usr/bin/env bash
set -euo pipefail
printf 'notAfter=%s\n' "${STUB_CERT_NOT_AFTER:-Dec 10 00:00:00 2030 GMT}"
OSSL_STUB
  chmod +x "${dir}/bin/openssl"

  cat > "${dir}/bin/crontab" <<'CRON_STUB'
#!/usr/bin/env bash
set -euo pipefail
if [ "${STUB_CRON_EMPTY:-0}" = "1" ]; then
  exit 1
fi
cat <<'CRON'
0 19 * * * /srv/bay/deploy/backup.sh >> /srv/bay/backups/cron.log 2>&1
*/15 * * * * /srv/bay/deploy/healthwatch.sh >> /srv/bay/logs/healthwatch.log 2>&1
CRON
CRON_STUB
  chmod +x "${dir}/bin/crontab"

  cat > "${dir}/bin/systemctl" <<'SYSCTL_STUB'
#!/usr/bin/env bash
set -euo pipefail
unit="${2:-}"
case "$unit" in
  fail2ban)
    printf '%s\n' "${STUB_FAIL2BAN:-active}"
    ;;
  bay-backup.timer)
    printf '%s\n' "${STUB_BACKUP_TIMER:-inactive}"
    ;;
  bay-healthwatch.timer)
    printf '%s\n' "${STUB_HW_TIMER:-inactive}"
    ;;
  *)
    printf 'inactive\n'
    ;;
esac
SYSCTL_STUB
  chmod +x "${dir}/bin/systemctl"

  cat > "${dir}/bin/sshd" <<'SSHD_STUB'
#!/usr/bin/env bash
set -euo pipefail
if [ "${STUB_SSHD_DENIED:-0}" = "1" ]; then
  printf 'Could not load host key\n' >&2
  exit 1
fi
printf 'passwordauthentication %s\n' "${STUB_SSH_PW:-no}"
printf 'permitrootlogin %s\n' "${STUB_SSH_ROOT:-no}"
SSHD_STUB
  chmod +x "${dir}/bin/sshd"

  local default_x_robots=""
  if [ "$site_env" != "production" ]; then
    default_x_robots="noindex, nofollow"
  fi
  cat > "${dir}/bin/curl" <<CURL_STUB
#!/usr/bin/env bash
set -euo pipefail
code="\${STUB_HTTP_CODE:-200}"
printf 'HTTP/2 %s\r\n' "\$code"
printf 'Content-Type: text/html; charset=utf-8\r\n'
x_robots="\${STUB_X_ROBOTS_TAG-${default_x_robots}}"
if [ -n "\$x_robots" ]; then
  printf 'X-Robots-Tag: %s\r\n' "\$x_robots"
fi
printf '\r\n'
CURL_STUB
  chmod +x "${dir}/bin/curl"
}

assert_no_secrets_leaked() {
  local output="$1"
  local label="$2"
  assert_not_contains "$output" "$SECRET_PAYLOAD" "${label}-no-payload-secret"
  assert_not_contains "$output" "$SECRET_PRIVACY" "${label}-no-privacy-salt"
  assert_not_contains "$output" "$SECRET_DB_PASS" "${label}-no-db-pass"
  assert_not_contains "$output" "$SECRET_R2_AK" "${label}-no-r2-ak"
  assert_not_contains "$output" "$SECRET_R2_SK" "${label}-no-r2-sk"
  assert_not_contains "$output" "$SECRET_TG_TOKEN" "${label}-no-tg-token"
  assert_not_contains "$output" "$SECRET_TG_CHAT" "${label}-no-tg-chat"
  assert_not_contains "$output" "$SAMPLE_AGE_PUB" "${label}-no-age-key"
}

BASE_EPOCH="$(date -u -d '2026-12-10T06:00:00Z' +%s)"

# Test 1: Healthy production fixture passes --launch with exit 0 and zero secret leaks
t1="${TMP_ROOT}/t1"
create_healthy_fixture "$t1" "production"
t1_rc=0
t1_out="$(
  PATH="${t1}/bin:${PATH}" \
    DEPLOY_DIR="${t1}/srv" \
    LOGROTATE_FILE="${t1}/etc/logrotate.d/bay-academy" \
    DOCKER_DAEMON_JSON="${t1}/etc/docker/daemon.json" \
    PROC_SWAPS_FILE="${t1}/swaps" \
    NOW_EPOCH="$BASE_EPOCH" \
    bash "$PREFLIGHT_SCRIPT" --launch 2>&1
)" || t1_rc=$?
assert_eq "$t1_rc" "0" "t1-exit-0"
assert_matches "$t1_out" '^ĐẠT[[:space:]]+\|[[:space:]]+Header X-Robots-Tag \(indexing\)' "t1-x-robots-pass"
assert_contains "$t1_out" "KẾT QUẢ: ĐẠT" "t1-pass-summary"
assert_contains "$t1_out" "CHƯA ĐẠT: 0" "t1-zero-fail"
assert_no_secrets_leaked "$t1_out" "t1"
pass "Healthy server passes preflight.sh --launch (exit 0) without leaking any secret value"

# Test 2: Default staging mode allows SITE_ENV=staging (CẢNH BÁO) and non-sudo sshd -T (cần kiểm tra bằng sudo)
t2="${TMP_ROOT}/t2"
create_healthy_fixture "$t2" "staging"
t2_rc=0
t2_out="$(
  PATH="${t2}/bin:${PATH}" \
    STUB_SSHD_DENIED=1 \
    DEPLOY_DIR="${t2}/srv" \
    LOGROTATE_FILE="${t2}/etc/logrotate.d/bay-academy" \
    DOCKER_DAEMON_JSON="${t2}/etc/docker/daemon.json" \
    PROC_SWAPS_FILE="${t2}/swaps" \
    NOW_EPOCH="$BASE_EPOCH" \
    bash "$PREFLIGHT_SCRIPT" 2>&1
)" || t2_rc=$?
assert_eq "$t2_rc" "0" "t2-staging-exit-0"
assert_matches "$t2_out" '^ĐẠT[[:space:]]+\|[[:space:]]+Header X-Robots-Tag \(noindex\)' "t2-x-robots-noindex-pass"
assert_contains "$t2_out" "CẢNH BÁO" "t2-has-warn"
assert_contains "$t2_out" "cần kiểm tra bằng sudo" "t2-ssh-sudo-hint"
assert_no_secrets_leaked "$t2_out" "t2"

# Same staging .env MUST fail with --launch!
t2_launch_rc=0
t2_launch_out="$(
  PATH="${t2}/bin:${PATH}" \
    STUB_SSHD_DENIED=1 \
    DEPLOY_DIR="${t2}/srv" \
    LOGROTATE_FILE="${t2}/etc/logrotate.d/bay-academy" \
    DOCKER_DAEMON_JSON="${t2}/etc/docker/daemon.json" \
    PROC_SWAPS_FILE="${t2}/swaps" \
    NOW_EPOCH="$BASE_EPOCH" \
    bash "$PREFLIGHT_SCRIPT" --launch 2>&1
)" || t2_launch_rc=$?
assert_eq "$t2_launch_rc" "1" "t2-launch-rejects-staging"
assert_contains "$t2_launch_out" "bắt buộc SITE_ENV=production" "t2-launch-site-env-msg"
pass "Staging mode warns on SITE_ENV=staging & non-sudo sshd, while --launch rejects non-production SITE_ENV"

# Test 3: Bad .env (CHANGE_ME, short secret, wrong perms 644, DB mismatch, AGE private key pasted, missing Telegram)
t3="${TMP_ROOT}/t3"
create_healthy_fixture "$t3" "production"
cat > "${t3}/srv/.env" <<EOF
NODE_ENV=production
SITE_ENV=production
NEXT_PUBLIC_SITE_URL=http://bayacademy.com.vn
PAYLOAD_SECRET=CHANGE_ME_64_CHARS_SHOULD_FAIL_0123456789ABCDEF
PRIVACY_HASH_SALT=short_salt_123
POSTGRES_USER=bay
POSTGRES_PASSWORD=${SECRET_DB_PASS}
POSTGRES_DB=bay
DATABASE_URI=postgres://bay:wrong_password_here@db:5432/other_db
BACKUP_S3_ENDPOINT=http://insecure.r2.example
BACKUP_S3_BUCKET=
BACKUP_S3_ACCESS_KEY=${SECRET_R2_AK}
BACKUP_S3_SECRET_KEY=CHANGE_ME
BACKUP_AGE_RECIPIENT=AGE-SECRET-KEY-1QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ
EOF

t3_rc=0
t3_out="$(
  PATH="${t3}/bin:${PATH}" \
    STUB_ENV_MODE=644 \
    DEPLOY_DIR="${t3}/srv" \
    LOGROTATE_FILE="${t3}/etc/logrotate.d/bay-academy" \
    DOCKER_DAEMON_JSON="${t3}/etc/docker/daemon.json" \
    PROC_SWAPS_FILE="${t3}/swaps" \
    NOW_EPOCH="$BASE_EPOCH" \
    bash "$PREFLIGHT_SCRIPT" --launch 2>&1
)" || t3_rc=$?
assert_eq "$t3_rc" "1" "t3-bad-env-exit-1"
assert_contains "$t3_out" "quyền hiện tại là 644" "t3-env-mode"
assert_contains "$t3_out" "còn giá trị mẫu CHANGE_ME" "t3-change-me"
assert_contains "$t3_out" "độ dài chưa đủ" "t3-short-salt"
assert_contains "$t3_out" "không khớp" "t3-db-mismatch"
assert_contains "$t3_out" "đặt nhầm khóa riêng" "t3-age-private-key"
assert_contains "$t3_out" "TELEGRAM_BOT_TOKEN" "t3-missing-telegram"
assert_not_contains "$t3_out" "wrong_password_here" "t3-no-uri-pass-leak"
assert_not_contains "$t3_out" "AGE-SECRET-KEY-1QQQQ" "t3-no-age-secret-leak"
assert_no_secrets_leaked "$t3_out" "t3"
pass "Bad .env (CHANGE_ME, short salt, perms 644, DB mismatch, age secret key, missing Telegram) fails cleanly with zero secret leaks"

# Test 4: Bad certs, missing schedules/logrotate, stale/error statuses, weak hardening
t4="${TMP_ROOT}/t4"
create_healthy_fixture "$t4" "production"
rm -f "${t4}/etc/logrotate.d/bay-academy" "${t4}/etc/docker/daemon.json"
printf 'Filename\tType\tSize\tUsed\tPriority\n' > "${t4}/swaps"
sed -i 's/"overallStatus": "ok"/"overallStatus": "error"/' "${t4}/srv/state/system-status.json"

t4_rc=0
t4_out="$(
  PATH="${t4}/bin:${PATH}" \
    STUB_KEY_MODE=644 \
    STUB_CERT_NOT_AFTER="Dec 20 00:00:00 2026 GMT" \
    STUB_CRON_EMPTY=1 \
    STUB_FAIL2BAN=inactive \
    STUB_SSH_ROOT=yes \
    DEPLOY_DIR="${t4}/srv" \
    LOGROTATE_FILE="${t4}/etc/logrotate.d/bay-academy" \
    DOCKER_DAEMON_JSON="${t4}/etc/docker/daemon.json" \
    PROC_SWAPS_FILE="${t4}/swaps" \
    NOW_EPOCH="$((BASE_EPOCH + 100800))" \
    bash "$PREFLIGHT_SCRIPT" --launch 2>&1
)" || t4_rc=$?
assert_eq "$t4_rc" "1" "t4-bad-server-exit-1"
assert_contains "$t4_out" "quyền hiện tại là 644 (yêu cầu 600)" "t4-key-mode"
assert_contains "$t4_out" "chỉ còn" "t4-cert-expiring"
assert_contains "$t4_out" "bay-backup.timer" "t4-no-backup-sched"
assert_contains "$t4_out" "thiếu /etc/logrotate.d/bay-academy" "t4-no-logrotate"
assert_contains "$t4_out" "quá hạn" "t4-backup-stale"
assert_contains "$t4_out" "chưa khóa chặt" "t4-ssh-root-yes"
assert_contains "$t4_out" "không hoạt động" "t4-fail2ban-down"
assert_contains "$t4_out" "chưa có swap" "t4-no-swap"
assert_contains "$t4_out" "thiếu /etc/docker/daemon.json" "t4-no-daemon-json"
pass "Failing certs, schedules, stale/error states, SSH root, fail2ban, swap, and daemon.json are all caught"

# Test 5: Systemd timers satisfy schedule checks when crontab is empty
t5="${TMP_ROOT}/t5"
create_healthy_fixture "$t5" "production"
t5_rc=0
t5_out="$(
  PATH="${t5}/bin:${PATH}" \
    STUB_CRON_EMPTY=1 \
    STUB_BACKUP_TIMER=active \
    STUB_HW_TIMER=active \
    DEPLOY_DIR="${t5}/srv" \
    LOGROTATE_FILE="${t5}/etc/logrotate.d/bay-academy" \
    DOCKER_DAEMON_JSON="${t5}/etc/docker/daemon.json" \
    PROC_SWAPS_FILE="${t5}/swaps" \
    NOW_EPOCH="$BASE_EPOCH" \
    bash "$PREFLIGHT_SCRIPT" --launch 2>&1
)" || t5_rc=$?
assert_eq "$t5_rc" "0" "t5-systemd-timers-exit-0"
assert_contains "$t5_out" "bay-backup.timer" "t5-backup-timer"
assert_contains "$t5_out" "bay-healthwatch.timer" "t5-hw-timer"
pass "Active systemd timers satisfy backup.sh and healthwatch.sh schedule checks"

# Test 6: X-Robots-Tag verification fails when staging is missing noindex, or when launch still serves noindex
t6a="${TMP_ROOT}/t6a"
create_healthy_fixture "$t6a" "staging"
t6a_rc=0
t6a_out="$(
  PATH="${t6a}/bin:${PATH}" \
    STUB_X_ROBOTS_TAG="" \
    DEPLOY_DIR="${t6a}/srv" \
    LOGROTATE_FILE="${t6a}/etc/logrotate.d/bay-academy" \
    DOCKER_DAEMON_JSON="${t6a}/etc/docker/daemon.json" \
    PROC_SWAPS_FILE="${t6a}/swaps" \
    NOW_EPOCH="$BASE_EPOCH" \
    bash "$PREFLIGHT_SCRIPT" 2>&1
)" || t6a_rc=$?
assert_eq "$t6a_rc" "1" "t6a-staging-missing-x-robots-fails"
assert_contains "$t6a_out" "Header X-Robots-Tag (noindex)" "t6a-x-robots-label"
assert_contains "$t6a_out" "kỳ vọng X-Robots-Tag chứa 'noindex' và 'nofollow'" "t6a-x-robots-msg"

t6b="${TMP_ROOT}/t6b"
create_healthy_fixture "$t6b" "production"
t6b_rc=0
t6b_out="$(
  PATH="${t6b}/bin:${PATH}" \
    STUB_X_ROBOTS_TAG="noindex, nofollow" \
    DEPLOY_DIR="${t6b}/srv" \
    LOGROTATE_FILE="${t6b}/etc/logrotate.d/bay-academy" \
    DOCKER_DAEMON_JSON="${t6b}/etc/docker/daemon.json" \
    PROC_SWAPS_FILE="${t6b}/swaps" \
    NOW_EPOCH="$BASE_EPOCH" \
    bash "$PREFLIGHT_SCRIPT" --launch 2>&1
)" || t6b_rc=$?
assert_eq "$t6b_rc" "1" "t6b-launch-stale-noindex-fails"
assert_contains "$t6b_out" "Header X-Robots-Tag (indexing)" "t6b-x-robots-label"
assert_contains "$t6b_out" "vẫn đang trả X-Robots-Tag" "t6b-x-robots-msg"
pass "preflight.sh enforces X-Robots-Tag in both staging (noindex) and --launch (indexing) modes"

printf '\nAll %d preflight script tests passed!\n' "$PASS_COUNT"
