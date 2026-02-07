import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

export const getAll = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("trips").collect();
  },
});

export const get = query({
  args: { id: v.id("trips") },
  handler: async (ctx, { id }) => {
    return await ctx.db.get(id);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    createdAt: v.number(),
    status: v.union(
      v.literal("planning"),
      v.literal("shopping"),
      v.literal("completed")
    ),
    localId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("trips", args);
  },
});

export const updateStatus = mutation({
  args: {
    id: v.id("trips"),
    status: v.union(
      v.literal("planning"),
      v.literal("shopping"),
      v.literal("completed")
    ),
  },
  handler: async (ctx, { id, status }) => {
    await ctx.db.patch(id, { status });
  },
});

export const update = mutation({
  args: {
    id: v.id("trips"),
    name: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("planning"),
        v.literal("shopping"),
        v.literal("completed")
      )
    ),
  },
  handler: async (ctx, { id, ...fields }) => {
    const updates: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) updates[key] = value;
    }
    if (Object.keys(updates).length > 0) {
      await ctx.db.patch(id, updates);
    }
  },
});

export const remove = mutation({
  args: { id: v.id("trips") },
  handler: async (ctx, { id }) => {
    // Delete all trip items first
    const tripItems = await ctx.db
      .query("tripItems")
      .withIndex("by_tripId", (q) => q.eq("tripId", id))
      .collect();
    for (const item of tripItems) {
      await ctx.db.delete(item._id);
    }
    await ctx.db.delete(id);
  },
});
