import { useCallback, useState } from "react";
import { safeSetItem } from "@/lib/safeStorage";
import type { WeightUnit } from "@/lib/weightUnits";
import { loadUnit, UNIT_STORAGE_KEY } from "./weightView";

export function useWeightUnit(): [WeightUnit, (unit: WeightUnit) => void] {
  const [unit, setUnit] = useState<WeightUnit>(() => loadUnit((key) => localStorage.getItem(key)));
  const change = useCallback((next: WeightUnit) => {
    setUnit(next);
    safeSetItem(UNIT_STORAGE_KEY, next);
  }, []);
  return [unit, change];
}
