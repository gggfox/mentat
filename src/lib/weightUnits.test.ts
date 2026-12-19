import { describe, expect, it } from "vitest";
import { convertWeight, formatWeight, parseWeight, readUnit, roundWeight, weightLimitMessage } from "./weightUnits";

describe("readUnit", () => {
  it("keeps a stored unit", () => {
    expect(readUnit("kg")).toBe("kg");
    expect(readUnit("lb")).toBe("lb");
  });

  it("reads a missing or unknown unit as kg", () => {
    expect(readUnit(undefined)).toBe("kg");
    expect(readUnit(null)).toBe("kg");
    expect(readUnit("lbs")).toBe("kg");
  });
});

describe("convertWeight", () => {
  it("converts between kg and lb", () => {
    expect(convertWeight(100, "kg", "lb")).toBeCloseTo(220.462, 3);
    expect(convertWeight(100, "lb", "kg")).toBeCloseTo(45.359, 3);
  });

  it("returns the same number for the same unit", () => {
    expect(convertWeight(61.37, "kg", "kg")).toBe(61.37);
    expect(convertWeight(61.37, "lb", "lb")).toBe(61.37);
  });
});

describe("roundWeight and formatWeight", () => {
  it("rounds to one decimal", () => {
    expect(roundWeight(45.359237)).toBe(45.4);
  });

  it("shows one decimal and the unit", () => {
    expect(formatWeight(61, "kg")).toBe("61.0 kg");
    expect(formatWeight(convertWeight(61, "kg", "lb"), "lb")).toBe("134.5 lb");
  });
});

describe("parseWeight", () => {
  it.each([
    ["10", "kg", 10],
    ["320", "kg", 320],
    ["9.9", "kg", null],
    ["320.1", "kg", null],
    ["20", "lb", 20],
    ["700", "lb", 700],
    ["19.9", "lb", null],
    ["700.1", "lb", null],
    ["", "kg", null],
    ["abc", "lb", null],
    ["Infinity", "lb", null],
  ] as const)("reads %j in %s as %j", (text, unit, expected) => {
    expect(parseWeight(text, unit)).toBe(expected);
  });

  it("states the limits of the unit", () => {
    expect(weightLimitMessage("kg")).toBe("Enter a weight from 10 to 320 kg");
    expect(weightLimitMessage("lb")).toBe("Enter a weight from 20 to 700 lb");
  });
});
