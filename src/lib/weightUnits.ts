import { isWeightInLimits, UNIT_WHEN_MISSING, WeightUnit } from "../../convex/weightRules";

export { WeightUnit, weightLimitMessage } from "../../convex/weightRules";

const KG_PER_LB = 0.45359237;

export function readUnit(stored: unknown): WeightUnit {
  return stored === WeightUnit.Kg || stored === WeightUnit.Lb ? stored : UNIT_WHEN_MISSING;
}

export function convertWeight(weight: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) return weight;
  return to === WeightUnit.Kg ? weight * KG_PER_LB : weight / KG_PER_LB;
}

export function roundWeight(weight: number): number {
  return Math.round(weight * 10) / 10;
}

export function formatWeight(weight: number, unit: WeightUnit): string {
  return `${roundWeight(weight).toFixed(1)} ${unit}`;
}

export function parseWeight(text: string, unit: WeightUnit): number | null {
  const weight = Number.parseFloat(text);
  return isWeightInLimits(weight, unit) ? weight : null;
}
