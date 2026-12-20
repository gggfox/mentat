import { describe, expect, it } from "vitest";
import { generateMonthGrid } from "./habitUtils";

describe("generateMonthGrid", () => {
  it("always returns 6 weeks, so the month view keeps its height", () => {
    expect(generateMonthGrid(2026, 1)).toHaveLength(42);
    expect(generateMonthGrid(2026, 7)).toHaveLength(42);
    expect(generateMonthGrid(2027, 1)).toHaveLength(42);
  });
});
