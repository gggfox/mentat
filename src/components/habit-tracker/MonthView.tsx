import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "@/components/ui";
import { useHabitStore } from "@/stores/habitStore";
import { generateMonthGrid, todayStr, formatMonthYear } from "@/utils/habitUtils";
import type { Habit, HabitEntry } from "@/types/habit";

interface MonthViewProps {
  habit: Habit;
  year: number;
  month: number;
  onPrev: () => void;
  onNext: () => void;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function MonthView({ habit, year, month, onPrev, onNext }: Readonly<MonthViewProps>) {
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
      <div className="habit-nav">
        <IconButton icon={ChevronLeft} label="Previous month" size={20} tone="strong" onClick={onPrev} />
        <h2 className="habit-nav-title">{formatMonthYear(year, month)}</h2>
        <IconButton icon={ChevronRight} label="Next month" size={20} tone="strong" onClick={onNext} />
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

          if (!cell.isCurrentMonth) {
            return (
              <div key={cell.date} className="month-cell outside" aria-hidden="true">
                <span>{dayNum}</span>
              </div>
            );
          }

          return (
            <button
              type="button"
              key={cell.date}
              className={`ch month-cell${isToday ? " today" : ""}`}
              aria-label={cell.date}
              aria-pressed={!!entry?.completed}
              onClick={() => toggleEntry(habit.localId, cell.date)}
            >
              <span>{dayNum}</span>
              {entry?.completed && <span className="completion-dot" style={{ background: habit.color }} />}
              {habit.type === "progress" && entry?.value && <span className="month-value">{entry.value}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
