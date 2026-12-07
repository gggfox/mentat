import { describe, expect, it } from "vitest";
import { blockedPlatform } from "./linkKind";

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
