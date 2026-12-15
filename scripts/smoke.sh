#!/usr/bin/env bash
set -euo pipefail

: "${SMOKE_BASE_URL:?SMOKE_BASE_URL is required}"
BASE_URL="${SMOKE_BASE_URL%/}"
failed=false

fail() {
	echo "::error title=Smoke check::$1"
	failed=true
}

health="$(curl -fsS --max-time 20 "$BASE_URL/healthz")" || health=""
if [ "$(jq -r '.ok // empty' <<<"$health" 2>/dev/null || true)" != "true" ]; then
	fail "$BASE_URL/healthz did not return ok: true."
fi
if [ -n "${EXPECTED_SHA:-}" ] && [ "$(jq -r '.sha // empty' <<<"$health" 2>/dev/null || true)" != "$EXPECTED_SHA" ]; then
	fail "$BASE_URL/healthz does not report $EXPECTED_SHA."
fi

page_headers="$(umask 077 && mktemp)"
trap 'rm -f "$page_headers"' EXIT
code="$(curl -sS --max-time 20 -D "$page_headers" -o /dev/null -w '%{http_code}' "$BASE_URL/sign-in")" || code="000"
if [ "$code" != "200" ]; then
	fail "$BASE_URL/sign-in answered $code, expected 200."
fi
tr -d '\r' <"$page_headers" >"$page_headers.clean"
mv "$page_headers.clean" "$page_headers"

require_header() {
	if ! grep -iq "^$1:$2" "$page_headers"; then
		fail "The sign-in page lacks the header $1 ($2)."
	fi
}

require_header "content-security-policy" ".*script-src 'self' 'nonce-"
require_header "strict-transport-security" ".*max-age="
require_header "x-content-type-options" " *nosniff"
require_header "x-frame-options" " *DENY"
require_header "referrer-policy" ".*"
require_header "permissions-policy" ".*"

if grep -iq "^content-security-policy:.*\*\.convex\.cloud" "$page_headers"; then
	fail "The CSP names no Convex deployment. Set VITE_CONVEX_URL and VITE_CONVEX_SITE_URL in the runtime env of the app."
fi

code="$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE_URL/api/auth/get-session")" || code="000"
if [ "$code" != "200" ]; then
	fail "$BASE_URL/api/auth/get-session answered $code, expected 200. Check the Convex deployment and its SITE_URL."
fi

if grep -iq "^content-security-policy-report-only:" "$page_headers"; then
	fail "The CSP is in report-only mode."
fi

[ "$failed" = false ] || exit 1
echo "Smoke check passed for $BASE_URL."
