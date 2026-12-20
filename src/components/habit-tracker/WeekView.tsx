import { useMemo } from "react";
import { Checkbox, Input } from "@/components/ui";
import { useHabitStore } from "@/stores/habitStore";
import { getWeekDates, todayStr } from "@/utils/habitUtils";
import type { Habit, HabitEntry } from "@/types/habit";
import { PeriodNav } from "./PeriodNav";
import { habitStyle } from "./habitStyle";

interface WeekViewProps {
  habit: Habit;
  weekStart: Date;
  onPrev: () => void;
  onNext: () => void;
}

export function WeekView({ habit, weekStart, onPrev, onNext }: Readonly<WeekViewProps>) {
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
      <PeriodNav unit="week" title={rangeLabel} onPrev={onPrev} onNext={onNext} />

      <div className="week-cards">
        {dates.map((dateStr) => {
          const d = new Date(`${dateStr}T00:00:00`);
          const entry = entryMap.get(dateStr);
          const isToday = dateStr === today;
          const label = d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

          return (
            <div key={dateStr} className={`ch week-card${isToday ? " today" : ""}`} style={habitStyle(habit.color)}>
              <span className="day-name">{d.toLocaleDateString(undefined, { weekday: "short" })}</span>
              <span className="day-number">{d.getDate()}</span>

              <Checkbox
                checked={!!entry?.completed}
                label={label}
                onChange={() => toggleEntry(habit.localId, dateStr)}
              />

              {habit.type === "progress" && (
                <Input
                  type="number"
                  aria-label={`Steps on ${label}`}
                  placeholder="Step"
                  value={entry?.value ?? ""}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (!Number.isNaN(val) && val > 0) {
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
