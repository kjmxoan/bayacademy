#!/usr/bin/env bash
set -euo pipefail

# BAY Academy 2.0 — Server healthwatch monitoring script (E8-03)
# Intended to run every 15 minutes via cron as user `deploy`:
#   */15 * * * * /srv/bay/deploy/healthwatch.sh >> /srv/bay/logs/healthwatch.log 2>&1
#
# Checks:
#   1. /api/health HTTP 200 over internal compose network
#   2. Docker containers (app, db, caddy) running state & abnormal restarts
#   3. Disk usage of /srv/bay (warn >= 85%, error >= 95%)
#   4. RAM and swap usage
#   5. Last successful backup age from /srv/bay/state/backup-status.json (> 26h warn)
#   6. Remaining days of Cloudflare Origin TLS cert (/srv/bay/certs/origin.pem)
#
# Writes atomic /srv/bay/state/system-status.json (mode 644, readable by app container).
# Sends Telegram alerts on warn/error transitions and recovery notices on return to ok,
# with a 6-hour anti-spam cooldown per check stored in /srv/bay/state/healthwatch-alerts.state.

DEPLOY_DIR="${DEPLOY_DIR:-/srv/bay}"
COMPOSE_FILE="${COMPOSE_FILE:-${DEPLOY_DIR}/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-${DEPLOY_DIR}/.env}"
STATE_DIR="${STATE_DIR:-${DEPLOY_DIR}/state}"
SYSTEM_STATUS_FILE="${SYSTEM_STATUS_FILE:-${STATE_DIR}/system-status.json}"
BACKUP_STATUS_FILE="${BACKUP_STATUS_FILE:-${STATE_DIR}/backup-status.json}"
ALERT_STATE_FILE="${ALERT_STATE_FILE:-${STATE_DIR}/healthwatch-alerts.state}"
ORIGIN_CERT_FILE="${ORIGIN_CERT_FILE:-${DEPLOY_DIR}/certs/origin.pem}"
LOCK_FILE="${LOCK_FILE:-${DEPLOY_DIR}/.healthwatch.lock}"
PROC_MEMINFO_FILE="${PROC_MEMINFO_FILE:-/proc/meminfo}"

DISK_WARN_PERCENT="${DISK_WARN_PERCENT:-85}"
DISK_ERROR_PERCENT="${DISK_ERROR_PERCENT:-95}"
RAM_WARN_PERCENT="${RAM_WARN_PERCENT:-85}"
RAM_ERROR_PERCENT="${RAM_ERROR_PERCENT:-95}"
SWAP_WARN_PERCENT="${SWAP_WARN_PERCENT:-80}"
BACKUP_WARN_HOURS="${BACKUP_WARN_HOURS:-26}"
BACKUP_ERROR_HOURS="${BACKUP_ERROR_HOURS:-50}"
CERT_WARN_DAYS="${CERT_WARN_DAYS:-30}"
CERT_ERROR_DAYS="${CERT_ERROR_DAYS:-7}"
CONTAINER_RESTART_WARN="${CONTAINER_RESTART_WARN:-3}"
ALERT_REMINDER_SECONDS="${ALERT_REMINDER_SECONDS:-21600}"
DRY_RUN="${DRY_RUN:-0}"

NOW_EPOCH="${NOW_EPOCH:-$(date +%s)}"

log() {
  printf '[healthwatch] %s\n' "$1"
}

log_err() {
  printf '[healthwatch] ERROR: %s\n' "$1" >&2
}

log_dry() {
  printf '[DRY_RUN] %s\n' "$1"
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

acquire_lock() {
  if [ "$DRY_RUN" = "1" ]; then
    return 0
  fi
  if command -v flock >/dev/null 2>&1; then
    mkdir -p "$DEPLOY_DIR"
    exec 9>"$LOCK_FILE"
    if ! flock -n 9; then
      log "Another healthwatch run is in progress; skipping."
      exit 0
    fi
  fi
}

json_escape() {
  local input="$1"
  input="${input//\\/\\\\}"
  input="${input//\"/\\\"}"
  input="${input//$'\n'/ }"
  input="${input//$'\r'/ }"
  input="${input//$'\t'/ }"
  printf '%s' "${input:0:240}"
}

json_string_or_null() {
  local value="$1"
  if [ -z "$value" ]; then
    printf 'null'
  else
    printf '"%s"' "$(json_escape "$value")"
  fi
}

json_number_or_null() {
  local value="$1"
  if [[ "$value" =~ ^-?[0-9]+(\.[0-9]+)?$ ]]; then
    printf '%s' "$value"
  else
    printf 'null'
  fi
}

severity_rank() {
  case "$1" in
    error) printf '2' ;;
    warn) printf '1' ;;
    *) printf '0' ;;
  esac
}

worst_status() {
  local current="ok"
  local s
  for s in "$@"; do
    if (( $(severity_rank "$s") > $(severity_rank "$current") )); then
      current="$s"
    fi
  done
  printf '%s' "$current"
}

# --- Check 1: /api/health over compose internal network ---
API_STATUS="ok"
API_HTTP_STATUS=""
API_DB="unknown"
API_SHA=""
API_LATENCY_MS=""
API_MSG=""

check_api_health() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} exec -T app node -e '<fetch http://127.0.0.1:3000/api/health>'"
    return 0
  fi

  local out
  out="$(docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T app \
    node -e '
      const t0 = Date.now();
      fetch("http://127.0.0.1:3000/api/health")
        .then(async (r) => {
          const ms = Date.now() - t0;
          let body = {};
          try { body = JSON.parse(await r.text()); } catch {}
          console.log([r.status, body.status || "error", body.db || "error", body.sha || "", ms].join("|"));
        })
        .catch(() => {
          console.log(["0", "error", "error", "", Date.now() - t0].join("|"));
        });
    ' 2>/dev/null | head -n 1 || true)"

  if [ -z "$out" ]; then
    API_STATUS="error"
    API_HTTP_STATUS="0"
    API_DB="error"
    API_SHA=""
    API_LATENCY_MS=""
    API_MSG="Không gọi được /api/health trong container app"
    return 0
  fi

  local body_status=""
  IFS='|' read -r API_HTTP_STATUS body_status API_DB API_SHA API_LATENCY_MS <<< "$out"

  if [ "$API_HTTP_STATUS" = "200" ] && [ "$body_status" = "ok" ] && [ "$API_DB" = "ok" ]; then
    API_STATUS="ok"
    API_MSG="Website và DB phản hồi 200 OK (${API_LATENCY_MS:-0}ms)"
  else
    API_STATUS="error"
    API_MSG="Kiểm tra /api/health lỗi (HTTP ${API_HTTP_STATUS:-0}, db=${API_DB:-error})"
  fi
}

# --- Check 2: Container states & delta restart counts (app, db, caddy) ---
CTR_STATUS="ok"
CTR_MSG=""
APP_STATE="missing"
APP_RESTARTS=0
APP_RESTART_DELTA=0
APP_HEALTH="none"
APP_CID=""
DB_STATE="missing"
DB_RESTARTS=0
DB_RESTART_DELTA=0
DB_HEALTH="none"
DB_CID=""
CADDY_STATE="missing"
CADDY_RESTARTS=0
CADDY_RESTART_DELTA=0
CADDY_HEALTH="none"
CADDY_CID=""

declare -A PREV_CHECK_STATUS=()
declare -A PREV_ALERT_EPOCH=()
declare -A PREV_RESTART_CID=()
declare -A PREV_RESTART_COUNT=()

load_alert_state() {
  if [ "$DRY_RUN" = "1" ] || [ ! -f "$ALERT_STATE_FILE" ]; then
    return 0
  fi

  local line k f1 f2 svc
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    [ -z "$line" ] && continue
    IFS='|' read -r k f1 f2 <<< "$line"
    [ -z "$k" ] && continue
    if [[ "$k" == restart_prev:* ]]; then
      svc="${k#restart_prev:}"
      [ -z "$svc" ] && continue
      PREV_RESTART_CID["$svc"]="${f1:-}"
      if [[ "${f2:-}" =~ ^[0-9]+$ ]]; then
        PREV_RESTART_COUNT["$svc"]="$f2"
      fi
    else
      PREV_CHECK_STATUS["$k"]="${f1:-ok}"
      if [[ "${f2:-}" =~ ^[0-9]+$ ]]; then
        PREV_ALERT_EPOCH["$k"]="$f2"
      else
        PREV_ALERT_EPOCH["$k"]=0
      fi
    fi
  done < "$ALERT_STATE_FILE"
}

compute_restart_delta() {
  local svc="$1"
  local cid="$2"
  local current="$3"

  if [ -z "${PREV_RESTART_COUNT[$svc]+x}" ]; then
    # First run: capture baseline so historical cumulative restarts do not trigger false alarms.
    printf '0'
    return 0
  fi

  local prev_cid="${PREV_RESTART_CID[$svc]:-}"
  local prev_count="${PREV_RESTART_COUNT[$svc]}"

  if [ -n "$prev_cid" ] && [ -n "$cid" ] && [ "$prev_cid" != "$cid" ]; then
    # Container was recreated since last check; restarts since creation equal current RestartCount.
    printf '%s' "$current"
    return 0
  fi

  if ((current < prev_count)); then
    printf '%s' "$current"
    return 0
  fi

  printf '%s' "$((current - prev_count))"
}

inspect_service() {
  local svc="$1"
  local cid info state restarts health
  cid="$(docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" ps -q "$svc" 2>/dev/null | head -n 1 || true)"
  if [ -z "$cid" ]; then
    printf 'missing|0|none|'
    return 0
  fi
  info="$(docker inspect --format '{{.State.Status}}|{{.RestartCount}}|{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$cid" 2>/dev/null | head -n 1 || true)"
  if [ -z "$info" ]; then
    printf 'unknown|0|none|%s' "$cid"
    return 0
  fi
  IFS='|' read -r state restarts health <<< "$info"
  [[ ! "$restarts" =~ ^[0-9]+$ ]] && restarts=0
  printf '%s|%s|%s|%s' "${state:-unknown}" "$restarts" "${health:-none}" "$cid"
}

check_containers() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} ps -q app db caddy && docker inspect state/delta-restarts/health"
    return 0
  fi

  local info
  info="$(inspect_service app)"
  IFS='|' read -r APP_STATE APP_RESTARTS APP_HEALTH APP_CID <<< "$info"
  APP_RESTART_DELTA="$(compute_restart_delta app "$APP_CID" "$APP_RESTARTS")"

  info="$(inspect_service db)"
  IFS='|' read -r DB_STATE DB_RESTARTS DB_HEALTH DB_CID <<< "$info"
  DB_RESTART_DELTA="$(compute_restart_delta db "$DB_CID" "$DB_RESTARTS")"

  info="$(inspect_service caddy)"
  IFS='|' read -r CADDY_STATE CADDY_RESTARTS CADDY_HEALTH CADDY_CID <<< "$info"
  CADDY_RESTART_DELTA="$(compute_restart_delta caddy "$CADDY_CID" "$CADDY_RESTARTS")"

  local -a down_list=()
  local -a restart_list=()

  if [ "$APP_STATE" != "running" ] || [ "$APP_HEALTH" = "unhealthy" ]; then
    down_list+=("app(${APP_STATE}/${APP_HEALTH})")
  elif ((APP_RESTART_DELTA >= CONTAINER_RESTART_WARN)); then
    restart_list+=("app(+${APP_RESTART_DELTA} lần restart)")
  fi

  if [ "$DB_STATE" != "running" ] || [ "$DB_HEALTH" = "unhealthy" ]; then
    down_list+=("db(${DB_STATE}/${DB_HEALTH})")
  elif ((DB_RESTART_DELTA >= CONTAINER_RESTART_WARN)); then
    restart_list+=("db(+${DB_RESTART_DELTA} lần restart)")
  fi

  if [ "$CADDY_STATE" != "running" ] || [ "$CADDY_HEALTH" = "unhealthy" ]; then
    down_list+=("caddy(${CADDY_STATE}/${CADDY_HEALTH})")
  elif ((CADDY_RESTART_DELTA >= CONTAINER_RESTART_WARN)); then
    restart_list+=("caddy(+${CADDY_RESTART_DELTA} lần restart)")
  fi

  if [ "${#down_list[@]}" -gt 0 ]; then
    CTR_STATUS="error"
    CTR_MSG="Container gặp sự cố: ${down_list[*]}"
  elif [ "${#restart_list[@]}" -gt 0 ]; then
    CTR_STATUS="warn"
    CTR_MSG="Container khởi động lại tăng bất thường: ${restart_list[*]}"
  else
    CTR_STATUS="ok"
    CTR_MSG="Cả 3 container app, db, caddy đang chạy ổn định"
  fi
}

# --- Check 3: Disk usage on DEPLOY_DIR (/srv/bay) ---
DISK_STATUS="ok"
DISK_USED_PCT=""
DISK_USED_GB=""
DISK_TOTAL_GB=""
DISK_AVAIL_GB=""
DISK_MSG=""

check_disk() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "df -Pk ${DEPLOY_DIR} (warn >= ${DISK_WARN_PERCENT}%, error >= ${DISK_ERROR_PERCENT}%)"
    return 0
  fi

  local df_line total_kb used_kb avail_kb pct_raw
  df_line="$(df -Pk "$DEPLOY_DIR" 2>/dev/null | awk 'NR==2 {print $2 "|" $3 "|" $4 "|" $5}' || true)"
  if [ -z "$df_line" ]; then
    DISK_STATUS="warn"
    DISK_MSG="Không đọc được dung lượng ổ đĩa"
    return 0
  fi

  IFS='|' read -r total_kb used_kb avail_kb pct_raw <<< "$df_line"
  DISK_USED_PCT="${pct_raw%%%}"
  if [[ ! "$DISK_USED_PCT" =~ ^[0-9]+$ ]]; then
    DISK_STATUS="warn"
    DISK_USED_PCT=""
    DISK_MSG="Không phân tích được phần trăm ổ đĩa"
    return 0
  fi

  DISK_TOTAL_GB="$(LC_ALL=C awk -v kb="$total_kb" 'BEGIN { printf "%.1f", kb / 1048576 }')"
  DISK_USED_GB="$(LC_ALL=C awk -v kb="$used_kb" 'BEGIN { printf "%.1f", kb / 1048576 }')"
  DISK_AVAIL_GB="$(LC_ALL=C awk -v kb="$avail_kb" 'BEGIN { printf "%.1f", kb / 1048576 }')"

  if ((DISK_USED_PCT >= DISK_ERROR_PERCENT)); then
    DISK_STATUS="error"
    DISK_MSG="Ổ đĩa gần đầy nghiêm trọng: ${DISK_USED_PCT}% (${DISK_USED_GB}/${DISK_TOTAL_GB} GB)"
  elif ((DISK_USED_PCT >= DISK_WARN_PERCENT)); then
    DISK_STATUS="warn"
    DISK_MSG="Ổ đĩa sắp đầy: ${DISK_USED_PCT}% (${DISK_USED_GB}/${DISK_TOTAL_GB} GB)"
  else
    DISK_STATUS="ok"
    DISK_MSG="Ổ đĩa dùng ${DISK_USED_PCT}% (${DISK_USED_GB}/${DISK_TOTAL_GB} GB)"
  fi
}

# --- Check 4: RAM & Swap usage ---
MEM_STATUS="ok"
RAM_USED_PCT=""
RAM_USED_MB=""
RAM_TOTAL_MB=""
SWAP_USED_PCT=""
SWAP_USED_MB=""
SWAP_TOTAL_MB=""
MEM_MSG=""

check_memory() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "read RAM & swap from ${PROC_MEMINFO_FILE} (RAM warn >= ${RAM_WARN_PERCENT}%, error >= ${RAM_ERROR_PERCENT}%)"
    return 0
  fi

  if [ ! -r "$PROC_MEMINFO_FILE" ]; then
    MEM_STATUS="warn"
    MEM_MSG="Không đọc được thông số RAM/swap"
    return 0
  fi

  local parsed
  parsed="$(awk '
    /^MemTotal:/ { mem_total = $2 }
    /^MemAvailable:/ { mem_avail = $2; has_avail = 1 }
    /^MemFree:/ { mem_free = $2 }
    /^SwapTotal:/ { swap_total = $2 }
    /^SwapFree:/ { swap_free = $2 }
    END {
      if (mem_total <= 0) exit 1;
      avail = has_avail ? mem_avail : mem_free;
      mem_used = mem_total - avail;
      if (mem_used < 0) mem_used = 0;
      ram_pct = int((mem_used * 100) / mem_total);
      ram_used_mb = int(mem_used / 1024);
      ram_total_mb = int(mem_total / 1024);
      swap_used = swap_total - swap_free;
      if (swap_used < 0) swap_used = 0;
      swap_pct = (swap_total > 0) ? int((swap_used * 100) / swap_total) : 0;
      swap_used_mb = int(swap_used / 1024);
      swap_total_mb = int(swap_total / 1024);
      printf "%d|%d|%d|%d|%d|%d\n", ram_pct, ram_used_mb, ram_total_mb, swap_pct, swap_used_mb, swap_total_mb;
    }
  ' "$PROC_MEMINFO_FILE" 2>/dev/null || true)"

  if [ -z "$parsed" ]; then
    MEM_STATUS="warn"
    MEM_MSG="Không phân tích được thông số RAM/swap"
    return 0
  fi

  IFS='|' read -r RAM_USED_PCT RAM_USED_MB RAM_TOTAL_MB SWAP_USED_PCT SWAP_USED_MB SWAP_TOTAL_MB <<< "$parsed"

  if ((RAM_USED_PCT >= RAM_ERROR_PERCENT)); then
    MEM_STATUS="error"
    MEM_MSG="RAM quá tải: ${RAM_USED_PCT}% (${RAM_USED_MB}/${RAM_TOTAL_MB} MB), Swap ${SWAP_USED_PCT}%"
  elif ((RAM_USED_PCT >= RAM_WARN_PERCENT)) || { ((SWAP_TOTAL_MB > 0)) && ((SWAP_USED_PCT >= SWAP_WARN_PERCENT)); }; then
    MEM_STATUS="warn"
    MEM_MSG="RAM/Swap cao: RAM ${RAM_USED_PCT}% (${RAM_USED_MB}/${RAM_TOTAL_MB} MB), Swap ${SWAP_USED_PCT}%"
  else
    MEM_STATUS="ok"
    MEM_MSG="RAM ${RAM_USED_PCT}% (${RAM_USED_MB}/${RAM_TOTAL_MB} MB), Swap ${SWAP_USED_PCT}% (${SWAP_USED_MB}/${SWAP_TOTAL_MB} MB)"
  fi
}

# --- Check 5: Backup freshness from state/backup-status.json ---
BKP_STATUS="ok"
BKP_LAST_STATUS="missing"
BKP_AGE_HOURS=""
BKP_LAST_SUCCESS_AT=""
BKP_MSG=""

check_backup() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "read ${BACKUP_STATUS_FILE} and verify backup age <= ${BACKUP_WARN_HOURS}h"
    return 0
  fi

  if [ ! -f "$BACKUP_STATUS_FILE" ]; then
    BKP_STATUS="warn"
    BKP_LAST_STATUS="missing"
    BKP_MSG="Chưa có tệp trạng thái sao lưu"
    return 0
  fi

  local content
  content="$(cat "$BACKUP_STATUS_FILE" 2>/dev/null || true)"
  if [[ "$content" =~ \"status\"[[:space:]]*:[[:space:]]*\"([^\"]+)\" ]]; then
    BKP_LAST_STATUS="${BASH_REMATCH[1]}"
  else
    BKP_STATUS="warn"
    BKP_LAST_STATUS="invalid"
    BKP_MSG="Tệp trạng thái sao lưu không đúng định dạng"
    return 0
  fi

  if [[ "$content" =~ \"lastSuccessAt\"[[:space:]]*:[[:space:]]*\"([^\"]+)\" ]]; then
    BKP_LAST_SUCCESS_AT="${BASH_REMATCH[1]}"
  fi

  local success_epoch=""
  if [ -n "$BKP_LAST_SUCCESS_AT" ]; then
    success_epoch="$(date -u -d "$BKP_LAST_SUCCESS_AT" +%s 2>/dev/null || true)"
  fi

  if [[ "$success_epoch" =~ ^[0-9]+$ ]]; then
    local diff_sec=$((NOW_EPOCH - success_epoch))
    ((diff_sec < 0)) && diff_sec=0
    BKP_AGE_HOURS="$(LC_ALL=C awk -v s="$diff_sec" 'BEGIN { printf "%.1f", s / 3600 }')"
    local age_int=$((diff_sec / 3600))

    if [ "$BKP_LAST_STATUS" = "error" ]; then
      BKP_STATUS="error"
      BKP_MSG="Lần sao lưu gần nhất thất bại (bản thành công trước đó cách đây ${BKP_AGE_HOURS} giờ)"
    elif ((age_int >= BACKUP_ERROR_HOURS)); then
      BKP_STATUS="error"
      BKP_MSG="Quá ${BACKUP_ERROR_HOURS} giờ chưa có bản sao lưu mới (${BKP_AGE_HOURS} giờ)"
    elif ((diff_sec > BACKUP_WARN_HOURS * 3600)); then
      BKP_STATUS="warn"
      BKP_MSG="Bản sao lưu thành công gần nhất đã quá ${BACKUP_WARN_HOURS} giờ (${BKP_AGE_HOURS} giờ)"
    else
      BKP_STATUS="ok"
      BKP_MSG="Sao lưu gần nhất thành công cách đây ${BKP_AGE_HOURS} giờ"
    fi
  else
    if [ "$BKP_LAST_STATUS" = "error" ]; then
      BKP_STATUS="error"
      BKP_MSG="Sao lưu thất bại và chưa có bản thành công nào"
    else
      BKP_STATUS="warn"
      BKP_MSG="Chưa ghi nhận thời điểm sao lưu thành công"
    fi
  fi
}

# --- Check 6: Cloudflare Origin certificate remaining days ---
CERT_STATUS="ok"
CERT_DAYS_REMAINING=""
CERT_EXPIRES_AT=""
CERT_MSG=""

check_origin_cert() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "openssl x509 -enddate -noout -in ${ORIGIN_CERT_FILE} (warn <= ${CERT_WARN_DAYS}d, error <= ${CERT_ERROR_DAYS}d)"
    return 0
  fi

  if [ ! -r "$ORIGIN_CERT_FILE" ]; then
    CERT_STATUS="error"
    CERT_MSG="Không tìm thấy chứng chỉ SSL Origin"
    return 0
  fi

  if ! command -v openssl >/dev/null 2>&1; then
    CERT_STATUS="warn"
    CERT_MSG="Chưa cài openssl để kiểm tra hạn chứng chỉ SSL"
    return 0
  fi

  local enddate_line raw_date exp_epoch
  enddate_line="$(openssl x509 -enddate -noout -in "$ORIGIN_CERT_FILE" 2>/dev/null || true)"
  raw_date="${enddate_line#notAfter=}"
  if [ -z "$raw_date" ] || [ "$raw_date" = "$enddate_line" ]; then
    CERT_STATUS="error"
    CERT_MSG="Chứng chỉ SSL Origin không hợp lệ"
    return 0
  fi

  exp_epoch="$(date -u -d "$raw_date" +%s 2>/dev/null || true)"
  if [[ ! "$exp_epoch" =~ ^-?[0-9]+$ ]]; then
    CERT_STATUS="warn"
    CERT_MSG="Không đọc được ngày hết hạn chứng chỉ SSL"
    return 0
  fi

  CERT_EXPIRES_AT="$(date -u -d "@${exp_epoch}" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || true)"
  CERT_DAYS_REMAINING=$(( (exp_epoch - NOW_EPOCH) / 86400 ))

  if ((CERT_DAYS_REMAINING <= CERT_ERROR_DAYS)); then
    CERT_STATUS="error"
    CERT_MSG="Chứng chỉ SSL Origin sắp/đã hết hạn (còn ${CERT_DAYS_REMAINING} ngày)"
  elif ((CERT_DAYS_REMAINING <= CERT_WARN_DAYS)); then
    CERT_STATUS="warn"
    CERT_MSG="Chứng chỉ SSL Origin còn ${CERT_DAYS_REMAINING} ngày"
  else
    CERT_STATUS="ok"
    CERT_MSG="Chứng chỉ SSL Origin còn ${CERT_DAYS_REMAINING} ngày"
  fi
}

write_system_status_json() {
  local checked_at="$1"
  local overall_status="$2"

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "write atomic system status (${overall_status}) -> ${SYSTEM_STATUS_FILE} (mode 644)"
    return 0
  fi

  mkdir -p "$(dirname "$SYSTEM_STATUS_FILE")"
  chmod 755 "$(dirname "$SYSTEM_STATUS_FILE")" 2>/dev/null || true

  local tmp_file="${SYSTEM_STATUS_FILE}.tmp.$$"
  cat > "$tmp_file" <<EOF
{
  "schemaVersion": 1,
  "checkedAt": "$(json_escape "$checked_at")",
  "overallStatus": "$(json_escape "$overall_status")",
  "checks": {
    "apiHealth": {
      "status": "$(json_escape "$API_STATUS")",
      "httpStatus": $(json_number_or_null "$API_HTTP_STATUS"),
      "db": "$(json_escape "$API_DB")",
      "sha": $(json_string_or_null "$API_SHA"),
      "latencyMs": $(json_number_or_null "$API_LATENCY_MS"),
      "message": "$(json_escape "$API_MSG")"
    },
    "containers": {
      "status": "$(json_escape "$CTR_STATUS")",
      "app": { "status": "$(json_escape "$APP_STATE")", "restarts": ${APP_RESTARTS}, "restartDelta": ${APP_RESTART_DELTA}, "health": "$(json_escape "$APP_HEALTH")" },
      "db": { "status": "$(json_escape "$DB_STATE")", "restarts": ${DB_RESTARTS}, "restartDelta": ${DB_RESTART_DELTA}, "health": "$(json_escape "$DB_HEALTH")" },
      "caddy": { "status": "$(json_escape "$CADDY_STATE")", "restarts": ${CADDY_RESTARTS}, "restartDelta": ${CADDY_RESTART_DELTA}, "health": "$(json_escape "$CADDY_HEALTH")" },
      "message": "$(json_escape "$CTR_MSG")"
    },
    "disk": {
      "status": "$(json_escape "$DISK_STATUS")",
      "usedPercent": $(json_number_or_null "$DISK_USED_PCT"),
      "usedGb": $(json_number_or_null "$DISK_USED_GB"),
      "totalGb": $(json_number_or_null "$DISK_TOTAL_GB"),
      "availGb": $(json_number_or_null "$DISK_AVAIL_GB"),
      "message": "$(json_escape "$DISK_MSG")"
    },
    "memory": {
      "status": "$(json_escape "$MEM_STATUS")",
      "ramUsedPercent": $(json_number_or_null "$RAM_USED_PCT"),
      "ramUsedMb": $(json_number_or_null "$RAM_USED_MB"),
      "ramTotalMb": $(json_number_or_null "$RAM_TOTAL_MB"),
      "swapUsedPercent": $(json_number_or_null "$SWAP_USED_PCT"),
      "swapUsedMb": $(json_number_or_null "$SWAP_USED_MB"),
      "swapTotalMb": $(json_number_or_null "$SWAP_TOTAL_MB"),
      "message": "$(json_escape "$MEM_MSG")"
    },
    "backup": {
      "status": "$(json_escape "$BKP_STATUS")",
      "lastStatus": "$(json_escape "$BKP_LAST_STATUS")",
      "ageHours": $(json_number_or_null "$BKP_AGE_HOURS"),
      "lastSuccessAt": $(json_string_or_null "$BKP_LAST_SUCCESS_AT"),
      "message": "$(json_escape "$BKP_MSG")"
    },
    "originCert": {
      "status": "$(json_escape "$CERT_STATUS")",
      "daysRemaining": $(json_number_or_null "$CERT_DAYS_REMAINING"),
      "expiresAt": $(json_string_or_null "$CERT_EXPIRES_AT"),
      "message": "$(json_escape "$CERT_MSG")"
    }
  }
}
EOF
  chmod 644 "$tmp_file"
  mv -f -- "$tmp_file" "$SYSTEM_STATUS_FILE"
}

send_telegram_alert() {
  local text="$1"

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "send Telegram healthwatch notification via curl --config -"
    return 0
  fi

  local token="${TELEGRAM_BOT_TOKEN:-}"
  local chat_id="${TELEGRAM_CHAT_ID:-}"
  if [ -z "$token" ] || [ -z "$chat_id" ]; then
    log "TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID not configured; skipping Telegram alert."
    return 0
  fi
  if ! command -v curl >/dev/null 2>&1; then
    log_err "curl is not installed; cannot send Telegram alert."
    return 0
  fi

  printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$token" | \
    curl -fsS --max-time 10 --config - \
      --data-urlencode "chat_id=${chat_id}" \
      --data-urlencode "text=${text}" \
      --data-urlencode "disable_web_page_preview=true" >/dev/null 2>&1 || true
}

process_alerts_with_cooldown() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "evaluate warn/error/recovery transitions with ${ALERT_REMINDER_SECONDS}s cooldown -> ${ALERT_STATE_FILE}"
    return 0
  fi

  local -a check_names=("apiHealth" "containers" "disk" "memory" "backup" "originCert")
  local -A check_labels=(
    [apiHealth]="Website & API"
    [containers]="Container máy chủ"
    [disk]="Ổ đĩa"
    [memory]="RAM & Swap"
    [backup]="Sao lưu dữ liệu"
    [originCert]="Chứng chỉ SSL Origin"
  )
  local -A cur_status=(
    [apiHealth]="$API_STATUS"
    [containers]="$CTR_STATUS"
    [disk]="$DISK_STATUS"
    [memory]="$MEM_STATUS"
    [backup]="$BKP_STATUS"
    [originCert]="$CERT_STATUS"
  )
  local -A cur_msg=(
    [apiHealth]="$API_MSG"
    [containers]="$CTR_MSG"
    [disk]="$DISK_MSG"
    [memory]="$MEM_MSG"
    [backup]="$BKP_MSG"
    [originCert]="$CERT_MSG"
  )

  local -a alert_lines=()
  local -a recovery_lines=()
  local -A next_alert_epoch=()

  local name cur pst pep elapsed should_notify tag
  for name in "${check_names[@]}"; do
    cur="${cur_status[$name]}"
    pst="${PREV_CHECK_STATUS[$name]:-ok}"
    pep="${PREV_ALERT_EPOCH[$name]:-0}"

    if [ "$cur" = "warn" ] || [ "$cur" = "error" ]; then
      should_notify=0
      if [ "$pst" = "ok" ] || [ -z "$pst" ]; then
        should_notify=1
      elif [ "$pst" = "warn" ] && [ "$cur" = "error" ]; then
        should_notify=1
      else
        elapsed=$((NOW_EPOCH - pep))
        if ((elapsed >= ALERT_REMINDER_SECONDS)); then
          should_notify=1
        fi
      fi

      if [ "$should_notify" = "1" ]; then
        if [ "$cur" = "error" ]; then
          tag="LỖI"
        else
          tag="CẢNH BÁO"
        fi
        alert_lines+=("• [${tag}] ${check_labels[$name]}: ${cur_msg[$name]}")
        next_alert_epoch["$name"]="$NOW_EPOCH"
      else
        next_alert_epoch["$name"]="$pep"
      fi
    else
      if [ "$pst" = "warn" ] || [ "$pst" = "error" ]; then
        recovery_lines+=("• [ĐÃ PHỤC HỒI] ${check_labels[$name]}: ${cur_msg[$name]}")
      fi
      next_alert_epoch["$name"]=0
    fi
  done

  mkdir -p "$(dirname "$ALERT_STATE_FILE")"
  local state_tmp="${ALERT_STATE_FILE}.tmp.$$"
  {
    for name in "${check_names[@]}"; do
      printf '%s|%s|%s\n' "$name" "${cur_status[$name]}" "${next_alert_epoch[$name]}"
    done
    printf 'restart_prev:app|%s|%s\n' "${APP_CID}" "${APP_RESTARTS}"
    printf 'restart_prev:db|%s|%s\n' "${DB_CID}" "${DB_RESTARTS}"
    printf 'restart_prev:caddy|%s|%s\n' "${CADDY_CID}" "${CADDY_RESTARTS}"
  } > "$state_tmp"
  chmod 600 "$state_tmp"
  mv -f -- "$state_tmp" "$ALERT_STATE_FILE"

  local vn_now
  vn_now="$(TZ='Asia/Ho_Chi_Minh' date -d "@${NOW_EPOCH}" '+%Y-%m-%d %H:%M +07' 2>/dev/null || TZ='Asia/Ho_Chi_Minh' date '+%Y-%m-%d %H:%M +07')"

  if [ "${#alert_lines[@]}" -gt 0 ]; then
    local body
    body="$(printf '⚠️ [BAY Academy] Cảnh báo giám sát máy chủ (%s)\n%s\n• Xem chi tiết tại: /admin/tinh-trang-he-thong' \
      "$vn_now" "$(printf '%s\n' "${alert_lines[@]}")")"
    send_telegram_alert "$body"
  fi

  if [ "${#recovery_lines[@]}" -gt 0 ]; then
    local rec_body
    rec_body="$(printf '✅ [BAY Academy] Hệ thống đã phục hồi (%s)\n%s' \
      "$vn_now" "$(printf '%s\n' "${recovery_lines[@]}")")"
    send_telegram_alert "$rec_body"
  fi
}

main() {
  load_env_defaults "$ENV_FILE"
  acquire_lock
  load_alert_state

  local checked_at
  checked_at="$(date -u -d "@${NOW_EPOCH}" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u +%Y-%m-%dT%H:%M:%SZ)"

  check_api_health
  check_containers
  check_disk
  check_memory
  check_backup
  check_origin_cert

  local overall_status
  overall_status="$(worst_status "$API_STATUS" "$CTR_STATUS" "$DISK_STATUS" "$MEM_STATUS" "$BKP_STATUS" "$CERT_STATUS")"

  write_system_status_json "$checked_at" "$overall_status"
  process_alerts_with_cooldown

  log "Completed check at ${checked_at}: overall=${overall_status} (api=${API_STATUS}, containers=${CTR_STATUS}, disk=${DISK_STATUS}, mem=${MEM_STATUS}, backup=${BKP_STATUS}, cert=${CERT_STATUS})."
}

main "$@"
