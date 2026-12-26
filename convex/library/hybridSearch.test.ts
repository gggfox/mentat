import { describe, expect, it } from "vitest";
import { cosineSimilarity, HYBRID_SEARCH, mergeMatches, searchTerms } from "./hybridSearch";

describe("searchTerms", () => {
  it("removes common English and Spanish words and repeated words", () => {
    expect(searchTerms("What is the quorum, and how does a Quorum work?")).toBe("quorum work");
    expect(searchTerms("¿Qué es la replicación de los datos?")).toBe("qué replicación datos");
  });

  it("keeps the common words when the question has no other word", () => {
    expect(searchTerms("to be or")).toBe("to be or");
  });

  it("sends no more terms than Convex accepts, and no term that is too long", () => {
    const question = [`${"x".repeat(33)}`, ...Array.from({ length: 30 }, (_, i) => `term${i}`)].join(" ");
    const terms = searchTerms(question).split(" ");
    expect(terms).toHaveLength(HYBRID_SEARCH.maxTerms);
    expect(terms[0]).toBe("term0");
  });

  it("measures a term in bytes and splits a separate accent mark", () => {
    expect(searchTerms(`${"ñ".repeat(17)} replicacio\u0301n`)).toBe("replicación");
  });

  it("returns an empty text for a question with no words", () => {
    expect(searchTerms("?!")).toBe("");
  });
});

describe("mergeMatches", () => {
  const match = (id: string, score = 0) => ({ id, score });

  it("puts a match of both lists before a match of one list", () => {
    const merged = mergeMatches([match("a", 0.9), match("b", 0.8)], [match("c", 0.1), match("b", 0.8)]);
    expect(merged.map((m) => [m.id, m.matchedBy])).toEqual([
      ["b", "both"],
      ["a", "meaning"],
      ["c", "words"],
    ]);
  });

  it("puts the first word match before the second vector match", () => {
    const merged = mergeMatches([match("a", 0.9), match("b", 0.8)], [match("rare", 0.2)]);
    expect(merged.map((m) => m.id)).toEqual(["a", "rare", "b"]);
  });
});

describe("cosineSimilarity", () => {
  it("compares the direction of two vectors", () => {
    expect(cosineSimilarity([2, 0], [5, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });
});
