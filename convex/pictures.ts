import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation } from "./_generated/server";
import { ErrorMessage, getRole, requireAdmin, Role } from "./lib";
import { DocumentKind, DocumentStatus, MAX_NOTE_LENGTH } from "./library/document";
import { isAllowedImageType, PICTURE_CONFIG } from "./library/picture";

/** Gets a one-time link where the browser sends a picture file. */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Saves an uploaded picture as a Document and starts the description in the background.
 * It deletes the file when the type is not allowed or the file is too large.
 * It returns the cause as a value, because a thrown error would undo the delete.
 */
export const save = mutation({
  args: {
    storageId: v.id("_storage"),
    fileName: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { storageId, fileName, note }) => {
    const userId = await requireAdmin(ctx);
    const file = await ctx.db.system.get("_storage", storageId);
    if (!file) throw new Error(ErrorMessage.PictureFileMissing);
    if (!isAllowedImageType(file.contentType ?? "")) {
      await ctx.storage.delete(storageId);
      return { documentId: null, error: ErrorMessage.PictureTypeNotAllowed };
    }
    if (file.size > PICTURE_CONFIG.maxImageBytes) {
      await ctx.storage.delete(storageId);
      return { documentId: null, error: ErrorMessage.PictureTooLarge };
    }
    const name = `upload:${storageId}`;
    const documentId = await ctx.db.insert("documents", {
      userId,
      url: name,
      cleanUrl: name,
      title: fileName?.trim().slice(0, PICTURE_CONFIG.maxTitleLength) || undefined,
      note: note?.trim().slice(0, MAX_NOTE_LENGTH) || undefined,
      kind: DocumentKind.Picture,
      status: DocumentStatus.Pending,
      imageFileId: storageId,
    });
    await ctx.scheduler.runAfter(0, internal.picturesDescribe.describe, { documentId });
    return { documentId, error: null };
  },
});

/** Gets what the description action needs. It returns null for a Document that is not pending, or for a user who is not an admin. */
export const getForDescription = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) return null;
    if (document.kind !== DocumentKind.Picture) return null;
    if ((await getRole(ctx, document.userId)) !== Role.Admin) return null;
    return {
      userId: document.userId,
      cleanUrl: document.cleanUrl,
      imageFileId: document.imageFileId,
      hasTitle: document.title !== undefined,
    };
  },
});

/** Keeps the original picture of a picture link. It deletes the file when the Document is gone. */
export const setOriginal = internalMutation({
  args: { documentId: v.id("documents"), imageFileId: v.id("_storage") },
  handler: async (ctx, { documentId, imageFileId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) {
      await ctx.storage.delete(imageFileId);
      return;
    }
    await ctx.db.patch(documentId, { imageFileId });
  },
});

/** Turns a link Document into a picture Document, after the link answered with an image. */
export const switchToPicture = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) return;
    await ctx.db.patch(documentId, { kind: DocumentKind.Picture });
    await ctx.scheduler.runAfter(0, internal.picturesDescribe.describe, { documentId });
  },
});

export async function pictureUrl(
  ctx: { storage: { getUrl(id: Id<"_storage">): Promise<string | null> } },
  document: { url: string; imageFileId?: Id<"_storage"> },
): Promise<string> {
  if (!document.imageFileId) return document.url;
  return (await ctx.storage.getUrl(document.imageFileId)) ?? document.url;
}
