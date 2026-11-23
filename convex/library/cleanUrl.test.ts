import { describe, expect, it } from "vitest";
import { cleanUrl } from "./cleanUrl";

describe("cleanUrl", () => {
  it("removes tracking parameters", () => {
    expect(
      cleanUrl(
        "https://example.com/post?utm_source=x&utm_medium=y&fbclid=abc&id=7"
      )
    ).toBe("https://example.com/post?id=7");
  });

  it("removes the fragment, the default port, and the trailing slash", () => {
    expect(cleanUrl("https://Example.com:443/a/b/#top")).toBe(
      "https://example.com/a/b"
    );
  });

  it("keeps the root path", () => {
    expect(cleanUrl("https://example.com/?gclid=1")).toBe(
      "https://example.com/"
    );
  });

  it("sorts the query parameters, so two orders give one link", () => {
    expect(cleanUrl("https://example.com/s?b=2&a=1")).toBe(
      cleanUrl("https://example.com/s?a=1&b=2")
    );
  });

  it("keeps parameters that change the page", () => {
    expect(cleanUrl("https://www.youtube.com/watch?v=abc&si=track")).toBe(
      "https://www.youtube.com/watch?v=abc"
    );
  });

  it("removes spaces around the link", () => {
    expect(cleanUrl("  https://example.com/a  ")).toBe("https://example.com/a");
  });

  it.each(["not a link", "ftp://example.com/file", "javascript:alert(1)", ""])(
    "refuses %j",
    (input) => {
      expect(cleanUrl(input)).toBeNull();
    }
  );
});
