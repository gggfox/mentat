import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

export const getAll = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("items").collect();
  },
});

export const search = query({
  args: { query: v.string() },
  handler: async (ctx, { query }) => {
    const all = await ctx.db.query("items").collect();
    const lower = query.toLowerCase();
    return all.filter(
      (item) =>
        item.name.toLowerCase().includes(lower) ||
        item.category?.toLowerCase().includes(lower)
    );
  },
});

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
    return await ctx.db.insert("items", args);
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
    await ctx.db.delete(id);
  },
});
