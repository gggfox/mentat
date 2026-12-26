import { paginationOptsValidator } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import { query, type MutationCtx } from "../_generated/server";
import { requireAdmin } from "../lib";
import { nowMs } from "../lib/time";
import { BOOKMARK_LIMITS } from "./rules";
import { changeTotals, getTotals } from "./totals";

export type HistoryEntry = Omit<Doc<"bookmarkHistory">, "_id" | "_creationTime" | "userId" | "at">;

export async function recordHistory(
  ctx: MutationCtx,
  userId: string,
  entries: readonly HistoryEntry[],
): Promise<Id<"bookmarkHistory">[]> {
  const at = nowMs();
  const ids: Id<"bookmarkHistory">[] = [];
  for (const entry of entries) ids.push(await ctx.db.insert("bookmarkHistory", { ...entry, userId, at }));
  await changeTotals(ctx, userId, { history: entries.length });
  await trimHistory(ctx, userId);
  return ids;
}

async function trimHistory(ctx: MutationCtx, userId: string): Promise<void> {
  const excess = (await getTotals(ctx, userId)).history - BOOKMARK_LIMITS.historyPerUser;
  if (excess <= 0) return;
  const oldest = await ctx.db
    .query("bookmarkHistory")
    .withIndex("by_userId_and_at", (q) => q.eq("userId", userId))
    .take(excess);
  for (const entry of oldest) await ctx.db.delete(entry._id);
  await changeTotals(ctx, userId, { history: -oldest.length });
}

function toHistoryView(entry: Doc<"bookmarkHistory">) {
  return {
    id: entry._id,
    at: entry.at,
    action: entry.action,
    actor: entry.actor,
    bookmarkId: entry.bookmarkId ?? null,
    title: entry.title ?? null,
    url: entry.url ?? null,
    folderBefore: entry.folderBefore ?? null,
    folderAfter: entry.folderAfter ?? null,
    count: entry.count,
    importCounts: entry.importCounts ?? null,
  };
}

export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const userId = await requireAdmin(ctx);
    const page = await ctx.db
      .query("bookmarkHistory")
      .withIndex("by_userId_and_at", (q) => q.eq("userId", userId))
      .order("desc")
      .paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, BOOKMARK_LIMITS.pageSize) });
    return { ...page, page: page.page.map(toHistoryView) };
  },
});
