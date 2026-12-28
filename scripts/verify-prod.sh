#!/usr/bin/env bash
set -euo pipefail

UNAUTH_ONLY=0
BASE_URL=""

usage() {
	echo "Usage: bash scripts/verify-prod.sh [--unauth-only] <BASE_URL>"
	echo "Example: bash scripts/verify-prod.sh https://app.yourdomain.com"
	exit 1
}

for arg in "$@"; do
	case "$arg" in
		--unauth-only)
			UNAUTH_ONLY=1
			;;
		-h|--help)
			usage
			;;
		*)
			if [[ -z "$BASE_URL" ]]; then
				BASE_URL="${arg%/}"
			else
				usage
			fi
			;;
	esac
done

if [[ -z "$BASE_URL" ]]; then
	usage
fi

for cmd in curl jq; do
	if ! command -v "$cmd" >/dev/null 2>&1; then
		echo "FAIL: required command '$cmd' is not installed."
		exit 1
	fi
done

TMPDIR_WORK="$(mktemp -d)"
cleanup() {
	rm -rf "$TMPDIR_WORK"
}
trap cleanup EXIT

PASS_COUNT=0
FAIL_COUNT=0
DUMMY_UUID="00000000-0000-4000-8000-000000000000"

pass() {
	PASS_COUNT=$((PASS_COUNT + 1))
	echo "PASS: $1"
}

fail() {
	FAIL_COUNT=$((FAIL_COUNT + 1))
	echo "FAIL: $1"
}

header_value() {
	local file="$1"
	local name="$2"
	awk -v target="$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]')" '
		BEGIN { FS=": " }
		{
			key = tolower($1)
			if (key == target) {
				sub(/^[^:]+:[[:space:]]*/, "")
				sub(/\r$/, "")
				val = $0
			}
		}
		END { print val }
	' "$file"
}

assert_status() {
	local label="$1"
	local expected="$2"
	local actual="$3"
	if [[ "$actual" == "$expected" ]]; then
		pass "$label (HTTP $actual)"
	else
		fail "$label (expected HTTP $expected, got HTTP $actual)"
	fi
}

assert_no_store() {
	local label="$1"
	local hdr_file="$2"
	local cc
	cc="$(header_value "$hdr_file" "Cache-Control")"
	if printf '%s' "$cc" | grep -iq "no-store"; then
		pass "$label Cache-Control contains no-store"
	else
		fail "$label Cache-Control missing no-store (got: '$cc')"
	fi
}

assert_header_contains() {
	local label="$1"
	local hdr_file="$2"
	local header="$3"
	local needle="$4"
	local value
	value="$(header_value "$hdr_file" "$header")"
	if printf '%s' "$value" | grep -iqF "$needle"; then
		pass "$label ($header contains '$needle')"
	else
		fail "$label ($header missing '$needle'; got: '$value')"
	fi
}

assert_no_forbidden_keys() {
	local label="$1"
	local body_file="$2"
	local forbidden_found
	forbidden_found="$(jq -r '
		[paths(scalars) | .[-1] | strings]
		| map(select(. == "userId" or . == "r2ObjectKey" or . == "syllabusKey"))
		| unique
		| join(",")
	' "$body_file" 2>/dev/null || echo "PARSE_ERROR")"
	if [[ -z "$forbidden_found" ]]; then
		pass "$label omits userId/r2ObjectKey/syllabusKey"
	else
		fail "$label leaked forbidden keys: $forbidden_found"
	fi
}

echo "==> Target: $BASE_URL"
echo ""
echo "--- 1. Health & Security Headers ---"

HEALTH_HDR="$TMPDIR_WORK/health.hdr"
HEALTH_BODY="$TMPDIR_WORK/health.body"
HEALTH_CODE="$(curl -sS -D "$HEALTH_HDR" -o "$HEALTH_BODY" -w "%{http_code}" "$BASE_URL/api/health")"
assert_status "GET /api/health" "200" "$HEALTH_CODE"
assert_no_store "GET /api/health" "$HEALTH_HDR"

PAGE_HDR="$TMPDIR_WORK/page.hdr"
curl -sS -I -o "$PAGE_HDR" "$BASE_URL/"
assert_header_contains "Security header" "$PAGE_HDR" "X-Frame-Options" "DENY"
assert_header_contains "Security header" "$PAGE_HDR" "X-Content-Type-Options" "nosniff"
assert_header_contains "Security header" "$PAGE_HDR" "Referrer-Policy" "strict-origin-when-cross-origin"
assert_header_contains "Security header" "$PAGE_HDR" "Permissions-Policy" "camera=()"
assert_header_contains "Security header" "$PAGE_HDR" "Strict-Transport-Security" "max-age=63072000"
assert_header_contains "CSP" "$PAGE_HDR" "Content-Security-Policy" "default-src 'self'"
assert_header_contains "CSP" "$PAGE_HDR" "Content-Security-Policy" "frame-ancestors 'none'"
assert_header_contains "CSP" "$PAGE_HDR" "Content-Security-Policy" "object-src 'none'"
assert_header_contains "CSP" "$PAGE_HDR" "Content-Security-Policy" "r2.cloudflarestorage.com"

echo ""
echo "--- 2. Unauthenticated 401 Sweep ---"

check_unauth() {
	local method="$1"
	local path="$2"
	local hdr="$TMPDIR_WORK/unauth.hdr"
	local body="$TMPDIR_WORK/unauth.body"
	local code
	if [[ "$method" == "GET" || "$method" == "DELETE" ]]; then
		code="$(curl -sS -X "$method" -D "$hdr" -o "$body" -w "%{http_code}" "$BASE_URL$path")"
	else
		code="$(curl -sS -X "$method" -H "Content-Type: application/json" -d '{}' -D "$hdr" -o "$body" -w "%{http_code}" "$BASE_URL$path")"
	fi
	assert_status "Unauth $method $path" "401" "$code"
	assert_no_store "Unauth $method $path" "$hdr"
}

check_unauth "GET" "/api/auth/me"
check_unauth "PATCH" "/api/profile/handle"
check_unauth "PATCH" "/api/profile/mood"
check_unauth "PATCH" "/api/profile/theme"
check_unauth "GET" "/api/courses"
check_unauth "POST" "/api/courses"
check_unauth "PATCH" "/api/courses/$DUMMY_UUID"
check_unauth "DELETE" "/api/courses/$DUMMY_UUID"
check_unauth "GET" "/api/deadlines"
check_unauth "GET" "/api/calendar/export.ics"
check_unauth "GET" "/api/calendar/feed/meta"
check_unauth "POST" "/api/calendar/feed"
check_unauth "DELETE" "/api/calendar/feed"
check_unauth "POST" "/api/deadlines"
check_unauth "PATCH" "/api/deadlines/$DUMMY_UUID"
check_unauth "DELETE" "/api/deadlines/$DUMMY_UUID"
check_unauth "POST" "/api/deadlines/batch"
check_unauth "POST" "/api/syllabi/presign"
check_unauth "GET" "/api/syllabi/$DUMMY_UUID"
check_unauth "POST" "/api/syllabi/$DUMMY_UUID/parse"
check_unauth "GET" "/api/tracks"
check_unauth "POST" "/api/tracks/presign"
check_unauth "POST" "/api/tracks/$DUMMY_UUID/complete"
check_unauth "GET" "/api/tracks/$DUMMY_UUID/stream"
check_unauth "PATCH" "/api/tracks/$DUMMY_UUID"
check_unauth "DELETE" "/api/tracks/$DUMMY_UUID"

echo ""
echo "--- 3. Dev-only Upload Route Lock-out ---"

UPLOAD_HDR="$TMPDIR_WORK/upload.hdr"
UPLOAD_BODY="$TMPDIR_WORK/upload.body"
UPLOAD_CODE="$(curl -sS -X PUT -H "Content-Type: application/pdf" --data-binary "%PDF-1.7" -D "$UPLOAD_HDR" -o "$UPLOAD_BODY" -w "%{http_code}" "$BASE_URL/api/syllabi/$DUMMY_UUID/upload")"
assert_status "PUT /api/syllabi/:jobId/upload blocked in prod" "404" "$UPLOAD_CODE"
assert_no_store "PUT /api/syllabi/:jobId/upload" "$UPLOAD_HDR"

TRACK_UPLOAD_HDR="$TMPDIR_WORK/track_upload.hdr"
TRACK_UPLOAD_BODY="$TMPDIR_WORK/track_upload.body"
TRACK_UPLOAD_CODE="$(curl -sS -X PUT -H "Content-Type: audio/mpeg" --data-binary "ID3" -D "$TRACK_UPLOAD_HDR" -o "$TRACK_UPLOAD_BODY" -w "%{http_code}" "$BASE_URL/api/tracks/$DUMMY_UUID/upload")"
assert_status "PUT /api/tracks/:trackId/upload blocked in prod" "404" "$TRACK_UPLOAD_CODE"
assert_no_store "PUT /api/tracks/:trackId/upload" "$TRACK_UPLOAD_HDR"

FEED_BAD_HDR="$TMPDIR_WORK/feed_bad.hdr"
FEED_BAD_CODE="$(curl -sS -D "$FEED_BAD_HDR" -o /dev/null -w "%{http_code}" "$BASE_URL/api/calendar/feed/invalid-token.ics")"
assert_status "GET /api/calendar/feed/invalid-token.ics returns 404" "404" "$FEED_BAD_CODE"
assert_no_store "GET /api/calendar/feed/invalid-token.ics" "$FEED_BAD_HDR"

if [[ "$UNAUTH_ONLY" -eq 1 ]]; then
	echo ""
	echo "==> --unauth-only set; skipping interactive OTP, IDOR, and 429 stages."
	echo "==> Summary: $PASS_COUNT passed, $FAIL_COUNT failed"
	[[ "$FAIL_COUNT" -eq 0 ]]
	exit $?
fi

authenticate_user() {
	local label="$1"
	local jar="$2"
	local hdr="$TMPDIR_WORK/${label}.verify.hdr"
	local body="$TMPDIR_WORK/${label}.verify.body"
	local email=""
	local otp=""

	echo ""
	read -r -p "Enter $label .edu email: " email
	local req_hdr="$TMPDIR_WORK/${label}.req.hdr"
	local req_body="$TMPDIR_WORK/${label}.req.body"
	local req_code
	req_code="$(curl -sS -X POST -H "Content-Type: application/json" -d "$(jq -nc --arg email "$email" '{email: $email}')" -D "$req_hdr" -o "$req_body" -w "%{http_code}" "$BASE_URL/api/auth/request")"
	assert_status "$label POST /api/auth/request" "200" "$req_code"
	assert_no_store "$label POST /api/auth/request" "$req_hdr"

	read -r -p "Enter 6-digit OTP emailed to $email: " otp
	local verify_code
	verify_code="$(curl -sS -c "$jar" -X POST -H "Content-Type: application/json" -d "$(jq -nc --arg email "$email" --arg code "$otp" '{email: $email, code: $code}')" -D "$hdr" -o "$body" -w "%{http_code}" "$BASE_URL/api/auth/verify")"
	assert_status "$label POST /api/auth/verify" "200" "$verify_code"
	assert_no_store "$label POST /api/auth/verify" "$hdr"

	local set_cookie
	set_cookie="$(header_value "$hdr" "Set-Cookie")"
	if printf '%s' "$set_cookie" | grep -q "__Host-duepod_session=" \
		&& printf '%s' "$set_cookie" | grep -iq "HttpOnly" \
		&& printf '%s' "$set_cookie" | grep -iq "Secure" \
		&& printf '%s' "$set_cookie" | grep -iq "SameSite=lax" \
		&& printf '%s' "$set_cookie" | grep -iq "Path=/" \
		&& ! printf '%s' "$set_cookie" | grep -iq "Domain="; then
		pass "$label __Host-duepod_session cookie flags verified"
	else
		fail "$label cookie flags invalid (Set-Cookie: '$set_cookie')"
	fi
}

echo ""
echo "--- 4. Interactive OTP Auth & Cookie Flags ---"
JAR_A="$TMPDIR_WORK/user_a.cookies"
JAR_B="$TMPDIR_WORK/user_b.cookies"
authenticate_user "UserA" "$JAR_A"
authenticate_user "UserB" "$JAR_B"

echo ""
echo "--- 5. Cross-User IDOR Isolation & DTO Leak Check ---"

COURSE_BODY="$TMPDIR_WORK/course_a.body"
COURSE_HDR="$TMPDIR_WORK/course_a.hdr"
COURSE_CODE="$(curl -sS -b "$JAR_A" -X POST -H "Content-Type: application/json" -d '{"code":"SEC 401","term":"Verify"}' -D "$COURSE_HDR" -o "$COURSE_BODY" -w "%{http_code}" "$BASE_URL/api/courses")"
assert_status "UserA POST /api/courses" "201" "$COURSE_CODE"
assert_no_store "UserA POST /api/courses" "$COURSE_HDR"
assert_no_forbidden_keys "UserA POST /api/courses" "$COURSE_BODY"
COURSE_ID="$(jq -r '.course.id // empty' "$COURSE_BODY")"

DEADLINE_BODY="$TMPDIR_WORK/deadline_a.body"
DEADLINE_HDR="$TMPDIR_WORK/deadline_a.hdr"
DEADLINE_CODE="$(curl -sS -b "$JAR_A" -X POST -H "Content-Type: application/json" -d "$(jq -nc --arg cid "$COURSE_ID" '{courseId: $cid, title: "IDOR Smoke", type: "quiz", dueAt: "2027-01-15T23:59:00.000Z", weightPct: 10}')" -D "$DEADLINE_HDR" -o "$DEADLINE_BODY" -w "%{http_code}" "$BASE_URL/api/deadlines")"
assert_status "UserA POST /api/deadlines" "201" "$DEADLINE_CODE"
assert_no_store "UserA POST /api/deadlines" "$DEADLINE_HDR"
assert_no_forbidden_keys "UserA POST /api/deadlines" "$DEADLINE_BODY"
DEADLINE_ID="$(jq -r '.deadline.id // empty' "$DEADLINE_BODY")"

PRESIGN_BODY="$TMPDIR_WORK/presign_a.body"
PRESIGN_HDR="$TMPDIR_WORK/presign_a.hdr"
PRESIGN_CODE="$(curl -sS -b "$JAR_A" -X POST -H "Content-Type: application/json" -d '{"filename":"smoke.pdf","contentType":"application/pdf","sizeBytes":1024}' -D "$PRESIGN_HDR" -o "$PRESIGN_BODY" -w "%{http_code}" "$BASE_URL/api/syllabi/presign")"
assert_status "UserA POST /api/syllabi/presign" "201" "$PRESIGN_CODE"
assert_no_store "UserA POST /api/syllabi/presign" "$PRESIGN_HDR"
assert_no_forbidden_keys "UserA POST /api/syllabi/presign" "$PRESIGN_BODY"
JOB_ID="$(jq -r '.jobId // empty' "$PRESIGN_BODY")"

if [[ -n "$COURSE_ID" ]]; then
	assert_status "IDOR UserB PATCH UserA course" "404" "$(curl -sS -b "$JAR_B" -X PATCH -H "Content-Type: application/json" -d '{"code":"PWNED"}' -o /dev/null -w "%{http_code}" "$BASE_URL/api/courses/$COURSE_ID")"
	assert_status "IDOR UserB DELETE UserA course" "404" "$(curl -sS -b "$JAR_B" -X DELETE -o /dev/null -w "%{http_code}" "$BASE_URL/api/courses/$COURSE_ID")"
fi

if [[ -n "$DEADLINE_ID" ]]; then
	assert_status "IDOR UserB PATCH UserA deadline" "404" "$(curl -sS -b "$JAR_B" -X PATCH -H "Content-Type: application/json" -d '{"status":"survived"}' -o /dev/null -w "%{http_code}" "$BASE_URL/api/deadlines/$DEADLINE_ID")"
	assert_status "IDOR UserB DELETE UserA deadline" "404" "$(curl -sS -b "$JAR_B" -X DELETE -o /dev/null -w "%{http_code}" "$BASE_URL/api/deadlines/$DEADLINE_ID")"
fi

if [[ -n "$JOB_ID" ]]; then
	assert_status "IDOR UserB GET UserA parse job" "404" "$(curl -sS -b "$JAR_B" -X GET -o /dev/null -w "%{http_code}" "$BASE_URL/api/syllabi/$JOB_ID")"
	assert_status "IDOR UserB POST UserA parse job" "404" "$(curl -sS -b "$JAR_B" -X POST -o /dev/null -w "%{http_code}" "$BASE_URL/api/syllabi/$JOB_ID/parse")"
fi

ICS_BAD_QUERY_HDR="$TMPDIR_WORK/ics_bad.hdr"
ICS_BAD_QUERY_CODE="$(curl -sS -b "$JAR_A" -D "$ICS_BAD_QUERY_HDR" -o /dev/null -w "%{http_code}" "$BASE_URL/api/calendar/export.ics?courseId=not-a-uuid")"
assert_status "UserA GET /api/calendar/export.ics invalid courseId" "400" "$ICS_BAD_QUERY_CODE"
assert_no_store "UserA GET /api/calendar/export.ics invalid courseId" "$ICS_BAD_QUERY_HDR"

ICS_A_HDR="$TMPDIR_WORK/ics_a.hdr"
ICS_A_BODY="$TMPDIR_WORK/ics_a.body"
ICS_A_CODE="$(curl -sS -b "$JAR_A" -D "$ICS_A_HDR" -o "$ICS_A_BODY" -w "%{http_code}" "$BASE_URL/api/calendar/export.ics")"
assert_status "UserA GET /api/calendar/export.ics" "200" "$ICS_A_CODE"
assert_no_store "UserA GET /api/calendar/export.ics" "$ICS_A_HDR"
assert_header_contains "ICS Content-Type" "$ICS_A_HDR" "Content-Type" "text/calendar"
assert_header_contains "ICS Content-Disposition" "$ICS_A_HDR" "Content-Disposition" "duepod-deadlines.ics"
assert_header_contains "ICS X-Content-Type-Options" "$ICS_A_HDR" "X-Content-Type-Options" "nosniff"
if grep -q "BEGIN:VCALENDAR" "$ICS_A_BODY" && grep -q "BEGIN:VEVENT" "$ICS_A_BODY" && grep -q "BEGIN:VALARM" "$ICS_A_BODY"; then
	pass "UserA ICS body contains VCALENDAR, VEVENT, and VALARM"
else
	fail "UserA ICS body missing expected calendar blocks"
fi
if ! grep -Eq "userId|r2ObjectKey|syllabusKey" "$ICS_A_BODY"; then
	pass "UserA ICS body omits internal keys"
else
	fail "UserA ICS body leaked internal key names"
fi

if [[ -n "$COURSE_ID" ]]; then
	ICS_IDOR_HDR="$TMPDIR_WORK/ics_idor.hdr"
	ICS_IDOR_CODE="$(curl -sS -b "$JAR_B" -D "$ICS_IDOR_HDR" -o /dev/null -w "%{http_code}" "$BASE_URL/api/calendar/export.ics?courseId=$COURSE_ID")"
	assert_status "IDOR UserB GET UserA calendar export" "404" "$ICS_IDOR_CODE"
	assert_no_store "IDOR UserB GET UserA calendar export" "$ICS_IDOR_HDR"
fi

ICS_B_BODY="$TMPDIR_WORK/ics_b.body"
ICS_B_CODE="$(curl -sS -b "$JAR_B" -o "$ICS_B_BODY" -w "%{http_code}" "$BASE_URL/api/calendar/export.ics")"
assert_status "UserB GET /api/calendar/export.ics" "200" "$ICS_B_CODE"
if [[ -n "$DEADLINE_ID" ]] && grep -q "deadline-${DEADLINE_ID}@duepod.app" "$ICS_B_BODY"; then
	fail "UserB ICS export leaked UserA deadline UID"
else
	pass "UserB ICS export isolates UserA deadlines"
fi

# Clean up User A's smoke test deadline and course.
if [[ -n "$DEADLINE_ID" ]]; then
	assert_status "Cleanup UserA DELETE deadline" "204" "$(curl -sS -b "$JAR_A" -X DELETE -o /dev/null -w "%{http_code}" "$BASE_URL/api/deadlines/$DEADLINE_ID")"
fi
if [[ -n "$COURSE_ID" ]]; then
	assert_status "Cleanup UserA DELETE course" "204" "$(curl -sS -b "$JAR_A" -X DELETE -o /dev/null -w "%{http_code}" "$BASE_URL/api/courses/$COURSE_ID")"
fi

echo ""
echo "--- 6. Rate-Limit 429 & Headers Check ---"
RL_EMAIL=""
read -r -p "Enter a dedicated .edu email to trigger 429 (or leave blank to skip): " RL_EMAIL
if [[ -n "$RL_EMAIL" ]]; then
	HIT_429=0
	for i in 1 2 3 4 5; do
		RL_HDR="$TMPDIR_WORK/rl_${i}.hdr"
		RL_CODE="$(curl -sS -X POST -H "Content-Type: application/json" -d "$(jq -nc --arg email "$RL_EMAIL" '{email: $email}')" -D "$RL_HDR" -o /dev/null -w "%{http_code}" "$BASE_URL/api/auth/request")"
		if [[ "$RL_CODE" == "429" ]]; then
			HIT_429=1
			pass "Rate limit triggered 429 on request #$i"
			assert_no_store "Rate limit 429" "$RL_HDR"
			for h in "Retry-After" "X-RateLimit-Limit" "X-RateLimit-Remaining" "X-RateLimit-Reset"; do
				val="$(header_value "$RL_HDR" "$h")"
				if [[ -n "$val" ]]; then
					pass "Rate limit 429 includes $h: $val"
				else
					fail "Rate limit 429 missing $h"
				fi
			done
			break
		fi
	done
	if [[ "$HIT_429" -eq 0 ]]; then
		fail "Expected 429 within 5 requests for $RL_EMAIL"
	fi
else
	echo "SKIP: Rate-limit 429 check skipped."
fi

# Best-effort logout for both sessions.
curl -sS -b "$JAR_A" -X POST -o /dev/null "$BASE_URL/api/auth/logout" || true
curl -sS -b "$JAR_B" -X POST -o /dev/null "$BASE_URL/api/auth/logout" || true

echo ""
echo "==> Summary: $PASS_COUNT passed, $FAIL_COUNT failed"
[[ "$FAIL_COUNT" -eq 0 ]]
