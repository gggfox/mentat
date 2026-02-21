import type { LucideIcon } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";

export interface SegmentOption<T extends string = string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

interface SegmentedControlProps<T extends string = string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

export function SegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
}: Readonly<SegmentedControlProps<T>>) {
  const { colors } = useTheme();

  return (
    <div
      style={{
        display: "flex",
        background: colors.card,
        borderRadius: 12,
        padding: 4,
        border: `1px solid ${colors.border}`,
      }}
    >
      {options.map((option) => {
        const isActive = value === option.value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            onClick={() => onChange(option.value)}
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "10px 0",
              borderRadius: 10,
              background: isActive ? colors.accent : "transparent",
              gap: 6,
            }}
          >
            {Icon && (
              <Icon
                size={16}
                color={isActive ? colors.iconOnAccent : colors.textSecondary}
              />
            )}
            <span
              style={{
                fontSize: 14,
                fontWeight: 600,
                color: isActive ? colors.iconOnAccent : colors.textSecondary,
              }}
            >
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
