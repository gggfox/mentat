import { formatLocalInput, nowMs, parseLocalInput, toDate } from "../../../convex/lib/time";
import { checkUnlikelyWeight, findNeighbours, type UnitFix } from "../../../convex/weightCheck";
import { FUTURE_TOLERANCE_MS } from "../../../convex/weightRules";
import type { WeightEntry } from "@/context/WeightContext";
import { convertWeight, parseWeight, readUnit, roundWeight, WeightUnit } from "@/lib/weightUnits";

export const CHART_POINTS = 30;
export const UNIT_STORAGE_KEY = "weight-unit";

export type WeightSummary = {
  latest: number;
  low: number;
  high: number;
  average: number;
  change: number | null;
};

export type ChartPoint = { id: string; date: string; weight: number };

export type SavedWeight = { weight: number; unit: WeightUnit; recordedAt: number };

export function loadUnit(read: (key: string) => string | null): WeightUnit {
  try {
    return readUnit(read(UNIT_STORAGE_KEY));
  } catch {
    return WeightUnit.Kg;
  }
}

export function inUnit(entry: WeightEntry, unit: WeightUnit): number {
  return convertWeight(entry.weight, entry.unit, unit);
}

export function newestFirst(entries: readonly WeightEntry[]): WeightEntry[] {
  return [...entries].sort((a, b) => b.recordedAt - a.recordedAt);
}

export function summarize(entries: readonly WeightEntry[], unit: WeightUnit): WeightSummary | null {
  const [first, second] = newestFirst(entries);
  if (!first) return null;
  const values = entries.map((entry) => inUnit(entry, unit));
  const latest = inUnit(first, unit);
  return {
    latest,
    low: Math.min(...values),
    high: Math.max(...values),
    average: values.reduce((sum, value) => sum + value, 0) / values.length,
    change: second ? roundWeight(latest) - roundWeight(inUnit(second, unit)) : null,
  };
}

export function chartPoints(entries: readonly WeightEntry[], unit: WeightUnit): ChartPoint[] {
  return newestFirst(entries)
    .slice(0, CHART_POINTS)
    .reverse()
    .map((entry) => ({
      id: entry.localId,
      date: formatShortDate(entry.recordedAt),
      weight: roundWeight(inUnit(entry, unit)),
    }));
}

export function formatChange(change: number): string {
  const rounded = roundWeight(change);
  if (rounded === 0) return "0.0";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(1)}`;
}

export function formatShortDate(timestamp: number): string {
  return toDate(timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatDateTime(timestamp: number): string {
  return toDate(timestamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export type SaveResolution = { saved: SavedWeight } | { invalid: "weight" | "date" };

export function resolveSave(
  text: string,
  unit: WeightUnit,
  dateText: string,
  editing: WeightEntry | null = null,
): SaveResolution {
  const weight = parseWeight(text, unit);
  if (weight === null) return { invalid: "weight" };
  if (editing && dateText === formatLocalInput(editing.recordedAt)) {
    return { saved: { weight, unit, recordedAt: editing.recordedAt } };
  }
  const recordedAt = parseLocalInput(dateText);
  if (recordedAt === null || recordedAt > nowMs() + FUTURE_TOLERANCE_MS) return { invalid: "date" };
  return { saved: { weight, unit, recordedAt } };
}

export type SaveAssessment = { unlikely: false } | { unlikely: true; unitFix: UnitFix | null };

export function assessSave(
  entries: readonly WeightEntry[],
  saved: SavedWeight,
  editing: WeightEntry | null,
): SaveAssessment {
  return checkUnlikelyWeight(saved, findNeighbours(entries, saved.recordedAt, editing));
}

export function nowInput(): string {
  return formatLocalInput(nowMs());
}

export function editDraft(entry: WeightEntry): { text: string; unit: WeightUnit; date: string } {
  return { text: entry.weight.toString(), unit: entry.unit, date: formatLocalInput(entry.recordedAt) };
}
