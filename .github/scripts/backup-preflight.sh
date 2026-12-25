#!/usr/bin/env bash
set -euo pipefail

OUTPUT="${GITHUB_OUTPUT:-/dev/stdout}"
SUMMARY="${GITHUB_STEP_SUMMARY:-/dev/null}"
BUCKET_SETTINGS="BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY"

missing=""
present=0
for name in $BUCKET_SETTINGS; do
	flag="HAS_$name"
	if [ "${!flag:-false}" = "true" ]; then
		present=$((present + 1))
	else
		missing="$missing $name"
	fi
done

if [ "$present" -eq 0 ]; then
	echo "::warning title=NO BACKUP WAS TAKEN::The off-site bucket is not set up. The GitHub Environment production has no BACKUP_S3_* value. Follow docs/runbooks/restore.md, section Owner setup."
	printf '## NO BACKUP WAS TAKEN\n\nThe off-site bucket is not set up. Follow the section "Owner setup" of `docs/runbooks/restore.md`.\n' >>"$SUMMARY"
	echo "ready=false" >>"$OUTPUT"
	exit 0
fi

if [ "${HAS_CONVEX_DEPLOY_KEY:-false}" != "true" ]; then
	missing="$missing CONVEX_DEPLOY_KEY"
fi
if [ -n "$missing" ]; then
	echo "::error title=Backup preflight::The bucket is set up, but the GitHub Environment production has no value for:$missing. No backup was taken."
	printf '## NO BACKUP WAS TAKEN\n\nThe GitHub Environment `production` has no value for:%s.\n' "$missing" >>"$SUMMARY"
	exit 1
fi

echo "ready=true" >>"$OUTPUT"
echo "Backup preflight passed."
