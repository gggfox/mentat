import { describe, expect, it } from "vitest";
import {
  buildCsp,
  buildSecurityHeaders,
  convexOrigins,
  generateNonce,
  rememberNonce,
  requestNonce,
} from "@/lib/securityHeaders";

const origins = convexOrigins({
  VITE_CONVEX_URL: "https://app.convex.cloud",
  VITE_CONVEX_SITE_URL: "https://app.convex.site",
});
const headers = buildSecurityHeaders(origins, "abc");

describe("security headers", () => {
  it("sends HSTS", () => {
    expect(headers["Strict-Transport-Security"]).toBe("max-age=31536000; includeSubDomains");
  });

  it("sends nosniff", () => {
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
  });

  it("denies framing", () => {
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
  });

  it("sends a referrer policy", () => {
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("turns off powerful features", () => {
    expect(headers["Permissions-Policy"]).toContain("camera=()");
    expect(headers["Permissions-Policy"]).toContain("microphone=()");
  });

  it("sets the opener policy", () => {
    expect(headers["Cross-Origin-Opener-Policy"]).toBe("same-origin-allow-popups");
  });

  it("enforces the CSP and does not use report-only", () => {
    expect(headers["Content-Security-Policy"]).toBeDefined();
    expect(headers).not.toHaveProperty("Content-Security-Policy-Report-Only");
  });
});

describe("Content-Security-Policy", () => {
  it("allows only the nonce for scripts", () => {
    const csp = buildCsp(origins, "abc");
    expect(csp).toContain("script-src 'self' 'nonce-abc'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("object-src 'none'");
  });

  it("allows the Convex origins", () => {
    const csp = buildCsp(origins, "abc");
    expect(csp).toContain("connect-src 'self' https://app.convex.cloud wss://app.convex.cloud https://app.convex.site");
  });

  it("falls back to the Convex wildcards without a URL", () => {
    expect(buildCsp(convexOrigins({}), "abc")).toContain("wss://*.convex.cloud");
  });

  it("ignores a URL that is not https", () => {
    expect(convexOrigins({ VITE_CONVEX_URL: "http://localhost:3210" }).client).toBeNull();
  });
});

describe("nonce", () => {
  it("is different for each call", () => {
    expect(generateNonce()).not.toBe(generateNonce());
  });

  it("is kept for the request", () => {
    const request = new Request("https://example.com");
    rememberNonce(request, "n1");
    expect(requestNonce(request)).toBe("n1");
    expect(requestNonce(new Request("https://example.com"))).toBeUndefined();
  });
});
