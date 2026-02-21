import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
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
    status: v.union(
      v.literal("planning"),
      v.literal("shopping"),
      v.literal("completed")
    ),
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
});
