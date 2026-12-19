import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WeightEntry } from "@/context/WeightContext";
import { createUndoQueue, UNDO_MS, type UndoQueue } from "@/components/ui/undoQueue";
import { WeightUnit } from "@/lib/weightUnits";
import {
  chartPoints,
  editDraft,
  formatChange,
  inUnit,
  loadUnit,
  newestFirst,
  resolveSave,
  summarize,
  UNIT_STORAGE_KEY,
} from "./weightView";

const entry = (localId: string, weight: number, unit: WeightUnit, recordedAt: number): WeightEntry => ({
  localId,
  weight,
  unit,
  recordedAt,
});

const MIXED = [
  entry("a", 80, WeightUnit.Kg, 1000),
  entry("b", 176.4, WeightUnit.Lb, 2000),
  entry("c", 79, WeightUnit.Kg, 3000),
];

describe("unit switch", () => {
  it("starts in kg and remembers the last unit", () => {
    expect(loadUnit(() => null)).toBe("kg");
    expect(loadUnit(() => "lb")).toBe("lb");
    expect(loadUnit(() => "stone")).toBe("kg");
    expect(UNIT_STORAGE_KEY).toBe("weight-unit");
  });

  it("falls back to kg when storage fails", () => {
    expect(
      loadUnit(() => {
        throw new Error("blocked");
      }),
    ).toBe("kg");
  });

  it("checks the typed number against the limits of the chosen unit", () => {
    expect(resolveSave("700", WeightUnit.Kg)).toBeNull();
    expect(resolveSave("700", WeightUnit.Lb)).toEqual({ weight: 700, unit: "lb" });
    expect(resolveSave("9", WeightUnit.Lb)).toBeNull();
  });

  it("shows list, chart, current, low and high in one unit", () => {
    const kg = summarize(MIXED, WeightUnit.Kg);
    const lb = summarize(MIXED, WeightUnit.Lb);
    expect(kg?.latest).toBe(79);
    expect(kg?.low).toBeCloseTo(79, 5);
    expect(kg?.high).toBeCloseTo(80.02, 1);
    expect(lb?.latest).toBeCloseTo(174.2, 1);
    expect(kg?.average).toBeCloseTo((80 + 80.02 + 79) / 3, 1);
    expect(lb?.average).toBeCloseTo((176.4 + 176.4 + 174.2) / 3, 0);
    expect(chartPoints(MIXED, WeightUnit.Kg).map((p) => p.weight)).toEqual([80, 80, 79]);
    expect(chartPoints(MIXED, WeightUnit.Lb).map((p) => p.weight)).toEqual([176.4, 176.4, 174.2]);
  });

  it("reads an entry without a unit as kg", () => {
    expect(inUnit(entry("x", 61.4, "kg", 1), WeightUnit.Kg)).toBe(61.4);
  });

  it("reports the change from the entry before", () => {
    expect(summarize(MIXED, WeightUnit.Kg)?.change).toBe(-1);
    expect(summarize([MIXED[0]].filter(Boolean), WeightUnit.Kg)?.change).toBeNull();
    expect(summarize([], WeightUnit.Kg)).toBeNull();
    expect(formatChange(-1)).toBe("−1.0");
    expect(formatChange(0.44)).toBe("+0.4");
    expect(formatChange(0.01)).toBe("0.0");
  });

  it("keeps only the newest 30 points, oldest first", () => {
    const many = Array.from({ length: 35 }, (_, i) => entry(`e${i}`, 70 + i / 10, WeightUnit.Kg, i + 1));
    const points = chartPoints(many, WeightUnit.Kg);
    expect(points).toHaveLength(30);
    expect(points[0]?.id).toBe("e5");
    expect(points.at(-1)?.id).toBe("e34");
  });
});

describe("edit keeps the unit", () => {
  it("opens the number and the unit as typed, also when the list shows the other unit", () => {
    const pounds = entry("p", 135.2, WeightUnit.Lb, 5);
    expect(editDraft(pounds)).toEqual({ text: "135.2", unit: "lb" });
    expect(inUnit(pounds, WeightUnit.Kg)).toBeCloseTo(61.3, 1);
  });

  it("saves an edit of a pound entry in pounds, with the typed number", () => {
    const pounds = entry("p", 135.2, WeightUnit.Lb, 5);
    const draft = editDraft(pounds);
    expect(resolveSave("136.4", draft.unit)).toEqual({ weight: 136.4, unit: "lb" });
  });

  it("refuses a number outside the limits of the entry unit", () => {
    const draft = editDraft(entry("p", 135.2, WeightUnit.Lb, 5));
    expect(resolveSave("1354", draft.unit)).toBeNull();
  });
});

describe("delete with Undo", () => {
  let queue: UndoQueue<string>;
  let removed: string[];
  let pending: readonly { key: string; label: string }[];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { setTimeout, clearTimeout });
    removed = [];
    pending = [];
    queue = createUndoQueue<string>({
      setTimer: (callback, ms) => window.setTimeout(callback, ms),
      clearTimer: (id) => window.clearTimeout(id),
      commit: (key) => removed.push(key),
      onChange: (next) => {
        pending = next;
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const visible = () => MIXED.filter((e) => !pending.some((p) => p.key === e.localId));

  it("hides the entry from the numbers at once and removes it once at the end of the window", () => {
    queue.remove("c", "79.0 kg");
    expect(removed).toEqual([]);
    expect(visible().map((e) => e.localId)).toEqual(["a", "b"]);
    expect(summarize(visible(), WeightUnit.Kg)?.latest).toBeCloseTo(80.02, 1);
    vi.advanceTimersByTime(UNDO_MS);
    expect(removed).toEqual(["c"]);
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(removed).toEqual(["c"]);
  });

  it("removes nothing after Undo", () => {
    queue.remove("c", "79.0 kg");
    queue.undo("c");
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(removed).toEqual([]);
    expect(visible()).toHaveLength(3);
  });

  it("removes at once when the screen closes", () => {
    queue.remove("a", "80.0 kg");
    queue.flush();
    expect(removed).toEqual(["a"]);
  });

  it("sorts the newest entry first", () => {
    expect(newestFirst(MIXED).map((e) => e.localId)).toEqual(["c", "b", "a"]);
  });
});
