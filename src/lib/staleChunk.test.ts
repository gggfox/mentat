import { describe, expect, it, vi } from "vitest";
import { isStaleChunkError, reloadOnceForStaleChunk } from "./staleChunk";

const CHROME = new TypeError(
  "Failed to fetch dynamically imported module: https://mentat.gggfox.com/assets/library-Cfewce0u.js",
);

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe("isStaleChunkError", () => {
  it.each([
    [CHROME, true],
    [new TypeError("error loading dynamically imported module: https://x/assets/profile-a.js"), true],
    [new TypeError("Importing a module script failed."), true],
    [new Error("Unable to preload CSS for /assets/library-B.css"), true],
    [new Error("[CONVEX Q(documents:list)] Not authenticated"), false],
    ["Failed to fetch dynamically imported module", false],
    [undefined, false],
  ])("reads %s as %s", (error, expected) => {
    expect(isStaleChunkError(error)).toBe(expected);
  });
});

describe("reloadOnceForStaleChunk", () => {
  it("reloads the page for a stale chunk", () => {
    const reload = vi.fn();
    expect(reloadOnceForStaleChunk(CHROME, { storage: memoryStorage(), reload })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload again for the same chunk, so a real outage cannot loop", () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    reloadOnceForStaleChunk(CHROME, { storage, reload });
    expect(reloadOnceForStaleChunk(CHROME, { storage, reload })).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads for a chunk of a newer deployment", () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    reloadOnceForStaleChunk(CHROME, { storage, reload });
    const next = new TypeError("Failed to fetch dynamically imported module: https://x/assets/library-New.js");
    expect(reloadOnceForStaleChunk(next, { storage, reload })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("does not reload for other errors", () => {
    const reload = vi.fn();
    expect(reloadOnceForStaleChunk(new Error("boom"), { storage: memoryStorage(), reload })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload when the storage fails", () => {
    const reload = vi.fn();
    const storage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => undefined,
    };
    expect(reloadOnceForStaleChunk(CHROME, { storage, reload })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
