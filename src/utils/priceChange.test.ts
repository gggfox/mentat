import { describe, expect, it } from "vitest";
import type { Trip, TripItem } from "@/stores/groceryStore";
import { computePriceChanges, type PriceChange, formatPriceChange, MAX_EARLIER_PRICES } from "./priceChange";

const trip = (localId: string, createdAt: number): Trip => ({ localId, name: localId, createdAt, status: "completed" });
const line = (localId: string, tripId: string, itemId: string, price?: number): TripItem => ({
  localId,
  tripId,
  itemId,
  quantity: 1,
  checked: false,
  ...(price === undefined ? {} : { price }),
});

const fmt = (changes: Map<string, PriceChange>) => {
  const change = changes.get("b");
  return change ? formatPriceChange(change) : "missing";
};

const current = trip("now", 100);
const run = (tripItems: TripItem[], trips: Trip[] = [trip("old", 50), current]) =>
  computePriceChanges({ trip: current, trips, tripItems });

describe("computePriceChanges", () => {
  it("marks an increase", () => {
    const { changes, summary } = run([line("a", "old", "milk", 25), line("b", "now", "milk", 27.5)]);
    expect(changes.get("b")).toEqual({ kind: "up", last: 25, delta: 2.5, percent: 10 });
    expect(fmt(changes)).toBe("▲ +2.50 (+10.0%)");
    expect(summary).toEqual({ up: 1, down: 0 });
  });

  it("marks a decrease", () => {
    const { changes, summary } = run([line("a", "old", "eggs", 60), line("b", "now", "eggs", 54)]);
    expect(fmt(changes)).toBe("▼ −6.00 (−10.0%)");
    expect(summary).toEqual({ up: 0, down: 1 });
  });

  it("marks no change", () => {
    const { changes, summary } = run([line("a", "old", "milk", 25), line("b", "now", "milk", 25)]);
    expect(changes.get("b")).toEqual({ kind: "same", last: 25 });
    expect(summary).toEqual({ up: 0, down: 0 });
  });

  it("marks an item with no earlier price as new", () => {
    const { changes } = run([line("a", "old", "milk", undefined), line("b", "now", "milk", 40)]);
    expect(fmt(changes)).toBe("New");
  });

  it("gives no percent when the earlier price is 0", () => {
    const { changes } = run([line("a", "old", "milk", 0), line("b", "now", "milk", 5)]);
    expect(changes.get("b")).toEqual({ kind: "up", last: 0, delta: 5, percent: null });
    expect(fmt(changes)).toBe("▲ +5.00");
  });

  it("ignores other items and later trips", () => {
    const trips = [trip("old", 50), current, trip("later", 200)];
    const { changes } = run(
      [line("a", "old", "bread", 9), line("c", "later", "milk", 99), line("b", "now", "milk", 10)],
      trips,
    );
    expect(changes.get("b")).toEqual({ kind: "new" });
  });

  it("uses the newest earlier trip", () => {
    const trips = [trip("older", 10), trip("old", 50), current];
    const { changes } = run(
      [line("a", "older", "milk", 1), line("b", "old", "milk", 20), line("c", "now", "milk", 30)],
      trips,
    );
    expect(changes.get("c")).toMatchObject({ kind: "up", last: 20 });
  });

  it("reads at most 20 earlier prices", () => {
    const trips = Array.from({ length: MAX_EARLIER_PRICES + 1 }, (_, i) => trip(`t${i}`, i));
    const rows = trips.map((t, i) => line(`l${i}`, t.localId, "milk", i + 1));
    const { changes } = run([...rows, line("b", "now", "milk", 100)], [...trips, current]);
    expect(changes.get("b")).toMatchObject({ last: MAX_EARLIER_PRICES + 1 });
  });
});
