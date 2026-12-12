import { describe, expect, it } from "vitest";
import {
  bearerChallenge,
  isAllowedRedirectUri,
  isCodeVerifier,
  isS256Challenge,
  redirectMatches,
  s256,
  sameResource,
} from "./protocol";

describe("PKCE", () => {
  it("matches the S256 example of RFC 7636 appendix B", async () => {
    expect(await s256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("accepts only verifiers of 43 to 128 unreserved characters", () => {
    expect(isCodeVerifier("a".repeat(43))).toBe(true);
    expect(isCodeVerifier("a".repeat(42))).toBe(false);
    expect(isCodeVerifier("a".repeat(129))).toBe(false);
    expect(isCodeVerifier(`${"a".repeat(43)}+`)).toBe(false);
  });

  it("accepts only a 43-character base64url challenge", () => {
    expect(isS256Challenge("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")).toBe(true);
    expect(isS256Challenge("plain-challenge")).toBe(false);
  });
});

describe("redirect URIs", () => {
  it("allows the claude.ai callback and loopback redirects only", () => {
    expect(isAllowedRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(isAllowedRedirectUri("http://localhost:3118/callback")).toBe(true);
    expect(isAllowedRedirectUri("http://127.0.0.1/callback")).toBe(true);
    expect(isAllowedRedirectUri("https://evil.example/callback")).toBe(false);
    expect(isAllowedRedirectUri("https://claude.ai/api/mcp/auth_callback/x")).toBe(false);
    expect(isAllowedRedirectUri("http://localhost.evil.example/callback")).toBe(false);
  });

  it("matches a loopback redirect on any port, and others exactly", () => {
    expect(redirectMatches("http://localhost/callback", "http://localhost:5555/callback")).toBe(true);
    expect(redirectMatches("http://localhost/callback", "http://127.0.0.1:5555/callback")).toBe(false);
    expect(redirectMatches("http://localhost/callback", "http://localhost:5555/other")).toBe(false);
    expect(redirectMatches("https://claude.ai/api/mcp/auth_callback", "https://claude.ai/api/mcp/auth_callback")).toBe(
      true,
    );
    expect(redirectMatches("https://claude.ai/api/mcp/auth_callback", "https://claude.ai/api/mcp/other")).toBe(false);
  });
});

describe("resources", () => {
  it("ignores the case of scheme and host and a trailing slash", () => {
    expect(sameResource("HTTPS://Test.Convex.Site/mcp/", "https://test.convex.site/mcp")).toBe(true);
    expect(sameResource("https://test.convex.site/other", "https://test.convex.site/mcp")).toBe(false);
    expect(sameResource("https://test.convex.site/mcp#x", "https://test.convex.site/mcp")).toBe(false);
    expect(sameResource("not a url", "https://test.convex.site/mcp")).toBe(false);
  });

  it("points the challenge at the protected resource metadata", () => {
    expect(bearerChallenge("https://test.convex.site/")).toBe(
      'Bearer resource_metadata="https://test.convex.site/.well-known/oauth-protected-resource/mcp", scope="mcp"',
    );
  });
});
