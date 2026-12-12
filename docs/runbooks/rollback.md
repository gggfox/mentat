# Runbook: deploy and roll back a release

## How a release works

```mermaid
flowchart LR
    main[push to main] --> ci[CI passes]
    main --> img[Image workflow pushes :sha]
    img --> stg[promote-staging.yml]
    stg --> sgate{health gate}
    sgate -->|fail| sroll[deploy previous tag, run red]
    owner[owner starts promote-production.yml] --> appr[required reviewer approves]
    appr --> prod[deploy.yml for production]
    prod --> pgate{health gate}
    pgate -->|fail| proll[deploy previous tag, run red]
```

1. Each push to `main` builds `ghcr.io/gggfox/mentat:<sha>`.
2. When the Image workflow passes, `promote-staging.yml` deploys that tag to staging.
3. The owner starts "Promote to production" by hand. A required reviewer approves the environment `production`.
4. The production deploy uses the tag that staging serves. It does not build again.
5. `.github/scripts/release.sh` sets the image tag in Dokploy and deploys. `.github/scripts/health-gate.sh` waits until `/healthz` reports the new `sha` and the right `env`.
6. When the gate fails, the script deploys the previous tag and the run stays red.

## Roll back by hand

1. Find the last good commit. Open Actions, "Promote to production", and the last green run.
2. Open Actions and select "Promote to production". Select "Run workflow" on `main`.
3. Put the last good commit in `sha`. The workflow deploys `ghcr.io/gggfox/mentat:<sha>`.
4. Wait for the run. The health gate must pass.
5. Open an issue that describes the fault. Add a test that would catch it.

Run the gate by hand:

```bash
HEALTH_BASE_URL=<app-url> EXPECTED_SHA=<good-sha> EXPECTED_ENV=production bash .github/scripts/health-gate.sh
```

## Health gate failure modes

| Failure mode | Meaning | Check |
| --- | --- | --- |
| `stale` | The host serves an older commit. | The Dokploy deployment log: the pull or the start failed. |
| `unreachable` | Nothing answers. | The container, the Traefik route and the DNS record. |
| `http-<code>` | `/healthz` answers an error. | The container log in Dokploy. |
| `wrong-env` | The host reports another environment. | The app ID secret and the `APP_ENV` variable of the app. |

## Limits

1. The rollback moves the image only. It does not move the Convex functions.
2. A schema change cannot roll back with the code. Plan it as two releases: add, then remove.
3. The image bakes `VITE_CONVEX_URL` at build time. Staging and production share one image, so both must use the same Convex client URL until the build splits per environment.
