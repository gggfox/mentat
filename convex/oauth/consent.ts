import { v } from "convex/values";
import { internal } from "../_generated/api";
import { action, mutation, query } from "../_generated/server";
import { hashAccessToken } from "../accessTokens";
import { ErrorMessage, requireAdmin } from "../lib";
import { nowMs } from "../lib/time";
import { isLoopbackRedirect, randomToken, withQuery } from "./protocol";

export const getRequest = query({
  args: { requestId: v.id("oauthRequests") },
  handler: async (ctx, { requestId }) => {
    await requireAdmin(ctx);
    const request = await ctx.db.get(requestId);
    if (!request || request.codeHash !== undefined || request.expiresAt <= nowMs()) return null;
    const client = await ctx.db
      .query("oauthClients")
      .withIndex("by_clientId", (q) => q.eq("clientId", request.clientId))
      .unique();
    if (!client) return null;
    return {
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
