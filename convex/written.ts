import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalAction,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { ErrorMessage, requireAdmin } from "./lib";
import { DocumentKind, DocumentStatus } from "./library/document";
import { parseWrittenFields, WrittenError, writtenIndexText } from "./library/written";
import { enrich, recordError, withWideEvent } from "./wideEvent";

const writtenFields = { title: v.string(), body: v.string() };

/** Saves a written Document and starts its indexing in the background. */
export const create = mutation({
  args: writtenFields,
  handler: async (ctx, args): Promise<Id<"documents">> =>
    withWideEvent({ kind: "mutation", function: "written:create", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      const { title, body } = parseWrittenFields(args);
      const documentId = await ctx.db.insert("documents", {
        userId,
        url: "",
        cleanUrl: "",
        title,
        body,
        kind: DocumentKind.Written,
        status: DocumentStatus.Pending,
      });
      const url = `written:${documentId}`;
      await ctx.db.patch(documentId, { url, cleanUrl: url });
      enrich({ document: { id: documentId, kind: DocumentKind.Written, text_chars: body.length } });
      await ctx.scheduler.runAfter(0, internal.written.storeText, { documentId });
      return documentId;
    }),
});

/** Changes the title and the text of a written Document, and indexes it again. */
export const update = mutation({
  args: { id: v.id("documents"), ...writtenFields },
  handler: async (ctx, { id, ...args }) =>
    withWideEvent({ kind: "mutation", function: "written:update", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      const document = await ctx.db.get(id);
      if (document?.userId !== userId) throw new Error(ErrorMessage.DocumentNotFound);
      if (document.kind !== DocumentKind.Written) throw new Error(WrittenError.NotWritten);
      const { title, body } = parseWrittenFields(args);
      await ctx.db.patch(id, {
        title,
        body,
        status: DocumentStatus.Pending,
        error: undefined,
      });
      enrich({ document: { id, kind: DocumentKind.Written, text_chars: body.length } });
      await ctx.scheduler.runAfter(0, internal.written.storeText, { documentId: id });
    }),
});

/** Gets the title and the Markdown of a written Document of the current admin. */
export const get = query({
  args: { id: v.id("documents") },
  handler: async (ctx, { id }) => {
    const userId = await requireAdmin(ctx);
    const document = await ctx.db.get(id);
    if (document?.userId !== userId || document.kind !== DocumentKind.Written) {
      return null;
    }
    return { _id: document._id, title: document.title ?? "", body: document.body ?? "" };
  },
});

export const getForText = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) return null;
    if (document.kind !== DocumentKind.Written) return null;
    return { title: document.title ?? "", body: document.body ?? "" };
  },
});

/**
 * Puts the index text of a written Document in file storage.
 * Then `finishExtraction` starts the indexing and the Tag selection, as for a link.
 */
export const storeText = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "action", function: "written:storeText" }, async () => {
      enrich({ document: { id: documentId, kind: DocumentKind.Written } });
      const document = await ctx.runQuery(internal.written.getForText, { documentId });
      if (!document) return enrich({ skipped: "not_pending" });
      try {
        const text = writtenIndexText(document.body);
        if (!text) throw new Error("The Document has no text.");
        const textFileId = await ctx.storage.store(
          new Blob([text], { type: "text/plain; charset=utf-8" })
        );
        await ctx.runMutation(internal.documents.finishExtraction, {
          documentId,
          title: document.title,
          textFileId,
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
