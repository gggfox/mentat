import { v } from "convex/values";
import { z } from "zod";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, httpAction, internalMutation } from "./_generated/server";
import { saveDocument } from "./documents";
import { ErrorMessage } from "./lib";
import { nowMs } from "./lib/time";
import { MAX_NOTE_LENGTH } from "./library/document";
import { json, MAX_SHARE_BODY_BYTES, readShareRequest, withRouteEvent } from "./shareRequest";

export const SHARE_CONFIG = {
  maxBodyBytes: MAX_SHARE_BODY_BYTES,
  maxUrlLength: 2048,
  maxNoteLength: MAX_NOTE_LENGTH,
  maxSavesPerWindow: 30,
  windowMs: 60 * 60 * 1000,
} as const;

const bodySchema = z.object({
  url: z.string().trim().min(1).max(SHARE_CONFIG.maxUrlLength),
  note: z.string().max(SHARE_CONFIG.maxNoteLength).optional(),
});

export type ShareResult =
  | { status: "saved"; documentId: Id<"documents"> }
  | { status: "duplicate"; documentId: Id<"documents"> }
  | { status: "rateLimited" }
  | { status: "invalidLink" }
  | { status: "noteRequired" };

export const saveShared = internalMutation({
  args: { userId: v.string(), url: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, { userId, ...args }): Promise<ShareResult> => {
    const recent = await ctx.db
      .query("documents")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .take(SHARE_CONFIG.maxSavesPerWindow);
    const oldest = recent[recent.length - 1];
    if (
      recent.length >= SHARE_CONFIG.maxSavesPerWindow &&
      oldest &&
      oldest._creationTime > nowMs() - SHARE_CONFIG.windowMs
    ) {
      return { status: "rateLimited" };
    }
    try {
      const saved = await saveDocument(ctx, userId, args);
      return saved.duplicate
        ? { status: "duplicate", documentId: saved.documentId }
        : { status: "saved", documentId: saved.documentId };
    } catch (thrown) {
      if (thrown instanceof Error && thrown.message === ErrorMessage.InvalidLink) return { status: "invalidLink" };
      if (thrown instanceof Error && thrown.message === ErrorMessage.NoteRequired) return { status: "noteRequired" };
      throw thrown;
    }
  },
});

const STATUS_BY_RESULT = {
  invalidLink: { status: 400, error: "invalid link" },
  noteRequired: { status: 422, error: "note required for this platform" },
} as const;

export const share = httpAction((ctx, request) => withRouteEvent("share", request, () => handleShare(ctx, request)));

async function handleShare(ctx: ActionCtx, request: Request): Promise<Response> {
  const read = await readShareRequest(ctx, request, bodySchema);
  if (!read.ok) return read.response;
  const result = await ctx.runMutation(internal.share.saveShared, {
    userId: read.userId,
    url: read.body.url,
    note: read.body.note,
  });
  if (result.status === "rateLimited") {
    return json(429, { error: "too many saves" }, { "Retry-After": String(SHARE_CONFIG.windowMs / 1000) });
  }
  if (result.status === "invalidLink" || result.status === "noteRequired") {
    const { status, error } = STATUS_BY_RESULT[result.status];
    return json(status, { error });
  }
  return json(200, {
    message: result.status === "duplicate" ? "Already in the Library" : "Saved to the Library",
    documentId: result.documentId,
    duplicate: result.status === "duplicate",
  });
}
