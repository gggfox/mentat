import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { bookmarkActionValidator, bookmarkActorValidator, importCountsValidator } from "./bookmarks/rules";
import { roleValidator } from "./lib";
import { documentKindValidator, documentStatusValidator, progressValidator } from "./library/document";
import { mediaJobStatusValidator } from "./library/media";
import { sectionPlanValidator } from "./library/pdfPlan";
import { usageKindValidator } from "./library/usage";
import { cardDirectionValidator, factTypeValidator } from "./review/fact";
import { linkKindValidator, linkStatusValidator } from "./review/linkQueue";
import { archivedByValidator } from "./review/archive";
import { sourceValidator } from "./review/source";
import { proposalStatusValidator, runStatusValidator } from "./review/proposalRules";
import { reviewSourceValidator } from "./review/voiceGrade";
import { gradeValidator, scheduleStateValidator, scheduleValidator } from "./review/validators";
import { attemptKindValidator, recordKindValidator, studySectionValidator } from "./study/rules";
import { weightUnitValidator } from "./weightRules";

export default defineSchema({
  userRoles: defineTable({
    userId: v.string(),
    role: roleValidator,
  }).index("by_userId", ["userId"]),

  accessTokens: defineTable({
    userId: v.string(),
    name: v.string(),
    tokenHash: v.string(),
    prefix: v.string(),
    lastUsedAt: v.optional(v.number()),
  })
    .index("by_userId", ["userId"])
    .index("by_tokenHash", ["tokenHash"]),

  oauthClients: defineTable({
    clientId: v.string(),
    name: v.string(),
    redirectUris: v.array(v.string()),
  }).index("by_clientId", ["clientId"]),

  oauthRequests: defineTable({
    clientId: v.string(),
    redirectUri: v.string(),
    state: v.optional(v.string()),
    codeChallenge: v.string(),
    resource: v.string(),
    expiresAt: v.number(),
    codeHash: v.optional(v.string()),
    userId: v.optional(v.string()),
  })
    .index("by_codeHash", ["codeHash"])
    .index("by_clientId", ["clientId"])
    .index("by_expiresAt", ["expiresAt"]),

  oauthGrants: defineTable({
    userId: v.string(),
    clientId: v.string(),
    resource: v.string(),
    scope: v.string(),
    lastUsedAt: v.optional(v.number()),
  })
    .index("by_userId", ["userId"])
    .index("by_clientId", ["clientId"]),

  oauthTokens: defineTable({
    grantId: v.id("oauthGrants"),
    kind: v.union(v.literal("access"), v.literal("refresh")),
    tokenHash: v.string(),
    expiresAt: v.number(),
    rotatedAt: v.optional(v.number()),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_grantId", ["grantId"])
    .index("by_expiresAt", ["expiresAt"]),

  /** One thing that a user saved to the Library. See GLOSSARY.md. */
  documents: defineTable({
    userId: v.string(),
    /** The link as the user pasted it. */
    url: v.string(),
    /** The link without tracking parameters. The duplicate check uses it. */
    cleanUrl: v.string(),
    title: v.optional(v.string()),
    note: v.optional(v.string()),
    /** The Markdown of a written Document. */
    body: v.optional(v.string()),
    kind: documentKindValidator,
    status: documentStatusValidator,
    /** The cause of the failure, when the status is "failed". */
    error: v.optional(v.string()),
    /** The full text, in Convex file storage. It can be larger than one Convex document. */
    textFileId: v.optional(v.id("_storage")),
    /** The original picture, in Convex file storage. Only a picture Document has it. */
    imageFileId: v.optional(v.id("_storage")),
    diagramFileId: v.optional(v.id("_storage")),
    /** The uploaded file of a PDF Document, in Convex file storage. */
    fileId: v.optional(v.id("_storage")),
    fileName: v.optional(v.string()),
    /** The SHA-256 hash of the uploaded file. The duplicate check uses it. */
    fileHash: v.optional(v.string()),
    progress: v.optional(progressValidator),
    refreshedAt: v.optional(v.number()),
    pdf: v.optional(
      v.object({
        pageCount: v.number(),
        sections: v.array(sectionPlanValidator),
        /** The first page that no extraction batch read yet. */
        nextPage: v.number(),
        /** The files with the text of the pages that the app read so far. */
        partFileIds: v.array(v.id("_storage")),
        /** The count of pages that have text. */
        textPages: v.number(),
        ocrNextPage: v.optional(v.number()),
      }),
    ),
    epub: v.optional(
      v.object({
        authors: v.array(v.string()),
        pictureCount: v.number(),
        uploadedCount: v.number(),
        uploadedBytes: v.number(),
        uploadActiveAt: v.number(),
      }),
    ),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_and_cleanUrl", ["userId", "cleanUrl"])
    .index("by_userId_and_fileHash", ["userId", "fileHash"])
    .index("by_fileId", ["fileId"])
    .index("by_imageFileId", ["imageFileId"])
    .index("by_kind_and_status_and_refreshedAt", ["kind", "status", "refreshedAt"]),

  /** An image or a diagram that a user put in a Fact or a written Document. Markdown links to it as `mentat-file:<storageId>`. */
  editorFiles: defineTable({
    userId: v.string(),
    storageId: v.id("_storage"),
    /** The size in bytes. `EDITOR_FILE_LIMITS.maxBytesPerUser` limits the sum of these sizes for each user. */
    size: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_storageId", ["storageId"]),

  mediaJobs: defineTable({
    userId: v.string(),
    documentId: v.id("documents"),
    status: mediaJobStatusValidator,
    attempt: v.number(),
    leaseUntil: v.number(),
    error: v.optional(v.string()),
    audioSeconds: v.optional(v.number()),
  })
    .index("by_documentId", ["documentId"])
    .index("by_status_and_leaseUntil", ["status", "leaseUntil"])
    .index("by_userId_and_status", ["userId", "status"]),

  linkQueue: defineTable({
    userId: v.string(),
    url: v.string(),
    cleanUrl: v.string(),
    note: v.optional(v.string()),
    kind: linkKindValidator,
    status: linkStatusValidator,
    startedAt: v.optional(v.number()),
    finishedAt: v.optional(v.number()),
    factIds: v.optional(v.array(v.id("facts"))),
    error: v.optional(v.string()),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_and_status", ["userId", "status"])
    .index("by_userId_and_cleanUrl_and_status", ["userId", "cleanUrl", "status"])
    .index("by_status_and_startedAt", ["status", "startedAt"]),

  /** One row. The unused upload cleanup checked all files up to `checkedUntil`. */
  uploadSweeps: defineTable({
    /** The `_creationTime` of the last file in `_storage` that the cleanup checked. */
    checkedUntil: v.number(),
  }),

  /** The Tags of one user. See GLOSSARY.md. */
  tags: defineTable({
    userId: v.string(),
    name: v.string(),
    /** The lowercase name. Two Tags of one user never have the same key. */
    key: v.string(),
  }).index("by_userId_and_key", ["userId", "key"]),

  /** One Tag on one Document. The positions of a Document go from 0, the most relevant Tag first. */
  documentTags: defineTable({
    userId: v.string(),
    documentId: v.id("documents"),
    tagId: v.id("tags"),
    position: v.number(),
  })
    .index("by_documentId_and_position", ["documentId", "position"])
    .index("by_tagId", ["tagId"]),

  /** One manual change of the Tags of a Document. The Tag eval uses these records as test data. */
  tagEdits: defineTable({
    userId: v.string(),
    documentId: v.id("documents"),
    /** The Tag names before the change, in order. */
    before: v.array(v.string()),
    /** The Tag names after the change, in order. */
    after: v.array(v.string()),
  }).index("by_userId", ["userId"]),

  /** A named part of a Document. See GLOSSARY.md. */
  sections: defineTable({
    userId: v.string(),
    documentId: v.id("documents"),
    /** The heading text. Text before the first heading has an empty heading. */
    heading: v.string(),
    order: v.number(),
    level: v.optional(v.number()),
    parentId: v.optional(v.id("sections")),
    textStart: v.optional(v.number()),
    charCount: v.optional(v.number()),
  })
    .index("by_documentId", ["documentId"])
    .index("by_documentId_and_order", ["documentId", "order"])
    .index("by_documentId_and_parentId_and_order", ["documentId", "parentId", "order"]),

  figures: defineTable({
    userId: v.string(),
    documentId: v.id("documents"),
    sectionId: v.optional(v.id("sections")),
    path: v.string(),
    fileId: v.id("_storage"),
    size: v.number(),
    width: v.number(),
    height: v.number(),
    caption: v.string(),
    order: v.number(),
  })
    .index("by_documentId_and_path", ["documentId", "path"])
    .index("by_sectionId_and_order", ["sectionId", "order"])
    .index("by_fileId", ["fileId"]),

  /** One part of the text of a Section, with its vector. A search returns Chunks. */
  chunks: defineTable({
    /** The owner of the Chunk. The vector index filters by it. */
    userId: v.string(),
    documentId: v.id("documents"),
    sectionId: v.id("sections"),
    text: v.string(),
    /** The order of the Chunk in its Section, from 0. */
    order: v.number(),
    startSeconds: v.optional(v.number()),
    embedding: v.array(v.float64()),
    /** The embedding model that made the vector. */
    model: v.string(),
  })
    .index("by_documentId", ["documentId"])
    .searchIndex("search_text", { searchField: "text", filterFields: ["userId"] })
    .vectorIndex("by_embedding", {
      vectorField: "embedding",
      dimensions: 1536,
      filterFields: ["userId"],
    }),

  /** One indexing run, one search, or one Tag selection, one picture description, with its model cost and its time. See GLOSSARY.md. */
  usageEvents: defineTable({
    userId: v.string(),
    kind: usageKindValidator,
    /** The Document of an indexing run or a Tag selection. */
    documentId: v.optional(v.id("documents")),
    /** The question of a search, cut to a short length. */
    question: v.optional(v.string()),
    model: v.string(),
    tokens: v.number(),
    costUsd: v.number(),
    /** True when OpenRouter sent no cost, so the app calculated it from the price. */
    costIsEstimate: v.boolean(),
    /** The count of model requests. */
    requests: v.number(),
    /** The time of the model calls only. */
    embedMs: v.number(),
    /** The time of the full indexing run or the full search. */
    totalMs: v.number(),
    /** Chunks made by an indexing run, or Chunks returned by a search. It is 0 for a Tag selection. */
    chunkCount: v.number(),
    /** The score of the nearest Chunk of a search. */
    topScore: v.optional(v.number()),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_and_kind", ["userId", "kind"]),

  /** One thing that the user wants to remember. It makes one or more Cards. See GLOSSARY.md. */
  facts: defineTable({
    userId: v.string(),
    type: factTypeValidator,
    /** Markdown. */
    front: v.string(),
    /** Markdown. */
    back: v.string(),
    documentId: v.optional(v.id("documents")),
    quote: v.optional(v.string()),
    /** Multiple choice only. Markdown strings. */
    choices: v.optional(v.array(v.string())),
    /** Multiple choice only. The index of the correct Choice. */
    answerIndex: v.optional(v.number()),
    /** Multiple choice only. Markdown, shown after the user answers. */
    explanation: v.optional(v.string()),
    importId: v.optional(v.string()),
    source: v.optional(sourceValidator),
    archivedAt: v.optional(v.number()),
    archiveReason: v.optional(v.string()),
    archivedBy: v.optional(archivedByValidator),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_and_importId", ["userId", "importId"])
    .index("by_userId_and_archivedAt", ["userId", "archivedAt"])
    .index("by_archivedAt", ["archivedAt"]),

  /** One Tag on one Fact. The positions of a Fact go from 0, the most relevant Tag first. */
  factTags: defineTable({
    userId: v.string(),
    factId: v.id("facts"),
    tagId: v.id("tags"),
    position: v.number(),
  })
    .index("by_factId_and_position", ["factId", "position"])
    .index("by_tagId", ["tagId"]),

  /** One direction of a Fact, with its own FSRS schedule. See GLOSSARY.md. */
  cards: defineTable({
    userId: v.string(),
    factId: v.id("facts"),
    direction: cardDirectionValidator,
    clozeIndex: v.optional(v.number()),
    paused: v.boolean(),
    archived: v.optional(v.boolean()),
    schedule: scheduleValidator,
  })
    .index("by_factId", ["factId"])
    .index("by_userId_and_archived_and_paused_and_state_and_dueAt", [
      "userId",
      "archived",
      "paused",
      "schedule.state",
      "schedule.dueAt",
    ]),

  /** A Fact that an LLM proposes from a Document. See GLOSSARY.md. Flagged proposals stay for a later eval set. */
  factProposals: defineTable({
    userId: v.string(),
    documentId: v.id("documents"),
    runId: v.id("factProposalRuns"),
    front: v.string(),
    back: v.string(),
    quote: v.string(),
    /** False when the Quote is not in the Document text. */
    quoteFound: v.boolean(),
    /** The Tags that the Fact gets when the user accepts it, the most relevant Tag first. */
    tags: v.array(v.string()),
    status: proposalStatusValidator,
    flagReason: v.optional(v.string()),
    /** The Fact that the user made from the proposal. */
    factId: v.optional(v.id("facts")),
  })
    .index("by_documentId_and_status", ["documentId", "status"])
    .index("by_userId_and_status", ["userId", "status"]),

  /** One LLM run that makes Fact proposals for one Document. */
  factProposalRuns: defineTable({
    userId: v.string(),
    documentId: v.id("documents"),
    status: runStatusValidator,
    /** The highest cost of the run. The daily review budget counts it until the run finishes. */
    reservedUsd: v.number(),
    error: v.optional(v.string()),
  })
    .index("by_documentId", ["documentId"])
    .index("by_userId_and_status", ["userId", "status"]),

  /** One grading of one Card. See GLOSSARY.md. */
  reviews: defineTable({
    userId: v.string(),
    cardId: v.id("cards"),
    grade: gradeValidator,
    reviewedAt: v.number(),
    stateBefore: scheduleStateValidator,
    source: v.optional(reviewSourceValidator),
    suggestedGrade: v.optional(gradeValidator),
    answerTranscript: v.optional(v.string()),
  })
    .index("by_cardId", ["cardId"])
    .index("by_userId_and_reviewedAt", ["userId", "reviewedAt"]),

  studySessions: defineTable({
    userId: v.string(),
    documentId: v.id("documents"),
    documentTitle: v.string(),
    sections: v.array(studySectionValidator),
    goal: v.optional(v.string()),
    startedAt: v.number(),
    startedBy: archivedByValidator,
    finishedAt: v.optional(v.number()),
    summary: v.optional(v.string()),
    nextStep: v.optional(v.string()),
    currentSectionId: v.optional(v.id("sections")),
    currentFigureId: v.optional(v.id("figures")),
    attemptCount: v.number(),
  })
    .index("by_userId_and_startedAt", ["userId", "startedAt"])
    .index("by_userId_and_finishedAt", ["userId", "finishedAt"])
    .index("by_userId_and_documentId_and_startedAt", ["userId", "documentId", "startedAt"]),

  studyAttempts: defineTable({
    userId: v.string(),
    sessionId: v.id("studySessions"),
    sectionId: v.id("sections"),
    kind: attemptKindValidator,
    prompt: v.string(),
    answer: v.string(),
    score: v.number(),
    gaps: v.array(v.string()),
  }).index("by_sessionId", ["sessionId"]),

  learningRecords: defineTable({
    userId: v.string(),
    documentId: v.optional(v.id("documents")),
    sectionId: v.optional(v.id("sections")),
    sessionId: v.id("studySessions"),
    location: v.optional(v.string()),
    kind: recordKindValidator,
    text: v.string(),
    evidence: v.optional(v.string()),
    supersededBy: v.optional(v.id("learningRecords")),
  })
    .index("by_userId_and_supersededBy", ["userId", "supersededBy"])
    .index("by_userId_and_documentId_and_supersededBy", ["userId", "documentId", "supersededBy"]),

  items: defineTable({
    name: v.string(),
    emoji: v.optional(v.string()),
    category: v.optional(v.string()),
    pricingType: v.union(v.literal("unit"), v.literal("weight")),
    unit: v.string(),
    localId: v.optional(v.string()),
    userId: v.optional(v.string()),
  })
    .index("by_localId", ["localId"])
    .index("by_userId", ["userId"]),

  trips: defineTable({
    name: v.string(),
    createdAt: v.number(),
    status: v.union(v.literal("planning"), v.literal("completed")),
    localId: v.optional(v.string()),
    userId: v.optional(v.string()),
  })
    .index("by_localId", ["localId"])
    .index("by_userId", ["userId"]),

  tripItems: defineTable({
    tripId: v.id("trips"),
    itemId: v.id("items"),
    quantity: v.number(),
    price: v.optional(v.number()),
    checked: v.boolean(),
    localId: v.optional(v.string()),
    userId: v.optional(v.string()),
  })
    .index("by_tripId", ["tripId"])
    .index("by_itemId", ["itemId"])
    .index("by_localId", ["localId"])
    .index("by_userId", ["userId"]),

  weightEntries: defineTable({
    weight: v.number(),
    unit: v.optional(weightUnitValidator),
    recordedAt: v.number(),
    localId: v.optional(v.string()),
    userId: v.optional(v.string()),
  })
    .index("by_localId", ["localId"])
    .index("by_userId", ["userId"])
    .index("by_userId_and_unit", ["userId", "unit"]),

  habits: defineTable({
    name: v.string(),
    color: v.string(),
    emoji: v.optional(v.string()),
    type: v.union(v.literal("daily"), v.literal("progress")),
    totalSteps: v.optional(v.number()),
    targetDate: v.optional(v.string()),
    archived: v.boolean(),
    createdAt: v.number(),
    localId: v.optional(v.string()),
    userId: v.optional(v.string()),
  })
    .index("by_localId", ["localId"])
    .index("by_userId", ["userId"]),

  habitEntries: defineTable({
    habitId: v.string(),
    date: v.string(),
    completed: v.boolean(),
    value: v.optional(v.number()),
    localId: v.optional(v.string()),
    userId: v.optional(v.string()),
  })
    .index("by_habitId", ["habitId"])
    .index("by_date", ["date"])
    .index("by_localId", ["localId"])
    .index("by_userId", ["userId"]),

  tabPreferences: defineTable({
    userId: v.string(),
    pinned: v.array(v.string()),
  }).index("by_userId", ["userId"]),

  bookmarks: defineTable({
    userId: v.string(),
    url: v.string(),
    urlKey: v.string(),
    title: v.string(),
    folder: v.array(v.string()),
    searchText: v.string(),
    archivedAt: v.optional(v.number()),
    archivedBy: v.optional(bookmarkActorValidator),
  })
    .index("by_userId_and_urlKey", ["userId", "urlKey"])
    .index("by_userId_and_archivedAt", ["userId", "archivedAt"])
    .index("by_userId_and_archivedAt_and_folder", ["userId", "archivedAt", "folder"])
    .index("by_archivedAt", ["archivedAt"])
    .searchIndex("search_searchText", {
      searchField: "searchText",
      filterFields: ["userId", "archivedAt", "folder"],
    }),

  bookmarkTags: defineTable({
    userId: v.string(),
    bookmarkId: v.id("bookmarks"),
    tagId: v.id("tags"),
    position: v.number(),
  })
    .index("by_bookmarkId_and_position", ["bookmarkId", "position"])
    .index("by_tagId", ["tagId"]),

  bookmarkHistory: defineTable({
    userId: v.string(),
    at: v.number(),
    action: bookmarkActionValidator,
    actor: bookmarkActorValidator,
    bookmarkId: v.optional(v.id("bookmarks")),
    title: v.optional(v.string()),
    url: v.optional(v.string()),
    folderBefore: v.optional(v.array(v.string())),
    folderAfter: v.optional(v.array(v.string())),
    count: v.number(),
    importCounts: v.optional(importCountsValidator),
  })
    .index("by_userId_and_at", ["userId", "at"])
    .index("by_at", ["at"]),

  bookmarkTotals: defineTable({
    userId: v.string(),
    bookmarks: v.number(),
    history: v.number(),
  }).index("by_userId", ["userId"]),
});
