import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "@/components/ui/icons";
import { Button, HoldToRemove, Input } from "@/components/ui";
import type { WeightEntry } from "@/context/WeightContext";
import { isImeComposing } from "@/utils/isImeComposing";
import { formatWeight, weightLimitMessage, type WeightUnit } from "@/lib/weightUnits";
import { editDraft, formatDateTime, inUnit, resolveSave, type SavedWeight } from "./weightView";
import { UnitSwitch } from "./UnitSwitch";
import "./weight.css";

type HistoryRowProps = {
  entry: WeightEntry;
  displayUnit: WeightUnit;
  open: boolean;
  onToggle: (localId: string) => void;
  onSave: (localId: string, saved: SavedWeight) => void;
  onRemove: (localId: string) => void;
};

export function HistoryRow({ entry, displayUnit, open, onToggle, onSave, onRemove }: Readonly<HistoryRowProps>) {
  const drawerId = `weight-row-${entry.localId}`;
  return (
    <li className={`weight-row${open ? " open" : ""}`}>
      <button
        type="button"
        className="head"
        aria-expanded={open}
        aria-controls={drawerId}
        onClick={() => onToggle(entry.localId)}
      >
        <span className="value">{formatWeight(inUnit(entry, displayUnit), displayUnit)}</span>
        <span className="when">{formatDateTime(entry.recordedAt)}</span>
        <ChevronDown className="chev" size={16} aria-hidden />
      </button>
      {open && (
        <EntryEditor
          id={drawerId}
          entry={entry}
          onSave={(saved) => onSave(entry.localId, saved)}
          onClose={() => onToggle(entry.localId)}
          onRemove={() => onRemove(entry.localId)}
        />
      )}
    </li>
  );
}

type EntryEditorProps = {
  id: string;
  entry: WeightEntry;
  onSave: (saved: SavedWeight) => void;
  onClose: () => void;
  onRemove: () => void;
};

function EntryEditor({ id, entry, onSave, onClose, onRemove }: Readonly<EntryEditorProps>) {
  const [draft, setDraft] = useState(() => editDraft(entry));
  const [invalid, setInvalid] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  const save = () => {
    const saved = resolveSave(draft.text, draft.unit);
    setInvalid(saved === null);
    if (saved) onSave(saved);
  };

  return (
    <div className="drawer" id={id}>
      <div className="entry">
        <Input
          ref={field}
          value={draft.text}
          invalid={invalid}
          inputMode="decimal"
          aria-label={`Weight in ${draft.unit}`}
          onChange={(event) => {
            setDraft({ ...draft, text: event.target.value });
            setInvalid(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !isImeComposing(event)) save();
            if (event.key === "Escape") onClose();
          }}
          fieldClassName="number"
        />
        <UnitSwitch value={draft.unit} onChange={(unit) => setDraft({ ...draft, unit })} label="Unit of this entry" />
      </div>
      {invalid && (
        <p className="note error" role="alert">
          {weightLimitMessage(draft.unit)}.
        </p>
      )}
      <div className="actions">
        <Button onClick={save} disabled={!draft.text.trim()}>
          Save
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>
      <HoldToRemove name={`${formatWeight(entry.weight, entry.unit)} entry`} onRemove={onRemove} />
    </div>
  );
}
