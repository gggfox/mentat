import { internalMutation, mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { ErrorMessage, requireUser } from "./lib";
import { nowMs } from "./lib/time";
import {
  FUTURE_TOLERANCE_MS,
  isWeightInLimits,
  UNIT_BACKFILL_BATCH,
  UNIT_WHEN_MISSING,
  WeightUnit,
  weightLimitMessage,
  weightUnitValidator,
} from "./weightRules";

function requireWeightInLimits(weight: number, unit: WeightUnit = UNIT_WHEN_MISSING) {
  if (!isWeightInLimits(weight, unit)) throw new Error(weightLimitMessage(unit));
}

function requireNotFuture(recordedAt: number) {
  if (recordedAt > nowMs() + FUTURE_TOLERANCE_MS) throw new Error(ErrorMessage.WeightDateInFuture);
}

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
    unit: v.optional(weightUnitValidator),
    recordedAt: v.number(),
    localId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    requireWeightInLimits(args.weight, args.unit);
    requireNotFuture(args.recordedAt);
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
    unit: v.optional(weightUnitValidator),
    recordedAt: v.optional(v.number()),
  },
  handler: async (ctx, { id, weight, unit, recordedAt }) => {
    const userId = await requireUser(ctx);
    const entry = await ctx.db.get(id);
    if (entry?.userId !== userId) throw new Error(ErrorMessage.WeightEntryNotFound);
    requireWeightInLimits(weight, unit ?? entry.unit);
    if (recordedAt !== undefined) requireNotFuture(recordedAt);
    await ctx.db.patch(id, {
      weight,
      ...(unit === undefined ? {} : { unit }),
      ...(recordedAt === undefined ? {} : { recordedAt }),
    });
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

export const backfillUnit = internalMutation({
  args: { userId: v.string(), dryRun: v.boolean() },
  handler: async (ctx, { userId, dryRun }) => {
    const found = await ctx.db
      .query("weightEntries")
      .withIndex("by_userId_and_unit", (q) => q.eq("userId", userId).eq("unit", undefined))
      .take(UNIT_BACKFILL_BATCH + 1);
    const batch = found.slice(0, UNIT_BACKFILL_BATCH);
    if (!dryRun) {
      for (const entry of batch) await ctx.db.patch(entry._id, { unit: WeightUnit.Kg });
    }
    return {
      dryRun,
      withoutUnit: batch.length,
      changed: dryRun ? 0 : batch.length,
      more: found.length > batch.length,
    };
  },
});
