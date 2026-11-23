---
status: accepted
---

# Hand-built RAG pipeline in place of `@convex-dev/rag`

The Library needs chunking, embeddings, and vector search. We build these steps ourselves on a raw Convex vector index. We do not use the official `@convex-dev/rag` component. The owner wants to learn each RAG step, and our own chunker lets us tune the settings with evals.

```mermaid
flowchart LR
  A[Document text] --> B[Our chunker]
  B --> C[Our embed call]
  C --> D[(Convex vector index)]
  Q[Search question] --> C
  D --> R[Nearest Chunks]
```

## Considered options

- **`@convex-dev/rag`**: less code to maintain. It hides the chunker, the embedding call, and the search. It accepts text embedding models only.
- **Hand-built pipeline** (selected): approximately 200 lines of our own code. Each step is visible and adjustable.

## Consequences

- We maintain the chunker, the embedding call, and the search action.
- A move to the component later needs a data migration from our tables to the component tables.
