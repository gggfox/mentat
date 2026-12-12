import { z } from "zod";
import { internal } from "../_generated/api";
import { type ActionCtx, httpAction } from "../_generated/server";
import { hashAccessToken } from "../accessTokens";
import { convexEnv } from "../env";
import { enrich, outcomeOfStatus, withWideEvent } from "../wideEvent";
import {
  authorizationServerMetadata,
  isAllowedRedirectUri,
  isCodeVerifier,
  isS256Challenge,
  mcpResource,
  OAUTH_CONFIG,
  protectedResourceMetadata,
  randomToken,
  redirectMatches,
  s256,
  sameResource,
  withQuery,
} from "./protocol";
import type { TokenGrantResult } from "./store";

const NO_STORE = { "Cache-Control": "no-store", Pragma: "no-cache" };

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function oauthError(status: number, error: string, description?: string): Response {
  enrich({ oauth: { error } });
  return json(status, { error, ...(description ? { error_description: description } : {}) }, NO_STORE);
}

function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location, ...NO_STORE } });
}

function siteUrl(): string {
  return convexEnv("CONVEX_SITE_URL").CONVEX_SITE_URL;
}

function endpoint(name: string, handle: (ctx: ActionCtx, request: Request) => Promise<Response>) {
  return httpAction((ctx, request) =>
    withWideEvent(
      { kind: "http", function: `oauth:${name}` },
      async () => {
        enrich({ http: { method: request.method, route: new URL(request.url).pathname }, oauth: { endpoint: name } });
        const response = await handle(ctx, request);
        enrich({ http: { status_code: response.status } });
        return response;
      },
      (response) => outcomeOfStatus(response.status),
    ),
  );
}

export const protectedResource = endpoint("protected_resource", async () =>
  json(200, protectedResourceMetadata(siteUrl())),
);

export const authorizationServer = endpoint("authorization_server", async () =>
  json(200, authorizationServerMetadata(siteUrl())),
);

const registrationSchema = z.object({
  redirect_uris: z.array(z.string()).min(1).max(OAUTH_CONFIG.maxRedirectUris),
  client_name: z.string().optional(),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
});

const GRANT_TYPES = new Set(["authorization_code", "refresh_token"]);

export const register = endpoint("register", async (ctx, request) => {
  const parsed = registrationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return oauthError(400, "invalid_client_metadata");
  const body = parsed.data;
  if (!body.redirect_uris.every(isAllowedRedirectUri)) return oauthError(400, "invalid_redirect_uri");
  if (body.grant_types && !body.grant_types.every((grant) => GRANT_TYPES.has(grant))) {
    return oauthError(400, "invalid_client_metadata", "Only authorization_code and refresh_token are supported");
  }
  if (body.response_types && !body.response_types.every((type) => type === "code")) {
    return oauthError(400, "invalid_client_metadata", "Only the code response type is supported");
  }
  const clientId = randomToken("client");
  const name = (body.client_name ?? "").trim().slice(0, OAUTH_CONFIG.maxClientNameLength) || "Unnamed client";
  const stored = await ctx.runMutation(internal.oauth.store.registerClient, {
    clientId,
    name,
    redirectUris: body.redirect_uris,
  });
  if (!stored.ok) return oauthError(400, "invalid_client_metadata", "Too many clients");
  enrich({ oauth: { client_id: clientId } });
  return json(
    201,
    {
      client_id: clientId,
      client_name: name,
      redirect_uris: body.redirect_uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    NO_STORE,
  );
});

type AuthorizeParams = {
  responseType: string | null;
  clientId: string;
  redirectUri: string;
  state: string | undefined;
  codeChallenge: string | null;
  codeChallengeMethod: string | null;
  resource: string | null;
};

function authorizeParams(url: URL): AuthorizeParams {
  const get = (name: string) => url.searchParams.get(name);
  return {
    responseType: get("response_type"),
    clientId: get("client_id") ?? "",
    redirectUri: get("redirect_uri") ?? "",
    state: get("state") ?? undefined,
    codeChallenge: get("code_challenge"),
    codeChallengeMethod: get("code_challenge_method"),
    resource: get("resource"),
  };
}

function authorizeError(params: AuthorizeParams): string | null {
  if (params.responseType !== "code") return "unsupported_response_type";
  if (params.state !== undefined && params.state.length > OAUTH_CONFIG.maxStateLength) return "invalid_request";
  if (params.codeChallengeMethod !== "S256" || !params.codeChallenge || !isS256Challenge(params.codeChallenge)) {
    return "invalid_request";
  }
  if (params.resource !== null && !sameResource(params.resource, mcpResource(siteUrl()))) return "invalid_target";
  return null;
}

export const authorize = endpoint("authorize", async (ctx, request) => {
  const params = authorizeParams(new URL(request.url));
  enrich({ oauth: { client_id: params.clientId } });
  const client = params.clientId
    ? await ctx.runQuery(internal.oauth.store.getClient, { clientId: params.clientId })
    : null;
  if (!client) return oauthError(400, "invalid_client");
  if (!client.redirectUris.some((registered) => redirectMatches(registered, params.redirectUri))) {
    return oauthError(400, "invalid_request", "The redirect_uri is not registered");
  }
  const error = authorizeError(params);
  if (error) {
    enrich({ oauth: { error } });
    return redirect(withQuery(params.redirectUri, { error, state: params.state }));
  }
  const requestId = await ctx.runMutation(internal.oauth.store.createRequest, {
    clientId: client.clientId,
    redirectUri: params.redirectUri,
    ...(params.state === undefined ? {} : { state: params.state }),
    codeChallenge: params.codeChallenge ?? "",
    resource: mcpResource(siteUrl()),
  });
  if (!requestId) {
    enrich({ oauth: { error: "temporarily_unavailable" } });
    return redirect(withQuery(params.redirectUri, { error: "temporarily_unavailable", state: params.state }));
  }
  const consent = new URL("/oauth/consent", convexEnv("SITE_URL").SITE_URL);
  return redirect(withQuery(consent.toString(), { request: requestId }));
});

function resourceField(form: URLSearchParams): { resource?: string } {
  const resource = form.get("resource");
  return resource === null ? {} : { resource };
}

type IssuedTokens = { access: string; refresh: string; accessHash: string; refreshHash: string };

async function newTokens(): Promise<IssuedTokens> {
  const access = randomToken("access");
  const refresh = randomToken("refresh");
  return { access, refresh, accessHash: await hashAccessToken(access), refreshHash: await hashAccessToken(refresh) };
}

function tokenResponse(result: TokenGrantResult, tokens: IssuedTokens): Response {
  if (!result.ok) return oauthError(400, result.error);
  return json(
    200,
    {
      access_token: tokens.access,
      token_type: "Bearer",
      expires_in: OAUTH_CONFIG.accessTokenTtlMs / 1000,
      refresh_token: tokens.refresh,
      scope: result.scope,
    },
    NO_STORE,
  );
}

async function codeGrant(ctx: ActionCtx, form: URLSearchParams, clientId: string): Promise<Response> {
  const code = form.get("code");
  const verifier = form.get("code_verifier");
  if (!code || !verifier || !isCodeVerifier(verifier)) return oauthError(400, "invalid_request");
  const redirectUri = form.get("redirect_uri");
  const tokens = await newTokens();
  const result = await ctx.runMutation(internal.oauth.store.exchangeCode, {
    codeHash: await hashAccessToken(code),
    clientId,
    ...(redirectUri === null ? {} : { redirectUri }),
    verifierChallenge: await s256(verifier),
    ...resourceField(form),
    accessHash: tokens.accessHash,
    refreshHash: tokens.refreshHash,
  });
  return tokenResponse(result, tokens);
}

async function refreshGrant(ctx: ActionCtx, form: URLSearchParams, clientId: string): Promise<Response> {
  const refreshToken = form.get("refresh_token");
  if (!refreshToken) return oauthError(400, "invalid_request");
  const tokens = await newTokens();
  const result = await ctx.runMutation(internal.oauth.store.refresh, {
    refreshHash: await hashAccessToken(refreshToken),
    clientId,
    ...resourceField(form),
    newAccessHash: tokens.accessHash,
    newRefreshHash: tokens.refreshHash,
  });
  return tokenResponse(result, tokens);
}

export const token = endpoint("token", async (ctx, request) => {
  const form = new URLSearchParams(await request.text());
  const grantType = form.get("grant_type") ?? "";
  const clientId = form.get("client_id") ?? "";
  enrich({ oauth: { grant_type: grantType, client_id: clientId } });
  const client = clientId ? await ctx.runQuery(internal.oauth.store.getClient, { clientId }) : null;
  if (!client) return oauthError(401, "invalid_client");
  if (grantType === "authorization_code") return await codeGrant(ctx, form, clientId);
  if (grantType === "refresh_token") return await refreshGrant(ctx, form, clientId);
  return oauthError(400, "unsupported_grant_type");
});
