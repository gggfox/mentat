import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { nowMs } from "../lib/time";
import { DAY_MS } from "../review/archive";
import { deleteBookmarkTags } from "../tags";
import { enrich, withWideEvent } from "../wideEvent";
import { BOOKMARK_LIMITS } from "./rules";
import { changeTotals } from "./totals";

const BATCH_SIZE = BOOKMARK_LIMITS.cleanupBatchSize;

function countByUser(rows: readonly { userId: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { userId } of rows) counts.set(userId, (counts.get(userId) ?? 0) + 1);
  return counts;
}

async function deleteOldBookmarks(ctx: MutationCtx): Promise<number> {
  const cutoff = nowMs() - BOOKMARK_LIMITS.archiveDays * DAY_MS;
  const expired = await ctx.db
    .query("bookmarks")
    .withIndex("by_archivedAt", (q) => q.gt("archivedAt", 0).lte("archivedAt", cutoff))
    .take(BATCH_SIZE);
  for (const bookmark of expired) {
    await deleteBookmarkTags(ctx, bookmark._id);
    await ctx.db.delete(bookmark._id);
  }
  for (const [userId, count] of countByUser(expired)) await changeTotals(ctx, userId, { bookmarks: -count });
  return expired.length;
}

async function deleteOldHistory(ctx: MutationCtx): Promise<number> {
  const cutoff = nowMs() - BOOKMARK_LIMITS.historyDays * DAY_MS;
  const expired = await ctx.db
    .query("bookmarkHistory")
    .withIndex("by_at", (q) => q.lte("at", cutoff))
    .take(BATCH_SIZE);
  for (const entry of expired) await ctx.db.delete(entry._id);
  for (const [userId, count] of countByUser(expired)) await changeTotals(ctx, userId, { history: -count });
  return expired.length;
}

export const deleteExpired = internalMutation({
  args: { batch: v.number() },
  handler: async (ctx, { batch }) =>
    withWideEvent({ kind: "mutation", function: "bookmarks/cleanup:deleteExpired" }, async () => {
      const bookmarks = await deleteOldBookmarks(ctx);
      const history = await deleteOldHistory(ctx);
      const full = bookmarks === BATCH_SIZE || history === BATCH_SIZE;
      const scheduled = full && batch < BOOKMARK_LIMITS.cleanupBatchesPerRun;
      if (scheduled) await ctx.scheduler.runAfter(0, internal.bookmarks.cleanup.deleteExpired, { batch: batch + 1 });
      enrich({
        archive_cleanup: {
          batch,
          deleted_count: bookmarks,
          deleted_rows: bookmarks + history,
          batch_size: BATCH_SIZE,
          batch_limit: BOOKMARK_LIMITS.cleanupBatchesPerRun,
          scheduled_next: scheduled,
        },
      });
    }),
});
