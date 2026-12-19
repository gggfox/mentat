import { useState, useMemo, useCallback } from "react";
import { CalendarDays, LayoutGrid, CalendarRange, Plus } from "lucide-react";
import { useHabitStore } from "@/stores/habitStore";
import { Button, Panel, TitleBar } from "@/components/ui";
import { HabitSegments } from "./HabitSegments";
import { YearView } from "./YearView";
import { MonthView } from "./MonthView";
import { WeekView } from "./WeekView";
import { HabitListPanel } from "./HabitListPanel";
import { HabitFormModal } from "./HabitFormModal";
import { DayDetailPanel } from "./DayDetailPanel";
import type { Habit } from "@/types/habit";
import "./habit.css";

type ViewMode = "year" | "month" | "week";

const VIEW_OPTIONS = [
  { value: "year" as ViewMode, label: "Year", icon: LayoutGrid },
  { value: "month" as ViewMode, label: "Month", icon: CalendarDays },
  { value: "week" as ViewMode, label: "Week", icon: CalendarRange },
];

export function HabitTrackerPage() {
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

  const activeHabits = useMemo(() => habits.filter((h) => !h.archived), [habits]);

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
    <div className="screen">
      <div className="scroll-area habit-page">
        <TitleBar title="Habits" />

        <div className="habit-toolbar">
          <HabitSegments label="View" options={VIEW_OPTIONS} value={viewMode} onChange={setViewMode} />
          {viewMode === "year" && (
            <div className="habit-year-nav">
              <Button variant="outline" size="xs" onClick={() => setYear((y) => y - 1)}>
                {year - 1}
              </Button>
              <span className="habit-year" aria-live="polite">
                {year}
              </span>
              <Button variant="outline" size="xs" onClick={() => setYear((y) => y + 1)}>
                {year + 1}
              </Button>
            </div>
          )}
        </div>

        <div className="habit-body">
          <div className="habit-main">
            {activeHabits.length === 0 ? (
              <div className="habit-empty">
                <CalendarDays size={72} aria-hidden />
                <h2>No habits yet</h2>
                <p>Create your first habit to start tracking.</p>
                <Button size="lg" icon={Plus} onClick={handleAdd}>
                  New habit
                </Button>
              </div>
            ) : !selectedHabit ? (
              <p className="habit-hint">Select a habit from the list</p>
            ) : (
              <>
                <div className="habit-chips">
                  {activeHabits.map((h) => {
                    const selected = h.localId === selectedHabit.localId;
                    return (
                      <button
                        type="button"
                        key={h.localId}
                        className="ch habit-chip"
                        aria-pressed={selected}
                        style={selected ? { background: h.color } : undefined}
                        onClick={() => handleSelect(h.localId)}
                      >
                        {h.name}
                      </button>
                    );
                  })}
                  <button type="button" className="ch habit-chip add" onClick={handleAdd}>
                    <Plus size={14} aria-hidden /> Add
                  </button>
                </div>

                <Panel className="habit-view">
                  {viewMode === "year" && <YearView habit={selectedHabit} year={year} />}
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
                </Panel>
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
      </div>

      <HabitFormModal visible={showForm} onDismiss={() => setShowForm(false)} editHabit={editHabit} />

      <DayDetailPanel visible={!!dayDetailDate} onDismiss={() => setDayDetailDate(null)} date={dayDetailDate ?? ""} />
    </div>
  );
}
