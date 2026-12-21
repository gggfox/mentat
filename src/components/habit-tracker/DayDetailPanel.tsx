import { useMemo } from "react";
import { X } from "@/components/ui/icons";
import { useHabitStore } from "@/stores/habitStore";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { Checkbox, IconButton, Input, Panel } from "@/components/ui";
import { formatDate } from "@/utils/habitUtils";
import { habitStyle } from "./habitStyle";
import "./habit.css";

interface DayDetailPanelProps {
  visible: boolean;
  onDismiss: () => void;
  date: string;
}

export function DayDetailPanel({ visible, onDismiss, date }: Readonly<DayDetailPanelProps>) {
  const allHabits = useHabitStore((s) => s.habits);
  const allEntries = useHabitStore((s) => s.entries);
  const toggleEntry = useHabitStore((s) => s.toggleEntry);
  const setEntryValue = useHabitStore((s) => s.setEntryValue);

  const habits = useMemo(() => allHabits.filter((h) => !h.archived), [allHabits]);
  const entries = useMemo(() => allEntries.filter((e) => e.date === date), [allEntries, date]);

  return (
    <BottomSheetModal visible={visible} onDismiss={onDismiss} position="center">
      <Panel className="habit-modal">
        <div className="habit-sheet-head">
          <h2 className="ui-dialog-title">{formatDate(date)}</h2>
          <IconButton icon={X} label="Close" size={20} onClick={onDismiss} />
        </div>

        {habits.length === 0 && <p className="habit-hint">No habits to show</p>}

        <div className="habit-day-list">
          {habits.map((habit) => {
            const entry = entries.find((e) => e.habitId === habit.localId);
            const completed = !!entry?.completed;

            return (
              <div key={habit.localId} className="ch day-row" style={habitStyle(habit.color)}>
                <Checkbox
                  checked={completed}
                  label={`Toggle ${habit.name}`}
                  onChange={() => toggleEntry(habit.localId, date)}
                />

                <span className={`name${completed ? " done" : ""}`}>{habit.name}</span>

                {habit.type === "progress" && (
                  <Input
                    type="number"
                    aria-label={`${habit.name} value`}
                    fieldStyle={{ width: 84 }}
                    placeholder="#"
                    value={entry?.value ?? ""}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!Number.isNaN(val) && val > 0) {
                        setEntryValue(habit.localId, date, val);
                      }
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </Panel>
    </BottomSheetModal>
  );
}
