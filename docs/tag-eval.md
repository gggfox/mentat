# Tag eval

The Tag eval measures how well the LLM selects Tags. The expected Tags come from your manual Tag edits.

```mermaid
flowchart LR
  A[Manual Tag edit in the app] --> B[tagEdits row: before and after]
  B --> C[tagEval:listCases: newest edit of each Document]
  C --> D[tagEval:run: LLM selects Tags again]
  D --> E[Score: precision, recall, first Tag hit]
```

## Scores

| Score | Meaning |
| --- | --- |
| `precision` | The part of the selected Tags that you kept. |
| `recall` | The part of your Tags that the LLM selected. |
| `firstTagHitRate` | The part of the cases where the first selected Tag is one of your Tags. |

A case that fails (bad LLM answer or missing text) counts as 0 in each average. `failedCount` shows how many cases failed.

## How to run it

Each case is one paid LLM call (`TAG_MODEL_CONFIG.model`). The run needs a required `limit` from 1 to 50.

1. Edit the Tags of some Documents in the app. Each edit that changes the Tags is one test record.
2. Open the Convex dashboard of the deployment. Go to Functions.
3. Run the function `tagEval:run` with `{ "userId": "<your user id>", "limit": 10 }`.
4. Read the summary: `caseCount`, `failedCount`, `precision`, `recall`, `firstTagHitRate`.

Each run adds usage events of the kind `tagging`. They show in the Library usage tab.

With fewer than 20 cases, use the score only as a rough guide. The Tag list of the user is part of the prompt, so the LLM can see the edited Tags. This makes the score higher than it is for a new Document.
