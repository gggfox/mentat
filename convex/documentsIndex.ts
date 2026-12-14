import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { EMBEDDING_CONFIG, embedTexts } from "./library/embed";
import { UsageKind } from "./library/usage";
import { chunkBatches, embeddingInputs, prepareChunks } from "./library/prepareChunks";
import { enrich, recordError, withWideEvent } from "./wideEvent";
import { nowMs } from "./lib/time";

/** The count of Chunks in one insert mutation. It keeps each mutation small. */
const INSERT_BATCH_SIZE = EMBEDDING_CONFIG.batchSize;

/**
 * Divides the text of a Document into Sections and Chunks, gets one vector for each Chunk,
 * and stores them. Then it marks the Document ready.
 */
export const index = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "action", function: "documentsIndex:index" }, async () => {
      enrich({ document: { id: documentId } });
      const document = await ctx.runQuery(internal.chunks.getForIndexing, {
        documentId,
      });
      if (!document) return enrich({ skipped: "not_ready" });
      enrich({ user: { id: document.userId }, document: { kind: document.kind } });
      const started = nowMs();

      try {
        const blob = await ctx.storage.get(document.textFileId);
        if (!blob) throw new Error("The text file of the Document is missing.");
        const prepared = prepareChunks(document.kind, await blob.text());
        if (prepared.sections.length === 0) throw new Error("The Document has no text.");
        enrich({ document: { section_count: prepared.sections.length, chunk_count: prepared.chunks.length } });
        // Embed before any write, so a failed call leaves no partial Chunks.
        const { vectors, usage } = await embedTexts(embeddingInputs(document.title, prepared));

        const sectionIds = await ctx.runMutation(internal.chunks.replaceSections, {
          documentId,
          headings: prepared.sections.map((section) => section.heading),
        });
        if (!sectionIds) return enrich({ skipped: "document_gone" });

        for (const chunks of chunkBatches(prepared, sectionIds, vectors, INSERT_BATCH_SIZE)) {
          await ctx.runMutation(internal.chunks.insertChunks, { documentId, chunks });
        }
        await ctx.runMutation(internal.chunks.finishIndexing, { documentId });
        await ctx.runMutation(internal.usage.record, {
          userId: document.userId,
          kind: UsageKind.Indexing,
          documentId,
          model: EMBEDDING_CONFIG.model,
          tokens: usage.tokens,
          costUsd: usage.costUsd,
          costIsEstimate: usage.costIsEstimate,
          requests: usage.requests,
          embedMs: usage.durationMs,
          totalMs: nowMs() - started,
          chunkCount: prepared.chunks.length,
        });
      } catch (error) {
        recordError(error);
        await ctx.runMutation(internal.documents.failExtraction, {
          documentId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }),
});
