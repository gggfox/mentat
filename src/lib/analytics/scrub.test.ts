import { describe, expect, it } from "vitest";
import { SCRUB_LIMITS, scrubProperties, scrubText } from "./scrub";

const DOCUMENT_TEXT = "The quarterly plan says ".repeat(100);

describe("scrubText", () => {
  it("removes email addresses", () => {
    expect(scrubText("No user owner.name+tag@example.co.uk here")).toBe("No user [email] here");
  });

  it("removes access tokens, bearer tokens and JWTs", () => {
    const text = "mentat_AbC123-_xyz Bearer abc.def eyJhbGciOi.eyJzdWIiOi.c2ln";
    expect(scrubText(text)).toBe("[token] Bearer [token] [token]");
  });

  it("removes long hex and random values", () => {
    expect(scrubText(`hash ${"a1".repeat(16)}`)).toBe("hash [redacted]");
    expect(scrubText(`id ${"Zq9_".repeat(10)}`)).toBe("id [redacted]");
  });

  it("removes the query and the hash of each link", () => {
    expect(scrubText("at https://mentat.gggfox.com/reset-password?token=secret#x end")).toBe(
      "at https://mentat.gggfox.com/reset-password end",
    );
  });

  it("removes a fragment that has quotes, brackets or a second link", () => {
    const link = 'https://mentat.gggfox.com/bookmarks/add#url=https://bank.example/a(1)&title=It\'s+(my)+<b>"secret"';
    expect(scrubText(link)).toBe("https://mentat.gggfox.com/bookmarks/add");
    expect(scrubText(`at ${link} end`)).toBe("at https://mentat.gggfox.com/bookmarks/add end");
  });

  it("cuts long text, such as Document text in an error message", () => {
    expect(scrubText(DOCUMENT_TEXT)).toHaveLength(SCRUB_LIMITS.stringLength);
  });
});

describe("scrubProperties", () => {
  const event = scrubProperties({
    token: "phc_projectKeyThatIsLongerThanThirtyTwoChars",
    distinct_id: "0193b8f2-6d1e-7a3c-9f00-1a2b3c4d5e6f",
    $current_url: "https://mentat.gggfox.com/library?q=owner@example.com",
    $title: "My private Document",
    $set_once: { $initial_referrer: "https://mail.example.com/?u=owner@example.com" },
    $exception_list: [
      {
        type: "Error",
        value: `Save failed for owner@example.com: ${DOCUMENT_TEXT}`,
        stacktrace: { frames: [{ filename: "https://mentat.gggfox.com/assets/index-Ab12.js?v=mentat_secret" }] },
      },
    ],
  });
  const json = JSON.stringify(event);

  it("keeps the SDK keys that PostHog needs", () => {
    expect(event["token"]).toBe("phc_projectKeyThatIsLongerThanThirtyTwoChars");
    expect(event["distinct_id"]).toBe("0193b8f2-6d1e-7a3c-9f00-1a2b3c4d5e6f");
    expect(event["$current_url"]).toBe("https://mentat.gggfox.com/library");
  });

  it("holds no email address, token or page title", () => {
    expect(json).not.toMatch(/@example\.com/);
    expect(json).not.toContain("mentat_secret");
    expect(json).not.toContain("My private Document");
    expect(event).not.toHaveProperty("$set_once");
  });

  it("cuts the Document text in an exception", () => {
    expect(json).toContain("Save failed for [email]");
    expect(json.length).toBeLessThan(DOCUMENT_TEXT.length);
  });

  it("stops at the depth limit", () => {
    let deep: Record<string, unknown> = { leaf: "x" };
    for (let level = 0; level < SCRUB_LIMITS.depth + 2; level++) deep = { next: deep };
    expect(JSON.stringify(scrubProperties(deep))).toContain("[depth]");
  });
});
