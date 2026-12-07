import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  mutation,
  query,
} from "./_generated/server";
import { deleteSectionsAndChunks } from "./chunks";
import { ErrorMessage, requireAdmin } from "./lib";
import { cleanUrl } from "./library/cleanUrl";
import {
  DocumentKind,
  DocumentStatus,
  MAX_LISTED_SECTIONS,
  MAX_NOTE_LENGTH,
} from "./library/document";

/** Lists the Documents of the current admin, the newest first. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAdmin(ctx);
    const documents = await ctx.db
      .query("documents")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .collect();
    return documents.map((document) => ({
      _id: document._id,
      _creationTime: document._creationTime,
      url: document.url,
      title: document.title,
      note: document.note,
      kind: document.kind,
      status: document.status,
      error: document.error,
    }));
  },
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
    await saveDocument(ctx, await requireAdmin(ctx), args),
});

export const saveForUser = internalMutation({
  args: {
    userId: v.string(),
    url: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { userId, ...args }) =>
    await saveDocument(ctx, userId, args),
});

async function saveDocument(
  ctx: MutationCtx,
  userId: string,
  args: { url: string; note?: string }
): Promise<{ documentId: Id<"documents">; duplicate: boolean }> {
  const clean = cleanUrl(args.url);
  if (!clean) throw new Error(ErrorMessage.InvalidLink);

  const existing = await ctx.db
    .query("documents")
    .withIndex("by_userId_and_cleanUrl", (q) =>
      q.eq("userId", userId).eq("cleanUrl", clean)
    )
    .first();
  if (existing) {
    return { documentId: existing._id, duplicate: true };
  }

  const note = args.note?.trim().slice(0, MAX_NOTE_LENGTH) || undefined;
  const documentId = await ctx.db.insert("documents", {
    userId,
    url: args.url.trim(),
    cleanUrl: clean,
    note,
    kind: DocumentKind.WebPage,
    status: DocumentStatus.Pending,
  });
  await ctx.scheduler.runAfter(0, internal.documentsExtract.extract, {
    documentId,
  });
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
      url: document.url,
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
  handler: async (ctx, { id }) => {
    const userId = await requireAdmin(ctx);
    const document = await ctx.db.get(id);
    if (document?.userId !== userId) {
      throw new Error(ErrorMessage.DocumentNotFound);
    }
    if (document.status !== DocumentStatus.Failed) {
      throw new Error(ErrorMessage.DocumentNotFailed);
    }
    await ctx.db.patch(id, { status: DocumentStatus.Pending, error: undefined });
    await ctx.scheduler.runAfter(0, internal.documentsExtract.extract, {
      documentId: id,
    });
  },
});

/** Deletes a Document, its text file, its Sections, and its Chunks. */
export const remove = mutation({
  args: { id: v.id("documents") },
  handler: async (ctx, { id }) => {
    const userId = await requireAdmin(ctx);
    const document = await ctx.db.get(id);
    if (document?.userId !== userId) {
      throw new Error(ErrorMessage.DocumentNotFound);
    }
    if (document.textFileId) await ctx.storage.delete(document.textFileId);
    await deleteSectionsAndChunks(ctx, id);
    await ctx.db.delete(id);
  },
});

/** Gets the link that the extraction action must read. */
export const getForExtraction = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) return null;
    return { cleanUrl: document.cleanUrl };
  },
});

/**
 * Records the result of a good extraction and starts the indexing in the background.
 * The Document stays pending until the indexing finishes.
 * If the user deleted the Document during the extraction, it deletes the new text file.
 */
export const finishExtraction = internalMutation({
  args: {
    documentId: v.id("documents"),
    title: v.string(),
    textFileId: v.id("_storage"),
  },
  handler: async (ctx, { documentId, title, textFileId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) {
      await ctx.storage.delete(textFileId);
      return;
    }
    if (document.textFileId) await ctx.storage.delete(document.textFileId);
    await ctx.db.patch(documentId, { title, textFileId, error: undefined });
    await ctx.scheduler.runAfter(0, internal.documentsIndex.index, {
      documentId,
    });
  },
});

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
