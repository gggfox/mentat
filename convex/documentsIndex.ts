import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { chunkDocument, embeddingInput } from "./library/chunker";
import { EMBEDDING_CONFIG, embedTexts } from "./library/embed";

/** The count of Chunks in one insert mutation. It keeps each mutation small. */
const INSERT_BATCH_SIZE = EMBEDDING_CONFIG.batchSize;

/**
 * Divides the text of a Document into Sections and Chunks, gets one vector for each Chunk,
 * and stores them. Then it marks the Document ready.
 */
export const index = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.runQuery(internal.chunks.getForIndexing, {
      documentId,
    });
    if (!document) return;

    try {
      const blob = await ctx.storage.get(document.textFileId);
      if (!blob) throw new Error("The text file of the Document is missing.");
      const sections = chunkDocument(await blob.text());
      if (sections.length === 0) throw new Error("The Document has no text.");

      const chunks = sections.flatMap((section, sectionIndex) =>
        section.chunks.map((text, order) => ({ sectionIndex, text, order }))
      );
      // Embed before any write, so a failed call leaves no partial Chunks.
      const vectors = await embedTexts(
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
      if (!sectionIds) return;

      for (let start = 0; start < chunks.length; start += INSERT_BATCH_SIZE) {
        await ctx.runMutation(internal.chunks.insertChunks, {
          documentId,
          chunks: chunks
            .slice(start, start + INSERT_BATCH_SIZE)
            .map((chunk, i) => ({
              sectionId: sectionIds[chunk.sectionIndex],
              text: chunk.text,
              order: chunk.order,
              embedding: vectors[start + i],
            })),
        });
      }
      await ctx.runMutation(internal.chunks.finishIndexing, { documentId });
    } catch (error) {
      await ctx.runMutation(internal.documents.failExtraction, {
        documentId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
});
