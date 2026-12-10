#!/usr/bin/env bash
set -euo pipefail

# BAY Academy 2.0 — Encrypted backup restore & verification script (E8-02 / AC-OPS-02)
# Usage:
#   deploy/restore.sh <backup-name|local-path|latest> [options]
#
# Options:
#   --target local|server       Restore target (default: local)
#   --key <path|->              Path to age private key file, or '-' to read from stdin
#                               (or set BACKUP_AGE_KEY_FILE env var)
#   --temp-db <name>            Temp DB for safe verification (default: bay_restore_check)
#   --confirm-overwrite         Overwrite live DB (requires typing exact DB name + creates pre-restore dump)
#   --drop-temp-db              Drop temporary verification DB after printing report
#   --allow-missing-checksum    Allow restoring a local .tar.age without a .sha256 sidecar
#   -h, --help                  Show usage

TARGET="local"
KEY_SOURCE="${BACKUP_AGE_KEY_FILE:-}"
TEMP_DB_NAME="${TEMP_DB_NAME:-bay_restore_check}"
CONFIRM_OVERWRITE=0
DROP_TEMP_DB=0
ALLOW_MISSING_CHECKSUM=0
BACKUP_INPUT=""

BACKUP_S3_REGION="${BACKUP_S3_REGION:-auto}"
BACKUP_S3_PREFIX="${BACKUP_S3_PREFIX:-backups}"
BACKUP_STORAGE_TOOL="${BACKUP_STORAGE_TOOL:-auto}"
IMAGE_REPO="${IMAGE_REPO:-ghcr.io/kjmxoan/bay-academy}"
HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-60}"
HEALTH_INTERVAL_SECONDS="${HEALTH_INTERVAL_SECONDS:-2}"
DRY_RUN="${DRY_RUN:-0}"

DEPLOY_DIR_OVERRIDE="${DEPLOY_DIR:-}"
COMPOSE_FILE_OVERRIDE="${COMPOSE_FILE:-}"
ENV_FILE_OVERRIDE="${ENV_FILE:-}"
BACKUP_DIR_OVERRIDE="${BACKUP_DIR:-}"
CURRENT_FILE_OVERRIDE="${CURRENT_FILE:-}"

WORK_DIR=""
STORAGE_BACKEND=""
LOCAL_REMOTE_DIR=""
APP_STOPPED=0
SERVER_CURRENT_SHA=""
PRE_RESTORE_FILE=""
DEPLOY_DIR=""
COMPOSE_FILE=""
PG_USER="bay"
REAL_DB_NAME="bay"

log() {
  printf '[restore] %s\n' "$1"
}

log_err() {
  printf '[restore] ERROR: %s\n' "$1" >&2
}

log_dry() {
  printf '[DRY_RUN] %s\n' "$1"
}

print_manual_pre_restore_instructions() {
  if [ -z "$PRE_RESTORE_FILE" ]; then
    return 0
  fi
  log_err "Bản sao lưu dự phòng trước khi ghi đè nằm tại: ${PRE_RESTORE_FILE}"
  log_err "Lệnh khôi phục thủ công DB về bản dự phòng trước đó:"
  printf '  docker compose --project-directory %s -f %s stop app\n' "$DEPLOY_DIR" "$COMPOSE_FILE" >&2
  printf '  docker compose --project-directory %s -f %s exec -T db pg_restore --clean --if-exists --no-owner --no-privileges -U %s -d %s < %s\n' \
    "$DEPLOY_DIR" "$COMPOSE_FILE" "$PG_USER" "$REAL_DB_NAME" "$PRE_RESTORE_FILE" >&2
  printf '  IMAGE_REPO=%s IMAGE_TAG=%s docker compose --project-directory %s -f %s up -d app\n' \
    "$IMAGE_REPO" "$SERVER_CURRENT_SHA" "$DEPLOY_DIR" "$COMPOSE_FILE" >&2
}

on_exit() {
  local exit_code="$?"

  if [ "$exit_code" -ne 0 ] && [ "$TARGET" = "server" ] && [ "$APP_STOPPED" = "1" ] && [ "$DRY_RUN" != "1" ]; then
    set +e
    log_err "Khôi phục thất bại (mã lỗi ${exit_code}) khi app đang tắt. Đang thử bật lại app với IMAGE_TAG=${SERVER_CURRENT_SHA}..."
    if [ -n "$SERVER_CURRENT_SHA" ]; then
      mkdir -p "${DEPLOY_DIR}/state"
      chmod 755 "${DEPLOY_DIR}/state" 2>/dev/null || true
      IMAGE_REPO="$IMAGE_REPO" IMAGE_TAG="$SERVER_CURRENT_SHA" \
        docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" up -d app
      if wait_for_server_health_soft; then
        log "Đã bật lại app thành công (IMAGE_TAG=${SERVER_CURRENT_SHA})."
      else
        log_err "Đã thử bật lại app (IMAGE_TAG=${SERVER_CURRENT_SHA}) nhưng /api/health chưa trả 200."
      fi
    fi
    print_manual_pre_restore_instructions
    set -e
  fi

  if [ -n "$WORK_DIR" ] && [ -d "$WORK_DIR" ]; then
    rm -rf -- "$WORK_DIR"
  fi

  exit "$exit_code"
}

trap on_exit EXIT

usage() {
  cat >&2 <<EOF
Usage: $0 <backup-name|local-path|latest> [options]

Options:
  --target local|server       Target environment (default: local)
  --key <path|->              age private key file path, or '-' to read key from stdin
  --temp-db <name>            Temporary DB name for safe restore check (default: bay_restore_check)
  --confirm-overwrite         Overwrite target DB (requires re-typing DB name; creates pre-restore dump)
  --drop-temp-db              Drop temporary DB after verification report
  --allow-missing-checksum    Permit local file restore if sidecar .sha256 is absent
  -h, --help                  Show this help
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

validate_db_identifier() {
  local name="$1"
  if [[ ! "$name" =~ ^[a-zA-Z0-9_]+$ ]]; then
    log_err "Invalid database identifier: '${name}'"
    exit 1
  fi
}

compute_sha256_file() {
  local file="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file" | awk '{print $1}'
  else
    log_err "Neither sha256sum nor shasum is installed."
    exit 1
  fi
}

configure_storage_backend() {
  local endpoint="${BACKUP_S3_ENDPOINT:-}"
  local bucket="${BACKUP_S3_BUCKET:-}"
  local prefix="${BACKUP_S3_PREFIX#/}"
  prefix="${prefix%/}"

  if [ -z "$endpoint" ]; then
    STORAGE_BACKEND="none"
    return 0
  fi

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
    STORAGE_BACKEND="none"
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

remote_list_archives() {
  local prefix_path
  prefix_path="$(remote_prefix_path)"

  case "$STORAGE_BACKEND" in
    local_fs)
      if [ -d "$LOCAL_REMOTE_DIR" ]; then
        find "$LOCAL_REMOTE_DIR" -maxdepth 1 -type f -name 'bay-*.tar.age' -printf '%f\n' 2>/dev/null | sort -r
      fi
      ;;
    rclone)
      rclone lsf --files-only "baybackup:${prefix_path}" 2>/dev/null | grep -E '^bay-.*\.tar\.age$' | sort -r || true
      ;;
    aws)
      aws s3 ls --endpoint-url "$BACKUP_S3_ENDPOINT" "s3://${prefix_path}/" 2>/dev/null | awk '{print $4}' | grep -E '^bay-.*\.tar\.age$' | sort -r || true
      ;;
    *)
      return 1
      ;;
  esac
}

remote_download_file() {
  local remote_name="$1"
  local dest_file="$2"
  local obj_path
  obj_path="$(remote_object_path "$remote_name")"

  if [ "$DRY_RUN" = "1" ]; then
    case "$STORAGE_BACKEND" in
      local_fs)
        log_dry "cp ${LOCAL_REMOTE_DIR}/${remote_name} ${dest_file}"
        ;;
      aws)
        log_dry "aws s3 cp --endpoint-url ${BACKUP_S3_ENDPOINT:-<endpoint>} s3://${obj_path} ${dest_file}"
        ;;
      *)
        log_dry "rclone copyto baybackup:${obj_path} ${dest_file}"
        ;;
    esac
    return 0
  fi

  case "$STORAGE_BACKEND" in
    local_fs)
      if [ ! -f "${LOCAL_REMOTE_DIR}/${remote_name}" ]; then
        log_err "Remote backup file not found: ${LOCAL_REMOTE_DIR}/${remote_name}"
        exit 1
      fi
      cp -f -- "${LOCAL_REMOTE_DIR}/${remote_name}" "$dest_file"
      ;;
    rclone)
      rclone copyto "baybackup:${obj_path}" "$dest_file"
      ;;
    aws)
      aws s3 cp --endpoint-url "$BACKUP_S3_ENDPOINT" "s3://${obj_path}" "$dest_file" --only-show-errors
      ;;
    *)
      log_err "Remote S3 storage is not configured (set BACKUP_S3_ENDPOINT and install rclone or aws CLI)."
      exit 1
      ;;
  esac
}

verify_checksum_file() {
  local archive_file="$1"
  local sha_file="$2"

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "verify SHA-256 of ${archive_file} against ${sha_file}"
    return 0
  fi

  local expected actual
  expected="$(awk '{print $1}' "$sha_file" | head -n 1 | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')"
  if [[ ! "$expected" =~ ^[0-9a-f]{64}$ ]]; then
    log_err "Invalid checksum file format: ${sha_file}"
    exit 1
  fi

  actual="$(compute_sha256_file "$archive_file" | tr '[:upper:]' '[:lower:]')"
  if [ "$actual" != "$expected" ]; then
    log_err "SHA-256 checksum mismatch! Expected ${expected}, got ${actual}. Aborting before decryption."
    exit 1
  fi
  log "SHA-256 checksum verified (${actual:0:16}...)."
}

prepare_age_key() {
  local out_key_path="$1"

  if [ "$DRY_RUN" = "1" ]; then
    if [ "$KEY_SOURCE" = "-" ]; then
      log_dry "read age private key from stdin into temporary chmod-600 key file"
    else
      log_dry "use age private key from ${KEY_SOURCE:-<--key path>}"
    fi
    return 0
  fi

  if [ -z "$KEY_SOURCE" ]; then
    log_err "Missing age private key. Pass --key /path/to/key.txt or --key - (stdin), or set BACKUP_AGE_KEY_FILE."
    exit 1
  fi

  if [ "$KEY_SOURCE" = "-" ]; then
    cat > "$out_key_path"
    chmod 600 "$out_key_path"
    if [ ! -s "$out_key_path" ]; then
      log_err "Private key provided on stdin is empty."
      exit 1
    fi
    return 0
  fi

  if [ ! -f "$KEY_SOURCE" ] || [ ! -r "$KEY_SOURCE" ]; then
    log_err "Private key file not found or unreadable: ${KEY_SOURCE}"
    exit 1
  fi

  cp -f -- "$KEY_SOURCE" "$out_key_path"
  chmod 600 "$out_key_path"
}

run_psql_maint() {
  local sql_cmd="$1"
  docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T db \
    psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d postgres -c "$sql_cmd" >/dev/null
}

print_verification_report() {
  local db_name="$1"
  local media_file_count="$2"

  if [ "$DRY_RUN" = "1" ]; then
    log_dry "query verification report on DB '${db_name}' (registrations, classes, payments, latest registration timestamp in Asia/Ho_Chi_Minh)"
    return 0
  fi

  local query row reg_count class_count pay_count latest_at
  query="SELECT
    COALESCE((SELECT count(*)::text FROM public.registrations), '0'),
    COALESCE((SELECT count(*)::text FROM public.classes), '0'),
    COALESCE((SELECT count(*)::text FROM public.payments), '0'),
    COALESCE(
      to_char((SELECT max(created_at) FROM public.registrations) AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS \"+07\"'),
      '(chưa có phiếu)'
    );"

  row="$(docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T db \
    psql -X -A -t -F '|' -U "$PG_USER" -d "$db_name" -c "$query" 2>/dev/null | head -n 1 || true)"

  if [ -z "$row" ]; then
    reg_count="N/A"
    class_count="N/A"
    pay_count="N/A"
    latest_at="N/A (bảng chưa tồn tại hoặc DB trống)"
  else
    IFS='|' read -r reg_count class_count pay_count latest_at <<< "$row"
  fi

  printf '\n'
  printf '============================================================\n'
  printf '  BÁO CÁO ĐỐI CHIẾU SAU KHÔI PHỤC (BAY Academy)\n'
  printf '============================================================\n'
  printf '  Cơ sở dữ liệu        : %s (%s)\n' "$db_name" "$TARGET"
  printf '  Số phiếu đăng ký     : %s\n' "$reg_count"
  printf '  Số lớp học           : %s\n' "$class_count"
  printf '  Số khoản thu         : %s\n' "$pay_count"
  printf '  Phiếu mới nhất (VN)  : %s\n' "$latest_at"
  printf '  Số tệp trong media   : %s\n' "$media_file_count"
  printf '============================================================\n\n'
}

read_valid_current_sha() {
  local current_file="$1"
  if [ ! -f "$current_file" ]; then
    return 1
  fi
  local raw
  raw="$(tr -d '[:space:]' < "$current_file" | tr '[:upper:]' '[:lower:]')"
  if [[ ! "$raw" =~ ^[0-9a-f]{7,40}$ ]]; then
    return 1
  fi
  printf '%s' "$raw"
}

wait_for_server_health_soft() {
  if [ "$DRY_RUN" = "1" ]; then
    log_dry "wait for http://127.0.0.1:3000/api/health 200 in app container (timeout ${HEALTH_TIMEOUT_SECONDS}s)"
    return 0
  fi

  local elapsed=0
  while ((elapsed < HEALTH_TIMEOUT_SECONDS)); do
    if docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T app \
      node -e 'fetch("http://127.0.0.1:3000/api/health").then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))' >/dev/null 2>&1; then
      log "Server /api/health returned 200 OK."
      return 0
    fi
    sleep "$HEALTH_INTERVAL_SECONDS"
    elapsed=$((elapsed + HEALTH_INTERVAL_SECONDS))
  done

  log_err "Server /api/health did not become healthy within ${HEALTH_TIMEOUT_SECONDS}s after restore."
  return 1
}

parse_args() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --target)
        [ $# -lt 2 ] && { log_err "--target requires 'local' or 'server'"; exit 1; }
        TARGET="$2"
        shift 2
        ;;
      --key)
        [ $# -lt 2 ] && { log_err "--key requires a file path or '-'"; exit 1; }
        KEY_SOURCE="$2"
        shift 2
        ;;
      --temp-db)
        [ $# -lt 2 ] && { log_err "--temp-db requires a database name"; exit 1; }
        TEMP_DB_NAME="$2"
        shift 2
        ;;
      --confirm-overwrite)
        CONFIRM_OVERWRITE=1
        shift
        ;;
      --drop-temp-db)
        DROP_TEMP_DB=1
        shift
        ;;
      --allow-missing-checksum)
        ALLOW_MISSING_CHECKSUM=1
        shift
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      --)
        shift
        break
        ;;
      -*)
        log_err "Unknown option: $1"
        usage
        exit 1
        ;;
      *)
        if [ -z "$BACKUP_INPUT" ]; then
          BACKUP_INPUT="$1"
        else
          log_err "Unexpected extra argument: $1"
          usage
          exit 1
        fi
        shift
        ;;
    esac
  done

  if [ -z "$BACKUP_INPUT" ]; then
    log_err "Missing required <backup-name|local-path|latest> argument."
    usage
    exit 1
  fi

  if [ "$TARGET" != "local" ] && [ "$TARGET" != "server" ]; then
    log_err "Invalid --target '${TARGET}' (expected 'local' or 'server')."
    exit 1
  fi
}

main() {
  parse_args "$@"

  if [ "$TARGET" = "server" ]; then
    DEPLOY_DIR="${DEPLOY_DIR_OVERRIDE:-/srv/bay}"
    COMPOSE_FILE="${COMPOSE_FILE_OVERRIDE:-${DEPLOY_DIR}/docker-compose.prod.yml}"
    ENV_FILE="${ENV_FILE_OVERRIDE:-${DEPLOY_DIR}/.env}"
    BACKUP_DIR="${BACKUP_DIR_OVERRIDE:-${DEPLOY_DIR}/backups}"
    CURRENT_FILE="${CURRENT_FILE_OVERRIDE:-${DEPLOY_DIR}/CURRENT}"
  else
    DEPLOY_DIR="${DEPLOY_DIR_OVERRIDE:-$(pwd)}"
    COMPOSE_FILE="${COMPOSE_FILE_OVERRIDE:-${DEPLOY_DIR}/docker-compose.yml}"
    ENV_FILE="${ENV_FILE_OVERRIDE:-${DEPLOY_DIR}/.env}"
    BACKUP_DIR="${BACKUP_DIR_OVERRIDE:-${DEPLOY_DIR}/backups}"
    CURRENT_FILE="${CURRENT_FILE_OVERRIDE:-${DEPLOY_DIR}/CURRENT}"
  fi

  load_env_defaults "$ENV_FILE"
  configure_storage_backend

  PG_USER="${POSTGRES_USER:-bay}"
  REAL_DB_NAME="${POSTGRES_DB:-bay}"
  validate_db_identifier "$REAL_DB_NAME"
  validate_db_identifier "$TEMP_DB_NAME"

  if [ "$CONFIRM_OVERWRITE" = "0" ] && [ "$TEMP_DB_NAME" = "$REAL_DB_NAME" ]; then
    log_err "Refusing to use real DB '${REAL_DB_NAME}' as --temp-db without --confirm-overwrite."
    exit 1
  fi

  if [ "$CONFIRM_OVERWRITE" = "1" ] && [ "$KEY_SOURCE" = "-" ] && [ "$DRY_RUN" != "1" ]; then
    log_err "Cannot combine --key - (stdin) with --confirm-overwrite interactive confirmation. Pass --key /path/to/key.txt instead."
    exit 1
  fi

  # For target=server, require a valid deployed SHA in CURRENT upfront (never fall back to 'latest'),
  # before any download, confirmation prompt, pre-restore dump, or stopping app.
  if [ "$TARGET" = "server" ]; then
    if SERVER_CURRENT_SHA="$(read_valid_current_sha "$CURRENT_FILE")"; then
      :
    elif [ "$DRY_RUN" = "1" ]; then
      SERVER_CURRENT_SHA="<sha-in-CURRENT>"
    else
      log_err "Chưa có bản deploy nào (thiếu /srv/bay/CURRENT). Hãy chạy Deploy trước rồi mới khôi phục."
      exit 1
    fi
  fi

  if [ "$DRY_RUN" = "1" ]; then
    log "DRY_RUN mode (target=${TARGET}, input=${BACKUP_INPUT}, overwrite=${CONFIRM_OVERWRITE})"
    prepare_age_key "<work_dir>/identity.key"
    if [ -f "$BACKUP_INPUT" ]; then
      verify_checksum_file "$BACKUP_INPUT" "${BACKUP_INPUT}.sha256"
    else
      local dry_name="$BACKUP_INPUT"
      if [ "$dry_name" != "latest" ] && [[ "$dry_name" != *.tar.age ]]; then
        dry_name="${dry_name}.tar.age"
      fi
      remote_download_file "$dry_name" "<work_dir>/${dry_name}"
      remote_download_file "${dry_name}.sha256" "<work_dir>/${dry_name}.sha256"
      verify_checksum_file "<work_dir>/${dry_name}" "<work_dir>/${dry_name}.sha256"
    fi
    log_dry "age -d -i <work_dir>/identity.key -o <work_dir>/bundle.tar <encrypted_archive>"
    log_dry "tar -xf <work_dir>/bundle.tar -C <work_dir>/extracted"
    if [ "$CONFIRM_OVERWRITE" = "1" ]; then
      log_dry "prompt user to re-type DB name '${REAL_DB_NAME}' to confirm overwrite"
      log_dry "create pre-restore dump -> ${BACKUP_DIR}/pre-restore-<timestamp>.dump"
      if [ "$TARGET" = "server" ]; then
        log_dry "docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} stop app"
      fi
      log_dry "pg_restore --clean --if-exists --no-owner --no-privileges -U ${PG_USER} -d ${REAL_DB_NAME} < db.dump"
      if [ "$TARGET" = "server" ]; then
        log_dry "IMAGE_REPO=${IMAGE_REPO} IMAGE_TAG=${SERVER_CURRENT_SHA} docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} run --rm --no-deps -T app sh -c '<extract media.tar.gz>'"
        log_dry "IMAGE_REPO=${IMAGE_REPO} IMAGE_TAG=${SERVER_CURRENT_SHA} docker compose --project-directory ${DEPLOY_DIR} -f ${COMPOSE_FILE} up -d app"
        wait_for_server_health_soft
      else
        log_dry "restore media.tar.gz for target=${TARGET}"
      fi
      print_verification_report "$REAL_DB_NAME" "<count>"
    else
      log_dry "recreate temp DB '${TEMP_DB_NAME}' and run pg_restore --no-owner --no-privileges -U ${PG_USER} -d ${TEMP_DB_NAME} < db.dump"
      print_verification_report "$TEMP_DB_NAME" "<count>"
      if [ "$DROP_TEMP_DB" = "1" ]; then
        log_dry "DROP DATABASE IF EXISTS \"${TEMP_DB_NAME}\""
      fi
    fi
    return 0
  fi

  if [ ! -f "$COMPOSE_FILE" ]; then
    log_err "Compose file not found: ${COMPOSE_FILE}"
    exit 1
  fi
  if ! command -v age >/dev/null 2>&1; then
    log_err "age is not installed. Install age before running restore.sh."
    exit 1
  fi

  WORK_DIR="$(mktemp -d)"
  chmod 700 "$WORK_DIR"

  # Step 2a: Locate or download backup + verify SHA-256 + decrypt with user-supplied private key
  local encrypted_file="" sha_file=""
  if [ -f "$BACKUP_INPUT" ]; then
    encrypted_file="$BACKUP_INPUT"
    if [ -f "${BACKUP_INPUT}.sha256" ]; then
      sha_file="${BACKUP_INPUT}.sha256"
    elif [ "$ALLOW_MISSING_CHECKSUM" != "1" ]; then
      log_err "Missing checksum file ${BACKUP_INPUT}.sha256 (pass --allow-missing-checksum to override)."
      exit 1
    fi
  else
    local remote_name="$BACKUP_INPUT"
    if [ "$remote_name" = "latest" ]; then
      remote_name="$(remote_list_archives | head -n 1 || true)"
      if [ -z "$remote_name" ] && [ -d "$BACKUP_DIR" ]; then
        local local_latest
        local_latest="$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'bay-*.tar.age' -printf '%f\n' 2>/dev/null | sort -r | head -n 1 || true)"
        if [ -n "$local_latest" ]; then
          encrypted_file="${BACKUP_DIR}/${local_latest}"
          sha_file="${encrypted_file}.sha256"
        fi
      fi
      if [ -z "$encrypted_file" ] && [ -z "$remote_name" ]; then
        log_err "No backup archives found in remote storage or ${BACKUP_DIR}."
        exit 1
      fi
    fi

    if [ -z "$encrypted_file" ]; then
      if [[ "$remote_name" != *.tar.age ]]; then
        remote_name="${remote_name}.tar.age"
      fi
      if [[ "$remote_name" == */* ]] || [[ "$remote_name" == *..* ]]; then
        log_err "Invalid backup name: ${remote_name}"
        exit 1
      fi
      encrypted_file="${WORK_DIR}/${remote_name}"
      sha_file="${WORK_DIR}/${remote_name}.sha256"
      log "Downloading ${remote_name} and checksum from remote storage..."
      remote_download_file "$remote_name" "$encrypted_file"
      remote_download_file "${remote_name}.sha256" "$sha_file"
    fi
  fi

  if [ -n "$sha_file" ]; then
    if [ ! -f "$sha_file" ]; then
      log_err "Expected checksum file not found: ${sha_file}"
      exit 1
    fi
    verify_checksum_file "$encrypted_file" "$sha_file"
  fi

  local key_file="${WORK_DIR}/identity.key"
  prepare_age_key "$key_file"

  log "Decrypting backup with age private key..."
  local decrypted_tar="${WORK_DIR}/bundle.tar"
  if ! age -d -i "$key_file" -o "$decrypted_tar" "$encrypted_file"; then
    log_err "Decryption failed. Verify that the age private key matches the backup recipient."
    exit 1
  fi
  rm -f -- "$key_file"

  mkdir -p "${WORK_DIR}/extracted"
  tar -xf "$decrypted_tar" -C "${WORK_DIR}/extracted"
  rm -f -- "$decrypted_tar"

  local db_dump="${WORK_DIR}/extracted/db.dump"
  local media_tar="${WORK_DIR}/extracted/media.tar.gz"
  if [ ! -s "$db_dump" ]; then
    log_err "Decrypted backup bundle is missing db.dump."
    exit 1
  fi
  if [ ! -s "$media_tar" ]; then
    log_err "Decrypted backup bundle is missing media.tar.gz."
    exit 1
  fi

  local media_file_count
  media_file_count="$(tar -tzf "$media_tar" | wc -l | tr -d '[:space:]')"
  log "Verified media.tar.gz archive (${media_file_count} entries)."

  # Step 2b: Safe temp DB restore (default) vs guarded live DB overwrite
  if [ "$CONFIRM_OVERWRITE" = "0" ]; then
    log "Safe mode: restoring into temporary database '${TEMP_DB_NAME}' (live DB '${REAL_DB_NAME}' untouched)..."
    run_psql_maint "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TEMP_DB_NAME}' AND pid <> pg_backend_pid();"
    run_psql_maint "DROP DATABASE IF EXISTS \"${TEMP_DB_NAME}\";"
    run_psql_maint "CREATE DATABASE \"${TEMP_DB_NAME}\";"

    docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T db \
      pg_restore --no-owner --no-privileges -U "$PG_USER" -d "$TEMP_DB_NAME" < "$db_dump"

    print_verification_report "$TEMP_DB_NAME" "$media_file_count"

    if [ "$DROP_TEMP_DB" = "1" ]; then
      log "Dropping temporary database '${TEMP_DB_NAME}'..."
      run_psql_maint "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TEMP_DB_NAME}' AND pid <> pg_backend_pid();"
      run_psql_maint "DROP DATABASE IF EXISTS \"${TEMP_DB_NAME}\";"
    else
      log "Temporary DB '${TEMP_DB_NAME}' kept for inspection. Drop manually or re-run with --drop-temp-db."
    fi
    return 0
  fi

  # Guarded overwrite path: require exact DB name confirmation BEFORE touching anything!
  printf 'CANH BAO: Thao tac nay se GHI DE TOAN BO co so du lieu "%s" (%s).\n' "$REAL_DB_NAME" "$TARGET" >&2
  printf 'Go chinh xac ten DB "%s" de xac nhan: ' "$REAL_DB_NAME" >&2
  local typed_db=""
  IFS= read -r typed_db || true
  if [ "$typed_db" != "$REAL_DB_NAME" ]; then
    log_err "Confirmation mismatch ('${typed_db}' != '${REAL_DB_NAME}'). Aborted without modifying DB or app."
    exit 1
  fi

  # Create pre-restore safety dump before stopping app / overwriting
  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"
  local pre_restore_stamp pre_restore_file pre_restore_tmp
  pre_restore_stamp="$(TZ='Asia/Ho_Chi_Minh' date +%Y%m%d-%H%M%S)"
  pre_restore_file="${BACKUP_DIR}/pre-restore-${pre_restore_stamp}.dump"
  pre_restore_tmp="${pre_restore_file}.tmp.$$"

  log "Creating automatic pre-restore safety dump: ${pre_restore_file}"
  docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T db \
    pg_dump -Fc -U "$PG_USER" -d "$REAL_DB_NAME" > "$pre_restore_tmp"
  if [ ! -s "$pre_restore_tmp" ]; then
    rm -f -- "$pre_restore_tmp"
    log_err "Pre-restore safety dump is empty; aborting overwrite."
    exit 1
  fi
  chmod 600 "$pre_restore_tmp"
  mv -f -- "$pre_restore_tmp" "$pre_restore_file"
  PRE_RESTORE_FILE="$pre_restore_file"

  if [ "$TARGET" = "server" ]; then
    log "Stopping app container during live database and media overwrite..."
    docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" stop app
    APP_STOPPED=1
  fi

  log "Restoring database '${REAL_DB_NAME}' from backup..."
  run_psql_maint "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${REAL_DB_NAME}' AND pid <> pg_backend_pid();"
  docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" exec -T db \
    pg_restore --clean --if-exists --no-owner --no-privileges -U "$PG_USER" -d "$REAL_DB_NAME" < "$db_dump"

  log "Restoring media archive for target=${TARGET}..."
  if [ "$TARGET" = "server" ]; then
    IMAGE_REPO="$IMAGE_REPO" IMAGE_TAG="$SERVER_CURRENT_SHA" \
      docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" run --rm --no-deps -T app \
      sh -c 'mkdir -p /app/media && find /app/media -mindepth 1 -delete && tar -xzf - -C /app' < "$media_tar"
  else
    local local_media_parent
    local_media_parent="$(dirname "${LOCAL_MEDIA_DIR:-${DEPLOY_DIR}/media}")"
    mkdir -p "$local_media_parent"
    tar -xzf "$media_tar" -C "$local_media_parent"
  fi

  if [ "$TARGET" = "server" ] && [ "$APP_STOPPED" = "1" ]; then
    log "Starting app container after restore (IMAGE_TAG=${SERVER_CURRENT_SHA})..."
    mkdir -p "${DEPLOY_DIR}/state"
    chmod 755 "${DEPLOY_DIR}/state"
    IMAGE_REPO="$IMAGE_REPO" IMAGE_TAG="$SERVER_CURRENT_SHA" \
      docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" up -d app
    APP_STOPPED=0
    if ! wait_for_server_health_soft; then
      print_manual_pre_restore_instructions
      exit 1
    fi
  fi

  print_verification_report "$REAL_DB_NAME" "$media_file_count"
  log "Overwrite restore completed. Pre-restore safety dump saved at: ${PRE_RESTORE_FILE}"
}

main "$@"
