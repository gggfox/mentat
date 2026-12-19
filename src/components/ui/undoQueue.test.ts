import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUndoQueue, MAX_PENDING, UNDO_MS, type PendingRemoval, type UndoQueue } from "./undoQueue";

let committed: string[];
let pending: readonly PendingRemoval<string>[];
let queue: UndoQueue<string>;

beforeEach(() => {
  vi.useFakeTimers();
  committed = [];
  pending = [];
  queue = createUndoQueue<string>({
    setTimer: (callback, ms) => Number(setTimeout(callback, ms)),
    clearTimer: (id) => clearTimeout(id),
    commit: (key) => committed.push(key),
    onChange: (next) => {
      pending = next;
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("undo queue", () => {
  it("hides the row at once and removes it after the window", () => {
    queue.remove("a", "Milk");
    expect(pending).toEqual([{ key: "a", label: "Milk" }]);
    expect(committed).toEqual([]);
    vi.advanceTimersByTime(UNDO_MS + 1);
    expect(committed).toEqual(["a"]);
    expect(pending).toEqual([]);
  });

  it("never removes a row that the user restores", () => {
    queue.remove("a", "Milk");
    vi.advanceTimersByTime(UNDO_MS - 100);
    queue.undo("a");
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(committed).toEqual([]);
    expect(pending).toEqual([]);
  });

  it("times each row on its own", () => {
    queue.remove("a", "A");
    vi.advanceTimersByTime(3000);
    queue.remove("b", "B");
    vi.advanceTimersByTime(3100);
    expect(committed).toEqual(["a"]);
    vi.advanceTimersByTime(3000);
    expect(committed).toEqual(["a", "b"]);
  });

  it("ignores a second remove of the same row", () => {
    queue.remove("a", "A");
    queue.remove("a", "A");
    vi.advanceTimersByTime(UNDO_MS + 1);
    expect(committed).toEqual(["a"]);
  });

  it("flush removes all rows at once", () => {
    queue.remove("a", "A");
    queue.remove("b", "B");
    queue.flush();
    expect(committed).toEqual(["a", "b"]);
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(committed).toEqual(["a", "b"]);
  });

  it("commits the oldest row when the limit is reached", () => {
    for (let i = 0; i < MAX_PENDING + 1; i += 1) queue.remove(`k${i}`, `K${i}`);
    expect(committed).toEqual(["k0"]);
    expect(pending).toHaveLength(MAX_PENDING);
  });
});
