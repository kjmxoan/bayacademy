#!/usr/bin/env bash
set -euo pipefail

# BAY Academy 2.0 — Encrypted daily backup script (E8-02 / AC-OPS-02)
# Scheduled via cron/systemd at 02:00 Asia/Ho_Chi_Minh (19:00 UTC).
# Usage: deploy/backup.sh
# Optional env (or loaded from /srv/bay/.env):
#   DEPLOY_DIR=/srv/bay
#   COMPOSE_FILE=/srv/bay/docker-compose.prod.yml
#   ENV_FILE=/srv/bay/.env
#   BACKUP_DIR=/srv/bay/backups
#   STATE_DIR=/srv/bay/state
#   BACKUP_STATUS_FILE=/srv/bay/state/backup-status.json
#   BACKUP_S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com   # or file:///path for local test
#   BACKUP_S3_BUCKET=bayacademy-backups
#   BACKUP_S3_ACCESS_KEY=...
#   BACKUP_S3_SECRET_KEY=...
#   BACKUP_S3_REGION=auto
#   BACKUP_S3_PREFIX=backups
#   BACKUP_AGE_RECIPIENT=age1...         # PUBLIC key only; NEVER put private key on server
#   BACKUP_STORAGE_TOOL=auto             # auto | rclone | aws
#   KEEP_REMOTE_DAILY=14
#   KEEP_REMOTE_SUNDAYS=4
#   KEEP_LOCAL_BACKUPS=2
#   TELEGRAM_BOT_TOKEN=...               # optional failure alert (no sensitive data)
#   TELEGRAM_CHAT_ID=...                 # optional failure alert
#   DRY_RUN=0                            # set DRY_RUN=1 to print commands without executing

DEPLOY_DIR="${DEPLOY_DIR:-/srv/bay}"
COMPOSE_FILE="${COMPOSE_FILE:-${DEPLOY_DIR}/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-${DEPLOY_DIR}/.env}"
BACKUP_DIR="${BACKUP_DIR:-${DEPLOY_DIR}/backups}"
STATE_DIR="${STATE_DIR:-${DEPLOY_DIR}/state}"
BACKUP_STATUS_FILE="${BACKUP_STATUS_FILE:-${STATE_DIR}/backup-status.json}"
CURRENT_FILE="${CURRENT_FILE:-${DEPLOY_DIR}/CURRENT}"
LOCK_FILE="${LOCK_FILE:-${DEPLOY_DIR}/.backup.lock}"
IMAGE_REPO="${IMAGE_REPO:-ghcr.io/kjmxoan/bay-academy}"
BACKUP_S3_REGION="${BACKUP_S3_REGION:-auto}"
BACKUP_S3_PREFIX="${BACKUP_S3_PREFIX:-backups}"
BACKUP_STORAGE_TOOL="${BACKUP_STORAGE_TOOL:-auto}"
KEEP_REMOTE_DAILY="${KEEP_REMOTE_DAILY:-14}"
KEEP_REMOTE_SUNDAYS="${KEEP_REMOTE_SUNDAYS:-4}"
KEEP_LOCAL_BACKUPS="${KEEP_LOCAL_BACKUPS:-2}"
DB_READY_TIMEOUT_SECONDS="${DB_READY_TIMEOUT_SECONDS:-30}"
DRY_RUN="${DRY_RUN:-0}"

START_EPOCH="$(date +%s)"
CURRENT_STEP="init"
WORK_DIR=""
BACKUP_NAME=""
FINAL_SIZE_BYTES=0
FINAL_SHA256=""
REMOTE_RETAINED_COUNT=""
LOCAL_RETAINED_COUNT=""
STORAGE_BACKEND=""
LOCAL_REMOTE_DIR=""
FAILURE_HANDLED=0

log() {
  printf '[backup] %s\n' "$1"
}

log_err() {
  printf '[backup] ERROR: %s\n' "$1" >&2
}

log_dry() {
  printf '[DRY_RUN] %s\n' "$1"
}

cleanup() {
  if [ -n "$WORK_DIR" ] && [ -d "$WORK_DIR" ]; then
    rm -rf -- "$WORK_DIR"
  fi
}

trap cleanup EXIT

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

json_int_or_null() {
  local value="$1"
  if [[ "$value" =~ ^[0-9]+$ ]]; then
    printf '%s' "$value"
  else
    printf 'null'
  fi
}

read_previous_last_success_at() {
  if [ ! -f "$BACKUP_STATUS_FILE" ]; then
    return 0
  fi
  local content
  content="$(cat "$BACKUP_STATUS_FILE" 2>/dev/null || true)"
  if [[ "$content" =~ \"lastSuccessAt\"[[:space:]]*:[[:space:]]*\"([^\"]+)\" ]]; then
    printf '%s' "${BASH_REMATCH[1]}"
  fi
}

write_status_json() {
  local status="$1"
  local backup_name="$2"
  local size_bytes="$3"
  local sha256="$4"
  local duration_seconds="$5"
  local remote_retained="$6"
  local local_retained="$7"
  local error_message="$8"

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "write backup status (${status}) -> ${BACKUP_STATUS_FILE}"
    return 0
  fi

  local now_utc last_success_at
  now_utc="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  if [ "$status" = "success" ]; then
    last_success_at="$now_utc"
  else
    last_success_at="$(read_previous_last_success_at)"
  fi

  mkdir -p "$(dirname "$BACKUP_STATUS_FILE")"
  chmod 755 "$(dirname "$BACKUP_STATUS_FILE")" 2>/dev/null || true

  local tmp_file="${BACKUP_STATUS_FILE}.tmp.$$"
  cat > "$tmp_file" <<EOF
{
  "schemaVersion": 1,
  "status": "$(json_escape "$status")",
  "lastRunAt": "$(json_escape "$now_utc")",
  "lastSuccessAt": $(json_string_or_null "$last_success_at"),
  "backupName": $(json_string_or_null "$backup_name"),
  "sizeBytes": $(json_int_or_null "$size_bytes"),
  "sha256": $(json_string_or_null "$sha256"),
  "durationSeconds": $(json_int_or_null "$duration_seconds"),
  "remoteRetained": $(json_int_or_null "$remote_retained"),
  "localRetained": $(json_int_or_null "$local_retained"),
  "error": $(json_string_or_null "$error_message")
}
EOF
  chmod 644 "$tmp_file"
  mv -f -- "$tmp_file" "$BACKUP_STATUS_FILE"
}

send_telegram_failure_alert() {
  local backup_name="$1"
  local short_reason="$2"

  if [ "$DRY_RUN" = "1" ]; then
    return 0
  fi

  local token="${TELEGRAM_BOT_TOKEN:-}"
  local chat_id="${TELEGRAM_CHAT_ID:-}"
  if [ -z "$token" ] || [ -z "$chat_id" ]; then
    log "TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID not configured; skipping Telegram alert."
    return 0
  fi
  if ! command -v curl >/dev/null 2>&1; then
    log_err "curl is not installed; cannot send Telegram failure alert."
    return 0
  fi

  local vn_now message
  vn_now="$(TZ='Asia/Ho_Chi_Minh' date '+%Y-%m-%d %H:%M +07')"
  message="$(printf '⚠️ [BAY Academy] Sao lưu tự động THẤT BẠI\n• Thời điểm (VN): %s\n• Bản sao lưu: %s\n• Lý do: %s\n• Kiểm tra: /srv/bay/state/backup-status.json' \
    "$vn_now" "${backup_name:-chưa tạo}" "${short_reason:0:180}")"

  # Pass Telegram endpoint via curl stdin config so bot token never appears in process args.
  printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$token" | \
    curl -fsS --max-time 10 --config - \
      --data-urlencode "chat_id=${chat_id}" \
      --data-urlencode "text=${message}" \
      --data-urlencode "disable_web_page_preview=true" >/dev/null 2>&1 || true
}

fail_backup() {
  local short_reason="$1"
  trap - ERR
  if [ "$FAILURE_HANDLED" = "1" ]; then
    exit 1
  fi
  FAILURE_HANDLED=1

  local elapsed
  elapsed=$(( $(date +%s) - START_EPOCH ))
  log_err "$short_reason"
  write_status_json "error" "$BACKUP_NAME" "$FINAL_SIZE_BYTES" "$FINAL_SHA256" "$elapsed" "" "" "$short_reason" || true
  send_telegram_failure_alert "$BACKUP_NAME" "$short_reason" || true
  exit 1
}

on_unexpected_err() {
  local exit_code="$?"
  if [ "$FAILURE_HANDLED" = "0" ] && [ "$DRY_RUN" != "1" ]; then
    fail_backup "Thất bại tại bước ${CURRENT_STEP} (mã lỗi ${exit_code})"
  fi
  exit "$exit_code"
}

trap on_unexpected_err ERR

acquire_lock() {
  if [ "$DRY_RUN" = "1" ]; then
    return 0
  fi
  if command -v flock >/dev/null 2>&1; then
    mkdir -p "$DEPLOY_DIR"
    exec 9>"$LOCK_FILE"
    if ! flock -n 9; then
      fail_backup "Một tiến trình sao lưu khác đang chạy"
    fi
  fi
}

compute_sha256_file() {
  local file="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file" | awk '{print $1}'
  else
    fail_backup "Không tìm thấy sha256sum hoặc shasum"
  fi
}

compute_sha256_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 | awk '{print $1}'
  else
    fail_backup "Không tìm thấy sha256sum hoặc shasum"
  fi
}

get_file_size_bytes() {
  local file="$1"
  wc -c < "$file" | tr -d '[:space:]'
}

read_current_sha() {
  if [ ! -f "$CURRENT_FILE" ]; then
    return 1
  fi
  local raw
  raw="$(tr -d '[:space:]' < "$CURRENT_FILE" | tr '[:upper:]' '[:lower:]')"
  if [[ ! "$raw" =~ ^[0-9a-f]{7,40}$ ]]; then
    return 1
  fi
  printf '%s' "$raw"
}

resolve_short_sha() {
  local full_sha
  if full_sha="$(read_current_sha)"; then
    printf '%s' "${full_sha:0:7}"
    return 0
  fi
  printf 'unknown'
}

validate_config() {
  CURRENT_STEP="validate_config"
  local -a missing=()
  [ -z "${BACKUP_AGE_RECIPIENT:-}" ] && missing+=("BACKUP_AGE_RECIPIENT")
  [ -z "${BACKUP_S3_ENDPOINT:-}" ] && missing+=("BACKUP_S3_ENDPOINT")
  [ -z "${BACKUP_S3_BUCKET:-}" ] && missing+=("BACKUP_S3_BUCKET")

  if [[ "${BACKUP_S3_ENDPOINT:-}" != file://* ]]; then
    [ -z "${BACKUP_S3_ACCESS_KEY:-}" ] && missing+=("BACKUP_S3_ACCESS_KEY")
    [ -z "${BACKUP_S3_SECRET_KEY:-}" ] && missing+=("BACKUP_S3_SECRET_KEY")
  fi

  if [ "${#missing[@]}" -gt 0 ]; then
    if [ "$DRY_RUN" = "1" ]; then
      log_dry "missing env var(s) in DRY_RUN: ${missing[*]}"
    else
      fail_backup "Thiếu cấu hình bắt buộc: ${missing[*]}"
    fi
  fi

  if [ -n "${BACKUP_AGE_RECIPIENT:-}" ] && [[ "${BACKUP_AGE_RECIPIENT}" != age1* ]]; then
    fail_backup "BACKUP_AGE_RECIPIENT phải là khóa công khai age (bắt đầu bằng age1...)"
  fi

  if [ "$DRY_RUN" != "1" ]; then
    if [ ! -f "$COMPOSE_FILE" ]; then
      fail_backup "Không tìm thấy tệp docker-compose: ${COMPOSE_FILE}"
    fi
    if ! command -v age >/dev/null 2>&1; then
      fail_backup "Chưa cài đặt công cụ mã hóa age trên máy chủ"
    fi
  fi
}

configure_storage_backend() {
  CURRENT_STEP="configure_storage"
  local endpoint="${BACKUP_S3_ENDPOINT:-}"
  local bucket="${BACKUP_S3_BUCKET:-}"
  local prefix="${BACKUP_S3_PREFIX#/}"
  prefix="${prefix%/}"

  if [[ "$endpoint" == file://* ]]; then
    STORAGE_BACKEND="local_fs"
    local base_dir="${endpoint#file://}"
    LOCAL_REMOTE_DIR="${base_dir%/}/${bucket}/${prefix}"
    return 0
  fi

  if [ "$DRY_RUN" = "1" ]; then
    if [ "$BACKUP_STORAGE_TOOL" = "aws" ]; then
      STORAGE_BACKEND="aws"
    else
      STORAGE_BACKEND="rclone"
    fi
    return 0
  fi

  if [ "$BACKUP_STORAGE_TOOL" = "rclone" ] || { [ "$BACKUP_STORAGE_TOOL" = "auto" ] && command -v rclone >/dev/null 2>&1; }; then
    STORAGE_BACKEND="rclone"
    export RCLONE_CONFIG_BAYBACKUP_TYPE="s3"
    export RCLONE_CONFIG_BAYBACKUP_PROVIDER="Other"
    export RCLONE_CONFIG_BAYBACKUP_ENV_AUTH="false"
    export RCLONE_CONFIG_BAYBACKUP_ACCESS_KEY_ID="${BACKUP_S3_ACCESS_KEY:-}"
    export RCLONE_CONFIG_BAYBACKUP_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET_KEY:-}"
    export RCLONE_CONFIG_BAYBACKUP_ENDPOINT="$endpoint"
    export RCLONE_CONFIG_BAYBACKUP_REGION="$BACKUP_S3_REGION"
    export RCLONE_CONFIG_BAYBACKUP_ACL="private"
    export RCLONE_CONFIG_BAYBACKUP_NO_CHECK_BUCKET="true"
  elif [ "$BACKUP_STORAGE_TOOL" = "aws" ] || { [ "$BACKUP_STORAGE_TOOL" = "auto" ] && command -v aws >/dev/null 2>&1; }; then
    STORAGE_BACKEND="aws"
    export AWS_ACCESS_KEY_ID="${BACKUP_S3_ACCESS_KEY:-}"
    export AWS_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET_KEY:-}"
    export AWS_DEFAULT_REGION="$BACKUP_S3_REGION"
  else
    fail_backup "Chưa cài đặt rclone hoặc aws CLI để tải backup lên S3"
  fi
}

remote_object_path() {
  local filename="$1"
  local bucket="${BACKUP_S3_BUCKET:-<bucket>}"
  local prefix="${BACKUP_S3_PREFIX#/}"
  prefix="${prefix%/}"
  if [ -n "$prefix" ]; then
    printf '%s/%s/%s' "$bucket" "$prefix" "$filename"
  else
    printf '%s/%s' "$bucket" "$filename"
  fi
}

remote_prefix_path() {
  local bucket="${BACKUP_S3_BUCKET:-<bucket>}"
  local prefix="${BACKUP_S3_PREFIX#/}"
  prefix="${prefix%/}"
  if [ -n "$prefix" ]; then
    printf '%s/%s' "$bucket" "$prefix"
  else
    printf '%s' "$bucket"
  fi
}

remote_upload_file() {
  local local_file="$1"
  local remote_name="$2"
  local obj_path
  obj_path="$(remote_object_path "$remote_name")"

  if [ "$DRY_RUN" = "1" ]; then
    case "$STORAGE_BACKEND" in
      local_fs)
        log_dry "cp ${local_file} ${LOCAL_REMOTE_DIR}/${remote_name}"
        ;;
      aws)
        log_dry "aws s3 cp --endpoint-url ${BACKUP_S3_ENDPOINT:-<endpoint>} ${local_file} s3://${obj_path}"
        ;;
      *)
        log_dry "rclone copyto ${local_file} baybackup:${obj_path}"
        ;;
    esac
    return 0
  fi

  case "$STORAGE_BACKEND" in
    local_fs)
      mkdir -p "$LOCAL_REMOTE_DIR"
      cp -f -- "$local_file" "${LOCAL_REMOTE_DIR}/${remote_name}"
      ;;
    rclone)
      rclone copyto "$local_file" "baybackup:${obj_path}"
      ;;
    aws)
      aws s3 cp --endpoint-url "$BACKUP_S3_ENDPOINT" "$local_file" "s3://${obj_path}" --only-show-errors
      ;;
  esac
}

remote_sha256_file() {
  local remote_name="$1"
  local obj_path
  obj_path="$(remote_object_path "$remote_name")"

  case "$STORAGE_BACKEND" in
    local_fs)
      compute_sha256_file "${LOCAL_REMOTE_DIR}/${remote_name}"
      ;;
    rclone)
      rclone cat "baybackup:${obj_path}" | compute_sha256_stdin
      ;;
    aws)
      aws s3 cp --endpoint-url "$BACKUP_S3_ENDPOINT" "s3://${obj_path}" - --only-show-errors | compute_sha256_stdin
      ;;
  esac
}

remote_list_files() {
  local prefix_path
  prefix_path="$(remote_prefix_path)"

  case "$STORAGE_BACKEND" in
    local_fs)
      if [ -d "$LOCAL_REMOTE_DIR" ]; then
        find "$LOCAL_REMOTE_DIR" -maxdepth 1 -type f -printf '%f\n' 2>/dev/null
      fi
      ;;
    rclone)
      rclone lsf --files-only "baybackup:${prefix_path}" 2>/dev/null || true
      ;;
    aws)
      aws s3 ls --endpoint-url "$BACKUP_S3_ENDPOINT" "s3://${prefix_path}/" 2>/dev/null | awk '{print $4}' || true
      ;;
  esac
}

remote_delete_file() {
  local remote_name="$1"
  local obj_path
  obj_path="$(remote_object_path "$remote_name")"

  case "$STORAGE_BACKEND" in
    local_fs)
      rm -f -- "${LOCAL_REMOTE_DIR}/${remote_name}"
      ;;
    rclone)
      rclone deletefile "baybackup:${obj_path}" >/dev/null 2>&1
      ;;
    aws)
      aws s3 rm --endpoint-url "$BACKUP_S3_ENDPOINT" "s3://${obj_path}" --only-show-errors >/dev/null 2>&1
      ;;
  esac
}

wait_for_db() {
  CURRENT_STEP="wait_for_db"
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "wait for PostgreSQL db container via docker compose -f ${COMPOSE_FILE} exec -T db pg_isready"
    return 0
  fi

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

  fail_backup "Container PostgreSQL db không sẵn sàng sau ${DB_READY_TIMEOUT_SECONDS}s"
}

dump_database() {
  local out_file="$1"
  CURRENT_STEP="pg_dump"

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} exec -T db sh -c 'pg_dump -Fc -U \"\${POSTGRES_USER:-bay}\" -d \"\${POSTGRES_DB:-bay}\"' > ${out_file}"
    return 0
  fi

  log "Dumping PostgreSQL database (pg_dump -Fc)..."
  # shellcheck disable=SC2016
  if ! docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T db \
    sh -c 'pg_dump -Fc -U "${POSTGRES_USER:-bay}" -d "${POSTGRES_DB:-bay}"' > "$out_file"; then
    fail_backup "Lỗi pg_dump cơ sở dữ liệu"
  fi

  if [ ! -s "$out_file" ]; then
    fail_backup "Tệp pg_dump rỗng"
  fi
}

archive_media() {
  local out_file="$1"
  CURRENT_STEP="archive_media"

  if [ -n "${BACKUP_MEDIA_DIR:-}" ]; then
    if [ "$DRY_RUN" = "1" ]; then
      log_dry "tar -czf ${out_file} -C $(dirname "$BACKUP_MEDIA_DIR") $(basename "$BACKUP_MEDIA_DIR")"
      return 0
    fi
    if [ ! -d "$BACKUP_MEDIA_DIR" ]; then
      fail_backup "Không tìm thấy thư mục media: ${BACKUP_MEDIA_DIR}"
    fi
    log "Archiving media directory ${BACKUP_MEDIA_DIR}..."
    tar -czf "$out_file" -C "$(dirname "$BACKUP_MEDIA_DIR")" "$(basename "$BACKUP_MEDIA_DIR")"
    return 0
  fi

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} exec -T app tar -czf - -C /app media > ${out_file}"
    return 0
  fi

  log "Archiving media volume from app container (/app/media)..."
  if ! docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T app \
    tar -czf - -C /app media > "$out_file" 2>/dev/null; then
    # Fallback to one-off container if app is temporarily stopped; ALWAYS pin IMAGE_TAG from CURRENT.
    local current_sha
    if ! current_sha="$(read_current_sha)"; then
      fail_backup "Container app không chạy và thiếu SHA hợp lệ trong ${CURRENT_FILE} để chạy fallback nén media"
    fi
    if ! IMAGE_REPO="$IMAGE_REPO" IMAGE_TAG="$current_sha" \
      docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" run --rm --no-deps -T app \
      tar -czf - -C /app media > "$out_file"; then
      fail_backup "Lỗi nén thư mục media từ container app"
    fi
  fi

  if [ ! -s "$out_file" ]; then
    fail_backup "Tệp nén media.tar.gz rỗng"
  fi
}

prune_remote_backups() {
  local current_filename="$1"
  CURRENT_STEP="prune_remote"

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "prune remote backups in ${BACKUP_S3_BUCKET:-<bucket>}/${BACKUP_S3_PREFIX}: keep ${KEEP_REMOTE_DAILY} daily + ${KEEP_REMOTE_SUNDAYS} recent Sundays"
    return 0
  fi

  local -a all_archives=()
  local item
  while IFS= read -r item; do
    [ -z "$item" ] && continue
    if [[ "$item" =~ ^bay-([0-9]{8})-([0-9]{4})-[0-9a-zA-Z]+\.tar\.age$ ]]; then
      all_archives+=("$item")
    fi
  done < <(remote_list_files | sort -r)

  local -A keep_map=()
  local -A seen_daily_dates=()
  local -A seen_sunday_dates=()
  local daily_count=0
  local sunday_count=0
  local ymd dow

  keep_map["$current_filename"]=1

  for item in "${all_archives[@]}"; do
    if [[ "$item" =~ ^bay-([0-9]{8})-([0-9]{4})-[0-9a-zA-Z]+\.tar\.age$ ]]; then
      ymd="${BASH_REMATCH[1]}"
    else
      continue
    fi

    if [ -z "${seen_daily_dates[$ymd]+x}" ] && ((daily_count < KEEP_REMOTE_DAILY)); then
      seen_daily_dates["$ymd"]=1
      daily_count=$((daily_count + 1))
      keep_map["$item"]=1
    fi

    dow="$(date -u -d "${ymd:0:4}-${ymd:4:2}-${ymd:6:2}" +%u 2>/dev/null || printf '0')"
    if [ "$dow" = "7" ] && [ -z "${seen_sunday_dates[$ymd]+x}" ] && ((sunday_count < KEEP_REMOTE_SUNDAYS)); then
      seen_sunday_dates["$ymd"]=1
      sunday_count=$((sunday_count + 1))
      keep_map["$item"]=1
    fi
  done

  local retained=0
  for item in "${all_archives[@]}"; do
    if [ -n "${keep_map[$item]+x}" ]; then
      retained=$((retained + 1))
    else
      log "Pruning expired remote backup: ${item}"
      remote_delete_file "$item" || true
      remote_delete_file "${item}.sha256" || true
    fi
  done

  REMOTE_RETAINED_COUNT="$retained"
}

prune_local_backups() {
  CURRENT_STEP="prune_local"

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "prune local bay-*.tar.age in ${BACKUP_DIR}, keeping ${KEEP_LOCAL_BACKUPS} newest"
    return 0
  fi

  local -a files=()
  local file
  while IFS= read -r file; do
    [ -z "$file" ] && continue
    files+=("$file")
  done < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'bay-*.tar.age' -printf '%f\n' 2>/dev/null | sort -r)

  local idx retained=0
  for ((idx = 0; idx < ${#files[@]}; idx++)); do
    file="${files[$idx]}"
    if ((idx < KEEP_LOCAL_BACKUPS)); then
      retained=$((retained + 1))
    else
      log "Removing old local backup: ${BACKUP_DIR}/${file}"
      rm -f -- "${BACKUP_DIR}/${file}" "${BACKUP_DIR}/${file}.sha256"
    fi
  done

  LOCAL_RETAINED_COUNT="$retained"
}

main() {
  load_env_defaults "$ENV_FILE"
  acquire_lock
  validate_config
  configure_storage_backend

  local backup_stamp short_sha
  backup_stamp="${BACKUP_TIMESTAMP:-$(TZ='Asia/Ho_Chi_Minh' date +%Y%m%d-%H%M)}"
  short_sha="$(resolve_short_sha)"
  BACKUP_NAME="bay-${backup_stamp}-${short_sha}"

  local enc_filename="${BACKUP_NAME}.tar.age"
  local sha_filename="${enc_filename}.sha256"
  local local_enc_path="${BACKUP_DIR}/${enc_filename}"
  local local_sha_path="${BACKUP_DIR}/${sha_filename}"

  log "Starting backup ${BACKUP_NAME} (backend=${STORAGE_BACKEND})..."

  if [ "$DRY_RUN" = "1" ]; then
    wait_for_db
    dump_database "<work_dir>/db.dump"
    archive_media "<work_dir>/media.tar.gz"
    log_dry "tar -cf <work_dir>/${BACKUP_NAME}.tar -C <work_dir> db.dump media.tar.gz manifest.json"
    log_dry "age -r ${BACKUP_AGE_RECIPIENT:-<age1-public-key>} -o ${local_enc_path} <work_dir>/${BACKUP_NAME}.tar"
    log_dry "sha256sum ${local_enc_path} > ${local_sha_path}"
    remote_upload_file "$local_enc_path" "$enc_filename"
    remote_upload_file "$local_sha_path" "$sha_filename"
    log_dry "verify remote SHA-256 checksum matches ${local_sha_path}"
    prune_remote_backups "$enc_filename"
    prune_local_backups
    write_status_json "success" "$BACKUP_NAME" 0 "" 0 "" "" ""
    log "DRY_RUN completed."
    return 0
  fi

  WORK_DIR="$(mktemp -d)"
  chmod 700 "$WORK_DIR"
  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"

  # Step 1a: Dump PostgreSQL + compress media into 1 bundle
  wait_for_db
  dump_database "${WORK_DIR}/db.dump"
  archive_media "${WORK_DIR}/media.tar.gz"

  CURRENT_STEP="package_bundle"
  local db_bytes media_bytes db_sha media_sha created_utc
  db_bytes="$(get_file_size_bytes "${WORK_DIR}/db.dump")"
  media_bytes="$(get_file_size_bytes "${WORK_DIR}/media.tar.gz")"
  db_sha="$(compute_sha256_file "${WORK_DIR}/db.dump")"
  media_sha="$(compute_sha256_file "${WORK_DIR}/media.tar.gz")"
  created_utc="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

  cat > "${WORK_DIR}/manifest.json" <<EOF
{
  "schemaVersion": 1,
  "backupName": "$(json_escape "$BACKUP_NAME")",
  "createdAt": "$(json_escape "$created_utc")",
  "vnTimestamp": "$(json_escape "$backup_stamp")",
  "gitSha": "$(json_escape "$short_sha")",
  "dbDumpBytes": ${db_bytes},
  "mediaArchiveBytes": ${media_bytes},
  "dbDumpSha256": "$(json_escape "$db_sha")",
  "mediaArchiveSha256": "$(json_escape "$media_sha")"
}
EOF

  local plain_tar="${WORK_DIR}/${BACKUP_NAME}.tar"
  tar -cf "$plain_tar" -C "$WORK_DIR" db.dump media.tar.gz manifest.json

  # Step 1b: Encrypt with age public key BEFORE storing/uploading
  CURRENT_STEP="encrypt_age"
  log "Encrypting bundle with age public key..."
  local enc_tmp="${local_enc_path}.tmp.$$"
  if ! age -r "$BACKUP_AGE_RECIPIENT" -o "$enc_tmp" "$plain_tar"; then
    rm -f -- "$enc_tmp"
    fail_backup "Lỗi mã hóa backup bằng age"
  fi
  rm -f -- "$plain_tar" "${WORK_DIR}/db.dump" "${WORK_DIR}/media.tar.gz"

  chmod 600 "$enc_tmp"
  mv -f -- "$enc_tmp" "$local_enc_path"

  FINAL_SIZE_BYTES="$(get_file_size_bytes "$local_enc_path")"
  FINAL_SHA256="$(compute_sha256_file "$local_enc_path")"
  printf '%s  %s\n' "$FINAL_SHA256" "$enc_filename" > "$local_sha_path"
  chmod 600 "$local_sha_path"

  # Step 1c: Upload encrypted archive + checksum sidecar to S3-compatible storage
  CURRENT_STEP="upload_s3"
  log "Uploading ${enc_filename} (${FINAL_SIZE_BYTES} bytes) to remote storage..."
  if ! remote_upload_file "$local_enc_path" "$enc_filename"; then
    fail_backup "Upload bản sao lưu lên S3 thất bại"
  fi
  if ! remote_upload_file "$local_sha_path" "$sha_filename"; then
    fail_backup "Upload tệp checksum .sha256 lên S3 thất bại"
  fi

  # Step 1d: Verify SHA-256 checksum on remote after upload
  CURRENT_STEP="verify_checksum"
  log "Verifying uploaded remote SHA-256 checksum..."
  local remote_sha
  if ! remote_sha="$(remote_sha256_file "$enc_filename")"; then
    fail_backup "Không kiểm tra được checksum bản sao lưu sau upload"
  fi
  if [ "$remote_sha" != "$FINAL_SHA256" ]; then
    fail_backup "Checksum sau upload không khớp (local=${FINAL_SHA256:0:12}, remote=${remote_sha:0:12})"
  fi

  # Retain 14 daily + 4 recent Sundays on remote, 2 on local
  prune_remote_backups "$enc_filename"
  prune_local_backups

  # Step 1e: Record status JSON for Admin dashboard (E8-03)
  CURRENT_STEP="write_status"
  local elapsed
  elapsed=$(( $(date +%s) - START_EPOCH ))
  write_status_json "success" "$BACKUP_NAME" "$FINAL_SIZE_BYTES" "$FINAL_SHA256" "$elapsed" \
    "$REMOTE_RETAINED_COUNT" "$LOCAL_RETAINED_COUNT" ""

  log "Backup completed successfully: ${enc_filename} (${FINAL_SIZE_BYTES} bytes, ${elapsed}s, remote=${REMOTE_RETAINED_COUNT}, local=${LOCAL_RETAINED_COUNT})."
}

main "$@"
