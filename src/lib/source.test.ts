import { describe, expect, it } from "vitest";
import { SourceKind } from "../../convex/review/source";
import { daysLeft } from "./archive";
import { EMPTY_SOURCE_DRAFT, fromSourceDraft, isSourceDraftComplete, parseSourceKind, toSourceDraft } from "./source";

describe("Source drafts", () => {
  it("has no Source without a kind", () => {
    expect(fromSourceDraft({ ...EMPTY_SOURCE_DRAFT, title: "Ignored" })).toBeUndefined();
    expect(isSourceDraftComplete(EMPTY_SOURCE_DRAFT)).toBe(true);
  });

  it("drops empty optional fields", () => {
    const draft = { kind: SourceKind.Book, title: "AI Engineering", url: " ", location: "" };
    expect(fromSourceDraft(draft)).toEqual({ kind: SourceKind.Book, title: "AI Engineering" });
  });

  it("needs a link for a website and a YouTube video", () => {
    const draft = { kind: SourceKind.YouTube, title: "A talk", url: "", location: "" };
    expect(isSourceDraftComplete(draft)).toBe(false);
    expect(isSourceDraftComplete({ ...draft, url: "https://youtu.be/x" })).toBe(true);
  });

  it("reads back a Source", () => {
    const source = { kind: SourceKind.Website, title: "Blog", url: "https://a.b", location: "Intro" };
    expect(fromSourceDraft(toSourceDraft(source))).toEqual(source);
  });

  it("parses only known kinds", () => {
    expect(parseSourceKind("book")).toBe(SourceKind.Book);
    expect(parseSourceKind("film")).toBe("");
  });
});

describe("daysLeft", () => {
  const day = 24 * 60 * 60 * 1000;
  it("counts whole days up and stops at 0", () => {
    expect(daysLeft(10 * day, 0)).toBe(10);
    expect(daysLeft(10 * day, 9.5 * day)).toBe(1);
    expect(daysLeft(10 * day, 11 * day)).toBe(0);
  });
});
