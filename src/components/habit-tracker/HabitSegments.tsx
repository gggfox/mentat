import type { IconComponent } from "@/components/ui/icons";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: IconComponent;
}

interface HabitSegmentsProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}

export function HabitSegments<T extends string>({ options, value, onChange, label }: Readonly<HabitSegmentsProps<T>>) {
  return (
    <fieldset className="habit-segments">
      <legend>{label}</legend>
      {options.map(({ value: optionValue, label: optionLabel, icon: Icon }) => (
        <button
          type="button"
          key={optionValue}
          className="ch habit-seg"
          aria-pressed={value === optionValue}
          onClick={() => onChange(optionValue)}
        >
          {Icon && <Icon size={16} aria-hidden />}
          <span>{optionLabel}</span>
        </button>
      ))}
    </fieldset>
  );
}
