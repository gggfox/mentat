import { Pencil, ShoppingCart, CheckCircle2 } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import type { TripStatus } from "@/stores/groceryStore";
import { STATUS_STEPS, STATUS_CONFIG } from "@/constants/TripStatus";

const ICONS: Record<string, React.FC<{ size: number; color: string }>> = {
  pencil: Pencil,
  cart: ShoppingCart,
  "check-circle": CheckCircle2,
};

interface StatusStepperProps {
  currentStatus: TripStatus;
  onStatusChange: (status: TripStatus) => void;
}

export function StatusStepper({
  currentStatus,
  onStatusChange,
}: Readonly<StatusStepperProps>) {
  const { colors } = useTheme();

  return (
    <div style={{ display: "flex", gap: 8 }}>
      {STATUS_STEPS.map((s) => {
        const cfg = STATUS_CONFIG[s];
        const isActive = currentStatus === s;
        const Icon = ICONS[cfg.icon];
        return (
          <button
            key={s}
            onClick={() => onStatusChange(s)}
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "8px 0",
              borderRadius: 10,
              background: isActive ? cfg.color + "20" : "transparent",
              border: `1px solid ${isActive ? cfg.color : colors.border}`,
              gap: 4,
            }}
          >
            {Icon && (
              <Icon
                size={14}
                color={isActive ? cfg.color : colors.disabled}
              />
            )}
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: isActive ? cfg.color : colors.disabled,
              }}
            >
              {cfg.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
