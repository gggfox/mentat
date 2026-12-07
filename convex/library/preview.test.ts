// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPreview, parsePreview, previewText } from "./preview";

const HTML = `<html><head><title>Fallback</title>
<meta property="og:title" content="  A  video ">
<meta property="og:description" content="About cats">
<meta property="og:image" content="/pic.jpg"></head><body></body></html>`;

function htmlResponse(body: string, url = "https://www.tiktok.com/@a/video/1") {
  const response = new Response(body, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
  Object.defineProperty(response, "url", { value: url });
  return response;
}

afterEach(() => vi.unstubAllGlobals());

describe("parsePreview", () => {
  it("reads the Open Graph tags and makes the picture link absolute", () => {
    expect(parsePreview(HTML, "https://www.tiktok.com/a")).toEqual({
      title: "A video",
      description: "About cats",
      image: "https://www.tiktok.com/pic.jpg",
    });
  });

  it("falls back to the title tag and drops a picture that is not http", () => {
    const html = `<title>Only title</title><meta property="og:image" content="javascript:x">`;
    expect(parsePreview(html, "https://a.example")).toEqual({
      title: "Only title",
      description: undefined,
      image: undefined,
    });
  });
});

describe("fetchPreview", () => {
  it("returns the preview with a timeout signal", async () => {
    const fetchMock = vi.fn().mockResolvedValue(htmlResponse(HTML));
    vi.stubGlobal("fetch", fetchMock);

    const preview = await fetchPreview("https://www.tiktok.com/@a/video/1");

    expect(preview?.title).toBe("A video");
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it("returns null when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    expect(await fetchPreview("https://www.tiktok.com/a")).toBeNull();
  });

  it("returns null for an HTTP error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 429 })));
    expect(await fetchPreview("https://www.tiktok.com/a")).toBeNull();
  });

  it("returns null when a redirect leaves the platform", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(htmlResponse(HTML, "https://evil.example/x"))
    );
    expect(await fetchPreview("https://www.tiktok.com/a")).toBeNull();
  });

  it("stops reading at the size limit", async () => {
    const big = `<meta property="og:title" content="Early">${"x".repeat(2 * 1024 * 1024)}`;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(htmlResponse(big)));
    const preview = await fetchPreview("https://www.tiktok.com/a");
    expect(preview?.title).toBe("Early");
  });
});

describe("previewText", () => {
  it("joins the note and the preview data", () => {
    expect(
      previewText("Why I save", { title: "T", description: "D", image: "https://i/x.jpg" })
    ).toBe("Why I save\n\nTitle: T\n\nDescription: D\n\nPicture: https://i/x.jpg");
  });

  it("returns the note alone when the preview is missing", () => {
    expect(previewText("Why I save", null)).toBe("Why I save");
  });
});
