import { WeightUnit } from "@/lib/weightUnits";
import "./weight.css";

const UNITS = [WeightUnit.Kg, WeightUnit.Lb];

type UnitSwitchProps = {
  value: WeightUnit;
  onChange: (unit: WeightUnit) => void;
  label: string;
};

export function UnitSwitch({ value, onChange, label }: Readonly<UnitSwitchProps>) {
  return (
    <fieldset className="weight-units">
      <legend className="sr-only">{label}</legend>
      {UNITS.map((unit) => (
        <button type="button" key={unit} aria-pressed={value === unit} onClick={() => onChange(unit)}>
          {unit}
        </button>
      ))}
    </fieldset>
  );
}
