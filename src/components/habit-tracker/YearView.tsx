import { useMemo, useState, useCallback } from "react";
import { useHabitStore } from "@/stores/habitStore";
import { generateYearGrid, getIntensityLevel, todayStr, formatDate } from "@/utils/habitUtils";
import type { Habit, HabitEntry } from "@/types/habit";
import { PeriodNav } from "./PeriodNav";

interface YearViewProps {
  habit: Habit;
  year: number;
  onPrev: () => void;
  onNext: () => void;
}

const DAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];

function getIntensityColor(habit: Habit, level: 0 | 1 | 2 | 3 | 4): string {
  if (level === 0) return "transparent";
  const c = habit.color;
  const opacities = [0, 0.25, 0.5, 0.75, 1];
  return `color-mix(in srgb, ${c} ${opacities[level] * 100}%, transparent)`;
}

function intensityImage(habit: Habit, level: 0 | 1 | 2 | 3 | 4): string {
  const mix = getIntensityColor(habit, level);
  return `linear-gradient(${mix}, ${mix})`;
}

export function YearView({ habit, year, onPrev, onNext }: Readonly<YearViewProps>) {
  const toggleEntry = useHabitStore((s) => s.toggleEntry);
  const allEntries = useHabitStore((s) => s.entries);

  const entryMap = useMemo(() => {
    const m = new Map<string, HabitEntry>();
    const prefix = `${year}-`;
    for (const e of allEntries) {
      if (e.habitId === habit.localId && e.date.startsWith(prefix)) {
        m.set(e.date, e);
      }
    }
    return m;
  }, [allEntries, habit.localId, year]);

  const cells = useMemo(() => generateYearGrid(year), [year]);
  const today = todayStr();

  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    date: string;
    completed: boolean;
  } | null>(null);

  const totalWeeks = useMemo(() => {
    if (cells.length === 0) return 0;
    return cells[cells.length - 1].week + 1;
  }, [cells]);

  const monthLabels = useMemo(() => {
    const labels: { label: string; week: number }[] = [];
    let lastMonth = -1;
    for (const cell of cells) {
      const month = parseInt(cell.date.slice(5, 7), 10);
      if (month !== lastMonth) {
        const d = new Date(`${cell.date}T00:00:00`);
        labels.push({
          label: d.toLocaleString(undefined, { month: "short" }),
          week: cell.week,
        });
        lastMonth = month;
      }
    }
    return labels;
  }, [cells]);

  const handleMouseEnter = useCallback((e: React.SyntheticEvent, date: string, completed: boolean) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({
      x: rect.left + rect.width / 2,
      y: rect.top - 8,
      date,
      completed,
    });
  }, []);

  const handleMouseLeave = useCallback(() => setTooltip(null), []);

  return (
    <div>
      <PeriodNav unit="year" title={String(year)} onPrev={onPrev} onNext={onNext} />
      <div className="year-body">
        <div className="year-day-labels">
          {DAY_LABELS.map((label, i) => (
            <span key={i}>{label}</span>
          ))}
        </div>

        <div className="year-grid-wrapper">
          <div className="year-scroll">
            <div className="year-month-labels">
              {monthLabels.map((ml) => (
                <span
                  key={ml.label + ml.week}
                  style={{
                    position: "relative",
                    left: `calc(var(--year-step) * ${ml.week})`,
                    width: 0,
                  }}
                >
                  {ml.label}
                </span>
              ))}
            </div>
            <div className="year-grid" style={{ gridTemplateColumns: `repeat(${totalWeeks}, var(--year-cell))` }}>
              {cells.map((cell) => {
                const entry = entryMap.get(cell.date);
                const level = getIntensityLevel(entry, habit);
                const isToday = cell.date === today;

                return (
                  <button
                    type="button"
                    key={cell.date}
                    className={`year-cell${isToday ? " today" : ""}`}
                    style={{
                      gridRow: cell.dayOfWeek + 1,
                      gridColumn: cell.week + 1,
                      ...(level > 0 ? { backgroundImage: intensityImage(habit, level) } : {}),
                    }}
                    aria-label={`${formatDate(cell.date)}${entry?.completed ? " - completed" : ""}`}
                    aria-pressed={!!entry?.completed}
                    onClick={() => toggleEntry(habit.localId, cell.date)}
                    onMouseEnter={(e) => handleMouseEnter(e, cell.date, !!entry?.completed)}
                    onMouseLeave={handleMouseLeave}
                    onFocus={(e) => handleMouseEnter(e, cell.date, !!entry?.completed)}
                    onBlur={handleMouseLeave}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {tooltip && (
        <div
          className="ch habit-tooltip"
          style={{
            left: tooltip.x,
            top: tooltip.y,
            transform: "translate(-50%, -100%)",
          }}
          role="status"
        >
          <b>{formatDate(tooltip.date)}</b>
          <div>{tooltip.completed ? "Completed" : "Not completed"}</div>
        </div>
      )}
    </div>
  );
}
