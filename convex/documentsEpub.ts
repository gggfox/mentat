import { type Infer, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, mutation, type QueryCtx } from "./_generated/server";
import { ErrorMessage, requireAdmin } from "./lib";
import { nowMs } from "./lib/time";
import { DocumentKind, DocumentStatus, ProgressStage } from "./library/document";
import { EPUB_LIMITS, EPUB_UPLOAD, EpubUploadError } from "./library/epub/limits";
import { assertSafePath, isForbiddenFile } from "./library/epub/paths";
import { isAllowedImageType } from "./library/picture";
import { titleFromFileName } from "./library/pdfPlan";
import { enrich, withWideEvent } from "./wideEvent";

type BookDocument = Doc<"documents"> & { epub: NonNullable<Doc<"documents">["epub"]> };

export type RegisterBookResult =
  | { outcome: "upload"; documentId: Id<"documents">; storedPaths: string[] }
  | { outcome: "duplicate"; documentId: Id<"documents"> }
  | { outcome: "rejected"; reason: string };

function isBook(document: Doc<"documents"> | null): document is BookDocument {
  return document?.kind === DocumentKind.Epub && document.epub !== undefined;
}

export function isUploading(document: Pick<Doc<"documents">, "status" | "progress">): boolean {
  return document.status === DocumentStatus.Pending && document.progress?.stage === ProgressStage.Uploading;
}

async function getOwnUpload(ctx: MutationCtx, documentId: Id<"documents">): Promise<BookDocument> {
  const userId = await requireAdmin(ctx);
  const document = await ctx.db.get(documentId);
  if (document?.userId !== userId || !isBook(document)) throw new Error(ErrorMessage.DocumentNotFound);
  if (!isUploading(document)) throw new Error(document.error ?? ErrorMessage.BookUploadClosed);
  enrich({ document: { id: documentId, kind: DocumentKind.Epub } });
  return document;
}

async function storedFigures(ctx: QueryCtx, documentId: Id<"documents">): Promise<Doc<"figures">[]> {
  return await ctx.db
    .query("figures")
    .withIndex("by_documentId_and_path", (q) => q.eq("documentId", documentId))
    .take(EPUB_LIMITS.maxPictures * 2);
}

async function otherUploadOf(ctx: MutationCtx, userId: string, hash: string): Promise<boolean> {
  const pending = await ctx.db
    .query("documents")
    .withIndex("by_kind_and_status_and_refreshedAt", (q) =>
      q.eq("kind", DocumentKind.Epub).eq("status", DocumentStatus.Pending),
    )
    .take(EPUB_UPLOAD.maxPendingBooks);
  return pending.some(
    (document) =>
      document.userId === userId && document.fileHash !== hash && isUploading(document) && isActive(document),
  );
}

function isActive(document: Doc<"documents">): boolean {
  return nowMs() - (document.epub?.uploadActiveAt ?? 0) < EPUB_UPLOAD.silentLimitMs;
}

async function openUpload(ctx: MutationCtx, documentId: Id<"documents">, epub: BookDocument["epub"]): Promise<void> {
  await ctx.db.patch(documentId, {
    status: DocumentStatus.Pending,
    error: undefined,
    epub: { ...epub, uploadActiveAt: nowMs() },
    progress: { stage: ProgressStage.Uploading, done: epub.uploadedCount, total: epub.pictureCount },
  });
  await ctx.scheduler.runAfter(EPUB_UPLOAD.silentLimitMs, internal.documentsEpub.failSilentUpload, { documentId });
}

type PackFile = { _id: Id<"_storage">; sha256: string };

async function resumeOrDuplicate(
  ctx: MutationCtx,
  existing: Doc<"documents">,
  file: PackFile,
): Promise<RegisterBookResult> {
  if (existing.fileId !== file._id) await ctx.storage.delete(file._id);
  enrich({ document: { id: existing._id, duplicate: true } });
  const canUpload = isUploading(existing) || existing.status === DocumentStatus.Failed;
  if (!canUpload || !isBook(existing)) return { outcome: "duplicate", documentId: existing._id };
  const figures = await storedFigures(ctx, existing._id);
  await openUpload(ctx, existing._id, existing.epub);
  return {
    outcome: "upload",
    documentId: existing._id,
    storedPaths: [...new Set(figures.map((figure) => figure.path))],
  };
}

function overLimit(packBytes: number, pictureCount: number): string | null {
  if (packBytes === 0 || packBytes > EPUB_LIMITS.maxPackBytes) return EpubUploadError.PackSize;
  const isCount = Number.isInteger(pictureCount) && pictureCount >= 0 && pictureCount <= EPUB_LIMITS.maxPictures;
  return isCount ? null : EpubUploadError.PictureCount;
}

export const register = mutation({
  args: { storageId: v.id("_storage"), fileName: v.string(), pictureCount: v.number() },
  handler: async (ctx, { storageId, fileName, pictureCount }): Promise<RegisterBookResult> =>
    withWideEvent({ kind: "mutation", function: "documentsEpub:register", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      const file = await ctx.db.system.get(storageId);
      if (file?.contentType !== EPUB_UPLOAD.packType) throw new Error(ErrorMessage.BookFileMissing);
      const user = await ctx.db
        .query("documents")
        .withIndex("by_fileId", (q) => q.eq("fileId", storageId))
        .first();
      if (user && user.userId !== userId) throw new Error(ErrorMessage.BookFileMissing);
      enrich({ document: { kind: DocumentKind.Epub }, book: { pack_bytes: file.size, picture_count: pictureCount } });

      const reject = async (reason: string): Promise<RegisterBookResult> => {
        if (!user) await ctx.storage.delete(storageId);
        enrich({ document: { rejected: reason } });
        return { outcome: "rejected", reason };
      };
      const limitError = overLimit(file.size, pictureCount);
      if (limitError) return await reject(limitError);
      if (await otherUploadOf(ctx, userId, file.sha256)) return await reject(EpubUploadError.OneAtATime);

      const existing = await ctx.db
        .query("documents")
        .withIndex("by_userId_and_fileHash", (q) => q.eq("userId", userId).eq("fileHash", file.sha256))
        .first();
      if (existing) return await resumeOrDuplicate(ctx, existing, file);

      const name = fileName.trim().slice(0, EPUB_LIMITS.maxTitleLength) || "book.epub";
      const documentId = await ctx.db.insert("documents", {
        userId,
        url: `file:${name}`,
        cleanUrl: `file:${file.sha256}`,
        title: titleFromFileName(name.replace(/\.epub$/i, "")),
        kind: DocumentKind.Epub,
        status: DocumentStatus.Pending,
        fileId: storageId,
        fileName: name,
        fileHash: file.sha256,
      });
      await openUpload(ctx, documentId, {
        authors: [],
        pictureCount,
        uploadedCount: 0,
        uploadedBytes: 0,
        uploadActiveAt: nowMs(),
      });
      enrich({ document: { id: documentId, duplicate: false } });
      return { outcome: "upload", documentId, storedPaths: [] };
    }),
});

export const generatePictureUrls = mutation({
  args: { documentId: v.id("documents"), count: v.number() },
  handler: async (ctx, { documentId, count }) =>
    withWideEvent({ kind: "mutation", function: "documentsEpub:generatePictureUrls", auth: ctx.auth }, async () => {
      await getOwnUpload(ctx, documentId);
      if (!Number.isInteger(count) || count < 1 || count > EPUB_UPLOAD.picturesPerBatch) {
        throw new Error(EpubUploadError.PictureCount);
      }
      return await Promise.all(Array.from({ length: count }, () => ctx.storage.generateUploadUrl()));
    }),
});

const pictureValidator = v.object({
  storageId: v.id("_storage"),
  path: v.string(),
  width: v.number(),
  height: v.number(),
});

type UploadedPicture = Infer<typeof pictureValidator>;

function isPictureSide(side: number): boolean {
  return Number.isInteger(side) && side > 0 && side <= EPUB_UPLOAD.maxPictureSide;
}

async function isFileInUse(ctx: MutationCtx, fileId: Id<"_storage">): Promise<boolean> {
  const [figure, editorFile, picture] = await Promise.all([
    ctx.db
      .query("figures")
      .withIndex("by_fileId", (q) => q.eq("fileId", fileId))
      .first(),
    ctx.db
      .query("editorFiles")
      .withIndex("by_storageId", (q) => q.eq("storageId", fileId))
      .first(),
    ctx.db
      .query("documents")
      .withIndex("by_imageFileId", (q) => q.eq("imageFileId", fileId))
      .first(),
  ]);
  return Boolean(figure ?? editorFile ?? picture);
}

async function addPicture(ctx: MutationCtx, document: BookDocument, picture: UploadedPicture): Promise<number> {
  const { storageId, path, width, height } = picture;
  assertSafePath(path);
  if (isForbiddenFile(path) || !isPictureSide(width) || !isPictureSide(height)) {
    throw new Error(EpubUploadError.PictureNotAllowed);
  }
  const file = await ctx.db.system.get(storageId);
  if (!file || !isAllowedImageType(file.contentType ?? "") || (await isFileInUse(ctx, storageId))) {
    throw new Error(EpubUploadError.PictureNotAllowed);
  }
  if (file.size === 0 || file.size > EPUB_LIMITS.maxPictureBytes) throw new Error(EpubUploadError.PictureSize);
  const stored = await ctx.db
    .query("figures")
    .withIndex("by_documentId_and_path", (q) => q.eq("documentId", document._id).eq("path", path))
    .first();
  if (stored) {
    await ctx.storage.delete(storageId);
    return 0;
  }
  await ctx.db.insert("figures", {
    userId: document.userId,
    documentId: document._id,
    path,
    fileId: storageId,
    size: file.size,
    width,
    height,
    caption: "",
    order: 0,
  });
  return file.size;
}

export const addPictures = mutation({
  args: { documentId: v.id("documents"), pictures: v.array(pictureValidator) },
  handler: async (ctx, { documentId, pictures }) =>
    withWideEvent({ kind: "mutation", function: "documentsEpub:addPictures", auth: ctx.auth }, async () => {
      const document = await getOwnUpload(ctx, documentId);
      if (pictures.length > EPUB_UPLOAD.picturesPerBatch) throw new Error(EpubUploadError.PictureCount);
      let { uploadedCount, uploadedBytes } = document.epub;
      for (const picture of pictures) {
        const size = await addPicture(ctx, document, picture);
        uploadedBytes += size;
        if (size > 0) uploadedCount += 1;
      }
      if (uploadedCount > document.epub.pictureCount) throw new Error(EpubUploadError.PictureCount);
      if (uploadedBytes > EPUB_LIMITS.maxPicturesBytes) throw new Error(EpubUploadError.PictureSize);
      await ctx.db.patch(documentId, {
        epub: { ...document.epub, uploadedCount, uploadedBytes, uploadActiveAt: nowMs() },
        progress: { stage: ProgressStage.Uploading, done: uploadedCount, total: document.epub.pictureCount },
      });
      enrich({ book: { uploaded_count: uploadedCount, uploaded_bytes: uploadedBytes } });
    }),
});

async function startIndexing(ctx: MutationCtx, documentId: Id<"documents">): Promise<void> {
  await ctx.db.patch(documentId, {
    status: DocumentStatus.Pending,
    error: undefined,
    progress: { stage: ProgressStage.Reading, done: 0, total: 0 },
  });
  await ctx.scheduler.runAfter(0, internal.documentsEpubNode.index, { documentId });
}

export const finishUpload = mutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "mutation", function: "documentsEpub:finishUpload", auth: ctx.auth }, async () => {
      const { epub } = await getOwnUpload(ctx, documentId);
      enrich({ book: { picture_count: epub.pictureCount, uploaded_count: epub.uploadedCount } });
      if (epub.uploadedCount !== epub.pictureCount) throw new Error(EpubUploadError.PicturesMissing);
      await startIndexing(ctx, documentId);
    }),
});

export const stopUpload = mutation({
  args: { documentId: v.id("documents"), cause: v.union(v.literal("stopped"), v.literal("failed")) },
  handler: async (ctx, { documentId, cause }) =>
    withWideEvent({ kind: "mutation", function: "documentsEpub:stopUpload", auth: ctx.auth }, async () => {
      await getOwnUpload(ctx, documentId);
      const error = cause === "stopped" ? EpubUploadError.Stopped : EpubUploadError.Failed;
      enrich({ document: { failed: true } });
      await ctx.db.patch(documentId, { status: DocumentStatus.Failed, error });
    }),
});

export const failSilentUpload = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.db.get(documentId);
    if (!isBook(document) || !isUploading(document)) return;
    const left = document.epub.uploadActiveAt + EPUB_UPLOAD.silentLimitMs - nowMs();
    if (left > 0) {
      await ctx.scheduler.runAfter(left, internal.documentsEpub.failSilentUpload, { documentId });
      return;
    }
    await ctx.db.patch(documentId, { status: DocumentStatus.Failed, error: EpubUploadError.Failed });
  },
});

export async function restartBook(ctx: MutationCtx, document: Doc<"documents">): Promise<void> {
  const isComplete = isBook(document) && document.epub.uploadedCount === document.epub.pictureCount;
  if (!isComplete) throw new Error(ErrorMessage.BookUploadIncomplete);
  await startIndexing(ctx, document._id);
}

async function getReadingBook(ctx: QueryCtx, documentId: Id<"documents">): Promise<BookDocument | null> {
  const document = await ctx.db.get(documentId);
  if (!isBook(document) || document.status !== DocumentStatus.Pending) return null;
  return document.progress?.stage === ProgressStage.Reading ? document : null;
}

export const getForIndex = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await getReadingBook(ctx, documentId);
    if (!document?.fileId) return null;
    const figures = await storedFigures(ctx, documentId);
    return {
      userId: document.userId,
      fileId: document.fileId,
      picturePaths: [...new Set(figures.map((figure) => figure.path))],
    };
  },
});

const bookSectionValidator = v.object({
  title: v.string(),
  level: v.number(),
  parent: v.union(v.number(), v.null()),
  textStart: v.number(),
  charCount: v.number(),
});

const bookFigureValidator = v.object({
  path: v.string(),
  caption: v.string(),
  order: v.number(),
  section: v.number(),
});

async function insertSections(
  ctx: MutationCtx,
  document: BookDocument,
  sections: Infer<typeof bookSectionValidator>[],
): Promise<Id<"sections">[]> {
  const ids: Id<"sections">[] = [];
  for (const [order, { title, level, parent, textStart, charCount }] of sections.entries()) {
    const parentId = parent === null ? undefined : ids[parent];
    ids.push(
      await ctx.db.insert("sections", {
        userId: document.userId,
        documentId: document._id,
        heading: title,
        order,
        level,
        ...(parentId ? { parentId } : {}),
        textStart,
        charCount,
      }),
    );
  }
  return ids;
}

async function placeFigures(
  ctx: MutationCtx,
  document: BookDocument,
  figures: Infer<typeof bookFigureValidator>[],
  sectionIds: readonly Id<"sections">[],
): Promise<void> {
  const free = new Map<string, Doc<"figures">[]>();
  const files = new Map<string, Doc<"figures">>();
  for (const row of await storedFigures(ctx, document._id)) {
    free.set(row.path, [...(free.get(row.path) ?? []), row]);
    files.set(row.path, row);
  }
  for (const { path, caption, order, section } of figures) {
    const place = { sectionId: sectionIds[section], caption, order };
    const row = free.get(path)?.shift();
    const source = files.get(path);
    if (row) await ctx.db.patch(row._id, place);
    else if (source) {
      const { userId, documentId, fileId, size, width, height } = source;
      await ctx.db.insert("figures", { userId, documentId, path, fileId, size, width, height, ...place });
    }
  }
}

export const saveBook = internalMutation({
  args: {
    documentId: v.id("documents"),
    title: v.string(),
    authors: v.array(v.string()),
    textFileId: v.id("_storage"),
    sections: v.array(bookSectionValidator),
    figures: v.array(bookFigureValidator),
    chunkCount: v.number(),
  },
  handler: async (ctx, { documentId, title, authors, textFileId, sections, figures, chunkCount }) => {
    const document = await getReadingBook(ctx, documentId);
    if (!document) {
      await ctx.storage.delete(textFileId);
      return;
    }
    if (document.textFileId) await ctx.storage.delete(document.textFileId);
    const sectionIds = await insertSections(ctx, document, sections);
    await placeFigures(ctx, document, figures, sectionIds);
    await ctx.db.patch(documentId, {
      title: title || document.title,
      textFileId,
      epub: { ...document.epub, authors },
      progress: { stage: ProgressStage.Embedding, done: 0, total: chunkCount },
    });
    await ctx.scheduler.runAfter(0, internal.documentsPdfNode.embedBatch, { documentId, offset: 0 });
    await ctx.scheduler.runAfter(0, internal.documentsTag.select, { documentId, replace: false });
  },
});
