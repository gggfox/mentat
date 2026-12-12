import { describe, expect, it } from "vitest";
import { DocumentKind } from "./document";
import { blockedPlatform, detectLinkKind, isAudioLink, isMediaLink, parseYoutubeLink, usesMediaJob } from "./linkKind";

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

describe("audio and media links", () => {
  it.each([
    "https://example.com/show/ep1.mp3",
    "https://cdn.example.com/a/ep1.M4A?token=1",
    "https://podcasts.apple.com/us/podcast/x/id1?i=2",
    "https://anchor.fm/show/episodes/x",
    "https://soundcloud.com/a/b",
  ])("finds the audio link %s", (link) => {
    expect(isAudioLink(link)).toBe(true);
    expect(detectLinkKind(link)).toBe(DocumentKind.Audio);
  });

  it.each(["https://example.com/post", "https://example.com/ep.mp3.html", "ftp://example.com/a.mp3", "not a link"])(
    "does not find an audio link in %s",
    (link) => {
      expect(isAudioLink(link)).toBe(false);
    },
  );

  it("sends TikTok, Instagram, Facebook and audio links to the worker, and not LinkedIn", () => {
    expect(isMediaLink("https://www.tiktok.com/@a/video/1")).toBe(true);
    expect(isMediaLink("https://www.instagram.com/reel/abc/")).toBe(true);
    expect(isMediaLink("https://fb.watch/abc")).toBe(true);
    expect(isMediaLink("https://example.com/ep.mp3")).toBe(true);
    expect(isMediaLink("https://www.linkedin.com/posts/x")).toBe(false);
    expect(isMediaLink("https://example.com/post")).toBe(false);
  });

  it("uses a job for the audio kind and for a blocked link that the worker serves", () => {
    expect(usesMediaJob(DocumentKind.Audio, "https://example.com/ep.mp3")).toBe(true);
    expect(usesMediaJob(DocumentKind.BlockedLink, "https://www.tiktok.com/@a/video/1")).toBe(true);
    expect(usesMediaJob(DocumentKind.BlockedLink, "https://www.linkedin.com/posts/x")).toBe(false);
    expect(usesMediaJob(DocumentKind.WebPage, "https://example.com/post")).toBe(false);
  });
});
