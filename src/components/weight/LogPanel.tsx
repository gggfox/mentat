import { useEffect, useRef, useState } from "react";
import { Plus } from "@/components/ui/icons";
import { Button, Input, Panel, SectionHeading } from "@/components/ui";
import { isImeComposing } from "@/utils/isImeComposing";
import { weightLimitMessage, type WeightUnit } from "@/lib/weightUnits";
import { resolveSave, type SavedWeight } from "./weightView";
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
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (active) input.current?.focus({ preventScroll: true });
  }, [active]);

  const save = () => {
    const saved = resolveSave(text, unit);
    setInvalid(saved === null);
    if (!saved) return;
    onSave(saved);
    setText("");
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
            setInvalid(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !isImeComposing(event)) save();
          }}
          fieldClassName="number"
        />
        <UnitSwitch value={unit} onChange={onUnitChange} label="Unit" />
      </div>
      <Button icon={Plus} fullWidth onClick={save} disabled={!text.trim()}>
        Save weight
      </Button>
      <p className={`note${invalid ? " error" : ""}`} id="weight-log-note" role={invalid ? "alert" : undefined}>
        {invalid ? `${weightLimitMessage(unit)}.` : `Weight in ${unit}. Recorded with the current time.`}
      </p>
    </Panel>
  );
}
