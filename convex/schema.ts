import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { roleValidator } from "./lib";
import { documentKindValidator, documentStatusValidator } from "./library/document";

export default defineSchema({
  userRoles: defineTable({
    userId: v.string(),
    role: roleValidator,
  }).index("by_userId", ["userId"]),

  /** One thing that a user saved to the Library. See GLOSSARY.md. */
  documents: defineTable({
    userId: v.string(),
    /** The link as the user pasted it. */
    url: v.string(),
    /** The link without tracking parameters. The duplicate check uses it. */
    cleanUrl: v.string(),
    title: v.optional(v.string()),
    note: v.optional(v.string()),
    kind: documentKindValidator,
    status: documentStatusValidator,
    /** The cause of the failure, when the status is "failed". */
    error: v.optional(v.string()),
    /** The full text, in Convex file storage. It can be larger than one Convex document. */
    textFileId: v.optional(v.id("_storage")),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_and_cleanUrl", ["userId", "cleanUrl"]),

  /** A named part of a Document. See GLOSSARY.md. */
  sections: defineTable({
    userId: v.string(),
    documentId: v.id("documents"),
    /** The heading text. Text before the first heading has an empty heading. */
    heading: v.string(),
    order: v.number(),
  }).index("by_documentId", ["documentId"]),

  /** One part of the text of a Section, with its vector. A search returns Chunks. */
  chunks: defineTable({
    /** The owner of the Chunk. The vector index filters by it. */
    userId: v.string(),
    documentId: v.id("documents"),
    sectionId: v.id("sections"),
    text: v.string(),
    /** The order of the Chunk in its Section, from 0. */
    order: v.number(),
    embedding: v.array(v.float64()),
    /** The embedding model that made the vector. */
    model: v.string(),
  })
    .index("by_documentId", ["documentId"])
    .vectorIndex("by_embedding", {
      vectorField: "embedding",
      dimensions: 1536,
      filterFields: ["userId"],
    }),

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
    recordedAt: v.number(),
    localId: v.optional(v.string()),
    userId: v.optional(v.string()),
  })
    .index("by_localId", ["localId"])
    .index("by_userId", ["userId"]),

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
});
