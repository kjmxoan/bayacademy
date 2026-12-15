#!/usr/bin/env bash
set -euo pipefail

# BAY Academy 2.0 — External HTTP smoke test script (E8-04)
# Runs from a developer laptop or GitHub Actions workflow_dispatch (NO SSH, NO secrets).
#
# Usage:
#   deploy/smoke.sh https://bayacademy.com.vn --expect-indexing
#   deploy/smoke.sh https://bayacademy.com.vn --expect-noindex

usage() {
  cat <<'EOF'
Cách dùng:
  deploy/smoke.sh <url> [--expect-indexing | --expect-noindex]

Ví dụ:
  deploy/smoke.sh https://bayacademy.com.vn --expect-indexing
  deploy/smoke.sh https://bayacademy.com.vn --expect-noindex

Tùy chọn:
  --expect-indexing   Kỳ vọng SITE_ENV=production (robots.txt cho phép crawl + có Sitemap, không có X-Robots-Tag noindex, sitemap.xml 200 có URL).
  --expect-noindex    Kỳ vọng chế độ staging/chưa ra mắt (robots.txt chặn Disallow: /, header X-Robots-Tag: noindex, nofollow, sitemap.xml 404 hoặc rỗng).
  -h, --help          Hiển thị hướng dẫn này.
EOF
}

TARGET_URL=""
ROBOTS_MODE="indexing"

while [ $# -gt 0 ]; do
  case "$1" in
    --expect-indexing)
      ROBOTS_MODE="indexing"
      shift
      ;;
    --expect-noindex)
      ROBOTS_MODE="noindex"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      printf '[smoke] LỖI: Tham số không hợp lệ: %s\n' "$1" >&2
      usage >&2
      exit 2
      ;;
    *)
      if [ -z "$TARGET_URL" ]; then
        TARGET_URL="$1"
      else
        printf '[smoke] LỖI: Thừa tham số URL: %s\n' "$1" >&2
        usage >&2
        exit 2
      fi
      shift
      ;;
  esac
done

if [ -z "$TARGET_URL" ]; then
  printf '[smoke] LỖI: Thiếu đường dẫn URL cần kiểm tra.\n' >&2
  usage >&2
  exit 2
fi

if ! command -v curl >/dev/null 2>&1; then
  printf '[smoke] LỖI: Cần cài curl để chạy kiểm tra.\n' >&2
  exit 2
fi

# Normalize base URL (strip trailing slashes)
BASE_URL="${TARGET_URL%/}"
while [[ "$BASE_URL" == */ ]]; do
  BASE_URL="${BASE_URL%/}"
done

if [[ ! "$BASE_URL" =~ ^(https?)://([^/]+)$ ]]; then
  printf '[smoke] LỖI: URL không hợp lệ (ví dụ: https://bayacademy.com.vn): %s\n' "$TARGET_URL" >&2
  exit 2
fi

BASE_HOST="${BASH_REMATCH[2]}"
APEX_HOST="${BASE_HOST#www.}"
BASE_URL="https://${APEX_HOST}"
if [[ "$TARGET_URL" == http://* ]] && [ "${SMOKE_ALLOW_HTTP_BASE:-0}" = "1" ]; then
  BASE_URL="http://${APEX_HOST}"
fi

CURL_TIMEOUT="${CURL_TIMEOUT:-15}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf -- "$TMP_DIR"' EXIT

PASS_COUNT=0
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

record_fail() {
  FAIL_COUNT=$((FAIL_COUNT + 1))
  ROW_STATUS+=("CHƯA ĐẠT")
  ROW_ITEM+=("$1")
  ROW_DETAIL+=("$2")
}

# Fetch URL without following redirects; writes headers to $2, body to $3, prints HTTP status code
fetch_url() {
  local url="$1"
  local hdr_file="$2"
  local body_file="$3"
  local code
  code="$(curl -sS --max-time "$CURL_TIMEOUT" -D "$hdr_file" -o "$body_file" -w '%{http_code}' "$url" 2>/dev/null || printf '000')"
  printf '%s' "$code" | tr -d '\r[:space:]'
}

get_header_value() {
  local hdr_file="$1"
  local header_name="$2"
  tr -d '\r' < "$hdr_file" 2>/dev/null | awk -v target="$(printf '%s' "$header_name" | tr '[:upper:]' '[:lower:]')" '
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

# 1. Homepage 200 + 7. Security headers matching Caddyfile
HOME_HDR="${TMP_DIR}/home.hdr"
HOME_BODY="${TMP_DIR}/home.body"
HOME_CODE="$(fetch_url "${BASE_URL}/" "$HOME_HDR" "$HOME_BODY")"

if [ "$HOME_CODE" = "200" ]; then
  record_pass "Trang chủ (/)" "HTTP 200 OK"
else
  record_fail "Trang chủ (/)" "kỳ vọng HTTP 200, nhận HTTP ${HOME_CODE}"
fi

# 2. HTTP -> HTTPS redirect (1 hop 301/308)
HTTP_HDR="${TMP_DIR}/http.hdr"
HTTP_BODY="${TMP_DIR}/http.body"
HTTP_CODE="$(fetch_url "http://${APEX_HOST}/" "$HTTP_HDR" "$HTTP_BODY")"
HTTP_LOC="$(get_header_value "$HTTP_HDR" "location")"
if { [ "$HTTP_CODE" = "301" ] || [ "$HTTP_CODE" = "308" ]; } && [[ "$HTTP_LOC" == "https://${APEX_HOST}"* ]]; then
  record_pass "Chuyển hướng HTTP → HTTPS" "HTTP ${HTTP_CODE} → ${HTTP_LOC}"
else
  record_fail "Chuyển hướng HTTP → HTTPS" "kỳ vọng 301/308 sang https://${APEX_HOST}, nhận HTTP ${HTTP_CODE} (Location: ${HTTP_LOC:-trống})"
fi

# 3. www -> apex redirect (single hop 301/308)
WWW_HDR="${TMP_DIR}/www.hdr"
WWW_BODY="${TMP_DIR}/www.body"
WWW_CODE="$(fetch_url "https://www.${APEX_HOST}/" "$WWW_HDR" "$WWW_BODY")"
WWW_LOC="$(get_header_value "$WWW_HDR" "location")"
if { [ "$WWW_CODE" = "301" ] || [ "$WWW_CODE" = "308" ]; } && [[ "$WWW_LOC" == "https://${APEX_HOST}"* ]] && [[ "$WWW_LOC" != *"www.${APEX_HOST}"* ]]; then
  record_pass "Chuyển hướng www → apex (1 bước)" "HTTP ${WWW_CODE} → ${WWW_LOC}"
else
  record_fail "Chuyển hướng www → apex (1 bước)" "kỳ vọng 301/308 sang https://${APEX_HOST}/, nhận HTTP ${WWW_CODE} (Location: ${WWW_LOC:-trống})"
fi

# 4. /api/health -> 200 + db ok
HEALTH_HDR="${TMP_DIR}/health.hdr"
HEALTH_BODY="${TMP_DIR}/health.body"
HEALTH_CODE="$(fetch_url "${BASE_URL}/api/health" "$HEALTH_HDR" "$HEALTH_BODY")"
HEALTH_TEXT="$(tr -d '\r' < "$HEALTH_BODY" 2>/dev/null || true)"
if [ "$HEALTH_CODE" = "200" ] && grep -Eq '"status"[[:space:]]*:[[:space:]]*"ok"' <<< "$HEALTH_TEXT" && grep -Eq '"db"[[:space:]]*:[[:space:]]*"ok"' <<< "$HEALTH_TEXT"; then
  record_pass "Sức khỏe hệ thống (/api/health)" "HTTP 200, status=ok, db=ok"
else
  record_fail "Sức khỏe hệ thống (/api/health)" "kỳ vọng HTTP 200 với status=ok và db=ok, nhận HTTP ${HEALTH_CODE}"
fi

# 5. /robots.txt matches mode (--expect-indexing / --expect-noindex)
ROBOTS_HDR="${TMP_DIR}/robots.hdr"
ROBOTS_BODY="${TMP_DIR}/robots.body"
ROBOTS_CODE="$(fetch_url "${BASE_URL}/robots.txt" "$ROBOTS_HDR" "$ROBOTS_BODY")"
ROBOTS_TEXT="$(tr -d '\r' < "$ROBOTS_BODY" 2>/dev/null || true)"

if [ "$ROBOTS_CODE" != "200" ]; then
  record_fail "Tệp /robots.txt (${ROBOTS_MODE})" "kỳ vọng HTTP 200, nhận HTTP ${ROBOTS_CODE}"
elif [ "$ROBOTS_MODE" = "indexing" ]; then
  has_allow=0
  has_sitemap=0
  has_block_all=0
  grep -Eiq '^allow:[[:space:]]*/[[:space:]]*$' <<< "$ROBOTS_TEXT" && has_allow=1
  grep -Eiq '^sitemap:[[:space:]]*https?://' <<< "$ROBOTS_TEXT" && has_sitemap=1
  grep -Eiq '^disallow:[[:space:]]*/[[:space:]]*$' <<< "$ROBOTS_TEXT" && has_block_all=1

  if [ "$has_allow" -eq 1 ] && [ "$has_sitemap" -eq 1 ] && [ "$has_block_all" -eq 0 ]; then
    record_pass "Tệp /robots.txt (indexing)" "HTTP 200, cho phép Allow: / và khai báo Sitemap"
  else
    record_fail "Tệp /robots.txt (indexing)" "chưa khớp chế độ indexing (allow=${has_allow}, sitemap=${has_sitemap}, disallow_all=${has_block_all})"
  fi
else
  has_block_all=0
  has_sitemap=0
  grep -Eiq '^disallow:[[:space:]]*/[[:space:]]*$' <<< "$ROBOTS_TEXT" && has_block_all=1
  grep -Eiq '^sitemap:' <<< "$ROBOTS_TEXT" && has_sitemap=1

  if [ "$has_block_all" -eq 1 ] && [ "$has_sitemap" -eq 0 ]; then
    record_pass "Tệp /robots.txt (noindex)" "HTTP 200, đang chặn Disallow: / và ẩn Sitemap"
  else
    record_fail "Tệp /robots.txt (noindex)" "chưa khớp chế độ noindex (disallow_all=${has_block_all}, sitemap=${has_sitemap})"
  fi
fi

# 5b. X-Robots-Tag header on homepage matches mode (--expect-indexing / --expect-noindex)
H_X_ROBOTS="$(get_header_value "$HOME_HDR" "x-robots-tag" | tr '[:upper:]' '[:lower:]')"
if [ "$ROBOTS_MODE" = "indexing" ]; then
  if [[ "$H_X_ROBOTS" == *"noindex"* ]]; then
    record_fail "Header X-Robots-Tag (indexing)" "không được chứa noindex ở chế độ indexing (nhận: ${H_X_ROBOTS})"
  else
    record_pass "Header X-Robots-Tag (indexing)" "cho phép lập chỉ mục (${H_X_ROBOTS:-không đặt X-Robots-Tag})"
  fi
else
  if [[ "$H_X_ROBOTS" == *"noindex"* ]] && [[ "$H_X_ROBOTS" == *"nofollow"* ]]; then
    record_pass "Header X-Robots-Tag (noindex)" "đang chặn lập chỉ mục (${H_X_ROBOTS})"
  else
    record_fail "Header X-Robots-Tag (noindex)" "kỳ vọng chứa 'noindex' và 'nofollow', nhận '${H_X_ROBOTS:-thiếu}'"
  fi
fi

# 6. /sitemap.xml (required 200 with URLs when indexing; 404 or empty urlset when noindex) + extract one course page URL
SITEMAP_HDR="${TMP_DIR}/sitemap.hdr"
SITEMAP_BODY="${TMP_DIR}/sitemap.body"
SITEMAP_CODE="$(fetch_url "${BASE_URL}/sitemap.xml" "$SITEMAP_HDR" "$SITEMAP_BODY")"
SITEMAP_TEXT="$(tr -d '\r' < "$SITEMAP_BODY" 2>/dev/null || true)"
SITEMAP_VALID=0
SITEMAP_LOC_COUNT=0
if [ "$SITEMAP_CODE" = "200" ] && grep -q '<urlset' <<< "$SITEMAP_TEXT"; then
  SITEMAP_VALID=1
  SITEMAP_LOC_COUNT="$({ grep -Eo '<loc>[^<]+</loc>' <<< "$SITEMAP_TEXT" || true; } | wc -l | tr -d '\r[:space:]')"
fi

if [ "$ROBOTS_MODE" = "indexing" ]; then
  if [ "$SITEMAP_VALID" -eq 1 ] && [ "$SITEMAP_LOC_COUNT" -gt 0 ]; then
    record_pass "Sơ đồ trang (/sitemap.xml)" "HTTP 200, định dạng XML urlset hợp lệ (${SITEMAP_LOC_COUNT} URL)"
  else
    record_fail "Sơ đồ trang (/sitemap.xml)" "kỳ vọng HTTP 200 với XML <urlset> có URL, nhận HTTP ${SITEMAP_CODE} (${SITEMAP_LOC_COUNT} URL)"
  fi
else
  if [ "$SITEMAP_CODE" = "404" ]; then
    record_pass "Sơ đồ trang (/sitemap.xml)" "HTTP 404 (đã ẩn sitemap ở chế độ noindex)"
  elif [ "$SITEMAP_VALID" -eq 1 ] && [ "$SITEMAP_LOC_COUNT" -eq 0 ]; then
    record_pass "Sơ đồ trang (/sitemap.xml)" "HTTP 200, sitemap rỗng (0 URL) ở chế độ noindex"
  else
    record_fail "Sơ đồ trang (/sitemap.xml)" "chế độ noindex yêu cầu 404 hoặc sitemap rỗng (0 URL), nhận HTTP ${SITEMAP_CODE} (${SITEMAP_LOC_COUNT} URL)"
  fi
fi

# 7. Security headers matching Caddyfile (X-Content-Type-Options, Referrer-Policy, X-Frame-Options)
H_CTO="$(get_header_value "$HOME_HDR" "x-content-type-options" | tr '[:upper:]' '[:lower:]')"
H_REF="$(get_header_value "$HOME_HDR" "referrer-policy" | tr '[:upper:]' '[:lower:]')"
H_XFO="$(get_header_value "$HOME_HDR" "x-frame-options" | tr '[:upper:]' '[:lower:]')"

declare -a HDR_ISSUES=()
[ "$H_CTO" != "nosniff" ] && HDR_ISSUES+=("X-Content-Type-Options=${H_CTO:-thiếu}")
[ "$H_REF" != "strict-origin-when-cross-origin" ] && HDR_ISSUES+=("Referrer-Policy=${H_REF:-thiếu}")
[ "$H_XFO" != "sameorigin" ] && HDR_ISSUES+=("X-Frame-Options=${H_XFO:-thiếu}")

if [ "${#HDR_ISSUES[@]}" -eq 0 ]; then
  record_pass "Header bảo mật (theo Caddyfile)" "đủ X-Content-Type-Options, Referrer-Policy, X-Frame-Options"
else
  record_fail "Header bảo mật (theo Caddyfile)" "thiếu/sai: ${HDR_ISSUES[*]}"
fi

# 8. /admin/login -> 200
ADMIN_HDR="${TMP_DIR}/admin.hdr"
ADMIN_BODY="${TMP_DIR}/admin.body"
ADMIN_CODE="$(fetch_url "${BASE_URL}/admin/login" "$ADMIN_HDR" "$ADMIN_BODY")"
if [ "$ADMIN_CODE" = "200" ]; then
  record_pass "Trang đăng nhập quản trị (/admin/login)" "HTTP 200 OK"
else
  record_fail "Trang đăng nhập quản trị (/admin/login)" "kỳ vọng HTTP 200, nhận HTTP ${ADMIN_CODE}"
fi

# 9. One course detail page from sitemap -> 200
COURSE_URL=""
if [ "$SITEMAP_VALID" -eq 1 ]; then
  COURSE_URL="$(printf '%s' "$SITEMAP_TEXT" | grep -Eo '<loc>[^<]+/courses/[^/<]+/?</loc>' | head -n 1 | sed -E 's#^<loc>##; s#</loc>$##' || true)"
fi

if [ -n "$COURSE_URL" ]; then
  # If sitemap <loc> uses another origin while testing a staging/local base URL, check path on BASE_URL
  COURSE_CHECK_URL="$COURSE_URL"
  if [[ "$COURSE_URL" != "${BASE_URL}/"* ]] && [[ "$COURSE_URL" =~ ^https?://[^/]+(/courses/[^/<]+/?)$ ]]; then
    COURSE_CHECK_URL="${BASE_URL}${BASH_REMATCH[1]}"
  fi
  COURSE_HDR="${TMP_DIR}/course.hdr"
  COURSE_BODY="${TMP_DIR}/course.body"
  COURSE_CODE="$(fetch_url "$COURSE_CHECK_URL" "$COURSE_HDR" "$COURSE_BODY")"
  if [ "$COURSE_CODE" = "200" ]; then
    record_pass "Trang khóa học từ sitemap" "HTTP 200 (${COURSE_CHECK_URL})"
  else
    record_fail "Trang khóa học từ sitemap" "kỳ vọng HTTP 200 cho ${COURSE_CHECK_URL}, nhận HTTP ${COURSE_CODE}"
  fi
elif [ "$ROBOTS_MODE" = "indexing" ]; then
  record_fail "Trang khóa học từ sitemap" "không tìm thấy đường dẫn /courses/{slug}/ nào trong /sitemap.xml"
else
  # Fallback in noindex mode when sitemap wasn't populated
  COURSES_HDR="${TMP_DIR}/courses.hdr"
  COURSES_BODY="${TMP_DIR}/courses.body"
  COURSES_CODE="$(fetch_url "${BASE_URL}/courses/" "$COURSES_HDR" "$COURSES_BODY")"
  if [ "$COURSES_CODE" = "200" ]; then
    record_pass "Trang khóa học (/courses/)" "HTTP 200 OK (dự phòng ở chế độ noindex)"
  else
    record_fail "Trang khóa học (/courses/)" "kỳ vọng HTTP 200, nhận HTTP ${COURSES_CODE}"
  fi
fi

# 10. Non-existent page returns genuine HTTP 404
NOTFOUND_HDR="${TMP_DIR}/404.hdr"
NOTFOUND_BODY="${TMP_DIR}/404.body"
NOTFOUND_CODE="$(fetch_url "${BASE_URL}/khong-ton-tai-bay-smoke-404/" "$NOTFOUND_HDR" "$NOTFOUND_BODY")"
if [ "$NOTFOUND_CODE" = "404" ]; then
  record_pass "Trang không tồn tại (404 thật)" "HTTP 404 Not Found"
else
  record_fail "Trang không tồn tại (404 thật)" "kỳ vọng HTTP 404, nhận HTTP ${NOTFOUND_CODE}"
fi

# Print Vietnamese summary table
printf '\n========================================================================\n'
printf '  BAY ACADEMY 2.0 — KIỂM TRA NHANH SAU TRIỂN KHAI (SMOKE TEST)\n'
printf '  Đích: %s | Chế độ robots: %s\n' "$BASE_URL" "$ROBOTS_MODE"
printf '========================================================================\n'
printf '%-10s | %-40s | %s\n' "TRẠNG THÁI" "HẠNG MỤC" "CHI TIẾT"
printf '%-10s-+-%-40s-+-%s\n' "----------" "----------------------------------------" "----------------------------------------"

for ((i = 0; i < ${#ROW_STATUS[@]}; i++)); do
  printf '%-10s | %-40s | %s\n' "${ROW_STATUS[$i]}" "${ROW_ITEM[$i]}" "${ROW_DETAIL[$i]}"
done

printf '========================================================================\n'
printf 'TỔNG KẾT: ĐẠT: %d | CHƯA ĐẠT: %d\n' "$PASS_COUNT" "$FAIL_COUNT"
if [ "$FAIL_COUNT" -eq 0 ]; then
  printf 'KẾT QUẢ: ĐẠT — Website phản hồi đúng trên tất cả kiểm tra.\n\n'
  exit 0
else
  printf 'KẾT QUẢ: CHƯA ĐẠT — Có %d hạng mục cần kiểm tra lại.\n\n' "$FAIL_COUNT"
  exit 1
fi
