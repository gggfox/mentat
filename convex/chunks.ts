import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  action,
  type ActionCtx,
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { requireAdmin } from "./lib";
import { DocumentKind, DocumentStatus } from "./library/document";
import { parseYoutubeLink } from "./library/linkKind";
import { youtubeLinkAtTime } from "./library/youtube";
import { EMBEDDING_CONFIG, embedTexts } from "./library/embed";
import { cosineSimilarity, HYBRID_SEARCH, MatchedBy, mergeMatches, searchTerms } from "./library/hybridSearch";
import { sectionLocation } from "./library/sectionPath";
import { pictureUrl } from "./pictures";
import { sectionPath } from "./sections";
import { MAX_TAGS, tagKey } from "./library/tag";
import { MAX_STORED_QUESTION_LENGTH, UsageKind } from "./library/usage";
import { enrich, withWideEvent } from "./wideEvent";
import { nowMs } from "./lib/time";

export const DEFAULT_SEARCH_LIMIT = 8;
export const MAX_SEARCH_LIMIT = 50;
const MAX_QUESTION_LENGTH = 2000;

const matchedByValidator = v.union(v.literal(MatchedBy.Words), v.literal(MatchedBy.Meaning), v.literal(MatchedBy.Both));

export type SearchResult = {
  chunkId: Id<"chunks">;
  documentId: Id<"documents">;
  documentTitle: string;
  url: string;
  sectionId: Id<"sections">;
  sectionHeading: string;
  location: string;
  text: string;
  startSeconds?: number;
  /** The cosine similarity, from -1 to 1. A higher score is a nearer Chunk. */
  score: number;
  matchedBy: MatchedBy;
};

/**
 * Finds the Chunks of the current admin that match the question by meaning or by exact words.
 * The results come in the order of the merged ranks, the best first.
 */
export const search = action({
  args: {
    question: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<SearchResult[]> =>
    withWideEvent({ kind: "action", function: "chunks:search" }, async () => {
      const userId = await ctx.runQuery(internal.chunks.requireAdminUserId, {});
      enrich({ user: { id: userId } });
      return await searchLibrary(ctx, userId, args.question, args.limit);
    }),
});

export async function searchLibrary(
  ctx: ActionCtx,
  userId: string,
  rawQuestion: string,
  rawLimit: number | undefined,
  tagNames: readonly string[] = [],
): Promise<SearchResult[]> {
  const started = nowMs();
  const question = rawQuestion.trim().slice(0, MAX_QUESTION_LENGTH);
  if (!question) return [];
  const limit = Math.min(Math.max(Math.floor(rawLimit ?? DEFAULT_SEARCH_LIMIT), 1), MAX_SEARCH_LIMIT);

  const {
    vectors: [vector],
    usage,
  } = await embedTexts([question]);
  if (!vector) throw new Error("The embedding call returned no vector.");
  const tagKeys = [...new Set(tagNames.slice(0, MAX_TAGS).map(tagKey))];
  enrich({ search: { limit, tag_filter_count: tagKeys.length } });
  const candidates = tagKeys.length > 0 ? HYBRID_SEARCH.candidatesWithTags : HYBRID_SEARCH.candidates;
  const [nearest, byWords] = await Promise.all([
    ctx.vectorSearch("chunks", "by_embedding", {
      vector,
      limit: candidates,
      filter: (q) => q.eq("userId", userId),
    }),
    ctx.runQuery(internal.chunks.searchWords, { userId, terms: searchTerms(question), vector, limit: candidates }),
  ]);
  const byMeaning = nearest.map((match) => ({ id: match._id, score: match._score }));
  const results = await ctx.runQuery(internal.chunks.getSearchResults, {
    userId,
    matches: mergeMatches(byMeaning, byWords),
    tagKeys,
    limit,
  });
  enrich({ search: { word_match_count: byWords.length, result_count: results.length } });
  const scores = results.map((result) => result.score);
  const topScore = Math.max(...scores);
  if (scores.length > 0) enrich({ search: { top_score: topScore } });
  await ctx.runMutation(internal.usage.record, {
    userId,
    kind: UsageKind.Search,
    question: question.slice(0, MAX_STORED_QUESTION_LENGTH),
    model: EMBEDDING_CONFIG.model,
    tokens: usage.tokens,
    costUsd: usage.costUsd,
    costIsEstimate: usage.costIsEstimate,
    requests: usage.requests,
    embedMs: usage.durationMs,
    totalMs: nowMs() - started,
    chunkCount: results.length,
    ...(scores.length > 0 ? { topScore } : {}),
  });
  return results;
}

function resultLink(
  document: { url: string; cleanUrl: string; kind: DocumentKind },
  startSeconds: number | undefined,
): string {
  if (document.kind !== DocumentKind.YouTube || startSeconds === undefined) {
    return document.url;
  }
  const youtube = parseYoutubeLink(document.cleanUrl);
  return youtube ? youtubeLinkAtTime(youtube.videoId, startSeconds) : document.url;
}

export const requireAdminUserId = internalQuery({
  args: {},
  handler: async (ctx) => await requireAdmin(ctx),
});

export const searchWords = internalQuery({
  args: { userId: v.string(), terms: v.string(), vector: v.array(v.float64()), limit: v.number() },
  handler: async (ctx, { userId, terms, vector, limit }) => {
    if (!terms) return [];
    const chunks = await ctx.db
      .query("chunks")
      .withSearchIndex("search_text", (q) => q.search("text", terms).eq("userId", userId))
      .take(Math.min(limit, HYBRID_SEARCH.candidatesWithTags));
    return chunks.map((chunk) => ({ id: chunk._id, score: cosineSimilarity(vector, chunk.embedding) }));
  },
});

export const getSearchResults = internalQuery({
  args: {
    userId: v.string(),
    matches: v.array(v.object({ id: v.id("chunks"), score: v.number(), matchedBy: matchedByValidator })),
    tagKeys: v.array(v.string()),
    limit: v.number(),
  },
  handler: async (ctx, { userId, matches, tagKeys, limit }) => {
    const filterTagIds = await findTagIds(ctx, userId, tagKeys);
    if (!filterTagIds) return [];
    const results: SearchResult[] = [];
    for (const match of matches) {
      if (results.length >= limit) break;
      // A Chunk can go away between the searches and this query.
      const chunk = await ctx.db.get(match.id);
      if (chunk?.userId !== userId) continue;
      const [document, section] = await Promise.all([ctx.db.get(chunk.documentId), ctx.db.get(chunk.sectionId)]);
      if (!document || !section) continue;
      if (!(await hasAllTags(ctx, document._id, filterTagIds))) continue;
      results.push({
        chunkId: chunk._id,
        documentId: document._id,
        documentTitle: document.title ?? document.url,
        url: document.imageFileId ? await pictureUrl(ctx, document) : resultLink(document, chunk.startSeconds),
        sectionId: section._id,
        sectionHeading: section.heading,
        location: sectionLocation(await sectionPath(ctx, section)),
        text: chunk.text,
        startSeconds: chunk.startSeconds,
        score: match.score,
        matchedBy: match.matchedBy,
      });
    }
    return results;
  },
});

async function findTagIds(ctx: QueryCtx, userId: string, tagKeys: readonly string[]): Promise<Id<"tags">[] | null> {
  const ids: Id<"tags">[] = [];
  for (const key of tagKeys) {
    const tag = await ctx.db
      .query("tags")
      .withIndex("by_userId_and_key", (q) => q.eq("userId", userId).eq("key", key))
      .unique();
    if (!tag) return null;
    ids.push(tag._id);
  }
  return ids;
}

async function hasAllTags(ctx: QueryCtx, documentId: Id<"documents">, tagIds: readonly Id<"tags">[]): Promise<boolean> {
  if (tagIds.length === 0) return true;
  const links = await ctx.db
    .query("documentTags")
    .withIndex("by_documentId_and_position", (q) => q.eq("documentId", documentId))
    .take(MAX_TAGS);
  return tagIds.every((id) => links.some((link) => link.tagId === id));
}

export async function deleteSectionsAndChunks(ctx: MutationCtx, documentId: Id<"documents">): Promise<void> {
  const chunks = await ctx.db
    .query("chunks")
    .withIndex("by_documentId", (q) => q.eq("documentId", documentId))
    .collect();
  for (const chunk of chunks) await ctx.db.delete(chunk._id);

  const sections = await ctx.db
    .query("sections")
    .withIndex("by_documentId", (q) => q.eq("documentId", documentId))
    .collect();
  for (const section of sections) await ctx.db.delete(section._id);
}

export const getForIndexing = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending || !document.textFileId) {
      return null;
    }
    return {
      userId: document.userId,
      title: document.title ?? document.url,
      kind: document.kind,
      textFileId: document.textFileId,
    };
  },
});

/**
 * Replaces the Sections of a Document. It deletes the old Sections and Chunks first.
 * It returns the new Section IDs in order, or null when the Document is not pending.
 */
export const replaceSections = internalMutation({
  args: {
    documentId: v.id("documents"),
    headings: v.array(v.string()),
  },
  handler: async (ctx, { documentId, headings }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) return null;
    await deleteSectionsAndChunks(ctx, documentId);
    const sectionIds: Id<"sections">[] = [];
    for (const [order, heading] of headings.entries()) {
      sectionIds.push(
        await ctx.db.insert("sections", {
          userId: document.userId,
          documentId,
          heading,
          order,
        }),
      );
    }
    return sectionIds;
  },
});

/** Adds a batch of Chunks to a Document. It does nothing when the Document is not pending. */
export const insertChunks = internalMutation({
  args: {
    documentId: v.id("documents"),
    chunks: v.array(
      v.object({
        sectionId: v.id("sections"),
        text: v.string(),
        order: v.number(),
        startSeconds: v.optional(v.number()),
        embedding: v.array(v.float64()),
      }),
    ),
  },
  handler: async (ctx, { documentId, chunks }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) return;
    for (const chunk of chunks) {
      await ctx.db.insert("chunks", {
        ...chunk,
        userId: document.userId,
        documentId,
        model: EMBEDDING_CONFIG.model,
      });
    }
  },
});

export const finishIndexing = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) return;
    await ctx.db.patch(documentId, { status: DocumentStatus.Ready });
  },
});
