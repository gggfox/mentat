// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { api, internal } from "./_generated/api";
import { ErrorMessage, Role } from "./lib";
import schema from "./schema";
import { OAUTH_CONFIG, s256 } from "./oauth/protocol";

const modules = import.meta.glob("./**/*.ts");

const SITE = "https://test.convex.site";
const APP = "http://localhost:3000";
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const ADMIN = "admin-user";
const MEMBER = "member-user";
const OTHER_ADMIN = "other-admin-user";
const VERIFIER = "v".repeat(64);

type Test = ReturnType<typeof convexTest>;

const tokenSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  token_type: z.literal("Bearer"),
  expires_in: z.number(),
  scope: z.string(),
});
const errorSchema = z.object({ error: z.string() });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("CONVEX_SITE_URL", SITE);
  vi.stubEnv("SITE_URL", APP);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function setup(): Promise<Test> {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin });
    await ctx.db.insert("userRoles", { userId: MEMBER, role: Role.Member });
    await ctx.db.insert("userRoles", { userId: OTHER_ADMIN, role: Role.Admin });
  });
  return t;
}

async function register(t: Test, redirectUris: string[] = [CALLBACK]): Promise<Response> {
  return await t.fetch("/oauth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: "Claude", redirect_uris: redirectUris }),
  });
}

async function registeredClient(t: Test): Promise<string> {
  const response = await register(t);
  expect(response.status).toBe(201);
  return z.object({ client_id: z.string() }).parse(await response.json()).client_id;
}

function authorizeUrl(clientId: string, overrides: Record<string, string | null> = {}): string {
  const params: Record<string, string | null> = {
    response_type: "code",
    client_id: clientId,
    redirect_uri: CALLBACK,
    state: "state-1",
    code_challenge_method: "S256",
    resource: `${SITE}/mcp`,
    ...overrides,
  };
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== null) query.set(key, value);
  return `/oauth/authorize?${query.toString()}`;
}

function location(response: Response): URL {
  expect(response.status).toBe(302);
  return new URL(response.headers.get("Location") ?? "");
}

async function startRequest(t: Test, clientId: string, overrides: Record<string, string | null> = {}) {
  const challenge = await s256(VERIFIER);
  const response = await t.fetch(authorizeUrl(clientId, { code_challenge: challenge, ...overrides }));
  const consent = location(response);
  expect(consent.origin + consent.pathname).toBe(`${APP}/oauth/consent`);
  const requestId = consent.searchParams.get("request");
  if (!requestId) throw new Error("no request ID");
  return await t.run(async (ctx) => {
    const id = ctx.db.normalizeId("oauthRequests", requestId);
    if (!id) throw new Error("bad request ID");
    return id;
  });
}

async function approvedCode(t: Test, clientId: string, subject = ADMIN): Promise<string> {
  const requestId = await startRequest(t, clientId);
  const redirect = new URL(await t.withIdentity({ subject }).action(api.oauth.consent.approve, { requestId }));
  expect(redirect.origin + redirect.pathname).toBe(CALLBACK);
  expect(redirect.searchParams.get("state")).toBe("state-1");
  const code = redirect.searchParams.get("code");
  if (!code) throw new Error("no code");
  return code;
}

async function tokenRequest(t: Test, fields: Record<string, string>): Promise<Response> {
  return await t.fetch("/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
}

async function exchange(t: Test, clientId: string, code: string, verifier = VERIFIER): Promise<Response> {
  return await tokenRequest(t, {
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    client_id: clientId,
    redirect_uri: CALLBACK,
    resource: `${SITE}/mcp`,
  });
}

async function signedIn(t: Test, subject = ADMIN) {
  const clientId = await registeredClient(t);
  const response = await exchange(t, clientId, await approvedCode(t, clientId, subject));
  expect(response.status).toBe(200);
  return { clientId, tokens: tokenSchema.parse(await response.json()) };
}

async function listTools(t: Test, token: string): Promise<Response> {
  return await t.fetch("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
}

async function errorOf(response: Response): Promise<string> {
  return errorSchema.parse(await response.json()).error;
}

describe("discovery", () => {
  it("answers /mcp without a token with a pointer to the resource metadata", async () => {
    const t = await setup();
    const response = await t.fetch("/mcp", { method: "POST", body: "{}" });
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain(
      `resource_metadata="${SITE}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it("serves the protected resource and authorization server metadata", async () => {
    const t = await setup();
    for (const path of ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"]) {
      const resource = await (await t.fetch(path)).json();
      expect(resource).toMatchObject({ resource: `${SITE}/mcp`, authorization_servers: [SITE] });
    }
    const server = await (await t.fetch("/.well-known/oauth-authorization-server")).json();
    expect(server).toMatchObject({
      issuer: SITE,
      registration_endpoint: `${SITE}/oauth/register`,
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
    });
  });
});

describe("registration", () => {
  it("refuses a redirect URI that is not on the allow-list", async () => {
    const t = await setup();
    const response = await register(t, ["https://evil.example/callback"]);
    expect(response.status).toBe(400);
    expect(await errorOf(response)).toBe("invalid_redirect_uri");
  });

  it("keeps at most the client limit", async () => {
    const t = await setup();
    for (let i = 0; i < OAUTH_CONFIG.maxClients + 2; i++) await registeredClient(t);
    const count = await t.run(async (ctx) => (await ctx.db.query("oauthClients").collect()).length);
    expect(count).toBe(OAUTH_CONFIG.maxClients);
  });

  it("does not replace a client that has an open request", async () => {
    const t = await setup();
    const clientId = await registeredClient(t);
    const code = await approvedCode(t, clientId);
    for (let i = 0; i < OAUTH_CONFIG.maxClients + 2; i++) await register(t);
    expect((await exchange(t, clientId, code)).status).toBe(200);
  });
});

describe("open request limit", () => {
  it("refuses a new request when the limit is full, and keeps the code of the owner", async () => {
    const t = await setup();
    const clientId = await registeredClient(t);
    const code = await approvedCode(t, clientId);
    const challenge = await s256(VERIFIER);
    for (let i = 0; i < OAUTH_CONFIG.maxOpenRequests; i++) {
      await t.fetch(authorizeUrl(clientId, { code_challenge: challenge }));
    }
    const refused = location(await t.fetch(authorizeUrl(clientId, { code_challenge: challenge })));
    expect(refused.searchParams.get("error")).toBe("temporarily_unavailable");
    expect((await exchange(t, clientId, code)).status).toBe(200);
  });
});

describe("authorization", () => {
  it("does not redirect for an unknown client or an unregistered redirect URI", async () => {
    const t = await setup();
    const clientId = await registeredClient(t);
    const challenge = await s256(VERIFIER);
    const unknown = await t.fetch(authorizeUrl("unknown", { code_challenge: challenge }));
    expect(unknown.status).toBe(400);
    const badRedirect = await t.fetch(
      authorizeUrl(clientId, { code_challenge: challenge, redirect_uri: "https://evil.example/cb" }),
    );
    expect(badRedirect.status).toBe(400);
  });

  it("refuses a request without S256 PKCE", async () => {
    const t = await setup();
    const clientId = await registeredClient(t);
    const missing = location(await t.fetch(authorizeUrl(clientId)));
    expect(missing.searchParams.get("error")).toBe("invalid_request");
    const plain = location(
      await t.fetch(authorizeUrl(clientId, { code_challenge: "x".repeat(43), code_challenge_method: "plain" })),
    );
    expect(plain.searchParams.get("error")).toBe("invalid_request");
    expect(plain.searchParams.get("state")).toBe("state-1");
  });

  it("refuses a token for another resource", async () => {
    const t = await setup();
    const clientId = await registeredClient(t);
    const response = await t.fetch(
      authorizeUrl(clientId, { code_challenge: await s256(VERIFIER), resource: "https://other.example/mcp" }),
    );
    expect(location(response).searchParams.get("error")).toBe("invalid_target");
  });

  it("lets only an admin approve", async () => {
    const t = await setup();
    const requestId = await startRequest(t, await registeredClient(t));
    await expect(t.action(api.oauth.consent.approve, { requestId })).rejects.toThrow(ErrorMessage.NotAuthenticated);
    await expect(t.withIdentity({ subject: MEMBER }).action(api.oauth.consent.approve, { requestId })).rejects.toThrow(
      ErrorMessage.NotAuthorized,
    );
    await expect(
      t.withIdentity({ subject: MEMBER }).query(api.oauth.consent.getRequest, { requestId }),
    ).rejects.toThrow(ErrorMessage.NotAuthorized);
  });

  it("shows the request to the admin, and a denial sends access_denied", async () => {
    const t = await setup();
    const requestId = await startRequest(t, await registeredClient(t));
    const admin = t.withIdentity({ subject: ADMIN });
    expect(await admin.query(api.oauth.consent.getRequest, { requestId })).toMatchObject({
      requestId,
      clientName: "Claude",
      redirectHost: "claude.ai",
      loopback: false,
    });
    const redirect = new URL(await admin.mutation(api.oauth.consent.deny, { requestId }));
    expect(redirect.searchParams.get("error")).toBe("access_denied");
    expect(redirect.searchParams.get("state")).toBe("state-1");
    await expect(admin.action(api.oauth.consent.approve, { requestId })).rejects.toThrow(
      ErrorMessage.OAuthRequestNotFound,
    );
  });
});

describe("the consent page", () => {
  it("gives null for a malformed or unknown request ID", async () => {
    const t = await setup();
    const admin = t.withIdentity({ subject: ADMIN });
    expect(await admin.query(api.oauth.consent.getRequest, { requestId: "not-an-id" })).toBeNull();
    const requestId = await startRequest(t, await registeredClient(t));
    await t.run(async (ctx) => ctx.db.delete(requestId));
    expect(await admin.query(api.oauth.consent.getRequest, { requestId })).toBeNull();
  });

  it("gives null for an expired or approved request", async () => {
    const t = await setup();
    const admin = t.withIdentity({ subject: ADMIN });
    const clientId = await registeredClient(t);
    const expired = await startRequest(t, clientId);
    vi.advanceTimersByTime(OAUTH_CONFIG.requestTtlMs + 1);
    expect(await admin.query(api.oauth.consent.getRequest, { requestId: expired })).toBeNull();
    const approved = await startRequest(t, clientId);
    await admin.action(api.oauth.consent.approve, { requestId: approved });
    expect(await admin.query(api.oauth.consent.getRequest, { requestId: approved })).toBeNull();
  });

  it("marks a loopback redirect", async () => {
    const t = await setup();
    const loopback = "http://127.0.0.1/callback";
    const response = await register(t, [loopback]);
    const clientId = z.object({ client_id: z.string() }).parse(await response.json()).client_id;
    const requestId = await startRequest(t, clientId, { redirect_uri: "http://127.0.0.1:4711/callback" });
    expect(await t.withIdentity({ subject: ADMIN }).query(api.oauth.consent.getRequest, { requestId })).toMatchObject({
      redirectHost: "127.0.0.1:4711",
      loopback: true,
    });
  });
});

describe("connected clients", () => {
  it("lists the grants of the admin with the client name and redirect hosts", async () => {
    const t = await setup();
    await signedIn(t);
    const grants = await t.withIdentity({ subject: ADMIN }).query(api.oauth.consent.listGrants, {});
    expect(grants).toHaveLength(1);
    expect(grants[0]).toMatchObject({ clientName: "Claude", redirectHosts: ["claude.ai"], loopback: false });
  });

  it("stops the access token and the refresh token when the admin revokes a grant", async () => {
    const t = await setup();
    const { clientId, tokens } = await signedIn(t);
    const admin = t.withIdentity({ subject: ADMIN });
    const [grant] = await admin.query(api.oauth.consent.listGrants, {});
    if (!grant) throw new Error("no grant");
    await admin.mutation(api.oauth.consent.revokeGrant, { grantId: grant._id });
    expect(await admin.query(api.oauth.consent.listGrants, {})).toEqual([]);
    expect((await listTools(t, tokens.access_token)).status).toBe(401);
    const refreshed = await tokenRequest(t, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      client_id: clientId,
    });
    expect(await errorOf(refreshed)).toBe("invalid_grant");
    expect(await t.run(async (ctx) => await ctx.db.query("oauthTokens").collect())).toEqual([]);
  });

  it("does not show or revoke the grant of another user", async () => {
    const t = await setup();
    const { tokens } = await signedIn(t);
    const [grant] = await t.withIdentity({ subject: ADMIN }).query(api.oauth.consent.listGrants, {});
    if (!grant) throw new Error("no grant");
    const other = t.withIdentity({ subject: OTHER_ADMIN });
    expect(await other.query(api.oauth.consent.listGrants, {})).toEqual([]);
    await expect(other.mutation(api.oauth.consent.revokeGrant, { grantId: grant._id })).rejects.toThrow(
      ErrorMessage.OAuthGrantNotFound,
    );
    expect((await listTools(t, tokens.access_token)).status).toBe(200);
  });

  it("gives the token of each admin only that admin's grant", async () => {
    const t = await setup();
    await signedIn(t, ADMIN);
    await signedIn(t, OTHER_ADMIN);
    const mine = await t.withIdentity({ subject: ADMIN }).query(api.oauth.consent.listGrants, {});
    const theirs = await t.withIdentity({ subject: OTHER_ADMIN }).query(api.oauth.consent.listGrants, {});
    expect(mine).toHaveLength(1);
    expect(theirs).toHaveLength(1);
    expect(mine[0]?._id).not.toBe(theirs[0]?._id);
  });

  it("lets only an admin list or revoke grants", async () => {
    const t = await setup();
    await signedIn(t);
    const [grant] = await t.withIdentity({ subject: ADMIN }).query(api.oauth.consent.listGrants, {});
    if (!grant) throw new Error("no grant");
    await expect(t.query(api.oauth.consent.listGrants, {})).rejects.toThrow(ErrorMessage.NotAuthenticated);
    const member = t.withIdentity({ subject: MEMBER });
    await expect(member.query(api.oauth.consent.listGrants, {})).rejects.toThrow(ErrorMessage.NotAuthorized);
    await expect(member.mutation(api.oauth.consent.revokeGrant, { grantId: grant._id })).rejects.toThrow(
      ErrorMessage.NotAuthorized,
    );
  });
});

describe("the token flow", () => {
  it("gives an access token that the MCP server accepts", async () => {
    const t = await setup();
    const { tokens } = await signedIn(t);
    expect(tokens.expires_in).toBe(3600);
    expect(tokens.scope).toBe("mcp");
    expect((await listTools(t, tokens.access_token)).status).toBe(200);
  });

  it("refuses a wrong code verifier, and then the code is gone", async () => {
    const t = await setup();
    const clientId = await registeredClient(t);
    const code = await approvedCode(t, clientId);
    const wrong = await exchange(t, clientId, code, "w".repeat(64));
    expect(await errorOf(wrong)).toBe("invalid_grant");
    expect(await errorOf(await exchange(t, clientId, code))).toBe("invalid_grant");
  });

  it("uses a code only once", async () => {
    const t = await setup();
    const clientId = await registeredClient(t);
    const code = await approvedCode(t, clientId);
    expect((await exchange(t, clientId, code)).status).toBe(200);
    expect(await errorOf(await exchange(t, clientId, code))).toBe("invalid_grant");
  });

  it("refuses an expired code", async () => {
    const t = await setup();
    const clientId = await registeredClient(t);
    const code = await approvedCode(t, clientId);
    vi.advanceTimersByTime(OAUTH_CONFIG.codeTtlMs + 1);
    expect(await errorOf(await exchange(t, clientId, code))).toBe("invalid_grant");
  });

  it("needs the redirect_uri of the authorization request", async () => {
    const t = await setup();
    const clientId = await registeredClient(t);
    const code = await approvedCode(t, clientId);
    const fields = { grant_type: "authorization_code", code, code_verifier: VERIFIER, client_id: clientId };
    expect(await errorOf(await tokenRequest(t, fields))).toBe("invalid_request");
    const wrong = await tokenRequest(t, { ...fields, redirect_uri: "http://localhost/callback" });
    expect(await errorOf(wrong)).toBe("invalid_grant");
  });

  it("refuses a code for another client", async () => {
    const t = await setup();
    const clientId = await registeredClient(t);
    const otherClientId = await registeredClient(t);
    const code = await approvedCode(t, clientId);
    expect(await errorOf(await exchange(t, otherClientId, code))).toBe("invalid_grant");
  });
});

describe("access tokens at /mcp", () => {
  it("shows the client name in the Archive for a Fact that the client archived", async () => {
    const t = await setup();
    const { tokens } = await signedIn(t);
    const admin = t.withIdentity({ subject: ADMIN });
    const id = await admin.mutation(api.facts.create, { type: "basic", front: "Q", back: "A", tags: ["general"] });

    const response = await t.fetch("/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${tokens.access_token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "archive_fact", arguments: { id, reason: "Old" } },
      }),
    });
    expect(response.status).toBe(200);

    const { page } = await admin.query(api.factArchive.list, { paginationOpts: { numItems: 50, cursor: null } });
    expect(page).toEqual([expect.objectContaining({ id, reason: "Old", archivedBy: "Claude" })]);
    const { fact, grant } = await t.run(async (ctx) => ({
      fact: await ctx.db.get(id),
      grant: await ctx.db.query("oauthGrants").first(),
    }));
    expect(fact?.archivedBy).toEqual({ kind: "oauthGrant", id: grant?._id, clientName: "Claude" });
  });

  it("refuses an expired access token", async () => {
    const t = await setup();
    const { tokens } = await signedIn(t);
    vi.advanceTimersByTime(OAUTH_CONFIG.accessTokenTtlMs + 1);
    const response = await listTools(t, tokens.access_token);
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
  });

  it("refuses a revoked grant", async () => {
    const t = await setup();
    const { tokens } = await signedIn(t);
    await t.run(async (ctx) => {
      for (const grant of await ctx.db.query("oauthGrants").collect()) await ctx.db.delete(grant._id);
    });
    expect((await listTools(t, tokens.access_token)).status).toBe(401);
  });

  it("refuses a token for another audience", async () => {
    const t = await setup();
    const { tokens } = await signedIn(t);
    await t.run(async (ctx) => {
      for (const grant of await ctx.db.query("oauthGrants").collect()) {
        await ctx.db.patch(grant._id, { resource: "https://other.convex.site/mcp" });
      }
    });
    const response = await listTools(t, tokens.access_token);
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
  });

  it("refuses a refresh token as an access token", async () => {
    const t = await setup();
    const { tokens } = await signedIn(t);
    expect((await listTools(t, tokens.refresh_token)).status).toBe(401);
  });

  it("refuses the token of a user who lost the admin Role", async () => {
    const t = await setup();
    const { tokens } = await signedIn(t);
    await t.run(async (ctx) => {
      for (const role of await ctx.db.query("userRoles").collect()) {
        if (role.userId === ADMIN) await ctx.db.patch(role._id, { role: Role.Member });
      }
    });
    expect((await listTools(t, tokens.access_token)).status).toBe(403);
  });
});

describe("refresh tokens", () => {
  async function refresh(t: Test, clientId: string, refreshToken: string): Promise<Response> {
    return await tokenRequest(t, { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId });
  }

  it("rotates the refresh token", async () => {
    const t = await setup();
    const { clientId, tokens } = await signedIn(t);
    vi.advanceTimersByTime(OAUTH_CONFIG.accessTokenTtlMs + 1);
    const response = await refresh(t, clientId, tokens.refresh_token);
    expect(response.status).toBe(200);
    const next = tokenSchema.parse(await response.json());
    expect(next.refresh_token).not.toBe(tokens.refresh_token);
    expect((await listTools(t, next.access_token)).status).toBe(200);
  });

  it("revokes the whole grant when an old refresh token comes back", async () => {
    const t = await setup();
    const { clientId, tokens } = await signedIn(t);
    const next = tokenSchema.parse(await (await refresh(t, clientId, tokens.refresh_token)).json());
    expect(await errorOf(await refresh(t, clientId, tokens.refresh_token))).toBe("invalid_grant");
    expect((await listTools(t, next.access_token)).status).toBe(401);
    expect(await errorOf(await refresh(t, clientId, next.refresh_token))).toBe("invalid_grant");
  });

  it("refuses an expired refresh token", async () => {
    const t = await setup();
    const { clientId, tokens } = await signedIn(t);
    vi.advanceTimersByTime(OAUTH_CONFIG.refreshTokenTtlMs + 1);
    expect(await errorOf(await refresh(t, clientId, tokens.refresh_token))).toBe("invalid_grant");
  });

  it("refuses a refresh token of another client", async () => {
    const t = await setup();
    const { tokens } = await signedIn(t);
    const otherClientId = await registeredClient(t);
    expect(await errorOf(await refresh(t, otherClientId, tokens.refresh_token))).toBe("invalid_grant");
  });
});

describe("cleanup", () => {
  it("deletes expired requests, tokens and dead grants", async () => {
    const t = await setup();
    await startRequest(t, await registeredClient(t));
    await signedIn(t);
    vi.advanceTimersByTime(OAUTH_CONFIG.refreshTokenTtlMs + 1);
    await t.mutation(internal.oauth.store.cleanup, {});
    const left = await t.run(async (ctx) => ({
      requests: (await ctx.db.query("oauthRequests").collect()).length,
      tokens: (await ctx.db.query("oauthTokens").collect()).length,
      grants: (await ctx.db.query("oauthGrants").collect()).length,
    }));
    expect(left).toEqual({ requests: 0, tokens: 0, grants: 0 });
  });
});
