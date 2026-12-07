import { describe, expect, it } from "vitest";
import { MAX_TAG_LENGTH, mergeTagList, parseTagNames, tagKey, TagError } from "./tag";

describe("parseTagNames", () => {
  it("cleans spaces and control characters and keeps the order", () => {
    expect(parseTagNames(["  AI  agents ", "rag\u0000search"])).toEqual([
      "AI agents",
      "rag search",
    ]);
  });

  it("refuses zero Tags and an empty Tag", () => {
    expect(() => parseTagNames([])).toThrow(TagError.TooFewTags);
    expect(() => parseTagNames(["ok", "  "])).toThrow(TagError.TooFewTags);
  });

  it("refuses more than five Tags", () => {
    expect(() => parseTagNames(["a", "b", "c", "d", "e", "f"])).toThrow(
      TagError.TooManyTags
    );
  });

  it("refuses a repeated Tag, also with a different case", () => {
    expect(() => parseTagNames(["rag", "RAG"])).toThrow(TagError.RepeatedTag);
  });

  it("refuses a long Tag", () => {
    expect(() => parseTagNames(["x".repeat(MAX_TAG_LENGTH + 1)])).toThrow(
      TagError.TagTooLong
    );
  });
});

describe("tagKey", () => {
  it("ignores the case and extra spaces", () => {
    expect(tagKey(" Distributed  Systems ")).toBe("distributed systems");
  });
});

describe("mergeTagList", () => {
  it("puts the new Tag in the place of the old Tag", () => {
    expect(mergeTagList(["a", "b", "c"], "b", "x")).toEqual(["a", "x", "c"]);
  });

  it("keeps the new Tag at the better position when the list has the two Tags", () => {
    expect(mergeTagList(["a", "from", "into"], "from", "into")).toEqual(["a", "into"]);
    expect(mergeTagList(["into", "a", "from"], "from", "into")).toEqual(["into", "a"]);
  });
});
