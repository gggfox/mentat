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
| `pnpm eval:retrieval` | Runs the retrieval eval and the rebuild of all Chunks. See "Retrieval eval". |

## Retrieval eval

The retrieval eval measures the quality of the Library search. Use it to tune the chunker and the embedding model.

```mermaid
flowchart LR
  Q[evals/retrieval-questions.json] --> R[eval:retrieval run]
  R --> S[Search action: top 5 Chunks]
  S --> M[Hit rate and mean reciprocal rank]
  M --> F[evals/runs/*.json with the settings]
  C[Change chunker or model] --> B[eval:retrieval rebuild]
  B --> R
```

Start when the Library has 30 Documents with at least 3 Tags. With fewer Documents, the right one is in the top 5 by chance.

Each question and each rebuild makes paid embedding calls through OpenRouter. Run them only when you want the cost.

1. Copy `evals/retrieval-questions.example.json` to `evals/retrieval-questions.json`.
2. Write about 20 questions. Give each question the `expectedUrl` of the Document that must answer it. A question list has 1 to 50 questions.
3. Find your user ID. The user must be an admin. Each command below needs `--user <user ID>`.
4. Run `pnpm eval:retrieval run --user <user ID> --label base`. Add `-- --prod` at the end to use the production deployment.
5. Read the report: the hit rate in the top 5 Chunks, the mean reciprocal rank (MRR), and the questions without a hit.
6. Change `CHUNKER_CONFIG` or `EMBEDDING_CONFIG`, and deploy the change.
7. Run `pnpm eval:retrieval rebuild --user <user ID> --yes`. It makes all Chunks again from the stored text, with the current settings and model. It handles 20 Documents in each call and stops after 100 Documents. Use `--page`, `--max` and `--cursor` to change this. A rebuild adds the new Chunks of a Document before it deletes the old ones. If a call fails, run the rebuild again: it is safe to repeat.
8. Run `pnpm eval:retrieval run --user <user ID> --label new`.
9. Run `pnpm eval:retrieval compare <first run file> <second run file>` to compare two runs.

Each run is saved in `evals/runs/` (not in git) with its settings: the embedding model, the chunker settings, the top K and the count of ready Documents.

## Docs

- [CLAUDE.md](CLAUDE.md): rules for agents, commands and environment variables.
- [GLOSSARY.md](GLOSSARY.md): the domain terms.
- [docs/adr/](docs/adr/): the architecture decisions.
- [docs/agents/](docs/agents/): the issue tracker and the triage labels.
