"use node";

import { v } from "convex/values";
import { DOMParser } from "linkedom";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, internalAction } from "./_generated/server";
import { chunkBook, writeBookText } from "./library/epub/bookText";
import { EPUB_UPLOAD, EpubError, EpubUploadError } from "./library/epub/limits";
import { type Book, readBook } from "./library/epub/readBook";
import { parseTextPack } from "./library/epub/textPack";
import type { ParseXml } from "./library/epub/xml";
import { retryWrite } from "./lib/retryWrite";
import { PDF_LIMITS } from "./library/pdfPlan";
import { enrich, recordError, withWideEvent } from "./wideEvent";

const parseXml: ParseXml = (text) => new DOMParser().parseFromString(text, "text/xml");

async function loadBook(ctx: ActionCtx, fileId: Id<"_storage">, storedPaths: readonly string[]): Promise<Book> {
  const blob = await ctx.storage.get(fileId);
  if (!blob) throw new Error(EpubError.Invalid);
  const pack = parseTextPack(await blob.text());
  const stored = new Set(storedPaths);
  if (!pack.pictures.every((picture) => stored.has(picture.path))) throw new Error(EpubUploadError.PicturesMissing);
  return readBook(pack, parseXml);
}

async function clearOldIndex(ctx: ActionCtx, documentId: Id<"documents">): Promise<void> {
  for (let batch = 0; batch < EPUB_UPLOAD.maxClearBatches; batch++) {
    const hasMore = await retryWrite(() => ctx.runMutation(internal.documentParts.clearIndex, { documentId }));
    if (!hasMore) return;
  }
  throw new Error(EpubUploadError.OldIndex);
}

async function indexBook(ctx: ActionCtx, documentId: Id<"documents">, book: Book): Promise<void> {
  const { text, spans } = writeBookText(book.sections);
  const sections = book.sections.map(({ title, level, parent }, index) => ({
    title,
    level,
    parent,
    ...(spans[index] ?? { textStart: 0, charCount: 0 }),
  }));
  const figures = book.sections.flatMap((section, index) =>
    section.figures.map(({ path, caption, order }) => ({ path, caption, order, section: index })),
  );
  const { chunks } = chunkBook(
    text,
    sections.map((section) => ({ ...section, heading: section.title })),
  );
  enrich({
    document: { text_chars: text.length, section_count: sections.length, chunk_count: chunks.length },
    book: { figure_count: figures.length },
  });
  if (chunks.length === 0) throw new Error(EpubError.NoText);
  if (chunks.length > PDF_LIMITS.maxChunks) throw new Error(EpubError.TooLarge);
  await clearOldIndex(ctx, documentId);
  const textFileId = await ctx.storage.store(new Blob([text], { type: "text/plain; charset=utf-8" }));
  await ctx.runMutation(internal.documentsEpub.saveBook, {
    documentId,
    title: book.title,
    authors: book.authors.slice(0, EPUB_UPLOAD.maxAuthors),
    textFileId,
    sections,
    figures,
    chunkCount: chunks.length,
  });
}

export const index = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "action", function: "documentsEpubNode:index" }, async () => {
      enrich({ document: { id: documentId } });
      const document = await ctx.runQuery(internal.documentsEpub.getForIndex, { documentId });
      if (!document) return enrich({ skipped: "not_ready" });
      enrich({ user: { id: document.userId }, book: { picture_count: document.picturePaths.length } });
      try {
        await indexBook(ctx, documentId, await loadBook(ctx, document.fileId, document.picturePaths));
      } catch (error) {
        recordError(error);
        await ctx.runMutation(internal.documentsPdf.fail, {
          documentId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }),
});
