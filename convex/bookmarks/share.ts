import { ConvexError, v } from "convex/values";
import { z } from "zod";
import { internal } from "../_generated/api";
import { type ActionCtx, httpAction, internalMutation, type MutationCtx } from "../_generated/server";
import { nowMs } from "../lib/time";
import { archivedByValidator, type ArchivedBy } from "../review/archive";
import { json, readShareRequest, withRouteEvent } from "../shareRequest";
import type { AddResult } from "./mutations";
import { BookmarkAction, BookmarkError, cutTitle } from "./rules";

export const BOOKMARK_SHARE_LIMITS = {
  addsPerWindow: 60,
  windowMs: 60 * 60 * 1000,
  scannedHistoryRows: 2000,
} as const;

const bodySchema = z.object({ url: z.string(), title: z.string().optional() });

async function isOverLimit(ctx: MutationCtx, userId: string, caller: ArchivedBy): Promise<boolean> {
  const { addsPerWindow, windowMs, scannedHistoryRows } = BOOKMARK_SHARE_LIMITS;
  const recent = ctx.db
    .query("bookmarkHistory")
    .withIndex("by_userId_and_at", (q) => q.eq("userId", userId).gt("at", nowMs() - windowMs))
    .order("desc");
  let scanned = 0;
  let adds = 0;
  for await (const { action, actor } of recent) {
    scanned += 1;
    if (action === BookmarkAction.Add && actor.kind === caller.kind && actor.id === caller.id) adds += 1;
    if (adds >= addsPerWindow || scanned >= scannedHistoryRows) return true;
  }
  return false;
}

export type SharedBookmarkResult =
  | { status: AddResult["status"]; id: string; title: string }
  | { status: "rateLimited" }
  | { status: "refused"; reason: string };

export const addShared = internalMutation({
  args: { userId: v.string(), caller: archivedByValidator, url: v.string(), title: v.string() },
  handler: async (ctx, { userId, caller, url, title }): Promise<SharedBookmarkResult> => {
    if (await isOverLimit(ctx, userId, caller)) return { status: "rateLimited" };
    try {
      const added: AddResult = await ctx.runMutation(internal.bookmarks.mutations.addForUser, {
        userId,
        caller,
        url,
        title: cutTitle(title),
      });
      return { status: added.status, id: added.bookmark.id, title: added.bookmark.title };
    } catch (thrown) {
      if (thrown instanceof ConvexError && typeof thrown.data === "string") {
        return { status: "refused", reason: thrown.data };
      }
      throw thrown;
    }
  },
});

const MESSAGES = {
  added: "Bookmark added",
  duplicate: "Already a Bookmark",
  restored: "Bookmark restored from the Archive",
} as const;

async function handleBookmark(ctx: ActionCtx, request: Request): Promise<Response> {
  const read = await readShareRequest(ctx, request, bodySchema);
  if (!read.ok) return read.response;
  const { userId, caller, body } = read;
  const result: SharedBookmarkResult = await ctx.runMutation(internal.bookmarks.share.addShared, {
    userId,
    caller,
    url: body.url,
    title: body.title ?? "",
  });
  if (result.status === "rateLimited") {
    return json(
      429,
      { error: "too many new Bookmarks" },
      { "Retry-After": String(BOOKMARK_SHARE_LIMITS.windowMs / 1000) },
    );
  }
  if (result.status === "refused") {
    return json(result.reason === BookmarkError.TooManyBookmarks ? 409 : 400, { error: result.reason });
  }
  return json(200, {
    message: `${MESSAGES[result.status]}: ${result.title}`,
    status: result.status,
    bookmarkId: result.id,
  });
}

export const bookmarkShare = httpAction((ctx, request) =>
  withRouteEvent("bookmark", request, () => handleBookmark(ctx, request)),
);
