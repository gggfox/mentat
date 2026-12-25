import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";

export const DELETE_BATCH = { chunks: 200, sections: 500, figures: 100, delayMs: 1000 } as const;

async function deleteChunkBatch(ctx: MutationCtx, documentId: Id<"documents">): Promise<boolean> {
  const chunks = await ctx.db
    .query("chunks")
    .withIndex("by_documentId", (q) => q.eq("documentId", documentId))
    .take(DELETE_BATCH.chunks);
  for (const chunk of chunks) await ctx.db.delete(chunk._id);
  return chunks.length === DELETE_BATCH.chunks;
}

async function deleteSectionBatch(ctx: MutationCtx, documentId: Id<"documents">): Promise<boolean> {
  const sections = await ctx.db
    .query("sections")
    .withIndex("by_documentId", (q) => q.eq("documentId", documentId))
    .take(DELETE_BATCH.sections);
  for (const section of sections) await ctx.db.delete(section._id);
  return sections.length === DELETE_BATCH.sections;
}

async function deleteFigureBatch(ctx: MutationCtx, documentId: Id<"documents">): Promise<boolean> {
  const figures = await ctx.db
    .query("figures")
    .withIndex("by_documentId_and_path", (q) => q.eq("documentId", documentId))
    .take(DELETE_BATCH.figures);
  for (const figure of figures) {
    if (await ctx.db.system.get(figure.fileId)) await ctx.storage.delete(figure.fileId);
    await ctx.db.delete(figure._id);
  }
  return figures.length === DELETE_BATCH.figures;
}

async function deleteIndexBatch(ctx: MutationCtx, documentId: Id<"documents">): Promise<boolean> {
  return (await deleteChunkBatch(ctx, documentId)) || (await deleteSectionBatch(ctx, documentId));
}

export async function deleteDocumentParts(ctx: MutationCtx, documentId: Id<"documents">): Promise<void> {
  const hasMore = (await deleteIndexBatch(ctx, documentId)) || (await deleteFigureBatch(ctx, documentId));
  if (hasMore) await ctx.scheduler.runAfter(DELETE_BATCH.delayMs, internal.documentParts.deleteRest, { documentId });
}

export const deleteRest = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    if (await ctx.db.get(documentId)) return;
    await deleteDocumentParts(ctx, documentId);
  },
});

export const clearIndex = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => await deleteIndexBatch(ctx, documentId),
});
