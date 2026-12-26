---
status: accepted
---

# A nightly encrypted copy of Convex goes to Cloudflare R2

Real data lives only in the production Convex deployment. Convex keeps its own backups, but they go with the Convex account. Issue #165 asks for a copy outside Convex and a restore test. The design comes from the mail project, which runs the same backup.

```mermaid
flowchart LR
  C[(Convex production)] -->|export each night| W[backup-offsite.yml]
  W -->|age to 2 public keys| R[(R2, newest 30)]
  W -->|failed or cancelled| I[GitHub issue]
  R -->|owner's Mac| D[scripts/restore-drill.sh]
  D --> T[(Empty Convex deployment)]
```

## Decision

1. `.github/workflows/backup-offsite.yml` runs each night at 07:30 UTC and by hand, from `main` only.
2. It runs `convex export --include-file-storage` with the `CONVEX_DEPLOY_KEY` of the GitHub Environment `production`. The export includes the Better Auth component.
3. It encrypts the ZIP file with `age` to each public key in `.github/backup-recipients.txt`. CI has no private key, so CI cannot open a backup.
4. It uploads `convex/<UTC time>-<sha>.zip.age` to a private R2 bucket. The bucket and its access key are for Mentat only.
5. An export over 2 GiB fails the run and uploads nothing.
6. The workflow keeps the newest 30 copies. It deletes an old copy only after the bucket shows the new copy with the correct size. A bucket lifecycle rule of 35 days is the second limit.
7. A failed or cancelled run opens or updates the issue "Off-site backup failed".
8. Before the bucket is set up, the backup job shows as skipped and the run has the warning "NO BACKUP WAS TAKEN". When one `BACKUP_S3_*` value is set, a missing value fails the run.
9. The owner runs `scripts/restore-drill.sh` each quarter. It refuses production, staging and each target that holds a row. It imports without `--replace`, so Convex also refuses a table that already exists.

## Options for the storage

| Option | Cost each month | Verdict |
| --- | --- | --- |
| Cloudflare R2 | 0 USD up to 10 GB-month, then 0.015 USD for each GB-month. No download fee. | Chosen |
| GitHub Actions artifact | 0 USD | Rejected: the repository is public, so other people can download the artifact. |
| A volume on the Dokploy server | 0 USD | Rejected: one server failure loses the app and the copy. |

The worst case is 30 copies of 2 GiB, about 64 GB. That is about 0.82 USD each month.

## Consequences

- A lost Convex account or a bad migration does not lose the data. The loss is at most one day of changes.
- A restore needs one of the private keys. If all of them are lost, no backup opens. The drill proves the key of the owner each quarter.
- CI cannot test a restore. `tests/backupOffsite.test.ts` and `tests/restoreDrill.test.ts` use fake data.
- The export holds sign-in data. The deployment of a drill is thus as sensitive as production. Delete it after the drill.
- The Environment `production` must not have a required reviewer. With a reviewer, each nightly run waits for an approval.
