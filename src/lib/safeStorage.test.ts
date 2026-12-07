import { afterEach, describe, expect, it, vi } from "vitest";
import { safeSetItem } from "./safeStorage";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("safeSetItem", () => {
  it("returns false when localStorage throws", () => {
    vi.stubGlobal("localStorage", {
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    });
    expect(safeSetItem("k", "v")).toBe(false);
  });

  it("stores the value and returns true", () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { setItem });
    expect(safeSetItem("k", "v")).toBe(true);
    expect(setItem).toHaveBeenCalledWith("k", "v");
  });
});
