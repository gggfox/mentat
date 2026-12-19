import type { WithoutSystemFields } from "convex/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { type MutationCtx, mutation, query } from "./_generated/server";
import { ErrorMessage, requireUser } from "./lib";

export const getAll = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    return await ctx.db
      .query("items")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
  },
});

export const search = query({
  args: { query: v.string() },
  handler: async (ctx, { query }) => {
    const userId = await requireUser(ctx);
    const all = await ctx.db
      .query("items")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
    const lower = query.toLowerCase();
    return all.filter(
      (item) => item.name.toLowerCase().includes(lower) || item.category?.toLowerCase().includes(lower),
    );
  },
});

export async function insertItem(
  ctx: MutationCtx,
  userId: string,
  args: Omit<WithoutSystemFields<Doc<"items">>, "userId">,
): Promise<Id<"items">> {
  if (args.localId) {
    const existing = await ctx.db
      .query("items")
      .withIndex("by_localId", (q) => q.eq("localId", args.localId))
      .first();
    if (existing && existing.userId === userId) return existing._id;
  }
  return await ctx.db.insert("items", {
    ...args,
    userId,
  });
}

export const create = mutation({
  args: {
    name: v.string(),
    emoji: v.optional(v.string()),
    category: v.optional(v.string()),
    pricingType: v.union(v.literal("unit"), v.literal("weight")),
    unit: v.string(),
    localId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    return await insertItem(ctx, userId, args);
  },
});

export const update = mutation({
  args: {
    id: v.id("items"),
    name: v.optional(v.string()),
    emoji: v.optional(v.string()),
    category: v.optional(v.string()),
    pricingType: v.optional(v.union(v.literal("unit"), v.literal("weight"))),
    unit: v.optional(v.string()),
  },
  handler: async (ctx, { id, ...fields }) => {
    const userId = await requireUser(ctx);
    const item = await ctx.db.get(id);
    if (item?.userId !== userId) throw new Error(ErrorMessage.ItemNotFound);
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
  args: { id: v.id("items") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const item = await ctx.db.get(id);
    if (item?.userId !== userId) throw new Error(ErrorMessage.ItemNotFound);
    await ctx.db.delete(id);
  },
});
