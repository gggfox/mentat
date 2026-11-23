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
