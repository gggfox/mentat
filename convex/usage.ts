import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, query } from "./_generated/server";
import { requireAdmin } from "./lib";
import { REVIEW_USAGE_KINDS, UsageKind, usageKindValidator } from "./library/usage";

const RECENT_EVENT_COUNT = 20;

/** Stores one usage event. The indexing, search, and Tag selection actions call it. */
export const record = internalMutation({
  args: {
    userId: v.string(),
    kind: usageKindValidator,
    documentId: v.optional(v.id("documents")),
    question: v.optional(v.string()),
    model: v.string(),
    tokens: v.number(),
    costUsd: v.number(),
    costIsEstimate: v.boolean(),
    requests: v.number(),
    embedMs: v.number(),
    totalMs: v.number(),
    chunkCount: v.number(),
    topScore: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("usageEvents", args);
  },
});

export type UsageTotals = {
  count: number;
  tokens: number;
  costUsd: number;
  costIsEstimate: boolean;
  averageTotalMs: number;
  averageEmbedMs: number;
};

/** Gets the totals of each kind and the newest usage events of the current admin. */
export const summary = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAdmin(ctx);
    // A personal Library has few events, so the query reads all of them.
    const events = await ctx.db
      .query("usageEvents")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .collect();

    const recent = await Promise.all(
      events.slice(0, RECENT_EVENT_COUNT).map(async (event) => {
        const document = event.documentId ? await ctx.db.get(event.documentId) : null;
        return {
          _id: event._id,
          _creationTime: event._creationTime,
          kind: event.kind,
          label:
            event.kind === UsageKind.Search
              ? (event.question ?? "")
              : (document?.title ?? document?.url ?? "Deleted Document"),
          tokens: event.tokens,
          costUsd: event.costUsd,
          costIsEstimate: event.costIsEstimate,
          totalMs: event.totalMs,
          embedMs: event.embedMs,
          chunkCount: event.chunkCount,
          topScore: event.topScore,
        };
      }),
    );

    return {
      indexing: totals(events.filter((e) => e.kind === UsageKind.Indexing)),
      search: totals(events.filter((e) => e.kind === UsageKind.Search)),
      tagging: totals(events.filter((e) => e.kind === UsageKind.Tagging)),
      vision: totals(events.filter((e) => e.kind === UsageKind.Vision)),
      ocr: totals(events.filter((e) => e.kind === UsageKind.Ocr)),
      review: totals(events.filter((e) => REVIEW_USAGE_KINDS.includes(e.kind))),
      recent,
    };
  },
});

function totals(events: Doc<"usageEvents">[]): UsageTotals {
  const sum = (pick: (e: Doc<"usageEvents">) => number) => events.reduce((total, e) => total + pick(e), 0);
  const count = events.length;
  return {
    count,
    tokens: sum((e) => e.tokens),
    costUsd: sum((e) => e.costUsd),
    costIsEstimate: events.some((e) => e.costIsEstimate),
    averageTotalMs: count ? Math.round(sum((e) => e.totalMs) / count) : 0,
    averageEmbedMs: count ? Math.round(sum((e) => e.embedMs) / count) : 0,
  };
}
