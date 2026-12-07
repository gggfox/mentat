# Product

## What Mentat is

Mentat is a personal assistant app. It keeps small daily tools in one place: groceries, weight, habits, a Library of saved content, and review of Facts.

## For whom

Mentat has one owner, who is also the main user. A user with the member role can use the free features. Only an admin can use the features that cost money, such as the Library. See "Role" in [GLOSSARY.md](GLOSSARY.md).

## Goals

1. Make daily tracking fast on a phone. The app installs as a PWA.
2. Keep the content that the owner saves, and find it again with search.
3. Help the owner remember Facts with spaced-repetition review (issue #32).
4. Let AI agents search and add content through MCP tools ([docs/mcp.md](docs/mcp.md)).
5. Let the owner learn each step of the stack. For example, the Library uses a hand-built RAG pipeline ([ADR 0001](docs/adr/0001-hand-built-rag-pipeline.md)).

## Not goals

- Many users or teams. Shared Documents are "later" work (issue #21).
- A native iOS or Android app.
- Team process, such as code owners or review rotas.

## Constraints

- Keep the running cost low. The Library records the cost of each embedding call as a Usage event.
- No production deploy yet. Issue #38 tracks the production standards.
