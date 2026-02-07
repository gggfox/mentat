import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

export const getAll = query({
  handler: async (ctx) => {
    const allTripItems = await ctx.db.query("tripItems").collect();
    const enriched = await Promise.all(
      allTripItems.map(async (ti) => {
        const trip = await ctx.db.get(ti.tripId);
        const item = await ctx.db.get(ti.itemId);
        return {
          ...ti,
          tripLocalId: trip?.localId ?? undefined,
          itemLocalId: item?.localId ?? undefined,
        };
      })
    );
    return enriched;
  },
});

export const getByTrip = query({
  args: { tripId: v.id("trips") },
  handler: async (ctx, { tripId }) => {
    const tripItems = await ctx.db
      .query("tripItems")
      .withIndex("by_tripId", (q) => q.eq("tripId", tripId))
      .collect();

    // Enrich with item data
    const enriched = await Promise.all(
      tripItems.map(async (ti) => {
        const item = await ctx.db.get(ti.itemId);
        return { ...ti, item };
      })
    );

    return enriched;
  },
});

export const add = mutation({
  args: {
    tripId: v.id("trips"),
    itemId: v.id("items"),
    quantity: v.number(),
    price: v.optional(v.number()),
    localId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("tripItems", {
      ...args,
      checked: false,
    });
  },
});

export const updatePrice = mutation({
  args: {
    id: v.id("tripItems"),
    price: v.number(),
  },
  handler: async (ctx, { id, price }) => {
    await ctx.db.patch(id, { price });
  },
});

export const updateQuantity = mutation({
  args: {
    id: v.id("tripItems"),
    quantity: v.number(),
  },
  handler: async (ctx, { id, quantity }) => {
    await ctx.db.patch(id, { quantity });
  },
});

export const toggleChecked = mutation({
  args: { id: v.id("tripItems") },
  handler: async (ctx, { id }) => {
    const item = await ctx.db.get(id);
    if (!item) throw new Error("Trip item not found");
    await ctx.db.patch(id, { checked: !item.checked });
  },
});

export const remove = mutation({
  args: { id: v.id("tripItems") },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
  },
});

export const priceHistory = query({
  args: { itemId: v.id("items") },
  handler: async (ctx, { itemId }) => {
    const entries = await ctx.db
      .query("tripItems")
      .withIndex("by_itemId", (q) => q.eq("itemId", itemId))
      .collect();

    // Only include entries that have a price set
    const withPrice = entries.filter((e) => e.price !== undefined);

    // Enrich with trip data for dates
    const enriched = await Promise.all(
      withPrice.map(async (entry) => {
        const trip = await ctx.db.get(entry.tripId);
        return {
          price: entry.price!,
          quantity: entry.quantity,
          date: trip?.createdAt ?? 0,
          tripName: trip?.name ?? "Unknown",
        };
      })
    );

    return enriched.sort((a, b) => b.date - a.date);
  },
});

export const lastPrice = query({
  args: { itemId: v.id("items") },
  handler: async (ctx, { itemId }) => {
    const entries = await ctx.db
      .query("tripItems")
      .withIndex("by_itemId", (q) => q.eq("itemId", itemId))
      .collect();

    const withPrice = entries
      .filter((e) => e.price !== undefined)
      .sort((a, b) => b._creationTime - a._creationTime);

    return withPrice.length > 0 ? withPrice[0].price : null;
  },
});
