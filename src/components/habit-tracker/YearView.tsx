import { useMemo, useState, useCallback } from "react";
import { useTheme } from "@/context/ThemeContext";
import { useHabitStore } from "@/stores/habitStore";
import {
  generateYearGrid,
  getIntensityLevel,
  todayStr,
  formatDate,
} from "@/utils/habitUtils";
import type { Habit, HabitEntry } from "@/types/habit";

interface YearViewProps {
  habit: Habit;
  year: number;
}

const DAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];

function getIntensityColor(habit: Habit, level: 0 | 1 | 2 | 3 | 4): string {
  if (level === 0) return "transparent";
  const c = habit.color;
  const opacities = [0, 0.25, 0.5, 0.75, 1];
  return `color-mix(in srgb, ${c} ${opacities[level] * 100}%, transparent)`;
}

export function YearView({ habit, year }: Readonly<YearViewProps>) {
  const { colors } = useTheme();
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
        const d = new Date(cell.date + "T00:00:00");
        labels.push({
          label: d.toLocaleString(undefined, { month: "short" }),
          week: cell.week,
        });
        lastMonth = month;
      }
    }
    return labels;
  }, [cells]);

  const handleMouseEnter = useCallback(
    (e: React.MouseEvent, date: string, completed: boolean) => {
      const rect = (e.target as HTMLElement).getBoundingClientRect();
      setTooltip({
        x: rect.left + rect.width / 2,
        y: rect.top - 8,
        date,
        completed,
      });
    },
    []
  );

  const handleMouseLeave = useCallback(() => setTooltip(null), []);

  return (
    <div>
      <div className="year-month-labels" style={{ marginLeft: 36 }}>
        {monthLabels.map((ml) => (
          <span
            key={ml.label + ml.week}
            style={{
              position: "relative",
              left: ml.week * 17,
              width: 0,
            }}
          >
            {ml.label}
          </span>
        ))}
      </div>

      <div style={{ display: "flex" }}>
        <div className="year-day-labels">
          {DAY_LABELS.map((label, i) => (
            <span key={i}>{label}</span>
          ))}
        </div>

        <div className="year-grid-wrapper" style={{ flex: 1 }}>
          <div
            className="year-grid"
            style={{ gridTemplateColumns: `repeat(${totalWeeks}, 14px)` }}
          >
            {cells.map((cell) => {
              const entry = entryMap.get(cell.date);
              const level = getIntensityLevel(entry, habit);
              const isToday = cell.date === today;

              return (
                <div
                  key={cell.date}
                  className={`year-cell${isToday ? " today" : ""}`}
                  style={{
                    gridRow: cell.dayOfWeek + 1,
                    gridColumn: cell.week + 1,
                    background:
                      level > 0
                        ? getIntensityColor(habit, level)
                        : colors.border,
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`${formatDate(cell.date)}${entry?.completed ? " - completed" : ""}`}
                  onClick={() => toggleEntry(habit.localId, cell.date)}
                  onMouseEnter={(e) =>
                    handleMouseEnter(e, cell.date, !!entry?.completed)
                  }
                  onMouseLeave={handleMouseLeave}
                />
              );
            })}
          </div>
        </div>
      </div>

      {tooltip && (
        <div
          className="habit-tooltip"
          style={{
            left: tooltip.x,
            top: tooltip.y,
            transform: "translate(-50%, -100%)",
          }}
        >
          <div style={{ fontWeight: 600 }}>{formatDate(tooltip.date)}</div>
          <div style={{ color: colors.textSecondary }}>
            {tooltip.completed ? "Completed" : "Not completed"}
          </div>
        </div>
      )}
    </div>
  );
}
