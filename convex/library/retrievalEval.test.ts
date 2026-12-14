import { describe, expect, it } from "vitest";
import { rankOfDocument, summarizeRetrievalEval } from "./retrievalEval";

describe("rankOfDocument", () => {
  it("counts from 1 and returns null when the Document is absent", () => {
    expect(rankOfDocument(["a", "b", "c"], "a")).toBe(1);
    expect(rankOfDocument(["a", "b", "c"], "c")).toBe(3);
    expect(rankOfDocument(["a", "b"], "z")).toBeNull();
  });

  it("uses the first Chunk of the Document", () => {
    expect(rankOfDocument(["a", "b", "b"], "b")).toBe(2);
  });
});

describe("summarizeRetrievalEval", () => {
  const base = { question: "q", expectedUrl: "https://example.com/a" };

  it("calculates the hit rate and the mean reciprocal rank", () => {
    const summary = summarizeRetrievalEval([
      { ...base, rank: 1, failed: false },
      { ...base, rank: 2, failed: false },
      { ...base, rank: null, failed: false },
      { ...base, rank: 4, failed: false },
    ]);
    expect(summary).toMatchObject({ questionCount: 4, failedCount: 0, hitCount: 3, hitRate: 0.75 });
    expect(summary.meanReciprocalRank).toBeCloseTo((1 + 0.5 + 0 + 0.25) / 4);
  });

  it("counts a failed question as a miss", () => {
    const summary = summarizeRetrievalEval([
      { ...base, rank: 1, failed: false },
      { ...base, rank: null, failed: true },
    ]);
    expect(summary).toMatchObject({ questionCount: 2, failedCount: 1, hitRate: 0.5, meanReciprocalRank: 0.5 });
  });

  it("returns zeros for no questions", () => {
    expect(summarizeRetrievalEval([])).toEqual({
      questionCount: 0,
      failedCount: 0,
      hitCount: 0,
      hitRate: 0,
      meanReciprocalRank: 0,
    });
  });
});
