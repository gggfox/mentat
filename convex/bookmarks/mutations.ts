import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, mutation, type MutationCtx } from "../_generated/server";
import { requireAdmin } from "../lib";
import { nowMs } from "../lib/time";
import { archivedByValidator } from "../review/archive";
import { setBookmarkTagNames } from "../tags";
import { recordHistory, type HistoryEntry } from "./history";
import {
  BOOKMARK_LIMITS,
  BookmarkAction,
  BookmarkError,
  bookmarkRemovalTime,
  OWNER_ACTOR,
  parseBookmarkLink,
  parseFolder,
  parseTitle,
  sameFolder,
  searchTextOf,
  type BookmarkActor,
} from "./rules";
import { changeTotals, getTotals } from "./totals";
import { toBookmarkView, type BookmarkView } from "./view";

export type Caller = { userId: string; actor: BookmarkActor };

type BookmarkFields = Pick<Doc<"bookmarks">, "url" | "urlKey" | "title" | "folder">;

export type AddResult = { status: "added" | "duplicate" | "restored"; bookmark: BookmarkView };

const addArgs = {
  url: v.string(),
  title: v.optional(v.string()),
  folder: v.optional(v.array(v.string())),
  tags: v.optional(v.array(v.string())),
};

export async function findByLink(ctx: MutationCtx, userId: string, urlKey: string) {
  return await ctx.db
    .query("bookmarks")
    .withIndex("by_userId_and_urlKey", (q) => q.eq("userId", userId).eq("urlKey", urlKey))
    .unique();
}

export async function insertBookmark(
  ctx: MutationCtx,
  userId: string,
  fields: BookmarkFields,
): Promise<Id<"bookmarks">> {
  const { bookmarks } = await getTotals(ctx, userId);
  if (bookmarks >= BOOKMARK_LIMITS.perUser) throw new ConvexError(BookmarkError.TooManyBookmarks);
  const id = await ctx.db.insert("bookmarks", {
    userId,
    ...fields,
    searchText: searchTextOf(fields.title, fields.url),
  });
  await changeTotals(ctx, userId, { bookmarks: 1 });
  return id;
}

async function getOwnBookmark(ctx: MutationCtx, userId: string, id: string): Promise<Doc<"bookmarks">> {
  const bookmarkId = ctx.db.normalizeId("bookmarks", id);
  const bookmark = bookmarkId ? await ctx.db.get(bookmarkId) : null;
  if (bookmark?.userId !== userId) throw new ConvexError(BookmarkError.NotFound);
  return bookmark;
}

async function getOwnBookmarks(
  ctx: MutationCtx,
  userId: string,
  ids: readonly string[],
  place: "live" | "archive",
): Promise<Doc<"bookmarks">[]> {
  if (ids.length === 0) throw new ConvexError(BookmarkError.NoIds);
  if (ids.length > BOOKMARK_LIMITS.idsPerCall) throw new ConvexError(BookmarkError.TooManyIds);
  const bookmarks: Doc<"bookmarks">[] = [];
  for (const id of new Set(ids)) {
    const bookmark = await getOwnBookmark(ctx, userId, id);
    const archived = bookmark.archivedAt !== undefined;
    if (archived && place === "live") throw new ConvexError(BookmarkError.Archived);
    if (!archived && place === "archive") throw new ConvexError(BookmarkError.NotArchived);
    bookmarks.push(bookmark);
  }
  return bookmarks;
}

async function viewOf(ctx: MutationCtx, id: Id<"bookmarks">): Promise<BookmarkView> {
  const bookmark = await ctx.db.get(id);
  if (!bookmark) throw new ConvexError(BookmarkError.NotFound);
  return await toBookmarkView(ctx, bookmark);
}

function describe(bookmark: Pick<Doc<"bookmarks">, "_id" | "title" | "url">) {
  return { bookmarkId: bookmark._id, title: bookmark.title, url: bookmark.url, count: 1 };
}

async function unarchive(ctx: MutationCtx, caller: Caller, bookmarks: readonly Doc<"bookmarks">[]): Promise<void> {
  for (const bookmark of bookmarks) {
    await ctx.db.patch(bookmark._id, { archivedAt: undefined, archivedBy: undefined });
  }
  await recordHistory(
    ctx,
    caller.userId,
    bookmarks.map((bookmark) => ({
      ...describe(bookmark),
      action: BookmarkAction.Restore,
      actor: caller.actor,
      folderAfter: bookmark.folder,
    })),
  );
}

type AddInput = { url: string; title?: string | undefined; folder?: string[] | undefined; tags?: string[] | undefined };

export async function addBookmark(ctx: MutationCtx, caller: Caller, input: AddInput): Promise<AddResult> {
  const link = parseBookmarkLink(input.url);
  const title = parseTitle(input.title, link.url);
  const folder = parseFolder(input.folder ?? []);

  const known = await findByLink(ctx, caller.userId, link.urlKey);
  if (known) {
    const archived = known.archivedAt !== undefined;
    if (archived) await unarchive(ctx, caller, [known]);
    return { status: archived ? "restored" : "duplicate", bookmark: await viewOf(ctx, known._id) };
  }

  const id = await insertBookmark(ctx, caller.userId, { ...link, title, folder });
  await setBookmarkTagNames(ctx, caller.userId, id, input.tags ?? []);
  await recordHistory(ctx, caller.userId, [
    {
      action: BookmarkAction.Add,
      actor: caller.actor,
      bookmarkId: id,
      title,
      url: link.url,
      folderAfter: folder,
      count: 1,
    },
  ]);
  return { status: "added", bookmark: await viewOf(ctx, id) };
}

async function requireFreeLink(ctx: MutationCtx, bookmark: Doc<"bookmarks">, urlKey: string): Promise<void> {
  const other = await findByLink(ctx, bookmark.userId, urlKey);
  if (!other || other._id === bookmark._id) return;
  throw new ConvexError(other.archivedAt === undefined ? BookmarkError.LinkInUse : BookmarkError.LinkInArchive);
}

type EditInput = {
  id: string;
  url?: string | undefined;
  title?: string | undefined;
  folder?: string[] | undefined;
  tags?: string[] | undefined;
};

export async function editBookmark(ctx: MutationCtx, caller: Caller, input: EditInput): Promise<BookmarkView> {
  const [bookmark] = await getOwnBookmarks(ctx, caller.userId, [input.id], "live");
  if (!bookmark) throw new ConvexError(BookmarkError.NotFound);
  const link = input.url === undefined ? { url: bookmark.url, urlKey: bookmark.urlKey } : parseBookmarkLink(input.url);
  const title = input.title === undefined ? bookmark.title : parseTitle(input.title, link.url);
  await requireFreeLink(ctx, bookmark, link.urlKey);

  let changed = link.url !== bookmark.url || title !== bookmark.title;
  if (changed) await ctx.db.patch(bookmark._id, { ...link, title, searchText: searchTextOf(title, link.url) });
  if (input.tags) {
    const { before, after } = await setBookmarkTagNames(ctx, caller.userId, bookmark._id, input.tags);
    changed ||= before.join("\n") !== after.join("\n");
  }
  if (changed) {
    await recordHistory(ctx, caller.userId, [
      {
        ...describe({ _id: bookmark._id, title, url: link.url }),
        action: BookmarkAction.Edit,
        actor: caller.actor,
        folderBefore: bookmark.folder,
        folderAfter: bookmark.folder,
      },
    ]);
  }
  if (input.folder) await moveBookmarks(ctx, caller, { ids: [bookmark._id], folder: input.folder });
  return await viewOf(ctx, bookmark._id);
}

type MoveInput = { ids: string[]; folder: string[] };

export async function moveBookmarks(ctx: MutationCtx, caller: Caller, input: MoveInput) {
  const folder = parseFolder(input.folder);
  const bookmarks = await getOwnBookmarks(ctx, caller.userId, input.ids, "live");
  const toMove = bookmarks.filter((bookmark) => !sameFolder(bookmark.folder, folder));
  const entries: HistoryEntry[] = [];
  for (const bookmark of toMove) {
    await ctx.db.patch(bookmark._id, { folder });
    entries.push({
      ...describe(bookmark),
      action: BookmarkAction.Move,
      actor: caller.actor,
      folderBefore: bookmark.folder,
      folderAfter: folder,
    });
  }
  if (entries.length > 0) await recordHistory(ctx, caller.userId, entries);
  return {
    folder,
    moved: toMove.map(({ _id, title, url, folder: folderBefore }) => ({ id: _id, title, url, folderBefore })),
    unchangedCount: bookmarks.length - toMove.length,
  };
}

export async function deleteBookmarks(ctx: MutationCtx, caller: Caller, ids: readonly string[]) {
  const bookmarks = await getOwnBookmarks(ctx, caller.userId, ids, "live");
  const archivedAt = nowMs();
  for (const bookmark of bookmarks) await ctx.db.patch(bookmark._id, { archivedAt, archivedBy: caller.actor });
  await recordHistory(
    ctx,
    caller.userId,
    bookmarks.map((bookmark) => ({
      ...describe(bookmark),
      action: BookmarkAction.Delete,
      actor: caller.actor,
      folderBefore: bookmark.folder,
    })),
  );
  return { ids: bookmarks.map((bookmark) => bookmark._id), removeAt: bookmarkRemovalTime(archivedAt) };
}

async function ownerCaller(ctx: MutationCtx): Promise<Caller> {
  return { userId: await requireAdmin(ctx), actor: OWNER_ACTOR };
}

export const add = mutation({
  args: addArgs,
  handler: async (ctx, args): Promise<AddResult> => addBookmark(ctx, await ownerCaller(ctx), args),
});

export const edit = mutation({
  args: {
    id: v.id("bookmarks"),
    url: v.optional(v.string()),
    title: v.optional(v.string()),
    folder: v.optional(v.array(v.string())),
    tags: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args): Promise<BookmarkView> => editBookmark(ctx, await ownerCaller(ctx), args),
});

export const move = mutation({
  args: { ids: v.array(v.id("bookmarks")), folder: v.array(v.string()) },
  handler: async (ctx, args) => moveBookmarks(ctx, await ownerCaller(ctx), args),
});

export const remove = mutation({
  args: { ids: v.array(v.id("bookmarks")) },
  handler: async (ctx, { ids }) => deleteBookmarks(ctx, await ownerCaller(ctx), ids),
});

export const restore = mutation({
  args: { ids: v.array(v.id("bookmarks")) },
  handler: async (ctx, { ids }) => {
    const caller = await ownerCaller(ctx);
    const bookmarks = await getOwnBookmarks(ctx, caller.userId, ids, "archive");
    await unarchive(ctx, caller, bookmarks);
    return { ids: bookmarks.map((bookmark) => bookmark._id) };
  },
});

export const addForUser = internalMutation({
  args: { userId: v.string(), caller: archivedByValidator, ...addArgs },
  handler: async (ctx, { userId, caller, ...input }): Promise<AddResult> =>
    addBookmark(ctx, { userId, actor: caller }, input),
});

export const moveForUser = internalMutation({
  args: { userId: v.string(), caller: archivedByValidator, ids: v.array(v.string()), folder: v.array(v.string()) },
  handler: async (ctx, { userId, caller, ...input }) => moveBookmarks(ctx, { userId, actor: caller }, input),
});

export const removeForUser = internalMutation({
  args: { userId: v.string(), caller: archivedByValidator, ids: v.array(v.string()) },
  handler: async (ctx, { userId, caller, ids }) => deleteBookmarks(ctx, { userId, actor: caller }, ids),
});
