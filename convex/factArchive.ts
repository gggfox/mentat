import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { deleteFactForever, deleteFactWithinLimit, getCards, getOwnFact } from "./facts";
import { ErrorMessage, requireAdmin, requireUser } from "./lib";
import { nowMs } from "./lib/time";
import {
  ARCHIVE_LIMITS,
  archivedByValidator,
  DAY_MS,
  parseArchiveReason,
  toArchiveState,
  type ArchivedBy,
} from "./review/archive";
import { enrich, withWideEvent } from "./wideEvent";

async function setCardsArchived(ctx: MutationCtx, factId: Id<"facts">, archived: boolean) {
  for (const card of await getCards(ctx, factId)) {
    await ctx.db.patch(card._id, { archived: archived ? true : undefined });
  }
}

export async function archiveFact(
  ctx: MutationCtx,
  userId: string,
  id: string,
  archive: { reason: string; by: ArchivedBy },
): Promise<Id<"facts">> {
  const { reason, by } = archive;
  const fact = await getOwnFact(ctx, userId, id);
  if (fact.archivedAt !== undefined) throw new Error(ErrorMessage.FactArchived);
  await ctx.db.patch(fact._id, { archivedAt: nowMs(), archiveReason: parseArchiveReason(reason), archivedBy: by });
  await setCardsArchived(ctx, fact._id, true);
  return fact._id;
}

async function getArchivedFact(ctx: MutationCtx, userId: string, id: string) {
  const fact = await getOwnFact(ctx, userId, id);
  if (fact.archivedAt === undefined) throw new Error(ErrorMessage.FactNotArchived);
  return fact;
}

export const archiveForUser = internalMutation({
  args: { userId: v.string(), id: v.string(), reason: v.string(), by: archivedByValidator },
  handler: async (ctx, { userId, id, reason, by }) => await archiveFact(ctx, userId, id, { reason, by }),
});

function toArchiveRow(fact: Doc<"facts">) {
  const archive = toArchiveState(fact);
  return archive ? [{ id: fact._id, front: fact.front, ...archive }] : [];
}

export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const userId = await requireUser(ctx);
    const page = await ctx.db
      .query("facts")
      .withIndex("by_userId_and_archivedAt", (q) => q.eq("userId", userId).gt("archivedAt", 0))
      .order("desc")
      .paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, ARCHIVE_LIMITS.pageSize) });
    return {
      ...page,
      page: page.page.flatMap(toArchiveRow),
    };
  },
});

export const listForUser = internalQuery({
  args: { userId: v.string(), limit: v.number() },
  handler: async (ctx, { userId, limit }) => {
    const facts = await ctx.db
      .query("facts")
      .withIndex("by_userId_and_archivedAt", (q) => q.eq("userId", userId).gt("archivedAt", 0))
      .order("desc")
      .take(Math.min(limit, ARCHIVE_LIMITS.pageSize));
    return facts.flatMap(toArchiveRow);
  },
});

export const count = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const facts = await ctx.db
      .query("facts")
      .withIndex("by_userId_and_archivedAt", (q) => q.eq("userId", userId).gt("archivedAt", 0))
      .take(ARCHIVE_LIMITS.countLimit + 1);
    return { count: Math.min(facts.length, ARCHIVE_LIMITS.countLimit), more: facts.length > ARCHIVE_LIMITS.countLimit };
  },
});

async function restoreFact(ctx: MutationCtx, userId: string, id: string): Promise<Id<"facts">> {
  const fact = await getArchivedFact(ctx, userId, id);
  await ctx.db.patch(fact._id, { archivedAt: undefined, archiveReason: undefined, archivedBy: undefined });
  await setCardsArchived(ctx, fact._id, false);
  return fact._id;
}

export const restore = mutation({
  args: { id: v.id("facts") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    await restoreFact(ctx, userId, id);
  },
});

export const restoreForUser = internalMutation({
  args: { userId: v.string(), id: v.string() },
  handler: async (ctx, { userId, id }) => await restoreFact(ctx, userId, id),
});

export const deleteForever = mutation({
  args: { id: v.id("facts") },
  handler: async (ctx, { id }) => {
    const userId = await requireAdmin(ctx);
    await getArchivedFact(ctx, userId, id);
    await deleteFactForever(ctx, id);
  },
});

export const deleteExpired = internalMutation({
  args: { batch: v.number() },
  handler: async (ctx, { batch }) =>
    withWideEvent({ kind: "mutation", function: "factArchive:deleteExpired" }, async () => {
      const cutoff = nowMs() - ARCHIVE_LIMITS.keepDays * DAY_MS;
      const expired = await ctx.db
        .query("facts")
        .withIndex("by_archivedAt", (q) => q.gt("archivedAt", 0).lt("archivedAt", cutoff))
        .take(ARCHIVE_LIMITS.deleteBatchSize);
      let rows = 0;
      let deletedCount = 0;
      let full = expired.length === ARCHIVE_LIMITS.deleteBatchSize;
      for (const fact of expired) {
        const result = await deleteFactWithinLimit(ctx, fact._id, ARCHIVE_LIMITS.deletedRowsPerBatch - rows);
        rows += result.deleted;
        if (!result.done) {
          full = true;
          break;
        }
        deletedCount += 1;
      }
      const scheduled = full && batch < ARCHIVE_LIMITS.deleteBatchesPerRun;
      if (scheduled) await ctx.scheduler.runAfter(0, internal.factArchive.deleteExpired, { batch: batch + 1 });
      enrich({
        archive_cleanup: {
          batch,
          deleted_count: deletedCount,
          deleted_rows: rows,
          batch_size: ARCHIVE_LIMITS.deleteBatchSize,
          batch_limit: ARCHIVE_LIMITS.deleteBatchesPerRun,
          scheduled_next: scheduled,
        },
      });
    }),
});
