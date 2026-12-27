import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { BOOKMARK_LIMITS, BookmarkError } from "../../convex/bookmarks/rules";
import { ADD_PATH, barButtonCode, parseDraft } from "./bookmarkDraft";
import { safeRedirectPath } from "./safeRedirect";

const ORIGIN = "https://mentat.example";

function clickBarButton(page: { href: string; title: string }) {
  const open = vi.fn();
  const code = decodeURIComponent(barButtonCode(ORIGIN)).replace(/^javascript:/, "");
  const result: unknown = vm.runInNewContext(code, {
    window: { open },
    location: { href: page.href },
    document: { title: page.title },
    URLSearchParams,
  });
  const [address, target, features] = open.mock.calls[0] ?? [];
  return { result, address: new URL(String(address)), target, features: String(features).split(",") };
}

describe("the Save to Mentat button", () => {
  it("opens the add page in a small window that has no access to the site", () => {
    const { result, address, target, features } = clickBarButton({ href: "https://example.com/a", title: "A" });
    expect(address.origin + address.pathname).toBe(ORIGIN + ADD_PATH);
    expect(target).toBe("_blank");
    expect(features).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
    expect(result).toBeUndefined();
  });

  it("puts the link and the title in the fragment only, and keeps each character", () => {
    const page = {
      href: "https://example.com/a?x=1&y=%20z#part=2",
      title: `It's "a" & <b>b</b> #1 100% ñ 日本 (x)`,
    };
    const { address } = clickBarButton(page);
    expect(address.search).toBe("");
    expect(parseDraft(address.hash.slice(1))).toEqual({ url: page.href, title: page.title, problem: null });
  });
});

describe("parseDraft", () => {
  it.each(["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "ftp://example.com", "about:blank", "x"])(
    "refuses the link %s and keeps the title",
    (url) => {
      expect(parseDraft(new URLSearchParams({ url, title: "T" }).toString())).toEqual({
        url: "",
        title: "T",
        problem: BookmarkError.InvalidLink,
      });
    },
  );

  it("removes a password from the link and cuts a long title", () => {
    const draft = parseDraft(
      new URLSearchParams({ url: "https://me:secret@example.com/a", title: "t".repeat(2000) }).toString(),
    );
    expect(draft.url).toBe("https://example.com/a");
    expect(draft.title).toHaveLength(BOOKMARK_LIMITS.titleLength);
  });

  it.each(["", "%", "&&&", "nothing=1"])("reads the fragment %j as an empty form", (fragment) => {
    expect(parseDraft(fragment)).toEqual({ url: "", title: "", problem: null });
  });
});

describe("the return after the sign-in", () => {
  it("goes to the add page", () => {
    expect(safeRedirectPath(ADD_PATH)).toBe(ADD_PATH);
  });
});
