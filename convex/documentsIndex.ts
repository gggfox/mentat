import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { chunkDocument, embeddingInput } from "./library/chunker";
import { DocumentKind } from "./library/document";
import { EMBEDDING_CONFIG, embedTexts } from "./library/embed";
import { UsageKind } from "./library/usage";
import { stripTimeMarkers } from "./library/youtube";
import { enrich, recordError, withWideEvent } from "./wideEvent";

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
      const started = Date.now();

      try {
        const blob = await ctx.storage.get(document.textFileId);
        if (!blob) throw new Error("The text file of the Document is missing.");
        const sections = chunkDocument(await blob.text());
        if (sections.length === 0) throw new Error("The Document has no text.");

        const chunks = sections.flatMap((section, sectionIndex) =>
          section.chunks.map((raw, order) => ({
            sectionIndex,
            order,
            ...(document.kind === DocumentKind.YouTube
              ? stripTimeMarkers(raw)
              : { text: raw, startSeconds: undefined }),
          }))
        );
        enrich({ document: { section_count: sections.length, chunk_count: chunks.length } });
        let lastStart: number | undefined;
        for (const chunk of chunks) {
          chunk.startSeconds ??= lastStart;
          lastStart = chunk.startSeconds;
        }
        // Embed before any write, so a failed call leaves no partial Chunks.
        const { vectors, usage } = await embedTexts(
          chunks.map((chunk) =>
            embeddingInput(
              document.title,
              sections[chunk.sectionIndex].heading,
              chunk.text
            )
          )
        );

        const sectionIds = await ctx.runMutation(internal.chunks.replaceSections, {
          documentId,
          headings: sections.map((section) => section.heading),
        });
        if (!sectionIds) return enrich({ skipped: "document_gone" });

        for (let start = 0; start < chunks.length; start += INSERT_BATCH_SIZE) {
          await ctx.runMutation(internal.chunks.insertChunks, {
            documentId,
            chunks: chunks
              .slice(start, start + INSERT_BATCH_SIZE)
              .map((chunk, i) => ({
                sectionId: sectionIds[chunk.sectionIndex],
                text: chunk.text,
                order: chunk.order,
                startSeconds: chunk.startSeconds,
                embedding: vectors[start + i],
              })),
          });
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
          totalMs: Date.now() - started,
          chunkCount: chunks.length,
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
