import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { ErrorMessage, requireUser } from "./lib";
import { nowMs } from "./lib/time";
import {
  canRemove,
  isOpen,
  LINK_QUEUE_LIMITS,
  LINK_STALE_MS,
  LinkQueueError,
  LinkStatus,
  linkStatusValidator,
  parseFailure,
  parseLink,
  parseNote,
  type LinkStatusValue,
} from "./review/linkQueue";
import { enrich, withWideEvent } from "./wideEvent";

async function getOwnItem(ctx: QueryCtx, userId: string, id: string): Promise<Doc<"linkQueue">> {
  const itemId = ctx.db.normalizeId("linkQueue", id);
  const item = itemId ? await ctx.db.get(itemId) : null;
  if (item?.userId !== userId) throw new Error(LinkQueueError.NotFound);
  return item;
}

async function countStatus(ctx: QueryCtx, userId: string, status: LinkStatusValue, limit: number): Promise<number> {
  const rows = await ctx.db
    .query("linkQueue")
    .withIndex("by_userId_and_status", (q) => q.eq("userId", userId).eq("status", status))
    .take(limit);
  return rows.length;
}

async function requireRoom(ctx: QueryCtx, userId: string): Promise<void> {
  const limit = LINK_QUEUE_LIMITS.openItems;
  const queued = await countStatus(ctx, userId, LinkStatus.Queued, limit);
  const inProgress = await countStatus(ctx, userId, LinkStatus.InProgress, limit - queued + 1);
  if (queued + inProgress >= limit) throw new Error(LinkQueueError.TooManyOpen);
}

async function findOpenDuplicate(ctx: QueryCtx, userId: string, clean: string) {
  for (const status of [LinkStatus.Queued, LinkStatus.InProgress]) {
    const found = await ctx.db
      .query("linkQueue")
      .withIndex("by_userId_and_cleanUrl_and_status", (q) =>
        q.eq("userId", userId).eq("cleanUrl", clean).eq("status", status),
      )
      .first();
    if (found) return found;
  }
  return null;
}

async function addLink(ctx: MutationCtx, userId: string, input: { url: string; note?: string | undefined }) {
  const link = parseLink(input.url);
  if (!link) throw new Error(ErrorMessage.InvalidLink);
  const note = parseNote(input.note);
  const duplicate = await findOpenDuplicate(ctx, userId, link.cleanUrl);
  if (duplicate) return { id: duplicate._id, duplicate: true };
  await requireRoom(ctx, userId);
  const id = await ctx.db.insert("linkQueue", {
    userId,
    url: link.url,
    cleanUrl: link.cleanUrl,
    kind: link.kind,
    status: LinkStatus.Queued,
    ...(note === undefined ? {} : { note }),
  });
  return { id, duplicate: false };
}

async function retryLink(ctx: MutationCtx, userId: string, id: string) {
  const item = await getOwnItem(ctx, userId, id);
  if (item.status !== LinkStatus.Failed) throw new Error(LinkQueueError.NotFailed);
  await requireRoom(ctx, userId);
  await ctx.db.patch(item._id, {
    status: LinkStatus.Queued,
    startedAt: undefined,
    finishedAt: undefined,
    error: undefined,
  });
}

async function removeLink(ctx: MutationCtx, userId: string, id: string) {
  const item = await getOwnItem(ctx, userId, id);
  if (!canRemove(item.status)) throw new Error(LinkQueueError.NotRemovable);
  await ctx.db.delete(item._id);
}

export const add = mutation({
  args: { url: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, args) => addLink(ctx, await requireUser(ctx), args),
});

export const retry = mutation({
  args: { id: v.id("linkQueue") },
  handler: async (ctx, { id }) => retryLink(ctx, await requireUser(ctx), id),
});

export const remove = mutation({
  args: { id: v.id("linkQueue") },
  handler: async (ctx, { id }) => removeLink(ctx, await requireUser(ctx), id),
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const items = await ctx.db
      .query("linkQueue")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .take(LINK_QUEUE_LIMITS.listItems);
    return Promise.all(
      items.map(async (item) => {
        const ids = item.factIds ?? [];
        const shown = await Promise.all(ids.slice(0, LINK_QUEUE_LIMITS.factsShown).map((id) => ctx.db.get(id)));
        return {
          id: item._id,
          url: item.url,
          note: item.note ?? null,
          kind: item.kind,
          status: item.status,
          error: item.error ?? null,
          factCount: ids.length,
          facts: shown.flatMap((fact) => (fact?.userId === userId ? [{ id: fact._id, front: fact.front }] : [])),
        };
      }),
    );
  },
});

function toView(item: Doc<"linkQueue">) {
  return {
    id: item._id,
    url: item.url,
    note: item.note ?? null,
    kind: item.kind,
    status: item.status,
    startedAt: item.startedAt ?? null,
    finishedAt: item.finishedAt ?? null,
    factIds: item.factIds ?? [],
    error: item.error ?? null,
  };
}

export const listForUser = internalQuery({
  args: { userId: v.string(), status: v.optional(linkStatusValidator), limit: v.number() },
  handler: async (ctx, { userId, status, limit }) => {
    const count = Math.min(limit, LINK_QUEUE_LIMITS.listItems);
    const rows = status
      ? await ctx.db
          .query("linkQueue")
          .withIndex("by_userId_and_status", (q) => q.eq("userId", userId).eq("status", status))
          .order(isOpen(status) ? "asc" : "desc")
          .take(count)
      : await ctx.db
          .query("linkQueue")
          .withIndex("by_userId", (q) => q.eq("userId", userId))
          .order("desc")
          .take(count);
    return rows.map(toView);
  },
});

export const startForUser = internalMutation({
  args: { userId: v.string(), id: v.optional(v.string()) },
  handler: async (ctx, { userId, id }) => {
    const item = id
      ? await getOwnItem(ctx, userId, id)
      : await ctx.db
          .query("linkQueue")
          .withIndex("by_userId_and_status", (q) => q.eq("userId", userId).eq("status", LinkStatus.Queued))
          .first();
    if (!item) return null;
    if (item.status !== LinkStatus.Queued) throw new Error(LinkQueueError.NotQueued);
    await ctx.db.patch(item._id, { status: LinkStatus.InProgress, startedAt: nowMs() });
    return toView({ ...item, status: LinkStatus.InProgress, startedAt: nowMs() });
  },
});

async function requireInProgress(ctx: QueryCtx, userId: string, id: string) {
  const item = await getOwnItem(ctx, userId, id);
  if (item.status !== LinkStatus.InProgress) throw new Error(LinkQueueError.NotInProgress);
  return item;
}

async function parseOwnFactIds(ctx: QueryCtx, userId: string, ids: readonly string[]): Promise<Id<"facts">[]> {
  if (ids.length > LINK_QUEUE_LIMITS.factIds) throw new Error(LinkQueueError.TooManyFacts);
  const result: Id<"facts">[] = [];
  for (const id of new Set(ids)) {
    const factId = ctx.db.normalizeId("facts", id);
    const fact = factId ? await ctx.db.get(factId) : null;
    if (!factId || fact?.userId !== userId) throw new Error(ErrorMessage.FactNotFound);
    result.push(factId);
  }
  return result;
}

export const finishForUser = internalMutation({
  args: { userId: v.string(), id: v.string(), factIds: v.array(v.string()) },
  handler: async (ctx, { userId, id, factIds }) => {
    const item = await requireInProgress(ctx, userId, id);
    const own = await parseOwnFactIds(ctx, userId, factIds);
    await ctx.db.patch(item._id, { status: LinkStatus.Done, finishedAt: nowMs(), factIds: own });
    return item._id;
  },
});

export const failForUser = internalMutation({
  args: { userId: v.string(), id: v.string(), error: v.string() },
  handler: async (ctx, { userId, id, error }) => {
    const item = await requireInProgress(ctx, userId, id);
    await ctx.db.patch(item._id, { status: LinkStatus.Failed, finishedAt: nowMs(), error: parseFailure(error) });
    return item._id;
  },
});

export const resetStale = internalMutation({
  args: {},
  handler: async (ctx) =>
    withWideEvent({ kind: "mutation", function: "linkQueue:resetStale" }, async () => {
      const stale = await ctx.db
        .query("linkQueue")
        .withIndex("by_status_and_startedAt", (q) =>
          q.eq("status", LinkStatus.InProgress).lt("startedAt", nowMs() - LINK_STALE_MS),
        )
        .take(LINK_QUEUE_LIMITS.resetBatchSize);
      for (const item of stale) {
        await ctx.db.patch(item._id, { status: LinkStatus.Queued, startedAt: undefined });
      }
      enrich({
        link_queue_reset: { reset_count: stale.length, batch_size: LINK_QUEUE_LIMITS.resetBatchSize },
      });
    }),
});
