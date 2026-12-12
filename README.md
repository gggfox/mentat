# Mentat

Mentat is a personal assistant app for one person. It runs in the browser and installs as a PWA. For the terms, see [GLOSSARY.md](GLOSSARY.md). For the product goals, see [PRODUCT.md](PRODUCT.md).

## What it does

| Tab | Route | What it does |
| --- | --- | --- |
| Groceries | `/`, `/trip/$id` | Grocery trips with items, quantities and prices. |
| Weight | `/weight` | Weight entries and a chart. |
| Habits | `/habits` | Habits and daily habit entries. |
| Library | `/library` | Saved links and text, with chunking, embeddings and vector search. Only an admin can use it. |
| Profile | `/profile` | Account, theme, sign-out, and MCP access tokens for an admin. |

The Library uses a hand-built RAG pipeline. See [ADR 0001](docs/adr/0001-hand-built-rag-pipeline.md).

A spaced-repetition review feature (Facts and Cards, like Anki) is in progress. The plan is in issue #32.

Convex also serves an MCP server at `/mcp` on the Convex site URL. Claude can use it to search and fill the Library. See [docs/mcp.md](docs/mcp.md). An iPhone Shortcut can save a link from the share sheet at `/share`. See [docs/share-shortcut.md](docs/share-shortcut.md).

## Stack

```mermaid
flowchart LR
  B[Browser / PWA] --> S[TanStack Start + React 19]
  S --> C[(Convex)]
  S -- /api/auth --> A[Better Auth on Convex]
  C --> O[OpenRouter embeddings]
  A --> R[Resend email]
```

- **App:** TanStack Start, TanStack Router, React 19, Vite, `vite-plugin-pwa`.
- **Backend:** Convex (database, functions, vector index, HTTP actions).
- **Auth:** Better Auth through `@convex-dev/better-auth`. Email and password, and Google sign-in.
- **Review:** `ts-fsrs` for the review schedule.
- **Tests:** Vitest and `convex-test`.
- **Package manager:** pnpm.

## Setup

1. Install Node.js 22 or later, and pnpm 10.
2. Run `pnpm install`.
3. Run `pnpm exec convex dev`. It creates a Convex deployment and writes `.env.local`.
4. Add the app variables to `.env.local`. See "Environment variables" in [CLAUDE.md](CLAUDE.md).
5. Set the Convex variables with `pnpm exec convex env set <NAME> <value>`.
6. In a second terminal, run `pnpm dev`.
7. Open http://localhost:3000.

To give a user the admin role, run:

```bash
pnpm exec convex run userRoles:setRole '{"email": "you@example.com", "role": "admin"}'
```

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the Vite dev server on port 3000. |
| `pnpm build` | Builds the app into `.output/`. |
| `pnpm start` | Starts the built server from `.output/server/index.mjs`. |
| `pnpm lint` | Type-checks the app and the `convex/` folder with `tsc`. |
| `pnpm test` | Runs the Vitest tests once. |

## Docs

- [CLAUDE.md](CLAUDE.md): rules for agents, commands and environment variables.
- [GLOSSARY.md](GLOSSARY.md): the domain terms.
- [docs/adr/](docs/adr/): the architecture decisions.
- [docs/agents/](docs/agents/): the issue tracker and the triage labels.
