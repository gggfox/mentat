import { v } from "convex/values";
import { mutation, type MutationCtx, query } from "./_generated/server";
import { requireUser } from "./lib";
import {
  EDITOR_FILE_LIMITS,
  EditorFileError,
  isEditorImage,
  mentatFileLink,
} from "./library/editorFile";
import { enrich, withWideEvent } from "./wideEvent";

export type RegisterEditorFileResult =
  | { rejected: false; src: string }
  | { rejected: true; reason: string };

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) =>
    withWideEvent({ kind: "mutation", function: "editorFiles:generateUploadUrl", auth: ctx.auth }, async () => {
      await requireUser(ctx);
      return await ctx.storage.generateUploadUrl();
    }),
});

async function usedBytes(ctx: MutationCtx, userId: string): Promise<number> {
  const files = await ctx.db
    .query("editorFiles")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .take(EDITOR_FILE_LIMITS.maxFilesPerUser + 1);
  if (files.length > EDITOR_FILE_LIMITS.maxFilesPerUser) return Infinity;
  return files.reduce((sum, file) => sum + file.size, 0);
}

/**
 * Records an uploaded image or diagram of the current user and returns its Markdown link.
 * A file that is not an image, or that takes the user past 50 MB, is deleted, and the result holds the reason.
 * It returns the reason because a thrown error would undo the deletion.
 */
export const register = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }): Promise<RegisterEditorFileResult> =>
    withWideEvent({ kind: "mutation", function: "editorFiles:register", auth: ctx.auth }, async () => {
      const userId = await requireUser(ctx);
      const file = await ctx.db.system.get(storageId);
      if (!file) throw new Error(EditorFileError.Missing);
      const reject = async (reason: string): Promise<RegisterEditorFileResult> => {
        await ctx.storage.delete(storageId);
        enrich({ editor_file: { size: file.size, rejected: reason } });
        return { rejected: true, reason };
      };
      if (!isEditorImage(file.contentType)) return await reject(EditorFileError.NotImage);
      const used = await usedBytes(ctx, userId);
      enrich({ editor_file: { size: file.size, user_bytes: used } });
      if (used + file.size > EDITOR_FILE_LIMITS.maxBytesPerUser) {
        return await reject(EditorFileError.LimitReached);
      }
      await ctx.db.insert("editorFiles", { userId, storageId, size: file.size });
      return { rejected: false, src: mentatFileLink(storageId) };
    }),
});

/** Gets the display URL of an image of the current user, or null for an unknown file. */
export const url = query({
  args: { storageId: v.string() },
  handler: async (ctx, { storageId }) => {
    const userId = await requireUser(ctx);
    const id = ctx.db.system.normalizeId("_storage", storageId);
    if (!id) return null;
    const file = await ctx.db
      .query("editorFiles")
      .withIndex("by_storageId", (q) => q.eq("storageId", id))
      .unique();
    if (file?.userId !== userId) return null;
    return await ctx.storage.getUrl(id);
  },
});

/** The bytes that the images of the current user use, and the limit. */
export const usage = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const files = await ctx.db
      .query("editorFiles")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(EDITOR_FILE_LIMITS.maxFilesPerUser);
    return {
      bytes: files.reduce((sum, file) => sum + file.size, 0),
      limit: EDITOR_FILE_LIMITS.maxBytesPerUser,
    };
  },
});

/** Deletes an image of the current user, for example the old file of a changed diagram. */
export const remove = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }) =>
    withWideEvent({ kind: "mutation", function: "editorFiles:remove", auth: ctx.auth }, async () => {
      const userId = await requireUser(ctx);
      const file = await ctx.db
        .query("editorFiles")
        .withIndex("by_storageId", (q) => q.eq("storageId", storageId))
        .unique();
      if (file?.userId !== userId) return;
      await ctx.storage.delete(storageId);
      await ctx.db.delete(file._id);
    }),
});
