import type { WithoutSystemFields } from "convex/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { type MutationCtx, mutation, query } from "./_generated/server";
import { ErrorMessage, requireUser } from "./lib";

export const getAll = query({
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const allTripItems = await ctx.db
      .query("tripItems")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
    const enriched = await Promise.all(
      allTripItems.map(async (ti) => {
        const trip = await ctx.db.get(ti.tripId);
        const item = await ctx.db.get(ti.itemId);
        return {
          ...ti,
          tripLocalId: trip?.localId ?? trip?._id,
          itemLocalId: item?.localId ?? item?._id,
        };
      }),
    );
    return enriched;
  },
});

export const getByTrip = query({
  args: { tripId: v.id("trips") },
  handler: async (ctx, { tripId }) => {
    const userId = await requireUser(ctx);
    const trip = await ctx.db.get(tripId);
    if (trip?.userId !== userId) return [];

    const tripItems = (
      await ctx.db
        .query("tripItems")
        .withIndex("by_tripId", (q) => q.eq("tripId", tripId))
        .collect()
    ).filter((ti) => ti.userId === userId);

    const enriched = await Promise.all(
      tripItems.map(async (ti) => {
        const item = await ctx.db.get(ti.itemId);
        return { ...ti, item };
      }),
    );

    return enriched;
  },
});

export async function insertTripItem(
  ctx: MutationCtx,
  userId: string,
  args: Omit<WithoutSystemFields<Doc<"tripItems">>, "userId" | "checked">,
): Promise<Id<"tripItems">> {
  const trip = await ctx.db.get(args.tripId);
  if (trip?.userId !== userId) throw new Error(ErrorMessage.TripNotFound);
  const item = await ctx.db.get(args.itemId);
  if (item?.userId !== userId) throw new Error(ErrorMessage.ItemNotFound);
  if (args.localId) {
    const existing = await ctx.db
      .query("tripItems")
      .withIndex("by_localId", (q) => q.eq("localId", args.localId))
      .first();
    if (existing && existing.userId === userId) return existing._id;
  }
  return await ctx.db.insert("tripItems", {
    ...args,
    checked: false,
    userId,
  });
}

export const add = mutation({
  args: {
    tripId: v.id("trips"),
    itemId: v.id("items"),
    quantity: v.number(),
    price: v.optional(v.number()),
    localId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    return await insertTripItem(ctx, userId, args);
  },
});

export const updatePrice = mutation({
  args: {
    id: v.id("tripItems"),
    price: v.number(),
  },
  handler: async (ctx, { id, price }) => {
    const userId = await requireUser(ctx);
    const ti = await ctx.db.get(id);
    if (ti?.userId !== userId) throw new Error(ErrorMessage.TripItemNotFound);
    await ctx.db.patch(id, { price });
  },
});

export const updateQuantity = mutation({
  args: {
    id: v.id("tripItems"),
    quantity: v.number(),
  },
  handler: async (ctx, { id, quantity }) => {
    const userId = await requireUser(ctx);
    const ti = await ctx.db.get(id);
    if (ti?.userId !== userId) throw new Error(ErrorMessage.TripItemNotFound);
    await ctx.db.patch(id, { quantity });
  },
});

export const toggleChecked = mutation({
  args: { id: v.id("tripItems") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const item = await ctx.db.get(id);
    if (item?.userId !== userId) throw new Error(ErrorMessage.TripItemNotFound);
    await ctx.db.patch(id, { checked: !item.checked });
  },
});

export const remove = mutation({
  args: { id: v.id("tripItems") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const ti = await ctx.db.get(id);
    if (ti?.userId !== userId) throw new Error(ErrorMessage.TripItemNotFound);
    await ctx.db.delete(id);
  },
});

export const priceHistory = query({
  args: { itemId: v.id("items") },
  handler: async (ctx, { itemId }) => {
    const userId = await requireUser(ctx);
    const item = await ctx.db.get(itemId);
    if (item?.userId !== userId) return [];

    const entries = await ctx.db
      .query("tripItems")
      .withIndex("by_itemId", (q) => q.eq("itemId", itemId))
      .collect();

    const withPrice = entries.flatMap((e) =>
      e.userId === userId && e.price !== undefined ? [{ ...e, price: e.price }] : [],
    );

    const enriched = await Promise.all(
      withPrice.map(async (entry) => {
        const trip = await ctx.db.get(entry.tripId);
        return {
          price: entry.price,
          quantity: entry.quantity,
          date: trip?.createdAt ?? 0,
          tripName: trip?.name ?? "Unknown",
        };
      }),
    );

    return enriched.sort((a, b) => b.date - a.date);
  },
});

export const lastPrice = query({
  args: { itemId: v.id("items") },
  handler: async (ctx, { itemId }) => {
    const userId = await requireUser(ctx);
    const item = await ctx.db.get(itemId);
    if (item?.userId !== userId) return null;

    const entries = await ctx.db
      .query("tripItems")
      .withIndex("by_itemId", (q) => q.eq("itemId", itemId))
      .collect();

    const withPrice = entries
      .filter((e) => e.userId === userId && e.price !== undefined)
      .sort((a, b) => b._creationTime - a._creationTime);

    return withPrice.length > 0 ? withPrice[0].price : null;
  },
});
