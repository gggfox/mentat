export type ConvexOrigins = { client: string | null; site: string | null };

const FALLBACK_CLIENT = "*.convex.cloud";
const FALLBACK_SITE = "*.convex.site";

function httpsHost(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.host : null;
  } catch {
    return null;
  }
}

export function convexOrigins(env: { VITE_CONVEX_URL?: string; VITE_CONVEX_SITE_URL?: string }): ConvexOrigins {
  return { client: httpsHost(env.VITE_CONVEX_URL), site: httpsHost(env.VITE_CONVEX_SITE_URL) };
}

export function analyticsOrigins(host: string | null | undefined): string[] {
  const origin = host ? httpsHost(host) : null;
  if (!origin) return [];
  const assets = /^(us|eu)\.i\.posthog\.com$/.exec(origin);
  return assets ? [`https://${origin}`, `https://${assets[1]}-assets.i.posthog.com`] : [`https://${origin}`];
}

export function generateNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

export function buildCsp(origins: ConvexOrigins, nonce: string, analytics: readonly string[] = []): string {
  const client = origins.client ?? FALLBACK_CLIENT;
  const site = origins.site ?? FALLBACK_SITE;
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", `'nonce-${nonce}'`]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["font-src", ["'self'", "data:"]],
    ["img-src", ["'self'", "data:", "blob:", "https:"]],
    ["media-src", ["'self'", "blob:", `https://${client}`, `https://${site}`]],
    ["connect-src", ["'self'", `https://${client}`, `wss://${client}`, `https://${site}`, ...analytics]],
    ["worker-src", ["'self'", "blob:"]],
    ["manifest-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  return directives.map(([name, values]) => [name, ...values].join(" ")).join("; ");
}

export function buildSecurityHeaders(
  origins: ConvexOrigins,
  nonce: string,
  analytics: readonly string[] = [],
): Record<string, string> {
  return {
    "Content-Security-Policy": buildCsp(origins, nonce, analytics),
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  };
}

const nonces = new WeakMap<Request, string>();

export function rememberNonce(request: Request, nonce: string): void {
  nonces.set(request, nonce);
}

export function requestNonce(request: Request): string | undefined {
  return nonces.get(request);
}
