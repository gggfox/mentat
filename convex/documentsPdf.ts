import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, mutation, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./lib";
import { DocumentKind, DocumentStatus, ProgressStage } from "./library/document";
import { EMBEDDING_CONFIG } from "./library/embed";
import { EPUB_UPLOAD } from "./library/epub/limits";
import { enrich, withWideEvent } from "./wideEvent";
import { PDF_LIMITS, sectionPlanValidator, titleFromFileName } from "./library/pdfPlan";
import { sectionLocation } from "./library/sectionPath";
import { nowMs } from "./lib/time";
import { UsageKind } from "./library/usage";

export const PdfErrorMessage = {
  TooLarge: `The file is larger than ${PDF_LIMITS.maxFileBytes / (1024 * 1024)} MB.`,
  Empty: "The file is empty.",
} as const;

export const UNUSED_UPLOAD_LIMITS = {
  /** An upload URL expires after 1 hour, so a younger file can still get a Document. */
  minAgeMs: 24 * 60 * 60 * 1000,
  filesPerRun: 100,
} as const;

function mimeType(contentType: string | undefined): string {
  return contentType?.split(";")[0].trim().toLowerCase() ?? "";
}

/** Only the PDF upload flow stores files of this type. */
export function isPdfUpload(contentType: string | undefined): boolean {
  return mimeType(contentType) === "application/pdf";
}

export function isImageUpload(contentType: string | undefined): boolean {
  return mimeType(contentType).startsWith("image/");
}

export type RegisterResult =
  { rejected: false; documentId: Id<"documents">; duplicate: boolean } | { rejected: true; reason: string };

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) =>
    withWideEvent({ kind: "mutation", function: "documentsPdf:generateUploadUrl", auth: ctx.auth }, async () => {
      await requireAdmin(ctx);
      return await ctx.storage.generateUploadUrl();
    }),
});

/**
 * Saves an uploaded PDF as a Document and starts the background work.
 * The SHA-256 hash of Convex file storage finds a file that is in the Library already.
 * Then the result holds the old Document and `duplicate: true`, and the new file is deleted.
 * A file that is empty or too large is deleted, and the result holds the reason.
 * It returns the reason because a thrown error would undo the deletion.
 */
export const register = mutation({
  args: { storageId: v.id("_storage"), fileName: v.string() },
  handler: async (ctx, { storageId, fileName }): Promise<RegisterResult> =>
    withWideEvent({ kind: "mutation", function: "documentsPdf:register", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      const file = await ctx.db.system.get(storageId);
      if (!file) throw new Error("The uploaded file is missing.");
      const reject = async (reason: string): Promise<RegisterResult> => {
        await ctx.storage.delete(storageId);
        enrich({ document: { kind: DocumentKind.Pdf, rejected: reason } });
        return { rejected: true, reason };
      };
      if (file.size === 0) return await reject(PdfErrorMessage.Empty);
      if (file.size > PDF_LIMITS.maxFileBytes) {
        return await reject(PdfErrorMessage.TooLarge);
      }

      const existing = await ctx.db
        .query("documents")
        .withIndex("by_userId_and_fileHash", (q) => q.eq("userId", userId).eq("fileHash", file.sha256))
        .first();
      if (existing) {
        await ctx.storage.delete(storageId);
        enrich({ document: { id: existing._id, kind: DocumentKind.Pdf, duplicate: true } });
        return { rejected: false, documentId: existing._id, duplicate: true };
      }

      const name = fileName.trim().slice(0, 300) || "document.pdf";
      const documentId = await ctx.db.insert("documents", {
        userId,
        url: `file:${name}`,
        cleanUrl: `file:${file.sha256}`,
        title: titleFromFileName(name),
        kind: DocumentKind.Pdf,
        status: DocumentStatus.Pending,
        fileId: storageId,
        fileName: name,
        fileHash: file.sha256,
        progress: { stage: ProgressStage.Reading, done: 0, total: 0 },
      });
      await ctx.scheduler.runAfter(0, internal.documentsPdfNode.prepare, {
        documentId,
      });
      enrich({ document: { id: documentId, kind: DocumentKind.Pdf, duplicate: false } });
      return { rejected: false, documentId, duplicate: false };
    }),
});

/**
 * Deletes uploaded files that nothing uses, when they are older than 24 hours.
 * A PDF file or the text of a book is in use when a Document has it in `fileId`.
 * An image file is in use when an `editorFiles` row, a Figure, or a picture Document has it.
 * It checks at most 100 files in each run, in creation order, and keeps its place in `uploadSweeps`.
 */
export const deleteUnusedUploads = internalMutation({
  args: {},
  handler: async (ctx) => {
    const sweep = await ctx.db.query("uploadSweeps").first();
    const checkedUntil = sweep?.checkedUntil ?? 0;
    const cutoff = nowMs() - UNUSED_UPLOAD_LIMITS.minAgeMs;
    const files = await ctx.db.system
      .query("_storage")
      .withIndex("by_creation_time", (q) => q.gt("_creationTime", checkedUntil).lt("_creationTime", cutoff))
      .take(UNUSED_UPLOAD_LIMITS.filesPerRun);
    let deleted = 0;
    for (const file of files) {
      if (await isUsedUpload(ctx, file)) continue;
      await ctx.storage.delete(file._id);
      deleted++;
    }
    const last = files.at(-1);
    if (last && sweep) {
      await ctx.db.patch(sweep._id, { checkedUntil: last._creationTime });
    } else if (last) {
      await ctx.db.insert("uploadSweeps", { checkedUntil: last._creationTime });
    }
    return { checked: files.length, deleted };
  },
});

async function isUsedUpload(
  ctx: { db: QueryCtx["db"] },
  file: { _id: Id<"_storage">; contentType?: string },
): Promise<boolean> {
  if (isPdfUpload(file.contentType) || file.contentType === EPUB_UPLOAD.packType) {
    const document = await ctx.db
      .query("documents")
      .withIndex("by_fileId", (q) => q.eq("fileId", file._id))
      .first();
    return document !== null;
  }
  if (isImageUpload(file.contentType)) {
    const editorFile = await ctx.db
      .query("editorFiles")
      .withIndex("by_storageId", (q) => q.eq("storageId", file._id))
      .first();
    if (editorFile) return true;
    const figure = await ctx.db
      .query("figures")
      .withIndex("by_fileId", (q) => q.eq("fileId", file._id))
      .first();
    if (figure) return true;
    const picture = await ctx.db
      .query("documents")
      .withIndex("by_imageFileId", (q) => q.eq("imageFileId", file._id))
      .first();
    return picture !== null;
  }
  return true;
}

/** Deletes the files of the PDF work: the part files and, with `all`, the uploaded file. */
export async function deletePdfFiles(ctx: MutationCtx, document: Doc<"documents">, all: boolean): Promise<void> {
  for (const id of document.pdf?.partFileIds ?? []) await ctx.storage.delete(id);
  if (all && document.fileId) await ctx.storage.delete(document.fileId);
}

export async function restartPdf(ctx: MutationCtx, document: Doc<"documents">): Promise<void> {
  await deletePdfFiles(ctx, document, false);
  if (document.textFileId) await ctx.storage.delete(document.textFileId);
  await ctx.db.patch(document._id, {
    status: DocumentStatus.Pending,
    error: undefined,
    textFileId: undefined,
    pdf: undefined,
    progress: { stage: ProgressStage.Reading, done: 0, total: 0 },
  });
  await ctx.scheduler.runAfter(0, internal.documentsPdfNode.prepare, {
    documentId: document._id,
  });
}

async function getPendingFile(
  ctx: { db: QueryCtx["db"] },
  documentId: Id<"documents">,
): Promise<Doc<"documents"> | null> {
  const document = await ctx.db.get(documentId);
  if (document?.status !== DocumentStatus.Pending) return null;
  if (document.kind !== DocumentKind.Pdf && document.kind !== DocumentKind.Epub) return null;
  return document;
}

export const getForPrepare = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await getPendingFile(ctx, documentId);
    if (!document?.fileId) return null;
    return { fileId: document.fileId, fileName: document.fileName ?? "" };
  },
});

export const savePlan = internalMutation({
  args: {
    documentId: v.id("documents"),
    title: v.optional(v.string()),
    pageCount: v.number(),
    sections: v.array(sectionPlanValidator),
  },
  handler: async (ctx, { documentId, title, pageCount, sections }) => {
    const document = await getPendingFile(ctx, documentId);
    if (!document) return;
    await ctx.db.patch(documentId, {
      title: title?.slice(0, 500) ?? document.title,
      pdf: { pageCount, sections, nextPage: 0, partFileIds: [], textPages: 0 },
      progress: { stage: ProgressStage.Extracting, done: 0, total: pageCount },
    });
    await ctx.scheduler.runAfter(0, internal.documentsPdfNode.extractBatch, {
      documentId,
      fromPage: 0,
    });
  },
});

/** Gets what one extraction batch needs. It returns null when the batch is not the next one. */
export const getForExtract = internalQuery({
  args: { documentId: v.id("documents"), fromPage: v.number() },
  handler: async (ctx, { documentId, fromPage }) => {
    const document = await getPendingFile(ctx, documentId);
    if (!document?.fileId || document.pdf?.nextPage !== fromPage) return null;
    return { fileId: document.fileId, pageCount: document.pdf.pageCount };
  },
});

export const addPart = internalMutation({
  args: {
    documentId: v.id("documents"),
    fromPage: v.number(),
    toPage: v.number(),
    fileId: v.id("_storage"),
    textPages: v.number(),
  },
  handler: async (ctx, { documentId, fromPage, toPage, fileId, textPages }) => {
    const document = await getPendingFile(ctx, documentId);
    const pdf = document?.pdf;
    if (!pdf || pdf.nextPage !== fromPage) {
      await ctx.storage.delete(fileId);
      return;
    }
    await ctx.db.patch(documentId, {
      pdf: {
        ...pdf,
        nextPage: toPage,
        partFileIds: [...pdf.partFileIds, fileId],
        textPages: pdf.textPages + textPages,
      },
      progress: {
        stage: ProgressStage.Extracting,
        done: toPage,
        total: pdf.pageCount,
      },
    });
    if (toPage < pdf.pageCount) {
      await ctx.scheduler.runAfter(0, internal.documentsPdfNode.extractBatch, {
        documentId,
        fromPage: toPage,
      });
    } else {
      await ctx.scheduler.runAfter(0, internal.documentsPdfNode.assemble, {
        documentId,
      });
    }
  },
});

export const getForAssemble = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const pdf = (await getPendingFile(ctx, documentId))?.pdf;
    if (!pdf || pdf.nextPage < pdf.pageCount) return null;
    return pdf;
  },
});

const USAGE_EVENTS_READ_LIMIT = 2000;

export const getForOcr = internalQuery({
  args: { documentId: v.id("documents"), fromPage: v.number(), dayStartMs: v.number() },
  handler: async (ctx, { documentId, fromPage, dayStartMs }) => {
    const document = await getPendingFile(ctx, documentId);
    if (!document?.fileId || document.pdf?.ocrNextPage !== fromPage) return null;
    const events = await ctx.db
      .query("usageEvents")
      .withIndex("by_userId_and_kind", (q) =>
        q.eq("userId", document.userId).eq("kind", UsageKind.Ocr).gte("_creationTime", dayStartMs),
      )
      .take(USAGE_EVENTS_READ_LIMIT);
    const spentTodayUsd = events.reduce((sum, event) => sum + event.costUsd, 0);
    return {
      userId: document.userId,
      fileId: document.fileId,
      pageCount: document.pdf.pageCount,
      spentTodayUsd,
    };
  },
});

export const beginOcr = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await getPendingFile(ctx, documentId);
    const pdf = document?.pdf;
    if (!document || !pdf || pdf.ocrNextPage !== undefined) return false;
    await deletePdfFiles(ctx, document, false);
    await ctx.db.patch(documentId, {
      pdf: { ...pdf, partFileIds: [], ocrNextPage: 0 },
      progress: { stage: ProgressStage.Ocr, done: 0, total: pdf.pageCount },
    });
    await ctx.scheduler.runAfter(0, internal.documentsPdfNode.ocrBatch, { documentId, fromPage: 0 });
    return true;
  },
});

export const addOcrPart = internalMutation({
  args: {
    documentId: v.id("documents"),
    fromPage: v.number(),
    toPage: v.number(),
    fileId: v.id("_storage"),
  },
  handler: async (ctx, { documentId, fromPage, toPage, fileId }) => {
    const document = await getPendingFile(ctx, documentId);
    const pdf = document?.pdf;
    if (!pdf || pdf.ocrNextPage !== fromPage) {
      await ctx.storage.delete(fileId);
      return;
    }
    await ctx.db.patch(documentId, {
      pdf: { ...pdf, ocrNextPage: toPage, partFileIds: [...pdf.partFileIds, fileId] },
      progress: { stage: ProgressStage.Ocr, done: toPage, total: pdf.pageCount },
    });
    if (toPage < pdf.pageCount) {
      await ctx.scheduler.runAfter(0, internal.documentsPdfNode.ocrBatch, { documentId, fromPage: toPage });
    } else {
      await ctx.scheduler.runAfter(0, internal.documentsPdfNode.assemble, { documentId });
    }
  },
});

export const finishText = internalMutation({
  args: { documentId: v.id("documents"), textFileId: v.id("_storage") },
  handler: async (ctx, { documentId, textFileId }) => {
    const document = await getPendingFile(ctx, documentId);
    if (!document?.pdf) {
      await ctx.storage.delete(textFileId);
      return;
    }
    await deletePdfFiles(ctx, document, false);
    await ctx.db.patch(documentId, {
      textFileId,
      error: undefined,
      pdf: { ...document.pdf, partFileIds: [] },
    });
    await ctx.scheduler.runAfter(0, internal.documentsPdfNode.startEmbedding, {
      documentId,
    });
    await ctx.scheduler.runAfter(0, internal.documentsTag.select, {
      documentId,
      replace: false,
    });
  },
});

export const fail = internalMutation({
  args: { documentId: v.id("documents"), error: v.string() },
  handler: async (ctx, { documentId, error }) => {
    const document = await getPendingFile(ctx, documentId);
    if (!document) return;
    await deletePdfFiles(ctx, document, false);
    await ctx.db.patch(documentId, {
      status: DocumentStatus.Failed,
      error,
      pdf: document.pdf && { ...document.pdf, partFileIds: [] },
    });
  },
});

export const beginEmbedding = internalMutation({
  args: { documentId: v.id("documents"), total: v.number() },
  handler: async (ctx, { documentId, total }) => {
    if (!(await getPendingFile(ctx, documentId))) return false;
    await ctx.db.patch(documentId, {
      progress: { stage: ProgressStage.Embedding, done: 0, total },
    });
    return true;
  },
});

function bookSections(sections: readonly Doc<"sections">[]) {
  const paths = new Map<Id<"sections">, string[]>();
  return sections.map(({ _id, parentId, heading, textStart = 0, charCount = 0 }) => {
    const path = [...((parentId && paths.get(parentId)) ?? []), heading];
    paths.set(_id, path);
    return { heading: sectionLocation(path), textStart, charCount };
  });
}

/** Gets the Section IDs in order, when the batch at `offset` is the next one. */
export const getForEmbedding = internalQuery({
  args: { documentId: v.id("documents"), offset: v.number() },
  handler: async (ctx, { documentId, offset }) => {
    const document = await getPendingFile(ctx, documentId);
    const progress = document?.progress;
    if (!document?.textFileId || progress?.stage !== ProgressStage.Embedding || progress.done !== offset) {
      return null;
    }
    const sections = await ctx.db
      .query("sections")
      .withIndex("by_documentId", (q) => q.eq("documentId", documentId))
      .take(PDF_LIMITS.maxChunks);
    sections.sort((a, b) => a.order - b.order);
    return {
      userId: document.userId,
      title: document.title ?? document.url,
      textFileId: document.textFileId,
      total: progress.total,
      sectionIds: sections.map((s) => s._id),
      bookSections: document.kind === DocumentKind.Epub ? bookSections(sections) : null,
    };
  },
});

/**
 * Adds a batch of Chunks and moves the progress forward.
 * It does nothing when `offset` is not the progress, so a repeated call adds no Chunk twice.
 */
export const insertBatch = internalMutation({
  args: {
    documentId: v.id("documents"),
    offset: v.number(),
    chunks: v.array(
      v.object({
        sectionId: v.id("sections"),
        text: v.string(),
        order: v.number(),
        embedding: v.array(v.float64()),
      }),
    ),
  },
  handler: async (ctx, { documentId, offset, chunks }) => {
    const document = await getPendingFile(ctx, documentId);
    const progress = document?.progress;
    if (!document || progress?.stage !== ProgressStage.Embedding) return;
    if (progress.done !== offset) return;
    for (const chunk of chunks) {
      await ctx.db.insert("chunks", {
        ...chunk,
        userId: document.userId,
        documentId,
        model: EMBEDDING_CONFIG.model,
      });
    }
    await ctx.db.patch(documentId, {
      progress: { ...progress, done: offset + chunks.length },
    });
  },
});

/** Marks the Document ready. It does nothing when some Chunks are missing. */
export const finish = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await getPendingFile(ctx, documentId);
    const progress = document?.progress;
    if (progress?.stage !== ProgressStage.Embedding) return;
    if (progress.done < progress.total) return;
    await ctx.db.patch(documentId, {
      status: DocumentStatus.Ready,
      progress: undefined,
    });
  },
});
