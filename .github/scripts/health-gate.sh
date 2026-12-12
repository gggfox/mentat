#!/usr/bin/env bash
set -euo pipefail

: "${HEALTH_BASE_URL:?HEALTH_BASE_URL is required}"
: "${EXPECTED_SHA:?EXPECTED_SHA is required}"
: "${EXPECTED_ENV:?EXPECTED_ENV is required}"

BASE_URL="${HEALTH_BASE_URL%/}"
TIMEOUT_SECONDS="${TIMEOUT_SECONDS:-600}"
INTERVAL_SECONDS="${INTERVAL_SECONDS:-10}"
DEADLINE=$((SECONDS + TIMEOUT_SECONDS))

failure="unreachable"
served=""

echo "Polling $BASE_URL/healthz for $EXPECTED_ENV at $EXPECTED_SHA"

while [ "$SECONDS" -lt "$DEADLINE" ]; do
	body="$(mktemp)"
	status="$(curl -sS --max-time 10 -o "$body" -w '%{http_code}' "$BASE_URL/healthz")" || status="000"
	if [ "$status" = "200" ]; then
		sha="$(jq -r '.sha // empty' <"$body" 2>/dev/null || true)"
		env_name="$(jq -r '.env // empty' <"$body" 2>/dev/null || true)"
		rm -f "$body"
		if [ "$sha" = "$EXPECTED_SHA" ] && [ "$env_name" = "$EXPECTED_ENV" ]; then
			echo "Health gate passed."
			exit 0
		fi
		if [ "$sha" = "$EXPECTED_SHA" ]; then
			failure="wrong-env"
			served="$env_name"
		else
			failure="stale"
			served="$sha"
		fi
	elif [ "$status" = "000" ]; then
		rm -f "$body"
		failure="unreachable"
	else
		rm -f "$body"
		failure="http-$status"
	fi
	sleep "$INTERVAL_SECONDS"
done

echo "::error title=Health gate::$BASE_URL never reported $EXPECTED_ENV at $EXPECTED_SHA. Failure mode: $failure. Served: ${served:-none}. See docs/runbooks/rollback.md."
exit 1
