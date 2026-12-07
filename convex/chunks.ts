import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  action,
  type ActionCtx,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { requireAdmin } from "./lib";
import { DocumentStatus } from "./library/document";
import { EMBEDDING_CONFIG, embedTexts } from "./library/embed";
import { MAX_STORED_QUESTION_LENGTH, UsageKind } from "./library/usage";

export const DEFAULT_SEARCH_LIMIT = 8;
export const MAX_SEARCH_LIMIT = 50;
const MAX_QUESTION_LENGTH = 2000;

export type SearchResult = {
  chunkId: Id<"chunks">;
  documentId: Id<"documents">;
  documentTitle: string;
  url: string;
  sectionHeading: string;
  text: string;
  /** The cosine similarity, from -1 to 1. A higher score is a nearer Chunk. */
  score: number;
};

/**
 * Finds the Chunks of the current admin that are nearest to the question.
 * The results come in order, the nearest first.
 */
export const search = action({
  args: {
    question: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<SearchResult[]> => {
    const userId = await ctx.runQuery(internal.chunks.requireAdminUserId, {});
    return await searchLibrary(ctx, userId, args.question, args.limit);
  },
});

export async function searchLibrary(
  ctx: ActionCtx,
  userId: string,
  rawQuestion: string,
  rawLimit: number | undefined
): Promise<SearchResult[]> {
  const started = Date.now();
  const question = rawQuestion.trim().slice(0, MAX_QUESTION_LENGTH);
  if (!question) return [];
  const limit = Math.min(
    Math.max(Math.floor(rawLimit ?? DEFAULT_SEARCH_LIMIT), 1),
    MAX_SEARCH_LIMIT
  );

  const {
    vectors: [vector],
    usage,
  } = await embedTexts([question]);
  const matches = await ctx.vectorSearch("chunks", "by_embedding", {
    vector,
    limit,
    filter: (q) => q.eq("userId", userId),
  });
  const results = await ctx.runQuery(internal.chunks.getSearchResults, {
    userId,
    matches: matches.map((match) => ({ id: match._id, score: match._score })),
  });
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
    totalMs: Date.now() - started,
    chunkCount: results.length,
    topScore: results[0]?.score,
  });
  return results;
}

/** Gets the user ID for an action. It refuses a user who is not an admin. */
export const requireAdminUserId = internalQuery({
  args: {},
  handler: async (ctx) => await requireAdmin(ctx),
});

/** Adds the Document and the Section to each vector search match. */
export const getSearchResults = internalQuery({
  args: {
    userId: v.string(),
    matches: v.array(v.object({ id: v.id("chunks"), score: v.number() })),
  },
  handler: async (ctx, { userId, matches }) => {
    const results: SearchResult[] = [];
    for (const match of matches) {
      // A Chunk can go away between the vector search and this query.
      const chunk = await ctx.db.get(match.id);
      if (chunk?.userId !== userId) continue;
      const [document, section] = await Promise.all([
        ctx.db.get(chunk.documentId),
        ctx.db.get(chunk.sectionId),
      ]);
      if (!document || !section) continue;
      results.push({
        chunkId: chunk._id,
        documentId: document._id,
        documentTitle: document.title ?? document.url,
        url: document.url,
        sectionHeading: section.heading,
        text: chunk.text,
        score: match.score,
      });
    }
    return results;
  },
});

/** Deletes all Sections and Chunks of a Document. */
export async function deleteSectionsAndChunks(
  ctx: MutationCtx,
  documentId: Id<"documents">
): Promise<void> {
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

/** Gets the title and the text file that the indexing action must read. */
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
        })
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
        embedding: v.array(v.float64()),
      })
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

/** Marks a Document ready after all its Chunks have vectors. */
export const finishIndexing = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) return;
    await ctx.db.patch(documentId, { status: DocumentStatus.Ready });
  },
});
