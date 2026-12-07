import { describe, expect, it } from "vitest";
import { DocumentKind } from "./document";
import { blockedPlatform, detectLinkKind, parseYoutubeLink } from "./linkKind";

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
    expect(detectLinkKind("https://www.tiktok.com/@a/video/1")).toBe(DocumentKind.BlockedLink);
  });
});

describe("blockedPlatform", () => {
  it.each([
    ["https://www.tiktok.com/@user/video/1", "tiktok"],
    ["https://vm.tiktok.com/abc", "tiktok"],
    ["https://www.instagram.com/p/abc/", "instagram"],
    ["https://instagr.am/p/abc", "instagram"],
    ["https://m.facebook.com/story.php?id=1", "facebook"],
    ["https://fb.watch/abc", "facebook"],
    ["https://www.linkedin.com/posts/x", "linkedin"],
    ["https://lnkd.in/abc", "linkedin"],
    ["HTTPS://WWW.LINKEDIN.COM/in/x", "linkedin"],
  ])("detects %s", (link, platform) => {
    expect(blockedPlatform(link)).toBe(platform);
  });

  it.each([
    "https://example.com/tiktok.com",
    "https://nottiktok.com/a",
    "https://tiktok.com.evil.example/a",
    "https://example.com/?u=https://facebook.com",
    "ftp://tiktok.com/a",
    "not a link",
  ])("ignores %s", (link) => {
    expect(blockedPlatform(link)).toBeNull();
  });
});
