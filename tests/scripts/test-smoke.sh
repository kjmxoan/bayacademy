#!/usr/bin/env bash
set -euo pipefail

# Automated verification for deploy/smoke.sh (E8-04).
# Uses a stubbed curl so all HTTP, HTTPS, www->apex, Caddy security headers,
# robots.txt modes, sitemap course lookup, /admin/login, and 404 paths are tested without network.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SMOKE_SCRIPT="${ROOT_DIR}/deploy/smoke.sh"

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

create_curl_stub() {
  local dir="$1"
  mkdir -p "${dir}/bin"
  cat > "${dir}/bin/curl" <<'CURL_STUB'
#!/usr/bin/env bash
set -euo pipefail

hdr_file=""
out_file=""
url=""

while [ $# -gt 0 ]; do
  case "$1" in
    -D)
      hdr_file="$2"
      shift 2
      ;;
    -o)
      out_file="$2"
      shift 2
      ;;
    -w|--max-time)
      shift 2
      ;;
    -s|-S|-sS|-L|-I)
      shift
      ;;
    *)
      url="$1"
      shift
      ;;
  esac
done

code="200"
headers=$'HTTP/2 200\r\n'
body=""

case "$url" in
  "http://bayacademy.com.vn/")
    code="${STUB_HTTP_CODE:-301}"
    headers=$'HTTP/1.1 301 Moved Permanently\r\nLocation: https://bayacademy.com.vn/\r\n'
    ;;
  "https://www.bayacademy.com.vn/")
    code="${STUB_WWW_CODE:-301}"
    loc="${STUB_WWW_LOC:-https://bayacademy.com.vn/}"
    headers="$(printf 'HTTP/2 %s\r\nLocation: %s\r\n' "$code" "$loc")"
    ;;
  "https://bayacademy.com.vn/")
    code="${STUB_HOME_CODE:-200}"
    if [ "${STUB_MISSING_HEADERS:-0}" = "1" ]; then
      headers=$'HTTP/2 200\r\nContent-Type: text/html\r\n'
    else
      headers=$'HTTP/2 200\r\nContent-Type: text/html\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: strict-origin-when-cross-origin\r\nX-Frame-Options: SAMEORIGIN\r\n'
    fi
    x_robots_val="${STUB_X_ROBOTS_TAG-__DEFAULT__}"
    if [ "$x_robots_val" = "__DEFAULT__" ]; then
      if [ "${STUB_ROBOTS_MODE:-indexing}" = "noindex" ]; then
        x_robots_val="noindex, nofollow"
      else
        x_robots_val=""
      fi
    fi
    if [ -n "$x_robots_val" ]; then
      headers="${headers}"$(printf 'X-Robots-Tag: %s\r\n' "$x_robots_val")
    fi
    body="<html><body>BAY Academy</body></html>"
    ;;
  "https://bayacademy.com.vn/api/health")
    if [ "${STUB_HEALTH_FAIL:-0}" = "1" ]; then
      code="503"
      body='{"status":"error","db":"error"}'
    else
      code="200"
      body='{"status":"ok","db":"ok","version":"abc1234","sha":"0123456789abcdef0123456789abcdef01234567"}'
    fi
    ;;
  "https://bayacademy.com.vn/robots.txt")
    code="200"
    if [ "${STUB_ROBOTS_MODE:-indexing}" = "indexing" ]; then
      body=$'User-Agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api\nDisallow: /preview\n\nSitemap: https://bayacademy.com.vn/sitemap.xml\n'
    else
      body=$'User-Agent: *\nDisallow: /\n'
    fi
    ;;
  "https://bayacademy.com.vn/sitemap.xml")
    code="${STUB_SITEMAP_CODE:-200}"
    sitemap_mode="${STUB_SITEMAP_MODE:-}"
    if [ -z "$sitemap_mode" ]; then
      if [ "${STUB_SITEMAP_EMPTY:-0}" = "1" ]; then
        sitemap_mode="no-course"
      elif [ "${STUB_ROBOTS_MODE:-indexing}" = "noindex" ]; then
        sitemap_mode="empty"
      else
        sitemap_mode="full"
      fi
    fi
    case "$sitemap_mode" in
      empty)
        body='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>'
        ;;
      no-course)
        body='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://bayacademy.com.vn/</loc></url></urlset>'
        ;;
      404)
        code="404"
        body="Not Found"
        ;;
      *)
        body='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://bayacademy.com.vn/</loc></url><url><loc>https://bayacademy.com.vn/courses/chung-chi-uav-hang-a/</loc></url></urlset>'
        ;;
    esac
    ;;
  "https://bayacademy.com.vn/courses/chung-chi-uav-hang-a/")
    code="${STUB_COURSE_CODE:-200}"
    body="<html><body>Chứng chỉ UAV Hạng A</body></html>"
    ;;
  "https://bayacademy.com.vn/courses/")
    code="200"
    body="<html><body>Danh sách khóa học</body></html>"
    ;;
  "https://bayacademy.com.vn/admin/login")
    code="${STUB_ADMIN_CODE:-200}"
    body="<html><body>Đăng nhập quản trị</body></html>"
    ;;
  "https://bayacademy.com.vn/khong-ton-tai-bay-smoke-404/")
    code="${STUB_404_CODE:-404}"
    body="<html><body>404</body></html>"
    ;;
  *)
    code="404"
    body="Not Found"
    ;;
esac

[ -n "$hdr_file" ] && printf '%s' "$headers" > "$hdr_file"
[ -n "$out_file" ] && printf '%s' "$body" > "$out_file"
printf '%s' "$code"
CURL_STUB
  chmod +x "${dir}/bin/curl"
}

stub_dir="${TMP_ROOT}/stub"
create_curl_stub "$stub_dir"

# Test 1: Happy path with --expect-indexing (all 10 checks pass)
t1_rc=0
t1_out="$(
  PATH="${stub_dir}/bin:${PATH}" \
    STUB_ROBOTS_MODE="indexing" \
    bash "$SMOKE_SCRIPT" https://bayacademy.com.vn --expect-indexing 2>&1
)" || t1_rc=$?
assert_eq "$t1_rc" "0" "t1-indexing-exit-0"
assert_contains "$t1_out" "Header X-Robots-Tag (indexing)" "t1-x-robots-indexing"
assert_contains "$t1_out" "KẾT QUẢ: ĐẠT" "t1-pass"
assert_contains "$t1_out" "CHƯA ĐẠT: 0" "t1-zero-fail"
assert_contains "$t1_out" "chung-chi-uav-hang-a" "t1-checked-course"
pass "smoke.sh --expect-indexing passes all 11 production checks"

# Test 2: Happy path with --expect-noindex (empty sitemap + X-Robots-Tag: noindex, nofollow)
t2_rc=0
t2_out="$(
  PATH="${stub_dir}/bin:${PATH}" \
    STUB_ROBOTS_MODE="noindex" \
    bash "$SMOKE_SCRIPT" https://bayacademy.com.vn --expect-noindex 2>&1
)" || t2_rc=$?
assert_eq "$t2_rc" "0" "t2-noindex-exit-0"
assert_contains "$t2_out" "Tệp /robots.txt (noindex)" "t2-noindex-label"
assert_contains "$t2_out" "Header X-Robots-Tag (noindex)" "t2-x-robots-noindex"
assert_contains "$t2_out" "sitemap rỗng (0 URL)" "t2-empty-sitemap"
assert_contains "$t2_out" "KẾT QUẢ: ĐẠT" "t2-pass"

# Also passes when /sitemap.xml returns 404 in noindex mode
t2b_rc=0
t2b_out="$(
  PATH="${stub_dir}/bin:${PATH}" \
    STUB_ROBOTS_MODE="noindex" \
    STUB_SITEMAP_MODE="404" \
    bash "$SMOKE_SCRIPT" https://bayacademy.com.vn --expect-noindex 2>&1
)" || t2b_rc=$?
assert_eq "$t2b_rc" "0" "t2b-noindex-404-sitemap-exit-0"
assert_contains "$t2b_out" "HTTP 404 (đã ẩn sitemap ở chế độ noindex)" "t2b-404-sitemap-msg"
pass "smoke.sh --expect-noindex passes staging/pre-launch checks (X-Robots-Tag + empty or 404 sitemap)"

# Test 3: robots.txt, X-Robots-Tag, and sitemap mode mismatches fail both directions
t3a_rc=0
t3a_out="$(
  PATH="${stub_dir}/bin:${PATH}" \
    STUB_ROBOTS_MODE="noindex" \
    bash "$SMOKE_SCRIPT" https://bayacademy.com.vn --expect-indexing 2>&1
)" || t3a_rc=$?
assert_eq "$t3a_rc" "1" "t3a-mismatch-exit-1"
assert_contains "$t3a_out" "chưa khớp chế độ indexing" "t3a-msg"
assert_contains "$t3a_out" "không được chứa noindex ở chế độ indexing" "t3a-x-robots-fail"

t3b_rc=0
t3b_out="$(
  PATH="${stub_dir}/bin:${PATH}" \
    STUB_ROBOTS_MODE="indexing" \
    bash "$SMOKE_SCRIPT" https://bayacademy.com.vn --expect-noindex 2>&1
)" || t3b_rc=$?
assert_eq "$t3b_rc" "1" "t3b-mismatch-exit-1"
assert_contains "$t3b_out" "chưa khớp chế độ noindex" "t3b-msg"
assert_contains "$t3b_out" "kỳ vọng chứa 'noindex' và 'nofollow'" "t3b-x-robots-missing"
assert_contains "$t3b_out" "chế độ noindex yêu cầu 404 hoặc sitemap rỗng" "t3b-sitemap-not-empty"

# Test 3c: Staging with valid robots.txt + empty sitemap STILL fails if X-Robots-Tag header is missing
t3c_rc=0
t3c_out="$(
  PATH="${stub_dir}/bin:${PATH}" \
    STUB_ROBOTS_MODE="noindex" \
    STUB_X_ROBOTS_TAG="" \
    bash "$SMOKE_SCRIPT" https://bayacademy.com.vn --expect-noindex 2>&1
)" || t3c_rc=$?
assert_eq "$t3c_rc" "1" "t3c-missing-x-robots-fails"
assert_contains "$t3c_out" "kỳ vọng chứa 'noindex' và 'nofollow'" "t3c-missing-x-robots-msg"
pass "smoke.sh rejects robots.txt, X-Robots-Tag, and sitemap mismatches in both modes"

# Test 4: Missing security headers, soft-404 (200), bad www redirect, and unhealthy /api/health all fail
t4_rc=0
t4_out="$(
  PATH="${stub_dir}/bin:${PATH}" \
    STUB_ROBOTS_MODE="indexing" \
    STUB_MISSING_HEADERS=1 \
    STUB_404_CODE=200 \
    STUB_WWW_LOC="https://www.bayacademy.com.vn/loop" \
    STUB_HEALTH_FAIL=1 \
    STUB_SITEMAP_EMPTY=1 \
    bash "$SMOKE_SCRIPT" https://bayacademy.com.vn --expect-indexing 2>&1
)" || t4_rc=$?
assert_eq "$t4_rc" "1" "t4-failures-exit-1"
assert_contains "$t4_out" "X-Content-Type-Options=thiếu" "t4-headers"
assert_contains "$t4_out" "kỳ vọng HTTP 404, nhận HTTP 200" "t4-soft-404"
assert_contains "$t4_out" "Chuyển hướng www → apex" "t4-www-loop"
assert_contains "$t4_out" "kỳ vọng HTTP 200 với status=ok và db=ok" "t4-health"
assert_contains "$t4_out" "không tìm thấy đường dẫn /courses/" "t4-no-course"
pass "smoke.sh catches missing security headers, soft-404, www redirect loop, unhealthy DB, and empty course sitemap"

printf '\nAll %d smoke script tests passed!\n' "$PASS_COUNT"
