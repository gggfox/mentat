import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, type MutationCtx } from "../_generated/server";
import { requireAdmin } from "../lib";
import { nowMs } from "../lib/time";
import { recordHistory } from "./history";
import { findByLink, insertBookmark } from "./mutations";
import {
  BOOKMARK_LIMITS,
  BookmarkAction,
  BookmarkError,
  cutFolder,
  cutTitle,
  OWNER_ACTOR,
  parseBookmarkLink,
  parseTitle,
  type ImportCounts,
  type ParsedLink,
} from "./rules";

type ImportItem = { url: string; title: string; folder: string[] };

function parseImportLink(url: string): ParsedLink | null {
  try {
    return parseBookmarkLink(url);
  } catch (error) {
    if (error instanceof ConvexError) return null;
    throw error;
  }
}

async function importItem(ctx: MutationCtx, userId: string, item: ImportItem): Promise<keyof ImportCounts> {
  const link = parseImportLink(item.url);
  if (!link) return "refused";
  const known = await findByLink(ctx, userId, link.urlKey);
  if (known) return known.archivedAt === undefined ? "duplicate" : "archived";
  const title = parseTitle(cutTitle(item.title), link.url);
  await insertBookmark(ctx, userId, { ...link, title, folder: cutFolder(item.folder) });
  return "added";
}

async function getOpenImport(
  ctx: MutationCtx,
  userId: string,
  importId: Id<"bookmarkHistory">,
): Promise<Doc<"bookmarkHistory">> {
  const entry = await ctx.db.get(importId);
  const open =
    entry?.userId === userId &&
    entry.action === BookmarkAction.Import &&
    entry.actor.kind === OWNER_ACTOR.kind &&
    entry.at > nowMs() - BOOKMARK_LIMITS.importWindowMs;
  if (!open) throw new ConvexError(BookmarkError.ImportNotFound);
  return entry;
}

export const importBatch = mutation({
  args: {
    importId: v.optional(v.id("bookmarkHistory")),
    items: v.array(v.object({ url: v.string(), title: v.string(), folder: v.array(v.string()) })),
  },
  handler: async (ctx, { importId, items }): Promise<{ importId: Id<"bookmarkHistory">; counts: ImportCounts }> => {
    const userId = await requireAdmin(ctx);
    if (items.length > BOOKMARK_LIMITS.importBatch) throw new ConvexError(BookmarkError.ImportTooLarge);
    const entry = importId ? await getOpenImport(ctx, userId, importId) : null;
    const counts: ImportCounts = { added: 0, duplicate: 0, archived: 0, refused: 0, ...entry?.importCounts };
    for (const item of items) counts[await importItem(ctx, userId, item)] += 1;

    if (entry) {
      await ctx.db.patch(entry._id, { count: counts.added, importCounts: counts });
      return { importId: entry._id, counts };
    }
    const [created] = await recordHistory(ctx, userId, [
      { action: BookmarkAction.Import, actor: OWNER_ACTOR, count: counts.added, importCounts: counts },
    ]);
    if (!created) throw new ConvexError(BookmarkError.ImportNotFound);
    return { importId: created, counts };
  },
});
