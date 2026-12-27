---
status: accepted
---

# A `tags` table and one link table for each tagged thing

A Tag merge must find all Documents with a Tag. Convex cannot index the items of an array field. So the Tags are rows in a `tags` table, and a `documentTags` link table holds one row for each Tag on a Document. The `position` field of a link row keeps the order of relevance.

```mermaid
erDiagram
  TAGS ||--o{ DOCUMENT_TAGS : "by_tagId"
  DOCUMENTS ||--|{ DOCUMENT_TAGS : "by_documentId_and_position"
  TAGS ||--o{ FACT_TAGS : "by_tagId"
  FACTS ||--|{ FACT_TAGS : "by_factId_and_position"
  TAGS ||--o{ BOOKMARK_TAGS : "by_tagId"
  BOOKMARKS ||--o{ BOOKMARK_TAGS : "by_bookmarkId_and_position"
```

## Considered options

- **Tag names as strings on each row** (the `facts` table does this now): simple, but a Tag merge and a Tag filter must read all rows of the user.
- **An array of Tag IDs on each row**: the order is clear, but a Tag merge must also read all rows of the user.
- **A `tags` table and a link table** (selected): a Tag merge and a Tag filter read only the link rows of one Tag, with an index.

## Consequences

- Facts use a `factTags` table of the same shape. The migration `migrations:moveFactTags` moved the old `tags` strings of the `facts` table to `factTags` rows. Issue #70 removed the migration and the old field. A Tag merge also changes the `factTags` rows.
- Bookmarks use a `bookmarkTags` table of the same shape. A Bookmark can have no Tag. A Tag merge also changes the `bookmarkTags` rows.
- Each list of Documents reads up to five link rows and five Tags for each Document.
- Two Tags of one user cannot have the same lowercase name.
