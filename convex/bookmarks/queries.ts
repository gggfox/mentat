import { paginationOptsValidator, type PaginationOptions } from "convex/server";
import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { internalQuery, query, type QueryCtx } from "../_generated/server";
import { requireAdmin } from "../lib";
import { findTagByName } from "../tags";
import { afterSubfolders, BOOKMARK_LIMITS, bookmarkRemovalTime, isInFolder, sameFolder, searchTerms } from "./rules";
import { toBookmarkView } from "./view";

const filterArgs = {
  folder: v.optional(v.array(v.string())),
  includeSubfolders: v.optional(v.boolean()),
  tag: v.optional(v.string()),
};

const searchArgs = { text: v.optional(v.string()), ...filterArgs, limit: v.number() };

type Filter = { folder?: string[] | undefined; includeSubfolders?: boolean | undefined; tag?: string | undefined };

function isLiveMatch(bookmark: Doc<"bookmarks"> | null, userId: string, filter: Filter): bookmark is Doc<"bookmarks"> {
  if (bookmark?.userId !== userId || bookmark.archivedAt !== undefined) return false;
  if (!filter.folder) return true;
  return filter.includeSubfolders
    ? isInFolder(bookmark.folder, filter.folder)
    : sameFolder(bookmark.folder, filter.folder);
}

function liveBookmarks(ctx: QueryCtx, userId: string, filter: Filter) {
  const { folder, includeSubfolders } = filter;
  if (!folder || (includeSubfolders && folder.length === 0)) {
    return ctx.db
      .query("bookmarks")
      .withIndex("by_userId_and_archivedAt", (q) => q.eq("userId", userId).eq("archivedAt", undefined))
      .order("desc");
  }
  return ctx.db.query("bookmarks").withIndex("by_userId_and_archivedAt_and_folder", (q) => {
    const live = q.eq("userId", userId).eq("archivedAt", undefined);
    return includeSubfolders
      ? live.gte("folder", folder).lt("folder", afterSubfolders(folder))
      : live.eq("folder", folder);
  });
}

function tagLinks(ctx: QueryCtx, tag: Doc<"tags">) {
  return ctx.db
    .query("bookmarkTags")
    .withIndex("by_tagId", (q) => q.eq("tagId", tag._id))
    .order("desc");
}

async function bookmarksWithTag(ctx: QueryCtx, userId: string, filter: Filter & { tag: string }) {
  const tag = await findTagByName(ctx, userId, filter.tag);
  if (!tag) return { rows: [], scannedAll: true };
  const links = await tagLinks(ctx, tag).take(BOOKMARK_LIMITS.scannedRows);
  const rows: Doc<"bookmarks">[] = [];
  for (const link of links) {
    const bookmark = await ctx.db.get(link.bookmarkId);
    if (isLiveMatch(bookmark, userId, filter)) rows.push(bookmark);
  }
  return { rows, scannedAll: links.length < BOOKMARK_LIMITS.scannedRows };
}

async function bookmarksWithText(ctx: QueryCtx, userId: string, terms: string, filter: Filter) {
  const found = await ctx.db
    .query("bookmarks")
    .withSearchIndex("search_searchText", (q) => {
      const live = q.search("searchText", terms).eq("userId", userId).eq("archivedAt", undefined);
      return filter.folder && !filter.includeSubfolders ? live.eq("folder", filter.folder) : live;
    })
    .take(BOOKMARK_LIMITS.scannedRows);
  const rows = found.filter((bookmark) => isLiveMatch(bookmark, userId, filter));
  const scannedAll = found.length < BOOKMARK_LIMITS.scannedRows;
  if (filter.tag === undefined) return { rows, scannedAll };

  const tag = await findTagByName(ctx, userId, filter.tag);
  if (!tag) return { rows: [], scannedAll: true };
  const links = await tagLinks(ctx, tag).take(BOOKMARK_LIMITS.perUser);
  const tagged = new Set(links.map((link) => link.bookmarkId));
  return { rows: rows.filter((bookmark) => tagged.has(bookmark._id)), scannedAll };
}

type SearchInput = Filter & { text?: string | undefined; limit: number };

async function searchBookmarks(ctx: QueryCtx, userId: string, input: SearchInput) {
  const { text, limit, tag, ...folderFilter } = input;
  const count = Math.max(1, Math.min(limit, BOOKMARK_LIMITS.searchResults));
  const find = async () => {
    if (text?.trim()) {
      const terms = searchTerms(text);
      if (!terms) return { rows: [], scannedAll: true };
      return await bookmarksWithText(ctx, userId, terms, { ...folderFilter, tag });
    }
    if (tag !== undefined) return await bookmarksWithTag(ctx, userId, { ...folderFilter, tag });
    return { rows: await liveBookmarks(ctx, userId, folderFilter).take(count + 1), scannedAll: true };
  };
  const { rows, scannedAll } = await find();
  return {
    bookmarks: await Promise.all(rows.slice(0, count).map((bookmark) => toBookmarkView(ctx, bookmark))),
    more: rows.length > count || !scannedAll,
  };
}

function limitPage(paginationOpts: PaginationOptions): PaginationOptions {
  return { ...paginationOpts, numItems: Math.min(paginationOpts.numItems, BOOKMARK_LIMITS.pageSize) };
}

const EMPTY_PAGE = { page: [], isDone: true, continueCursor: "" };

export const list = query({
  args: { paginationOpts: paginationOptsValidator, ...filterArgs },
  handler: async (ctx, { paginationOpts, ...filter }) => {
    const userId = await requireAdmin(ctx);
    if (filter.tag === undefined) {
      const result = await liveBookmarks(ctx, userId, filter).paginate(limitPage(paginationOpts));
      return { ...result, page: await Promise.all(result.page.map((bookmark) => toBookmarkView(ctx, bookmark))) };
    }
    const tag = await findTagByName(ctx, userId, filter.tag);
    if (!tag) return EMPTY_PAGE;
    const result = await tagLinks(ctx, tag).paginate(limitPage(paginationOpts));
    const linked = await Promise.all(result.page.map((link) => ctx.db.get(link.bookmarkId)));
    const live = linked.filter((bookmark) => isLiveMatch(bookmark, userId, filter));
    return { ...result, page: await Promise.all(live.map((bookmark) => toBookmarkView(ctx, bookmark))) };
  },
});

export const search = query({
  args: searchArgs,
  handler: async (ctx, args) => searchBookmarks(ctx, await requireAdmin(ctx), args),
});

export const searchForUser = internalQuery({
  args: { userId: v.string(), ...searchArgs },
  handler: async (ctx, { userId, ...input }) => searchBookmarks(ctx, userId, input),
});

export const listArchived = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const userId = await requireAdmin(ctx);
    const result = await ctx.db
      .query("bookmarks")
      .withIndex("by_userId_and_archivedAt", (q) => q.eq("userId", userId).gt("archivedAt", 0))
      .order("desc")
      .paginate(limitPage(paginationOpts));
    const page = await Promise.all(
      result.page.map(async (bookmark) => {
        const archivedAt = bookmark.archivedAt ?? 0;
        return {
          ...(await toBookmarkView(ctx, bookmark)),
          archivedAt,
          archivedBy: bookmark.archivedBy ?? null,
          removeAt: bookmarkRemovalTime(archivedAt),
        };
      }),
    );
    return { ...result, page };
  },
});

async function countFolders(ctx: QueryCtx, userId: string, cursor: string | null) {
  const result = await ctx.db
    .query("bookmarks")
    .withIndex("by_userId_and_archivedAt_and_folder", (q) => q.eq("userId", userId).eq("archivedAt", undefined))
    .paginate({
      cursor,
      numItems: BOOKMARK_LIMITS.folderScanRows,
      maximumBytesRead: BOOKMARK_LIMITS.folderScanBytes,
    });
  const folders: { folder: string[]; count: number }[] = [];
  for (const { folder } of result.page) {
    const last = folders[folders.length - 1];
    if (last && sameFolder(last.folder, folder)) last.count += 1;
    else folders.push({ folder, count: 1 });
  }
  return { folders, isDone: result.isDone, continueCursor: result.continueCursor };
}

const folderArgs = { cursor: v.optional(v.string()) };

export const folders = query({
  args: folderArgs,
  handler: async (ctx, { cursor }) => countFolders(ctx, await requireAdmin(ctx), cursor ?? null),
});

export const foldersForUser = internalQuery({
  args: { userId: v.string(), ...folderArgs },
  handler: async (ctx, { userId, cursor }) => countFolders(ctx, userId, cursor ?? null),
});
