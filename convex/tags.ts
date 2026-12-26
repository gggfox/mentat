import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./lib";
import { enrich, withWideEvent } from "./wideEvent";
import { MAX_INTEREST_LINKS_PER_TAG, buildInterestProfile, type TagActivity } from "./library/interest";
import {
  MAX_MERGE_DOCUMENTS,
  MAX_TAGS,
  MAX_TAGS_PER_USER,
  TagError,
  mergeTagList,
  parseTagNames,
  tagKey,
} from "./library/tag";

export type TagSummary = { _id: Id<"tags">; name: string };

/** Gets the Tags of a Document in order, the most relevant Tag first. */
export async function getDocumentTags(ctx: QueryCtx, documentId: Id<"documents">): Promise<TagSummary[]> {
  const links = await ctx.db
    .query("documentTags")
    .withIndex("by_documentId_and_position", (q) => q.eq("documentId", documentId))
    .take(MAX_TAGS);
  const tags: TagSummary[] = [];
  for (const link of links) {
    const tag = await ctx.db.get(link.tagId);
    if (tag) tags.push({ _id: tag._id, name: tag.name });
  }
  return tags;
}

async function writeDocumentTags(
  ctx: MutationCtx,
  userId: string,
  documentId: Id<"documents">,
  tagIds: readonly Id<"tags">[],
): Promise<void> {
  await deleteDocumentTags(ctx, documentId);
  for (const [position, tagId] of tagIds.entries()) {
    await ctx.db.insert("documentTags", { userId, documentId, tagId, position });
  }
}

/** Removes all Tags from a Document. The Tags stay in the Tag list of the user. */
export async function deleteDocumentTags(ctx: MutationCtx, documentId: Id<"documents">): Promise<void> {
  const links = await ctx.db
    .query("documentTags")
    .withIndex("by_documentId_and_position", (q) => q.eq("documentId", documentId))
    .take(MAX_TAGS * 2);
  for (const link of links) await ctx.db.delete(link._id);
}

/** Gets the Tag names of a Fact in order, the most relevant Tag first. */
export async function getFactTagNames(ctx: QueryCtx, factId: Id<"facts">): Promise<string[]> {
  const links = await ctx.db
    .query("factTags")
    .withIndex("by_factId_and_position", (q) => q.eq("factId", factId))
    .take(MAX_TAGS);
  const names: string[] = [];
  for (const link of links) {
    const tag = await ctx.db.get(link.tagId);
    if (tag) names.push(tag.name);
  }
  return names;
}

async function getFactTagIds(ctx: QueryCtx, factId: Id<"facts">): Promise<Id<"tags">[]> {
  const links = await ctx.db
    .query("factTags")
    .withIndex("by_factId_and_position", (q) => q.eq("factId", factId))
    .take(MAX_TAGS);
  return links.map((link) => link.tagId);
}

async function writeFactTags(
  ctx: MutationCtx,
  userId: string,
  factId: Id<"facts">,
  tagIds: readonly Id<"tags">[],
): Promise<void> {
  await deleteFactTags(ctx, factId);
  for (const [position, tagId] of tagIds.entries()) {
    await ctx.db.insert("factTags", { userId, factId, tagId, position });
  }
}

export async function deleteFactTags(ctx: MutationCtx, factId: Id<"facts">): Promise<void> {
  const links = await ctx.db
    .query("factTags")
    .withIndex("by_factId_and_position", (q) => q.eq("factId", factId))
    .take(MAX_TAGS * 2);
  for (const link of links) await ctx.db.delete(link._id);
}

export async function setFactTagNames(
  ctx: MutationCtx,
  userId: string,
  factId: Id<"facts">,
  names: readonly string[],
): Promise<void> {
  const tagIds = await getOrCreateTagIds(ctx, userId, parseTagNames(names));
  await writeFactTags(ctx, userId, factId, tagIds);
}

export async function getBookmarkTags(ctx: QueryCtx, bookmarkId: Id<"bookmarks">): Promise<TagSummary[]> {
  const links = await ctx.db
    .query("bookmarkTags")
    .withIndex("by_bookmarkId_and_position", (q) => q.eq("bookmarkId", bookmarkId))
    .take(MAX_TAGS);
  const tags: TagSummary[] = [];
  for (const link of links) {
    const tag = await ctx.db.get(link.tagId);
    if (tag) tags.push({ _id: tag._id, name: tag.name });
  }
  return tags;
}

async function writeBookmarkTags(
  ctx: MutationCtx,
  userId: string,
  bookmarkId: Id<"bookmarks">,
  tagIds: readonly Id<"tags">[],
): Promise<void> {
  await deleteBookmarkTags(ctx, bookmarkId);
  for (const [position, tagId] of tagIds.entries()) {
    await ctx.db.insert("bookmarkTags", { userId, bookmarkId, tagId, position });
  }
}

export async function deleteBookmarkTags(ctx: MutationCtx, bookmarkId: Id<"bookmarks">): Promise<void> {
  const links = await ctx.db
    .query("bookmarkTags")
    .withIndex("by_bookmarkId_and_position", (q) => q.eq("bookmarkId", bookmarkId))
    .take(MAX_TAGS * 2);
  for (const link of links) await ctx.db.delete(link._id);
}

export async function setBookmarkTagNames(
  ctx: MutationCtx,
  userId: string,
  bookmarkId: Id<"bookmarks">,
  names: readonly string[],
): Promise<{ before: string[]; after: string[] }> {
  const tagIds = names.length === 0 ? [] : await getOrCreateTagIds(ctx, userId, parseTagNames(names));
  const before = (await getBookmarkTags(ctx, bookmarkId)).map((tag) => tag.name);
  await writeBookmarkTags(ctx, userId, bookmarkId, tagIds);
  const after = (await getBookmarkTags(ctx, bookmarkId)).map((tag) => tag.name);
  return { before, after };
}

export async function findTagByName(ctx: QueryCtx, userId: string, name: string) {
  return await ctx.db
    .query("tags")
    .withIndex("by_userId_and_key", (q) => q.eq("userId", userId).eq("key", tagKey(name)))
    .unique();
}

async function getOrCreateTagIds(ctx: MutationCtx, userId: string, names: readonly string[]): Promise<Id<"tags">[]> {
  const tagIds: Id<"tags">[] = [];
  for (const name of names) {
    const key = tagKey(name);
    const existing = await ctx.db
      .query("tags")
      .withIndex("by_userId_and_key", (q) => q.eq("userId", userId).eq("key", key))
      .unique();
    if (existing) {
      tagIds.push(existing._id);
      continue;
    }
    const count = (await listUserTags(ctx, userId)).length;
    if (count >= MAX_TAGS_PER_USER) throw new Error(TagError.TooManyUserTags);
    tagIds.push(await ctx.db.insert("tags", { userId, name, key }));
  }
  return tagIds;
}

/** Gets the Tags of a user, in the order of their keys. */
export async function listUserTags(ctx: QueryCtx, userId: string): Promise<TagSummary[]> {
  const tags = await ctx.db
    .query("tags")
    .withIndex("by_userId_and_key", (q) => q.eq("userId", userId))
    .take(MAX_TAGS_PER_USER);
  return tags.map((tag) => ({ _id: tag._id, name: tag.name }));
}

/**
 * Sets the Tags of a Document from an ordered list of names.
 * It refuses zero Tags, more than five Tags, and a repeated Tag.
 * It returns the Tag names before and after the change.
 */
export async function setDocumentTagNames(
  ctx: MutationCtx,
  userId: string,
  documentId: Id<"documents">,
  names: readonly string[],
): Promise<{ before: string[]; after: string[] }> {
  const parsed = parseTagNames(names);
  const before = (await getDocumentTags(ctx, documentId)).map((tag) => tag.name);
  const tagIds = await getOrCreateTagIds(ctx, userId, parsed);
  await writeDocumentTags(ctx, userId, documentId, tagIds);
  const after: string[] = [];
  for (const tagId of tagIds) {
    const tag = await ctx.db.get(tagId);
    if (tag) after.push(tag.name);
  }
  return { before, after };
}

async function getOwnTag(ctx: QueryCtx, userId: string, id: Id<"tags">) {
  const tag = await ctx.db.get(id);
  if (tag?.userId !== userId) throw new Error(TagError.TagNotFound);
  return tag;
}

/** Lists the Tags of the current admin, in alphabetical order. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAdmin(ctx);
    return await listUserTags(ctx, userId);
  },
});

/** Lists the Tags of one user, for the MCP server. */
export const listForUser = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, { userId }) => await listUserTags(ctx, userId),
});

export const interestProfile = internalQuery({
  args: { userId: v.string(), limit: v.number() },
  handler: async (ctx, { userId, limit }) => {
    const tags = await listUserTags(ctx, userId);
    const activity: TagActivity[] = [];
    for (const tag of tags) {
      const links = await ctx.db
        .query("documentTags")
        .withIndex("by_tagId", (q) => q.eq("tagId", tag._id))
        .take(MAX_INTEREST_LINKS_PER_TAG);
      const lastSavedAt = links.reduce((newest, link) => Math.max(newest, link._creationTime), 0);
      activity.push({ name: tag.name, count: links.length, lastSavedAt });
    }
    const profile = buildInterestProfile(activity, limit);
    enrich({ interest_profile: { tag_count: tags.length, returned_count: profile.length, limit } });
    return profile;
  },
});

/**
 * Merges the Tag `from` into the Tag `into`. Each Document, Fact and Bookmark with `from` gets `into`, and `from` is deleted.
 * A Document, a Fact or a Bookmark with the two Tags keeps `into` at the better position.
 */
export const merge = mutation({
  args: { from: v.id("tags"), into: v.id("tags") },
  handler: async (ctx, { from, into }) =>
    withWideEvent({ kind: "mutation", function: "tags:merge", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      if (from === into) throw new Error(TagError.MergeIntoSelf);
      await getOwnTag(ctx, userId, from);
      await getOwnTag(ctx, userId, into);

      const links = await ctx.db
        .query("documentTags")
        .withIndex("by_tagId", (q) => q.eq("tagId", from))
        .take(MAX_MERGE_DOCUMENTS + 1);
      if (links.length > MAX_MERGE_DOCUMENTS) throw new Error(TagError.MergeTooLarge);
      const factLinks = await ctx.db
        .query("factTags")
        .withIndex("by_tagId", (q) => q.eq("tagId", from))
        .take(MAX_MERGE_DOCUMENTS + 1);
      if (factLinks.length > MAX_MERGE_DOCUMENTS) throw new Error(TagError.MergeTooLarge);
      const bookmarkLinks = await ctx.db
        .query("bookmarkTags")
        .withIndex("by_tagId", (q) => q.eq("tagId", from))
        .take(MAX_MERGE_DOCUMENTS + 1);
      if (bookmarkLinks.length > MAX_MERGE_DOCUMENTS) throw new Error(TagError.MergeTooLarge);
      enrich({ tag_merge: { document_count: links.length, fact_count: factLinks.length } });

      for (const link of links) {
        const tagIds = (await getDocumentTags(ctx, link.documentId)).map((tag) => tag._id);
        await writeDocumentTags(ctx, userId, link.documentId, mergeTagList(tagIds, from, into));
      }
      for (const link of factLinks) {
        const tagIds = await getFactTagIds(ctx, link.factId);
        await writeFactTags(ctx, userId, link.factId, mergeTagList(tagIds, from, into));
      }
      for (const link of bookmarkLinks) {
        const tagIds = (await getBookmarkTags(ctx, link.bookmarkId)).map((tag) => tag._id);
        await writeBookmarkTags(ctx, userId, link.bookmarkId, mergeTagList(tagIds, from, into));
      }
      await ctx.db.delete(from);
    }),
});
