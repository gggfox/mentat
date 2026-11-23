import { useMemo } from "react";
import { Plus, Archive, Trash2, Flame, Pencil } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { useHabitStore } from "@/stores/habitStore";
import { getHabitStats } from "@/utils/habitUtils";
import type { Habit } from "@/types/habit";
import { Button, IconButton } from "@/components/ui";

interface HabitListPanelProps {
  selectedHabitId: string | null;
  onSelect: (localId: string) => void;
  onAdd: () => void;
  onEdit: (habit: Habit) => void;
  showArchived: boolean;
  onToggleArchived: () => void;
}

export function HabitListPanel({
  selectedHabitId,
  onSelect,
  onAdd,
  onEdit,
  showArchived,
  onToggleArchived,
}: Readonly<HabitListPanelProps>) {
  const { colors } = useTheme();
  const habits = useHabitStore((s) => s.habits);
  const entries = useHabitStore((s) => s.entries);
  const archiveHabit = useHabitStore((s) => s.archiveHabit);
  const removeHabit = useHabitStore((s) => s.removeHabit);

  const filteredHabits = useMemo(
    () => habits.filter((h) => (showArchived ? h.archived : !h.archived)),
    [habits, showArchived]
  );

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 12,
        }}
      >
        <h3 style={{ fontSize: 14, fontWeight: 700, color: colors.text }}>
          {showArchived ? "Archived" : "Habits"}
        </h3>
        <div style={{ display: "flex", gap: 6 }}>
          <Button variant="secondary" size="xs" onClick={onToggleArchived}>
            {showArchived ? "Active" : "Archived"}
          </Button>
          <Button size="xs" icon={Plus} onClick={onAdd}>
            Add
          </Button>
        </div>
      </div>

      {filteredHabits.length === 0 && (
        <p
          style={{
            fontSize: 13,
            color: colors.textSecondary,
            textAlign: "center",
            padding: "20px 0",
          }}
        >
          {showArchived ? "No archived habits" : "No habits yet"}
        </p>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {filteredHabits.map((habit) => {
          const habitEntries = entries.filter(
            (e) => e.habitId === habit.localId
          );
          const stats = getHabitStats(habitEntries, habit);
          const isSelected = selectedHabitId === habit.localId;

          return (
            <div
              key={habit.localId}
              className={`habit-list-item${isSelected ? " active" : ""}`}
              onClick={() => onSelect(habit.localId)}
            >
              <div
                className="habit-color-dot"
                style={{ background: habit.color }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 600,
                    color: colors.text,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {habit.name}
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 2 }}>
                  {habit.type === "daily" && stats.currentStreak > 0 && (
                    <span
                      className="streak-badge"
                      style={{
                        background: `color-mix(in srgb, ${habit.color} 20%, transparent)`,
                        color: habit.color,
                      }}
                    >
                      <Flame size={10} />
                      {stats.currentStreak}d
                    </span>
                  )}
                  {habit.type === "progress" &&
                    stats.progressPercent !== undefined && (
                      <span
                        style={{
                          fontSize: 12,
                          color: colors.textSecondary,
                          fontWeight: 600,
                        }}
                      >
                        {Math.round(stats.progressPercent * 100)}%
                      </span>
                    )}
                  <span
                    style={{
                      fontSize: 11,
                      color: colors.textTertiary,
                    }}
                  >
                    {stats.totalCompleted} done
                  </span>
                </div>
              </div>

              {!showArchived && (
                <div
                  style={{ display: "flex", gap: 2 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <IconButton
                    icon={Pencil}
                    label="Edit habit"
                    size={14}
                    onClick={() => onEdit(habit)}
                  />
                  <IconButton
                    icon={Archive}
                    label="Archive habit"
                    size={14}
                    onClick={() => archiveHabit(habit.localId)}
                  />
                </div>
              )}

              {showArchived && (
                <IconButton
                  icon={Trash2}
                  label="Delete habit"
                  size={14}
                  tone="danger"
                  style={{ color: "#EF4444" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeHabit(habit.localId);
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
