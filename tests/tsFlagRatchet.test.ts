import { describe, expect, test } from "vitest";
import { growth, lowered, readBaseline, scan } from "../scripts/ts-flag-ratchet.ts";

describe("TypeScript flag ratchet", () => {
  test("growth reports a flag with more errors than its baseline", () => {
    const baseline = { noUncheckedIndexedAccess: 5, exactOptionalPropertyTypes: 5 };
    const current = { noUncheckedIndexedAccess: 6, exactOptionalPropertyTypes: 4 };
    expect(growth(current, baseline)).toEqual([{ flag: "noUncheckedIndexedAccess", count: 6, allowed: 5 }]);
  });

  test("lowered never raises a count", () => {
    const baseline = { noUncheckedIndexedAccess: 5, exactOptionalPropertyTypes: 5 };
    const current = { noUncheckedIndexedAccess: 9, exactOptionalPropertyTypes: 2 };
    expect(lowered(current, baseline)).toEqual({ noUncheckedIndexedAccess: 5, exactOptionalPropertyTypes: 2 });
  });

  test("the code adds no error under the strict flags", () => {
    expect(growth(scan(), readBaseline())).toEqual([]);
  }, 180_000);
});
