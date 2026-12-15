#!/usr/bin/env bash
set -euo pipefail

# BAY Academy 2.0 — Server launch-readiness preflight script (E8-04)
# Strictly READ-ONLY: inspects server configuration, certs, schedules, state files,
# and OS hardening without modifying anything and NEVER printing secret values.
#
# Usage:
#   /srv/bay/deploy/preflight.sh            # staging mode (default; SITE_ENV!=production is WARN)
#   /srv/bay/deploy/preflight.sh --launch   # launch-day mode (SITE_ENV=production REQUIRED)

MODE="staging"
ROBOTS_MODE_OVERRIDE=""

usage() {
  cat <<'EOF'
Cách dùng:
  deploy/preflight.sh [--launch] [--expect-indexing | --expect-noindex]

Tùy chọn:
  --launch            Chế độ ngày ra mắt (bắt buộc SITE_ENV=production, không có X-Robots-Tag noindex và toàn bộ mục bắt buộc ĐẠT).
                      Mặc định là chế độ staging (SITE_ENV chưa là production chỉ báo CẢNH BÁO và kiểm tra có X-Robots-Tag: noindex, nofollow).
  --expect-indexing   Ép kiểm tra header X-Robots-Tag theo chế độ cho phép lập chỉ mục.
  --expect-noindex    Ép kiểm tra header X-Robots-Tag phải có noindex, nofollow.
  -h, --help          Hiển thị hướng dẫn này.
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --launch)
      MODE="launch"
      shift
      ;;
    --expect-indexing)
      ROBOTS_MODE_OVERRIDE="indexing"
      shift
      ;;
    --expect-noindex)
      ROBOTS_MODE_OVERRIDE="noindex"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      printf '[preflight] LỖI: Tham số không hợp lệ: %s\n' "$1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

DEPLOY_DIR="${DEPLOY_DIR:-/srv/bay}"
ENV_FILE="${ENV_FILE:-${DEPLOY_DIR}/.env}"
STATE_DIR="${STATE_DIR:-${DEPLOY_DIR}/state}"
BACKUP_STATUS_FILE="${BACKUP_STATUS_FILE:-${STATE_DIR}/backup-status.json}"
SYSTEM_STATUS_FILE="${SYSTEM_STATUS_FILE:-${STATE_DIR}/system-status.json}"
ORIGIN_CERT_FILE="${ORIGIN_CERT_FILE:-${DEPLOY_DIR}/certs/origin.pem}"
ORIGIN_KEY_FILE="${ORIGIN_KEY_FILE:-${DEPLOY_DIR}/certs/origin-key.pem}"
LOGROTATE_FILE="${LOGROTATE_FILE:-/etc/logrotate.d/bay-academy}"
DOCKER_DAEMON_JSON="${DOCKER_DAEMON_JSON:-/etc/docker/daemon.json}"
PROC_SWAPS_FILE="${PROC_SWAPS_FILE:-/proc/swaps}"

BACKUP_MAX_AGE_HOURS="${BACKUP_MAX_AGE_HOURS:-26}"
SYSTEM_MAX_AGE_MINUTES="${SYSTEM_MAX_AGE_MINUTES:-30}"
CERT_MIN_DAYS="${CERT_MIN_DAYS:-30}"
PREFLIGHT_HTTP_URL="${PREFLIGHT_HTTP_URL:-}"
PREFLIGHT_CURL_TIMEOUT="${PREFLIGHT_CURL_TIMEOUT:-10}"
NOW_EPOCH="${NOW_EPOCH:-$(date +%s)}"

PASS_COUNT=0
WARN_COUNT=0
FAIL_COUNT=0

declare -a ROW_STATUS=()
declare -a ROW_ITEM=()
declare -a ROW_DETAIL=()

record_pass() {
  PASS_COUNT=$((PASS_COUNT + 1))
  ROW_STATUS+=("ĐẠT")
  ROW_ITEM+=("$1")
  ROW_DETAIL+=("$2")
}

record_warn() {
  WARN_COUNT=$((WARN_COUNT + 1))
  ROW_STATUS+=("CẢNH BÁO")
  ROW_ITEM+=("$1")
  ROW_DETAIL+=("$2")
}

record_fail() {
  FAIL_COUNT=$((FAIL_COUNT + 1))
  ROW_STATUS+=("CHƯA ĐẠT")
  ROW_ITEM+=("$1")
  ROW_DETAIL+=("$2")
}

file_mode_octal() {
  local target="$1"
  local mode=""
  mode="$(stat -c '%a' "$target" 2>/dev/null || stat -f '%Lp' "$target" 2>/dev/null || true)"
  printf '%s' "$mode"
}

contains_placeholder() {
  local lower
  lower="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')"
  [[ "$lower" == *"change_me"* ]] || [[ "$lower" == *"changeme"* ]] || [[ "$lower" == *"<"*">"* ]]
}

# Read .env into an associative array without exporting or printing values
declare -A ENV_MAP=()
ENV_EXISTS=0

read_env_file() {
  if [ ! -f "$ENV_FILE" ]; then
    ENV_EXISTS=0
    return 0
  fi
  ENV_EXISTS=1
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
    ENV_MAP["$key"]="$val"
  done < "$ENV_FILE"
}

url_decode_simple() {
  local encoded="$1"
  local replaced="${encoded//+/ }"
  printf '%b' "${replaced//%/\\x}"
}

check_env_section() {
  read_env_file

  # 1. .env exists and chmod 600
  if [ "$ENV_EXISTS" -ne 1 ]; then
    record_fail "Tệp .env (quyền 600)" "Không tìm thấy tệp cấu hình môi trường"
    record_fail "SITE_ENV" "Không kiểm tra được do thiếu .env"
    record_fail "NEXT_PUBLIC_SITE_URL" "Không kiểm tra được do thiếu .env"
    record_fail "PAYLOAD_SECRET" "Không kiểm tra được do thiếu .env"
    record_fail "PRIVACY_HASH_SALT" "Không kiểm tra được do thiếu .env"
    record_fail "DATABASE_URI khớp POSTGRES_*" "Không kiểm tra được do thiếu .env"
    record_fail "Biến sao lưu (BACKUP_S3_* & AGE)" "Không kiểm tra được do thiếu .env"
    record_fail "Thông báo Telegram" "Không kiểm tra được do thiếu .env"
    return 0
  fi

  local env_mode
  env_mode="$(file_mode_octal "$ENV_FILE")"
  if [ "$env_mode" = "600" ]; then
    record_pass "Tệp .env (quyền 600)" "tồn tại, quyền 600 hợp lệ"
  else
    record_fail "Tệp .env (quyền 600)" "quyền hiện tại là ${env_mode:-không rõ} (yêu cầu 600: chmod 600 /srv/bay/.env)"
  fi

  # 2. SITE_ENV
  local site_env
  site_env="$(printf '%s' "${ENV_MAP[SITE_ENV]:-}" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
  if [ "$site_env" = "production" ]; then
    record_pass "SITE_ENV" "đã đặt = production (cho phép Google lập chỉ mục)"
  elif [ "$MODE" = "launch" ]; then
    record_fail "SITE_ENV" "đang là '${site_env:-trống}' — bắt buộc SITE_ENV=production khi chạy --launch"
  else
    record_warn "SITE_ENV" "đang là '${site_env:-trống}' (chế độ staging; cần đổi sang production vào ngày ra mắt)"
  fi

  # 3. NEXT_PUBLIC_SITE_URL (https)
  local site_url="${ENV_MAP[NEXT_PUBLIC_SITE_URL]:-}"
  if [ -z "$site_url" ]; then
    record_fail "NEXT_PUBLIC_SITE_URL" "chưa đặt"
  elif contains_placeholder "$site_url"; then
    record_fail "NEXT_PUBLIC_SITE_URL" "còn giá trị mẫu CHANGE_ME"
  elif [[ "$site_url" =~ ^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(/.*)?$ ]]; then
    record_pass "NEXT_PUBLIC_SITE_URL" "đã đặt (HTTPS hợp lệ)"
  else
    record_fail "NEXT_PUBLIC_SITE_URL" "không phải địa chỉ HTTPS công khai hợp lệ (phải bắt đầu bằng https://)"
  fi

  # 4. PAYLOAD_SECRET >= 32, no CHANGE_ME
  local payload_secret="${ENV_MAP[PAYLOAD_SECRET]:-}"
  if [ -z "$payload_secret" ]; then
    record_fail "PAYLOAD_SECRET" "chưa đặt"
  elif contains_placeholder "$payload_secret"; then
    record_fail "PAYLOAD_SECRET" "còn giá trị mẫu CHANGE_ME"
  elif [ "${#payload_secret}" -lt 32 ]; then
    record_fail "PAYLOAD_SECRET" "độ dài chưa đủ (${#payload_secret} ký tự, yêu cầu ≥ 32 ký tự)"
  else
    record_pass "PAYLOAD_SECRET" "đã đặt, độ dài đủ (≥ 32 ký tự)"
  fi

  # 5. PRIVACY_HASH_SALT >= 32, no CHANGE_ME
  local privacy_salt="${ENV_MAP[PRIVACY_HASH_SALT]:-}"
  if [ -z "$privacy_salt" ]; then
    record_fail "PRIVACY_HASH_SALT" "chưa đặt"
  elif contains_placeholder "$privacy_salt"; then
    record_fail "PRIVACY_HASH_SALT" "còn giá trị mẫu CHANGE_ME"
  elif [ "${#privacy_salt}" -lt 32 ]; then
    record_fail "PRIVACY_HASH_SALT" "độ dài chưa đủ (${#privacy_salt} ký tự, yêu cầu ≥ 32 ký tự)"
  else
    record_pass "PRIVACY_HASH_SALT" "đã đặt, độ dài đủ (≥ 32 ký tự)"
  fi

  # 6. DATABASE_URI matches POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB
  local db_uri="${ENV_MAP[DATABASE_URI]:-}"
  local pg_user="${ENV_MAP[POSTGRES_USER]:-}"
  local pg_pass="${ENV_MAP[POSTGRES_PASSWORD]:-}"
  local pg_db="${ENV_MAP[POSTGRES_DB]:-}"

  if [ -z "$db_uri" ] || [ -z "$pg_user" ] || [ -z "$pg_pass" ] || [ -z "$pg_db" ]; then
    local -a missing_db=()
    [ -z "$db_uri" ] && missing_db+=("DATABASE_URI")
    [ -z "$pg_user" ] && missing_db+=("POSTGRES_USER")
    [ -z "$pg_pass" ] && missing_db+=("POSTGRES_PASSWORD")
    [ -z "$pg_db" ] && missing_db+=("POSTGRES_DB")
    record_fail "DATABASE_URI khớp POSTGRES_*" "thiếu biến: ${missing_db[*]}"
  elif contains_placeholder "$db_uri" || contains_placeholder "$pg_pass" || contains_placeholder "$pg_user" || contains_placeholder "$pg_db"; then
    record_fail "DATABASE_URI khớp POSTGRES_*" "còn giá trị mẫu CHANGE_ME trong cấu hình DB"
  elif [[ "$db_uri" =~ ^postgres(ql)?://([^:@/]+):([^@/]*)@[^/]+/([^?]+)(\?.*)?$ ]]; then
    local uri_user="${BASH_REMATCH[2]}"
    local uri_pass_raw="${BASH_REMATCH[3]}"
    local uri_db="${BASH_REMATCH[4]}"
    local uri_pass_dec
    uri_pass_dec="$(url_decode_simple "$uri_pass_raw")"

    local -a mismatch=()
    [ "$uri_user" != "$pg_user" ] && mismatch+=("POSTGRES_USER")
    if [ "$uri_pass_raw" != "$pg_pass" ] && [ "$uri_pass_dec" != "$pg_pass" ]; then
      mismatch+=("POSTGRES_PASSWORD")
    fi
    [ "$uri_db" != "$pg_db" ] && mismatch+=("POSTGRES_DB")

    if [ "${#mismatch[@]}" -eq 0 ]; then
      record_pass "DATABASE_URI khớp POSTGRES_*" "đã đặt và khớp POSTGRES_USER / POSTGRES_PASSWORD / POSTGRES_DB"
    else
      record_fail "DATABASE_URI khớp POSTGRES_*" "DATABASE_URI không khớp với: ${mismatch[*]}"
    fi
  else
    record_fail "DATABASE_URI khớp POSTGRES_*" "DATABASE_URI sai định dạng postgres://user:pass@host:port/db"
  fi

  # 7. BACKUP_S3_* and BACKUP_AGE_RECIPIENT (age1...)
  local bkp_ep="${ENV_MAP[BACKUP_S3_ENDPOINT]:-}"
  local bkp_bucket="${ENV_MAP[BACKUP_S3_BUCKET]:-}"
  local bkp_ak="${ENV_MAP[BACKUP_S3_ACCESS_KEY]:-}"
  local bkp_sk="${ENV_MAP[BACKUP_S3_SECRET_KEY]:-}"
  local bkp_age="${ENV_MAP[BACKUP_AGE_RECIPIENT]:-}"

  local -a bkp_issues=()
  [ -z "$bkp_ep" ] && bkp_issues+=("thiếu BACKUP_S3_ENDPOINT")
  if [ -n "$bkp_ep" ] && { contains_placeholder "$bkp_ep" || [[ ! "$bkp_ep" =~ ^https:// ]]; }; then
    bkp_issues+=("BACKUP_S3_ENDPOINT không hợp lệ (cần https://)")
  fi
  if [ -z "$bkp_bucket" ] || contains_placeholder "$bkp_bucket"; then
    bkp_issues+=("thiếu/mẫu BACKUP_S3_BUCKET")
  fi
  if [ -z "$bkp_ak" ] || contains_placeholder "$bkp_ak"; then
    bkp_issues+=("thiếu/mẫu BACKUP_S3_ACCESS_KEY")
  fi
  if [ -z "$bkp_sk" ] || contains_placeholder "$bkp_sk"; then
    bkp_issues+=("thiếu/mẫu BACKUP_S3_SECRET_KEY")
  fi
  if [ -z "$bkp_age" ]; then
    bkp_issues+=("thiếu BACKUP_AGE_RECIPIENT")
  elif [[ "$bkp_age" == AGE-SECRET-KEY-* ]]; then
    bkp_issues+=("BACKUP_AGE_RECIPIENT đang đặt nhầm khóa riêng — phải dùng khóa công khai age1...")
  elif [[ ! "$bkp_age" =~ ^age1[0-9a-z]{20,}$ ]]; then
    bkp_issues+=("BACKUP_AGE_RECIPIENT không đúng định dạng age1...")
  fi

  if [ "${#bkp_issues[@]}" -eq 0 ]; then
    record_pass "Biến sao lưu (BACKUP_S3_* & AGE)" "đã đặt đủ 5 biến, khóa công khai dạng age1... hợp lệ"
  else
    record_fail "Biến sao lưu (BACKUP_S3_* & AGE)" "$(IFS='; '; printf '%s' "${bkp_issues[*]}")"
  fi

  # 8. TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID
  local tg_token="${ENV_MAP[TELEGRAM_BOT_TOKEN]:-}"
  local tg_chat="${ENV_MAP[TELEGRAM_CHAT_ID]:-}"
  if [ -z "$tg_token" ] || [ -z "$tg_chat" ]; then
    local -a tg_miss=()
    [ -z "$tg_token" ] && tg_miss+=("TELEGRAM_BOT_TOKEN")
    [ -z "$tg_chat" ] && tg_miss+=("TELEGRAM_CHAT_ID")
    record_fail "Thông báo Telegram" "chưa đặt: ${tg_miss[*]}"
  elif contains_placeholder "$tg_token" || contains_placeholder "$tg_chat"; then
    record_fail "Thông báo Telegram" "còn giá trị mẫu CHANGE_ME"
  else
    record_pass "Thông báo Telegram" "đã đặt TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID"
  fi
}

check_certs_section() {
  # origin.pem (644)
  if [ ! -f "$ORIGIN_CERT_FILE" ]; then
    record_fail "Chứng chỉ origin.pem (644)" "không tìm thấy tệp chứng chỉ"
  else
    local pem_mode
    pem_mode="$(file_mode_octal "$ORIGIN_CERT_FILE")"
    if [ "$pem_mode" = "644" ]; then
      record_pass "Chứng chỉ origin.pem (644)" "tồn tại, quyền 644 hợp lệ"
    else
      record_fail "Chứng chỉ origin.pem (644)" "quyền hiện tại là ${pem_mode:-không rõ} (yêu cầu 644)"
    fi
  fi

  # origin-key.pem (600)
  if [ ! -f "$ORIGIN_KEY_FILE" ]; then
    record_fail "Khóa riêng origin-key.pem (600)" "không tìm thấy tệp khóa riêng SSL"
  else
    local key_mode
    key_mode="$(file_mode_octal "$ORIGIN_KEY_FILE")"
    if [ "$key_mode" = "600" ]; then
      record_pass "Khóa riêng origin-key.pem (600)" "tồn tại, quyền 600 hợp lệ"
    else
      record_fail "Khóa riêng origin-key.pem (600)" "quyền hiện tại là ${key_mode:-không rõ} (yêu cầu 600)"
    fi
  fi

  # Expiry > 30 days
  if [ ! -r "$ORIGIN_CERT_FILE" ]; then
    record_fail "Hạn chứng chỉ Origin (> ${CERT_MIN_DAYS} ngày)" "không đọc được tệp chứng chỉ"
  elif ! command -v openssl >/dev/null 2>&1; then
    record_fail "Hạn chứng chỉ Origin (> ${CERT_MIN_DAYS} ngày)" "chưa cài openssl trên máy chủ"
  else
    local enddate_line raw_date exp_epoch days_left
    enddate_line="$(openssl x509 -enddate -noout -in "$ORIGIN_CERT_FILE" 2>/dev/null || true)"
    raw_date="${enddate_line#notAfter=}"
    if [ -z "$raw_date" ] || [ "$raw_date" = "$enddate_line" ]; then
      record_fail "Hạn chứng chỉ Origin (> ${CERT_MIN_DAYS} ngày)" "tệp chứng chỉ không hợp lệ"
    else
      exp_epoch="$(date -u -d "$raw_date" +%s 2>/dev/null || true)"
      if [[ ! "$exp_epoch" =~ ^-?[0-9]+$ ]]; then
        record_fail "Hạn chứng chỉ Origin (> ${CERT_MIN_DAYS} ngày)" "không đọc được ngày hết hạn"
      else
        days_left=$(( (exp_epoch - NOW_EPOCH) / 86400 ))
        if ((days_left > CERT_MIN_DAYS)); then
          record_pass "Hạn chứng chỉ Origin (> ${CERT_MIN_DAYS} ngày)" "còn ${days_left} ngày"
        else
          record_fail "Hạn chứng chỉ Origin (> ${CERT_MIN_DAYS} ngày)" "chỉ còn ${days_left} ngày (cần > ${CERT_MIN_DAYS} ngày)"
        fi
      fi
    fi
  fi
}

check_schedules_section() {
  local cron_content=""
  if command -v crontab >/dev/null 2>&1; then
    cron_content="$(crontab -l 2>/dev/null | grep -v '^[[:space:]]*#' || true)"
  fi

  # backup.sh (0 19 * * *) or bay-backup.timer
  local backup_scheduled=0
  local backup_sched_desc=""
  if grep -Eq '^[[:space:]]*0[[:space:]]+19[[:space:]]+\*[[:space:]]+\*[[:space:]]+\*.*backup\.sh' <<< "$cron_content"; then
    backup_scheduled=1
    backup_sched_desc="đã cài trong crontab (0 19 * * * — 02:00 giờ VN)"
  elif command -v systemctl >/dev/null 2>&1 && [ "$(systemctl is-active bay-backup.timer 2>/dev/null || true)" = "active" ]; then
    backup_scheduled=1
    backup_sched_desc="đã bật systemd timer bay-backup.timer"
  fi

  if [ "$backup_scheduled" -eq 1 ]; then
    record_pass "Lịch chạy backup.sh" "$backup_sched_desc"
  else
    record_fail "Lịch chạy backup.sh" "chưa thấy '0 19 * * * ... backup.sh' trong crontab và không thấy bay-backup.timer hoạt động"
  fi

  # healthwatch.sh (*/15) or bay-healthwatch.timer
  local hw_scheduled=0
  local hw_sched_desc=""
  if grep -Eq '^[[:space:]]*\*/15[[:space:]]+\*[[:space:]]+\*[[:space:]]+\*[[:space:]]+\*.*healthwatch\.sh' <<< "$cron_content"; then
    hw_scheduled=1
    hw_sched_desc="đã cài trong crontab (*/15 * * * *)"
  elif command -v systemctl >/dev/null 2>&1 && [ "$(systemctl is-active bay-healthwatch.timer 2>/dev/null || true)" = "active" ]; then
    hw_scheduled=1
    hw_sched_desc="đã bật systemd timer bay-healthwatch.timer"
  fi

  if [ "$hw_scheduled" -eq 1 ]; then
    record_pass "Lịch chạy healthwatch.sh" "$hw_sched_desc"
  else
    record_fail "Lịch chạy healthwatch.sh" "chưa thấy '*/15 * * * * ... healthwatch.sh' trong crontab và không thấy bay-healthwatch.timer hoạt động"
  fi

  # /etc/logrotate.d/bay-academy
  if [ -f "$LOGROTATE_FILE" ]; then
    record_pass "Cấu hình logrotate" "tồn tại /etc/logrotate.d/bay-academy"
  else
    record_fail "Cấu hình logrotate" "thiếu /etc/logrotate.d/bay-academy (cài bằng deploy/logrotate-bay.conf)"
  fi
}

check_status_files_section() {
  # backup-status.json: success within 26h
  if [ ! -f "$BACKUP_STATUS_FILE" ]; then
    record_fail "Trạng thái backup-status.json" "chưa có tệp trạng thái sao lưu — hãy chạy thử deploy/backup.sh"
  else
    local bkp_raw bkp_status="" bkp_success_at="" bkp_epoch=""
    bkp_raw="$(cat "$BACKUP_STATUS_FILE" 2>/dev/null || true)"
    if [[ "$bkp_raw" =~ \"status\"[[:space:]]*:[[:space:]]*\"([^\"]+)\" ]]; then
      bkp_status="${BASH_REMATCH[1]}"
    fi
    if [[ "$bkp_raw" =~ \"lastSuccessAt\"[[:space:]]*:[[:space:]]*\"([^\"]+)\" ]]; then
      bkp_success_at="${BASH_REMATCH[1]}"
    fi
    if [ -n "$bkp_success_at" ]; then
      bkp_epoch="$(date -u -d "$bkp_success_at" +%s 2>/dev/null || true)"
    fi

    if [ "$bkp_status" != "success" ]; then
      record_fail "Trạng thái backup-status.json" "lần chạy gần nhất không thành công (status=${bkp_status:-không rõ})"
    elif [[ ! "$bkp_epoch" =~ ^[0-9]+$ ]]; then
      record_fail "Trạng thái backup-status.json" "không đọc được thời điểm lastSuccessAt"
    else
      local bkp_diff=$((NOW_EPOCH - bkp_epoch))
      ((bkp_diff < 0)) && bkp_diff=0
      local bkp_hours
      bkp_hours="$(LC_ALL=C awk -v s="$bkp_diff" 'BEGIN { printf "%.1f", s / 3600 }')"
      if ((bkp_diff <= BACKUP_MAX_AGE_HOURS * 3600)); then
        record_pass "Trạng thái backup-status.json" "thành công cách đây ${bkp_hours} giờ (trong ngưỡng ${BACKUP_MAX_AGE_HOURS} giờ)"
      else
        record_fail "Trạng thái backup-status.json" "bản thành công gần nhất quá hạn (${bkp_hours} giờ > ${BACKUP_MAX_AGE_HOURS} giờ)"
      fi
    fi
  fi

  # system-status.json: fresh within 30 min and no error
  if [ ! -f "$SYSTEM_STATUS_FILE" ]; then
    record_fail "Trạng thái system-status.json" "chưa có tệp giám sát — hãy chạy thử deploy/healthwatch.sh"
  else
    local sys_raw sys_checked_at="" sys_overall="" sys_epoch=""
    sys_raw="$(cat "$SYSTEM_STATUS_FILE" 2>/dev/null || true)"
    if [[ "$sys_raw" =~ \"checkedAt\"[[:space:]]*:[[:space:]]*\"([^\"]+)\" ]]; then
      sys_checked_at="${BASH_REMATCH[1]}"
    fi
    if [[ "$sys_raw" =~ \"overallStatus\"[[:space:]]*:[[:space:]]*\"([^\"]+)\" ]]; then
      sys_overall="${BASH_REMATCH[1]}"
    fi
    if [ -n "$sys_checked_at" ]; then
      sys_epoch="$(date -u -d "$sys_checked_at" +%s 2>/dev/null || true)"
    fi

    if [[ ! "$sys_epoch" =~ ^[0-9]+$ ]]; then
      record_fail "Trạng thái system-status.json" "không đọc được thời điểm checkedAt"
    else
      local sys_diff=$((NOW_EPOCH - sys_epoch))
      ((sys_diff < 0)) && sys_diff=0
      local sys_mins=$((sys_diff / 60))
      local has_inner_error=0
      if grep -Eq '"status"[[:space:]]*:[[:space:]]*"error"' <<< "$sys_raw"; then
        has_inner_error=1
      fi

      if ((sys_diff > SYSTEM_MAX_AGE_MINUTES * 60)); then
        record_fail "Trạng thái system-status.json" "dữ liệu quá cũ (${sys_mins} phút > ${SYSTEM_MAX_AGE_MINUTES} phút)"
      elif [ "$sys_overall" = "error" ] || [ "$has_inner_error" -eq 1 ]; then
        record_fail "Trạng thái system-status.json" "đang có hạng mục báo lỗi (overallStatus=${sys_overall:-error})"
      elif [ "$sys_overall" = "warn" ]; then
        record_warn "Trạng thái system-status.json" "cập nhật ${sys_mins} phút trước, không có lỗi nhưng có cảnh báo (warn)"
      elif [ "$sys_overall" = "ok" ]; then
        record_pass "Trạng thái system-status.json" "cập nhật ${sys_mins} phút trước, toàn bộ hạng mục đều ok"
      else
        record_fail "Trạng thái system-status.json" "trạng thái overallStatus không hợp lệ (${sys_overall:-trống})"
      fi
    fi
  fi
}

check_server_hardening_section() {
  # 1. SSH PasswordAuthentication=no & PermitRootLogin=no via sshd -T
  local sshd_bin=""
  if command -v sshd >/dev/null 2>&1; then
    sshd_bin="sshd"
  elif [ -x /usr/sbin/sshd ]; then
    sshd_bin="/usr/sbin/sshd"
  fi

  if [ -z "$sshd_bin" ]; then
    record_warn "Bảo mật SSH (tắt mật khẩu & root)" "cần kiểm tra bằng sudo (không tìm thấy lệnh sshd trong PATH)"
  else
    local sshd_out=""
    if sshd_out="$("$sshd_bin" -T 2>/dev/null)" && [ -n "$sshd_out" ]; then
      local pw_auth root_login
      pw_auth="$(printf '%s\n' "$sshd_out" | awk '{ sub(/\r$/, "") } tolower($1)=="passwordauthentication" {print tolower($2); exit}' | tr -d '\r')"
      root_login="$(printf '%s\n' "$sshd_out" | awk '{ sub(/\r$/, "") } tolower($1)=="permitrootlogin" {print tolower($2); exit}' | tr -d '\r')"
      if [ "$pw_auth" = "no" ] && [ "$root_login" = "no" ]; then
        record_pass "Bảo mật SSH (tắt mật khẩu & root)" "PasswordAuthentication=no và PermitRootLogin=no"
      else
        record_fail "Bảo mật SSH (tắt mật khẩu & root)" "chưa khóa chặt (PasswordAuthentication=${pw_auth:-?}, PermitRootLogin=${root_login:-?})"
      fi
    else
      record_warn "Bảo mật SSH (tắt mật khẩu & root)" "cần kiểm tra bằng sudo (user deploy không có quyền đọc sshd -T)"
    fi
  fi

  # 2. fail2ban active
  local f2b_state=""
  if command -v systemctl >/dev/null 2>&1; then
    f2b_state="$(systemctl is-active fail2ban 2>/dev/null || true)"
  fi
  if [ "$f2b_state" = "active" ]; then
    record_pass "Dịch vụ fail2ban" "đang hoạt động (active)"
  else
    record_fail "Dịch vụ fail2ban" "không hoạt động (trạng thái: ${f2b_state:-không cài/dừng})"
  fi

  # 3. Swap enabled
  local swap_kb=0
  if [ -r "$PROC_SWAPS_FILE" ]; then
    swap_kb="$(awk 'NR>1 && $3 ~ /^[0-9]+$/ {sum += $3} END {print sum+0}' "$PROC_SWAPS_FILE" 2>/dev/null || printf '0')"
  fi
  if [[ "$swap_kb" =~ ^[0-9]+$ ]] && ((swap_kb > 0)); then
    local swap_mb=$((swap_kb / 1024))
    record_pass "Bộ nhớ Swap" "đã bật (${swap_mb} MB)"
  else
    record_fail "Bộ nhớ Swap" "chưa có swap (khuyến nghị tạo swap 2 GB cho máy chủ 2 GB RAM)"
  fi

  # 4. /etc/docker/daemon.json has log limit
  if [ ! -f "$DOCKER_DAEMON_JSON" ]; then
    record_fail "Giới hạn log Docker (daemon.json)" "thiếu /etc/docker/daemon.json (cần cấu hình log-opts max-size và max-file)"
  elif [ ! -r "$DOCKER_DAEMON_JSON" ]; then
    record_warn "Giới hạn log Docker (daemon.json)" "cần kiểm tra bằng sudo (không có quyền đọc /etc/docker/daemon.json)"
  else
    local daemon_raw
    daemon_raw="$(cat "$DOCKER_DAEMON_JSON" 2>/dev/null || true)"
    if grep -Eq '"max-size"' <<< "$daemon_raw" && grep -Eq '"max-file"' <<< "$daemon_raw"; then
      record_pass "Giới hạn log Docker (daemon.json)" "đã cấu hình giới hạn max-size và max-file"
    else
      record_fail "Giới hạn log Docker (daemon.json)" "tồn tại nhưng chưa có log-opts max-size và max-file"
    fi
  fi
}

extract_http_header() {
  local raw_headers="$1"
  local header_name="$2"
  printf '%s\n' "$raw_headers" | tr -d '\r' | awk -v target="$(printf '%s' "$header_name" | tr '[:upper:]' '[:lower:]')" '
    BEGIN { FS=":" }
    {
      sub(/\r$/, "", $0)
      k = tolower($1)
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", k)
      if (k == target) {
        val = substr($0, index($0, ":") + 1)
        gsub(/^[[:space:]]+|[[:space:]]+$/, "", val)
        print val
        exit
      }
    }
  ' 2>/dev/null | tr -d '\r' || true
}

check_robots_header_section() {
  local site_env=""
  site_env="$(printf '%s' "${ENV_MAP[SITE_ENV]:-}" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"

  local expected_mode=""
  if [ -n "$ROBOTS_MODE_OVERRIDE" ]; then
    expected_mode="$ROBOTS_MODE_OVERRIDE"
  elif [ "$MODE" = "launch" ] || [ "$site_env" = "production" ]; then
    expected_mode="indexing"
  else
    expected_mode="noindex"
  fi

  local check_url="${PREFLIGHT_HTTP_URL}"
  if [ -z "$check_url" ]; then
    check_url="${ENV_MAP[NEXT_PUBLIC_SITE_URL]:-}"
  fi
  check_url="${check_url%/}"

  if [ -z "$check_url" ] || contains_placeholder "$check_url" || [[ ! "$check_url" =~ ^https?://[^/]+ ]]; then
    if [ "$MODE" = "launch" ]; then
      record_fail "Header X-Robots-Tag (${expected_mode})" "không có URL công khai hợp lệ để kiểm tra header"
    else
      record_warn "Header X-Robots-Tag (${expected_mode})" "chưa có URL công khai hợp lệ để kiểm tra header"
    fi
    return 0
  fi

  if ! command -v curl >/dev/null 2>&1; then
    if [ "$MODE" = "launch" ]; then
      record_fail "Header X-Robots-Tag (${expected_mode})" "chưa cài curl để kiểm tra HTTP header"
    else
      record_warn "Header X-Robots-Tag (${expected_mode})" "chưa cài curl để kiểm tra HTTP header"
    fi
    return 0
  fi

  local probe_headers=""
  local probe_code=""
  probe_headers="$(curl -sS --max-time "$PREFLIGHT_CURL_TIMEOUT" -D - -o /dev/null "${check_url}/" 2>/dev/null || true)"
  probe_code="$(printf '%s\n' "$probe_headers" | awk '{ sub(/\r$/, "") } /^HTTP\// { code=$2 } END { print code }' 2>/dev/null | tr -d '\r[:space:]' || true)"

  if [ "$probe_code" != "200" ]; then
    if [ "$MODE" = "launch" ]; then
      record_fail "Header X-Robots-Tag (${expected_mode})" "không nhận được HTTP 200 từ ${check_url}/ (nhận: ${probe_code:-không kết nối được})"
    else
      record_warn "Header X-Robots-Tag (${expected_mode})" "chưa kết nối được tới ${check_url}/ (HTTP ${probe_code:-000}); hãy kiểm tra lại sau khi bật dịch vụ"
    fi
    return 0
  fi

  local x_robots
  x_robots="$(extract_http_header "$probe_headers" "x-robots-tag" | tr '[:upper:]' '[:lower:]')"

  if [ "$expected_mode" = "indexing" ]; then
    if [[ "$x_robots" == *"noindex"* ]]; then
      record_fail "Header X-Robots-Tag (indexing)" "website vẫn đang trả X-Robots-Tag: ${x_robots} — hãy khởi động lại app sau khi đổi SITE_ENV=production"
    else
      record_pass "Header X-Robots-Tag (indexing)" "HTTP 200, không chặn lập chỉ mục (${x_robots:-không đặt})"
    fi
  else
    if [[ "$x_robots" == *"noindex"* ]] && [[ "$x_robots" == *"nofollow"* ]]; then
      record_pass "Header X-Robots-Tag (noindex)" "HTTP 200, đang chặn lập chỉ mục (${x_robots})"
    else
      record_fail "Header X-Robots-Tag (noindex)" "kỳ vọng X-Robots-Tag chứa 'noindex' và 'nofollow', nhận '${x_robots:-thiếu}'"
    fi
  fi
}

print_report() {
  local mode_label="CHẾ ĐỘ STAGING (mặc định)"
  if [ "$MODE" = "launch" ]; then
    mode_label="CHẾ ĐỘ NGÀY RA MẮT (--launch)"
  fi

  printf '\n========================================================================\n'
  printf '  BAY ACADEMY 2.0 — KIỂM TRA TIỀN KHỞI CHẠY MÁY CHỦ (PREFLIGHT)\n'
  printf '  Chế độ: %s\n' "$mode_label"
  printf '========================================================================\n'
  printf '%-10s | %-36s | %s\n' "TRẠNG THÁI" "HẠNG MỤC" "CHI TIẾT"
  printf '%-10s-+-%-36s-+-%s\n' "----------" "------------------------------------" "----------------------------------------"

  local i
  for ((i = 0; i < ${#ROW_STATUS[@]}; i++)); do
    printf '%-10s | %-36s | %s\n' "${ROW_STATUS[$i]}" "${ROW_ITEM[$i]}" "${ROW_DETAIL[$i]}"
  done

  printf '========================================================================\n'
  printf 'TỔNG KẾT: ĐẠT: %d | CẢNH BÁO: %d | CHƯA ĐẠT: %d\n' "$PASS_COUNT" "$WARN_COUNT" "$FAIL_COUNT"
  if [ "$FAIL_COUNT" -eq 0 ]; then
    printf 'KẾT QUẢ: ĐẠT — Tất cả hạng mục bắt buộc đã sẵn sàng.\n\n'
  else
    printf 'KẾT QUẢ: CHƯA ĐẠT — Còn %d hạng mục bắt buộc cần khắc phục trước khi tiếp tục.\n\n' "$FAIL_COUNT"
  fi
}

main() {
  check_env_section
  check_certs_section
  check_schedules_section
  check_status_files_section
  check_server_hardening_section
  check_robots_header_section
  print_report

  if [ "$FAIL_COUNT" -gt 0 ]; then
    exit 1
  fi
  exit 0
}

main
