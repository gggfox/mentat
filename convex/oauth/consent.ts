import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { action, mutation, query } from "../_generated/server";
import { hashAccessToken } from "../accessTokens";
import { ErrorMessage, requireAdmin } from "../lib";
import { nowMs } from "../lib/time";
import { isLoopbackRedirect, OAUTH_CONFIG, randomToken, UNKNOWN_CLIENT_NAME, withQuery } from "./protocol";
import { deleteGrant } from "./store";

export const getRequest = query({
  args: { requestId: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const requestId = ctx.db.normalizeId("oauthRequests", args.requestId);
    if (!requestId) return null;
    const request = await ctx.db.get(requestId);
    if (!request || request.codeHash !== undefined || request.expiresAt <= nowMs()) return null;
    const client = await ctx.db
      .query("oauthClients")
      .withIndex("by_clientId", (q) => q.eq("clientId", request.clientId))
      .unique();
    if (!client) return null;
    return {
      requestId,
      clientName: client.name,
      redirectUri: request.redirectUri,
      redirectHost: new URL(request.redirectUri).host,
      loopback: isLoopbackRedirect(request.redirectUri),
      expiresAt: request.expiresAt,
    };
  },
});

export const approve = action({
  args: { requestId: v.id("oauthRequests") },
  handler: async (ctx, { requestId }): Promise<string> => {
    const userId = await ctx.runQuery(internal.chunks.requireAdminUserId, {});
    const code = randomToken("code");
    const approved = await ctx.runMutation(internal.oauth.store.approveRequest, {
      requestId,
      userId,
      codeHash: await hashAccessToken(code),
    });
    if (!approved) throw new Error(ErrorMessage.OAuthRequestNotFound);
    return withQuery(approved.redirectUri, { code, state: approved.state });
  },
});

export const deny = mutation({
  args: { requestId: v.id("oauthRequests") },
  handler: async (ctx, { requestId }): Promise<string> => {
    await requireAdmin(ctx);
    const request = await ctx.db.get(requestId);
    if (!request || request.codeHash !== undefined) throw new Error(ErrorMessage.OAuthRequestNotFound);
    await ctx.db.delete(requestId);
    return withQuery(request.redirectUri, { error: "access_denied", state: request.state });
  },
});

export type ConnectedClient = {
  _id: Id<"oauthGrants">;
  _creationTime: number;
  clientName: string;
  redirectHosts: string[];
  loopback: boolean;
  lastUsedAt: number | undefined;
};

export const listGrants = query({
  args: {},
  handler: async (ctx): Promise<ConnectedClient[]> => {
    const userId = await requireAdmin(ctx);
    const grants = await ctx.db
      .query("oauthGrants")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .take(OAUTH_CONFIG.maxGrantsPerUser);
    return await Promise.all(
      grants.map(async (grant) => {
        const client = await ctx.db
          .query("oauthClients")
          .withIndex("by_clientId", (q) => q.eq("clientId", grant.clientId))
          .unique();
        const redirectUris = client?.redirectUris ?? [];
        return {
          _id: grant._id,
          _creationTime: grant._creationTime,
          clientName: client?.name ?? UNKNOWN_CLIENT_NAME,
          redirectHosts: [...new Set(redirectUris.map((uri) => new URL(uri).host))],
          loopback: redirectUris.length > 0 && redirectUris.every(isLoopbackRedirect),
          lastUsedAt: grant.lastUsedAt,
        };
      }),
    );
  },
});

export const revokeGrant = mutation({
  args: { grantId: v.id("oauthGrants") },
  handler: async (ctx, { grantId }) => {
    const userId = await requireAdmin(ctx);
    const grant = await ctx.db.get(grantId);
    if (grant?.userId !== userId) throw new Error(ErrorMessage.OAuthGrantNotFound);
    await deleteGrant(ctx, grantId);
  },
});
