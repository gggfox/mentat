import { useMemo } from "react";
import { ChevronLeft, ChevronRight, Check } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { useHabitStore } from "@/stores/habitStore";
import { getWeekDates, todayStr } from "@/utils/habitUtils";
import type { Habit, HabitEntry } from "@/types/habit";

interface WeekViewProps {
  habit: Habit;
  weekStart: Date;
  onPrev: () => void;
  onNext: () => void;
}

export function WeekView({
  habit,
  weekStart,
  onPrev,
  onNext,
}: Readonly<WeekViewProps>) {
  const { colors } = useTheme();
  const toggleEntry = useHabitStore((s) => s.toggleEntry);
  const setEntryValue = useHabitStore((s) => s.setEntryValue);
  const allEntries = useHabitStore((s) => s.entries);

  const entryMap = useMemo(() => {
    const m = new Map<string, HabitEntry>();
    for (const e of allEntries) {
      if (e.habitId === habit.localId) m.set(e.date, e);
    }
    return m;
  }, [allEntries, habit.localId]);

  const dates = useMemo(() => getWeekDates(weekStart), [weekStart]);
  const today = todayStr();

  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  const rangeLabel = `${weekStart.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${weekEnd.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;

  return (
    <div>
      <div className="week-header-nav">
        <button
          onClick={onPrev}
          style={{ padding: 8, borderRadius: 8 }}
          aria-label="Previous week"
        >
          <ChevronLeft size={20} color={colors.text} />
        </button>
        <span style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
          {rangeLabel}
        </span>
        <button
          onClick={onNext}
          style={{ padding: 8, borderRadius: 8 }}
          aria-label="Next week"
        >
          <ChevronRight size={20} color={colors.text} />
        </button>
      </div>

      <div className="week-cards">
        {dates.map((dateStr) => {
          const d = new Date(dateStr + "T00:00:00");
          const entry = entryMap.get(dateStr);
          const isToday = dateStr === today;
          const completed = !!entry?.completed;

          return (
            <div
              key={dateStr}
              className={`week-card${isToday ? " today" : ""}`}
              tabIndex={0}
              role="button"
              aria-label={`${d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}${completed ? " - completed" : ""}`}
              onClick={() => toggleEntry(habit.localId, dateStr)}
            >
              <span className="day-name">
                {d.toLocaleDateString(undefined, { weekday: "short" })}
              </span>
              <span className="day-number">{d.getDate()}</span>

              <div
                className="toggle-circle"
                style={{
                  background: completed ? habit.color : "transparent",
                  borderColor: completed ? habit.color : colors.border,
                }}
              >
                {completed && (
                  <Check size={18} color={colors.iconOnAccent} />
                )}
              </div>

              {habit.type === "progress" && (
                <input
                  type="number"
                  className="input"
                  style={{
                    width: "100%",
                    textAlign: "center",
                    padding: "6px 8px",
                    fontSize: 14,
                  }}
                  placeholder="Step"
                  value={entry?.value ?? ""}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (!isNaN(val) && val > 0) {
                      setEntryValue(habit.localId, dateStr, val);
                    }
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
