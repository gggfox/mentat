import { Plus } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import type { TripStatus } from "@/stores/groceryStore";

interface TripBottomBarProps {
  itemCount: number;
  checkedCount: number;
  total: number;
  tripStatus: TripStatus;
  onAddPress: () => void;
}

export function TripBottomBar({
  itemCount,
  checkedCount,
  total,
  tripStatus,
  onAddPress,
}: Readonly<TripBottomBarProps>) {
  const { colors } = useTheme();

  return (
    <div className="bottom-bar">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div>
          <p style={{ fontSize: 13, color: colors.textSecondary }}>
            {itemCount} {itemCount === 1 ? "item" : "items"}
            {tripStatus !== "planning" &&
              ` · ${checkedCount}/${itemCount} checked`}
          </p>
          <p
            style={{
              fontSize: 22,
              fontWeight: 800,
              color: colors.text,
              marginTop: 2,
            }}
          >
            ${total.toFixed(2)}
          </p>
        </div>

        {tripStatus !== "completed" && (
          <button
            onClick={onAddPress}
            style={{
              display: "flex",
              alignItems: "center",
              background: colors.accent,
              padding: "12px 20px",
              borderRadius: 12,
              gap: 6,
            }}
          >
            <Plus size={20} color={colors.iconOnAccent} />
            <span
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: colors.iconOnAccent,
              }}
            >
              Add Item
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
