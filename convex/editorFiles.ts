import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, type MutationCtx, query } from "./_generated/server";
import { requireUser } from "./lib";
import { DocumentKind } from "./library/document";
import {
  EDITOR_FILE_CLEANUP,
  EDITOR_FILE_LIMITS,
  EditorFileError,
  isEditorImage,
  mentatFileIds,
  mentatFileLink,
} from "./library/editorFile";
import { enrich, withWideEvent } from "./wideEvent";
import { nowMs } from "./lib/time";

export type RegisterEditorFileResult = { rejected: false; src: string } | { rejected: true; reason: string };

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

export async function registerEditorFile(
  ctx: MutationCtx,
  userId: string,
  storageId: Id<"_storage">,
): Promise<RegisterEditorFileResult> {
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
}

/**
 * Records an uploaded image or diagram of the current user and returns its Markdown link.
 * A file that is not an image, or that takes the user past `EDITOR_FILE_LIMITS.maxBytesPerUser`, is deleted, and the result holds the reason.
 * It returns the reason because a thrown error would undo the deletion.
 */
export const register = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }): Promise<RegisterEditorFileResult> =>
    withWideEvent({ kind: "mutation", function: "editorFiles:register", auth: ctx.auth }, async () =>
      registerEditorFile(ctx, await requireUser(ctx), storageId),
    ),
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

type LinkedFiles = { kind: "tooManyRows" } | { kind: "checked"; ids: Set<string> };

async function linkedFiles(ctx: MutationCtx, userId: string): Promise<LinkedFiles> {
  const limit = EDITOR_FILE_CLEANUP.maxRowsPerUser;
  const facts = await ctx.db
    .query("facts")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .take(limit + 1);
  const documents = await ctx.db
    .query("documents")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .take(limit + 1);
  if (facts.length > limit || documents.length > limit) return { kind: "tooManyRows" };
  const texts = [
    ...facts.flatMap((fact) => [fact.front, fact.back, fact.explanation ?? "", ...(fact.choices ?? [])]),
    ...documents.filter((document) => document.kind === DocumentKind.Written).map((document) => document.body ?? ""),
  ];
  return { kind: "checked", ids: new Set(texts.flatMap(mentatFileIds)) };
}

/** Deletes editor images and diagrams that no Fact and no written Document of their user links to, when they are older than 24 hours. */
export const deleteUnused = internalMutation({
  args: { cursor: v.optional(v.string()), run: v.optional(v.number()) },
  handler: async (ctx, { cursor, run = 0 }) => {
    const cutoff = nowMs() - EDITOR_FILE_CLEANUP.minAgeMs;
    const page = await ctx.db
      .query("editorFiles")
      .paginate({ cursor: cursor ?? null, numItems: EDITOR_FILE_CLEANUP.filesPerRun });
    const linkedByUser = new Map<string, LinkedFiles>();
    let deleted = 0;
    for (const file of page.page) {
      if (file._creationTime > cutoff) continue;
      let linked = linkedByUser.get(file.userId);
      if (!linked) {
        linked = await linkedFiles(ctx, file.userId);
        linkedByUser.set(file.userId, linked);
      }
      if (linked.kind === "tooManyRows" || linked.ids.has(file.storageId)) continue;
      await ctx.storage.delete(file.storageId);
      await ctx.db.delete(file._id);
      deleted++;
    }
    const next = !page.isDone && run + 1 < EDITOR_FILE_CLEANUP.maxRuns;
    if (next) {
      await ctx.scheduler.runAfter(0, internal.editorFiles.deleteUnused, {
        cursor: page.continueCursor,
        run: run + 1,
      });
    }
    return { checked: page.page.length, deleted, next };
  },
});
