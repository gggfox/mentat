import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, internalMutation, mutation, query } from "./_generated/server";
import { ErrorMessage, requireAdmin, requireAdminRole } from "./lib";
import { nowMs } from "./lib/time";
import type { McpCaller } from "./mcpTool";

const MARKER = "mentat_";
const SHOWN_RANDOM_CHARS = 5;

export const ACCESS_TOKEN_CONFIG = {
  marker: MARKER,
  randomBytes: 32,
  prefixLength: MARKER.length + SHOWN_RANDOM_CHARS,
  maxPerUser: 10,
  maxNameLength: 100,
  lastUsedWriteIntervalMs: 60_000,
} as const;

/** Makes a new random token. Call it only in an action: queries and mutations have a fixed random seed. */
export function generateAccessToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ACCESS_TOKEN_CONFIG.randomBytes));
  const base64 = btoa(String.fromCharCode(...bytes));
  const base64Url = base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return ACCESS_TOKEN_CONFIG.marker + base64Url;
}

export async function hashAccessToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function accessTokenPrefix(token: string): string {
  return token.slice(0, ACCESS_TOKEN_CONFIG.prefixLength);
}

/** Lists the access tokens of the current admin, the newest first. It never returns a token or its hash. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAdmin(ctx);
    const tokens = await ctx.db
      .query("accessTokens")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .take(ACCESS_TOKEN_CONFIG.maxPerUser);
    return tokens.map((token) => ({
      _id: token._id,
      _creationTime: token._creationTime,
      name: token.name,
      prefix: token.prefix,
      lastUsedAt: token.lastUsedAt,
    }));
  },
});

/**
 * Makes a new access token for the current admin.
 * The result is the only time that the app has the token. Convex stores only its hash.
 */
export const create = action({
  args: { name: v.string() },
  handler: async (ctx, args): Promise<{ id: Id<"accessTokens">; token: string }> => {
    const userId = await ctx.runQuery(internal.chunks.requireAdminUserId, {});
    const name = args.name.trim().slice(0, ACCESS_TOKEN_CONFIG.maxNameLength);
    if (!name) throw new Error(ErrorMessage.AccessTokenNameRequired);
    const token = generateAccessToken();
    const id: Id<"accessTokens"> = await ctx.runMutation(internal.accessTokens.insert, {
      userId,
      name,
      tokenHash: await hashAccessToken(token),
      prefix: accessTokenPrefix(token),
    });
    return { id, token };
  },
});

export const insert = internalMutation({
  args: {
    userId: v.string(),
    name: v.string(),
    tokenHash: v.string(),
    prefix: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("accessTokens")
      .withIndex("by_userId", (q) => q.eq("userId", args.userId))
      .take(ACCESS_TOKEN_CONFIG.maxPerUser);
    if (existing.length >= ACCESS_TOKEN_CONFIG.maxPerUser) {
      throw new Error(ErrorMessage.TooManyAccessTokens);
    }
    return await ctx.db.insert("accessTokens", args);
  },
});

/** Deletes an access token of the current admin. The token stops working at once. */
export const revoke = mutation({
  args: { id: v.id("accessTokens") },
  handler: async (ctx, { id }) => {
    const userId = await requireAdmin(ctx);
    const token = await ctx.db.get(id);
    if (token?.userId !== userId) {
      throw new Error(ErrorMessage.AccessTokenNotFound);
    }
    await ctx.db.delete(id);
  },
});

export type AccessTokenCheck =
  { status: "valid"; userId: string; caller: McpCaller } | { status: "unknown" } | { status: "notAdmin" };

export const authenticateAndRecordUse = internalMutation({
  args: { tokenHash: v.string() },
  handler: async (ctx, { tokenHash }): Promise<AccessTokenCheck> => {
    const token = await ctx.db
      .query("accessTokens")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (!token) return { status: "unknown" };
    try {
      await requireAdminRole(ctx, token.userId);
    } catch {
      return { status: "notAdmin" };
    }
    const now = nowMs();
    if (token.lastUsedAt === undefined || now - token.lastUsedAt >= ACCESS_TOKEN_CONFIG.lastUsedWriteIntervalMs) {
      await ctx.db.patch(token._id, { lastUsedAt: now });
    }
    return {
      status: "valid",
      userId: token.userId,
      caller: { kind: "accessToken", id: token._id, name: token.name },
    };
  },
});
