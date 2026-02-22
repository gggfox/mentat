import { useState, useRef, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PlusCircle, Dumbbell, Scale, Trash2, Check, X } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { useTheme } from "@/context/ThemeContext";
import { useWeight } from "@/context/WeightContext";

export const Route = createFileRoute("/_tabs/weight")({
  component: WeightScreen,
});

function WeightScreen() {
  const { colors } = useTheme();
  const { entries, addEntry, updateEntry, removeEntry } = useWeight();
  const [weightInput, setWeightInput] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const editInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingId]);

  const sortedAsc = [...entries].sort((a, b) => a.recordedAt - b.recordedAt);
  const sortedDesc = [...entries].sort((a, b) => b.recordedAt - a.recordedAt);
  const chartEntries = sortedAsc.slice(-30);

  const handleLogWeight = () => {
    const value = Number.parseFloat(weightInput);
    if (Number.isNaN(value) || value <= 0) {
      alert("Please enter a valid weight value.");
      return;
    }
    addEntry(value);
    setWeightInput("");
  };

  const handleDeleteEntry = (localId: string, weight: number) => {
    if (window.confirm(`Remove ${weight} lbs entry?`)) {
      removeEntry(localId);
    }
  };

  const startEditing = (localId: string, currentWeight: number) => {
    setEditingId(localId);
    setEditValue(currentWeight.toString());
  };

  const confirmEdit = () => {
    if (!editingId) return;
    const value = Number.parseFloat(editValue);
    if (Number.isNaN(value) || value <= 0) {
      cancelEdit();
      return;
    }
    updateEntry(editingId, value);
    setEditingId(null);
    setEditValue("");
  };

  const cancelEdit = () => {
    setEditingId(null);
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
    weight: e.weight,
  }));

  const latestWeight = sortedDesc.length > 0 ? sortedDesc[0].weight : null;
  const minWeight =
    entries.length > 0 ? Math.min(...entries.map((e) => e.weight)) : null;
  const maxWeight =
    entries.length > 0 ? Math.max(...entries.map((e) => e.weight)) : null;

  return (
    <div className="screen">
      {/* Header */}
      <header
        style={{
          padding: "16px 20px",
          background: colors.card,
          borderBottom: `1px solid ${colors.border}`,
        }}
      >
        <h1 style={{ fontSize: 28, fontWeight: 800, color: colors.text, margin: 0 }}>
          Weight Tracker
        </h1>
        <p style={{ fontSize: 15, color: colors.textSecondary, marginTop: 4 }}>
          Log and track your weight over time
        </p>
      </header>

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
          <div style={{ display: "flex", gap: 10 }}>
            <input
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder="e.g. 165.5"
              inputMode="decimal"
              onKeyDown={(e) => {
                if (e.key === "Enter") handleLogWeight();
              }}
              style={{
                flex: 1,
                background: colors.background,
                borderRadius: 10,
                padding: 14,
                fontSize: 18,
                fontWeight: 600,
                color: colors.text,
                border: `1px solid ${colors.border}`,
                outline: "none",
              }}
            />
            <button
              onClick={handleLogWeight}
              style={{
                background: weightInput.trim()
                  ? colors.accent
                  : colors.disabled,
                borderRadius: 10,
                padding: "0 20px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <PlusCircle size={24} color={colors.iconOnAccent} />
            </button>
          </div>
          <p
            style={{
              fontSize: 13,
              color: colors.textTertiary,
              marginTop: 8,
            }}
          >
            Weight in lbs - recorded with current time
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
                  {stat.value?.toFixed(1)}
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
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={colors.border}
                  vertical={false}
                />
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
            <Scale
              size={80}
              color={colors.disabled}
              style={{ margin: "0 auto" }}
            />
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
              const isEditing = editingId === entry.localId;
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
                        background: colors.accent + "18",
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
                              if (e.key === "Enter") confirmEdit();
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
                          <span style={{ fontSize: 14, color: colors.textSecondary }}>
                            lbs
                          </span>
                        </div>
                      ) : (
                        <span
                          onClick={() => startEditing(entry.localId, entry.weight)}
                          style={{
                            fontSize: 18,
                            fontWeight: 700,
                            color: colors.text,
                            cursor: "pointer",
                            borderBottom: `1px dashed ${colors.border}`,
                            paddingBottom: 1,
                          }}
                        >
                          {entry.weight.toFixed(1)} lbs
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
                        <button
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={confirmEdit}
                          style={{ display: "flex", padding: 4 }}
                          aria-label="Confirm edit"
                        >
                          <Check size={18} color="#22c55e" />
                        </button>
                        <button
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={cancelEdit}
                          style={{ display: "flex", padding: 4 }}
                          aria-label="Cancel edit"
                        >
                          <X size={18} color={colors.textTertiary} />
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() =>
                          handleDeleteEntry(entry.localId, entry.weight)
                        }
                        style={{ display: "flex", padding: 4 }}
                        aria-label="Delete entry"
                      >
                        <Trash2 size={18} color={colors.textTertiary} />
                      </button>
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
