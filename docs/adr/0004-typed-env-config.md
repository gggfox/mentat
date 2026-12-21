---
status: accepted
---

# Typed env config and wide-event logging

Before this ADR, many files read `process.env` directly. A missing variable gave `undefined` and failed late, with no clear error. Logs were free-form `console` calls, so the cost and the time of the Library pipeline were hard to see.

```mermaid
flowchart LR
  A[auth.ts] --> E[convex/env.ts]
  B[library/embed.ts] --> E
  E --> P[process.env]
  S[src/lib/auth-server.ts] --> SE[src/lib/serverEnv.ts] --> P
  R[src/routes/__root.tsx] --> L[src/lib/publicConfig.ts] --> SE
```

## Decision: one env module for each runtime

| Runtime | Module | When it reads |
| --- | --- | --- |
| Convex | `convex/env.ts` | At the first use, in the function that needs the variable |
| App server | `src/lib/serverEnv.ts` | At the first auth request |
| Client | none | The root route loader gets the Convex URL and the PostHog config from `src/lib/publicConfig.ts`. The image holds no URL and no key (#160, #163) |

1. Each module validates its variables with `zod`. `parseEnv` is a pure function, so a test gives it a plain object.
2. A bad or missing variable throws one `EnvError`. The error names each bad variable and never shows a value.
3. `convexEnv("A", "B")` checks only the named variables. Convex loads all modules before the deployment variables exist, and a function must not fail because of a variable that it does not use.
4. `convex/http.ts` uses `registerRoutesLazy`. `registerRoutes` calls `createAuth` at module load, and then the auth variables would be necessary to load any module.
5. The Convex module is `convex/env.ts`, not `convex/lib/env.ts`. A `convex/lib/` folder next to `convex/lib.ts` makes the import `./lib` unclear.
6. `.env.example` lists each name, with no values.

### Enforcement

There is no linter yet (issue #35). `tests/envReads.test.ts` reads each code file in `convex/`, `src/`, `scripts/`, `tests/` and the repo root. It fails when a file outside the allow-list reads `process.env` or `import.meta.env`.

The allow-list:

| Path | Reason |
| --- | --- |
| `convex/env.ts`, `src/lib/serverEnv.ts` | The env modules |
| `vite.config.ts` | The dev proxy runs in the Vite process, before the app modules load |
| `scripts/pr-evidence-gate.ts` | A CI script that reads `GITHUB_ACTIONS` |
| `tests/envReads.test.ts` | The test holds the patterns as text |

When Biome arrives, replace the test with `style/noProcessEnv` and keep the same allow-list.

### Add a variable

1. Add the name and its schema to the module of the runtime.
2. Add the name to `.env.example` and to the tables in `CLAUDE.md`.
3. Read it with `convexEnv`, `serverEnv` or `clientEnv`. Never read the environment directly.

## Decision: wide events in Convex

`convex/wideEvent.ts` logs one JSON event for each unit of work. `withWideEvent` runs the work and logs the event one time, on success and on failure. Code adds fields with `enrich`. An `AsyncLocalStorage` holds the current event, so deep code such as `embedTexts` adds to it with no extra parameter.

1. Units of work: each public Library mutation and action, each Library pipeline action (extraction, indexing, Tag selection, PDF steps), each `/mcp` request, and the password reset email.
2. Each event has `wide_event`, `service`, `timestamp`, `request_id`, `kind`, `function`, `outcome` and `duration_ms`.
3. Each paid model call adds to the `embedding` or `tagging` group: `model`, `calls`, `tokens`, `cost_usd`, `cost_is_estimate` and `duration_ms`.
4. Business fields: `user.id`, `document.*` (ID, kind and counts), `search.*` (counts and top score), `tag_merge.*`, `http.*` and `mcp.*` (JSON-RPC method and tool name only).
5. The outcome is `client_error` for an `ErrorMessage` error or an HTTP 4xx status. It is `error` for other failures, and for a failure that the code catches and records with `recordError`, for example a failed Document.
6. The event never holds secrets, tokens, email addresses, links, notes, questions, or Document text. `error.message` has no links and no long hex values, and has at most 500 characters.

## Consequences

- A missing Convex variable fails the first function that needs it, with a message that names the variable and the command to set it.
- Each Library unit of work writes one searchable line in the Convex logs. The cost of an MCP request shows on its own event.
- The `usageEvents` table stays. It feeds the Usage page. The wide events are for diagnosis.
- Functions outside the Library still have no wide events. Add them with `withWideEvent` when the work needs them.
