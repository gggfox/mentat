import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { getBookmarkTags } from "../tags";

export async function toBookmarkView(ctx: QueryCtx, bookmark: Doc<"bookmarks">) {
  return {
    id: bookmark._id,
    url: bookmark.url,
    title: bookmark.title,
    folder: bookmark.folder,
    tags: (await getBookmarkTags(ctx, bookmark._id)).map((tag) => tag.name),
    createdAt: bookmark._creationTime,
  };
}

export type BookmarkView = Awaited<ReturnType<typeof toBookmarkView>>;
