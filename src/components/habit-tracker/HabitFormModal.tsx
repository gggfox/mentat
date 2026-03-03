import { useState, useEffect } from "react";
import { useTheme } from "@/context/ThemeContext";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { FormField, ThemedTextInput } from "@/components/FormField";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useHabitStore } from "@/stores/habitStore";
import type { Habit, HabitType } from "@/types/habit";

interface HabitFormModalProps {
  visible: boolean;
  onDismiss: () => void;
  editHabit?: Habit;
}

const PRESET_COLORS = [
  "#4169E1",
  "#22C55E",
  "#EF4444",
  "#F59E0B",
  "#8B5CF6",
  "#EC4899",
  "#06B6D4",
  "#F97316",
  "#14B8A6",
  "#6366F1",
  "#A855F7",
  "#10B981",
];

const TYPE_OPTIONS = [
  { value: "daily" as HabitType, label: "Daily" },
  { value: "progress" as HabitType, label: "Progress" },
];

export function HabitFormModal({
  visible,
  onDismiss,
  editHabit,
}: Readonly<HabitFormModalProps>) {
  const { colors } = useTheme();
  const addHabit = useHabitStore((s) => s.addHabit);
  const updateHabit = useHabitStore((s) => s.updateHabit);

  const [name, setName] = useState("");
  const [color, setColor] = useState(PRESET_COLORS[0]);
  const [type, setType] = useState<HabitType>("daily");
  const [totalSteps, setTotalSteps] = useState("");
  const [targetDate, setTargetDate] = useState("");

  useEffect(() => {
    if (visible) {
      if (editHabit) {
        setName(editHabit.name);
        setColor(editHabit.color);
        setType(editHabit.type);
        setTotalSteps(editHabit.totalSteps?.toString() ?? "");
        setTargetDate(editHabit.targetDate ?? "");
      } else {
        setName("");
        setColor(PRESET_COLORS[0]);
        setType("daily");
        setTotalSteps("");
        setTargetDate("");
      }
    }
  }, [visible, editHabit]);

  const handleSubmit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;

    const steps = parseInt(totalSteps, 10);
    const fields = {
      name: trimmed,
      color,
      type,
      totalSteps: type === "progress" && !isNaN(steps) && steps > 0 ? steps : undefined,
      targetDate: targetDate || undefined,
    };

    if (editHabit) {
      updateHabit(editHabit.localId, fields);
    } else {
      addHabit(fields);
    }
    onDismiss();
  };

  return (
    <BottomSheetModal visible={visible} onDismiss={onDismiss} position="center">
      <h2
        style={{
          fontSize: 20,
          fontWeight: 700,
          color: colors.text,
          marginBottom: 20,
        }}
      >
        {editHabit ? "Edit Habit" : "New Habit"}
      </h2>

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <FormField label="Name" required>
          <ThemedTextInput
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Read 30 minutes"
            autoFocus
          />
        </FormField>

        <FormField label="Type">
          <SegmentedControl
            options={TYPE_OPTIONS}
            value={type}
            onChange={setType}
          />
        </FormField>

        {type === "progress" && (
          <FormField label="Total Steps">
            <ThemedTextInput
              type="number"
              value={totalSteps}
              onChange={(e) => setTotalSteps(e.target.value)}
              placeholder="e.g. 24"
              min={1}
            />
          </FormField>
        )}

        {type === "progress" && (
          <FormField label="Target Date (optional)">
            <ThemedTextInput
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </FormField>
        )}

        <FormField label="Color">
          <div className="color-picker-grid">
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                className={`color-picker-swatch${c === color ? " selected" : ""}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>
        </FormField>

        <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
          <button
            onClick={onDismiss}
            style={{
              flex: 1,
              padding: "12px 0",
              borderRadius: 10,
              background: colors.background,
              color: colors.text,
              fontWeight: 600,
              fontSize: 15,
              border: `1px solid ${colors.border}`,
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!name.trim()}
            style={{
              flex: 1,
              padding: "12px 0",
              borderRadius: 10,
              background: name.trim() ? colors.accent : colors.disabled,
              color: colors.iconOnAccent,
              fontWeight: 600,
              fontSize: 15,
            }}
          >
            {editHabit ? "Save" : "Create"}
          </button>
        </div>
      </div>
    </BottomSheetModal>
  );
}
