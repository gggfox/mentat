import { useState, useRef, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PlusCircle, Dumbbell, Scale, Trash2, Check, X } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip } from "recharts";
import { useTheme } from "@/context/ThemeContext";
import { useWeight, type WeightEntry } from "@/context/WeightContext";
import { isImeComposing } from "@/utils/isImeComposing";
import {
  convertWeight,
  formatWeight,
  parseWeight,
  roundWeight,
  WeightUnit,
  weightLimitMessage,
} from "@/lib/weightUnits";
import { SegmentedControl, type SegmentOption } from "@/components/SegmentedControl";
import { Button, IconButton, Input } from "@/components/ui";

export const Route = createFileRoute("/_tabs/weight")({
  component: WeightScreen,
});

const UNIT_OPTIONS: SegmentOption<WeightUnit>[] = [
  { value: WeightUnit.Kg, label: "kg" },
  { value: WeightUnit.Lb, label: "lb" },
];

const PLACEHOLDERS: Record<WeightUnit, string> = { kg: "e.g. 75.5", lb: "e.g. 165.5" };

function WeightScreen() {
  const { colors } = useTheme();
  const { entries, addEntry, updateEntry, removeEntry } = useWeight();
  const [unit, setUnit] = useState<WeightUnit>(WeightUnit.Kg);
  const [weightInput, setWeightInput] = useState("");
  const [editing, setEditing] = useState<WeightEntry | null>(null);
  const [editValue, setEditValue] = useState("");
  const editInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editing]);

  const shown = (entry: WeightEntry) => convertWeight(entry.weight, entry.unit, unit);

  const sortedAsc = [...entries].sort((a, b) => a.recordedAt - b.recordedAt);
  const sortedDesc = [...entries].sort((a, b) => b.recordedAt - a.recordedAt);
  const chartEntries = sortedAsc.slice(-30);

  const handleLogWeight = () => {
    const value = parseWeight(weightInput, unit);
    if (value === null) {
      alert(`${weightLimitMessage(unit)}.`);
      return;
    }
    addEntry(value, unit);
    setWeightInput("");
  };

  const handleDeleteEntry = (entry: WeightEntry) => {
    if (window.confirm(`Remove ${formatWeight(shown(entry), unit)} entry?`)) {
      removeEntry(entry.localId);
    }
  };

  const startEditing = (entry: WeightEntry) => {
    setEditing(entry);
    setEditValue(entry.weight.toString());
  };

  const confirmEdit = () => {
    if (!editing) return;
    const value = parseWeight(editValue, editing.unit);
    if (value === null) {
      cancelEdit();
      return;
    }
    updateEntry(editing.localId, value, editing.unit);
    setEditing(null);
    setEditValue("");
  };

  const cancelEdit = () => {
    setEditing(null);
    setEditValue("");
  };

  const formatDate = (timestamp: number) => {
    const d = new Date(timestamp);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  const formatDateTime = (timestamp: number) => {
    const d = new Date(timestamp);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const chartData = chartEntries.map((e) => ({
    date: formatDate(e.recordedAt),
    weight: roundWeight(shown(e)),
  }));

  const latestWeight = sortedDesc.length > 0 ? shown(sortedDesc[0]) : null;
  const minWeight = entries.length > 0 ? Math.min(...entries.map(shown)) : null;
  const maxWeight = entries.length > 0 ? Math.max(...entries.map(shown)) : null;

  return (
    <div className="screen">
      <div className="scroll-area" style={{ padding: 16, paddingBottom: 100 }}>
        {/* Input Card */}
        <div className="card" style={{ padding: 16, marginBottom: 16 }}>
          <span
            style={{
              display: "block",
              fontSize: 16,
              fontWeight: 700,
              color: colors.text,
              marginBottom: 12,
            }}
          >
            Log Weight
          </span>
          <div style={{ marginBottom: 12 }}>
            <SegmentedControl options={UNIT_OPTIONS} value={unit} onChange={setUnit} />
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <Input
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder={PLACEHOLDERS[unit]}
              aria-label={`Weight in ${unit}`}
              inputMode="decimal"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !isImeComposing(e)) handleLogWeight();
              }}
              fieldStyle={{ flex: 1 }}
              style={{ padding: 14, fontSize: 18, fontWeight: 600 }}
            />
            <Button onClick={handleLogWeight} disabled={!weightInput.trim()} aria-label="Log weight">
              <PlusCircle size={24} aria-hidden />
            </Button>
          </div>
          <p
            style={{
              fontSize: 13,
              color: colors.textTertiary,
              marginTop: 8,
            }}
          >
            Weight in {unit} - recorded with current time
          </p>
        </div>

        {/* Stats */}
        {entries.length > 0 && (
          <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
            {[
              { label: "Current", value: latestWeight, color: colors.accent },
              { label: "Low", value: minWeight, color: "#22c55e" },
              { label: "High", value: maxWeight, color: "#f59e0b" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="card"
                style={{
                  flex: 1,
                  padding: 14,
                  textAlign: "center",
                }}
              >
                <p
                  style={{
                    fontSize: 12,
                    color: colors.textSecondary,
                    fontWeight: 600,
                  }}
                >
                  {stat.label}
                </p>
                <p
                  style={{
                    fontSize: 20,
                    fontWeight: 800,
                    color: stat.color,
                    marginTop: 4,
                  }}
                >
                  {stat.value !== null && formatWeight(stat.value, unit)}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Chart */}
        {chartEntries.length >= 2 && (
          <div className="card" style={{ padding: 12, marginBottom: 16 }}>
            <span
              style={{
                display: "block",
                fontSize: 16,
                fontWeight: 700,
                color: colors.text,
                marginBottom: 8,
                paddingLeft: 4,
              }}
            >
              Progress
            </span>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={colors.border} vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: colors.textSecondary }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  domain={["dataMin - 2", "dataMax + 2"]}
                  tick={{ fontSize: 11, fill: colors.textSecondary }}
                  tickLine={false}
                  axisLine={false}
                  width={40}
                />
                <Tooltip
                  contentStyle={{
                    background: colors.card,
                    border: `1px solid ${colors.border}`,
                    borderRadius: 8,
                    fontSize: 13,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="weight"
                  stroke={colors.accent}
                  strokeWidth={2}
                  dot={{ r: 4, stroke: colors.accent, fill: colors.card }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Empty state */}
        {entries.length === 0 && (
          <div style={{ textAlign: "center", paddingTop: 40 }}>
            <Scale size={80} color={colors.disabled} style={{ margin: "0 auto" }} />
            <p
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: colors.text,
                marginTop: 20,
              }}
            >
              No Entries Yet
            </p>
            <p
              style={{
                fontSize: 16,
                color: colors.textSecondary,
                marginTop: 8,
              }}
            >
              Log your first weight above to start tracking.
            </p>
          </div>
        )}

        {/* History */}
        {sortedDesc.length > 0 && (
          <div>
            <span
              style={{
                display: "block",
                fontSize: 16,
                fontWeight: 700,
                color: colors.text,
                marginBottom: 10,
              }}
            >
              History
            </span>
            {sortedDesc.map((entry) => {
              const isEditing = editing?.localId === entry.localId;
              return (
                <div
                  key={entry.localId}
                  className="card"
                  style={{
                    padding: 16,
                    marginBottom: 10,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 20,
                        background: `${colors.accent}18`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Dumbbell size={20} color={colors.accent} />
                    </div>
                    <div>
                      {isEditing ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <input
                            ref={editInputRef}
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !isImeComposing(e)) confirmEdit();
                              if (e.key === "Escape") cancelEdit();
                            }}
                            onBlur={confirmEdit}
                            inputMode="decimal"
                            style={{
                              width: 80,
                              fontSize: 18,
                              fontWeight: 700,
                              color: colors.text,
                              background: colors.background,
                              border: `1.5px solid ${colors.accent}`,
                              borderRadius: 8,
                              padding: "4px 8px",
                              outline: "none",
                            }}
                          />
                          <span style={{ fontSize: 14, color: colors.textSecondary }}>{entry.unit}</span>
                        </div>
                      ) : (
                        <span
                          onClick={() => startEditing(entry)}
                          style={{
                            fontSize: 18,
                            fontWeight: 700,
                            color: colors.text,
                            cursor: "pointer",
                            borderBottom: `1px dashed ${colors.border}`,
                            paddingBottom: 1,
                          }}
                        >
                          {formatWeight(shown(entry), unit)}
                        </span>
                      )}
                      <p
                        style={{
                          fontSize: 13,
                          color: colors.textSecondary,
                          marginTop: 2,
                        }}
                      >
                        {formatDateTime(entry.recordedAt)}
                      </p>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    {isEditing ? (
                      <>
                        <IconButton
                          icon={Check}
                          label="Confirm edit"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={confirmEdit}
                          style={{ color: "#22c55e" }}
                        />
                        <IconButton
                          icon={X}
                          label="Cancel edit"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={cancelEdit}
                        />
                      </>
                    ) : (
                      <IconButton
                        icon={Trash2}
                        label="Delete entry"
                        tone="danger"
                        onClick={() => handleDeleteEntry(entry)}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
