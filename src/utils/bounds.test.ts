import { describe, expect, it } from "vitest";
import { MAX_WEIGHT_LBS, parseBounded } from "./bounds";

describe("parseBounded", () => {
  it("accepts a value in range", () => {
    expect(parseBounded("165.5", MAX_WEIGHT_LBS)).toBe(165.5);
  });

  it("rejects a value above the maximum", () => {
    expect(parseBounded("1e9", MAX_WEIGHT_LBS)).toBeNull();
    expect(parseBounded("2001", MAX_WEIGHT_LBS)).toBeNull();
  });

  it("rejects zero, negative, empty and Infinity", () => {
    expect(parseBounded("0", 10)).toBeNull();
    expect(parseBounded("-1", 10)).toBeNull();
    expect(parseBounded("", 10)).toBeNull();
    expect(parseBounded("Infinity", 10)).toBeNull();
  });

  it("accepts zero only when allowed", () => {
    expect(parseBounded("0", 10, true)).toBe(0);
  });
});
