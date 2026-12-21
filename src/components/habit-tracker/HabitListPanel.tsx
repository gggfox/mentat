import { useMemo, useState } from "react";
import { Plus, Archive, ChevronDown, Flame, Pencil } from "@/components/ui/icons";
import { useHabitStore } from "@/stores/habitStore";
import { getHabitStats } from "@/utils/habitUtils";
import type { Habit, HabitEntry } from "@/types/habit";
import { Button, HoldToRemove, IconButton, SectionHeading, UndoRow, useUndoableRemove } from "@/components/ui";

interface HabitListPanelProps {
  selectedHabitId: string | null;
  onSelect: (localId: string) => void;
  onAdd: () => void;
  onEdit: (habit: Habit) => void;
  showArchived: boolean;
  onToggleArchived: () => void;
}

interface HabitRowProps {
  habit: Habit;
  entries: HabitEntry[];
  selected: boolean;
  archived: boolean;
  open: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onToggle: () => void;
  onRemove: () => void;
}

function HabitRow({
  habit,
  entries,
  selected,
  archived,
  open,
  onSelect,
  onEdit,
  onArchive,
  onToggle,
  onRemove,
}: Readonly<HabitRowProps>) {
  const stats = getHabitStats(entries, habit);
  const drawerId = `habit-row-${habit.localId}`;

  return (
    <li className={`ch habit-row${selected ? " active" : ""}`}>
      <div className="head">
        <button type="button" className="select" aria-current={selected || undefined} onClick={onSelect}>
          <span className="habit-color-dot" style={{ background: habit.color }} aria-hidden />
          <span className="body">
            <span className="name">{habit.name}</span>
            <span className="meta">
              {habit.type === "daily" && stats.currentStreak > 0 && (
                <span className="habit-streak" style={{ borderColor: habit.color }}>
                  <Flame size={12} aria-hidden />
                  {stats.currentStreak}d
                </span>
              )}
              {habit.type === "progress" && stats.progressPercent !== undefined && (
                <span>{Math.round(stats.progressPercent * 100)}%</span>
              )}
              <span>{stats.totalCompleted} done</span>
            </span>
          </span>
        </button>
        {archived ? (
          <IconButton
            icon={ChevronDown}
            label={`More options for ${habit.name}`}
            aria-expanded={open}
            aria-controls={drawerId}
            className={`chev${open ? " open" : ""}`}
            onClick={onToggle}
          />
        ) : (
          <div className="actions">
            <IconButton icon={Pencil} label="Edit habit" size={16} onClick={onEdit} />
            <IconButton icon={Archive} label="Archive habit" size={16} onClick={onArchive} />
          </div>
        )}
      </div>
      {archived && open && (
        <div className="drawer" id={drawerId}>
          <HoldToRemove name={habit.name} onRemove={onRemove} />
        </div>
      )}
    </li>
  );
}

export function HabitListPanel({
  selectedHabitId,
  onSelect,
  onAdd,
  onEdit,
  showArchived,
  onToggleArchived,
}: Readonly<HabitListPanelProps>) {
  const habits = useHabitStore((s) => s.habits);
  const entries = useHabitStore((s) => s.entries);
  const archiveHabit = useHabitStore((s) => s.archiveHabit);
  const removeHabit = useHabitStore((s) => s.removeHabit);
  const undo = useUndoableRemove<string>(removeHabit);
  const [openId, setOpenId] = useState<string | null>(null);

  const filteredHabits = useMemo(
    () => habits.filter((h) => (showArchived ? h.archived : !h.archived)),
    [habits, showArchived],
  );
  const visibleCount = filteredHabits.filter((h) => !undo.isPending(h.localId)).length;

  return (
    <section aria-label={showArchived ? "Archived habits" : "Habits"}>
      <div className="habit-list-head">
        <SectionHeading>{showArchived ? "Archived" : "Habits"}</SectionHeading>
        <div className="habit-list-buttons">
          <Button variant="outline" size="xs" onClick={onToggleArchived}>
            {showArchived ? "Active" : "Archived"}
          </Button>
          <Button size="xs" icon={Plus} onClick={onAdd}>
            Add
          </Button>
        </div>
      </div>

      {visibleCount === 0 && undo.pending.length === 0 && (
        <p className="habit-hint">{showArchived ? "No archived habits" : "No habits yet"}</p>
      )}

      <ul className="habit-list">
        {filteredHabits.map((habit) => {
          if (undo.isPending(habit.localId)) {
            return (
              <li key={habit.localId} className="habit-undo">
                <UndoRow label={habit.name} onUndo={() => undo.undo(habit.localId)} />
              </li>
            );
          }
          return (
            <HabitRow
              key={habit.localId}
              habit={habit}
              entries={entries.filter((e) => e.habitId === habit.localId)}
              selected={selectedHabitId === habit.localId}
              archived={showArchived}
              open={openId === habit.localId}
              onSelect={() => onSelect(habit.localId)}
              onEdit={() => onEdit(habit)}
              onArchive={() => archiveHabit(habit.localId)}
              onToggle={() => setOpenId(openId === habit.localId ? null : habit.localId)}
              onRemove={() => {
                setOpenId(null);
                undo.remove(habit.localId, habit.name);
              }}
            />
          );
        })}
      </ul>
    </section>
  );
}
