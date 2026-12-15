---
status: accepted
---

# Feature flags are Convex kill-switches

Mentat has one owner and one production deployment. A flag service adds cost and a new dependency for no gain. The first flag, `REFRESH_ENABLED` (#38), is a Convex variable. This ADR makes it the rule for each next flag.

```mermaid
flowchart LR
  A["NAME_ENABLED in CONVEX_ENV_SHAPE"] --> B["flagEnabled('NAME_ENABLED')"]
  B -->|value is 'true'| C[Feature on]
  B -->|'false' or not set| D[Feature off]
  T[convex/env.test.ts] -. checks each *_ENABLED .-> A
```

## Decision

1. A flag is a Convex variable with the name `<FEATURE>_ENABLED`.
2. Its schema in `convex/env.ts` is `flag`: the values `true` or `false`, and the default `false`. A new deployment has each feature off.
3. Code reads a flag only with `flagEnabled(name)`. It returns a boolean.
4. The unit of work adds the flag value to its wide event, for example `refresh_run.enabled`.
5. Use a flag for work that costs money, writes data on a schedule, or can harm production data. Do not use a flag for normal UI changes.
6. Set a flag with `pnpm exec convex env set <NAME> true`. Each deployment (dev, staging, production) has its own value. Turn it on in staging first.
7. Remove the flag, its schema entry and its table row in `CLAUDE.md` when the feature is on in production and stays on.

## Enforcement

`convex/env.test.ts` reads each `*_ENABLED` name in `CONVEX_ENV_SHAPE`. It fails when a flag is not off by default, or accepts a value other than `true` or `false`.

## Consequences

- To turn a feature off in production, the owner runs one command. There is no deploy.
- A flag cannot hold a percentage or a user list. Mentat has one user, so it needs neither.
