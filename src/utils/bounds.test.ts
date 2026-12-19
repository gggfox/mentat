import { describe, expect, it } from "vitest";
import { parseBounded } from "./bounds";

describe("parseBounded", () => {
  it("accepts a value in range", () => {
    expect(parseBounded("165.5", 2000)).toBe(165.5);
  });

  it("rejects a value above the maximum", () => {
    expect(parseBounded("1e9", 2000)).toBeNull();
    expect(parseBounded("2001", 2000)).toBeNull();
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
