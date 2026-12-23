export const OAUTH_CONFIG = {
  scope: "mcp",
  mcpPath: "/mcp",
  claudeCallback: "https://claude.ai/api/mcp/auth_callback",
  accessTokenTtlMs: 60 * 60 * 1000,
  refreshTokenTtlMs: 30 * 24 * 60 * 60 * 1000,
  rotatedRefreshTokenTtlMs: 24 * 60 * 60 * 1000,
  requestTtlMs: 10 * 60 * 1000,
  codeTtlMs: 60 * 1000,
  maxClients: 50,
  maxOpenRequests: 20,
  maxGrantsPerUser: 10,
  maxRedirectUris: 5,
  maxClientNameLength: 100,
  maxStateLength: 500,
  maxRedirectUriLength: 500,
  cleanupBatch: 200,
  lastUsedWriteIntervalMs: 60_000,
} as const;

export const UNKNOWN_CLIENT_NAME = "Unknown client";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const PKCE_VALUE = /^[A-Za-z0-9\-._~]{43,128}$/;
const S256_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

function trimSlash(path: string): string {
  return path.endsWith("/") ? path.slice(0, -1) : path;
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export function siteOrigin(siteUrl: string): string {
  return trimSlash(siteUrl);
}

export function mcpResource(siteUrl: string): string {
  return siteOrigin(siteUrl) + OAUTH_CONFIG.mcpPath;
}

export function resourceMetadataUrl(siteUrl: string): string {
  return `${siteOrigin(siteUrl)}/.well-known/oauth-protected-resource${OAUTH_CONFIG.mcpPath}`;
}

export function sameResource(given: string, canonical: string): boolean {
  const a = parseUrl(given);
  const b = parseUrl(canonical);
  if (!a || !b || a.hash || a.search) return false;
  const key = (url: URL) => `${url.protocol}//${url.host}${trimSlash(url.pathname)}`;
  return key(a) === key(b);
}

function isLoopback(url: URL): boolean {
  return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);
}

export function isAllowedRedirectUri(value: string): boolean {
  if (value.length > OAUTH_CONFIG.maxRedirectUriLength) return false;
  if (value === OAUTH_CONFIG.claudeCallback) return true;
  const url = parseUrl(value);
  return url !== null && isLoopback(url) && !url.hash && !url.username && !url.password;
}

export function isLoopbackRedirect(value: string): boolean {
  const url = parseUrl(value);
  return url !== null && isLoopback(url);
}

export function redirectMatches(registered: string, given: string): boolean {
  if (registered === given) return true;
  const a = parseUrl(registered);
  const b = parseUrl(given);
  if (!a || !b || !isLoopback(a) || !isLoopback(b)) return false;
  return a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search && !b.hash;
}

export function isS256Challenge(value: string): boolean {
  return S256_CHALLENGE.test(value);
}

export function isCodeVerifier(value: string): boolean {
  return PKCE_VALUE.test(value);
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export async function s256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export type OAuthTokenKind = "access" | "refresh" | "code" | "client";

const TOKEN_MARKER: Record<OAuthTokenKind, string> = {
  access: "mentat_oat_",
  refresh: "mentat_ort_",
  code: "mentat_oac_",
  client: "mentat_client_",
};

export function randomToken(kind: OAuthTokenKind): string {
  return TOKEN_MARKER[kind] + base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export function protectedResourceMetadata(siteUrl: string) {
  return {
    resource: mcpResource(siteUrl),
    authorization_servers: [siteOrigin(siteUrl)],
    scopes_supported: [OAUTH_CONFIG.scope],
    bearer_methods_supported: ["header"],
    resource_name: "Mentat",
  };
}

export function authorizationServerMetadata(siteUrl: string) {
  const origin = siteOrigin(siteUrl);
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [OAUTH_CONFIG.scope],
  };
}

export function bearerChallenge(siteUrl: string, error?: "invalid_token"): string {
  const parts = [`resource_metadata="${resourceMetadataUrl(siteUrl)}"`, `scope="${OAUTH_CONFIG.scope}"`];
  if (error) parts.push(`error="${error}"`);
  return `Bearer ${parts.join(", ")}`;
}

export function withQuery(base: string, params: Record<string, string | undefined>): string {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.toString();
}
