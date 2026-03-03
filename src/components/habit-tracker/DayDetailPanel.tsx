import { useMemo } from "react";
import { Check, X } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { useHabitStore } from "@/stores/habitStore";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { formatDate } from "@/utils/habitUtils";

interface DayDetailPanelProps {
  visible: boolean;
  onDismiss: () => void;
  date: string;
}

export function DayDetailPanel({
  visible,
  onDismiss,
  date,
}: Readonly<DayDetailPanelProps>) {
  const { colors } = useTheme();
  const allHabits = useHabitStore((s) => s.habits);
  const allEntries = useHabitStore((s) => s.entries);
  const toggleEntry = useHabitStore((s) => s.toggleEntry);
  const setEntryValue = useHabitStore((s) => s.setEntryValue);

  const habits = useMemo(
    () => allHabits.filter((h) => !h.archived),
    [allHabits]
  );
  const entries = useMemo(
    () => allEntries.filter((e) => e.date === date),
    [allEntries, date]
  );

  return (
    <BottomSheetModal visible={visible} onDismiss={onDismiss} position="center">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 16,
        }}
      >
        <h2
          style={{
            fontSize: 18,
            fontWeight: 700,
            color: colors.text,
          }}
        >
          {formatDate(date)}
        </h2>
        <button
          onClick={onDismiss}
          style={{ padding: 4, borderRadius: 6 }}
          aria-label="Close"
        >
          <X size={20} color={colors.textSecondary} />
        </button>
      </div>

      {habits.length === 0 && (
        <p style={{ color: colors.textSecondary, fontSize: 14 }}>
          No habits to show
        </p>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {habits.map((habit) => {
          const entry = entries.find((e) => e.habitId === habit.localId);
          const completed = !!entry?.completed;

          return (
            <div
              key={habit.localId}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 12px",
                borderRadius: 10,
                background: colors.background,
              }}
            >
              <button
                onClick={() => toggleEntry(habit.localId, date)}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: completed ? habit.color : "transparent",
                  border: `2px solid ${completed ? habit.color : colors.border}`,
                  flexShrink: 0,
                }}
                aria-label={`Toggle ${habit.name}`}
              >
                {completed && (
                  <Check size={16} color={colors.iconOnAccent} />
                )}
              </button>

              <div style={{ flex: 1, minWidth: 0 }}>
                <span
                  style={{
                    fontSize: 14,
                    fontWeight: 600,
                    color: colors.text,
                    textDecoration: completed ? "line-through" : "none",
                    opacity: completed ? 0.6 : 1,
                  }}
                >
                  {habit.name}
                </span>
              </div>

              {habit.type === "progress" && (
                <input
                  type="number"
                  className="input"
                  style={{
                    width: 70,
                    textAlign: "center",
                    padding: "6px 8px",
                    fontSize: 14,
                  }}
                  placeholder="#"
                  value={entry?.value ?? ""}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (!isNaN(val) && val > 0) {
                      setEntryValue(habit.localId, date, val);
                    }
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </BottomSheetModal>
  );
}
