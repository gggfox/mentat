import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { useHabitStore } from "@/stores/habitStore";
import {
  generateMonthGrid,
  todayStr,
  formatMonthYear,
} from "@/utils/habitUtils";
import type { Habit, HabitEntry } from "@/types/habit";

interface MonthViewProps {
  habit: Habit;
  year: number;
  month: number;
  onPrev: () => void;
  onNext: () => void;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function MonthView({
  habit,
  year,
  month,
  onPrev,
  onNext,
}: Readonly<MonthViewProps>) {
  const { colors } = useTheme();
  const toggleEntry = useHabitStore((s) => s.toggleEntry);
  const allEntries = useHabitStore((s) => s.entries);

  const entryMap = useMemo(() => {
    const m = new Map<string, HabitEntry>();
    for (const e of allEntries) {
      if (e.habitId === habit.localId) m.set(e.date, e);
    }
    return m;
  }, [allEntries, habit.localId]);

  const cells = useMemo(() => generateMonthGrid(year, month), [year, month]);
  const today = todayStr();

  return (
    <div>
      <div className="month-header-nav">
        <button
          onClick={onPrev}
          style={{ padding: 8, borderRadius: 8 }}
          aria-label="Previous month"
        >
          <ChevronLeft size={20} color={colors.text} />
        </button>
        <span style={{ fontSize: 18, fontWeight: 700, color: colors.text }}>
          {formatMonthYear(year, month)}
        </span>
        <button
          onClick={onNext}
          style={{ padding: 8, borderRadius: 8 }}
          aria-label="Next month"
        >
          <ChevronRight size={20} color={colors.text} />
        </button>
      </div>

      <div className="month-grid">
        {WEEKDAYS.map((d) => (
          <div key={d} className="month-day-header">
            {d}
          </div>
        ))}

        {cells.map((cell) => {
          const entry = entryMap.get(cell.date);
          const isToday = cell.date === today;
          const dayNum = parseInt(cell.date.slice(8, 10), 10);

          return (
            <div
              key={cell.date}
              className={`month-cell${!cell.isCurrentMonth ? " outside" : ""}${isToday ? " today" : ""}`}
              tabIndex={cell.isCurrentMonth ? 0 : -1}
              role="button"
              aria-label={cell.date}
              onClick={() => {
                if (cell.isCurrentMonth) {
                  toggleEntry(habit.localId, cell.date);
                }
              }}
            >
              <span>{dayNum}</span>
              {entry?.completed && cell.isCurrentMonth && (
                <div
                  className="completion-dot"
                  style={{ background: habit.color }}
                />
              )}
              {habit.type === "progress" && entry?.value && cell.isCurrentMonth && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: habit.color,
                    marginTop: 1,
                  }}
                >
                  {entry.value}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
