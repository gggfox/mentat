import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, internalAction, internalMutation, internalQuery } from "./_generated/server";
import { getRole, Role } from "./lib";
import { nowMs } from "./lib/time";
import { DocumentKind, DocumentStatus } from "./library/document";
import { EMBEDDING_CONFIG, embedTexts } from "./library/embed";
import { chunkBatches, embeddingInputs, type PreparedText, prepareChunks } from "./library/prepareChunks";
import { REBUILD_MAX_DOCUMENTS } from "./library/retrievalEval";
import { UsageKind } from "./library/usage";
import { enrich, recordError, withWideEvent } from "./wideEvent";

export const listReady = internalQuery({
  args: { userId: v.string(), limit: v.number(), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { userId, limit, cursor }): Promise<ReadyPage | null> => {
    if ((await getRole(ctx, userId)) !== Role.Admin) return null;
    const page = await ctx.db
      .query("documents")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .paginate({ numItems: limit, cursor });
    return {
      documents: page.page
        .filter((document) => document.status === DocumentStatus.Ready)
        .map((document) => ({
          id: document._id,
          title: document.title ?? document.url,
          kind: document.kind,
          textFileId: document.textFileId ?? null,
        })),
      nextCursor: page.isDone ? null : page.continueCursor,
    };
  },
});

export const insertSectionsOfReady = internalMutation({
  args: { documentId: v.id("documents"), headings: v.array(v.string()) },
  handler: async (
    ctx,
    { documentId, headings },
  ): Promise<{ sectionIds: Id<"sections">[]; oldSectionIds: Id<"sections">[] } | null> => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Ready) return null;
    const old = await ctx.db
      .query("sections")
      .withIndex("by_documentId", (q) => q.eq("documentId", documentId))
      .collect();
    const sectionIds: Id<"sections">[] = [];
    for (const [order, heading] of headings.entries()) {
      sectionIds.push(await ctx.db.insert("sections", { userId: document.userId, documentId, heading, order }));
    }
    return { sectionIds, oldSectionIds: old.map((section) => section._id) };
  },
});

export const deleteSectionsOfReady = internalMutation({
  args: { documentId: v.id("documents"), sectionIds: v.array(v.id("sections")) },
  handler: async (ctx, { documentId, sectionIds }) => {
    const remove = new Set<Id<"sections">>(sectionIds);
    const chunks = await ctx.db
      .query("chunks")
      .withIndex("by_documentId", (q) => q.eq("documentId", documentId))
      .collect();
    for (const chunk of chunks) if (remove.has(chunk.sectionId)) await ctx.db.delete(chunk._id);
    for (const sectionId of remove) await ctx.db.delete(sectionId);
  },
});

export const insertChunksOfReady = internalMutation({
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
    if (document?.status !== DocumentStatus.Ready) return;
    for (const chunk of chunks) {
      await ctx.db.insert("chunks", { ...chunk, userId: document.userId, documentId, model: EMBEDDING_CONFIG.model });
    }
  },
});

type ReadyDocument = {
  id: Id<"documents">;
  title: string;
  kind: DocumentKind;
  textFileId: Id<"_storage"> | null;
};

type ReadyPage = { documents: ReadyDocument[]; nextCursor: string | null };

export type RebuildResult = { rebuilt: number; skipped: number; failed: number; nextCursor: string | null };

type RebuildOutcome = "rebuilt" | "skipped" | "failed";

async function writeRebuilt(ctx: ActionCtx, document: ReadyDocument, prepared: PreparedText, vectors: number[][]) {
  const inserted = await ctx.runMutation(internal.libraryRebuild.insertSectionsOfReady, {
    documentId: document.id,
    headings: prepared.sections.map((section) => section.heading),
  });
  if (!inserted) return false;
  try {
    for (const chunks of chunkBatches(prepared, inserted.sectionIds, vectors, EMBEDDING_CONFIG.batchSize)) {
      await ctx.runMutation(internal.libraryRebuild.insertChunksOfReady, { documentId: document.id, chunks });
    }
  } catch (error) {
    await ctx.runMutation(internal.libraryRebuild.deleteSectionsOfReady, {
      documentId: document.id,
      sectionIds: inserted.sectionIds,
    });
    throw error;
  }
  await ctx.runMutation(internal.libraryRebuild.deleteSectionsOfReady, {
    documentId: document.id,
    sectionIds: inserted.oldSectionIds,
  });
  return true;
}

async function rebuildDocument(ctx: ActionCtx, userId: string, document: ReadyDocument): Promise<RebuildOutcome> {
  if (!document.textFileId || document.kind === DocumentKind.Epub) return "skipped";
  const started = nowMs();
  try {
    const blob = await ctx.storage.get(document.textFileId);
    if (!blob) return "failed";
    const prepared = prepareChunks(document.kind, await blob.text());
    if (prepared.sections.length === 0) return "skipped";
    const { vectors, usage } = await embedTexts(embeddingInputs(document.title, prepared));
    if (!(await writeRebuilt(ctx, document, prepared, vectors))) return "skipped";
    await ctx.runMutation(internal.usage.record, {
      userId,
      kind: UsageKind.Indexing,
      documentId: document.id,
      model: EMBEDDING_CONFIG.model,
      tokens: usage.tokens,
      costUsd: usage.costUsd,
      costIsEstimate: usage.costIsEstimate,
      requests: usage.requests,
      embedMs: usage.durationMs,
      totalMs: nowMs() - started,
      chunkCount: prepared.chunks.length,
    });
    return "rebuilt";
  } catch (error) {
    recordError(error);
    return "failed";
  }
}

export const rebuild = internalAction({
  args: { userId: v.string(), limit: v.number(), cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { userId, limit, cursor }): Promise<RebuildResult> =>
    withWideEvent({ kind: "action", function: "libraryRebuild:rebuild" }, async () => {
      if (!Number.isInteger(limit) || limit < 1 || limit > REBUILD_MAX_DOCUMENTS) {
        throw new Error(`The limit is a whole number from 1 to ${REBUILD_MAX_DOCUMENTS}.`);
      }
      const page: ReadyPage | null = await ctx.runQuery(internal.libraryRebuild.listReady, {
        userId,
        limit,
        cursor: cursor ?? null,
      });
      if (!page) throw new Error("The user is not an admin.");
      const counts: Record<RebuildOutcome, number> = { rebuilt: 0, skipped: 0, failed: 0 };
      for (const document of page.documents) counts[await rebuildDocument(ctx, userId, document)] += 1;
      enrich({ rebuild_run: { ...counts, limit } });
      return { ...counts, nextCursor: page.nextCursor };
    }),
});
