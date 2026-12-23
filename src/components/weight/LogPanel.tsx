import { useEffect, useRef, useState } from "react";
import { Plus } from "@/components/ui/icons";
import { Button, Input, Panel, SectionHeading } from "@/components/ui";
import { isImeComposing } from "@/utils/isImeComposing";
import { weightLimitMessage, type WeightUnit } from "@/lib/weightUnits";
import { useWeight } from "@/context/WeightContext";
import { nowInput, type SavedWeight } from "./weightView";
import { SavePrompt } from "./SavePrompt";
import { useSaveFlow } from "./useSaveFlow";
import { UnitSwitch } from "./UnitSwitch";
import "./weight.css";

const PLACEHOLDERS: Record<WeightUnit, string> = { kg: "e.g. 75.5", lb: "e.g. 165.5" };

type LogPanelProps = {
  active: boolean;
  unit: WeightUnit;
  onUnitChange: (unit: WeightUnit) => void;
  onSave: (saved: SavedWeight) => void;
};

export function LogPanel({ active, unit, onUnitChange, onSave }: Readonly<LogPanelProps>) {
  const [text, setText] = useState("");
  const [date, setDate] = useState(nowInput);
  const { entries } = useWeight();
  const flow = useSaveFlow(entries, null, (saved) => {
    onSave(saved);
    setText("");
    setDate(nowInput());
  });
  const invalid = flow.invalid === "weight";
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!active) return;
    setDate(nowInput());
    input.current?.focus({ preventScroll: true });
  }, [active]);

  const save = () => {
    flow.attempt({ text, unit, date });
  };

  return (
    <Panel className="weight-log">
      <SectionHeading>Log weight</SectionHeading>
      <div className="entry">
        <Input
          ref={input}
          value={text}
          invalid={invalid}
          inputMode="decimal"
          placeholder={PLACEHOLDERS[unit]}
          aria-label={`Weight in ${unit}`}
          aria-describedby="weight-log-note"
          onChange={(event) => {
            setText(event.target.value);
            flow.setInvalid(null);
            flow.dismiss();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !isImeComposing(event)) save();
          }}
          fieldClassName="number"
        />
        <UnitSwitch value={unit} onChange={onUnitChange} label="Unit" />
      </div>
      <Input
        type="datetime-local"
        value={date}
        max={nowInput()}
        invalid={flow.invalid === "date"}
        aria-label="Date and time"
        onChange={(event) => {
          setDate(event.target.value);
          flow.setInvalid(null);
          flow.dismiss();
        }}
      />
      {flow.pending && (
        <SavePrompt pending={flow.pending} onSave={flow.confirm} onFix={flow.fix} onEdit={flow.dismiss} />
      )}
      <Button icon={Plus} fullWidth onClick={save} disabled={!text.trim()}>
        Save weight
      </Button>
      <p
        className={`note${flow.invalid ? " error" : ""}`}
        id="weight-log-note"
        role={flow.invalid ? "alert" : undefined}
      >
        {flow.invalid === "date" && "Choose a date and time that is not in the future."}
        {invalid && `${weightLimitMessage(unit)}.`}
        {!flow.invalid && `Weight in ${unit}.`}
      </p>
    </Panel>
  );
}
