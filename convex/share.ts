import { v } from "convex/values";
import { z } from "zod";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, httpAction, internalMutation } from "./_generated/server";
import { hashAccessToken } from "./accessTokens";
import { saveDocument } from "./documents";
import { ErrorMessage } from "./lib";
import { nowMs } from "./lib/time";
import { MAX_NOTE_LENGTH } from "./library/document";
import { enrich, outcomeOfStatus, withWideEvent } from "./wideEvent";

export const SHARE_CONFIG = {
  maxBodyBytes: 8192,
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

function bearerToken(request: Request): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization") ?? "");
  return match?.[1] ?? null;
}

function json(status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

type BodyResult = { ok: true; body: z.infer<typeof bodySchema> } | { ok: false; response: Response };

async function readBody(request: Request): Promise<BodyResult> {
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > SHARE_CONFIG.maxBodyBytes) return { ok: false, response: json(413, { error: "body too large" }) };
  const text = await request.text();
  if (new TextEncoder().encode(text).length > SHARE_CONFIG.maxBodyBytes) {
    return { ok: false, response: json(413, { error: "body too large" }) };
  }
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, response: json(400, { error: "body must be JSON" }) };
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, response: json(400, { error: "invalid body" }) };
  return { ok: true, body: parsed.data };
}

const STATUS_BY_RESULT = {
  invalidLink: { status: 400, error: "invalid link" },
  noteRequired: { status: 422, error: "note required for this platform" },
} as const;

export const share = httpAction((ctx, request) =>
  withWideEvent(
    { kind: "http", function: "share" },
    async () => {
      enrich({ http: { method: request.method, route: "/share" } });
      const response = await handleShare(ctx, request);
      enrich({ http: { status_code: response.status } });
      return response;
    },
    (response) => outcomeOfStatus(response.status),
  ),
);

async function handleShare(ctx: ActionCtx, request: Request): Promise<Response> {
  const token = bearerToken(request);
  if (!token) return json(401, { error: "unauthorized" }, { "WWW-Authenticate": "Bearer" });
  const check = await ctx.runMutation(internal.accessTokens.authenticateAndRecordUse, {
    tokenHash: await hashAccessToken(token),
  });
  if (check.status === "unknown") return json(401, { error: "unauthorized" }, { "WWW-Authenticate": "Bearer" });
  if (check.status === "notAdmin") return json(403, { error: "forbidden" });
  enrich({ user: { id: check.userId } });

  const read = await readBody(request);
  if (!read.ok) return read.response;
  const result = await ctx.runMutation(internal.share.saveShared, {
    userId: check.userId,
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
