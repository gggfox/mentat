import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, mutation, query, type QueryCtx } from "./_generated/server";
import { deleteSectionsAndChunks } from "./chunks";
import { deleteDocumentProposalsKeepFlagged } from "./factProposals";
import { deletePdfFiles, restartPdf } from "./documentsPdf";
import { ErrorMessage, requireAdmin } from "./lib";
import { cleanUrl } from "./library/cleanUrl";
import {
  blockedPlatform,
  detectLinkKind,
  isMediaLink,
  parseYoutubeLink,
  usesMediaJob,
  youtubeWatchUrl,
} from "./library/linkKind";
import { DocumentKind, DocumentStatus, MAX_LISTED_SECTIONS, MAX_NOTE_LENGTH } from "./library/document";
import { MEDIA_CONFIG, mediaQueueFullError, type MediaJobStatus } from "./library/media";
import { nowMs } from "./lib/time";
import { deleteMediaJobs, enqueueMediaJob } from "./media";
import { pictureUrl } from "./pictures";
import { isPictureLink } from "./library/picture";
import { deleteDocumentTags, getDocumentTags, setDocumentTagNames } from "./tags";
import { enrich, withWideEvent } from "./wideEvent";

export const MAX_LIST_DOCUMENTS = 500;

/**
 * Lists the Documents of the current admin with their Tags, the newest first.
 * With `tagId`, it lists only the Documents that have this Tag.
 */
export const list = query({
  args: { tagId: v.optional(v.id("tags")) },
  handler: async (ctx, { tagId }) => {
    const userId = await requireAdmin(ctx);
    const documents = tagId
      ? await listDocumentsWithTag(ctx, userId, tagId)
      : await ctx.db
          .query("documents")
          .withIndex("by_userId", (q) => q.eq("userId", userId))
          .order("desc")
          .take(MAX_LIST_DOCUMENTS);
    return await Promise.all(
      documents.map(async (document) => ({
        _id: document._id,
        _creationTime: document._creationTime,
        url: await pictureUrl(ctx, document),
        diagramUrl: document.diagramFileId ? await ctx.storage.getUrl(document.diagramFileId) : null,
        title: document.title,
        note: document.note,
        kind: document.kind,
        platform: blockedPlatform(document.url),
        status: document.status,
        error: document.error,
        progress: document.progress,
        mediaJob: await getMediaJobState(ctx, document),
        tags: await getDocumentTags(ctx, document._id),
      })),
    );
  },
});

async function getMediaJobState(
  ctx: QueryCtx,
  document: Doc<"documents">,
): Promise<{ status: MediaJobStatus; error: string | undefined } | null> {
  if (!usesMediaJob(document.kind, document.cleanUrl)) return null;
  const jobs = await ctx.db
    .query("mediaJobs")
    .withIndex("by_documentId", (q) => q.eq("documentId", document._id))
    .take(MEDIA_CONFIG.maxAttempts + 1);
  const latest = jobs.at(-1);
  return latest ? { status: latest.status, error: latest.error } : null;
}

async function listDocumentsWithTag(ctx: QueryCtx, userId: string, tagId: Id<"tags">): Promise<Doc<"documents">[]> {
  const tag = await ctx.db.get(tagId);
  if (tag?.userId !== userId) return [];
  const links = await ctx.db
    .query("documentTags")
    .withIndex("by_tagId", (q) => q.eq("tagId", tagId))
    .take(MAX_LIST_DOCUMENTS);
  const documents: Doc<"documents">[] = [];
  for (const link of links) {
    const document = await ctx.db.get(link.documentId);
    if (document) documents.push(document);
  }
  return documents.sort((a, b) => b._creationTime - a._creationTime);
}

async function getOwnDocument(ctx: QueryCtx, userId: string, id: Id<"documents">): Promise<Doc<"documents">> {
  const document = await ctx.db.get(id);
  if (document?.userId !== userId) {
    throw new Error(ErrorMessage.DocumentNotFound);
  }
  enrich({ document: { id, kind: document.kind } });
  return document;
}

/**
 * Sets the Tags of a Document, in order of relevance. The user adds, removes, and reorders Tags with it.
 * It records each change as test data for the Tag eval.
 */
export const setTags = mutation({
  args: { id: v.id("documents"), tags: v.array(v.string()) },
  handler: async (ctx, { id, tags }) =>
    withWideEvent({ kind: "mutation", function: "documents:setTags", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      await getOwnDocument(ctx, userId, id);
      const { before, after } = await setDocumentTagNames(ctx, userId, id, tags);
      if (before.join("\n") === after.join("\n")) return;
      await ctx.db.insert("tagEdits", { userId, documentId: id, before, after });
    }),
});

/** Asks the LLM again for the Tags of a Document. The new Tags replace the old Tags. */
export const suggestTags = mutation({
  args: { id: v.id("documents") },
  handler: async (ctx, { id }) =>
    withWideEvent({ kind: "mutation", function: "documents:suggestTags", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      const document = await getOwnDocument(ctx, userId, id);
      if (!document.textFileId) throw new Error(ErrorMessage.DocumentHasNoText);
      await ctx.scheduler.runAfter(0, internal.documentsTag.select, {
        documentId: id,
        replace: true,
      });
    }),
});

/**
 * Saves a web link as a Document and starts the text extraction in the background.
 * A link that is already in the Library makes no new Document.
 * Then the result holds the old Document and `duplicate: true`.
 */
export const save = mutation({
  args: {
    url: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) =>
    withWideEvent(
      { kind: "mutation", function: "documents:save", auth: ctx.auth },
      async () => await saveDocument(ctx, await requireAdmin(ctx), args),
    ),
});

export const saveForUser = internalMutation({
  args: {
    userId: v.string(),
    url: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { userId, ...args }) => await saveDocument(ctx, userId, args),
});

export async function saveDocument(
  ctx: MutationCtx,
  userId: string,
  args: { url: string; note?: string },
): Promise<{ documentId: Id<"documents">; duplicate: boolean }> {
  const youtube = parseYoutubeLink(args.url);
  const clean = youtube ? youtubeWatchUrl(youtube.videoId) : cleanUrl(args.url);
  if (!clean) throw new Error(ErrorMessage.InvalidLink);

  const existing = await ctx.db
    .query("documents")
    .withIndex("by_userId_and_cleanUrl", (q) => q.eq("userId", userId).eq("cleanUrl", clean))
    .first();
  if (existing) {
    enrich({ document: { id: existing._id, kind: existing.kind, duplicate: true } });
    return { documentId: existing._id, duplicate: true };
  }

  const note = args.note?.trim().slice(0, MAX_NOTE_LENGTH) || undefined;
  const blocked = blockedPlatform(clean) !== null;
  if (blocked && !isMediaLink(clean) && !note) throw new Error(ErrorMessage.NoteRequired);
  const kind = isPictureLink(clean) ? DocumentKind.Picture : detectLinkKind(clean);
  const documentId = await ctx.db.insert("documents", {
    userId,
    url: args.url.trim(),
    cleanUrl: clean,
    note,
    kind,
    status: DocumentStatus.Pending,
  });
  enrich({ document: { id: documentId, kind, duplicate: false } });
  await scheduleFirstStep(ctx, { _id: documentId, kind, cleanUrl: clean });
  return { documentId, duplicate: false };
}

export const getForUser = internalQuery({
  args: { userId: v.string(), id: v.string() },
  handler: async (ctx, { userId, id }) => {
    const documentId = ctx.db.normalizeId("documents", id);
    const document = documentId ? await ctx.db.get(documentId) : null;
    if (document?.userId !== userId) return null;
    const sections = await ctx.db
      .query("sections")
      .withIndex("by_documentId", (q) => q.eq("documentId", document._id))
      .take(MAX_LISTED_SECTIONS);
    return {
      id: document._id,
      title: document.title ?? document.url,
      url: await pictureUrl(ctx, document),
      note: document.note,
      status: document.status,
      error: document.error,
      textFileId: document.textFileId,
      sections: sections
        .sort((a, b) => a.order - b.order)
        .map((section) => ({
          id: section._id,
          heading: section.heading,
          order: section.order,
        })),
    };
  },
});

export const getSectionForUser = internalQuery({
  args: { userId: v.string(), id: v.string() },
  handler: async (ctx, { userId, id }) => {
    const sectionId = ctx.db.normalizeId("sections", id);
    const section = sectionId ? await ctx.db.get(sectionId) : null;
    if (section?.userId !== userId) return null;
    const document = await ctx.db.get(section.documentId);
    if (!document?.textFileId) return null;
    return {
      id: section._id,
      heading: section.heading,
      order: section.order,
      documentId: document._id,
      documentTitle: document.title ?? document.url,
      textFileId: document.textFileId,
    };
  },
});

/** Starts the text extraction again for a failed Document. */
export const retry = mutation({
  args: { id: v.id("documents") },
  handler: async (ctx, { id }) =>
    withWideEvent({ kind: "mutation", function: "documents:retry", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      const document = await getOwnDocument(ctx, userId, id);
      if (document.status !== DocumentStatus.Failed) {
        throw new Error(ErrorMessage.DocumentNotFailed);
      }
      if (document.kind === DocumentKind.Pdf) {
        await restartPdf(ctx, document);
        return;
      }
      await ctx.db.patch(id, { status: DocumentStatus.Pending, error: undefined });
      await deleteMediaJobs(ctx, id);
      await scheduleFirstStep(ctx, document);
    }),
});

export const refresh = mutation({
  args: { id: v.id("documents") },
  handler: async (ctx, { id }) =>
    withWideEvent({ kind: "mutation", function: "documents:refresh", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      const document = await getOwnDocument(ctx, userId, id);
      if (document.status !== DocumentStatus.Ready || document.kind !== DocumentKind.WebPage) {
        throw new Error(ErrorMessage.DocumentNotRefreshable);
      }
      await ctx.scheduler.runAfter(0, internal.documentsRefresh.refresh, { documentId: id });
    }),
});

export const markRefreshed = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    if (await ctx.db.get(documentId)) await ctx.db.patch(documentId, { refreshedAt: nowMs() });
  },
});

export const listDueForRefresh = internalQuery({
  args: { before: v.number(), limit: v.number() },
  handler: async (ctx, { before, limit }) => {
    const oldest = await ctx.db
      .query("documents")
      .withIndex("by_kind_and_status_and_refreshedAt", (q) =>
        q.eq("kind", DocumentKind.WebPage).eq("status", DocumentStatus.Ready),
      )
      .take(limit);
    return oldest.filter((document) => (document.refreshedAt ?? 0) < before).map((document) => document._id);
  },
});

export const getForRefresh = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Ready || document.kind !== DocumentKind.WebPage) return null;
    if (!document.textFileId) return null;
    return { cleanUrl: document.cleanUrl, textFileId: document.textFileId };
  },
});

export const applyRefresh = internalMutation({
  args: {
    documentId: v.id("documents"),
    oldTextFileId: v.id("_storage"),
    title: v.string(),
    textFileId: v.id("_storage"),
  },
  handler: async (ctx, { documentId, oldTextFileId, title, textFileId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Ready || document.textFileId !== oldTextFileId) {
      await ctx.storage.delete(textFileId);
      return;
    }
    await ctx.storage.delete(oldTextFileId);
    await ctx.db.patch(documentId, {
      title,
      textFileId,
      status: DocumentStatus.Pending,
      error: undefined,
      refreshedAt: nowMs(),
    });
    await ctx.scheduler.runAfter(0, internal.documentsIndex.index, { documentId });
  },
});

async function scheduleFirstStep(
  ctx: MutationCtx,
  { _id: documentId, kind, cleanUrl }: Pick<Doc<"documents">, "_id" | "kind" | "cleanUrl">,
): Promise<void> {
  if (kind === DocumentKind.Picture) {
    await ctx.scheduler.runAfter(0, internal.picturesDescribe.describe, { documentId });
  } else if (kind === DocumentKind.Written) {
    await ctx.scheduler.runAfter(0, internal.written.storeText, { documentId });
  } else if (usesMediaJob(kind, cleanUrl)) {
    const queued = await enqueueMediaJob(ctx, documentId);
    if (queued.status === "limit") {
      await ctx.db.patch(documentId, { status: DocumentStatus.Failed, error: mediaQueueFullError() });
    }
  } else {
    await ctx.scheduler.runAfter(0, internal.documentsExtract.extract, { documentId });
  }
}

/** Deletes a Document, its text file, its Sections, its Chunks, and its Tag links. */
export const remove = mutation({
  args: { id: v.id("documents") },
  handler: async (ctx, { id }) =>
    withWideEvent({ kind: "mutation", function: "documents:remove", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      const document = await getOwnDocument(ctx, userId, id);
      if (document.textFileId) await ctx.storage.delete(document.textFileId);
      if (document.imageFileId) await ctx.storage.delete(document.imageFileId);
      if (document.diagramFileId) await ctx.storage.delete(document.diagramFileId);
      await deletePdfFiles(ctx, document, true);
      await deleteSectionsAndChunks(ctx, id);
      await deleteDocumentTags(ctx, id);
      await deleteMediaJobs(ctx, id);
      await deleteDocumentProposalsKeepFlagged(ctx, id);
      await ctx.db.delete(id);
    }),
});

/** Gets the link that the extraction action must read. */
export const getForExtraction = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) return null;
    return {
      cleanUrl: document.cleanUrl,
      kind: document.kind,
      note: document.note,
    };
  },
});

/**
 * Records the result of a good extraction and starts the indexing and the Tag selection in the background.
 * The Document stays pending until the indexing finishes.
 * If the user deleted the Document during the extraction, it deletes the new text file.
 */
export const finishExtraction = internalMutation({
  args: {
    documentId: v.id("documents"),
    title: v.string(),
    textFileId: v.id("_storage"),
    diagramFileId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => await finishExtractionFor(ctx, args),
});

export async function finishExtractionFor(
  ctx: MutationCtx,
  args: { documentId: Id<"documents">; title: string; textFileId: Id<"_storage">; diagramFileId?: Id<"_storage"> },
): Promise<void> {
  const { documentId, title, textFileId, diagramFileId } = args;
  const document = await ctx.db.get(documentId);
  if (document?.status !== DocumentStatus.Pending) {
    await ctx.storage.delete(textFileId);
    if (diagramFileId) await ctx.storage.delete(diagramFileId);
    return;
  }
  if (document.textFileId) await ctx.storage.delete(document.textFileId);
  if (document.diagramFileId) await ctx.storage.delete(document.diagramFileId);
  await ctx.db.patch(documentId, { title, textFileId, diagramFileId: diagramFileId ?? undefined, error: undefined });
  await ctx.scheduler.runAfter(0, internal.documentsIndex.index, { documentId });
  await ctx.scheduler.runAfter(0, internal.documentsTag.select, { documentId, replace: false });
}

/** Records the cause of a failed extraction or a failed indexing. */
export const failExtraction = internalMutation({
  args: {
    documentId: v.id("documents"),
    error: v.string(),
  },
  handler: async (ctx, { documentId, error }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) return;
    await ctx.db.patch(documentId, { status: DocumentStatus.Failed, error });
  },
});
