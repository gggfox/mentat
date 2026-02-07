import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

export const getAll = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("weightEntries").collect();
  },
});

export const create = mutation({
  args: {
    weight: v.number(),
    recordedAt: v.number(),
    localId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("weightEntries", args);
  },
});

export const remove = mutation({
  args: { id: v.id("weightEntries") },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
  },
});
