import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx } from "../_generated/server";
import { requireAdminRole } from "../lib";
import { nowMs } from "../lib/time";
import type { McpCaller } from "../mcpTool";
import { OAUTH_CONFIG, sameResource, UNKNOWN_CLIENT_NAME } from "./protocol";

export type TokenGrantResult = { ok: true; scope: string } | { ok: false; error: "invalid_grant" | "invalid_target" };

export type OAuthTokenCheck =
  | { status: "valid"; userId: string; caller: McpCaller }
  | { status: "unknown" }
  | { status: "wrongAudience" }
  | { status: "notAdmin" };

export const getClient = internalQuery({
  args: { clientId: v.string() },
  handler: async (ctx, { clientId }) =>
    await ctx.db
      .query("oauthClients")
      .withIndex("by_clientId", (q) => q.eq("clientId", clientId))
      .unique(),
});

async function evictOldestUnusedClient(ctx: MutationCtx): Promise<boolean> {
  const clients = await ctx.db.query("oauthClients").order("asc").take(OAUTH_CONFIG.maxClients);
  for (const client of clients) {
    const grant = await ctx.db
      .query("oauthGrants")
      .withIndex("by_clientId", (q) => q.eq("clientId", client.clientId))
      .first();
    const request = await ctx.db
      .query("oauthRequests")
      .withIndex("by_clientId", (q) => q.eq("clientId", client.clientId))
      .first();
    if (!grant && !request) {
      await ctx.db.delete(client._id);
      return true;
    }
  }
  return false;
}

export const registerClient = internalMutation({
  args: { clientId: v.string(), name: v.string(), redirectUris: v.array(v.string()) },
  handler: async (ctx, args): Promise<{ ok: boolean }> => {
    const count = (await ctx.db.query("oauthClients").take(OAUTH_CONFIG.maxClients)).length;
    if (count >= OAUTH_CONFIG.maxClients && !(await evictOldestUnusedClient(ctx))) return { ok: false };
    await ctx.db.insert("oauthClients", args);
    return { ok: true };
  },
});

export const createRequest = internalMutation({
  args: {
    clientId: v.string(),
    redirectUri: v.string(),
    state: v.optional(v.string()),
    codeChallenge: v.string(),
    resource: v.string(),
  },
  handler: async (ctx, args): Promise<Id<"oauthRequests"> | null> => {
    const open = await ctx.db
      .query("oauthRequests")
      .withIndex("by_expiresAt", (q) => q.gt("expiresAt", nowMs()))
      .take(OAUTH_CONFIG.maxOpenRequests);
    if (open.length >= OAUTH_CONFIG.maxOpenRequests) return null;
    return await ctx.db.insert("oauthRequests", { ...args, expiresAt: nowMs() + OAUTH_CONFIG.requestTtlMs });
  },
});

export const approveRequest = internalMutation({
  args: { requestId: v.id("oauthRequests"), userId: v.string(), codeHash: v.string() },
  handler: async (ctx, { requestId, userId, codeHash }) => {
    await requireAdminRole(ctx, userId);
    const request = await ctx.db.get(requestId);
    if (!request || request.codeHash !== undefined || request.expiresAt <= nowMs()) return null;
    await ctx.db.patch(requestId, { codeHash, userId, expiresAt: nowMs() + OAUTH_CONFIG.codeTtlMs });
    return { redirectUri: request.redirectUri, state: request.state };
  },
});

async function trimGrants(ctx: MutationCtx, userId: string): Promise<void> {
  const grants = await ctx.db
    .query("oauthGrants")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .order("asc")
    .take(OAUTH_CONFIG.maxGrantsPerUser);
  if (grants.length < OAUTH_CONFIG.maxGrantsPerUser) return;
  const oldest = grants[0];
  if (oldest) await deleteGrant(ctx, oldest._id);
}

export async function deleteGrant(ctx: MutationCtx, grantId: Id<"oauthGrants">): Promise<void> {
  const tokens = await ctx.db
    .query("oauthTokens")
    .withIndex("by_grantId", (q) => q.eq("grantId", grantId))
    .take(OAUTH_CONFIG.cleanupBatch);
  for (const token of tokens) await ctx.db.delete(token._id);
  await ctx.db.delete(grantId);
}

type TokenPair = { accessHash: string; refreshHash: string };

async function insertTokens(ctx: MutationCtx, grantId: Id<"oauthGrants">, pair: TokenPair): Promise<void> {
  const now = nowMs();
  await ctx.db.insert("oauthTokens", {
    grantId,
    kind: "access",
    tokenHash: pair.accessHash,
    expiresAt: now + OAUTH_CONFIG.accessTokenTtlMs,
  });
  await ctx.db.insert("oauthTokens", {
    grantId,
    kind: "refresh",
    tokenHash: pair.refreshHash,
    expiresAt: now + OAUTH_CONFIG.refreshTokenTtlMs,
  });
}

export const exchangeCode = internalMutation({
  args: {
    codeHash: v.string(),
    clientId: v.string(),
    redirectUri: v.string(),
    verifierChallenge: v.string(),
    resource: v.optional(v.string()),
    accessHash: v.string(),
    refreshHash: v.string(),
  },
  handler: async (ctx, args): Promise<TokenGrantResult> => {
    const code = await ctx.db
      .query("oauthRequests")
      .withIndex("by_codeHash", (q) => q.eq("codeHash", args.codeHash))
      .unique();
    if (!code) return { ok: false, error: "invalid_grant" };
    await ctx.db.delete(code._id);
    const valid =
      code.userId !== undefined &&
      code.expiresAt > nowMs() &&
      code.clientId === args.clientId &&
      code.codeChallenge === args.verifierChallenge &&
      args.redirectUri === code.redirectUri;
    if (!valid || code.userId === undefined) return { ok: false, error: "invalid_grant" };
    if (args.resource !== undefined && !sameResource(args.resource, code.resource)) {
      return { ok: false, error: "invalid_target" };
    }
    await trimGrants(ctx, code.userId);
    const grantId = await ctx.db.insert("oauthGrants", {
      userId: code.userId,
      clientId: code.clientId,
      resource: code.resource,
      scope: OAUTH_CONFIG.scope,
    });
    await insertTokens(ctx, grantId, args);
    return { ok: true, scope: OAUTH_CONFIG.scope };
  },
});

export const refresh = internalMutation({
  args: {
    refreshHash: v.string(),
    clientId: v.string(),
    resource: v.optional(v.string()),
    newAccessHash: v.string(),
    newRefreshHash: v.string(),
  },
  handler: async (ctx, args): Promise<TokenGrantResult> => {
    const token = await ctx.db
      .query("oauthTokens")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", args.refreshHash))
      .unique();
    if (token?.kind !== "refresh" || token.expiresAt <= nowMs()) return { ok: false, error: "invalid_grant" };
    const grant = await ctx.db.get(token.grantId);
    if (!grant) return { ok: false, error: "invalid_grant" };
    if (token.rotatedAt !== undefined) {
      await deleteGrant(ctx, grant._id);
      return { ok: false, error: "invalid_grant" };
    }
    if (grant.clientId !== args.clientId) return { ok: false, error: "invalid_grant" };
    if (args.resource !== undefined && !sameResource(args.resource, grant.resource)) {
      return { ok: false, error: "invalid_target" };
    }
    const now = nowMs();
    await ctx.db.patch(token._id, { rotatedAt: now, expiresAt: now + OAUTH_CONFIG.rotatedRefreshTokenTtlMs });
    await insertTokens(ctx, grant._id, { accessHash: args.newAccessHash, refreshHash: args.newRefreshHash });
    return { ok: true, scope: grant.scope };
  },
});

export const authenticate = internalMutation({
  args: { tokenHash: v.string(), resource: v.string() },
  handler: async (ctx, { tokenHash, resource }): Promise<OAuthTokenCheck> => {
    const token = await ctx.db
      .query("oauthTokens")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    const now = nowMs();
    if (token?.kind !== "access" || token.expiresAt <= now) return { status: "unknown" };
    const grant = await ctx.db.get(token.grantId);
    if (!grant) return { status: "unknown" };
    if (!sameResource(grant.resource, resource)) return { status: "wrongAudience" };
    try {
      await requireAdminRole(ctx, grant.userId);
    } catch {
      return { status: "notAdmin" };
    }
    if (grant.lastUsedAt === undefined || now - grant.lastUsedAt >= OAUTH_CONFIG.lastUsedWriteIntervalMs) {
      await ctx.db.patch(grant._id, { lastUsedAt: now });
    }
    const client = await ctx.db
      .query("oauthClients")
      .withIndex("by_clientId", (q) => q.eq("clientId", grant.clientId))
      .unique();
    return {
      status: "valid",
      userId: grant.userId,
      caller: { kind: "oauthGrant", id: grant._id, clientName: client?.name ?? UNKNOWN_CLIENT_NAME },
    };
  },
});

export const cleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = nowMs();
    const requests = await ctx.db
      .query("oauthRequests")
      .withIndex("by_expiresAt", (q) => q.lte("expiresAt", now))
      .take(OAUTH_CONFIG.cleanupBatch);
    for (const request of requests) await ctx.db.delete(request._id);
    const tokens = await ctx.db
      .query("oauthTokens")
      .withIndex("by_expiresAt", (q) => q.lte("expiresAt", now))
      .take(OAUTH_CONFIG.cleanupBatch);
    for (const token of tokens) {
      const live = await ctx.db.get(token._id);
      if (!live) continue;
      if (live.kind === "refresh" && live.rotatedAt === undefined) await deleteGrant(ctx, live.grantId);
      else await ctx.db.delete(live._id);
    }
  },
});
