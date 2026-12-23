import { describe, expect, it } from "vitest";
import { allowedChangeKg, checkUnlikelyWeight, findNeighbours, toKg, type WeightPoint } from "./weightCheck";
import { MS_PER_WEEK } from "./weightRules";

const point = (weight: number, unit: "kg" | "lb", recordedAt: number): WeightPoint => ({ weight, unit, recordedAt });
const NONE = { before: null, after: null };

describe("allowedChangeKg", () => {
  it("is 3 kg at the same time", () => expect(allowedChangeKg(0)).toBe(3));
  it("adds 0.5 kg for each week, before or after", () => {
    expect(allowedChangeKg(2 * MS_PER_WEEK)).toBe(4);
    expect(allowedChangeKg(-2 * MS_PER_WEEK)).toBe(4);
  });
});

describe("checkUnlikelyWeight", () => {
  it("accepts a first entry", () => {
    expect(checkUnlikelyWeight(point(80, "kg", 10), NONE)).toEqual({ unlikely: false });
  });

  it("accepts a change inside the allowed change", () => {
    const before = point(80, "kg", 0);
    expect(checkUnlikelyWeight(point(83, "kg", 1), { before, after: null })).toEqual({ unlikely: false });
  });

  it("flags a change above the allowed change", () => {
    const before = point(80, "kg", 0);
    expect(checkUnlikelyWeight(point(84, "kg", 1), { before, after: null })).toEqual({
      unlikely: true,
      unitFix: null,
    });
  });

  it("allows a larger change after a long gap", () => {
    const before = point(80, "kg", 0);
    expect(checkUnlikelyWeight(point(86, "kg", 8 * MS_PER_WEEK), { before, after: null }).unlikely).toBe(false);
  });

  it("compares in kg across units", () => {
    const before = point(176.4, "lb", 0);
    expect(checkUnlikelyWeight(point(81, "kg", 1), { before, after: null }).unlikely).toBe(false);
  });

  it("flags a change against the neighbour after", () => {
    const after = point(70, "kg", 100);
    expect(checkUnlikelyWeight(point(80, "kg", 50), { before: null, after }).unlikely).toBe(true);
  });

  it("flags when one of two neighbours is too far", () => {
    const before = point(80, "kg", 0);
    const after = point(90, "kg", 100);
    expect(checkUnlikelyWeight(point(81, "kg", 50), { before, after }).unlikely).toBe(true);
  });

  it("offers the other unit when the number fits only there", () => {
    const before = point(80, "kg", 0);
    expect(checkUnlikelyWeight(point(80, "lb", 1), { before, after: null })).toEqual({
      unlikely: true,
      unitFix: { weight: 80, unit: "kg" },
    });
  });

  it("offers no fix when the other unit is outside the fixed limits", () => {
    const before = point(80, "kg", 0);
    expect(checkUnlikelyWeight(point(500, "lb", 1), { before, after: null })).toEqual({
      unlikely: true,
      unitFix: null,
    });
  });
});

describe("findNeighbours", () => {
  const entries = [point(1, "kg", 10), point(2, "kg", 20), point(3, "kg", 30)];

  it("returns the entry just before and just after", () => {
    expect(findNeighbours(entries, 25, null)).toEqual({ before: entries[1], after: entries[2] });
  });

  it("has no neighbour before the oldest entry", () => {
    expect(findNeighbours(entries, 5, null)).toEqual({ before: null, after: entries[0] });
  });

  it("skips the entry that is edited", () => {
    expect(findNeighbours(entries, 20, entries[1])).toEqual({ before: entries[0], after: entries[2] });
  });
});

describe("toKg", () => {
  it("converts lb", () => expect(toKg(100, "lb")).toBeCloseTo(45.36, 2));
});
