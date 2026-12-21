# Mentat: instructions for agents

Mentat is a personal assistant app for one owner. See [README.md](README.md) for the stack and [PRODUCT.md](PRODUCT.md) for the goals. Write docs, commits and PRs in ASD-STE100 Simplified Technical English.

## Git workflow

A pull request is the only path into `main`. Commit on a branch, push the branch, and open the pull request with `gh pr create`.

The hook `.claude/hooks/guard-main.py` blocks `git commit` on `main`, `git push` to `main`, and file edits while `main` is checked out. `.claude/settings.json` registers it. If other sessions use the same checkout, work in a worktree:

```bash
git worktree add .claude/worktrees/<name> -b <branch> origin/main
```

## Commands

| Command | What it does |
| --- | --- |
| `pnpm install` | Installs the dependencies. Use pnpm, not npm. |
| `pnpm exec convex dev` | Runs the Convex dev deployment and regenerates `convex/_generated/`. |
| `pnpm dev` | Starts the app on http://localhost:3000. `.claude/launch.json` has the same server as `mentat-web`. |
| `pnpm lint` | Runs Biome lint and format checks. Warnings fail the run. Run it before you push. |
| `pnpm lint:fix` | Fixes the Biome findings that are safe to fix, and formats the files. |
| `pnpm format` | Formats the files with Biome. |
| `pnpm typecheck` | Type-checks `src/` and `convex/`. It needs `src/routeTree.gen.ts`: run `pnpm build` once first. |
| `pnpm test` | Runs all Vitest tests once. |
| `pnpm build` | Builds the app. |

## Pre-commit hook

`pnpm install` sets `core.hooksPath` to `.githooks`. The hook `.githooks/pre-commit` runs Biome on the staged files and then `gitleaks`. Install gitleaks with `brew install gitleaks`. The hook `.claude/hooks/format.sh` formats each file that an agent edits.

## Lint rules

Biome fails on these. A canary test in `tests/lintCanaries.test.ts` proves that each rule fires.

| Rule | Instead |
| --- | --- |
| Type cast (`as X`, `<X>`). `as const` and `satisfies` are allowed. | Narrow with a type guard or a parser. |
| `Date` | Use `convex/lib/time.ts`. Tests may use `Date` with fake timers. |
| Non-null assertion `!` | Narrow with an early return. |
| Floating or misused promise | `await` it, return it, or mark it with `void`. |
| Cognitive complexity over 15, function over 80 lines, more than 4 parameters | Split the function. |

Old code that breaks a rule is in a file list in `biome.jsonc`. Each list can only shrink: fix a file, then remove it from the list. Do not add a file. `tests/lintFileLists.test.ts` fails when a list has a file that `tests/lintFileLists.baseline.json` lacks.

Two ratchets count what is left. A new file starts with a limit of 0 comments. `tests/commentRatchet.baseline.json` holds the comment count of each file. `tests/tsFlagRatchet.baseline.json` holds the error count under `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. A count can go down and never up. Run `pnpm run ratchet:update` after you remove comments or fix errors.

## Tests

1. Run only the tests for the files that you change.
2. Use `nice -n 10 pnpm exec vitest run <files> --maxWorkers=2`.
3. Run the full suite only when you have a reason, for example a change to `convex/schema.ts`.

Tests for Convex functions use `convex-test`. Put `// @vitest-environment edge-runtime` at the top of each such file. A bug-fix PR must add a test that fails before the fix.

## Environment variables

Do not commit values. `.env*.local` is in `.gitignore`. `.env.example` lists each name. Read a variable only through its env module: `convex/env.ts` or `src/lib/serverEnv.ts`. `tests/envReads.test.ts` fails on other reads. See [ADR 0004](docs/adr/0004-typed-env-config.md).

App variables, in `.env.local` and in the runtime env of each Dokploy app. `src/lib/serverEnv.ts` reads them at runtime. The client gets the Convex URL and the PostHog config from the root route loader, so the image holds no Convex URL and no key:

| Name | Use |
| --- | --- |
| `CONVEX_DEPLOYMENT` | The Convex dev deployment. `convex dev` writes it. |
| `VITE_CONVEX_URL` | The Convex client URL (`*.convex.cloud`). |
| `VITE_CONVEX_SITE_URL` | The Convex HTTP actions URL (`*.convex.site`). The `/api/auth` proxy in `vite.config.ts` and `src/lib/auth-server.ts` use it. |
| `POSTHOG_KEY` | Optional PostHog project API key. Page views and errors go to PostHog only when it is set. See `src/lib/analytics/`. |
| `POSTHOG_HOST` | Optional PostHog ingestion host. The default is `https://us.i.posthog.com`. |

Convex variables, set with `pnpm exec convex env set <NAME> <value>`. `convex/env.ts` reads them at the first use:

| Name | Use |
| --- | --- |
| `SITE_URL` | The app URL, for example `http://localhost:3000`. Better Auth uses it. |
| `BETTER_AUTH_SECRET` | The Better Auth signing secret. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in. |
| `RESEND_API_KEY` | Password reset email. See [ADR 0003](docs/adr/0003-password-reset-email-from-convex.md). |
| `EMAIL_FROM` | Optional sender address. The default is `onboarding@resend.dev`. |
| `OCR_ENGINE` | Optional OCR engine for scanned PDFs: `openrouter` or `docling`. The default is `openrouter`. |
| `DOCLING_URL`, `DOCLING_TOKEN` | The Docling service URL and Bearer token. Only `OCR_ENGINE=docling` needs them. |
| `REFRESH_ENABLED` | Kill-switch of the scheduled Document refresh. Set it to `true` to turn the refresh on. The default is `false`. Each new feature flag follows [ADR 0006](docs/adr/0006-feature-flags-as-convex-kill-switches.md). |
| `OPENROUTER_API_KEY` | Embeddings and Tag selection for the Library, and Fact proposals for review. |
| `MEDIA_WORKER_TOKEN` | The shared secret of the media worker. The worker sends it as a Bearer token to `/media/*`. See #138. |
| `CONVEX_SITE_URL` | Convex sets it. The OAuth endpoints and `/mcp` use it as the issuer and the resource URL. Do not set it. |

The `/mcp` endpoint uses personal access tokens from the Profile tab, not a variable. See [docs/mcp.md](docs/mcp.md).

## Agent merges

An agent may merge its own pull request into `main` when all these conditions are true:

1. All CI checks pass. Do not merge while a check runs or fails.
2. The pull request closes its issue (`Closes #<n>`).
3. Each review comment has a fix or a reply.
4. The pull request does not have the `owner-merge` label.

To merge, run `gh pr merge <number> --squash --delete-branch`. Do not use `--admin`.

These changes wait for the owner. Add the `owner-merge` label and do not merge:

| Change | Paths |
| --- | --- |
| Database schema and data migrations | `convex/schema.ts`, `convex/convex.config.ts` |
| Auth and roles | `convex/auth.ts`, `convex/auth.config.ts`, `convex/userRoles.ts` |
| CI workflows | `.github/workflows/` |
| Agent tooling that runs commands on this machine | `.claude/` |

## Pull requests

1. Open each PR as ready for review, not as a draft.
2. Use the template in `.github/pull_request_template.md`.
3. Add a screenshot for a UI change, and a Mermaid diagram for a changed flow.

## Agent skills

### Issue tracker

Issues live in GitHub Issues for gggfox/mentat (use the `gh` CLI). See `docs/agents/issue-tracker.md`. Use the issue templates in `.github/ISSUE_TEMPLATE/`. Give each issue a type: Bug, Feature or Task. Add the `escaped` label to a Bug that the owner found in normal use.

### Triage labels

The five default triage labels apply. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
