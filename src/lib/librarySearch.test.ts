import { describe, expect, it, vi } from "vitest";
import { MAX_SEARCH_QUESTION_LENGTH, runSearch, SEARCH_RESULT_LIMIT, type SearchHit } from "./librarySearch";

function result(n: number): SearchHit {
  return {
    chunkId: `c${n}`,
    documentId: `d${n}`,
    documentTitle: `Title ${n}`,
    url: `https://example.com/${n}`,
    sectionId: "section1",
    location: "Intro",
    sectionHeading: "Intro",
    text: "text",
    score: 0.5,
    matchedBy: "meaning",
  };
}

describe("runSearch", () => {
  it("does not call the action for a blank question", async () => {
    const search = vi.fn();
    expect(await runSearch(search, "   ")).toEqual({ status: "idle" });
    expect(search).not.toHaveBeenCalled();
  });

  it("sends the trimmed question and the limit", async () => {
    const search = vi.fn().mockResolvedValue([result(1)]);
    const state = await runSearch(search, "  rust  ");
    expect(search).toHaveBeenCalledWith({ question: "rust", limit: SEARCH_RESULT_LIMIT });
    expect(state).toEqual({ status: "results", question: "rust", results: [result(1)] });
  });

  it("cuts a long question", async () => {
    const search = vi.fn().mockResolvedValue([]);
    await runSearch(search, "a".repeat(MAX_SEARCH_QUESTION_LENGTH + 50));
    expect(search.mock.calls[0]?.[0].question).toHaveLength(MAX_SEARCH_QUESTION_LENGTH);
  });

  it("returns the empty state when nothing matches", async () => {
    const search = vi.fn().mockResolvedValue([]);
    expect(await runSearch(search, "zzz")).toEqual({ status: "empty", question: "zzz" });
  });

  it("limits the number of results", async () => {
    const many = Array.from({ length: SEARCH_RESULT_LIMIT + 5 }, (_, i) => result(i));
    const state = await runSearch(vi.fn().mockResolvedValue(many), "q");
    expect(state.status === "results" && state.results).toHaveLength(SEARCH_RESULT_LIMIT);
  });

  it("returns the error state with a clean message", async () => {
    const search = vi.fn().mockRejectedValue(new Error("Uncaught Error: Not an admin\n at x"));
    expect(await runSearch(search, "q")).toEqual({ status: "error", message: "Not an admin" });
  });
});
