import { describe, expect, it } from "vitest";
import { scoreTagSelection, summarizeTagEval } from "./tagEval";

describe("scoreTagSelection", () => {
  it("gives full scores for the same Tags", () => {
    expect(scoreTagSelection(["rag", "search"], ["rag", "search"])).toEqual({
      precision: 1,
      recall: 1,
      firstTagHit: true,
    });
  });

  it("gives zero for Tags that do not match", () => {
    expect(scoreTagSelection(["cooking"], ["rag"])).toEqual({ precision: 0, recall: 0, firstTagHit: false });
  });

  it("counts a partial match", () => {
    const score = scoreTagSelection(["rag", "cooking", "search", "ai"], ["search", "rag"]);
    expect(score.precision).toBe(0.5);
    expect(score.recall).toBe(1);
    expect(score.firstTagHit).toBe(true);
  });

  it("ignores the case of letters and extra spaces", () => {
    expect(scoreTagSelection(["  Distributed   Systems "], ["distributed systems"]).precision).toBe(1);
  });

  it("checks the first selected Tag, not the order of the rest", () => {
    expect(scoreTagSelection(["search", "rag"], ["rag", "search"]).firstTagHit).toBe(true);
    expect(scoreTagSelection(["cooking", "rag"], ["rag"]).firstTagHit).toBe(false);
  });

  it("returns zero for an empty selection or an empty expected list", () => {
    expect(scoreTagSelection([], ["rag"])).toEqual({ precision: 0, recall: 0, firstTagHit: false });
    expect(scoreTagSelection(["rag"], [])).toEqual({ precision: 0, recall: 0, firstTagHit: false });
  });
});

describe("summarizeTagEval", () => {
  it("averages the cases and counts a failed case as zero", () => {
    const summary = summarizeTagEval(
      [
        { precision: 1, recall: 1, firstTagHit: true },
        { precision: 0.5, recall: 0.5, firstTagHit: false },
      ],
      2,
    );
    expect(summary).toEqual({ caseCount: 4, failedCount: 2, precision: 0.375, recall: 0.375, firstTagHitRate: 0.25 });
  });

  it("returns zero for no cases", () => {
    expect(summarizeTagEval([], 0)).toEqual({
      caseCount: 0,
      failedCount: 0,
      precision: 0,
      recall: 0,
      firstTagHitRate: 0,
    });
  });
});
