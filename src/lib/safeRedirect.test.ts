import { describe, expect, it } from "vitest";
import { consentPath, safeRedirectPath } from "./safeRedirect";

describe("safeRedirectPath", () => {
  it("keeps a path in the app with its query", () => {
    expect(safeRedirectPath("/oauth/consent?request=abc")).toBe("/oauth/consent?request=abc");
    expect(safeRedirectPath("/profile")).toBe("/profile");
  });

  it.each([
    undefined,
    42,
    "",
    "https://evil.example/",
    "//evil.example/path",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "profile",
  ])("sends %s to the home page", (value) => {
    expect(safeRedirectPath(value)).toBe("/");
  });

  it("drops a fragment", () => {
    expect(safeRedirectPath("/profile#top")).toBe("/profile");
  });
});

describe("consentPath", () => {
  it("encodes the request ID", () => {
    expect(consentPath("a&b")).toBe("/oauth/consent?request=a%26b");
    expect(safeRedirectPath(consentPath("abc"))).toBe("/oauth/consent?request=abc");
  });
});
