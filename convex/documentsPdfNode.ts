"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, internalAction } from "./_generated/server";
import { chunkDocument, embeddingInput } from "./library/chunker";
import { EMBEDDING_CONFIG, embedTexts } from "./library/embed";
import { chunkBook, type TextSpan } from "./library/epub/bookText";
import { extractPages, openPdf, readOutline, readTitle } from "./library/pdf";
import {
  OCR_CONFIG,
  OcrError,
  type OcrResult,
  ocrBatchEnd,
  ocrLimitError,
  ocrPageLimitError,
  slicePdf,
  wouldExceedDailyLimit,
} from "./library/ocr";
import { createOcrClient } from "./library/ocrEngine";
import { PDF_LIMITS, buildDocumentText, isScanned, planSections } from "./library/pdfPlan";
import { UsageKind } from "./library/usage";
import { enrich, recordError, withWideEvent } from "./wideEvent";
import { retryWrite } from "./lib/retryWrite";
import { nowMs, utcDayStart } from "./lib/time";

const PAGE_SEPARATOR = "\f";

/** Runs a step of the PDF work. A failure marks the Document failed with the cause. */
async function failDocumentOnError(
  ctx: ActionCtx,
  documentId: Id<"documents">,
  step: () => Promise<void>,
): Promise<void> {
  try {
    await step();
  } catch (error) {
    recordError(error);
    const message = error instanceof Error ? error.message : String(error);
    await retryWrite(() => ctx.runMutation(internal.documentsPdf.fail, { documentId, error: message }));
  }
}

async function readFileBytes(ctx: ActionCtx, fileId: Id<"_storage">): Promise<Uint8Array> {
  const blob = await ctx.storage.get(fileId);
  if (!blob) throw new Error("The uploaded file is missing.");
  return new Uint8Array(await blob.arrayBuffer());
}

export const prepare = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "action", function: "documentsPdfNode:prepare" }, async () => {
      enrich({ document: { id: documentId } });
      const document = await ctx.runQuery(internal.documentsPdf.getForPrepare, {
        documentId,
      });
      if (!document) return enrich({ skipped: "not_ready" });
      await failDocumentOnError(ctx, documentId, async () => {
        const pdf = await openPdf(await readFileBytes(ctx, document.fileId));
        try {
          enrich({ document: { page_count: pdf.numPages } });
          if (pdf.numPages === 0) throw new Error("The PDF has no pages.");
          if (pdf.numPages > PDF_LIMITS.maxPages) {
            throw new Error(`The PDF has ${pdf.numPages} pages. The limit is ${PDF_LIMITS.maxPages} pages.`);
          }
          await ctx.runMutation(internal.documentsPdf.savePlan, {
            documentId,
            title: await readTitle(pdf),
            pageCount: pdf.numPages,
            sections: planSections(await readOutline(pdf), pdf.numPages),
          });
        } finally {
          await pdf.loadingTask.destroy();
        }
      });
    }),
});

export const extractBatch = internalAction({
  args: { documentId: v.id("documents"), fromPage: v.number() },
  handler: async (ctx, { documentId, fromPage }) =>
    withWideEvent({ kind: "action", function: "documentsPdfNode:extractBatch" }, async () => {
      enrich({ document: { id: documentId } });
      const document = await ctx.runQuery(internal.documentsPdf.getForExtract, {
        documentId,
        fromPage,
      });
      if (!document) return enrich({ skipped: "not_ready" });
      await failDocumentOnError(ctx, documentId, async () => {
        const pdf = await openPdf(await readFileBytes(ctx, document.fileId));
        try {
          const toPage = Math.min(fromPage + PDF_LIMITS.pagesPerExtractBatch, document.pageCount);
          enrich({ document: { page_count: document.pageCount, from_page: fromPage, to_page: toPage } });
          const pages = await extractPages(pdf, fromPage, toPage);
          const fileId = await ctx.storage.store(
            new Blob([pages.join(PAGE_SEPARATOR)], {
              type: "text/plain; charset=utf-8",
            }),
          );
          await ctx.runMutation(internal.documentsPdf.addPart, {
            documentId,
            fromPage,
            toPage,
            fileId,
            textPages: pages.filter((text) => text.length >= PDF_LIMITS.minCharsPerTextPage).length,
          });
        } finally {
          await pdf.loadingTask.destroy();
        }
      });
    }),
});

export const assemble = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "action", function: "documentsPdfNode:assemble" }, async () => {
      enrich({ document: { id: documentId } });
      const pdf = await ctx.runQuery(internal.documentsPdf.getForAssemble, {
        documentId,
      });
      if (!pdf) return enrich({ skipped: "not_ready" });
      await failDocumentOnError(ctx, documentId, async () => {
        if (pdf.ocrNextPage === undefined && isScanned(pdf.textPages, pdf.pageCount)) {
          if (pdf.pageCount > OCR_CONFIG.maxOcrPages) throw new Error(ocrPageLimitError(pdf.pageCount));
          enrich({ document: { page_count: pdf.pageCount }, skipped: "scanned_ocr_started" });
          await ctx.runMutation(internal.documentsPdf.beginOcr, { documentId });
          return;
        }
        const pages: string[] = [];
        for (const fileId of pdf.partFileIds) {
          const blob = await ctx.storage.get(fileId);
          if (!blob) throw new Error("A part of the extracted text is missing.");
          pages.push(...(await blob.text()).split(PAGE_SEPARATOR));
        }
        const text = buildDocumentText(pdf.sections, pages);
        enrich({ document: { page_count: pdf.pageCount, text_chars: text.length } });
        const textFileId = await ctx.storage.store(new Blob([text], { type: "text/plain; charset=utf-8" }));
        await ctx.runMutation(internal.documentsPdf.finishText, {
          documentId,
          textFileId,
        });
      });
    }),
});

async function recordOcrUsage(
  ctx: ActionCtx,
  args: { userId: string; documentId: Id<"documents">; usage: OcrResult["usage"]; startedMs: number },
): Promise<void> {
  const { userId, documentId, usage, startedMs } = args;
  await ctx.runMutation(internal.usage.record, {
    userId,
    kind: UsageKind.Ocr,
    documentId,
    model: OCR_CONFIG.model,
    tokens: usage.tokens,
    costUsd: usage.costUsd,
    costIsEstimate: usage.costIsEstimate,
    requests: 1,
    embedMs: usage.durationMs,
    totalMs: nowMs() - startedMs,
    chunkCount: 0,
  });
}

export const ocrBatch = internalAction({
  args: { documentId: v.id("documents"), fromPage: v.number() },
  handler: async (ctx, { documentId, fromPage }) =>
    withWideEvent({ kind: "action", function: "documentsPdfNode:ocrBatch" }, async () => {
      enrich({ document: { id: documentId }, ocr: { outcome: "error", model: OCR_CONFIG.model } });
      const document = await ctx.runQuery(internal.documentsPdf.getForOcr, {
        documentId,
        fromPage,
        dayStartMs: utcDayStart(nowMs()),
      });
      if (!document) return enrich({ skipped: "not_ready" });
      await failDocumentOnError(ctx, documentId, async () => {
        const startedMs = nowMs();
        const toPage = ocrBatchEnd(fromPage, document.pageCount);
        enrich({
          user: { id: document.userId },
          document: { page_count: document.pageCount, from_page: fromPage, to_page: toPage },
        });
        if (wouldExceedDailyLimit(document.spentTodayUsd)) {
          enrich({ ocr: { outcome: "refused_limit", pages: 0, chars: 0, duration_ms: 0, cost_usd: 0 } });
          throw new Error(ocrLimitError(document.spentTodayUsd));
        }
        const slice = await slicePdf(await readFileBytes(ctx, document.fileId), fromPage, toPage);
        let result: OcrResult;
        try {
          result = await createOcrClient().recognize(slice, toPage - fromPage);
        } catch (error) {
          if (error instanceof OcrError && error.usage) {
            await recordOcrUsage(ctx, { userId: document.userId, documentId, usage: error.usage, startedMs });
            enrich({ ocr: { duration_ms: error.usage.durationMs, cost_usd: error.usage.costUsd } });
          }
          throw error;
        }
        await recordOcrUsage(ctx, { userId: document.userId, documentId, usage: result.usage, startedMs });
        const chars = result.pages.reduce((sum, text) => sum + text.length, 0);
        enrich({
          ocr: {
            outcome: "success",
            pages: result.pages.length,
            chars,
            duration_ms: result.usage.durationMs,
            cost_usd: result.usage.costUsd,
          },
        });
        const fileId = await ctx.storage.store(
          new Blob([result.pages.join(PAGE_SEPARATOR)], { type: "text/plain; charset=utf-8" }),
        );
        await ctx.runMutation(internal.documentsPdf.addOcrPart, { documentId, fromPage, toPage, fileId });
      });
    }),
});

async function readChunks(
  ctx: ActionCtx,
  textFileId: Id<"_storage">,
  bookSections: (TextSpan & { heading: string })[] | null = null,
): Promise<{
  sections: readonly { heading: string }[];
  chunks: { sectionIndex: number; text: string; order: number }[];
}> {
  const blob = await ctx.storage.get(textFileId);
  if (!blob) throw new Error("The text file of the Document is missing.");
  const text = await blob.text();
  if (bookSections) return chunkBook(text, bookSections);
  const sections = chunkDocument(text);
  const chunks = sections.flatMap((section, sectionIndex) =>
    section.chunks.map((text, order) => ({ sectionIndex, text, order })),
  );
  return { sections, chunks };
}

export const startEmbedding = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "action", function: "documentsPdfNode:startEmbedding" }, async () => {
      enrich({ document: { id: documentId } });
      const document = await ctx.runQuery(internal.chunks.getForIndexing, {
        documentId,
      });
      if (!document) return enrich({ skipped: "not_ready" });
      await failDocumentOnError(ctx, documentId, async () => {
        const { sections, chunks } = await readChunks(ctx, document.textFileId);
        enrich({
          user: { id: document.userId },
          document: { section_count: sections.length, chunk_count: chunks.length },
        });
        if (chunks.length === 0) throw new Error("The Document has no text.");
        if (chunks.length > PDF_LIMITS.maxChunks) {
          throw new Error(`The PDF has ${chunks.length} text parts. The limit is ${PDF_LIMITS.maxChunks}.`);
        }
        const sectionIds = await ctx.runMutation(internal.chunks.replaceSections, {
          documentId,
          headings: sections.map((section) => section.heading),
        });
        if (!sectionIds) return enrich({ skipped: "document_gone" });
        const started = await ctx.runMutation(internal.documentsPdf.beginEmbedding, {
          documentId,
          total: chunks.length,
        });
        if (!started) return enrich({ skipped: "already_started" });
        await ctx.scheduler.runAfter(0, internal.documentsPdfNode.embedBatch, {
          documentId,
          offset: 0,
        });
      });
    }),
});

export const embedBatch = internalAction({
  args: { documentId: v.id("documents"), offset: v.number() },
  handler: async (ctx, { documentId, offset }) =>
    withWideEvent({ kind: "action", function: "documentsPdfNode:embedBatch" }, async () => {
      enrich({ document: { id: documentId } });
      const document = await ctx.runQuery(internal.documentsPdf.getForEmbedding, {
        documentId,
        offset,
      });
      if (!document) return enrich({ skipped: "not_ready" });
      await failDocumentOnError(ctx, documentId, async () => {
        const started = nowMs();
        const { sections, chunks } = await readChunks(ctx, document.textFileId, document.bookSections);
        if (chunks.length !== document.total) {
          throw new Error("The text of the Document changed during the embedding.");
        }
        const batch = chunks.slice(offset, offset + PDF_LIMITS.chunksPerEmbedBatch);
        enrich({
          user: { id: document.userId },
          document: { offset, chunk_count: batch.length },
        });
        const { vectors, usage } = await embedTexts(
          batch.map((chunk) => embeddingInput(document.title, sections[chunk.sectionIndex].heading, chunk.text)),
        );
        for (let start = 0; start < batch.length; start += PDF_LIMITS.chunksPerInsert) {
          const chunkRows = batch.slice(start, start + PDF_LIMITS.chunksPerInsert).map((chunk, i) => ({
            sectionId: document.sectionIds[chunk.sectionIndex],
            text: chunk.text,
            order: chunk.order,
            embedding: vectors[start + i],
          }));
          await retryWrite(() =>
            ctx.runMutation(internal.documentsPdf.insertBatch, {
              documentId,
              offset: offset + start,
              chunks: chunkRows,
            }),
          );
        }
        const usageRow = {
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
          chunkCount: batch.length,
        };
        await retryWrite(() => ctx.runMutation(internal.usage.record, usageRow));
        const next = offset + batch.length;
        if (next >= document.total) {
          await retryWrite(() => ctx.runMutation(internal.documentsPdf.finish, { documentId }));
        } else {
          await ctx.scheduler.runAfter(PDF_LIMITS.embedBatchDelayMs, internal.documentsPdfNode.embedBatch, {
            documentId,
            offset: next,
          });
        }
      });
    }),
});
