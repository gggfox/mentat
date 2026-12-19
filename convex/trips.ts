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
      .query("trips")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
  },
});

export const get = query({
  args: { id: v.id("trips") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const trip = await ctx.db.get(id);
    if (trip?.userId !== userId) return null;
    return trip;
  },
});

export async function insertTrip(
  ctx: MutationCtx,
  userId: string,
  args: Omit<WithoutSystemFields<Doc<"trips">>, "userId">,
): Promise<Id<"trips">> {
  if (args.localId) {
    const existing = await ctx.db
      .query("trips")
      .withIndex("by_localId", (q) => q.eq("localId", args.localId))
      .first();
    if (existing && existing.userId === userId) return existing._id;
  }
  return await ctx.db.insert("trips", {
    ...args,
    userId,
  });
}

export const create = mutation({
  args: {
    name: v.string(),
    createdAt: v.number(),
    status: v.union(v.literal("planning"), v.literal("completed")),
    localId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    return await insertTrip(ctx, userId, args);
  },
});

export const updateStatus = mutation({
  args: {
    id: v.id("trips"),
    status: v.union(v.literal("planning"), v.literal("completed")),
  },
  handler: async (ctx, { id, status }) => {
    const userId = await requireUser(ctx);
    const trip = await ctx.db.get(id);
    if (trip?.userId !== userId) throw new Error(ErrorMessage.TripNotFound);
    await ctx.db.patch(id, { status });
  },
});

export const update = mutation({
  args: {
    id: v.id("trips"),
    name: v.optional(v.string()),
    status: v.optional(v.union(v.literal("planning"), v.literal("completed"))),
  },
  handler: async (ctx, { id, ...fields }) => {
    const userId = await requireUser(ctx);
    const trip = await ctx.db.get(id);
    if (trip?.userId !== userId) throw new Error(ErrorMessage.TripNotFound);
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
    const userId = await requireUser(ctx);
    const trip = await ctx.db.get(id);
    if (trip?.userId !== userId) throw new Error(ErrorMessage.TripNotFound);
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
