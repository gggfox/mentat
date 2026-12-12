import { describe, expect, it } from "vitest";
import { buildInterestProfile } from "./interest";

describe("buildInterestProfile", () => {
  it("returns an empty list for no Tags", () => {
    expect(buildInterestProfile([], 20)).toEqual([]);
  });

  it("ranks by count first", () => {
    const ranked = buildInterestProfile(
      [
        { name: "a", count: 1, lastSavedAt: 9 },
        { name: "b", count: 3, lastSavedAt: 1 },
      ],
      20,
    );
    expect(ranked.map((tag) => tag.name)).toEqual(["b", "a"]);
  });

  it("breaks a tie with the newest Document, then with the name", () => {
    const ranked = buildInterestProfile(
      [
        { name: "old", count: 2, lastSavedAt: 1 },
        { name: "z", count: 2, lastSavedAt: 5 },
        { name: "a", count: 2, lastSavedAt: 5 },
      ],
      20,
    );
    expect(ranked.map((tag) => tag.name)).toEqual(["a", "z", "old"]);
  });

  it("drops Tags with no Documents and applies the limit", () => {
    const ranked = buildInterestProfile(
      [
        { name: "a", count: 0, lastSavedAt: 0 },
        { name: "b", count: 2, lastSavedAt: 1 },
        { name: "c", count: 1, lastSavedAt: 1 },
      ],
      1,
    );
    expect(ranked.map((tag) => tag.name)).toEqual(["b"]);
  });

  it("does not change the input", () => {
    const input = [
      { name: "b", count: 1, lastSavedAt: 1 },
      { name: "a", count: 2, lastSavedAt: 1 },
    ];
    buildInterestProfile(input, 20);
    expect(input[0]?.name).toBe("b");
  });
});
