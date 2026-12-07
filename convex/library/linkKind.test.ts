import { describe, expect, it } from "vitest";
import { DocumentKind } from "./document";
import { detectLinkKind, parseYoutubeLink } from "./linkKind";

const ID = "jNQXAC9IVRw";

describe("parseYoutubeLink", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=30s&list=abc`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}?si=xyz`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube.com/live/${ID}?feature=share`,
  ])("finds the video ID in %s", (link) => {
    expect(parseYoutubeLink(link)).toEqual({ videoId: ID });
  });

  it.each([
    "https://example.com/watch?v=jNQXAC9IVRw",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/@channel",
    "https://www.youtube.com/playlist?list=PL123",
    "https://notyoutube.com/watch?v=jNQXAC9IVRw",
    "ftp://youtu.be/jNQXAC9IVRw",
    "not a link",
  ])("returns null for %s", (link) => {
    expect(parseYoutubeLink(link)).toBeNull();
  });
});

describe("detectLinkKind", () => {
  it("gives the YouTube kind to a video link and the web page kind to other links", () => {
    expect(detectLinkKind(`https://youtu.be/${ID}`)).toBe(DocumentKind.YouTube);
    expect(detectLinkKind("https://example.com/post")).toBe(DocumentKind.WebPage);
  });
});
