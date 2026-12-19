import { v } from "convex/values";
import { nowMs } from "../lib/time";

export const TripStatus = { Planning: "planning", Completed: "completed" } as const;
export type TripStatus = (typeof TripStatus)[keyof typeof TripStatus];
export const tripStatusValidator = v.union(v.literal(TripStatus.Planning), v.literal(TripStatus.Completed));

export const PricingType = { Unit: "unit", Weight: "weight" } as const;
export type PricingType = (typeof PricingType)[keyof typeof PricingType];
export const pricingTypeValidator = v.union(v.literal(PricingType.Unit), v.literal(PricingType.Weight));

export const DEFAULT_UNIT = { unit: "each", weight: "kg" } as const satisfies Record<PricingType, string>;

export const MAX_QUANTITY = 9999;
export const MAX_PRICE = 100000;

export const GROCERY_LIMITS = {
  maxNameLength: 200,
  maxCategoryLength: 100,
  maxUnitLength: 20,
  maxEmojiLength: 16,
  defaultTripList: 20,
  maxTripList: 50,
  maxTripsRead: 500,
  maxItemsPerUser: 2000,
  maxItemsPerTrip: 500,
  maxCandidates: 10,
} as const;

export const GroceryError = {
  TripCompleted: "This Trip is completed. Reopen it with set_trip_status before you change its Items",
  TripFull: `A Trip can have at most ${GROCERY_LIMITS.maxItemsPerTrip} Items`,
  TooManyItems: `You have more than ${GROCERY_LIMITS.maxItemsPerUser} Items, so a name cannot find the correct one`,
  NothingToChange: "Give quantity, price, or checked",
} as const;

export function newLocalId(): string {
  return `local_${nowMs().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function nameKey(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

function looseKey(name: string): string {
  return nameKey(name).normalize("NFD").replace(/\p{M}/gu, "");
}

export function sameName(a: string, b: string): boolean {
  return nameKey(a) === nameKey(b);
}

export type NameMatch<T> = { kind: "one"; row: T } | { kind: "many"; rows: T[] } | { kind: "none" };

export function oneOrMany<T>(rows: T[]): NameMatch<T> {
  const [first] = rows;
  if (first === undefined) return { kind: "none" };
  return rows.length === 1 ? { kind: "one", row: first } : { kind: "many", rows };
}

export function matchExactName<T extends { name: string }>(rows: T[], name: string): NameMatch<T> {
  return oneOrMany(rows.filter((row) => sameName(row.name, name)));
}

export function matchName<T extends { name: string }>(rows: T[], name: string): NameMatch<T> {
  const exact = matchExactName(rows, name);
  if (exact.kind !== "none") return exact;
  const wanted = looseKey(name);
  const similar = rows.filter((row) => {
    const key = looseKey(row.name);
    return key !== "" && (key.includes(wanted) || wanted.includes(key));
  });
  return similar.length > 0 ? { kind: "many", rows: similar } : { kind: "none" };
}

type PricedLine = { quantity: number; price?: number | undefined; checked: boolean };

export function lineTotal(line: PricedLine): number | undefined {
  return line.price === undefined ? undefined : roundMoney(line.quantity * line.price);
}

export function summarize(lines: PricedLine[]) {
  return {
    itemCount: lines.length,
    checkedCount: lines.filter((line) => line.checked).length,
    withoutPriceCount: lines.filter((line) => line.price === undefined).length,
    total: roundMoney(lines.reduce((sum, line) => sum + line.quantity * (line.price ?? 0), 0)),
  };
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
