import { describe, expect, it } from "vitest";
import { streakLength } from "./streak";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 6, 12);

describe("streakLength", () => {
  it("is 0 with no Reviews", () => {
    expect(streakLength([], NOW, 0)).toBe(0);
  });

  it("counts days in a row, with many Reviews on one day", () => {
    const times = [NOW, NOW - 1000, NOW - DAY, NOW - 2 * DAY];
    expect(streakLength(times, NOW, 0)).toBe(3);
  });

  it("keeps the streak when the latest Review is from yesterday", () => {
    expect(streakLength([NOW - DAY, NOW - 2 * DAY], NOW, 0)).toBe(2);
  });

  it("is 0 when the latest Review is older than yesterday", () => {
    expect(streakLength([NOW - 2 * DAY], NOW, 0)).toBe(0);
  });

  it("stops at a gap", () => {
    expect(streakLength([NOW, NOW - DAY, NOW - 3 * DAY], NOW, 0)).toBe(2);
  });

  it("uses the time zone of the user", () => {
    const late = Date.UTC(2026, 11, 6, 3);
    const times = [late, late - 5 * 60 * 60 * 1000];
    expect(streakLength(times, late, 0)).toBe(2);
    expect(streakLength(times, late, 360)).toBe(1);
  });
});
