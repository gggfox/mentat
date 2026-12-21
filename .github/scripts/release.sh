#!/usr/bin/env bash
set -euo pipefail

: "${DEPLOY_ENV:?DEPLOY_ENV is required}"
: "${HEALTH_BASE_URL:?HEALTH_BASE_URL is required}"
: "${NEW_SHA:?NEW_SHA is required}"
: "${DOKPLOY_URL:?DOKPLOY_URL is required}"
: "${DOKPLOY_API_KEY:?DOKPLOY_API_KEY is required}"
: "${DOKPLOY_APP_ID:?DOKPLOY_APP_ID is required}"

IMAGE_REPO="${IMAGE_REPO:-ghcr.io/gggfox/mentat}"
PREVIOUS_SHA="${PREVIOUS_SHA:-}"
API_URL="${DOKPLOY_URL%/}/api"
DEPLOY_TIMEOUT_SECONDS="${DEPLOY_TIMEOUT_SECONDS:-420}"
DEPLOY_INTERVAL_SECONDS="${DEPLOY_INTERVAL_SECONDS:-5}"
GATE_TIMEOUT_SECONDS="${GATE_TIMEOUT_SECONDS:-180}"
REACH_ATTEMPTS="${REACH_ATTEMPTS:-8}"
REACH_DELAY_SECONDS="${REACH_DELAY_SECONDS:-15}"
MODE="${1:-release}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

sha_ok() {
	[[ "$1" =~ ^[0-9a-f]{40}$ ]]
}

if ! sha_ok "$NEW_SHA"; then
	echo "::error title=Release::NEW_SHA must be a full 40-character commit SHA. Nothing was deployed."
	exit 1
fi
if [ -n "$PREVIOUS_SHA" ] && ! sha_ok "$PREVIOUS_SHA"; then
	echo "::error title=Release::PREVIOUS_SHA must be a full 40-character commit SHA. Nothing was deployed."
	exit 1
fi

headers="$(umask 077 && mktemp)"
trap 'rm -f "$headers"' EXIT
printf 'x-api-key: %s\n' "$DOKPLOY_API_KEY" >"$headers"
unset DOKPLOY_API_KEY

list_deployments() {
	curl -fsS --connect-timeout 10 --max-time 30 -H @"$headers" -G --data-urlencode "id=$DOKPLOY_APP_ID" --data-urlencode "type=application" "$API_URL/deployment.allByType"
}

wait_for_deployment() {
	local title="$1" deadline=$((SECONDS + DEPLOY_TIMEOUT_SECONDS)) status="" last="not listed"
	while [ "$SECONDS" -lt "$deadline" ]; do
		if status="$(list_deployments | jq -r --arg title "$title" 'first(.[] | select(.title == $title) | .status) // "not listed"')"; then
			last="$status"
		else
			last="no answer from Dokploy"
		fi
		case "$last" in
		done)
			echo "Dokploy finished the deployment '$title'."
			return 0
			;;
		error | cancelled)
			echo "::error title=Dokploy::The deployment '$title' ended with the status $last. Read its log in Dokploy."
			return 1
			;;
		esac
		sleep "$DEPLOY_INTERVAL_SECONDS"
	done
	echo "::error title=Dokploy::The deployment '$title' did not finish in $DEPLOY_TIMEOUT_SECONDS seconds. Last status: $last."
	return 1
}

deploy() {
	local image="$1" title
	title="Release ${image##*:} ($(uuidgen))"
	if ! jq -nc --arg id "$DOKPLOY_APP_ID" --arg image "$image" '{applicationId: $id, dockerImage: $image}' |
		curl -fsS --retry 3 --max-time 30 -o /dev/null -H @"$headers" -H 'content-type: application/json' --data @- "$API_URL/application.update"; then
		echo "::error title=Dokploy::application.update failed for $image."
		return 1
	fi
	if ! jq -nc --arg id "$DOKPLOY_APP_ID" --arg title "$title" '{applicationId: $id, title: $title}' |
		curl -fsS --max-time 30 -o /dev/null -H @"$headers" -H 'content-type: application/json' --data @- "$API_URL/application.deploy"; then
		echo "::error title=Dokploy::application.deploy failed for $image."
		return 1
	fi
	echo "Dokploy deploy queued for $image."
	wait_for_deployment "$title"
}

gate() {
	TIMEOUT_SECONDS="$GATE_TIMEOUT_SECONDS" EXPECTED_SHA="$1" EXPECTED_ENV="$DEPLOY_ENV" HEALTH_BASE_URL="$HEALTH_BASE_URL" bash "$HERE/health-gate.sh"
}

rollback() {
	if [ -z "$PREVIOUS_SHA" ]; then
		echo "::error title=Rollback::No previous release is known. Follow docs/runbooks/rollback.md."
		exit 1
	fi
	echo "Rolling back $DEPLOY_ENV to $PREVIOUS_SHA."
	if deploy "$IMAGE_REPO:$PREVIOUS_SHA" && gate "$PREVIOUS_SHA"; then
		echo "::error title=Rolled back::$DEPLOY_ENV serves $PREVIOUS_SHA again. The release of $NEW_SHA failed."
	else
		echo "::error title=Rollback failed::$DEPLOY_ENV does not serve $PREVIOUS_SHA. Follow docs/runbooks/rollback.md now."
	fi
	exit 1
}

reach_dokploy() {
	local attempt
	for ((attempt = 1; attempt <= REACH_ATTEMPTS; attempt++)); do
		if list_deployments | jq -e 'type == "array"' >/dev/null; then
			return 0
		fi
		echo "Dokploy did not return the deployment list (attempt $attempt of $REACH_ATTEMPTS)."
		if [ "$attempt" -lt "$REACH_ATTEMPTS" ]; then
			sleep "$REACH_DELAY_SECONDS"
		fi
	done
	local runner_ip="unknown"
	if [ "${GITHUB_ACTIONS:-}" = "true" ]; then
		runner_ip="$(curl -fsS --max-time 10 https://api.ipify.org 2>/dev/null || echo unknown)"
	fi
	echo "::error title=Dokploy::deployment.allByType did not return the deployment list after $REACH_ATTEMPTS attempts. Runner IP: $runner_ip. Nothing was deployed."
	return 1
}

case "$MODE" in
release | preflight) ;;
*)
	echo "::error title=Release::Unknown mode '$MODE'. Use release or preflight. Nothing was deployed."
	exit 1
	;;
esac

reach_dokploy || exit 1
if [ "$MODE" = "preflight" ]; then
	echo "Dokploy answers. The release can continue."
	exit 0
fi

deploy "$IMAGE_REPO:$NEW_SHA" || rollback

if gate "$NEW_SHA"; then
	echo "Release of $NEW_SHA to $DEPLOY_ENV passed."
	exit 0
fi

rollback
