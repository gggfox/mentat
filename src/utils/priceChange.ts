import type { Trip, TripItem } from "@/stores/groceryStore";

export const MAX_EARLIER_PRICES = 20;

export type PriceChange =
  | { kind: "new" }
  | { kind: "same"; last: number }
  | { kind: "up" | "down"; last: number; delta: number; percent: number | null };

export type PriceChangeSummary = { up: number; down: number };

type ChangeInput = { trip: Trip; trips: Trip[]; tripItems: TripItem[] };

export function comparePrice(price: number, last: number): PriceChange {
  if (price === last) return { kind: "same", last };
  const delta = price - last;
  return {
    kind: delta > 0 ? "up" : "down",
    last,
    delta,
    percent: last === 0 ? null : (delta / last) * 100,
  };
}

function lastEarlierPrices(trip: Trip, trips: Trip[], tripItems: TripItem[]): Map<string, number> {
  const earlierDates = new Map(trips.filter((t) => t.createdAt < trip.createdAt).map((t) => [t.localId, t.createdAt]));
  const byItem = new Map<string, { date: number; price: number }[]>();
  for (const ti of tripItems) {
    const date = earlierDates.get(ti.tripId);
    if (date === undefined || ti.price === undefined) continue;
    byItem.set(ti.itemId, [...(byItem.get(ti.itemId) ?? []), { date, price: ti.price }]);
  }
  const last = new Map<string, number>();
  for (const [itemId, rows] of byItem) {
    const newest = rows.sort((a, b) => b.date - a.date).slice(0, MAX_EARLIER_PRICES)[0];
    if (newest) last.set(itemId, newest.price);
  }
  return last;
}

export function computePriceChanges({ trip, trips, tripItems }: ChangeInput) {
  const last = lastEarlierPrices(trip, trips, tripItems);
  const changes = new Map<string, PriceChange>();
  const summary: PriceChangeSummary = { up: 0, down: 0 };
  for (const ti of tripItems) {
    if (ti.tripId !== trip.localId || ti.price === undefined) continue;
    const before = last.get(ti.itemId);
    const change: PriceChange = before === undefined ? { kind: "new" } : comparePrice(ti.price, before);
    changes.set(ti.localId, change);
    if (change.kind === "up") summary.up += 1;
    if (change.kind === "down") summary.down += 1;
  }
  return { changes, summary };
}

export function formatPriceChange(change: PriceChange): string {
  if (change.kind === "new") return "New";
  if (change.kind === "same") return "No change";
  const sign = change.kind === "up" ? "+" : "−";
  const amount = `${sign}${Math.abs(change.delta).toFixed(2)}`;
  const percent = change.percent === null ? "" : ` (${sign}${Math.abs(change.percent).toFixed(1)}%)`;
  return `${change.kind === "up" ? "▲" : "▼"} ${amount}${percent}`;
}
