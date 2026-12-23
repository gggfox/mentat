import { useState } from "react";
import type { UnitFix } from "../../../convex/weightCheck";
import type { WeightEntry } from "@/context/WeightContext";
import type { WeightUnit } from "@/lib/weightUnits";
import { assessSave, resolveSave, type SavedWeight } from "./weightView";

export type Invalid = "weight" | "date" | null;
export type Pending = { saved: SavedWeight; unitFix: UnitFix | null };

type Draft = { text: string; unit: WeightUnit; date: string };

export function useSaveFlow(
  entries: readonly WeightEntry[],
  editing: WeightEntry | null,
  onCommit: (saved: SavedWeight) => void,
) {
  const [invalid, setInvalid] = useState<Invalid>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  const attempt = ({ text, unit, date }: Draft) => {
    const result = resolveSave(text, unit, date, editing);
    if ("invalid" in result) {
      setInvalid(result.invalid);
      return;
    }
    const assessment = assessSave(entries, result.saved, editing);
    if (assessment.unlikely) {
      setPending({ saved: result.saved, unitFix: assessment.unitFix });
      return;
    }
    onCommit(result.saved);
  };

  const confirm = () => {
    if (pending) onCommit(pending.saved);
    setPending(null);
  };

  const fix = () => {
    if (pending?.unitFix) onCommit({ ...pending.saved, ...pending.unitFix });
    setPending(null);
  };

  return { invalid, setInvalid, pending, dismiss: () => setPending(null), attempt, confirm, fix };
}
