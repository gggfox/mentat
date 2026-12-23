import {
  ALLOWED_CHANGE_KG_PER_WEEK,
  BASE_ALLOWED_CHANGE_KG,
  isWeightInLimits,
  KG_PER_LB,
  MS_PER_WEEK,
  WeightUnit,
} from "./weightRules";

export type WeightPoint = { weight: number; unit: WeightUnit; recordedAt: number };

export type UnitFix = { weight: number; unit: WeightUnit };

export type WeightCheck = { unlikely: false } | { unlikely: true; unitFix: UnitFix | null };

export type Neighbours = { before: WeightPoint | null; after: WeightPoint | null };

export function toKg(weight: number, unit: WeightUnit): number {
  return unit === WeightUnit.Kg ? weight : weight * KG_PER_LB;
}

export function allowedChangeKg(gapMs: number): number {
  return BASE_ALLOWED_CHANGE_KG + (ALLOWED_CHANGE_KG_PER_WEEK * Math.abs(gapMs)) / MS_PER_WEEK;
}

function fitsNeighbour(weight: number, unit: WeightUnit, recordedAt: number, other: WeightPoint): boolean {
  const change = Math.abs(toKg(weight, unit) - toKg(other.weight, other.unit));
  return change <= allowedChangeKg(recordedAt - other.recordedAt);
}

function fitsAll(weight: number, unit: WeightUnit, recordedAt: number, others: readonly WeightPoint[]): boolean {
  return others.every((other) => fitsNeighbour(weight, unit, recordedAt, other));
}

function otherUnit(unit: WeightUnit): WeightUnit {
  return unit === WeightUnit.Kg ? WeightUnit.Lb : WeightUnit.Kg;
}

export function findNeighbours(
  entries: readonly WeightPoint[],
  recordedAt: number,
  skip: WeightPoint | null,
): Neighbours {
  let before: WeightPoint | null = null;
  let after: WeightPoint | null = null;
  for (const entry of entries) {
    if (entry === skip) continue;
    if (entry.recordedAt <= recordedAt) {
      if (!before || entry.recordedAt > before.recordedAt) before = entry;
    } else if (!after || entry.recordedAt < after.recordedAt) {
      after = entry;
    }
  }
  return { before, after };
}

export function checkUnlikelyWeight(candidate: WeightPoint, neighbours: Neighbours): WeightCheck {
  const others = [neighbours.before, neighbours.after].filter((point): point is WeightPoint => point !== null);
  const { weight, unit, recordedAt } = candidate;
  if (fitsAll(weight, unit, recordedAt, others)) return { unlikely: false };
  const swapped = otherUnit(unit);
  const fixable = isWeightInLimits(weight, swapped) && fitsAll(weight, swapped, recordedAt, others);
  return { unlikely: true, unitFix: fixable ? { weight, unit: swapped } : null };
}
