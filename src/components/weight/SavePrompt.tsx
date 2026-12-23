import { Button } from "@/components/ui";
import { formatWeight } from "@/lib/weightUnits";
import type { Pending } from "./useSaveFlow";
import "./weight.css";

type SavePromptProps = {
  pending: Pending;
  onSave: () => void;
  onFix: () => void;
  onEdit: () => void;
};

export function SavePrompt({ pending, onSave, onFix, onEdit }: Readonly<SavePromptProps>) {
  const { saved, unitFix } = pending;
  return (
    <section className="save-prompt" aria-label="Save this?">
      <p className="note" role="alert">
        <strong>Save this?</strong> {formatWeight(saved.weight, saved.unit)} is far from your other entries.
      </p>
      <div className="actions">
        <Button onClick={onSave}>{unitFix ? `Save ${formatWeight(saved.weight, saved.unit)}` : "Save"}</Button>
        {unitFix && <Button onClick={onFix}>{`Change to ${formatWeight(unitFix.weight, unitFix.unit)}`}</Button>}
        <Button variant="secondary" onClick={onEdit}>
          Edit
        </Button>
      </div>
    </section>
  );
}
