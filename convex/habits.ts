import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { ErrorMessage, requireUser } from "./lib";

export const getAll = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    return await ctx.db
      .query("habits")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    color: v.string(),
    type: v.union(v.literal("daily"), v.literal("progress")),
    totalSteps: v.optional(v.number()),
    targetDate: v.optional(v.string()),
    archived: v.boolean(),
    createdAt: v.number(),
    localId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    if (args.localId) {
      const existing = await ctx.db
        .query("habits")
        .withIndex("by_localId", (q) => q.eq("localId", args.localId))
        .first();
      if (existing && existing.userId === userId) return existing._id;
    }
    return await ctx.db.insert("habits", { ...args, userId });
  },
});

export const update = mutation({
  args: {
    id: v.id("habits"),
    name: v.optional(v.string()),
    color: v.optional(v.string()),
    type: v.optional(v.union(v.literal("daily"), v.literal("progress"))),
    totalSteps: v.optional(v.number()),
    targetDate: v.optional(v.string()),
    archived: v.optional(v.boolean()),
  },
  handler: async (ctx, { id, ...fields }) => {
    const userId = await requireUser(ctx);
    const habit = await ctx.db.get(id);
    if (habit?.userId !== userId) throw new Error(ErrorMessage.HabitNotFound);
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
  args: { id: v.id("habits") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const habit = await ctx.db.get(id);
    if (habit?.userId !== userId) throw new Error(ErrorMessage.HabitNotFound);
    const entries = await ctx.db
      .query("habitEntries")
      .withIndex("by_habitId", (q) => q.eq("habitId", habit.localId ?? id))
      .collect();
    for (const entry of entries) {
      await ctx.db.delete(entry._id);
    }
    await ctx.db.delete(id);
  },
});
