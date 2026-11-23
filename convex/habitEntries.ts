import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { ErrorMessage, requireUser } from "./lib";

export const getAll = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    return await ctx.db
      .query("habitEntries")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
  },
});

export const upsert = mutation({
  args: {
    habitId: v.string(),
    date: v.string(),
    completed: v.boolean(),
    value: v.optional(v.number()),
    localId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    if (args.localId) {
      const existing = await ctx.db
        .query("habitEntries")
        .withIndex("by_localId", (q) => q.eq("localId", args.localId))
        .first();
      if (existing && existing.userId === userId) {
        await ctx.db.patch(existing._id, {
          completed: args.completed,
          value: args.value,
        });
        return existing._id;
      }
    }
    return await ctx.db.insert("habitEntries", { ...args, userId });
  },
});

export const remove = mutation({
  args: { id: v.id("habitEntries") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const entry = await ctx.db.get(id);
    if (entry?.userId !== userId) throw new Error(ErrorMessage.HabitEntryNotFound);
    await ctx.db.delete(id);
  },
});
