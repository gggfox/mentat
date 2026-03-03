import { useState, useMemo, useCallback } from "react";
import { CalendarDays, LayoutGrid, CalendarRange, Plus } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { useHabitStore } from "@/stores/habitStore";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { EmptyState } from "@/components/EmptyState";
import { YearView } from "./YearView";
import { MonthView } from "./MonthView";
import { WeekView } from "./WeekView";
import { HabitListPanel } from "./HabitListPanel";
import { HabitFormModal } from "./HabitFormModal";
import { DayDetailPanel } from "./DayDetailPanel";
import type { Habit } from "@/types/habit";

type ViewMode = "year" | "month" | "week";

const VIEW_OPTIONS = [
  { value: "year" as ViewMode, label: "Year", icon: LayoutGrid },
  { value: "month" as ViewMode, label: "Month", icon: CalendarDays },
  { value: "week" as ViewMode, label: "Week", icon: CalendarRange },
];

export function HabitTrackerPage() {
  const { colors } = useTheme();
  const habits = useHabitStore((s) => s.habits);

  const [viewMode, setViewMode] = useState<ViewMode>("year");
  const [selectedHabitId, setSelectedHabitId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editHabit, setEditHabit] = useState<Habit | undefined>();
  const [showArchived, setShowArchived] = useState(false);
  const [dayDetailDate, setDayDetailDate] = useState<string | null>(null);

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [weekStart, setWeekStart] = useState(() => {
    const d = new Date();
    const dow = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - dow);
    d.setHours(0, 0, 0, 0);
    return d;
  });

  const activeHabits = useMemo(
    () => habits.filter((h) => !h.archived),
    [habits]
  );

  const selectedHabit = useMemo(() => {
    if (selectedHabitId) {
      return activeHabits.find((h) => h.localId === selectedHabitId);
    }
    return activeHabits[0] ?? null;
  }, [selectedHabitId, activeHabits]);

  const handleSelect = useCallback((localId: string) => {
    setSelectedHabitId(localId);
  }, []);

  const handleAdd = useCallback(() => {
    setEditHabit(undefined);
    setShowForm(true);
  }, []);

  const handleEdit = useCallback((habit: Habit) => {
    setEditHabit(habit);
    setShowForm(true);
  }, []);

  const handlePrevMonth = useCallback(() => {
    setMonth((prev) => {
      if (prev === 1) {
        setYear((y) => y - 1);
        return 12;
      }
      return prev - 1;
    });
  }, []);

  const handleNextMonth = useCallback(() => {
    setMonth((prev) => {
      if (prev === 12) {
        setYear((y) => y + 1);
        return 1;
      }
      return prev + 1;
    });
  }, []);

  const handlePrevWeek = useCallback(() => {
    setWeekStart((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() - 7);
      return d;
    });
  }, []);

  const handleNextWeek = useCallback(() => {
    setWeekStart((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() + 7);
      return d;
    });
  }, []);

  return (
    <div className="habit-page">
      <ScreenHeader title="Habits">
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ flex: 1 }}>
            <SegmentedControl
              options={VIEW_OPTIONS}
              value={viewMode}
              onChange={setViewMode}
            />
          </div>
          {viewMode === "year" && (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                onClick={() => setYear((y) => y - 1)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 600,
                  color: colors.textSecondary,
                  border: `1px solid ${colors.border}`,
                }}
              >
                {year - 1}
              </button>
              <span
                style={{ fontSize: 15, fontWeight: 700, color: colors.text }}
              >
                {year}
              </span>
              <button
                onClick={() => setYear((y) => y + 1)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 600,
                  color: colors.textSecondary,
                  border: `1px solid ${colors.border}`,
                }}
              >
                {year + 1}
              </button>
            </div>
          )}
        </div>
      </ScreenHeader>

      <div className="habit-page-body">
        <div className="habit-main">
          {activeHabits.length === 0 ? (
            <div>
              <EmptyState
                icon={CalendarDays}
                title="No habits yet"
                subtitle="Create your first habit to start tracking"
              />
              <div style={{ textAlign: "center", marginTop: 20 }}>
                <button
                  onClick={handleAdd}
                  style={{
                    padding: "12px 24px",
                    borderRadius: 12,
                    background: colors.accent,
                    color: colors.iconOnAccent,
                    fontWeight: 600,
                    fontSize: 15,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Plus size={18} />
                  New Habit
                </button>
              </div>
            </div>
          ) : !selectedHabit ? (
            <p
              style={{
                color: colors.textSecondary,
                textAlign: "center",
                padding: "40px 0",
              }}
            >
              Select a habit from the list
            </p>
          ) : (
            <>
              {/* Mobile habit selector */}
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  overflowX: "auto",
                  marginBottom: 16,
                  paddingBottom: 4,
                }}
                className="hide-desktop"
              >
                {activeHabits.map((h) => (
                  <button
                    key={h.localId}
                    onClick={() => handleSelect(h.localId)}
                    style={{
                      padding: "6px 14px",
                      borderRadius: 20,
                      fontSize: 13,
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                      border: `2px solid ${h.localId === selectedHabit.localId ? h.color : colors.border}`,
                      background:
                        h.localId === selectedHabit.localId
                          ? `color-mix(in srgb, ${h.color} 15%, transparent)`
                          : "transparent",
                      color:
                        h.localId === selectedHabit.localId
                          ? h.color
                          : colors.textSecondary,
                    }}
                  >
                    {h.name}
                  </button>
                ))}
                <button
                  onClick={handleAdd}
                  style={{
                    padding: "6px 14px",
                    borderRadius: 20,
                    fontSize: 13,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    border: `2px dashed ${colors.border}`,
                    color: colors.textSecondary,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <Plus size={14} /> Add
                </button>
              </div>

              {viewMode === "year" && (
                <YearView habit={selectedHabit} year={year} />
              )}
              {viewMode === "month" && (
                <MonthView
                  habit={selectedHabit}
                  year={year}
                  month={month}
                  onPrev={handlePrevMonth}
                  onNext={handleNextMonth}
                />
              )}
              {viewMode === "week" && (
                <WeekView
                  habit={selectedHabit}
                  weekStart={weekStart}
                  onPrev={handlePrevWeek}
                  onNext={handleNextWeek}
                />
              )}
            </>
          )}
        </div>

        <div className="habit-sidebar">
          <HabitListPanel
            selectedHabitId={selectedHabit?.localId ?? null}
            onSelect={handleSelect}
            onAdd={handleAdd}
            onEdit={handleEdit}
            showArchived={showArchived}
            onToggleArchived={() => setShowArchived((v) => !v)}
          />
        </div>
      </div>

      <HabitFormModal
        visible={showForm}
        onDismiss={() => setShowForm(false)}
        editHabit={editHabit}
      />

      <DayDetailPanel
        visible={!!dayDetailDate}
        onDismiss={() => setDayDetailDate(null)}
        date={dayDetailDate ?? ""}
      />
    </div>
  );
}
