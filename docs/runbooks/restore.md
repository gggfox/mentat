# Runbook: restore the Convex data

[ADR 0007](../adr/0007-offsite-backup.md) records the design of the backup.

## When to use it

1. Data is lost or damaged in production.
2. The Convex account is lost.
3. Each quarter, for the drill.

## Restore drill

The drill needs `age`, `gh`, `jq` and `pnpm`, the private age key, and an R2 access key that can read the bucket.

1. Make an empty deployment that expires: `pnpm exec convex deployment create dev/restore-drill-<date> --type dev --expiration "in 3 days"`. Do not deploy functions to it.
2. Read its name in the output, for example `happy-otter-123`.
3. Run `bash scripts/restore-drill.sh <name>`. The script asks for the R2 key with hidden prompts.
4. Type the name again when the script asks for it.
5. Copy the result table to a comment on the drill issue. The table holds no data.
6. Delete the deployment in the Convex dashboard. It holds a copy of the production data.

| The script checks | It fails when |
| --- | --- |
| The target | It is production or staging, it is an alias, or it holds a row. |
| The age of the newest backup | It is more than 26 hours old. |
| The rows of each table | A count is different from the backup. |
| One stored file | The SHA-256 is different. |

The script deletes the plaintext when it ends, also when it fails. A `kill -9` or a power loss can leave the folder `mentat-restore-drill.*` in `$TMPDIR`. The next run shows a warning. Delete that folder.

The default key file is `~/.config/sops/age/keys.txt`. To use another key file, set `AGE_IDENTITY_FILE`.

## Restore production after a data loss

Do these steps on the owner's Mac. The drill script does not do them, because it refuses production.

1. Stop and look at the damage a second time. If production still answers, start "Backup off-site" by hand to keep its current state.
2. Make a private folder: `mkdir -m 700 ~/mentat-restore && cd ~/mentat-restore`.
3. In the Cloudflare dashboard, download a backup from before the damage to that folder.
4. Decrypt it: `age -d -i ~/.config/sops/age/keys.txt -o export.zip <name>.zip.age`.
5. Import it into an empty deployment first. In the repository, run `pnpm exec convex import --deployment <empty deployment> ~/mentat-restore/export.zip`. Check the data in the Convex dashboard.
6. Import it into the target: `pnpm exec convex import --deployment <target> --replace-all ~/mentat-restore/export.zip`. This deletes the current data of the target. Read the prompt before you agree.
7. If the Convex account is lost, the target is a new project. Then deploy the functions and set the variables of `CLAUDE.md`.
8. Open the app and check the data.
9. Delete the plaintext: `rm -r ~/mentat-restore`.

## Change a recipient

Do this when a private key is lost, or when it is possible that another person has it.

1. Edit `.github/backup-recipients.txt`. Put one age public key on each line. Keep at least 2 different keys.
2. Open a pull request. Add the `owner-merge` label.
3. After the merge, start "Backup off-site" by hand.
4. Run the drill with the new key: `AGE_IDENTITY_FILE=<key file> bash scripts/restore-drill.sh <name>`.
5. Keep the old private key for 35 days. Older copies open only with the old keys.

If another person has a private key, also delete the older copies from the bucket.

## Backup failure

| Message | Do this |
| --- | --- |
| `NO BACKUP WAS TAKEN` | The bucket is not set up. Follow "Owner setup". |
| `has no value for` | Set the named secret or variable in the GitHub Environment `production`. |
| `Backup too large` | Find what grew. Raise `MAX_BYTES` only with a change to ADR 0007 and its cost. |
| `The bucket shows` | The upload is not complete. Start the workflow again. |
| An S3 error | Check that the R2 key exists and has read and write access to the bucket. |

Start the workflow again with "Run workflow". Close the issue after a green run.

GitHub stops the schedule of a public repository after 60 days with no activity. Then no run fails and no issue opens. Turn the workflow on again in Actions.

## Owner setup

1. In Cloudflare R2, make the bucket `gggfox-mentat-backup`. Do not turn on public access.
2. Add a lifecycle rule: delete objects with the prefix `convex/` after 35 days.
3. Make an R2 API token with "Object Read & Write" for this bucket only. Keep its two values in the password manager.
4. In the GitHub Environment `production`, set the values of the table below.
5. Start "Backup off-site" by hand on `main`. Check that the job "Export, encrypt and upload" is green and not skipped.
6. Do the drill one time.

| Name | Kind | Value |
| --- | --- | --- |
| `BACKUP_S3_ENDPOINT` | Variable | `https://<account id>.r2.cloudflarestorage.com` |
| `BACKUP_S3_BUCKET` | Variable | `gggfox-mentat-backup` |
| `BACKUP_S3_ACCESS_KEY_ID` | Secret | The access key ID of the token |
| `BACKUP_S3_SECRET_ACCESS_KEY` | Secret | The secret access key of the token |
