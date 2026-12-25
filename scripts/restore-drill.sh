#!/usr/bin/env bash
set -euo pipefail

PRODUCTION="proper-gopher-203"
STAGING="incredible-beagle-285"
GH_REPO="gggfox/mentat"
AGE_IDENTITY_FILE="${AGE_IDENTITY_FILE:-$HOME/.config/sops/age/keys.txt}"
MAX_AGE_HOURS=26
TARGET="${1:-}"

unset CONVEX_DEPLOY_KEY CONVEX_DEPLOYMENT CONVEX_DEPLOYMENT_TOKEN CONVEX_OVERRIDE_ACCESS_TOKEN
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/.."

fail() {
	echo "DRILL FAILED: $1" >&2
	exit 1
}

step() {
	printf '\n== %s\n' "$1"
}

if [ "$#" -ne 1 ]; then
	fail "Give one argument: the name of an empty Convex deployment, for example happy-otter-123."
fi
if ! [[ "$TARGET" =~ ^[a-z]+-[a-z]+-[0-9]+$ ]]; then
	fail "'$TARGET' is not a deployment name such as happy-otter-123. An alias such as prod or staging is not permitted."
fi
if [ "$TARGET" = "$PRODUCTION" ]; then
	fail "$TARGET is production. The drill never writes to production."
fi
if [ "$TARGET" = "$STAGING" ]; then
	fail "$TARGET is staging and holds data. Use an empty deployment."
fi
for tool in age curl gh jq openssl pnpm unzip; do
	command -v "$tool" >/dev/null || fail "The command $tool is not installed."
done
[ -r "$AGE_IDENTITY_FILE" ] || fail "The age key file $AGE_IDENTITY_FILE is absent. See docs/runbooks/restore.md."

temp_root="${TMPDIR:-/tmp}"
temp_root="${temp_root%/}"
for old in "$temp_root"/mentat-restore-drill.*; do
	if [ -e "$old" ]; then
		echo "WARNING: $old is left from a stopped drill and can hold plaintext. Delete it when no other drill runs." >&2
	fi
done
work="$(mktemp -d "$temp_root/mentat-restore-drill.XXXXXX")"
trap 'rm -rf "$work"' EXIT
trap 'exit 130' INT TERM HUP

convex() {
	pnpm exec convex "$@" --deployment "$TARGET" </dev/null
}

count_rows() {
	local zip="$1" entry table rows
	unzip -Z1 "$zip" | grep -E '(^|/)documents\.jsonl$' | while IFS= read -r entry; do
		table="${entry%/documents.jsonl}"
		case "$table" in _tables | */_tables) continue ;; esac
		rows="$(unzip -p "$zip" "$entry" | wc -l | tr -d ' ')"
		if [ "$rows" -gt 0 ]; then echo "$table $rows"; fi
	done | sort
}

total_rows() {
	awk '{ sum += $2 } END { print sum + 0 }' "$1"
}

s3_get() {
	printf 'user = "%s:%s"\n' "$access_key_id" "$secret_access_key" |
		curl -fsS --connect-timeout 10 --max-time 1800 --aws-sigv4 "aws:amz:auto:s3" -K - "$@"
}

step "1. Check that $TARGET is empty"
url="$(convex function-spec 2>/dev/null | jq -r '.url // empty')" || fail "Convex did not answer for $TARGET. Run 'pnpm exec convex login' and check the name."
case "$url" in
"https://$TARGET."*convex.cloud) ;;
*) fail "Convex selected '$url', not $TARGET." ;;
esac
convex export --include-file-storage --path "$work/before.zip" >/dev/null 2>&1 || fail "The export of $TARGET failed, so the drill cannot prove that it is empty."
count_rows "$work/before.zip" >"$work/before.txt"
if [ -s "$work/before.txt" ]; then
	fail "$TARGET holds $(total_rows "$work/before.txt") rows. Use an empty deployment. Nothing was changed."
fi
echo "$TARGET is empty."

step "2. Find the newest backup"
endpoint="$(gh variable get BACKUP_S3_ENDPOINT --repo "$GH_REPO" --env production)"
bucket="$(gh variable get BACKUP_S3_BUCKET --repo "$GH_REPO" --env production)"
read -rsp "R2 access key ID (hidden): " access_key_id
echo
read -rsp "R2 secret access key (hidden): " secret_access_key
echo
if ! [[ "$access_key_id" =~ ^[A-Za-z0-9]+$ && "$secret_access_key" =~ ^[A-Za-z0-9]+$ ]]; then
	fail "An R2 key is empty or has a character that is not a letter or a digit."
fi
s3_get -o "$work/list.xml" "${endpoint%/}/$bucket?list-type=2&prefix=convex" || fail "The bucket did not give its list. Check the R2 key."
newest="$(grep -oE '[0-9]{8}T[0-9]{6}Z-[0-9a-f]+\.zip\.age' "$work/list.xml" | sort | tail -n 1)" || fail "The bucket has no backup."
taken="${newest%%-*}"
age_hours="$(jq -n --arg taken "$taken" '((now - ($taken | strptime("%Y%m%dT%H%M%SZ") | mktime)) / 3600) | floor')"
echo "Newest backup: $newest, $age_hours hours old."

step "3. Download and decrypt it"
started=$SECONDS
s3_get -o "$work/backup.zip.age" "${endpoint%/}/$bucket/convex/$newest" || fail "The download failed."
unset access_key_id secret_access_key
age -d -i "$AGE_IDENTITY_FILE" -o "$work/backup.zip" "$work/backup.zip.age" || fail "The key in $AGE_IDENTITY_FILE does not open the backup."
unzip -tqq "$work/backup.zip" >/dev/null || fail "The backup is not a complete ZIP file."
count_rows "$work/backup.zip" >"$work/expected.txt"
rows="$(total_rows "$work/expected.txt")"
[ "$rows" -gt 0 ] || fail "The backup holds no rows."
echo "The backup holds $rows rows."

step "4. Import it into $TARGET"
read -rp "Type $TARGET to import the backup: " answer
[ "$answer" = "$TARGET" ] || fail "The names are different. Nothing was imported."
convex import "$work/backup.zip" >"$work/import.log" 2>&1 || {
	tail -n 5 "$work/import.log" >&2
	fail "The import failed."
}

step "5. Compare $TARGET with the backup"
convex export --include-file-storage --path "$work/after.zip" >/dev/null 2>&1 || fail "The export of $TARGET after the import failed."
count_rows "$work/after.zip" >"$work/actual.txt"
if ! diff "$work/expected.txt" "$work/actual.txt" >"$work/diff.txt"; then
	cat "$work/diff.txt" >&2
	fail "The row counts are different (< backup, > $TARGET)."
fi
unzip -p "$work/backup.zip" _storage/documents.jsonl >"$work/files.jsonl" || fail "The backup has no file storage."
read -r file_id file_sha < <(jq -rs 'map(select(.size > 0))[0] // empty | "\(._id) \(.sha256)"' "$work/files.jsonl") ||
	fail "The backup has no stored file."
unzip -Z1 "$work/after.zip" >"$work/entries.txt"
entry="$(awk -v path="_storage/$file_id" 'index($0, path) == 1 { print; exit }' "$work/entries.txt")"
[ -n "$entry" ] || fail "The stored file $file_id is not in $TARGET."
actual_sha="$(unzip -p "$work/after.zip" "$entry" | openssl dgst -sha256 -binary | openssl base64)"
[ "$actual_sha" = "$file_sha" ] || fail "The content of the stored file $file_id is different."

step "Result"
cat "$work/actual.txt"
if [ "$age_hours" -gt "$MAX_AGE_HOURS" ]; then
	fail "The restore works, but the newest backup is $age_hours hours old. The limit is $MAX_AGE_HOURS hours. Check the workflow Backup off-site."
fi
cat <<EOF

DRILL PASSED
| Backup | Age | Rows | Stored file | Time |
| --- | --- | --- | --- | --- |
| $newest | $age_hours h | $rows, equal | SHA-256 equal | $((SECONDS - started)) s |

The plaintext on this Mac is deleted when this script ends.
$TARGET now holds a copy of the production data. Delete that deployment in the Convex dashboard.
EOF
