import { Minus, Plus } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { IconButton } from "@/components/ui";
import { MAX_QUANTITY } from "@/utils/bounds";

interface QuantityControlProps {
  value: number;
  onChange: (newValue: number) => void;
  step?: number;
  min?: number;
  max?: number;
  formatValue?: (v: number) => string;
}

export function QuantityControl({
  value,
  onChange,
  step = 1,
  min = 0.1,
  max = MAX_QUANTITY,
  formatValue,
}: Readonly<QuantityControlProps>) {
  const { colors } = useTheme();

  const displayValue = formatValue ? formatValue(value) : String(value);

  const btnStyle: React.CSSProperties = {
    width: 28,
    height: 28,
    padding: 0,
    borderRadius: 14,
    background: colors.background,
    border: `1px solid ${colors.border}`,
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <IconButton
        icon={Minus}
        label="Decrease"
        size={16}
        onClick={() => onChange(Math.max(min, value - step))}
        style={btnStyle}
      />

      <span
        style={{
          fontSize: 15,
          fontWeight: 600,
          color: colors.text,
          minWidth: 24,
          textAlign: "center",
        }}
      >
        {displayValue}
      </span>

      <IconButton
        icon={Plus}
        label="Increase"
        size={16}
        onClick={() => onChange(Math.min(max, value + step))}
        style={btnStyle}
      />
    </div>
  );
}
