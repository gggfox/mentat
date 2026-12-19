import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUndoQueue, UNDO_MS, type UndoQueue } from "@/components/ui/undoQueue";
import { useHabitStore } from "./habitStore";

vi.hoisted(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});

const habit = {
  localId: "habit-local",
  name: "Read",
  color: "#22C55E",
  type: "daily" as const,
  archived: true,
  createdAt: 1,
};

const entry = { localId: "entry-local", habitId: "habit-local", date: "2026-12-01", completed: true };

let queue: UndoQueue<string>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { setTimeout, clearTimeout });
  vi.spyOn(console, "error").mockImplementation(() => {});
  useHabitStore.setState({ habits: [habit], entries: [entry] });
  queue = createUndoQueue<string>({
    setTimer: (callback, ms) => window.setTimeout(callback, ms),
    clearTimer: (id) => window.clearTimeout(id),
    commit: (key) => useHabitStore.getState().removeHabit(key),
    onChange: () => {},
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("habit remove with Undo and the real store", () => {
  it("keeps the habit and its entries until the window ends, and Undo keeps them for good", () => {
    queue.remove("habit-local", "Read");
    vi.advanceTimersByTime(UNDO_MS - 1);
    expect(useHabitStore.getState().habits).toHaveLength(1);
    expect(useHabitStore.getState().entries).toHaveLength(1);

    queue.undo("habit-local");
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(useHabitStore.getState().habits).toHaveLength(1);
    expect(useHabitStore.getState().entries).toEqual([entry]);
  });

  it("removes the habit and its entries once when the window ends", () => {
    queue.remove("habit-local", "Read");
    vi.advanceTimersByTime(UNDO_MS + 1);
    expect(useHabitStore.getState().habits).toEqual([]);
    expect(useHabitStore.getState().entries).toEqual([]);
  });
});
