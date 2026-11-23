import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { ErrorMessage, requireUser } from "./lib";

export const getAll = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    return await ctx.db
      .query("weightEntries")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
  },
});

export const create = mutation({
  args: {
    weight: v.number(),
    recordedAt: v.number(),
    localId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    return await ctx.db.insert("weightEntries", {
      ...args,
      userId,
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("weightEntries"),
    weight: v.number(),
  },
  handler: async (ctx, { id, weight }) => {
    const userId = await requireUser(ctx);
    const entry = await ctx.db.get(id);
    if (entry?.userId !== userId) throw new Error(ErrorMessage.WeightEntryNotFound);
    await ctx.db.patch(id, { weight });
  },
});

export const remove = mutation({
  args: { id: v.id("weightEntries") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const entry = await ctx.db.get(id);
    if (entry?.userId !== userId) throw new Error(ErrorMessage.WeightEntryNotFound);
    await ctx.db.delete(id);
  },
});
