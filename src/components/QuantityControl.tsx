import { Minus, Plus } from "@/components/ui/icons";
import { IconButton } from "@/components/ui";
import { MAX_QUANTITY } from "@/utils/bounds";
import "@/components/trip/trip.css";

interface QuantityControlProps {
  value: number;
  onChange: (newValue: number) => void;
  step?: number;
  min?: number;
  max?: number;
  formatValue?: (v: number) => string;
  label?: string;
}

export function QuantityControl({
  value,
  onChange,
  step = 1,
  min = 0.1,
  max = MAX_QUANTITY,
  formatValue,
  label = "",
}: Readonly<QuantityControlProps>) {
  const displayValue = formatValue ? formatValue(value) : String(value);
  const suffix = label ? ` ${label}` : "";

  return (
    <div className="quantity-control">
      <IconButton
        icon={Minus}
        label={`Decrease${suffix}`}
        size={18}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - step))}
      />
      <output className="value" aria-live="polite">
        {displayValue}
      </output>
      <IconButton
        icon={Plus}
        label={`Increase${suffix}`}
        size={18}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
      />
    </div>
  );
}
