import { type Infer, v } from "convex/values";

export const WeightUnit = { Kg: "kg", Lb: "lb" } as const;
export const weightUnitValidator = v.union(v.literal(WeightUnit.Kg), v.literal(WeightUnit.Lb));
export type WeightUnit = Infer<typeof weightUnitValidator>;

export const UNIT_WHEN_MISSING: WeightUnit = WeightUnit.Kg;

export const WEIGHT_LIMITS = {
  kg: { min: 10, max: 320 },
  lb: { min: 20, max: 700 },
} as const satisfies Record<WeightUnit, { min: number; max: number }>;

export const UNIT_BACKFILL_BATCH = 500;

export const KG_PER_LB = 0.45359237;
export const BASE_ALLOWED_CHANGE_KG = 3;
export const ALLOWED_CHANGE_KG_PER_WEEK = 0.5;
export const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;
export const FUTURE_TOLERANCE_MS = 60 * 1000;

export function isWeightInLimits(weight: number, unit: WeightUnit): boolean {
  const { min, max } = WEIGHT_LIMITS[unit];
  return weight >= min && weight <= max;
}

export function weightLimitMessage(unit: WeightUnit): string {
  const { min, max } = WEIGHT_LIMITS[unit];
  return `Enter a weight from ${min} to ${max} ${unit}`;
}
