import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "../_generated/server";
import { insertItem } from "../items";
import { ErrorMessage } from "../lib";
import { nowMs } from "../lib/time";
import { insertTripItem } from "../tripItems";
import { insertTrip } from "../trips";
import {
  DEFAULT_UNIT,
  GROCERY_LIMITS,
  GroceryError,
  lineTotal,
  matchExactName,
  matchName,
  type NameMatch,
  newLocalId,
  oneOrMany,
  PricingType,
  pricingTypeValidator,
  sameName,
  summarize,
  TripStatus,
  tripStatusValidator,
} from "./rules";

type Ambiguous = { ambiguous: "trip" | "item"; message: string; matchCount: number; candidates: object[] };
type Found<T> = { row: T } | Ambiguous;
type TripLine = { name: string; tripItem: Doc<"tripItems">; item: Doc<"items"> | null };

function found<T>(match: NameMatch<T>, kind: Ambiguous["ambiguous"], view: (row: T) => object): Found<T> | null {
  if (match.kind === "none") return null;
  if (match.kind === "one") return { row: match.row };
  return {
    ambiguous: kind,
    message: `No change was made. Ask the user which ${kind} is correct, then call the tool again with its id.`,
    matchCount: match.rows.length,
    candidates: match.rows.slice(0, GROCERY_LIMITS.maxCandidates).map(view),
  };
}

function tripView(trip: Doc<"trips">) {
  return { id: trip._id, name: trip.name, status: trip.status, createdAt: trip.createdAt };
}

function itemView(item: Doc<"items">) {
  return { id: item._id, name: item.name, category: item.category, pricingType: item.pricingType, unit: item.unit };
}

function lineView({ name, tripItem, item }: TripLine) {
  return {
    id: tripItem._id,
    itemId: tripItem.itemId,
    name,
    category: item?.category,
    unit: item?.unit,
    quantity: tripItem.quantity,
    price: tripItem.price,
    lineTotal: lineTotal(tripItem),
    checked: tripItem.checked,
  };
}

async function newestTrips(ctx: QueryCtx, userId: string): Promise<Doc<"trips">[]> {
  const trips = await ctx.db
    .query("trips")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .order("desc")
    .take(GROCERY_LIMITS.maxTripsRead);
  return trips.sort((a, b) => b.createdAt - a.createdAt);
}

async function findTrip(ctx: QueryCtx, userId: string, trip: string): Promise<Found<Doc<"trips">>> {
  const id = ctx.db.normalizeId("trips", trip);
  if (id) {
    const row = await ctx.db.get(id);
    if (row?.userId !== userId) throw new ConvexError(ErrorMessage.TripNotFound);
    return { row };
  }
  const result = found(matchName(await newestTrips(ctx, userId), trip), "trip", tripView);
  if (!result) throw new ConvexError(ErrorMessage.TripNotFound);
  return result;
}

async function tripLines(ctx: QueryCtx, userId: string, tripId: Id<"trips">): Promise<TripLine[]> {
  const tripItems = await ctx.db
    .query("tripItems")
    .withIndex("by_tripId", (q) => q.eq("tripId", tripId))
    .take(GROCERY_LIMITS.maxItemsPerTrip);
  return await Promise.all(
    tripItems
      .filter((tripItem) => tripItem.userId === userId)
      .map(async (tripItem) => {
        const row = await ctx.db.get(tripItem.itemId);
        const item = row?.userId === userId ? row : null;
        return { name: item?.name ?? "Unknown", tripItem, item };
      }),
  );
}

function findLine(ctx: QueryCtx, lines: TripLine[], item: string): Found<TripLine> {
  const tripItemId = ctx.db.normalizeId("tripItems", item);
  const itemId = ctx.db.normalizeId("items", item);
  if (tripItemId ?? itemId) {
    const rows = lines.filter(({ tripItem }) => tripItem._id === tripItemId || tripItem.itemId === itemId);
    const result = found(oneOrMany(rows), "item", lineView);
    if (!result) throw new ConvexError(ErrorMessage.TripItemNotFound);
    return result;
  }
  const result = found(matchName(lines, item), "item", lineView);
  if (!result) throw new ConvexError(ErrorMessage.TripItemNotFound);
  return result;
}

async function tripResult(ctx: QueryCtx, userId: string, trip: Doc<"trips">) {
  const lines = await tripLines(ctx, userId, trip._id);
  return { ...tripView(trip), ...summarize(lines.map(({ tripItem }) => tripItem)) };
}

async function lineResult(ctx: QueryCtx, trip: Doc<"trips">, id: Id<"tripItems">) {
  const lines = await tripLines(ctx, trip.userId ?? "", trip._id);
  const line = lines.find(({ tripItem }) => tripItem._id === id);
  return {
    trip: { ...tripView(trip), ...summarize(lines.map(({ tripItem }) => tripItem)) },
    item: line ? lineView(line) : null,
  };
}

function requireOpen(trip: Doc<"trips">): void {
  if (trip.status === TripStatus.Completed) throw new ConvexError(GroceryError.TripCompleted);
}

async function findOpenLine(ctx: QueryCtx, userId: string, args: { trip: string; item: string }) {
  const trip = await findTrip(ctx, userId, args.trip);
  if ("ambiguous" in trip) return trip;
  requireOpen(trip.row);
  const line = findLine(ctx, await tripLines(ctx, userId, trip.row._id), args.item);
  return "ambiguous" in line ? line : { trip: trip.row, line: line.row };
}

export const listTrips = internalQuery({
  args: { userId: v.string(), status: v.optional(tripStatusValidator), limit: v.number() },
  handler: async (ctx, { userId, status, limit }) => {
    const trips = await newestTrips(ctx, userId);
    return trips
      .filter((trip) => !status || trip.status === status)
      .slice(0, Math.min(limit, GROCERY_LIMITS.maxTripList))
      .map(tripView);
  },
});

export const getTrip = internalQuery({
  args: { userId: v.string(), trip: v.string() },
  handler: async (ctx, { userId, trip }) => {
    const result = await findTrip(ctx, userId, trip);
    if ("ambiguous" in result) return result;
    const lines = await tripLines(ctx, userId, result.row._id);
    return {
      ...tripView(result.row),
      ...summarize(lines.map(({ tripItem }) => tripItem)),
      items: lines.map(lineView),
    };
  },
});

export const createTrip = internalMutation({
  args: { userId: v.string(), name: v.string() },
  handler: async (ctx, { userId, name }) => {
    const open = (await newestTrips(ctx, userId)).find(
      (trip) => trip.status === TripStatus.Planning && sameName(trip.name, name),
    );
    if (open) return { ...tripView(open), duplicate: true };
    const row = { name, createdAt: nowMs(), status: TripStatus.Planning, localId: newLocalId() };
    const id = await insertTrip(ctx, userId, row);
    return { id, name, status: row.status, createdAt: row.createdAt, duplicate: false };
  },
});

export const setTripStatus = internalMutation({
  args: { userId: v.string(), trip: v.string(), status: tripStatusValidator },
  handler: async (ctx, { userId, trip, status }) => {
    const result = await findTrip(ctx, userId, trip);
    if ("ambiguous" in result) return result;
    await ctx.db.patch(result.row._id, { status });
    return await tripResult(ctx, userId, { ...result.row, status });
  },
});

async function findItem(ctx: QueryCtx, userId: string, item: string): Promise<Found<Doc<"items">> | null> {
  if (ctx.db.normalizeId("tripItems", item) ?? ctx.db.normalizeId("trips", item)) {
    throw new ConvexError(ErrorMessage.ItemNotFound);
  }
  const id = ctx.db.normalizeId("items", item);
  if (id) {
    const row = await ctx.db.get(id);
    if (row?.userId !== userId) throw new ConvexError(ErrorMessage.ItemNotFound);
    return { row };
  }
  const items = await ctx.db
    .query("items")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .take(GROCERY_LIMITS.maxItemsPerUser + 1);
  if (items.length > GROCERY_LIMITS.maxItemsPerUser) throw new ConvexError(GroceryError.TooManyItems);
  const result = found(matchExactName(items, item), "item", itemView);
  if (!result && items.length === GROCERY_LIMITS.maxItemsPerUser) throw new ConvexError(GroceryError.TooManyItems);
  return result;
}

const newItemFields = {
  emoji: v.optional(v.string()),
  category: v.optional(v.string()),
  pricingType: v.optional(pricingTypeValidator),
  unit: v.optional(v.string()),
};

type NewItem = { name: string; emoji?: string; category?: string; pricingType?: PricingType; unit?: string };

async function createItem(ctx: MutationCtx, userId: string, fields: NewItem): Promise<Id<"items">> {
  const pricingType = fields.pricingType ?? PricingType.Unit;
  return await insertItem(ctx, userId, {
    ...fields,
    pricingType,
    unit: fields.unit ?? DEFAULT_UNIT[pricingType],
    localId: newLocalId(),
  });
}

export const addTripItem = internalMutation({
  args: {
    userId: v.string(),
    trip: v.string(),
    item: v.string(),
    quantity: v.number(),
    price: v.optional(v.number()),
    ...newItemFields,
  },
  handler: async (ctx, { userId, trip: tripName, item: itemName, quantity, price, ...newItem }) => {
    const trip = await findTrip(ctx, userId, tripName);
    if ("ambiguous" in trip) return trip;
    requireOpen(trip.row);
    const lines = await tripLines(ctx, userId, trip.row._id);

    const item = await findItem(ctx, userId, itemName);
    if (item && "ambiguous" in item) return item;
    const onTrip = lines.find(({ tripItem }) => tripItem.itemId === item?.row._id);
    if (onTrip) {
      const result = await lineResult(ctx, trip.row, onTrip.tripItem._id);
      return { ...result, alreadyOnTrip: true, newItem: false };
    }
    if (lines.length >= GROCERY_LIMITS.maxItemsPerTrip) throw new ConvexError(GroceryError.TripFull);

    const itemId = item?.row._id ?? (await createItem(ctx, userId, { name: itemName, ...newItem }));
    const id = await insertTripItem(ctx, userId, {
      tripId: trip.row._id,
      itemId,
      quantity,
      ...(price === undefined ? {} : { price }),
      localId: newLocalId(),
    });
    return { ...(await lineResult(ctx, trip.row, id)), alreadyOnTrip: false, newItem: !item };
  },
});

export const updateTripItem = internalMutation({
  args: {
    userId: v.string(),
    trip: v.string(),
    item: v.string(),
    changes: v.object({
      quantity: v.optional(v.number()),
      price: v.optional(v.number()),
      checked: v.optional(v.boolean()),
    }),
  },
  handler: async (ctx, { userId, changes, ...names }) => {
    const result = await findOpenLine(ctx, userId, names);
    if ("ambiguous" in result) return result;
    const id = result.line.tripItem._id;
    await ctx.db.patch(id, changes);
    return await lineResult(ctx, result.trip, id);
  },
});

export const removeTripItem = internalMutation({
  args: { userId: v.string(), trip: v.string(), item: v.string() },
  handler: async (ctx, { userId, ...names }) => {
    const result = await findOpenLine(ctx, userId, names);
    if ("ambiguous" in result) return result;
    await ctx.db.delete(result.line.tripItem._id);
    return { trip: await tripResult(ctx, userId, result.trip), removed: lineView(result.line) };
  },
});
