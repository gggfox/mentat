#!/usr/bin/env bash
set -euo pipefail

: "${EXPORT_FILE:?EXPORT_FILE is required}"
: "${BACKUP_S3_BUCKET:?BACKUP_S3_BUCKET is required}"
: "${BACKUP_S3_ENDPOINT:?BACKUP_S3_ENDPOINT is required}"
: "${BACKUP_NAME:?BACKUP_NAME is required}"

RECIPIENTS_FILE="${RECIPIENTS_FILE:-.github/backup-recipients.txt}"
MAX_BYTES="${MAX_BYTES:-2147483648}"
KEEP="${KEEP:-30}"
PREFIX="convex"
ENCRYPTED_FILE="$EXPORT_FILE.age"

trap 'rm -f "$EXPORT_FILE" "$ENCRYPTED_FILE"' EXIT

fail() {
	echo "::error title=$1::$2"
	exit 1
}

s3() {
	aws s3 "$@" --endpoint-url "$BACKUP_S3_ENDPOINT"
}

if ! [[ "$BACKUP_NAME" =~ ^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{7,40}$ ]]; then
	fail "Backup" "BACKUP_NAME must look like 20261225T073000Z-<sha>. No backup was uploaded."
fi
if ! [[ "$KEEP" =~ ^[1-9][0-9]?$ ]] || [ "$KEEP" -gt 90 ]; then
	fail "Backup" "KEEP must be a number from 1 to 90. No backup was uploaded."
fi

recipients=()
while IFS= read -r line; do
	if ! [[ "$line" =~ ^age1[02-9ac-hj-np-z]{58}$ ]]; then
		fail "Backup" "$RECIPIENTS_FILE has a line that is not an age public key. No backup was uploaded."
	fi
	recipients+=(-r "$line")
done < <(grep -vE '^[[:space:]]*(#|$)' "$RECIPIENTS_FILE" | sort -u)
if [ "${#recipients[@]}" -lt 4 ]; then
	fail "Backup" "$RECIPIENTS_FILE must have at least 2 different age public keys. No backup was uploaded."
fi

if [ ! -s "$EXPORT_FILE" ]; then
	fail "Backup" "The export is empty or absent. No backup was uploaded."
fi
bytes="$(wc -c <"$EXPORT_FILE" | tr -d ' ')"
if [ "$bytes" -gt "$MAX_BYTES" ]; then
	fail "Backup too large" "The export has $bytes bytes. The limit is $MAX_BYTES bytes. No backup was uploaded. See docs/runbooks/restore.md."
fi
if ! unzip -tqq "$EXPORT_FILE" >/dev/null 2>&1; then
	fail "Backup" "The export is not a complete ZIP file. No backup was uploaded."
fi

age "${recipients[@]}" -o "$ENCRYPTED_FILE" "$EXPORT_FILE"
rm -f "$EXPORT_FILE"
encrypted_bytes="$(wc -c <"$ENCRYPTED_FILE" | tr -d ' ')"

object="$BACKUP_NAME.zip.age"
s3 cp --no-progress "$ENCRYPTED_FILE" "s3://$BACKUP_S3_BUCKET/$PREFIX/$object" >/dev/null

listing="$(s3 ls "s3://$BACKUP_S3_BUCKET/$PREFIX/")"
stored_bytes="$(awk -v name="$object" '$4 == name { print $3 }' <<<"$listing")"
if [ "$stored_bytes" != "$encrypted_bytes" ]; then
	fail "Backup" "The bucket shows ${stored_bytes:-no} bytes for $object. The upload had $encrypted_bytes bytes. No old backup was removed."
fi
echo "Uploaded $PREFIX/$object ($bytes bytes before encryption)."

backups="$(awk '$4 ~ /^[0-9]+T[0-9]+Z-[0-9a-f]+\.zip\.age$/ { print $4 }' <<<"$listing" | sort)"
count="$(wc -l <<<"$backups" | tr -d ' ')"
removed=0
if [ "$count" -gt "$KEEP" ]; then
	while IFS= read -r old; do
		s3 rm "s3://$BACKUP_S3_BUCKET/$PREFIX/$old" >/dev/null
		removed=$((removed + 1))
	done < <(head -n "$((count - KEEP))" <<<"$backups")
fi
kept=$((count - removed))
echo "Kept $kept backups. Removed $removed."

printf '### Backup\n\n| Object | Bytes before encryption | Kept | Removed |\n| --- | --- | --- | --- |\n| %s | %s | %s | %s |\n' \
	"$PREFIX/$object" "$bytes" "$kept" "$removed" >>"${GITHUB_STEP_SUMMARY:-/dev/null}"
