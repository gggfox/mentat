# Runbook: deploy and roll back a release

## How a release works

```mermaid
flowchart LR
    main[push to main] --> ci[CI passes]
    main --> img[Image workflow pushes :sha]
    img --> stg[promote-staging.yml]
    stg --> swait{Dokploy deployment done}
    swait -->|yes| sgate{health gate}
    swait -->|error or timeout| sroll
    sgate -->|fail| sroll[deploy previous tag, run red]
    owner[owner starts promote-production.yml] --> appr[required reviewer approves]
    appr --> prod[deploy.yml for production]
    prod --> pwait{Dokploy deployment done}
    pwait -->|yes| pgate{health gate}
    pwait -->|error or timeout| proll
    pgate -->|fail| proll[deploy previous tag, run red]
```

1. Each push to `main` builds `ghcr.io/gggfox/mentat:<sha>`.
2. When the Image workflow passes, `promote-staging.yml` deploys that tag to staging.
3. The owner starts "Promote to production" by hand. A required reviewer approves the environment `production`.
4. The production deploy uses the tag that staging serves. It does not build again. `release.sh running` gets that commit from the staging `/healthz`, or from Dokploy when `/healthz` does not answer.
5. Before the Convex deploy, `release.sh preflight` checks that Dokploy answers. It tries 8 times, 15 seconds apart. When Dokploy does not answer, nothing changes.
6. `release.sh previous` then finds the rollback target: the commit that runs now. It asks `/healthz` 5 times, 10 seconds apart. When `/healthz` does not answer, it uses the last `done` Dokploy deployment with a `Release <sha>` title, and then the image tag of the Dokploy app. The image of that commit must exist. When no source gives a commit, the run stops before the Convex deploy and nothing changes.
7. `.github/scripts/release.sh` sets the image tag in Dokploy and deploys. It gives the deployment a unique title.
8. The script waits until Dokploy reports that deployment as `done`. The limit is 420 seconds.
9. `.github/scripts/health-gate.sh` then waits until `/healthz` reports the new `sha` and the right `env`. The limit is 180 seconds.
10. When the deployment or the gate fails, the script deploys the previous tag and the run stays red. The same wait and the same gate apply to that deploy.

The wait is necessary because the old container reports the same `sha` when the same commit deploys again. `done` proves that the new container runs only on Dokploy v0.31.8 or later. Earlier versions report `done` before Docker Swarm replaces the container.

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

## Dokploy deployment failures

| Message | Meaning | Check |
| --- | --- | --- |
| `Neither /healthz nor Dokploy gives the commit` | No source gives the running commit, so no rollback target is known. Nothing was deployed. | The `/healthz` route and the Dokploy host. Run again when one answers. |
| `No rollback is possible` | The image of the running commit is not in the registry. Nothing was deployed. | The tags of `ghcr.io/gggfox/mentat`. |
| `did not return the deployment list` | Dokploy did not answer, or the API key cannot read deployments. Nothing was deployed. | The Dokploy host and the permissions of the API key. |
| `ended with the status error` | The pull or the start of the container failed. | The deployment log in Dokploy. Search for the title in the message. |
| `did not finish in <n> seconds` | The deployment waits in the queue, or it is slow. | The deployment queue in Dokploy. |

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
3. The image holds no Convex URL. Each Dokploy app sets `VITE_CONVEX_URL` and `VITE_CONVEX_SITE_URL` in its runtime env.
4. `deploy.yml` deploys the Convex functions of the commit before the image. It uses the `CONVEX_DEPLOY_KEY` of the GitHub Environment. A rollback also deploys the older functions.

## Convex deployments

| Environment | Convex deployment | `SITE_URL` |
| --- | --- | --- |
| production | `proper-gopher-203` (the default production deployment) | `https://mentat.gggfox.com` |
| staging | `staging` (type prod, in the same project) | `https://staging.mentat.gggfox.com` |
| local | the dev deployment of each developer | `http://localhost:3000` |

Each deployment has its own `BETTER_AUTH_SECRET` and its own users. The owner script `.owner/setup-convex-staging.sh` creates the staging deployment, the deploy keys and the secrets.
