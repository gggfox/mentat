import { Minus, Plus } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";

interface QuantityControlProps {
  value: number;
  onChange: (newValue: number) => void;
  step?: number;
  min?: number;
  formatValue?: (v: number) => string;
}

export function QuantityControl({
  value,
  onChange,
  step = 1,
  min = 0.1,
  formatValue,
}: Readonly<QuantityControlProps>) {
  const { colors } = useTheme();

  const displayValue = formatValue ? formatValue(value) : String(value);

  const btnStyle: React.CSSProperties = {
    width: 28,
    height: 28,
    borderRadius: 14,
    background: colors.background,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    border: `1px solid ${colors.border}`,
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <button
        onClick={() => onChange(Math.max(min, value - step))}
        style={btnStyle}
      >
        <Minus size={16} color={colors.textSecondary} />
      </button>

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

      <button onClick={() => onChange(value + step)} style={btnStyle}>
        <Plus size={16} color={colors.textSecondary} />
      </button>
    </div>
  );
}
